import * as C from './core.js';
import * as F from './foods.js';
import { NUTRIENTS, IDX, GROUP_ORDER, withNetCarbs } from './nutrients.js';
import * as store from './store.js';

/* ================= state ================= */
const S = { entries: new Map(), foods: new Map(), meals: new Map(), kv: {}, day: C.dayOf(), sel: new Set(), mode: null, plate: [], usda: 'loading', add: null };
const kv = (k, d) => S.kv[k] ?? d;
const bounds = () => kv('bounds', C.DEFAULT_BOUNDS);
const goals = () => kv('goals', {});
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
let seq = 0; const nextSeq = () => (seq = Math.max(seq + 1, Date.now()));

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const r0 = (v) => (v == null ? '\u2013' : Math.round(v).toLocaleString('en-US'));
const r1 = (v) => (v == null ? '\u2013' : v >= 100 ? r0(v) : String(Number(v.toFixed(1))));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtDay = (d, o) => C.toDate(d).toLocaleDateString('en-US', o);
const relDay = (d) => { const t = C.dayOf(); return d === t ? 'Today' : d === C.addDays(t, -1) ? 'Yesterday' : d === C.addDays(t, 1) ? 'Tomorrow' : fmtDay(d, { weekday: 'short' }); };
const when = (day, min) => `${relDay(day)}${['Today', 'Yesterday', 'Tomorrow'].includes(relDay(day)) ? '' : ' ' + fmtDay(day, { month: 'short', day: 'numeric' })}, ${C.time12(min)}`;
const gramsOf = (e) => { const g = e.portions?.find((p) => p[0] === 'g'); return g ? (e.qty * e.mult) / g[1] : null; };
const amount = (e) => { const g = gramsOf(e); return `${C.showQty(e.qty)} ${e.unit}${g && e.unit !== 'g' && !/\d g\)$/.test(e.unit) ? ` (${r1(g)} g)` : ''}`; };
const macros = (n) => `${r0(n[IDX.protein])}P ${r0(n[IDX.carbs])}C ${r0(n[IDX.fat])}F`;
const dayEntries = (day) => [...S.entries.values()].filter((e) => e.day === day).sort(C.byTime);
const selected = () => [...S.sel].map((id) => S.entries.get(id)).filter(Boolean).sort(C.byTime);
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

let toastT;
const liftToast = () => { const under = sheets.length ? sheets.at(-1).foot : $('#bar'); $('#toast').style.bottom = `calc(var(--kb, 0px) + ${(under?.offsetHeight || 0) + 12}px)`; };
function toast(msg, action) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { t.classList.remove('show'); action.run(); };
  liftToast();
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), action ? 7000 : 3200);
}
const failed = (e) => { console.error(e); toast(`Not saved. ${e?.name === 'QuotaExceededError' ? 'This phone is out of storage.' : e?.message ?? 'Try again.'}`); };

/* ================= saving ================= */
/** Change the log. Nothing on screen changes unless the database confirms the write. */
async function change({ put = [], del = [] }, msg) {
  const undo = { put: [...put.map((e) => e.id), ...del].map((id) => S.entries.get(id)).filter(Boolean), del: put.map((e) => e.id).filter((id) => !S.entries.has(id)) };
  try { await store.write([{ store: 'entries', put, del }]); } catch (e) { failed(e); return false; }
  for (const id of del) { S.entries.delete(id); S.sel.delete(id); }
  for (const e of put) S.entries.set(e.id, e);
  render();
  if (msg) toast(msg, { label: 'Undo', run: () => change(undo).then((ok) => ok && toast('Undone')) });
  return true;
}
async function setKv(k, v) {
  try { await store.write([{ store: 'kv', put: [{ id: k, v }] }]); S.kv[k] = v; return true; } catch (e) { failed(e); return false; }
}
const savePlate = () => setKv('plate', S.plate);

/* ================= day view ================= */
const MAIN = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];
const goalText = (g, u) => (!g ? '' : g.min && g.max ? `/ ${r0(g.min)}\u2013${r0(g.max)}${u}` : g.min ? `/ ${r0(g.min)}${u}` : g.max ? `\u2264 ${r0(g.max)}${u}` : '');
const goalPct = (v, g) => (g && (g.min || g.max) ? Math.min(100, ((v ?? 0) / (g.min || g.max)) * 100) : 0);

function render() { renderHead(); renderDay(); renderBar(); }

function renderHead() {
  const today = C.dayOf(), sun = C.addDays(S.day, -C.toDate(S.day).getDay()), g = goals();
  const week = C.dayRange(sun, C.addDays(sun, 6)).map((d) => {
    const list = dayEntries(d), kcal = C.sumNutrients(list).total[IDX.kcal] ?? 0;
    const pct = g.kcal ? goalPct(kcal, g.kcal) : list.length ? 100 : 0;
    return `<button class="wd${d === today ? ' today' : ''}" data-a="go" data-day="${d}" ${d === S.day ? 'aria-current="date"' : ''} aria-label="${esc(fmtDay(d, { weekday: 'long', month: 'long', day: 'numeric' }))}, ${r0(kcal)} calories"><span>${fmtDay(d, { weekday: 'narrow' })}</span><b style="--p:${pct}">${C.toDate(d).getDate()}</b></button>`;
  }).join('');
  const { total } = C.sumNutrients(dayEntries(S.day));
  const keys = [...MAIN, ...NUTRIENTS.map((x) => x.key).filter((k) => g[k] && !MAIN.includes(k))];
  const any = keys.some((k) => g[k]);
  const sum = keys.map((k) => { const d = NUTRIENTS[IDX[k]], v = total[IDX[k]] ?? 0; return `<span class="m"><span class="k">${k === 'kcal' ? 'Calories' : esc(d.name)}</span><span class="v">${r0(v)}${k === 'kcal' ? '' : `<small class="small">${d.unit}</small>`}</span>${any ? `<span class="g">${goalText(g[k], '')}</span><i style="--p:${goalPct(v, g[k])}"${g[k] ? '' : ' class="none"'}></i>` : ''}</span>`; }).join('');
  $('#head').innerHTML = `<div class="wrap"><div class="top"><button class="ic" data-a="menu" aria-label="Menu">${ic('menu')}</button>
    <label class="title"><h1>${relDay(S.day)}</h1><span class="muted num small">${fmtDay(S.day, { month: 'short', day: 'numeric' })}${kv('done', {})[S.day] ? ' \u2713' : ''}</span><input type="date" id="jump" value="${S.day}" aria-label="Go to date"></label>
    <button class="ic" data-a="export" aria-label="Export for your dietitian">${ic('share')}</button></div>
    <div class="week" id="week">${week}</div><button class="sum" data-a="nutrients" aria-label="All nutrients for this day">${sum}</button></div>`;
}

function renderDay() {
  const list = dayEntries(S.day), today = S.day === C.dayOf(), nowH = new Date().getHours(), byH = new Map();
  for (const e of list) { const h = Math.floor(e.min / 60); (byH.get(h) ?? byH.set(h, []).get(h)).push(e); }
  const full = kv('allHours', false), moving = !!S.mode, out = [];
  for (let h = 0; h < 24; h++) {
    const es = byH.get(h) ?? [];
    if (!es.length && !full && (h < 6 || h > 22) && !(today && h === nowH)) continue;
    const label = C.time12(h * 60).replace(':00', ''), n = C.sumNutrients(es).total;
    out.push(`<section class="hour${es.length ? ' has' : ''}${today && h === nowH ? ' now' : ''}" id="h${h}">
      <button class="h" data-a="hour" data-h="${h}" ${es.length ? '' : 'tabindex="-1"'} aria-label="${es.length ? `Select everything at ${label}` : label}">${label}</button>
      <span class="ht">${es.length ? `${r0(n[IDX.kcal] ?? 0)} kcal \u00b7 ${macros(n)}` : ''}</span>
      <button class="add${moving ? ' paste' : ''}" data-a="${moving ? 'pasteHour' : 'addHour'}" data-h="${h}" aria-label="${moving ? (S.mode === 'move' ? 'Move here' : 'Paste') : 'Add food'} at ${label}">${ic(moving ? 'paste' : 'plus')}</button>
      ${es.length ? `<div class="tiles">${es.map(tile).join('')}</div>` : ''}</section>`);
  }
  $('#day').innerHTML = `<div class="wrap">${notes(list)}${out.join('')}</div>`;
}
function tile(e) {
  const n = C.nutrientsOf(e), on = S.sel.has(e.id);
  return `<div class="tile${on ? ' sel' : ''}" data-id="${e.id}"><button class="body" data-a="pick" aria-pressed="${on}"><span class="n">${esc(C.csvName(e))}</span><span class="d">${C.time12(e.min)} \u00b7 ${macros(n)}</span></button>
    <button class="q" data-a="edit" aria-label="Edit ${esc(e.name)}, ${esc(amount(e))}"><b>${r0(n[IDX.kcal])}</b><span>${esc(C.showQty(e.qty))} ${esc(e.unit)}</span></button></div>`;
}
function notes(list) {
  const out = [], last = kv('lastBackup', 0), days = (Date.now() - last) / 864e5;
  if (isIos && !standalone && !kv('hideInstall')) out.push(`<div class="note"><span><strong>Add this to your Home Screen before you log anything.</strong> In Safari, tap Share, then Add to Home Screen, and open it from there. Safari can erase a website\u2019s data after 7 days without a visit, and the Home Screen app keeps its own separate log.</span><span><button class="btn" data-a="hideInstall">Hide this</button></span></div>`);
  if (S.entries.size >= 25 && days > 14) out.push(`<div class="note"><span><strong>Back up your log.</strong> It only exists on this phone${last ? `, and your last backup was ${Math.floor(days)} days ago` : ''}.</span><span><button class="btn" data-a="backup">Save a backup</button></span></div>`);
  if (S.usda === 'failed') out.push(`<div class="note"><span>The food database didn\u2019t load. Your log is fine.</span><span><button class="btn" data-a="retryDb">Try again</button></span></div>`);
  return out.join('');
}

