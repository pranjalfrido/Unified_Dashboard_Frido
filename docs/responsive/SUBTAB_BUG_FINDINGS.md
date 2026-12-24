# Sub-tab bug: findings (read-only investigation)

Cached 1-11 Dec 2026 payloads (`.tmp_live/out_all`, no 1-30 Nov cache exists), live app at 1366 via the cached server (3020). No BigQuery. Crops and per-card text fingerprints: `docs/responsive/subtab_bug/` (not committed; `fingerprints.json`, `d2c_*.png`, `amz_*.png`, `off_*.png`).

## Root cause (D2C)
1. The new layout's D2C sub-tabs (`v2SubTabs`, `src/App.jsx` ~17140) only set `filters.subChannel` to `MyFrido` / `Mobility`.
2. `buildBqExtra` (`App.jsx` ~21076) deliberately sends `ShopifyIndia` for both, so the request and payload are identical ("filtered client-side").
3. The client-side narrowing exists only in the OLD `ChannelTab` (`App.jsx` 9539-9715): `subChannelMap[sub]` for headline, `resolvedAgg.bySubChannel` for returns, `sh.dailySKU` filtered by sub for the daily chart, `pnlSalesRows` for categories.
4. `ChannelTabV2` -> `channelView(data, id, { sub })` (`src/sales/desktop/channelView.js` 222) only accepts `sub` for **offline** (`offlineSub`). For Shopify it reads `chMap.Shopify`, `dailyFor`, `skuAgg(skuRows, ['Shopify'])`, `geoOf`, `resolvedAgg` (all D2C-wide) and never looks at `filters.subChannel`. The sub-tab changes only the active-pill label.
5. The only thing that follows is the Category revenue matrix (`v2Matrix` renders the old `ChannelTab`, which does narrow).

Proof (card text identical between Overall and the sub-tab, 1-11 Dec): D2C MyFrido/Mobility: 13 of 14 sections identical (headline 12.56 Cr, 74,481 orders on MyFrido); only "Category revenue matrix" differs. Meanwhile the Sub-channels table on the same page says MyFrido 11.74 Cr / 74,282 orders, Mobility 81.28 L / 199.

## Numbers: sub-tabs add up (1-11 Dec cache)
- D2C: `subChannelMap` MyFrido 11,74,30,696 + Mobility 81,27,861 = 12,55,58,557 = `shopify.totals.rev` (chMap.Shopify 12,55,63,866; 5.3k difference is rows outside the two sub-channels). Orders 74,282 + 199 = 74,481 = chMap. Headline gross of each sub-tab must equal its Sub-channels row: yes, if the headline reads `subChannelMap`.
- `shopify.dailySKU` (raw order-level SubChannel) sums to MyFrido 11,73,74,138 / Mobility 81,84,417: not equal to `subChannelMap` (category re-assignment, Mobility +0.7%). Daily chart sub-totals will differ slightly from the headline unless `resolvedDailySKU` (P&L group) is used or the daily is rescaled to the headline.
- Amazon: Seller Central 2,20,55,964 + Vendor Central (resolvedAgg.gross) 3,54,20,143 = 5,74,76,107 = chMap.Amazon. OK.
- Offline: B2B (Offline_B2B_* + Shopify B2B) 1,82,04,616 + Stockist 14,10,538 + Misc 4,989 + MT GT 0 = 1,96,20,143 = chMap offline; orders 363+21+2 = 386. OK.
- 1-30 Nov: not cached, so the 32.33 / 30.82 / 1.51 Cr figures could not be recomputed here; same arithmetic applies (30.82 + 1.51 = 32.33).

