import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../js/core.js';
import * as F from '../js/foods.js';
import { NUTRIENTS, N, IDX, fromUsda, fromOff } from '../js/nutrients.js';

const raw = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
await F.loadUsda(async () => raw);
const usda = (id) => F.usdaFood(raw.foods.find((f) => f[0] === id));
let k = 0;
const entry = (food, over = {}) => { const [unit, mult] = food.portions[0]; return { id: `e${k++}`, day: '2026-12-20', min: 513, group: null, qty: 1, unit, mult, seq: k, ...food, ...over }; };

// Header text seen in real Cronometer exports: per-food file, April 2026.
const REAL_HEADER = 'Energy (kcal),Alcohol (g),Caffeine (mg),Oxalate (mg),Phytate (mg),Water (g),B1 (Thiamine) (mg),B2 (Riboflavin) (mg),B3 (Niacin) (mg),B5 (Pantothenic Acid) (mg),B6 (Pyridoxine) (mg),B12 (Cobalamin) (\u00b5g),Folate (\u00b5g),Vitamin A (\u00b5g),Vitamin C (mg),Vitamin D (IU),Vitamin E (mg),Vitamin K (\u00b5g),Calcium (mg),Copper (mg),Iron (mg),Magnesium (mg),Manganese (mg),Phosphorus (mg),Potassium (mg),Selenium (\u00b5g),Sodium (mg),Zinc (mg),Net Carbs (g),Carbs (g),Fiber (g),Insoluble Fiber (g),Soluble Fiber (g),Starch (g),Sugars (g),Added Sugars (g),Fat (g),Cholesterol (mg),Monounsaturated (g),Polyunsaturated (g),Saturated (g),Trans-Fats (g),Omega-3 (g),ALA (g),DHA (g),EPA (g),Omega-6 (g),AA (g),LA (g),Cystine (g),Histidine (g),Isoleucine (g),Leucine (g),Lysine (g),Methionine (g),Phenylalanine (g),Protein (g),Threonine (g),Tryptophan (g),Tyrosine (g),Valine (g)';