function renderBar() {
  const es = selected(), n = C.sumNutrients(es).total;
  const sum = `${es.length} selected \u00b7 ${r0(n[IDX.kcal] ?? 0)} kcal \u00b7 ${r0(n[IDX.protein] ?? 0)} g protein`;
  let html;
  if (S.mode && es.length) {
    const move = S.mode === 'move', b = (a, t, p) => `<button class="btn${p ? ' primary' : ''}" data-a="${a}">${t}</button>`;
    html = `<div class="selhead"><span><b>${move ? 'Moving' : 'Copied'} ${plural(es.length, 'food')}.</b> <span class="muted">Tap an hour, or:</span></span><button class="btn text" data-a="clear">Cancel</button></div>
      <div class="acts">${b('toDay', `${move ? 'Move' : 'Paste'} to ${relDay(S.day).toLowerCase() === 'today' ? 'today' : esc(fmtDay(S.day, { weekday: 'short', month: 'short', day: 'numeric' }))}`, 1)}${move ? '' : b('multi', 'Paste and keep copying')}${b('toNow', 'To now')}${S.day === C.dayOf() ? '' : b('toToday', 'To today')}${b('toTomorrow', 'To tomorrow')}${b('toWhen', 'Date and time\u2026')}${move ? '' : b('toDates', 'Several days\u2026')}</div>`;
  } else if (es.length) {
    const b = (a, t, c = '') => `<button class="btn ${c}" data-a="${a}">${t}</button>`;
    html = `<div class="selhead"><span class="num small">${sum}</span><button class="btn text" data-a="clear">Done</button></div><div class="acts">${b('copy', 'Copy', 'primary')}${b('move', 'Move')}${b('time', 'Change time')}${b('viewSel', 'Nutrients')}${b('saveMeal', 'Save as meal')}${b('remove', 'Delete', 'danger')}</div>`;
  } else {
    const p = S.plate.length;
    html = `<div class="find"><button class="s" data-a="add">${ic('search')}<span>${p ? `${plural(p, 'food')} waiting on your plate` : 'Search for a food'}</span></button><button class="ic" data-a="scan" aria-label="Scan a barcode">${ic('scan')}</button><button class="ic" data-a="quick" aria-label="Quick add">${ic('bolt')}</button></div>`;
  }
  $('#bar').innerHTML = `<div class="wrap">${html}</div>`;
  if (!sheets.length) liftToast();
}

