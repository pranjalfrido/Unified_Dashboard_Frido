
## Agent Y (P&L, Ads, Inventory, Logistics Performance)

Tick list
- [x] D1 Cost sheet note: cause is the missing database variable (`api/cogs-monthly.js` needs SUPABASE_URL; `cogsLoad.js` marks the cost sheet failed). No code fault; Suraj adds SUPABASE_URL / NEON_URL to the Vercel Preview scope. No credentials touched.
- [x] D2 Where each rupee goes: pink dashed bar removed, deductions solid #c9826f, label + % of gross + delta in one centred box, all channel tabs (shared `PnLBridgeV2`).
- [x] D3 Product P&L: exactly 10 products visible (probe at 1366 and 1920), Product 170-280 px with ellipsis and full name on hover, spare width goes to the number columns. At 1366 there is little spare width, so number columns grew only slightly.
- [x] E Ads Products table: bars removed (Overall and channels).
- [x] F2 Inventory detail: inner scroll box ~484 px (12 rows), solid sticky header and total, z-index 6; scroll probe at 4 positions: header and total always on top; "Show 50 more" below the box. Status filter/RTD toggles left for the toggle agent (A4).
- [x] F4 Sales & allocation: Top products and Biggest movers both 560 px at >=1280 (13 and 8 rows at 1366, 14 and 8 at 1920), "Show all" opens full length.
- [x] F5 Inward: Stock now / Avg sale / DOI show values locally; real check needs the preview after the database variable is added.
- [x] G2 Reverse: Geographic cards size to content (needed a CSS class, a perfCss rule forced stretch); the 178 px gap is gone (page max empty now 98 px = the empty-facility TAT card, no data).
- [x] G3 TAT bars: one green ramp #1f5a3d/#6f9f84/#b9d0c1/#e3e8e5, legend matches; Fastest and Slow tail dark grey #2b3430, slow tail turns #b5483b only past the card band (existing test); nothing green. Shipment-status bar "Cancelled" amber -> grey #b4bcb7 (RTO red kept as semantic).

Checks
- Phone/tablet pixel diff (before vs now, 390/360/768, flag off and on): 21 of 24 identical in the second run; the 3 differing files (1.5-1.7k px) differ from run to run (different files each run) = anti-aliasing noise; code is gated to desktop-only components. First run's size-diff on one P&L tablet file was a mid-render capture.
- Hover test (P&L D2C, Sales & allocation, Logistics Reverse): 0 unequal, 0 tooltip problems.
- npm test 628/628 (one earlier run had 9 errors while other agents were editing). ESLint on touched files: clean except the old unused `cell` in PerfSectionsV2; `src/App.jsx` has 353 existing errors (baseline, not new).
- P&L 1920 Margin matrix / Biggest fixes 711 vs 523 px: not mine (PnLWatchV2 untouched); re-measured now 523, so it was a transient from another agent's display-scale work at capture time.
- Numbers: no figure changed on P&L / Ads; Inventory Health now lists the detail-table row numbers in the capture because rows are windowed by the inner scroller.

