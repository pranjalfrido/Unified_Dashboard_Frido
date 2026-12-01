# Speed batch 2: the remaining tabs

## What changed
- **Saved copies** (src/dataCache.js, same security rules as batch 1) now also cover Logistics Performance (main, COD, Prepaid files) and Inventory > Sales & Allocation (`sales-alloc-data.json`, 45 MB). A changed file is swapped in quietly; a saved copy for another date window or older than the page's own age rule is never shown.
- **Server answer cache** (`api/_respCache.js`): `sales-allocation`, `customer`, `returns`, `return-analysis` and `packaging-products` keep each answer 30 min per request (route + body or query), single flight for identical simultaneous requests, `refresh: true` bypasses, errors are never cached. It sits inside the handler, after middleware has checked login and page permission; these routes build the same answer for everyone allowed to call them. Per-instance memory (see "Paid cache" below).
- **Pre-built default views** (`scripts/generate-api-views.mjs`, new hourly step in the precompute workflow, non-fatal): the three slowest routes without a static file, for their default requests (this month so far and last month) become `public/customer-data.json`, `return-analysis-data.json`, `oos-data.json`. Pages (Overview customer tile, Customer Intelligence, return analysis, OOS loss) read the file when it holds exactly their request and is under 3 h old, else call the live route as before. Each file has the same page permission as its route (`api/_permissionMap.js`, docs/PERMISSION_MAP.md regenerated). Checked against the live route: the customer and return-analysis views are identical to the route's own answer; the OOS answer differs only in `generatedAt` and tie order, which the route itself also varies between two calls.
- **Preload** (`src/preload.js`): after login, when the browser is idle, the saved copies of the lead files of the tabs the person may open are brought up to date (logistics, customer, OOS, return analysis, inventory snapshot, ads), one at a time, 60 MB budget, not on data-saver or 3G, only files the middleware would allow (same `isAllowed` function). The 45 MB, 50 MB and 23 MB files are not preloaded (over budget). Files are saved, not read into the page. A tab opened after the preload behaves like a repeat visit below.

## Where the time goes (this machine, real BigQuery, scripts/perf/measure-api.mjs)
| Route (default request) | First call | Same request again, before | after | Answer size |
|---|---|---|---|---|
| customer | 9.0 s | 1.4 s | 1 ms | 0.17 MB |
| sales-allocation | 11.4 s | 7.4 s | 12 ms | 4.3 MB |
| inventory-oos | 7.5 s | 0 | 0 | 0.09 MB |
| bq pnl_detail | 7.9 s | 62 ms | (unchanged) | 11.7 MB |
| logistics | 7.5 s | 6 ms (5 min cache) | (unchanged) | 0.94 MB |
| return-analysis | 3.7 s | 10 ms (5 min cache) | 11 ms (30 min) | 1.8 MB |
| bq ads_detail | 1.7 s | 9 ms | (unchanged) | 3.8 MB |
| returns | 1.3 s | 345 ms | 0 | 0.02 MB |
| customer-support | 0.7 s | 4 ms | 3 ms | 0.66 MB |
| packaging-products | 0.47 s | 361 ms | 2 ms | 0.78 MB |
BigQuery also keeps its own 24 h result cache: a second run of the same query hours later was 2.1 s (customer) and 1.7 s (return analysis) instead of 9.0 / 3.7 s. Query times are from this machine; a function in bom1 sits next to the dataset.

## Measured per tab (scripts/perf/measure-tabs.mjs; ms until the first data is there, before -> after)
Edge headless, brotli + ETag + 304 server, real files, API routes simulated with the query times above and real answer sizes, CDP throttling (desktop 100 Mbps / 20 ms; phone 12 Mbps / 100 ms / CPU x4).

| Tab | Desktop first | Desktop repeat | Phone first | Phone repeat |
|---|---|---|---|---|
| Logistics Performance | 118 -> 103 | 116 -> 69 | 506 -> 535 | 309 -> 96 |
| Logistics Cost (unchanged) | 360 -> 390 | 221 -> 167 | 1930 -> 1942 | 612 -> 607 |
| Inventory: OOS loss | 7754 -> 56 | 156 -> 49 | 7667 -> 148 | 168 -> 135 |
| Inventory: Sales & Allocation | 1593 -> 1614 | 1171 -> 360 | 7559 -> 7575 | 7531 -> 1302 |
| Customer Intelligence | 9360 -> 59 | 1649 -> 58 | 9310 -> 172 | 1656 -> 147 |
| Returns / return analysis | 6484 -> 133 | 2819 -> 85 | 6625 -> 644 | 2967 -> 209 |
| Customer Support (unchanged) | 748 -> 744 | 44 -> 44 | 785 -> 769 | 163 -> 155 |
| Ads detail, live phase (unchanged) | 1832 -> 1848 | 121 -> 209 | 1878 -> 1880 | 212 -> 222 |
| Documents: Packaging BOM | 631 -> 518 | 521 -> 52 | 546 -> 539 | 416 -> 154 |

"First" for the three pre-built tabs is the first visit after the hourly file exists (before: the route's first query). Differences of a few percent are noise. Ads detail repeat on desktop (121 -> 209) is within the run-to-run spread of this harness; that code path did not change.

## Not measured, and why
- **Courier allocation**: its route scans about 1.1 M ledger rows on the live Supabase database; not run from here (the 29 Oct outage was that kind of scan). It already has a 10 min cache.
- **Inward**: the route checks the caller's own login token; no token here. It has a 15 min cache; `inward-data.json` is generated but no page reads it.
- **Logistics Cost API** (filtered views), **COGS ledger**, **Purchase Ledger** (HTML in an iframe), **Packaging BOM's three Supabase tables**, **CN Received** (parses an uploaded file in the browser): not data-file-bound or not safe to run here.
- Live Vercel timings (cold start, network) need a token or the Vercel dashboards.

## Not changed
- `logistics-cost-data.json` (23 MB) still loads as before: its page builds its whole state from the file, so a quiet swap of a changed file needs a rewrite of that page, and the browser already revalidates it with a 304.

## Paid cache: not needed
Per-instance memory plus the hourly files covers it: the default views, which are most requests, are files and need no cache; custom ranges and filters are rarer and a lost entry only costs one query. A shared cache would be Upstash Redis through the Vercel Marketplace (free tier 10 k commands a day; Pay-as-you-go about $0.20 per 100 k commands, so well under $5 a month at this traffic) or Supabase as a store (free, but it adds load to the database that had the 29 Oct outage, and is a Singapore round trip). Revisit if the logs show many repeated cold custom-range queries.

## After deploy: check
`curl -I` with a token on `/customer-data.json` (etag present), Vercel logs for `X-Cache: HIT` on the five routes, and the Actions run for the new "Generate pre-built API views" step.
