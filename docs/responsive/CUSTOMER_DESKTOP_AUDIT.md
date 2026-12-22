# Desktop Customer tab audit (worktree C:\wt-revamp, branch revamp/desktop)

Read-only audit of the CURRENT desktop layout (old layout, new-layout switch OFF), captured at 1440 wide, clock faked to 12 Dec 2026 10:00 IST. Screenshots are in `C:\wt-revamp-baseline\desktop\` (named `customer_audit_<view>.png`, listed in section 9).
Line numbers: `src/App.jsx` unless a file is named. "Desktop" = viewport >= 1024px; below that `CustomerPage` returns `CustomerMobileView` (App.jsx ~17760 region, `custMobile = width < 1024`) and `CustomerSupportPage` returns `CustomerSupportMobile` (`vw < 1024`).
Abbreviations: KPI tile = `HeroSparkCard` (App.jsx 17559: label, value, ▲/▼ badge, sub line, 200x32 hover sparkline); "badge" = ▲/▼ % chip vs previous period of the same length; "prev" = previous period; CpCard / SCard / CCard / RSCard = per-tab card wrappers (title + sub + optional action area); "ⓘ" = round info icon with hover tooltip.

---------------------------------------------------------------------------
## 0. Page shell

### 0.1 Where things live
| Item | Where |
|---|---|
| Sidebar entry | `Customer` item (3624-3660): hover opens a flyout "Customer Intelligence" / "Customer Support"; click goes to the first allowed one. Each is gated separately |
| Permission keys | `customer` (Intelligence, also Overview's customer tile and the file `public/customer-data.json`, `api/_permissionMap.js` 31, 101) and `customer:support` (Support, map line 32). Redirect order at 20745-20750; page mounts at 22023 (Intelligence) and 22028 (Support) |
| Routes | `/customer` and `/customer-support`. The Intelligence sub-tab (Overview / Acquisition ...) is plain React state (`customerTab`, 20958), NOT in the URL: reload or a shared link always lands on Overview |
| Page title (top bar) | "Customer Intelligence" / "Customer Support" (Topnav `titles`, 5065) |
| Top-bar controls | Intelligence: global `DateRangePicker` + Refresh (the same global `filters` range used by Sales, Overview etc.; presets Today, Yesterday, Last 7 Days, Last 15 Days, MTD, Last Month, Last Quarter, YTD, Last FY, Custom Range, two-month calendar, Apply/Cancel; see `customer_audit_datepicker_popover.png`). Support: its OWN range `csRange` (20962, default = yesterday .. yesterday), a second `DateRangePicker` + Refresh + `Export` dropdown (`CsExportMenu`, 5331-5335) |
| Sub-tab bar (Intelligence only) | `.sales-tabs` row of 6 buttons with 14px icons (17880-17890): Overview, Acquisition & Trends, Retention Cohort, Purchase Behavior, Segments & RFM, Spend & Discounts. Active = green underline. Fixed 1440 width: tabs spread evenly with thin separators |
| Support has no sub-tabs | one long scrolling page; a Daily / Weekly / Monthly pill at top right; anchors `cs-top`, `cs-speed`, `cs-demand`, `cs-pending` are used by the watchlist rule click |
| Other places the same data appears | Overview page customer tiles (`overviewCustData`, fetched at 21446 via the same `loadView('customer')` then `/api/customer`; `customerMetrics` in `src/overview/overviewMetrics.js`), Ads CAC (12197 "one CAC everywhere = the Customer tab's definition") |
| Shared modules | `src/customer/customerRules.js` (watchlist rules), `customerDefs.js` (RFM segment actions/tooltips, grid placement), `customerDerive.js` (payback, LTV:CAC on margin), `supportModel.js` (all Support maths and section definitions), `src/responsive/WatchlistCard.jsx` |
| Phone files (out of scope, same numbers) | `CustomerMobileView.jsx`, `CustomerSupportMobile.jsx` |

### 0.2 Data paths
| View | Endpoint | Notes |
|---|---|---|
| Intelligence (all 6 sub-tabs) | `POST /api/customer {start, end}` (`api/customer.js`, 1288 lines, `respCached('customer', 30 min, max 16)`) | ONE fetch per (start,end,refreshTick) (17665-17685); all sub-tabs read the same response, so tab switching is instant and client-side. Tries `loadView('customer', {start,end})` first = `public/customer-data.json` (see 0.3). Fetch key excludes tab |
| Support | `POST /api/customer-support {grain, start, end}` (+ a second call for Detailed KPIs: `{grain:'day', start:end-7, end}` or `{grain:'week', end, periods:4}` / `{grain:'month', end, periods:3}`) | Both on `production.cs_dashboard_unified` (rebuilt daily 11:00 IST); 30-min in-memory cache in the route; `refresh` flag on Refresh. No static file |

### 0.3 Prebuilt file
`public/customer-data.json` = `{ asOf, views: { <request key>: <route answer> } }` written hourly by `scripts/generate-api-views.mjs`. It holds ONLY two keys today: `{"end":"2026-12-11","start":"2026-12-01"}` (this month so far) and `{"end":"2026-11-30","start":"2026-11-01"}` (last month). The page uses it only when the global range is EXACTLY one of those and the file is < 3 h old (`src/apiViews.js`, VIEW_MAX_AGE_MS); any other range calls the live route (22 BigQuery queries + one Postgres read, so it is slow: Hobby/Pro function limits apply, see CLAUDE.md). The file is checked with the server on every load (304 = no download). Same permission as the route.

### 0.4 What could and could not be run locally
- Customer Intelligence: loaded from the prebuilt file (1-11 Dec 2026, asOf 2026-12-12 05:22 UTC). REAL data. The live route could NOT be run locally (it reads the Postgres `markting_spend` table via `_db.js`, which needs credentials), so no other date range was captured.
- Customer Support: REAL data, live from BigQuery through the existing handler (read-only), yesterday = Fri 11 Dec 2026 (Daily), plus Weekly and Monthly.
- Never captured: any non-default range for Intelligence; the empty/partial "before 11:00 IST" state beyond the grey info strip that did show (see 7.4).

---------------------------------------------------------------------------
## 1. Customer Intelligence: Overview tab (17899-18205)
Screenshots: `customer_audit_intel_overview.png`, `..._overview_trend_customers_weekly.png`, `..._overview_rules_popover.png`, `customer_audit_datepicker_popover.png`.
Data = `kpis`, `prevKpis`, `daily`, `dailySpend`, plus rules computed from the whole response (`computeCustomerRules(custData, end)`).

| # | Section (line) | Type | Content | Source | Prev | Controls |
|---|---|---|---|---|---|---|
| 1 | KPI row 1 (~18040-18070): 4 `HeroSparkCard`s | tiles | **Gross Sales** (₹ Cr; sub "N orders · AOV ₹x"), **Total Customers** (sub "N new · N returning"), **Total Ad Spend** (sub "Meta ₹ · Google ₹ · Add. ₹"), **ROAS** (x; sub "Gross Rev (Ex GST) / Ad Spend") | `kpis.grossSales,totalOrders,aov,totalCustomers,newCustomers,returningCustomers,totalSpend,metaSpend,googleSpend,additionalSpend,roas` ; sparks from `daily` / `dailySpend` | yes, ▲/▼ % (spend and CAC lower-is-better colouring; see 7.6) | hover sparkline shows value of that day; card border turns green on hover |
| 2 | KPI row 2: 4 tiles | tiles | **CAC** ("Total Spend (incl. offline) / New Customers"), **LTV (12-MO REVENUE)** ("Revenue per customer, last 12 months", badge null), **LTV : CAC** ("On revenue · on 35% margin 1.30x (P&L CM1 link later)"), **Repeat Revenue %** ("₹4.76 Cr of Gross Sales") | `kpis.cac, ltv12, ltvCac, repeatRevenueRate, repeatRevenue` ; margin figure from `customerDerive.ltvCacOnMargin` (fixed 35%) | CAC, Repeat Rev %: yes; LTV, LTV:CAC: none (prev not computed) | - |
| 3 | `Customer health watchlist` (`WatchlistCard`, 18080) | rule tiles | 6 rules, up to 4/row: Win-back pool (amber dot when present), Acquisition getting expensive, LTV:CAC below 3x, M1 retention slipping, Repeat revenue share down, Discount dependence. Each tile: dot, name, ⓘ (info text from `customerRules.js` 59-104), big value, one-line facts (truncated with "..." on long lines). Header "N of 6 rules triggered" + `Rules for Customer ▾` popover (280px: the thresholds + "Set in src/config/metricTargets.js") | `customerRules.js` `computeCustomerRules` | - | click a tile: jumps to its sub-tab (cac -> Acquisition, m1 -> Retention, discount -> Spend, winback -> Segments; ltvcac / repeatRev stay on Overview) |
| 4 | `Ad Spend & Acquisition` ledger (`MetricTable`, 18085) | 5-row table (Prev / Current / Vs prev) + one-line italic insight | Total Spend, New Customers, Returning Customers, RoAS, CAC | `kpis` vs `prevKpis`; insight text "Meta spend fell x% while Google fell y%..." only when Meta and Google moves differ >= 2 | yes | - |
| 5 | `Revenue & Lifetime Value` ledger | same | Gross Rev (ex GST), Net Rev (ex GST), Repeat Rev %, LTV (12-mo revenue) (prev "n/a", change "-"), LTV : CAC (prev "n/a", "Target: 3x" under value, coloured green/amber/red) | `kpis`, `prevKpis` | yes except LTV rows | - |
| 6 | `Performance Trend` (~18110-18205) | combo chart 280px high | view `Revenue & Spend` (bars Ad Spend, Gross Sales ex GST, Net Revenue + RoAS line, right axis x), `Customers`, `AOV`; granularity `Daily / Weekly / Monthly` | `daily`, `dailySpend` | no | two pill groups; granularity auto-picked from the range (<=31 days daily, <=120 weekly, else monthly) and reset on every date change |
| - | Insight banner (`insightText`, computed at ~17925) | - | top-2 movers sentence | `kpis/prevKpis` | - | computed but NOT rendered in the current layout (appears unused; verify before dropping) |

Definitions to keep (Overview): see section 8.

---------------------------------------------------------------------------
## 2. Acquisition & Trends tab (18210-18670)
Screenshots: `customer_audit_intel_acquisition.png`, `..._acquisition_toggled.png`.

| # | Section | Type | Content | Source | Controls |
|---|---|---|---|---|---|
| 1 | KPI row (6 tiles, 18260-18360) | tiles | **New Customers** (sub "N returning"), **CAC**, **ROAS**, **Acquisition Rate** (New / Total Customers, badge shown even at ▲0.0%), **LTV : CAC** ("On margin 1.30x · Watch (35% margin, P&L CM1 link later)"), **PAYBACK** (months, "Months of customer margin to recover CAC, at 35% margin") | `kpis` (+`paybackMonthsOf` = CAC / (12-mo revenue per customer / 12 x 35%)) | hover sparkline |
| 2 | `Acquisition Over Time` (588 rel.) | bars + line | bars = customers acquired, line = gross sales; sub "Customers acquired & gross sales by day" | `daily` bucketed by `granularity` | `Daily / Weekly / Monthly` |
| 3 | `New vs Repeat` | stacked bars | New vs Repeat | `daily` (`newCustomers/repeatCustomers`, `newOrders/repeatOrders`, `newSales/repeatSales`) | metric `Customers / Orders / Sales` + `Daily/Weekly/Monthly` |
| 4 | `CAC vs RoAS Trend` | bars + line | CAC (₹, left) vs RoAS (right) per day | `dailySpend`+`daily` | none (always daily) |
| 5 | `Day-of-Week Seasonality` | 7 bars Mon-Sun | sub is a computed headline "Sun peaks at 5,392/day - 62% above avg (1w)" | `daily` | metric `Customers / Revenue / Orders` |
| 6 | `Spend vs Sales vs RoAS` (full width) | bars + one line | Ad Spend bars, line = Gross Sales or RoAS | `dailySpend` | line `Gross Sales / RoAS` + granularity |
| 7 | `Spend vs CAC` | bars + line | Ad Spend vs CAC | `dailySpend` | granularity |
| 8 | `CAC Efficiency Band` | line with +/-1 std band + dashed Avg CAC | sub "N days below avg (efficient) - N days above avg (costly)" | CAC series | granularity |
Layout: 2 columns (rows 2/3, 4/5, 7/8), one full-width card (6).

---------------------------------------------------------------------------
## 3. Retention Cohort tab (18679-19030)
Screenshots: `customer_audit_intel_retention.png`, `..._retention_sales_count.png`, `..._retention_info_hover.png`.

| # | Section | Type | Content | Source | Controls |
|---|---|---|---|---|---|
| 1 | KPI row (4 tiles) | tiles | **Avg M1 Retention** (weighted by cohort size, with ▲/▼), **Avg M6 Retention**, **Inactive 90+ days** ("D2C customers with no order in the 90 days before <end>", no badge; sparkline plots cohort sizes, not inactivity), **Avg Orders / Customer** ("Orders / customers, selected period") | `cohort`, `inactivity`, `kpis` | - |
| 2 | `Blended Retention Curve` ⓘ | bars M1..M35 (M0 excluded; M1 dark, rest light) + one-line insight "Retention drops below 2% at M5 (2.0%)..." | weighted avg of all cohorts | `cohort` | `Customers / Sales` |
| 3 | `Cohort Quality Trend` ⓘ | area+dot line, M1 % per cohort month | `cohort` | - |
| 4 | `Cohort Size vs Retention` ⓘ | bars (cohort size) + line (M1 %) | `cohort`; insight "Cohort size has grown 294% while M1 retention has declined 34%" | - |
| 5 | `Cohort Heatmap` | table: Cohort, Size, M0..M<limit>; M0 greyed, colour scale from M1; mono font | `cohort` rows from 2024-01 to the end month | `Customers / Sales`, `% / Count`, month-limit dropdown (options 6/12/24/36 Months; see 7.5) ; table sits in an inner scroll box 420px tall, scrolls sideways when wide |
ⓘ texts: Curve: "Out of all cohorts combined, what % of customers came back in each month after their first purchase? M1 = came back in month 1, M2 = month 2, and so on." Quality: "For each month's batch of new customers, what % came back in Month 1 (M1)? Shows whether the quality of customers you're acquiring is improving or declining over time." Size vs retention: "As monthly new customer volume grew (bars), did M1 retention % go up or down (line)? Shows whether scaling acquisition is hurting or improving customer quality."

---------------------------------------------------------------------------
## 4. Purchase Behavior tab (19035-19525)
Screenshots: `customer_audit_intel_purchase.png`, `..._purchase_rate_subcat.png`.

| # | Section | Content | Source | Controls |
|---|---|---|---|---|
| 1 | KPI row (5 plain tiles, NOT the sparkline tile style) | **Repeat Purchase Rate** (lifetime repeaters / all D2C customers to the end date, "7,34,522 of 27,64,574 D2C customers (lifetime, to the end date)"), **Avg Orders / Customer** (lifetime, "Lifetime, to the end date"), **Avg Days Between Orders** (210d), **Multi-Category Customers** (23%, "Bought 2+ categories ever"), **Avg Categories / Order** (1.11, "1.4 items per order") | `purchaseBehaviorKpis`, `basketComposition` | - |
| 2 | `Cross-Sell Affinity Heatmap` + side panel `TOP 5 OPPORTUNITIES` | 10x10 category matrix (first purchase rows, second purchase cols; header labels truncated to 10 chars with "..."; same-category diagonal greyed and out of colour scale); cell title attr = "From -> To, Count, Rate, Lift". Panel: top 5 pairs "A -> B, 2.55x lift, 3,062 customers, bundle candidate". One-line insight on top | `crossSell` (category/sub-category pairs, all-time), `crossSellTotals` (every pair for the lift denominators; sub-category grain keeps top 8 + "Other") | `Lift / Rate % / Count` and `Category / Sub Category` |
| 3 | `Repurchase Cycle by Category` | horizontal bars, median days to repurchase (Spare Parts 13d ... Pillows 140d), one-line insight | `repurchaseCycleByCategory` | - |
| 4 | `Repurchase due` | table Category / Median cycle / Due window (1-2x median) / Due now / Of customers; zebra rows; sub "Customers whose last order in a category is 1-2x that category's median repurchase cycle, as of <end>"; headline "2,97,792 due now across categories (a customer can be due in more than one)" | `repurchaseDue` (all-time, cached 6 h per end date in the route) | - |
| 5 | `Days to Second Purchase` | bars + cumulative-share line (0-7d ... 180d+) | `daysToSecondPurchase` | - |
| 6 | `Order Frequency Distribution` | bars + cumulative % line (1st time ... 6th+ time) | `orderFreqDist` | - |
| 7 | `AOV by Order Number` | bars (AOV ex GST) + dashed customers line | `aovByOrderNumber` | - |
| 8 | `Basket Composition` | total orders + single vs multi-category split bars + 3 mini tiles (Avg categories/order, Avg SKUs/order, Avg items/order) | `basketComposition` | - |
| 9 | `Cross-Category Customers` | 2 big tiles (23%, 6,36,692) + split bar + 3 mini tiles (Avg days between orders, Avg orders/customer, Repeat rate) | `purchaseBehaviorKpis` | - |
| 10 | `Top Category Pairs` | table First Purchase / Then Bought / Customers / ... ; zebra | `crossSell` | - |
Rows 5-7 are 3 columns; 8-10 are 3 columns. Rows with `CpBackendTodo` ("Needs backend support - field not yet in API") show only if a field is missing from the response (never in current data).

---------------------------------------------------------------------------
## 5. Segments & RFM tab (19530-19985)
Screenshots: `customer_audit_intel_segments.png` (ⓘ hover capture `..._segments_info_hover.png` was not produced: the hover target was not found).

| # | Section | Content | Source | Controls |
|---|---|---|---|---|
| 1 | Win-back banner (green strip) | "10,94,094 customers (73.2% of base) are in win-back segments representing ₹202.26 Cr at risk. Healthy segments (Champions + Loyal) account for ₹33.47 Cr (9.8% of total lifetime revenue)." | `rfm` | - |
| 2 | 4 tiles (amber tile for risk) | **Customers Analyzed** (D2C customers with an order in the last 12 months to the end date, one-time buyers included), **Revenue at Risk** (all win-back segments, amber), **Healthy Base Revenue** (Champions + Loyal), **Total Lifetime Revenue** (all segments; sub says "All segments combined" but it is revenue over the 12 months, not lifetime; see 7.7). Each has a tooltip | `rfm` | hover tooltip |
| 3 | `RFM Segments` ⓘ | list sorted by revenue: name (+ ⓘ per-segment tooltip from `SEG_META`), bar, Customers (L/K format), Revenue (Cr), Rev %, action badge (REWARD VIP / UPSELL / NURTURE / REVIEW / WIN-BACK / URGENT SAVE). Header ⓘ shows a rules table (R>=4 & F>=4 Champions ... "Everything else Hibernating") | `rfm` (`segment, customers, totalRevenue`) | none |
| 4 | `RFM Grid` ⓘ | 3x3 grid: columns Recent / Mid recency / Long ago, rows Frequent / Mid freq / Rare (rotated labels); each cell = segment name, action badge, Customers / Revenue / Rev %; empty cells "-"; "Hibernating" and "Lost" share a cell. Header ⓘ: R/F/M scoring bands (R <=30d 5, 31-60 4, 61-90 3, 91-180 2, 180+ 1; F 5+/4/3/2/1 orders; M >= ₹10K 5, 5-10K 4, 2-5K 3, 1-2K 2, < ₹1K 1) | `rfm`, `GRID_PLACEMENT` | none |
| 5 | `Purchase Frequency` | horizontal bars, Very Low (1 Order) ... Very High (5+) | `freqDist` (all-time) | - |
| 6 | `Monetary Distribution` | bars (customers) + line (revenue) by spend tier 0-2K ... 50K+ | `monetaryDist` | - |
| 7 | `Inactivity Distribution` | 4 bars (<30, 30-59, 60-89, 90+ days since last purchase, as of end date) + green call-out strip | `inactivity` | - |
Not shown: a segment-migration card exists in code but is disabled (`{false && segMigration.length > 0 ...}`, 19802); `segMigration` is still computed by the API.

---------------------------------------------------------------------------
## 6. Spend & Discounts tab (19986-20300)
Screenshots: `customer_audit_intel_spend.png`, `..._spend_toggled.png`.

| # | Section | Content | Source | Controls |
|---|---|---|---|---|
| 1 | KPI row (6 plain tiles) | **Total Spend** ("Meta ₹ · Google ₹"), **Blended ROAS**, **Blended CAC**, **Payback Period** (months, margin 35%), **Discounted Order Share** (64.3%, "47,890 of 74,481 orders"), **Avg Discount / Order** (₹144, "7.5% avg discount on discounted orders") | `kpis`, `discountDist`, `dailySpend` | - |
| 2 | `Spend vs Sales` (full width) | Total Spend bars + one line | `dailySpend` | line `Gross sales / Net revenue / Discount given`; `Daily/Weekly/Monthly` |
| 3 | `Discount Distribution` | bars = orders per "% off MRP" band (0%, 0-5, 5-10, 10-20, 20-30, 30+) + one line; italic "Actual % off MRP (Listing Price) - bars = orders" | `discountDist` | line `AOV / Avg disc % / Revenue % / Repeat %` |
| 4 | `Discounted vs Non-Discounted Orders` | total orders, split bar, per group: orders, % of orders, Avg AOV, % of revenue, Repeat Rate, N came back | `kpis.discountedOrders`, `discountRepeatRate`, `discountRepeatRateByFirst` | - |
| 5 | `Category-wise Discount Analysis` | one-series horizontal bars per category | `categoryDiscountAnalysis` | metric `% orders discounted / Avg disc % / Repeat order % / Orders` |

Layout oddity: this tab's cards run 88-1424px, wider than every other tab (97-1415px), see 7.3.

---------------------------------------------------------------------------
## 7. Customer Support page (`src/CustomerSupportPage.jsx`, 951 lines)
Screenshots: `customer_audit_support_daily.png` (7,023 px tall), `..._weekly.png`, `..._monthly.png`, `..._rules_popover.png`, `..._export_menu.png`, `..._detailed_week_expanded.png`.
Source of truth = `api/customer-support.js` header comment (definitions) + `src/customer/supportModel.js`. Fixed grain periods: Daily = 7 periods (single day -> 8 days fetched, the 7 before are context; compare = same weekday last week), Weekly = 4, Monthly = 2.

### 7.1 Header and controls
| Item | Where | Behaviour |
|---|---|---|
| Eyebrow + title + "Daily view - Fri 11 Dec" | 800-812 | static |
| Grain pill `Daily / Weekly / Monthly` | 817 | refetches; the top-bar range (default yesterday) decides the end |
| Top-bar range + Refresh + Export | Topnav 5331 | Export lists "All tables (one CSV)" + 9 detailed tables + TTR + Volume drivers + 2 pending-age tables (Parent / Child CSVs, own shape); disabled while the Detailed-KPI fetch runs |
| Info strip (grey) | 834 | "Yesterday's support data loads at 11:00 IST" when the latest day is yesterday and it is before the rebuild; deltas then grey |
| Error / loading | 829-830 | red "Couldn't load support data: ..." / "Loading support data..." (content dims to 60% while refetching) |

### 7.2 Sections, top to bottom
| # | Section (line) | Type | Content | Source | Controls |
|---|---|---|---|---|---|
| 1 | KPI grid (12 cards; 6 per row at >=1500, 4 at 1100-1500) | `KpiCard` (value, ▲/▼ pill, "Previous: x" or numerator/denominator line, mini trend) | Interactions, Unique customers, Interactions per unit (ITU), Interactions per order (ITO), Tasks per unit, Tasks per order, MCR (multiple contact), FCR (first contact), Chat agent FRT, Calls answered (unique), Calls answered (overall), Escalation rate | `buildModel(data)`, orders from `order_day` rows | hover shows full label; rates change in points ("2.0 pts"), counts in % |
| 2 | `Support watchlist` | 4 rule tiles (same card as Customer) | Pending > 8 days (red; "1,239 of 7,203 pending - most in CS Voice - Inbound / Blended"), Agent FRT above target (chat 15 s, social 30 min, email SLA targets; "starting targets, to confirm with the CS head"), Escalation rate up (>= pts vs same weekday last week), Contacts per 100 orders up. Header "N of 4 rules triggered" + `Rules for Support` popover | `customerRules.js` `computeSupportRules` | click tile scrolls to anchor (`cs-pending`, `cs-speed`, `cs-top`, `cs-demand`) |
| 3 | VOLUME: `Interactions by channel` (stacked bars per period: Chat (WhatsApp), Email, Inbound (tickets), Social media) + `Channel mix` (split bar + rows, share % and count; header total "2,720 interactions") | chart + list | `tickets` grouped by channel | - |
| 4 | SPEED & SLA: `Agent first response time` (lines per channel, business hours) + `SLA attainment` (bars with previous tick: Chat < 20 / 40 sec, Email < 10 / 15 min, Social < 10 / 15 min, change in pts) | chart + bars | `tickets` (afrt_sum, afrt_n, sla_*) | - |
| 5 | CALLS (Ozonetel): `Inbound call funnel` (Total calls, Answered, Unique callers, Unique answered, Unique missed + Answer rate / AHT / ACW mini tiles) + `Answered vs missed by hour` (bars + answer-rate line 10:00-19:00 IST) | funnel + chart | `calls`, `callsHourly` | - |
| 6 | DEMAND: `Contact heatmap` (weekday x hour, last 7 days to end, IST; "Busiest hour-slot: 533 interactions") + `Orders vs interactions` (bars + ITO line) | heatmap + chart | `heat`, `orders` | cell hover title |
| 7 | `Top volume drivers` (12 dispositions, last 7 days vs previous 7, "N per 100 orders", red/green change; inline links "Logistics ->" / "Return Analysis ->" for WISMO/order-status/cancellation and return/refund/exchange-type reasons via `reasonLink`) + `Agent leaderboard` (12 agents: main channel chip, interactions bar, Agent FRT, ART; "n/a (voice)" for phone tickets; "312 interactions have no assigned agent and are left out") | list + table | `dispo7`, `agentBoard` | links: Return -> `/sales/shopify/return_analysis`; Logistics -> `/logistics` (App.jsx 22030) |
| 8 | `PENDING TICKETS - AGEING` (as of now, any dates): `Parent tickets` and `Child tickets` collapsibles (default open, "Hide" button) | heat-shaded table: resolver group x 1 day, 2, 3, 4-5, 6-8, 9-10, 11-15, 15+ days, Total; first row "All resolver groups" | `pendency` | collapse; Export CSV in top menu |
| 9 | `DETAILED KPIS` (every KPI from the CC sheet) with `Day / Week / Month` pill (tooltips "Last 7 days (DoD)", "Last 4 weeks (WoW)", "Last 3 months (MoM)") | 9 collapsibles (first open) built from `sections()`: Channel performance (FRT, Agent FRT, ART, AHT, ACW per channel), Orders & interaction conversion (Revenue achieved, orders, items, ITU, Task to unit, ITO, Task to order, UITU, UITO, CITU, CITO), Interactions (per channel + Total, Unique, Customer-initiated, Escalation to interaction), Tasks, Contact resolution (MCR / FCR overall and per channel), Escalations & CXO escalations (All / Escalations group / CXO group), SLA, Calls (Ozonetel): inbound line, Agents available & available hours. Then `TTR - time to resolve, parent and child tickets` (Created / Resolved / Pending / Avg TTR by period; resolver groups top 12; sticky first column) and `Volume drivers - top 15 by sub category level 2` | matrix: metric rows x one column per period + "vs prev" pill; ⓘ per metric (`hint`); Sunday Ozonetel cells "Closed" | `% / Count` toggle on sections that have `pct` rows; Hide/Show per section; fetched separately (`dData`) |
| 10 | Footer | "Periods <start> -> <end>. Data as of <time>. Not shown yet: CSAT (no survey data in BigQuery) and revenue / order / item plans (no plan source)" | | |

### 7.3 Counting rules that must not change (Support)
- Interaction = ticket with association type Parent or blank (spam included, per CC spec and the CS team's working sheet). Task = Child ticket. Unique customers = distinct contact id, else phone, else email, among interactions. Customer-initiated = excludes voice-outbound group, outbound email, "Outbound Call" disposition. Escalation = ticket in Escalations or CXO-Escalations group.
- MCR = child tickets / (Parent + blank); FCR = 100% - MCR. By channel a child counts on the channel it was created on.
- FRT = creation -> first public reply from us (bots included); Agent FRT = first public reply from a Freshdesk agent; both in BUSINESS hours (chat/email/escalation 10:00-19:00, social 08:00-22:00). Phone tickets have no agent reply (shown "n/a (voice)"); ART = resolution time of resolved tickets (phone tickets close when logged, ~0).
- Inbound (tickets) = Freshdesk tickets with source Phone (any time, Sundays included); calls (Ozonetel) = one per call_id, first ring 10:00-19:00 IST, line Inbound_918045152790 only, data from 1 Oct 2026; a unique caller is "missed" only if none of their calls was answered. Do not merge the two "inbound" notions.
- Orders for ITU/ITO/UITU/CITU = Shopify D2C (MyFrido + Mobility) orders and units, order value incl. GST.
- Daily compare = same weekday last week (back 7); weekly/monthly compare = previous period. Sunday Ozonetel = "Closed". Rates change in points, volumes in %.
- Data rebuilt daily 11:00 IST; before that yesterday is partial (grey deltas + strip).

### 7.4 Ticket-exclusion rules (`CS_TICKET_EXCLUSION_REVIEW.md`, repo root of the MAIN folder, untracked; NOT in this worktree)
That note (4 Nov 2026) is about the WEEKLY WBR report, not about this page. Applied in the WBR: "Tickets created" = parent + standalone tickets; child tickets only kept for MCR/FCR and child TTR; exclusions A (outbound call tickets "Manual dialing ticket for agent"), C (miscellaneous noise: duplicates, not a Frido customer, greeting/ack social, abusive), D (Type Call Drop/Spam), E (internal/system mails) applied, CXO-stage tickets never excluded; unique customers leave out @myfrido.com / @frido.com agents; F (repeat tickets) and G (ad comments) still counted. Also already excluded in the WBR: Outside Hours group, "Others > Other", Call dropped, Spam call.
This page's Interactions are NOT the WBR count: the page counts Parent + blank including spam, with no exclusion list beyond the outbound exclusion in "Customer-initiated". Expect the page total (e.g. 2,755 for 11 Dec) to be higher than the WBR "Tickets created" for the same day. Channel mix header showed 2,720 vs the card's 2,755 (channel mix covers the four named channels only; 35 interactions are in other channels, e.g. Escalation, not shown in the mix). A redesign must either keep both numbers visible with labels or ask the owner which one the page should show (open question 4).

### 7.5 Status of the other docs
`docs/responsive/CUSTOMER_FINDINGS.md` (Phase 1 fixes CA1-CA15, definitions of bases), `CUSTOMER_REPORT.md` (laptop watchlists, no donuts, collapsibles), `CUSTOMER_PLAN.md`, `CUSTOMER_VERIFICATION.md` (phone = laptop number parity) exist; this audit does not repeat them.

---------------------------------------------------------------------------
## 8. Numbers and definitions that must stay identical in any redesign
| Metric | Definition (file) |
|---|---|
| Population | Shopify D2C only: `fact_all_platform_sales_report`, Channel = 'Shopify', `CustomerId` not null, order ids containing `_EX` (exchange orders) excluded (every query in `api/customer.js`) |
| Total / New / Returning customers | distinct CustomerId with an order in the period; New = first-ever order date within [start, end]; Returning = first order before start (kpis query, customer.js 124-126). `repeatRate` (Overview-side, 33.1%) = returning / total in the period; `acquisitionRate` = new / total |
| Repeat Purchase Rate (Purchase Behavior, 26.6%) | a DIFFERENT number: lifetime repeaters / all customers to the end date (customer.js ~664-716). Both are labelled differently; keep both and their labels |
| Gross sales | order revenue inc GST; `grossExcGst` ex GST; AOV = gross inc GST / distinct orders |
| Net revenue (ex GST) | mature orders (older than 14 days): revenue minus RTO, CIR and cancelled orders' revenue; immature orders: revenue x (1 - rolling 30-day return rate) (customer.js 63-69, 132-146). Memory note: net revenue deducts full cancellation |
| Repeat revenue / Repeat Rev % | revenue (inc GST) of orders by customers whose first order is before the period / gross inc GST |
| Total ad spend, ROAS, CAC | spend = Meta + Google (ads table) + "additional" offline spend from Postgres `markting_spend`, prorated by days of each month in the range; ROAS = gross ex GST / total spend; CAC = total spend / new customers. Previous period includes its own additional spend (CA5 fix). CAC is lower-is-better |
| LTV (12-mo revenue) | revenue per customer over the trailing 12 months to the end date = RFM total revenue / RFM customers (customer.js 999-1002); NOT margin, NOT lifetime. LTV:CAC = ltv12 / CAC; margin variant at a fixed 35% (`customerDerive`); Payback (months) = CAC / (ltv12 / 12 x 35%). Prev LTV = "n/a" |
| Cohorts | cohort = calendar month of first order (>= 2024-01, up to end month); M_k = share of cohort customers ordering k months later (0-54); Customers / Sales modes; "Avg M1/M6" = weighted by cohort size |
| Inactive 90+ | all-time D2C customers whose last order is > 90 days before the end date (no lower bound on the date; CA2) |
| RFM | 12 months to end date; R: <=30d 5, <=60 4, <=90 3, <=180 2, else 1; F: orders 5+/4/3/2/1; M: ex-GST spend >= 10K 5, >= 5K 4, >= 2K 3, >= 1K 2; segment CASE order (Champions, Loyal, Recent Users, Potential Loyalists, Cannot Lose Them, Hibernating (R<=2,F>=2), About To Sleep (R=3), Others (M >= 5000), else Hibernating) - customer.js 296-306; win-back = Hibernating + Cannot Lose Them + About To Sleep |
| Cross-sell | first -> second order category per customer; Lift = observed pair share / (share of first x share of second); totals from every pair (`crossSellTotals`), not LIMIT 500 any more; diagonal (same category) greyed |
| Discounts | discounted order = voucher code present; bands from actual % off MRP; repeat rate discounted vs full-price by FIRST order |
| Support | all of 7.3 |
Watchlist thresholds live in `src/config/metricTargets.js`; keep the rule wording/ids because NavAI and the phone view reuse them.

---------------------------------------------------------------------------
## 9. Screenshot index (all in `C:\wt-revamp-baseline\desktop\`)
| File | View / state |
|---|---|
| customer_audit_intel_overview.png | Intelligence > Overview (default 1-11 Dec) |
| customer_audit_intel_overview_trend_customers_weekly.png | Overview, Performance Trend toggled to Customers / Weekly |
| customer_audit_intel_overview_rules_popover.png | "Rules for Customer" popover open (crop) |
| customer_audit_datepicker_popover.png | global date picker open |
| customer_audit_intel_acquisition.png / _acquisition_toggled.png | Acquisition & Trends default / after clicking Revenue + Orders pills |
| customer_audit_intel_retention.png / _retention_sales_count.png / _retention_info_hover.png | Retention default / heatmap Sales+Count / ⓘ tooltip (crop) |
| customer_audit_intel_purchase.png / _purchase_rate_subcat.png | Purchase Behavior default / Rate % + Sub Category |
| customer_audit_intel_segments.png | Segments & RFM |
| customer_audit_intel_spend.png / _spend_toggled.png | Spend & Discounts default / toggled |
| customer_audit_support_daily.png | Support, Daily, 11 Dec (full page) |
| customer_audit_support_weekly.png / _monthly.png | Support Weekly / Monthly |
| customer_audit_support_rules_popover.png | "Rules for Support" popover (crop) |
| customer_audit_support_export_menu.png | top-bar Export menu open (crop) |
| customer_audit_support_detailed_week_expanded.png | Detailed KPIs switched to Week with collapsibles opened (some clicks may not have opened every section) |

---------------------------------------------------------------------------
## 10. What the current desktop view does badly (seen in the screenshots)
### 10.1 Layout and density
1. No consistent grid: Spend & Discounts cards span 88-1424px while the other five tabs span 97-1415px; KPI rows have 4, 6, 4, 5 and 6 tiles with different tile styles (sparkline tile on Overview / Acquisition / Retention, plain bordered tile on Purchase / Spend; Segments uses a third style with amber highlight). Looks like three different pages stitched together.
2. Purchase Behavior is 2,390 px long with 13 blocks; the bottom row (Basket Composition / Cross-Category Customers / Top Category Pairs) is three narrow cards and the last one is clipped at the right edge (`customer_audit_intel_purchase.png`: "Top Category Pairs" table loses its Customers column, header shows only "C"). Genuine overflow bug.
3. Cross-sell heatmap header labels are truncated to 10 chars ("Personal C...", "Mattress T...", "Ergo Furni...") with full text only in a cell tooltip; the 10x10 matrix is dense at ~9px header font.
4. Retention heatmap sits in a 420px inner scroll box inside a long page (scroll-in-scroll); only ~13 rows and 14 months visible; the month-limit dropdown shows "14", a value that is not one of its own options (6/12/24/36), so it looks broken.
5. RFM Grid cells are small with 3 tiny labels each; "Hibernating" and "Lost" share a cell; two grid cells are empty "-" (6 of 9 cells hold data). Segment list and grid duplicate the same 8 numbers side by side.
6. Many monochrome green bar charts with near-identical styling; bars and lines in the same dark green are hard to tell apart (Performance Trend, Spend vs Sales vs RoAS: the Gross Sales line dwarfs spend bars, which are almost invisible at ~1/40 of the axis).
7. Chart axis labels use mixed units ("80.00L", "1.60Cr", "45.00L") and every x-axis uses full ISO dates ("2026-12-01") while the rest of the app uses "1 Dec".
8. Support page: one 7,000 px scroll with 14 stacked blocks; the bottom half is collapsibles with wide tables; the right column next to Top volume drivers leaves ~200px of empty space under Agent leaderboard.
9. Support KPI grid is 12 cards with no grouping (volume, ratios, speed, calls, escalation mixed); several "good" changes show as red or green inconsistently (e.g. Agent FRT ▼ is green-good, ITU ▲ 71.6% is red) with a 12px pill that reads as noise.
10. Support Detailed KPIs: wide tables (9 columns) in collapsibles; Week/Month buttons are small pills far from the section they control (the sticky grain pill at the top controls only the upper half).

### 10.2 Hidden affordances
1. The sub-tabs are not in the URL, so no deep link / back button; Customer Intelligence vs Support is only reachable via the sidebar hover flyout (no tab on the page itself).
2. Watchlist tiles are clickable (jump to a sub-tab or anchor) but look static; ⓘ icons are tiny; `Rules for Customer ▾` is a plain text link.
3. Hover-only information: tile sparklines, heatmap cells (count/rate/lift), RFM segment definitions, SLA previous tick, Detailed KPI metric ⓘ.
4. Customer Intelligence has no export at all (Support has a CSV menu); no way to download cohort, RFM or cross-sell data.
5. Support date picker is a separate state from Intelligence's (different default range, resets independently); users may assume one shared range.
6. Overview "insight banner" code exists but is not shown; segment-migration card disabled.

### 10.3 Data/label issues a redesign should resolve or keep explained
1. "Total Lifetime Revenue" on Segments is the 12-month window revenue (RFM window), not lifetime.
2. The RFM Segments ⓘ rules table lists 8 rows and omits About To Sleep and others that exist in the data; its "Everything else = Hibernating" differs from the code (R=3 -> About To Sleep, M >= 5000 -> Others).
3. Two different "repeat" numbers (33.1% period returning share vs 26.6% lifetime repeat purchase rate), plus "Repeat Rev %" (37.9%), appear across tabs with similar names.
4. LTV and LTV:CAC have no prev; the ledger shows "n/a" and "-".
5. Inactive 90+ sparkline plots cohort sizes (CUSTOMER_FINDINGS: known, in backlog).

### 10.4 Support-specific
1. Yesterday (default) is partial before 11:00 IST: grey strip + grey deltas; first screenshot was taken at 10:00 IST and showed values (2,755 interactions) while saying the data was loading.
2. Interactions (Parent + blank, spam included) differs from the WBR's "Tickets created" (7.4).
3. Agent leaderboard has 11 of 12 rows "n/a (voice)" for FRT/ART because phone tickets have no agent reply: the columns look empty.

---------------------------------------------------------------------------
## 11. Known data caveats
- Prebuilt file covers only MTD and last month for the exact (start,end) pair; any other range (including "Last 7 Days") hits the slow live route (22 queries); `asOf` must be < 3 h or the live route is used.
- Intelligence ad spend depends on `markting_spend` (Postgres) for "additional" spend; it is 0 for Dec 2026 and for Sep/Oct 2026 in earlier checks, so CAC here may not include offline spend. Product ad spend comes from the ads fact table; Customer CAC and the Ads tab CAC are aligned by definition (App.jsx 12197) but new-customer counts come from different tables.
- Cross-sell and repurchase-due are all-time queries (not limited to the date range); cohort covers 2024-01 onwards only; frequency / monetary / inactivity distributions are all-time as of the end date (except RFM = 12 months).
- Net revenue for the last 14 days uses a rolling return rate estimate, so recent days move.
- Support: tables rebuilt 11:00 IST; call data starts 1 Oct 2026; no CSAT/plan data; Sundays are "Closed" for Ozonetel; Tue 20 Oct 2026 (Dussehra) low-volume is real.
- Support route caches 30 min; Refresh bypasses it. Intelligence route caches 30 min (max 16 entries) too.
- Customer tab access: `customer` and `customer:support` are separate keys; the Overview customer tile needs `overview` or `customer`.

---------------------------------------------------------------------------
## 12. NavAI sync (per CLAUDE.md)
A desktop redesign that changes layout only does not change NavAI. If any metric, label or endpoint here changes (repeat rate wording, LTV, payback, support counting) NavAI must update: `frido-data-connector/knowledge/ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md` (mirrored in `docs/`), `frido-data-connector/lib/` logic copied from here, `repo-scope.json`, `docs/pulse_test_set.csv`, then remind Suraj of a canary redeploy.

---------------------------------------------------------------------------
## 13. Open questions for the owner
1. Should Customer Intelligence and Customer Support become two top-level tabs on the page (with URL routes per sub-tab) instead of the sidebar flyout plus six state-only sub-tabs?
2. Should Support share the Intelligence date range, or keep its own (yesterday default, 7/4/2 periods by grain)?
3. Which "repeat" number is the headline: period returning share (33.1%), lifetime repeat purchase rate (26.6%), or Repeat Rev % (37.9%)? Today three appear.
4. Should Support "Interactions" match the WBR "Tickets created" (exclusions A, C, D, E; child tickets out) or stay the CC-sheet Parent + blank count?
5. Should Customer Intelligence get CSV export (cohort, RFM, cross-sell, repurchase due), like Support?
6. Fix the clipped Top Category Pairs table and the month-limit "14" dropdown as part of the redesign, or leave?
7. Keep the disabled segment-migration card and the unrendered insight banner, or drop them?
8. Rename "Total Lifetime Revenue" (it is 12-month) and correct the RFM rules ⓘ table: allowed now, or definition work first (DECISIONS C-items)?
9. For non-default ranges the page waits on the slow live route: add more prebuilt ranges (e.g. last 7 days, last quarter), or show a "slow range" notice?
10. Support KPI grid: which 6 cards are the headline? (12 today, ungrouped.)
