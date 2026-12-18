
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
