# Mobile loading skeletons (phone and tablet, below 1024 px)

Branch `fix/mobile-skeletons`, from main at abf3cf8c (PR #168). Phone and tablet only. Desktop is untouched: every change is gated by `isPhoneShell()` / `useBreakpoint().isDesktop`.

## What changed

- One shared kit: `src/shell/Skeleton.jsx` (same component as desktop) with a phone variant (`m`).
  - Phone shapes: 2-column tile grid (4 on tablet), chart area, 5 list rows, segment pills, and a "hero" card that has the measured loaded height (556 px phone master trend, 419 px tablet) so the loaded card does not jump.
  - Same states as desktop: soft shimmer (off under `prefers-reduced-motion`), "Still loading. Large range" after 8 s under the card, "Couldn't load this card" + Try again on that card only.
  - Page shells: `MPageSkeleton`, `MSkeletonStack`, `MCardState`, `MListLoading`, `MLoadingLine`, `MReloadVeil`.
  - Header, tabs, filters and date picker render at once; each card fills on its own.
- Reloads (date, filter, toggle, pill change) keep the old content and show a sweep veil below the header (`MReloadVeil`, used by `LoadingOverlay` on phone). The blurred ring spinner is not used on phone.
- Test helper: `setPhoneShell` / `isPhoneShell` in `src/shell/seriesPalette.js`, set by `App.jsx`.
- Failures that used to be a red text line or a global banner are now per-card errors with Try again on Overview (logistics, customer, inventory blocks), Inventory (cost, OOS, history, inward), Customer support (detailed card), Return analysis, Ads (6-month card), P&L Product cost sheets, CN received, Courier allocation, Agent activity.
- NavAI: UI only, no endpoint or metric change, so NavAI needs no update and no canary redeploy.

## Checklist: page / tab / trigger -> skeleton

| Page | Tab / view | Trigger | Skeleton |
|---|---|---|---|
| Overview | main | first load, date change, filter | yes (hero + lists; veil on reload) |
| Overview | logistics / customer / inventory blocks | their own fetch fails | yes (per-card error + retry) |
| Sales | Overall, D2C, EBO, Amazon, Flipkart, Blinkit etc. | first load, date, filters, pills | yes |
| Sales | detail sections (staged /api/bq) | scroll into view | yes (`DetailGate`, phone branch) |
| Sales | Return analysis (D2C) | first load, reload, error | yes |
| P&L | channel P&L | first load, date, channel | yes |
| P&L | Product cost (Overall, Domestic, Import, Packaging) | first load, switch tab | yes |
| P&L | SKU sheet, review sheet, data-health sheet, footer gaps | open sheet | yes (`MListLoading`) |
| Ads | overall, per channel | first load, date | yes |
| Ads | Last 6 months card | load / error | yes |
| Inventory | Health | first load, filters | yes |
| Inventory | Sales and allocation | first load | yes |
| Inventory | Inward | first load, reload | yes |
| Inventory | OOS loss entry row and sheet | open | yes |
| Inventory | Cost card, Historical inventory | load / error | yes |
| Logistics | Performance analytics | first load, filters | yes |
| Logistics | Cost analytics (B2C, B2B, FTL/PTL, 3PL) | first load, tab, date | yes |
| Logistics | Courier allocation | first load (30 to 60 s note) | yes |
| Logistics | CN received | first load | yes (verified by unit test and code path; local capture only reaches the error card) |
| Logistics | Performance "Reverse" tab | n/a | no, the tab does not exist on phone |
| Customer | Intelligence (Overview, Acquisition, Retention, Behaviour, Segments, Discounts) | first load, tab, date | yes |
| Customer | Support, detailed card | first load, open | yes |
| Customer | Agent activity | first load, error | yes |
| Customer | map | open | yes ("Loading map" skeleton) |
| COGS | ledger | first load | yes |
| COGS / Packaging BOM | load failure | error | no, stays a status banner (not a card) |
| Packaging BOM | first load | first load | yes |
| Profile | activity, team, tabs | first load | yes |
| Live users sheet | open | open | yes |
| Notifications, Feedback, CN module, Logistics ledger | list | open | yes (via `LoadingLine`) |
| Documents | launcher | n/a | no, static launcher cards, nothing loads |
| NavAI | chat | reply | no, typing dots belong to chat |
| Purchase ledger | embed | open | no, content is an iframe |
| Boot screen | sign-in | app start | no, no layout exists yet |
| In-house product cost | text | n/a | no, static text |

Inline value shimmers (`src/responsive/Skeleton.jsx`) are kept inside cards as in-card placeholders.

## Screenshots

`docs/responsive/mobile_skeleton_shots/` (throttled: each API call held 12 s, shot at 2.5 s, 390 px). `pair_*.png` is main on the left and this branch on the right for 16 pages. Extras: `x_still_loading_8s`, `x_error_card` (every request 500: one card shows the error), `x_tablet_768_loading` and `_before`.

## Pixel diffs (cached API on 3020, fake clock 12 Dec 2026 10:00 IST, DPR 1.5)

Loaded state, main vs this branch, 41 routes x 390 / 360 / 768 x admin and asha (246 images): 228 identical, 18 different.

- 3 routes (Agent activity, CN received, Courier allocation) differ only because the local read-only API has no route for them, so both trees capture an error state. Main shows red text, the branch shows the new error card. That is the intended change, not a loaded-state difference.
- `ads/CRED` (3 images): about 1,150 pixels of a chart line under the bottom nav. Main compared with main on re-runs gives the same difference on a random subset, so it is chart-animation noise, not this branch.
- No other loaded-state differences.

Desktop 1366, admin, new layout and old layout (84 images): differences were small chart-curve pixels (3PL, FTL/PTL, Inward, Sales allocation, Import, Packaging) and the Profile team block (main caught in its loading state, branch already loaded). They move between runs and none sits on a changed file (the desktop Profile code is unchanged), so they are timing and animation noise. No layout shift anywhere. Data files are the same in both trees (same commit).

## Tests, lint, build

- `npx vitest run`: 843 passed, 3 failed. The same 3 fail on main (`navaiPnlConsistency.test.js` x2, `sales/desktop/subTabs.test.js` x1). New tests in `src/shell/skeleton.test.js` (phone shapes, phone-shell flag, veil, reduced motion).
- `npm run build`: passes.
- ESLint on touched files: no file worse than at main.

## Not verified

- CN received loading state in a browser (Supabase is blocked in the local setup); covered by unit test and code reading.
- Real-network timing on a physical phone.

---

# Section D: desktop charts and tables (new layout, 1024 px and up only)

Everything below sits behind `v2on` / `.app-shell.nl` / the desktop-only components. Phone and tablet loaded state is unchanged (see Visual QA). Shots: `docs/responsive/mobile_skeleton_shots/D_*_before.png` / `_after.png` (1366, downscaled).

## D-audit

Method: every desktop route at 1366 (admin, new layout) was scanned in the browser for scroll containers taller than 80 px with hidden content, rupee columns that mix units (Cr / L / K / plain) and tables above 12 rows. Result and what was done:

| Page / card | Finding | Status |
|---|---|---|
| Ads / Channels | 2-line cells, side notes under the name, mixed Cr / L units | FIXED (D2) |
| Ads / Campaigns, Products (Overall, Amazon, all channel tabs) | inner scroll (263 products, 224 rows), mixed units | FIXED: top 10 + View all modal; Spend / Revenue / Net revenue in whole rupees |
| P&L / Product cost trend (Overall, Domestic, Import) | first label collided with the y-axis label, empty margins | FIXED (D1) |
| Logistics / Cost / FTL/PTL: Spend by vehicle type, Cost per trip by vehicle | 20+ thin bars, slanted labels, registration numbers as vehicle types | FIXED (D3, D4) |
| Logistics / Cost / FTL/PTL: Vehicle table | 22 rows with inner scroll | FIXED (D5) |
| Logistics / Cost / FTL/PTL: Lane detail | inner scroll (81 rows), Min / Max in K / L, Avg in plain rupees | FIXED (D6) |
| Logistics / Cost / FTL/PTL: Transporter invoices | inner scroll (268 rows), bold Period, centred Total in L / K | FIXED (D6) |
| Logistics / Cost / 3PL warehouse detail; B2C weight slabs; slab bands; rate drift | `maxHeight` inner scroll | FIXED (top 10 + View all through the shared DataTable) |
| Overview and Sales: Channels table (11 to 12 rows) | 57 px inner scroll | FIXED (cap raised so the rows fit) |
| Logistics / Cost / B2C: Category / Sub-category table | inner scroll (477 of 593 px); rows expand in place | WAITING FOR OK: top-N would break the expand rows |
| Sales: Category mix, Best sellers (456 px cap) | inner scroll of about 200 px, two panes kept equal height on purpose | WAITING FOR OK: needs a design call (fold more rows or taller cards) |
| Sales: Category / Product table (200+ rows), Revenue by channel day by day | inner scroll; the second is a wide day matrix | WAITING FOR OK: Sales detail tables, owned by the Sales round |
| P&L Channels (372/615), Shopify category/product (455/8588), Biggest fixes (388/1363), Product cost Import "Shipments", Packaging "products" | inner scroll | NOT DONE (each is its own table component; needs the same top-N pattern per table) |
| Inventory detail, Slow and dead stock (x2), Inventory cost detail | inner scroll | NOT DONE (Inventory table kit, separate round) |
| Logistics performance "Why shipments go RTO" list | 236 of 573 px | NOT DONE |
| Mixed Cr / L / K units inside one column | found on Overview, Sales, P&L, Customer, Ads watchlist, many others: the app-wide adaptive `₹1.2 Cr / ₹45 L` style | WAITING FOR OK: a global choice (whole rupees vs one unit per column). Fixed only in the tables named in D2 to D6 |

Shared helper added (desktop only): `DataTable` in `src/components.jsx` takes `topN`, `viewAllTitle`, `viewAllNoun`, `viewAllSub`, `viewAllFile`; without `topN` it behaves as before. It reuses `ViewAllModal` (search, sortable columns, sticky header, Export). Changed places: Logistics Cost (vehicle table, lane detail, invoices, 3PL warehouses, weight slabs, slab bands, rate drift), Ads (Campaigns, Products), Overview/Sales Channels (CSS cap), P&L product cost chart, Ads Channels.

## D1. P&L / Product cost analysis trend chart
`src/pnl/pcV2/PcTopV2.jsx`: the line is drawn at the card's real pixel width (no scaled viewBox), left margin 52 px for the y labels, first point inset 26 px so its value label clears the y-axis ("46.0%" no longer sits on "46.0%/45.5%"), right margin only wide enough for the last label. Shots: `D_D1_pc_trend_before/after.png`.

## D2. Ads / Channels table
`src/ads/desktop/AdsTablesV2.jsx` (`ChannelsTable`, rewritten) + CSS in `AdsDesktopV2.jsx`. One line per channel: Channel, Ad spend, vs prev, Share of spend, Sales, vs prev, ROAS, Breakeven, Headroom (with a thin 46 px bar), Cost / order, Orders. Whole-rupee amounts in one style, % with one decimal. Side notes ("ad report lags a day", "revenue includes N estimated days", "one monthly manual figure") are in an info icon next to the name. Myntra and CRED (no breakeven) show a dash with an info icon. Bold Total row. Click-to-expand (clicks, CTR, CPC) is kept. The list has at most 11 rows plus Total, so it is shown whole (no View all).

## D3. Cost per trip / Spend by vehicle type
`src/logistics/costV2/VehicleBits.jsx` (`VehicleBars`), `src/shell/topNOther.js`. Both charts: top 10 vehicle types by trips, the rest as one "Other" bar (last, tooltip lists the folded types); bars sorted by value; horizontal bars 21 px thick with a 10 px gap (measured in the browser), value at the bar end, full horizontal labels on the left (no slanted text). Shots: `D_D3_*`; `D_D3_vehicle_spend_all_months_after.png` shows the "Other" bar with all months selected.

## D4. Vehicle data quality
Classifier `src/logistics/costV2/vehicleType.js`: a vehicle-type value that looks like a registration number (UP78CT9664, MH14LB7237, also with spaces / hyphens), or "0" / blank, is grouped as "Vehicle no. entered (unmapped)" in the FTL/PTL charts, vehicle table, lane detail and invoices, with an info icon ("what it is, fix it in the freight ledger").

Count, from the cached `public/logistics-cost-data.json` (`b2bVehicles`, Apr to Nov 2026, read only):

| Group | Aggregate rows | Trips | Rupees |
|---|---|---|---|
| Registration numbers (9 different, all Nov 2026) | 9 | 9 | 5,59,200 |
| "0" | 1 | 1 | 6,000 |
| Blank / null (Sep and Oct 2026) | 2 | 122 | 8,44,900 |
| Total unmapped | 12 | 132 | 14,10,100 (14.10 L) |
| All vehicle rows in the file | 157 | 3,735 | 5,73,47,150 (5.73 Cr) |

So 3.5% of trips and 2.5% of rupees. For the 9 registration-number trips the `vehicle_number` column of the same invoice holds the vehicle SIZE (for example "32FTSXL"): the two fields were typed the wrong way round in the source, so swapping them in the ledger fixes those rows. (In the latest-500-bills list: 22 bills, 6,43,100.) No data was written.

## D5. FTL/PTL vehicle table
Top 10 by spend + View all (12 types), compact fixed column widths, Total Spend in whole rupees, unmapped row with the info icon. Shot: `D_D5_vehicle_table_*`.

## D6. Lane detail and Transporter invoices
Lane detail: no inner scroll, top 10 + View all 81 (search moved into the modal); Total, Avg, Min, Max all in whole rupees. Transporter invoices: top 10 + View all 268, Period in regular weight, Total right-aligned in whole rupees, Vehicle shows the grouped unmapped label. Shots: `D_D6_*` (incl. the modal).

## Visual QA (section D)

1366 shots were looked at one by one (before and after). Loaded and loading states: the loading skeletons are the page-level ones (other section of this branch) and were not changed by D; checked `D_loading_*_after.png` for Ads, FTL/PTL and Product cost: no layout problem.

| Screen | 1366 | 768 / 390 / 360 |
|---|---|---|
| P&L Product cost trend (Domestic, Overall, Import) | OK (fixed: label collision, margins; before/after shot) | identical to main |
| Ads / Channels | OK (fixed: one line, aligned numbers; before/after) | identical to main |
| Ads / Campaigns, Products | OK (top 10 + View all; after shot) | identical to main |
| Logistics FTL/PTL: Spend by vehicle type | OK (fixed: bar thickness 9 px to 21 px found and corrected during QA) | identical to main |
| Logistics FTL/PTL: Cost per trip | OK (same fix) | identical to main |
| Logistics FTL/PTL: vehicle table, lane detail, invoices, View all modal | OK (fixed: column widths, whole-rupee totals) | identical to main |
| Logistics 3PL / B2C tables with top 10 | OK in the audit scan (no inner scroll); not shot individually | identical to main |
| Overview and Sales Channels | OK (no inner scroll) | identical to main |

Phone and tablet loaded state vs a throwaway origin/main tree (port 5350): 11 routes (Overview, Sales all and Flipkart, Ads and Ads/Amazon, Product cost overall and domestic, Logistics cost Overview, FTL/PTL, 3PL) x 390 / 360 / 768 = 33 images, 32 identical; the one difference (sales/all at 390, 2,541 px) did not repeat when re-captured (main and branch identical), so it is chart animation noise.

## Tests, lint, build (section D)
- `npx vitest run`: 851 passed, 3 failed (the 3 known: `navaiPnlConsistency` x2, `sales/desktop/subTabs.test.js` x1). New tests: `src/shell/topNOther.test.js` (top N + Other), `src/logistics/costV2/vehicleType.test.js` (classifier).
- ESLint on touched files: no more errors than HEAD (`components.jsx` 8 / 8, `LogisticsCostPage.jsx` 9 / 9, others 0).
- NavAI: UI only, no metric, endpoint or definition change, so no NavAI update or canary redeploy.

## Waiting for OK (section D)
1. Global number-format rule (one unit per column everywhere): Cr / L / K mixes remain in most other tables.
2. B2C Category / Sub-category table (expandable rows), Sales Category mix / Best sellers, Sales Category / Product and day-by-day tables: need a design decision.
3. Not done in this pass: P&L Channels / category-product / Biggest fixes, Product cost Import Shipments and Packaging products, Inventory detail / Slow and dead stock / Inventory cost detail, Logistics "Why shipments go RTO".
4. Source fix for the 12 unmapped vehicle rows (swap vehicle type and vehicle number in the ledger).

# D-audit completion (desktop 1024 px and up, new layout only)

Same pattern as D2 to D6: top rows, no inner scroll, "Top N of M" with "View all M" opening the shared `ViewAllModal` (search, sortable columns, sticky header, Export). New shared bits: `src/shell/TopRows.jsx` (top-N list + modal), `src/shell/rupees.js` (`rsWhole`: whole rupees, Indian grouping, minus sign). Shots: `docs/responsive/mobile_skeleton_shots/D2_*_before.png` / `_after.png` and `D2_*_modal.png` (1366).

| Table | What changed | Status |
|---|---|---|
| P&L Overall / Channels | Top 10 channels by gross (was: 372 px inner scroll that hid Offline Sales and more), View all 11; Gross, Net, Ad spend, CM2 and the Total row in whole rupees (was Cr / L mixed), % one decimal; Total row bold, outside top-N, no longer sticky; "Not in the page total" line in whole rupees | DONE |
| P&L Biggest fixes | Top 6 (not 10, see below), View all N modal (CM1 %, S&D %, COGS %, biggest drag, rupee gap); gap in whole rupees; list no longer scrolls; the two cards in the row are equal height (matrix chart made taller, column split 1:1 so "COGS 47.2%" is not cut) | DONE |
| Product cost Import / Shipments | Top 6, View all 115 modal (invoice, supplier, date, status, landed ÷ goods, goods value); value column in whole rupees; row click still opens the shipment drawer | DONE |
| Product cost Packaging / Packaging cost by product | Top 10 + View all (Sub-category and SKU views); rupee per unit column keeps its existing per-unit format (one style already); row click still opens the BOM drawer. With the test data the Sub-category view has 9 rows, so no link shows | DONE |
| Logistics / Why shipments go RTO | Top 10 reasons + View all 16; list no longer scrolls; column header aligned over RTO and Share (the header had 3 cells over a 4-column grid) | DONE |
| P&L product table ("Product P&L", Shopify category / product, 224 rows) | rows expand in place and it has its own filters / column picker / sort | SKIPPED, as instructed (rows expand in place) |

Deviations from "top 10": Biggest fixes and Import Shipments show 6, because each sits next to a card of fixed content (the margin matrix, a 3-row duty list); 10 rows would leave a 200 to 250 px empty gap in the neighbour. Say if you want 10 anyway.

## Visual QA (D-audit completion)

Loading states are the page-level skeletons (not changed here, checked in the skeleton sections). Loaded state, 1366:

| Screen | 1366 | 768 / 390 / 360 |
|---|---|---|
| P&L Overall / Channels | OK (fixed during QA: change badge stuck to the number in the modal; "Not in the page total" text still in Cr / L) | identical to main |
| P&L Biggest fixes + Margin matrix | OK (fixed: sub line "COGS 47.2%" was cut off by the wider rupee text; empty gap under the matrix) | identical to main |
| Product cost Import / Shipments | OK (fixed: 10 rows left a large gap next to the 3-row card, now 6) | identical to main |
| Product cost Packaging / by product | OK (no change needed after the top-10 cap) | identical to main |
| Logistics / Why shipments go RTO | OK (fixed: header over the wrong columns) | identical to main |
| View all modals (Channels, Biggest fixes, Shipments, RTO reasons) | OK | n/a (desktop only) |

Phone and tablet loaded state vs a throwaway origin/main tree (port 5370, now removed together with `C:\wt-skel-main3`): P&L Overall, P&L D2C, Product cost Import and Packaging, Logistics Performance x 390 / 360 / 768 = 15 images, 15 identical (0 differing pixels).

## Tests, lint, build (D-audit completion)
- `npx vitest run`: 851 passed, 3 failed (the 3 known: `navaiPnlConsistency` x2, `sales/desktop/subTabs.test.js` x1).
- ESLint on the touched files: 0 errors, 0 warnings.
- `vite build`: OK.
- NavAI: UI only, no metric, endpoint or definition change; no NavAI update or canary redeploy.

## Waiting for OK (D-audit completion)
1. App-wide Cr / L / K unit choice (unchanged, your call).
2. P&L product table (in-place expand rows), Inventory tables, B2C Category / Sub-category: unchanged, see the D-audit table above.
3. Biggest fixes / Shipments at 10 rows instead of 6 (needs a taller neighbour card or a different layout).


---

# Section C: desktop alignment, skeleton shapes, P&L Blinkit load (desktop only)

Branch `fix/mobile-skeletons`. Phone / tablet (< 1024 px) loaded state is unchanged (pixel check below). Own Vite on 5320, cached API on 3020, fake clock 12 Dec 2026 10:00 IST, DPR 1.5 at 1366. Shots: `docs/responsive/mobile_skeleton_shots/` (`c1_*`, `c2_*`, `c3_*`, `qa_*`).

## C1. Inventory, "Website vs warehouse" and every other side-by-side pair

What changed (`src/inventory/desktop/health/HealthDesktopV2.jsx`, `src/inventory/desktop/shared/ivCss.js`):

- Right title is now "Out of stock on website, in stock at warehouse" (also in the View all window and the export sheet name); the info icon keeps the full definition, now including "the filter to 3+ D2C units in 12 months starts with the next data refresh".
- Subtitles are one line in both cards: "51 SKUs · top 5 by avg sale" and "87 SKUs · top 5 by ready stock".
- Equal header height (24 px, title and subtitle never wrap, the title shortens with an ellipsis and the info icon stays visible), tables start at the same height, "View all" and Export are pinned to the bottom of the card on the same line in both.
- Before / after: `c1_before_1366.png`, `c1_after_1366.png`, `c1_after_1280.png`.

Other side-by-side pairs checked on desktop (measured: height, header offset, table start, footer offset; then looked at each one):

| Page | Pair | Result |
|---|---|---|
| Overview | Top sub-categories / Top states | same height, headers and footers aligned. Table starts differ on purpose (the states card has the region share strip above its table). Left as is |
| Overview | Marketing / Customers | OK |
| Overview | Delivery health / Speed and SLA (one card) | OK |
| Overview | Headline card / December pace + Where gross revenue goes (stacked) | OK (two stacked cards = one headline card height) |
| Sales (Overall, D2C, Amazon, EBO, Flipkart...) | Category mix / Best sellers | FIXED: Best sellers was an inner scroll box that cut off row 8 and hid the footer; the inner scroll is gone, all 10 rows and the footer show, both cards the same height. The Category mix "Share change" header and the Growth pills were cut off ("SHARE CHA...", dots), columns widened |
| Sales | Movers growing / falling, Share by region / West, Expected return / Why customers return | OK |
| P&L Overall | Where the profit comes from / Margin vs size | OK |
| P&L channels | Margin matrix / Biggest fixes | OK (equal height, headers aligned; the matrix caption sits under the chart, not pinned, because the chart fills the card) |
| Ads | headline spend / pacing | OK (side box is a tinted box inside the headline card, aligned at the top) |
| Inventory Health | Live with no stock / Out of stock on website | FIXED (C1) |
| Inventory Health | Slow moving / Dead stock | OK |
| Inventory Sales and allocation | Channels / Categories, Top products / Biggest movers, Avoidable / Stock to place | OK |
| Inventory Inward, Sales and allocation | headline / side box | OK |
| Logistics Performance | Order processing / Order pickup, In-transit / Fulfilment | FIXED: the footnote under each table was at a different height in the two cards (more rows on the left); pinned to the card bottom in both |
| Logistics Performance | RTO ageing / RTO delivery ageing, RTO side split / reasons | OK |
| Logistics Cost (Overview, B2C, 3PL) | headline / spend split, cost per shipment / rate drift, cost by zone | OK (zone chart and zone table have different heights by design, inside one card) |
| Logistics FTL/PTL | vehicle / lane / transporter tables | not touched here (owned by the charts/tables work, section D) |
| Customer (Overview, Acquisition, Retention) | Ad spend / Revenue and LTV, New vs returning / Day of week, Spend and CAC / CAC efficiency, Cohort quality / Cohort size | OK |
| Customer support | the four pairs (drivers / channel mix, first response / SLA, call funnel / hourly, heatmap / orders vs interactions) | OK |
| Agent activity, Courier allocation | no pairs | n/a |

## C2. Desktop skeletons match the page they replace

What changed (`src/shell/Skeleton.jsx`, `skeletonKit.js`, `skeletonCss.js`, `src/DetailGate.jsx` plus one prop on each call site):

- `SkeletonStack` takes a `layout` (tile count, chart height, table rows): `pnl` 5 tiles + 340 px chart + 5 rows, `sales` / `overview` 4 + 340 + 5, `ads` 5 + 340 + 5, `inventory` 5 + 300 + 5, `logistics` 6 + 320 + 5, `customer` 5 + 320 + 5, `support` 4 + 300 + 5, `cost` 4 + 320 + 5, `alloc` 4 + 280 + 5. The real headline cards are 460 to 500 px (tile row 96 + gap + chart about 340), the skeleton is 452 px.
- The skeleton chart is now one full-width bar field: 28 bars spread over the whole card (they were capped at 34 px and bunched on the left), heights scale with the card.
- Table skeleton is exactly 5 rows (plus the header line).
- The P&L page body waits for the detail group (`pnl_detail`) behind a gate. That gate was a single grey card; it is now the same tile row + chart + 5 rows (`DetailGate stack="pnl"`), under the channel strip that is already on screen (`c2_pnl_detail_gate_after_1366.png`).
- "Still loading. Large range" (after 8 s) now sits INSIDE the last card, under the table rows, not below the card. The page-level stack shows one note, not one per card. The customer "this range is not prebuilt" note moved inside the card the same way. Phone / tablet keep their own note below the card (unchanged).
- Pages wired: Overview, Sales (all channels, Return analysis), P&L (all channels, detail gate), Ads, Inventory (Health, Sales and allocation, Inward), Logistics Performance (Forward, Reverse), Logistics Cost (all tabs), Courier allocation, Customer (all tabs), Customer support, Agent activity (own scorecard card, unchanged).

| Page / tab | Skeleton before | Skeleton now | Checked |
|---|---|---|---|
| Overview | 4 tiles, bars capped, one wide table | tiles + full-width chart + 5 rows | yes (before / after sheet a) |
| Sales Overall / D2C / Amazon / EBO / Flipkart | same | same as Overview | yes |
| Sales Return analysis | same | `sales` layout | yes |
| P&L channel pages (all channels) | 4 tiles + short chart | 5 tiles + 340 chart + 5 rows; detail gate = same | yes (`c2_pnl_*`) |
| P&L Product cost (Overall, Domestic, Import, Packaging) | its own hero + list skeleton | not changed (own component, owned by the Product cost chart work) | looked, close to loaded |
| Ads (overall, per channel) | generic | `ads` layout | yes |
| Inventory Health, Sales and allocation, Inward | generic | `inventory` layout | yes |
| Logistics Performance Forward / Reverse | generic | `logistics` layout | yes |
| Logistics Cost Overview / B2C / 3PL | generic | `cost` layout | yes (Overview, 3PL looked); FTL/PTL and B2C tab loads come from cache and never showed a skeleton locally, same component |
| Courier allocation | generic | `alloc` layout | yes (`c2_courier_alloc_loading_after_1366.png`) |
| Customer Overview / Acquisition / Retention | generic | `customer` layout, slow-range note inside the card | yes |
| Customer support (Overview, Support) | generic | `support` layout | yes |
| Agent activity | scorecard table card | unchanged | yes |

Sheets (loaded | old skeleton | new skeleton, top 1000 px): `c2_pages_loaded_before_after_a/b/c.png`.

## C3. P&L, Blinkit, 1 to 21 Dec vs 10 to 30 Nov stays loading

Measured on the cached local setup (3020, fake clock), cold reload of `/pnl/blinkit` with the range 1-21 Dec set, 3 runs:

| Request | Start (s after reload) | Done | Payload |
|---|---|---|---|
| `/pnl-data.json`, `/pnl-data-lastmonth.json` (static windows, checked first) | 2.1 | 2.7 (both) | window check: 1-21 Dec matches neither the MTD window (1-11 Dec) nor last month, so a miss |
| `/api/bq` phase `fast`, 1-21 Dec | 2.71 | 2.79 | 1.42 MB |
| `/api/bq` phase `pnl_detail`, 1-21 Dec | 2.80 | 2.95 | page body gate (payload not captured; the same group for 10-30 Nov is 9.92 MB) |
| `/api/bq` phase `fast`, 10-30 Nov (previous period) | 2.80 | 3.01 | 1.40 MB |
| `/api/bq` phase `pnl_detail`, 10-30 Nov | 2.80 | 3.64 | 9.92 MB |
| `/api/cogs-monthly` | 2.8, 3.7, 4.8, 5.6 (4 tries) | aborted at once | the cached API has no route for it, so the "Cost sheet couldn't be loaded" banner shows locally only |
| `/snd-rates.json` | 2.8 | 2.9 | 63 KB |

Result: it completes, no error, nothing is retried in a loop. The page skeleton ends when the current range's `pnl_detail` lands (about 3 s after reload) and the previous-period comparison is in about 0.7 s later (3.6 s in total). One run took 13 s while a full-page capture job ran on the same machine. It does NOT reproduce more than 8 s locally.

What the code does: P&L reads two static files first (pnl-data.json MTD and pnl-data-lastmonth.json). A custom range that matches neither goes to `/api/bq` live: `fast` first (headline numbers), then `pnl_detail` (costs, S&D, margins; about 10 MB) for the page, and the same two requests again for the previous equal-length period (10-30 Nov) to fill the comparison deltas. The P&L body is held behind `DetailGate` until `pnl_detail` of the current range is in; the previous period never blocks the page, it only fills the deltas later.

Cause: not a client bug. In production a custom range is four live BigQuery queries (two ranges x fast + pnl_detail), and `pnl_detail` is the heavy one; the code comment on the previous-period loader quotes about 16 s for a live load. The cached local API answers each in under a second, so it cannot show it. Nothing in the client loops, fails or waits on the wrong thing.

What I changed because of it (client only): the wait now looks like the page (C2) and says "Still loading. Large range" inside the card after 8 s, instead of one empty grey box that looks hung.

Waiting for OK (needs API / SQL / job changes, nothing built, nothing run against BigQuery):

1. Draft A, API only (no SQL change): a short server-side result cache for `/api/bq` keyed by (start, end, filters, phase), for example 30 min in the Vercel runtime cache, so the previous-period request and a repeat open of the same range are instant. Touches `api/bq.js` only.
2. Draft B, job: pre-compute the common rolling windows (last 7, 14, 21, 30 days) next to the MTD / last-month files in the nightly P&L job and let `fetchData` use them like `pnl-data.json`. Adds files to `public/` (size to be measured; each is about the size of the MTD file).
3. Draft C, API: split `pnl_detail` so the headline cards (gross, net, units) can render from `fast` and only the cost lines wait; changes what appears when, not any number.
No SQL was run, no table was written.

## Visual QA (section C)

Desktop 1366 (DPR 1.5) and 1280 were looked at in loading and loaded state; phone / tablet shots in loading state were looked at, loaded state by pixel diff against main.

| Screen | Width | State | Result |
|---|---|---|---|
| Inventory Health, Website vs warehouse | 1366 | loaded | fixed (`c1_before_1366` / `c1_after_1366`) |
| Inventory Health, Website vs warehouse | 1280 | loaded | OK (`c1_after_1280`, title ellipsis keeps the info icon) |
| Inventory Health | 1366 | loading | OK (`c2_pages_loaded_before_after_a`) |
| Sales Overall, Category mix / Best sellers | 1366 | loaded | fixed (`c2_sales_bestsellers_before_1366` / `_after_1366`) |
| Sales Category mix / Best sellers | 1280 | loaded | OK, the Export button of Category mix wraps under its toggle (acceptable, listed below) (`c2_sales_bestsellers_after_1280`) |
| Sales, Overview, Ads, Inventory, Logistics, Customer, Support, Inward, P&L Overall and channel | 1366 | loading | fixed / OK (sheets a, b, c; `c2_pnl_loading_before_1366` / `_after_1366`) |
| P&L channel detail gate | 1366 | loading | fixed (`c2_pnl_detail_gate_after_1366`) |
| Still loading note (P&L, Customer) | 1366 | loading, after 8 s | fixed, inside the card (`c2_still_loading_in_card_1366`, `c2_customer_slow_note_1366`) |
| Courier allocation | 1366 | loading | fixed (`c2_courier_alloc_loading_after_1366`) |
| Logistics Performance, TAT cards | 1366 | loaded | fixed footers (`c2_perf_tat_after_1366`) |
| P&L Blinkit 1-21 Dec vs 10-30 Nov | 1366 | loaded | OK (`c3_blinkit_1_21_dec_loaded_1366`) |
| Overview, Sales, P&L, Ads, Inventory, Logistics, Customer, Support | 390 / 360 / 768 | loading | OK, unchanged phone skeletons (`qa_phone_loading_390`, `_360`, `_768`), no horizontal scroll |
| Same pages | 390 / 360 / 768 | loaded | identical to main (pixel check below) |

## Phone / tablet loaded check (pages touched in section C)

Throwaway worktree `C:\wt-skel-main2` at abf3cf8c (the commit this branch started from; same data files), Vite on 5330, this branch on 5320, admin, 390 / 360 / 768, 25 route views x 3 widths = 75 images each side: 64 identical, 11 different on the first run.

- Agent activity and Courier allocation (6 images): the local read-only API has no route for them, both trees show an error state; main shows red text, the branch shows the error card with Try again. Same as the section B finding, intended.
- The other 5 images (Overview 390, Customer Retention 390, Logistics Cost 3PL 360, Cost Overview 768, Cost B2C 768; 800 to 1,600 px on very tall pages): I re-captured Overview and Logistics Cost at 390 / 768 (10 of 10 identical) and Customer and Logistics Cost at 390 / 360 (19 of 20 identical; the one that differed, Customer Behaviour 390, was identical in the first run). The differences move from run to run, so they are chart animation noise. No loaded-state difference traced to this section.

## Tests, lint, build (section C)

- `npx vitest run`: 855 passed, 3 failed, 9 skipped. The 3 are the known ones (navaiPnlConsistency x2, sales/desktop/subTabs.test.js x1). New tests in `src/shell/skeleton.test.js` (layout shape, full-width bars, note inside the card on desktop, note below the card on phone).
- `npm run build`: passes.
- ESLint on the 19 touched files: 364 errors on this branch, 364 at abf3cf8c (all in App.jsx and old files); no file worse.

## Waiting for OK (section C)

- C3 API / job drafts A, B, C above.
- Sales Category mix header at 1280 px: the Export button wraps under the Category / Sub-category toggle. Not changed (cosmetic; fixing it means moving Export into the header on every sales card).
- Overview Top sub-categories / Top states: tables start at different heights (the states card has the region strip). Kept; making them equal would mean adding an empty strip to the left card.
- Product cost skeleton (own component) and the FTL/PTL vehicle, lane and transporter tables belong to the charts / tables work (section D) and were not touched.
- Other inner-scroll boxes elsewhere on desktop were not audited (only the one visible in the Sales pair was removed).

NavAI: no endpoint, metric or definition changed (UI only), so no NavAI update and no canary redeploy.
