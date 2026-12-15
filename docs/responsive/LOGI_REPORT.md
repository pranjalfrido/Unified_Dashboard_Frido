# Logistics desktop revamp: report (mockup v6 / interactions v5 notes)

Branch `revamp/desktop`, worktree `C:\wt-revamp`, local commits only. `main` is still `d10c324c`; nothing was pushed, merged or opened as a PR. No SQL, API or static-file change. The phone view is untouched.
The mockup copied into the repo is v6 (`docs/responsive/mockups/logistics_desktop_mockup.html`). v6 differs from v5 only in having no search box; Performance has none (today's page has no AWB/order lookup).

## 1. What was built

### Performance (new layout, behind "Use new layout")
Files: `src/logistics/perfV2/` (`PerfHeadV2.jsx`, `PerfSectionsV2.jsx`, `perfInsights.js`, `perfInsightRules.js`, `perfShort.js`, `perfFmt.js`, `perfCss.js`) plus the wiring in `src/App.jsx` (`LogisticsPage v2`, header, `LSectionTitle` class names).
- **Frame:** sidebar sub-items, header "Logistics › Performance analytics" with the date control and Refresh, Forward / Reverse pills, one Filters popover (today's filter panel: courier, direction, shipment type, geography, category, weight), Export (4 CSVs built from the loaded data: courier breakdown, TAT buckets, RTO reasons, NDR). **No search box** (v6).
- **Headline:** big Total shipments with ▲/▼, one-line context, Shipment status single bar with "66.8% delivered", Delivery row (5 tiles) and Speed row (5 tiles) with ⓘ on every tile, 0.0% change is grey, green when a time falls. One full-width chart: bars = shipments (#1f5a3d), Delivered %, dashed red RTO % (×10 scale, legend says so; tooltip shows the real %). Clicking a Speed tile switches to the TAT lines (greens only). One Daily / Weekly / Monthly dropdown. "Monthly Trend" cards are gone in the new layout.
- **"What stands out" card:** 2–4 highlights, computed.
- **Courier performance:** today's table, restyled; short single-line headers (Share, Delivered, RTO, Cancel, FASR, RASR, EDD miss, Process, Pickup, S2D, O2D, RTO TAT) with the full name as hover title; courier logos hidden (names only); a one-line callout (Watch / Best, or Failed pickups / Slowest / Best on Reverse).
- **TAT buckets:** four cards, one green bar per row (share in the fastest bucket) + small grey numbers, red only outside the target band (same bands as today), Bars / Table toggle per card, Total row, callout line of fixed 2-line height.
- **Weight:** one compact table with group headers (Volume / Outcome / Speed / Problems), Qty / Value toggle, red where worse than average, Total row = headline.
- **RTO ageing / delivery ageing:** plain tables with a "share of RTO, by days" header, same courier rows on both ("—" where empty), red only on outliers, date-basis toggle (Order / Shipment / Pickup), Total row.
- **Why shipments go RTO:** customer / order / courier-side totals, "What to act on" (computed), ranked list of all reasons with group tag, bar, count, % in a fixed-height scrolling list.
- **NDR:** flow strip (Shipments → Hit an NDR → Delivered later / Went RTO / Still open), callout, grouped-header table, All / COD / Prepaid, red where worse than the total, Total row.
- **Geographic:** today's three bar lists, restyled (already green).
- **States:** today's loading overlay / error handling are kept; the page shows the Filters popover and Export only when data is loaded.

### Insights (must-have 1)
Every bullet and callout is computed from the loaded data (same arrays the tables read), so it follows the date range, Forward/Reverse and every filter, and a line hides when there is nothing to say. All thresholds (min share, point changes, TAT bands, ageing outliers, RTO-side grouping, "What to act on" actions with their trigger %) are in **one file: `src/logistics/perfV2/perfInsightRules.js`**; sentence templates are in `perfInsights.js`. Reverse has its own highlights and callouts (pickup done %, cancelled before pickup, failed pickups, slowest / best courier).

### Cost, Courier Allocation, CN Received
Built by a parallel agent, commit `020ee621`, notes in `docs/responsive/LOGI_COST_NOTES.md` (files `src/logistics/costV2/`, rules in `costInsightRules.js`). Header, strip, headline per tab, KPI rows, partner tables with Total rows equal to the headline, insights, one chart colour, CN received / Allocation entry points. Courier Allocation and CN Received only got the new header/frame; their content is today's.

## 2. Parity (numbers identical to today's page), Performance
Method: same data (`public/logistics-data-*.json` through a local data server), clock fixed to 12 Dec 2026 (MTD = 1–11 Dec), old layout vs new layout in the same build.
| Check | Result |
|---|---|
| Forward: every KPI tile value, badge and sub-line (10 tiles + total) | identical |
| Reverse: same | identical |
| Forward and Reverse: every `<table>` text of the shared sections | identical (courier breakdown) |
| TAT buckets, all 4 cards: every number in the old section is in the new one | 0 missing (Forward and Reverse) |
| Geographic | 0 missing |
| Weight slabs | all values present; the only "missing" tokens are the old chart's axis ticks and slab labels |
| RTO ageing, delivery ageing | all values present; the old 8–10 and 10+ columns are shown as one "8D+" column (their sum, e.g. 9.6% + 0.1% → 9.7%) |
| NDR | all values present (only an axis tick missing) |
| Not run: Last Month, geo filter, Cost Oct/Sep parity table by me | Last Month and geo-filter parity were **not** run for Performance (the saved files only have MTD windows locally and a geo filter reloads `/api/logistics`); Cost parity was run by the parallel agent (see its notes) |
Totals in the new weight, ageing and NDR tables equal the headline figures. Where a slab total differs from the headline (Unknown-weight shipments are in no slab) the Total row shows the headline and says so.

## 3. Checks
- Layout widths 1024 / 1280 / 1440 / 1920, rail and expanded, Forward and Reverse: page width = window width everywhere; from 1280 up **no table scrolls sideways**; at 1024 only the courier table scrolls inside its card (allowed). No console errors.
- Click-through (all passed): Forward/Reverse pills, Filters popover open / courier chip / Clear / outside-click close, all 4 Export CSV downloads, Daily/Weekly/Monthly, every Speed tile (switch and back), ⓘ popovers, collapse/expand of every section, courier views (Tier I–III, COD, Prepaid, Zone, Facility, Month, Courier), RTO ageing date basis, NDR All/COD/Prepaid, weight Qty/Value, TAT Bars/Table on all four cards.
- `npx vitest run`: 489 pass, 1 known failure (`pnlAccess`, same as before). `eslint src/logistics/perfV2`: clean. `vite build`: ok.
- Mobile guard (`.revamp-guard.sh logi`): Logistics phone captures identical to the control at all sizes; the only differences are the already-accepted Overview and Sales ones. (Inventory 412×915 differed once; a re-capture was byte-identical to the control, so that was a flaky capture.)
- Speed, production build, Logistics Performance, time to the headline number / to the NDR table (3 runs each): old cold 644–689 ms / 844–934 ms, warm 802–842 / 906–1059; new cold 675–724 / 829–939, warm 752–781 / 887–916. 24 requests old vs 23 new, ~5.8 MB both. **Not slower.**
- Screenshots in `C:\wt-revamp-baseline\desktop\`: `logi_performance_<forward|reverse>_<1024|1280|1440|1920>_<rail|exp>.png`, `logi_compare_performance_<forward|reverse>_vs_mockup.png` (built left, mockup right; the mockup's Reverse tab is shorter), and the Cost set `logi_cost_*` / `logi_compare_cost_*`.

### Differences from the mockup (Performance, after round 2)
- RTO reasons: no All / COD / Prepaid toggle (the reasons data has no payment split); 15 reasons in the data vs 14 in the mockup.
- Section headings keep today's capitalisation ("Courier Performance") and have no grey sub-notes.
- On Reverse there are no RTO ageing tables (there are no RTOs) and the "Why RTO" card says there is no data.
- Weight table: see "Weight slab columns" below.
- No search box (v6).

## 3b. Round 2 (review decisions of 15 Dec)
1. **Sidebar** sub-items now read "Performance" / "Cost" (`src/shell/navModel.js`).
2. **FTL/PTL ₹75.54 L vs ₹84.73 L** (read-only finding, done by the Cost agent): Overview reads the invoice ledger (Oct 2026: 549 trips, ₹84,72,900); the FTL/PTL tab reads the priced-trip table built by `scripts/build-b2b-variance.mjs` (532 trips, ₹75,54,200). The 17 trips / ₹9,18,700 difference is invoiced after the last build; only Oct 2026 differs, Apr–Sep match. Both screens in the new layout now show ₹84.73 L / 549 trips and the partner table has its own line "Not yet priced · 17 trips ₹9.19 L", so the rows add up to the total. The FTL/PTL trend and MoM use the ledger too (so a partner's share in the new layout is re-based on the larger total, e.g. 60.6% instead of 68.0%). The old layout is unchanged (still ₹75.54 L).
3. **Category table** has an "Uncategorised" row; Total = ₹2.66 Cr / 2,33,687 = headline.
4. **Cost header reload button** (same as Performance, same loader as the error card's "Try again"). Not testable here: the local API returns 503 for `/api/logistics-cost`.
5. **v6 match:** courier table has the group-header row (Volume / Outcome % / Avg days; also on the Zone, Facility and Month views) and normal-case headers; the courier callout sits inside the card; Cost charts use round axis steps and print values on the bars; Export uses the plain `pv2-btn` like every other tab.
6. **Weight slab columns: O2D, NDR and COD share do not exist per slab in today's data.** `byWeightSlab` (see `api/logistics.js`, CTE `by_weight_slab`) only has: shipments, delivered, RTO, in-transit, del %, RTO %, average in-transit days, value. So the weight table shows Shipments, Share, Delivered, In-transit, RTO. Adding the others needs a new query, which is outside this revamp.
7. **Compare images:** all four `logi_compare_cost_*_vs_mockup.png` redone against the matching Cost tabs of the v6 mockup (B2C had been compared with the Performance mockup by mistake). Remaining differences are listed in `LOGI_COST_NOTES.md` (the built tabs keep all of today's sections and run longer than the mockup; the mockup's KPI tiles with ▲/▼ chips are not copied). Only Overview and FTL/PTL images were inspected closely by the agent; B2C and 3PL were generated but not reviewed line by line.
8. **Product Cost real-data parity** moved to the release checklist (`RELEASE_NOTES.md` items 5 and 6), together with the deploy checks: Last Month and a geo filter on Performance, the live Cost path, Courier Allocation, CN Received.

Round-2 verification (same method as before): Performance courier-table numbers old vs new identical (Forward 91 numbers, Reverse 57); all section numbers still present (TAT 0 missing, Geographic 0, Weight / RTO / NDR only chart-axis ticks and the merged 8D+ column); click-through passed (pills, Filters incl. Clear, 4 CSV exports, granularity, Speed tiles, section collapse, courier views, ageing basis, NDR payment, weight Qty/Value, TAT Bars/Table on all four cards); page width = window width at 1024 / 1280 / 1440 / 1920, rail and expanded, Forward and Reverse, no table scrolls sideways from 1280 up (at 1024 only the courier table scrolls inside its card); no console errors; vitest 489 pass + the same 1 known failure; eslint clean on `perfV2` and `costV2`; `vite build` ok. Cost parity (Oct and Sep 2026, every tab) and click-through were re-run by the Cost agent: identical except the FTL/PTL change above and the Uncategorised row.
Mobile guard: Logistics phone captures differ from the control by about 0.06% of pixels (text anti-aliasing; the two re-captures of the same code also differ from each other at 768 px), visually identical; Overview / Sales / P&L differences are the already-accepted ones (P&L 768/844 showed pixel noise too). Speed (production build, Performance, 3 runs each, headline number / NDR table): old cold 638–674 / 825–852 ms, warm 767–791 / 880–1031; new cold 654–688 / 763–895, warm 753–774 / 876–918. Not slower.

## 3c. Round 3 (Cost B2C / 3PL to v6, 15 Dec)
Items 1–7 of the brief, all in the new layout only (old layout untouched, ₹75.54 L stays there). Details and the per-image difference list: `LOGI_COST_NOTES.md` "Round 3".
1. **Green only** on every Cost tab (3PL trend lines, Spend by partner, B2C trend, zone, slab, drift, FTL charts); colour scan finds no teal/orange/yellow/beige.
2. **In-card "What this says"** on every B2C and 3PL section, computed from data by `costInsightRules.js` (thresholds) + `costInsights.js`; loose WATCH lines removed. FTL/PTL "What stands out" had a stale 68.0 % share; now 60.7 %, same as the table.
3. **3PL partners:** framed table with Total row (6 sites = headline), cards hidden.
4. **Headers** normal case, one line, full name in the title, group headers.
5. **3PL headline:** ₹59.79 L ▲3.5 % vs Sep 2026 (red, cost rose); ₹/unit ▲20.8 % moved into "What stands out". No `2026-06` style codes anywhere (the filter panel's Billing Period too).
6. All extra 3PL and B2C sections kept and restyled.
7. Old layout unchanged.
Compare images redone and all four reviewed line by line; remaining differences listed in `LOGI_COST_NOTES.md`.

**Checks:** parity old vs new Oct and Sep 2026, all four tabs: B2C 5 tokens differ (zone axis ticks, "2.34L" spelling), 3PL 1 (the removed "2026-09" code), FTL/PTL only the intended ₹75.54 L / re-based shares, Overview only partner-card roundings and month codes. vitest 489 pass + 1 known `pnlAccess` failure; eslint costV2 clean (LogisticsCostPage.jsx: the same 9 existing errors); build ok; no sideways scroll at 1024/1280/1440/1920 rail + expanded and no inner table scroll at 1280/1440 (category and FTL invoice tables compacted); click-through (pills, KPI chart switch, 3M window, partner table, callouts present, no month codes) pass, no console errors. Mobile guard (`logi3`): 24 identical (Logistics, P&L, Inventory, Customer all identical; Overview/Sales differ as already accepted). Speed (production build, 3 runs each): Cost Overview load 959–1003 ms old vs 975–1042 ms new, 3PL tab 331–351 vs 339–352 ms, **B2C tab switch 304–320 ms old vs 360–384 ms new (about 55 ms slower: nine in-card boxes and the framed tables)**; same 24 requests, bundle +12 KB. Not verifiable locally: live Cost path / reload button (API 503 here).

## 3d. Round 4 (Cost callouts, 15 Dec)

Commit `44b1ac4f`. Rule-based "What this says" callouts added to the three Overview partner tables (B2C couriers, FTL/PTL transport, 3PL warehousing) and to ten FTL/PTL tab cards; thresholds in `costInsightRules.js`, computed from data, hidden when empty, inside the card, new layout only. Details and remaining differences: `LOGI_COST_NOTES.md` "Round 4".

Checks: old-vs-new number parity unchanged (only the intended differences from round 3, no raw month codes); no sideways scroll at 1024/1280/1440/1920 (rail and expanded); no inner table scroll; vitest 489 pass + 1 known `pnlAccess` failure; eslint costV2 clean (page: same 9 pre-existing errors + 1 warning); build ok; only green/red colours; mobile guard `logi4`: 36 identical, none differ. The ~55 ms slower B2C tab switch was accepted by Suraj.

## 4. Item 1: Ads breakeven, lighter (commit `4ab0a1aa`)
- The P&L snapshot generator step now also writes a small `public/ads-be-data.json` (per channel and per product breakeven, same numbers); Ads reads that instead of the full `pnl-data*.json`. No new SQL, same source. 6-hour local copy kept for Overall and added for the channel tabs. File access is P&L-people only (`api/_permissionMap.js`); the workflow step is non-fatal.
- F5 table re-run: Ads text on Overall and all 6 channel tabs, both windows (Dec MTD, Nov Last Month): **0 differing lines** vs the old path; D2C breakeven 3.74x (Dec) / 3.79x (Nov), still equal to P&L on every channel.
- Speed (production build): Ads Overall cold 952/3988 ms, 12 calls, 36 MB (old) → 952/1317 ms, 8 calls, 31.7 MB (new); warm 974/1856 → 929/1368. Ads D2C cold 1030/3945 → 945/1216.
- Not verifiable locally: the GitHub Actions step itself; real-COGS values (the local file used the ASP fallback, so it was **not committed**). First hourly run on main must be checked.

## 5. Item 2: Product Cost real-data parity — skipped on request
`navigator_handoff\pc\real_product_cost_apr_oct.json` is **not in the folder** (the folder holds only the mockups and prompts; also searched OneDrive to 5 levels). The only parity done is the earlier one on the synthetic payload (identical). Skipped for now by decision; it is on the release checklist.

## 6. Item 4: release checklist
`docs/responsive/RELEASE_NOTES.md` pre-release list now has: merge main into `revamp/desktop` at release time, then restyle the Packaging tab into the Product Cost frame (and the Ads breakeven-file check).

## 7. Questions for Suraj
1. Old layout: ₹75.54 L on FTL/PTL stays until release, as instructed (replaced at release).
2. The "What to act on" wording for RTO reasons is generic text in `perfInsightRules.js`; edit it if ops wants different advice.
3. Not verifiable locally, on the release checklist: Last Month and a geo filter on Performance, the live Cost path and header reload, Courier Allocation, CN Received, the Ads breakeven workflow step.

## 8. NavAI
No metric was added, renamed or recalculated, so no NavAI change. (CLAUDE.md rule: nothing to redeploy; merging to main does not redeploy the connector anyway.)
