// Pure logic: dates, amounts, totals and the Cronometer-format CSV files. No DOM, no storage.
import { NUTRIENTS, N, IDX } from './nutrients.js';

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

/** "Export Food & Recipe Entries" (servings.csv). nutrients:false gives the bare file Cronometer has produced since mid-2026. */
export function servingsCsv(entries, from, to, { nutrients = true, bounds } = {}) {
  const head = ['Day', 'Time', 'Group', 'Food Name', 'Amount', ...(nutrients ? NUTRIENTS.map((x) => x.col) : []), 'Category'];
  const rows = inRange(entries, from, to).map((e) => [
    e.day, time12(e.min), q(groupOf(e, bounds)), q(csvName(e)), q(csvAmount(e)),
    ...(nutrients ? nutrientsOf(e).map(fmt2) : []), q(e.cat || 'Custom')].join(','));
  return [head.join(','), ...rows].join('\n') + '\n';
}

/** "Export Daily Nutrition" (dailysummary.csv). Days with nothing logged are left out so they can't drag averages down. */
export function dailyCsv(entries, from, to, { groups = false, completed = {}, bounds } = {}) {
  const head = ['Date', ...(groups ? ['Group'] : []), ...NUTRIENTS.map((x) => x.col), 'Completed'];
  const rows = [], days = new Map();
  for (const e of inRange(entries, from, to)) (days.get(e.day) ?? days.set(e.day, []).get(e.day)).push(e);
  for (const [day, list] of days) {
    const line = (g, es) => rows.push([day, ...(groups ? [g] : []), ...sumNutrients(es).total.map(fmt2), completed[day] ? 'true' : 'false'].join(','));
    if (groups) for (const g of GROUPS) { const es = list.filter((e) => groupOf(e, bounds) === g); if (es.length) line(g, es); }
    line('Total', list);
  }
  return [head.join(','), ...rows].join('\n') + '\n';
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
export function checkExport(entries, from, to, { servings, daily, nutrients = true, groups = false }) {
  const bad = [], list = inRange(entries, from, to);
  const near = (cell, want, tol) => (want == null ? cell === '' : cell !== '' && Math.abs(Number(cell) - want) <= tol);
  if (servings != null) {
    const [head, ...rows] = parseCsv(servings);
    if (rows.length !== list.length) bad.push(`servings.csv has ${rows.length} rows for ${list.length} foods`);
    rows.forEach((r, k) => {
      const e = list[k]; if (!e) return;
      if (r.length !== head.length) bad.push(`servings.csv row ${k + 2} has ${r.length} cells, expected ${head.length}`);
      if (r[0] !== e.day || r[3] !== csvName(e)) bad.push(`servings.csv row ${k + 2} is not ${e.day} ${e.name}`);
      if (nutrients) nutrientsOf(e).forEach((v, i) => { if (!near(r[5 + i], v, 0.00501)) bad.push(`${e.day} ${e.name}: ${NUTRIENTS[i].col}`); });
    });
  }
  if (daily != null) {
    const [head, ...rows] = parseCsv(daily), off = groups ? 2 : 1, days = [...new Set(list.map((e) => e.day))];
    const totals = groups ? rows.filter((r) => r[1] === 'Total') : rows;
    if (totals.length !== days.length) bad.push(`dailysummary.csv covers ${totals.length} of ${days.length} days`);
    totals.forEach((r, k) => {
      if (r.length !== head.length) bad.push(`dailysummary.csv row for ${r[0]} has ${r.length} cells, expected ${head.length}`);
      if (r[0] !== days[k]) bad.push(`dailysummary.csv is missing ${days[k]}`);
      sumNutrients(list.filter((e) => e.day === days[k])).total.forEach((v, i) => { if (!near(r[off + i], v, 0.00501)) bad.push(`${days[k]} total: ${NUTRIENTS[i].col}`); });
    });
  }
  return bad;
}

/* ---------- backup ---------- */
export function validateBackup(d) {
  if (!d || d.app !== 'food-log' || !Array.isArray(d.entries)) throw new Error('This isn\u2019t a food log backup file.');
  const ok = (e) => e && typeof e.id === 'string' && isDay(e.day) && Number.isInteger(e.min) && e.min >= 0 && e.min < 1440 &&
    typeof e.name === 'string' && e.qty > 0 && e.mult > 0 && Array.isArray(e.n) && e.n.length === N &&
    e.n.every((v) => v === null || (typeof v === 'number' && Number.isFinite(v)));
  const bad = d.entries.filter((e) => !ok(e)).length;
  if (bad) throw new Error(`${bad} of ${d.entries.length} foods in this backup are damaged, so nothing was restored.`);
  return d;
}
export { NUTRIENTS, N, IDX };
