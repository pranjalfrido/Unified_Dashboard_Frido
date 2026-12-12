# Desktop Sales page audit (worktree C:\wt-revamp, branch revamp/desktop)

All line numbers are `src/App.jsx` unless a file is named. "Desktop" = viewport >= 1024px and not phone-landscape. Every tab component has an early `return <SalesMobileView .../>` below 1024px (`salesBp.width < 1024 || isPhoneLandscape`), so the desktop render is the code AFTER that return (listed as "desktop render @").
Abbreviations: KPI row = `.sales-kpi-section` (hero card + `.sales-kpi-grid`); "badge" = ▲/▼ % chip vs previous period; "D-gate" = wrapped in `<DetailGate>` (skeleton until the `sales_detail` phase of /api/bq lands); "prev" = previous-period compare.

---------------------------------------------------------------------------
## 0. Page shell (SalesPage 15869-17125)

### 0.1 Where things live
| Item | Where |
|---|---|
| Mount | 21794 `<SalesPage ...>` inside Dashboard; returns `null` until `data` exists (16805) |
| Tab list | `TABS` 6626-6644; label map: Overall, D2C (id `shopify`), EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International, Offline Sales |
| Permission keys | `SALES_KEY_MAP` 15868 (`sales:<id>`); page gate `hasSalesAccess` 20588 (any of `SALES_KEYS` 20570) |
| Tab bar | 16809-16823 `.sales-tabs` (44px, sticky). Logos from `tab.logo` (CRED logo CSS-inverted). "Overall" label slightly bigger/bolder |
| Filter/toggle bar | 16825-17099 `.fbar` (left: per-channel toggle; right: Return Analysis btn, Export menu, Filters popover) |
| Content | 17103 `.page-scroll` (ref `salesScrollRef`) |
| Date picker | NOT in SalesPage: global `DateRangePicker` 3754 rendered by Topnav (~5311), presets Today/Yesterday/Last 7/.../Last Month etc. (3776-3783); also a Refresh (`onRefresh` -> `fetchData(..., force)`) |
| Page title | Topnav `pageTitle` = active tab label (5053-5055) |
| CSS | `.sales-tabs`, `.fbar` hidden at <=768px (index.css 403-404, 1691); phones use header chips instead |

### 0.2 Tab bar order and gating
Order: all, shopify(D2C), ebo, amazon, flipkart, blinkit, cred, firstcry, instamart, zepto, myntra, international, offline.
- Every tab is individually gated by `allowedTabs.includes('sales:<id>')`. A non-allowed tab is rendered (not hidden) at opacity .35, cursor not-allowed, click ignored (16811-16817).
- `allowedTabs` null/undefined = all allowed (admin/legacy).
- Default tab = first allowed in order `all,shopify,ebo,amazon,flipkart,blinkit,cred,firstcry,instamart,zepto,myntra,international,offline` (20733-20736). Active tab comes from the URL: `/sales/<tab>/<sub2>` (20713, `goTo`).
- Clicking a tab: `setActiveTab(tab)` + resets filters `subChannel, voucher, channelGroup, category, subCategory, sku, paymentType, productAge` (16815). (date range, region/tier/state/city/country are NOT reset.)
- Not gated separately: D2C Return Analysis (uses `sales:shopify`), Amazon sub-views, Offline sub-views, D2C sub-channels.
- `international` is gated but its body is a placeholder (see 14).
- `qc`, `ops`, `cx` branches (17118-17120) render `QCTab/OpsTab/CXTab` but no tab id can reach them (not in TABS) = unreachable. Ads/AdsTab not rendered here.

### 0.3 Per-channel toggle slot (left of `.fbar`), 16768-16778
| Active tab | Control | State |
|---|---|---|
| shopify, view=returns | static text "D2C - Return Analysis" | URL sub2 `return_analysis` |
| shopify | `D2CSubChannelToggle` 9327: Overall / one button per `data.allSubChannels` (MyFrido, Mobility, ...; excludes International, Shopify B2B, Shopify International, Unknown, Retail Store). Overall sets `filters.subChannel='ShopifyIndia'`; clicking the active sub again returns to Overall | `filters.subChannel`, mirrored to URL `/sales/shopify/{overall,myfrido,mobility}` via `setFiltersWrapped` (16742) + effect 16732 |
| amazon | `AmazonChannelViewToggle` 10638: Overall / Seller Central / Vendor Central | `channelView` 'all'/'sc'/'vc', URL `overall/seller_central/vendor_central` (20766) |
| offline | `OfflineSubToggle` 15196, `OFFLINE_SUB_OPTIONS` 6646: Overall, B2B, Stockist, MT GT, Miscellaneous | `offlineSub` 'all','b2b','Stockist','MTGT','misc', URL sub2 (20775) |
| any other | a static pill with the tab label (16778) | - |

### 0.4 Right side of `.fbar`
1. D2C only: `Return Analysis` toggle button (16829) -> `setShopifyView('returns'|'overview')`; label flips to "<- Back to Overview".
2. Export dropdown `↓ Export ▾` per tab (disabled + tooltip until `useDetailReady()` = sales_detail loaded). Items below (section 15).
3. `FilterIconPopover` 15842 ("Filters" + count badge). Count = category + subCategory + sku + paymentType(csv) + voucher(csv) + productAge (16800). Contents (16984-16997):
   - Category (multi SearchableSelect; options `Object.keys(data.catMap)`, selecting clears subCategory)
   - Sub-categories (multi; limited to chosen categories, from `data.subCatMap` keys)
   - SKUs (multi; `data.masterSkuList`)
   - D2C only: Payment Types (multi; `data.shopify.paymentTypes[].paymentType`), `VoucherDropdown` 6677 (`data.voucherList`)
   - `LaunchDropdown` 15807 (only if `subCatFirstOrderMap` non-empty): All / Newly Launched (<=90 days) / Established (>90 days); clears subCategory
   - "✕ Clear" resets category, subCategory, sku, subChannel, voucher, region, tier, state, city, channelGroup, productAge.
   - Unused option lists computed but never rendered in SalesPage: `stateOpts` (16761).
4. Not in Filters popover though they exist in `filters`: region, tier, state, city, country, channelGroup (can only be set elsewhere, e.g. Overview; they ARE sent to /api/bq and persist into Sales).

