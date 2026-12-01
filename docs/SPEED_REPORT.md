# Speed batch 1: saved copies of the data files, and the function region

## What changed
- `src/dataCache.js` (new): each big data file a user loads is saved in IndexedDB (key = version | user id | file). On the next visit the saved copy is shown at once if it fits the screen (same date window, same age rules as before), the server is asked with `If-None-Match`, and only a changed file is downloaded; the page swaps it in without a loading state. Used for `sales-data*`, `pnl-data*`, `sales-alloc-data`, `inv-data-*d`, `ads-data`, `logistics-data` (Overview tile).
- Security: per user (other users' copies are deleted when a different user loads); only 200 responses are saved; everything is cleared on sign-out and on any 401/403 (the page reloads once so it shows what the server allows); 300 MB cap, least recently used dropped first; a file without ETag/Last-Modified is never saved; no IndexedDB means the old behaviour.
- ETag: Vercel's CDN already sends `ETag` and answers 304 for these static files (checked on `/sw.js`, `/robots.txt`); middleware passes responses through untouched, so nothing was added there. Verify after deploy: `curl -I` with a token on `/sales-data.json` shows `etag`.
- `vercel.json`: `"regions": ["bom1"]` for the functions.

## Region choice
All six BigQuery datasets the APIs query (`production`, `sharepoint_to_gcp`, `Frido_BigQuery`, `dbt_views`, `inventory_sales_allocation`, `partnerbizz_reports_v2`) are in **asia-south1 (Mumbai)**. Supabase is ap-southeast-1 (Singapore). BigQuery carries the large results (multi-MB per call), so the functions go next to it: **bom1**. The cost is about 60-70 ms per Supabase call from Mumbai to Singapore; the login check and permissions are cached 60 s, so that is small.

## Measured (scripts/perf/measure-data-load.mjs)
Edge headless, local server with brotli + ETag + 304, real files from public/, CDP throttling (desktop: 100 Mbps, 20 ms; phone: 12 Mbps, 100 ms, CPU x4). Time until the page's data files are parsed, in ms. Lead = the file that fills the first screen (Overview: sales-data; the other three files are read after it, when idle). Saving to IndexedDB waits until the page is idle.

| Page | Profile | First visit before / after | Repeat before / after |
|---|---|---|---|
| Overview (lead file / all 4) | desktop | 730 / 425 (all 1764 / 2244) | 443 / 130 (all 1402 / 528) |
| Overview | phone | 4161 / 2292 (all 10052 / 10605) | 1336 / 466 (all 8384 / 1953) |
| Sales | desktop | 427 / 452 | 245 / 189 |
| Sales | phone | 2326 / 2537 | 1012 / 461 |
| P&L | desktop | 871 / 855 | 375 / 328 |
| P&L | phone | 5036 / 5003 | 1441 / 1131 |
| Inventory | desktop | 137 / 141 | 108 / 40 |
| Inventory | phone | 663 / 664 | 373 / 156 |

Reading it honestly: first visits are now equal to before (within run-to-run noise, about 5 %), except Overview's main numbers, which appear about 40 % sooner because the other tiles no longer compete with them. The other Overview tiles (allocation, inventory snapshot) appear a little later on a first visit (all four files: 10.6 s against 10.1 s on a phone) and much sooner on a repeat visit (8.4 s down to 2.0 s). Repeat visits: about 2x faster on Sales and Inventory, 3x on Overview's main numbers, 20-25 % on P&L (which is dominated by parsing 50 MB). The local server answers in under 1 ms, so the 304 round trip a real user waits for before the browser reads its HTTP cache (about the network latency, 100-300 ms on a phone) is not in the "before" numbers; the saved copy does not wait for it, so real repeat visits gain more than shown. Not measured: chart rendering, and live Vercel timings (no token here).

## Not covered
Logistics page's own 3-file load and Logistics Cost (`logistics-cost-data.json`) still load as before.
