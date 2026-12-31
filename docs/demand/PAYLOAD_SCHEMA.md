# Demand plan payload (contract between scripts/generate-demand-plan.mjs, /api/demand-plan and src/demand/*)

Served by `/api/demand-plan?part=summary` (gzip JSON) and `?part=history&product=<productKey>`. Session + `inventory:demand` required.
**Privacy (r7, stronger rule).** The generator still writes cost / margin fields to the files, but `/api/demand-plan` (src/demand/access.js `trimSummary` / `trimHistory`) removes them at any depth for EVERYONE, in summary and history: unitCost, costFrom, costEstimate, costNote, orderCost, unitCostAfter, costKnown, noCostSkus, noCost, cogs, snd, cm1PerUnit, cm2PerUnit, cm1, cm2, cm1After, cm2After, margin, marginPct (and warnings that mention cost / CM / margin / S&D). `access.cost` is always false. What replaces them, per SKU, for Variant balance only: `floorPrice` and `lowPrice` (whole-rupee price thresholds at the default 25% CM1 floor and CM2 >= 0; badge = Below floor under floorPrice, Low under lowPrice, else OK; see `marginBadge`) for every user, and `cm1Pct` (CM1 as a share of the current price) only when `access.margin` (any P&L tab, inventory:cost, admin). Exports never carry cost columns.

## summary.json
```
{
  asOf: 'YYYY-MM-DD',            // last day of sales included
  stockAsOf: 'ISO',              // end (UTC) of the latest day of production.inventory_daily_page = the day `stock` refers to (r10)
  generatedAt: 'ISO',
  firstSalesDate, firstStockDate,
  sourceDefaults: { Import:{lt:75,review:30,floorDays:30}, Domestic:{lt:25,review:14,floorDays:10}, 'In-house':{lt:10,review:7,floorDays:7} },   // proposed, flagged
  seasonality: { '<category>': [12 numbers, Jan..Dec, 1.00 = avg month], ... },  // from in-stock demand, 2+ yrs
  seasonalityYoY: { '<category>': number },
  growth: { last30VsLY, lastQuarterVsLY, avgMonthlyGrowth12m, inStockDaysShare90 },
  warnings: [ 'Lead_Time blank for 212 SKUs: source default used', ... ],
  products: [ { key, name, category, subCategory, source, skuIdx: [indices into skus] } ],   // key = category::subCategory (same as Inventory/Target plan product)
  skus: [ {
    sku, product (key), name, category, subCategory, source,        // source: Import|Domestic|In-house|null
    size, colour, attrFrom: 'master'|'shopify'|'sku',
    vendor, carton, moq,                                              // null when unknown
    lt, ltFrom: 'master'|'default',
    stock, putaway, openPo, backlog,                                  // units (live warehouses only for stock)
    stockByWh: { PNQ: n, ... },
    channels90: { D2C: n, Amazon: n, ... },                           // units last 90d
    rates: { now, normal, best, forecast, forecastLow, forecastHigh },// units/day, in-stock days only
    best: { w7:{rate,start,end,adSpend}, w15:{...}, w30:{...} },
    sigma,                                                            // std dev of daily demand (in-stock days)
    abc: 'A'|'B'|'C', xyz: 'X'|'Y'|'Z', rev12m,
    lifecycle: 'New'|'Growing'|'Stable'|'Seasonal'|'Declining'|'Fallen star'|'Dormant',
    why: 'supply'|'demand'|'both'|null,
    trend,                                                            // Now/Normal - 1 (damped in forecast)
    yoy30, yoyQ,
    firstSale, lastSale, lastGrn, lastGrnQty,
    inStockDays90, soldWhileOos90, lostUnits90,                       // inferred pre-orders / lost sales on zero-stock days
    asp, unitCost [COST], cm1PerUnit [PNL], cm2PerUnit [PNL],        // at current price
    mrp, priceNow, priceMax, discountPct,
    elasticity: { value, nSteps, estimated: true|false },
    lastAdPush: { start, end, adSpend } | null,
    push: { x, rawX?, from: 'sku'|'subcategory'|'default', daysOn, daysOff, threshold, adPerDay },   // Marketing plan uplift (below)
    lastPush: { start, end, adSpend, x: number|null, running?: true, prev?: { start, end, x } } | null,
    notForSale: bool,
    slowDead: 'Slow'|'Dead'|null, lastSaleDays, doi
  } ]
}
```
## history/<productKey>.json
```
{ key, weeks: [ { w: 'YYYY-MM-DD' (Monday), units, oosDays, inStockDays, soldWhileOos, price } ... since first sale ],
  channels90: {...}, warehouses: {...}, lastGrn: { date, qty }, adPushes: [ {start,end,adSpend} ] }
```

