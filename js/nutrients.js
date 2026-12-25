// The nutrient columns of Cronometer's CSV exports, in Cronometer's order.
// Header text is copied exactly, including the micro sign (U+00B5).
// `nums` are USDA nutrient numbers, first match wins; `sum` adds whichever are present.
// `off` is the Open Food Facts field and the factor from grams to this unit.
// Fatty acid rules follow Cronometer's own figures for USDA foods: ALA, LA and AA stay blank when USDA
// only has an undifferentiated value, while Omega-3 and Omega-6 still count it.
const VISIBLE = [
  { key: 'kcal', col: 'Energy (kcal)', name: 'Energy', unit: 'kcal', group: 'General', nums: ['208'], off: ['energy-kcal', 1] },
  { key: 'alcohol', col: 'Alcohol (g)', name: 'Alcohol', unit: 'g', group: 'General', nums: ['221'] },
  { key: 'caffeine', col: 'Caffeine (mg)', name: 'Caffeine', unit: 'mg', group: 'General', nums: ['262'], off: ['caffeine', 1e3] },
  { key: 'oxalate', col: 'Oxalate (mg)', name: 'Oxalate', unit: 'mg', group: 'General', nums: [] },
  { key: 'phytate', col: 'Phytate (mg)', name: 'Phytate', unit: 'mg', group: 'General', nums: [] },
  { key: 'water', col: 'Water (g)', name: 'Water', unit: 'g', group: 'General', nums: ['255'] },
  { key: 'b1', col: 'B1 (Thiamine) (mg)', name: 'B1 (thiamine)', unit: 'mg', group: 'Vitamins', nums: ['404'], off: ['vitamin-b1', 1e3] },
  { key: 'b2', col: 'B2 (Riboflavin) (mg)', name: 'B2 (riboflavin)', unit: 'mg', group: 'Vitamins', nums: ['405'], off: ['vitamin-b2', 1e3] },
  { key: 'b3', col: 'B3 (Niacin) (mg)', name: 'B3 (niacin)', unit: 'mg', group: 'Vitamins', nums: ['406'], off: ['vitamin-pp', 1e3] },
  { key: 'b5', col: 'B5 (Pantothenic Acid) (mg)', name: 'B5 (pantothenic acid)', unit: 'mg', group: 'Vitamins', nums: ['410'], off: ['pantothenic-acid', 1e3] },
  { key: 'b6', col: 'B6 (Pyridoxine) (mg)', name: 'B6 (pyridoxine)', unit: 'mg', group: 'Vitamins', nums: ['415'], off: ['vitamin-b6', 1e3] },
  { key: 'b12', col: 'B12 (Cobalamin) (\u00b5g)', name: 'B12 (cobalamin)', unit: '\u00b5g', group: 'Vitamins', nums: ['418'], off: ['vitamin-b12', 1e6] },
  { key: 'folate', col: 'Folate (\u00b5g)', name: 'Folate', unit: '\u00b5g', group: 'Vitamins', nums: ['435', '417'], off: ['vitamin-b9', 1e6] },
  { key: 'vitA', col: 'Vitamin A (\u00b5g)', name: 'Vitamin A', unit: '\u00b5g', group: 'Vitamins', nums: ['320'], off: ['vitamin-a', 1e6] },
  { key: 'vitC', col: 'Vitamin C (mg)', name: 'Vitamin C', unit: 'mg', group: 'Vitamins', nums: ['401'], off: ['vitamin-c', 1e3] },
  { key: 'vitD', col: 'Vitamin D (IU)', name: 'Vitamin D', unit: 'IU', group: 'Vitamins', nums: ['324'], off: ['vitamin-d', 4e7] },
  { key: 'vitE', col: 'Vitamin E (mg)', name: 'Vitamin E', unit: 'mg', group: 'Vitamins', nums: ['323'], off: ['vitamin-e', 1e3] },
  { key: 'vitK', col: 'Vitamin K (\u00b5g)', name: 'Vitamin K', unit: '\u00b5g', group: 'Vitamins', nums: ['430'], off: ['vitamin-k', 1e6] },
  { key: 'calcium', col: 'Calcium (mg)', name: 'Calcium', unit: 'mg', group: 'Minerals', nums: ['301'], off: ['calcium', 1e3] },
  { key: 'copper', col: 'Copper (mg)', name: 'Copper', unit: 'mg', group: 'Minerals', nums: ['312'], off: ['copper', 1e3] },
  { key: 'iron', col: 'Iron (mg)', name: 'Iron', unit: 'mg', group: 'Minerals', nums: ['303'], off: ['iron', 1e3] },
  { key: 'magnesium', col: 'Magnesium (mg)', name: 'Magnesium', unit: 'mg', group: 'Minerals', nums: ['304'], off: ['magnesium', 1e3] },
  { key: 'manganese', col: 'Manganese (mg)', name: 'Manganese', unit: 'mg', group: 'Minerals', nums: ['315'], off: ['manganese', 1e3] },
  { key: 'phosphorus', col: 'Phosphorus (mg)', name: 'Phosphorus', unit: 'mg', group: 'Minerals', nums: ['305'], off: ['phosphorus', 1e3] },
  { key: 'potassium', col: 'Potassium (mg)', name: 'Potassium', unit: 'mg', group: 'Minerals', nums: ['306'], off: ['potassium', 1e3] },
  { key: 'selenium', col: 'Selenium (\u00b5g)', name: 'Selenium', unit: '\u00b5g', group: 'Minerals', nums: ['317'], off: ['selenium', 1e6] },
  { key: 'sodium', col: 'Sodium (mg)', name: 'Sodium', unit: 'mg', group: 'Minerals', nums: ['307'], off: ['sodium', 1e3] },
  { key: 'zinc', col: 'Zinc (mg)', name: 'Zinc', unit: 'mg', group: 'Minerals', nums: ['309'], off: ['zinc', 1e3] },
  { key: 'netCarbs', col: 'Net Carbs (g)', name: 'Net carbs', unit: 'g', group: 'Carbohydrates', nums: [], derived: true },
  { key: 'carbs', col: 'Carbs (g)', name: 'Carbs', unit: 'g', group: 'Carbohydrates', nums: ['205'], off: ['carbohydrates', 1] },
  { key: 'fiber', col: 'Fiber (g)', name: 'Fiber', unit: 'g', group: 'Carbohydrates', nums: ['291', '293'], off: ['fiber', 1] },
  { key: 'insolFiber', col: 'Insoluble Fiber (g)', name: 'Insoluble fiber', unit: 'g', group: 'Carbohydrates', nums: ['297'], off: ['insoluble-fiber', 1] },
  { key: 'solFiber', col: 'Soluble Fiber (g)', name: 'Soluble fiber', unit: 'g', group: 'Carbohydrates', nums: ['295'], off: ['soluble-fiber', 1] },
  { key: 'starch', col: 'Starch (g)', name: 'Starch', unit: 'g', group: 'Carbohydrates', nums: ['209'], off: ['starch', 1] },
  { key: 'sugars', col: 'Sugars (g)', name: 'Sugars', unit: 'g', group: 'Carbohydrates', nums: ['269', '269.3'], off: ['sugars', 1] },
  { key: 'addedSugars', col: 'Added Sugars (g)', name: 'Added sugars', unit: 'g', group: 'Carbohydrates', nums: ['539'], off: ['added-sugars', 1] },
  { key: 'fat', col: 'Fat (g)', name: 'Fat', unit: 'g', group: 'Fats', nums: ['204'], off: ['fat', 1] },
  { key: 'cholesterol', col: 'Cholesterol (mg)', name: 'Cholesterol', unit: 'mg', group: 'Fats', nums: ['601'], off: ['cholesterol', 1e3] },
  { key: 'mono', col: 'Monounsaturated (g)', name: 'Monounsaturated', unit: 'g', group: 'Fats', nums: ['645'], off: ['monounsaturated-fat', 1] },
  { key: 'poly', col: 'Polyunsaturated (g)', name: 'Polyunsaturated', unit: 'g', group: 'Fats', nums: ['646'], off: ['polyunsaturated-fat', 1] },
  { key: 'sat', col: 'Saturated (g)', name: 'Saturated', unit: 'g', group: 'Fats', nums: ['606'], off: ['saturated-fat', 1] },
  { key: 'trans', col: 'Trans-Fats (g)', name: 'Trans fats', unit: 'g', group: 'Fats', nums: ['605'], off: ['trans-fat', 1] },
  { key: 'omega3', col: 'Omega-3 (g)', name: 'Omega-3', unit: 'g', group: 'Fats', sum: [['851', '619'], ['627'], ['629'], ['631'], ['621'], ['852']], nums: [], off: ['omega-3-fat', 1] },
  { key: 'ala', col: 'ALA (g)', name: 'ALA', unit: 'g', group: 'Fats', nums: ['851'], off: ['alpha-linolenic-acid', 1] },
  { key: 'dha', col: 'DHA (g)', name: 'DHA', unit: 'g', group: 'Fats', nums: ['621'], off: ['docosahexaenoic-acid', 1] },
  { key: 'epa', col: 'EPA (g)', name: 'EPA', unit: 'g', group: 'Fats', nums: ['629'], off: ['eicosapentaenoic-acid', 1] },
  { key: 'omega6', col: 'Omega-6 (g)', name: 'Omega-6', unit: 'g', group: 'Fats', sum: [['675', '618'], ['685'], ['672'], ['853'], ['855']], nums: [], off: ['omega-6-fat', 1] },
  { key: 'aa', col: 'AA (g)', name: 'AA', unit: 'g', group: 'Fats', nums: ['855'], off: ['arachidonic-acid', 1] },
  { key: 'la', col: 'LA (g)', name: 'LA', unit: 'g', group: 'Fats', nums: ['675'], off: ['linoleic-acid', 1] },
  { key: 'cystine', col: 'Cystine (g)', name: 'Cystine', unit: 'g', group: 'Protein', nums: ['507'] },
  { key: 'histidine', col: 'Histidine (g)', name: 'Histidine', unit: 'g', group: 'Protein', nums: ['512'] },
  { key: 'isoleucine', col: 'Isoleucine (g)', name: 'Isoleucine', unit: 'g', group: 'Protein', nums: ['503'] },
  { key: 'leucine', col: 'Leucine (g)', name: 'Leucine', unit: 'g', group: 'Protein', nums: ['504'] },
  { key: 'lysine', col: 'Lysine (g)', name: 'Lysine', unit: 'g', group: 'Protein', nums: ['505'] },
  { key: 'methionine', col: 'Methionine (g)', name: 'Methionine', unit: 'g', group: 'Protein', nums: ['506'] },
  { key: 'phenylalanine', col: 'Phenylalanine (g)', name: 'Phenylalanine', unit: 'g', group: 'Protein', nums: ['508'] },
  { key: 'protein', col: 'Protein (g)', name: 'Protein', unit: 'g', group: 'Protein', nums: ['203'], off: ['proteins', 1] },
  { key: 'threonine', col: 'Threonine (g)', name: 'Threonine', unit: 'g', group: 'Protein', nums: ['502'] },
  { key: 'tryptophan', col: 'Tryptophan (g)', name: 'Tryptophan', unit: 'g', group: 'Protein', nums: ['501'] },
  { key: 'tyrosine', col: 'Tyrosine (g)', name: 'Tyrosine', unit: 'g', group: 'Protein', nums: ['509'] },
  { key: 'valine', col: 'Valine (g)', name: 'Valine', unit: 'g', group: 'Protein', nums: ['510'] },
];
// Nutrients Cronometer tracks but hides by default. They are exported when the person's own file has them.
const HIDDEN = [
  { key: 'ash', col: 'Ash (g)', name: 'Ash', unit: 'g', group: 'General', nums: ['207'] },
  { key: 'bhb', col: 'Beta-Hydroxybutyrate (g)', name: 'Beta-Hydroxybutyrate', unit: 'g', group: 'General', nums: [] },
  { key: 'allulose', col: 'Allulose (g)', name: 'Allulose', unit: 'g', group: 'Carbohydrates', nums: [] },
  { key: 'fructose', col: 'Fructose (g)', name: 'Fructose', unit: 'g', group: 'Carbohydrates', nums: ['212'], off: ['fructose', 1] },
  { key: 'galactose', col: 'Galactose (g)', name: 'Galactose', unit: 'g', group: 'Carbohydrates', nums: ['287'] },
  { key: 'glucose', col: 'Glucose (g)', name: 'Glucose', unit: 'g', group: 'Carbohydrates', nums: ['211'], off: ['glucose', 1] },
  { key: 'lactose', col: 'Lactose (g)', name: 'Lactose', unit: 'g', group: 'Carbohydrates', nums: ['213'], off: ['lactose', 1] },
  { key: 'maltose', col: 'Maltose (g)', name: 'Maltose', unit: 'g', group: 'Carbohydrates', nums: ['214'], off: ['maltose', 1] },
  { key: 'sucrose', col: 'Sucrose (g)', name: 'Sucrose', unit: 'g', group: 'Carbohydrates', nums: ['210'], off: ['sucrose', 1] },
  { key: 'sugarAlcohol', col: 'Sugar Alcohol (g)', name: 'Sugar Alcohol', unit: 'g', group: 'Carbohydrates', nums: ['299'], off: ['polyols', 1] },
  { key: 'phytosterol', col: 'Phytosterol (mg)', name: 'Phytosterol', unit: 'mg', group: 'Fats', nums: ['636'] },
  { key: 'alanine', col: 'Alanine (g)', name: 'Alanine', unit: 'g', group: 'Protein', nums: ['513'] },
  { key: 'arginine', col: 'Arginine (g)', name: 'Arginine', unit: 'g', group: 'Protein', nums: ['511'] },
  { key: 'aspartic', col: 'Aspartic acid (g)', name: 'Aspartic acid', unit: 'g', group: 'Protein', nums: ['514'] },
  { key: 'glutamic', col: 'Glutamic acid (g)', name: 'Glutamic acid', unit: 'g', group: 'Protein', nums: ['515'] },
  { key: 'glycine', col: 'Glycine (g)', name: 'Glycine', unit: 'g', group: 'Protein', nums: ['516'] },
  { key: 'hydroxyproline', col: 'Hydroxyproline (g)', name: 'Hydroxyproline', unit: 'g', group: 'Protein', nums: ['521'] },
  { key: 'proline', col: 'Proline (g)', name: 'Proline', unit: 'g', group: 'Protein', nums: ['517'] },
  { key: 'serine', col: 'Serine (g)', name: 'Serine', unit: 'g', group: 'Protein', nums: ['518'] },
  { key: 'biotin', col: 'Biotin (\u00b5g)', name: 'Biotin', unit: '\u00b5g', group: 'Vitamins', nums: ['416'], off: ['biotin', 1e6] },
  { key: 'choline', col: 'Choline (mg)', name: 'Choline', unit: 'mg', group: 'Vitamins', nums: ['421'], off: ['choline', 1e3] },
  { key: 'alphaCarotene', col: 'Alpha-carotene (\u00b5g)', name: 'Alpha-carotene', unit: '\u00b5g', group: 'Vitamins', nums: ['322'] },
  { key: 'betaCarotene', col: 'Beta-carotene (\u00b5g)', name: 'Beta-carotene', unit: '\u00b5g', group: 'Vitamins', nums: ['321'], off: ['beta-carotene', 1e6] },
  { key: 'cryptoxanthin', col: 'Beta-cryptoxanthin (\u00b5g)', name: 'Beta-cryptoxanthin', unit: '\u00b5g', group: 'Vitamins', nums: ['334'] },
  { key: 'lutein', col: 'Lutein+Zeaxanthin (\u00b5g)', name: 'Lutein+Zeaxanthin', unit: '\u00b5g', group: 'Vitamins', nums: ['338'] },
  { key: 'lycopene', col: 'Lycopene (\u00b5g)', name: 'Lycopene', unit: '\u00b5g', group: 'Vitamins', nums: ['337'] },
  { key: 'retinol', col: 'Retinol (\u00b5g)', name: 'Retinol', unit: '\u00b5g', group: 'Vitamins', nums: ['319'] },
  { key: 'vitAiu', col: 'Vitamin A (IU)', name: 'Vitamin A (IU)', unit: 'IU', group: 'Vitamins', nums: ['318'] },
  { key: 'betaTocopherol', col: 'Beta Tocopherol (mg)', name: 'Beta Tocopherol', unit: 'mg', group: 'Vitamins', nums: ['341'] },
  { key: 'deltaTocopherol', col: 'Delta Tocopherol (mg)', name: 'Delta Tocopherol', unit: 'mg', group: 'Vitamins', nums: ['343'] },
  { key: 'gammaTocopherol', col: 'Gamma Tocopherol (mg)', name: 'Gamma Tocopherol', unit: 'mg', group: 'Vitamins', nums: ['342'] },
  { key: 'chromium', col: 'Chromium (\u00b5g)', name: 'Chromium', unit: '\u00b5g', group: 'Minerals', nums: ['310'], off: ['chromium', 1e6] },
  { key: 'fluoride', col: 'Fluoride (\u00b5g)', name: 'Fluoride', unit: '\u00b5g', group: 'Minerals', nums: ['313'], off: ['fluoride', 1e6] },
  { key: 'iodine', col: 'Iodine (\u00b5g)', name: 'Iodine', unit: '\u00b5g', group: 'Minerals', nums: ['314'], off: ['iodine', 1e6] },
  { key: 'molybdenum', col: 'Molybdenum (\u00b5g)', name: 'Molybdenum', unit: '\u00b5g', group: 'Minerals', nums: ['316'], off: ['molybdenum', 1e6] },
];

