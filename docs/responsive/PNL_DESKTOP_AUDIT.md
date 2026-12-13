# Desktop P&L audit (worktree C:\wt-revamp, branch revamp/desktop)

Scope: the P&L sidebar item, with its two pages (`src/pnl/pnlPages.js`): **Channel-wise P&L** (13 channel tabs, sub-toggles, 4 planning tools) and **Product Cost Analysis** (4 source tabs). "Desktop" = >= 1024 px (below that `PnLChannelTab` returns `PnLMobileView`, Product Cost returns `pcPhone`). Old layout (new-layout switch OFF), 1440 px wide, local admin (`?as=admin`), range 1-11 Dec 2026, clock faked to 12 Dec 2026.
Screenshots: `C:\wt-revamp-baseline\desktop\pnl_audit_<name>.png` (38 files, named in the sections below).
Paths: `PP` = `src/pnl/PnLPage.jsx`, `CT` = `src/pnl/PnLChannelTab.jsx`, `FT` = `src/pnl/PnLFinancialTable.jsx`, `FR` = `src/pnl/financialRows.js`, `PU` = `src/pnl/pnlUtils.js`, `PC` = `src/pnl/ProductCostPage.jsx`, `PD` = `src/pnl/pcDesk.jsx`, `PS` = `src/pnl/pcSummary.js`, `PDF` = `src/pnl/pcDefs.jsx`. `App.jsx` = `src/App.jsx`.
Abbreviations: KPI card = `KPICard` (`plain`); badge = the ▲/▼ % chip vs the previous equal-length period; "NA" = the literal text "Not available"; "est." = ASP-based COGS estimate; FV = Financial View table; CM1 = GM - SnD; CM2 = CM1 - marketing spend.

## 0. DATA-LOAD CAVEATS FOR THIS AUDIT (read first)

| What | Status in this audit |
|---|---|
| Channel-wise P&L revenue / returns / units / ad spend / SnD | **Real data.** `/pnl-data.json` (static, 25 MB, `mtdStart 2026-12-01`, `mtdEnd 2026-12-11`) is served by vite; previous-period (20-30 Nov) came from the local read-only `/api/bq` wrapper (phases `fast`, `pnl_detail`). |
| **COGS (`/api/cogs-monthly`, Supabase `product_cogs_monthly`)** | **Could not load** (needs Supabase credentials; not available by rule). The page retries once, then falls back exactly as in production when that call fails: every SKU uses the **ASP-based estimate** (40% of ASP if ASP < Rs 5,000, 50% if >= 5,000, `PU:estimateCogsPerUnit`). So COGS %, GM, CM1, CM2, the margin watchlist, matrix and Biggest fixes in the screenshots are **estimates, not real COGS** (tell-tale: D2C COGS 42.0 / 47.2 / 59.0% repeated down the table). Layout is faithful; the margin numbers are not. |
| Product Cost Analysis (`/api/product-cost`: Supabase ledgers + BigQuery) | **Could not load.** Screenshots show only the page chrome + the real error state (`pnl_audit_productcost_overall/domestic/import.png`, `..._inhouse.png` shows the real "not available yet" card). Everything else in section B is described **from code**. |
| Previous-period badges | Loaded OK (Net / Returns / COGS etc. badges render). |

## A. CHANNEL-WISE P&L

### A0. Page shell
| Item | Where | Behaviour |
|---|---|---|
| Mount | `App.jsx:21980` | `page==='pnl' && pnlActiveTab!=='product-cost' && data && hasPnlAccess` -> `<PnLPage data filters activeTab ... loadPeriod={loadPnlPeriod}>`. Data = the same `/api/bq` payload as Sales; P&L users read static `pnl-data.json` (current range) and `pnl-data-lastmonth.json` (Last Month) instead of `sales-data*.json` (`App.jsx:21056`). |
| URL | `App.jsx:20862` | `/pnl/<tab>`; `/pnl/product-cost/<overall|domestic|import|inhouse>`. Default tab = first allowed in `all,shopify,ebo,amazon,flipkart,blinkit,cred,firstcry,instamart,zepto,myntra,international,offline` (`App.jsx:20915`). A user with no channel key but a Product Cost key lands on Product Cost. |
| Top bar | `App.jsx` Topnav (~5310) | Title "P&L Analytics", "● live", Feedback, bell, **global `DateRangePicker`** (`App.jsx:3768`) + Refresh. Same picker as Sales: presets Today, Yesterday, Last 7 Days, Last 15 Days, MTD, Last Month, Last Quarter, YTD, Last FY, Custom Range; two-month calendar, Cancel / Apply (`pnl_audit_state_datepicker.png`). |
| Sidebar | `App.jsx:3576-3622` | 72 px rail. Hover on "P&L" opens a flyout "Channel-wise P&L / Product Cost Analysis" (only if the user has both; one page = no flyout) (`pnl_audit_state_sidebar_flyout.png`). Click on the icon opens Channel-wise. |
| Channel tab bar | `PP:2182-2193` `.sales-tabs` | 13 tabs: Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International, Offline Sales (logos from `/logo-*.png`; CRED logo CSS-inverted). Non-allowed tab (`allowedTabs` lacks `pnl:<id>`) stays visible at opacity .35, click ignored. Switching tab closes any open tool. |
| Sub-toggle bar `.fbar` | `PP:2194-2281` | Hidden while a tool is open, except on D2C. Content per tab in A1. Tabs with no sub-toggle show a static green pill with the tab name. |
| In-progress strip | `CT:522` | `PNL_IN_PROGRESS` (`PP:64`): **Overall** and **International** show an amber "In progress" pill + text ("COGS, margins and marketing aren't complete for every channel yet, so they show -. Revenue, returns and units are final." / "COGS for International products isn't reliable yet..."). COGS onward then read "Not available". |
| Detail gate | `PP:2288` | Until the `pnl_detail` phase lands: `<DetailGate label="Loading P&L detail (costs, SnD, margins)">` (420 px skeleton) instead of the channel content; tabs stay usable. |
| Scroll | `.page-scroll` | The whole page scrolls; FV has its own inner scroll (max 560 px). |

