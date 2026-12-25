// Pure logic: dates, amounts, totals and the Cronometer-format CSV files. No DOM, no storage.
import { NUTRIENTS, N, NV, IDX, columnOf, padded } from './nutrients.js';

/* ---------- dates and times (always the phone's local calendar day) ---------- */
const p2 = (x) => String(x).padStart(2, '0');
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const minOf = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
export const toDate = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (day, k) => { const d = toDate(day); d.setDate(d.getDate() + k); return dayOf(d); };
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && dayOf(toDate(s)) === s;
export const time12 = (min) => `${Math.floor(min / 60) % 12 || 12}:${p2(min % 60)} ${min < 720 ? 'AM' : 'PM'}`;
export const time24 = (min) => `${p2(Math.floor(min / 60))}:${p2(min % 60)}`;
export const parseTime = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s ?? ''); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
export function dayRange(from, to) { const out = []; for (let d = from; d <= to && out.length < 4000; d = addDays(d, 1)) out.push(d); return out; }

/* ---------- amounts ---------- */
/** "1.5", "1,5", ".5", "1/2", "1 1/2" -> number, or null when it isn't a positive amount. */
export function parseQty(s) {
  s = String(s ?? '').trim().replace(',', '.');
  let m;
  if ((m = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s))) return +m[3] ? +m[1] + m[2] / m[3] : null;
  if ((m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s))) { const v = m[1] / m[2]; return +m[2] && v > 0 ? v : null; }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const v = Number(s);
  return v > 0 && v < 1e6 ? v : null;
}
export const showQty = (q) => String(Number(Number(q).toFixed(2)));
/** Names go into a spreadsheet: one line, no leading character Excel would run as a formula. */
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+@\-\s]+/, '');

/* ---------- entries ----------
   entry = { id, day, min, group|null, name, brand, cat, src, qty, unit, mult, portions, n, seq }
   n holds nutrients for one base amount (100 g, or 1 serving); mult is how many bases one unit is. */
export const nutrientsOf = (e) => e.n.map((v) => (v == null ? null : v * e.qty * e.mult));
export function sumNutrients(entries) {
  const total = new Array(N).fill(null), count = new Array(N).fill(0);
  for (const e of entries) {
    const n = nutrientsOf(e);
    for (let i = 0; i < N; i++) if (n[i] != null) { total[i] = (total[i] ?? 0) + n[i]; count[i]++; }
  }
  return { total, count, foods: entries.length };
}
export const byTime = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.min - b.min || (a.seq ?? 0) - (b.seq ?? 0));

/* ---------- meal groups ---------- */
export const GROUPS = ['Uncategorized', 'Breakfast', 'Lunch', 'Dinner', 'Snacks'];
export const DEFAULT_BOUNDS = [[240, 'Breakfast'], [630, 'Lunch'], [870, 'Snacks'], [990, 'Dinner'], [1260, 'Snacks']];
export function groupAt(min, bounds = DEFAULT_BOUNDS) {
  let g = bounds[bounds.length - 1][1];
  for (const [from, name] of bounds) if (min >= from) g = name;
  return g;
}
export const groupOf = (e, bounds) => e.group || groupAt(e.min, bounds);

/** Fits the person's own meal names onto the time slots: same or similar name first, then by when they usually log it. */
export function fitMeals(names, times, bounds = DEFAULT_BOUNDS) {
  const like = (x) => names.find((y) => y.toLowerCase() === x.toLowerCase()) ?? names.find((y) => y.toLowerCase().slice(0, 4) === x.toLowerCase().slice(0, 4));
  const used = new Set(bounds.map(([, x]) => like(x)).filter(Boolean)), spare = names.filter((x) => !used.has(x));
  const slot = (min) => { let i = bounds.length - 1; bounds.forEach(([t], k) => { if (min >= t) i = k; }); return i; };
  const out = bounds.map(([t, x], i) => [t, like(x) ?? spare.find((y) => times[y] != null && slot(times[y]) === i) ?? x]);
  return { bounds: out, unplaced: spare.filter((x) => !out.some((o) => o[1] === x)) };
}