test('columns are Cronometer\u2019s, in order, with the right micro sign', () => {
  const s = C.servingsCsv([], '2026-01-01', '2026-01-02');
  assert.equal(s, `Day,Time,Group,Food Name,Amount,${REAL_HEADER},Category\n`);
  assert.equal(C.servingsCsv([], 'a', 'b', { nutrients: false }), 'Day,Time,Group,Food Name,Amount,Category\n');
  assert.equal(C.dailyCsv([], 'a', 'b'), `Date,${REAL_HEADER},Completed\n`);
  assert.equal(C.dailyCsv([], 'a', 'b', { groups: true }), `Date,Group,${REAL_HEADER},Completed\n`);
  assert.ok(!s.includes('\u03bc'), 'Greek mu is the wrong character');
});
test('byte-level details: no BOM, LF, trailing newline, text quoted', () => {
  const s = C.servingsCsv([entry(usda(16015))], '2026-12-20', '2026-12-20');
  assert.notEqual(s.charCodeAt(0), 0xfeff); assert.ok(!s.includes('\r')); assert.ok(s.endsWith('\n'));
  assert.ok(s.split('\n')[1].startsWith('2026-12-20,8:33 AM,"Breakfast","Beans, black, mature seeds, cooked, boiled, without salt","1.00 cup",227.04,'));
  assert.ok(s.trimEnd().endsWith('"Legumes and Legume Products"'));
});
test('known values: 1 cup cooked black beans (USDA 16015, 172 g)', () => {
  const n = C.nutrientsOf(entry(usda(16015)));
  for (const [key, per100] of [['kcal', 132], ['protein', 8.86], ['carbs', 23.71], ['fiber', 8.7], ['fat', 0.54], ['calcium', 27], ['iron', 2.1], ['potassium', 355]]) assert.ok(Math.abs(n[IDX[key]] - per100 * 1.72) < 1e-9, key);
  assert.ok(Math.abs(n[IDX.netCarbs] - (23.71 - 8.7) * 1.72) < 1e-5);
});
test('missing data is blank, true zero is 0.00', () => {
  const n = F.emptyNutrients(); n[IDX.vitD] = 5000; n[IDX.kcal] = 0;
  const [h, r] = C.parseCsv(C.servingsCsv([entry({ src: 'c', name: 'D3', cat: 'Supplements', n, portions: [['softgel', 1]] })], '2026-12-20', '2026-12-20'));
  const cell = (c) => r[h.indexOf(c)];
  assert.equal(cell('Vitamin D (IU)'), '5000.00'); assert.equal(cell('Energy (kcal)'), '0.00'); assert.equal(cell('Protein (g)'), ''); assert.equal(cell('Amount'), '1.00 softgel'); assert.equal(cell('Category'), 'Supplements');
});
test('rounding is half-up on the decimal value, never NaN or exponent form', () => {
  for (const [v, s] of [[1.005, '1.01'], [2.675, '2.68'], [0.285, '0.29'], [1e-7, '0.00'], [0.004999, '0.00'], [0.005, '0.01'], [123456.789, '123456.79'], [0, '0.00'], [null, ''], [NaN, ''], [Infinity, ''], [1.1 * 3, '3.30'], [0.1 + 0.2, '0.30'], [8.86 * 1.72, '15.24']]) assert.equal(C.fmt2(v), s, String(v));
  for (let i = 0; i < 20000; i++) { const v = Math.random() * 10 ** (Math.random() * 9 - 4); const s = C.fmt2(v); assert.match(s, /^\d+\.\d\d$/); assert.ok(Math.abs(Number(s) - v) <= 0.005 + 1e-9 * v, `${v} ${s}`); }
});
test('clock times', () => {
  assert.deepEqual([0, 5, 59, 60, 513, 719, 720, 750, 780, 1185, 1439].map(C.time12), ['12:00 AM', '12:05 AM', '12:59 AM', '1:00 AM', '8:33 AM', '11:59 AM', '12:00 PM', '12:30 PM', '1:00 PM', '7:45 PM', '11:59 PM']);
  assert.equal(C.parseTime('08:33'), 513); assert.equal(C.parseTime('24:00'), null); assert.equal(C.parseTime(''), null);
});
test('days: month ends, leap years, daylight saving changes', () => {
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(C.addDays('2028-02-28', 1), '2028-02-29'); assert.equal(C.addDays('2027-03-14', 1), '2027-03-15'); assert.equal(C.addDays('2026-11-01', 1), '2026-11-02');
  assert.equal(C.dayRange('2026-01-01', '2026-12-31').length, 365); assert.equal(new Set(C.dayRange('2026-01-01', '2027-12-31')).size, 730); assert.ok(!C.isDay('2026-02-30')); assert.ok(!C.isDay(''));
});
test('amounts', () => {
  for (const [s, v] of [['1', 1], ['1.5', 1.5], ['1,5', 1.5], ['.5', 0.5], ['1/2', 0.5], ['1 1/2', 1.5], ['3 / 4', 0.75], [' 2 ', 2], ['1.', 1]]) assert.equal(C.parseQty(s), v, s);
  for (const s of ['', '0', '-1', 'abc', '1/0', '1e5', '1.2.3', '--', null]) assert.equal(C.parseQty(s), null, String(s));
});
test('names with commas, quotes, line breaks and formula characters survive a spreadsheet', () => {
  const e = entry({ ...usda(16015), name: '=HYPERLINK("x")\n12" wrap, big', brand: 'Joe\u2019s' });
  const r = C.parseCsv(C.servingsCsv([e], '2026-12-20', '2026-12-20'));
  assert.equal(r.length, 2); assert.equal(r[1].length, r[0].length); assert.equal(r[1][3], 'Joe\u2019s, HYPERLINK("x") 12" wrap, big');
});
test('meals follow the clock, and an override wins', () => {
  assert.deepEqual([0, 239, 240, 629, 630, 869, 870, 989, 990, 1259, 1260, 1439].map((m) => C.groupAt(m)), ['Snacks', 'Snacks', 'Breakfast', 'Breakfast', 'Lunch', 'Lunch', 'Snacks', 'Snacks', 'Dinner', 'Dinner', 'Snacks', 'Snacks']);
  assert.equal(C.groupOf({ min: 480, group: 'Dinner' }), 'Dinner');
});
test('paste rules match MacroFactor: same time across days, chosen hour within a day', () => {
  const e = entry(usda(16015), { min: 513, group: 'Lunch' });
  assert.deepEqual((({ day, min, group }) => ({ day, min, group }))(C.placed(e, { day: '2026-12-25' })), { day: '2026-12-25', min: 513, group: 'Lunch' });
  assert.deepEqual((({ day, min, group }) => ({ day, min, group }))(C.placed(e, { day: '2026-12-25', hour: 18 })), { day: '2026-12-25', min: 18 * 60 + 33, group: null });
  assert.equal(C.placed(e, { day: '2026-12-25', min: 0 }).min, 0); assert.equal(e.day, '2026-12-20');
});
test('group rows add up to Total, Total is last, Completed is true/false', () => {
  const es = [entry(usda(16015), { min: 500 }), entry(usda(20137), { min: 510 }), entry(usda(16126), { min: 1030 }), entry(usda(16113), { min: 700, day: '2026-12-21' })];
  const [h, ...r] = C.parseCsv(C.dailyCsv(es, '2026-12-20', '2026-12-21', { groups: true, completed: { '2026-12-21': true } }));
  assert.deepEqual(r.map((x) => [x[0], x[1], x.at(-1)]), [['2026-12-20', 'Breakfast', 'false'], ['2026-12-20', 'Dinner', 'false'], ['2026-12-20', 'Total', 'false'], ['2026-12-21', 'Lunch', 'true'], ['2026-12-21', 'Total', 'true']]);
  for (let i = 2; i < h.length - 1; i++) assert.ok(Math.abs(Number(r[0][i]) + Number(r[1][i]) - Number(r[2][i])) < 0.016, h[i]);
});
test('2,000 random logs: the export equals the log, and tampering is caught', () => {
  const rnd = (n) => Math.floor(Math.random() * n); let rows = 0;
  for (let t = 0; t < 2000; t++) {
    const es = Array.from({ length: rnd(25) }, () => { const f = F.usdaFood(raw.foods[rnd(raw.foods.length)]), [unit, mult] = f.portions[rnd(f.portions.length)]; return entry(f, { unit, mult, qty: Number((Math.random() * 5 + 0.01).toFixed(2)), min: rnd(1440), day: C.addDays('2026-12-01', rnd(40)), group: rnd(5) ? null : C.GROUPS[rnd(5)] }); });
    const o = { nutrients: !!rnd(2), groups: !!rnd(2) }, a = '2026-12-05', b = '2027-01-03', servings = C.servingsCsv(es, a, b, o), daily = C.dailyCsv(es, a, b, o);
    assert.deepEqual(C.checkExport(es, a, b, { servings, daily, ...o }), []);
    const inside = es.filter((e) => e.day >= a && e.day <= b); rows += inside.length; assert.equal(C.parseCsv(servings).length, inside.length + 1);
    if (inside.length) { assert.notDeepEqual(C.checkExport(es, a, b, { servings: servings.split('\n').toSpliced(1, 1).join('\n'), daily, ...o }), []); assert.notDeepEqual(C.checkExport(es.slice(1).concat({ ...es[0], n: es[0].n.map((v) => (v == null ? v : v + 1 / (es[0].qty * es[0].mult))), day: inside[0].day }), a, b, { servings, daily, ...o }), []); }
  }
  assert.ok(rows > 5000);
});
test('every USDA food loads cleanly', () => {
  for (const f of raw.foods) { const x = F.usdaFood(f); assert.equal(x.n.length, N); assert.ok(x.n.every((v) => v === null || (Number.isFinite(v) && v >= 0)), x.name); assert.ok(x.cat && x.name); assert.ok(x.portions.every(([d, m]) => d && m > 0), x.name); assert.ok(x.n[IDX.kcal] != null); }
});
test('cooked beans and rice rank above raw unless raw is asked for', () => {
  for (const q of ['black beans', 'pinto beans', 'lentils', 'chickpeas', 'white rice', 'sushi rice', 'brown rice', 'quinoa']) assert.match(F.searchUsda(q)[0][1], /cooked/, q);
  assert.match(F.searchUsda('raw black beans')[0][1], /raw/);
  for (const [q, re] of [['tofu', /^Tofu, firm/], ['tempeh', /^Tempeh$/], ['natto', /^Natto$/], ['sauerkraut', /^Sauerkraut/], ['hemp seeds', /hemp/], ['pumpkin seeds', /pumpkin/], ['sunbutter', /sunflower seed butter/], ['flax seeds', /flaxseed$/], ['kale', /^Kale/], ['collards', /^Collards/], ['yams', /^Yam, cooked/], ['avocado', /^Avocados/], ['soy milk', /^Soymilk/], ['sesame oil', /^Oil, sesame/], ['peas and carrots', /^Peas and carrots/]]) assert.match(F.searchUsda(q)[0]?.[1] ?? '', re, q);
  assert.deepEqual(F.searchUsda('zzzz'), []); assert.deepEqual(F.searchUsda('  '), []);
});
test('USDA branded record: label units, per serving', () => {
  const f = F.fromFdc({ fdcId: 1, description: 'PEA PROTEIN', brandName: 'ACME', gtinUpc: '00850012345678', servingSize: 30, servingSizeUnit: 'g', householdServingFullText: '2 Scoops', foodCategory: 'Powders', foodNutrients: [{ nutrientNumber: '208', value: 400 }, { nutrientNumber: '203', value: 90 }, { nutrientNumber: '205', value: 6.67 }, { nutrientNumber: '291', value: 6.67 }, { nutrientNumber: '307', value: 767 }, { nutrientNumber: '328', value: 5 }] });
  assert.equal(f.name, 'Pea Protein'); assert.deepEqual(f.portions[0], ['serving (2 scoops, 30 g)', 0.3]);
  const n = C.nutrientsOf(entry(f)); assert.ok(Math.abs(n[IDX.kcal] - 120) < 1e-9 && Math.abs(n[IDX.protein] - 27) < 1e-9); assert.equal(f.n[IDX.netCarbs], 0); assert.equal(f.n[IDX.vitD], 200); assert.equal(f.n[IDX.b12], null);
});
test('newer USDA lab records: energy and fiber under their newer numbers', () => {
  const f = F.fromFdc({ fdcId: 2, description: 'Blackeye pea, canned', foodCategory: 'Legumes and Legume Products', foodNutrients: [['957', 116], ['958', 113], ['293', 4.34], ['205', 19.2], ['203', 6.92]].map(([nutrientNumber, value]) => ({ nutrientNumber, value })) });
  assert.equal(f.n[IDX.kcal], 116); assert.equal(f.n[IDX.fiber], 4.34); assert.equal(f.n[IDX.netCarbs], 14.86); assert.deepEqual(f.portions[0], ['g', 0.01]);
});
test('Open Food Facts units: grams to mg, \u00b5g and IU', () => {
  const n = fromOff({ 'energy-kcal_100g': 46, proteins_100g: 3.3, calcium_100g: 0.12, 'vitamin-d_100g': 0.00000075, 'vitamin-b12_100g': 0.0000012, sodium_100g: 0.04, carbohydrates_100g: 2, fiber_100g: 0.5 });
  assert.equal(n[IDX.calcium], 120); assert.equal(n[IDX.vitD], 30); assert.equal(n[IDX.b12], 1.2); assert.equal(n[IDX.sodium], 40); assert.equal(n[IDX.netCarbs], 1.5); assert.equal(n[IDX.iron], null);
  assert.equal(fromOff({ energy_100g: 418.4 })[IDX.kcal], 100);
});
test('omega-3 sums its parts and does not count ALA twice', () => {
  const n = fromUsda({ 851: 2, 619: 2.1, 629: 0.3, 621: 0.5, 675: 4, 618: 4.2 });
  assert.equal(n[IDX.omega3], 2.8); assert.equal(n[IDX.ala], 2); assert.equal(n[IDX.la], 4); assert.equal(n[IDX.omega6], 4);
  const u = fromUsda({ 619: 2.1, 618: 4.2, 620: 0.5 }); // only undifferentiated values: counted in the totals, not claimed as ALA, LA or AA
  assert.equal(u[IDX.omega3], 2.1); assert.equal(u[IDX.omega6], 4.2); assert.equal(u[IDX.ala], null); assert.equal(u[IDX.la], null); assert.equal(u[IDX.aa], null);
});
const PAGE = 'Energy 11453.40|Ash 105.18|Water 1049.52|Sugars 13.61|Galactose 2.84|Glucose 7.37|Lactose 3.40|Fat 944.34|Monounsaturated 262.12|Polyunsaturated 40.29|Omega-3 4.03|ALA -|DHA 0.03|EPA 0.28|Omega-6 33.40|AA -|LA -|Saturated 534.88|Trans-Fats 26.00|Cholesterol 2806.65|Protein 648.36|Cystine 3.49|Leucine 54.97|Lysine 29.06|Tryptophan 15.51|B1 (Thiamine) 0.82|B2 (Riboflavin) 12.13|B12 (Cobalamin) 31.19|Choline 467.78|Folate 765.45|Vitamin A 9355.50|Beta-carotene 2409.75|Retinol 9355.50|Vitamin D 680.40|Vitamin E 20.13|Vitamin K 68.04|Calcium 20128.50|Copper 0.85|Fluoride 989.42|Iron 3.97|Magnesium 765.45|Phosphorus 12899.25|Potassium 2154.60|Selenium 807.98|Sodium 18512.55|Zinc 103.19|Carbs 87.60';
test('numbers equal the ones Cronometer publishes for the same USDA food (cheddar, 100 oz)', () => {
  const n = C.nutrientsOf(entry(usda(1009), { qty: 100, unit: 'oz', mult: 0.2835 }));
  for (const [, name, v] of PAGE.split('|').map((x) => /^(.*) (\S+)$/.exec(x))) { const i = NUTRIENTS.findIndex((d) => d.col.startsWith(`${name} (`)); assert.equal(C.fmt2(n[i]), v === '-' ? '' : v, name); }
});
test('net carbs subtract fiber and sugar alcohols, as Cronometer does by default', () => { const n = fromOff({ 'energy-kcal_100g': 200, carbohydrates_100g: 60, fiber_100g: 10, polyols_100g: 25 }); assert.equal(n[IDX.netCarbs], 25); });

