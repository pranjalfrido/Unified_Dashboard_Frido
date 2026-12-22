# Overview desktop revamp: Step 1 plan

Written 12 Dec 2026. **No app code was changed in this step.** Nothing is committed, pushed or merged. This file is the only file written inside the repo (the four prompt files and the design docs were copied in, untracked; see §1).

Source of truth for scope: `OVERVIEW_DESKTOP_REVAMP_PROMPT_v2.md`, `DESKTOP_DESIGN_SYSTEM.md`, mockup `docs/responsive/mockups/overview_desktop_mockup_v6.html`.

Everything below was checked against the code on `origin/main` (e343f91e) and the cached files in `public/` at that commit (sales cut `asOf` 12 Dec 05:26 UTC, covering 1–11 Dec).

---

## 0. What needs your decision before Step 2 (short list)

| # | Question | My recommendation |
|---|---|---|
| Q1 | **Logistics block: how to get the matured window and its previous window.** `public/logistics-data.json` today holds 1–11 Dec (MTD), not the matured 30 days, so the Overview ignores it and calls `/api/logistics` live (BigQuery) on every open. `/api/logistics` has no "previous window". | Extend `scripts/generate-logistics-cache.mjs` to also write the matured window and the 30 days before it (`logistics-data-matured.json`, current + previous). Removes a live BigQuery call from first paint and gives the ▲/▼. Needs your OK (it adds one more cron query per run). Fallback if you say no: one extra live `/api/logistics` call for the previous window, loaded lazily. |
| Q2 | **Targets.** Approve `METRIC_TARGETS_PROPOSAL.md` (Return %, Delivered, RTO, SLA breach, FASR, NDR, NDR resolved, Repeat, Stockout)? | Until approved: neutral tiles with "target not set". See §6. |
| Q3 | **SLA-met targets** (processed ≤ 24 h, picked up ≤ 24 h, delivered ≤ 3 d of pickup, …) need three matured months of the Overview's own definitions. Only the live logistics query returns them per month (about 3 read-only BigQuery runs, the same query the page already runs). Weekly-review numbers are **not** usable: its NDR is ~21–24 % against 12–14 % on the Overview, so the definitions differ. | May I run those 3 read-only queries (or the cache generator for 3 past windows) once, to write the proposal? I did not run any. |
| Q4 | **"GST & other"** in *Where gross revenue goes* is a balancing figure and is smaller than GST collected (₹2.00 Cr vs ₹2.45 Cr on 1–11 Dec). See §7 fix report. | Label it "GST & other (balancing)" with an ⓘ that says why. |
| Q5 | **Inbox unread count** (sidebar badge) has no existing source. | Count unread feedback threads with one small Supabase read (read-only). Or show no count until you decide. |
| Q6 | The Weekly review page (PR on `feat/weekly-review-page`, not merged) adds an Overview sub-tab in `App.jsx`. If it merges to `main` during the revamp, the weekly `main → revamp/desktop` merge will conflict in the Overview/topnav area. | I'll report the conflict, not resolve it silently. |

Blockers found while preparing the mobile baseline are in §9.

---

## 1. Git plan

- Worktree: `C:\wt-revamp`. Branch `revamp/desktop`, created from **up-to-date `origin/main`** (`git fetch` first; `origin/main` = `e343f91e` at creation). The local `main` in the original folder (`d10c324c`) was ~360 commits behind and was not used.
- Copied (not moved) from the main folder into the worktree, **untracked**:
  `MOBILE_DESIGN_SYSTEM.md`, `DESKTOP_DESIGN_SYSTEM.md`, `OVERVIEW_DESKTOP_REVAMP_PROMPT_v2.md`, `OVERVIEW_MOBILE_REDESIGN_PROMPT.md`, `OVERVIEW_ALIGNMENT_ADDENDUM.md`, `docs/responsive/METRIC_TARGETS_PROPOSAL.md`, `docs/responsive/mockups/overview_desktop_mockup_v6.html`.
  (`CLAUDE.md` is already tracked.) The prompt asks to commit the four prompt files as the first commit; **Step 1 says "don't commit", so I left them uncommitted**. I'll make that first commit at the start of Step 2 unless you say otherwise.
- Step branches (each off `revamp/desktop`, merged back into `revamp/desktop` only):
  1. `revamp/desktop-shell` (sidebar, header)
  2. `revamp/desktop-overview` (all Overview sections, one commit per section)
  3. `revamp/desktop-targets` (metricTargets values after your approval, if you prefer it separate)
- Nothing touches `main`: no merge, rebase, push or PR against it, no force-push, **no push of any `revamp/*` branch without asking you first**. Weekly: merge `origin/main` **into** `revamp/desktop` (never the reverse), report conflicts, never resolve by deleting the bot's cache files. Note `public/*.json` changes hourly on `main`; the mobile baseline images are tied to one data snapshot (see §8).
- Release at the end only: one PR `revamp/desktop` → `main` when you say the whole desktop revamp is done, plus the admin "Use new layout" switch (localStorage with try/catch, defaults to new).

## 2. Data map (every item in mockup v6)

"Ready" = the value or its inputs are already in data the page loads. "Small change" = client-side code or a small server/cache change, no new BigQuery query. "New data" = needs a new request or file.

Sources: **S** = sales cut (`public/sales-data.json`, `-lastmonth.json`, or `/api/bq` for any other range; same shape). **P** = `public/pnl-data.json` (P&L users get this instead of S; same fields). The Overview reads whichever applies (`App.jsx` ~20890).