## Per-channel table
| Channel / sub-tab | Follow the tab | Ignore it | Root cause | Fix |
|---|---|---|---|---|
| D2C: MyFrido, Mobility | Category revenue matrix (old ChannelTab); active pill | Headline, 5 tiles, chart (cur + prev), Sub-channels table (shows both rows), Top movers, Products/categories, Category mix, Best sellers, Where (states/cities/tiers), Returns card (tiles, daily, reasons), Revenue by category day-by-day, Return reasons table, exports of those cards | `channelView` has no D2C sub; V2 never re-selects | See "Fix D2C" |
| D2C: Overall | n/a | n/a | n/a | keep |
| Amazon: Seller Central | headline, daily chart, Accounts table, Where (SC-only), matrix | Top movers, Products/categories, Mix (labelled Seller Central only, the data is SC-only already, so correct) , day-by-day category table (uses `amazon` = SC only) | `amazonScope` swaps totals only | OK except note: Overall Products are SC-only too (label says so) |
| Amazon: Vendor Central | headline, chart, Accounts, Where replaced by note, products block removed | - | by design (VC has no category/geo) | OK; day-by-day category table is hidden |
| Offline: B2B / Stockist / MT GT / Misc | headline, "Where gross goes", Sub-channels table, Where (geo has `subChannel` per row), matrix | Daily chart (`dailyFor` has no offline daily; `noDaily`), Top movers, Products/categories, Mix, Best sellers (`skuAgg(skuRows, ['offline_sales'])`), day-by-day category table (`cat-daily` channel `offline`) | `aggFor` has no sub filter; MT GT shows empty sections here only because it has no rows in range | See "Fix Offline" |
| International | no sub-tabs (pending card) | - | - | none |
| Return analysis: Overall / MyFrido / Mobility | server request (`/api/return-analysis` filters `SubChannel = 'MyFrido'|'Mobility'`) and cache key include the sub | - | works server-side. Caveat: raw `SubChannel` column, no category re-assignment, so its Mobility gross differs ~0.7% from the Sales tab's `subChannelMap` (8.18 vs 8.13 Cr in the cache) | decide a single rule (re-assignment) or add a note. Not captured by click (control is a `Seg`, not a tab role) |
| Ads sub-views | channel tabs (`AD_TAB_ORDER`) switch via `only: tab`; D2C Meta/Google and Amazon SP/SD/SB are table rows, not tabs | D2C platform revenue/ROAS are allocated by spend share (`d2cPlatformRows`: rev = Shopify net x platform spend share), so Meta and Google show the same ROAS by construction | not a sub-tab bug; labelled estimate? | add "allocated by spend" wording (needs OK if it changes a definition) |
| P&L D2C / Amazon sub-tabs | all (`d2cSubCh`, `amzChannelView` filter subCat, SKU, daily, SND) | - | - | confirmed working |

Capture note: after the D2C MyFrido -> Mobility route change in one browser session the app showed "The dashboard could not load" (fresh page per route loads fine). Not investigated further; worth a console check (possible error boundary on route switch with `?as=admin`).

## Which sub-tab figures can be derived from loaded data (D2C)
Derivable client-side (already in the `fast` / `sales_detail` payload):
- Headline gross / net / orders / units / AOV / ASP: `subChannelMap[sub]` (+ `netRev` Mobility override, `netCalc`); returns / RTO / CIR / cancel %: `shopify.resolvedAgg.bySubChannel[sub]` (`resolvedAggDetail` in sales_detail) via `resolvedAggWhere`.
- Previous period gross: `prev subChannelMap[sub].rev` (already used for `subRev` in `chSummary`).
- Daily chart (current): `shopify.dailySKU` filtered by sub (rev, units, no orders); prefer `resolvedDailySKU` when loaded.
- Category / sub-category / SKU rows: `shopify.skuMap[cat][subcat][sku].subChannelRows[sub]` (has rev, excRev, orders, units, cancel/rto/cir/exch) or `pnlSalesRows` (platform Shopify, sub_channel, category).
- Revenue by category day-by-day: dailySKU (date x sku x sub) joined to category through `skuMap`; no API change needed.
- Returns card (rates by day): `resolvedAgg.byDate` has no sub; use `resolvedDailySKU` rows by sub, or `bySubChannel` for tiles only.

