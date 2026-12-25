// Food sources: the bundled USDA database, USDA branded foods online, and Open Food Facts barcodes.
import { N, IDX, fromUsda, fromOff } from './nutrients.js';
import { cleanName } from './core.js';

/* food = { src, name, brand, cat, n (per base), portions: [[label, mult]], barcode } */
export const gramPortions = (list = []) => [...list, ['g', 0.01], ['oz', 0.2834952]].filter((p, i, a) => a.findIndex((x) => x[0] === p[0]) === i);

let db = null;
export async function loadUsda(fetcher = () => fetch('data/foods.json').then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })) {
  const raw = await fetcher();
  db = { groups: raw.groups, foods: raw.foods.map((f) => {
    const text = `${f[1]} ${f[5] || ''}`.toLowerCase();
    return { f, words: text.match(/[a-z0-9%]+/g) ?? [], first: f[1].toLowerCase().match(/[a-z0-9]+/)?.[0] ?? '' };
  }) };
  return db;
}
export function usdaFood(f) {
  return { src: `usda:${f[0]}`, name: f[1], brand: '', cat: db.groups[f[2]] ?? '',
    n: f[4].split(',').map((v) => (v === '' ? null : Number(v))), portions: gramPortions(f[3].map(([d, g]) => [d, g / 100])) };
}

const ALIAS = [[/\bsun ?butter\b/, 'sunflower seed butter'], [/\boat ?meal\b/, 'oats cooked water'], [/\bsoy ?milk\b/, 'soymilk'], [/\bpepitas?\b/, 'pumpkin seed kernels'],
  [/\bgarbanzos?\b/, 'chickpeas'], [/\bsushi rice\b/, 'rice white short grain cooked'], [/\bcollard greens\b/, 'collards'], [/\bhemp hearts?\b/, 'hemp seed'], [/\bcourgettes?\b/, 'zucchini'], [/\baubergines?\b/, 'eggplant'], [/\bcilantro\b/, 'coriander leaves']];
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 4 && w.endsWith('oes') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function terms(query) {
  let s = query.toLowerCase(); for (const [re, to] of ALIAS) s = s.replace(re, to);
  return (s.match(/[a-z0-9%]+/g) ?? []).map(stem);
}
const LOW = new Set(['Baby Foods', 'Fast Foods', 'Restaurant Foods', 'American Indian/Alaska Native Foods', 'Snacks', 'Sweets', 'Breakfast Cereals']);
// Plain everyday foods, so the generic entry outranks rarer variants of the same thing.
const COMMON = new Set([16015, 16043, 16070, 16028, 16033, 16057, 16126, 16427, 16114, 16113, 16120, 16139, 11439, 20137, 20045, 20053, 20037, 20041, 8120, 8121,
  12012, 12014, 12016, 12036, 12037, 12040, 12220, 12006, 12023, 12061, 12155, 11135, 11136, 11109, 11110, 11090, 11091, 11098, 11099, 11233, 11234, 11236, 11161, 11162, 11457, 11458, 11464, 11463,
  11602, 11508, 11674, 11367, 11297, 9037, 9003, 9040, 9050, 9200, 9316, 11124, 11125, 11205, 11529, 11282, 11215, 11260, 11821, 11333, 11323, 11304, 11305, 16098, 16108, 11212, 4053, 4058, 1123, 1129, 20420, 20421, 18075, 14209, 16124]);
const DRY = /\b(raw|uncooked|dry|unprepared)\b/, STAPLE = new Set(['Legumes and Legume Products', 'Cereal Grains and Pasta']);
/** Every search word must appear; whole words and foods that start with the word rank first. */
export function searchUsda(query, limit = 40) {
  const ts = terms(query); if (!db || !ts.length) return [];
  const hits = [];
  for (const it of db.foods) {
    let score = 0, ok = true;
    for (const t of ts) {
      let best = 0;
      it.words.forEach((w, i) => {
        const s = stem(w) === t ? 12 : w.startsWith(t) ? 6 : t.length > 3 && w.includes(t) ? 3 : 0;
        if (s) best = Math.max(best, s + Math.max(0, 4 - i));
      });
      if (!best) { ok = false; break; }
      score += best;
    }
    if (!ok) continue;
    if (stem(it.first) === ts[0]) score += 8;
    if (it.first === 'seed' && ts.includes(stem(it.words[1] ?? ''))) score += 6;
    if (/[A-Z]{4,}/.test(it.f[1])) score -= 8;
    if (LOW.has(db.groups[it.f[2]])) score -= 6;
    if (COMMON.has(it.f[0])) score += 9;
    // A cup of raw beans or rice has about three times the energy of a cooked cup, so cooked comes first unless asked.
    if (STAPLE.has(db.groups[it.f[2]]) && DRY.test(it.f[1]) && !DRY.test(query.toLowerCase())) score -= 14;
    if (/without salt/.test(it.f[1])) score += 1;
    score -= it.words.length * 0.45;
    hits.push([score, it.f]);
  }
  return hits.sort((a, b) => b[0] - a[0] || a[1][1].length - b[1][1].length).slice(0, limit).map((h) => h[1]);
}
/** Same word matching for the person's own foods and history. */
export function matches(text, query) {
  const words = (text.toLowerCase().match(/[a-z0-9%]+/g) ?? []);
  return terms(query).every((t) => words.some((w) => stem(w) === t || w.startsWith(t) || (t.length > 3 && w.includes(t))));
}

