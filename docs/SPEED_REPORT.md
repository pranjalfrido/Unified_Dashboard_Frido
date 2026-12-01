# Speed batch 1: saved copies of the data files, and the function region

## What changed
- `src/dataCache.js` (new): each big data file a user loads is saved in IndexedDB (key = version | user id | file). On the next visit the saved copy is shown at once if it fits the screen (same date window, same age rules as before), the server is asked with `If-None-Match`, and only a changed file is downloaded; the page swaps it in without a loading state. Used for `sales-data*`, `pnl-data*`, `sales-alloc-data`, `inv-data-*d`, `ads-data`, `logistics-data` (Overview tile).
- Security: per user (other users' copies are deleted when a different user loads); only 200 responses are saved; everything is cleared on sign-out and on any 401/403 (the page reloads once so it shows what the server allows); 300 MB cap, least recently used dropped first; a file without ETag/Last-Modified is never saved; no IndexedDB means the old behaviour.
- ETag: Vercel's CDN already sends `ETag` and answers 304 for these static files (checked on `/sw.js`, `/robots.txt`); middleware passes responses through untouched, so nothing was added there. Verify after deploy: `curl -I` with a token on `/sales-data.json` shows `etag`.
- `vercel.json`: `"regions": ["bom1"]` for the functions.

## Region choice
All six BigQuery datasets the APIs query (`production`, `sharepoint_to_gcp`, `Frido_BigQuery`, `dbt_views`, `inventory_sales_allocation`, `partnerbizz_reports_v2`) are in **asia-south1 (Mumbai)**. Supabase is ap-southeast-1 (Singapore). BigQuery carries the large results (multi-MB per call), so the functions go next to it: **bom1**. The cost is about 60-70 ms per Supabase call from Mumbai to Singapore; the login check and permissions are cached 60 s, so that is small.

## Measured (scripts/perf/measure-data-load.mjs)
Edge headless, local server with brotli + ETag + 304, real files from public/, CDP throttling (desktop: 100 Mbps, 20 ms; phone: 12 Mbps, 100 ms, CPU x4). Time until the page's data files are parsed, in ms. Lead = the file that fills the first screen.

| Page | Profile | First visit before / after | Repeat before / after |
|---|---|---|---|
| Overview (lead file / all 4) | desktop | 650 / 692 (all 1573 / 1748) | 381 / 501 (all 1331 / 501) |
| Overview | phone | 4166 / 4380 (all 10003 / 10063) | 1281 / 1966 (all 8308 / 1966) |
| Sales | desktop | 419 / 565 | 268 / 133 |
| Sales | phone | 2283 / 2418 | 1041 / 490 |
| P&L | desktop | 858 / 1039 | 355 / 342 |
| P&L | phone | 5002 / 5448 | 1523 / 1135 |
| Inventory | desktop | 142 / 148 | 121 / 42 |
| Inventory | phone | 674 / 762 | 473 / 148 |

Reading it honestly: the repeat "before" already uses the browser's HTTP cache with a 304, so the gain is smaller than a cold download suggests: about 2x on Sales and Inventory, about 25 % on P&L, and Overview's last tile drops from 8.3 s to 2.0 s on a phone. The first visit is 5-25 % slower (saving 18-50 MB while parsing). On Overview the lead file is slower on repeat because the 45 MB allocation file is read from storage at the same time. The local server answers in under 1 ms, so the 304 round trip a real user waits for before reading the HTTP cache (about the network latency, 100-300 ms on a phone) is not in the "before" numbers; the saved copy does not wait for it, so real repeat visits gain more than shown. Not measured: chart rendering, and live Vercel timings (no token here).

## Not covered
Logistics page's own 3-file load and Logistics Cost (`logistics-cost-data.json`) still load as before.
