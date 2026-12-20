# P&L D2C net, option C (before / after)

Suraj's decision (20 Dec 2026): the P&L follows option C of `D2C_NET_RECONCILIATION.md`: D2C net revenue = MyFrido net + Mobility net, from the same helper as Sales (`api/_d2cNet.js`), no second calculation. This file is the before / after, written before the build. Numbers are the real P&L aggregation code (`src/pnl/pnlUtils.js` `netRevenueOf`, `financialRows.js` `buildFinancialRows`, `kpiSummary.js`) run on the cached files with the old and the new rule (`.laptop/_pnl_c_before_after.mjs`, not committed). No BigQuery.

## 1. Range

`public/pnl-data.json`: **1 Dec to 15 Dec 2026** (file built 16 Dec 2026 18:26 UTC). Second check on `public/pnl-data-lastmonth.json`: 1 Nov to 30 Nov 2026. (The Sales cache used earlier was 1 to 19 Dec; the P&L cache is a different, shorter range.)

## 2. Headline numbers, 1 to 15 Dec 2026 (Cr)

| Figure | Before | After | Change |
|---|---|---|---|
| P&L D2C net (hero card, Financial View total row) | 11.0419 (rows) / 11.0431 (channel) | **10.7717** | -0.2714 (about -0.27 vs the channel figure) |
| of which MyFrido net | 10.1799 | 10.1799 | 0 |
| of which Mobility net (manager whitelist) | 0.5918 | 0.5918 | 0 |
| P&L Overall net (reads `netRevenueCalc`) | 21.9401 | **21.6687** | -0.2714 |
| Overall = sum of channel tabs | yes | yes | ties |
| D2C gross, units, orders, returns, every other channel | unchanged | unchanged | 0 |

"Before" has two D2C figures: the channel-level net (11.0431, what the Overall tab and Sales showed) and the P&L D2C tab's own row-level net (11.0419), 1,200 rupees apart because the P&L tab reconciled to the resolved whole-range target. After the change there is one figure, 10.7717, identical on Sales, Overview, the P&L D2C tab and the P&L Overall tab.

November (1 to 30 Nov): D2C net 22.6163 to 22.5694 (-0.0469); Overall net 43.6369 to 43.5900 (-0.0469).

## 3. Margin lines (D2C tab)

The P&L has Gross, Net, COGS %, GM %, S&D %, CM1 %, Marketing spend, CM2 %. There is no EBITDA line anywhere in the P&L (EBITDA exists only in the B2B costing tool). Costs (COGS = unit cost x net units, S&D by SKU, ad spend) do not depend on net revenue, so every rupee line (GM, CM1, CM2) moves by exactly the change in net on the covered rows, and every "% of net" line rises or falls because its denominator changes.

