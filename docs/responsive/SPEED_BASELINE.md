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

---

# After Part 1 — speed fixes (measured the same way, 14 Dec 2026)

Same harness, same caveats as above (dev server, local data server with cache, uncompressed static files). Each fix is its own commit on `revamp/desktop`; the numbers did not change.

## What was fixed (one commit each, except 2+3 which share code)

| # | Item | Commit | Result |
|---|---|---|---|
| 1 | Logistics "Maximum update depth": stable empty-object constant (`NO_FILTER_OPTS`) | `ee59ee9a` | Loop gone (the one-line fix proposed above). |
| 2 + 3 | Previous-period `phase:fast` requested once and shared; the region / tier / SKU detail of the previous period (`sales_detail`, ~8.4 MB) loads when Movers / What sold / Where nears the screen (400 px margin) instead of on page load | `8093ddbe` | Duplicate request gone. 7 → 5 calls and 42.2 → 32.5 MB (raw) on Sales load; 1.8 → 0.3 MB gzip. The 8.4 MB + 1 call arrives when you scroll to the movers (same total as before, but not on load). |
| 4 | Abort in-flight `/api/bq` requests when the range, filters or channel change (AbortController); the previous-period requests are dropped only when range / filters change, not on a tab switch | `c1dd0667` | Verified with a 4 s artificial delay: change range to Last 7 Days then Last 15 Days 0.7 s later → the 7-day `sales_detail` and its previous-period `fast` end as `net::ERR_ABORTED`, the 15-day request completes, gross shown = ₹33.99 Cr (the 15-day number). No error shown for an aborted request. |
| 6 | P&L `cogs-monthly` cache per month + in-flight dedupe | none needed | Already in the code (`cogsMonthlyCache` in `PnLPage.jsx` caches the promise per month pair and shares it). The repeats in the stress test are the retry-after-failure rule (one retry after 2 s, a failed answer is not cached) because this local server has no `/api/cogs-monthly` (404). With the real endpoint each month pair is requested once. Left as is. |
| 7 | Logistics `forward` files fetched twice | tried, **reverted** (`f03d9787`) | The second fetch is the saved-copy revalidation when you switch Reverse → Forward again: a conditional request that costs a 304 with no body in production. Skipping it risked showing a changed file late and broke the data-cache test, so I put it back. Not a real duplicate download. |
| 8 | Region dropdown "failed to open" | `097abefd` | **Real.** Region / City tier / State / City controls only rendered when the loaded data already had those rows, so while the next response loaded (detail phase arrives later) the control vanished and could not be clicked. Now they stay (last options kept for that tab until new ones arrive). Hand-style test, 150 ms and 800 ms between clicks: Category → Sub-category → Region → Tier → State all open and apply (before: 1–2 of them failed each run). |
| 9 | "Clear" does not clear all filters | none needed | Not reproduced: with Category + Sub-category + Region + Tier + State set, Clear brings gross back to ₹23.01 Cr, the "Filtered:" bar disappears and the Filters badge resets (both Clear buttons). The earlier odd result was my test script clicking something else after a failed step. |
| 5 | Warm-load freeze 5.7–6.9 s | not changed (as instructed) | To be measured on a production build. |

## Parity (numbers identical)

Text of every page captured at 1440 px, new layout, **before Part 1 (commit `69f01d18`)** and **after**, full-page scroll so lazy sections load: Overview, Sales Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International, Offline, Return analysis (15 pages × 2 ranges):

| Range | Pages compared | Differences |
|---|---|---|
| 1–11 Dec 2026 | 15 | **0** (byte-identical text) |
| 1–30 Nov 2026 | 15 | **0** (byte-identical text) |

Mobile guard (6 pages × 6 phone sizes, screenshots vs main `e343f91e`): **36/36 identical.** The first run showed 5 differences; on recapture they moved around (pnl, logistics, inventory, sales at different sizes) so they are capture noise. The one that stayed (sales 375×812) was the *control* capture being the odd one: main's code captured twice gives one image that differs from the first control capture and equals mine. vitest: 457 pass + the 1 known failure (`pnlAccess`). ESLint: no new problems.

## §1 Page load, new layout — before → after