export const NUTRIENTS = [...VISIBLE, ...HIDDEN];
export const N = NUTRIENTS.length;
export const NV = VISIBLE.length; // the first NV are the standard export columns, in order
export const IDX = Object.fromEntries(NUTRIENTS.map((x, i) => [x.key, i]));
export const GROUP_ORDER = ['General', 'Carbohydrates', 'Fats', 'Protein', 'Vitamins', 'Minerals'];

const has = (v) => typeof v === 'number' && Number.isFinite(v);
const tidy = (v) => (v == null ? null : Number(v.toPrecision(7)));

/** Cronometer's default: total carbs minus fiber minus sugar alcohols. Never below zero; unknown when carbs are unknown. */
export function withNetCarbs(n) {
  const c = n[IDX.carbs];
  n[IDX.netCarbs] = has(c) ? tidy(Math.max(0, c - (has(n[IDX.fiber]) ? n[IDX.fiber] : 0) - (has(n[IDX.sugarAlcohol]) ? n[IDX.sugarAlcohol] : 0))) : null;
  return n;
}

/** Build a nutrient array from { usdaNumber: value }. Missing stays null: "no data" is not zero. */
export function fromUsda(map) {
  const n = NUTRIENTS.map((d) => {
    if (d.sum) {
      let total = null;
      for (const alts of d.sum) {
        const k = alts.find((a) => has(map[a]));
        if (k) total = (total ?? 0) + map[k];
      }
      return tidy(total);
    }
    const k = d.nums.find((a) => has(map[a]));
    return k ? map[k] : null;
  });
  // Foods whose energy is only given under the Atwater numbers (newer USDA records).
  if (n[IDX.kcal] == null) n[IDX.kcal] = has(map['957']) ? map['957'] : has(map['958']) ? map['958'] : null;
  if (n[IDX.vitD] == null && has(map['328'])) n[IDX.vitD] = tidy(map['328'] * 40); // µg to IU
  return withNetCarbs(n);
}

