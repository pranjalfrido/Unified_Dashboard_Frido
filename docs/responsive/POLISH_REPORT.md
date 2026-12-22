# Polish report: fix/post-revamp-polish

Verification round for the polish branch (feature commits b2f5e9cf, 75908d28, dcbdcf57, 30660bea on top of 7212ff1a). What changed: [POLISH_PART_A.md](POLISH_PART_A.md) (items 1, 4, 7, 8) and [POLISH_PART_B.md](POLISH_PART_B.md) (items 2, 3, 5, 6, 9).

How this was checked: cached API (port 3020, no live BigQuery, no Supabase), fake clock 12 Dec 2026 10:00 IST, Playwright. "Before" = a temporary worktree of origin/main run through the same capture code with the new-layout flag on (the same data files were copied into it so data commits do not show up as differences). "After" = this branch. Desktop shots are 1366 x 768 at DPR 1.5, scaled to 1400 px wide, colours reduced to 256 so the folder stays small (text is slightly soft; the originals are not kept).

## 1. Phone / tablet pixel diff (390, 360, 768) against main

Every page the capture tool knows (14 route groups and their sub-tabs, flag off and flag on), as admin and as the non-admin test person asha, plus the Feedback inbox and Documents pages. About 114 screenshots compared per person.

| Set | Result |
|---|---|
| Admin | 89 of 114 identical on the first pass. The 25 differences were data, not code: the temporary main worktree had newer hourly cache files (e.g. inventory "339 vs 337 SKUs", "Updated 6:48 pm vs 4:48 pm"). After copying the same data files into both trees and re-capturing the nine affected pages, all are identical except Logistics > Cost > FTL/PTL on phone (390 and 360): about 1,400 of 1.1 million pixels differ, spread over the whole page, no layout or height change, visible only as sub-pixel text anti-aliasing (two runs of the same polish code also differ from each other on other pages by the same kind of noise: Cost 3PL phone flag, P&L Product cost tablet). Treated as renderer noise. |
| Asha (non-admin) | Expected differences only: Overview phone 390 / 360 (flag off and on) are 265 px shorter and identical above the Customers card (Customers card gone, Inventory alerts stays); Overview tablet 768: the Customers card is gone and Inventory alerts takes the full width. Three other tablet/phone files differ by 150 to 3,500 pixels with no size change (P&L Product cost tablet, Sales > Shopify tablet, Support overview phone 360 flag), the same anti-aliasing noise class; not investigated further. |
| Feedback inbox, Documents (390 / 768, flag off and on) | 8 of 8 identical. |
| Admin Overview, all widths | Identical apart from the data-status line, see section 4. Ad spend does not exist as a separate phone/tablet section, so nothing else hides there. |

Expected-change evidence (asha, main left, branch right) is in the Overview row of the shots table. Note: asha on main used the old layout on desktop, so no like-for-like desktop "before" exists for non-admins.

## 2. Admin pass and non-admin pass (1366 x 768, new layout)

Three test people (admin, asha, rohan) opened 35 routes and 15 sub-tabs each (Overview; every Sales channel, Return analysis, Amazon SC / VC; P&L and Product cost; Ads; Inventory x3; Logistics Performance fwd/rev, Cost x4, Courier allocation; Customer x6; Support x7; Documents; NavAI).

- Page errors / console errors: none for any of the three (excluding the blocked Supabase calls and the deliberately missing local routes).
- Error text on page: none. The only text match was the legitimate phrase "errors, fully avoidable" in Return analysis.
- Sidebar: admin, asha and rohan all show Overview, Sales, P&L, Ads, Inventory, Logistics, Customer, Documents, NavAI, Inbox (the local test people carry the same page keys, so the top-level sidebar is the same for all three). Inventory > Inward for asha shows "You don't have access to Inventory > Inward" (she has no inward key), same as main.
- Short pages: Inventory > Sales & allocation and Inward need ~20 s to load on the cached server (they are fine after a longer wait); admin P&L > Product cost shows "route not available in local read-only server" because the product-cost route needs credentials (same on main).
- To check by the parent: asha opening `/pnl/product-cost/overall` on main (old layout) showed the full Product cost table (21k characters of text) although her test tabs only have the bare `pnl` key; on this branch (new layout default) she lands on the channel-wise P&L page instead. The new behaviour looks like the intended P&L access split, but it is a visible change for any non-admin who holds `pnl` without `pnl:product-cost`.

## 3. Lint, tests, build

- `npx eslint` on every file changed since 7212ff1a (45 js/jsx files, error and warning count of the committed version vs HEAD): no file has more errors or warnings. Unchanged totals: `src/App.jsx` 349 errors / 29 warnings, `api/bq.js` 8, `src/components.jsx` 8, `src/LogisticsCostPage.jsx` 9 / 1, `src/ProfilePage.jsx` 5 / 2; all other touched files 0. The 11 new files (`api/_overviewGate.js`, `api/_overviewSections.js`, `src/overview/sectionAccess(.test).js`, `src/logistics/costV2/costHatch.js`, `costPartial(.test).js`, `src/logistics/perfV2/CourierTableStyle.jsx`, `src/shell/newLayoutDefault.test.js`) have 0 errors, 0 warnings.
- `npx vitest run`: 89 test files passed, 812 tests passed, 9 skipped, 0 failed.
- `npm run build`: succeeds (existing chunk-size and dynamic-import notices only).

