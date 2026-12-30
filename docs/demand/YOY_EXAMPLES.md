# Year-on-year: one method, five categories (30 Dec 2026)

Source: the regenerated nightly payload `api/data/demand/summary.json.gz` (`summary.yoy`, as of 2026-12-29) and the weekly product history files next to it. The test `real payload YoY` in `src/demand/generator.test.js` recomputes these figures independently from the weekly history files and checks they agree.

## The method (same everywhere on the page)
- Window: the last 12 complete months before the data month (Dec 2025 – Nov 2026) against the same months a year earlier (Dec 2024 – Nov 2025).
- Rate = units sold ÷ product-days. A product-day counts when any SKU of the product was in stock that day, or sold anyway. Days with no stock and no orders are left out. A category pools the units and the days of its products.
- **Like-for-like** = only SKUs that sold in both windows. **Total** = all SKUs.
- **Mix changed** = more than 50% of this year's units come from SKUs that sold nothing last year. The page then shows "mix changed" instead of Total (like-for-like is still shown).
- No figure when either window has fewer than 30 in-stock days.

## The numbers
| Category | Units this year / last year | In-stock days this year / last year | Rate per day this year / last year | Like-for-like | Total | Mix changed |
|---|---|---|---|---|---|---|
| Cushions | 396,820 / 373,480 | 7,483 / 5,258 | 53.0 / 71.0 | -16% | -25% | no (9% new) |
| Insoles | 321,257 / 408,370 | 5,110 / 4,325 | 62.9 / 94.4 | -33% | -33% | no |
| Mobility | 45,969 / 5,850 | 10,719 / 2,656 | 4.3 / 2.2 | -19% | +95% | yes (66% new) |
| Personal Care | 135,775 / 23,893 | 3,633 / 1,080 | 37.4 / 22.1 | -12% | +69% | yes (74% new) |
| Pillows | 844,950 / 630,533 | 9,789 / 5,830 | 86.3 / 108.2 | -2% | -20% | no (7% new) |

## How to read it
- Cushions: units rose 6% but the daily rate fell, because last year the products were in stock fewer days (5,258 vs 7,483) and sold less per day on average.
- Insoles: no new SKUs, so like-for-like and total are the same (-33%).
- Mobility and Personal Care: most of this year's units come from SKUs that did not sell last year, so Total is not comparable. Use like-for-like.

## Correction to the first version of this file
The first version (-31% Cushions, -30% Insoles, -24% Pillows, +184% Mobility) added `inStockDays + oosDays` from the weekly history for every week with a sale. Both values are the MAXIMUM across a product's variants, so one product-week could count up to 14 days. That overstated the days and made growth look worse by up to 6 points. The old payload (-42% Cushions, -42% Insoles, +34% Mobility) used yet another per-SKU method. The figures above replace both; the payload, the Trends tab and the deep-dive now read the same `summary.yoy`.
