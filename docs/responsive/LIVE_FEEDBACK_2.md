# Live feedback 2: stale numbers after a date / filter change

Branch `fix/live-feedback-2` (from main 6c8a29b3). Owner report: on phone, Logistics Performance, MTD to 1-15 Dec, the cards kept the OLD numbers for about 10 s under the NEW date.

## Root cause

Every page kept its last payload in state while the next one was on its way. Three variants:

1. Data kept, loading flag set later: `data` stayed non-null and the "loading" flag was set inside an effect (after the first paint). The page showed the old payload under the new header range (Logistics, Support, Customer, Agent activity, Courier allocation, Inward).
2. The old payload was shown on purpose behind a soft sweep (`ReloadVeil` / `MReloadVeil`, "dim") once data existed. The sweep is a thin bar, the numbers underneath stay readable (Logistics, Sales/Overview/P&L filter and channel changes, Inventory windows).
3. Side payloads with their own range never checked it: Overview logistics tile, Overview customers tile, Logistics COD/Prepaid breakdown copy, Ads cache slice, Inventory Health window.

## The mechanism (shared)

`src/staleGate.js` (pure, unit tested in `src/staleGate.test.js`):

- `requestKey(...parts)`: the key of what is asked for NOW (range, comparison, server-side filters, direction, window).
- Every payload is stored WITH the key it answers (`{ d, k }`, `dataKey`, `rawScope`, `custRange`, `dataWin` ...).
- `gate(value, loadedKey, reqKey)` returns the payload only while its key equals the key asked for now, else `null`. The page then renders its existing skeleton for `null` (same as first load).
- `createSessionCache(max)` is a small LRU. A key fetched earlier in the session is put on screen in a `useLayoutEffect` (before paint): no skeleton, no debounce. The request still runs and refreshes it quietly.

Because the gate is computed in render, there is no frame between "range changed" and "skeleton" (the old code needed an effect to set loading).

## Rule per page type (one rule each)