## 4. Before / after at 1366 (every changed chart, table, tile row and drawer)

Item = what was captured; "new" = the feature did not exist before, so there is no before. Images are in `polish_shots/before/` and `polish_shots/after/`.

| Item | Change | Before | After |
|---|---|---|---|
| Logistics > Performance > Forward: Delivery tiles + headline chart | Tiles now RTO %, FASR %, RASR %, Multi-att del, Total attempted (Z-RTO tile out). Chart: RTO % has its own red axis (was RTO x10 on the Delivered % axis), single bars/lines in the standard green ramp. | ![before](polish_shots/before/perf_fwd_tiles.png) | ![after](polish_shots/after/perf_fwd_tiles.png) |
| Logistics > Performance > Reverse: Delivery tiles + chart | First tile is Failed pickup % (reverse is never RTO); other four tiles as forward; own RTO % / failed axis. | ![before](polish_shots/before/perf_rev_tiles.png) | ![after](polish_shots/after/perf_rev_tiles.png) |
| Courier-wise breakdown (Courier pivot, Forward) | Standard detail-table style: regular dark-grey right-aligned numbers, one decimal for % and days, muted group headers, bold sticky Total row, sticky header and first column, single red rule (RTO % above Total), standard pills, View all + Export. | ![before](polish_shots/before/perf_fwd_courier.png) | ![after](polish_shots/after/perf_fwd_courier.png) |
| Courier-wise breakdown: Zone pill selected | Pill selected (it adds Zone as the drill-down under each courier row; the capture shows the collapsed table, expanded drill rows were not captured). Same style. | ![before](polish_shots/before/perf_fwd_pivot_zone.png) | ![after](polish_shots/after/perf_fwd_pivot_zone.png) |
| Courier-wise breakdown: Facility pill selected | As Zone: collapsed table with the pill state; drill rows not captured. | ![before](polish_shots/before/perf_fwd_pivot_facility.png) | ![after](polish_shots/after/perf_fwd_pivot_facility.png) |
| Courier-wise breakdown: Month pill selected | As Zone; the old green/amber/red Month colours are gone (single red rule). Drill rows not captured. | ![before](polish_shots/before/perf_fwd_pivot_month.png) | ![after](polish_shots/after/perf_fwd_pivot_month.png) |
| Courier-wise breakdown: Tier I (narrows the table) | Same style, standard pills. | ![before](polish_shots/before/perf_fwd_pivot_tieri.png) | ![after](polish_shots/after/perf_fwd_pivot_tieri.png) |
| Courier-wise breakdown: COD (narrows the table) | Same style. | ![before](polish_shots/before/perf_fwd_pivot_cod.png) | ![after](polish_shots/after/perf_fwd_pivot_cod.png) |
| Courier-wise breakdown: Prepaid (narrows the table) | Same style. | ![before](polish_shots/before/perf_fwd_pivot_prepaid.png) | ![after](polish_shots/after/perf_fwd_pivot_prepaid.png) |
| Courier-wise breakdown (Reverse) | Same style; Total row no longer shows 0.0d for TATs that do not exist in reverse (shows a dash). | ![before](polish_shots/before/perf_rev_courier.png) | ![after](polish_shots/after/perf_rev_courier.png) |
| Courier-wise breakdown: View all modal | New: shared View all modal (rows read from the table as shown). | new | ![after](polish_shots/after/perf_fwd_viewall.png) |
| Cost > B2C: "B2C courier cost, per month" | Single-series bars #1f5a3d -> #2f7a55 (hover #1f5a3d); part-invoiced month hatched. | ![before](polish_shots/before/cost_b2c_monthly.png) | ![after](polish_shots/after/cost_b2c_monthly.png) |
| Cost > B2C: "Freight spend and unit cost" (6M, no filter) | Bars/lines in the standard theme, cost-per-kg line no longer pale green, Nov (part-invoiced) hatched, axis 11 px / legend 12 px. | ![before](polish_shots/before/cost_b2c_trend.png) | ![after](polish_shots/after/cost_b2c_trend.png) |
| Cost > B2C: same chart with Courier = Ekart (6M) | Line-gap fix: window is the last 6 calendar months, empty slots stay empty, both lines are one unbroken path. Before (reproduced in PART_B): months the courier did not bill were dropped so Apr sat next to Oct and lines ran across the gap. A before screenshot with the filter could not be produced here (the old layout filter control could not be driven by script). | new | ![after](polish_shots/after/cost_b2c_ekart_trend.png) |
| Cost > B2C: top of page | Status text under the title removed; Filters drawer button; vs previous month leaves out the part-invoiced month (30.1% -> 7.4%, now Oct vs Sep). | ![before](polish_shots/before/cost_b2c_top.png) | ![after](polish_shots/after/cost_b2c_top.png) |
| Cost > FTL/PTL: headline card and monthly trend | Bars #2f7a55, hatched part-invoiced Nov, standard axis/legend size. Cached data has no unpriced lines, so the unpriced note is not visible here (tested by rewriting the response, see PART_B). | ![before](polish_shots/before/cost_ftlptl_top.png) | ![after](polish_shots/after/cost_ftlptl_top.png) |
| Cost > 3PL: headline card and charts | Same theme and hatching; unmatched-sites note not visible (none in cached Oct data). | ![before](polish_shots/before/cost_3pl_top.png) | ![after](polish_shots/after/cost_3pl_top.png) |
| Cost > Overview: stacked spend and trend | Hatched part-invoiced months; stacked spend unchanged; header status text removed. | ![before](polish_shots/before/cost_overview_top.png) | ![after](polish_shots/after/cost_overview_top.png) |
| Cost: Filters drawer | New: right-side Filters drawer (was an inline strip / "1 filter" chip). | new | ![after](polish_shots/after/cost_filters_drawer.png) |
| Overview (admin): page header | "Live / updated" status text removed from the header. Everything below the header is pixel-identical for admin. | ![before](polish_shots/before/overview_header.png) | ![after](polish_shots/after/overview_header.png) |
| Overview (asha, non-admin: Overview + Inventory page) | New layout with Sales, Logistics and Stock position only. Ad spend and Customers are not drawn, not fetched, and leave no gap. (No before: on main the new layout was admin-only, non-admin saw the old layout.) | new | ![after](polish_shots/after/asha_overview.png) |
| Ads > Overall: charts | Chart theme: single bars #2f7a55, standard axis/legend size. | ![before](polish_shots/before/ads_overall_top.png) | ![after](polish_shots/after/ads_overall_top.png) |
| Sales > Amazon > Vendor Central: Accounts table | vs-previous column hidden while no previous-period data exists (with an (i) note) instead of a column of dashes; Total Return % is revenue-weighted. | ![before](polish_shots/before/sales_amazon_vc_top.png) | ![after](polish_shots/after/sales_amazon_vc_top.png) |
| Sales > Return analysis: charts | Chart theme; cancellations-by-days bar uses the standard single-series green. | ![before](polish_shots/before/sales_returns_top.png) | ![after](polish_shots/after/sales_returns_top.png) |
| Customer Intelligence > Overview: charts | Chart theme / % axis rules. | ![before](polish_shots/before/customer_overview_top.png) | ![after](polish_shots/after/customer_overview_top.png) |
| Customer Intelligence > Acquisition: charts | Chart theme. | ![before](polish_shots/before/customer_acquisition_top.png) | ![after](polish_shots/after/customer_acquisition_top.png) |
| Inventory > Inward: charts | Chart theme. | ![before](polish_shots/before/inventory_inward_top.png) | ![after](polish_shots/after/inventory_inward_top.png) |
| Customer Support > Overview: charts | Chart theme (the sub-tabs rendered one long page in this capture, so only Overview is shown). | ![before](polish_shots/before/support_overview_top.png) | ![after](polish_shots/after/support_overview_top.png) |
| Feedback inbox: filters | Four inline selects replaced by one Filters button that opens the shared right-side drawer. (The local server has no feedback route, hence the red error line; same before and after.) | ![before](polish_shots/before/feedback_inbox.png) | ![after](polish_shots/after/feedback_inbox.png) |
| Feedback inbox: Filters drawer | New: shared right-side drawer. | new | ![after](polish_shots/after/feedback_filters.png) |

