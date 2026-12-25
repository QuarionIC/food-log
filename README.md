# Food Log

A food log that runs entirely in the browser: https://quarionic.github.io/food-log/

- Timeline by hour, with a plate, tap-to-select, and copy, move and paste across days
- 8,789 USDA foods built in (works offline), plus brand search, barcode scanning and foods entered from a label
- Exports in Cronometer's CSV format, checked against the log before every export
- Nothing is uploaded. Your log is one file, `food-log.json`, that you keep in Files. Chrome and Edge update it after every change; iPhone browsers can't write to Files on their own, so there you tap Save and choose Save to Files

## Export format

| File | Cronometer's name for it | Contents |
| --- | --- | --- |
| `dailysummary.csv` | Export Daily Nutrition | One row per day (optionally one per meal plus `Total`), 61 nutrients, `Completed` |
| `servings.csv` | Export Food & Recipe Entries | One row per food: `Day,Time,Group,Food Name,Amount,…,Category` |

UTF-8 without a byte order mark, LF line ends, ISO dates, `8:33 AM` times, two decimals. An empty cell means the food has no data for that nutrient; `0.00` means zero.
Since mid-2026 Cronometer's own `servings.csv` has no nutrient columns on many accounts. This app includes them by default; a switch leaves them out.

**Match my own Cronometer file** (on the export screen) copies the layout of a file you exported yourself: columns and their order, date and time style, line ends, quoting and meal names. Only the layout is read.

Nutrient rules follow Cronometer's published figures for USDA foods: folate as DFE, net carbs as carbs minus fiber minus sugar alcohols, and ALA, LA and AA left blank when USDA only has a combined value. The tests check a USDA food against Cronometer's own page.

## Development

No build step. `npm test` runs the tests. Run `node tools/stamp.mjs` before each release so phones pick up the new version.
`tools/build_foods.mjs` rebuilds `data/foods.json` from the USDA SR28 text files.

Data: USDA National Nutrient Database for Standard Reference, Release 28 (public domain); USDA FoodData Central; Open Food Facts (ODbL). Barcode reading: ZXing (Apache 2.0).
