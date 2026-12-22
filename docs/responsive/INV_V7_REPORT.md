# Inventory v7 round — merge + courier wording (agent M part)

*(The Inventory history card (v7.5) section is appended below by the next agent.)*

## Merge (origin/main → revamp/desktop)

- `origin/main` at merge time: **e478d204e6635e8164a0b2149794807743e962ce** (504 commits ahead of d10c324c; includes #148 rollupInventory, #149 inventory_daily_page, #150 Historical inventory section, #151 daily history check, packaging tab work, hourly data-cache commits).
- Merged locally with a merge commit (`0d94660b`), no rebase. Nothing pushed; local `main` still d10c324c.
- Conflicts (4 files) and resolutions:

| File | Conflict | Resolution |
|---|---|---|
| `.gitignore` | both sides added blocks | kept both (our `.alloc_work/`, `.alloc_cache/` + main's `scripts/`, `inv-data*.json`, `inv_8am.json`, `scripts/test-output/`) |
| `src/App.jsx` | `<InventoryPage …>` props | main's new `isAdmin` prop added to our line (kept `v2`, `onStatus`) |
| `src/InventoryPage.jsx` | signature + Health page line | signature has both `v2, onStatus` and `isAdmin`; `<InventoryHealthPage … isAdmin={isAdmin} … v2=…>` |
| `src/inventory/InventoryHealthPage.jsx` | imports; `Inner`/page signatures; props | kept both imports (our `HealthDesktopV2`, `fmtUnitsShort` + main's lazy `HistoryDesktop/HistoryMobile`, `LazyOnView`); `isAdmin` + `v2` on both components |

- **History hook for the new layout:** `InventoryHealthPage` builds `historyNode` (main's existing `HistoryDesktop`, admin only) and passes it to `HealthDesktopV2` (`m.historyNode`), rendered above the cost card. Until the v7.5 card replaces it, new layout shows main's history section; old layout / phone / tablet unchanged (main's code paths).
- Phone/tablet code paths: every phone/tablet file is as on origin/main (no conflict touched them).
- Test fix: `src/customer/customerInsights.test.js` read `public/customer-data.json`, which the hourly job rolls forward (now 1–15 Dec) so 6 tests failed after the merge. Pinned it to a frozen copy `src/customer/fixtures/customer-data-2026-12-12.json` (the file the tests were written against).

### Checks after the merge
- `vite build`: passes. `vitest`: all pass after the fixture pin (the old `pnlAccess` failure no longer fails — main fixed it). ESLint: no new problems (InventoryPage.jsx 5 errors/2 warnings, InventoryHealthPage.jsx 5/4 — identical counts on pre-merge and origin/main versions; `src/inventory/desktop` clean).
- **Phone/tablet captures** (6 pages × 6 sizes = 36) merged tree vs a **clean origin/main checkout** (temp worktree **`C:\wt-main-v7`**, node_modules junction, left in place): **31 identical, 5 differ by 0–37 pixels** (header strip text only: customer 390/768, logistics 844×390, overview 390, sales 390). A re-capture of customer 390/768 on the merged tree is byte-identical to main → anti-aliasing noise, not a change. Captures: `C:\wt-revamp-baseline\mobile_v7_merged` / `mobile_v7_main`.
- **Parity on cached data, merged vs pre-merge** (second temp worktree `C:\wt-pre-v7` = bd94b06e with merged `public/` copied in, so only *code* differs): page text compared old layout and new layout for Overview, Sales, P&L, Ads, Logistics Performance, Logistics Cost, Customer, Customer Support, Inventory Health, Inventory Sales & allocation, Inventory Inward, Courier allocation → **identical in all 12 pages × 2 layouts**. Nothing a revamped page shows changed because of main's changes. Main's `src` changes touch only Inventory Health (history section), Product Cost packaging, mobile header bits and permissions — none feed those pages' numbers.
  - Limits: Cost, Customer, Support and Inward show their local error/loading state in this harness (no live API / Supabase), so for those pages "identical" means the same state; main did not change any of their source files (checked via `git diff --stat`), so parity cannot have moved.
- Courier allocation page numbers: unchanged after merge (page text identical to pre-merge).

## Courier wording (no logic changes)
- Contracts (Standards & cost → Contracts): inactive with an end date → "Inactive since …: decide renew or close" (Urbanbolt, end 2027-01); open-ended → "Inactive since …: decide whether to keep the account" (Swift, SkyAir, Shiprocket). `CourierAllocDesktop.jsx`.
- Rate table, volume-discount-missing reason (Shadowfax case) now ends "…volume discount is not on it: check for credit notes, else send to invoice audit"; other "send to invoice audit" lines unchanged. `allocInsightRules.js`, `alloc.test.js` updated (10 tests pass).
- NavAI: item 51 in `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md` → "last full month's parcels" (was "current Nov parcels") + the invoice-audit and contract wording. Labels only; canary redeploy at release.
- "SepNov" / "Nov" CSV column names left as they are.

## Inventory history card v7.5 (new layout, admin only)

### What was built
- Card **Inventory history** is now card 8 on Health (final order: headline + KPIs, Warehouse health, What stands out, Website vs warehouse, Inventory detail, Stock and sale by location, Slow and dead stock, **Inventory history (admin)**, Inventory cost detail (cost access)). Loaded lazily (own 42 KB chunk, only fetched when the card scrolls into view), so Health's first load is unchanged.
- Files: `src/inventory/desktop/history/{HistoryCardV2.jsx, HistChart.jsx, historyCss.js, historyV2Model.js, historyV2Model.test.js}`; rules in `src/inventory/inventoryInsightRules.js` (`HISTORY_RULES`, `HISTORY_TEXT`); wiring in `InventoryHealthPage.jsx` (`historyNode`) and `HealthDesktopV2.jsx` (order). All maths come from main's `src/inventory/history/model.js` and `api.js`; no new endpoint or query. Class prefix `iv-h-`.
- Trend (tiles, two summary lines from rules, Daily stock Total/RTD/RAW with hatched no-data band, dashed join, opening/closing points, hover with Total/RTD/RAW/RAW blocked; Biggest movers Sub-category|SKU, Rising 5/Falling 5, sparkline, change K and %, "Show all n" full table with sort/search/paging); Product history (grouped search, keyboard, level switch, 4 tiles, stacked RTD+RAW chart with warehouse switch, By warehouse, SKUs in sub-category); Stock on a date (date picker, Sub-category|SKU|Warehouse, top 5 + Show all, total row, full-day Excel by SKU x warehouse). Phone, tablet and switch-off paths untouched.

### Checks
- vitest: 56 files / 589 tests pass (6 new). ESLint: 0 problems in `src/inventory/desktop/history` and `health`; `InventoryHealthPage.jsx` keeps its 7 older problems (same on both parents). `vite build` passes.
- Screenshots in `C:\wt-revamp-baseline\desktop\`: `inv_health_{1024,1280,1440,1920}_{rail,exp}.png` (8) and `inv_compare_history_{trend,product,date}_vs_mockup.png` (built left, v7.5 mockup right).
- Layout (all 8 widths/rail states): scrollWidth = window width; no table scrolls sideways; the two Trend columns are equal height from 1280 (551/551 at 1280/1440/1920, 556/556 at 1280 expanded); at 1024 they stack (529 / 562 as designed).
- Click-test (1440, mock data), all pass: 7/15/30 days, Custom, Total|RTD|RAW, chart hover (shows RAW blocked), Sub-category|SKU movers, Show all table and Back, mover row -> Product history, warehouse switch, SKU row drill-down, Find box (focuses the search, 2+ letters grouped results, arrow keys + Enter, clear X), Stock on a date (date picker, level Sub-category/SKU/Warehouse, Show all), Export menu (3-sheet item and per-view item; the per-day Excel downloaded, 16 KB).
- Parity vs main's old history section on the same data (opening, closing, change, went out of stock, movers, product/date values): 30 days: opening 9.73L (17 Nov), closing 9.91L, +1.9% / +18.0K, 520 SKUs out of stock; 7 days: 9.76L -> 9.91L, +1.5% / +14.7K, 107 SKUs. Old and new show the same opening/closing/change/OOS and the same rising/falling order (Active Sports Socks +54,652 new; Orthotics Posture Corrector Pro 23,574 -> 41,971 +78.0%; Cloud Comfort Arch Support Slippers 91,718 -> 75,058 -18.2%; 3D Eye Mask 15,089 -> 2,520 -83.3%; Ultimate Car Neck Rest Pillow 24,750 -> 13,608 -45.0%). Active Sports Socks product history: opening 0, closing 54,652 (same as old list). Stock on 17 Nov: 9,73,173 total, same as old opening. This was a spot-check of the headline numbers, not a full cell-by-cell compare of the three chart days or of every product/day.
- Phone/tablet vs clean origin/main (Inventory, 6 sizes): 5 identical, 360x780 differs in ~480 scattered pixels (same page height, chart anti-aliasing, deterministic on re-capture; the same kind of noise as after the merge). No phone/tablet file was changed in this step.
- Speed: the card is a separate lazy chunk and Health's entry bundle only gains the `lazy()` call, so Health is not slower. I did not run a timed cold/warm comparison.
- Local `main` is still `d10c324c`; nothing pushed.

### Differences from the v7.5 mockup (seen in the compare images)
1. No **Product** level (switch is Sub-category | SKU, and the search has no "Products" group): the history data has no product-name level, only sub-category and SKU.
2. Numbers and names differ from the mockup because the mockup's are illustrative (e.g. +2.1% vs live +1.9%, mockup's Orthotics Posture Corrector Pro +19.3K vs +18.4K).
3. Mockup shows the sparkline as an area; mine is a line. Mockup chart has an area fill and x-axis marker for the last day in bold; mine has plain labels.
4. Range text adds "2 without" (days with no data) and the Closing tile says "today, as of 23:46" (mockup "21:46"): from data.
5. The SKU list in Product history shows **OOS days** (mockup: days no RTD): per-SKU days without ready stock are not in the history data.
6. The Stock-on-a-date table has a "Today" column and the date control is a small field with a calendar icon; in the mockup the field is wider and includes "any day since 20 Oct" in the box (mine is next to it).
7. Chart axis ticks use K/L units and fewer gridlines; the mockup shows slightly different tick values (auto-scaled).
- Inward dates are not in the history data, so "added on" days are inferred from day-over-day rises in stock (shown in the Change tile subtitle).

### Left out for lack of data / test limits
- Product and date views were tested with data derived from the real trend file (each SKU's day value split across warehouses by that day's warehouse totals), because the real endpoint needs the live database. Warehouse-level "Days no RTD" values there (e.g. 21-22) come from that split; with real data they are days where the warehouse had zero ready stock.
- The first Export item (3-sheet range file) calls the `kind=long` history query, which the test server does not serve; it threw "p.rows is not iterable" there. That code is main's `downloadTrend`, unchanged and used by the old card too. Please try it once on a deployed preview with real data.
- Location/facility filters cannot be mocked, so parity was checked with the category filter only.

## Questions for Suraj
1. Temp worktrees left for you to delete when you like: `C:\wt-main-v7` (clean origin/main) and `C:\wt-pre-v7` (bd94b06e + merged public/). Both have a `node_modules` junction to `C:\wt-revamp\node_modules` — remove the junction first (`rmdir`), do not recursive-delete through it.
2. Until the v7.5 history card lands, the new layout shows main's own history section (old styling) — fine as a stop-gap?
3. NavAI: no endpoint or metric logic changed in this step (history card re-uses main's history API and maths), so no NavAI update or redeploy is needed.
4. Please check the 3-sheet range Export on a preview with real data (see "Left out").

## Trace of the 360x780 Inventory phone difference (17 Dec)
Question: the earlier phone check showed about 480 scattered differing pixels at 360x780 between clean `origin/main` `e478d204` and our branch. Which element?

Method: temporary detached worktrees of `e478d204` (main) and `bd94b06e` (pre-merge), each served by its own Vite (same config, local test login, no API, Supabase blocked). Inventory Health captured full page at 360x780 (touch/mobile, fake clock 12 Dec 2026 10:00 IST, animations off), twice each, plus current HEAD. All three trees carry the same `public/inv-data.json` (identical checksum).

Result:
- main vs main (2 runs): 0 pixels. HEAD vs HEAD (2 runs): 0 pixels. Captures are deterministic.
- main `e478d204` vs HEAD: same size (360 x 2844) and **0 differing pixels**. Same result with the API routes answered by the local read-only server.
- Pre-merge `bd94b06e` is 2695 px tall against 2844 px for main and HEAD. That is only because it does not yet contain main's later phone changes, so it is not a valid reference for this question.
- Conclusion: no element in our branch changes the phone Inventory page. The ~480 pixels seen earlier were not reproduced with identical data and a fixed clock; the likely cause was the earlier comparison using different data or timing between the two trees (hourly cache file / live clock), which gives chart anti-aliasing noise. Nothing to fix; no phone/tablet file changed.
- The temporary worktrees were removed (junctions first). Git refused to delete the `.git/worktrees/wt-tr-*` metadata folders (permission denied, same as for older worktrees); harmless, `git worktree prune` can clear them later.
