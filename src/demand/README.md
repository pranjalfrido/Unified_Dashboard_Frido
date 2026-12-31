# src/demand: browser maths for Inventory > Demand planning

Pure functions (no React, no fetch). Input contract: `docs/demand/PAYLOAD_SCHEMA.md` (`summary.skus[]`). Import everything from `src/demand/index.js`.
Dates are `'YYYY-MM-DD'` strings; `today` may be a string or Date. Money: totals show via `inrShort` (Cr / L / K), per-unit via `inrUnit` (whole rupees).
Rules come from `DEMAND_RULES` / `VARIANT_SUBSTITUTE_RULES` (src/config/metricTargets.js) plus extras in `rules.js` (`RULES`).
Fixture for offline dev and tests: `import { fixtureSummary } from './fixtures.js'` (30 SKUs, schema-shaped).

## Typical use (UI)
```js
import { defaultControls, planAll, withGlobal, withSkuOverride, rollupProducts, summaryKpis } from '../demand'
let controls = defaultControls()
let plan = planAll(summary, controls, today)                 // { rows, bySku, controlsHash }
controls = withGlobal(controls, { method: 'best' })          // immutable edit
plan = planAll(summary, controls, today)                     // memoised per (sku, effective controls): only changed rows recompute
controls = withSkuOverride(controls, 'SKU1', { targetDoi: 60 })
plan = planAll(summary, controls, today, { prev: plan, changed: new Set(['SKU1']) })   // optional fast path
const products = rollupProducts(plan, summary)
const kpis = summaryKpis(plan, products, summary, today)
```

## rules.js
- `RULES` : DEMAND_RULES + { calendarWeeks: 9, statusOrder, healthBuckets, orderSoonDays ... }
- `STATUS_ORDER` : ['Critical','Order now','Order soon','Watch','OK','Overstock','Not for sale']

## format.js
- `inrShort(n) -> '₹1.2 Cr' | '₹3.4 L' | '₹5.6 K' | '₹123'` (null -> '–')
- `inrUnit(n) -> '₹1,234'` (whole rupees)
- `pctText(x, digits=0) -> '12%'`

## rates.js (rates, classes; heavy history maths lives in the generator, these serve deep-dive what-ifs and tests)
- `typeDay({ stock, units, isSaleDay }) -> 'instock'|'soldOos'|'oos'|'sale'`
- `typeDays(days:[{date,stock,units,isSaleDay}]) -> days with .type`
- `trimmedMean(values, pct=0.10) -> number`, `percentile(values, p) -> number`, `mean(values)`, `stdDev(values)`
- `nowRate(days, rules?)` last 30 in-stock days (types instock|soldOos|sale), `normalRate(days, rules?)` last 90 in-stock days excl. sale days, trimmed 10%
- `bestRate(days, rules?) -> { rate, windows }` p80 of 15-day in-stock windows in last 365 days; `bestWindow(days, n) -> { rate, start, end }` (n = 7/15/30)
- `seasonalityIndex([{year, month(1-12), rate}]) -> number[12]` (mean 1.00)
- `trendOf(now, normal) -> number`, `trendFactor(trend, rules?) -> number` (damped, capped)
- `forecastRate({ normal, seasonIdx=1, trend=0, sigma=0 }, rules?) -> { rate, low, high }`
- `planningRate(sku, method='forecast', customRate=null) -> number` (thin wrapper over `resolveSkuRate`, rateChoice.js; the page uses `resolveSkuRate(sku, choice, ctx, override)` -> {rate, type, window, custom, estFromProduct} with choice = {method, window 7|15|30, excludeSale, custom:{product,sku}}; `bestRate/bestWindow` in rates.js = best sales window)
- `coefVar(weeklyUnits)`, `xyzClass(cv)`, `abcClasses([{id, rev}]) -> { [id]: 'A'|'B'|'C' }`
- `lifecycleOf({ daysSinceFirstSale, now, normal, yoy, trend, seasonAmp, lastSaleDays, abc, stock }, rules?) -> lifecycle label`
- `whyBelowNormal({ now, normal, stock, cover, rules? }) -> 'supply'|'demand'|'both'|null`

