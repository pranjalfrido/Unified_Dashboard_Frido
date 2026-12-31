# Year-on-year: method, worked example and Sales-page reconciliation

Rewritten 30 Dec 2026 (round 5). Everything below is read from the payload built on 30 Dec 2026 (as-of 29 Dec 2026) and, for the Sales-page
comparison, from the Sales tab's own SQL run read-only on BigQuery for the same dates.

Windows: **Dec 2025 – Nov 2026** (this year) against **Dec 2024 – Nov 2025** (last year): the last 12 complete months and the 12 before.

## 1. The method (one method, two kinds of number)

**Demand (stock-out adjusted)** – the Trends columns "Demand YoY like-for-like / total", the 30-day and quarter columns, the "Demand LFL" tile.

1. For each SKU and window: `rate = SKU units ÷ SKU in-stock days` (a day counts when the SKU was stocked or sold, from its first sale on). Demand channels only (D2C, Amazon, Flipkart, quick commerce, other marketplaces).
2. A SKU needs at least 10 % of the window in stock (minimum 7 days) for its rate to count in that window.
3. The demand of a product / category = the **SUM of its SKUs' rates** (never an average per SKU-day).
4. **Total** = all SKUs. **Like-for-like (LFL)** = only SKUs that sold in both windows.
5. YoY = sum of rates this year ÷ sum of rates last year − 1.

Because of step 3 the two figures are tied together exactly:

```
Total (this year)  = LFL (this year) + demand of new SKUs
Total (last year)  = LFL (last year) + demand of SKUs that stopped
```

so Total minus LFL is the new-SKU effect less the dropped-SKU effect, and they cannot contradict each other. The payload carries
`lflRateThis, lflRateLast, enteringRate, leavingRate, newShare` for every category / product so this can be checked (and `src/demand/generator.test.js` does it for every group).

**Sales (not adjusted)** – the Trends columns "Units sold YoY" and "Revenue YoY (gross)" and the two tiles. Units = `SUM(ItemQty)`, revenue = `SUM(SellingPrice_Inc_GST)`,
all channels, all order statuses, order date, International in ₹: the same base query as the Sales tab (`api/_bq.js buildQuery`, as called by `api/bq.js`). They answer "how much did we sell";
the demand figures answer "how much would we have sold if the shelf had always been stocked, SKU by SKU". A fast-growing range reads higher on units than on demand,
because a SKU launched part-way through last year is counted at its full-year run rate in the demand method.

## 2. Worked example: Insoles (40 SKUs, all for sale)

Per-SKU units ÷ in-stock days, Dec 2025 – Nov 2026 vs Dec 2024 – Nov 2025:

| SKU | units this | days | rate this | units last | days | rate last |
|---|---|---|---|---|---|---|
| FR-INS-M | 65,863 | 365 | 180.4 | 70,420 | 365 | 192.9 |
| FR-INS-W | 41,494 | 365 | 113.7 | 42,547 | 365 | 116.6 |
| FR-DGPI-L1 | 24,778 | 365 | 67.9 | 27,547 | 365 | 75.5 |
| FR-DGPI-S1 | 22,229 | 365 | 60.9 | 20,468 | 364 | 56.2 |
| FR-ASIR-L1 | 19,469 | 365 | 53.3 | 22,717 | 365 | 62.2 |
| FR-ASIR-M1 | 15,833 | 365 | 43.4 | 19,732 | 365 | 54.1 |
| … 34 more SKUs | | | | | | |
| **Sum of the 40 SKUs** | | | **880.2** | | | **1,207.2** |

Demand YoY = 880.2 ÷ 1,207.2 − 1 = **−27.1 %**. Every Insoles SKU sold in both years, so LFL = Total = −27.1 % (payload: `yoy.byCategory.Insoles` lfl −0.2708, total −0.2708).
The old method (average units per in-stock SKU-day) gave −33.4 %.

## 3. Units and revenue YoY equal the Sales page (checked 30 Dec 2026)

The Sales tab's own `byCategory` and `totals` SQL (api/bq.js, no filters, `intlRupees` as the page calls it) was run for the two windows and compared with `summary.salesYoY`.
All 12 categories and the grand total match to the unit and the rupee.