Notes on the shots:

- Support > Volume / Speed / Calls / Demand / Pending render the same long page as Overview in this capture, so only Overview is shown. CN received differs from main only in the header (status text gone).
- The B2C unpriced-line note, the FTL/PTL unpriced note and the 3PL unmatched-sites note cannot be reproduced on the cached data (no unpriced lines); they were verified in the previous round by rewriting the API response (see PART_B). B2C still has no note because its API does not return the count.
- Courier-wise pivots: Tier / COD / Prepaid narrow the table (shown). Zone / Facility / Month are drill-down levels that appear when a courier row is expanded; those expanded rows were not captured (the scripted row expand did not open them), so only the pill state is shown.

## 5. Other findings from this round (not fixed)

- Developer-style subtitles are still on the Cost trend charts: "bars = total spend (left axis) · lines = cost per unit (right axis)" (B2C), and the equivalent on FTL/PTL and 3PL. PART_B removed the other ones named in item 9; these were not in that list, so decide whether they should go too.
- "Live" chip in the header: the admin "N live" users chip (a different feature) is still present, as intended; only the "Live · updated ..." data-status text was removed.
- Things I could not check: real (deployed) API responses, non-admin sessions with real permission rows, tablet/phone with the new-layout flag for non-admins on main (old vs new layout is not like-for-like).
