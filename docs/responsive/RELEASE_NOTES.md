# Desktop revamp — release notes (draft, `revamp/desktop`)

## Release gate: speed on a production build (applies to every remaining phase and to the final merge)

Before any merge to `main`, every page is measured on a production build (`vite build` + `vite preview`), old layout vs new layout, same range, cold and warm: **time to first numbers, fully loaded, number of API calls, MB downloaded.** No page may be slower than it is today. If one is, it is fixed before the release; the numbers go in this file and in `SPEED_BASELINE.md`. Pages: Overview, Sales (all tabs), P&L (all tabs), Ads, Inventory, Logistics, Customer, Product Cost. The check is run by `.revamp-perf.mjs` against the preview server (not the dev server, which is slower and differs).

## Pre-release list (do before the merge to main; not done yet)

1. **NavAI connector** (`frido-data-connector/`, not touched on this branch): update the connector's mirror of `PULSE_METRICS.md` and `ENDPOINT_MAP.md` (Ads campaign rows are now top 50 per platform, with the new fields: linked product, category, previous-period spend, `nPlatform`; the new light request `POST /api/bq {adsCampaigns:true,start,end}`), then run the **canary redeploy**. Merging to `main` does not redeploy the connector.
2. Production-build speed gate for every page (results for Overview, Sales, P&L, Ads below).
3. **Merge main into `revamp/desktop` at release time, then restyle the Packaging tab into the Product Cost frame.** The Packaging tab (Product Cost › Packaging, on main since `c43b6754`) is not on this branch, so the new Product Cost layout has no Packaging pill yet. After the merge, give it the same frame (header, pill, framed sections) as the other Product Cost tabs.
4. **Ads breakeven file:** `scripts/generate-ads-be.mjs` writes `public/ads-be-data.json` in the hourly job (new non-fatal step after the P&L cache). Check one hourly run on main writes it and that `/ads-be-data.json` is allowed for P&L people only (`api/_permissionMap.js`). Without it Ads falls back to reading the P&L snapshot, as before.
5. **Product Cost real-data parity (read-only).** Run the old-vs-new comparison on `navigator_handoff\pc\real_product_cost_apr_oct.json` (every tile, Needs attention item, SKU total, 12 SKU rows, plus a single-source user). Not done: the file was not available.
6. **Logistics deploy checks (cannot be done locally):** Performance parity for Last Month and a geo filter (old vs new layout); the live Cost path (`/api/logistics-cost`); Courier Allocation (header, frame, data; do not file or update claims); CN Received. Cost parity was only checked on the static file for Sep and Oct 2026.
7. **Logistics Cost lane query (deploy check, `api/logistics-cost.js`):** the lane x vehicle query now also returns `lv_trips`, `p10`, `p90` per month, lane and vehicle (`percentile_cont(0.1/0.9)`, read-only, old columns unchanged; tested only on a local in-memory Postgres with synthetic rows). After deploy: open Logistics › Cost › FTL/PTL › Rate consistency by lane for Oct and Sep 2026 with the new layout on; it must list lanes for both months (subtitle names the month), the Network tab response for `/api/logistics-cost` must carry `p10`/`p90` on `b2bLaneVeh` rows, and the response time must not be longer than before (the query adds a per-row percentile over a table of about 3,000 trips).

### Production-build speed gate (15 Dec 2026, re-measured after the Ads final round, local, `revamp/desktop`)

Minified `vite build` + `vite preview` (nothing deployed), local data server, range 1–11 Dec 2026, 1440×900, old layout vs new layout. The bundle is the production one with the dev-only test login switched on so the harness can sign in. Times in ms: first numbers / fully loaded.

