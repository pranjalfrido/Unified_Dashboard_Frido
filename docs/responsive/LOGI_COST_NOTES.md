# Logistics › Cost analytics: new desktop layout (L2 + L3), notes

Branch `revamp/desktop`, local commits only. Aligned to mockup **v5** and `LOGI_INTERACTIONS.md` (v2 to v5 changes). Only shows behind the admin "Use new layout" switch (`newShell`); the old layout and the phone view (<1024 px) are unchanged.

## What was built
- **Header** (App.jsx, Cost lines only): "Logistics › Cost analytics", "Invoices to <last billing month> · calculated <time>", month control (same split style as the date control) with "vs <previous month>". The Cost page hands these up through a new optional `onDeskCtrl` prop. Courier Allocation and CN Received get the same header and the new frame colour; their content is unchanged (they keep their own back button).
- **Strip:** pills Overview · B2C · FTL/PTL · 3PL (hidden when the key is missing, as today), "1 filter" chip, `₹ CN received` (Overview), `Allocation ›` (B2C), data-info, Export, "Reloading…" chip while a live re-fetch keeps the old data.
- **Headline per tab** (`costV2/CostV2Bits.jsx`): big number with ▲/▼ vs previous month (green when cost falls), context line, split box (Overview: B2C / FTL-PTL / 3PL; B2C: Forward / Reverse / RTO; FTL/PTL: top transporters; 3PL: partners), KPI row with ⓘ definitions, chart with 3M/6M/12M/All. Overview KPIs (the three costs) highlight their part of the stacked chart; B2C "Cost per shipment" / "Cost per kg" and FTL/PTL "Avg cost / trip", 3PL "Cost / unit" switch the chart to a line.
- **Overview partner tables** (B2C couriers, FTL/PTL transporters, 3PL partners): share bar, cost, shipments / trips / sites, rate columns, group headers (Volume / Rate), full names in the header hover, **Total row equal to the headline** (B2C ₹2.66 Cr · 2,33,687 · ₹113.62 · ₹32.49; FTL/PTL ₹84.73 L · 549 trips; 3PL ₹59.79 L · 6 sites). Clicking a row opens that partner on its tab, filtered to it. The old card grids stay in the code, hidden in the new layout.
- **B2C / FTL/PTL / 3PL sections** are today's components restyled by the scoped CSS block (`.xgc-` prefix, `costV2Css.js`), in today's order. FTL/PTL "By vehicle type" and "Lane detail", 3PL "Warehouse detail" use fields that already exist in the data, so nothing says "not in the data yet".
- **Totals** (shared `DataTable` got an optional `footer` row, additive): courier, weight slab, zone, leg, weight band and category tables. Category total is the sum of the categories listed (not every parcel has a category).
- **Insights:** all rules and thresholds are in ONE file, `costV2/costInsightRules.js` (over-weight %, slab rate gap, zone, legs, drift, category, like-for-like, freight and 3PL concentration, chip labels, line counts). `costInsights.js` only computes lines from loaded data. "What stands out" is a bullet card under each headline; each analysis section has one quiet line of labelled chips (red/green label only, grey for notes), fixed 2-line area in side-by-side cards. A section with no data shows nothing.
- **States:** skeleton of the same layout while loading, error card with "Try again" (re-runs the load), saved-copy behaviour unchanged.

## v5 alignment
Callouts as chips, not boxes; table headers single-line (nowrap), short, full name in the hover title; group headers on partner tables; paired cards (zone / leg, slab / drift) share header height and the fixed callout area, and their tables are compacted so nothing is cut at 1280; single-series charts use #1f5a3d on every tab (zone, B2C, FTL/PTL, 3PL, vehicle bars); lighter greens only inside stacked bars and the 2-series slab chart; no yellow/orange/purple; courier names only (no marks) in the new tables.

## Parity (old vs new layout, real static data, clock set to 12 Dec 2026)
Compared every number on the page text, Oct 2026 and Sep 2026, all four tabs: B2C, FTL/PTL and 3PL: nothing in the old layout is missing in the new one. Overview: only the old partner-card roundings (₹96, ₹43.6 …) differ, because the tables show the same values with more precision (₹96.42, ₹43.57). Headlines match: Total ₹4.10 Cr, B2C ₹2.66 Cr, FTL/PTL ₹84.73 L, 3PL ₹59.79 L, 17 partners, 9.28 %, 2.34 L parcels, 549 trips.
**Intended differences (new layout only; old layout untouched):** FTL/PTL tab now shows ₹84.73 L / 549 trips (was ₹75.54 L / 532); monthly trend table and chart use the same ledger figure (Oct only differs; Apr–Sep equal); shares re-based on the full total (Jopadevi 60.6%, was 68.0% of priced). B2C category table has an extra "Uncategorised" row. Everything else identical.

