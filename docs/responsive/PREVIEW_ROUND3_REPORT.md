# Preview round 3: report

(Agent G section below; other agents append their own sections.)

## Agent G (global rules A1-A8)

Commits (local, nothing pushed): fa4de115 (rules A1-A8), plus the follow-up commit listed in the hand-off (P&L width revert, Sales matrix columns, report, crops). Branch revamp/desktop.

### A1 Quick filters are pills
One shared component `src/shell/FilterPills.jsx` (CSS in `src/shell/segCss.js`, class `fpill`): the P&L Product table pill look (rounded, count in grey, selected = dark green #1f5a3d with white text, status dot inside the pill). Seg stays for toggles.
Applied to:
- Product cost > SKU cost explorer (All / COGS > 50% / Rising > 10% ...), all four tabs that use `SkuTable`: `src/pnl/pcDesk.jsx` (Domestic, Import, Inhouse).
- Product cost > Packaging: Quick filter row and "Bought vs used" group row: `src/pnl/ProductCostPackaging.jsx`.
- Ads > Campaigns pills and Ads > Products pills (All / Spending at a loss ...), Overall and every channel tab: `src/ads/desktop/AdsTablesV2.jsx`.
- Inventory > Health > Inventory detail: Stock status (dot inside the pill) and RTD level: `HealthDesktopV2.jsx` via `QuickPills` in `ivKit.jsx`.
- Inventory > Health > Inventory cost detail (All / Slow moving / Dead stock): `InventoryCostTable.jsx` (v2 branch only).
- Courier allocation > Alerts severity (All / Critical / Watch / Info) and Proposed rules list (Ready / Needs courier OK / Later): `CourierAllocDesktop.jsx`.
Left as Seg (toggles, not quick filters): Daily/Weekly, Gross/Net, Bars/Table, metric, level, view, range, channel / agent-group pickers, Zone/Leg, Group by. The P&L Product table keeps its own (identical-looking) pills.

### A2 Scrollbar never touches content
`src/index.css` (desktop only, >= 1024 px, `.app-shell.nl`): inline-styled scrollers that had 10 px padding get 12 px; lists get 12 px: Sales Best sellers + Category mix (`.ws .stk`), Logistics Performance reasons list (`.xg-rl`), P&L watch list (`.scr`), Product cost Import shipments and Packaging products lists (`.pc-list`); tables get 12 px on the last column: Ads tables (`.tw.tall`), Inventory detail (`.iv-dscroll`), OOS cost/loss (`.iv-capbody`), P&L product table (`.ptv2 .sc`), Sales entity table (`.ct2sc`). Found with `.laptop/g_scroll_probe.js` on all 14 pages + 36 extra pages at 1366.

### A3 Compact ranked lists (about 25% less vertical gap)
Row padding / gaps: Sales Best sellers (`.ws .bs` 9 -> 7 px, gap 6 -> 4), Top movers (`.mv .row` 10 -> 7), Where the sales came from (`.wh .lr` 8 -> 6), Inventory Sales & allocation Top products / movers (`.iv-slr` 7 -> 5), Inventory segments (`.iv-sgr` 9 -> 7), Customer segments (`.xu-sgr` 9 -> 7), Support driver rows (`.xu-slr` 9 -> 7), Logistics reasons (`.xg-rr` min-height 46 -> 35).

### A4 Names use the space they have
- P&L product tables (every channel, frozen Category + Product): Product column now takes all spare width up to 420 px (was 170-280 and the spare went to numbers); number columns keep their base width (shrinking them clipped "58.0%", tried and reverted). At 1366 the gain is about 30 px; names longer than that still get an ellipsis and a hover title. `PnLProductTableV2.jsx`.
- Sales > Return analysis By product: name cap 250/200 -> 360/270 px: full names at 1280 and 1366 (crop).
- Sales: Entity tables name column 24/26% -> 29/31%; Category mix / Sub-category tables narrower number columns; Category revenue matrix (v2 only) Product 25% -> 30%, Category 11% -> 9% (`App.jsx`, two colgroups, v2 prop only).
- Inventory: detail table widths (sub-category 15 -> 23, Product ID 15 -> 11), Website vs warehouse lists (fixed layout, titles), Inward vendor / SKU / sub-category tables (vendor names 24 -> 33 %, main vendor 14-16 -> 22-24 %).
- Ads: campaign / product name cap 280 -> 420 px.
Not done: Inventory > Out-of-stock loss table (shared columns with the phone/legacy view), a few Inward names still longer than the column.

### A5 Primary buttons white text
Cause: the dropdown "Apply" buttons inside the Filters drawer (dark green background #1f6f5c, dark green text) on every page that uses the drawer. Fixed in `FilterDrawer.jsx` (`.fd-panel [data-fd-apply]`) and `index.css` (`[data-fd-apply]` and any `.nl` element with an inline dark-green background gets white text). Checked: drawer Apply, dropdown Apply, date range Apply, Sales `.btn`, Return analysis Apply, feedback send; contrast probe (`.laptop/g_btn_probe.js`) on 14 pages + drawer: 0 dark-green backgrounds with contrast below 4.5.

### A6 Footers on one line
- Sales > Return analysis > By product: footnote left, Show all 224 right (new `foot` prop on `RTable`): `ReturnAnalysisV2.jsx`. Where to act first already had it.
- Courier allocation > far-warehouse card: note left, "Show all N groups" right (`moreRight` on the local Card).
- Already one line (checked, unchanged): Overview Products / States / Marketing footers, Inventory Website vs warehouse, Inward tables, Sales & allocation, History card, Support drivers / groups.

### A7 Equal heights in card rows
Audit with `.laptop/g_rows_probe.js` (cards whose tops align, side by side) on 14 pages + 36 extra pages at 1366, plus the 14 main pages at 1920 and 1280 (DPR 1.5): the only unequal row was Logistics > Performance > Geographic (forward 462 / 387 / 462, reverse 200 / 462 / 162). Fix: the round-2 "start" alignment removed (`perfCss.js`), the three cards stretch, bars top-aligned. Now equal in forward and reverse. Overview "Sales headline" (465) next to "December pace" (247) is a column of stacked cards, not a row, left as designed.

### A8 Theme
- Ads > Last 6 months: spend #1f5a3d, revenue #5e9a78 on every month (was #8fb8a0); other months dim to 0.8 on hover (was 0.55). `AdsCharts.jsx`.
- Logistics Cost spend bars: no 0.82 fade on the new layout (`LogisticsCostPage.jsx`, gated by `v2on`).
- Sweep (`.laptop/g_theme_probe.js`, 50 pages): remaining reduced-strength marks are the intended ones: Sales state-map ramp, Support heat-maps, Customer retention "fading" cohorts, Return analysis "still coming in" bars (opacity .45), Cost chart palette ramp #c4dccd.

### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (19 pages x 3 sizes x flag off/on, 114 files) vs clean checkout of the commit before this agent | 114 / 114 identical |
| Numbers (1366, 32 pages, numeric tokens) | 0 differences |
| Hover height test (1366, all pages) | 90 charts, 90 equal, 0 tooltip outside viewport (1 chart without tooltip = P&L Product cost, by design) |
| npm test | 653 / 653 |
| npm run build | ok |
| ESLint on touched files | clean (App.jsx 0 errors) |
| Laptop sizes | 1280x720 DPR 1.5 (A6 / A4 crops, A7 audit), 1366 (all), 1920 (A7 audit) |

### Notes
- One cached-server request went live by mistake (a debug script without the fake clock hit /api/bq with today's dates: one read-only SELECT through the existing shim, no writes). All later probes use the fake clock and hit the cache only.
- Crops: `docs/responsive/preview_round3_crops/g_*.png` (before on top, after below).
- Not done / for later agents: B-H tab items; Out-of-stock loss name column.

## Agent T4 (Logistics + Customer Support: G1, G2, G3, H1, H2)

Commits (local, not pushed): 464dfd2c (G1-G3, H1), plus the follow-up commit with the funnel colours, crops and this section. Files: `src/logistics/perfV2/PerfSectionsV2.jsx`, `perfCss.js`, `src/customer/support/supportV2Css.js`, Logistics geo block of `src/App.jsx` (4 lines, v2 only).

### Tick list
- G1 done. Geographic three cards equal height forward and reverse at 1280 (DPR 1.5), 1366, 1920: 467 / 462 / 467 px, first bar at the same offset in all three. Bars: 6 or more rows spread over the card height, fewer rows get a wider gap (22 px). Pickup city shows only the cities the data has (8 forward), so "Other origins" was NOT added (the payload carries the top 10 only, an "other" figure would be a new number). Reverse Drop city (3 rows) and Drop state (2 rows) are still sparse because the data has that few rows: the card is not short, it just has white space under the data.
- G2 done. Left: 100% stacked bar Customer / Order / Courier (greens SERIES 0 / 2 / 3), the three shares and counts under it, then a small bar chart; right: reasons list with side tag (coloured dot), bar in the side colour, count, share; the right column is exactly as tall as the left (list scrolls inside), no empty space; Notes button unchanged; recharts floating tooltip (hover test: 0 height changes). The trend is NOT stacked by side: the page payload has only totals per day / week (byDay / byWeek `rto`), no reason by date. It shows RTO shipments per week (last 8 weeks, by shipment-created week) when the range has 3 or more weeks, else per day (last 14 days; the cached 12 Dec fixture shows 11 days). Draft for a side split (needs api/logistics.js, not done): add `rto_reason_week AS (SELECT DATE_TRUNC(created_date, WEEK) dt, reason_for_last_failed_delivery reason, COUNT(awb) total FROM base WHERE unified_status='RTO' AND reason_for_last_failed_delivery IS NOT NULL GROUP BY 1,2)` and group the reasons with `rtoGroupOf` in the browser.
- G3 done. NDR funnel: five connected centred bars sized by count (linear, min 1.5%), trapezoid connectors, number and % beside each (the % is of shipments for "Hit an NDR", of NDRs for the other three, as before); red only for "Went RTO". Courier table: grouped headers (NDR / After NDR % / Delivered on attempt / Avg days) with alternating subtle column bands, right-aligned numbers, worse-than-total values are soft red pills, new "Recovered" column = small bar of the Delivered % (no number added, the Delivered % next to it is the number). All table numbers identical to before (token compare). Toggle All / COD / Prepaid unchanged (standard Seg). Reverse has no NDR / reasons section, so nothing to mirror.
- H1 done. Channel mix box now stretches from the plot top (top gridline) to the x-axis line: top and bottom equal to the plot area at 1280, 1366 and 1920 (472-674, 488-620, 472-674 px); no floating box. Compact padding and type under 1440 px so the content fits the 132 px plot at 1366 (no overflow).
- H2 done by another agent, commit 66bce488. Verified: First response tile renders ("42.8m", chip, sub-line). At 1366 the sub-line "chat agent · target 15 min" is cut with an ellipsis (full text on hover title); the stale-case line "Thu 17 Dec · latest with replies" is longer and will also be cut at 1366, full at 1280+. Not changed (tile widths are shared).

### A1-A8 on these pages
A1 no table quick filters here (Channel / Agent group / Grain / payment mode / ageing basis are toggles = Seg, left). A2 reasons list keeps 12 px right padding (`.xg-rl`). A3 reasons rows 35 px, Support driver rows unchanged. A4 n/a. A5 no dark-green buttons added. A6 Why card footer is one line. A7 geo and the two ageing cards are equal height; Why / NDR cards are single. A8 series colours from seriesPalette; red only for RTO / worse values; no faded bars.

### Where the rules were applied
Soft-red pills only on the NDR table (the RTO ageing / TAT tables still use red text, left as they were). Funnel / side bar greens come from seriesPalette.

### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (logistics forward + reverse, support overview, support speed, customer overview; 18 png) vs capture before this agent | 18 / 18 identical |
| Numbers (1366) | Logistics reverse and Support: 0 differences. Logistics forward: every table / funnel number identical; only added tokens are the new trend chart's axis ticks and dates (one stray "0%" chart tick differs between runs) |
| Hover height test | forward 3 charts, reverse 2, support 5: 0 unequal, 0 without tooltip, 0 outside viewport |
| npm test | 662 / 662 |
| npm run build | ok |
| ESLint | perfV2 + support: only the pre-existing `cell` unused var; App.jsx 353 errors (unchanged) |
| Sizes | 1280x720 DPR 1.5, 1366, 1920 |

Crops: `docs/responsive/preview_round3_crops/t4_*.png` (g1 forward/reverse, g2/g3 cards, h1 at 1366 and 1920). Probe scripts: `.laptop/_t4el.mjs`, `_t4geo.mjs`, `_t4sup.mjs`.

### Not done / shared needs
- Side-split weekly trend needs the SQL draft above (api change).
- "Other origins" row needs a total-by-origin figure from the API.
- Shared needs: none (no shared component edited).

## Agent T1 (Sales + Return analysis: B1-B3, C1-C3)

Commits (local, nothing pushed): 8ef0b1f4 (drill-down, multi-select, tests) plus the follow-up with picker/toggle polish, crops and this section.

- [x] B1 International out of D2C: NOT built (needs api/bq.js change that moves reported numbers; analysis in B1_INTERNATIONAL_IMPACT.md; waits for Suraj's OK).
- [x] B2 Best sellers: probe on all 13 Sales tabs at 1366 (Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, Offline; International has no list). Every `.ws .stk` has 12 px right padding (scrollbar clear) and every Best sellers row is 7 px (was 9). Blinkit showed no rows in the cache, nothing to check there. Nothing to change.
- [x] B3 Revenue by category, day by day: each category has a ▸/▾ toggle (`DetailSection.jsx`, `catHeatTable` in `channelView.js` now returns `subs` per category). Sub-category rows are indented, same heat colouring (per-row max), Net/Gross/Units and Daily/Weekly/Monthly/Quarterly apply at both levels, and sub-rows add up to their category (test). Product level NOT built: `/api/cat-daily` returns category > sub-category > date only. Missing for the third level: a product (SKU or product name) x date x {rev, units} grain in `api/cat-daily.js` (adds a `product` column to the GROUP BY; roughly 10-30x more rows than today). Not SQL-drafted per instructions. The cat-daily route is not served by the local cached server (503), so the visual check used a synthetic payload via a Playwright route (crop shows synthetic numbers).
- [x] C1 By product footer: one line (G's change), table list unchanged; verified at 1366.
- [x] C2 "Why customers return" product filter: new `MultiPick` (search box, checkboxes, Select all / Clear / Apply, "n selected", per-product order count). Reason table, owner boxes, reason x category grid, takeaways and the total row all follow the selection (`reasonsForProducts`, `pickBySub` in `returnAnalysisAgg.js`; tests added). Check: all products 9,982 orders; two products 4,318, owner shares recalculate. The "vs prev" column shows "—" when products are selected: the API's previous-period reasons are not split by product (shared need below). Info texts updated.
- [x] C3 Same picker for every dropdown on the page: Payment (Where to act first) and the Cancellations sub-category picker now share `MultiPick`. Payment is single-value inside the picker (choosing one replaces the other): `/api/return-analysis` takes one `topProductsPaymentType` string, so several payments would need an API change (`PaymentMode IN (...)`) and `useReturnAnalysis` in `src/sales/returnAnalysisData.js` (shared with phone) to send a list. Picker widened 250 to 290 px, action buttons no-wrap.
- Rules A1-A8 on my pages: pills already n/a (only Seg toggles here), scroll padding / compact rows verified (B2), name widths done by G, nothing further found.

### Checks
| Check | Result |
|---|---|
| Phone / tablet pixel diff (Overall, D2C; 3 sizes x flag off/on; return analysis has no phone entry in the capture list) vs clean worktree of 6a45ec32 | 12 / 12 identical |
| Numbers 1366, 1920, 1280x720 DPR 1.5 (Overall, D2C) | 0 differences |
| Return analysis page text before vs after (1366) | identical except the two dropdown lists (now a picker) |
| Hover height test (Overall, D2C) | 5 charts, 5 equal, 0 tooltips outside viewport |
| npm test | 662 / 662 (new: drill-down sums, multi-product reasons) |
| npm run build, ESLint src/sales/desktop | ok / clean |

### Shared needs
- None for shared components. API needs (not built): product x day in cat-daily (B3 level 3); per-sub-category previous-period reasons and a multi-value payment filter in return-analysis (C2 prev column, C3 payment).
- Crops: `docs/responsive/preview_round3_crops/t1_drill.png`, `t1_pick_open.png`, `t1_why_two.png`, `t1_pay_open.png`.