/* ================= sheets ================= */
const sheets = [];
function sheet({ title, body, foot = '', full = false, onClose, cls = '' }) {
  const el = document.createElement('div'), from = document.activeElement;
  $('#toast').classList.remove('show'); // never cover a new sheet's buttons
  el.className = `sheet ${full ? 'full' : ''} ${cls}`; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="shade" data-a="close"></div><div class="panel"><div class="sh"><h2 tabindex="-1">${esc(title)}</h2><button class="ic" data-a="close" aria-label="Close">${ic('x')}</button></div><div class="sb">${body}</div><div class="sf" ${foot ? '' : 'hidden'}>${foot}</div></div>`;
  (sheets.at(-1)?.el ?? $('#main')).inert = true;
  $('#sheets').append(el); document.body.style.overflow = 'hidden';
  const s = { el, body: $('.sb', el), foot: $('.sf', el), onClose, from }; sheets.push(s);
  el._sheet = s; $('h2', el).focus({ preventScroll: true });
  return s;
}
function closeSheet(s = sheets.at(-1)) {
  const i = sheets.indexOf(s); if (i < 0) return;
  for (const x of sheets.splice(i).reverse()) { x.el.remove(); x.onClose?.(); }
  (sheets.at(-1)?.el ?? $('#main')).inert = false;
  if (!sheets.length) document.body.style.overflow = '';
  if (s.from?.isConnected) s.from.focus({ preventScroll: true });
}
const closeAll = () => { if (sheets.length) closeSheet(sheets[0]); };

/* ---------- items (a food with an amount) ---------- */
const lastUse = (src) => { let best = null; for (const e of S.entries.values()) if (e.src === src && (!best || (e.seq ?? 0) > (best.seq ?? 0))) best = e; return best; };
function makeItem(food) {
  const portions = food.portions?.length ? food.portions : [['serving', 1]], last = lastUse(food.src);
  const keep = last && portions.find((p) => p[0] === last.unit), p = keep ?? portions[0];
  return { src: food.src, name: food.name, brand: food.brand || '', cat: food.cat || 'Custom', n: food.n, portions, qty: keep ? last.qty : p[0] === 'g' ? 100 : 1, unit: p[0], mult: p[1], barcode: food.barcode || '' };
}
const foodOf = (e) => S.foods.get(e.src) ?? { src: e.src, name: e.name, brand: e.brand, cat: e.cat, n: e.n, portions: e.portions, barcode: e.barcode };
const toEntry = (it, day, min, group = null) => ({ id: uid(), day, min, group, src: it.src, name: it.name, brand: it.brand, cat: it.cat, n: it.n, portions: it.portions, qty: it.qty, unit: it.unit, mult: it.mult, barcode: it.barcode, seq: nextSeq() });

/* ---------- add food ---------- */
function openAdd({ day = S.day, min = null, tab = 'search' } = {}) {
  S.sel.clear(); S.mode = null; renderBar();
  const today = C.dayOf();
  S.add = { day, min: min ?? C.minOf(), auto: min == null && day === today, tab, q: '', online: null };
  const s = sheet({ title: 'Add food', full: true, body: '', foot: '', onClose: () => { S.add = null; renderBar(); } });
  S.add.sheet = s; drawAdd(); if (tab === 'search') $('#q')?.focus();
}
const addMin = () => (S.add.auto ? C.minOf() : S.add.min);
function drawAdd() {
  const a = S.add, s = a.sheet, seg = [['search', 'Search'], ['quick', 'Quick add'], ['mine', 'My foods']];
  s.body.innerHTML = `<div class="row"><div class="seg grow">${seg.map(([k, t]) => `<button data-a="tab" data-k="${k}" aria-pressed="${a.tab === k}">${t}</button>`).join('')}</div><button class="ic" data-a="scan" aria-label="Scan a barcode">${ic('scan')}</button></div><div id="tabbody" style="display:grid;gap:14px"></div>`;
  if (a.tab === 'quick') {
    $('#tabbody').innerHTML = `<label class="f">Name (optional)<input id="qa-name" placeholder="Quick Add" autocomplete="off"></label><div class="two">${[['kcal', 'Calories'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'], ['fiber', 'Fiber (g)']].map(([k, t]) => `<label class="f">${t}<input data-q="${k}" inputmode="decimal" autocomplete="off"></label>`).join('')}</div><p class="muted small">Your dietitian sees blanks for anything you leave empty, not zeros.</p><button class="btn primary" data-a="quickPlate">Add to plate</button>`;
  } else {
    $('#tabbody').innerHTML = `<input id="q" type="search" placeholder="${a.tab === 'mine' ? 'Search my foods and meals' : 'Food or brand'}" aria-label="Search" autocomplete="off" autocorrect="off" enterkeyhint="search" value="${esc(a.q)}"><div id="res" style="display:grid;gap:14px"></div>`;
    drawResults();
  }
  drawPlateBar();
}
function drawPlateBar() {
  const a = S.add, f = a.sheet.foot, p = S.plate, n = C.sumNutrients(p).total; f.hidden = false;
  f.innerHTML = `<button class="btn" data-a="plateTime" aria-label="Change when this is logged">${esc(when(a.day, addMin()))}</button><button class="btn" data-a="plate" ${p.length ? '' : 'disabled'} aria-label="View plate">${p.length ? `${r0(n[IDX.kcal] ?? 0)} kcal` : 'Plate'}</button><button class="btn primary" data-a="logPlate" ${p.length ? '' : 'disabled'}>${p.length ? `Log ${plural(p.length, 'food')}` : 'Log'}</button>`;
}
let pool = [];
const li = (food, sub) => { const i = pool.push(food) - 1; return `<div class="li"><button class="t" data-a="food" data-i="${i}"><span class="n">${esc(food.items ? food.name : C.csvName(food))}</span><span class="d">${esc(sub)}</span></button><button class="p" data-a="plus" data-i="${i}" aria-label="Add ${esc(food.name)} to plate">${ic('plus')}</button></div>`; };
const section = (t, rows) => (rows.length ? `<p class="sec">${t}</p><div class="list">${rows.join('')}</div>` : '');
const subFor = (food) => { const it = makeItem(food), n = C.nutrientsOf(it); return `${amount(it)} \u00b7 ${r0(n[IDX.kcal])} kcal \u00b7 ${macros(n)}`; };
function history() {
  const m = new Map(); for (const e of [...S.entries.values()].sort((x, y) => (y.seq ?? 0) - (x.seq ?? 0))) { if (e.src === 'quick') continue; const h = m.get(e.src) ?? m.set(e.src, { food: foodOf(e), n: 0, near: 0 }).get(e.src); h.n++; const d = Math.abs(e.min - addMin()); if (Math.min(d, 1440 - d) <= 90) h.near++; }
  return [...m.values()];
}
function drawResults() {
  const a = S.add, box = $('#res'); if (!box) return; pool = [];
  const q = a.q.trim(), hist = history(), favs = kv('favs', {}), key = (f) => f.src, seen = new Set(), fresh = (f) => !seen.has(key(f)) && seen.add(key(f));
  const custom = [...S.foods.values()].filter((f) => f.src.startsWith('custom:')).sort((x, y) => x.name.localeCompare(y.name)), meals = [...S.meals.values()].sort((x, y) => x.name.localeCompare(y.name));
  const mealSub = (m) => `${plural(m.items.length, 'food')} \u00b7 ${r0(C.sumNutrients(m.items).total[IDX.kcal] ?? 0)} kcal`;
  let h = '';
  if (a.tab === 'mine') {
    const ok = (t) => !q || F.matches(t, q);
    h = section('Meals', meals.filter((m) => ok(m.name)).map((m) => li(m, mealSub(m)))) + section('Custom foods', custom.filter((f) => ok(`${f.brand} ${f.name}`)).map((f) => li(f, subFor(f))));
    h = `<button class="btn" data-a="newFood">New food from a label</button>${h || '<p class="muted small">Foods you enter from a label, and meals you save from your log, show up here.</p>'}`;
  } else if (!q) {
    const fav = Object.values(favs).map((f) => S.foods.get(f.src) ?? f).filter(fresh);
    const near = hist.filter((x) => x.near > 1).sort((x, y) => y.near - x.near).map((x) => x.food).filter(fresh).slice(0, 6);
    const recent = hist.map((x) => x.food).filter(fresh).slice(0, 20);
    h = section('Favorites', fav.map((f) => li(f, subFor(f)))) + section('Often around this time', near.map((f) => li(f, subFor(f)))) + section('Meals', meals.slice(0, 5).map((m) => li(m, mealSub(m)))) + section('Recent', recent.map((f) => li(f, subFor(f))));
    h ||= '<p class="muted small">Search 8,789 foods from the USDA database. Foods you log will show up here for one-tap logging.</p>';
  } else {
    const ok = (f) => F.matches(`${f.brand ?? ''} ${f.name}`, q);
    h = section('From your history', hist.filter((x) => ok(x.food)).sort((x, y) => y.n - x.n).map((x) => x.food).filter(fresh).slice(0, 8).map((f) => li(f, subFor(f))))
      + section('Custom', [...meals.filter((m) => F.matches(m.name, q)).map((m) => li(m, mealSub(m))), ...custom.filter(ok).filter(fresh).map((f) => li(f, subFor(f)))]);
    if (S.usda === 'ready') h += section('Common foods', F.searchUsda(q).map(F.usdaFood).filter(fresh).map((f) => li(f, subFor(f))));
    else h += `<p class="muted small">${S.usda === 'loading' ? 'Loading the food database\u2026' : 'The food database didn\u2019t load.'}</p>`;
    const o = a.online?.q === q ? a.online : null;
    if (o?.foods) h += section('Brands', o.foods.filter(fresh).map((f) => li(f, subFor(f)))) || '<p class="muted small">No brands matched.</p>';
    if (o?.error) h += `<p class="err">${esc(o.error)}</p>`;
    if (!o?.foods) h += `<button class="btn" data-a="online" ${o?.busy ? 'disabled' : ''}>${o?.busy ? 'Searching brands\u2026' : `Search brands for \u201c${esc(q)}\u201d`}</button>`;
    h += `<button class="btn" data-a="newFood">Enter it from the label</button>`;
  }
  box.innerHTML = h;
}
const onlineError = (e) => (e?.message === 'limit' ? 'The free USDA lookup limit was reached. Try again in an hour, add your own free key in Settings, or enter the food from its label.' : navigator.onLine === false ? 'You\u2019re offline. Common foods and your own foods still work.' : 'The brand lookup didn\u2019t respond. Try again, or enter the food from its label.');
async function runOnline() {
  const a = S.add, q = a.q.trim(); a.online = { q, busy: true }; drawResults();
  try { a.online = { q, foods: await F.searchOnline(q, kv('fdcKey')) }; } catch (e) { a.online = { q, error: onlineError(e) }; }
  if (S.add === a) drawResults();
}
async function toPlate(items) { S.plate.push(...items.map((i) => ({ ...i, pid: uid() }))); await savePlate(); drawPlateBar(); toast(items.length === 1 ? `${items[0].name.slice(0, 40)} is on your plate` : `${plural(items.length, 'food')} added to your plate`); }
async function rememberOnline(items) { const put = items.filter((i) => /^(fdc|off):/.test(i.src) && !S.foods.has(i.src)).map((i) => ({ id: i.src, src: i.src, name: i.name, brand: i.brand, cat: i.cat, n: i.n, portions: i.portions, barcode: i.barcode })); if (put.length) { await store.write([{ store: 'foods', put }]); for (const f of put) S.foods.set(f.id, f); } }
async function logItems(items, day, min, group) {
  try { await rememberOnline(items); } catch (e) { failed(e); return false; }
  const ok = await change({ put: items.map((i) => toEntry(i, day, min, group)) }, `Logged ${plural(items.length, 'food')} at ${C.time12(min)}`);
  if (ok) navigator.storage?.persist?.().catch(() => {});
  return ok;
}

/* ---------- food detail: add, plate item, or logged entry ---------- */
const chart = (n, e) => GROUP_ORDER.map((g) => `<p class="sec">${g}</p><div class="list">${NUTRIENTS.map((d, i) => (d.group !== g ? '' : `<div class="nt"><span>${esc(d.name)}</span><span class="v">${n[i] == null ? '<span class="muted">no data</span>' : `${C.fmt2(n[i])} ${d.unit}`}</span>${e?.(d, i) ?? ''}</div>`)).join('')}</div>`).join('');
function openDetail(item, kind) {
  const it = { ...item }, entry = kind === 'entry', fav = () => !!kv('favs', {})[it.src];
  const units = it.portions?.length ? it.portions.map((p) => [...p]) : [['serving', 1]];
  if (!units.some((p) => p[0] === it.unit)) units.unshift([it.unit, it.mult]);
  const bodyHtml = `<p class="muted small">${esc([it.cat, it.src.startsWith('usda:') ? 'USDA database' : it.src.startsWith('fdc:') ? 'USDA branded foods, from the label' : it.src.startsWith('off:') ? 'Open Food Facts, check against the label' : it.src === 'quick' ? 'Quick add' : 'Your food'].filter(Boolean).join(' \u00b7 '))}</p>
    <div class="qty"><input id="d-qty" inputmode="decimal" aria-label="Amount" autocomplete="off" value="${C.showQty(it.qty)}"><select id="d-unit" aria-label="Unit">${units.map((p, i) => { const g = units.find((x) => x[0] === 'g'); return `<option value="${i}" ${p[0] === it.unit ? 'selected' : ''}>${esc(p[0])}${g && !/^(g|oz)$/.test(p[0]) && !/\d g\)$/.test(p[0]) ? ` (${r1(p[1] / g[1])} g)` : ''}</option>`; }).join('')}</select></div>
    <div class="live" id="d-live"></div><p class="err" id="d-err" hidden></p>
    ${entry ? `<div class="two"><label class="f">Date<input type="date" id="d-day" value="${it.day}"></label><label class="f">Time<input type="time" id="d-time" value="${C.time24(it.min)}"></label></div><label class="f">Meal in the export<select id="d-group"><option value="">By time of day (${esc(C.groupAt(it.min, bounds()))})</option>${C.GROUPS.map((g) => `<option ${it.group === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
    <div class="row" style="flex-wrap:wrap"><button class="btn" data-x="fav" ${it.src === 'quick' ? 'hidden' : ''}></button>${it.src.startsWith('custom:') && S.foods.has(it.src) ? '<button class="btn" data-x="editFood">Edit food</button>' : ''}${kind === 'food' ? '' : '<button class="btn danger" data-x="del">Delete</button>'}</div>
    <details><summary>All nutrients in this amount</summary><div id="d-all" style="display:grid;gap:14px"></div></details>`;
  const s = sheet({ title: C.csvName(it), body: bodyHtml, foot: entry ? '<button class="btn primary" data-x="save">Save</button>' : kind === 'plate' ? '<button class="btn primary" data-x="save">Update</button>' : '<button class="btn" data-x="log">Log now</button><button class="btn primary" data-x="plate">Add to plate</button>' });
  const q = (x) => $(x, s.el);
  const read = () => { const v = C.parseQty(q('#d-qty').value), p = units[+q('#d-unit').value]; if (!v) return null; it.qty = v; [it.unit, it.mult] = p; return it; };
  const live = () => {
    const ok = !!read(), n = ok ? C.nutrientsOf(it) : null;
    q('#d-live').innerHTML = [['kcal', 'kcal'], ['protein', 'protein'], ['carbs', 'carbs'], ['fat', 'fat'], ['fiber', 'fiber']].map(([k, t]) => `<div><b>${n ? (k === 'kcal' ? r0(n[IDX[k]]) : r1(n[IDX[k]])) : '\u2013'}</b><span>${t}</span></div>`).join('');
    q('#d-err').hidden = ok; q('#d-err').textContent = ok ? '' : 'Enter an amount above zero, like 1.5 or 1/2.';
    s.foot.querySelectorAll('button').forEach((b) => { b.disabled = !ok; }); if (n) q('#d-all').innerHTML = chart(n);
    q('[data-x=fav]').textContent = fav() ? 'Remove favorite' : 'Add to favorites';
  };
  live(); s.el.addEventListener('input', live);
  q('#d-qty').addEventListener('focus', (ev) => ev.target.select()); q('#d-qty').focus();
  s.el.addEventListener('click', async (ev) => {
    const x = ev.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'fav') { const f = { ...kv('favs', {}) }; if (f[it.src]) delete f[it.src]; else f[it.src] = foodOf(it); await setKv('favs', f); live(); if (S.add) drawResults(); return; }
    if (x === 'editFood') { closeSheet(s); openFoodForm(S.foods.get(it.src)); return; }
    if (x === 'del') { if (entry) { closeSheet(s); await change({ del: [it.id] }, 'Deleted'); } else { S.plate = S.plate.filter((p) => p.pid !== it.pid); await savePlate(); closeSheet(s); refreshPlate(); } return; }
    if (!read()) return;
    if (x === 'plate') { closeSheet(s); await toPlate([it]); }
    if (x === 'log') { const a = S.add; if (await logItems([it], a.day, addMin())) { closeSheet(s); if (!S.plate.length) closeAll(); S.day = a.day; render(); } }
    if (x === 'save' && kind === 'plate') { S.plate = S.plate.map((p) => (p.pid === it.pid ? it : p)); await savePlate(); closeSheet(s); refreshPlate(); }
    if (x === 'save' && entry) {
      const day = q('#d-day').value, min = C.parseTime(q('#d-time').value);
      if (!C.isDay(day) || min == null) { q('#d-err').hidden = false; q('#d-err').textContent = 'Pick a date and a time.'; return; }
      if (await change({ put: [{ ...it, day, min, group: q('#d-group').value || null }] }, 'Saved')) closeSheet(s);
    }
  });
}

/* ---------- plate ---------- */
let plateSheet = null;
const plateRows = () => S.plate.map((p) => { const n = C.nutrientsOf(p); return `<div class="li"><button class="t" data-a="plateItem" data-id="${p.pid}"><span class="n">${esc(C.csvName(p))}</span><span class="d">${esc(amount(p))} \u00b7 ${r0(n[IDX.kcal])} kcal \u00b7 ${macros(n)}</span></button><button class="p" data-a="plateDel" data-id="${p.pid}" aria-label="Remove ${esc(p.name)}">${ic('x')}</button></div>`; }).join('');
function openPlate() { plateSheet = sheet({ title: 'Your plate', body: '<div id="pl"></div>', foot: '<button class="btn danger" data-a="plateClear">Clear</button><button class="btn primary" data-a="logPlate"></button>', onClose: () => { plateSheet = null; } }); refreshPlate(); }
function refreshPlate() {
  if (S.add) drawPlateBar(); else renderBar();
  if (!plateSheet) return; if (!S.plate.length) { closeSheet(plateSheet); return; }
  const n = C.sumNutrients(S.plate).total;
  $('#pl').innerHTML = `<div class="live" style="margin-bottom:12px">${[['kcal', 'kcal'], ['protein', 'protein'], ['carbs', 'carbs'], ['fat', 'fat'], ['fiber', 'fiber']].map(([k, t]) => `<div><b>${r0(n[IDX[k]])}</b><span>${t}</span></div>`).join('')}</div><div class="list">${plateRows()}</div>`;
  $('[data-a=logPlate]', plateSheet.el).textContent = `Log ${plural(S.plate.length, 'food')}`;
}

/* ---------- custom food from a label ---------- */
const LABEL = ['kcal', 'fat', 'sat', 'trans', 'cholesterol', 'sodium', 'carbs', 'fiber', 'solFiber', 'insolFiber', 'sugars', 'addedSugars', 'protein', 'vitD', 'calcium', 'iron', 'potassium'];
function openFoodForm(food, preset = {}) {
  const f = food ?? preset, rest = NUTRIENTS.filter((d) => !LABEL.includes(d.key) && !d.derived), by = Object.fromEntries(NUTRIENTS.map((d) => [d.key, d]));
  const inp = (d) => `<label class="f">${esc(d.key === 'kcal' ? 'Calories' : d.name)}${d.key === 'kcal' ? '' : ` (${d.unit})`}<input inputmode="decimal" autocomplete="off" data-n="${d.key}" value="${f.n?.[IDX[d.key]] ?? ''}"></label>`;
  const s = sheet({ title: food ? 'Edit food' : 'New food', full: true, foot: `${food ? '<button class="btn danger" data-x="del">Delete</button>' : ''}<button class="btn primary" data-x="save">Save food</button>`, body: `
    <label class="f">Name<input id="f-name" autocomplete="off" value="${esc(f.name ?? '')}"></label>
    <div class="two"><label class="f">Brand (optional)<input id="f-brand" autocomplete="off" value="${esc(f.brand ?? '')}"></label><label class="f">Type<select id="f-cat">${['Custom', 'Supplements', 'Beverages'].map((c) => `<option ${f.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
    <div class="two"><label class="f">One serving is called<input id="f-unit" autocomplete="off" placeholder="scoop, capsule, cup" value="${esc(f.unitName ?? '')}"></label><label class="f">Weight of one serving (g)<input id="f-g" inputmode="decimal" autocomplete="off" placeholder="optional" value="${f.unitG ?? ''}"></label></div>
    <label class="f">Barcode (optional)<input id="f-code" inputmode="numeric" autocomplete="off" value="${esc(f.barcode ?? '')}"></label>
    <p class="sec">Amounts in one serving, copied from the label</p><div class="two">${LABEL.map((k) => inp(by[k])).join('')}</div>
    <details><summary>More nutrients (B vitamins, omega-3, amino acids\u2026)</summary><div class="two">${rest.map(inp).join('')}</div></details>
    <p class="muted small">Leave blank what the label doesn\u2019t list. Blank means \u201cno data\u201d, zero means zero.${food ? ' Foods you already logged keep the numbers they were logged with.' : ''}</p><p class="err" id="f-err" role="alert" hidden></p>` });
  const q = (x) => $(x, s.el);
  s.el.addEventListener('click', async (ev) => {
    const x = ev.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'del') { try { await store.write([{ store: 'foods', del: [food.id] }]); S.foods.delete(food.id); const fv = { ...kv('favs', {}) }; if (fv[food.id]) { delete fv[food.id]; await setKv('favs', fv); } } catch (e) { failed(e); return; } closeSheet(s); if (S.add) drawResults(); toast('Food deleted. Past entries are unchanged.'); return; }
    const err = (m, el) => { q('#f-err').hidden = false; q('#f-err').textContent = m; el?.focus(); };
    const name = C.cleanName(q('#f-name').value), n = F.emptyNutrients(); if (!name) return err('Give the food a name.', q('#f-name'));
    for (const el of s.el.querySelectorAll('[data-n]')) { const v = el.value.trim().replace(',', '.'); if (v === '') continue; if (!/^(\d+\.?\d*|\.\d+)$/.test(v)) return err(`\u201c${el.value}\u201d isn\u2019t a number.`, el); n[IDX[el.dataset.n]] = Number(v); }
    if (n.every((v) => v == null)) return err('Enter at least one nutrient from the label.', q('[data-n=kcal]'));
    withNetCarbs(n);
    const gt = q('#f-g').value.trim(), g = gt ? C.parseQty(gt) : null; if (gt && !g) return err('The serving weight isn\u2019t a number.', q('#f-g'));
    const unitName = C.cleanName(q('#f-unit').value) || 'serving', id = food?.id ?? `custom:${uid()}`;
    const rec = { id, src: id, name, brand: C.cleanName(q('#f-brand').value), cat: q('#f-cat').value, barcode: q('#f-code').value.replace(/\D/g, ''), unitName, unitG: g, n, portions: [[unitName === 'g' ? 'serving' : unitName, 1], ...(g ? [['g', 1 / g], ['oz', 28.349523 / g]] : [])] };
    try { await store.write([{ store: 'foods', put: [rec] }]); } catch (e) { failed(e); return; }
    S.foods.set(id, rec); closeSheet(s); if (S.add) drawResults(); toast('Food saved'); if (!food && S.add) openDetail(makeItem(rec), 'food');
  });
}

/* ---------- barcode ---------- */
let zx;
const loadZxing = () => (zx ??= new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'vendor/zxing.min.js'; t.onload = () => ok(window.ZXing); t.onerror = () => { zx = null; no(new Error('scanner')); }; document.head.append(t); }));
/** UPC-E is a shortened UPC-A; databases store the full number. */
export function fullCode(code, format) {
  const d = String(code).replace(/\D/g, ''); if (!(d.length === 8 && /upc_?e/i.test(String(format)))) return d;
  const [n, a, b, c, e, f, x, k] = d; const m = x <= '2' ? `${a}${b}${x}0000${c}${e}${f}` : x === '3' ? `${a}${b}${c}00000${e}${f}` : x === '4' ? `${a}${b}${c}${e}00000${f}` : `${a}${b}${c}${e}${f}0000${x}`; return n + m + k;
}
function openScan() {
  if (!S.add) openAdd({ tab: 'search' }); document.activeElement?.blur();
  let stream = null, timer = null, done = false, reader = null;
  const stop = () => { done = true; clearInterval(timer); reader?.reset?.(); stream?.getTracks().forEach((t) => t.stop()); };
  const s = sheet({ title: 'Scan a barcode', onClose: stop, body: `<video id="cam" playsinline muted></video><p class="muted small" id="scan-msg" role="status">Starting the camera\u2026</p><div class="row"><input id="code" class="grow" inputmode="numeric" placeholder="Or type the number" aria-label="Barcode number" autocomplete="off"><button class="btn" data-x="find">Look up</button></div>` });
  const msg = (t) => { const m = $('#scan-msg', s.el); if (m) m.textContent = t; };
  const found = async (code) => {
    if (done || !code) return; done = true; clearInterval(timer); msg(`Looking up ${code}\u2026`);
    const mine = [...S.foods.values()].find((f) => f.barcode && F.bareCode(f.barcode) === F.bareCode(code));
    try {
      const food = mine ?? await F.lookupBarcode(code, kv('fdcKey')); if (!sheets.includes(s)) return; closeSheet(s);
      if (food) openDetail(makeItem(food), 'food'); else { toast('That barcode isn\u2019t in either database. Enter it once and it\u2019ll scan next time.'); openFoodForm(null, { barcode: code }); }
    } catch (e) { done = false; msg(onlineError(e)); }
  };
  s.el.addEventListener('click', (ev) => { if (ev.target.closest('[data-x=find]')) { const c = $('#code', s.el).value.replace(/\D/g, ''); if (c.length < 8) msg('A barcode has 8 to 14 digits.'); else { done = false; found(c); } } });
  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (!sheets.includes(s)) { stop(); return; }
      const v = $('#cam', s.el); v.srcObject = stream; await v.play(); msg('Point the camera at the barcode.');
      const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats().catch(() => [])).includes('ean_13')) {
        const det = new window.BarcodeDetector({ formats }); timer = setInterval(async () => { if (done) return; const [r] = await det.detect(v).catch(() => []); if (r) found(fullCode(r.rawValue, r.format)); }, 200);
      } else {
        const Z = await loadZxing(); if (!sheets.includes(s)) return;
        const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]], [Z.DecodeHintType.TRY_HARDER, true]]);
        const core = new Z.MultiFormatReader(); core.setHints(hints); const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
        timer = setInterval(() => {
          if (done || !v.videoWidth) return; cv.width = v.videoWidth; cv.height = v.videoHeight; cx.drawImage(v, 0, 0);
          try { const r = core.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv)))); found(fullCode(r.getText(), Z.BarcodeFormat[r.getBarcodeFormat()])); } catch { /* no barcode in this frame */ } finally { core.reset(); }
        }, 220);
      }
    } catch (e) { msg(e?.name === 'NotAllowedError' ? 'Camera access is off for this site. You can type the number instead.' : 'The camera isn\u2019t available. You can type the number instead.'); }
  })();
}

/* ---------- day nutrients ---------- */
function openNutrients(entries, title) {
  const { total, count, foods } = C.sumNutrients(entries), g = goals();
  const top = (i) => entries.map((e) => [C.nutrientsOf(e)[i], e.name]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1].split(',').slice(0, 2).join(',')).join('; ');
  sheet({ title, full: true, body: foods ? `<p class="muted small">\u201cNo data\u201d means none of these foods lists that nutrient. Where only some do, the real total may be higher.</p>${chart(total, (d, i) => { const gl = g[d.key], t = top(i); return `${gl ? `<i style="--p:${goalPct(total[i], gl)}"></i>` : ''}<small>${[gl ? `Goal ${goalText(gl, ' ' + d.unit).replace(/^\/ /, '')}` : '', count[i] && count[i] < foods ? `data for ${count[i]} of ${foods} foods` : '', t ? `Most from ${esc(t)}` : ''].filter(Boolean).join(' \u00b7 ')}</small>`; })}` : '<p class="muted">Nothing logged yet.</p>' });
}

/* ---------- time and date pickers ---------- */
function pickWhen(title, day, min, label, done) {
  const s = sheet({ title, body: `<div class="two"><label class="f">Date<input type="date" id="w-day" value="${day}"></label><label class="f">Time<input type="time" id="w-time" value="${C.time24(min)}"></label></div>`, foot: `<button class="btn primary" data-x="ok">${label}</button>` });
  s.el.addEventListener('click', (ev) => { if (!ev.target.closest('[data-x=ok]')) return; const d = $('#w-day', s.el).value, m = C.parseTime($('#w-time', s.el).value); if (!C.isDay(d) || m == null) return toast('Pick a date and a time.'); closeSheet(s); done(d, m); });
}
function pickDates(done) {
  const chosen = new Set(); let month = C.dayOf().slice(0, 7);
  const s = sheet({ title: 'Paste to several days', body: '<div id="cal"></div>', foot: '<button class="btn primary" data-x="ok" disabled>Choose days</button>' });
  const draw = () => {
    const first = `${month}-01`, pad = C.toDate(first).getDay(), t = C.dayOf(), days = []; for (let d = first; d.startsWith(month); d = C.addDays(d, 1)) days.push(d);
    $('#cal', s.el).innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:8px"><button class="ic" data-x="prev" aria-label="Previous month">${ic('left')}</button><b>${fmtDay(first, { month: 'long', year: 'numeric' })}</b><button class="ic" data-x="next" aria-label="Next month">${ic('right')}</button></div><div class="cal">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x) => `<span>${x}</span>`).join('')}${'<i></i>'.repeat(pad)}${days.map((d) => `<button data-d="${d}" class="${d === t ? 'today' : ''}" aria-pressed="${chosen.has(d)}" aria-label="${fmtDay(d, { month: 'long', day: 'numeric' })}">${+d.slice(8)}</button>`).join('')}</div>`;
    const b = $('[data-x=ok]', s.el); b.disabled = !chosen.size; b.textContent = chosen.size ? `Paste to ${plural(chosen.size, 'day')}` : 'Choose days';
  };
  draw();
  s.el.addEventListener('click', (ev) => {
    const d = ev.target.closest('[data-d]')?.dataset.d, x = ev.target.closest('[data-x]')?.dataset.x;
    if (d) { if (chosen.has(d)) chosen.delete(d); else chosen.add(d); draw(); }
    if (x === 'prev') { month = C.addDays(`${month}-01`, -1).slice(0, 7); draw(); } if (x === 'next') { month = C.addDays(`${month}-28`, 5).slice(0, 7); draw(); }
    if (x === 'ok' && chosen.size) { closeSheet(s); done([...chosen].sort()); }
  });
}

/* ---------- paste and move ---------- */
async function drop(targets, { keep = false, label } = {}) {
  const es = selected(); if (!es.length) return;
  const put = S.mode === 'move' ? es.map((e) => C.placed(e, targets[0])) : targets.flatMap((t) => es.map((e) => ({ ...C.placed(e, t), id: uid(), seq: nextSeq() })));
  const verb = S.mode === 'move' ? 'Moved' : 'Pasted';
  if (!(await change({ put }, `${verb} ${plural(es.length, 'food')} ${label}`))) return;
  if (!keep) { S.sel.clear(); S.mode = null; } render();
}
const dayLabel = (d) => `to ${relDay(d) === 'Today' ? 'today' : relDay(d) === 'Tomorrow' ? 'tomorrow' : fmtDay(d, { weekday: 'short', month: 'short', day: 'numeric' })}`;

/* ---------- export ---------- */
function openExport() {
  const t = C.dayOf(), o = { preset: '7', from: C.addDays(t, -6), to: t, daily: true, servings: true, nutrients: true, groups: false, ...kv('exportOpts', {}) };
  if (o.preset !== 'custom') { o.to = t; }
  const s = sheet({ title: 'Export for your dietitian', full: true, body: '<div id="ex" style="display:grid;gap:14px"></div>' });
  const first = [...S.entries.values()].reduce((m, e) => (e.day < m ? e.day : m), t);
  let files = [];
  const draw = () => {
    if (o.preset !== 'custom') { o.to = t; o.from = o.preset === 'all' ? first : C.addDays(t, -(+o.preset - 1)); }
    const es = [...S.entries.values()].filter((e) => e.day >= o.from && e.day <= o.to), days = new Set(es.map((e) => e.day)), span = C.dayRange(o.from, o.to), gaps = span.filter((d) => !days.has(d)), opt = { bounds: bounds() };
    files = []; let bad = [];
    try {
      const daily = o.daily ? C.dailyCsv(es, o.from, o.to, { ...opt, groups: o.groups, completed: kv('done', {}) }) : null, servings = o.servings ? C.servingsCsv(es, o.from, o.to, { ...opt, nutrients: o.nutrients }) : null;
      bad = C.checkExport(es, o.from, o.to, { servings, daily, nutrients: o.nutrients, groups: o.groups });
      if (daily) files.push(['dailysummary.csv', daily]); if (servings) files.push(['servings.csv', servings]);
    } catch (e) { bad = [e.message]; }
    const ready = es.length && files.length && !bad.length;
    $('#ex', s.el).innerHTML = `<div class="seg">${[['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['all', 'Everything'], ['custom', 'Dates']].map(([k, n]) => `<button data-p="${k}" aria-pressed="${o.preset === k}">${n}</button>`).join('')}</div>
      ${o.preset === 'custom' ? `<div class="two"><label class="f">From<input type="date" data-o="from" value="${o.from}"></label><label class="f">To<input type="date" data-o="to" value="${o.to}"></label></div>` : ''}
      <p><b>${fmtDay(o.from, { month: 'short', day: 'numeric' })} \u2013 ${fmtDay(o.to, { month: 'short', day: 'numeric', year: 'numeric' })}</b><br><span class="muted small">${plural(es.length, 'food')} on ${plural(days.size, 'day')}${gaps.length && es.length ? `. Nothing logged on ${gaps.length <= 4 ? gaps.map((d) => fmtDay(d, { month: 'short', day: 'numeric' })).join(', ') : plural(gaps.length, 'day')}; ${gaps.length === 1 ? 'that day is' : 'those days are'} left out` : ''}.</span></p>
      <div class="list"><label class="opt"><input type="checkbox" data-o="daily" ${o.daily ? 'checked' : ''}><span>Daily Nutrition<small>dailysummary.csv. One row of totals per day.</small></span></label>
      <label class="opt" ${o.daily ? '' : 'hidden'} style="padding-left:47px"><input type="checkbox" data-o="groups" ${o.groups ? 'checked' : ''}><span>Include diary group rows<small>Adds a row for each meal above each day\u2019s total.</small></span></label>
      <label class="opt"><input type="checkbox" data-o="servings" ${o.servings ? 'checked' : ''}><span>Food &amp; Recipe Entries<small>servings.csv. One row per food, with time, meal and amount.</small></span></label>
      <label class="opt" ${o.servings ? '' : 'hidden'} style="padding-left:47px"><input type="checkbox" data-o="nutrients" ${o.nutrients ? 'checked' : ''}><span>Nutrients for every food<small>Cronometer dropped these columns from this file in mid-2026. On is more complete; off matches the current file.</small></span></label></div>
      ${bad.length ? `<p class="err" role="alert">The files don\u2019t match your log, so they weren\u2019t made. ${esc(bad.slice(0, 3).join('; '))}</p>` : es.length ? `<p class="ok">Checked: every row and total in ${files.length === 1 ? 'this file matches' : 'these files matches'} your log.</p>` : '<p class="muted">There\u2019s nothing logged in these dates.</p>'}
      ${ready ? files.map(([n, x]) => `<details><summary>Preview ${n}</summary><pre>${esc(x.split('\n').slice(0, 6).join('\n'))}</pre></details>`).join('') : ''}`;
    const fs = files.map(([n, x]) => new File([x], n, { type: 'text/csv' })), can = navigator.canShare?.({ files: fs });
    s.foot.hidden = false; s.foot.innerHTML = `<button class="btn${can ? '' : ' primary'}" data-x="down" ${ready ? '' : 'disabled'}>Download</button>${can ? `<button class="btn primary" data-x="share" ${ready ? '' : 'disabled'}>Share ${files.length === 1 ? 'file' : 'files'}</button>` : ''}`;
  };
  draw();
  const keep = () => setKv('exportOpts', { preset: o.preset, daily: o.daily, servings: o.servings, nutrients: o.nutrients, groups: o.groups, ...(o.preset === 'custom' ? { from: o.from, to: o.to } : {}) });
  s.el.addEventListener('change', (ev) => { const k = ev.target.dataset.o; if (!k) return; if (ev.target.type === 'checkbox') o[k] = ev.target.checked; else if (C.isDay(ev.target.value)) { o[k] = ev.target.value; if (o.from > o.to) { if (k === 'from') o.to = o.from; else o.from = o.to; } } draw(); keep(); });
  s.el.addEventListener('click', async (ev) => {
    const p = ev.target.closest('[data-p]')?.dataset.p, x = ev.target.closest('[data-x]')?.dataset.x;
    if (p) { o.preset = p; draw(); keep(); }
    if (x === 'down') { for (const [n, d] of files) download(n, d, 'text/csv'); toast(`Downloaded ${files.map((f) => f[0]).join(' and ')}`); }
    if (x === 'share') shareFiles(files, 'text/csv', `Food log, ${fmtDay(o.from, { month: 'short', day: 'numeric' })} \u2013 ${fmtDay(o.to, { month: 'short', day: 'numeric', year: 'numeric' })}`);
  });
}
function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
async function shareFiles(files, type, title) {
  try { await navigator.share({ files: files.map(([n, x]) => new File([x], n, { type })), title }); return true; }
  catch (e) { if (e?.name === 'AbortError') return false; for (const [n, x] of files) download(n, x, type); toast('Sharing didn\u2019t open, so the files were downloaded instead.'); return true; }
}

/* ---------- backup ---------- */
async function backup() {
  const kvs = { ...S.kv }; delete kvs.plate; delete kvs.fdcKey;
  const data = JSON.stringify({ app: 'food-log', version: 1, made: new Date().toISOString(), entries: [...S.entries.values()], foods: [...S.foods.values()], meals: [...S.meals.values()], kv: kvs });
  const f = [[`food-log-backup-${C.dayOf()}.json`, data]], file = new File([data], f[0][0], { type: 'application/json' });
  let ok = true; if (navigator.canShare?.({ files: [file] })) ok = await shareFiles(f, 'application/json', 'Food log backup'); else download(f[0][0], data, 'application/json');
  if (ok) { await setKv('lastBackup', Date.now()); renderDay(); }
}
async function restore(file) {
  try {
    const d = C.validateBackup(JSON.parse(await file.text()));
    const kvs = Object.entries(d.kv ?? {}).map(([id, v]) => ({ id, v })), foods = (d.foods ?? []).filter((f) => f?.id && Array.isArray(f.n)), meals = (d.meals ?? []).filter((m) => m?.id && Array.isArray(m.items));
    await store.write([{ store: 'entries', put: d.entries }, { store: 'foods', put: foods }, { store: 'meals', put: meals }, { store: 'kv', put: kvs }]);
    await reload(); closeAll(); render(); toast(`Restored ${plural(d.entries.length, 'food')}`);
  } catch (e) { toast(e instanceof SyntaxError ? 'That file isn\u2019t a food log backup.' : e.message); }
}

/* ---------- goals and settings ---------- */
function openGoals() {
  const g = goals(), keys = [...MAIN, 'calcium', 'solFiber', 'omega3', 'epa', 'dha', 'vitD', 'vitK', 'magnesium', 'potassium', 'iron', 'sodium', 'sat', 'addedSugars'];
  const s = sheet({ title: 'Daily goals', full: true, foot: '<button class="btn primary" data-x="ok">Save goals</button>', body: `<p class="muted small">Fill in a minimum, a maximum, or both for a range. Leave a row blank for no goal. Any goal you set shows at the top of each day.</p><div style="display:grid;gap:10px">${keys.map((k) => { const d = NUTRIENTS[IDX[k]]; return `<div class="three" style="align-items:center"><span>${k === 'kcal' ? 'Calories' : esc(d.name)}${k === 'kcal' ? '' : ` <span class="muted small">${d.unit}</span>`}</span><input inputmode="decimal" data-g="${k}.min" placeholder="min" aria-label="${esc(d.name)} minimum" value="${g[k]?.min ?? ''}"><input inputmode="decimal" data-g="${k}.max" placeholder="max" aria-label="${esc(d.name)} maximum" value="${g[k]?.max ?? ''}"></div>`; }).join('')}</div><p class="err" id="g-err" role="alert" hidden></p>` });
  s.el.addEventListener('click', async (ev) => {
    if (!ev.target.closest('[data-x=ok]')) return; const out = {}, err = (m, el) => { const e = $('#g-err', s.el); e.hidden = false; e.textContent = m; el.focus(); };
    for (const el of s.el.querySelectorAll('[data-g]')) { const t = el.value.trim(); if (!t) continue; const v = C.parseQty(t.replace(/(\d),(\d{3})$/, '$1$2')); if (!v) return err(`\u201c${t}\u201d isn\u2019t a number.`, el); const [k, m] = el.dataset.g.split('.'); (out[k] ??= {})[m] = v; if (out[k].min && out[k].max && out[k].min > out[k].max) return err('A minimum is higher than its maximum.', el); }
    if (await setKv('goals', out)) { closeSheet(s); render(); toast('Goals saved'); }
  });
}
function openSettings() {
  const b = bounds(), names = ['Breakfast starts', 'Lunch starts', 'Afternoon snack starts', 'Dinner starts', 'Evening snack starts'];
  const s = sheet({ title: 'Settings', full: true, body: `<p class="sec">Meals in the export</p><p class="muted small">Cronometer files every food under a meal. These times decide which one. You can override any single food.</p><div class="two">${names.map((n, i) => `<label class="f">${n}<input type="time" data-b="${i}" value="${C.time24(b[i][0])}"></label>`).join('')}</div>
    <div class="list"><label class="opt"><input type="checkbox" data-s="allHours" ${kv('allHours') ? 'checked' : ''}><span>Show all 24 hours<small>Off shows 6 AM to 10 PM plus any hour with food.</small></span></label></div>
    <p class="sec">Backup</p><p class="muted small">Your log lives only on this device. Save a backup now and then, and before changing phones.</p><div class="row" style="flex-wrap:wrap"><button class="btn" data-a="backup">Save a backup</button><label class="btn" style="cursor:pointer;display:inline-flex;align-items:center">Restore a backup<input type="file" id="restore" accept=".json,application/json" style="position:absolute;width:1px;height:1px;min-height:0;opacity:0;padding:0"></label></div>
    <p class="sec">Brand lookup key</p><label class="f">USDA FoodData Central API key (optional)<input id="fdc" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(kv('fdcKey', ''))}"></label><p class="muted small">Brand search works without a key, with a small hourly limit. A free key from fdc.nal.usda.gov raises it. It stays on this device.</p>
    <p class="sec">Where the numbers come from</p><p class="muted small">Common foods: USDA National Nutrient Database for Standard Reference, Release 28. Brands: USDA FoodData Central, then Open Food Facts. USDA\u2019s common foods have no data for soluble fiber, oxalate, phytate or added sugars, so those stay blank unless a label gives them.</p>` });
  s.el.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (el.dataset.b) { const next = b.map((x) => [...x]), v = C.parseTime(el.value); if (v == null) return; next[+el.dataset.b][0] = v; if (next.some((x, i) => i && x[0] <= next[i - 1][0])) { el.value = C.time24(b[+el.dataset.b][0]); return toast('Meal times need to stay in order.'); } if (await setKv('bounds', next)) { b.splice(0, b.length, ...next); toast('Saved'); } }
    if (el.dataset.s) { await setKv(el.dataset.s, el.checked); renderDay(); }
    if (el.id === 'fdc') { await setKv('fdcKey', el.value.trim()); toast('Saved'); }
    if (el.id === 'restore' && el.files[0]) restore(el.files[0]);
  });
}
function openMenu() {
  const list = dayEntries(S.day), y = C.addDays(S.day, -1), ny = dayEntries(y).length, done = !!kv('done', {})[S.day], mi = (a, t, sub = '', dis = false) => `<button class="mi" data-a="${a}" ${dis ? 'disabled style="opacity:.45"' : ''}><span>${t}</span><small>${sub}</small></button>`;
  sheet({ title: `${relDay(S.day)}, ${fmtDay(S.day, { month: 'short', day: 'numeric' })}`, body: `<div class="list">${mi('selDay', 'Copy or move this whole day', plural(list.length, 'food'), !list.length)}${mi('copyPrev', 'Copy the day before to here', plural(ny, 'food'), !ny)}${mi('done', done ? 'Mark day as not complete' : 'Mark day complete', done ? '' : 'shows in the export')}</div><div class="list">${mi('export', 'Export for your dietitian')}${mi('goals', 'Daily goals')}${mi('mine', 'My foods and meals')}${mi('settings', 'Settings and backup')}</div>` });
}

/* ================= actions ================= */
const goDay = (d) => { S.day = d; render(); if (d === C.dayOf()) toNow(); else scrollTo(0, 0); };
const toNow = () => { const h = new Date().getHours(); if (h > 9) $(`#h${h - 1}`)?.scrollIntoView({ block: 'start' }); else scrollTo(0, 0); };
const A = {
  menu: openMenu, export: () => { if (sheets.length) closeAll(); openExport(); }, nutrients: () => openNutrients(dayEntries(S.day), `${relDay(S.day)}\u2019s nutrients`),
  go: (el) => goDay(el.dataset.day), add: () => openAdd(), addHour: (el) => { const h = +el.dataset.h, now = S.day === C.dayOf() && h === new Date().getHours(); openAdd({ min: now ? null : h * 60 }); },
  quick: () => openAdd({ tab: 'quick' }), scan: openScan, close: () => closeSheet(),
  hour: (el) => { const es = dayEntries(S.day).filter((e) => Math.floor(e.min / 60) === +el.dataset.h); if (!es.length || S.mode) return; const all = es.every((e) => S.sel.has(e.id)); es.forEach((e) => (all ? S.sel.delete(e.id) : S.sel.add(e.id))); renderDay(); renderBar(); },
  pick: (el) => { if (S.mode) return toast('Tap an hour to place these, or Cancel.'); const id = el.closest('.tile').dataset.id; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); renderDay(); renderBar(); },
  edit: (el) => openDetail(S.entries.get(el.closest('.tile').dataset.id), 'entry'),
  clear: () => { S.sel.clear(); S.mode = null; render(); }, copy: () => { S.mode = 'copy'; renderDay(); renderBar(); }, move: () => { S.mode = 'move'; renderDay(); renderBar(); },
  remove: () => { const es = selected(); change({ del: es.map((e) => e.id) }, `Deleted ${plural(es.length, 'food')}`); }, viewSel: () => openNutrients(selected(), `${plural(S.sel.size, 'selected food')}`),
  time: () => { const es = selected(); pickWhen(`Change time of ${plural(es.length, 'food')}`, es[0].day, es[0].min, 'Save', async (day, min) => { if (await change({ put: es.map((e) => C.placed(e, { day, min })) }, `Changed to ${C.time12(min)}`)) A.clear(); }); },
  saveMeal: () => { const es = selected(), s = sheet({ title: 'Save as meal', body: `<label class="f">Name<input id="mn" autocomplete="off" placeholder="Usual breakfast"></label><p class="muted small">${plural(es.length, 'food')}. Find it under My foods and log them all with one tap.</p>`, foot: '<button class="btn primary" data-x="ok">Save meal</button>' }); $('#mn')?.focus(); s.el.addEventListener('click', async (ev) => { if (!ev.target.closest('[data-x=ok]')) return; const name = C.cleanName($('#mn').value); if (!name) return toast('Give the meal a name.'); const m = { id: `meal:${uid()}`, src: '', name, items: es.map(({ src, name: nm, brand, cat, n, portions, qty, unit, mult, barcode }) => ({ src, name: nm, brand, cat, n, portions, qty, unit, mult, barcode })) }; m.src = m.id; try { await store.write([{ store: 'meals', put: [m] }]); } catch (e) { return failed(e); } S.meals.set(m.id, m); closeSheet(s); A.clear(); toast('Meal saved'); }); },
  pasteHour: (el) => { const h = +el.dataset.h; drop([{ day: S.day, hour: h }], { label: `at ${C.time12(h * 60).replace(':00', '')}` }); },
  toDay: () => drop([{ day: S.day }], { label: dayLabel(S.day) }), multi: () => drop([{ day: S.day }], { keep: true, label: dayLabel(S.day) }),
  toNow: () => { const d = C.dayOf(), m = C.minOf(); drop([{ day: d, min: m }], { label: `at ${C.time12(m)} today` }).then(() => goDay(d)); }, toToday: () => { const d = C.dayOf(); drop([{ day: d }], { label: 'to today' }).then(() => goDay(d)); }, toTomorrow: () => drop([{ day: C.addDays(C.dayOf(), 1) }], { label: 'to tomorrow' }),
  toWhen: () => pickWhen(S.mode === 'move' ? 'Move to' : 'Paste to', S.day, selected()[0].min, S.mode === 'move' ? 'Move' : 'Paste', (day, min) => drop([{ day, min }], { label: `to ${when(day, min)}` })), toDates: () => pickDates((ds) => drop(ds.map((day) => ({ day })), { label: `to ${plural(ds.length, 'day')}` })),
  selDay: () => { closeAll(); S.mode = null; S.sel = new Set(dayEntries(S.day).map((e) => e.id)); render(); },
  copyPrev: () => { closeAll(); const es = dayEntries(C.addDays(S.day, -1)); change({ put: es.map((e) => ({ ...e, id: uid(), day: S.day, seq: nextSeq() })) }, `Copied ${plural(es.length, 'food')} ${dayLabel(S.day)}`); },
  done: async () => { const d = { ...kv('done', {}) }; if (d[S.day]) delete d[S.day]; else d[S.day] = true; await setKv('done', d); closeAll(); render(); },
  goals: () => { closeAll(); openGoals(); }, settings: () => { closeAll(); openSettings(); }, mine: () => { closeAll(); openAdd({ tab: 'mine' }); }, backup, hideInstall: async () => { await setKv('hideInstall', true); renderDay(); }, retryDb: () => loadDb(),
  tab: (el) => { S.add.tab = el.dataset.k; S.add.q = ''; drawAdd(); }, online: runOnline,
  food: (el) => { const f = pool[+el.dataset.i]; if (f.items) openMeal(f); else openDetail(makeItem(f), 'food'); }, plus: (el) => { const f = pool[+el.dataset.i]; toPlate(f.items ?? [makeItem(f)]); },
  newFood: () => openFoodForm(null, { name: S.add?.tab === 'search' ? S.add.q : '' }),
  quickPlate: async () => { const n = F.emptyNutrients(); let any = false; for (const el of document.querySelectorAll('[data-q]')) { const t = el.value.trim().replace(',', '.'); if (!t) continue; if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) { toast(`\u201c${el.value}\u201d isn\u2019t a number.`); return el.focus(); } n[IDX[el.dataset.q]] = Number(t); any = true; } if (!any) return toast('Enter calories or at least one macro.'); withNetCarbs(n); await toPlate([{ src: 'quick', name: C.cleanName($('#qa-name').value) || 'Quick Add', brand: '', cat: 'Custom', n, portions: [['serving', 1]], qty: 1, unit: 'serving', mult: 1 }]); document.querySelectorAll('#tabbody input').forEach((i) => { i.value = ''; }); },
  plateTime: () => pickWhen('Log at', S.add.day, addMin(), 'Set time', (day, min) => { Object.assign(S.add, { day, min, auto: false }); drawPlateBar(); }), plate: openPlate, plateItem: (el) => openDetail(S.plate.find((p) => p.pid === el.dataset.id), 'plate'),
  plateDel: async (el) => { S.plate = S.plate.filter((p) => p.pid !== el.dataset.id); await savePlate(); refreshPlate(); }, plateClear: async () => { S.plate = []; await savePlate(); refreshPlate(); },
  logPlate: async (el) => { el.disabled = true; const a = S.add, items = S.plate.map(({ pid, ...i }) => i); if (!items.length || !(await logItems(items, a.day, addMin()))) { el.disabled = false; return; } S.plate = []; await savePlate(); S.day = a.day; closeAll(); render(); },
};
function openMeal(m) {
  const s = sheet({ title: m.name, body: `<div class="list">${m.items.map((i) => `<div class="nt"><span>${esc(C.csvName(i))}</span><span class="v">${r0(C.nutrientsOf(i)[IDX.kcal])} kcal</span><small>${esc(amount(i))}</small></div>`).join('')}</div>`, foot: '<button class="btn danger" data-x="del">Delete meal</button><button class="btn primary" data-x="ok">Add to plate</button>' });
  s.el.addEventListener('click', async (ev) => { const x = ev.target.closest('[data-x]')?.dataset.x; if (x === 'ok') { closeSheet(s); toPlate(m.items); } if (x === 'del') { try { await store.write([{ store: 'meals', del: [m.id] }]); } catch (e) { return failed(e); } S.meals.delete(m.id); closeSheet(s); drawResults(); toast('Meal deleted'); } });
}