NOT derivable (needs SQL/API):
- Previous period for a sub-tab: orders, units, daily line, categories, products (`prevDaily`, `catPrevMap`, `skuPrevMap`, `prevOrders` are D2C-wide). Today the old tab compares sub-channel current against the whole-D2C previous, which is wrong. Interim fix: show deltas for gross only, hide the rest (grey "n/a"), never compare against the wider scope.
- States / cities / regions / tiers by sub-channel: `stateMap`, `cityRows` etc. carry no sub-channel. Needs `GROUP BY SubChannel` in the geo CTEs in `api/bq.js` (same query, one extra column; adds rows, no new scan). Until then the Where card must say "D2C-wide" on a sub-tab (not silently show whole-D2C).
- Return reasons by sub (`shopify.returnReasons`): server-side only; `/api/return-analysis` has it but the Returns card on the Sales tab uses `returnReasons` D2C-wide.
- Offline: previous-period categories/SKUs by sub (`catPrevRows`, `subCatPrevRows` carry `subChannel`? `mergeDaily` already filters by it, so yes for daily; check cat rows); offline daily chart: `offline.daily` has date x subChannel with rev/orders/units, so derivable.

## Fix D2C (client only for current period)
1. `channelView.js`: add a `d2cSub` option (`'MyFrido' | 'Mobility' | null`). When set, for `id === 'shopify'`:
   - totals from `data.subChannelMap[sub]` (mirror `ChannelTab` 9539-9592, including `mobilityNetRev` and `resolvedAggWhere` for returns / net);
   - `dailyArr` from `shopify.dailySKU`/`resolvedDailySKU` filtered by sub, scaled so it sums to the headline;
   - `catMap` / `subCatMap` / `skuRows` from `shopify.skuMap`'s `subChannelRows[sub]`;
   - `prevRev` = prev `subChannelMap[sub].rev`; `prevOrders`, `prevDailyArr`, `catPrevMap`, `subCatPrevMap` = `null` / empty (not comparable) so deltas render grey, not wrong.
   - geo: keep D2C-wide but mark `scopeNote` ("D2C-wide, no split by sub-channel") until the SQL change.
2. `ChannelTabV2.jsx`: pass `d2cSub` (derive from `filters.subChannel`) into `channelView`, `entityRows` (only that sub row, others dimmed/hidden; Total = that row), `ReturnsCard`, `DetailSection` (cat feed), `HeadlineCard` extras; add `filters.subChannel` to the memo deps; `chSummary` (prevState) must also take the sub (`prevAll.subRev[sub]`).
3. `catFetch`: replace `/api/cat-daily` with a client build from `dailySKU` x `skuMap` for D2C subs (or add optional `subChannel` to `api/cat-daily.js` `CHANNEL_FILTER.shopify`: `AND SubChannel = @sub`, a one-line `WHERE` change, no new scan).
4. Exports in those cards follow the view automatically.
5. Tests: extend `channelView.test.js`: MyFrido + Mobility headline = `subChannelMap`, and sum = Overall (rev, orders); entity table single row; prev fields null.
Files: `src/sales/desktop/channelView.js`, `ChannelTabV2.jsx`, `HeadlineCard.jsx` (prev null handling), `ReturnsCard.jsx`, `DetailSection.jsx`, `entityRows`, `channelView.test.js`; optional `api/bq.js` geo CTE and `api/cat-daily.js`.

## Fix Offline
- `aggFor` for offline: filter `skuRows` / `categoryRows` / `subCategoryRows` (they carry `subChannel`) with `offlineSub​Match(sub)` and fill `dailyArr` from `offline.daily` filtered by sub (rev, orders, units); `catPrevRows` and `subCatPrevRows` by sub for prev. Client only. Files: `channelView.js` (`aggFor`, `dailyFor`), `ChannelTabV2.jsx` (cat-daily feed for offline needs a sub filter in `api/cat-daily.js`, or build from `offline.skuRows`).

## Risks
- Raw vs category-reassigned Mobility numbers (Sales vs Return analysis vs dailySKU): ~0.7%; choose `subChannelMap` as the reference and rescale daily.
- Previous-period for subs is a data gap: hiding deltas is the honest choice; a proper fix needs `GROUP BY SubChannel` on the prev queries (`prevShopify`, `catPrevMap`, `skuPrevMap`): extra columns on existing queries, flag "needs OK" per the brief.
- Orders by sub use the `pnlSalesRows` sum approximation in places (the server comment says so); keep headline orders from `subChannelMap` (exact: 74,282 + 199 = 74,481).
- `D2C_CLIENT_SIDE_SUBCHS` means all three sub-tabs share one server cache key: keep it.
