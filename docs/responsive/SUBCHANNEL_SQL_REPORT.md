# Per-D2C-sub-channel SQL (Round 4, SQL approvals 1 and 2)

Built in `api/bq.js` (Sales route, Shopify/D2C block) + new pure helper `api/_subChannelRollup.js` + test `src/sales/subChannelRollup.test.js`. Drafts 3 (return reasons per sub-channel) and 4 (Amazon Seller / Vendor previous period) are NOT built.

## Dry run (frido-429506, current 30 days 2026-11-20..2026-12-19 vs previous 2026-10-21..2026-11-19, no filters; dry runs only, nothing executed)

| Query | Current bytes | Changed bytes | Ratio |
|---|---|---|---|
| prevShopify | 50,821,413 | 50,821,413 | 1.00 |
| prevShopifyDaily | 45,023,333 | 45,023,333 | 1.00 |
| shSubCategoryPrev | 40,616,922 | 45,217,152 | 1.11 |
| shSKUPrev | 40,616,922 | 45,217,152 | 1.11 |
| shState | 47,599,631 | 52,080,061 | 1.09 |
| shRegion | 43,928,954 | 48,409,384 | 1.10 |
| shTier | 43,928,954 | 48,409,384 | 1.10 |
| shCity | 44,660,167 | 49,140,597 | 1.10 |

No query is above 2x (the extra is the SubChannel column). All changed queries validated. Same number of queries, same scan each; no new queries.

## How it works
Each changed query now uses `GROUP BY GROUPING SETS ((keys), (keys, SubChannel))` and selects `SubChannel AS sub_channel, GROUPING(SubChannel) AS is_total`. One scan returns the all-D2C total rows (`is_total = 1`, same values as before, so COUNT DISTINCT stays exact) and the per-sub-channel rows. `splitRollupRows` moves sub rows into `rSub`, so `r.prevShopify`, `r.shState`, etc. keep exactly the old shape and every existing reader is unchanged. `prevShopify` is ordered total-first so `[0]` is still the total. shState / shCity keep their LIMIT 30 / 50 (top by all-D2C revenue) via DENSE_RANK on the total; their sub rows are only for those states / cities. A row without `is_total` (old shape) counts as a total, so old cached files stay valid.

## New response fields (Shopify channel object, additive; `CACHE_VERSION` 15 -> 16)
Key of every `*BySub` map = lower-cased trimmed SubChannel (same convention as `dailySKU[].subChannel`). Absent on cached files built before the cache jobs rerun: read with `?.[key] || null`.

| Field | Shape (per sub key) | Same as all-D2C field |
|---|---|---|
| `prevBySub` | `{ rev, excRev, orders, units, rtoOrders, cirOrders, exchangeOrders, cancelledOrders }` | `prevRev/prevExcRev/prevOrders/prevUnits/prev*Orders` |
| `prevDailyBySub` | `[{ date, rev }]` | `prevDaily` |
| `catPrevBySub` | `{ cat: rev }` | `catPrevMap` |
| `subCatPrevBySub` | `{ 'cat::subcat': rev }` | `subCatPrevMap` |
| `skuPrevBySub` | `{ cat: { subcat: { sku: rev } } }` | `skuPrevMap` |
| `stateMapBySub` | `{ STATE: { rev, orders, units, cities:{size}, rtoOrders, returnRev } }` | `stateMap` |
| `cityRowsBySub` | `[{ city, state, region, orders, rev, rtoOrders, returnRev }]` | `cityRows` |
| `regionRowsBySub` | `[{ region, orders, rev, units }]` | `regionRows` |
| `tierRowsBySub` | `[{ tier, label, orders, rev, units }]` | `tierRows` |

Notes: geo `returnRev` per sub is the raw booked value (RTO + Return + CIR), not the resolved-rate figure used for the all-D2C `stateMap`; label accordingly or leave return % off the sub geo until resolved. Previous-period net revenue per sub is not provided (no cancel/exc-rev split beyond `excRev` and the order counts above); compute net the same way `d2cSubTotals` does for the current period if needed, or keep it null.