## Checks
Click-through (pass): pills, KPI chart switches, 3M/6M/12M/All, partner row opens tab, slab search, zone click-filter, category expand, Export menu, month control, Allocation and CN received open (their error state locally). `scrollWidth == window width` and no table scrolls sideways at 1024/1280/1440/1920, rail and expanded. No console errors. eslint: no new errors in my files (the 9 existing ones in LogisticsCostPage.jsx / components.jsx are unchanged).
Screenshots: `C:\wt-revamp-baseline\desktop\logi_cost_<overview|b2c|ftl|3pl>_<1024|1280|1440|1920>_<rail|exp>.png`, `logi_cost_<alloc|cn>_…`, `logi_compare_cost_overview_vs_mockup.png`.

## Could not check on data
- **Live API path** (`/api/logistics-cost`) needs Supabase: only the static copy was exercised (the page accepts it under 48 h old).
- **Courier Allocation and CN Received:** need Supabase / their endpoint; only the frame, header and error state were seen. Their content is untouched.
- Claim actions (`fileClaim` / `updateClaim` / `invalidate`) were not triggered by design.
- Months other than Sep/Oct 2026 and any user with only some Cost keys (pills hidden) were not exercised.
- Reload button: wired to the same loader as "Try again". Locally the live POST answers 503, so a reload there shows the error card; the live path is on the release checklist.

## Round 2 changes (Cost)
- **FTL/PTL ₹75.54 L vs ₹84.73 L, cause:** Overview reads the invoice ledger (`logistics_invoices_b2b`: Oct 2026 = 549 trips / ₹84,72,900). The FTL/PTL tab reads the priced-trip table (`b2b_trip_priced`, built by `scripts/build-b2b-variance.mjs`): 532 trips / ₹75,54,200. Gap = 17 trips / ₹9,18,700 invoiced after the last build. Only Oct 2026 differs.
- **Fix:** both show ₹84.73 L. The partner table (Overview and FTL/PTL tab) has a named line "Not yet priced · 17 trips ₹9.19 L", so rows add up to the total. Trend chart/table use the ledger too.
- **Category table:** "Uncategorised" row (parcels and cost not in any category); Total = headline (₹2.66 Cr, 2,33,687).
- **Header reload** button on Cost, same as Performance.
- **Charts:** headline chart uses round axis steps and prints the value on each bar/point. Other recharts charts keep their own ticks.
- **Export:** same plain button style as the other tabs.

## Compare images (`logi_compare_cost_{overview,b2c,ftl,3pl}_vs_mockup.png`, built left, mockup Cost tab right) — remaining differences
- Mockup has a sidebar and larger spacing; built page uses the app shell.
- Mockup headline KPI tiles carry ▲/▼ chips and a "charting Spend by type" tile row; built has plain KPI tiles and a separate spend split.
- Overview chart: mockup stacks 3 colours with no line chart; built has the stacked chart plus a Monthly Trend section (kept from today).
- Overview partner tables: mockup uses "What this says" chips and a "Rental Fixed Vehicle" row; built has group-header tables with "Not yet priced".
- FTL/PTL: mockup shows Trips/Cost per trip/Partners/FTL share/Fixed rental tiles and a short page; built keeps today's sections (trend, vehicle type, lanes, invoices), which are longer.
- B2C and 3PL: same pattern, built keeps all of today's sections; mockup shows a shorter subset.

## NavAI
No metric is renamed or recomputed, so nothing to update in `frido-data-connector/`.

## Round 3 (B2C and 3PL to v6, 15 Dec)
- **Green only on every Cost tab (new layout):** single series #1f5a3d; several series only #1f5a3d / #2f7a55 / #5e9a78 / #a8c9b3 / #c4dccd (10-line charts repeat the five with a dashed stroke); trend bars are light green (#c4dccd) with dark lines; red only for bad values. No teal, orange, yellow or beige left: computed-colour scan of all four tabs finds no non-green/red colour in visible elements (the four hidden old cards are display:none). Shares: `V2_*` constants in `costV2Css.js`, `FlatBar` replaces the theme bar gradient.
- **Insights:** B2C and 3PL sections each have an in-card "What this says" box (same look as Performance), computed from the loaded data by rules and thresholds in `costInsightRules.js` + `costInsights.js`, hidden when there is no data: B2C monthly trend, courier over-weight, weight-slab detail, zone, legs, slab rate, rate drift, recoverable (2 cards), category, like-for-like; 3PL partners, monthly trend, warehouse detail, rate by partner, spend vs volume, warehouse trend. The loose WATCH/NOTE lines are gone. "What stands out" is a card with a tinted Highlights box.
- **3PL partners:** framed table with Total row (4 partners, 6 sites = headline) instead of cards; the old card grid is hidden in the new layout. Warehouse detail table also has a Total row.
- **Headers:** normal case, one line, full name in the hover title; group header rows where the table has them; framed tables with tinted header.
- **3PL headline:** warehousing cost with ▲/▼ vs the previous billed month (Oct 59.79 L vs Sep 57.77 L = ▲ 3.5 %, red because cost rose; green when it falls); the ₹/unit move (▲ 20.8 %) is the first line of "What stands out". Split box is now "Warehousing by charge" (Operations / Rental / Other).
- **Month names:** the filter panel Billing Period showed "2026-10"; now "Oct 2026" (new layout only). Scan of all four tabs' text: no `20yy-mm` code left.
- **Other fixes found while reviewing:** FTL/PTL "What stands out" used a priced-only share (68.0 %) while the table says 60.7 %; now the share of the full ledger total. Category detail columns narrower so it fits (no inner scroll from 1280); zone chart: round axis steps + value on each bar; chart category axes no longer skip every second label.

