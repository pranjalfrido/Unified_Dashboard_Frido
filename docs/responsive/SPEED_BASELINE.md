# Speed and stability baseline — Overview + Sales (STEP 1, measure only)

Branch `revamp/desktop`, 14 Dec 2026. **No code was changed for this document.** STEP 2 (fixes) has not been started and waits for your OK.

## How this was measured — read the caveats first

- Browser: Playwright Chromium, 1440 px wide, new layout ON (admin "Use new layout") vs old layout (flag OFF), same session each time. Cold = fresh browser context (cache empty); warm = second load in the same context.
- **Dev server, not production.** The local sign-in shortcut (`?as=admin`) only works under `vite dev`, so a production build cannot be signed in without a code change. Dev serves unminified, per-file modules, so "time to first numbers" is probably a bit slower than prod and the JS part is not representative. Network and render behaviour of the data calls is representative.
- **Data came from a local read-only data server** (`/api/bq`, `/api/cat-daily`, `/api/return-analysis` only) that caches answers on disk. For date ranges already fetched earlier, BigQuery time is **not** in these numbers. The ranges that were not cached (the date-range test) include real BigQuery time. Static JSON (`sales-data.json`, `logistics-data-*.json` …) is served by Vite **uncompressed**; Vercel serves it gzipped, so I give both "raw" and an estimated "gzip" size.
- Test clock fixed at 12 Dec 2026 so the default range is 1–11 Dec (covered by static files). `/api/feedback`, `/api/alerts`, `/api/cogs-monthly`, `/api/returns` give 404 locally (no handler); they are counted in "calls" but are not real failures.
- "Time to first numbers" = first KPI number visible; "fully loaded" = last network response + settle (quiet for 1.5 s). "Freeze" = main thread blocked > 1.2 s.
- Full raw numbers: `.tmp_perf/*.json` (untracked scratch).

## 1. Page load (1440 px, default range 1–11 Dec)

| Page | Layout | First numbers (ms) | Fully loaded (ms) | Calls (API) | Downloaded raw / gzip est. | Slowest call |
|---|---|---|---|---|---|---|
| Overview | new, cold | 2,101 | 3,637 | 15 (6) | 90.5 MB / 1.1 MB | POST /api/logistics 1,000 ms (404 locally) |
| Overview | new, warm | 2,086 | 3,199 | 15 (6) | 90.5 MB / 1.1 MB | GET sales-alloc-data.json 842 ms |
| Overview | old, cold | 2,289 | 3,728 | 9 (3) | 67.7 MB / 0.7 MB | POST /api/logistics 809 ms (404) |
| Overview | old, warm | 2,279 | 3,257 | 9 (3) | 67.7 MB / 0.7 MB | sales-alloc-data.json 790 ms |
| Sales Overall | new, cold | 2,319 | 2,952 | 7 (5) | 42.2 MB / 1.8 MB | POST /api/bq sales_detail 389 ms |
| Sales Overall | new, warm | 2,316 | 2,944 | 7 (5) | 42.2 MB / 1.8 MB | POST /api/bq sales_detail |
| Sales Overall | old, cold | 2,534 | 2,534 | 3 (2) | 10.8 MB / ~1.4 MB* | GET /api/alerts 152 ms |
| Sales Overall | old, warm | 2,522 | 2,522 | 3 (2) | 10.8 MB | /api/alerts 138 ms |
| Sales D2C | new, cold / warm | 2,402 / 2,465 | 3,224 / 3,223 | 7 (5) | 42.1 MB / 1.8 MB | POST /api/bq subChannel=Shopify |
| Sales D2C | old, cold / warm | 2,496 / 2,513 | same as first | 3 (2) | 10.8 MB | /api/alerts ~145 ms |
| Sales Amazon | new, cold / warm | 2,319 / 2,289 | 2,923 / 2,902 | 7 (5) | 42.2 MB / 1.8 MB | POST /api/bq sales_detail |
| Sales Amazon | old, cold / warm | 2,477 / 2,369 | same as first | 3 (2) | 10.8 MB | /api/alerts ~130 ms |
| Sales EBO | new, cold / warm | 2,365 / 2,361 | 2,938 / 3,023 | 7 (5) | 42.2 MB / 1.8 MB | POST /api/bq sales_detail |
| Sales EBO | old, cold / warm | 2,432 / 2,420 | same as first | 3 (2) | 10.8 MB | /api/alerts / sales-data.json ~120 ms |
| Sales Flipkart | new, cold / warm | 2,269 / 2,208 | 2,798 / 2,775 | 7 (5) | 42.2 MB / 1.8 MB | POST /api/bq sales_detail |
| Sales Flipkart | old, cold / warm | 2,428 / 2,400 | same as first | 3 (2) | 10.8 MB | /api/alerts ~150 ms |
| Return analysis | new, cold / warm | 2,449 / 2,449 | 2,894 / 2,883 | 7 (5) | 25.2 MB / 2.4 MB | POST /api/bq sales_detail |
| Return analysis | old, cold / warm | 2,618 / 2,590 | same as first | 4 (2) | 14.3 MB / 0.6 MB | /api/alerts ~137 ms |