## Client wiring plan (for the lead; do after agent U finishes; NOT done here)
Files: `src/sales/desktop/channelView.js`, `ChannelTabV2.jsx`, `MoversCard.jsx`, `WhatSold.jsx`. Let `sub` = the lower-cased d2c sub key (`d2cSub.toLowerCase()`); `sh` = the Shopify channel payload.
1. `d2cSubPrevSummary(prevAll, sub)` (channelView.js ~513): keep `subRev` fallback; when `prevAll.prevBySub?.[key]` exists, return `totalRev: p.rev, nOrders: p.orders, totalQty: p.units, blendedAOV: rev/orders, blendedASP: rev/units`, `daily` from `prevDailyBySub[key]` (`{date, revenue: rev}`), `regionRows`/`tierRows` from `regionRowsBySub`/`tierRowsBySub` (`{region|tier, rev}`), `skuRev` as a flat `{sku: rev}` flattened from `skuPrevBySub[key]`. `chSummary` (line ~302) must pass the new maps through into `prevAll` (add `prevBySub, prevDailyBySub, catPrevBySub, subCatPrevBySub, skuPrevBySub` next to `subRev`). Leave `netRevenueCalc`/`totalReturnPct` null.
2. `channelView` (lines ~337-349): for `id==='shopify' && d2cSub` use `pv = { cat: sh.catPrevBySub?.[key] || {}, sub: sh.subCatPrevBySub?.[key] || {} }` instead of `{cat:{},sub:{}}`; `prevOrders = sh.prevBySub?.[key]?.orders`; `prevDailyArr = (sh.prevDailyBySub?.[key] || []).map(...)` in the same row shape as the all-D2C `prevDailyArr`; `prevChMap[c.key]` from `prevBySub[key]` (`rev, excRev, orders, units`); `prevRev` already works (keep `prevSubChannelRev` as fallback). Set `noPrev: !(sh.prevBySub?.[key])` instead of `!!(shopify && d2cSub)`, so old cached files still show the grey "not available" text and new ones show deltas. Pass `prevSkuRev` (flat per-SKU) so WhatSold mix and MoversCard rank.
3. `MoversCard.jsx` line 116-117 and `WhatSold.jsx` lines 48-50: no code change needed beyond `noPrev` becoming false; reword the empty text to "...the previous period for this sub-channel is not loaded yet (appears after the next data refresh)" for the old-cache case.
4. Where card: in `ChannelTabV2.jsx` line 112 replace `data={d2cSub ? { ...view, totalRev: channelTotals(...).rev } : view}` and `headNote` with: if `sh.stateMapBySub?.[key]` exists, build the geo view from `stateMapBySub/cityRowsBySub/regionRowsBySub/tierRowsBySub[key]` (same shapes as `stateMap/cityRows/regionRows/tierRows`; `totalRev` = the sub's own total, `cityTotal/stateTotal` = sum of the sub's rows) and drop `headNote`; otherwise keep the current "all of D2C" fallback and note. Previous-period state/city comparison (`statePrevMap/cityPrevMap`) is still all-D2C only: leave the delta columns blank for a sub-tab.
5. `GeoTable` (`geoFull`) reads `view`: it will pick up the sub geo automatically once `view` carries the sub maps; return % per state for subs uses raw `returnRev / rev`.
6. Add tests in `subTabs.test.js`: `d2cSubPrevSummary` with and without `prevBySub`; `noPrev` flips only when the new field is present.

## Tolerance of old caches and release steps
All consumers must treat the new fields as optional (they are missing from `pnl-data*.json` / `sales-data*.json` until the cache jobs rerun). Added to RELEASE_CHECKLIST "After release": rerun the cache jobs after merge so these fields fill.