## plan.js (order maths)
- `defaultControls() -> controls` = `{ method:'forecast', customRate:null, doiRule:'auto'|'fixed', fixedDoi:60, safetyRule:'statistical'|'fixed', fixedSafetyDays:14, review:{...}, floorDays:{...}, z:{...}, defaultLt:{...}, ltExtraDays:0, overrides:{ [sku]: partial }, productOverrides:{ [productKey]: partial } }`
- `withGlobal(controls, patch)`, `withSkuOverride(controls, sku, patch)`, `clearSkuOverride(controls, sku)`, `withProductOverride(controls, productKey, patch)` (immutable)
  - per-row override keys: `method, customRate, lt, review, safetyDays, targetDoi, carton`
- `effectiveControls(controls, sku) -> merged controls for that SKU`
- `planSku(sku, controls, today) -> row` (memoised). Row fields: `sku, product, name, category, subCategory, source, vendor, abc, xyz, lifecycle, why, notForSale, method, rate, lt, ltFlagged, review, safetyUnits, safetyDays, safetyFloorApplied, targetDoi, stock, putaway, openPo, backlog, available, availableDays, coverDays, orderQtyRaw, orderQty, carton, orderCost, runsOutDate, daysToStockout, orderBy, daysToOrderBy, overdue, gapDays, salesAtRisk, salesAtRisk30, unitCost, asp, status, flags[]`
- `planAll(summary, controls, today, { prev, changed }? ) -> { rows, bySku, controlsHash, today }`
- `statusOf(ctx, rules?) -> string`, `safetyStock(...)`, `addDays(dateStr, n)`, `daysBetween(a, b)`, `toDateStr(d)`

## product.js
- `rollupProducts(plan, summary) -> products[]`: `{ key, name, category, source, rows, variants, status, bucket, availability, effectivelyOos, stock, normalDemand, orderCost, orderUnits, salesAtRisk30, flags[] }`
- `productAvailability(skus (payload), rules?) -> { availability (0-1|null), effectivelyOos }` demand-weighted by Normal demand, in-stock = cover > 7d
- `healthBucket(product) -> 'critical'|'watch'|'healthy'|'fallenStar'|'stable'|'overstock'`, `healthMatrix(products) -> [{ bucket, label, count, ... }]`
- `summaryKpis(plan, products, summary, today) -> { criticalCount, salesAtRisk30, lostToStockouts90, toOrderNow:{ cost, skus, units }, overstock:{ cost, count }, forecast90:{ units, revenue, growthVsLY }, whyBelowNormal:{ supply, demand, both } }`
- `topCritical(products, n=5)` by ₹ at risk (30d, then total)
- `orderCalendar(rows, today, weeks=9) -> { overdue, weeks:[{ weekStart, weekEnd, bySource:{ Import:[..], Domestic:[..], 'In-house':[..] }, count, cost }] }` (items: sku, name, orderBy, qty, cost, status; overdue has weekStart null)
- `supplyDemandLists(rows, summary) -> { supply:[...], demand:[...], both:[...] }`
- `trendsView(summary, plan) -> { heatmap:[{ category, months:[12] }], fastestGrowing:[..], fastestFalling:[..], growth }`
- `filterRows(rows, { source, category, abc, lifecycle, status, search })`

