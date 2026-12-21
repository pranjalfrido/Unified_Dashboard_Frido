# Desktop Ads page audit (worktree C:\wt-revamp, branch revamp/desktop)

All line numbers are `src/App.jsx` unless a file is named. "Desktop" = viewport >= 1024px and not phone-landscape. `AdsTab` (11999) returns `<AdsMobileView>` below 1024px (12412), so the desktop render is the code AFTER that (12446-13278) plus `AdsCredView` (13281) for the CRED tab.
Audited = OLD layout (new-layout switch OFF, key `nav.newLayout.*` unset), local test-admin, clock faked to 12 Dec 2026 10:00 IST, range **1-11 Dec 2026** (the app's own default MTD). Screenshots: `C:\wt-revamp-baseline\desktop\ads_audit_<view>.png` (1440 wide, full page unless the name ends `_viewport`).
Abbreviations: "badge" = ▲/▼ % chip vs previous period (`chgBadge` 12033; `invert` = lower-is-better colouring); "D-gate" = `<DetailGate phase="ads_detail">` (skeleton until the `ads_detail` group is ready; the static cache counts as ready, 21358); "cache" = `public/ads-data.json`; "AdsTab ads" = `data.ads`; "total-sales ROAS" = channel net sales ex GST / ad spend (see 6).

---------------------------------------------------------------------------
## 0. Page shell and data path

### 0.1 Where things live
| Item | Where | Behaviour |
|---|---|---|
| Mount | 21981 `<AdsTab ...>` inside Dashboard | Rendered when `page==='ads' && (adsCache \|\| data) && hasAdsAccess(allowedTabs)`. If the cache covers the range, `data` is overlaid: `ads = {...adsCache, byAdType: data.ads.byAdType, nCusts, repeatCusts}`, `chMap`, `nOrders`, `nCusts`, `shopify`, `cred` come from live `data` or cached meta |
| Route | `/ads` and `/ads/<Platform>` (`goTo('ads', plat)`, 20918); default platform = first allowed of order All, D2C, Amazon, ... (20911-20917); `selPlatform` null = Overall | Tab = URL sub-path |
| Page title (Topnav) | 5068: `adsSelPlatform ? "<Platform> Ads Analytics" : "Overview"` | **Overall tab title reads just "Overview"** (identical to the Overview page title, ads_audit_overall.png top-left); other tabs read "D2C Ads Analytics" etc. |
| Tab bar | 12447-12464 `.sales-tabs.mob-hidden` (same strip class as Sales, 44px) | Overall, D2C, Amazon, Blinkit, Zepto, Instamart, Flipkart, Myntra, CRED (`ADS_PLATFORMS` 11869; logos from /public). Order differs from the Sales tab order (Blinkit before Flipkart here) |
| Gating | `ADS_KEY_MAP` 11998 (`ads:all/d2c/amazon/blinkit/zepto/instamart/flipkart/myntra/cred`), page gate `hasAdsAccess` 20757 (any ADS_KEYS) | A non-allowed tab is still drawn, opacity .35, `cursor:not-allowed`, click ignored (12450-12456). `allowedTabs` null = all allowed (admin). Not screenshot-able locally (admin only); described from code. D2C tab also reads P&L margins but needs no P&L key |
| Date picker | Global `DateRangePicker` in Topnav (not in the page): presets Today, Yesterday, Last 7 Days, Last 15 Days, MTD, Last Month, Last Quarter, YTD, Last FY, Custom Range + two month calendars + Cancel/Apply (ads_audit_overall_datepicker_open.png). Default = 1st of month to yesterday | Date change reloads |
| Refresh | Topnav "Refresh" button -> `onRefreshMain` | Re-runs the main fetch; the static cache is not force-reloaded |
| Other Topnav chips | "– live" (admin live users; the count shows "–" locally), Feedback, bell | Not part of the Ads page |
| Filters | **None on screen.** There is no filter bar, no Filters popover, no Export menu (unlike Sales). Per-table search boxes + per-table "Export" only | See 0.3 (dead slicers) |

### 0.2 Data path (what feeds the page)
Ads has its own loader (21497-21541), independent of the Sales fetch:
1. `public/ads-data.json` (CDN static, 12 MB, `asOf` 2026-12-12T05:26Z locally; rolling 90 days `rollingStart` 2026-09-13 -> `rollingEnd` 2026-12-11) is used **only when the whole selected range is inside it** (`cacheCovers`, 21505). Then `injectAdsFromCache` (21543) slices `ads.daily`, `adsDailyByCategory`, `salesDailyByCategory`, `channelDailyExcRev`, computes `totals` / `prevTotals` (the same-length window right before the range, only if it is inside the cache, else no ▲/▼), builds `allSpendDetail` + `spendDetailByPlatform` and the Unattributed row.
2. Range outside the cache -> cache cleared and the live `/api/bq` result (`data.ads`) is used. Live ads fields come from the `ads_detail` and fast phases (`api/_bqPhases.js` 54-56, 220-228): fast = `ads.totals, daily, byAdType, byCategory, bySku, campaigns, channelSalesOrders, prevTotals, additionalSpend, flipkartEstRev, nCusts, repeatCusts`; `ads_detail` = `adsDailyByCategory, allSpendDetail, categoryBreakdown, channelDailyExcRev, salesDailyByCategory, spendDetailByPlatform, zeroOrder`.
3. Always live (even with the cache): `data.chMap` (channel net rev ex GST -> the Rev / ROAS numerator), `data.prevChMap`, `data.nOrders`, `data.shopify.*` (orders, daily excRev, prevExcRev), per-channel `*.prevOrders`, `data.flipkart / myntra` (`latestRealDate`, `estTotalExcRev`), `ads.byAdType` (Amazon SP/SB/SD), `nCusts/repeatCusts`, CRED. When the main fetch has not landed yet, `chMap` falls back to `adsCachedChMap` / `adsCachedMeta` (21982).
4. Hidden P&L probe (12961 / 12430): for D2C, Amazon, Flipkart, Blinkit, Zepto, Instamart (`ADS_PNL_TAB` 11868) a `<PnLPage summaryOnly withMargins>` is mounted off-screen on the same `data` (waits for `pnl_margin` phase, `useDetailReady` 12045) and returns per-sub-category `{excRev, cm1}` -> breakeven ROAS = excRev / CM1 (Infinity when CM1 <= 0) for the "Spending at a loss" rule and the ROAS-cell colouring. **Not** run for Overall, Myntra, CRED (no P&L CM1). Local run: `POST /api/bq {phase:'pnl_margin'}` fired twice.
5. Last-6-months: `useAdsMonthly` (src/ads/useAdsMonthly.js): `POST /api/bq {adsMonthly:true, from, to}`; window = 5 full calendar months before the current + current month to yesterday (here 2026-07-01 -> 2026-12-11), independent of the date picker; cached in `sessionStorage` key `ads.monthly.v1.<from>|<to>`; handler api/bq.js 154-190 (two queries: monthly spend/clicks/impressions per platform from `fact_all_platform_ads_report`; monthly `SellingPrice_Exc_GST` per Channel from the sales base, EBO shown as 'Retail'->'EBO'). Not requested for the CRED tab.
6. Refresh/loading states: `<DetailGate phase="ads_detail">` shows a 320px skeleton ("Loading daily spend, watchlist & pacing" / "Loading category & product spend") until ready.

### 0.3 Dead / unused code on the Ads page (important for a redesign)
- `selCat / selSubCat` state (12020-12021), `AdsSlicerDropdown` (11886), `AdsMobCatDropdown` (11942), `trendCatOptions`, `trendSubCatOptions` (12073), `selAdType` (12034), and the whole "category filter recomputes every KPI" block (12206-12242) and the trend's filtered series (12623-12650) are all wired but **no control renders them** (`AdsSlicerDropdown` is defined, never used). Comment at 12069/12609 says the slicers "live in the top .fbar" - that bar does not exist on Ads today. So on desktop there is currently NO category/sub-category filter, although the code supports it (incl. "CAC frozen while filtered"). Owner should decide whether to restore it.
- The API also returns `ads.campaigns` (top 100 campaigns), `ads.byCategory`, `ads.bySku`, `ads.byAdType` for all platforms, `ads.categoryBreakdown`, `ads.zeroOrder`: **none is rendered** (no campaign table, no ad-type table except the Amazon split bar, no SKU table). The cache also carries `campaigns` (100) and `bySku` (200).
- `MONTHLY_BUDGET`: no budget source anywhere; pacing is run-rate only.

---------------------------------------------------------------------------
## 1. Shared building blocks

| Component | Def | What it renders |
|---|---|---|
| KPI card `.kpi-card` (inline `kpiCard` 12527) | label, 17px value, badge, sub-line; optional 3px left accent (Meta blue `#1877F2`, Google green `#34A853`) | No sparkline on desktop cards (sparks computed but only used by the mobile list) |
| Hero card `.sales-kpi-hero` (12537-12557) | "Total Spend" 13px label, 32px value, ▲/▼ badge, "Rev ₹x · y.yyx total-sales ROAS" (ROAS has dotted underline + native `title` = `TOTAL_SALES_ROAS_INFO`), 30px area sparkline of daily spend with hover tooltip | gradient background |
| `Card` (src/ads/AdsSections.jsx 18) | title 14px bold, right slot, optional sub-line, body | used by the Phase-2 sections |
| `SegmentToggle` (src/responsive) | 3-way pill tablist (role=tab) | Spend / Revenue / ROAS |
| `InfoPopover` (src/responsive) | circled "i" button -> dialog with definition | watchlist tiles, share card |
| `useSortableTable` / `useReorderableColumns` (components.jsx) | click header = sort (▼ marker); drag header = reorder metric columns (persisted in localStorage `datatable-cols:ads-platform-overview`, `...ads-by-category`, `...ads-by-product`); "↺ Reset columns" button appears when order is non-default | Platform / Category / Product tables |
| `exportCSV` (utils) | downloads CSV | per-table "⭳ Export" buttons (`mob-hidden`) |
| `fmt` / `fmtN` / `fmtBig` (utils) | ₹ with K / L / Cr; Indian digit grouping; 48.00L / 42.22Cr for counts | all values |

---------------------------------------------------------------------------
## 2. Overall tab (ads_audit_overall.png; 1024: ads_audit_overall_1024.png)
Section order (top to bottom): tab strip -> KPI section (hero + 7 cards) -> [Trend chart | Platform Overview table] -> Ads watchlist -> Daily spend by channel (+ heat table) -> [Last 6 months | December pacing + Spend share vs revenue share] -> "not linked to a product" line -> [By Category | By Product].

### 2.1 KPI section (12472-12580; `.sales-kpi-section`, grid `1.5fr 5fr`)
Hero + `.sales-kpi-grid` with 4 columns (non-D2C) x 2 rows. Cards (row1Items then row2Items, 12499-12520):
| Card | Value | Sub | Badge | Source |
|---|---|---|---|---|
| Total Spend (hero) | `fmt(d2cTotalSpend)` | "Rev ₹x · y.yy x total-sales ROAS" | spend vs `prevSpend`, **inverted** (down = green) | `ads.totals` sum (+ CRED additional spend on Overall, `credAdditionalSpend` = `data.cred.additionalSpend`), `data.chMap` for Rev |
| Total Clicks | `fmtBig` | "Across all platforms" | vs prevClicks | `ads.totals.clicks` |
| Impressions | `fmtBig` | "Total ad impressions" | vs prev | `ads.totals.impressions` |
| CTR | clicks/impr x100, 2dp | "Clicks / Impressions" | vs prev (up = good) | derived |
| CPC | ₹ 2dp | "Spend / Clicks" | inverted | derived |
| Orders | `fmtN` | "Distinct orders" | vs `prevOrders` | per tab: Overall `data.nOrders` (**all channels incl. EBO/offline**), D2C `shopify.totals.orders`, Amazon `amzSC.totalOrders`, Flipkart sum of totals, Myntra, QC `chMap[..].orders` (12163-12186) |
| Cost Per Order | ₹ spend/orders | "Spend / Orders" | inverted | derived; Overall mixes scopes (all-channel orders) |
| CPM | ₹ per 1K impr | "Cost per 1K impressions" | inverted | derived |
Quirks seen in the screenshot: 7 cards in a 5-column visual (4 cols x 2 rows = 8 slots): the last slot of row 2 is an **empty hole** (Overall, Amazon, Blinkit, Zepto, Instamart, Flipkart, Myntra all show it). Orders badge on Overall `▲ 0.0%` for cost per order is real rounding. ▲/▼ colours: green = good; spend ▲ = red.
Previous period: cache path = same-length window immediately before the range if inside the cache window, else none (no badge); live path = `ads.prevTotals`. Revenue previous = `prevChMap` ex GST sums (Overall excludes CRED: `prevAllNetRev` has no CRED while `allNetRev` does - see 7).
Mobile-only list `.mob-only.ads-kpi-list` (12559) is hidden on desktop.

### 2.2 Trend chart "Spend, Revenue & ROAS Trend" (12590-12742; `.ads-trend-chart`, flex 3, fixed height `ADS_CHART_ROW_H` 330)
- Header: title + (when slicers active - never today) italic filter summary; right: `SmallDropdown` granularity Daily / Weekly / Monthly / Quarterly (quarterly = Indian FY `FY2026-27 Q3`; weekly = Monday start) (ads_audit_overall_trend_granularity_open.png, ..._weekly_viewport.png).
- Recharts ComposedChart: Spend area (accent green `C.acm`), Revenue area (`C.green.tx`), ROAS dashed line on a right axis (amber, `0x..Nx`); custom HTML legend below; tooltip shows Spend / Revenue (₹) / ROAS (x) (ads_audit_overall_trend_hover.png). X labels `MM-DD`.
- Series: Overall = Shopify daily excRev + `channelDailyExcRev` of all marketplace channels per day; D2C = Shopify daily excRev; other = that channel's `channelDailyExcRev`. D2C spend gets day-wise additional spend added. D2C Meta/Google revenue is Shopify revenue split by that day's spend share.
- Late reports (A7): Flipkart / Myntra days after `latestRealDate` -> revenue and ROAS null (gap in lines) and a note "◌ Revenue after 5 Dec not loaded yet (late report): 6 days shown as pending, no revenue or ROAS" (ads_audit_flipkart.png).
- Hidden affordance: ROAS right axis is unlabelled by title; no click-through.

### 2.3 Platform Overview table (12792-12958; Overall only; `.ads-platform-overview`, flex 2, max 38% width, fixed height 330)
Columns: Platform (logo + name; D2C shows Meta+Google logos) | Spend (value + % of total in grey) | Revenue (Ex GST) | ROAS (total sales) (header has native `title` = `TOTAL_SALES_ROAS_INFO`). Rows: D2C (Meta+Google), Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED (CRED spend = manager-entered `data.cred.additionalSpend`, shown even at ₹0); sticky Total row. Sort by clicking headers; drag-reorder of Spend/Revenue/ROAS; "↺ Reset columns"; "⭳ Export" -> `ads_platform_overview.csv` (Platform, Spend, Revenue (Ex GST), ROAS). ROAS = rev / spend (0 -> "—"); red chip only if < 1x.
Row hover: soft green glow + inset border (JS hover handlers, 12896). Data local: D2C ₹2.87 Cr (82.5%) / ₹11.18 Cr / 3.90x; Amazon ₹45.41 L / ₹4.87 Cr / 10.73x; Flipkart ₹7.12 L / ₹42.35 L / 5.95x; Myntra ₹5.24 L / ₹60.20 L / 11.48x; Blinkit ₹1.68 L / ₹56.51 L / 33.71x; Zepto ₹95.76 K / ₹7.51 L / 7.84x; Instamart ₹49.40 K / ₹5.75 L / 11.64x; CRED ₹0 / ₹55.05 K / —; Total ₹3.48 Cr / ₹17.78 Cr / 5.12x.
No Orders / Clicks / CTR columns although the row objects carry them (`clicks, impressions, orders, ctr, cpc` computed, not shown).

### 2.4 Ads watchlist (src/ads/AdsSections.jsx -> `WatchlistCard` in src/responsive; rules `computeAdsRules` src/ads/adsData.js 77; thresholds `ADS_RULES` src/config/metricTargets.js 66)
Header: "Ads watchlist" | "N of M rules triggered · P products · Q small products not checked" | "Rules for <Channel> ▾" popover (lists the rule lines + the dev-facing text "Set in src/config/metricTargets.js", ads_audit_overall_watchlist_rules_open.png). One tile per rule (grid, wraps to a second row when 5 rules: D2C, Amazon, Flipkart etc.); each tile has a coloured dot (red/amber/grey), name, ⓘ InfoPopover, big number, one-line detail:
| Rule (id) | Test | Tile detail | Where active | Click |
|---|---|---|---|---|
| Spending at a loss (`loss`, red) | product total-sales ROAS < product breakeven ROAS (P&L Gross ex GST / CM1); material = spend >= ₹10 K | "N products / -₹x loss · ₹y spend" (loss = spend - excRev/beRoas) | only D2C, Amazon, Flipkart, Blinkit, Zepto, Instamart (needs P&L CM1) | filters By Product |
| Spend, no sales (`nosales`, red) | spend > ₹10 K and ROAS < 0.5x | "-₹x spend · ₹y revenue" | all tabs | filters By Product |
| Unattributed spend (`unattr`, amber) | unattributed / total spend > 20% | "₹x not linked to a product" + % as big value | all tabs (channel-level, no list; not clickable) | - |
| ROAS down >= 20% (`roasdown`, amber) | product ROAS ▼ >= 20% vs previous equal-length period; both periods need >= ₹50 K spend (`roasDropMinSpend`) | "-₹x revenue at the old ROAS · ₹y spend" | **cached path only** (needs `prevAdsDailyByCategory`; hidden on live path) | filters By Product |
| CPC up >= 15% (`cpcup`, amber) | channel CPC ▲ >= 15% vs previous period | "CPC ₹a -> ₹b vs previous period", value like "▼4%" | channel level | - |
Products < ₹10 K spend are not checked ("91 small products not checked"). Clicking an actionable tile sets `adsFlagRule`; By Product shows only flagged products and a chip "Flag: Spending at a loss ✕" (ads_audit_d2c_watchlist_loss_filter_viewport.png; 13169), click chip or tile again to clear. The watchlist is **hidden on CRED** (`adsWatch` null).
Tile info texts (code): loss = "Product ROAS below its breakeven ROAS from P&L (Gross ex GST ÷ CM1). Loss = spend − CM1. Only products whose P&L CM1 is known; ROAS here is total-sales ROAS, the same as P&L's."; no-sales = "Spend above ₹10 K and ROAS below 0.5x."; unattributed = "Spend whose campaign isn't tagged to a product (e.g. "all products" sale campaigns). Flagged above 20% of spend."; ROAS down = "Product ROAS ▼ 20% or more vs the previous period of the same length. Both periods need at least ₹50 K spend."; CPC = "Channel CPC ▲ 15% or more vs the previous period (no clicks per product in the data, so channel level only)." (The popover could not be opened in the automated capture; text from source.)
Quirk: "CPC up" tile shows "▼4%" with the "up" rule name when CPC fell - the tile always shows the signed change even when not triggered (grey dot).

### 2.5 Daily spend by channel (`DailySpendCard`, AdsSections.jsx 32-61; D-gated)
- Card title "Daily spend by channel", toggle Spend / Revenue / ROAS (default Spend). Sub-line: "Ad spend per day, stacked by channel" (Overall) / "...stacked by platform" (D2C) / "...stacked by day" (single channel); Revenue = "Channel sales ex GST per day"; ROAS = "Blended total-sales ROAS per day (pending-revenue channels left out)".
- `StackedDailyBars` (src/responsive): one stacked bar per day (x = "1 Dec"...), series = D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart (shades of Frido green, `SHADES` adsData.js 7: darkest = D2C); legend under chart; hover tooltip per bar lists every channel "spend · revenue · ROAS" (or "rev pending") (ads_audit_overall_daily_bar_hover.png). Modes: ads_audit_overall_daily_revenue_viewport.png, ..._roas_viewport.png (ROAS = one green bar per day).
- Heat table "Spend heat · each row shaded against its own busiest day" (HeatTable): rows = channels, columns = day numbers + Total; cell shade only (no numbers inside cells; value only via hover/total); "◌" marks days whose revenue is pending (Flipkart / Myntra late reports). Shown only when >1 series (Overall, D2C).
- Footer note "◌ 6 days with revenue not loaded yet (late Flipkart / Myntra reports): no revenue shown for them".
- Series by tab: Overall = 7 channels (D2C = Meta+Google spend, Shopify sales); D2C = Meta, Google (Shopify sales split by that day's spend share); other = the channel. CRED excluded (not in `series`).
- Data: `buildDailyByChannel` (adsData.js 33) from `ads.daily` (spend), `channelDailyExcRev` + `shopifyDailyMap` (revenue). Note: Amazon / D2C per-day ad-type split does NOT exist.

### 2.6 Last 6 months (`SixMonthsCard`, 63-82)
Title, toggle Spend / Revenue / ROAS, sub "Fixed to the last 6 calendar months (not the date picker)". `MonthChannelTable`: rows = channels (+ Total), columns Jul..Nov + "Dec*" (current month, partial `1–11 Dec`); ▲/▼ % vs the previous month on every month except the first (spend ▲/▼ grey/neutral; revenue/ROAS ▲ green); footnote "* 1–11 Dec (partial). Revenue = channel sales ex GST without late-report estimates, so the current month's Flipkart / Myntra can sit below the card. Spend ▲/▼ is neutral grey; revenue and ROAS ▲ green." Loading = grey 180px skeleton; failure = "Couldn't load the monthly data." D2C tab splits Shopify month sales between Meta and Google by spend share (so Meta and Google show the **identical ROAS** on every month, ads_audit_overall_sixmonths_roas_viewport.png / the D2C ROAS capture).
Local figures (real BQ via the existing handler): Total spend Jul ₹8.94 Cr, Aug ₹11.72 Cr, Sep ₹9.42 Cr, Oct ₹10.45 Cr, Nov ₹9.01 Cr, Dec* ₹3.48 Cr (= the card).

### 2.7 December pacing (`PacingCard` 84-91) - shown only when the range is the current month up to yesterday
"<Month> pacing" | "11 of 31 days"; "₹3.48 Cr spent · 11 of 31 days" ... "₹9.80 Cr at month-end"; progress bar (spent portion dark, projection light); "Run rate ₹31.61 L / day · no budget source". Projection = spent / days elapsed x days in month. Hidden otherwise (`adsPacing` 12259 conditions). Overall: all channels; channel tabs: that channel.

### 2.8 Spend share vs revenue share (`ShareCard` 93-101; Overall only)
Title + ⓘ (TOTAL_SALES_ROAS_INFO). `DualShareBar`: per channel a spend-share bar (dark) and revenue-share bar (light) + two % numbers; top 5 + "Show all 8 ->" button (expands in place, ads_audit_overall_share_showall_viewport.png). Includes CRED (spend = `credAdditionalSpend`). Shares are of the card totals.

### 2.9 "Not linked to a product" line (13007-13012)
Full-width note card above the two tables: "**₹1.16 Cr (33.5%) not linked to a product** · e.g. "all products" sale campaigns. Category and product ROAS are on linked spend only; the Total rows include it." Hidden when a category/sub-category slicer is on (never) or unattributed = 0.

### 2.10 By Category (13015-13072) and By Product (13075-13276)
Two cards side by side (`.ads-cat-prod-section`, flex row, each fixed height `ADS_SPEND_TABLE_H` 460, inner scroll). Table rows exclude the "Unattributed" category/product, drop rows with spend and revenue <= ₹0.5, and append D3 rows: on Overall "CRED (not in categories)" (spend = CRED additional spend, revenue = CRED excRev) and "Flipkart / Myntra estimate (no product detail)" (revenue estimate ex GST) wherever those channels are in scope, so the Total row equals the card (D3 decision).
| Table | Columns | Notes |
|---|---|---|
| By Category | Category | Spend (+ % of table total) | Revenue (Ex GST) | ROAS (total sales) | search box "Search category…", "⭳ Export" -> `ads_all_by_category.csv` (Category, Spend, Revenue, ROAS) |
| By Product | Category | Product (sub-category name) | Spend (+ %) | Revenue (Ex GST) | ROAS (total sales) | search "Search…" (matches category or product), "⭳ Export" -> `ads_all_by_product.csv`; flag chip when a watchlist tile is active; fixed `table-layout`, columns 14% / 26% / 28% / 26% / 18% |
Both: sticky header and sticky Total row (Total spend includes the Unattributed spend unless searching/flagging); sortable (default Spend desc), draggable metric columns; ROAS = revenue / spend (D2C includes product additional spend in spend, `getProductAddlSpend`); ROAS chip is red only when below the product's breakeven ROAS (where known; tooltip on the cell `title="Breakeven ROAS 3.92x (P&L)"`) else red only when < 1x; otherwise plain bold text. Revenue here = cached `salesDailyByCategory` (channel sales by sub-category, no CRED/estimates). Product spend = `adsDailyByCategory` (multi-product campaign split already applied, see 7).
Row hover glow as above. No drill-down: rows are not clickable; there is no SKU level; "Category" and "Product" are names from the campaign master mapping (not the SKU master names).

---------------------------------------------------------------------------
## 3. D2C tab (ads_audit_d2c.png; 1024: ads_audit_d2c_1024.png)
Same sections as Overall except:
| Item | Difference |
|---|---|
| KPI grid | 5 columns x 2 rows, 10 cards: Meta Spend (blue left edge), Google Spend (green edge), **Additional Spend** (`ads.additionalSpend`, D2C manager-entered marketing spend, ₹0 for months with no `markting_spend` row), Orders (Shopify `shopify.totals.orders`), Total Clicks / Impressions, CTR, CPC, Cost Per Order, **CAC (D2C)** "Spend / 46,808 new custs" |
| Hero | Total Spend = Meta + Google + additional spend (`d2cTotalSpend`); ROAS denominator includes additional spend (`_roasSpend`); Rev = Shopify excRev (**includes Shopify International**) |
| CAC | (Meta+Google spend + additional spend) / new customers; new customers = `ads.nCusts - ads.repeatCusts` (first Shopify order in range from the sales report, `_EX` orders excluded - the Customer tab definition, D4 decision a). **No ▲/▼** (no previous new-customer count) |
| Trend | Meta/Google split uses Shopify daily excRev; additional spend added per day |
| Daily by channel | 2 series Meta, Google; heat table 2 rows |
| Watchlist | 5 rules, "Spending at a loss" active (26 products, -₹13.95 L loss) |
| Last 6 months / pacing | rows Meta, Google, Total (identical Meta/Google ROAS) |
| Platform Overview, Spend share | not shown |
| Right of trend row | no Spend Type Split (Amazon only), so the trend spans the full width |
Without a slicer, CAC ignores category (frozen "(unfiltered)" label exists only in the dead filter path, 12515).

## 4. Amazon tab (ads_audit_amazon.png)
Same as the generic channel tab plus **Spend Type Split** card (12742-12790) right of the trend (flex 1 vs trend flex 4, fixed 330 height): "Total Spend ₹45.41 L", `MixBar` (Frido greens), rows "Sponsored Products (SP) ₹33.70 L 74.2%", "Sponsored Brands (SB) ₹8.37 L 18.4%", "Sponsored Display (SD) ₹3.34 L 7.4%" (names truncate with "…" at 1440: "Sponsored Produ...", "Sponsored Brands (...", "Sponsored Display ..."). Source: `data.ads.byAdType` (live path always; the cache's own `byAdType` is overridden). Fixed order SP, SB, SD; unknown ad types -> "Other".
KPI = generic 8 cards (no CAC). Orders = `amzSC.totalOrders` (Seller Central only) while Rev/ROAS uses `chMap.Amazon` (SC + VC) - scope mismatch (see 7).

## 5. Blinkit / Zepto / Instamart / Flipkart / Myntra tabs
Screenshots: ads_audit_blinkit.png, _zepto.png, _instamart.png, _flipkart.png, _myntra.png. Generic channel tab: 8 KPI cards (same list as Overall incl. CPM), trend, watchlist (4-5 tiles), Daily spend (one series, no heat table), Last 6 months (one row + Total), pacing, "not linked" line, By Category / By Product. No Platform Overview, no share card.
Per-channel notes:
- Orders: Flipkart = sum of `flipkart.totals[].orders`, Myntra `myntra.totals.orders`, QC `chMap[..].orders`.
- Flipkart / Myntra: revenue pending after `latestRealDate` (Flipkart real through 5 Dec; Myntra through 10 Dec locally): trend gap + note, daily bars note, Rev card includes the late-report **estimate** (`estTotalExcRev`) while table revenue does not unless the D3 estimate row is added.
- Blinkit locally has ad rows only to 10 Dec (no 11 Dec bar): ad feed lags a day; Blinkit ROAS 33.71x and CPC ₹167.79 look extreme but are the data (Blinkit ad revenue is sales-based; see 7).
- Watchlist: "Spending at a loss" present on Blinkit/Zepto/Instamart/Flipkart (P&L CM1) but not Myntra (no P&L CM1).
- Sub-category names in By Product are mapping-sheet names; Flipkart "Covers ₹0 (0.0%)" appears as a row with revenue only.

## 6. CRED tab (`AdsCredView` 13281-13560; ads_audit_cred.png) - **different layout and data**
- Own KPI section (hero "Spend" + 8 cards): Gross Revenue Ex GST, Gross Revenue Inc GST, ROAS, Orders, Units, ASP, AOV, Cost Per Order (all with "sub" captions; no ▲/▼ badges, no sparklines).
- Spend = one monthly manager-entered figure `data.cred.additionalSpend` (Postgres `markting_spend`, prorated to the range, **₹0 locally: no DB secret**, so ROAS "—" and Cost per order "—" in the capture). Daily spend in the trend = additionalSpend x the day's share of CRED revenue (synthetic).
- ROAS colouring here still uses the OLD rule (>=2 green, >=1 amber, >0 red) unlike the other tabs.
- Trend chart (320px): same 3-series design, granularity dropdown, no watchlist/pacing/daily bars/6-month table (the 6-month query is skipped for CRED).
- Tables By Category / By Product: Category | Spend (allocated) | Revenue (Ex GST) | ROAS (allocated), `title` notes: "CRED spend is one monthly figure, spread across categories / products by their revenue share" and "Allocated spend is proportional to revenue, so every row shows the channel ROAS: not measured per product". Search boxes (Search category… / Search product…), column reorder, **no Export button**, max height 500; the By Product card clips its last row behind the sticky Total (ads_audit_cred.png).
- Source: `data.cred` (live) or `adsCachedMeta.credCache` (cache `cred.byCategory/byProduct/daily`); previous period not computed.

---------------------------------------------------------------------------
## 7. Definitions that must stay identical in any redesign
| Metric | Definition (code) |
|---|---|
| Spend | Sum of `fact_all_platform_ads_report.spend` per platform in range (`ads.totals`). Overall = all platforms + CRED manager-entered spend; D2C = Meta + Google (+ `additionalSpend`, prorated by sales share per month from `markting_spend`) |
| Revenue (card / ROAS numerator) | **Total channel net sales ex GST**, not ad-attributed: D2C = Shopify incl. International (`chMap.Shopify.excRev`); Amazon SC+VC; Flipkart/Myntra incl. late-report estimate; Overall = Shopify + Amazon + Blinkit + Zepto + Instamart + Myntra + Flipkart + CRED (`allNetRev` 12127). `ads.totals[].revenue` (ad-attributed) is loaded but never displayed (Meta's is 0 in the source) |
| ROAS | revenue / spend, labelled **"total-sales ROAS"** with `TOTAL_SALES_ROAS_INFO`: "Revenue here is the channel's total sales ex GST in the period (all orders, not only ad-attributed), divided by ad spend. Ad platforms don't report attributed revenue for every channel, so this is a blended, total-sales ROAS." D2C includes additional spend in the denominator; with a (dead) category filter it is category sales / category spend |
| CAC (D2C) | (Meta + Google + D2C additional spend) / new customers (`nCusts - repeatCusts`); no previous value, no badge; shown on D2C and (spend of that platform only) Meta/Google selections |
| CTR / CPC / CPM / Cost per order | clicks/impressions x100; spend/clicks; spend/impressions x1000; spend / orders (orders scope per tab, 2.1) |
| ▲/▼ previous period | same-length window immediately before the range (cache: inside cache window else none; live: `ads.prevTotals`); spend/CPC/CPM/CPO inverted colour |
| Breakeven ROAS | P&L Gross ex GST / CM1 per sub-category (`excRev / cm1`, Infinity when CM1 <= 0); ROAS cell red only below it |
| Unattributed spend (D2, decided) | spend with `category='all'`/`target_type='all'`, a category not in the item master, or no product -> its own "Unattributed" row in both data paths; shown as one line, excluded from category/product rows, included in the Total rows. Not spread by revenue share |
| D3 (decided) | labelled table rows so table Total = card: "CRED (not in categories)", "Flipkart / Myntra estimate (no product detail)"; known open: `api/bq.js` ~2167 adds the Flipkart estimate Inc-GST into an ex-GST figure |
| Multi-product campaigns | `api/_adsSplit.js` `withAdsSplit()`: campaigns mapped to several products (comma list in the campaign master `product_name`) are split per product - Amazon SP/SD by the row's own ASIN -> sub-category; else by that day's sales share (Shopify for Meta/Google, own channel otherwise) of the listed products; none sold that day -> last 7 days; else equal. Weights sum to 1 so totals are unchanged. Used by every by-product/by-category ads query (`adsDailyByCategorySQL`, `adsCategoryBreakdownSQL`, `scripts/generate-ads-cache.mjs`); total-only queries read the fact table directly |
| Category / sub-category names | from the campaign master mapping + item master (CLAUDE.md: never show SKU-master product names in Product Cost views; Ads shows the mapping's sub-category) |
| Late-report days | Flipkart/Myntra days after `latestRealDate` = pending: no revenue, no ROAS, "◌" mark, spend still shown |
| Watchlist thresholds | `ADS_RULES`: minSpend ₹10 K, noSalesSpend ₹10 K / ROAS < 0.5x, unattributedShare 20%, roasDropPct 20% with >= ₹50 K spend in both periods, cpcUpPct 15% (also drive NavAI alerts) |
| Mobile parity | AdsMobileView must show the same 8 values as the desktop cards (ADS_VERIFICATION.md) |

NavAI sync (CLAUDE.md rule): any change to these definitions or to `api/bq.js` ads output needs `frido-data-connector/knowledge/ENDPOINT_MAP.md`, PULSE_PLAYBOOK/PULSE_METRICS wording (+ docs mirror), connector lib copies, repo-scope.json, `docs/pulse_test_set.csv`, then a canary redeploy.

## 8. Known data caveats
- **Static cache**: `ads-data.json` is regenerated by the hourly GitHub Actions job (`precompute-inventory.yml` line 157 `generate-ads-cache.mjs`; the script header still says "every 6 hours"); 90-day rolling window; a range starting before `rollingStart` or ending after `rollingEnd` silently switches to the live `/api/bq` path (different numbers possible: unattributed and "Socks" category differ slightly, D2). Cached path has no clicks/impressions/orders per category (relevant only to the dead slicer), no previous-period for ranges whose prior window leaves the cache.
- `byAdType` is the live value always (cache version is the 90-day total and was overridden after bug A4).
- Mixed sources on one screen: cards and Platform Overview use live `chMap` (incl. CRED and estimates), tables use cached daily sales by category - hence D3 rows.
- Orders on Overall count every sales channel (EBO, offline...) so Overall cost/order is a mixed scope (BACKLOG). Overall previous revenue (`prevAllNetRev`) omits CRED whereas current includes it.
- Blinkit clicks/impressions previous-period feed is tiny vs current in earlier months (ADS_FINDINGS), so Blinkit click badges can be extreme.
- CRED spend: Postgres `markting_spend`, none for some months; local run has no DB (₹0). CRED hero values prefer live `data.cred` over the sliced cache when the live data is from another range (D5 narrower fix).
- D2C additional spend: `markting_spend` has no rows after Aug 2026 in earlier audits; 1-11 Dec locally shows ₹0.
- Ads report lag: latest ad day can be missing for some platforms (Blinkit locally has no 11 Dec row).
- Campaign master mapping: campaigns with a missing/new category or product land in "Unattributed" (33.5% of Overall spend, 40.1% of D2C locally); "all products" Meta sale campaigns are the main part. Product names come from the mapping sheet and can differ from the SKU master.
- ROAS vs P&L: identical for D2C/Amazon/Flipkart; Blinkit/Instamart differ because P&L only counts spend on sub-categories with sales (D6, answered, not built); Myntra has no P&L spend source.
- Access: per-platform `ads:<x>` keys; non-allowed tabs are drawn disabled; the hidden P&L probe is a separate data dependency (watchlist "loss" rule silently absent until `pnl_margin` lands, and for users without P&L it still runs on `data`).
- Local capture limits: real BigQuery data through the existing `/api/bq` handler for `pnl_margin` and `adsMonthly`; everything else from the static cache; live `chMap`/Orders/CAC came from the cached `adsCachedMeta` fallback (no full `/api/bq` was issued by this tab here). Per-user gating, the Refresh path and a non-admin view were not testable.

---------------------------------------------------------------------------
## 9. What the current desktop view does badly (seen in screenshots)
1. **Page title says "Overview"** on the Ads > Overall tab (identical to the real Overview page); other tabs say "D2C Ads Analytics" - inconsistent. (ads_audit_overall.png)
2. **No filters at all** on desktop although the code supports category/sub-category slicers (dead code, 0.3); no export of the page/all sections; campaign, ad-type (non-Amazon), SKU data is fetched but never shown - the page cannot answer "which campaign is burning money".
3. **KPI grid has an empty slot** (7 cards in an 8-slot grid on every non-D2C tab) and tiles carry no sparkline; hero card is the only one with a trend; D2C has 10 dense tiles.
4. **Platform Overview clips**: fixed 330px card, inner scroll hides the Zepto/Instamart/CRED rows behind the sticky Total (Zepto row is cut in half in ads_audit_overall.png); only 3 metric columns although orders/clicks/CTR exist.
5. **Trend chart wastes space**: 50px blank right margin + 330px fixed height; on D2C (full width) the plot is stretched thin; trend Spend and Revenue areas on one left axis make Spend look like a flat line vs revenue (Overall, Amazon: spend ~10-20x smaller).
6. **Truncated table headers/cells** at 1440 and 1024: "ROAS (total ..." / "ROAS (tot...", "Categ..." column header and category cells truncated in By Product, product names "Cloud Comfort Arch...", "Orthotics Posture C..." (title attribute only); at 1024 "Revenue (Ex ...", "C...", "Or...", "Fo..." (ads_audit_d2c_1024.png).
7. **Two 460px inner-scroll tables** side by side: each scrolls internally inside a scrolling page (nested scroll), Total row overlaps the last data row (D2C, CRED, Flipkart screenshots show a half-hidden last row).
8. **Last 6 months table overflows at 1024**: the Dec* column (the current month) is cut off at 1024 (D2C 1024 capture shows Jul..Nov only). The card also leaves a large empty area under the table on Overall because the right column (pacing + share) is taller.
9. **Heat table**: shades only, no numbers; the lightest rows (Blinkit/Zepto/Instamart) are almost indistinguishable; bar-chart legend shades for Flipkart..Instamart are 5 near-identical light greys so channels cannot be told apart; D2C dominates so small channels are invisible (ads_audit_overall.png).
10. **Hidden affordances**: tiles are clickable filters but look static; ROAS definition is a dotted-underline native `title` (no click on touch), table drag-to-reorder columns has no visible handle; "Rules for X" popover shows developer text ("Set in src/config/metricTargets.js"); watchlist "CPC up" tile reads "▼4%" under an "up" title.
11. **Duplicate/overlapping information**: Total Spend / ROAS / revenue repeated in hero, Platform Overview total, table totals, pacing, 6-month Dec column; the unattributed figure appears in the watchlist tile AND as a banner line; the daily chart, heat table and trend all show daily spend.
12. **Density / vertical length**: ~2,450 px tall at 1440 on Overall, 5 stacked full-width bands; the primary question ("is spend working?") needs scrolling past watchlist and daily charts to reach category/product tables.
13. **CRED tab is visually and functionally a different page**: old green/amber/red ROAS chips, no badges, no watchlist/daily/6-month, no export, ROAS blank when spend is 0.
14. **Table chip colours**: ROAS red chips only on some rows (below breakeven/1x) - the rest plain bold, so ROAS scanning has no scale; there is no breakeven shown on channels without P&L.
15. **Tooltip overlaps the hovered bar** and covers neighbouring bars (ads_audit_overall_daily_bar_hover.png).

## 10. Screenshot index (C:\wt-revamp-baseline\desktop\)
Full-page 1440: ads_audit_overall, _d2c, _amazon, _blinkit, _zepto, _instamart, _flipkart, _myntra, _cred. 1024: ads_audit_overall_1024, ads_audit_d2c_1024. States (viewport-height 1440x900 unless noted): _overall_trend_granularity_open, _overall_trend_weekly_viewport, _overall_trend_hover, _overall_watchlist_rules_open, _overall_watchlist_info_open (info popover did not open in the capture; use 2.4 text), _overall_watchlist_flag_filter_viewport (ROAS-down tile), _d2c_watchlist_loss_filter_viewport, _overall_daily_revenue_viewport, _overall_daily_roas_viewport, _overall_daily_bar_hover, _overall_sixmonths_roas_viewport, _overall_share_showall_viewport, _overall_tables_search_sort_viewport, _overall_datepicker_open. `ads_audit_probe.png` is a first-load probe. All captured with new layout OFF.

## 11. Open questions for the owner
1. Restore the Category / Sub-category slicers (code exists, no UI), and should they also filter the 6-month / daily sections?
2. Should a campaign-level table (top campaigns by spend/ROAS, already in the API: `ads.campaigns`, 100 rows) and an ad-type table for all platforms (not only Amazon SP/SB/SD) be on the redesign, or stay out?
3. Page title for Ads > Overall: "Ads Analytics"? (currently "Overview").
4. Total-sales ROAS: keep as the single ROAS everywhere, or add ad-attributed ROAS where the platform reports it (Amazon, Flipkart, Google)?
5. D3 rows ("CRED (not in categories)", "Flipkart / Myntra estimate") - keep as table rows or move out of the tables into a footnote?
6. The 7th KPI slot: keep 7 tiles + an extra (e.g. Orders vs CAC, Cost per click), or drop CPM?
7. Overall Orders / Cost per order mixes all channels (incl. EBO/offline): switch to ad-channel orders only?
8. Should pacing get a budget (needs a source), and should it appear on every tab or only the current-month range?
9. CRED: bring it to the same layout (watchlist, daily, 6-month) even though its spend is a monthly manual figure allocated by revenue share, or keep it a reduced view?
10. Watchlist: keep 4-5 rule tiles on desktop, or a ranked list of flagged products with the rule chips (as the mobile view does)? Remove the developer text from "Rules for ..."?
11. Which platforms should have per-day Amazon ad-type split (does not exist in data today)?
12. Keep column drag-to-reorder on the three tables, or fix columns?