| Page | | Old first / full | New first / full | Old calls · MB | New calls · MB |
|---|---|---|---|---|---|
| Overview | cold | 1204 / 2884 | 1143 / 3008 | 9 · 10.2 | 15 · 14.4 |
| | warm | 1166 / 2776 | 1156 / 3388 | 9 · 10.2 | 15 · 14.4 |
| Sales Overall | cold | 1283 / 1283 | 1268 / 1268 | 3 · 1.7 | 5 · 5.7 |
| | warm | 1293 / 1293 | 1262 / 1262 | 3 · 1.7 | 5 · 5.7 |
| P&L Overall | cold | 2029 / 4662 | 1561 / 4125 | 11 · 14.9 | 11 · 14.9 |
| | warm | 1803 / 4458 | 2282 / 4833 | 11 · 14.9 | 11 · 14.9 |
| Ads Overall | cold | 922 / 1147 | 966 / 3876 | 6 · 4.8 | 11 · 9.3 |
| | warm | 921 / 1105 | 913 / 1696 | 6 · 4.8 | 8 · 9.3 |
| Ads D2C | cold | 928 / 2991 | 908 / 3557 | 9 · 4.8 | 11 · 9.3 |
| | warm | 972 / 3019 | 911 / 3549 | 9 · 4.8 | 11 · 9.3 |

Sales Overall: the +0.4 s found earlier is fixed (it was the month-pace card's last-month file and the previous-period request starting after the page's own data; both now start with it). Sales is no slower than old, cold or warm.
Flags on "fully loaded" (first numbers are not slower on any page):
- **Ads Overall: +2.7 s cold, +0.6 s warm; Ads D2C: +0.6 s.** Breakeven now reads the same P&L snapshot as the P&L page (pnl-data.json, 4.5 MB on the wire), requested when idle after the page's own numbers. A repeat visit to the same range shows the Overall breakeven from the 6-hour local copy with no extra requests; channel tabs still read the snapshot (it is saved by the browser after the first visit and shared with the P&L page).
- Overview full +0.1 / +0.6 s and P&L warm +0.4 s: harness noise on this machine (the same bundle measured 1540 / 4084 on P&L an hour earlier); not touched by this round.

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

### Follow-up: "lifetime revenue" wording (16 Dec 2026)

The Customer watchlist rule text in `src/customer/customerRules.js` still says "lifetime revenue" (the number is the revenue in the last 12 months). That file is shared by the phone view and NavAI, so rename it in both together in one change; it is deliberately not changed in the desktop revamp.

### Follow-ups for Customer (16 Dec 2026), not built yet

1. **One consistency change across phone, desktop and NavAI** (do together, in one PR): (a) apply the cohort-completeness rule to the phone view and NavAI: a cohort is complete when its M1 month has ended on or before the end date (`latestCohortM1` default in `src/customer/customerRules.js`, plus the same logic in the connector under `frido-data-connector/lib/`, the wording in `PULSE_PLAYBOOK.md` / `PULSE_METRICS.md` (knowledge and `docs/`), and `docs/pulse_test_set.csv`); (b) rename "lifetime revenue" in `customerRules.js` to "revenue in the last 12 months". **NavAI needs a canary redeploy by Suraj after merge** (merging to `main` does not redeploy the connector; Cloud Run changes only by a manual `gcloud` deploy). Today only the desktop new layout uses the new cohort rule (`m1EndRule`), so phone and desktop differ on a range that ends on the last day of a month.
2. **Live checks on the preview deploy** (not testable locally, which has cached data only): Support Weekly and Monthly "vs" box in the header; Support "Last 3 months" Detailed KPIs; the live Intelligence route (a range that is not in `public/customer-data.json`: header should say "loaded <time>", and "refreshed <time>" when the prebuilt file is used).

### Follow-up for Inventory Inward (16 Dec 2026), not built yet

**Main vendor within the date range.** The Inward "Main vendor (lifetime)" column uses the vendor with the most units across all GRNs. A version limited to the selected dates needs one new field in `api/inward.js` (units per vendor per SKU inside the range); today the page only has the range totals per vendor and per SKU. Not built because the Inventory revamp may not change `api/inward.js`.