### 0.5 Refetch vs client-side (Sales)
- Fetch effect 21298 depends on: start, end, category, subCategory, sku, subChannel, voucher, region, tier, state, city, country, paymentType, channelGroup, productAge (+page). Body built by `buildBqExtra` 20610 (date change debounced 600 ms).
- Exception (client-side): D2C `MyFrido`/`Mobility` are mapped to `ShopifyIndia` for the BQ request (20633) - D2C sub-tab switching is client-side from the same response (`dailySKU`, `skuMap[..].subChannelRows`, `subChannelMap`).
- Productage filter -> converted to a `subCategory` list from `subCatFirstOrderMap` (20615) and refetched.
- `fetchData` request key also includes `channel` = `TAB_TO_CHANNEL[tab]` (17342: only blinkit, instamart, zepto, cred, firstcry) => switching to those tabs scopes/refetches with a channel param.
- Amazon SC/VC/Overall view, Offline sub-tabs, Amazon/Flipkart/Blinkit/... `selectedCat` drill: client-side only.
- Staged loading (`bqPhaseMerge.js` PAGE_DETAIL_PHASES.sales = ['sales_detail']): "fast" phase has KPIs/trend; D-gate sections and Export wait for detail.
- D2C Return Analysis refetches from its own endpoint `/api/return-analysis` (returnAnalysisData.js 13-52) on start, end, subChannel (only MyFrido/Mobility sent), category, subCategory, productAge, topProductsPaymentType.
- `SalesPage` `filteredData = data` (16873): no extra client filtering layer in SalesPage. `fetchData` prop is unused.

### 0.6 Return-Analysis / scroll plumbing (not metrics)
`openReturns` (15880) remembers D2C sub-tab and scroll in `rememberSalesSpot` (src/sales/returnAnalysisData.js 163-165) so Back restores position (15881-15896).

---------------------------------------------------------------------------
## 1. Shared building blocks (reused by most tabs)

| Component | Def | What it renders | Prev compare |
|---|---|---|---|
| `KPICard` / `.kpi-card` tile pattern | components.jsx 39 | label, value (17px), sub, badge | via badge |
| Hero card (inline, repeated per tab) | e.g. 8718 | "Gross Revenue Inc GST" 32px value, optional ▲/▼ (+ MoM/YoY on All), "<orders> orders . <units> units" line, 30px sparkline (current area + dashed prev area in D2C/EBO/Flipkart/Blinkit/...) | yes |
| `CategoryRevenueCard` | components.jsx 146 | Title "Category Revenue" (view=category) or "Product Revenue" (view=subcategory/sku). Toggle: Category / Product / SKU Code (SKU only >768px). HBar rows: name, revenue, % of total. Click row -> `onSelectCategory/SubCategory/Sku` (only when the tab passes them) | no |
| `GeoToggleDonutCard` | 312 | "Geography Breakdown": Region / City Tier toggle, one donut + legend (value, % share) from `regionRows`/`tierRows` (`rev`). Shows "City-tier detail not available" if empty | no |
| `FlatCategoryProductMatrix` | 7525 | "Category Revenue Matrix . <channel>": search box; rows Category x Product(sub-category), expandable to SKUs (chevron); sticky Total row; sortable + drag-reorderable columns (`useReorderableColumns`, "Reset" button); see 1.1 | yes (vs Prev col) |
| `ShopifyGeoRichTable` | 422 | "Top States" / "Top Cities" tables; `%` / `Count` share toggle; sortable, drag-reorder columns; Total row; "Export CSV" button (hidden when `hideExport` or mobile); see 1.2 | yes (vs Prev col) |
| `ShopifyReturnReasonsTable` | 557 | "Return Reasons . D2C" (title hard-coded "D2C" even when used by EBO): Reason/Sub-reason rows x category columns, column-wise % of orders; click a reason to expand sub-reasons; header note "N reasons . N orders"; maxHeight 500 | no |
| `TrendAnalysisCard` | components.jsx 522 | Title prop, group dropdown (GROUP_OPTS daily/weekly/monthly/quarterly), Gross Revenue area (+ dashed Net area only if `netRatio` passed, + COGS/SnD lines only if cogsPct/sndPct passed); legend hidden on mobile | no |
| `DetailGate` | src/DetailGate.jsx 17 | skeleton / inline error + Retry while `sales_detail` loads | - |

### 1.1 Category Revenue Matrix columns (7525+; ids in order)
`Gross Rev / Share` (gross + % share) | `Net Rev` | `vs Prev` (▲/▼ % of net vs prior net) | `Units` | `DRR` (units/day over `daysInRange`, shown when range known) | `ASP` | then by flag:
- `detailedReturns` + `showReturnPct` (D2C, EBO): `Cancel %`, `RTO %`, `CIR %`, `Exchange %`, `Total Return %` (red when >20)
- `simpleReturns`/`showReturnPct` only (All, Amazon, Flipkart, CRED, Firstcry, Myntra): single `Return %` (All: showReturnPct without simpleReturns; note SKU rows use cancel+rto+cir+return sum)
- `noReturns` (Blinkit, Instamart, Zepto, Offline): no return column.
Date drill-down: only when `channel` prop is set (shopify, ebo, amazon, flipkart, blinkit, instamart, zepto, cred, firstcry, myntra; NOT All, NOT Offline): a "▶" on each product row opens a date-wise sub-table fetched live via `POST /api/cat-daily {start,end,channel}` (7545-7552), with ▲/▼ per date. Row builders `makeMapRow/matrixRows/mobileMatrix` live in src/sales/salesMobileData.js and are shared with phone.
Extra: sticky header/total; mobile hides some columns (`MOB_HIDDEN_COLS`); `netScale`/`mobilityNetBySubCat` props scale net for D2C Mobility/ per-channel net.

### 1.2 Top States/Cities columns (422-493)
First col (State/City) | `Net Rev` (shows % share of total or value; toggle `%`/`Count`) | `vs Prev` (↗/↘ %, `mom`; hidden on mobile) | `Orders` (share % or count) | `Cum %` | optional `AOV` (`showAOV`) | optional `ASP` (`showASP`) | optional `RTO %`/`Return %` chip (`showRTO`; green <15, amber 15-25, red >=25). Sticky Total row. Header shows "N total . note". Footer CSV: first col, Revenue, Share %, Cum %, Orders, AOV/ASP, vs Prev %, RTO.
Per-channel flags: All = showAOV false, showRTO false, showASP false, hideExport (both tables); D2C = showAOV true, showRTO label "Return %", showASP false; EBO/Amazon(SC)/Flipkart/CRED/Firstcry/Myntra = default (AOV + Return %); Blinkit/Instamart/Zepto = ASP only; Offline = AOV only (showRTO false).

