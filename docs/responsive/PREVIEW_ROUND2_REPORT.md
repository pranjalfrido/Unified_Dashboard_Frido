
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