const week = [entry(usda(16015), { min: 500 }), entry(usda(20137), { min: 780 }), entry(usda(16126), { min: 1185, day: '2026-12-21' })];
const roundTrip = (file, o = {}) => { const L = C.learnLayout(file); return L; };
test('copying the layout of a file reproduces that file exactly', () => {
  const std = [C.servingsCsv(week, '2026-12-20', '2026-12-21'), C.servingsCsv(week, '2026-12-20', '2026-12-21', { nutrients: false })];
  for (const [f, nutrients] of [[std[0], true], [std[1], false]]) { const { layout, kind } = roundTrip(f); assert.equal(kind, 'servings'); assert.equal(C.servingsCsv(week, '2026-12-20', '2026-12-21', { layout, nutrients }), f); }
  for (const groups of [false, true]) { const f = C.dailyCsv(week, '2026-12-20', '2026-12-21', { groups }), { layout, kind } = roundTrip(f); assert.equal(kind, 'daily'); assert.equal(C.dailyCsv(week, '2026-12-20', '2026-12-21', { groups, layout }), f); }
});
test('other account settings: US dates, 24-hour clock, extra and reordered nutrients, renamed meals', () => {
  const own = 'Day,Time,Group,Food Name,Amount,Energy (kcal),Choline (mg),Biotin (\u00b5g),Protein (g),Mystery (g),Category\r\n12/9/2026,08:15 ,"Meal 1","Oats","1.00 cup",300.00,1.00,,10.00,1.00,"Cereal"\r\n12/20/2026,18:05 ,"Post-workout","Rice","1.00 cup",200.00,1.00,,4.00,1.00,"Grains"\r\n';
  const { layout, groups, unknown, ambiguous } = C.learnLayout(own); assert.deepEqual(groups, ['Meal 1', 'Post-workout']); assert.deepEqual(unknown, ['Mystery (g)']); assert.equal(ambiguous, false);
  const out = C.servingsCsv([{ ...week[0], day: '2026-12-09', group: 'Meal 1' }], '2026-12-01', '2026-12-31', { layout });
  assert.equal(out, 'Day,Time,Group,Food Name,Amount,Energy (kcal),Choline (mg),Biotin (\u00b5g),Protein (g),Mystery (g),Category\r\n12/9/2026,08:20 ,"Meal 1","Beans, black, mature seeds, cooked, boiled, without salt","1.00 cup",227.04,56.07,,15.24,,"Legumes and Legume Products"\r\n');
  assert.deepEqual(C.checkExport([{ ...week[0], day: '2026-12-09' }], '2026-12-01', '2026-12-31', { servings: out, layout }), []);
  const eu = C.learnLayout('Date,Group,Energy (kJ),Protein (g),Completed\n25/09/2026,Breakfast,100.00,1.00,true\n25/09/2026,Total,100.00,1.00,true\n'); assert.deepEqual(eu.layout.date, { order: 'DMY', sep: '/', pad: true }); assert.deepEqual(eu.groups, ['Breakfast']);
  assert.equal(C.dailyCsv(week.slice(0, 1), '2026-12-20', '2026-12-20', { layout: eu.layout }), 'Date,Energy (kJ),Protein (g),Completed\n20/12/2026,949.94,15.24,false\n');
  assert.equal(C.learnLayout('Date,Energy (kcal),Completed\n9/4/2026,1.00,true\n').ambiguous, true);
  for (const bad of ['', 'a,b\n1,2\n', 'Date,Weight\n2026-01-01,80\n', '{"x":1}']) assert.throws(() => C.learnLayout(bad), /Cronometer/);
});
test('renamed meals are matched by name, then by the time they are logged', () => {
  const { groupTimes } = C.learnLayout('Day,Time,Group,Food Name,Amount,Category\n2026-12-20,8:00 AM,"Meal 1","X","1.00 g","Y"\n2026-12-20,12:10 AM,"Late","X","1.00 g","Y"\n2026-12-21,7:40 AM,"Meal 1","X","1.00 g","Y"\n2026-12-20,1:00 PM,"LUNCH","X","1.00 g","Y"\n2026-12-20,,"Extra","X","1.00 g","Y"\n'); assert.deepEqual(groupTimes, { 'Meal 1': 480, Late: 10, LUNCH: 780 });
  const f = C.fitMeals(['Meal 1', 'LUNCH', 'Dinner', 'Late', 'Extra'], groupTimes); assert.deepEqual(f.bounds.map((x) => x[1]), ['Meal 1', 'LUNCH', 'Snacks', 'Dinner', 'Late']); assert.deepEqual(f.unplaced, ['Extra']);
  assert.deepEqual(C.fitMeals(['Breakfast', 'Dinner'], {}).bounds, C.DEFAULT_BOUNDS);
});
test('a bare servings file from the account can still carry nutrients when asked', () => { const { layout } = C.learnLayout('Day,Time,Group,Food Name,Amount,Category\n2026-12-20,8:00 AM,"Breakfast","X","1.00 g","Y"\n'); assert.equal(C.headings('servings', { layout, nutrients: true }).join(), C.headings('servings').join()); assert.equal(C.headings('servings', { layout, nutrients: false }).join(), 'Day,Time,Group,Food Name,Amount,Category'); });

