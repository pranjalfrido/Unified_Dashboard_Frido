# Demand planning: how every number is worked out

Written from the code on 30 Dec 2026 (src/demand/*, scripts/generate-demand-plan.mjs, scripts/demandPure.mjs, src/config/metricTargets.js, src/config/demandSaleWindows.js). Where an older note disagrees, the code wins. All thresholds are PROPOSED values in `DEMAND_RULES` (src/config/metricTargets.js) and can be changed there. Items I could not confirm are listed at the end.

The page has two parts. A nightly job (generate-demand-plan) reads sales, stock, purchase orders and the item master and writes one data file. The page then does the ordering maths in your browser, so changing the planning method, safety days or a lead time updates every number straight away.

## 1. Which sales count as demand

- Demand = units sold through D2C, Amazon, Flipkart, Quick commerce, Marketplace and EBO (our own retail stores; added 31 Dec 2026). B2B / offline sales and International are shown separately and not counted as demand.
- Sales history starts 12 Feb 2022. Daily stock history starts 20 Oct 2026 (the first day of Inventory Health's Historical inventory). Before that date, and on days that table has no rows for (29-30 Nov 2026), the stock status is UNKNOWN: it is neither in stock nor out of stock (section 2).
- Not-for-sale items (spare parts, spare / replacement covers, refills, raw material, some bags) are left out of ordering, ranking and totals.

## 2. Day types: what is left out of every average

Each day of a SKU, from its first sale, is one of:

| Day type | Rule | Used in rates? |
|---|---|---|
| In stock | Known stock above zero | Yes |
| Sold out of stock | No stock but units were still ordered (pre-orders) | Yes, counted as demand on the order date |
| Out of stock | Known no stock and no orders | No, left out of every average |
| Unknown stock, SKU with >= 45 known in-stock days | Before 20 Oct 2026, or a day without stock data (29-30 Nov) | No: left out of every average, also when units were sold that day (r10); never a stock-out, no backlog inferred |
| Unknown stock, SKU with fewer than 45 known in-stock days | Same | Yes: counts as a normal in-stock day (zero demand when nothing was sold), the pre-r9 behaviour; never sold out of stock, no backlog / lost sales inferred (r10) |
| Sale-event day | Falls inside a marketplace or festive sale window (list below) | Left out of Now, Normal and Best. Kept for seasonality |

Sale windows (src/config/demandSaleWindows.js, proposed dates, rounded to whole days): Republic Day sale (13-19 Jan, 2025 and 2026), Prime Day (20-21 Jul 2024; 12-14 Jul 2025; 11-13 Jul 2026), Independence Day sale (4-15 Aug 2024; 6-15 Aug 2025 and 2026), Festive sale / GIF / Big Billion (27 Sep-6 Oct 2024; 23 Sep-5 Oct 2025; 25 Sep-4 Oct 2026), Diwali (28 Oct-3 Nov 2024; 15-23 Oct 2025; 1-10 Nov 2026), Black Friday / Cyber Monday (25 Nov-2 Dec 2024; 24 Nov-1 Dec 2025; 23-30 Nov 2026), Year-end sale (24-31 Dec 2026). Category team to confirm the dates.

The "eligible days" used below are known in-stock days, sold-out-of-stock days and, depending on the SKU's mode, unknown days (r10, `KNOWN_DAYS_MIN = 45` in scripts/demandPure.mjs):

- **Known mode**: the SKU has at least 45 KNOWN in-stock days since 20 Oct 2026. Now, Normal, Best, the rolling windows and the sigma behind the safety stock use known days only; unknown days are left out completely (r9 kept unknown days that had a sale, which pushed the rate up).
- **Legacy mode**: fewer than 45 known in-stock days. Before 20 Oct (and on the 29-30 Nov gap days) a day without sales counts as a normal in-stock day with zero demand; no backlog, lost sales or sold-while-out-of-stock is inferred on those days.

Sigma is taken from exactly the same days as the rate. The planner, YoY and seasonality ⓘ texts say "stock data from 20 Oct 2026". A sanity guard flags (never changes) SKUs whose order quantity is more than 5x its r7 value or whose forecast / Now rate is more than 3x Normal: `summary.flags`, listed in DATA_CHECK.md.

## 3. The five rates (units per day)

| Rate | How it is worked out |
|---|---|
| Now | Average of the last 30 eligible, non-sale days |
| Normal | Last 90 eligible, non-sale days, with the top 10% and bottom 10% of days removed, then averaged |
| Best | Highest average daily sale in any 7 / 15 / 30-day window in the last 12 months (see r15 updates). Window rate = units sold / in-stock days; you pick the window size (default 30). Replaces the old 80th-percentile rule |
| Forecast | Normal x season factor x trend factor (below) |
| Planning rate | The rate used for ordering. Default is Forecast. The buyer can pick Now, Normal, Best (7 / 15 / 30-day) or type a custom average sale per day, for all products or per product / SKU |

Trend = Now / Normal - 1. Trend factor = 1 + 0.5 x trend, kept between 0.6 and 1.6 (so a 40% drop cuts the forecast by 20%, not 40%).

Season factor = 1 + 0.5 x (average season index for the next 30 days / average season index of the months in the last 90 days - 1). The 0.5 damps the effect. Categories with no seasonality row use 1.0.

Forecast low-high range: relative width = 1.28 x daily spread / (forecast x sqrt(14)), kept between 10% and 50% in the app (in the nightly file the width is 15% to 60%). If there is no spread data it is 20%.

Daily spread (sigma) = standard deviation of daily units over the last 90 eligible days. It drives safety stock.

If a SKU has fewer than 7 eligible days of history it has "no data" and nothing is flagged as below normal.

## 4. Classes

**ABC (value).** SKUs are ranked by revenue of the last 12 months. A = the SKUs that make the first 80% of revenue, B = the next 15% (80% to 95%), C = the last 5%. The SKU that crosses a cut stays in the better class (the test is the share before adding that SKU). SKUs with no revenue, and not-for-sale items, are C.

**XYZ (how steady).** Coefficient of variation (spread / average) of weekly units per eligible day over the last 26 weeks, using weeks with at least 4 eligible days. X = under 0.5 (steady), Y = 0.5 to 1.0 (variable), Z = over 1.0 (erratic). SKUs with fewer than 8 usable weeks are Z.

## 5. Lifecycle (first rule that matches, in this order)

1. **Dormant**: never sold, or last sale more than 90 days ago with no units in 12 months.
2. **New**: first sale less than 90 days ago.
3. **Fallen star**: has stock, Normal is at least 0.3 units a day, Now is 40% or more below Normal, and the SKU was in stock on at least 60 of the last 90 days.
4. **Declining**: year-on-year (last 90 days vs the same 90 days a year earlier) below -25%, or Now more than 25% below Normal.
5. **Growing**: Now more than 20% above Normal and year-on-year not negative (or unknown).
6. **Stable**: Now within 15% of Normal either way.
7. **Seasonal**: none of the above and the category's busiest month is at least 1.5 times its quietest month.
8. Otherwise **Stable**.

Note: the nightly file sets lifecycle. The helper `lifecycleOf` in src/demand/rates.js uses slightly different cut-offs (tests only); the file's values are what the page shows. Product-level lifecycle shown in the planner = lifecycle of the product's biggest-revenue SKU.

## 6. Why is a SKU below normal? (supply vs demand)

- **Below normal** = Now is more than 20% under Normal (needs 7+ eligible days).
- **Supply problem** = no stock now, or in stock on fewer than 72 of the last 90 days (under 80%).
- Both true = **Both**. Only below normal = **Demand-limited** (in stock but selling slowly: Marketing / category action). Only supply problem (and the SKU sold in the last 90 days with Normal above 0) = **Supply-limited** (Supply team). Neither = blank.
- Supply-limited sort value = 30-day sales at risk. Demand-limited sort value = (Normal - Now) x 30 x selling price.

## 7. Stock numbers

- **Stock** = units in live warehouses. **Putaway** = received, not yet shelved. **Open PO** = pending quantity of approved/created/amended POs created in the last 180 days. It comes only from the Unicommerce purchase-order table (with its ETA); the stock snapshot's OpenPurchase column is never used or added (see DATA_CHECK.md). **Inbound** = putaway + open PO.
- **Suspect PO**: a PO line is left out when it is 10,000 or more units and looks like a placeholder (99,990, 99,999, multiples of 10,000, repeated digits), or is above the larger of 2,000 units and 3 times the SKU's 12-month units. Suspect lines are not counted as stock; the SKU shows a "PO quantity looks wrong" flag and appears in the data check.
- **Carton PO lines left out (r24)**: a live PO line with unclear units (carton copy) that fails the plausibility checks is left out of open PO and listed in the buyer export (`PO_lines_check_<date>.csv`, every line with its reason). The red **"PO line left out - check"** chip (`poChip`) shows in the planner, Critical and the product panel / page ONLY when the SKU has a left-out line AND (order qty > 0 at the active plan OR it is Critical / Watch: Critical, Overdue, Order now, Order soon, Watch). Every other SKU with a left-out line shows no chip; the product page / drawer says "PO lines left out (not shown as a flag): N lines - see buyer export". The earlier 30-day test (left-out pieces covering 30 days of demand) was dropped. Accepted carton conversions show the note "PO qty converted from cartons: N lines".
- **Backlog** = units sold while out of stock in the last 30 days (orders waiting to ship).
- **Available** = stock + putaway + open PO - backlog.
- **Available days** = available / planning rate (never below 0).
- **Cover** = (stock + putaway) / planning rate, never below 0. "Backlog N d" appears next to it when the backlog is larger than the stock; it equals backlog / planning rate. When nothing is on the shelf the cover reads 0 d plus the backlog in days, so the cover itself never goes negative.
- **Lead time (lt)**: from the item master. If blank, the source default is used and flagged: Import 75, Domestic 25, In-house 10 days. The page can add extra days to all lead times.
- **Review period**: Import 30, Domestic 14, In-house 7 days.
- **Source** (Import / Domestic / In-house) comes from the item master; blank = Domestic defaults, flagged.

## 8. Safety stock and target days

- Safety (statistical) = z x sigma x square root of lead time, where z = 1.65 for A, 1.28 for B, 1.04 for C (about 95%, 90%, 85% service).
- Floor: safety is never less than a minimum number of days of sales: Import 30, Domestic 10, In-house 7.
- Safety days = safety units / planning rate. The buyer can instead use a fixed number of days, or type days for one SKU.
- **Target days of cover** = lead time + review period + safety days (or a fixed 60 / 90 days, or a typed number).

## 9. Order quantity

```
order qty = planning rate x target days - available
          = rate x (lead time + review + safety days) - (stock + putaway + open PO - backlog)
```

- Never below 0. Rounded UP to a whole carton when the SKU has a carton size above 1 (to a whole unit otherwise). No carton size = flagged "Carton size unknown".
- Order cost = order qty x unit cost. SKUs with no unit cost show "no cost", never 0, and are left out of cost totals.
- Unit cost comes from (in order): maintained product cost (dim_product), then July 2026 rate card, then last PO price + COGS direct-expense band, then item-master cost + band. Everything except the maintained cost is labelled "estimate". Cost and rupees at cost are shown only to users with P&L or Inventory cost access.

## 10. Order-by date, run-out date, gap, rupees lost

- **Runs out (date)** = today + (stock - backlog) / planning rate, rounded down. Uses stock only, not inbound.
- **Order-by date** = today + floor(available days - lead time - safety days). It is the latest day to place the order so stock arrives before it runs out and the safety days are still on the shelf. Past dates mean overdue.
- **Stock-out gap (days)**: if you order today the order lands after the lead time. Gap = the days with nothing on the shelf before then. First take days of stock without inbound = (stock + putaway - backlog) / rate. If an open PO has an arrival date, stock may run dry before it lands: that part is max(0, earlier of (PO arrival, lead time) - stock days). Then gap = that part + max(0, lead time - (available days + that part)). Zero means stock lasts until the new order arrives.
- **Rupees lost in the gap** = forecast rate x gap days x average selling price. Units lost = forecast rate x gap days.
- **Sales at risk (next 30 days)** = forecast rate x max(0, min(lead time, 30) - available days) x average selling price.
- **Overdue** (flag) = gap above 0 and an order is needed.

## 11. Status (first rule that matches)

| Status | Exact condition |
|---|---|
| Not for sale | Spare part, raw material or item marked not for sale |
| Overstock / OK (no sales) | Planning rate is 0: Overstock if stock + putaway above 0, else OK |
| Critical | Class A or B and available days are shorter than the lead time |
| Overdue | Order needed (qty above 0) and gap above 0 |
| Order now | Order needed and order-by date is today or within 7 days |
| Order soon | Order needed and order-by date within 14 days |
| Overstock | Cover above 180 days (Import) or 120 days (Domestic, In-house) |
| Watch | Lifecycle is Fallen star, or cover is below 1.5 x lead time |
| OK | Everything else |

A product shows its worst SKU status. Sort order in tables: rupees lost in the gap, then status order, then 30-day sales at risk.

## 12. Summary tab numbers

- **Critical now**: products in the "critical" box (status Critical, or effectively out of stock, see section 13). SKU count shown beside it.
- **Sales at risk (30 days)**: sum over SKUs of the 30-day sales at risk above.
- **Overdue**: number of SKUs with a gap and an order needed. **Lost in gap** = sum of rupees lost in the gap.
- **Lost to stock-outs (90 days)**: for each SKU, Normal x number of zero-stock days with no orders in the last 90 days (units) x average selling price.
- **To order now**: SKUs with status Critical, Overdue or Order now and an order quantity above 0: sum of order qty x unit cost (units and SKU count beside it; SKUs without cost are counted separately).
- **Overstock**: only the units above the cover limit are valued: (stock + putaway - rate x 180 or 120 days) x unit cost, for SKUs whose status is Overstock.
- **Next 90 days forecast**: sum of forecast rate x 90 (units), and x average selling price (revenue). The growth figure beside it is last-quarter growth vs last year (like-for-like, total shown too).
- **No cost**: SKUs with no unit cost.
- **Why below normal (rupees)**: supply-limited SKUs = lost units of 90 days / 3 x price (a 30-day equivalent); demand-limited = (Normal - Now) x 30 x price; Both = the two added.
- **Health matrix** (each product in one box, first match): Critical (status Critical or effectively out of stock); Fallen stars (any live SKU is a fallen star); Watch (status Overdue, Order now, Order soon or Watch); Overstock / dormant (status Overstock); Stable sellers (lifecycle Stable); Healthy (rest).
- **Top critical**: critical products ranked by rupees lost in the gap, then 30-day sales at risk.

## 13. Product availability and "effectively out of stock"

Availability % of a product = Normal demand of variants that have more than 7 days of stock (stock / Normal rate) divided by Normal demand of all its selling variants. If it is under 50% while some stock exists, the product is "effectively out of stock": the variants buyers want are empty even though slow ones still hold stock.

## 14. Order-by calendar

Shows SKUs that need an order, placed on the **latest safe date to place each PO = run-out date (with inbound) - lead time - safety days**, grouped by Monday-to-Sunday week. It starts with the current week and shows 9 weeks. Orders whose date is already past go in an "Overdue" column first. Each item shows SKU code, quantity and a colour for its source (Import, Domestic, In-house); SKUs with no order needed, not-for-sale items and dates beyond 9 weeks are not shown.

## 15. Year-over-year and growth (like-for-like vs total)

ONE method everywhere (30 Dec 2026, rewritten in round 5). Method, a worked example and the Sales-page reconciliation: [YOY_EXAMPLES.md](./YOY_EXAMPLES.md). The generator (`demandAcc` / `demandFinish` in scripts/demandPure.mjs) computes it for every product (sub-category), every category and for all SKUs.

- **Window**: the last 12 COMPLETE months before the data month (data of 29 Dec 2026: Dec 2025 - Nov 2026) against the same 12 months a year earlier (Dec 2024 - Nov 2025).
- **Demand of a SKU in a window** = SKU units / SKU in-stock days in that window (stock-out adjusted). A day counts when the SKU was stocked or sold (a sale on a day the stock file says empty counts as in stock), from its first sale on. Demand channels only. A SKU needs at least 10% of the window in stock (minimum 7 days) for its rate to count in that window.
- **Demand of a product / category = the SUM of its SKUs' rates** (not an average per SKU-day).
- **YoY** = sum of rates this year / sum of rates last year - 1. **Like-for-like** (lfl) = only SKUs that sold in BOTH windows. **Total** = all SKUs.
- **Total and like-for-like are tied**: Total(this) = LFL(this) + demand of new SKUs (`enteringRate`); Total(last) = LFL(last) + demand of SKUs that stopped (`leavingRate`). So Total minus like-for-like is "new minus dropped SKUs" and the two cannot contradict. `newShare` = enteringRate / rateThis; above 50% (`mixChanged: true`) the page keeps showing Total and adds a "mostly new SKUs" tag.
- **No data**: a group with no demand in the earlier window has no YoY (null); like-for-like is null on its own if no SKU sold in both windows.
- Per SKU, `yoy12` is the same method on one SKU (null when it does not qualify in both windows). `growth.byCategory[cat].yoyLfl / yoyTotal / yoyMixChanged` and `seasonalityYoY[cat]` (= 1 + Total) are copies of `summary.yoy.byCategory`.
- **Last 30 days / last quarter** use the SAME method on a 30 (90) day window against the same days ending 365 days earlier (so lfl and Total are tied there too); results are in `growth.likeForLike`, `growth.total`, `growth.byCategory` and `growth.byProduct["Cat::Sub"] = { likeForLike30, total30, likeForLikeQ, totalQ }` (the product deep-dive reads `growth.byProduct`).
- **Average monthly growth (12m)** (growth tile) = average of the last 12 month-on-month like-for-like changes (12 blocks of 30 days, each against the one before; same method). **In-stock share (90 days)** = in-stock days / 90 across selling SKUs.
- **Left out**: not-for-sale SKUs (spare parts and spare / replacement covers: `isNonPushable` in src/config/metricTargets.js, a per-SKU rule) and the category in `TRENDS_EXCLUDE_CATEGORIES` (Spare Parts) are not in any demand total or Trends row. r9 (31 Dec): the category "Covers" is no longer excluded as a whole, so covers sold as products (Mattress Protector, ...) stay in demand; the SKU lists are in DATA_CHECK.md "r9 - covers".
- **Units sold YoY and Revenue YoY (gross)** are NOT demand figures: `summary.salesYoY` = units (`SUM(ItemQty)`) and gross revenue inc GST (`SUM(SellingPrice_Inc_GST)`), all channels, all order statuses, order date, International in rupees, from the same base query as the Sales tab (`buildQuery` in api/_bq.js; nightly query `salespage`, about 0.8 GB). They equal the Sales page for the same dates and count every category (including Spare Parts and Covers). Per category, product and SKU (`bySku[sku] = [unitsThis, unitsLast, revThis, revLast]`).
- Per-SKU year-on-year used in lifecycle and the fast-growing lists (`yoy30`, `yoyQ`) = units per eligible, non-sale day now vs a year earlier (30 or 90 days, needs 10+ days in each); unchanged.

## 16. Seasonality

- **Frozen monthly (r9, 31 Dec)**: the factors (`seasonality`, `seasonMonths`, `seasonalityYoY`, `seasonalityByProduct`, `productHistory`, for All and for each Source) are stored in `api/data/demand/seasonality-frozen.json.gz` with a `frozenFor: 'YYYY-MM'` stamp (the month of the data). The nightly run reuses them while the as-of month equals the stamp, so planner numbers do not move day to day; the first run of a new month (the run whose data reaches the 1st) recomputes everything and rewrites the file; `--refreeze` forces it. `summary.seasonFrozenFor` shows the month. The workflow copies the file next to the other payload files.

- For each category and calendar month: the SUM over its SKUs of (SKU units that month / SKU active days that month), where active = on sale (from the first sale) and known in stock or sold; before 20 Oct 2026 (and on gap days) only days with a sale are active. A SKU-month needs at least 7 active days. Only complete months count, and the category needs at least 18 of them (the category "Others" is skipped).
- Each month's value is divided by the average of the 13 months around it (6 each side; at the start and end of the history the window is moved inwards instead of dropping those months, so a category with 18-23 months still gets a pattern; the old rule needed 24 months and left Orthotics, launched Feb 2025, with "no pattern yet"). The ratios of the same calendar month across years are averaged, then scaled so the 12 months average 1.00, and kept between 0.40 and 2.50.
- A pattern built on under 36 months of history (Orthotics 22, Footwear 26, Ergo Furniture 25) is tagged "indicative · N months of history" in Trends (`seasonMonths`, `productHistory[p].monthsInStock`): each calendar month has been seen only once or twice and a launch ramp can look like seasonality.
- 1.00 = an average month; 1.30 = 30% above average. Stock-outs do not hide peaks because only on-sale, in-stock days are used. Sale-event days are NOT removed here (they are part of the seasonal pattern).
- Months used: from May 2024 (first month of the per-day sales arrays; older months use sale days) to the last complete month before the data date; the page prints the exact range under the heatmap.
- "Seasonal" lifecycle needs a busiest / quietest month ratio of 1.5 or more.
- **Per product (sub-category)**: `seasonalityByProduct["Cat::Sub"]` = 12 indices, the same method on the product's SKU rates summed (`seasonalityIndex`, a SKU-month with at least 7 active days counts). A product needs at least **18 such complete months** (`productHistory[p].monthsInStock`); below that there is no entry and the page shows the category pattern, labelled. Indices are 2 decimals.
- **12-month trend per product**: `trend12ByProduct["Cat::Sub"]` = the product's Total YoY from section 15 (only for products with an own seasonality entry). The Trends table no longer has a separate 12-mo column (it equalled the Demand YoY total).
- Category YoY (`seasonalityYoY`) is the section 15 Total, the same number as `summary.yoy.byCategory[cat].total`.
- **Planner impact (30 Dec 2026)**: the order planner's season factor reads the same category pattern, so moving to the sum-of-SKU-rates method changed planner forecasts (category totals on the 29 Dec data: Pillows +18.5%, Orthotics -12.9%, Ergo Furniture -17.5%, Mattress Topper -8.5%, Footwear +4.5%; 1,830 of 2,166 SKUs moved by more than 2%). Orthotics, Covers and Spare Parts now have patterns too.
## 17. Variant balance

A product is listed when it has 2+ selling variants and:
- some **fast variants**: Normal rate at or above the average of the product's variants and cover under 14 days, and
- some **slow variants**: cover above 90 days and a same-size, different-colour match to a fast variant (only for categories where colours may swap: Orthotics, Insoles, Footwear, Pillows, Cushions, Mattress Topper, Ergo Furniture, Mobility; sizes never swap; unknown size or colour = no swap).

Suggested price (fast variant): if cover is under 14 days, raise the price just enough to stretch cover to 14 days using the demand response, capped at +15% and never above MRP. Not raised when out of stock ("restock first"). Slow variant: the clearance discount that would clear the stock in 90 days (below).

Guard rails: CM1 after the change must stay at or above the CM1 floor (default 25%) on any discount; CM2 (after ads) must be 0 or more, always; rises are capped at +15%; no change for not-for-sale SKUs, variants already discounted over 30%, products in a live sale event, or SKUs with no cost. If the floors do not allow clearing, the row says "Below floor: liquidate via B2B or marketplace deal" and no loss-making price is shown. Price suggestions are shown to everyone; only P&L users also see the CM1 % next to the margin badge.

Demand response: units change with price by the product's own price elasticity (from 3+ clear past price steps) else -1.2 ("estimated"): new rate = old rate x (new price / old price) ^ elasticity. 25% (adjustable) of a fast variant's demand is assumed to move to cheaper slow variants of the same size, split by their stock.

Results: **Revenue kept** = 30-day units x new price summed over variants, units limited to stock on hand. **Gain** = change in 30-day revenue / CM2 vs leaving prices alone. **Days to clear** (per product) = longest time to sell any slow variant at the suggested prices; the headline number is the median across products weighted by revenue kept (never a sum), shown 365+ if longer. **Price bounds**: lowest price = the higher of (price - CM1 per unit) / (1 - floor) and price - CM2 per unit, rounded up to a whole rupee.

## 18. Slow and dead stock

Same rule as Inventory Health (SLOW 45 days, DEAD 200 days). It looks at the sub-category: stock in the sub-category must be above 50 units (spare-part sub-categories excluded); days of cover = sub-category stock / its average daily sales of the last 30 days. Dead = cover above 200 days, or nothing sold and stock above 200. Slow = cover above 45 days, or nothing sold. In addition a SKU with stock, no sale in 90 days and first sold more than 90 days ago is Dead. Not-for-sale items are shown separately, never as slow or dead. Clearance price: the discount that would clear stock in 90 days at the product's price response, but never below the CM1 floor / CM2 zero rule (same wording as variant balance when it cannot).

## 19. Names on the page

At product level the page shows the product name. At SKU level it shows "SKU code - sub-category".

## 20. Marketing plan (next month's push)

**What the tab does.** For one month (default: next month) it shows, per SKU, what we expect to sell with no push and with an ad push, and whether stock can carry the push. Marketing marks SKUs Push / No push; buyers then see those SKUs planned at the push rate.

- **Base units** = forecast rate × days in the month × that month's seasonality index (the category's index for that calendar month).
- **With-push units** = base units × the SKU's push uplift.
- **Push uplift (×)**: measured over the last 12 months on days the SKU was in stock and not in a sale window. Push day = the sub-category's daily ad spend was at or above its threshold (the median of its days with spend); other in-stock days = no push. Uplift = average units per day on push days ÷ on other days (a measured uplift is kept between 0.5× and 5×, and needs at least 30 comparable days with a push and 30 without, else it is not measured). Ad spend is tracked per sub-category (single-product campaigns), so every SKU in a sub-category shares the same threshold and only its own sales differ. A SKU whose "own" result rests on exactly the same push/other days as its sub-category's pooled result (same day counts) is treated as the pool, i.e. an estimate. r9 (31 Dec): a MEASURED past push (the "Last push result" below) always wins. Fallback order: the SKU's measured last push → the SKU's own measured on/off uplift → the sub-category's pooled uplift (all its SKUs together; this is an ESTIMATE and is capped at 2.5×) → 1.5× default. Anything other than the SKU's own measurement is tagged "estimated uplift" in the lists and the ranking. If marketing types an expected uplift, that is used instead ("your input").
- **Last push result** = units per day during the SKU's last ad push window ÷ units per day over the 28 in-stock non-sale days before it (blank when either side has fewer than 7 days). r9: this measured result is the uplift used for that SKU. If it is 1.1× or less, the card shows "Last push didn't lift sales": the SKU is never suggested (not even as excess stock), with-push = base units, no extra revenue is counted for it, it is ranked last in the All view and the CSV export carries `last_push_lift` and a note. The estimated (pooled, capped 2.5×) uplift is only used when the SKU has no measured push. r10: a push that ended less than 30 days before the data date is still running and is NOT measured yet: the card shows "Push running — not measured yet" (never a 0.0× lift, never "didn't lift sales"), the product header says "push running since <date>", and the planner uses the previous measured push (older than 30 days) if there is one, otherwise the estimate. The "Summary" ₹ for To order now is labelled "est. at selling price".
- **Revenue** = units × the SKU's average selling price (base and with-push).
- **Stock + inbound** = max(0, stock + putaway − backlog) + open PO quantity whose arrival date (ETA) is on or before the end of the month. A PO with no ETA is not counted; a suspect PO is never counted.
- **Can support push**: *Yes* when stock + inbound ≥ with-push units. *Partly* when it covers the base units but not the push (shows the date it runs out: month start + supply ÷ push units per day). *No* when it does not even cover base units, backlog is at or above stock, or the item is not for sale. Stock sold between today and the month start is not subtracted.
- **CM1 %** = CM1 per unit ÷ selling price. Only for people with P&L or Inventory cost access.

**Lists.** *Suggested to push*: can support the push (Yes or Partly), a measured response of at least 1.15× (SKU's own or its sub-category's, never the 1.5× default), CM1 at or above the CM1 floor (25%; checked only when margin is visible), at least 10 base units a month. Also SKUs with excess stock marketing could clear: slow/dead, Overstock, or cover above the overstock limit; still selling; stock ≥ 50 units; support Yes. Not-for-sale items are never suggested. *Don't push*: support No, a stock-out gap, a suspect PO, or status Critical / Overdue. *All*: everything.

**Link to planning.** A SKU marked Push for the planning month is planned at: planning rate (normally forecast) × (season index of that month ÷ season index of the current month) × uplift. It is tagged "Marketing push" in Order planner, Critical & watch and the deep-dive. If the buyer has set their own rate method or custom rate for that SKU, the buyer's setting wins (tag: "overridden by buyer"). The Summary shows "N SKUs pushed, X need more stock" (X = SKUs whose support is Partly or No).

**Saving.** Until the shared table is switched on, entries live in the browser session; use CSV export/upload to keep or share them. CSV columns: SKU, month (YYYY-MM), push (yes/no), ad_spend (₹, ≥ 0), uplift (1–10, optional), note. Rows for another month are skipped with a warning; a row with any error is not imported; the upload report lists each error with its line.

**Access.** `inventory:demand:marketing` can edit the Marketing plan tab and sees only Summary (read-only) and this tab. `inventory:demand` sees the tab read-only. Admins see and edit everything. CM1 % and ₹ at cost show only with P&L or Inventory cost access.

## Not confirmed from code

1. Deep-dive growth for the whole product (all variants combined) reads `growth.byProduct["Cat::Sub"]` from the payload (same demand method as the Trends tab) via `productGrowth` (src/demand/product.js); only an old payload falls back to rebuilding it from the SKUs' `yoy30` / `yoyQ`. The 12-month trend still needs the product's weekly history.
2. The cover shown in the app is (stock + putaway) / rate, not including open POs or backlog. Older ⓘ text said (stock + putaway + open PO - backlog); I changed the text to match the code.
3. `lifecycleOf` and `whyBelowNormal` in src/demand/rates.js differ from the nightly generator (lifecycle cut-offs; below-normal at 15% instead of 20%). The generator's rules are documented above because the page uses its output.
4. Forecast range: the app uses 10%-50% width, the nightly file uses 15%-60%; which one the deep-dive shows was not traced.
5. The sale-window dates are proposed and unreviewed.

## Stock history = Inventory Health's Historical inventory (r9, 31 Dec 2026)

The generator no longer reads `production.historical_inventory_till_date_UC` for the stock history (that was 2.8 GB and the committed `stock-runs-base.json.gz` base). It reads `production.inventory_daily_page`, the table behind Inventory Health > Historical inventory (`api/_inventoryHistory.js`): a SKU is in stock on a day when SUM(rtd + raw + raw_blocked) over its facility rows is above zero. Query size about 0.04 GB; no base file, no incremental logic. `stock-runs-base.json.gz` and `scripts/stockRunsPure.mjs` are retired (the file stays in the repository, unused).

The table starts on 20 Oct 2026 (`STOCK_HISTORY_START`, checked against the table's first day every run) and has no rows on 29-30 Nov 2026. Every other day is UNKNOWN stock (section 2). Details, 5-SKU check and before / after numbers: docs/demand/DATA_CHECK.md, section "r9 - stock history from Historical inventory".

Current stock (`stock`, stock by warehouse) comes from the same page and rule (r10): the page's latest day, per master SKU and facility, rtd + raw + raw_blocked, so "stock now" and the in-stock history agree. `summary.stockAsOf` is that day and the header shows "Data as of <build time> · stock <date>". Putaway is not in the page and is still read from `historical_inventory_till_date_UC` for the same day (putaway only, never stock). Open POs come from the POs query.

## r11 updates (31 Dec 2026)
- **Open PO** = pending units (ordered minus GRN received) of APPROVED and AMENDED POs, one line per PO code + SKU. A CREATED (draft) PO is not counted; the product page shows it as "Draft PO: N units (not counted)". Same query as Inventory > POs except that page counts APPROVED only.
- **Last GRN** = the last vendor GRN: internal transfers (vendor type Internal, or a vendor that is one of our own facilities) are left out.
- **Which SKUs are planned**: any SKU that sold in the last 90 days (any channel) or 365 days (demand channels), has stock on the page, or has an open PO. A planned SKU with no row in the stock table has stock 0 and is flagged "not in stock table".

## r12 updates - SKUs with little in-stock history, Best / Peak (31 Dec 2026)
**Likely out of stock (rates only; Health's stock > 0 rule is unchanged).** A known stocked day with fewer units than one typical sale day of the SKU (mean units on its sale days in the last 90 days) and no sale that day is treated as likely out of stock: it never counts as a zero-demand day. A day with a sale always counts as in stock.
**Own rate or a share of the product.** A SKU with >= 45 such known in-stock days keeps its own Now / Normal / Best / sigma (r10 rule). A SKU with fewer takes a share of the PRODUCT rate: the product (all SKUs summed per day; a day is in stock for the product when any SKU is) gets its rates with the same rules (product known mode when it has >= 45 known in-stock days, otherwise the legacy treatment of unknown days), then each SKU gets rate x w / sum(w), where w = the SKU's units / the product's units over the days the SKU was in stock (or sold), inside the same window the rate uses (Now: the last 30 rate days; Normal and sigma: the last 90; Best / Peak: the window itself). The SKU's own zero-sale days never enter its rate. When every SKU of a product is split, the SKU rates add up to the product rate exactly; when own and split SKUs are mixed the product total is the own rates plus the split SKUs' shares.
**SUPERSEDED by r15 (Best sales window).** The 80th-percentile Best, the separate Peak and the Best >= Normal floor no longer exist. The split of thin-history SKUs by in-stock share (above) is kept; it now splits the product's best window rate.

## r12 updates - Why order, SKU cards, Critical before inbound (B12)
**Critical before the inbound arrives.** A SKU with a sales rate and a valid open PO whose stock runs out BEFORE the PO arrives is Critical (not Watch), with the gap in days = inbound arrival date - run-out date, shown as "Gap N d". Run-out uses the one run-out calculation (stock + putaway - backlog) / planning rate. If the PO has no arrival date we assume today + the SKU's lead time and mark the date with "~". SKUs with no rate, no PO or not for sale are not touched. Class C SKUs are Critical only through this rule.
**Why order (product page).** When the product as a whole is covered (sum of stock + putaway + inbound - backlog is at least the sum of need) but some SKUs still have to order, the card says "Total stock + inbound covers the product; the mix is off" and lists per SKU: Need (rate x (lead + review) + safety), Inbound, Extra / short (stock + putaway + inbound - backlog - need) and Order. The Order column adds up to the headline (carton rounding or buyer edits show on the line). Otherwise the usual lines (need, safety, backlog, stock and inbound) are shown. Laptop: the same card above the per-variant order maths.
**SKU cards / variant rows.** Each shows Inbound quantity with the arrival date, Cover, and the Gap before the inbound.

## r15 updates - Best sales window, custom rate, one rate everywhere (31 Dec 2026)
**Best = best sales window.** For every SKU and every product, over rolling windows of 7, 15 and 30 days in the last 12 months: window rate = units sold in the window / in-stock days in the window. From 20 Oct 2026 an in-stock day is a known sellable-stock day (RTD + RAW, blocked excluded); before that (no stock data) every day in the window counts. A window qualifies only with enough in-stock days (7-day >= 5, 15-day >= 10, 30-day >= 20). Best N-day = the highest qualifying window; its start and end dates are kept. Sale days are included by default; the "Exclude sale days" toggle (off by default) recomputes Best without the sale windows.
**Window choice.** The 7d / 15d / 30d switch (default 30d) and the Exclude-sale-days toggle apply to the whole page: planner, product page, SKU cards, Summary, Critical, Supply vs demand, Variant balance, Slow & dead, Marketing plan and every export. They are kept in the URL (?bw=7|15|30, ?xs=1, ?rm=<rate>). Each SKU uses its own best window; the product card shows the product's own best window; a product's order is still the sum of its SKUs' orders.
**Thin-history SKUs** (fewer than 20 in-stock days in every 30-day window) take the product's best window rate split by the SKU's in-stock share of sales, and are labelled "est. from product".
**Custom (your rate).** Type an average sale per day for a whole product (spread over its SKUs by their Normal-rate share; if Normal is 0 by Forecast, then equally) or for one SKU (that SKU only; beats the product value). Order qty, cover, gap, run-out, the mix card and Why order update at once, on every tab. "Custom (your rate)" shows with a reset link. Lead time, review days and safety days can still be edited per product with any rate.
**Planning at.** Whenever the choice is not Forecast, a line under the tab strip says "Planning at: Best 30-day (your choice) · Reset to Forecast". The choice is kept for the session and forgotten on a new day.
**One rate function.** `resolveSkuRate` (src/demand/rateChoice.js) is the only place a planning rate is worked out; plan rows (rate, rateType, rateWindow, rateCustom, rateEst) carry the result to every tab. YoY / Trends, lifecycle labels (Fallen star = in stock but Now 40%+ below Normal), ABC / XYZ, seasonality and uplift measurement stay based on actual sales.
**Exports.** The PO draft and planner CSV carry: Rate type, Window (7 / 15 / 30), Window dates, Rate (units/day), Custom rate (Yes / No).
**Mix table.** The Extra / short cell has two lines: "After inbound: +N extra / -N short" and "Before <ETA>: short N u".
**Critical SKU that also gets an order** shows both actions: "Order N now (arrives ~<date>)" (arrival = today + the SKU's lead time) and "Expedite PO <code> (ETA <date>)".
**Investigate** keeps its fixed rule (Now under 10% of the 30-day Best, in stock on 20+ of the last 30 days); it uses the 30-day Best from the data and does not move with the window switch.

## r13 updates - Supply mix, Expedite, Blocked stock (B13)
**Supply mix card (product page, phone and laptop).** Shown whenever the SKUs are imbalanced: at least one SKU has extra (stock + putaway + inbound - backlog above its need) AND at least one SKU is short, each beyond a small tolerance (more than 5% of its need, or 10 units or more). It is shown even when the product orders 0: the heading is then "Supply mix" and the text "No order needed, but the mix is off". When the total is enough and the product still orders, the heading stays "Why order N" with "Total stock + inbound covers the product; the mix is off". Per SKU: need, inbound, extra / short, order; the order column adds up to the headline.
**Expedite.** A SKU that is Critical only because its inbound arrives after it runs out, with nothing to order (order 0), shows "Expedite PO <code> (ETA <date>) - gap N d" on its card / variant row. The PO chosen is the counted open PO line with the earliest ETA (the one behind the ETA used for the rule); ties, or lines with no ETA, take the largest pending quantity; with no PO code it says "Expedite the open PO". The planner and the Critical list show the same line on the product (the worst SKU, or "N POs to expedite" when several POs). Display only: not part of the PO draft or any export. Products with such SKUs are already in the Critical list (the product status is its worst SKU).
**Blocked stock.** The SKU card shows "Blocked N" (muted) for admins only when blocked stock is above 0: stock that cannot be sold and is not counted in stock or cover. The server removes the field for everyone else.
**Short until the inbound lands.** A SKU also counts as short for the mix test when it runs out before its inbound arrives and short-until = rate x days to the ETA - (stock + putaway - backlog) is beyond the tolerance, even if its full need is covered. The card shows it as "short N u until <date>" under extra / short, with the ETA under the inbound quantity. Imbalanced = at least one short SKU and at least one SKU with extra.

## r13 updates - sellable stock for demand (31 Dec 2026)
**In stock for demand = sellable stock.** A day counts as in stock only when rtd + raw (summed over the SKU's facility rows) is above zero. `raw_blocked` (stock the warehouse holds but cannot sell; the only blocked bucket in `inventory_daily_page`) is excluded: a day with only blocked stock is a KNOWN out-of-stock day. This applies to the in-stock history behind Now / Normal / Best / Peak, to the tiny-stock rule (units are sellable units), and to stock now / stock by warehouse, so cover, run-out and orders do not count unsellable units. The payload also carries `blockedStock` (blocked units now) and `blockedOnlyDays90`.
**Inventory Health keeps its own rule** (rtd + raw + raw_blocked = total inventory held, `api/_inventoryHistory.js`), on purpose: Health shows what is on the shelves, demand planning needs what can be sold. For a SKU with blocked stock the planner's stock is therefore lower than Health's total by exactly the blocked units, and its in-stock days can be lower than Health's. Details and numbers: docs/demand/DATA_CHECK.md, "r13 - sellable stock for demand".

## r14 - Investigate chip
A muted-amber **Investigate** chip marks a for-sale SKU that is in stock but selling far below its usual rate: "Selling far below usual while in stock — check listing/channel". Rule (one source, `src/demand/investigate.js`, evaluated by the generator): the SKU was in stock (known SELLABLE in-stock days, the same flag the rates use, including the tiny-stock rule) on at least 20 of the last 30 days, AND Now is below 10% of its 12-month Best, AND Best is at least 5 units/day (r17: raised from 1 so small sellers do not add noise). Shown to everyone who sees the planner tabs (admins and buyers), never to marketing-only viewers, and never with cost or margin wording. Where: SKU cards (phone product page and laptop variant rows), the Order planner (product row shows "Investigate · N", variant rows, phone card), the Critical tab (chip on critical products plus an "Investigate" list with Now, Best, in-stock days and stock), and a Summary tile with the count. It is a prompt to check the listing or channel; it does not change any order quantity.

## r15 - Supply vs demand, Variant balance, Slow & dead, Marketing follow the rate choice
The rate picked at the top of the page (Forecast by default; Now, Normal, Best 7 / 15 / 30-day, or a typed custom rate per product or SKU) is used by these tabs too. There is one rate function; no tab has its own Best.
- **Supply vs demand.** Which list a SKU is in (supply, demand, both) still comes from actual sales and stock (section 6). *Changed in r17:* the comparison number is **Normal** (not Best), the same Normal as Summary > "Why sales are below normal", so the demand-limited rupees = (Normal - Now) x 30 x price and are the same number on both tabs. The planning rate, the Best window and typed custom rates do not change it. The rate, cover, run-out, gap and order quantity of the same SKU are the page's planning figures.
- **Variant balance.** Availability, fast / slow variants, days to clear and the price moves use your planning rate (custom rates included) instead of Normal.
- **Slow & dead.** Slow and Dead are still decided by actual sales (section 18). Days to clear (cover) = stock / your planning rate.
- **Marketing plan.** The base projection = your planning rate x days in the month x that month's seasonality; "Stock enough?" and "would run out about ... if pushed" follow it. Measuring how well past pushes worked stays sales-based.

## r17 - follow-ups (31 Dec 2026)
- **Below normal = Now vs Normal everywhere.** Summary "Why sales are below normal" and Supply vs demand use one basis (see above); the info texts say so.
- **Cover display.** Anything above 365 days shows "1 yr+" (cover, days to clear, "was ..." in variant notes). CSV exports keep the real number.
- **Best planning rate: half z.** When the planning rate is a Best rate (any window), the statistical part of safety stock uses half the service-level z (`BEST_Z_FACTOR = 0.5`); the floor days (7 / 14 / 30 by source) are unchanged. "Why order" names the line "Safety stock (half z, planning at Best)". Because the floor decides the safety stock of almost every SKU, the total moves very little (Best 30-day: 404,222 -> 404,180 units of safety stock).
- **Investigate** needs the 30-day Best to be 5 units a day or more (was 1). The page applies this on top of the payload flag, so it holds before the next data refresh.
- **Stale values.** A saved or URL rate method / window that is not known (old build, typo) becomes Forecast / 30 d. A lazy-loaded screen that fails after a deploy (old tab, old app cache) reloads the page once, then shows the normal error if it still fails.
- **Trends tiles** have shorter labels (Demand YoY (LFL), Demand YoY (all), Last 30 d (LFL), Last qtr (LFL), Monthly growth, In stock (90 d)); the full meaning is in the (i) text.