## variants.js (variant balance by price; works on PAYLOAD skus (summary.skus entries) of ONE product, not plan rows)
- `variantAttrs(sku)` -> `{ size, colour }`; `isSubstitutable(a, b) -> bool` (VARIANT_SUBSTITUTE_RULES; unknown = false)
- `variantTrigger(skus) -> { triggered, fast:[sku..], slow:[sku..], pairs }` (>= 2 variants; fast = cover < 14d, slow = cover > 90d and substitutable with a fast one)
- `priceBounds(sku, { cm1Floor, rules }) -> { minPrice, maxPrice, canDiscount, canRaise }` (CM1 >= floor, CM2 >= 0 hard, +15% cap)
- `marginAt(sku, price) -> { cm1, cm1Pct, cm2 }` per unit
- `suggestPrices(skus, inputs?, opts?) -> evaluation` with `inputs = { cm1Floor, switchShare, pricesBySku }`; evaluation = `{ key, triggered, fast, slow, rows:[{ sku, role, priceNow, newPrice, changePct, cm1PctBefore, cm1PctAfter, cm2Before, cm2After, rateBefore, rateAfter, coverBefore, coverAfter, daysToClear, estimated, belowFloor, blocked, note }], revenueGain30, cm2Gain30, daysGained, daysToClear, notes }`
- `groupByProduct(skus) -> Map(productKey -> payload skus)`
- `rebalanceList(summary, inputsByProduct?, opts?) -> evaluation[]` sorted by revenue kept (desc), all triggered products
- `clearancePrice(sku, { cm1Floor, targetDays }) -> { price, belowFloor, note }`

## slowdead.js
- `slowDeadRollup(skus, { cm1Floor, targetDays, variantTriggered:Set }?) -> { products:[{ key, name, category, kind, units, cost, costMissing, lastSale, lastGrn, rows }], rows:[{ sku, kind, units, cost, lastSale, lastGrn, doi, clearance:{ price, belowFloor, note, daysToClear }, handledInVariantBalance }], totals:{ dead, slow, notForSale } }` each total = `{ units, cost, skus, costMissing }` (SKU `slowDead` from payload, same rules as Inventory Health; `notForSale` separate)

## exports.js (flat arrays for `exportCSV`)
- `poDraftRows(rows, edits={}, { withCost=true }={}) -> [...]` grouped by source then vendor; `edits = { [sku]: { qty } }`
- `poSummary(rows, edits) -> [{ source, vendor, lines, units, cost }]`
- `priceListRows(evaluations) -> [...]`
- `slowDeadRows(rollup) -> [...]`

## Review fixes (30 Dec)
New payload fields read defensively (absent in old payloads): `sku.openPoSuspect, openPoRaw, openPoSuspectQty, openPoEta, costEstimate (true|false|null), costNote, sizeKnown, size, colour, attrFrom`; `summary.growth.total {last30,lastQuarter}`, `growth.likeForLike {last30,lastQuarter,skus}`, `growth.byCategory`; `summary.noCostSkus`.

**plan.js row (planSku) additions**: `poSuspect` (bool; flags gets `'po-suspect'`; suspect qty is never added to `available`), `gapDays` (days without stock if a new order is placed TODAY, i.e. arrives today+lt; 0 when stock lasts past lt), `gapLoss` (₹ = forecast rate x gapDays x asp), `lostInGapUnits` (units), `backlogDays` (backlog / rate when backlog > stock, else 0), `coverDays` (never negative), `costKnown` (unitCost != null), `costEstimate` (bool), `costNote`, `sizeKnown`. `overdue` = gapDays > 0 && orderQty > 0. `orderCost` is null (never 0) when no cost.
- `statusOf(ctx)` statuses: `Critical` (A/B class, runs out before a new order arrives) > `Overdue` (gapDays > 0) > `Order now` (order-by within 7 days, gap 0) > `Order soon` (within 14 days) > `Watch` > `OK` > `Overstock` > `Not for sale`.
- `STATUS_ORDER = ['Critical','Overdue','Order now','Order soon','Watch','OK','Overstock','Not for sale']`; `RULES.orderNowDays = 7`.
- `sortByGapLoss(rows) -> rows[]` (copy) desc by `gapLoss`, then STATUS_ORDER, then salesAtRisk30. Default sort for Order planner and Critical.
- `coverText(row) -> '0 d' | '26 d' | '–' | '∞'`; `backlogText(row) -> 'backlog 12 d' | ''`; `costLabel(row) -> 'no cost' | 'estimate' | ''`.
- `daysText(n) -> '12 days' | '365+ days' | '–'`.