## Additions made by scripts/generate-demand-plan.mjs (30 Dec 2026; additive, nothing above changed)
- `products[].slug`: the file name of the product's history (`history/<slug>.json.gz`); `/api/demand-plan?part=history&product=<slug>` uses it. Slugs match `^[a-z0-9][a-z0-9_-]{0,120}$`.
- `skus[].openPoEta`: earliest delivery date of the SKU's open POs (Unicommerce), or null. Optional; `openPo` = pending qty of APPROVED / CREATED / AMENDED POs created in the last 180 days.
- `skus[].costFrom`: `rate-card` | `dim_product` | `po-price+band` | `master+band` | null (where `unitCost` came from). `cm1PerUnit` / `cm2PerUnit` are estimates (see summary.warnings).
- `skus[].lt` is a number; `skus[].stockByWh` keys are the facility `Location` codes (BLR, PNQ, ...).
- `skus[].slowDead` is 'Slow' | 'Dead' | null for SKUs with stock; `doi` = stock / 30-day demand rate (stock units when nothing sells).
- `growth.likeForLikeSkus`, `growth.unitsLast30VsLY`: `last30VsLY` / `lastQuarterVsLY` are like-for-like (SKUs with >= 10 eligible days in both windows, sum of per-day rates); `unitsLast30VsLY` is plain total demand-channel units vs the same 30 days last year (includes new SKUs).
- `sourceDefaults.proposed: true`. `seasonality` only has categories with 18+ complete months (others: use 1.0).
- `skus[].product` equals `products[].key`; SKUs with no `source` in the item master are planned with Domestic defaults (`source: null`).
- history `weeks[].oosDays` is the MAX across the product's variants for that week (`inStockDays` = days ANY SKU was stocked, see the last section); `units`, `soldWhileOos` are sums; `price` is the unit-weighted ASP inc GST.

