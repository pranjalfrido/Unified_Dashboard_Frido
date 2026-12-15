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