| Page type | Rule |
|---|---|
| Data pages (Overview, Sales, P&L, Ads, Logistics Performance, Customer, Support, Agent activity, Inward, Courier allocation (desktop), Inventory Health / Sales & allocation) | Skeleton (the page's existing one: `PageSkeleton`, `MSkeletonStack`, `SkeletonStack`, `CardState`) while the key differs; cached key = instant |
| Big multi-section pages that refetch only for non-default filters (Logistics Cost) | Unchanged: dim to 0.55 plus the reload sweep, because the page has no date range and the common filters are cut client-side from the loaded cube. Listed under "Left" |
| Client-side filters (Logistics courier / zone / SDD-NDD, Sales/Inventory client cuts, CN received months) | No refetch, key unchanged: no skeleton, no flash (checked) |

## Per page status

| Page | Status | Notes |
|---|---|---|
| Logistics Performance (phone, desktop) | done, committed first (a1f3697a) | key = range + direction + payment + pickup/drop geo + category + sub-category. COD/Prepaid breakdown copy cleared on every range / direction change. Filter-option lists kept from the last payload so the sidebar never empties |
| Sales (all channel tabs, sub-tabs), Overview, P&L | done (a1f3697a) | main `/api/bq` payload carries `rawScope` (range + every server-side filter; channel tab is not part of it because it does not refetch). Retry / refresh buttons now send the same filters as the fetch effect (they used to send none) |
| Overview tiles (logistics, customers) | done | each carries its own range; cached per range |
| Ads | done | the sliced ads-file copy carries its range; cached range slices before paint |
| Inventory Health | done | window (7/15/30 d) tagged; cached windows instant |
| Inventory Sales & allocation | done | static copy valid only for ranges inside its window (client re-cut = instant), live answer keyed by range + filters |
| Inventory Inward | done | answer keyed by range + filters, session cache |
| Customer Intelligence | done | `custRange` compared with the asked range, session cache |
| Customer Support (both fetches) | done | main (grain, range) and detailed tables (grain, end) keyed |
| Agent activity | done | keyed by range |
| Courier allocation (desktop lookback window) | done | keyed by lookback |
| Courier allocation phone, CN received, Product cost, ledgers, documents | not changed | no date range / server filter (static weekly files or all rows loaded once, cut client-side) |
| Logistics Cost | left | see rule table; waiting for OK on whether the non-cube refetch should also use a skeleton |

## Time to correct numbers (5 s delay added in the harness; cached API on 3020, fake clock 12 Dec)

Harness `.hf2/timing.mjs` (untracked): every `/api/*` and `*-data*.json` request is delayed 5 s after the page settled, then the date is changed MTD to "Last 7 Days". Columns: skeleton visible at t=0 (yes) ; ms until the new numbers are on screen (loaded state); "old numbers under new range" = never seen in any 100 ms sample.

| Page | 360 | 390 | 768 | 1366 | old numbers seen |
|---|---|---|---|---|---|
| Logistics Performance | 10.0 s | 9.9 s | 9.9 s | 9.8 s | never |
| Sales (Overall) | 10.5 s | 10.4 s | 12.0 s | 5.4 s | never |
| Overview | 10.8 s | 10.7 s | 10.8 s | 11.3 s | never |
| P&L | 10.6 s | 10.4 s | 10.5 s | 10.7 s | never |
| Ads | 0.7 s (file slice) | 0.6 s | 0.7 s | 5.0 s | never |
| Customer Intelligence | 9.8 s | 9.8 s | 9.7 s | 9.8 s | never |
| Customer Support | 5.1 s | 8.2 s | 5.0 s | 4.8 s | never |
| Inventory Inward | 5.0 s | 5.2 s | 5.0 s | 5.1 s | never |

Times above 5 s are several delayed requests in sequence (static file miss, then the live route, plus the previous-period request); they are the delay, not new work. Before the fix the same change showed the old numbers for the whole wait (Inward phone was flagged by the harness on main).

Other changes measured:

| Check | Result |
|---|---|
| Logistics Reverse toggle (390 and 1366) | skeleton at once, correct after 7.8 s (1366) / 12.4 s (390, two requests) |
| Sales category filter (server-side, 1366) | skeleton at 0.4 s, correct 4.7 s |
| Logistics courier filter "Bluedart" (client-side, 1366) | no skeleton at any sample, numbers changed in 0.7 s (sidebar closing) |
| Going back to an already loaded range (session cache) | Logistics 7 ms, Sales 19 ms, Inward / Sales & allocation (client cut) instant, no skeleton |
| Overview back to a loaded range | main numbers instant, tiles with their own request (logistics, customers) now cached too |
| Inventory Sales & allocation date change | 0.7 s, no skeleton (client re-cut of the static file), never old numbers |
| Inventory Health window toggle | not measurable here: the cached API has no 30 d file; the same hang happens on main |
| Courier allocation lookback, Agent activity | harness could not drive their controls; covered by unit-level key check only |

## Visual QA (loading / transition states)

Contact sheets (360 at 200 ms, 390 at 2 s, 768 at 2 s, 1366 at 2 s) in `live_feedback_2_shots/`. Looked at every sheet: skeletons are the existing shapes, no overlap, no layout jump between width classes, no horizontal scroll, header and tabs stay sharp.

| Page | 360 | 390 | 768 | 1366 |
|---|---|---|---|---|
| Logistics Performance | ok | ok | ok | ok |
| Sales | ok | ok | ok | ok |
| Overview | ok | ok | ok | ok |
| P&L | ok | ok | ok | ok |
| Ads | ok (instant) | ok | ok | ok |
| Customer | ok | ok | ok | ok |
| Support | ok | ok | ok | ok |
| Inward | ok | ok | ok | ok (existing faded desktop skeleton) |

Loaded-state pixel diff against origin/main 6c8a29b3 (15 screens x 390/768/1366 = 45): 40 identical, 5 with 0.01 to 0.05 % of pixels different (clock / time text); no layout difference.

## Side effects to know

- A server-side filter change on Sales / Overview / P&L now replaces the page by its skeleton (it used to dim); a page component therefore remounts after such a change (local selections inside the page reset, tab / channel state lives in App and stays).
- Retry, Refresh and "Load" buttons on the main pages now send the filters the fetch effect sends.

## NavAI

None: no endpoint, metric or number changed.
