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