| Page | Temp | First numbers (ms) | Fully loaded (ms) | Calls | Raw MB | Gzip MB | Duplicates |
|---|---|---|---|---|---|---|---|
| Overview | cold | 2,101 → 2,124 | 3,637 → 3,738 | 15 → 15 | 90.5 → 90.5 | 1.1 → 1.1 | 0 → 0 |
| Overview | warm | 2,086 → 2,103 | 3,199 → 3,664 | 15 → 15 | 90.5 → 90.5 | 1.1 → 1.1 | 0 → 0 |
| Sales Overall | cold | 2,319 → 2,351 | 2,952 → 2,743 | 7 → 5 | 42.2 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Sales Overall | warm | 2,316 → 2,379 | 2,944 → 2,777 | 7 → 5 | 42.2 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Sales D2C | cold | 2,402 → 2,439 | 3,224 → 3,035 | 7 → 5 | 42.1 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Sales Amazon | cold | 2,319 → 2,329 | 2,923 → 2,686 | 7 → 5 | 42.2 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Sales EBO | cold | 2,365 → 2,397 | 2,938 → 2,815 | 7 → 5 | 42.2 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Sales Flipkart | cold | 2,269 → 2,243 | 2,798 → 2,541 | 7 → 5 | 42.2 → 32.5 | 1.8 → 0.3 | 1 → 0 |
| Return analysis | cold | 2,449 → 2,466 | 2,894 → 2,719 | 7 → 5 | 25.2 → 15.6 | 2.4 → 0.9 | 1 → 0 |

(Warm rows for the other tabs match the cold rows within noise.) First-numbers time is unchanged (±40 ms, noise); fully-loaded is 100–250 ms faster on Sales. Overview is untouched by these fixes (same calls and bytes).