### Shell
| Item | Source | Status |
|---|---|---|
| Sidebar groups (Analyse / Operate / Workspace), links, resize 200–300, 72 px rail, Ctrl/⌘B, `nav.sidebar` | `Sidebar` in `App.jsx:3403` (flat list + 4 hover flyouts today); `allowedTabs` access rules; `react-router-dom` is already used | Small change (new component under `src/shell/`, same access filter). Sub-page routes unchanged. |
| Inventory stockout badge | `inv-data-7d.json` `summary.criticalLowCount` (same number as today's tile) | Ready |
| Inbox + unread badge | `FeedbackInbox` exists (`page==='feedback'`); no unread count anywhere | **New data** (Q5) |
| Header: freshness pill, live users, date range, Refresh, bell | `fmtUpdated` + file `asOf`; `LivePill` (`responsive/LiveUsers.jsx`); existing date picker; `combinedAlerts` bell | Ready |
| Header: "vs" chip | `prevRange()` in `overview/usePrevPeriod.js` (same rule as `api/bq.js prevRev`) | Ready |

### Overview
| # | Item | Source (variable / file) | Status |
|---|---|---|---|
| 1 | Needs attention | Rules in §5 on `prevChMap`, `chReturnPctMap`, `invSummary`, logistics KPIs | Small change (pure function; Q1/Q2 gate two of the rules) |
| 2 | 7 KPI tiles: Gross, Net, Orders, Units, AOV, ASP, Return % | `salesMetrics(data)`; ▲/▼ for Gross + Orders from `prevRev`/`prevOrders` already in `data`; Net/Units/AOV/ASP/Return% ▲/▼ from the previous-period load that mobile already uses (`usePrevPeriod` + `prevLoaders.sales`) | Ready (current); Small change (reuse the existing deferred previous-period load on desktop; same key, so the cache is shared with mobile) |
| 2 | Sparklines, chart, prev dashed line, tooltip | `trendRows(dailyArr, prevDailyArr)`; `prevDailyArr` has **gross only** (`{date, rev}`), so prev Net/Units/Orders come from the same previous-period load | Ready / Small change (as above) |
| 2 | Daily/Weekly/Monthly | `groupHeroTrend` (existing) | Ready |
| 2 | Today partial, "include today" | New logic (§6); no data change | Small change |
| 3 | Month pace | `totalRev`, `nDays`, last month's total (`sales-data-lastmonth.json` `totalRev`), "last month at this point" = **`momRev`** (previous month, same number of days; already in `data`, e.g. ₹22.05 Cr for 1–11 Nov) | Ready |
| 3 | Where gross revenue goes | `totalRev`, `netRevenueCalc`, `cancellRev`, `rtoRevDirect + returnRev`, `cirRev` | Ready (see Q4/§7) |
| 4 | Channels table: revenue, share, ▲/▼, orders, AOV | `chMap[ch].rev/.orders`, `prevChMap[ch].rev` | Ready |
| 4 | Net revenue column | `chMap[ch].netRev` (this **equals** `netRevenueCalc` when summed: 43.68 / 16.93 Cr). Not `dailyArr._net`; see §7 | Ready |
| 4 | Return % column | `chReturnPctMap` (resolved engine) for D2C, Amazon, Flipkart, Myntra, EBO, CRED, Firstcry, Offline. **Blinkit, Zepto, Instamart and International have none** (no return lifecycle in their data); they show "—", not a number | Ready (4 channels have no value by design) |
| 4 | Per-channel sparkline | `dailyArr[i][ch]` gross, daily, 11 points in the cached MTD | Ready (gross). Net sparkline blocked by the fix in §7 |
| 4 | Fold channels < 1 % share, Gross/Net toggle | client | Ready |
| 5 | Products (Top / Growing / Declining / High returns) | `skuRows` (5,186 rows) + `subCatMap` (revenue, units, cancel/RTO/CIR/return, `excRev`), **`subCatPrevMap`** (255 keys `Category::SubCategory`) for ▲/▼; the existing `topProductsBySubCat` already joins return % and net revenue | Ready |
| 5 | Search, "See all" | `FullScreenList` (mobile), desktop table component | Small change |
| 6 | States + ▲/▼ | `stateMap`, **`statePrevMap`** (65 states) | Ready |
| 6 | Cities tab | `cityRows`, `cityPrevMap` (352) | Ready |
| 6 | Region split bar | **`regionRows`** (6 regions with revenue; region comes from the pincode master in the SQL) | Ready. The prompt asks for a state→region map in config: I recommend **not** building a second map for the bar (it could disagree with the server). Only if you want region tags on state rows: `src/config/stateRegions.js`, with a test that its regional sums match `regionRows` within 1 % |
| 6 | Map tab | existing `IndiaChoropleth` | Ready (moves into the tab) |
| 7 | Marketing: ad spend, ROAS, CAC | `ads.totals` (platform rows with `spend`, `revenue`, `roas`), `overallRoas`, CAC from `/api/customer` (`kpis.cac`, D2C) | Ready |
| 7 | Spend + ROAS by platform | `ads.totals`: **Meta, Google, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart** are all present (8 rows on 1–11 Dec). The mockup's "Meta + Google" row = Meta + Google summed. Previous period: `ads.prevTotals` (spend/revenue per platform) | Ready |
| 7 | Customers (D2C): split bar, Customers, New, Repeat rate, LTV, LTV:CAC, orders per customer, AOV new vs repeat | `/api/customer` `kpis` (cached view in `customer-data.json`): `totalCustomers, newCustomers, returningCustomers, repeatRate, repeatRevenue, repeatRevenueRate, ltv12, ltvCac, cac, aov, totalOrders, acquisitionRate`; ▲/▼ from **`prevKpis`** in the same response | Ready for all tiles except two: **Orders per customer** = `totalOrders / totalCustomers` (both already there; derived, no new formula source) and **AOV new vs repeat**: not in `kpis`. `aovByOrderNumber` exists in the Customer API (1st order vs later orders) and may serve it: Small change, to be confirmed in Step 2 against the Customer page's own number |
| 8 | Logistics badge ("MATURED · 28 Oct – 27 Nov") | `getMaturityAdjustedRange` (today − 45 d … today − 15 d) | Ready |
| 8 | Delivery health: 8 tiles + "where shipments ended up" bar | `logisticsMetrics()`: `lDelPct, lRtoPct, lZRtoPct, lSlaPct, lFasr, lRasr, lNdrPct, lNdrResolvedPct`; the bar from `kpis` (delivered, rto, in_transit, pickup_pending, cancelled, lost_damaged) | Ready (data arrives via the live call, see Q1) |
| 8 | ▲/▼ vs previous matured window | `public/logistics-data.json` has a `previous` block but for the **MTD** window; live `/api/logistics` returns none | **New data** (Q1) |
| 8 | Speed & SLA (Forward / RTO / Reverse), stage bars, SLA-met bars | `logisticsMetrics()` (`lAvg*`, `lProcessedWithin24hPct`, `lPickedUpWithin24hPct`, `lDeliveredWithin3dPickupPct`, `lDeliveredWithin5dOrderPct`, `lRtoDeliveredWithin5d/10dMarkPct`, `lRvp*`) | Ready (targets: Q3) |
| 9 | Inventory: stockout-risk SKUs, dead stock, DOI (+ top-20 DOI) | `inv-data-7d.json` `summary` (`criticalLowCount`, `deadStockUnits`, `doi`); top-20 DOI is existing Overview code | Ready |
| 9 | Top sellers at risk (of top 50 by revenue) | top 50 by revenue from `skuRows`/sub-category + `inv-data-7d.json` `skus[]` (per-location `doi`); same join as the existing top-20 stockout alert | Small change (widen the existing join from 20 to 50) |
| 9 | Stock value (₹) | **not** in `inv-data-7d.json` (units only). The weekly review computes it in `scripts/weekly-review/assemble.mjs` from COGS × units. COGS file (`cogs-data.json`) is behind the P&L permission | Small change / access question: either compute client-side for users with COGS access and hide the tile for others, or add the value to the inventory cache. Not decided. |
| 9 | Stock-health bar by value (Critical/Low/Healthy/Excess/Dead) | `inv-data-7d.json` `statusBreakdown` counts (by SKU count, not ₹) + COGS valuation for ₹ | Small change (same dependency as stock value) |
| 9 | "Top sellers by stock position" tabs | `inv-data-7d.json` `skus[]`, `slowMoving`, `deadStock`; weekly-review `topSellersLow` logic | Small change |
| 10 | Data status | file `asOf` fields; `metricTargets` flag | Ready |

## 3. Extra requests, cost and first paint

Nothing here is run in Step 1. Any new BigQuery work is listed so you can approve it.

| Request | When | Cost / load | Status |
|---|---|---|---|
| Previous-period sales for Net/Units/AOV/ASP/Return % ▲/▼ and prev sparklines | After first render, browser idle, cached per range in memory + sessionStorage (`usePrevPeriod`) | `/api/bq` phase `fast` for the equal previous range. Same call mobile already makes; no change for the default range because `loadSalesPeriod` serves static cache when dates match, otherwise BigQuery | Reuse |
| Customer ▲/▼ | none | `prevKpis` is already in the customer response/view | None |
| Product, state, channel, ads ▲/▼ | none | `subCatPrevMap`, `statePrevMap`, `cityPrevMap`, `prevChMap`, `ads.prevTotals` already in the sales payload | None |
| Logistics matured window | **today: live `/api/logistics` on every Overview open** (cache is MTD) | The heaviest query in the app (~28 CTEs) | Q1: move to a cache file |
| Logistics previous matured window | lazy, when the section is expanded | one more `/api/logistics` call unless Q1 is accepted | Q1 |
| Stock value | with the inventory file | none if the cache carries it; else COGS file read for permitted users | undecided |
| Comments table (later step) | n/a | SQL written to `docs/sql/`, **not run** | Later |

First paint rules for V2: the first screen (needs attention, KPI tiles, chart, channels) renders from the cached sales cut exactly as today. Sections 4–9 are lazy (`IntersectionObserver` + `CollapsibleSection`, expanded by default on desktop) and fetch after first paint. Skeletons with fixed heights, so nothing jumps.

## 4. KPI tile layout (the "must fit" requirement)

Grid per design system §1: 12 columns, right column `clamp(300px,24vw,350px)`, 7 equal tiles, value `clamp(15.5px,1.25vw,19px)`, short labels (Gross rev, Net rev, Orders, Units, AOV, ASP, Return %). Row 2 of each tile: ▲/▼ left, 54×18 sparkline right (green when selected). I'll verify at 1280 / 1366 / 1440 / 1920 for wrapping and clipping with the existing `clippedElements()` check before and after.

## 5. Attention rules (exact)

Rule-based, computed in the browser from the loaded payload plus `metricTargets.js`. No AI, no new queries. Max 5 cards, ordered by severity (red → amber → positive) then ₹ impact; the row is hidden if nothing fires. Each card has one sentence (≤ 90 chars) and links to its page.

| Rule | Fires when | Severity | ₹ impact | Notes |
|---|---|---|---|---|
| Channel revenue drop | `(prev − cur)/prev ≥ 10 %` and previous revenue ≥ 1 % of previous total (materiality from design system §5; **my addition**); the single channel with the largest ₹ drop | red | ₹ drop | `prevChMap` vs `chMap` |
| Stockout risk | `criticalLowCount ≥ 1`; text adds how many are in the top 50 sellers | red when `> 250` (`ALERT_RULES.fleetStockoutSkus`), amber at 200 once Q2 approves (`stockoutRiskSkus`); until then red only above 250, else neutral | n/a | |
| Return % over channel limit | any channel's Return % `>` its limit (red bar), one card listing the worst 2 | red above the bar; amber from 2 points below | channel return ₹ | uses `returnPctByChannel` (§7 fix 2). Channels with no return data are skipped |
| SLA below target | any logistics SLA tile below its target | per target | n/a | **only after Q2/Q3**; until then no card |
| Fastest-growing channels | up to 2 channels with growth `≥ 15 %` and share `≥ 1 %` | positive (green) | ₹ gain | **15 % is my proposal**; the prompt gives no number |

## 6. Partial-day handling

- **Detect:** the range's `end` is today in IST (`end >= todayIST`) and the last `dailyArr` row has `date === todayIST`. The default range ends yesterday, so this only happens when a custom range includes today.
- **Chart:** today's segment drawn dotted, labelled "today · partial". "Include today" toggle, default off for the ▲/▼.
- **▲/▼ on complete days only:** current = sum of the first *k* complete days; previous = the first *k* days of the previous period (same number of days, aligned by index as today). Exactly the same maths for every KPI tile; Orders/Units use the same *k*. If `k = 0`, show "—".
- **Month pace** uses full days only: projected = (MTD of complete days ÷ complete days) × days in month. It shows only when the range starts on the 1st and lies inside the current month.
- **Mobile (M1):** not changed in this revamp. Listed as a proposal only.
- Today the Overview hero ▲/▼ compares a partial current range with a full previous period (`revDelta` in `OverviewPage`), which is the misleading ▼ the prompt describes.

## 7. Fix reports (§3 of the prompt)

### Fix 1: Targets from data, not examples
- The mockup's grey targets stay out of the code. Until you approve `METRIC_TARGETS_PROPOSAL.md` in chat, the tiles are neutral and say "target not set".
- On approval I apply the proposal file's values to `metricTargets.js` (`returnPct 19.5/22`, `delPct 90/89`, `rtoPct 8/9.5`, `slaBreachPct 11.5/13`, `zRtoPct 0.8/0.9`, `fasr 83.5/81`, `rasr null`, `ndrPct 13.5/15`, `ndrResolvedPct 63.5/58.5`, `repeatRate 28/23.5`, `stockoutRiskSkus 200/250`, `deadStockUnits null`).
- **SLA-met targets: not proposed yet.** They need three matured months on the Overview's own definitions (Q3). Rule when I do: baseline = mean of the last 3 matured months; amber 10 % worse, red 25 % worse (on the failure share for percentages near 100), rounded to 0.5 pt, listed here and **not applied**.
- Why I'm not using the weekly-review matured weeks as a stand-in: its numbers (e.g. NDR 20.7–23.7 %, EDD breach 21–30 %, delivered ≤ 3 d of pickup 41–46 %) are not the same definitions as the Overview figures in the proposal (NDR 12–14.5 %). Mixing them would set wrong targets.

### Fix 1 addendum (Q3 run, 12 Dec 2026): SLA-met targets **proposed, not applied**
Run once, read-only: the same `api/logistics.js` query the Overview uses (handler run in-process, SQL sent through the `bq` CLI), for **Aug, Sep and Oct 2026** (all fully matured). Each run billed ~1.15 GB, 3 runs total (~3.5 GB). Results saved in `C:\wt-revamp-baseline\q3\` (outside the repo).

**Check that the method matches the dashboard:** Sep/Oct reproduce the proposal file's figures exactly (Delivered 90.0 / 90.8, RTO 7.2 / 7.3, SLA breach 8.5 / 12.4, NDR 12.3 / 12.0, FASR 84.4 / 85.2, RASR 8.3 / 8.0, NDR resolved 67.3 / 66.0), so the same definitions are in use. All figures come from `logisticsMetrics()` (forward fields).

Rule (as in the proposal): baseline = mean of the 3 months; amber 10 % worse, red 25 % worse, measured on the **failure share** for every "% met" metric, rounded to 0.5 pt.

| SLA (forward unless stated) | Aug | Sep | Oct | Baseline | **Proposed amber / red** | Note |
|---|---|---|---|---|---|---|
| Processed ≤ 24 h | 58.3 | 68.0 | 78.3 | 68.2 | **65 / 60.5** | Strong upward trend; baseline is below Oct. Consider using Oct only (78.3) |
| Picked up ≤ 24 h | 67.9 | 73.4 | 73.2 | 71.5 | **68.5 / 64.5** | |
| Delivered ≤ 3 d of pickup | 56.3 | 63.4 | 61.5 | 60.4 | **56.5 / 50.5** | |
| Delivered ≤ 5 d of order | 53.6 | 63.6 | 69.9 | 62.4 | **58.5 / 53** | Upward trend |
| RTO delivered ≤ 5 d of mark | 57.1 | 69.6 | 63.5 | 63.4 | **59.5 / 54** | |
| RTO delivered ≤ 10 d of mark | 93.6 | 96.3 | 94.4 | 94.8 | **94 / 93.5** | Very tight band (1.2 pt wide) |
| Reverse pickup ≤ 2 d | 76.9 | 76.8 | 79.3 | 77.7 | **75.5 / 72** | |
| Reverse delivered ≤ 5 d | 38.3 | 48.6 | 65.4 | 50.8 | **46 / 38.5** | Moves 27 pt in 3 months; not a stable baseline. Suggest leaving it null |

Cross-check of the already-approved proposal (all three months, my computation): Delivered 90.4 mean, RTO 7.4, SLA breach 10.8 (Aug 11.5, Sep 8.5, Oct 12.4), NDR 12.4, FASR 84.6. These agree with the approved bars within rounding, so nothing in the approved set changes.

Shipments in the window: Aug 3,28,434 · Sep 2,59,841 · Oct 2,55,857.

### Fix 2: Return % by channel
- Add `returnPctByChannel` to `src/config/metricTargets.js` with the bars from `PNL_RULE_BARS` / `PNL_RULE_BAR_OVERRIDES` as **red** and amber 2 points below: D2C 25 (amber 23), Amazon 20 (18), Flipkart 15 (13), Myntra 15 (13), Blinkit/Instamart/Zepto 5 (3), CRED/Firstcry 10 (8), EBO/Offline 10 (8). International: no bar (no return data).
- Read only where a channel is known; the company tile uses the proposal's `returnPct 19.5/22`.
- Caveat to show in the UI, not hide: Blinkit, Zepto, Instamart and International have **no** Return % in the data, so their row shows "—" and no status.
- The current rule (amber > 8, red > 15) stays for mobile/other pages. It is changed only when the targets PR is approved, because `metricTargets.js` is shared. **Mobile effect to confirm:** `returnPct` in `METRIC_TARGETS` is read by the mobile Overview and Sales tiles too. Changing it would change mobile colours, so for desktop I will **add** the new keys and read them only in `src/overview/desktop/`; the old `returnPct` entry is left untouched until you approve a mobile change.

### Fix 3: Net revenue fallback (`d[ch + '_net'] ?? d[ch]`)
Measured on the cached files (no BigQuery): `sales-data-lastmonth.json` (Nov, 30 days) and `sales-data.json` (Dec 1–11), 26 Nov–7 Dec = 12 days across the two.
- **Fallback instances: none.** Across all 12 channels, no channel-day in either file is missing `_net` for 26 Nov–7 Dec (or for all of Nov or Dec 1–11). So the gross fallback is **not** what causes the gap in these files.
- **The gap is real, and it is a different cause.** Sum of daily `_net` vs `netRevenueCalc` (= Σ `chMap[ch].netRev` exactly):

| Window | Σ daily `_net` | `netRevenueCalc` | Gap |
|---|---|---|---|
| Nov (30 d) | ₹43.92 Cr | ₹43.68 Cr | +₹0.24 Cr (0.5 %) |
| 1–11 Dec | ₹18.45 Cr | ₹16.93 Cr | **+₹1.52 Cr (9 %)** |
| 26 Nov–7 Dec (composed) | ₹23.64 Cr | not computable from the two files | – |

- Cause: `api/bq.js` is meant to set each day's `_net = gross × (channel netRev ÷ channel rev)` (lines ~2187–2200). In the cached payload the daily ratio is one constant per channel that differs from the channel's resolved ratio (Shopify 0.785 per day vs `chMap` 0.705; Amazon 0.784 vs 0.704). So daily `_net` in the cache is not the resolved net, and it overstates recent, not-yet-matured days. This matches what you saw (₹24.01 Cr vs ₹22.57 Cr for 26 Nov–7 Dec).
- Caveat on that exact number: I cannot reproduce ₹24.01 / ₹22.57 from the cached files, because they cover whole months, not a 26 Nov–7 Dec cut. The direction and size (~6–9 %) match.
- **Proposed fix (not applied):** in V2 never read `dailyArr._net` for money figures. For a channel's net use `chMap[ch].netRev`; for a per-day net sparkline use `gross × (chMap[ch].netRev ÷ chMap[ch].rev)` computed on the client, which sums back to the KPI. `DailyChannelTable` itself is left as is. A second candidate is correcting the cache generator's patch order. That is a backend change, so it waits for your approval.
- Also noted: `trendRows()` (hero chart Net line) sums `_net` strictly (no fallback), so the hero's Net line has the same overstatement vs the Net KPI. It is shown today; V2's Net tile uses `netRevenueCalc` and the chart line should use the ratio-corrected series.

### Fix 4: Scope labels
| Tile | Source | Scope label |
|---|---|---|
| Gross rev, Net rev, Orders, Units, Return % | `salesMetrics(data)` | all channels |
| AOV / ASP (Overview) | `blendedAOV` / `blendedASP` | **all channels** |
| AOV / ASP (Sales → Overall) | `scopedAOV` / `scopedASP` | 6 channels |
| ROAS | `overallRoas` = (Shopify, Amazon, Blinkit, Zepto, Instamart, Myntra, Flipkart ex-GST revenue) ÷ total ad spend | channels with ads (7) |
| CAC, LTV, LTV:CAC, repeat rate, new/repeat | `/api/customer` | D2C |
| Repeat rate (Sales) | `repeatCusts / nCusts` | all channels (not shown on Overview) |
Each tile and tooltip carries its scope tag (design system §7).

### Extra finding: *Where gross revenue goes* (Q4)
On 1–11 Dec: gross ₹23.01 Cr, net ₹16.93 Cr, cancelled ₹0.71, RTO + return ₹2.57, CIR ₹0.80. **"GST & other" = gross − net − the three parts = ₹2.00 Cr**, while GST collected is ₹2.45 Cr (Nov: ₹5.61 vs ₹6.92 Cr). The bar adds up exactly to gross because the fourth part is a balancing figure, and the test I'll add (parts sum to gross, balancing part ≥ 0) will pass. The existing waterfall in today's Overview does **not** add up (gross − GST − cancel − RTO − CIR = ₹16.48 Cr vs net ₹16.93 Cr). The reason is that returned/cancelled revenue carries its own GST, which `netRevenueCalc` does not deduct twice. I'll say so in the ⓘ.

## 8. Mobile guard

- **Shell/code rule:** all new code under `src/overview/desktop/` and `src/shell/`; `useBreakpoint().isDesktop` (≥ 1024 px) chooses V2. The mobile branch in `OverviewPage` (`ovMobile = bp.width < 1024 || bp.isPhoneLandscape`) and everything it renders stays byte-for-byte the same (checked with `git diff` showing no changed lines inside that branch). Shared `src/responsive/` components change only through opt-in props with today's value as default. `metricTargets.js`: only new keys are added (see Fix 2).
- **Pages guarded:** Overview, Sales, P&L, Inventory, Logistics, Customer.
- **Sizes:** 360×780, 375×812, 390×844, 412×915, 768×1024 and phone landscape 844×390.
- **Baseline taken:** see §9.
- **Diff method before and after every step:** re-capture the same 36 images with the same script and fixed clock, then `scripts/responsive/pixel-diff.mjs` per image. **Any difference stops the step.** Data is frozen because the worktree's `public/*.json` stays at the baseline commit; after every `origin/main` merge, I re-capture a new baseline first and diff only against it.
- **Number parity** (≥ 1024 px): compare numbers on V2 with the existing desktop Overview for the same range, using `baseline-numbers.json` fields; new metrics are additions. `scripts/responsive/capture-baseline.mjs` replays every API call against `:3001` (BigQuery), so I'm not running it; parity at desktop will be checked from the cached files instead.

## 9. Mobile baseline: what I captured and what I could not

- **Saved to** `C:\wt-revamp-baseline\mobile\<page>\<width>x<height>.png` (outside the repo). 6 pages × 6 sizes = 36 images; `blocked-requests.txt` lists the `/api` calls that were refused.
- **Script used:** `scripts/responsive/capture-baseline.mjs` is the *numbers* baseline (desktop 1440, replays API calls to BigQuery), not a screenshot tool. For screenshots the repo has `capture-screens.mjs`. **Neither can run without a saved login session and a live API.** I did neither (no credentials, no live BigQuery per the standing rule). I used the app's built-in local test login (`VITE_FEEDBACK_LOCAL=1`, `?as=admin`; no Supabase), a Vite dev server without the `/api` proxy, **all `/api/*` and Supabase requests aborted**, the clock fixed to 12 Dec 2026 10:00 IST, and the full-page technique from `capture-screens.mjs` (stitching for landscape). Data therefore comes only from `public/*.json`.
- **Consequence:** blocks that the app normally loads live are **skeletons in the baseline**: the Overview Logistics & Ops block, anything that needs `/api/logistics` or live `/api/customer`. They will be skeletons again in the after-images, so a pixel diff still works, but it does not prove those blocks unchanged. Those blocks sit inside the mobile branch I'm not touching.
- The capture scripts are in the session scratch folder and a temporary `.revamp-cap.mjs` / `.vite-revamp.config.js` in the worktree (both untracked; I'll delete them if you don't want them).
- **Result:** 36 of 36 images captured, 0 page errors. Sales, P&L, Inventory, Logistics and Customer render with real cached data. On Overview only the Logistics & Ops block is a skeleton. Refused calls: `/api/bq`, `/api/logistics`, `/api/cogs-monthly`, `/api/returns`, `/api/alerts`, `/api/feedback` (the app tried them as fallbacks; nothing reached BigQuery).
- **Known capture artefact:** in full-page images the fixed bottom nav floats in the middle of the page (same technique as `capture-screens.mjs`). It is identical before and after, so it does not hide a diff.

## 10. Build order (after your go-ahead)

1. **Housekeeping commit:** the 4 prompt files + design docs as the first commit on `revamp/desktop` (local only).
2. **Shell** (`revamp/desktop-shell`): `src/shell/Sidebar*`, header pieces, `nav.sidebar` storage, badges. Mobile guard + screenshot at 1024/1280/1366/1440/1920.
3. **Overview** (`revamp/desktop-overview`), one commit per section, each with the guard and number parity:
   1. `OverviewDesktopV2` frame + `App.jsx` switch (≥ 1024 only)
   2. Needs attention (+ `buildOverviewAttention.js` + tests)
   3. Sales trend (KPI tiles, chart, partial-day) + tests for complete-day ▲/▼
   4. Month pace + Where gross goes (+ sum-to-gross test)
   5. Channels table (+ `returnPctByChannel`, scope labels)
   6. Products + States
   7. Marketing & customers
   8. Logistics & ops (after Q1)
   9. Inventory
   10. Data status + "Use new layout" switch
4. Weekly merge of `origin/main` into `revamp/desktop`; re-baseline after each.
5. NavAI sync list (CLAUDE.md rule) is prepared at the end: a page/metric change to the Overview means `frido-data-connector/knowledge/ENDPOINT_MAP.md`, `PULSE_PLAYBOOK.md`, `PULSE_METRICS.md` (+ `docs/` mirrors), `repo-scope.json`, `lib/pageAccess.js`, `docs/pulse_test_set.csv`, then a canary redeploy.

## 11. Risks I see

- `App.jsx` is ~21.9k lines; the Overview's data loading is spread through `Dashboard` (static cache rules, matured logistics fetch, prev loaders). V2 must reuse those, not duplicate them, or the numbers drift.
- Weekly `origin/main` merges bring hourly cache commits and other people's `App.jsx` edits (including the unmerged Weekly review sub-tab). Expect conflicts near the Overview/topnav code.
- Changing the sidebar affects every page and every permission combination; it needs a test over the access cases (admin, Overview-only, Weekly-review-only, P&L-only, Documents-only).

---

## Step 2 log (shell + Needs attention) — built on `revamp/desktop`, local only

Decisions applied from the go-ahead: Q1 lazy live logistics call (later section) + matured generator mode prepared, not run; Q2 new desktop-only target keys (done, b615a9d7); Q3 SLA-met proposal written above, not applied; Q4 label "GST & adjustments" with ⓘ (later section); Q5 **no Inbox count** in the sidebar, no new Supabase reads; Q6 conflicts reported, not resolved silently; stock value tile only for P&L/COGS users (later section; the release PR can use the cache option); Fix 3 uses chMap netRev + client-side ratio series (later section) and the BACKLOG row is added; partial-day handling applies to custom ranges that include today, desktop only.

Built:
- `src/shell/` — `layoutPrefs.js` (sidebar width 200–300, rail 72, auto-rail ≤1280, Ctrl/⌘B, `nav.sidebar` in localStorage), `navPaths.js` (`goTo` now calls it: same URLs), `navModel.js` (same access rules as the old Sidebar), `DesktopSidebar.jsx`, `DesktopHeader.jsx`.
- `src/overview/desktop/` — `OverviewDesktopV2` (frame, max-width 1680), `NeedsAttention`, `attentionRules.js`, `overviewDesktopData.js`. The rest of the page is still the existing `OverviewPage`, passed in until each section is replaced.
- `App.jsx`: new sidebar at ≥1024 px only; new header only on Overview at ≥1024; `onRefreshMain` extracted from the inline Topnav arrow (same behaviour). Tablet and phone render exactly the old components.
- Differences from the mockup: theme picker not carried into the new sidebar (only "forest" is enabled); header is Overview-only until the other pages are revamped; Inventory shows the stock-out SKU count as a badge (red dot when collapsed).
- Needs attention rules as built: channel drop ≥10% (prev share ≥1%), stock-out when >200 SKUs (amber) / >250 (red) or any top-50 seller at risk, channel Return % above its red limit (worst two by revenue), delivery measures past their red target (only when logistics data is loaded), channel growth ≥15% (the 15% is my proposal). Drop/growth are off when the range includes today. Max 5, hidden when empty.

### Step 2b log (review fixes + Sales trend)
- Needs attention: 5 equal columns (capped by the 1680 content width); cards that do not fit at ≥ 230 px sit behind a "+n more" chip (top right of the section, opens them). Drop rule: ≥ 10 %, or ≥ 5 % and ≥ ₹50 L, up to 2 channels; test with today's D2C (−9.6 %, ₹1.33 Cr) ranking before Offline. Bell: green outline with a red count badge.
- `pnlAccess.test.js` ("55 vs 60"): fails on `e343f91e` (this branch's base); passes on the newer `origin/main` 89d8f13a. Logged in `docs/BACKLOG.md`; not touched.
- Sales trend (`SalesTrend.jsx`, `salesTrendData.js`): 7 tiles (Gross, Net, Orders, Units, AOV, ASP, Return %), ▲/▼ + sparkline on their own row, scope in each tile's tooltip, "Prev Period" tile removed on desktop. Chart: this period, previous period dashed, weekend shading, hover tooltip with ▲/▼ and the previous day. Net is `gross × (channel netRev ÷ rev)` from `chMap`, not the cached `_net` keys (Fix 3). Previous-period numbers come from the same deferred loader mobile uses (own cache key `salesD:`); Gross/Orders ▲/▼ show at once from the payload. If that load fails all ▲/▼ are hidden (same all-or-none rule as mobile).
- Partial day (custom range that includes today, India date): ▲/▼ compares the first k complete days with the first k days of the previous period; today's segment is dotted and labelled "today · partial"; "include today" switches to the full range. Return % has no daily series, so its ▲/▼ is blank in that mode.
- Old `OverviewPage` got one opt-in prop `hideSalesTrend` (default false) that skips its desktop Sales Trend card; the phone branch is untouched.

### Step 2c log (review fixes + right column)
- Needs attention: min card width 200 px (5 across at 1440 with the sidebar open); chip reads "Show all N" and sits right after the "n items · …" text. KPI tiles: uppercase muted labels, ▲/▼ in a tinted pill, no dot on Return %. One zero rule for all desktop ▲/▼ (`delta.js`): |Δ| < 0.05 is a grey "0.0%" with no arrow or colour (Return % is shown in percentage points, "0.0 pt"); the attention cards cannot reach that band (they need ≥ 5 %).
- Header: date pill "1 – 11 Dec 2026" / "28 Nov – 11 Dec 2026" via a new `fmtDateRangeHuman` in `responsive/format.js` (existing `fmtDateRange` untouched, used by mobile); the picker gets an opt-in `humanLabel` prop; the "vs" chip is "20 – 30 Nov".
- Right column (`RightColumn.jsx`, `paceData.js`): exactly as tall as the Sales trend card (size-contained grid cell). **Month pace** only when the range starts on the 1st and sits in the current month; projected = mean of complete days × days in month; "last month at this point" = `momRev`; last month's total comes from `/sales-data-lastmonth.json` through the shared saved-copy cache (`dataCache.loadDataFile`), loaded lazily and only while the card is on screen; "Set target →" is a placeholder. **Where gross revenue goes**: Net, GST & adjustments (balancing, with ⓘ), Cancelled, RTO (RTO + returns), Customer returns (CIR); parts sum to gross exactly (tested). When Month pace is hidden the breakdown card fills the column with a taller bar and a one-line summary.
- Narrow Sales trend card (< 760 px, i.e. 1280 with the sidebar open): tile values 15 px and sparklines hidden (▲/▼ stay). Counts ≥ 10 lakh show in short form ("12.35 L") with the full number in the tooltip.

### Step 2d log (review fixes + Channels table)
- **Pace total:** "so far" is `salesMetrics` totalRev (the Gross tile) whenever every day in the range is complete; the complete-days sum is used only when today is partial (tests). Rows: November total, Projected vs Nov, vs Nov at this point, Daily run-rate.
- **Breakdown:** labels "RTO & returns" (rtoRevDirect + returnRev) and "Customer-initiated returns (CIR)", each with an ⓘ; labels are one line with ellipsis + tooltip. 4th column = each part's share change vs the previous period in points (same previous-period load and cache key as the Sales trend; hidden if it fails; hidden below a 300 px card, i.e. 1280 with the sidebar open). The right column is now `clamp(300px, 30%, 400px)`.
- **`sales-data-lastmonth.json` (20 MB) on a normal session:** it is not in the idle preload list (`src/preload.js` only preloads logistics, customer, OOS, return analysis, inventory 7d and ads). The app fetches it only inside `fetchData`'s "Last Month static cache" step, which runs when the current-window cache did not serve the requested range (e.g. picking Last Month or a custom range). On a default Overview open nothing loads it, so the pace card's lazy load is the first and only reader; later it comes from the saved copy (`dataCache`). Kept lazy for now.
- **Release-PR list (generator work, not on main):** add `month-totals.json` (gross by month, tiny) written by the cache generator, so the pace card and any "last month total" read a few hundred bytes instead of the 20 MB file; then drop the lazy file read. Also from earlier: `logistics-data-matured.json` generator mode (Q1).
- **Channels table** (`ChannelsTable.jsx`, `channelsData.js`; replaces the 11 equal cards): logo, revenue, share bar, ▲/▼ vs previous (hidden with a note while today is partial), orders, AOV, net revenue, Return % (pill from `returnPctByChannel`; "—" for channels with no return data), daily sparkline; channels under 1 % fold into one expandable row; Gross/Net toggle (Net = `chMap` netRev for revenue, share and ▲/▼ with `prevChMap` netRev; the sparkline is gross × the channel's netRev ÷ rev, never `dailyArr._net`; the last column swaps to Gross rev). Columns drop with width (sparkline < 840 px, AOV < 740, Orders < 660). The old scorecard is skipped on desktop through the opt-in `hideChannels` prop on `OverviewPage` (phone untouched).
- **Mobile capture:** animations and transitions are frozen (and reduced motion emulated) before screenshots, so shimmer phases cannot cause diffs.

### Step 2e log (review 4 fixes + Products & States)
- **Channel total vs Gross tile (₹23.08 Cr vs ₹23.01 Cr).** Cause: the Gross tile is the all-channel total query (`totalRev`, `api/bq.js` ~1920), while `chMap` is built per channel and then overridden with each channel's own tab formula (Shopify, Amazon, Offline, ~1767–1843). On the cached 1–11 Dec payload Σ `chMap[*].rev` = ₹23,07,97,674 vs `totalRev` ₹23,01,19,265, a gap of **₹6,78,409**. Σ `chMap[*].netRev` equals `netRevenueCalc` to the rupee, so Net always reconciled. Daily values equal `chMap` per channel, so it is not a `dailyArr` issue. **Corrected in round 5 after a read-only BigQuery split by channel (1–11 Dec):** the whole ₹6,78,410 is Myntra's late-report estimate. `api/bq.js` adds only Flipkart's estimate to the all-channel total (~2134) but adds Myntra's to the Myntra channel row (~2165). Every other channel row equals the base query (Offline credit notes are not in the base and were not the cause; the earlier 'Offline credit notes' guess was wrong). Logged in BACKLOG (HIGH). Fix: the table's total and share base are the tile (Gross = `totalRev`, Net = `netRevenueCalc`); the difference is its own "Adjustments" row (shown only when ≥ ₹1), so rows + adjustment == tile. Tests: synthetic and real cached payload (both sums).
- Breakdown legend never truncates; the vs-prev column shows only when every label fits in full (so it is hidden at 1280/1440/1920 today; it needs a card wider than ≈ 440 px). Solo breakdown card (no pace card): normal row height, rows at the top. Needs attention: cards share the full width when fewer than fit. Channel share bar capped at 180 px.
- **Products + States** (`ProductsStates.jsx`, `productsStatesData.js`): basis is **gross revenue incl. GST** (same as the Gross tile), stated in both card headers. Products: top 10 sub-categories with Show all (scrolls inside the card), share bar, ▲/▼ vs previous (`subCatPrevMap`), units, Return % pill using the page's limits (amber > 8, red > 15; `METRIC_TARGETS.returnPct`), net revenue. Listed rows + a "Not mapped to a sub-category" line (₹29.7 L, 1.3 % on the cached payload: placeholder "Others" SKUs and credit notes) equal the Gross tile. States: ranked list beside the map (stacked when the card is under 760 px), `statePrevMap` ▲/▼; only 82 % of gross has a state (offline/B2B/international do not), so a "No state recorded" line carries the remainder and the rows add up to the Gross tile. Old Product Performance and Top States cards are skipped on desktop via a new opt-in prop `hideProductsStates`; `IndiaChoropleth` got an opt-in `desktop` prop (no in-map top-5 box, no monospace numbers). Phone unchanged.

## Decisions made while Suraj was away
- Mobile control-vs-new after Products & States (captured in parallel, one process per page): 36 of 36 identical. One P&L 375 image differed in the first control run only; a repeat control run was byte-identical to the new image (capture noise under parallel load, not a code change).
- Products/States card heights are equal. States card stacks map over list under 760 px, which makes it taller than the product list; the Products card then has spare space at the bottom.

### Step 2f log (Marketing & customers, Logistics & ops)
- **Marketing & customers** (`MarketingCustomers.jsx`, `marketingData.js`): Marketing card = Ad spend, ROAS (the headline the Overview already used: ex-GST sales of the channels that run ads ÷ total spend), CAC (D2C, `customer` kpis) with ▲/▼ vs the previous period, then spend by platform (Meta + Google merged, others separate, zero-spend platforms hidden) with share of spend, ▲/▼ and ROAS. Platform rows add up to the total spend tile (test, synthetic and real payload). Meta + Google report no revenue, so their ROAS is the Customer API's D2C ROAS (D2C ex-GST sales ÷ Meta + Google spend); the note under the table says so. The Marketing card shows only to people with Ads access (`hasAdsAccess`), because the old Overview removed ads on purpose for that reason; the Customers card then takes the full width. Customers card = new vs repeat revenue split bar (sums to D2C gross incl. GST, labelled "D2C only, part of the Gross tile"), 6 tiles: Customers, New customers (% of total), Repeat rate (▲/▼ in points), Orders / customer (`totalOrders ÷ totalCustomers`), LTV (12 mo), LTV : CAC (target ≥ 3x from `CUSTOMER_RULES.ltvCacMin`). ▲/▼ from the same response's `prevKpis`. Old "Customer (D2C)" strip skipped on desktop via opt-in `hideCustomers`.
- **Not built, with reason:** the "AOV new vs repeat" row. `aovByOrderNumber` is an all-time cohort figure, not the selected period, so it would not match the tiles above it. Left out rather than showing a number on a different basis.
- **Logistics & ops** (`LogisticsOps.jsx`): uses the Overview's existing `logisticsData` (static file when the range matches, otherwise the existing live `/api/logistics` call, unchanged), so there is no new request. 8 delivery-health tiles with their red limit (`DESKTOP_METRIC_TARGETS`) and colour edge, the "where shipments ended up" bar (six outcomes + an "Other" part so it adds up to total shipments: 36 of 118,660 are in none), and Speed & SLA in three columns (Forward / RTO / Reverse) with stage days and SLA-met bars with "x of y". Every metric of the old block is on the page. The matured-window label is shown as a badge. **▲/▼ vs the previous matured window is not shown:** the cached `previous` block is for the MTD window, not the matured one, so it needs generator work (stop item, see below). Old card skipped on desktop via opt-in `hideLogistics`.
- Mobile control-vs-new: captured in parallel per page. Overview 390/768 and 360 and P&L 375 differed in some runs, but repeat runs of the same code also differ from each other (control vs control, new vs new), while every image has a control/new pair that is byte-identical. Capture noise under parallel load, no systematic difference; the phone/tablet code path is not touched (all new props default off, and the new components render only inside `OverviewDesktopV2`).

## Decisions made while Suraj was away
1. Channel table gap shown as an explicit "Adjustments" row (not hidden, not scaled), so Σ rows == tile.
2. Product and state totals reconcile to the Gross tile the same way ("Not mapped to a sub-category", "No state recorded" lines), basis labelled "gross revenue incl. GST".
3. Products group by Category::SubCategory (the old page grouped by sub-category name only); return pill uses the page's existing 8 % / 15 % limits.
4. States card stacks the map above the list under 760 px card width; the Products card then has spare space at the bottom (equal heights kept).
5. Marketing card gated by Ads access; "AOV new vs repeat" left out (different basis); LTV shows no ▲/▼ (no previous value in the data).
6. Logistics: no ▲/▼ vs previous matured window (needs generator work); delivery-health tiles show the red limit as text under each value.
7. Spend ▲/▼ is neutral grey (more or less spend is not good or bad by itself); CAC ▲ is red.


### Step 2g log (review round 5)
- **States list:** stacks the map over the list under 900 px card width; rank column 36 px; the name column always has room ("State not recorded" in full).
- **Logistics numbers:** the earlier screenshots were wrong for two reasons. (1) My test harness fed the section the cached MTD file (1–11 Dec, shipments still in transit) while the badge said "matured"; (2) the Overview's own logistics call includes every direction (forward, RTO, reverse), while the Logistics page defaults to **forward** shipments. Now the section loads forward data for the matured window (static `logistics-data-forward.json` when its range matches, otherwise the same live `/api/logistics` call the Logistics page makes, with `shipmentType: 'forward'`) and computes each tile with the Logistics page's formulas (delivered ÷ total shipments, RTO ÷ total, Z-RTO ÷ total, SLA breach ÷ total and blank when the range has no SLA data, FASR ÷ attempts, ...). Needs-attention's delivery rule reads the same numbers. Customer-return (RVP) rows still use the Overview's existing all-direction data, because forward data has no RVP fields. Before/after on the cached 1–11 Dec window: all-direction 118,660 shipments, Delivered 60.8 %, RTO 2.9 %, Z-RTO 0.5 %; forward 98,421 shipments, Delivered 66.8 %, RTO 3.5 %, First attempt 80.1 %. 27.9 % of forward shipments are In transit in that window, which is real: the window is 11 days old. The matured-window numbers (the ones that should read near 84–90 % / 7–9 %) need the live call and could not be checked here (no live BigQuery in testing); the section shows In transit as it is. Cost: one extra live `/api/logistics` call per Overview view when the static forward file does not match the window.
- **Breakdown legend:** tries 4 columns, then 3, then 3 with wrapping labels, keeping the first that fits (decided on the DOM before paint). Layout check (cards and tiles: any text outside its card) added to `.revamp-desk.mjs`, run at 1280, 1366, 1440 and 1920, rail and expanded: none.
- **Adjustments row** reads "Not in the page total", `−₹6.78 L`, with an ⓘ that names the cause.
- **Money format:** `money.js`, no "K": ₹95,760 and ₹2,281 under ₹1 L, then L / Cr. Used by every desktop Overview component.
- **ROAS:** now the Ads page "All" formula (`allNetRev` incl. CRED ÷ (Σ platform spend + CRED additional spend)); rows use `OVERALL_CHANNELS`; each row's ROAS = channel ex-GST sales ÷ its spend. 1–11 Dec: spend ₹3.48 Cr, headline ROAS 5.12x (ex-GST sales of the 8 ad channels ÷ spend). It is neither 6.6x (gross incl. GST ₹23.01 Cr ÷ spend) nor 3.6x (D2C gross incl. GST ÷ spend): it uses ex-GST sales of all ad channels. ⓘ added to the tile and the table header. A test asserts spend, ROAS and the D2C row equal the Ads page formulas on the cached payload. Previous ROAS ▲/▼ removed (the payload has no previous ex-GST sales for every channel).
- **Inventory** (`StateOfBusiness.jsx`, `inventoryData.js`): the same five tiles as before, design-system style, no monospace; numbers are `invSnapshotData.summary` and the same top-20 DOI rule (test). **Data status** strip (`DataStatus.jsx`): Sales & ads and Inventory freshness, amber past 7 h, note on targets. There is no metric-definitions page to link, so the note points to the ⓘ on tiles.
- **Admin "Use new layout" switch:** off by default, admin-only (`profile.is_admin`), remembered per user **on this browser** (`nav.newLayout.<user id>` in localStorage; a server-side flag needs a Supabase column, not done: no writes). Shown on the desktop Profile page; the new sidebar's account menu has "Use old layout". Old layout is the default for everyone; phone and tablet never see the new shell.

## Step 2h — review round 6 (local, same branch)
- **Logistics label = data shown.** `useShipmentLogistics(range, 'forward'|'reverse')` returns `{ data, matured, shown }`. Matured = the cache file for exactly the matured window, or the live `/api/logistics` call for it; the badge reads "Matured window · <that window>". If neither is available it falls back to the cache file's own window and the badge turns amber: "Matured data not available · showing cached 1 – 11 Dec 2026 · not matured yet". The badge can no longer describe a window other than the one shown.
- **No false alarms.** With `matured = false` every delivery tile is grey ("not matured yet", no target judgement) and `attentionLogistics()` returns null, so the "delivery measures below target" card is not raised. Tests in `logisticsData.test.js` cover matured (card raised), cached-immature (no card) and nothing-loaded.
- **Reverse metrics.** Forward metrics come from forward shipments, the "Reverse (customer returns)" column from reverse shipments (the Logistics page's two Shipment Direction views; cache file `logistics-data-reverse.json` or live call with `shipmentType:'reverse'`). Cached 1–11 Dec: RVP created→pickup 1.2d, pickup→delivery 4.6d, created→delivery 5.7d, done ≤2d 60.7% (12,285 of 20,239), delivered ≤5d 34.0% (4,550 of 13,371). SLA breach % shows "—" with "No SLA data for this range" because `avg_sla` is null in every cached logistics file; the Logistics page shows "—" for the same reason (its tile is gated on `avg_sla`). The breach count itself (12,477 of 98,421) exists in the data, but the page does not show it when `avg_sla` is null, so the Overview does not either.
- **Ads claim verified** in the dev server against the Ads page for 1–11 Dec (spend ₹3.48 Cr ▼6.7%, headline 5.12x; D2C 3.90x, Amazon 10.73x, Flipkart 5.95x, Myntra 11.48x, Blinkit 33.71x, Zepto 7.84x, Instamart 11.64x; all equal). The label stays.
- **Inventory source.** The Overview reads `/inv-data-7d.json` (hourly job). Header and Data status now show the file's own `lastSnapshotUpdated` (stock snapshot time) and the sales window end, not the file's build time. `public/inv-data.json` (the Inventory page's own file in this worktree and on main) is a July snapshot: not read by the Overview.
- **P&L reconciliation** (read-only, cached `pnl-data.json`, 1–11 Dec): see the table in the round-6 report. The P&L page's Overall section calls live APIs that the no-live-BQ rule blocks in the dev server, so the comparison is on the shared cached payload.
- Products/States and Marketing/Customers rows no longer stretch to match each other (cards end at their own height); product names wrap instead of truncating; Customers tiles at normal height; "Customer returns (CIR)" label (full name in ⓘ); bell tooltip explains its count (unread alerts, separate from Needs attention). The bell tooltip is a new optional `explain` prop on `AlertsBell` passed only from the desktop header.