\* old Sales gzip figure is not reliable (harness read 44 bytes); the 10.8 MB is the same `sales-data.json` as in the new layout, so gzip will be about the same as the new layout's static part.

What this shows:

1. **First numbers are the same or slightly faster on the new layout** (about 100–300 ms), because both are waiting on the same big static file.
2. **The new Sales tabs download about 4× more** (42 MB vs 10.8 MB raw; 7 vs 3 calls). Extra: the previous-period `/api/bq` calls (`fast` and `sales_detail` for 20–30 Nov) that drive the ▲/▼ comparisons, and `cat-daily`. On the old layout "fully loaded" equals "first numbers" because it makes no further calls; the new layout keeps loading for another 0.5–0.8 s after the numbers appear.
3. **One request is fired twice on every new Sales tab**: `POST /api/bq {"start":"2026-11-20","end":"2026-11-30","phase":"fast"}` (the previous-period call) — a duplicate (same body, same time). Old layout: no duplicates.
4. **New Overview does 15 calls / 90 MB vs 9 / 68 MB**; about 22 MB of that is extra static files the new Overview cards read.
5. A main-thread freeze of 5.7–6.9 s shows up late in each **warm** load on both layouts (same size in old and new), so it is not caused by the revamp; it is probably the dev-server/HMR/React work on ~10 MB JSON parse. Not seen on cold runs (harness only samples after the first load). Worth re-measuring on a production build.

## 2. Filters on Sales (through the UI, new vs old)

Sales Overall, default range 1–11 Dec. Times are from the click to the change in the headline number ("first change") and to the last response ("settled").

| Action | Layout | First change (ms) | Settled (ms) | Calls fired | Duplicates | Aborted / still running | Downloaded |
|---|---|---|---|---|---|---|---|
| 1 filter: Category = Footwear | new | 2,162 | 2,508 | 5 | 1 (`phase:fast`, 20–30 Nov, ×2) | 0 / 0 | 13.0 MB |
| 1 filter: Category = Footwear | old | 2,343 | 2,343 | 2 | 0 | 0 / 0 | 5.9 MB |
| + Sub-category (2nd stacked) | new | 1,345 | 1,482 | 5 | 1 (×2) | 0 / 0 | 5.9 MB |
| + Sub-category (2nd stacked) | old | 1,461 | 1,230 | 2 | 0 | 0 / 0 | 2.7 MB |
| + SKU (3rd stacked) | new / old | 1,866 / 2,382 | – | 0 | – | – | The "first listed SKU" pick cleared the filters instead (gross back to ₹6.18 Cr from ₹1.62 Cr, then no new call). Harness issue, not a page measurement; not valid. |
| Date range changed twice quickly (Last 7 Days, then Last 15 Days) with the 2 filters on | new | 21,074 | 35,755 | 10 | 2 (7-day range and 15-day range each ×2) | 0 / 0 | 11.3 MB |
| Date range changed twice quickly (no filters left, see note) | old | 10,846 | 21,253 | 5 | 0 | 0 / 0 | 71.2 MB |