document.addEventListener('click', (ev) => { const el = ev.target.closest('[data-a]'); if (el && !el.disabled) A[el.dataset.a]?.(el, ev); });
document.addEventListener('input', (ev) => { if (ev.target.id === 'q' && S.add) { S.add.q = ev.target.value; drawResults(); } });
document.addEventListener('change', (ev) => { if (ev.target.id === 'jump' && C.isDay(ev.target.value)) goDay(ev.target.value); });
document.addEventListener('click', (ev) => { if (ev.target.id === 'jump' && !isIos) try { ev.target.showPicker(); } catch { /* the browser opens it itself */ } });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { if (sheets.length) closeSheet(); else if (S.sel.size) A.clear(); } if (ev.key === 'Enter' && ev.target.id === 'q') ev.target.blur(); if (ev.key === 'Enter' && ev.target.id === 'd-qty') $('.sf .primary', ev.target.closest('.sheet'))?.click(); });
let sx = null, sy = 0, strip = false;
addEventListener('touchstart', (ev) => { sx = null; if (sheets.length || ev.touches.length > 1 || ev.target.closest('#bar,.sum')) return; strip = !!ev.target.closest('#week'); sx = ev.touches[0].clientX; sy = ev.touches[0].clientY; }, { passive: true });
addEventListener('touchend', (ev) => { if (sx == null) return; const dx = ev.changedTouches[0].clientX - sx, dy = ev.changedTouches[0].clientY - sy; if (Math.abs(dx) > 70 && Math.abs(dy) < 45) goDay(C.addDays(S.day, (dx < 0 ? 1 : -1) * (strip ? 7 : 1))); }, { passive: true });