### A1. Per-tab toggles and tools (left / right of `.fbar`)
| Tab | Left toggle | Right buttons | Notes |
|---|---|---|---|
| Overall, EBO, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International | none (static pill) | none | |
| D2C (`shopify`) | Overall / MyFrido / Mobility (`d2cSubCh` `all|MyFrido|Mobility`; screenshots `channel_d2c_myfrido`, `channel_d2c_mobility`) | **Price Simulator**, **Breakeven ROAS** (`.tool-btn`, toggle, `aria-pressed`) | International sub-channels excluded (own tab). Mobility net revenue uses a manager-defined whitelist override (`mobilityNetBySubCat`). |
| Amazon | Overall (SC + VC) / Seller Central / Vendor Central (`amzChannelView` `all|sc|vc`; `channel_amazon_sc`, `channel_amazon_vc`) | none | SC/VC show only through CM1 (no Mktg/ROAS/CM2: `showMarketing` only on Overall) and no CM2% line in the trend. VC: no return accent. SC/VC hero sub-line "x% of total". |
| Offline Sales | Overall / B2B / Stockist / MT GT / Miscellaneous (`channel_offline_b2b|stockist|mtgt|misc`) | **B2B Costing Calculator**, **PO Approval Checker** | Credit notes replace returns (Credit-notes step in waterfall); GM and CM1 carry an ⓘ ("Credit notes allocated by revenue share within sub-tab and sub-category; Rs x had no sub-category and is spread across the sub-tab"). |

A tool replaces the whole channel content. To leave it you click the tool button again, a channel tab, or a sub-toggle. **On Offline the `.fbar` is hidden while a tool is open (`PP:2194`), so you cannot switch from B2B Costing to PO Approval without first leaving the tool** (D2C keeps its bar).

### A2. Channel view, top to bottom (screenshots `channel_overall`, `channel_d2c`, `channel_ebo`, `channel_amazon`, `channel_flipkart`, `channel_blinkit`, `channel_cred`, `channel_firstcry`, `channel_instamart`, `channel_zepto`, `channel_myntra`, `channel_international`, `channel_offline`)
Component `PnLChannelTab` (`CT:374`). Order: In-progress strip, KPI block, Trend + Waterfall row, Margin watchlist, Margin matrix + Biggest fixes row, Financial View, (EBO only) Store-wise P&L.

#### A2.1 KPI block (`CT:535-565`)
Grid `1.2fr 5fr`: hero card + KPI grid (2 rows x ceil(n/2) columns, n = 7, 8 or 9).
| Card | Value | Sub-line | Badge (vs previous equal-length period) |
|---|---|---|---|
| **Gross Revenue Inc GST** (hero, 32 px, gold wash, 30 px sparkline) | gross | "N units" + " - note" (sub-channel) or "N units - x% of total" (Amazon SC/VC) | payload's own prev gross (always real) |
| (non-Amazon-no-marketing tabs only) ASP | gross / units | "ASP Inc GST" | none |
| Net Revenue | net | "x% of gross"; "= Gross ex GST (returns not captured)" for Blinkit/Instamart/Zepto; "incl. Rs x estimated (N days, no product detail)" for Flipkart/Myntra | `prevSummary.net` |
| Returns | returnRev | "x% of Gross" (red accent if > 15%, off on Amazon VC); NA + "Not captured for this channel" for Blinkit/Instamart/Zepto | `prevSummary.returnRev` (inverted: down = green) |
| COGS | `kpiSummary.cogs` | "x% of Net Rev" ("of actual net" when estimated days) | inverted |
| Gross Margin (ⓘ on Offline) | gm | "GM% x" | normal |
| SnD Cost | snd | "x% of Net Rev" | inverted |
| CM1 (ⓘ on Offline) | cm1 | "CM1% x"; negative = dark red | normal |
| Mktg Spend (EBO: "Mktg (allocated 1.5% of Net)") | spend | "x% of Net Rev" or "No ad spend source" | inverted |
| ROAS (hidden on EBO) | grossExcGST / spend | "Gross Rev (Ex GST) / Spend"; green >= 2, amber >= 1, red < 1 | normal |
| CM2 | cm2 | "CM2% x" | normal |
- Marketing trio shown only when `showMarketing` (all tabs except Amazon SC/VC, International, Offline).
- Badge states: real %; grey "-" with title "Loading the previous period..." / "Previous period couldn't be loaded" / "No previous-period value to compare". The badge is all-or-none per card; previous-period summary is cached in `sessionStorage` (`pnl.prev2.*`).
- Value "Not available" = no number can be shown (no source, tab In progress, or missing input); "-" is only for badges.
- Overall/International show NA from COGS onward; CRED, Firstcry, Myntra have COGS/GM but SnD/CM1/Mktg/ROAS/CM2 = NA ("No ad spend source").

#### A2.2 Trend card (`CT:199`, left, flex 2 1 480 px, 300 px high)
- Title "<Channel> [- sub] - Revenue Trend". Controls: **Metrics (n)** checklist dropdown (Select All + 9 metrics: Gross Revenue, Net Revenue, Units, Returns %, COGS %, GM %, SnD %, CM1 %, CM2 %; default Gross, Net, Units, SnD%, GM%, CM1%, CM2% filtered by availability; `pnl_audit_state_trend_metrics.png`) and a **grouping select** Daily / Weekly / Monthly / Quarterly (defaults to Daily always).
- % metrics exist only where `dailyPnL` exists (Amazon today); other tabs have only Gross / Net / Units. CM2% only with marketing; Units removed on D2C and Amazon (`hideTrendUnits`).
- Rev lines on the left axis, Units on a right axis, % on a hidden-ish right axis. Daily rows with several lines per date (Flipkart FBF/non-FBF, Amazon FBA/MFN, Offline sub-channel) are summed per date. % metrics are simply averaged when grouped weekly/monthly (not net-weighted).
- Custom tooltip (date, per-series values).
- **Offline: the Units line goes negative (axis -1,300) on days with credit notes** (see `pnl_audit_state_sidebar_flyout.png`).