**product.js**: product gets `gapLoss, gapDays (max), lostInGapUnits, noCostSkus`. `topCritical(products, n)` ranks by sum of variant `gapLoss`; items `{ key, name, source, gapLoss, gapDays, salesAtRisk30, runsOutDate, orderBy, coverDays, backlogDays, lt, ... }`. `summaryKpis` adds `overdueCount, gapLossTotal, noCostCount`, and `forecast90 = { units, revenue, growthVsLY (= like-for-like), growthLikeForLike, growthTotal }`; `toOrderNow` now counts Critical + Overdue + Order now. Health buckets: Overdue and Order now/soon map to `watch`.
- `growthBoth(summary, categoryKey?) -> { likeForLike: { last30, lastQuarter, skus }, total: { last30, lastQuarter }, note }` (falls back to old `last30VsLY / lastQuarterVsLY`, `note` says when like-for-like is not available). `trendsView(...).growthBoth` = `growthBoth(summary)`; each `heatmap` entry also carries `growthBoth` per category.
- Trends (src/demand/trends.js): `trendsRows(summary, level)` rows carry `yoy { lfl, total, mixChanged, newShare }` (demand, sum of SKU rates, stock-out adjusted; Total always shown, `mixChanged` = "mostly new SKUs" tag), `sales { unitsYoy, revYoy, ... }` (from `summary.salesYoY`, equals the Sales page), 30-day / quarter lfl and total (`growth.byCategory` / `growth.byProduct`) and the season pattern. Categories in `TRENDS_EXCLUDE_CATEGORIES` (Spare Parts; r9: not the whole Covers category) and not-for-sale SKUs (spare / replacement covers) are left out at every level. `productGrowth` reads `growth.byProduct` when present.

**variants.js**: `variantLabel(sku) -> { colour, size, code, text }` (`'Black · M · KNEE-BLK-M'`, `'size ?'` / `'colour ?'` when unknown or `sizeKnown === false`); `sizeRank(size)`, `sortVariantRows(rows)` (colour then size: XS S M L XL XXL, numbers ascending), `groupVariantRows(rows) -> [{ colour, rows }]`; `medianDaysToClear(evals) -> number|null` (₹-weighted median of per-product `daysToClear` weighted by `revenueKept`; never a sum). `suggestPrices(...).rows` are now sorted colour then size and gain `colour, size, code, label`. `rebalanceList` unchanged except per-evaluation rows as above.

## Review round 2 additions (30 Dec)
- `skuLabel(row) -> 'KNEE-BLK-M · Active Knee Cap Support'` (format.js).
- `orderBreakdown(planRow) -> { rate, targetDoi, targetOverridden, days:{lt,review,safety}, rateTimesDays, safetyUnits, backlog, stock, putaway, inbound, suspectPo, raw, rawUnclamped, carton, qty, lines:[{key,label,value,sign:'+'|'-',ignoredQty?}] }`. raw = sum of signed lines (when > 0); suspect PO line has value 0 (not counted) and `ignoredQty`. Plan rows also gain `openPoSuspectQty, inboundEta, gapBeforeInbound, gapBeforeLoss`.
- `stockoutBeforeInbound(rows) -> [{ sku, product, subCategory, category, stockoutDate, inboundEta, gapDays, lostRupees, lostUnits }]` sorted by lostRupees desc.
- `productGrowth(summary, productKey, history?) -> { lfl:{last30,lastQuarter,trend12m,skus}, total:{last30,lastQuarter,trend12m} }` whole product, all variants combined; null when no data. trend12m needs the history payload (104+ weeks).
- access.js: `COST_KEYS`, `MARGIN_KEYS`, `moneyAllowed(summary.access | demandAccess) -> {cost, margin, any}`, `trimSummary` (adds `access`), `trimHistory`. Cost = admin || inventory:cost || any pnl: key (not pnl:product-cost*); margin is the same rule. Stripped at any depth: unitCost, costFrom, costEstimate, costNote, orderCost, cm1PerUnit, cm2PerUnit, cm1, cm2, cm1After, cm2After, marginPct; warnings mentioning cost/CM/margin are dropped.

