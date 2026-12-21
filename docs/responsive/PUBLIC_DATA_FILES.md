# Public data files audit (read-only, 21 Dec 2026)

Branch `fix/post-revamp-polish`. Nothing was moved or deleted. Question asked: can anyone fetch `public/*.json` (sales, ads, inventory, P&L, customer files) from the live site without logging in?

## Answer

No. Live production (`https://frido-navigator.vercel.app`, named in `docs/` and the NavAI notes) answered **401 `{"error":"Login required"}`** for every data file below when called with no cookie and no token. The same 401 came for every `/api/*` route, a made-up route, and a garbage bearer token. The login wall is `middleware.js` (security fix of 31 Oct 2026, `SECURITY_FIX.md`): it runs before the CDN and the functions, covers every path except `/assets/`, the app shell and image / font / css files, and treats any other file under `public/` (json, csv, xlsx, bak, html, txt) as private by default. Extra probes on live: `/pnl-data.json.bak`, `/x.xlsx`, `/.env` all 401; `/assets/index-*.js.map` 403 (no source maps built).

Method: HEAD-sized `GET` with `Range: bytes=0-200` (no body downloaded) for each file; `GET` with no body for each route in `api/` (handlers need POST, so nothing heavy can start; the middleware refuses first anyway). `/api/pulse` and `/api/auth-admin` are open to the middleware on purpose (they check the caller's token themselves, and `account_lookup` has to work before login); they answered 405 to GET, and no POST was sent to them.

Still open without login by design: the app shell, `/assets/*`, images and logos, `manifest.webmanifest`, `sw.js`, `xlsx-worker.js`, `offline.html`, `robots.txt` (none holds business data).

## What this means for the earlier "gap" (Overview: ad fields)

`/sales-data.json` and `/sales-data-lastmonth.json` are not public. The gap was between logged-in people: the file holds the ad-spend fields, and a CDN file cannot be trimmed per person, so a person with only the `overview` key could read it (through the app or by calling the URL with their own token). Fixed in this branch: the hourly job also writes `sales-data-noads.json` / `sales-data-lastmonth-noads.json` (no `ads`, `pnlAdSpendMap`, `pnlRawAdSpend`, flag `adsWithheld`); the app loads those for people without ad rights; and the permission map now asks ad rights for the full files (`overview:ads`, an Ads page key or a P&L channel key) while the ad-free files need `overview`, a Sales, Ads or P&L key. So the gap is closed **together with the middleware's permission step**, which only blocks when the Vercel setting `PERMISSION_ENFORCE=enforce` is on (default is `log`: it records would-be denials and lets the call through). I cannot read Vercel settings from here, so that is **unverified**: please confirm it is `enforce` on Production. If it is `log`, every logged-in person can fetch every file below whatever their keys.

Residual: `cred` (CRED block) stays in the ad-free copy and in `/api/bq` for everyone (it also carries CRED sales); it holds CRED ad spend (`additionalSpend`, `dailyByCategory[].spend`).

## Every data file in public/

| File (public/) | Size | Kind | What it contains (sensitive part) | Read by | Written by | Logged-out on live |
|---|---|---|---|---|---|---|
| ads-data.json | 12.2 MB | ads | Rolling 90 days of ad spend, ROAS, campaigns, SKU and category ad rows for every platform, CRED ad block | Ads page, Overview ad-spend section (src/App.jsx, `/ads-data.json`) | precompute-inventory.yml: generate-ads-cache.mjs (hourly) | 401 |
| ads-be-data.json (when present) | n/a | ads / P&L | Ads break-even results from the P&L snapshot (CM1 based). Not in the repo today (the job adds it only if generated); live URL not fetchable | Ads page (probe) | generate-ads-be.mjs (hourly, optional) | not probed (file absent) |
| alerts-data.json | 1.5 KB | alerts | Logistics / returns / zero-order / D2C P&L alert inputs (aggregates) | `/api/alerts` server side only | generate-alerts-cache.mjs (hourly) | 401 |
| alerts-phase2.json | 40 KB | alerts | Alert targets and per-channel/warehouse thresholds | `/api/alerts` server side only | generate-alerts-phase2.mjs (hourly) | 401 |
| cogs-data.json | 390 KB | P&L | Per-SKU COGS rate card (cost of goods per unit) | No page reads it any more (`/api/cogs-monthly` is the source) | generate-cogs-cache.mjs (manual; last commit 3 Aug 2026) | 401 |
| customer-data.json | 349 KB | customer | Pre-built `/api/customer` answers (this month, last month): cohort, acquisition, repeat and LTV aggregates. No names, emails or phones (checked) | Overview Customers card, Customer Intelligence (`src/apiViews.js`) | generate-api-views.mjs (hourly) | 401 |
| flipkart-snd-ratecard.json | 498 KB | P&L | Flipkart shipping-and-delivery rate card | P&L (src/pnl) | precompute-flipkart-snd.yml: generate-flipkart-snd-ratecard.mjs | 401 |
| india-districts-full.json | 957 KB | map | District outlines (no business data) | Map charts | static | 401 |
| india-states.json | 129 KB | map | State outlines (no business data) | Map charts | static | 401 |
| inv-data-7d / 15d / 30d.json | 7.2 MB each | inventory | SKU x facility stock, avg sale, DOI, dead and slow stock, lead-time risk, pivots | Inventory Health, Overview Inventory snapshot (7d) | generate-inv-cache.mjs (hourly) | 401 (all three) |
| inv-data.json | 2.9 MB | inventory | Older single-window inventory snapshot, last committed 28 Jul 2026; only a stale-check string in `src/utils.js` mentions it | none | none (legacy, never rewritten) | 401 |
| inward-data.json | 5.9 MB | inventory / purchase | GRN / inward receipts by vendor, facility, SKU, rejection reasons | Inventory > Inward | generate-inward-cache.mjs (hourly) | 401 |
| logistics-cost-data.json | 25.6 MB | logistics cost | Courier cost by zone / mode / month / courier / lane, rate grid, claims, 3PL and FTL/PTL (transporter) cost and billing variance | Logistics > Cost, courier allocation, alerts phase 2 | generate-logistics-cost-cache.mjs (hourly) | 401 |
| logistics-data.json + -cod / -prepaid / -forward / -forward-cod / -forward-prepaid / -reverse / -reverse-cod / -reverse-prepaid .json | 0.005 to 1.3 MB each (9 files, 7.4 MB total) | logistics | Delivery, RTO, NDR, TAT by courier, zone, state, city (aggregates, no customer data) | Logistics > Performance, Overview Logistics tile | generate-logistics-cache.mjs (hourly) | 401 (all nine) |
| oos-data.json | 110 KB | inventory | Pre-built `/api/inventory-oos` answer: out-of-stock loss by SKU | Inventory > OOS loss | generate-api-views.mjs (hourly) | 401 |
| pnl-data.json | 40.5 MB | P&L | Full sales + P&L payload (MTD): COGS, margins, S&D, ad spend, SKU rows, every channel | P&L page | generate-pnl-cache.mjs (hourly) | 401 |
| pnl-data-lastmonth.json | 52.7 MB | P&L | Same, last month | P&L page, last-month view | generate-pnl-cache.mjs (hourly) | 401 |
| return-analysis-data.json | 3.8 MB | sales / returns | Pre-built `/api/return-analysis` answers: return reasons and rates by SKU, channel | Return analysis, Overview | generate-api-views.mjs (hourly) | 401 |
| sales-alloc-data.json | 50.1 MB | inventory / sales | Sales vs allocation by SKU and facility (daily/weekly/monthly), momentum, top movers | Inventory > Sales & allocation, Overview Inventory snapshot | generate-sales-alloc-cache.mjs (hourly) | 401 |
| sales-data.json | 15.3 MB | sales + ads | Sales cut of the `/api/bq` payload (all channels, SKU rows, plus the ad-spend fields `ads`, `pnlAdSpendMap`, `pnlRawAdSpend`) | Overview, Sales, Ads (src/App.jsx `loadStatic`) | generate-pnl-cache.mjs (hourly) | 401 |
| sales-data-lastmonth.json | 20.2 MB | sales + ads | Same, last month | Overview, Sales, Ads, pace card (`useLastMonth`) | generate-pnl-cache.mjs (hourly) | 401 |
| sales-data-noads.json, sales-data-lastmonth-noads.json (new, this branch) | about 12 and 17 MB | sales | The same two files without the ad-spend fields (flag `adsWithheld`) | App for people without ad rights (`src/salesCutFile.js`) | generate-pnl-cache.mjs (hourly, after release) | not deployed yet |
| snd-rates.json | 63 KB | P&L | Shipping-and-delivery rate slabs by courier / zone | P&L | generate-snd-cache.mjs (manual; last 3 Aug 2026) | 401 |
| subcat-first-order.json | 11 KB | sales | Sub-category first-order dates | Server only (`api/bq.js` from disk) | manual (last 7 Sep 2026) | 401 |
| vc-event-calendar.json | 6 B | sales / ads | Vendor Central event date ranges (empty today) | Server only (`api/bq.js`) | manual (7 Aug 2026) | 401 |
| vc-margin-rates.json | 398 B | sales | Vendor Central margin slabs | Server only (`api/bq.js`) | manual (7 Aug 2026) | 401 |
| weekly-review.json | 74 KB | sales / ads / customer / supply | Weekly review: profit, ROAS, customers, supply, support by week | none yet (PR B) | weekly-review.yml (weekly) | 401 |
| alloc/overview.json, meta.json, cost.json, rules_fwd.json, rules_rev.json, standards.json, pincodes_summary.json | 4.1 KB to 458 KB (about 1.2 MB) | logistics cost | Courier allocation: account health, rate flags, rules, standards, per-pincode summary | Logistics > Courier allocation (`src/allocation/allocData.js`) | scripts/alloc/build_json.py (run by hand, last 16 Dec 2026; not in a workflow) | 401 (all seven) |
| alloc/accounts/*.json (10 files) and alloc/pin/*.json (406 shards) | 0.4 MB and 3.3 MB | logistics cost | Per-account and per-pincode (3-digit prefix) allocation and rates | Courier allocation | scripts/alloc/build_json.py | 401 (sampled one of each) |
| purchase-parser-domestic / import / packaging.html | n/a | documents | Browser parser pages for purchase ledger uploads (code, no data) | Documents > Purchase ledger (iframe) | static | 401 |

Totals: about 252 MB of JSON in `public/` (sales-alloc 50 MB, pnl-data-lastmonth 53 MB, pnl-data 40 MB, logistics-cost 26 MB, sales-data 35 MB, the rest under 15 MB each), most rewritten and committed to `main` by the hourly bot ("chore: update static data cache").

## API routes, logged out

All 28 routes in `api/` (agent-activity, alerts, bq, cat-daily, cogs-context, cogs-monthly, courier-allocation, customer, customer-support, email-controls, feedback, inventory, inventory-oos, inward, logistics, logistics-cost, packaging-products, permission-denials, presence, product-cost, push, push-admin, push-cron, return-analysis, returns, sales-allocation) and an unknown route: **401** with no session. `auth-admin` and `pulse`: 405 on GET (own token check; not probed with POST).

## Weak spots found (none is a logged-out leak)

1. **`PERMISSION_ENFORCE`** may be `log`, see above. Needs a look at Vercel (Production env) by you.
2. **Cache-Control**: only some data files get `private, max-age=0` in `vercel.json`. Not covered: `pnl-data-lastmonth.json`, `alerts-phase2.json`, `weekly-review.json`, `snd-rates.json`, `flipkart-snd-ratecard.json`, `vc-*.json`, `subcat-first-order.json`, `alloc/*`, the three purchase-parser pages. Middleware still runs before any cache hit, so this is about browsers and shared machines only. This branch adds a rule for `/sales-data*.json`; a catch-all `/(.*)\.json` private rule would close the rest in one line.
3. **Git history**: every hourly commit keeps the old copy of each file. The repo is private (since 30 Oct 2026), so this is a size and access-scope matter, not public exposure; anyone with repo read access can read all history, including P&L and cost files.
4. **Everyone with a token can fetch whole files**, so a per-file key is a coarse filter: `/pnl-data.json` returns every channel to anyone holding any P&L channel key (the app hides channels the person lacks, the file does not).
5. **NavAI** and the cron secret bypass the permission step by design.

## Draft fix: serve data through an authenticated API (not implemented)

Only worth doing for items 3 and 4 and for per-person trimming; the login wall already holds. Same permission checks as today (`api/_permissionMap.js`), applied in the function instead of at the file route.

1. **Add** `api/data.js` (one function; the Hobby/Pro function limit matters): `GET /api/data?f=<name>` where `<name>` is on an allow-list of today's file names. It calls the same `requirementFor` / `isAllowed` the middleware uses (so rules stay in one file), loads the file from storage, trims per person where needed (ad fields for `sales-data*`, channels the person lacks for `pnl-data*`), and returns it with `Cache-Control: private`. Storage: Supabase Storage private bucket `dashboard-data` (the hourly job uploads with the service key), or a private Vercel Blob. Not the repo.
2. **Add the client fallback first**: `src/dataCache.js` `loadDataFile(url)` tries `/api/data?f=...`, and falls back to the old `/<file>.json` on 404 or 5xx. Deploy. Nothing changes for users because the API still reads the old files from `public/` while the bucket is empty.
3. **Make the job dual-write**: `precompute-inventory.yml` uploads each file to the bucket as well as committing it. Deploy, then verify on live: each role from the permission table in `POLISH_PART_A.md` gets the same status codes and the same bytes through `/api/data` as through the old URL (compare sizes and a hash), phone and desktop; check function time and memory for the 50 MB files (the response must stream or be gzip-sized; `sales-alloc-data.json` and `pnl-data-lastmonth.json` are the risk, so split or pre-trim them first).
4. **Switch the client** to the API only (drop the file fallback), deploy, watch 401/403/5xx for a few days.
5. **Stop committing** the files: remove them from the `git add` list in the workflow, delete them from `public/` and add `public/*-data*.json`, `public/alloc/`, `public/weekly-review.json`, `public/alerts-*.json` to `.gitignore`. Server-side readers of disk files (`api/bq.js` reads `subcat-first-order.json`, `vc-*.json`; `api/alerts.js` reads `alerts-*.json`; `generate-alerts-phase2.mjs` reads `logistics-cost-data.json`, `snd-rates.json`) must move to the bucket or `api/data/` (not `public/`) first.
6. **Git history**: decide whether to rewrite it. A rewrite (`git filter-repo`) shrinks the repo but breaks every clone, open PR and worktree, and the Vercel connection; because the repo is private and no secret is in these files, the safer default is to leave history and only stop adding to it. Rotate nothing: no key or credential was found in any data file.
7. **Rollback** at any step: step 2 and 3 are additive; before step 4 re-enable the file path by reverting the client; before step 5 nothing is deleted.

Rollout order in one line: API + client fallback, deploy, dual-write job, verify per role, switch client, stop committing and delete from `public/`, history decision last.

## Immediate low-risk actions (for Suraj)

- Confirm `PERMISSION_ENFORCE=enforce` in Vercel Production (nothing else here depends on a code change).
- After merging this branch, run the precompute workflow once so the two ad-free files exist (until then Overview-only people fall back to `/api/bq`, slower).
- Optional: add `"source": "/(.*)\\.json"` with `Cache-Control: private, max-age=0, must-revalidate` to `vercel.json`.
