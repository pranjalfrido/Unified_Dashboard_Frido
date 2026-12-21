# ROUND 5, part B: item 5, standard loading everywhere (skeletons) + speed

Agent B. Branch `revamp/desktop`, local commits only. Desktop / new layout only (>= 1024 px, `isDesktopNL()`); phone and tablet keep their own loaders (proved pixel-identical, see Checks).

## What was built

One shared kit, `src/shell/` (CSS injected once from `skeletonCss.js`, desktop-only classes `.nsk-*`):

| Piece | What it does |
|---|---|
| `<Skeleton shape="tiles" / "chart" / "table">` | the three shapes: tile row, chart area (bars), table (header + 5 rows). Soft shimmer; **no shimmer and no sweep under `prefers-reduced-motion`**. Fixed `min-height`. |
| `<CardState loading error retry shape height>` | one card: skeleton, then (after 8 s) "Still loading. Large range" under the skeleton, or on failure ONLY that card shows "Couldn't load this card" + Try again (retries just that fetch where the page has a per-card fetch, else the page's reload function). Loaded content keeps the skeleton's height (`nsk-keep`, min-height). |
| `<CardError retry>` | the failure card (no raw error text on the page; the detail is only a tooltip). |
| `<SkeletonStack>` / `<PageSkeleton>` | tile row + chart + table: a page that waits on ONE payload shows one skeleton per card (still separate card components). |
| `<LoadingLine rows>` | small "Loading..." lines inside a card: skeleton on desktop NL, the caller's own markup elsewhere. |
| `<ReloadVeil>` | for reloads with cards already on screen: the old content keeps its height, a soft sweep runs over it (below the header, so header / sidebar / tabs / filters / date picker stay sharp), with the same 8 s note. No spinner, no blur. |
| `useStillLoading(active)` | the 8 s hook (`skeletonKit.js`). |

Wired in (all gated on desktop NL; every change is additive for phone/tablet):

- `LoadingOverlay.jsx`: on desktop NL renders `ReloadVeil` instead of the ring/blur. This single change turns every existing `LoadingOverlay` call site (App page-level for Overview / Sales / P&L / Ads, Logistics performance, Logistics cost, Inventory) into the in-place reload veil.
- `App.jsx`: `PageSkeleton` while Overview / Sales / P&L / Ads have no data yet (replaces the blank page + ring); page-wide red error banner replaced by `CardError` (+ Try again) on desktop NL; Logistics performance skeleton + `CardError`; map "Loading map" skeleton; date-row "Loading date data" skeleton; Suspense fallbacks for Customer Intelligence ("Loading customer data..." box gone) and Courier allocation; Customer page Try again (`custRetryN`).
- `DetailGate.jsx` (staged sections of Sales / P&L / Ads on every channel): `CardState` on desktop NL (shape picked from the label), per-section Try again.
- Customer Intelligence (`CustomerIntelV2`): first load = skeleton stack, "not prebuilt" note kept as plain text under it, reload = veil, failure = one card + Try again.
- Customer Support (`SupportDesktopV2`, `CustomerSupportPage` Suspense): skeleton stack, veil on reload, failure card + Try again, detailed-tables card skeleton / error card.
- Courier allocation (`CourierAllocDesktop`): every `Wait` (Return pickups, Rule proposals, Pincodes, Standards and cost, the account drill-down) and the first load use the kit; Try again retries that file only.
- Overview desktop: Logistics (forward + reverse), Customers and Inventory-snapshot cards (hook `useForwardLogistics` gained `retry`).
- Ads: Last 6 months (both Ads sections and the desktop page), Campaigns table; `useAdsMonthly` / `useAdsCampaigns` gained `retry`.
- Sales desktop: Return analysis page (first load + failure; hook gained `retry`), Top movers SKU change, Day-by-day categories (Try again).
- Logistics cost analytics (`CostSkeleton` / `CostError` now the shared kit; reload veil on v2).
- CN received error card + Try again; COGS and Packaging BOM first-load skeleton; Profile, Notifications, Feedback inbox / My feedback, CN module / batches, Logistics ledger lines.
- Inventory (Health, Sales and allocation, Inward): first-load skeleton and error card (`InventoryPage`, `InwardDesktopV2`); reload veil via `LoadingOverlay`.

Tests: `src/shell/skeleton.test.js` (shapes, reduced-motion CSS, 8 s note with fake timers, per-card error + retry, height preserved, SkeletonStack, LoadingLine gated on desktop NL, ReloadVeil note). Whole suite: see Checks.

## Coverage checklist (page / tab / trigger -> skeleton)

Triggers: **first** = first load, **reload** = date range, comparison, filter, toggle or pill change with cards already on screen (veil over the old content, same height), **fail** = failed request (one card, Try again).

| Page / tab | first | reload | fail | Note |
|---|---|---|---|---|
| Overview (all cards) | yes | yes | yes (page payload) | logistics / customers / inventory-tile cards have their own skeleton |
| Overview: Customers + Inventory tiles | yes | yes | no | App swallows these two fetch errors; the skeleton stays. Needs a failure flag in the App fetch (not done: shared fetch effect) |
| Sales: Overall, every channel, every D2C / Amazon sub-tab | yes | yes | yes | per-section `DetailGate` for staged data |
| Sales: Return analysis | yes | yes | yes | |
| Sales: detail tables (day-by-day) | yes | yes | yes | |
| P&L: Overall, every channel tab | yes | yes | yes | `DetailGate` for `pnl_detail` |
| P&L: Product cost (Domestic / Import / In-house / Packaging) | yes (existing skeleton) | yes | yes (existing card + retry) | already had its own skeleton and error card with retry; not rewritten onto the kit (risk, wording close) |
| Ads: Overall, every platform | yes | yes | yes | monthly + campaigns + `ads_detail` cards |
| Inventory: Health | yes | yes | yes | |
| Inventory: Sales and allocation | yes | yes | yes | |
| Inventory: Inward | yes | yes | yes | |
| Inventory: History card ("Loading history..") | no | no | no | file is being edited by agent A at the time of writing (`HistoryCardV2.jsx` uncommitted): left for after A, see "Pending" |
| Inventory: legacy filter list "Loading..." (App.jsx, old layout) | no | n/a | n/a | old layout only, never rendered in the new layout |
| Logistics: Performance forward / reverse | yes | yes | yes | |
| Logistics: Cost (Overview, B2C, FTL/PTL, 3PL) | yes | yes | yes | |
| Courier allocation: Overview, Rule proposals, Pincodes, Standards and cost, account drill-down | yes | n/a (static files) | yes (per file) | |
| Customer Intelligence: Overview, Acquisition, Retention, Purchase behaviour, Segments and RFM, Spend and discounts | yes | yes | yes | one payload for all six tabs |
| Customer Support: all 7 tabs | yes | yes | yes | detailed tables card has its own skeleton / error |
| Agent Activity (main #153, added at the 21 Dec merge) | yes (table skeleton) | yes (veil over the old rows) | yes (that card only: "Couldn't load this card" + Try again re-runs the fetch) | `src/customer/agent/AgentActivityV2.jsx`; one payload, one scorecard card; Show all N (agents) opens the shared modal |
| Drill-downs / back pages: Return analysis "<- D2C", Courier account, Support day drill | yes | yes | yes | in-page drill-downs (partner, product, category) read data already on the page, so there is no loading moment |
| CN received | yes (existing) | n/a | yes | |
| COGS, Packaging BOM | yes | n/a | no | admin pages; load errors are a status banner (not page-wide) and stay |
| Logistics ledger / CN module | yes | n/a | no | status banner kept |
| Profile, Notifications, Feedback inbox, My feedback | yes | n/a | no | small lists; errors stay as a one-line note in their card |
| Documents | n/a | n/a | n/a | launcher cards, no data load |
| NavAI | no | no | no | chat: the "thinking" dots are the typing indicator of a message, not a card load; a failed answer is an error message inside the thread (already per message, never page-wide) |
| Purchase ledger | no | n/a | no | static HTML in iframes; the failure text is already scoped to its tab |
| Modals / "View all" lists (agent A's `ViewAllModal`) | n/a | n/a | n/a | lists are rows of data the card already holds; nothing loads inside the modal |

Counts (rows above): first load yes 19 / no 4 / n.a. 2; reload yes 14; fail yes 14, no 8 (reasons in the Note column).

## Speed

Measuring on this machine is against cached answers, so time-to-data is ~100-400 ms per page (see `docs/responsive/SPEED_BASELINE.md`, 14 Dec, same method). The production behaviour is estimated from (a) payload sizes today (raw / gzip, measured now on `public/` and the cached API answers in `.tmp_live/out_all`, which are real responses), and (b) the earlier real-BigQuery measurements in `docs/SPEED_REPORT_2.md` and `docs/responsive/SPEED_BASELINE.md`, `LOGISTICS_DESKTOP_AUDIT.md`, `PRODUCT_COST_REPORT.md`. No query was run for this section (no live BigQuery, no new request on the cached server).

Five slowest, ranked by first-call time on a cold cache (payload size in brackets):

| # | Endpoint | First call | Payload (raw / gzip) | What the user waits for | Proposed fix (no SQL change) |
|---|---|---|---|---|---|
| 1 | `POST /api/courier-allocation` (legacy page) / `POST /api/logistics-cost` | 30-60 s first load (courier allocation, Clickpost x Supabase ledger); cost page falls back to this when the 23 MB file is older than 48 h or a filter is set | cost file 25.1 MB / 2.6 MB gz | Logistics cost on a filter, Courier allocation (old layout) | desktop Courier allocation already reads static files (no call); for cost: build the default-filter cube in the nightly job so a filter change reads a file, stream the `scope` slices separately (overview first, B2C/FTL/3PL on tab open) |
| 2 | `POST /api/bq` live (uncached filter combination, `sales_detail` / `pnl_detail`) | 8-25 s (pnl_detail 7.9 s, Footwear + sub-category 24.7 s) | `pnl_detail` 11.7 MB; static `pnl-data.json` 32.7 MB / 5.5 MB gz, last month 52.7 MB; `sales-data.json` 12.9 MB / 1.9 MB gz; `adsCampaigns` answer 31.3 MB / 5.3 MB gz | every filtered Sales / P&L / Ads view; first paint of P&L on a cold cache | gzip is already on; trim fields the page never reads from `pnl_detail`, split the 31 MB `adsCampaigns` answer by platform (the page needs one platform at a time), keep the P&L last-month file out of the first-paint path (preload after idle) |
| 3 | `POST /api/product-cost` | 12-15 s first call, ~0.4 s cached | 3.3 MB (cap 4.5 MB) | P&L > Product cost, first open | return the summary tiles first and the tree on tab open; stale-while-revalidate for the per-month answer |
| 4 | `POST /api/sales-allocation` | 11.4 s first, 7.4 s repeat before the 30-min cache | 4.3 MB answer; static `sales-alloc-data.json` 48.9 MB / 8.9 MB gz | Inventory > Sales and allocation; Overview tiles read the 45 MB file | the 49 MB file is the biggest single download on the site: split it by tab (top-products / movers / flow lists are separate cards) so the first view needs a fraction; do not preload it |
| 5 | `POST /api/customer` | 9.0 s first, 1.4 s repeat, 1 ms with the 30-min cache | 0.17-0.23 MB (cached views up to 0.23 MB) | Customer Intelligence on a range that is not pre-built (shows the "not prebuilt" note) | pre-build more default ranges (last 7 / 30 / 90 days) in the hourly job; the "Still loading. Large range" note now tells the person it is a large range |

Also worth knowing: `/api/logistics` 7.5 s first / 0.94-1.1 MB (5-min cache), `/api/return-analysis` 3.7 s first / 1.7-3.6 MB. The two biggest bytes on the wire are static files, not endpoints: `pnl-data-lastmonth.json` 52.7 MB, `sales-alloc-data.json` 48.9 MB, `pnl-data.json` 32.7 MB, `logistics-cost-data.json` 25.1 MB. Browsers get them gzip/brotli (about 6-8x smaller), but parse time on a laptop is the real cost (SPEED_BASELINE saw 5-7 s main-thread freezes on warm loads on both layouts).

Effect of this round on perceived speed: nothing got faster, but nothing now looks blank. The page shell, header, filters and date picker are interactive at once, each card shows its own skeleton, a slow card says "Still loading. Large range" after 8 s and a failed card offers Try again for just itself.

## Checks

| Check | Result |
|---|---|
| `npm test` | 80 files, 762 tests pass (new: `src/shell/skeleton.test.js`, 13 tests) |
| `npm run build` | ok |
| ESLint (`src` + `api`, whole tree, base worktree of 2a209bf9 vs this branch) | 508 errors / 61 warnings on both, no per-file difference; new files clean |
| Hover test (`.laptop/hover_test.mjs`, 11 changed pages incl. every Customer / Support / Courier / Logistics / Inventory page checked) | 21 charts, 21 equal, 0 unequal, 0 without tooltip: no card height changes |
| Phone / tablet pixel diff, 390 x 844, 360 x 780, 768 x 1024, flag off and on, all 14 page groups (114 shots) vs a clean worktree of 2a209bf9 on spare ports 5291 / 5292 | head vs base: 110 identical, 4 differ by 1,092 to 1,573 px of 1 to 3 million (scattered anti-aliasing / clock text). **Noise proof**: base re-captured against base (`r5b_base` vs `r5b_base2`) differs on 6 of 114 shots by 950 to 2,018 px, on other files each time. Head = the first nine commits of this item cherry-picked onto 2a209bf9; the later three commits only touch desktop-gated CSS / the desktop veil condition. |
| Skeleton states at 1366 x 768, DPR 1.5 (data held back on the cached local server, no live BigQuery) | `docs/responsive/round5_crops/B_*.png`: skeleton on Overview, Sales, P&L, Customer Intelligence, Customer Support, Courier allocation; "Still loading. Large range" on Sales at 9.5 s; failure card on Customer Intelligence |

Not measured: a production build on a throttled link (the local sign-in shortcut only exists under the dev server).

## Pending / caveats

- `src/inventory/desktop/history/HistoryCardV2.jsx` ("Loading history..." / "Loading <date>..." messages, 3 places) was being edited by agent A when this ran; it is **not** converted. Swap the three `<Msg>Loading ...</Msg>` for `<CardState loading shape="chart">` / `<Skeleton>` once A has committed (5 minutes of work).
- Overview Customers tile and Inventory snapshot tiles: the fetch failures are swallowed in `App.jsx` (`.catch(() => {})`), so a failure keeps the skeleton instead of showing a card error. Fix needs a failure flag in that shared fetch effect.
- Commit `aaf8cc6e` also carries a 2-line change in `src/shell/ViewAllModal.jsx` that belongs to agent A (staged by mistake with `git add src/shell`; no harm, A's later commit will simply not contain those two lines).
- `.laptop/_r5b_skel_cap.mjs` (skeleton capture), `_r5b_chain.sh` (phone/tablet chain) and `_edit_b.py` are untracked scratch.
- Temp worktrees `C:/wt-r5b-base`, `C:/wt-r5b-head` and Vite ports 5291 / 5292 were started by this run and removed at the end; 3020, 5240 and 3001 were left running.