## Marketing plan (marketing.js + plan.js link + access.js)
Payload fields read defensively (absent = default): `sku.push = { x, from:'sku'|'subcategory'|'default', daysOn, daysOff, threshold, adPerDay }` (x = uplift multiplier; `default` = estimated 1.5x; `subcategory` = estimate capped at 2.5x, `rawX` = the uncapped pooled value; a measured uplift needs >= 30 days on and off, `PUSH_RULE` in scripts/demandPure.mjs, `PUSH_EST_CAP` in plan.js). Rows with `estimatedUplift: true` (sub-category or default) show the "estimated uplift" tag, `sku.lastPush = { start, end, adSpend, x } | null`, `summary.pushBySubCategory = { 'Category::Sub': { x, skus } }`. Fixtures carry them.

**Access** (`demandAccess`): `{ page, marketing: { view, edit }, marketingOnly, cost, margin }`. `page` = admin or `inventory:demand`. `marketing.view` = admin or demand or `inventory:demand:marketing` (demand-only users see the tab read-only); `marketing.edit` = admin or the marketing key; `marketingOnly` = view without page. `/api/demand-plan` passes `page || marketing.view`; cost/CM fields are stripped unless the person also has P&L or Inventory cost access. There is no save API yet (Supabase table is a separate, unapplied migration).

**marketing.js exports**
- `monthOptions(today, n=6) -> [{ key:'2027-01', label:'Jan 2027', days, start, end, monthIdx }]` from NEXT month; `monthFromKey(key)`; `seasonFor(summary, category, monthKey|month) -> index (1 if unknown)`.
- `projectSku(sku, planRow, month, { uplift, summary }) -> { base, push, baseRev, pushRev, x, xFrom: 'entry'|'sku'|'subcategory'|'default', estimated }`. base = `sku.rates.forecast` x days in month x season; push = base x x; revenue = units x asp. x order: marketing's own `uplift` > `sku.push.x` (own measurement) > `summary.pushBySubCategory` > 1.5. `estimated` = xFrom is not 'sku'.
- `supportStatus(planRow, sku, month, pushUnits, today, { baseUnits }) -> { status:'yes'|'partly'|'no', runsOut, stockPlusInbound, inbound }`. supply = max(0, stock + putaway - backlog) + inbound; inbound = valid open PO qty whose ETA is on or before the month end (late ETA counts, no ETA = not counted, suspect PO = not counted). `no`: not for sale, backlog >= stock, or supply < base units. `yes`: supply >= push units. `partly`: base <= supply < push; runsOut = month start + supply / (push units per day). Stock sold before the month starts is not subtracted.
- `marketingRows(summary, planRows, { month, today, entries }) -> [{ sku, product, productName, subCategory, category, source, label, baseUnits, pushUnits, baseRev, pushRev, x, xFrom, estimated, stockPlusInbound, inbound, support:{status,runsOut}, lastPushX, lastPush, potentialRev (revenue-only ranking), list, reasons[], entry, notForSale }]`.
  Lists: not for sale -> `other` (never suggested). `dont` when support is `no`, or gapDays > 0, or suspect PO, or status Critical/Overdue. `suggest` when support yes/partly AND measured response (sku or sub-category x >= 1.15) AND (cm1Pct >= DEMAND_RULES.cm1Floor, only checked when cm1Pct is known); and base units for the month >= 10 (`MIN_BASE_UNITS`); OR excess stock (`slowDead`, Overstock status or cover above the overstock limit) with support `yes`, only for SKUs that still sell (forecast > 0 or units in last 90 days, and base units >= 10 for the month) and have stock >= 50 (`MIN_EXCESS_STOCK`): "Excess stock marketing could clear". Dead SKUs with no recent sales are never suggested. Else `other`. Rows carry `gainRev = pushRev - baseRev` (UI sorts by it).