### Compare images, remaining differences (left = built, right = v6 mockup Cost tab; every image reviewed line by line)
**Overview**
- Mockup KPI tiles carry ▲/▼ chips vs the previous month; built tiles are plain (the numbers are the same).
- Mockup chart has no separate Monthly Trend section; built keeps today's Monthly Trend (lines) below.
- Mockup partner tables carry a "What this says" box and bold names inside the lines; built Overview tables have none (callouts are on the B2C / FTL / 3PL tabs).
**B2C**
- KPI chips (▲/▼) and ⓘ on every tile, and "vs Sep 2026" on the What stands out card: not in the built tab.
- Mockup shows the monthly trend as a table only; built keeps the chart above the table.
- Mockup callout lines bold the names and key numbers; built lines are plain text.
- Mockup courier table has no "Allocation" strip button inside the card; built keeps it in the strip (same as before).
- Cost by leg: built keeps the donut above the table; mockup has the table only.
- Like-for-like: filter chips sit above the card in built, inside the card in the mockup; built also keeps the bar chart.
- Category detail: mockup shows 8 of 13 with "Show all 13 categories"; built lists all. Slab detail: mockup "8 of 14 slabs", built lists all 14.
**FTL/PTL**
- Built keeps today's sections (Monthly trend table, Transporter trend, Vehicle type, Lane detail, Freight type mix, Rate consistency, Invoices); the mockup shows a shorter page. Those FTL sections have no in-card callout (not in this brief).
- Mockup tiles: Trips / Cost per trip / Partners / FTL share / Fixed rental with chips and a "561 trips" figure; built tiles are today's (Avg cost per trip, Rental, Vehicle types, Top transporter share, Top 3 lane share). Mockup 561 trips includes 4 fixed-rental vehicles; built 549 = invoiced trips.
**3PL**
- Mockup tiles Sites / Cost per unit / Cost per order / Storage share / Units handled: built keeps seven tiles (Cost per unit, per kg, per site per month, Operations, Rental, Avg unit weight, % of value). Storage / handling split and cost per order are not in today's data, so the box splits by Operations / Rental / Other and the partner table shows ₹ / kg instead of ₹ / order.
- Mockup Oct vs Sep is ▼0.3 % (₹59.97 L); the real data gives Sep ₹57.77 L, so ▲ 3.5 %.
- Mockup has a separate "Sites" table with Share of spend; built keeps Warehouse detail (facility, pincode, location, partner, units, weight, total, ₹/unit, ₹/kg, Total row) with its search box.
- Built keeps Monthly trend, Rate by partner, Spend vs volume, Warehouse trend (the user asked to keep them); the mockup has none of these.
- Mockup callouts bold names; built plain.
- Sidebar and page chrome: mockup shows its own sidebar; built uses the app shell (rail or expanded).

## Round 4 (callouts on Overview partner tables and FTL/PTL tab)

- Rules live in `costInsightRules.js` (`ovB2c`, `ovFtl`, `ftlTrend`, `ftlVehicle`, `ftlLane`, `ftlType`, `ftlSpread`, `ftlInvoice`); lines are built in `costInsights.js` from the data shown, hidden when there is no data, inside the card, new layout only.
- Overview: callouts under the B2C couriers, FTL/PTL transport and 3PL warehousing partner tables (the 3PL one reuses `tplPartnerLines`).
- FTL/PTL tab: Monthly trend, Spend by transporter, Transporter share, Spend by vehicle type, Cost per trip by vehicle, vehicle table, Lane detail, Freight type mix, Rate consistency by lane, Transporter invoices.
- Remaining differences: Overview and FTL callouts are plain text (mockup bolds names); Overview chart/KPI chips differ as before; FTL keeps today's longer section set; the transporter-share callout compares carriers that run different vehicle mixes, so read it as a prompt to check, not a verdict.

## Round 5 (callout quality)

- Rate consistency (new layout): selected period, lanes with 5+ trips, P10 to P90 per trip from the bill list (`b2bSpreadV2` in `LogisticsCostPage.jsx`), rupees only; old layout keeps min to max.
- Same-vehicle transporter comparison (`sameVehiclePair` in `costInsights.js`, fed by `b2bVehCarrierRows`) for the Transporter share card and the Overview FTL table.
- `makeDedupe()` per tab render wraps every callout (`dd(...)` in the page); lines carry an optional `topic` for the same fact in different words.
- "Not specified" replaces the dash for a blank vehicle type in the new desktop layout (`NOVEH`).
- `b2b.allMonths` (full ledger months) feeds the trend series and month-on-month so a non-latest month selection no longer re-bases the other months.
- Remaining differences are those listed in LOGI_REPORT.md section 3e.
