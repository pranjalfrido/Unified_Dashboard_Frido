# Year-on-year re-check: 3 categories

Source: the real payload `api/data/demand/summary.json.gz` (as of 2026-12-29) and the weekly product history files next to it. Re-run with `npx vitest run src/demand/trends.test.js` (the test `real payload YoY`); the maths is `yoyFromWeeks` in `src/demand/trends.js`.

## What YoY means here
- Year-on-year (12-month trend) = average monthly sales rate of the last 12 complete months, divided by the same for the 12 months before, minus 1.
- Months: Dec 2025 – Nov 2026 (this year) against Dec 2024 – Nov 2025 (last year). Both windows start after stock history begins (3 May 2024), so the in-stock days are real counts.
- Monthly sales rate = units sold in the month / days the item was in stock (days that sold while out of stock also count, as the generator does). Only days the product could be bought are used, so a stock-out year does not look like a demand drop.
- Like-for-like (last 30 days) = same SKUs that sold in both years. Total = all units, including SKUs that did not exist last year. They come from `growth.byCategory`.

## The numbers (units and days for the SAME 12 months in each year)
| Category | Units this year | Units last year | In-stock days this year (days incl. sold-while-out) | In-stock days last year (days incl. sold-while-out) | Rate/day this year | Rate/day last year | YoY from history | YoY in payload (`seasonalityYoY`) | Like-for-like, last 30 d | Total, last 30 d |
|---|---|---|---|---|---|---|---|---|---|---|
| Cushions | 406,889 | 372,399 | 7,426 (9,012) | 2,387 (6,183) | 45.2 | 65.4 | -31% | -42% | +10% | +37% |
| Insoles | 327,369 | 406,710 | 5,194 (5,281) | 2,088 (4,933) | 61.8 | 88.7 | -30% | -42% | -30% | -30% |
| Pillows | 866,400 | 627,994 | 9,595 (11,981) | 2,602 (7,024) | 73.7 | 96.8 | -24% | -25% | -30% | -10% |

Days are product-days: each product counts once per day, summed over the category's products. "In-stock days" = days with stock only; the bracket adds days that sold while the shelf was empty (used for the rate).

## How to read it
- Cushions: units went UP 9% (406,889 vs 372,399) but the average daily rate went DOWN, because last year the products sold on more empty-shelf days (pre-orders) and the range grew. Total growth (+37%) counts new SKUs, like-for-like (+10%) does not.
- Insoles: units fell 19%; like-for-like and total are equal (-30%) because no new SKUs launched.
- Pillows: payload YoY (-25%) matches the history re-check (-24%).
- The payload figure is computed per SKU-day inside the generator, the re-check per product-day from the weekly files, so they can differ by a few points when a category's SKU mix changed (Cushions, Insoles). For Mobility (+34% payload, +184% re-check) and Personal Care the mix changed so much (many new SKUs, most of them out of stock last year) that the two are not comparable: use like-for-like for those.
- Last year's in-stock days are far fewer than this year's for most categories (e.g. Pillows 2,602 vs 9,595 days with stock), which is why growth is shown on rate per in-stock day and in both ways (like-for-like and total).