## Review round additions (30 Dec 2026; additive)
- **Open PO, placeholder filter**: `openPo` and `openPoEta` now come from VALID pending lines only. A line is suspect when qty >= 10,000 and a round placeholder (99,990 / 99,999 / multiples of 10,000 / repeated digits), or qty > max(2,000, 3 x the SKU's 12-month units, all channels) (constants: PO_RULE in scripts/demandPure.mjs, proposed). New per-SKU fields: `openPoSuspect: bool`, `openPoRaw` (valid + suspect), `openPoSuspectQty`. summary.suspectPoSkus = count; listed in DATA_CHECK.md; summary.warnings has an entry. Suspect lines are NOT available stock: show the data check "PO quantity looks wrong".
- **Growth** (per-day rates on in-stock days for like-for-like; plain units for total): `growth.likeForLike = { last30, lastQuarter, skus }` (= the old last30VsLY / lastQuarterVsLY / likeForLikeSkus, which stay) and `growth.total = { last30, lastQuarter }` (demand-channel units vs the same days last year, INCLUDING SKUs that did not exist last year; last30 = unitsLast30VsLY). `growth.byCategory[category] = { likeForLike30, total30, likeForLikeQ, totalQ }`. Like-for-like needs >= 10 eligible days in both windows; total has no such filter, so it is higher whenever new SKUs launched.
- **Cost**: per SKU `costEstimate: true|false|null` (true for rate-card / po-price+band / master+band, false for dim_product, null when there is no unit cost) and `costNote` (plain words). summary.noCostSkus = SKUs with no unit cost (unitCost null; show "no cost"); listed in DATA_CHECK.md.
- **Variants**: `size` / `colour` are filled per field (SKU master incl. dim_product -> Shopify options -> SKU-code parse). New `sizeKnown: bool`; `attrFrom` is `master|shopify|sku|none` (source of the size, else of the colour; `none` when nothing is known). summary.unknownSizeSkus = count; the UI shows "size ?" when sizeKnown is false.
- **Stock-out gap inputs**: no new fields needed: `stock`, `putaway`, `openPo` (valid only), `openPoEta` (valid lines only, null when none), `lt`, `rates`, `asp`, `backlog` are all present.

## Round 2 (plan row fields, derived in the browser, not in the payload)
`openPoSuspectQty` (ignored suspect PO units), `inboundEta`, `gapBeforeInbound` (days dry before the first inbound), `gapBeforeLoss` (Rs) on every plan row; see src/demand/README.md for orderBreakdown, stockoutBeforeInbound, productGrowth.

## Marketing plan additions (30 Dec 2026; additive)
- `pushBySubCategory: { '<sub-category>': { x, daysOn, daysOff, threshold } }` (top level of summary.json). Pooled uplift per sub-category (units summed over its not-for-sale SKUs). Sub-categories with no usable ad data are absent.
- Method (`pushUplift` in scripts/demandPure.mjs): last 365 days up to asOf, in-stock non-sale days only. `threshold` = median of the positive daily ad-spend days (single-product campaigns of the sub-category, INR; null if fewer than 30 positive days). On-days = in-stock days with ad >= threshold, off-days = in-stock days with ad < threshold (zero spend included). `x` = mean units on-days / mean units off-days, needs >= 30 on and >= 30 off days (`PUSH_RULE.minDays`) and off-mean > 0, else no result. `x` is clamped to [0.5, 5].
- `push` (every SKU): `from: 'sku'` when the SKU's own x exists; else `'subcategory'` (the pooled x above, an ESTIMATE: `x` = min(pooled, 2.5), `rawX` = the pooled value; `PUSH_RULE.estCap`); else `x: 1.5, from: 'default'` (estimated; `daysOn`/`daysOff` 0, `threshold`/`adPerDay` null). `adPerDay` = mean daily sub-category ad spend on the on-days (INR). Not-for-sale SKUs never get their own x. The ad spend is the sub-category's, not the SKU's.
- `lastPush` (SKU with a `lastAdPush`): `x` = mean in-stock non-sale units/day in the push week / mean of the 28 in-stock non-sale days before it; null with fewer than 7 such days either side; clamped to [0.5, 5]. `lastAdPush` is unchanged. r10: `running: true` = the push ended less than 30 days before asOf (not measured yet; its `x` is ignored by the planner and shown as "Push running — not measured yet"); `prev` = the latest earlier push that ended 30+ days before asOf, measured the same way (used instead of the estimate while the new push runs).

## One YoY method + per-product seasonality (30 Dec 2026; additive, HOW_IT_WORKS sections 15-16)
- `yoy: { windows: { thisStart, thisEnd, lastStart, lastEnd }, byCategory: { '<cat>': Y|null }, byProduct: { 'Cat::Sub': Y|null }, all: Y|null }`. Y = `{ lfl, total, rateThis, rateLast, lflRateThis, lflRateLast, enteringRate, leavingRate, newShare, mixChanged, skusAll, skusBoth, skusEntering, skusLeaving }` (round 5: `unitsThis / unitsLast / daysThis / daysLast / newUnitShare` are gone). lfl/total are fractions (-0.25 = -25%). Demand of a group = the SUM of its SKUs' units / in-stock-days rates (stock-out adjusted; SKU needs >= 10% of the window in stock, min 7 days); `rateThis` / `rateLast` = that sum over all SKUs, `lflRate*` over SKUs that sold in both windows; identities: `rateThis = lflRateThis + enteringRate`, `rateLast = lflRateLast + leavingRate`. `newShare = enteringRate / rateThis`; `mixChanged = newShare > 0.5` (a tag only: Total is always present). Null when the group had no demand in the earlier window. Spare Parts (`TRENDS_EXCLUDE_CATEGORIES`) and not-for-sale SKUs (incl. spare / replacement covers) are not included; covers sold as products are. `summary.seasonFrozenFor` ('YYYY-MM') = the month the seasonal factors (`seasonality`, `seasonMonths`, `seasonalityYoY`, `seasonalityByProduct`, `productHistory`, also inside `bySource`) were frozen for. Windows = last 12 complete months vs the same months a year earlier.
- `seasonalityByProduct: { 'Cat::Sub': [12 numbers] }` only for products with `productHistory[p].monthsInStock >= 18` (months with >= 7 in-stock days); others fall back to `seasonality[category]`. `trend12ByProduct: { 'Cat::Sub': number|null }` (same keys; = that product's `yoy.byProduct[p].total`). `productHistory: { 'Cat::Sub': { monthsInStock } }` for every product with sales.
- Changed to follow the one method: `seasonalityYoY[cat]` = 1 + `yoy.byCategory[cat].total`; `growth.byCategory[cat]` = `{ likeForLike30, total30, likeForLikeQ, totalQ, yoyLfl, yoyTotal, yoyMixChanged }`; NEW `growth.byProduct: { 'Cat::Sub': { likeForLike30, total30, likeForLikeQ, totalQ } }`; `growth.yoy = { lfl, total, mixChanged }` (all SKUs); `growth.last30VsLY / lastQuarterVsLY / likeForLike / total / unitsLast30VsLY` now come from the same demand method (lfl and total tied); `growth.avgMonthlyGrowth12m` = mean of 12 month-on-month like-for-like changes; each SKU gains `yoy12` (same method, one SKU). Category and product `seasonality*` = sum of SKU monthly rates, window shifted inwards (every category with >= 18 complete months has a pattern).
- NEW `salesYoY: { windows, basis, all, byCategory: { '<cat>': G }, byProduct: { 'Cat::Sub': G }, bySku: { '<sku>': [unitsThis, unitsLast, revThis, revLast] } } | null` with G = `{ unitsThis, unitsLast, revThis, revLast, unitsYoy, revYoy }`: units (`SUM(ItemQty)`) and gross revenue inc GST (`SUM(SellingPrice_Inc_GST)`), all channels and order statuses, same base query as the Sales tab (api/_bq.js `buildQuery`, `intlRupees`), same windows as `yoy`; equals the Sales page for those dates; counts every category. Not stock-out adjusted.
- history weeks gain `eligDays` (days the product could be bought: any SKU stocked or sold; the day count behind `yoy`). `inStockDays` is now the number of days ANY SKU of the product was stocked (it was the MAX across variants); `oosDays` is unchanged (MAX across variants, do not add it to `inStockDays`).
- `seasonMonths: { '<category>': number }` (30 Dec round 5): complete months of history behind each category pattern; the Trends tab tags patterns under 36 months "indicative".

## r9: stock history from Historical inventory (31 Dec 2026; additive)
- Stock status per calendar day is tri-state: known in stock / known out / UNKNOWN. Unknown = before `summary.stockHistoryStart` or a day `summary.stockGapDays` lists (no rows in inventory_daily_page). The unknown calendar is the same for every SKU, so there is no per-day array: history weeks carry the count.
- summary: `stockHistoryStart` ('2026-10-20'), `stockDataFrom` (same date, for "stock data from <date>" texts), `stockGapDays` (days from the start with no page data, e.g. 2026-11-29, 2026-11-30), `firstStockDate` = stockHistoryStart.
- `growth.inStockDaysShare90` = known in-stock days / known days of the last 90 (over SKUs with a normal rate); `growth.stockKnownDays90` = known days behind it (<= 90, 70 on 30 Dec 2026); `growth.stockDataFrom`.
- skus: `inStockDays90` = KNOWN in-stock days of the last 90 (no longer "of 90"); NEW `stockKnownDays90` (known days of the last 90 that fall after the SKU's first sale) and `oosDays90` (known zero-stock days). `inStockDays90 + oosDays90 = stockKnownDays90`. Use `oosDays90` for "days out of stock", not 90 - inStockDays90. `soldWhileOos90`, `lostUnits90`, `backlog` count known out-of-stock days only.
- history weeks: NEW `unkDays` (0-7) = days of that week (up to the as-of date) with unknown stock. Weeks entirely before the start: `unkDays` 7, `oosDays` 0, `inStockDays` 0, `soldWhileOos` 0. `oosDays`, `inStockDays`, `eligDays`, `soldWhileOos` count known days (`eligDays` also counts unknown days with a sale).
- Out-of-stock bands on the chart: only weeks with `oosDays` > 0; hatched "no stock data" where `unkDays` > 0.
- Removed: `stock-runs-base.json.gz` (no longer read or written), generator options `--stock-base`, `--rebuild-stock-base`. New option `--dump-stock60 <file>` (check output, not committed).

## r10: unknown-day rule, current stock from the page, sanity flags (31 Dec 2026; additive)
- skus: NEW `rateMode` ('known' | 'legacy') and `knownInStockDays` (known in-stock days since `stockHistoryStart`). 'known' (>= `summary.rateModes.knownDaysMin` = 45): Now / Normal / Best / windows / sigma from known days only. 'legacy': unknown days count as normal in-stock days with zero demand when nothing was sold. Sigma always comes from the same days as the rate.
- summary: NEW `rateModes` { knownDaysMin, known, legacy } (SKU counts); `stockSource` = 'production.inventory_daily_page'. `stockAsOf` is now the end of the page's latest day (stock = that day; the history runs to `asOf`, which can be one day earlier).
- skus `stock`, `stockByWh`: the page rule (rtd + raw + raw_blocked per master SKU and facility). `putaway`: from historical_inventory_till_date_UC for the same day (not in the page).
- summary: NEW `flags` = { rule: { qtyMult: 5, rateMult: 3, minQty: 20 }, ref: 'r7' | null, n, list: [{ sku, f: ['qty'] | ['rate'] | both, q: order qty (planner, default controls), q7: reference qty or null, now, normal, fc: forecast, mode }] }. Flag only, no number is changed. `q7` / the quantity test exist only when the generator is run with `--ref-orders <file.json>` ({ SKU: qty }); without it only the rate test runs. Generator option `--ref-orders` is new.

## r11: open PO statuses, draft PO, vendor GRN, wider SKU universe (31 Dec 2026; additive)
- `skus[].openPo` now counts APPROVED and AMENDED POs (one line per PO code + SKU, net of GRN, valid lines only). `skus[].openPoLines`: `[{ po, status: 'APPROVED'|'AMENDED', ordered, received, pending, created, eta, counted }]` (`counted: false` = suspect placeholder quantity, not in openPo).
- `skus[].draftPo`: pending units of CREATED (draft) POs, NOT in openPo (0 when none); `skus[].draftPoLines`: `[{ po, status: 'CREATED', ordered, received, pending, created, eta }]`.
- `skus[].notInStockTable`: true when the SKU has no row in the stock table for the latest day (stock = 0); such SKUs are kept because of sales (any channel, last 90 days / demand channels, 365 days) or an open PO.
- `skus[].lastGrn` / `lastGrnQty`: the last VENDOR GRN (internal transfers - vendor type Internal or a vendor named like an own facility - excluded), qty summed per SKU on that date.

## r12: rate split, tiny-stock rule, Best / Peak (31 Dec 2026; additive)
Per SKU: `rates.best` (new definition: 80th percentile of 30-day windows over 12 months), `rates.peak` (highest qualifying 30-day window, reference only), `best.peak` = `{ rate, start, end }` or null (the other `best.w7 / w15 / w30` reference windows are unchanged), `rateSource` ('own' | 'split'), `rateMode` ('known' | 'legacy'; the product's mode when split), `rateInStockDays` (effective known in-stock days: tiny-stock zero-sale days dropped), `tinyStockDays90` (stocked days of the last 90 treated as likely out of stock), `rateShare` (SKU share of the product, 0-1), `productRates` `{ now, normal, best, peak, mode, knownInStockDays }` (split SKUs only, null otherwise). `knownInStockDays`, `inStockDays90`, `oosDays90` keep Health's stock > 0 rule. No product-level peak field: product peak = sum of the SKU `rates.peak`. `summary.rateModes` also has `own` and `split` counts.

## r13 additions (A13)
Per SKU: `stock` and `stockByWh` are now SELLABLE stock (rtd + raw; Health's rule rtd + raw + raw_blocked is unchanged on the Inventory pages). `sellableStock` is not a separate field: it is `stock`. NEW `blockedStock` (integer: raw_blocked units on the stock-now day summed over facility rows, 0 when none; admins only in the UI, the server strips it for others) and NEW `blockedOnlyDays90` (known days of the last 90 on which the SKU had stock only in blocked buckets, treated as out of stock; 0 when none). `knownInStockDays`, `inStockDays90`, `oosDays90`, `rateInStockDays` now count sellable in-stock days, so they can be lower than Health's for SKUs with blocked-only days. Split SKUs: Best / Peak use the product window's weights; when a SKU has sales / stock in the Normal window but none inside the Best (or Peak) window, the whole product is split by the Normal-window weights instead (so a SKU's Best is never 0 below its Normal and the sum of SKU rates still equals the product rate).

## r14 - Investigate
Per SKU: `inStockDays30` (integer: known sellable in-stock days among the last 30 days, using the rates' own in-stock flag incl. the tiny-stock rule) and `investigate` (boolean: for-sale SKU, `inStockDays30` >= 20, `rates.now` < 0.1 x `rates.best`, `rates.best` >= 1). Summary: `investigate = { n, products, rule: { window: 30, minInStock: 20, nowFrac: 0.1, minBest: 1, text } }` (n = flagged SKUs, products = distinct products holding at least one). The UI reads `investigate` and falls back to the same rule on `rates` + `inStockDays30` when the field is absent.

## r15: Best = best sales window (31 Dec 2026; replaces the r12 Best / Peak)
REMOVED: `rates.peak`, `best.peak`, `productRates.peak`, the 80th-percentile Best and the Best >= Normal / Peak >= Best floors. `rates.best` is now the highest 30-day window rate (sale days included); when the SKU and its product have no qualifying 30-day window it is max(now, normal).
Per SKU: `bestW` / `bestWx` = `{ d7, d15, d30 }`, each `{ rate, start, end, days, est? }` or null (`bestW` sale days included, `bestWx` sale-event days left out of days and units). rate = units / in-stock days of the highest qualifying window (>= 5 / 10 / 20 in-stock days for 7 / 15 / 30 days) in the last 365 days; `days` = its in-stock days; `est: true` = no own qualifying window of that size, the entry is the product's window rate x the SKU's share (same weights as the r12 split). `bestEst` (boolean) = the 30-day entry is estimated ("est. from product"); `bestEstW` = `{ d7, d15, d30 }` booleans. `best.w7 / w15 / w30` stay (same numbers as `bestW` plus `adSpend`). In-stock day: known sellable stock day (tiny-stock rule kept), a known out-of-stock day with a sale, or any day without stock data (before 20 Oct 2026) from the SKU's first sale on.
Per product (`summary.products[]`): `bestW`, `bestWx` = the product's own windows (SKUs summed per day; in stock = any SKU sellable in stock), entries `{ rate, start, end, days }` or null. `productRates` (split SKUs) = `{ now, normal, best, bestW, mode, knownInStockDays }` with the product's `bestW` as `{ rate, days }`.
