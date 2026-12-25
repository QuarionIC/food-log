// Builds data/foods.json from the raw USDA SR28 text files (public domain).
// Usage: node tools/build_foods.mjs <dir with FOOD_DES.txt, NUT_DATA.txt, WEIGHT.txt, FD_GROUP.txt> data/foods.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fromUsda, NUTRIENTS } from '../js/nutrients.js';
const [dir, out] = process.argv.slice(2);
const rows = (f) => readFileSync(`${dir}/${f}`, 'latin1').split(/\r?\n/).filter(Boolean)
  .map((l) => l.split('^').map((c) => c.replace(/^~|~$/g, '')));

const CATEGORY = { 'Meals, Entrees, and Side Dishes': 'Meals, Entrees, and Sidedishes' }; // Cronometer's spelling
const groups = rows('FD_GROUP.txt').map(([id, name]) => ({ id, name: CATEGORY[name] ?? name }));
const nut = new Map();
for (const [id, num, val] of rows('NUT_DATA.txt')) {
  if (!nut.has(id)) nut.set(id, {});
  nut.get(id)[num] = Number(val);
}
const portions = new Map();
for (const [id, , amt, desc, g] of rows('WEIGHT.txt')) {
  const a = Number(amt), grams = Number(g);
  if (!(a > 0) || !(grams > 0)) continue;
  if (!portions.has(id)) portions.set(id, []);
  const per = Number((grams / a).toPrecision(6));
  const list = portions.get(id);
  if (!list.some((p) => p[0] === desc)) list.push([desc, per]);
}
const foods = rows('FOOD_DES.txt').map((r) => {
  const [id, grp, name, , common] = r;
  const n = fromUsda(nut.get(id) ?? {});
  return [Number(id), name.replace(/\s+/g, ' ').trim(), groups.findIndex((g) => g.id === grp),
    portions.get(id) ?? [], n.map((v) => (v == null ? '' : String(v))).join(','), common || 0];
});
writeFileSync(out, JSON.stringify({ source: 'USDA National Nutrient Database for Standard Reference, Release 28',
  cols: NUTRIENTS.map((x) => x.key), groups: groups.map((g) => g.name), foods }));
console.log(foods.length, 'foods');