/* ---------- copy, move, paste ---------- */
/** Where an entry lands. target: {day} keeps its time of day; {day, hour} keeps its minutes; {day, min} sets both. */
export function placed(e, target) {
  const min = target.min ?? (target.hour != null ? target.hour * 60 + (e.min % 60) : e.min);
  return { ...e, day: target.day, min, group: min === e.min ? e.group : null };
}

/* ---------- CSV, exactly as Cronometer writes it ----------
   UTF-8 without a byte order mark, LF line ends, ISO dates, "8:33 AM" times, two decimals,
   text columns quoted, and an empty cell (not 0) where a food has no data for a nutrient. */
export function fmt2(v) {
  if (v == null || !Number.isFinite(v)) return '';
  if (Math.abs(v) < 1e-6) return '0.00';
  // Shift by decimal exponent so 1.005 rounds to 1.01; toPrecision removes binary noise first.
  const clean = Number(v.toPrecision(12));
  return (Math.sign(clean) * Number(Math.round(Number(`${Math.abs(clean)}e2`)) + 'e-2')).toFixed(2);
}
const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
export const csvName = (e) => {
  const name = cleanName(e.name) || 'Food', brand = cleanName(e.brand);
  return brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand}, ${name}` : name;
};
export const csvAmount = (e) => `${fmt2(e.qty)} ${cleanName(e.unit) || 'serving'}`;
const inRange = (entries, from, to) => entries.filter((e) => e.day >= from && e.day <= to).sort(byTime);

/* A layout says how the files are written. STANDARD is Cronometer's default; learnLayout() copies the person's own file. */
export const STANDARD = { columns: null, bare: false, date: { order: 'YMD', sep: '-', pad: true }, clock: 12, quoteText: true, quoteAll: false, eol: '\n', bom: false };
export function fmtDate(day, f = STANDARD.date) { const [Y, M, D] = day.split('-'), n = (x) => (f.pad ? x : String(+x)); return [...f.order].map((c) => (c === 'Y' ? Y : n(c === 'M' ? M : D))).join(f.sep); }
export const fmtTime = (min, clock = 12) => (clock === 12 ? time12(min) : clock === '24 ' ? `${time24(min)} ` : time24(min));
const STD_COLS = NUTRIENTS.slice(0, NV).map((x) => x.col);
/** Column headings for a file. kind: 'servings' or 'daily'. */
export function headings(kind, { nutrients = true, groups = false, layout = STANDARD } = {}) {
  const own = layout[kind];
  if (kind === 'servings') {
    if (!own) return ['Day', 'Time', 'Group', 'Food Name', 'Amount', ...(nutrients ? STD_COLS : []), 'Category'];
    const has = own.some((h) => columnOf(h));
    if (nutrients && !has) { const at = own.findIndex((h) => /^category$/i.test(h)), cols = (layout.daily ?? STD_COLS).filter((h) => columnOf(h)); return at < 0 ? [...own, ...cols] : [...own.slice(0, at), ...cols, ...own.slice(at)]; }
    return nutrients ? own : own.filter((h) => !columnOf(h));
  }
  const base = own ?? ['Date', ...STD_COLS, 'Completed'], at = base.findIndex((h) => /^group$/i.test(h));
  if (groups) return at >= 0 ? base : [base[0], 'Group', ...base.slice(1)];
  return at >= 0 ? base.filter((h, i) => i !== at) : base;
}
const TEXT = /^(group|food name|amount|category)$/i;
function toCsv(head, rows, layout, quoteText) {
  const line = (cells, isHead) => cells.map((c, i) => (!isHead && c !== '' && (layout.quoteAll || (quoteText && TEXT.test(head[i]))) ? q(c) : /[",\n\r]/.test(c) ? q(c) : c)).join(',');
  return (layout.bom ? '\ufeff' : '') + [line(head, true), ...rows.map((r) => line(r))].join(layout.eol) + layout.eol;
}
const nutrientCell = (h, n) => { const c = columnOf(h); return c && n[c[0]] != null ? fmt2(n[c[0]] * c[1]) : ''; };

/** "Export Food & Recipe Entries" (servings.csv). nutrients:false gives the bare file Cronometer has produced since mid-2026. */
export function servingsCsv(entries, from, to, { nutrients = true, bounds, layout = STANDARD } = {}) {
  const head = headings('servings', { nutrients, layout });
  const rows = inRange(entries, from, to).map((e) => {
    const n = nutrientsOf(e), fixed = { day: fmtDate(e.day, layout.date), date: fmtDate(e.day, layout.date), time: fmtTime(e.min, layout.clock), group: groupOf(e, bounds), 'food name': csvName(e), amount: csvAmount(e), category: e.cat || 'Custom' };
    return head.map((h) => fixed[h.toLowerCase()] ?? nutrientCell(h, n));
  });
  return toCsv(head, rows, layout, layout.quoteText);
}

/** "Export Daily Nutrition" (dailysummary.csv). Days with nothing logged are left out so they can't drag averages down. */
export function dailyCsv(entries, from, to, { groups = false, completed = {}, bounds, names = GROUPS, layout = STANDARD } = {}) {
  const head = headings('daily', { groups, layout }), rows = [], days = new Map();
  for (const e of inRange(entries, from, to)) (days.get(e.day) ?? days.set(e.day, []).get(e.day)).push(e);
  for (const [day, list] of days) {
    const line = (g, es) => { const n = sumNutrients(es).total, fixed = { day: fmtDate(day, layout.date), date: fmtDate(day, layout.date), group: g, completed: completed[day] ? 'true' : 'false' }; rows.push(head.map((h) => fixed[h.toLowerCase()] ?? nutrientCell(h, n))); };
    if (groups) { const all = [...new Set([...names, ...list.map((e) => groupOf(e, bounds))])]; for (const g of all) { const es = list.filter((e) => groupOf(e, bounds) === g); if (es.length) line(g, es); } }
    line('Total', list);
  }
  return toCsv(head, rows, layout, false);
}

/** Copies the layout (never the contents) of a file exported from the person's own Cronometer account. */
export function learnLayout(text, base = {}) {
  const out = { ...STANDARD, ...base }, bom = text.charCodeAt(0) === 0xfeff, body = bom ? text.slice(1) : text;
  const [head, ...rows] = parseCsv(body); const low = (head ?? []).map((h) => h.trim().toLowerCase());
  const at = (h) => low.indexOf(h), kind = at('food name') >= 0 && at('day') >= 0 ? 'servings' : at('food name') < 0 && (at('date') >= 0 || at('day') >= 0) && head.some((h) => columnOf(h)) ? 'daily' : null;
  if (!kind) throw new Error('This isn\u2019t a Food & Recipe Entries or Daily Nutrition file from Cronometer.');
  out[kind] = head.map((h) => h.trim()); out.bom = bom; out.eol = /\r\n/.test(body) ? '\r\n' : '\n';
  const col = (i) => rows.map((r) => r[i] ?? '').filter((c) => c.trim() !== '');
  const dates = col(at('day') >= 0 ? at('day') : at('date')).map((d) => /^(\d{1,4})([-/. ])(\d{1,2})\2(\d{1,4})$/.exec(d.trim())).filter(Boolean);
  let ambiguous = false;
  if (dates.length) {
    const parts = dates.map((m) => [m[1], m[3], m[4]]), sep = dates[0][2], all = parts.flat();
    const pad = all.some((x) => x.length === 1) ? false : all.some((x) => x.length === 2 && x[0] === '0') || parts[0][0].length === 4 || sep !== '/';
    if (parts[0][0].length === 4) out.date = { order: 'YMD', sep, pad };
    else { const dayFirst = parts.some((p) => +p[0] > 12), monthFirst = parts.some((p) => +p[1] > 12); ambiguous = !dayFirst && !monthFirst; out.date = { order: dayFirst ? 'DMY' : 'MDY', sep, pad }; }
  }
  if (kind === 'servings') {
    const t = at('time') >= 0 ? rows.map((r) => r[at('time')] ?? '').filter((c) => c.trim()) : [];
    if (t.length) out.clock = t.some((x) => /[ap]\.?m/i.test(x)) ? 12 : /\s$/.test(t[0]) ? '24 ' : 24;
    // Quoting: look at the raw first data line. "Everything quoted" shows as a quoted date.
    const first = body.slice(body.search(/\n/) + 1); out.quoteAll = first.startsWith('"');
    const g = rows[0]?.[at('group')], f = rows[0]?.[at('food name')]; if (g) out.quoteText = first.includes(`"${g}"`) || (!!f && !/[",]/.test(f) && first.includes(`"${f}"`));
  }
  const gi = at('group'), groups = gi < 0 ? [] : [...new Set(col(gi).map((g) => g.trim()))].filter((g) => !(kind === 'daily' && /^total$/i.test(g)));
  // Typical time of day per meal, so renamed meals can be matched to the clock.
  const times = {}; if (kind === 'servings' && gi >= 0 && at('time') >= 0) for (const row of rows) { const m = /^(\d{1,2}):(\d{2})\s*([ap])?/i.exec((row[at('time')] ?? '').trim()), g = (row[gi] ?? '').trim(); if (m && g) (times[g] ??= []).push(((m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1]) * 60) + +m[2]); }
  const groupTimes = Object.fromEntries(Object.entries(times).map(([g, t]) => [g, t.sort((a, b) => a - b)[Math.floor(t.length / 2)]]));
  return { layout: out, kind, groups, groupTimes, ambiguous, columns: head.length, unknown: out[kind].filter((h) => !columnOf(h) && !/^(day|date|time|group|food name|amount|category|completed)$/i.test(h)) };
}

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Reads the finished files back and compares them with the log. Returns a list of problems (empty = good). */
export function checkExport(entries, from, to, { servings, daily, groups = false, layout = STANDARD }) {
  const bad = [], list = inRange(entries, from, to), days = [...new Set(list.map((e) => e.day))];
  const compare = (head, r, n, who) => head.forEach((h, i) => { const c = columnOf(h); if (!c) return; const v = n[c[0]], want = v == null ? null : v * c[1]; if (want == null ? r[i] !== '' : r[i] === '' || Math.abs(Number(r[i]) - want) > 0.00501) bad.push(`${who}: ${h}`); });
  const read = (text, name) => { const [head, ...rows] = parseCsv(text.replace(/^\ufeff/, '')); rows.forEach((r, k) => { if (r.length !== head.length) bad.push(`${name} row ${k + 2} has ${r.length} cells, expected ${head.length}`); }); return [head, rows, (h) => head.findIndex((x) => x.toLowerCase() === h)]; };
  if (servings != null) {
    const [head, rows, at] = read(servings, 'servings.csv');
    if (rows.length !== list.length) bad.push(`servings.csv has ${rows.length} rows for ${list.length} foods`);
    rows.forEach((r, k) => { const e = list[k]; if (!e) return; if (r[Math.max(at('day'), at('date'))] !== fmtDate(e.day, layout.date) || r[at('food name')] !== csvName(e)) bad.push(`servings.csv row ${k + 2} is not ${e.day} ${e.name}`); compare(head, r, nutrientsOf(e), `${e.day} ${e.name}`); });
  }
  if (daily != null) {
    const [head, rows, at] = read(daily, 'dailysummary.csv'), totals = groups ? rows.filter((r) => r[at('group')] === 'Total') : rows;
    if (totals.length !== days.length) bad.push(`dailysummary.csv covers ${totals.length} of ${days.length} days`);
    totals.forEach((r, k) => { if (r[Math.max(at('day'), at('date'))] !== fmtDate(days[k] ?? '0-0-0', layout.date)) bad.push(`dailysummary.csv is missing ${days[k]}`); compare(head, r, sumNutrients(list.filter((e) => e.day === days[k])).total, `${days[k]} total`); });
  }
  return bad;
}

/* ---------- the log file (kept in Files) ----------
   One JSON file holds everything. Foods repeat day after day, so each is stored once and entries point to it. */
const FOOD_KEYS = ['src', 'name', 'brand', 'cat', 'n', 'portions', 'barcode'];
export function packLog({ entries, foods, meals, kv, gone }, saved = Date.now()) {
  const table = [], index = new Map();
  const rows = [...entries].sort(byTime).map((e) => {
    const f = Object.fromEntries(FOOD_KEYS.map((k) => [k, e[k] ?? ''])), key = JSON.stringify(f);
    if (!index.has(key)) { index.set(key, table.length); table.push(f); }
    const { id, day, min, group, qty, unit, mult, seq, mod } = e; return { id, day, time: time24(min), group, food: index.get(key), qty, unit, mult, seq, mod };
  });
  return JSON.stringify({ app: 'food-log', version: 2, saved: new Date(saved).toISOString(), nutrients: NUTRIENTS.map((x) => x.key), foods: table, entries: rows, myFoods: foods, meals, settings: kv, gone });
}
/** Reads a log file completely or not at all. */
export function unpackLog(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('That file isn\u2019t a food log.'); }
  if (d?.app !== 'food-log' || d.version !== 2 || !Array.isArray(d.entries) || !Array.isArray(d.foods) || !Array.isArray(d.nutrients)) throw new Error('That file isn\u2019t a food log.');
  const at = NUTRIENTS.map((x) => d.nutrients.indexOf(x.key)), n = (a) => at.map((i) => (i < 0 ? null : a?.[i] ?? null)); // by name, so old files keep working
  const okN = (a) => a.every((v) => v === null || (typeof v === 'number' && Number.isFinite(v)));
  const table = d.foods.map((f) => ({ ...f, n: n(f.n) }));
  const entries = d.entries.map((e) => { const f = table[e.food], min = parseTime(e.time); return { ...f, id: e.id, day: e.day, min, group: e.group ?? null, qty: e.qty, unit: e.unit, mult: e.mult, seq: e.seq, mod: e.mod ?? 0 }; });
  const good = (e) => typeof e.id === 'string' && isDay(e.day) && Number.isInteger(e.min) && typeof e.name === 'string' && e.qty > 0 && e.mult > 0 && Array.isArray(e.n) && okN(e.n);
  const bad = entries.filter((e) => !good(e)).length;
  if (bad) throw new Error(`${bad} of ${entries.length} foods in that file are damaged, so nothing was changed.`);
  const fix = (f) => ({ ...f, n: n(f.n) });
  return { entries, foods: (d.myFoods ?? []).filter((f) => f?.id && Array.isArray(f.n)).map(fix), meals: (d.meals ?? []).filter((m) => m?.id && Array.isArray(m.items)).map((m) => ({ ...m, items: m.items.map(fix) })), kv: d.settings ?? {}, gone: d.gone ?? {} };
}
/** Combines two copies of the log: the newest version of each item wins, and a deletion beats anything older than it. */
export function mergeLogs(a, b) {
  const gone = { ...a.gone }; for (const [id, t] of Object.entries(b.gone)) gone[id] = Math.max(gone[id] ?? 0, t);
  const pick = (x, y) => { const m = new Map(x.map((e) => [e.id, e])); for (const e of y) { const o = m.get(e.id); if (!o || (e.mod ?? 0) > (o.mod ?? 0)) m.set(e.id, e); } return [...m.values()].filter((e) => !(gone[e.id] >= (e.mod ?? 0))); };
  const out = { entries: pick(a.entries, b.entries), foods: pick(a.foods, b.foods), meals: pick(a.meals, b.meals), gone };
  for (const list of [out.entries, out.foods, out.meals]) for (const e of list) delete gone[e.id];
  out.kv = { ...b.kv, ...a.kv, done: { ...b.kv.done, ...a.kv.done }, favs: { ...b.kv.favs, ...a.kv.favs } };
  return out;
}
/** Merges what this device has with what the file holds. `clean` means everything here was already in the file, so the file's settings are the newer ones. */
export function combine(mine, theirs, clean) {
  const log = mergeLogs(mine, theirs); if (clean) log.kv = { ...theirs.kv };
  const sorted = (o) => Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
  const print = (x) => JSON.stringify([...['entries', 'foods', 'meals'].map((k) => x[k].map((e) => `${e.id}@${e.mod ?? 0}`).sort()), sorted(x.kv), sorted(x.gone)]);
  const p = print(log); return { log, inFile: p === print(theirs), here: p === print(mine) };
}
export { NUTRIENTS, N, NV, IDX, columnOf, padded };
