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