The monthly cost sheet and the S&D rate card are credential-bound (not available offline), so CM1 and CM2 cannot be computed here. What can be run offline is GM with the ASP-estimate cost tier (illustrative, not the page's real COGS):

| Line (D2C, 1-15 Dec, ASP-tier COGS) | Before | After |
|---|---|---|
| Net revenue | 11.0419 Cr | 10.7717 Cr |
| COGS | 5.1652 Cr | 5.1652 Cr |
| COGS % of covered net | 46.78% | 48.10% |
| Gross margin | 5.8772 Cr | 5.5732 Cr |
| GM % | 53.22% | 51.90% |

Expected effect on the live page: COGS %, S&D % and Marketing % of net go up by roughly 1.3 percentage points (net is 2.5% lower, mostly on Mobility rows; COGS % 46.78 to 48.10 in the run above), GM %, CM1 % and CM2 % go down. CM1 and CM2 rupees fall by about the same 0.27 Cr (a little more, about 0.30 Cr, where the whitelist net sits on SKUs without a standard net; see section 5). Exact CM1 / CM2 before / after need the live cost sheet: run once after the cache refresh and compare.

## 4. Product P&L: Mobility rows, 1-15 Dec 2026 (net, Rs)

Mobility is by far the largest change: the whitelist net is a manager definition (order and payment statuses, ex GST), not (gross - returns) x GST ratio, and most Mobility products have much lower whitelist net than formula net. Mobility category total 0.9135 Cr to 0.6489 Cr (this category row also holds 0.0532 Cr of MyFrido-tagged orders on Mobility products, left on the MyFrido basis). Other categories move only by the MyFrido scale factor (1.00060 to 1.00045: -0.015%, for example Footwear 3.0292 to 3.0287 Cr).

| Mobility product (SubCategory) | Before | After | Change |
|---|---|---|---|
| Carbon Fiber X Electric Wheelchair | 16,57,002 | 6,06,845 | -10,50,157 |
| Mobility Transfer Lift | 17,56,610 | 17,03,119 | -53,491 |
| Prime Electric Wheelchair | 10,43,879 | 5,54,285 | -4,89,594 |
| Carbon Fiber Electric Wheelchair | 0 | 3,38,094 | 3,38,094 |
| Prime Plus Electric Wheelchair | 8,48,951 | 5,50,979 | -2,97,972 |
| Foldable Electric Wheelchair | 7,81,967 | 3,69,523 | -4,12,444 |
| Heavy Duty Recliner Electric Wheelchair | 7,38,155 | 3,89,523 | -3,48,632 |
| Smart Recliner Mattress | 2,56,482 | 2,67,793 | 11,311 |
| Travel Wheelchair | 2,37,783 | 2,16,890 | -20,893 |
| Cruise Mobility Scooter | 5,76,371 | 3,47,618 | -2,28,753 |
| Anti-Slip Bath Mat | 2,86,699 | 2,86,654 | -45 |
| AeroDry Bath Mat | 2,47,527 | 2,47,487 | -40 |
| Foldable Travel Wheelchair | 2,10,801 | 1,90,953 | -19,848 |
| Prime SAS100 | Attendant Propelled Shower Commode Wheelchair | 70,572 | 63,016 | -7,556 |
| Prime SSS100 | Self Propelled Shower Commode Wheelchair | 63,125 | 50,000 | -13,125 |
| Multipurpose Shower Commode Wheelchair | 62,892 | 32,379 | -30,513 |
| Heavy Duty Foldable Wheelchair - Narrow | 48,325 | 48,296 | -29 |
| Everyday Foldable Wheelchair | 29,502 | 24,286 | -5,216 |
| 2 in 1 Foldable Wheelchair | 33,875 | 33,854 | -21 |
| Travel and Shower Commode Wheelchair | 19,128 | 0 | -19,128 |
| Cerebral Palsy Pediatric Wheelchair | 29,542 | 29,524 | -18 |
| Prime FPS005 | Self Propelled Shower Commode Wheelchair | 23,824 | 23,810 | -14 |
| 2000 Commode Wheelchair | 30,746 | 20,126 | -10,620 |
| Heavy Duty Foldable Wheelchair - Wide | 20,964 | 0 | -20,964 |
| Prime FPA007 | Attendant Propelled Shower Commode Wheelchair | 19,059 | 19,048 | -11 |
| Heavy Duty Commode Chair | 17,151 | 17,141 | -10 |
| Foldable Wheelchair | 12,139 | 6,066 | -6,073 |
| Shower Chair Curve | 4,240 | 4,237 | -3 |
| Walker Prime | 3,369 | 2,190 | -1,179 |
| Toilet Safety Guardrail | 2,780 | 3,219 | 439 |
| Flip Up Grab Bar | 1,947 | 2,119 | 172 |

Sum of all Product P&L rows: before 11.0419 Cr, after 10.7717 Cr; the helper's channel net is 10.7717 Cr (difference after: under Rs 0.01). Mobility whitelist total 5,917,558.05 = `subChannelMap.Mobility.netRev`, 29 whitelist products, all attach to a row (no orphan).

## 5. Decision for Product P&L

The whitelist maps cleanly to products. `api/bq.js` builds `mobilityNetBySubCat` (net per SubCategory, summed from qualifying order lines), so it is a per-product figure, not only a channel total. The P&L already applies it per product on the D2C > Mobility sub-tab (keys `Category::SubCategory`, SKU split by standard net share). So **Product P&L is changed**: on D2C Overall each row is MyFrido part (at the MyFrido scale) + Mobility part (whitelist net; a Mobility row that is not on the whitelist gets no Mobility net). The products then add up to the channel net, asserted by a test.

Two details, both reported not hidden:
1. Two Mobility products carry order lines that are not on the whitelist ("Travel and Shower Commode Wheelchair", "Heavy Duty Foldable Wheelchair - Wide": Rs 40,068 together by the formula). The Mobility sub-tab already shows them at the formula net, so its rows add to 0.004 Cr more than its tile (existing behaviour, not changed). On D2C Overall they now show no Mobility net, which is what makes rows = channel net.
2. SKU-level split inside a product row uses standard-net shares; a SKU with no standard net in a whitelisted product (e.g. "Carbon Fiber Electric Wheelchair" had formula net 0 but whitelist net 3.38 lakh) gets no SKU-level cost cover, so CM1 for that row is on a smaller covered net. Existing behaviour of the Mobility tab.

## 6. Where D2C net is shown (P&L side)

| Place | After |
|---|---|
| P&L > D2C hero card, Financial View Total row, waterfall | helper net, 10.7717 |
| P&L > Overall net, channel table D2C row | same helper net (`netRevenueCalc` and `chMap.Shopify.netRev` corrected on load for older cache files) |
| P&L > D2C > MyFrido / Mobility sub-tabs | MyFrido scale now targets the same helper MyFrido net (before: a row-level reconciliation, 0.04% apart); Mobility unchanged |
| Phone P&L | same numbers (number fix, not a layout change) |

## 7. Listed, not changed

- **NavAI** `frido-data-connector/lib/pnlHeadless.js` runs the dashboard's own PnLPage bundle (`vendor/pnl/pnl-bundle.mjs`, built from origin/main) in a headless DOM, plus its own B1 International move. It has no copy of the D2C net formula. After the bundle is rebuilt from main and a canary redeploy, its D2C and Overall net, CM1 and CM2 follow the page. Until then it shows the old basis.
- **Weekly review** (`scripts/weekly-review/assemble.mjs`): Overall net = `netRevenueCalc` from the sales API; D2C channel net = the P&L headless net (else `chMap.Shopify.netRev`). Both become lower after the sales cache rebuild and the bundle rebuild: by 0.27 Cr on 1-15 Dec ranges (about 2.5% of D2C net, 1.2% of Overall), 0.047 Cr on November. Gross, orders, CM% would move with the net.
- **Alerts** (`scripts/generate-alerts-cache.mjs`): has its own per-SKU D2C P&L (standard formula, no Mobility whitelist). Not affected by this change; it stays on the formula basis, so its D2C net can be higher than the page by the Mobility override.