- **Ranking (30 Dec):** every row carries `supportedExtraUnits = max(0, min(pushUnits, stockPlusInbound) - baseUnits)`, `potentialRev = supportedExtraUnits x asp`, `potentialMargin = supportedExtraUnits x cm1PerUnit` (null without margin access), `potential = potentialMargin ?? potentialRev`, `rankBasis` ('margin'|'revenue') and `atRisk = max(planRow.gapLoss, max(0, baseUnits - stockPlusInbound) x asp)` (revenue we cannot serve even without a push). `rankRows(rows, list)`: suggest by `potential` desc (tie gainRev desc, not-for-sale dropped), dont by `atRisk` desc (tie gainRev desc), all keeps order. The UI shows the top 25 of the filtered list for Suggested / Don't push with a "Show all N" toggle; chip counts, KPIs and CSV export stay on the full list.
- `filterMarketingRows(rows, { list:'all'|'suggest'|'dont', category, subCategory, source, q })`.
- `marketingSummary(summary, planRows, { month, entries, today }) -> { pushed, needMoreStock (partly + no), partly, no, pushUnits }` (entries with push true, not-for-sale excluded).
- `parseMarketingCsv(text, { summary, month }) -> { entries:{[sku]:{push,adSpend,uplift,note}}, report:{ rows, ok, skipped, errors:[{line,field,message}], warnings:[{line,field,message}] } }`. Header `SKU,month,push,ad_spend,uplift[,note]` (any case, BOM/CRLF/quotes ok). Checks: SKU exists; month `YYYY-MM` (another valid month = skipped + warning); push yes/no/true/false/1/0/push/no push; ad_spend >= 0; uplift 1 to 10 or empty; duplicate SKU = last wins + warning; not-for-sale SKU with push = error. A row with any error is not imported.
- `exportMarketingCsv(rows, month) -> text`: `sku,product,month,base_units,push_units,push,ad_spend,uplift,support,stock_plus_inbound` (no rupee / cost / margin columns).

**Link to planning** (`plan.js`): `controls.marketing = { month:'YYYY-MM', entries:{ [sku]:{ push, adSpend, uplift } } }`, like `overrides` (not in the global hash; per-SKU entry in the memo key and in `controlsHash`; put the SKU in `changed` for the fast path). `planSku(sku, controls, today, summary)` and `planAll` pass the summary (needed for seasonality and the sub-category uplift; without it season ratio = 1). A SKU with `push: true` (not for sale ignored) and no buyer override of `method` / `customRate` is planned at
`rate = (rate of the chosen method, normally forecast) x (season index of the plan month / season index of today's month) x uplift` (uplift as in projectSku). Row fields: `marketingPush` (entry says push), `marketingApplied` (rate actually changed), `marketingX`, `marketingFrom`, `marketingOverridden` (buyer override won). Also exported: `resolveUplift(sku, summary, entryUplift) -> { x, from }`, `DEFAULT_PUSH_X`, `seasonAtMonth`, `monthKeyOf`.

**No-response rule (30 Dec):** the uplift used for the with-push projection and the planning rate is floored at 1.0 (`usedUplift`). Rows/projection carry `x` (used, >= 1), `measuredX` (raw) and `noResponse` (measured sku / sub-category x < 1). A SKU whose measured x (sku or sub-category source) is below 1.15 is never `suggest` by any path (excess included) and goes to `other` with the reason "Ads showed no response in the last 12 months" (x < 1) or "Ads lift sales only 1.1x". Default 1.5x estimates are still allowed on the excess-stock path.