const state = (o = {}) => ({ entries: [], foods: [], meals: [], kv: {}, gone: {}, ...o });
test('the log file holds everything, stores each food once, and reads back identically', () => {
  const es = Array.from({ length: 300 }, (_, i) => entry(usda([16015, 20137, 16126][i % 3]), { day: C.addDays('2026-01-01', i), min: i * 4, mod: 1000 + i, barcode: '' })), full = state({ entries: es, foods: [{ id: 'custom:1', src: 'custom:1', name: 'P', n: usda(16015).n, portions: [['g', 0.01]], mod: 5 }], meals: [{ id: 'm', name: 'M', items: [usda(16015)], mod: 6 }], kv: { goals: { protein: { min: 1 } } }, gone: { z: 9 } });
  const text = C.packLog(full), back = C.unpackLog(text); assert.equal(JSON.parse(text).foods.length, 3); assert.ok(text.length < 80000, String(text.length));
  assert.deepEqual(back.entries.map((e) => [e.id, e.day, e.min, e.qty, e.unit, e.name, C.nutrientsOf(e)]), [...es].sort(C.byTime).map((e) => [e.id, e.day, e.min, e.qty, e.unit, e.name, C.nutrientsOf(e)])); assert.deepEqual([back.foods, back.meals, back.kv, back.gone], [full.foods, full.meals, full.kv, full.gone]);
  assert.equal(C.servingsCsv(back.entries, '2026-01-01', '2026-12-31'), C.servingsCsv(es, '2026-01-01', '2026-12-31'));
});
test('a damaged or foreign file changes nothing', () => {
  const good = JSON.parse(C.packLog(state({ entries: week.map((e) => ({ ...e, mod: 1 })) }))), edit = (fn) => { const d = structuredClone(good); fn(d); return JSON.stringify(d); };
  for (const t of ['', 'x', '{}', '[]', 'null', edit((d) => { d.entries[0].day = '2026-13-01'; }), edit((d) => { d.entries[1].qty = 0; }), edit((d) => { d.entries[2].food = 99; }), edit((d) => { d.foods[0].n[0] = 'a'; }), C.packLog(state({ entries: week })).slice(0, -40)]) assert.throws(() => C.unpackLog(t));
  const shuffled = edit((d) => { d.nutrients.reverse(); d.foods.forEach((f) => f.n.reverse()); }); assert.deepEqual(C.unpackLog(shuffled).entries[0].n, C.unpackLog(JSON.stringify(good)).entries[0].n);
});
test('combining two copies: newest wins, deletions stick, nothing is lost, and order doesn\u2019t matter', () => {
  const e = (id, mod, qty = 1) => ({ ...week[0], id, mod, qty }), ids = (s) => s.entries.map((x) => `${x.id}:${x.qty}`).sort().join();
  const a = state({ entries: [e('1', 10), e('2', 50, 5), e('4', 5)], gone: { 3: 100 } }), b = state({ entries: [e('1', 20, 2), e('2', 40, 4), e('3', 90), e('5', 1)], gone: { 4: 6 } });
  assert.equal(ids(C.mergeLogs(a, b)), '1:2,2:5,5:1'); assert.equal(ids(C.mergeLogs(b, a)), '1:2,2:5,5:1');
  assert.equal(ids(C.mergeLogs(state({ entries: [e('3', 200, 9)] }), a)), '1:1,2:5,3:9,4:1'); // brought back after being deleted
  const m = C.mergeLogs(a, b); assert.equal(ids(C.mergeLogs(m, b)), ids(m)); assert.equal(ids(C.mergeLogs(m, m)), ids(m));
});