/* ================= start ================= */
async function reload() {
  const d = await store.loadAll();
  S.entries = new Map(d.entries.map((e) => [e.id, e])); S.foods = new Map(d.foods.map((f) => [f.id, f])); S.meals = new Map(d.meals.map((m) => [m.id, m])); S.kv = Object.fromEntries(d.kv.map((x) => [x.id, x.v]));
  S.plate = kv('plate', []); for (const id of [...S.sel]) if (!S.entries.has(id)) S.sel.delete(id);
}
async function loadDb() { S.usda = 'loading'; try { await F.loadUsda(); S.usda = 'ready'; } catch (e) { console.error(e); S.usda = 'failed'; renderDay(); } if (S.add) drawResults(); }
let seenDay = C.dayOf(), seenHour = new Date().getHours();
const wake = () => {
  if (document.hidden) return; const t = C.dayOf(), h = new Date().getHours();
  if (S.add?.auto) { if (S.add.day === seenDay && t !== seenDay) S.add.day = t; drawPlateBar(); }
  if (t === seenDay && h === seenHour) return;
  if (t !== seenDay && S.day === seenDay && !S.sel.size) S.day = t;
  seenDay = t; seenHour = h; if (!sheets.length) render();
};
// The iPhone keyboard covers fixed panels, so keep sheets inside the visible area.
const fit = () => { const v = window.visualViewport; if (!v) return; const r = document.documentElement.style; const kb = v.scale > 1.01 ? 0 : Math.max(0, innerHeight - v.height - v.offsetTop); r.setProperty('--kb', `${kb}px`); r.setProperty('--vt', `${v.scale > 1.01 ? 0 : Math.max(0, v.offsetTop)}px`); r.setProperty('--foot', kb > 80 ? '0px' : 'env(safe-area-inset-bottom,0px)'); };
window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
document.addEventListener('visibilitychange', wake); setInterval(wake, 60000);
store.onOtherTab(async () => { await reload(); if (!sheets.length) render(); });

try { await reload(); render(); toNow(); } catch (e) { console.error(e); $('#main').innerHTML = `<div class="wrap" style="padding:24px 16px"><h1 style="font:600 26px var(--serif)">Food Log can\u2019t save here</h1><p style="margin-top:8px">This browser isn\u2019t letting the page store data. If you\u2019re in a private window, open it in a normal one.</p><p class="muted small" style="margin-top:8px">${esc(e?.message)}</p></div>`; }
loadDb();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let go = false;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => { if (w && navigator.serviceWorker.controller) toast('A new version is ready.', { label: 'Update', run: () => { go = true; w.postMessage('skip'); } }); };
    offer(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
  }).catch((e) => console.warn('offline mode unavailable', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && go) location.reload(); });
}