#### A2.3 Contribution Waterfall (`CT:142`, right, flex 1 1 260 px)
Horizontal bars scaled to Gross: Gross Revenue; (Offline) Credit notes (= returns, % of gross); Net Revenue; (Flipkart/Myntra with estimated days) "Net Revenue, actual (product detail)"; Gross Margin; CM1; CM2 (marketing tabs). Printed % is **of Net** (Net = 100%, Gross is not printed, bars still sized to Gross). % values are the KPI cards' own GM%/CM1%/CM2% so card and waterfall cannot disagree. A step with null value is dropped, not drawn as zero. Offline GM and CM1 steps carry the credit-notes ⓘ. Overall/International show just Gross + Net (`channel_overall.png`).

#### A2.4 Margin watchlist (`responsive/WatchlistCard.jsx`, engine `responsive/useMarginRules.js`; hidden on In-progress tabs and phones)
- Header: "N products need action (2+ rules or loss) - M checked" (clickable list) and **"Rules for <channel> v"** popover listing the bars (`pnl_audit_state_watchlist_rules.png`).
- Rule tiles (only rules whose inputs exist on the tab are returned): Loss after ads (CM2 < 0; ⓘ), Below healthy ROAS (0 <= CM2% < target; ⓘ), CM1 < x%, Returns > x%, COGS > x%, GM < x%, ASP down > x% (needs previous period), Returns up > x pts (needs previous period). Each tile: count, "-Rs impact - Rs rev"; "All clear for this period" at 0. Click a tile = filters the FV to those products ("Flag: <rule> - N x" chip) (`pnl_audit_state_d2c_flag_filter.png`).
- Bars (`config/metricTargets.js` `PNL_RULE_BARS`, Suraj 27 Oct): D2C cm1 30 / cogs 50 / ret 25 / cm2 target 15 / ASP drop 10 / ret-up 3 (no GM rule); marketplace (Amazon, Flipkart, Myntra) cm1 20 / cogs 45 / gm 40 / ret 15 / cm2 10; quick commerce (Blinkit, Instamart, Zepto) cm1 18 / cogs 45 / gm 35 / ret 5 / cm2 8 / ret-up 2; small market (CRED, Firstcry) cm1 20 / cogs 45 / gm 40 / ret 10 / cm2 10; store (EBO, Offline) cm1 30 / cogs 50 / gm 40 / ret 10 / no cm2. Overrides: Flipkart COGS 55, Amazon returns 20, Offline COGS 60.
- Materiality: a product is checked only if >= 2% of the tab's gross or >= 100 units (`PNL_MATERIALITY`). "Others" (`PNL_WATCHLIST_EXCLUDE`) is never flagged (ⓘ in the table: "Not a product: sales with no sub-category, plus ad spend not mapped to a product...").
- Rules are off on In-progress tabs.

#### A2.5 Margin matrix + Biggest fixes (`CT:578`, only if the CM1 rule is live)
- Margin matrix card: scatter of material products, x = gross revenue (square-root scale), y = CM1 %, dashed bar at the CM1 rule, dotted median line; quadrant labels GROW / STARS / REVIEW / FIX; dot colours green/red; click a dot = scrolls the FV to that product and highlights the row (gold outline).
- Biggest fixes card: products below the CM1 bar, largest Rs shortfall first: name, "CM1 x - GM x - SnD x - COGS x", -Rs, **Simulate ↗** (D2C opens Price Simulator on that product; Offline opens B2B Costing; other tabs: no button).

#### A2.6 Financial View table (`FT`, `FR`)
Title "Financial View - <Channel> [- sub]" (+ ⓘ on Offline). Header actions: search box "Search category / product..." (matches category, product or any SKU), **Reset columns** (only when the order is not default), **Export** (CSV), flag-filter chip.
- Grain Category > Product (SubCategory) rows, click row = expand SKU rows (`state_d2c_row_expanded.png`); SKU rows have a `└ sku` mono label and a subset of cells (SKU Spend/ROAS "-", CM2 "-" pending).
- Columns, in default order (`COL_ORDER`): Product (sticky, ellipsis, `title` = full name), Category, Units, ASP, Gross (inc GST), Ex GST, Net, Ret (% of gross; red when the product breaks a returns rule), COGS %, GM %, SnD %, CM1 %, Spend % (EBO: "Mktg", allocated), ROAS (hidden on EBO), **BE ROAS** ("ROAS at which CM2 is zero"; only with real ad spend), CM2 %, **Flags** (chips for broken rules, max 1 shown). Short headers have the full name in a `title` tooltip only. Drag a header to reorder (saved per tab in `localStorage` `pnl-financial-table-cols:v2:<title>`); sortable (default Gross desc); sticky header and sticky bold **Total** row; zebra rows; hover glow. A row hover shows a **↗** (Simulate) button. Max height 560 px inner scroll, `minWidth 1100`.
- "-" tooltips: "No cost entry for this SKU/product yet" / "Pending data".
- Total row: sums of visible (filtered/searched) rows; marketing total for D2C Overall includes ad spend whose sub-category did not match a sales row (`includeUnmatched`) so it ties to the Ads tab.
- CSV (title-based filename) columns: Category, Product, Gross inc/ex GST, Units, Net Units, ASP, per-component Cancel/RTO/CIR/Exch Rev and %, Total Returns Rev/%, Net Revenue, COGS, COGS %, Gross Margin, GM %, SnD Cost, SnD %, CM1, CM1 %, Marketing Spend, Spend %, RoAS, Net RoAS, CM2, CM2 % (only where the tab has them). Excel/other exports: none.
- **Defect seen (reproduced at 1440, D2C):** the BE ROAS and Flags columns do not appear on first load; headers are 15 (`Product|Category|Units|...|CM1|Spend|ROAS|CM2`). The "Reset columns" button is already showing (order != default) and clicking it adds `BE ROAS` and `Flags` (17 headers). Cause (code): `useReorderableColumns` (`components.jsx:627`) fixes the order at mount; the margin columns are added after mount, so they are absent from `orderedColumns`. Same on EBO and Offline. A redesign must not rely on this order state.