const title = (s) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s ?? '');
export function fromFdc(f) {
  const map = {};
  for (const x of f.foodNutrients ?? []) { const num = String(x.nutrientNumber ?? x.nutrient?.number ?? ''), v = x.value ?? x.amount; if (num && Number.isFinite(v)) map[num] = v; }
  const liquid = /^(ml|mlt)$/i.test(f.servingSizeUnit ?? ''), size = Number(f.servingSize), portions = [];
  if (size > 0 && /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit ?? '')) {
    const house = cleanName(f.householdServingFullText ?? '').toLowerCase();
    portions.push([`serving (${house ? house + ', ' : ''}${Number(size.toFixed(1))} ${liquid ? 'ml' : 'g'})`, size / 100]);
  }
  return { src: `fdc:${f.fdcId}`, name: cleanName(title(f.description)), brand: cleanName(title(f.brandName || f.brandOwner || '')),
    cat: cleanName(f.foodCategory?.description ?? f.foodCategory ?? '') || 'Custom', n: fromUsda(map), barcode: f.gtinUpc || '',
    portions: liquid ? [...portions, ['ml', 0.01], ['fl oz', 0.2957353]] : gramPortions(portions) };
}
export function fromOffProduct(p, code) {
  const size = Number(p.serving_quantity), liquid = /ml|cl|\bl\b/i.test(p.serving_quantity_unit || p.serving_size || ''), portions = [];
  if (size > 0) portions.push([`serving (${Number(size.toFixed(1))} ${liquid ? 'ml' : 'g'})`, size / 100]);
  return { src: `off:${code}`, name: cleanName(p.product_name_en || p.product_name || ''), brand: cleanName((p.brands ?? '').split(',')[0]), cat: 'Custom',
    n: fromOff(p.nutriments), barcode: code, portions: liquid ? [...portions, ['ml', 0.01], ['fl oz', 0.2957353]] : gramPortions(portions) };
}

const FDC = 'https://api.nal.usda.gov/fdc/v1/foods/search';
async function getJson(url, ms = 12000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (r.status === 404) return null;
    if (r.status === 429) throw new Error('limit');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
export async function searchOnline(query, key) {
  const ask = async (all) => {
    const p = new URLSearchParams({ api_key: key || 'DEMO_KEY', query, dataType: 'Branded,Foundation', pageSize: '30', requireAllWords: String(all) });
    return ((await getJson(`${FDC}?${p}`))?.foods ?? []).map(fromFdc).filter((f) => f.name && f.n[IDX.kcal] != null);
  };
  const exact = await ask(true); // every word first; any word only if that finds nothing
  return exact.length ? exact : ask(false);
}
export const bareCode = (c) => String(c ?? '').replace(/\D/g, '').replace(/^0+/, '');
export async function lookupBarcode(code, key) {
  code = String(code).replace(/\D/g, '');
  let failed = null;
  try {
    // USDA stores the same barcode with 12, 13 or 14 digits, padded with zeros.
    const forms = [...new Set([code, ...[12, 13, 14].map((n) => bareCode(code).padStart(n, '0'))])].join(' ');
    const p = new URLSearchParams({ api_key: key || 'DEMO_KEY', query: forms, dataType: 'Branded', pageSize: '10' });
    const hit = ((await getJson(`${FDC}?${p}`))?.foods ?? []).find((f) => bareCode(f.gtinUpc) === bareCode(code));
    if (hit) { const f = fromFdc(hit); if (f.n[IDX.kcal] != null) return f; }
  } catch (e) { failed = e; }
  try {
    const d = await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=product_name,product_name_en,brands,nutriments,serving_size,serving_quantity,serving_quantity_unit`);
    if (d?.product) { const f = fromOffProduct(d.product, code); if (f.name && f.n[IDX.kcal] != null) return f; }
  } catch (e) { failed = failed ?? e; }
  if (failed) throw failed; // "not found" is only true when both databases answered
  return null;
}
export const emptyNutrients = () => new Array(N).fill(null);