Notes:
- The two date ranges were not in the local cache, so these include real BigQuery time: slowest call new = 24.7 s (`/api/bq` Footwear + sub-category, 29 Nov–5 Dec), old = 10.4 s (`sales_detail`, 28 Nov–12 Dec, unfiltered 71 MB response). Not comparable one-to-one: in the new run the filters stayed on after the date change (₹1.62 Cr → ₹2.31 Cr); in the old run the filters had been dropped (₹23.01 Cr → ₹33.99 Cr). The old layout's "Clear" reset the filters but the new layout's did not; I did not dig into which is intended.
- **The second quick date change did not cancel the first**: both ranges were requested to completion (the first range's responses were not aborted), nothing was "still running" at the end, and the result shown was the last range chosen. Wasted work, not a wrong number.
- Every new-layout filter action sends about 5 calls and downloads 2–4× more than the old layout (2 calls). The duplicated `phase:fast` request again.
- Numbers after each filter step equal the old layout's (₹6.18 Cr Footwear, ₹1.62 Cr + sub-category) — consistent with the regression report.

## 3. Stress tests — stacking filters quickly

| Page | Layout | Steps | Console errors | Freezes > 1.2 s | Calls / still running | Result |
|---|---|---|---|---|---|---|
| Sales | new | Category, Sub-category, Region (**failed to open: 30 s timeout**), City tier, State | 0 | 0 | 27 (25 API), 0 still running; slowest `/api/bq` 12.0 s (real BQ, uncached filter combo); 5 duplicate requests (`phase:fast` pairs) | No crash. The Region step failed because the harness could not open the Region dropdown after the earlier stacked changes (popover closed/re-rendered while the page was busy) — **to re-check in STEP 2**, may be a real focus/re-render problem, may be the harness. |
| Sales | old | Category, Sub-category, SKU (old has no Region/Tier/State) | 0 | 1 (1,300 ms) | 7 (6 API), 0 | No crash. |
| Logistics | new | 6 courier ticks (Bluedart…Safexpress), then Reverse / Forward / SDD-NDD / Regular | 0 | 0 | 13 (3 API); static `logistics-data-forward*.json` fetched twice (3 files ×2) | No crash — default range is covered by static files here. |
| Logistics | old | same | 0 | 0 | 13 (3 API); same 3 files twice | No crash. |
| P&L | new | tabs D2C, EBO, Amazon, Flipkart, Blinkit, Overall, then typing in search | 0 | 0 | 13 (10 API); `/api/cogs-monthly` sent 6× for 2 months (11 Nov ×4, 12 Dec ×2) and 6 were aborted by the next tab click; 404 locally | No crash. |
| P&L | old | same | 0 | 0 | 13 (10 API); identical | No crash. Identical to new. |

So: **no crash, no console error, no freeze** in the stress runs with data present. The Logistics crash only shows when Logistics data is not available (below).

## 4. Logistics "Maximum update depth exceeded" — cause

Reproduced in the preview when no static file covers the Logistics range and `/api/logistics` fails (e.g. real date 14 Dec with the data server having no `/api/logistics`), on both layouts, and it exists on `main` today (commit e343f91e).

- **Where:** `LogisticsPage` in `src/App.jsx` (~line 451 and ~line 1032–1037).
- **Cause:** `const opts = data?.filterOpts || {}` creates a **new `{}` on every render while `data` is null**. The effect that hands the filter panel to the parent,
  `useEffect(() => { onFilterUI({content, activeCount, onRefresh: fetchLogistics, loading}) }, [onFilterUI, lFilters, lActiveCount, opts, fetchLogistics, loading])`,
  lists `opts` as a dependency, so it re-runs after every render; each run calls the parent's `setLogisticsFilterUI` with a brand-new object; the parent re-renders and re-renders the child, which makes a new `opts`… an infinite loop until React throws "Maximum update depth exceeded".
- **Trigger:** only when Logistics `data` is null or stays null (API error, slow first load, range without data). With data loaded, `opts` is stable, which is why the stress run above was clean.
- **Proposed fix (one line, STEP 2):** use a module-level constant `const NO_OPTS = {}` (or `useMemo`) for the empty case so `opts` is referentially stable. No number or layout change.

## 5. Findings summary (for STEP 2 planning — nothing changed)

| # | Finding | Evidence | Proposed fix (needs your OK) |
|---|---|---|---|
| 1 | Logistics infinite update loop when data is null | §4 | stable empty-object constant |
| 2 | Duplicate `/api/bq … phase:fast` call on every new-layout Sales load and every filter change | §1, §2 | de-duplicate the previous-period fetch (single request, shared by tiles) |
| 3 | New Sales downloads ~4× more than old (42 vs 10.8 MB; 7 vs 3 calls; 5 calls per filter change vs 2) | §1, §2 | fetch previous-period data once and lazily / only fields used; confirm which of the 4 added calls are needed above the fold |
| 4 | Changing the date range twice quickly: first range's requests are not cancelled | §2 | abort earlier request when range changes (AbortController) |
| 5 | Warm-load freezes of 5.7–6.9 s on both layouts | §1 | re-measure on a production build first; then consider parsing the big static JSON off the main thread or splitting it |
| 6 | P&L tab switching fires `cogs-monthly` up to 4× for the same month, most aborted | §3 | cache per month or dedupe in-flight |
| 7 | Logistics static `logistics-data-forward*.json` fetched twice | §3 | single fetch |
| 8 | Sales new layout Region dropdown failed to open once during rapid stacking | §3 | re-test by hand; fix only if real |
| 9 | Clear button on the new layout kept filters in the date-range test | §2 | check intended behaviour |

## 6. What was not measured / limits

- No production build and no real Vercel/CDN (compression, edge latency, function cold starts are absent). Real BigQuery latency is included only for the two uncached date ranges.
- The 3rd stacked filter (SKU) in the filter test did not apply (harness); the stress run covers 5 stacked filters on the new layout (4 applied, Region failed to open) and 3 on the old.
- Phone view was not touched or measured (rule: mobile unchanged).
- Timing noise between runs is about ±100–200 ms; differences under that should not be read as real.

STEP 2 is **not started**. Please say which of the findings above to fix.
