# ROUND 5 report (unattended run, 21 Dec 2026)

## 1. Preview link
See the message that accompanied the push (Vercel preview of the final commit of this file).

## 2. Summary
- View all / Show all N now opens one shared centred modal (search, sort, sticky header, Export, Esc/outside/x) in 20 places; cards keep their height (ROUND5_part_A.md).
- Stock-out rule (3+ D2C units in 12 months) is built on the page; the data is not yet available (waiting for OK, see below).
- "est." pills removed from all P&L tiles; the card-level cost-sheet note stays.
- One skeleton kit (tile row / chart / 5 table rows, reduced-motion safe, 8 s "Still loading. Large range", per-card "Couldn't load this card" + Try again) on all desktop pages, tabs, drill-downs and reloads (ROUND5_part_B.md).
- Partial current day: marked with S2's estimated-days pattern on every daily chart, excluded from best/lowest/vs-average/What stands out; Support opens on the last complete day (ROUND5_part_C.md).
- Focus ring is keyboard-only (:focus-visible via html[data-kbd]); 71 mouse clicks across 12 pages show no ring.
- Checks on final HEAD: 767 tests pass, build ok; agents' phone/tablet diffs (390/360/768, flag off/on) showed only proven per-run noise; hover tests: no card height change.

## 3. Stock-out count before/after
105 before. After: not computable offline (no 12-month D2C units per SKU in any cached file). Page rule ready: it filters once `d2cUnits365` exists; until then all 105 rows stay visible with a note. Waiting for OK for the data job.

## 4. Env variables (Production vs Preview)
Both failing endpoints (P&L "Cost sheet couldn't be loaded", Inventory "cogs-monthly 500") come from api/cogs-monthly.js, which needs only SUPABASE_URL (Postgres connection string); missing it returns 500 "SUPABASE_URL not configured". Live main loads them if Production keeps SUPABASE_URL (no commit touched the API). Preview scope could not be seen. You must add: SUPABASE_URL (same value as Production) to Vercel Preview, then redeploy the preview. Confirm first via the preview logs. Details: ROUND5_part_A.md.

## 5. Five slowest endpoints (payload, fix) - from sizes + earlier timings, no new queries
1. /api/logistics-cost and /api/courier-allocation: 30-60 s first load; cost file 25 MB (2.6 MB gzip). Build default-filter cube in the nightly job, stream cost scopes separately.
2. /api/bq live uncached filters: 8-25 s; pnl_detail 11.7 MB, adsCampaigns 31 MB, pnl-data.json 32.7 MB. Trim fields, split Ads campaigns by platform, preload last-month P&L after idle.
3. /api/product-cost: 12-15 s, 3.3 MB. Summary tiles first, tree on tab open.
4. /api/sales-allocation: 11.4 s, 4.3 MB (static file 48.9 MB). Split by card, don't preload.
5. /api/customer: 9 s first call. Pre-build more default ranges in the hourly job.

## 6. Loading coverage
Summary: first load 19 yes / 4 no / 2 n/a; reload 14 yes; failure card 14 yes / 8 no (each "no" has a reason: NavAI typing dots, Documents launcher cards, ledger iframes, legacy filter list, COGS/BOM/ledger banners). Full table: ROUND5_part_B.md.

## 7. Waiting for my OK
- Item 2: approved and built (see Follow-up 21 Dec); no longer waiting.
- Item 3: add SUPABASE_URL to Vercel Preview (settings change, not done by us).

Known small gaps: Overview Customers/Inventory-snapshot tiles keep their skeleton if their fetch fails (shared fetch swallows the error); Sales/Ads/P&L partial-day views could not be captured (cached API has no ranges ending today) - covered by unit tests.

---

> Resume phrase: "continue Round 5 from ROUND5_REPORT.md". Status below is the source of truth; parts are in docs/responsive/ROUND5_part_*.md and are merged into this file at the end.