**What is still large on Sales:** `sales-data-lastmonth.json`, 20.4 MB raw, read by the pace card (HeadlineCard / Overview right column) only to take two things from it (last month's total and daily series). That is now 63 % of the Sales download. It is ~1.8 MB gzipped on Vercel, so the real-world cost is much smaller than the raw figure, but a small precomputed "last month totals" file generated by the existing nightly cache script would remove it. That is a pipeline change, so I did not do it; say if you want it.

## §2 Filters on Sales Overall — before → after

| Action | First change (ms) | Calls | Duplicates | Aborted / still running |
|---|---|---|---|---|
| 1 filter: Category = Footwear | 2,149 → 2,809 | 5 → 5 | 1 → 0 | 0 / 0 |
| + Sub-category | 1,250 → 1,283 | 5 → 4 | 1 → 0 | 0 / 0 |
| Date range changed twice quickly | 21,074 → 4,030* | 10 → 7 | 2 → 0 | 0 / 0 |

\* not comparable: the 7-day and 15-day ranges were fetched from BigQuery on the first run (24.7 s for the slowest call) and are now in the local cache, so the second run measures no BigQuery time. Use the 4 s artificial-delay test above for the cancellation behaviour. In the "1 filter" step the previous-period detail (8.4 MB, unfiltered) was requested at click time because the movers card had just come near the screen; that is why the bytes are not lower there (20.6 MB vs 13.0 MB) — it is the lazy load firing once, not a repeat. The "+ SKU" step is invalid in both runs (harness picks nothing useful).

## §3 Stress — before → after

| Page | Before | After |
|---|---|---|
| Sales (5 stacked filters) | Region step failed to open; 27 calls; 5 duplicates; 0 errors | **All 5 filters apply**; 26 calls; 0 duplicates; 0 errors; 0 freezes; nothing still running |
| Logistics (6 couriers + 4 toggles) | 0 errors; 3 repeated static files (revalidation) | same (revalidation is by design); 0 errors |
| P&L (6 tab clicks + search) | 0 errors; cogs-monthly repeats (local 404 + retry) | same; 0 errors |

No console errors, crashes or freezes in any stress run, before or after. The Logistics loop (when data is null) is fixed in code; it was reproduced earlier only with the data missing, which these runs do not simulate.

---

## P&L baseline (measure only, 14 Dec 2026; nothing changed in `src/`)

Setup: old layout (new-layout switch OFF), 1440 × 900, local admin, clock 12 Dec 2026, range 1–11 Dec, local read-only data server (cached responses, no live BigQuery), the same harness as above (`.revamp-perf.mjs`, `SET=pnl`). Cold = empty cache; warm = second visit in the same browser. `/api/cogs-monthly` returns 404 locally (no Supabase), which is exactly the "cost sheet could not load" path: the page retries once and falls back to the ASP estimate.

### Load (cold; warm is within ±60 ms of it)
| Page | First numbers | P&L detail ready (gate gone) | Fully quiet | Calls | Raw MB | Gzip MB |
|---|---|---|---|---|---|---|
| P&L Overall | 2.9 s | 3.0 s | 5.7 s | 11 | 45.1 | 1.7 |
| P&L D2C | 3.1 s | 3.1 s | 5.8 s | 11 | 45.1 | 1.7 |
| P&L Amazon | 3.0 s | 3.0 s | 5.9 s | 11 | 45.1 | 1.7 |
| P&L EBO | 3.1 s | 3.1 s | 5.9 s | 11 | 45.1 | 1.7 |
| P&L Offline | 2.8 s | 2.9 s | 5.7 s | 11 | 45.1 | 1.7 |

The 11 calls are the same on every tab: `sales-data.json` 10.8 MB (loaded for admins even though the P&L page does not read it; to verify in P1 whether it can be left out on `/pnl`), `pnl-data.json` 25.3 MB, `snd-rates.json` 0.06 MB, previous period `/api/bq` `fast` 1.3 MB + `pnl_detail` 7.7 MB (once each, no duplicate), and 4 `cogs-monthly` calls (2 months × original + retry; 404 locally), plus `/api/feedback` and `/api/alerts` (404 locally). Previous period is requested once per load. The time to "fully quiet" is the retry of `cogs-monthly` finishing about 2 s after the first one (the single retry fires after a short wait); the page shows numbers at ~3 s but with the ASP-estimate COGS until that settles — a real figure may therefore jump when the cost sheet arrives.

### Interactions
| Test | Result |
|---|---|
| 6 tab clicks (D2C, EBO, Amazon, Flipkart, Blinkit, Overall) + search typing | 13 calls, 45.1 MB total, 0 errors, 0 freezes. **`cogs-monthly` November was requested 4× and December 2×** (one more retry per tab change when the first attempt failed; in production this only happens when the request fails). No `/api/bq` repeat. |
| Stacked filters on P&L | **Not possible today: the old P&L page has no Category / Sub-category / SKU filter bar** (the harness picks failed to find the controls; 0 errors). The mockup adds Filters (Category, Sub-category, Launch age); see the plan. Stress for filters has to be measured after P1 builds them. |
| Two quick date-range changes (Last 7 Days, then Last 15 Days), then 6 tab clicks | 30 calls, **123.8 MB raw / 6.6 MB gzip** in total. **Duplicates: the previous period of each range is requested twice** (`fast` and `pnl_detail` for 29 Nov–5 Dec and for 13–27 Nov are each sent 2×, i.e. 2 × 7.7 MB `pnl_detail`). Superseded requests are partly aborted (the 7-day `pnl_detail`s end aborted; 14 aborted in all, including the `cogs-monthly` retries), nothing left running at the end, 0 errors, 0 freezes, settled after 18 s of the test (limited by the retry timers). |

### What to fix (same lessons as Sales; planned in `PNL_DESKTOP_PLAN.md`, not done)
1. One previous-period request per (range, filters), shared by the active tab and the Overall comparison (today: duplicated on a range change, and one hidden whole-page re-computation per tab).
2. Abort the superseded current-range `fast` / `pnl_detail` on range change (partly done today for `pnl_detail`).
3. `cogs-monthly`: cache the **result per month** (already cached on success); do not re-request a failed month on every tab change; keep the one retry but do not repeat it per tab; hold margin cells until it settles instead of showing the ASP estimate first.
4. Check whether `sales-data.json` (10.8 MB) is needed on `/pnl` at all (admin-only prefetch).
5. Load below-the-fold P&L sections (Store-wise P&L, matrix, product table beyond the first rows) when they near the screen; the P&L data itself is one 25 MB static file, so the saving there is render time, not bytes.

## P&L after P1–P3 (14 Dec 2026, dev server, same harness and setup as the baseline above)

Changes that affect speed: one previous-period request per range (a request already on its way for the new range is kept, not aborted and re-asked); superseded requests aborted; `cogs-monthly` cached per month and a failed month is not re-asked on every tab change (retry once per range and on Refresh); the new layout shows gross, net and ad spend at once and holds margin cells until the cost sheet settles.

### Load, 1–11 Dec, cold (first numbers / fully quiet), calls, MB
| Page | Old layout, before | New layout, now | Calls | Raw MB |
|---|---|---|---|---|
| P&L Overall | 3.1 s / 5.8 s | **2.4 s / 4.9 s** | 11 = 11 | 45.1 = 45.1 |
| P&L D2C | 3.3 s / 6.2 s | **2.8 s / 5.5 s** | 11 = 11 | 45.1 |
| P&L Amazon | 3.1 s / 5.8 s | **2.8 s / 5.6 s** | 11 = 11 | 45.1 |
| P&L EBO | 3.0 s / 5.8 s | **2.7 s / 5.5 s** | 11 = 11 | 45.1 |
| P&L Offline | 2.9 s / 5.7 s | 3.0 s / 5.9 s (warm 2.7 s / 5.5 s) | 11 = 11 | 45.1 |

Offline cold is +0.1 s / +0.2 s, inside the run-to-run noise (±0.15 s) and faster warm; it is the page to look at first in the production-build gate. The first Overall build waited for the cost sheet and was 4.5 s; fixed (it no longer waits).
The old layout itself is unchanged by this work (compared with main in a separate run: same calls, same bytes, first numbers 3.0–3.3 s on both).

### Two quick date changes, then 6 tab clicks
| | Before | After |
|---|---|---|
| Calls | 30 | **24** |
| Duplicate `/api/bq` (previous period requested twice) | 4 | **0** |
| Raw / gzip MB | 123.8 / 6.6 | 133.8 / 8.5 (**open: +10 MB; not yet explained** — probably requests that used to be aborted early now complete; to be checked per URL in the production-build gate) |
| Errors, freezes | 0, 0 | 0, 0 |

`cogs-monthly` is still repeated here because this local server has no such endpoint (404 + one retry per range); with the real endpoint each month is asked once.

### Not done
- `sales-data.json` (10.8 MB, admin prefetch) is still loaded on `/pnl`; whether it can be left out is not checked (no number depends on it, but it is shared with the other pages).
- Lazy-loading of below-the-fold sections was not added: render time was not a problem in the measurements above (no freezes), and the data is one static file.
- **Release gate** (RELEASE_NOTES.md): production build, every page, old vs new layout, cold/warm: still to run before any merge.

## Ads A1 (Overall + D2C new layout), local dev server, 1440 × 900, 1–11 Dec
First numbers / quiet (ms), calls, raw bytes. Baseline = old layout.

| Page | Baseline cold | A1 cold | Baseline warm | A1 warm | Calls (base → A1) |
|---|---|---|---|---|---|
| Overall | 2.3 s / 2.6 s | **2.1 s / 4.4 s** | 2.0 s / 2.4 s | 2.3 s / 4.7 s | 6 → 10 |
| D2C | 2.2 s / 4.3 s | 1.9 s / 4.1 s | 1.8 s / 4.0 s | 2.0 s / 4.1 s | 9 → 10 |
| Amazon, Flipkart, Blinkit (still old layout) | 2.2 / 1.8 / 1.8 s first; 4.2 / 4.0 / 3.9 s quiet | 1.9–2.2 s first; 3.9–4.2 s quiet | | | 9 → 10 |
| CRED | 1.8 s / 2.1 s | 2.1 s / 2.1 s | | | 5 → 5 |

- First numbers are not slower on any page (Overall 2.3 → 2.1 s).
- **Overall quiet time is slower (2.6 → 4.4 s, +4 calls) and does not meet "not slower".** Cause: the Overall breakeven pass (D5: one hidden P&L pass) — at 1440 × 900 the "Is the spend working?" section is already on screen, so it starts on load. It adds `cogs-monthly` ×3 (one duplicate; on this local server the endpoint 404s and retries — the same artefact described above for P&L; with the real endpoint each month is asked once) and the P&L computation. With the pass switched off Overall measured 7 calls, 3.2 s cold / 2.3 s warm (the +1 call is the light `{adsCampaigns}` request). The pass starts only when that section enters the viewport (so on shorter screens / before scrolling it is not started).
- Every tab (new or old layout) makes one extra call: the light `{adsCampaigns}` request (D3 campaigns). It is made once per range and cached for the session.
- Parked for your decision: either accept the +1.8 s on Overall quiet time (breakeven bars appear a moment after the rest of the page, nothing above them waits), or move the pass behind a click ("Show breakeven"). To be re-measured on the production build in the release gate.

### Ads A2 (all tabs in the new layout), same setup
First numbers / quiet, cold: Overall 1.9 / 4.4 s (baseline 2.3 / 2.6), D2C 1.9 / 3.9 (2.2 / 4.3), Amazon 1.9 / 3.9 (2.2 / 4.2), Flipkart 1.9 / 4.0 (1.8 / 4.0), Blinkit 2.1 / 4.1 (1.8 / 3.9), CRED 1.9 / 2.1 (1.8 / 2.1). Calls 10 (CRED 5). Channel tabs are within noise of the baseline; Overall quiet time is the same +1.8 s as in A1 (breakeven pass, parked above).