/** Build a nutrient array (per 100 g) from an Open Food Facts `nutriments` object. */
export function fromOff(nut) {
  const n = NUTRIENTS.map((d) => {
    if (!d.off) return null;
    const v = Number(nut?.[`${d.off[0]}_100g`] ?? NaN);
    return Number.isFinite(v) && v >= 0 ? tidy(v * d.off[1]) : null;
  });
  if (n[IDX.kcal] == null) {
    const kj = Number(nut?.['energy-kj_100g'] ?? nut?.energy_100g ?? NaN);
    if (Number.isFinite(kj)) n[IDX.kcal] = tidy(kj / 4.184);
  }
  return withNetCarbs(n);
}

/** Older records hold fewer nutrients; the new ones are simply unknown for them. */
export const padded = (n) => (n.length >= N ? n : [...n, ...new Array(N - n.length).fill(null)]);

const norm = (s) => String(s).replace(/\u03bc/g, '\u00b5').replace(/\s+/g, ' ').trim().toLowerCase();
const BY_COL = new Map(NUTRIENTS.map((d, i) => [norm(d.col), [i, 1]]));
BY_COL.set('energy (kj)', [IDX.kcal, 4.184]); BY_COL.set('kilojoules (kj)', [IDX.kcal, 4.184]); BY_COL.set('vitamin d (\u00b5g)', [IDX.vitD, 1 / 40]);
/** A column heading from any Cronometer file -> [nutrient index, factor], or null. */
export const columnOf = (heading) => BY_COL.get(norm(heading)) ?? null;