| | Sales page units this / last | Payload units this / last | Sales page gross ₹ this / last | Payload gross ₹ this / last | Units YoY | Revenue YoY |
|---|---|---|---|---|---|---|
| Cushions | 457,904 / 426,681 | 457,904 / 426,681 | 657,973,165 / 664,496,057 | 657,973,165 / 664,496,057 | +7.3 % | −1.0 % |
| Insoles | 350,872 / 445,939 | 350,872 / 445,939 | 251,191,641 / 278,659,472 | 251,191,641 / 278,659,472 | −21.3 % | −9.9 % |
| Pillows | 1,027,786 / 737,451 | 1,027,786 / 737,451 | 1,037,916,586 / 929,184,546 | 1,037,916,586 / 929,184,546 | +39.4 % | +11.7 % |
| Footwear | 1,121,466 / 196,668 | 1,121,466 / 196,668 | 1,465,509,253 / 225,008,142 | 1,465,509,253 / 225,008,142 | +470.2 % | +551.3 % |
| **All categories** | 4,898,742 / 2,491,687 | 4,898,742 / 2,491,687 | 6,443,299,435 / 3,563,611,090 | 6,443,299,435 / 3,563,611,090 | **+96.6 %** | **+80.8 %** |

The comparison is also a test (`src/demand/trends.test.js`, "units and gross revenue YoY equal the Sales page"): it holds while the payload still uses these windows
and is skipped once the nightly build moves them.

About the Overview: its YoY compares whatever date range is selected there with the same days a year earlier, so it differs from a 12-month figure. For the dates above the
all-channel gross revenue growth is **+80.8 %** (not the +27–31 % seen on the Overview for its own dates). The tile shows the dates it covers; set the Sales page / Overview
to 1 Dec 2025 – 30 Nov 2026 to see the same number.

## 4. Before / after (same data, old vs new method)

| Category | YoY LFL old → new | YoY Total old → new | 30 days LFL / Total (new) |
|---|---|---|---|
| Footwear | +14.0 % → +13.9 % | −10.0 % → **+203.8 %** | −14.9 % / +118.5 % |
| Orthotics | −15.1 % → −22.5 % | −15.4 % → +135.2 % | +1.7 % / +118.3 % |
| Cushions | −16.4 % → −13.6 % | −25.3 % → +2.9 % | +10.7 % / +37.0 % |
| Pillows | −1.8 % → +0.8 % | −20.2 % → +19.9 % | −28.3 % / −10.0 % |
| Insoles | −33.4 % → −27.1 % | −33.4 % → −27.1 % | −28.2 % / −30.0 % |

Footwear used to show LFL +14 % against Total −10 % (and 30-day LFL −17 % against Total +135 %), which cannot both be right. Now LFL is +13.9 % and Total +203.8 %: the
difference is the demand of the 1,242 SKUs launched since last year (62 % of this year's Footwear demand; `newShare` in the payload), so the tab shows "mostly new SKUs" next to the Total.
All products: 30 days LFL −15.6 % / Total +49.5 %, quarter −17.4 % / +50.0 %, 12 months LFL −10.7 % / Total +72.8 %.

**Average monthly growth (12 months)**, month on month, LFL, recomputed with the new method: **+0.6 %** (old: +0.7 %).

## 5. Seasonality

A category's month value is now the sum of its SKUs' rates for that month, and the pattern window is shifted inwards at the ends of the history. The old rule needed 6 months either side of
every month, so a category with fewer than 24 months (Orthotics: launched Feb 2025, 22 complete months) never filled all 12 calendar months and showed "no pattern yet". Now every category and
product with at least 18 complete months shows its own pattern. Spare Parts and spare / replacement covers are not shown in Trends (they are not sold as products; covers sold as products are, r9). The new category patterns are also what the
order planner uses, so planner forecasts moved (see the PR description for the per-category figures).

Caveat shown in the tab: a pattern built on under 36 months of history is tagged "indicative · N months of history" (`summary.seasonMonths` for categories, `productHistory[p].monthsInStock` for products). Orthotics has 22 months, Footwear 26, Ergo Furniture 25, so each calendar month has been seen once or twice and a launch ramp can look like seasonality; detrending the edges was tried and moves those patterns a lot, which is the sign they are not yet stable.
