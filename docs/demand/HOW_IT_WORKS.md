# Demand planning: how every number is worked out

Written from the code on 30 Dec 2026 (src/demand/*, scripts/generate-demand-plan.mjs, scripts/demandPure.mjs, src/config/metricTargets.js, src/config/demandSaleWindows.js). Where an older note disagrees, the code wins. All thresholds are PROPOSED values in `DEMAND_RULES` (src/config/metricTargets.js) and can be changed there. Items I could not confirm are listed at the end.

The page has two parts. A nightly job (generate-demand-plan) reads sales, stock, purchase orders and the item master and writes one data file. The page then does the ordering maths in your browser, so changing the planning method, safety days or a lead time updates every number straight away.

## 1. Which sales count as demand

- Demand = units sold through D2C, Amazon, Flipkart, Quick commerce, Marketplace and EBO (our own retail stores; added 31 Dec 2026). B2B / offline sales and International are shown separately and not counted as demand.
- Sales history starts 12 Feb 2022. Daily stock history starts 3 May 2024. Before that date we do not know the stock, so those days are assumed in stock (used for seasonality only).
- Not-for-sale items (spare parts, covers, refills, raw material, some bags) are left out of ordering, ranking and totals.

## 2. Day types: what is left out of every average

Each day of a SKU, from its first sale, is one of:

| Day type | Rule | Used in rates? |
|---|---|---|
| In stock | Stock above zero | Yes |
| Sold out of stock | No stock but units were still ordered (pre-orders) | Yes, counted as demand on the order date |
| Out of stock | No stock and no orders | No, left out of every average |
| Sale-event day | Falls inside a marketplace or festive sale window (list below) | Left out of Now, Normal and Best. Kept for seasonality |

Sale windows (src/config/demandSaleWindows.js, proposed dates, rounded to whole days): Republic Day sale (13-19 Jan, 2025 and 2026), Prime Day (20-21 Jul 2024; 12-14 Jul 2025; 11-13 Jul 2026), Independence Day sale (4-15 Aug 2024; 6-15 Aug 2025 and 2026), Festive sale / GIF / Big Billion (27 Sep-6 Oct 2024; 23 Sep-5 Oct 2025; 25 Sep-4 Oct 2026), Diwali (28 Oct-3 Nov 2024; 15-23 Oct 2025; 1-10 Nov 2026), Black Friday / Cyber Monday (25 Nov-2 Dec 2024; 24 Nov-1 Dec 2025; 23-30 Nov 2026), Year-end sale (24-31 Dec 2026). Category team to confirm the dates.

The "eligible days" used below are in-stock days plus sold-out-of-stock days.

## 3. The five rates (units per day)

| Rate | How it is worked out |
|---|---|
| Now | Average of the last 30 eligible, non-sale days |
| Normal | Last 90 eligible, non-sale days, with the top 10% and bottom 10% of days removed, then averaged |
| Best | 80th percentile of all 15-day windows in the last 12 months (each window needs at least 10 eligible days; sale days left out). If there are no such windows: the higher of Normal and Now |
| Forecast | Normal x season factor x trend factor (below) |
| Planning rate | The rate used for ordering. Default is Forecast. The buyer can pick Now, Normal, Best or a typed number for all products or per product |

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
- **Left out**: not-for-sale SKUs and the categories in `TRENDS_EXCLUDE_CATEGORIES` (Spare Parts, Covers; src/config/metricTargets.js) are not in any demand total or Trends row.
- **Units sold YoY and Revenue YoY (gross)** are NOT demand figures: `summary.salesYoY` = units (`SUM(ItemQty)`) and gross revenue inc GST (`SUM(SellingPrice_Inc_GST)`), all channels, all order statuses, order date, International in rupees, from the same base query as the Sales tab (`buildQuery` in api/_bq.js; nightly query `salespage`, about 0.8 GB). They equal the Sales page for the same dates and count every category (including Spare Parts and Covers). Per category, product and SKU (`bySku[sku] = [unitsThis, unitsLast, revThis, revLast]`).
- Per-SKU year-on-year used in lifecycle and the fast-growing lists (`yoy30`, `yoyQ`) = units per eligible, non-sale day now vs a year earlier (30 or 90 days, needs 10+ days in each); unchanged.

## 16. Seasonality

- For each category and calendar month: the SUM over its SKUs of (SKU units that month / SKU active days that month), where active = on sale (from the first sale) and in stock or sold (days before 3 May 2024 are assumed in stock). A SKU-month needs at least 7 active days. Only complete months count, and the category needs at least 18 of them (the category "Others" is skipped).
- Each month's value is divided by the average of the 13 months around it (6 each side; at the start and end of the history the window is moved inwards instead of dropping those months, so a category with 18-23 months still gets a pattern; the old rule needed 24 months and left Orthotics, launched Feb 2025, with "no pattern yet"). The ratios of the same calendar month across years are averaged, then scaled so the 12 months average 1.00, and kept between 0.40 and 2.50.
- A pattern built on under 36 months of history (Orthotics 22, Footwear 26, Ergo Furniture 25) is tagged "indicative · N months of history" in Trends (`seasonMonths`, `productHistory[p].monthsInStock`): each calendar month has been seen only once or twice and a launch ramp can look like seasonality.
- 1.00 = an average month; 1.30 = 30% above average. Stock-outs do not hide peaks because only on-sale, in-stock days are used. Sale-event days are NOT removed here (they are part of the seasonal pattern).
- Months used: from May 2024 (first stock history) to the last complete month before the data date; the page prints the exact range under the heatmap.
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

Guard rails: CM1 after the change must stay at or above the CM1 floor (default 25%) on any discount; CM2 (after ads) must be 0 or more, always; rises are capped at +15%; no change for not-for-sale SKUs, variants already discounted over 30%, products in a live sale event, or SKUs with no cost. If the floors do not allow clearing, the row says "Below floor: liquidate via B2B or marketplace deal" and no loss-making price is shown. CM1 / CM2 need P&L access; without it no prices are suggested.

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
- **Push uplift (×)**: measured over the last 12 months on days the SKU was in stock and not in a sale window. Push day = the sub-category's daily ad spend was at or above its threshold (the median of its days with spend); other in-stock days = no push. Uplift = average units per day on push days ÷ on other days (a measured uplift is kept between 0.5× and 5×, and needs at least 30 comparable days with a push and 30 without, else it is not measured). Ad spend is tracked per sub-category (single-product campaigns), so every SKU in a sub-category shares the same threshold and only its own sales differ. A SKU whose "own" result rests on exactly the same push/other days as its sub-category's pooled result (same day counts) is treated as the pool, i.e. an estimate. Fallback order: the SKU's own measured uplift → the sub-category's pooled uplift (all its SKUs together; this is an ESTIMATE and is capped at 2.5×) → 1.5× default. Anything other than the SKU's own measurement is tagged "estimated uplift" in the lists and the ranking. If marketing types an expected uplift, that is used instead ("your input").
- **Last push result** = units per day during the SKU's last ad push window ÷ units per day over the 28 in-stock non-sale days before it (blank when either side has fewer than 7 days).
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

## Stock history is read incrementally (so the nightly build stays far below 3 GB per query)

The daily stock history since 3 May 2024 used to be read in full every night (2.8 GB and growing about 0.13 GB a month, which would have reached the 3 GB limit around February 2027). Now the in-stock runs of every SKU up to the end of a full month are kept in `api/data/demand/stock-runs-base.json.gz` (about 50 KB, built once from the same query, no new BigQuery tables). Each night only the days after that month end are read (about 0.35 GB today) and joined to the base. The result is identical to the full read: in-stock days and first-snapshot dates match for all 3,456 SKUs (checked against a real read of the recent days).

When the base is more than 35 days old, the generator moves it to the end of the last complete month and writes the new file next to `summary.json.gz`; the nightly workflow copies it into the repository. The recent-days query then never covers more than about two months (roughly 0.4 to 0.6 GB). `node scripts/generate-demand-plan.mjs --rebuild-stock-base` does the full read once and rebuilds the base (about 2.8 GB, under the 3 GB cap).