test('combining with the log file: nothing is lost, newer versions win, and clean devices take the file\u2019s settings', () => {
  const e = (id, mod, qty = 1) => ({ id, mod, qty }), side = (entries, kv = {}, gone = {}) => ({ entries, foods: [], meals: [], kv, gone });
  const a = side([e('x', 5), e('y', 9, 2)], { goals: { fiber: { min: 35 } }, done: { '2026-12-24': true } }, { z: 7 }), f = side([e('y', 3), e('z', 6), e('w', 4)], { goals: { fiber: { min: 30 } } });
  const dirty = C.combine(a, f, false); assert.deepEqual(dirty.log.entries.map((x) => [x.id, x.qty]).sort(), [['w', 1], ['x', 1], ['y', 2]]); assert.equal(dirty.log.kv.goals.fiber.min, 35); assert.equal(dirty.inFile, false); assert.equal(dirty.here, false);
  const clean = C.combine(a, f, true); assert.equal(clean.log.kv.goals.fiber.min, 30); assert.equal(clean.log.kv.done, undefined); assert.equal(clean.log.entries.length, 3);
  const same = C.combine(a, structuredClone(a), true); assert(same.inFile && same.here);
  const goalsOnly = C.combine(a, { ...structuredClone(a), kv: {} }, false); assert.equal(goalsOnly.inFile, false, 'a changed goal alone still needs saving');
  const empty = C.combine(side([]), f, true); assert(empty.inFile && !empty.here);
});