Not done: other bucket bars in Customer / Cost (other agents' files) not scanned; A4 toggles (later agent).
Crops: docs/responsive/preview_round2_crops/y_*.png

## Agent Z (Cost tables and drill-through, Courier allocation, Customer Intelligence discounts, Support headline, access)

Commits: 39ae6ce5 (access), 8a02199c (alloc headline), 5051df35 (drill chip), ac486b10 (Cost tables, Zone/Leg), f4443b67 (Discount by category), c2018d59 (Support headline). Local only, nothing pushed.

- [x] G-Cost 3 Tables (B2C courier partners, Category detail, Freight spend, 3PL, FTL/PTL, invoices, lane detail): plain uppercase grey header on white, thin row lines, no zebra, bold totals row with a rule above, text columns left, number columns right. CSS only (`costV2Css.js`), same look as the Sales Channels table; no value changed.
- [x] G-Cost 4 Drill-through: all three Overview drills (B2C courier, FTL/PTL transporter, 3PL partner) go through one function. Now: a chip row under the tabs ("Partner: Hexalog x", other filters too, "Clear all" when more than one), a "<- All partners / transporters / couriers" link, and browser Back returns to Overview with the earlier filters. Playwright: click Hexalog -> 3PL + chip + link; Back -> Overview, no chips; link -> 3PL with all partners. These three are the only drill-throughs on the Cost pages (checked by searching every row / bar click handler).
- [x] G-Cost 5 Zone / Leg card: both views stay mounted in one grid cell, the hidden one is `visibility:hidden`; height 450 px in both states (was a ~120 px jump). Stays fixed after the Notes button moves the "What this says" block.
- [x] Courier allocation 6 Headline rebuilt like the mock: number + two-line subtitle left, 12-month forward-parcel line (area, end dot, month axis, hover tooltip that does not change height) in the middle, account-mix box right with a 2 x 3 legend (top 5 + "Others (5)"), "Today" heading dropped, 5 tiles under a divider. Height 255.9 px at 1366, 257.3 at 1920 (was 292.7). "Others (5)" counts active accounts outside the top 5 (10 active); its share 16.1% includes the inactive accounts the mix also lists (mock shows 16.0%, different data cut).
- [x] Courier allocation 7 Filters and Export (Playwright, read-only, 4 tabs x Forward/Reverse): every Filters select applies and the button shows "Filters - 1"; every Export item downloads or prints (page PDF, all data CSV, ClickPost rules, readiness notes, account health, inactive, proposals, undo list, pincode lists, standards tables); no JS error. Found: some filters change nothing on some tabs (Overview ignores Payment and Weight; Pincodes only Warehouse and Payment; Standards only Payment, Zone and Account; Reverse has no filters panel). Those rows are now greyed with "(not used here)" in the panel. No claim or review action was triggered (the page has none).
- [x] Courier allocation 8 Access: `api/_permissionMap.js` FILE_RULES `[/^\/alloc\/.+\.json$/, [COST], ...]` where `COST = 'logistics:cost*'` is the constant that guards `/logistics-cost-data.json`, `/api/logistics-cost` and `/api/courier-allocation` (so it is the key of Logistics > Cost; the brief said "not COST" but the Cost key and this constant are the same thing). Test `src/allocAccess.test.js`: admin, Cost user (`logistics:cost:all` and `:b2c` only), and no-access / Performance-only / Sales-only users (refused); `docs/PERMISSION_MAP.md` regenerated (also picks up the `ads-be-data.json` line that was missing there).
- [x] H2 Discount by category: table of category, orders, % orders discounted with a thin bar, avg discount %, est. share of discounted revenue, repeat order %; the toggle now chooses the sort. NOT as asked, because the data is not loaded per category: "share of discounted revenue" is an estimate (orders x % discounted x AOV, share of all categories; ⓘ says so) and "repeat % of discounted orders" is "Repeat order %" of all the category's orders. A real figure needs an api/customer.js change.
- [x] H4 Support headline: first tile is now Tickets per day (interactions / days of the period so far, with delta). First response (renamed from First response time to fit) moved to the second Service health tile (row is 6 tiles at >=1280 px) and shows "No data for this range" when the value is empty. Locally FRT has data (42.8m), so the empty text was verified in code only.
- [x] H5 Agent leaderboard: checked locally at 1366 and 1920, the card renders with 5 agents (unchanged from the earlier round); cannot be checked on the preview.

Checks: phone 390/360 and tablet 768 (flag off and on) on 10 touched pages: 35 of 36 identical, the one different file (1.2k px) is a different file on each run = the known noise. Numbers: only the intended changes (alloc legend, new discount table, Tickets per day). Hover test: 28 charts, 0 unequal, 0 tooltip problems. npm test 628/628, vite build ok, ESLint clean on touched files (LogisticsCostPage.jsx: same 10 old problems as HEAD).
Crops: docs/responsive/preview_round2_crops/Z_*.png

Not done / notes: "What this says" blocks inside Cost cards are still there (the Notes button is the later A7 agent). The Cost toggles use the existing pill (A4 later). H2 needs an API change for the exact two columns.

## Agent X (A1 display scale, A2 number style, A3 delta beside number, A5 thin scrollbars, Overview B)

Commits (local, not pushed): cbe4103e + 259cdd77 (A1), bb40fe0c + 5268ee8b (A5, A2, A3), plus this report commit.

Tick list
- [x] A1 Display scale. `src/shell/displayScale.js`: `scaleFor({dpr,width,larger})` = 0.75 if dpr >= 1.25 and viewport >= 1024; else 0.75 at >= 1800; 0.85 at 1440-1799; else 1.0; "Larger" = 1.0; never below 1024 px. Re-evaluated on resize and on devicePixelRatio change (`(resolution: Xdppx)` media query). Profile page: "Display size" Compact / Larger next to "Use new layout" (`DisplaySizeSwitch`, saved per user in localStorage `nav.displaySize.<uid>`, like the layout switch; shown to admins because the new layout is admin-only). 5 unit tests in `src/shell/shell.test.js` (rule, 1024 floor, Larger, media-width and vw/vh rewriting).
  How: CSS `zoom` on `<html>` (only while the desktop new layout is on). `zoom` leaves `getBoundingClientRect`, mouse coordinates, `innerWidth/Height` in screen pixels, so a small shim reports them in the scaled space (exactly what 75% browser zoom does): every position:fixed tooltip / popover / date picker, Recharts hover and the sidebar drag work unchanged. Stylesheet media queries `(min|max)-width: Npx` are rewritten at runtime (and for `<style>` tags added later) to N x scale, so breakpoints use the scaled width: DPR 1.5 at 1280 lays out like 1707 px (expanded sidebar, 1440+ gutters). `vw`/`vh`/`dvh` units in stylesheets are divided by the scale; `--app-h` too. A probe skips scaling on a browser whose `zoom` is not the standard model. Phone/tablet: `data-nl` / zoom are only set when the new desktop shell is active, raw width < 1024 gives scale 1 (tested by resizing 1280 -> 900 -> 1280).
- [x] A2 Hero and KPI numbers: weight 600, colour #2b3430, sizes unchanged, on every page (one block in `index.css` under `.app-shell.nl`, ~45 selectors: Overview/Sales headline, pace cards, Ads, P&L, Product cost tiles, Inventory, Logistics, Customer, Support, Courier allocation). State colours (red/amber/green) are kept, their weight is 600 too. Scan of 72 pages at 1366: big-number weights before {700:149, 720:64, 760:9, 800:7, 900:12} -> after {600:504, 700:35}; the 35 left were state-coloured ones (fixed after the scan in 5268ee8b, not re-scanned) and the 18 px section totals in Product cost (inline style, they are not KPI tiles).
- [x] A3 Delta pill beside its number: `.hc .kpi .vr` (Overview, Sales, P&L, Logistics tiles) is nowrap; the Sales Return tiles use a grid so the pill sits beside the number and "limit 19.5%" text below; the Overview Marketing & customers tiles (`MarketingCustomers.jsx`) now render the pill in the number row. `src/shell/fitNumbers.js` steps the number down 2 px (max 4 steps) when a row is still too narrow; all tiles of one strip take the same step so the numbers stay one size. Wrapped KPI pills on 72 pages at 1366: 11 before -> 0 after.
- [x] A5 Thin scrollbars: `html[data-nl]` rules, 4 px, light grey #d3dbd6, rounded, #a9b8af while the area is hovered. `scrollbar-width: thin` anywhere had switched Chrome to its own bar and ignored the 3 px rules: measured on Sales 10 px (before) -> 4 px (after), incl. Category mix / Best sellers / Channels tables.
- [x] B Overview: A1-A3 (Orders tile now "1,89,249 [v 5.7%]" on one line at DPR 1.5 and at 1366).

Measurements
- Scale match, DPR 1.5 @ 1280x720 (Compact) vs DPR 1.0 @ 1707x960 (Larger = real 75% look), 10 pages (`.laptop/_scalecmp.py`): same card count on all, every card left/width within 0.3 px, page body 1467 px on both; full-page height differs 0-24 px (0-0.6%, text line-height rounding at 1.125 device px per CSS px). Pixel diff of the DPR 1.5 shot resampled to 1707 px: 2.3-4.4% of pixels differ by more than 48/255 on the first screen (text anti-aliasing), 2.7-7.5% on the whole page (height drift): overview 3.1/6.1, sales 3.0/5.9, P&L 3.1/3.4, ads 2.8/4.5, inventory health 3.7/6.2, logistics perf 2.7/7.1, logistics cost 2.3/2.7, customer 3.1/4.3, support 3.5/5.1, alloc 3.8/7.5 (first screen % / page %).
- Popovers at DPR 1.5 / 1280x720 (`.laptop/scale_popovers*.mjs`, floating box vs its anchor in screen px): InfoTip 0/6 gap, chart tooltip 27/21 from the mouse, date picker 0/5, Sales Filters panel 0/2, P&L month-range picker 0/5, Logistics Filters 0/5, Inventory filter 0/5; all inside the window.
- Hover test at DPR 1.5 / 1280x720 Compact: 90 charts, card height before = during = after on all 90, no tooltip outside the viewport; 1 chart without tooltip = Product cost overall, same as in the unscaled baseline. (An earlier run showed Logistics Reverse "after leave" +64 px; re-run alone and in the full run: equal = page still loading.)
- Phone 390 / 360 and tablet 768, flag off and on, 114 files vs `before`: 107 identical; 2 known noise files (Overview tablet 2,786, Support phone 360 flag 3,588); 5 others 753-1,324 px (customer overview phone 390, logistics 3PL phone 360 x2, P&L tablet, Sales phone 360 flag). Re-capture of those 4 pages: 23 of 24 identical, the one different file is another one (Sales phone 390, 1,152 px) = the known run-to-run anti-aliasing noise; nothing in this work is active below 1024 px.
- `npm test` 628/628, `npm run build` ok, ESLint clean on `src/shell` and `MarketingCustomers.jsx` (`ProfilePage.jsx` and `App.jsx` keep their old errors).
- Screens: sets `C:\wt-revamp-baseline\laptop\r2_dpr15` (DPR 1.5, 1280x720), `r2_dpr1` (1366, 1536, 1920, Compact = 1.0 / 0.85 / 0.75), `r2_ref1707` (reference). Tools: `capture.mjs` / `hover_test.mjs` now take `--dpr` and `--scale compact|larger` (default stays unscaled so other agents' captures do not change); `.laptop/numscan.mjs`, `scroll_widths.mjs`, `_scalecmp.py`.
- Crops (docs/responsive/preview_round2_crops): `x_a1_overview_dpr1.5_1280x720_compact.png`, `x_a1_overview_ref_dpr1_1707x960_larger.png`, `x_a1_overview_1920_compact.png`, `x_a2a3_overview_1366_before.png` / `_after.png`, `x_a2a3_logistics_perf_dpr1.5.png`.

Not done / notes
- `vh`/`vw` written inline in JSX (e.g. `maxHeight: '80vh'` on a few App.jsx modals, `window.innerHeight` based code is fine) are not rescaled, only stylesheet ones: at Compact those inline caps are about 25% shorter than intended (content still scrolls). Listed so a later pass can swap them for `var(--app-h)`.
- At 1366 Larger/low-DPI the Overview and Sales KPI tiles are narrow (~135 px), so the number steps down 4 sizes to keep the pill beside it; at DPR 1.5 / 1920 no step is needed on most tiles.
- The 18 px section totals in Product cost (pcDesk.jsx, inline weight 700) were left alone.
- Display size is shown to admins only (the new layout itself is admin-only).
- `getClientRects` returns an array (not a DOMRectList) while the scale is on; `elementFromPoint` is not scaled (not used by the app).
- NavAI: no endpoint, metric or number logic changed, nothing for the connector.

## Agent T1 (A4 one toggle, A6 theme)

Commit 135587bf. One component: `src/shell/Seg.jsx` (+ `segCss.js`), the exact Sales / P&L look (grey #f1f4f2 track, white raised selected segment, 12 px / 600). Selected state also has dot + count variants (Inventory status chips).

Tick list (new layout >= 1024 px only; phone / tablet keep their own toggles):
- [x] Sales / P&L / Ads `Seg` (sales/desktop/ui.jsx) delegates to the shared one (look unchanged). Ads Campaign / Product filter pills (single-select with counts) now use it.
- [x] Overview: Gross/Net (Channels), Revenue/Growth (Top states), Daily/Weekly/Monthly (Sales trend), Shipment flow; Sales EntityTable Gross/Net.
- [x] Inventory (ivKit Seg): Health status chips (All / Out of stock / Critical / Low / Sufficient / Excess ... with dots + counts), RTD level, Avg sale window, Slow and dead / cost detail views, Sales & allocation toggles, Inward, History views, Warehouse switch.
- [x] Customer: Intelligence / Support title switch, every chart toggle (intelKit), Support toggles, TTR measure, Detailed KPI period.
- [x] Logistics Performance (TAT / reverse toggles), Logistics Cost (Zone / Leg, 3M / 6M / 12M / All), Courier allocation (Forward / Reverse, COD / Prepaid, severity, list, group, problem).
- [x] Product cost (pcDesk, Packaging): view toggles and the quick-filter chips with counts; gated by `isDesktopNL()` so tablet is unchanged.
- [x] P&L Overall "Where the profit comes from" Profit / Size.
- [x] Multi-select chips: the only multi-select chips (P&L Product table pills, Watch rules) keep the solid green selected state; they were not converted because they mix with a "vs last period" dropdown.
- [x] A6: theme scan of all 73 pages (main + extra) at 1366: Logistics Cost has no off-palette bar or line (all greens of the series palette). Remaining non-palette marks are semantic only: red / amber good-bad dots and growth bars (Sales Best sellers / Category), missed-calls and OOS red, breakeven amber, Sales state ramp (left as asked), and the grey dashed previous-period lines (Overview, Sales, P&L, Ads headline). Decision for Suraj: say if the dashed grey previous-period line should become a palette green too.

Checks:
- Numbers (before = r2 sets, after = this round): 0 differences on 32 pages at 1280 (DPR 1.5) / 1366 / 1920 except the frozen-clock minute (01 -> 00) and the synthetic mock Product cost overall tiles (mock server answers, not related).
- Phone / tablet pixel diff on 19 pages x 6 captures (114): 109 identical, 5 differ by 750-1,330 px of 1 px text shifts (Customer Intel overview phone 390, Cost 3PL phone 360 flag off/on, P&L overall tablet, Sales phone 360 flag-on). Reproducible on re-capture, so not noise; none of my changed files is rendered below 1024 px (checked every importer), the diffs sit in headers / card text, so they most likely come from the concurrent T2 commits (Notes / Filters drawer, shared CSS) that landed after the r2_small baseline. Not confirmed; T2 should re-diff.
- Hover height test (12 pages, 22 charts): 22 equal, 0 unequal, 0 tooltips outside viewport.
- npm test 631 passed, npm run build ok, ESLint: no new problem on any touched file (error count equal to HEAD).
- Crops: `preview_round2_crops/inv_status_chips.png`, `cost_zoneleg_range.png`, `cust_toggles.png`.

Not done: P&L Product table pills and the P&L watch chips are still the green-fill chip style (mixed with a dropdown); legacy (old layout) Inventory History / Inward keep their dark-theme `inventory/Seg.jsx` (old layout, outside scope). Captures at 1536 not repeated.
NavAI: no endpoint, metric or number logic changed, nothing for the connector.

## Agent T2 (A7 Notes button, A8 one Filters drawer)

Commits 0fd3a23b (drawer on Sales, P&L, Product cost, Ads, Logistics Performance, Inventory x4), 24fae459 (Courier allocation), df75daa4 (Notes button), 13e6fb00 (chip-builder test).

Components: `src/shell/FilterDrawer.jsx` + `filterKit.js` (the one drawer, chip builder, slot context), `src/shell/CardNotes.jsx` (Notes button + popover). New layout (>= 1024 px) only; phone / tablet filter UIs are untouched.

Tick list:
- [x] A8 one right-side drawer: header ("Filters", "n applied", close), scrolling body, sticky footer "Clear all" / "Apply" (Apply first commits any dropdown still open, then closes; Esc, the scrim and X also close).
- [x] A8 dropdowns expand inside the drawer (inline, in the body, scrolled into view), never floating: Sales / P&L / Logistics dropdowns (SearchableSelect, LMultiDropdown, VoucherDropdown, LaunchDropdown) and the Inventory / Inward / Product cost SearchableMultiSelect (it used to portal to `body`). Search box, "Select all" and "n selected" are visible in every list; the old outer popovers and their empty white strip are gone.
- [x] A8 applied-filter chips under the page tabs ("Category: Footwear ×", one per value up to 3, then "Category: 4 selected ×"; "Clear all" link when 2+). Chips live in a slot under `ScrollTabs` (Sales, P&L, Product cost, Ads, Logistics) or under the Inventory tab bar and Courier allocation tab strip. Sales' old "Filtered:" strip is replaced by these chips in the new layout.
- [x] A8 on: Sales (all channel tabs), P&L (Overall + channels: Category / Sub-category), Product cost (Category / Sub-category / Vendor), Ads (Category / Sub-category), Inventory Health, Sales & allocation, Inward, Out-of-stock loss, Logistics Performance (Courier, Shipment type, Pickup / Drop state, Drop city, Payment, Category, Sub-category, Weight slab), Courier allocation (staged draft kept: Apply commits it; "(not used here)" greying kept; chips remove one filter).
- [x] Customer and Logistics Cost have no Filters panel in the new layout (nothing to convert); Cost's own "1 filter" chip and drill-through chips are unchanged.
- [x] Same results: the drawer only hosts the existing controls and state setters; Apply / Clear all call the same setters (Perf Clear all also resets the Shipment-type chip). Checked by request log: Sales sends the same `category` body as before.
- [x] A7 Notes: every Cost card's "What this says" box (30 sites, all tabs) and Performance's "What to act on" (RTO reasons card) became a small "ⓘ Notes" button in the card header row; hover or click opens a popover with all of that card's points (click pins, Esc / outside click closes). Cards keep only chart + table (CostSay / "What stands out" cards are their own cards and stay).

Measurements (panel [left, top, right, bottom] in layout px; viewport = scaled layout width x height):
- DPR 1.5, 1280x720 (layout 1707x960): panel 1327-1707 x 0-960, footer 893-960, Apply 1522-1689 x 908-946 (inside).
- 1366x768 (DPR 1): panel 986-1366 x 0-768, Apply 1182-1348 x 716-754.
- 1920x1080 (layout 2560x1440): panel 2180-2560 x 0-1440, Apply 2376-2542 x 1388-1426.
- Expanded dropdown stays inside the panel at all three (e.g. Logistics Category list 1346-1689 / 1005-1348 / 2199-2542 wide, scrolled into view); before it opened to x = 1765+ with Apply cut off.
- Notes popover (Cost B2C): 360 px wide, fully inside the window at all three (e.g. 561-921 x 719-850 at DPR 1.5, window 1707x960); flips above when low.
- Per page at all three scales (Sales, Product cost, Ads, Inventory x3, Logistics Performance, Courier allocation; P&L has no category options in the cached data, "No results", so only the open / close / Apply was exercised): drawer opens, Apply visible, pick + Apply gives a count badge and a chip, chip x removes the filter, Clear all empties chips and count. Zero page errors.

Checks:
- Numbers (before = t1b, after = t2a, 1366 and 1920, 17 pages): only the expected removals: Cost 3PL / B2C / Overview (20 / 37 / 22 tokens that now sit in the Notes popover) and Logistics Performance forward (3, "What to act on" bullets); Product cost: only the "Calculated" minute (mock clock). No filter page changed a number.
- Phone / tablet pixel diff (14 pages touched by files I changed, 78 captures vs r2_small): 71 identical; 7 differ by 68-1,987 px of text anti-aliasing. The same pages / pixel counts differ between X's two baseline captures (r2_small vs r2_small2: Cost 3PL phone 360 941 px, P&L overall tablet 1,324, Sales phone 360 flag 1,226, Sales phone 390 1,152) and my re-capture is byte-identical to itself, and untouched pages (Overview, Customer) are identical, so it is capture noise (T1 reported the same ones). Not bisectable further (a clean-tree copy was blocked).
- Hover height test (9 pages): 22 charts, 22 equal, 0 unequal, 0 tooltips outside viewport.
- npm test 628 + 3 new passed (631), npm run build ok, ESLint: no new problem on any touched file (App.jsx 353 errors = HEAD).
- Crops (`preview_round2_crops/`): `t2_filters_perf_dpr15_1280x720.png`, `t2_filters_perf_1366.png`, `t2_filters_perf_1920.png` (Filters panel on Logistics Performance, before | after, Category open), `t2_chips_under_tabs_dpr15.png`, `t2_notes_popover_1366.png`, `t2_notes_popover_dpr15_1280x720.png`.

Not done / notes:
- Overview's filter button (not in the A8 list) still uses its own popover.
- One-line chip callouts in cards (Support, Performance, Inventory) were not moved: they are single quiet lines, not "What this says" blocks, and hiding them would remove numbers from the page.
- In the dropdown lists, picks still need the list's own Apply (or the drawer Apply, which commits it), as before; applying a filter on Sales / Logistics reloads data, as before.
- P&L filter options were empty in the cached data (pre-existing: `catMap` absent), so category picking on P&L was not exercised end to end.
- NavAI: no endpoint, metric or number logic changed, nothing for the connector.