### 1.3 Delta/compare chips (inline, per tab)
`chgBadge`/`shChgBadge`/`fkChgBadge`/`blChgBadge`/`insChgBadge`/`zpChgBadge`/`crChgBadge`/`fcChgBadge`/`amzChgBadge`/`retBadge`/`shReturnBadge`: green/red chip "▲/▼ x.x%". Returns-type tiles use lower-is-better colouring. Mobile uses `chg()` (salesMobileData.js 96) / `deskChg`. No shared desktop Delta component in App.jsx.

---------------------------------------------------------------------------
## 2. Overall tab - `AllTab` 8414 (desktop render @ 8706-8788)
Data = `data` root (all channels) from /api/bq: `totalRev, totalExcRev, netRevenueCalc, gstCollected, nOrders, totalQty, scopedAOV/ASP (+prev), nDays, dailyArr, prevDailyArr, chMap, prevChMap, catMap/catPrevMap, subCatMap/subCatPrevMap, skuRows, stateMap/statePrevMap, cityRows/cityPrevMap, regionRows, tierRows, orderStatusRevMap, rtoRev, cirRev, cancellRev, momRev, yoyRev, nCusts, repeatCusts, prev*`. No client-side filters beyond the global ones.
Props used on desktop: `rangeStart/End`; `setPage`, `allowedTabs`, `onOpenChannel` are only used by the mobile view (channel rows on desktop are NOT clickable).

| # | Section (line) | Type | Metrics / columns | Source & fn | Prev | Controls |
|---|---|---|---|---|---|---|
| 1 | Hero "Gross Revenue Inc GST" (8718) | KPI + sparkline | Gross value (`totalRev`), orders . units line, current-period sparkline | `totalRev`, `nOrders`, `aspQtyAll`, `sparkData` | yes: MoM chip (`momRev`), YoY chip (`yoyRev`) (8723-8724); `momPeriod/yoyPeriod` are destructured but never shown | - |
| 2 | KPI grid 4x2 (8738-8749) | 8 KPI tiles | **Net Revenue** (`netRevenueCalc`, sub "% of gross") | `data.netRevenueCalc` | yes vs `prevExcRev` | - |
| | | | **Revenue at Risk** (`atRiskRev` = status revenue RTO+Return+Cancelled + `cirRev`; sub % of gross) | `orderStatusRevMap` | yes: crude est. = prev (RTO+CIR orders / orders) x prevRev | - |
| | | | **AOV** (scopedAOV, sub "Select channels only", hover title lists D2C, Amazon SC, Myntra, Flipkart, Firstcry, CRED) | `scopedAOV` | yes | title tooltip only |
| | | | **Daily Avg Net Rev** (netRevenueCalc / nDays) | - | yes vs prevRev/nDays (gross!) | - |
| | | | **ASP** (scopedASP, same tooltip) | - | yes | tooltip |
| | | | **GST** (`gstCollected`, % of gross) | - | yes | - |
| | | | **Repeat Customer Rate** (repeatCusts/nCusts, "X of Y customers") | `nCusts, repeatCusts` | yes vs prevRepeat/prevN | - |
| | | | **Returns %** ((cancel+RTO+return+CIR rev)/gross; red when >10) | `returnNumeratorRev` | yes (prev RTO+CIR only) | - |
| 3 | `ChannelTrendCard` 6868 (8760) | line/area chart | Per-channel lines + total area by day; tooltip lists channels sorted by value + total | `dailyArr`, `channels` | no | Group dropdown (Daily/Weekly/Monthly/Quarterly; auto monthly >90 d); Metric dropdown `CHART_METRICS` 6857: Gross Revenue / Net Revenue / Units |
| 4 | `ChannelShareTable` 8366 (8762) | list | Channel logo, name (offline_sales -> "Offline Sales", Shopify -> "D2C"), bar, revenue, % share | `chMap` (+`prevChMap` read but no chip drawn) | no (prevRev computed, not displayed) | Gross Rev / Net Rev toggle. 340px box. D-gate: no (always shown) |
| 5 | `CategoryRevenueCard` (8763) | bar list | see 1; Category/Product/SKU Code | `catMap`, `subCatMap`, `skuRows` (`skuChannelMapBySku`) | no | click category -> `selectedCat` (highlight only; it no longer filters anything visible) ; D-gate |
| 6 | `GeoToggleDonutCard` (8774) | donut | Region/City Tier revenue + % | `regionRows`, `tierRows` | no | Region / City Tier toggle; D-gate |
| 7 | `DailyChannelTable` 7023 (8776) | table | Period x channel columns + Total column + sticky Total row | `dailyArr` | no | Group dropdown (Daily/Weekly/Monthly/Quarterly), Metric dropdown `DAILY_METRICS` 6958 (Net Revenue [default] / Gross Revenue Inc GST / Units), sortable, column drag-reorder + "Reset"; title "Revenue by Channel". `getVal` also supports orders/aov/asp but no UI exposes them. The `handleExport` inside (7087) is defined but no button calls it |
| 8 | Category Revenue Matrix . All Channels (8777) | table | 1.1 with single `Return %` | `catMap`, `subCatMap`, `skuRows` rebuilt into `catMatrixDataAll/subCatMatrixDataAll/skuChannelMapBySku`; `catPrevMap`, `subCatPrevMap` | yes (vs Prev) | search, expand, sort; D-gate; no date drill (no `channel`) |
| 9 | Top States + Top Cities (8780-8782) | tables | 1.2, All flags | `allGeoInputs()` from `stateMap/statePrevMap`, `cityRows/cityPrevMap` | yes (vs Prev) | share toggle; no per-table CSV; D-gate |
Hidden on desktop: `.mob-only` SparkKpiCard list (8706+).
Dead state in AllTab: `subCatView, catSearch, subCatSearch` (no UI), `OrderValuePieCard`, `buckets/bucketRev` unused.
Export (top bar): Revenue by Channel / Category Revenue Matrix / Top States & Cities / Full Export (section 15).