#### A2.7 EBO only: Store-wise P&L (`src/pnl/StorePnLTable.jsx`, `channel_ebo.png`)
Card under the FV: "Store-wise P&L - EBO" + caption "EBITDA is partial (rent + utilities only)... Employee cost, CAM, software and volumetric rent: not available yet." + Export (CSV `store_pnl_ebo.csv`). 20 columns: Store, Gross (Inc GST), Units, Net Rev, COGS, GM %, SnD %, CM1 %, Mktg % (allocated), CM2, CM2 %, Rent (pro-rated), Utilities (pro-rated), Employee Cost, CAM, Software, Volumetric Rent, Fixed Costs, EBITDA (partial), EBITDA % (partial). `table-layout: fixed`, `minWidth 2280`, max height 560, sortable, sticky total row. "Unmapped / Other" (italic) and "Ignored (UTSAV)" rows: revenue and margins only, fixed costs "-". Missing fixed cost line = grey "Not available" (was Rs 0). Fixed costs come from Supabase via `api/_store_pnl.js`.

### A3. Planning tools (all D2C / Offline only; Rs inputs are in the app's palette `C`)
| Tool | Where | What it contains (screenshot) |
|---|---|---|
| **Price Simulator** (`PriceSimulator.jsx`, `tool_price_simulator*.png`) | D2C | Pick by Product / Product Variant + search; baseline strip (Gross Revenue, Units Sold, DRR, ASP, Net Revenue, COGS/Unit, GM%, CM1%, CM2%); Promo levers card: Listing Price, Discount %, Volume Change, Target ROAS (Gross ex GST / spend), Return Rate (delta from the product's mature return rate), reset button; Current vs New selling price; Breakeven Discount box (can say "Already unprofitable ... a x% price INCREASE would be needed"); Planned CM2 headline with LOSS tag; Contribution waterfall Current (mature-normalised) vs Planned bars with "loss zone left of the line"; four GM% / S&D% / CM1% / CM2% before -> after tiles. Content is capped ~1220 px wide, left aligned (blank right 220 px at 1440). Opened from "Simulate ↗" (preselects the product). |
| **Breakeven ROAS** (`BreakevenRoasCalculator.jsx`, `tool_breakeven_roas.png`) | D2C | "Check an already-launched product" seed; Product name, Listing Price, Launch Discount, COGS/Unit, Weight, GST rate, Cancellation / RTO / CIR / Exchange %; derived Selling Price (inc GST), Net Revenue (ex GST, after returns), GM, CM1 with COGS% / GM% / S&D% / CM1%; **Breakeven ROAS** headline (+ CM2 @ target ROAS); Saved Scenarios list with BE ROAS and remove (store `pnlToolStore.js` / `ScenarioHistory.jsx`). |
| **B2B Costing Calculator** (`B2BCostingCalculator.jsx`, `tool_b2b_costing.png`) | Offline | "Calculation" mode (solve for price or profit), Assumptions (COGS/Unit, Vol. Weight, Listing Price MRP, GST, EBITDA Target, Selling Price ex-GST as named by buyer, Qty, rate lines Inbound Logistics, Forward Logistics, Selling Incentives, Travelling & Events, Employee Cost, Office Overheads, PG / Finance Cost each toggleable Rs/unit vs % of price); results COGS, Inbound, Forward, Total Cost (CM1 basis), Gross Margin %, EBITDA/Unit, Discount on Listing, Selling Price (ex-GST). |
| **PO Approval Checker** (`POApprovalChecker.jsx`, `tool_po_approval.png`) | Offline | Customer/party; per-line Qty, Selling Price, COGS/Unit, Weight Slab; Freight, Truck Cost (one-time), Software Cost, Selling Incentive, Asset Cost (one-time), Minimum Acceptable Profit %; result Total Sale / COGS / Logistics & Fulfilment / Software / Incentive / Asset / Profit, Profit %, Profit/Unit, Total Cost, Total Units; approve/reject verdict against the minimum profit; bulk upload ("Bulk upload stays on laptop"). Uses offline CM1 per product. |
All four read `/snd-rates.json` (courier rate card), the D2C/Offline product lists built in `PP`, and the same Net-revenue/COGS helpers; they write nothing to a database (only in-memory / local scenario store).

### A4. API / data behind Channel-wise P&L
| Source | What | Used for |
|---|---|---|
| `/pnl-data.json`, `/pnl-data-lastmonth.json` (static, `public/`, regenerated by the hourly bot) | Full `/api/bq` payload for MTD / Last Month (`phase 'full'`, `App.jsx:21118`) | Everything when the range is MTD / Last Month |
| `POST /api/bq {start,end,phase:'fast'}` then `phase 'pnl_detail'` (`api/bq.js`, `api/_bqPhases.js`, `api/_pnlAgg.js`) | Any other range; `fast` = KPIs, daily trends, per-channel totals, prev-period totals; `pnl_detail` = SKU cost rows, SnD rows, `pnlSalesRows`, `<channel>.pnlAgg` / `pnlTrend` reductions | Cost, SnD, margins, FV. Previous period = same call with `prevRange(start,end)` (hidden summary-only `PnLPage`, cached). Gate: `pnl-channel` permission (`api/_permissionMap.js`). |
| `POST /api/cogs-monthly {startMonth,endMonth}` (`api/cogs-monthly.js`, Supabase `product_cogs_monthly`) | per (sku, month) COGS | COGS everywhere; blended across the months a range touches by days-in-range share; fallbacks: sub-category average of real COGS for that month, then 40% / 50% of ASP |
| `/snd-rates.json`, `/flipkart-snd-ratecard.json` | weight-slab logistics rate card, Flipkart flat all-in % | D2C / EBO SnD estimates; Flipkart SnD |
| Fields read from the payload | `data.shopify.{skuCostRows, skuWeightGm, returnRateMature, resolvedDailySKU, prepaidAspBySku, listingPriceBySku, mobilityNetBySubCat, totals}`, `data.ebo.{skuCostRows, storeSkuCostRows, storeRows}`, `data.offline.skuRows`, `data.amzSC.{subCatChannel, sndBySku}`, `data.amzVCMatrix.{subCatData, sndBySku}`, `data.flipkart.{subCategories, sndBySku, estimatedDays}`, `data.myntra.estimatedDays`, `data.{blinkit,instamart,zepto}.sndBySku`, `data.pnlAdSpendMap`, `data.ads.{categoryBreakdown, adsDailyByCategory}`, `data.subChannelMap` | |

### A5. Definitions that MUST stay identical in any redesign
1. **Net Revenue** (`PU:netRevenueOf`): `gstRatio = (gross - excRev)/gross`; `net = (gross - totalReturnRev) * (1 - gstRatio) * netScale`, `totalReturnRev = cancelRev + rtoRev + cirRev + returnRev`. Per the confirmed rule (memory 2026-08-19) Net deducts full cancellation incl. COD, while the Overall Return % elsewhere uses prepaid-only cancel. The note in `PP:2053-2060` says P&L Returns on D2C excludes COD cancellations (`codCancelRev`) - **check which of the two applies on screen before reusing the label "Returns"** (open question Q3). Mobility sub-categories use the whitelist net (distributed to SKUs by their standard-net share). `netScale` ties P&L Net to the Sales tab's authoritative Net (rolling-30-day resolved engine, `resolvedNetScale`).
2. **netUnits** = units - returnUnits (or - returnedUnits) - COGS prices only units that stayed sold.
3. **COGS** = per-unit blended COGS (by days per month) x netUnits; COGS % = COGS / covered net (not full net). GM = covered net - COGS. **SnD** (D2C/EBO): resolved-rate model: RTO leg = units x rto% x (forward + rto); CIR = units x cir% x (forward + reverse); exchange = units x exch% x (forward + reverse + forward); delivered = units x (1 - sum) x forward; fulfilment = units x rate.fulfilment; payment gateway = gross x 1.1%; software fee = Rs 15/unit; stock movement Rs 4/kg; priced per weight-slab bucket and divided by units per order; outcome %s renormalised so they never exceed 100%. Flipkart: flat all-in % rate card on resolved net. Amazon SC: real settlement data. Myntra, CRED, Firstcry, Amazon VC, Blinkit/Instamart/Zepto, Offline: see FV code comment (`FT:25-39`) - several have no per-SKU SnD (CM1 = NA).
4. **CM1** = GM - SnD, per row only where both are known, then summed; **CM2** = CM1 - marketing spend (spend keyed by sub-category, summed once per unique sub-category); **ROAS** = Gross ex GST / spend (equals the Ads tab's ROAS); EBO marketing = 1.5% of Net (allocated, no ROAS); CM% denominators = covered net (not r.net); rows under Rs 100 net show no ratio (`MIN_REV_FOR_RATIOS`).
5. KPI cards, waterfall, trend % lines, FV Total row, watchlist and mobile list all read the **same** `buildFinancialRows` / `kpiSummary` numbers; they must keep agreeing.
6. Offline: credit notes allocated by revenue share (sub-tab, sub-category); unallocated remainder spread across the sub-tab.
7. Badge direction: Returns, COGS, SnD, Mktg Spend are inverted (down = green). Previous period = equal-length range ending the day before `start` (`usePrevPeriod.prevRange`).
8. ROAS colour thresholds 2 / 1; Returns red accent > 15%; all watchlist bars in section A2.4.

### A6. Known data caveats (show them in any redesign)
- **Estimated days** (Flipkart 12 days, Myntra 1 day in this range): revenue is included in Net but has no product detail; margins are measured on "actual net"; label "x% of actual net" + the "Net Revenue, actual" waterfall step.
- **Immature returns**: recent days use rolling 30-day mature return rates (resolved engine); returns and Net for the latest days move as statuses post. Price Simulator "Current" is "mature-normalised" (can differ slightly from FV).
- Blinkit / Instamart / Zepto: **returns not captured** (Net = Gross ex GST).
- CRED / Firstcry / Myntra: no ad-spend source; SnD missing for Myntra/CRED/Firstcry.
- EBO: marketing is an allocation, store fixed costs partial, EBITDA partial, rent/utilities pro-rated.
- Overall and International: In-progress (COGS NA). Overall cost side is incomplete by design.
- COGS: estimates replace real COGS when `/api/cogs-monthly` fails (silent; no banner) - **there is no visible indicator today that COGS is estimated**.
- Ad spend is attributed at sub-category grain (watchlist note AD_GRAIN).
- Static `pnl-data.json` is hourly; Refresh in the top bar forces a reload.
- Access: per-channel key `pnl:<id>`; the sub-toggles (D2C sub-channels, Amazon SC/VC, Offline subs) and the 4 tools are not separately gated. Product Cost has its own keys (section B).

### A7. What the current desktop view does badly (seen in the screenshots)
1. **Very long single column** (D2C page 2,054 px at 1440 x 900 viewport; EBO ~2,700): KPI -> trend/waterfall -> watchlist -> matrix/fixes -> table, with the key table below the fold and its own 560 px inner scroll nested inside the page scroll (double scroll).
2. **Dead / duplicated top area**: a pill repeating the tab name on tabs with no sub-toggle; the tab strip is 13 items wide and touches the right edge ("Offline Sales" is clipped against the viewport edge at 1440).
3. **KPI grid shape varies** by tab (7, 8 or 9 cards; last row left-aligned with an empty slot; International/Offline add an ASP card and drop marketing) so the same position means different metrics between tabs.
4. **Waterfall card is nearly empty** on Overall/International (2 bars in a 300 px card) and printed % are of Net while the top bar is Gross (Gross shows no %).
5. **Margin watchlist tiles**: 4-wide grid with an orphan second row; useful ⓘ and "Rules for" are tiny; tile impact line is dense.
6. **Financial View**: 17 numeric columns at 11 px mono, short headers (Ret, GM, SnD) explained only by hover `title`; BE ROAS and Flags columns missing on load (defect above); long product names ellipsised ("Cloud Comfort Arch Support Slip..."); column drag handle is invisible (drag-to-reorder has no affordance); the Total row and rows with "-" give no reason why a cost is missing except a hover.
7. **Store-wise P&L (EBO)** 20 columns at `minWidth 2280` forces horizontal scroll inside a 1,300 px card; header labels ellipsised ("Gross (Inc...", "Mktg % (a...", "Rent (pro-..."); store names are the only sticky/identity column but sticky is off on desktop (`stickyFirst` false).
8. **Tools are hidden**: two small buttons in the sub-toggle bar on the far right; on Offline the bar vanishes while a tool is open (cannot switch tool). Tool pages are capped ~1220 px wide and left-aligned, leaving ~220 px empty at 1440.
9. **Hidden affordances**: row click-to-expand (tiny ▶), Simulate ↗ only on hover, flag-tile click to filter, matrix dot click, Metrics picker, previous-period "-" badges with reason only in a `title`.
10. **No signal for estimated COGS** or In-progress status beyond the strip on two tabs; badges show "-" silently while the previous period loads (up to ~16 s live).
11. Trend card: right axis (units / %) can be hidden or mixed; Offline Units line goes negative; legend and tooltips are the only way to read values.
12. Whole page re-lays out when the staged `pnl_detail` arrives (skeleton -> full page).

## B. PRODUCT COST ANALYSIS (`/pnl/product-cost/<overall|domestic|import|inhouse>`)
Preview page ("Preview - not used in P&L"): display only, recomputes COGS per SKU per month from purchase ledgers (domestic, import, packaging ledgers + Tally-name->SKU mapping + packaging master + BOM); the P&L keeps `product_cogs_monthly`. **Not loadable here: described from code** (`PC`, `PD`, `PS`, `PDF`, `ProductCostImport.jsx`, `ProductCostDetail.jsx`, `pcReviewDesk.jsx`, `pcParts.jsx`, `api/product-cost.js`). Screenshots only show chrome + error: `productcost_overall.png`, `_domestic`, `_import`, `_inhouse`.

### B0. Shell
| Item | Where | Behaviour |
|---|---|---|
| Top bar | `App.jsx:5310`, `PD:PcCrumb` | Breadcrumb "P&L / Product Cost Analysis", amber chip **Preview - not used in P&L** (click = ⓘ text `PREVIEW_INFO`: preview only; purchase dates shifted +1 day to undo uploader's one-day-early save; Overall blends domestic + import per SKU per month `(domestic Rs + import landed Rs) / total qty`; landed cost includes forwarder Journals; direct-expense band % applied on goods + packaging). Right: "Calculated <d Mon, HH:MM>" and **MonthRangePicker** "Apr - Nov 2026 [8 mo] v" (`responsive/MonthRangePicker`, title "Purchase months"; first month fixed `2026-04`, last = last full month). |
| Source tabs (2nd bar) `SecondBar` `PD:49` | `role=tablist` | Overall / Domestic / Import / In-house "soon"; each shows the SKU count once loaded (Overall "n SKUs"). Only sources the user may open (`pnl:product-cost:<source>`; admins all; legacy `pnl:product-cost` = all). |
| Filters (2nd bar, right) | `PD:66` | Category, Sub-category (shown "Sub-cat - n"), Vendor multi-selects (`SearchableMultiSelect`, 172 x 30), search "SKU or category", green **Download Excel** button (the SKU table's current view). Not on In-house. |
| "Filtered:" strip | `PD:80` | each pick as a removable chip, "Clear", note "Applies to the whole page - purchases not mapped to a SKU (and gap types with no SKU) can't be filtered". |
| In-house | `PC:66` | `DeskMessage`: "In-house: not available yet. Products made in-house (raw material + conversion cost) come in Phase 3." (`productcost_inhouse.png`). |
| States | `PC:88-90` | `DeskSkeleton` (6 KPI tiles, 2 cards, table placeholders; no placeholder numbers) / `DeskMessage` red error "Couldn't load Product Cost Analysis: <err>" (this is what the screenshots show). |
| Layout | `DeskFrame` | 2nd bar + scrolling body (`pc-scroll`, padding 20/24, gap 16), own palette `TK` (bg #f4f2ed, green #1f5a3d). Drawers (right) hold SKU detail, gap lists, review. |
| Phone | `PC:67` | < 1024 px uses `pcPhone.jsx` (not in scope). |

### B1. Overall and Domestic (`PC:CostView`, same page; Overall adds the import parts)
Order: KPI tiles, Review bar (reviewers only), "Where the money goes" + "Needs attention", SKU cost explorer, Cost movement + Vendor savings, Data health (admins/reviewers only).
| Section | Where | Contents |
|---|---|---|
| **6 KPI tiles** `KpiTiles` (auto-fit min 190 px; value 19-26 px; each: label, value, delta pill, sub, 7-point sparkline) | `PD:214`, `PS:useCostSummary` | Purchase spend - <end month> (Overall "Domestic + import landed", Domestic "Domestic, mapped", delta vs previous month, neutral); **COGS / unit vs <prev month>** (sales-weighted % change, "n SKUs, by sales"); **COGS % of price** (sales-weighted, 60 days; delta in pts, red if up); **SKUs costed** ("of N SKUs sold"); **Value mapped** (% of purchase Rs matched to a SKU; "not filtered" tag when filters on); **Not in COGS** (Rs of unmapped / unallocated purchases + "n gaps"; click scrolls to Data health; admins only else "-"). Partial end month: delta hidden, "Partial month" / "No purchase data yet" shown. |
| Review bar | `pcReviewDesk.jsx ReviewBar` | Reviewers only: "Review - <month>", progress, "n to review / All reviewed / n also flagged / n adjusted", "n changed since sign-off", "n exclusions fixed in Tally?", **Start review / Open review**, **Sign off <month>...** (or Re-open, admin). Message if tables not set up. |
| **Where the money goes** | `PC:122` | Seg toggle "Spend by source" / "Cost build-up". Spend by source: stacked bars per month, Rs Cr: Domestic, Import (landed, Overall only), Not in COGS (unmapped, buy-backs). Cost build-up: share of COGS per month by Product, Import duty, Freight + CHA, Packaging, Direct expense (sales-weighted). Asterisk on partial months; filters switch to SKU-mapped purchases only ("loading every month..."). Bar `title` tooltip lists parts. |
| **Needs attention** | `PD:283`, `PS:att` | up to 5 lines (+ "All n" drawer): COGS above 50% of price (n SKUs, Rs revenue 60d, top SKU); Biggest cost increase (SKU, %); Vendor savings at best rate; import shipments waiting for duty bills (Overall); import charges not linked (Overall); Top sellers without a packaging BOM; Largest gap vs P&L COGS. Each click filters the table / opens the SKU drawer / scrolls. "Nothing stands out this month." |
| **SKU cost explorer** | `PD:SkuTable` | Title + "n SKUs - n sub-categories"; note "Costed in <month> - sorted by ... - click a group to open it, a SKU for its build-up". Controls: Seg **Sub-category / SKU** (a Category view exists in code), **Expand all / Collapse all**, (Overall) source dropdown All sources / Dom / Imp / Dom, Imp / Carried, **month dropdown** (the table's month), **Columns v** chooser (saved per source `pc.cols5.<source>`). Quick-filter chips with counts: All, COGS > 50%, Rising > 10%, Falling > 10%, No BOM, Carried forward, Provisional (import), Big gap vs P&L (> 25%). Header (sortable, default Sales 60d desc), sticky totals row ("Total - n SKUs shown", qty, value, units, sales, gross profit), group rows (red "n > 50%" pill, "n SKUs - category") and SKU rows (code + "sub - cat - flags: carried from <mon> / check mapping / provisional"). Default columns: SKU, (Source), Qty bought, Value bought, Cost split bar (>= 1680 px only), COGS / unit, ASP (with "60d" chip when < 10 units in 30 d), vs <prev month>, COGS % price, P&L COGS (>= 1680), Units sold (60 d), Sales 60d, Gross profit, Gap vs P&L (>= 1680). Hidden-by-default: Product rate, Landed extras, Domestic qty, Import qty, Packaging Rs, Band %, Direct exp Rs, COGS <prev month>, Main vendor (Import: Landed / unit, Goods rate, Duty / unit, Freight + CHA). Progressive rendering on scroll, max height 560 px (inner scroll), min width computed from columns. Footer legend (cost split colours, source, ASP basis, "group figures weighted by units sold") + **All months (Excel)** (one row per SKU-month). |
| **SKU drawer** | `ProductCostDetail.jsx SkuDetail` | Right drawer on SKU click: COGS build-up stacked bar (Product, Duty, Freight + CHA, Packaging, Direct exp x% band) + basis / packaging basis / band; margin line; Import shipments (+ linked vouchers, flags over 60% etc.) and/or Domestic / Purchase lines; Packaging BOM (basis ledger / carried / master fallback); 6-month COGS trend bar chart; reviewers: exclude a purchase line, override a product or packaging rate, approve (`pcReviewParts.jsx`). |
| **Cost movement** | `PD:MovementList` | "<Month> vs <prev month> - COGS per unit, weighted by units sold"; Seg Sub-category / SKU, Seg Increases / Decreases; rows with `prev -> now`, cause chip, +/-% (red up, green down); "Show all n" drawer; "Not compared: <month> is a partial month". |
| **Vendor savings** | `PD:VendorSavings` | headline Rs saved at best rate, "n SKUs bought from 2+ vendors in n sub-categories"; Seg Sub-category / SKU; rows with best vendor, rate range; **Show all** drawer and **Vendor spend** drawer (vendor list with spend, source, SKUs, last purchase; single-vendor SKUs). |
| **Data health** | `PD:DataHealth` | "Data health - Rs x of purchases not in COGS"; up to 8 gap cards (7 + "n more"), sorted by Rs: title, big Rs/count, scope, "Fix in <Accounts / Tally / Packaging master...>". Click opens a drawer list (`GAP_COLS` columns, per-gap Excel). Gap types: unmapped domestic / packaging / import Tally names, SKUs sold with no cost, No BOM, packaging without cost, packaging not in master, names mapped to 2 SKUs, rate outliers, stockist excluded, debit-note re-bookings, sample import shipments, unallocated charges, flagged / partial links, zero-duty SKUs, import shipments pending, booking checks (product booked as packaging and vice versa, odd packaging rate, mixed items, high packaging share, master-only). Hidden for non-admins (`gapsHidden`). |

### B2. Import tab (`ProductCostImport.jsx`)
Same skeleton. Tiles: Goods spend (shipments in month), Landed / goods (x), Duty %, Freight + CHA % (Incl. forwarder Journals), Shipments pending, Flagged shipments (> flag % of goods). Cards: **Landed cost by month** (stacked: Goods, Duty, Freight, CHA, Goods not mapped); Needs attention (pending duty bills, flagged shipments, FX: "Exchange rate x vs y the month before, on $..", unallocated charges, zero-duty SKUs, unmapped import names). SKU explorer (Import columns). Cards: **Shipments** (invoice, vendor, date, "landed / goods x", status chip Complete / Charges pending / Flagged, goods Rs; click = ShipmentDetail drawer with linked vouchers; "Show all n"); **Duty and charges by sub-category** (duty %, F+CHA %, multiplier). Cost movement; **Import vendors** (landed value bought by main vendor; Vendor list drawer). Data health with an extra **Linking and reconciliation** card ("Reconciled to Tally" / "Not reconciled", L1 / L2 / L3 % + unallocated; drawer table per ledger: uploaded, linked L1 / L2 / L3, unallocated, check) and the Journals note.

### B3. API behind Product Cost
`POST /api/product-cost` (`api/product-cost.js`, one handler): body `{startMonth, endMonth, source: overall|domestic|import|inhouse, action?}`; actions: (none) summary = KPIs / charts / small lists + SKU rows for the end month; `rows` (+`month`) for another month; `gaps`; `detail` (+sku, month); `shipment`; review: `review`, `approve`, `adjust`, `unadjust`, `signoff`, `reopen`. Reads Supabase `purchase_ledger_domestic|import|packaging`, `packaging_sku_master`, `packaging_bom`, `product_cogs_monthly` (to compare) with the caller's own login (RLS), and BigQuery (item master, productid->SKU mapping, last 60 d sales from `fact_all_platform_sales_report`, cached 6 h; ledgers 10 min). Access: active admins, or key `pnl:product-cost:<source>` (checked server and client); gap lists admin/reviewer; review needs `pnl:product-cost:review`. Never writes P&L data (review tables are its own).

### B4. Definitions / caveats to keep
- COGS per SKU per month = product rate (domestic purchase rate, or import landed = goods + duty + freight + CHA, linked L1 same date / L2 nearest 0-7 days / L3 before April) + packaging (BOM x packaging ledger rate, master fallback) + direct-expense band % x (goods + packaging), bands (memory): 8/8/8/7/6/3/1.5% by price band (`src/config/cogsBands.js`). Overall = (domestic Rs + import landed Rs) / total qty.
- Debit-note re-bookings and sample import shipments are left out of the rate (PR #109); journals included in landed cost; vendor exclusions / duty-exempt lists in config.
- ASP = last 30 days ex-GST (60 days when < 10 units); COGS % of price and "COGS > 50%" use it; gross profit and units are the last 60 days.
- Partial month: comparisons hidden; asterisk on bars. Purchase dates shifted +1 day (uploader). Never show SKU-master product names (rule: show SKU code + sub-category / category).
- Preview status: numbers differ from the P&L until the P&L switches to this source (Gap vs P&L column).

### B5. What it does badly (from code; the layout could not be screenshotted with data)
1. Dense single page: six sections and 20+ gap types; the SKU table is a 560 px box with ~14 default columns that the code itself hides by width (< 1680 px hides Cost split, P&L COGS, Gap vs P&L), so the page shows different content at 1440 vs 1920.
2. Filters live in the second bar (4 controls + search + Excel) while the month range lives in the top bar and the SKU table has its own month dropdown, so three "month" controls with different scopes (range for charts/tiles; end month for KPIs/Needs attention; table month for table / movement).
3. Drill-downs are all drawers (SKU, gap lists, shipments, vendors, review, "All n"); several nested levels (list -> sub-category -> SKU) are hidden behind small "Show all" links.
4. The "Preview - not used in P&L" status is a small chip; the Data health / review sections appear only for admins/reviewers, so layouts differ by role.
5. Error state is a single red line in an otherwise empty page (screenshot).

## C. Open questions for the owner
1. **COGS indicator**: should a redesign show when COGS is an ASP estimate (cogs-monthly failed / SKU with no entry) and how (badge on KPI cards, "est." in FV)?
2. **Overall and International "In progress"**: still to be hidden margins (NA), or should the redesign show partial numbers for the channels that have them?
3. **Returns definition on the Returns card**: P&L code excludes COD cancellations from Returns on D2C (`PP:2053`) while Net deducts full cancellation (memory 2026-08-19) - confirm the single wording/definition the redesign should print.
4. **Which sections are must-keep above the fold**: KPIs + waterfall + FV only, or also watchlist / matrix / Biggest fixes (they push the FV ~1,400 px down)?
5. **FV column set**: keep all 17 (incl. BE ROAS, Flags) or choose a default 10 with a Columns chooser as Product Cost has? Fix the missing-columns-at-load defect as part of the redesign.
6. **Tools**: promote Price Simulator / Breakeven ROAS / B2B Costing / PO Approval to a visible "Tools" area (and allow switching between the two Offline tools)?
7. **Store-wise P&L (EBO)**: keep 20 columns on desktop, or group (margins / fixed costs / EBITDA) with a sticky store column?
8. **Product Cost**: is the 4-source tab bar + month range + three month controls to be unified? Should Data health / review stay on the same page or become their own sub-page?
9. **Roles**: should the layout be identical for non-admin Product Cost users (no Data health, no review) or collapse the empty space?
10. **Sub-channel pill when there is no sub-toggle** (static tab-name pill): drop it?
11. Product Cost data was not loadable here; can you supply a screenshot or a cached `/api/product-cost` response so the mockup can be checked against real density?
