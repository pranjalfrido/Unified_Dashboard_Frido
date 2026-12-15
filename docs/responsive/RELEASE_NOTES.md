# Desktop revamp — release notes (draft, `revamp/desktop`)

## Release gate: speed on a production build (applies to every remaining phase and to the final merge)

Before any merge to `main`, every page is measured on a production build (`vite build` + `vite preview`), old layout vs new layout, same range, cold and warm: **time to first numbers, fully loaded, number of API calls, MB downloaded.** No page may be slower than it is today. If one is, it is fixed before the release; the numbers go in this file and in `SPEED_BASELINE.md`. Pages: Overview, Sales (all tabs), P&L (all tabs), Ads, Inventory, Logistics, Customer, Product Cost. The check is run by `.revamp-perf.mjs` against the preview server (not the dev server, which is slower and differs).

## Pre-release list (do before the merge to main; not done yet)

1. **NavAI connector** (`frido-data-connector/`, not touched on this branch): update the connector's mirror of `PULSE_METRICS.md` and `ENDPOINT_MAP.md` (Ads campaign rows are now top 50 per platform, with the new fields: linked product, category, previous-period spend, `nPlatform`; the new light request `POST /api/bq {adsCampaigns:true,start,end}`), then run the **canary redeploy**. Merging to `main` does not redeploy the connector.
2. Production-build speed gate for every page (results for Overview, Sales, P&L, Ads below).

### Production-build speed gate (15 Dec 2026, local, `revamp/desktop`)

Minified `vite build` + `vite preview` (nothing deployed), local data server, range 1–11 Dec 2026, 1440×900, old layout vs new layout. The bundle is the production one with the dev-only test login switched on (needed to sign in locally); it is otherwise identical. "First" = first ₹ numbers on screen, "Full" = fully loaded; ms, calls, MB. Warm = second load in the same browser context (HTTP cache and storage kept; each load is a new tab, so the per-tab breakeven cache starts empty).

| Page | | Old first / full | New first / full | Old calls · MB | New calls · MB |
|---|---|---|---|---|---|
| Overview | cold | 1226 / 3038 | 1087 / 2699 | 9 · 10.2 | 15 · 14.4 |
| | warm | 1197 / 2829 | 1203 / 2848 | 9 · 10.2 | 15 · 14.4 |
| Sales Overall | cold | 1265 / 1265 | 1200 / 1698 | 3 · 1.7 | 5 · 5.7 |
| | warm | 1281 / 1281 | 1276 / 1751 | 3 · 1.7 | 5 · 5.7 |
| P&L Overall | cold | 2101 / 4733 | 1537 / 4090 | 11 · 14.9 | 11 · 14.9 |
| | warm | 1813 / 4559 | 1540 / 4084 | 11 · 14.9 | 11 · 14.9 |
| Ads Overall | cold | 953 / 1186 | 906 / 3247 | 6 · 4.8 | 10 · 4.9 |
| | warm | 990 / 1176 | 908 / 3159 | 6 · 4.8 | 10 · 4.9 |
| Ads D2C | cold | 1218 / 3273 | 889 / 2881 | 9 · 4.8 | 10 · 4.9 |
| | warm | 967 / 3005 | 895 / 2927 | 9 · 4.8 | 10 · 4.9 |

**First numbers are not slower on any page, cold or warm.** Flags on "fully loaded":
- **Ads Overall: +2.1 s (cold), +2.0 s (warm).** The old Ads Overall never loaded breakeven; the new one shows it per channel, and fetches it after the page has painted (4 more calls: campaigns, the P&L margin phase, the cost sheet, last month's P&L file). The numbers and the page are usable at 0.9 s; the breakeven bars carry a shimmer until it arrives and are then cached for the session (tab switches and repeat visits in the same tab are instant). Suraj's decision (14 Dec): accepted.
- **Sales Overall: +0.4 s fully loaded (cold and warm), 3 → 5 calls, 1.7 → 5.7 MB.** Not touched by the Ads work; the new Sales layout loads its detail phases. Needs a decision before release (warm is slower than old).
- Overview: warm full +19 ms (noise); P&L and Ads D2C are faster.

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