---------------------------------------------------------------------------
## 3. D2C tab - `ShopifyTab` 9350 (desktop render @ 9798-10120), via `ChannelTab` 15622
`ChannelTab` swaps: shopifyView 'returns' -> `D2CReturnAnalysisTab` (section 4), else `ShopifyTab`.
Data: `data.shopify` (`sh`) + root fields (`orderStatusMap`, `dailyArr`, `refundTrend` ...). Sub-channel cut (MyFrido/Mobility = `isD2CSubChFiltered` 9382): `netCalc` switches to `shCh.netCalc`, daily from `shDailyArr` (filtered), SKU-level numbers from `sh.dailySKU`/`skuMap[...].subChannelRows`, Mobility net from `sh.mobilityNetBySubCat`.
Returns tiles use the "resolved engine" (`sh.resolvedAgg`/`resolvedAggDetail`/`resolvedDailySKU`, confirmed 2026-10-22).

| # | Section (line) | Type | Metrics | Prev | Notes |
|---|---|---|---|---|---|
| 0 | "Filtered by:" banner (9801-9815) | filter chip bar | shows when Category/Sub-category filters set; chips with ✕; text "All KPIs & charts reflect this filter" | - | only visible with filters; ✕ clears filters |
| 1 | Hero (9826) "Gross Revenue Inc GST" | KPI | gross, orders . units, sparkline + dashed prev | yes (`shRevChg`) | |
| 2 | KPI grid 5x2 (9884) row 1 | 5 tiles | **Net Revenue Ex Gst** (`netRev`); **GST** (`netCalc.gstCompleted`, % of net sales); **Daily Avg Net Rev**; **AOV** (gross/orders); **ASP** (gross/units) | yes on all (daily avg compares net vs PRIOR GROSS/nDays) | |
| 3 | row 2 | 5 tiles | **Returns %** (`shResolvedReturnRev` = RTO+CIR+Cancelled rev / gross; red >5); **RTO %**; **CIR %**; **Cancellation %** (red >5); **Exchange %** (each with "<rev> ... rev" sub) | yes (returns-style badge; prev cancel/exchange % estimated from prev order counts x rev per order) | |
| 4 | "Revenue & Returns Trend" card (9952) | ComposedChart (320px) | Left axis: Gross Revenue area, Net Revenue area (period shrink factor netRev/totalRev, not real per-day net). Right axis: Return % (RTO+CIR+Cancel) line, Exchange % line. Cancellation % is computed but has no line (tooltip filters it out). Legend shows 4 items | no | Group dropdown Daily/Weekly/Monthly/Quarterly (`GROUP_OPTS`); data `shDailyArr` + `data.dailyReturnTrend`; |
| 5 | `CategoryRevenueCard` (10002) | bar list | Category/Product/SKU Code | no | skuMap re-aggregated per sub-channel; no click drill; D-gate; `isIntl` branch is dead (`isIntl=false`) |
| 6 | `GeoToggleDonutCard` (10032) | donut | `sh.regionRows`, `sh.tierRows` | no | D-gate |
| 7 | Category Revenue Matrix . D2C India (10039) | table | 1.1 detailed returns (Cancel/RTO/CIR/Exchange/Total Return %) + date drill `channel="shopify"` | yes | `d2cMatrixInputs()` 9663; D-gate |
| 8 | `{false && ...}` block (10041-10113) | DEAD | old "Category Revenue"/"Sub-categories" table+bar pair with category click filtering | - | never renders |
| 9 | Top States + Top Cities (10115) | tables | 1.2 D2C flags (AOV + "Return %"); when D2C sub-channel selected note "All D2C . sub-channel breakdown unavailable" (geo is not split by sub-channel) | yes | D-gate |
| 10 | Return Reasons . D2C (10118) | table | `sh.returnReasons` | no | hidden when MyFrido/Mobility selected; D-gate |
Also: `sh.paymentTypes` only feeds the Payment filter. `ReturnEntryCard` (phone only) is the mobile entry to Return Analysis; on desktop use the fbar button.
Hidden on desktop: `.mob-only` SparkKpiCard list (`shMobKpis`).

