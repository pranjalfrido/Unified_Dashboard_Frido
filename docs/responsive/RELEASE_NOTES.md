# Desktop revamp — release notes (draft, `revamp/desktop`)

## Release gate: speed on a production build (applies to every remaining phase and to the final merge)

Before any merge to `main`, every page is measured on a production build (`vite build` + `vite preview`), old layout vs new layout, same range, cold and warm: **time to first numbers, fully loaded, number of API calls, MB downloaded.** No page may be slower than it is today. If one is, it is fixed before the release; the numbers go in this file and in `SPEED_BASELINE.md`. Pages: Overview, Sales (all tabs), P&L (all tabs), Ads, Inventory, Logistics, Customer, Product Cost. The check is run by `.revamp-perf.mjs` against the preview server (not the dev server, which is slower and differs).

## Live numbers that change with this release

### Corrections found while building the P&L desktop layout (14 Dec 2026)

**1. D2C net revenue on Sales and Overview: International was counted about 1.8 times (fixed in `api/bq.js`).** The D2C row adds International's GST-free amount to the net, but the same amount was also left inside the GST ratio, whose base is India-only gross. The previous-period figure never had this. Same data fetched at the same time, old code vs fixed code (only D2C changes, every other channel identical):

| | Before | After | Change |
|---|---|---|---|
| D2C net, 1–11 Dec | ₹8,87,53,397 | ₹8,87,49,182 | −₹4,215 |
| D2C net, 1–30 Nov | ₹22,68,11,499 | ₹22,68,08,959 | −₹2,540 |
| Overall net (sum of channels), 1–11 Dec | ₹17,33,25,601 | ₹17,33,21,387 | −₹4,215 |
| Overall net, 1–30 Nov | ₹43,77,47,982 | ₹43,77,45,442 | −₹2,540 |

NavAI: no copy of this formula exists in `frido-data-connector/` (checked); it reads the dashboard numbers, so it follows after the next deploy of the API.

**2. P&L Offline net: credit notes now taken off at their ex-GST value, like Sales (fixed in `src/pnl/PnLPage.jsx`).** The credit-note data has both `cn_rev` (incl. GST) and `cn_exc_rev` (excl. GST). Sales used the ex-GST one. The P&L deducted the incl.-GST amount and converted it at the sales GST rate, which over-deducts because credit notes carry more GST (~13.7% vs ~7.8%). P&L Offline rows are now scaled to Sales' Offline net (the same `netScale` every other channel already uses), so the Offline tab, the P&L Overall row and Sales agree. Applies to the old layout and the phone as well. 1–11 Dec, Offline Overall: net ₹1.59 Cr → ₹1.60 Cr, GM 44.2% → 44.5%, CM1 37.5% → 37.8%, COGS 55.8% → 55.5% of net; the "CM1 below 30%" watchlist impact −₹1.97 L → −₹1.91 L; 132 of 135 product rows move (net +0.4%, margins 0.2–0.7 pt). B2B and Stockist move by 0.1–1.4 pt on the ▲/▼ badges only; MT GT and Miscellaneous unchanged.

### Order count and AOV (14 Dec 2026) — commit `1f572e50`

**The live order count and the AOV change.** Amazon Vendor Central and the quick-commerce channels (Blinkit, Zepto, Instamart) give units sold, not orders, so for those channels the order count is now the units sold (Suraj's decision). Revenue, net, returns and units do not change.

| | Before | After |
|---|---|---|
| Overall orders, 1–11 Dec | 1,17,363 | 1,32,905 |
| Overall AOV, 1–11 Dec | ₹1,961 | ₹1,731 |
| Amazon orders (Overview row) | 28,292 (incl. ~10,456 Vendor Central line ids) | 41,071 |
| Amazon Vendor Central view | 0 orders (old layout) | 23,568 orders = units |
| Blinkit / Zepto / Instamart orders | 2,923 / 599 / 480 | 5,476 / 795 / 494 |

Order ▲/▼ on the new layout and the phone Overview now compare with the previous period counted the same way; the old layout's order / AOV ▲/▼ are hidden. NavAI has to be updated and redeployed to match (see `ORDER_COUNT_CORRECTION.md`). Full detail and the per-channel evidence: `docs/responsive/ORDER_COUNT_CORRECTION.md`.

### Speed (14 Dec 2026)

Sales page downloads 32.5 MB instead of 42.2 MB on load (7 → 5 calls), no duplicate request, in-flight requests are cancelled when the range or filters change, Region / City tier / State / City filters no longer disappear while loading, Logistics no longer loops when its data is missing. Numbers are identical. See `docs/responsive/SPEED_BASELINE.md`.