## Status
| Item | Owner | Status | Commit |
|---|---|---|---|
| 1 View all modal | agent A | done: 20 places, see ROUND5_part_A.md (phone/tablet diff pending) | 188f9c6d, 28c2ef63, 8c273c63, 5d573bee |
| 2 Stock-out filter | agent A | page rule built; data job built after approval (see Follow-up 21 Dec) | 188f9c6d |
| 3 Cost sheet / COGS env | agent A | done (analysis): Preview needs SUPABASE_URL; see ROUND5_part_A.md | docs only |
| 4 Remove est. pills | agent A | done | ec287fe1 |
| 7 Focus ring keyboard-only | agent A | done (root rule + check script) | 785e9752 |
| 5 Skeletons everywhere + speed | agent B | done, see ROUND5_part_B.md (one pending file: HistoryCardV2, after agent A) | 3b866484 ... see part B |
| 6 Partial current day | agent C | done, see ROUND5_part_C.md (phone/tablet diff result in that file's final section) | see git log: partial-day |
| Final checks + push | lead | done | see git log |

## Waiting for OK
- Item 2 data job: approved and built (Follow-up 21 Dec).
- Item 3: add `SUPABASE_URL` to the Vercel Preview scope (settings change, not done by us).

---

## Follow-up (21 Dec)

Suraj approved item 2 and asked for the follow-ups below. Branch revamp/desktop, local commits only (not pushed by this agent). Base for the checks: 323da368.

### 1. 12-month D2C units per SKU (item 2 data job): built
- Final query text (scripts/inv-d2c365.mjs): D2C = Channel Shopify, SubChannel MyFrido + Mobility, last 365 complete days, cancelled orders left out (as the card's tooltip says), grouped by masterskucode. **Dry run: 197,562,428 bytes (197.6 MB)**, under the 250 MB stop line. Read-only dry run, never executed.
- Where it runs: inside scripts/generate-inv-cache.mjs, so no new table and no change to export_to_supabase.mjs. api/inventory.js (the fallback) does not run it and omits the field.
- **Gating rule (one rule):** the query runs only when the workflow's nightly gate is on (the 21:00 UTC run = 02:31 IST, or a manual refresh_cost dispatch; passed as D2C365_NIGHTLY from the existing costgate step) AND the previous inv-data-30d.json has no d2cUnits365AsOf or one older than 12 h. Catch-up: if a stamp exists but is older than 36 h (a night was missed) it runs at the next hourly run. Every other hourly run carries the previous per-SKU values and the stamp forward unchanged. A previous file with no stamp waits for the nightly window. A failed query keeps the previous values (run never fails because of it). Unit test: src/invD2c365Gate.test.js.
- Cost: 197.6 MB once a day (not 4.7 GB).
- Payload (additive): each SKU row in inv-data-7d/15d/30d.json gets d2cUnits365 (0 for a SKU with no D2C sale in the year) and each file gets d2cUnits365AsOf. Browser data cache version bumped v1 -> v2 (src/dataCache.js DATA_CACHE_VERSION; there is no separate inventory-cache constant). Readers stay tolerant: stockOutRows keeps every row and the card says so while the field is absent.
- Page: stockOutRows reads d2cUnits365 exactly as named (rule >= 3). Verified in the browser at 1366 x 768, DPR 1.5, with an in-browser synthetic rewrite of the cached file (test only, nothing written to public/): with synthetic values the card, the modal count and the What stands out line all read 70 of the 105 rows; with the real cached file (no field yet) the card still shows 105 and the explanatory subtitle.
- **Stock-out count 105 -> ?: not known yet.** It fills after the first nightly job run (the next 21:00 UTC run after this is merged and deployed). Check the card after that run; I did not invent a number.
- NavAI (CLAUDE.md sync rule): PULSE_METRICS item 50 (knowledge/ and docs/ mirror) now has one sentence on the 3+ D2C units in 12 months rule. Still to update by hand: frido-data-connector/knowledge/ENDPOINT_MAP.md (nothing changes for endpoints; note inv-data-*.json gained d2cUnits365 / d2cUnits365AsOf), frido-data-connector/knowledge/repo-scope.json (no new file in scope; scripts/inv-d2c365.mjs is new if scripts are listed), docs/pulse_test_set.csv (add a question: how many SKUs are out of stock on the website with stock in the warehouse and 3+ D2C units in 12 months). No lib/ change. **NavAI needs a canary redeploy** (merging to main does not redeploy the connector; manual gcloud deploy).

### 2. Overview Customers and Inventory-snapshot tiles: error card + Try again (desktop)
- Cause: App.jsx swallowed both fetches (.catch(() => null) / .catch(() => {})), and loadDataFile answers null for a failed file, so the tile stayed on its skeleton for ever.
- Fix: src/overview/tileFetch.js (runTileFetch, customerTileFetcher, fileTileFetcher, tileError). The shared fetch now passes the error through (non-200 from /api/customer and a null file answer are errors). App.jsx keeps one error state per tile and a retry that re-runs only that fetch. OverviewDesktopV2, MarketingCustomers (Customers card) and StateOfBusiness (Inventory card) render CardState error + Try again. The error card shows only while there is no data; a failed re-fetch keeps the numbers on screen. No other consumer of these two fetches exists (grep: the phone OverviewPage and the alerts use the same state but ignore the error; phone / tablet get no new UI).
- Test: src/overview/tileFetch.test.js (error -> error set; Try again calls the fetch once more and clears the error; non-200 customer is an error; null file is an error). Browser check at 1366 with both requests forced to 500: 2 error cards, no skeleton; Try again on Customers made one /api/customer call and no inventory call.

### 3. RELEASE_CHECKLIST: After release
Added the 5 slowest endpoints with their fixes (Logistics Cost / Courier allocation first), the "first nightly run fills d2cUnits365, check the stock-out count" item and "add SUPABASE_URL to the Vercel Preview scope".

### 4. Final checks
Checks ran on code commit 967f81b1 (clean tracked tree); the one commit after it changes only this report. Base for comparison: temp worktree of 323da368.
- (a) ESLint src + api: base 508 errors / 61 warnings, head 508 / 61, identical per file (App.jsx 354/30, api/bq.js 8/0, unchanged). No new errors.
- (b) Phone / tablet pixel diff, 390x844, 360x780, 768x1024, flag off and on, 10 pages (Overview, Inventory Health, Sales, P&L, Support, Logistics performance, Logistics cost, Ads, Customer, Courier allocation) = 60 shots, base (323da368, own Vite port, dummy VITE_API_URL=http://127.0.0.1:3020 and dummy VITE_SUPABASE_*) vs head: 53 identical, 7 differ by 1.2-3.5k px of text anti-aliasing (maximum colour step about 116, text-sized clusters, nothing moved). Noise proof: base vs base re-capture shows the same kind of diff in 8 other files at the same size (68 to 1.7k px), and head vs head re-capture reproduces 3 of the 7 with identical pixel counts (1728, 1185, 3461). A third base capture on a second base server vs head differs in only 2 files, both of which also differ between base captures with the same counts (ads tablet 1728, support phone 360 3588). So the differences are per-run render noise, not a change. The error card and the new field are desktop / data only.
- (c) npm test: 83 files, 777 tests passed.
- (d) npm run build: built OK.

---

## Merge decision (21 Dec)

Release prep merged origin/main (df12bbb0) into revamp/desktop. Main had moved 228 commits since the branch point; 12 were real code/feature commits (the rest are bot cache commits; see MAIN_COMMITS_IN_NEW_LAYOUT.md).

**Customer Support + Agent Activity default range = main's #157 month-to-date, per Suraj.** Both pages share one range (`csRange` in App.jsx), so both default to the 1st of the month through yesterday. My earlier "yesterday only" default is dropped (the `istYesterdayStr` call in that initial state is gone).
- **Today's partial day is excluded:** the end date is always yesterday in IST, never today. Computed by `mtdDefaultRange()` in `src/shell/partialDay.js` from the app clock (IST), not the browser's local date. Main's own code used the browser-local date; the IST version gives the same result for users in India and fixes the 00:00-05:30 window for anyone else.
- **Edge case, per Suraj:** on the 1st of a month there is no complete day in the month yet, so the default is the whole previous month (1 Jan rolls back to 1-31 Dec of the previous year).
- Unit tests (`src/shell/partialDay.test.js`): mid-month, the 2nd, the 1st, 1 Jan, and an IST-not-UTC boundary at 00:30 IST.
- Main's comparison logic for the MTD range is unchanged (the previous-period maths in CustomerSupportPage.jsx is main's).
- Still works with a range that ends today: the Support "Day view" partial-day note and the charts' partial-day marking stay; the new Agent Activity page shows a one-line partial-day note when its range includes today.
- Why: it is main's behaviour and the user-visible default people already have; it already leaves out today's partial day, which was the reason for the yesterday-only default.

**Other merge resolutions.** App.jsx loading overlay + error: old layout keeps main's red banner and overlay; the new layout uses the per-card error. Support page render: all props kept (`onAgentActivity` from main, `v2` and `onStatus` from this branch) plus main's agent-activity page block. CustomerSupportPage signature: `onAgentActivity`, `v2`, `onStatus`.

**Agent Activity in the new layout** (desktop new layout only, `api/agent-activity.js` untouched): sidebar sub-entry under Customer and an Intelligence | Support | Agent Activity switch in the header, both gated by the `customer:agent-activity` permission like main; table skeleton, reload veil, per-card "Couldn't load this card" + Try again, "Show all N" modal for long agent lists, shared Export, keyboard-only focus ring (through the existing `html[data-kbd]` rules; no ring on mouse click), same numbers as main's page.

**Tests pinned to the 1-15 Dec cache** (Mobility whitelist guard on `public/*.json`, previous-period Offline on `pnl-data.json`) now skip unless that window is on disk, because the merge brought in main's newer nightly caches (1-20 Dec). `pnlAccess.test.js` counts 62 grantable tabs (adds `customer:agent-activity`).

## Release-prep checks after the main merge (21 Dec)

Code checked at 3e44306a (clean tracked tree); later commits are docs only. Base = temp worktree of origin/main df12bbb0, both apps on spare Vite ports, cached local API (no live BigQuery), fake clock 12 Dec 2026 10:00 IST, animations off.
- npm test: 84 files, 782 passed, 5 skipped (the three data tests pinned to the 1-15 Dec cache skip now). npm run build: ok.
- ESLint src + api per file vs main: 504 errors / 62 warnings on this branch, 508 / 62 on main. Files that differ: App.jsx 349 / 30 (main 353 / 29), PnLPage.jsx 7 / 3 (main 7 / 4). No file with more errors than main.
- Phone / tablet (390, 360, 768, flag off and on, 18 pages incl. Stock Explorer inside Inventory Health): identical to main except (a) intended number changes (D2C net option C, previous-period Offline, orders = units where no order data, FASR/RASR) and (b) text anti-aliasing bands of 100-450 px that also appear base-vs-base (proved by re-captures).
- Desktop flag off (1366 and 1920, 18 pages plus 34 channel / sub-tab routes at 1366): identical to main except the intended changes listed in the release summary. Two leaks were found and fixed: the category-matrix Export button (Sales channel tabs) and the EBO header Export menu rendered in the old layout; both now render only in the new layout.