---------------------------------------------------------------------------
## 4. D2C Return Analysis - `src/sales/D2CReturnAnalysisTab.jsx` (default export 797; desktop render 826-882)
Reached via fbar "Return Analysis" button (URL `/sales/shopify/return_analysis`). Own fetch: `useReturnAnalysis` -> `POST /api/return-analysis` (see 0.5). Mobile (<1024) = `ReturnAnalysisMobile.jsx` (phone-only). Page-level states: error banner, "Loading return analysis..." text.
Filters honored: global start/end, sub-channel (MyFrido/Mobility only), category, subCategory, productAge (as sub-category list). NOT honored: sku, payment type filter (except the card's own), voucher.

| # | Section (line) | Type | Content | Prev | Controls |
|---|---|---|---|---|---|
| 1 | "Return Metrics Trend" (37, 420px) | stat tiles + chart | 6 tiles (TrendStatTile): Revenue, Return %, Cancel %, RTO %, CIR %, Exchange % (from `data.kpis`); maturity note "Returns for orders after <date> are still coming in" when range ends in last 14 days; ComposedChart: Revenue area (left), lines Return % (Overall), Cancellation % (dashed), RTO %, CIR % (dashed), Exchange % (right axis) from `data.dailyTrend` | yes: tile badges (`returnBadge`, Revenue ▲/▼) from `kpis.prev*` | Group dropdown Daily/Weekly/Monthly |
| 2 | "Top Products . High Returns" (104, 420px) | ranked bar list | sub-category rows with category, return revenue lost or qty lost (`returnRevLost`/`returnQtyLost`) from `data.topProducts` | no | search box, Payment Type dropdown (REFETCHES via `topProductsPaymentType`), Qty/Revenue toggle |
| 3 | "Category-wise Return Breakdown" (`ReturnBreakdownTable` components.jsx 718) | table | Category, Sub-category, Revenue (or Qty), Cancel %, RTO %, CIR %, Exchange %, Total Return %; weighted-average Total row; row expand to SKU variants (`skuVariants`) | no | search, Qty/Revenue toggle, **Export CSV** (`categoryTable` -> d2c_return_analysis_category.csv) |
| 4 | "Last 12 Months Summary" | table | Month (e.g. Oct-26), same metric columns, from `data.monthlyTable` (ignores date picker) | no | Qty/Revenue toggle, default sort month |
| 5 | "Payment Type-wise Return Breakdown" (144) | transposed table | rows Revenue/Qty, Cancel %, RTO %, CIR %, Exchange %, Total Return %; columns Overall (revenue-weighted) + each payment type; red when > thresholds (3/9/9/6/20) | no | Qty/Revenue toggle |
| 6 | "Return Reasons . Detail" (413) | table | Reason (expand to sub-reasons), Count, % Share, Revenue Impact; kinds All / CIR / Exch; product slicer (`ProductSlicer` 372) | no | kind toggle (REASON_KINDS), product slicer, sortable |
| 7 | "Cancellation . Days Since Order" (239) | stacked bar | last 6 months (fixed, ignores picker) x buckets 0-1, 2-4, 5-7, 8-10, 10+ days, `cancelByBucket` | no | multi-select sub-category dropdown with search + Apply |
| 8 | "Exchange Deep Dive . SKU-wise" (706) | table | Category, Sub-Category, SKU, Total Qty, Exch Qty, Exch %, Exch Rev, Top Exch Product 1/2/3 (+ size-swap hint) from `exchangeSkuDetail` | no | search, **Export CSV** (`exportExchangeCsv`), sortable |
Defined but not rendered on desktop: `ExchangeSpotlightCard` 504, `ExchangeFlowCard` 617 (the desktop layout omits them; data `exchangeByProduct`, `exchangeFlow` is fetched).

---------------------------------------------------------------------------
## 5. EBO tab - `EBOTab` 10129 (desktop render @ 10425-10628)
Data `data.ebo` (`catMap, subCatMap, skuMap, stateMap, cityRows, regionRows, tierRows, daily, dailyReturnTrend, exchange, netCalc, resolvedAgg(+Detail), resolvedDailySKU, storeRows, returnReasons, prev*`). Client filters: none. KPI math identical to D2C (resolved engine).
| # | Section (line) | Type | Content | Prev |
|---|---|---|---|---|
| 1 | Hero 10436 | KPI | Gross, "<orders> orders . <units> units", sparkline | yes |
| 2 | KPI grid 5x2 (10455) | 10 tiles | Net Revenue (sub "Ex GST, after returns/cancel"), GST (% of net sales; no badge), Daily Avg Net Rev, AOV, ASP, Returns % (sub "RTO+Return+CIR+Cancel rev"), RTO % (RTO+Return rev), CIR %, Cancellation %, Exchange % | yes except GST |
| 3 | "Revenue & Returns Trend" (10480-10520, g-3col 1.5/1/0.65) | chart | Gross, Net area; Return %, Exchange % lines; legend; Cancel % not drawn | no; Group dropdown `EBO_TREND_GROUP_OPTS` 10122 (Daily/Weekly/Monthly only) |
| 4 | CategoryRevenueCard (10530) | bar list | Category/Product/SKU | no; D-gate |
| 5 | GeoToggleDonutCard (10539) | donut | region/tier | no; D-gate |
| 6 | Category Revenue Matrix . EBO (10543) | table | detailed returns + date drill `channel="ebo"` | yes; D-gate |
| 7 | "Store-wise Sales . EBO" (10566) | table (inline) | Store, Orders, Units, Gross Rev / Share, Net Rev, Cancel %, CIR %, Total Return % (red threshold), AOV; Total row; "N stores" caption; maxHeight 440 | no (`ebo.storeRows` / `eboStoreRows` helper in salesMobileData.js 147); no sorting/export |
| 8 | Top States + Top Cities (10622) | tables | default flags (AOV + Return %) | yes; D-gate |
| 9 | Return Reasons (10626) | table | `ebo.returnReasons` (title says "Return Reasons . D2C") | no; D-gate |

---------------------------------------------------------------------------
## 6. Amazon tab - `AmazonTab` 10652 (desktop render @ 11034-11315), `channelView` = all / sc / vc
Data: `data.amzSC` (`catChannel, subCatChannel, skuChannel[FBA/MFN], daily, dailyCat, fulfillment, returnRate, netCalc, resolvedAgg, states, cities, regionRows, tierRows, status, prev*`), `data.amzVC` (`accounts, daily, prevRev, prevExcRev`), `data.amzVCMatrix` (`catData, subCatData, skuData, catPrevMap, dailyCat...`). All three views are client-side cuts of the same payload.
State: `selectedCat/selectedSubCat` (click in Category Revenue card) re-scopes the hero + KPI tiles (labels get " . <cat>"; badges suppressed), `catRevView`.
| # | Section (line) | Content | Prev |
|---|---|---|---|
| 1 | Hero 11060 | "Gross Revenue Inc GST . SC + VC / Seller Central / Vendor Central [. cat]", sparkline + dashed prev | yes only when view=all and no cat selected |
| 2 | KPI grid 11079 (4 cols; tile count varies by view) | all: Gross Rev . Seller Central (sub % of total), Gross Rev . Vendor Central, Net Revenue, GST, Daily Avg Net Rev, ASP, AOV (SC only, hidden on vc), Returns % (combined; "N/A / No reliable data" when `returnRateReliable` false). sc: Cancellation Rate (sub "N cancelled (SC)"), Returns % (SC) resolved engine. vc: Returns % (VC). Sub-line hover titles show net formulas (SC: Gross-Cancel-Returns-GST; VC: Gross-Returns-GST) | yes on most (suppressed with cat filter / non-all views for several) |
| 3 | "Revenue & Returns Trend" (11188, 325px; note shows view) | chart: Gross, Net area (revenue metric only), SC and VC lines (view=all), keys scRev/vcRev, scShare; Orders and Units variants (SC/VC orders/units lines, "SC Share %") | no | Metric dropdown/toggle Revenue/Orders/Units (`ovTrendMetric`), Group dropdown (GROUP_OPTS incl. Quarterly) |
| 4 | CategoryRevenueCard (11252) | by view data (SC `catChannel`, VC `amzVCMatrix`, all=merged) | no; click -> selectedCat/SubCat |
| 5 | view=sc: GeoToggleDonutCard (11263, note "Seller Central only"); view=all/vc: "Channel . Account Breakdown" (11267) | rows: account bar (SC . FBA, SC . MFN, each VC account) with revenue + "N units"; note "SC + VC" / "Vendor Central" | no |
| 6 | Category Revenue Matrix . Amazon India[ . view] (11294) | `simpleReturns`, `Return %`, `channel="amazon"`; matrix inputs `amzMatrixInputs()` | yes |
| 7 | Top States + Top Cities (11300-11308) | SC data via `enrichedStates/enrichedCities` (note "Seller Central ..."); for view=vc: two placeholder cards "Not available for Vendor Central" (no state/city granularity) | yes (non-vc) |
Export menu hides "Top States & Cities" for vc.
Note: SC/VC/Overall also changes via URL sub2 (not just state). No return-reasons section.

---------------------------------------------------------------------------
## 7. Flipkart tab - `FlipkartTab` 11318 (desktop render @ 11596-11795)
Data `data.flipkart` (`totals, categories, subCategories, skuMatrix, skuPrevMap, daily, dailyCat, states, cities, regions, status, resolvedAgg, returnRate, estimatedDays, latestRealDate, prev*`). State: Trend metric/group, `selectedCat/selectedSubCat` (re-scopes KPIs/hero), `catRevView`.
| # | Section | Content | Prev |
|---|---|---|---|
| 1 | Hero 11607 "Gross Revenue Inc GST [. cat]" | gross, sparkline | yes (suppressed with selectedCat) |
| 2 | KPI grid 4x2 (11626) | Net Revenue Ex Gst, Daily Avg Net Rev, AOV, ASP, **Delivered %** (delivered / non-cancelled orders; red <50; no badge), GST, Cancellation % (red >10%), Returns % (returned / delivered rev; red >20) | yes (not Delivered %) |
| 3 | "Revenue & Returns Trend" (11678, g-3col 1.25/0.9/0.85) | Metric: Gross Rev/Orders/Units (SmallDropdown) + Group Daily/Weekly/Monthly/Quarterly; amber banner "Data available till <date> . Last N days shown as 7-day rolling avg estimate" (daily group only, 11697) | no |
| 4 | CategoryRevenueCard (11763), GeoToggleDonutCard (11772; regions only, tierRows=[]) | | no; D-gate |
| 5 | Category Revenue Matrix . Flipkart (11781) | simpleReturns + Return %, `channel="flipkart"` | yes |
| 6 | Top States + Top Cities (11789) | default flags | yes |
Phone card note (11594) repeats the estimate caveat.

---------------------------------------------------------------------------
## 8. Blinkit / Instamart / Zepto (quick commerce; identical layouts)
`BlinkitTab` 13637 (render @ 13748-13838), `InstaTab` 13841 (13951-14038), `ZeptoTab` 14041 (14151-14238). Data `data.blinkit|instamart|zepto`: `totals, categories, subCategories, skuMatrix (not used for SKU matrix: skuData={}), daily, prevDaily, states, cities, catPrevMap, subCatPrevMap, statePrevMap, cityPrevMap, prevRev/prevExcRev/prevOrders/prevUnits`. Fetch carries `channel` param (TAB_TO_CHANNEL).
| # | Section | Content | Prev |
|---|---|---|---|
| 0 | selectedCat strip (Blinkit 13750) | bold category name + "✕ Clear" when a category bar is clicked; filters the totals shown | - |
| 1 | Hero (13764) "Gross Revenue Inc GST . MRP" (Blinkit & Insta; Zepto "Gross Revenue Inc GST") | gross, "<units> units . <cities> cities", sparkline + dashed prev | yes |
| 2 | KPI grid 3x2 (13783) | Net Revenue (Ex GST), GST (% of gross), Daily Avg Net Rev, Orders (sub "N cities"), AOV, ASP | yes on all 6 |
| 3 | "Revenue & Returns Trend" = `TrendAnalysisCard` (13806) | despite the title only Gross Revenue area (no `netRatio`, no returns data) | no; Group dropdown |
| 4 | CategoryRevenueCard (13807) (`catRowsForCatSubCat`/`subCatRowsForCatSubCat`, skuMap=`bl.skuMatrix`) | click category -> selectedCat | no; D-gate |
| 5 | GeoToggleDonutCard (13820) (`blRegionInputs()`: region + tier derived from `cities`) | | no; D-gate |
| 6 | Category Revenue Matrix . <channel> | `noReturns`, `channel=` blinkit/instamart/zepto (date drill), SKU rows empty (`skuData={}`) | yes |
| 7 | Top States + Top Cities | showASP only (AOV off, RTO off) | yes |

---------------------------------------------------------------------------
## 9. CRED tab - `CredTab` 14241 (render @ 14389-14558)
Data `data.cred` (`totals, categories, subCategories, skuMatrix/skuPrevMap, daily, states, cities, regionRows, tierRows, prevNetCalc, prev*`).
| # | Section | Content | Prev |
|---|---|---|---|
| 1 | Hero 14400 | gross, sparkline + prev | yes |
| 2 | KPI grid 4x2 (14419) | Net Revenue Ex Gst, GST (% of gross), Daily Avg Net Rev, AOV, ASP, Orders (sub "N units"), Returns % (red >20), Cancellation % (red >10) | yes except Returns %/Cancellation % |
| 3 | "Revenue & Returns Trend" (14468) | Metric dropdown (Gross Rev / Orders / Units) + Group dropdown | no (no prev line) |
| 4 | CategoryRevenueCard 14534, GeoToggleDonutCard 14545 (`cr.regionRows/tierRows`) | | no; D-gate |
| 5 | Category Revenue Matrix . CRED 14551 | simpleReturns Return %, `channel="cred"`, `netScale` | yes |
| 6 | Top States / Top Cities 14555 | default flags (AOV + Return %) | yes |

## 10. Firstcry tab - `FirstcryTab` 14562 (render @ 14705-14868)
Identical structure/metrics to CRED (hero 14714, KPI 4x2 at 14733: Net Revenue Ex Gst, GST, Daily Avg Net Rev, AOV, ASP, Orders, Returns %, Cancellation %), trend card 14778 (metric `fcMetricOpts` + group `fcGroupOpts`), CategoryRevenueCard 14844, GeoToggleDonutCard 14855, matrix 14860 (`channel="firstcry"`, simpleReturns), Top States/Cities 14863. Data `data.firstcry` incl. `prevNetCalc`, `regionRows`, `tierRows`.

## 11. Myntra tab - `MyntraTab` 14870 (render @ 15030-15200)
Same skeleton as CRED with differences: KPI grid 4x2 (15061): Net Revenue Ex Gst, GST, Daily Avg Net Rev, AOV (uses `mn.prevOrders`), ASP, **Active Products** (`totals.skus`, sub "Product types sold"; no badge), Returns % (sub "ret . N orders"; red >15; `mnReturnPct`), Cancellation %. Trend 15105 (metric SmallDropdown + group Dropdown, plus the amber "7-day rolling avg estimate" banner for estimated days, 15118). CategoryRevenueCard 15162, GeoToggleDonutCard 15175 (`mobileRegion/tier` from cities), matrix 15182 (`channel="myntra"`, simpleReturns), Top States/Cities 15186 (`mnEnrichedStates/Cities`). Data `data.myntra` (`netCalc, prevNetCalc, estimatedDays, latestRealDate`).

---------------------------------------------------------------------------
## 12. Offline Sales tab - `OfflineTab` 15210 (render @ 15440-15606), sub-tabs from toggle (0.3)
Data `data.offline` (row-level tables carrying `subChannel`: `daily, totalsBySub, categoryRows, subCategoryRows, skuRows, stateRows, cityRows, regionRows, tierRows, *PrevRows, prevBySub, prevDaily`). Sub-tab filtering is client-side: B2B = `Shopify B2B` or `Offline_B2B*`; Stockist = prefix `Stockist`; MTGT exact; misc = the rest (15222+, same `filterOffSub` also in the export).
| # | Section | Content | Prev |
|---|---|---|---|
| 1 | Hero 15449 | "Gross Revenue Inc GST[ . <sub>]" = gross sales only (no credit notes), sparkline + prev | yes |
| 2 | KPI grid 4x2 (15468) | Net Revenue (sub "Ex. credit notes" = exc-GST sales - |CN exc GST|), GST ("On net sales"), Daily Avg Net Rev (SURPRISE: value = GROSS / days, compared with prev gross/days), AOV (gross / orders), ASP, Orders (sub "N units"), Units / Order, Credit Notes % (CN rev / gross; sub "<value> . N orders"; red >10) | yes on all (CN % compares CN amount) |
| 3 | "Revenue & Returns Trend" (15513, 325px; note = sub label) | Group dropdown only; Gross Revenue + Net Revenue areas only (no credit-note or returns line despite the title) | no |
| 4 | CategoryRevenueCard 15580, GeoToggleDonutCard 15593 (`regionRows`/`tierRows` filtered by sub) | | no; D-gate |
| 5 | Category Revenue Matrix . Offline[ . sub] (15599) | `noReturns`; comment: Gross/Units/ASP/GST/Net only; no date drill | yes |
| 6 | Top States / Top Cities (15603) | showAOV true, showASP false, showRTO false | yes |

## 13. EBO / Offline / International routing
EBO tab -> `EBOTab` directly (not via ChannelTab). Offline -> `OfflineTab` directly. All others (amazon, flipkart, blinkit, cred, firstcry, instamart, zepto, myntra, international) go through `ChannelTab`.

## 14. International - `InternationalPlaceholderTab` 15614 / `ChannelTab` 15636
Desktop: single card "International Sales - calculation pending". Phone: `SalesMobileView channel="international"` placeholder text. No metrics. Gated by `sales:international`.

### 14.1 `ChannelTab` generic fallback (15637-15708): UNREACHABLE
Every channel string used (Shopify, Amazon, Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, International) returns earlier, so the generic block (KPI Revenue/Orders/AOV/Units/Daily Avg, Revenue per Unit, Revenue at Risk, Units per Order; "<channel> Daily Revenue"; "Order Status"; "Category Breakdown"; "Daily Performance") never renders. Same for `QCTab` 15711, `OpsTab` 15744, `CXTab` 15780.

---------------------------------------------------------------------------
## 15. Export actions (all client-side XLSX unless noted; disabled until `useDetailReady()`)
Menu item sets (labels, 16844-17080). Files named `<ch>_<...>_<start>_<end>.xlsx`.
| Tab | Items -> sheets |
|---|---|
| Overall (`handleAllExport` 16527) | Revenue by Channel -> Channel Totals, Day-wise (date x channel), Category Breakdown (channel x cat x sub-cat, Share/Return/Cancel/RTO %) -> `revenue_by_channel_*.xlsx`; Category Revenue Matrix -> CSV `category_revenue_matrix_*.csv` (cat/sub/SKU gross, net, units, return/cancel/RTO rev); Top States & Cities -> Top States, Top Cities (with Prev Revenue) -> `geo_report_*.xlsx`; Full Export -> 6 sheets (Channel Totals, Day-wise, Category Breakdown, Category SKU, Top States, Top Cities) |
| D2C (`handleD2CExport` 15910) | Day-wise & SKU (Date x SKU: sub channel, category, units, gross, net, cancel/RTO/CIR rev; filtered by sub-channel) ; Top States & Cities; Full Export (3 sheets). Sub-channel-aware file names |
| Amazon (`handleAmzExport` 16032) | Category SKU (SC FBA+MFN rows and/or VC rows, depends on view); Top States & Cities (4 sheets: States, Cities, Region, City Tier; hidden for vc); Full Export |
| Flipkart 16130 | Category SKU; Top States & Cities (3 sheets); Full Export adds Day-wise |
| Blinkit/Instamart/Zepto 16265/16296/16327 | Category SKU, Top States & Cities (4 sheets), Full Export (+Day-wise) |
| CRED/Firstcry/Myntra 16358/16386/16414 | Category SKU, Top States & Cities (2 sheets), Full Export (+Day-wise; Myntra day-wise has Return Rev) |
| Offline 16442 | Category SKU, Top States & Cities (4 sheets), Full Export; honours sub-tab filter |
| EBO | NO export menu (no `activeTab==='ebo'` block in the fbar) |
| International | none |
Other export-like actions: `ShopifyGeoRichTable` "Export CSV" (every Top States/Cities table except All tab); Return Analysis: Category table CSV + Exchange Deep Dive CSV; phone "⋯" menu mirrors the same items (16782-16798; handlers keyed per tab).
Dead export code: `FlatCategoryProductMatrix.handleExport` (7715) and `DailyChannelTable.handleExport` (7087) have no button.

---------------------------------------------------------------------------
## 16. Files in src/sales/ (phone/tablet vs desktop)
| File | Used on desktop? |
|---|---|
| `D2CReturnAnalysisTab.jsx` (883) | YES - desktop Return Analysis (also hands off to ReturnAnalysisMobile <1024px) |
| `returnAnalysisData.js` | YES - `useReturnAnalysis`, `groupReturnTrend`, exchange CSV, spot memory (shared with mobile) |
| `salesMobileData.js` | YES for `makeMapRow/matrixRows/pctOf/chg/eboStoreRows` (the desktop matrix builds its rows via it); the mobile-only parts: `mobileMatrix, geoRows, regionList, tierList, reasonList, rupees` |
| `SalesMobileView.jsx` (294), `mobileChannelConfig.js` (tile/section config per channel), `ReturnAnalysisMobile.jsx` (406), `ReturnEntryCard.jsx` (39), `SalesFilters.jsx` (`SalesFilterButton`, phone header filter sheet; same filter keys and rules as the desktop popover) | PHONE/TABLET ONLY (<1024px; header filter only <=768px) |
`mobileChannelConfig.js` is a handy statement of each channel's mobile metric list (tiles: gross, net, dailyNet, aov, asp, orders, returnPct, rtoPct, cirPct, cancelPct, exchangePct, gst, atRisk, activeProducts, upo, creditNotesPct; sections: channelShare, categories, regionTier, geo, reasons, stores, accounts).
Shared Sales filter-key helper: `src/overview/salesFilters.js` (SALES_FILTERS list: channelGroup, subChannel, category, subCategory, sku, productAge, paymentType, voucher, region, tier, state, city, country) used by the phone "Filtered:" strip.

## 17. Overview desktop vs Sales: what is shared
- `src/overview/desktop/*` (ChannelsTable, SalesTrend, ProductsStates, StateOfBusiness, Spark, InfoTip, delta.js, money.js, paceData, channelsData ...) is NOT imported by `App.jsx` / `SalesPage` at this commit (nothing outside that folder references `OverviewDesktopV2`). No code sharing exists today between Sales desktop and Overview desktop except: `DetailGate`/`useDetailReady` (`src/DetailGate.jsx`, `src/detailPhase.js`), `fmt/fmtN/pct` (utils.js), `getMaturityAdjustedRange`, `config/metricTargets.js` (Overview only), `overview/overviewMetrics.js` (`salesMetrics, trendRows, groupHeroTrend` used by AllTab mobile data and mobile Overview).
- Reusable pieces already present in `src/components.jsx`: `Card, KPICard, DataTable, Dropdown, SmallDropdown, Delta, Badge, HBar, CategoryRevenueCard, TrendAnalysisCard, AreaTrendChart, MultiLineChart, ReturnBreakdownTable, QtyRevToggle, useSortableTable, useReorderableColumns, returnBadge, GROUP_OPTS/getGroupKey, chartLegendProps`.
- Defined inside App.jsx (monolith, not exported): `FlatCategoryProductMatrix` 7525, `ShopifyGeoRichTable` 422, `ShopifyReturnReasonsTable` 557, `GeoToggleDonutCard` 312, `ChannelTrendCard` 6868, `DailyChannelTable` 7023, `ChannelShareTable` 8366, `SparkKpiCard` 354, `PaginatedCard` 6654 (unused), per-tab hero+KPI grid markup (copy-pasted ~12 times), per-tab `*ChgBadge` helpers.

## 18. Dead / hidden / surprising (verified in code)
1. `ChannelTab` generic fallback 15637-15708 and `QCTab/OpsTab/CXTab` (15711-15802, referenced at 17118-17120) are unreachable.
2. D2C `{false && ...}` Category Revenue + Sub-categories block (10041-10113) never renders; `isIntl` branches in ShopifyTab are dead (`isIntl=false`).
3. Unused components with 0 JSX uses: `OrderValuePieCard` 8794, `CatSubCatRow` (returns null), `ShopifyGeoDonutRow`, `TopSubCatBar`, `CategoryChannelMatrix` 7156, `AmazonCategoryMatrix` 7338, `FinancialCategoryMatrix` 7925, `VCCategoryMatrix` 8178, `RegionTierDonutRow` 8304, `PaginatedCard` 6654, `ExchangeSpotlightCard`, `ExchangeFlowCard`.
4. Dead handlers: matrix `handleExport` (7715), `DailyChannelTable.handleExport` (7087); `DailyChannelTable.getVal` supports orders/aov/asp with no UI.
5. EBO has no Export button even though 9 other tabs do.
6. Blinkit/Instamart/Zepto trend cards are titled "Revenue & Returns Trend" but plot Gross only; D2C/EBO trend cards plot Cancellation % in data but draw no line for it.
7. "Daily Avg Net Rev" badges compare net/day against previous GROSS/day on D2C, EBO, Flipkart, Blinkit/Insta/Zepto, CRED/Firstcry/Myntra; Offline's "Daily Avg Net Rev" value is gross/day.
8. Net line on D2C trend = gross x (period netRev/totalRev), not per-day net.
9. All tab: `momPeriod`/`yoyPeriod` unused; MoM/YoY chips only on the hero; Revenue at Risk prev is an estimate; Returns % prev uses RTO+CIR only.
10. Hover-only information: AOV/ASP tooltip listing included channels (All, 8750, 8752); Amazon net-revenue formula (`subTitle`); Flipkart/Myntra estimate caveat only in daily group; share `%` vs `Count` toggle in geo tables; Amazon/Flipkart/Blinkit KPI re-scoping by clicking a category bar (no visible affordance; only a label suffix / strip appears).
11. Click-drill that does something: Amazon, Flipkart, Blinkit, Instamart, Zepto (selectedCat re-scopes KPIs); All tab: highlight only; D2C/EBO/CRED/Firstcry/Myntra/Offline: no row click handler on CategoryRevenueCard.
12. Tablet range 769-1023px: tab content already switches to mobile views (`SalesMobileView`) but the desktop tab bar/fbar are still shown (CSS hides them only <=768px).
13. `SalesPage` ignores `fetchData`; `FilterIconPopover` has no region/tier/state/city UI although those filters are sent to BQ and carry over from Overview (not cleared on tab switch).
14. Return Analysis ignores SKU/payment/voucher filters; its "Last 12 Months" and "Cancellation . Days Since Order" ignore the date picker.
15. Duplicate ShopifyReturnReasonsTable title says "D2C" even on EBO.
