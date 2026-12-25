# Food Log

A food log that runs entirely in the browser: https://quarionic.github.io/food-log/

- Timeline by hour, with a plate, tap-to-select, and copy, move and paste across days
- 8,789 USDA foods built in (works offline), plus brand search, barcode scanning and foods entered from a label
- Exports in Cronometer's CSV format, checked against the log before every export
- Nothing is uploaded. The log is stored on the device; use Settings, Save a backup

## Export format

| File | Cronometer's name for it | Contents |
| --- | --- | --- |
| `dailysummary.csv` | Export Daily Nutrition | One row per day (optionally one per meal plus `Total`), 61 nutrients, `Completed` |
| `servings.csv` | Export Food & Recipe Entries | One row per food: `Day,Time,Group,Food Name,Amount,…,Category` |

UTF-8 without a byte order mark, LF line ends, ISO dates, `8:33 AM` times, two decimals. An empty cell means the food has no data for that nutrient; `0.00` means zero.
Since mid-2026 Cronometer's own `servings.csv` has no nutrient columns. This app includes them by default, in the order Cronometer used in spring 2026; a switch leaves them out.

## Development

No build step. `npm test` runs the tests. Run `node tools/stamp.mjs` before each release so phones pick up the new version.
`tools/build_foods.mjs` rebuilds `data/foods.json` from the USDA SR28 text files.

Data: USDA National Nutrient Database for Standard Reference, Release 28 (public domain); USDA FoodData Central; Open Food Facts (ODbL). Barcode reading: ZXing (Apache 2.0).
