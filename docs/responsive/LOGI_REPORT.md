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

## 3e. Round 5 (callout quality, 15 Dec)

Commit `1faa8d5d`. New layout only; the old layout and phone view are unchanged.

1. **Rate consistency by lane.** Selected period only; only lanes with 5+ trips; the range is the 10th to 90th percentile of the bill per trip (not min to max); callout and chart use the same rows and the subtitle says the basis ("P10 to P90 per trip · selected period · 5+ trips"). Lines are in rupees ("Hyderabad → Pune 32FT: ₹18,600 to ₹29,400 per trip across 14 trips (middle 80%)"); no % spreads anywhere on the card, tooltip or bar labels. Rules in `costInsightRules.js` (`ftlSpread`).
2. **Transporter share.** Two transporters are compared only on the same vehicle type (carriers with 5+ trips on it; "Not specified" is never a pair); no fair pair, no line. The same rule now drives the Overview FTL/PTL table (the old line compared carrier averages across different vehicle mixes).
3. **No repeated lines.** `makeDedupe()` in `costInsights.js`, one per tab render, applied to every callout and "What stands out" box on every Cost tab: a line is dropped if the same wording, or the same fact (a `topic` such as the cheapest/dearest 3PL partner, the 3 kg return-leg cost, or a unit-cost move), was already shown in an earlier card. The vehicle table card now says what the two charts above do not (top-3 share, single-carrier vehicle types, bills with no vehicle). The "Freight spend up x%" line was removed from the FTL headline box (the headline already shows it, the trend card gives the numbers). Trend lines now name their month ("Oct 2026 spend is up 6.6% on Sep 2026").
4. **Blank vehicle type** reads "Not specified" in the vehicle table, vehicle charts, lane table, invoice table and callouts (new desktop layout; the phone view and old layout keep the dash).
5. Also fixed while checking every line: the 3PL "What stands out" cost-per-unit line used the latest two months instead of the selected month; the FTL trend, transporter trend and headline used only the selected month's ledger total when a month other than the newest was picked (Oct bar read ₹75.54 L under a Sep selection, now ₹84.73 L); the Overview B2C "cheapest per kg" no longer compares heavy-parcel couriers (Safexpress) with parcel couriers; invoice callout city names are title-cased; the lane callout no longer quotes a min-to-max range (the table shows Min/Max) or a row-level single-carrier share that disagreed with the headline's lane-level one.

Checks: numbers old vs new identical apart from the intended differences (same list as round 3); no sideways scroll at 1024/1280/1440/1920 (rail and expanded) and no inner table scroll at 1280/1440; vitest 494 pass + the 1 known `pnlAccess` failure (5 new tests in `costInsights.test.js`); eslint costV2 clean, page unchanged (9 pre-existing errors + 1 warning); build ok; green/red only; mobile guard `logi5`: 36 identical, none differ.

### Every callout, verbatim (Oct 2026 and Sep 2026)

Read straight from the rendered page (new layout, admin, static data). "Hidden" means the rules produced no line, so no box is drawn.

#### Overview

**What stands out**

- Oct 2026: B2C courier is 64.8% of total logistics cost (₹2.66 Cr).
- Oct 2026: Total cost is down 3.3% on Sep 2026.
- Oct 2026: Logistics cost is 9.28% of shipment value.
- Sep 2026: B2C courier is 67.6% of total logistics cost (₹2.87 Cr).
- Sep 2026: Total cost is up 1.0% on Aug 2026.
- Sep 2026: Logistics cost is 8.28% of shipment value.

**B2C courier partners**

- Oct 2026: Bluedart takes 56.9% of B2C spend at ₹96 per shipment and ₹43.57 per kg.
- Oct 2026: Safexpress costs ₹1,937 per shipment (heavy parcels): 17% of spend for 1% of shipments.
- Oct 2026: Shadowfax is the cheapest per kg at ₹28.18; Delhivery the dearest at ₹52.49.
- Sep 2026: Bluedart takes 47.6% of B2C spend at ₹84 per shipment and ₹47.43 per kg.
- Sep 2026: Safexpress costs ₹1,989 per shipment (heavy parcels): 12% of spend for 1% of shipments.
- Sep 2026: ElasticRun is the cheapest per kg at ₹25.51; Bluedart the dearest at ₹47.43.

**FTL/PTL transport partners**

- Oct 2026: Jopadevi carries 60.6% of freight spend over 301 trips (₹17,072 per trip).
- Oct 2026: On PICKUP trips, Jopadevi costs ₹12,313 per trip against ₹6,849 for VS Transport (1.8x).
- Oct 2026: 17 trips (₹9.19 L) are invoiced but not yet priced.
- Sep 2026: Jopadevi carries 61.9% of freight spend over 294 trips (₹16,728 per trip).
- Sep 2026: On 32FT trips, Delhivery Freight Service costs ₹66,120 per trip against ₹29,806 for Reliable (2.2x).

**3PL warehousing partners**

- Oct 2026: Hexalog carries 62.6% of the warehousing bill.
- Oct 2026: Hexalog is the cheapest per unit at ₹20.5.
- Oct 2026: Beyond Sqfeet costs ₹39.5 per unit, 1.6x the blended ₹24.4.
- Sep 2026: Hexalog carries 66.6% of the warehousing bill.
- Sep 2026: Hexalog is the cheapest per unit at ₹17.2.
- Sep 2026: Aaj SCM costs ₹43.3 per unit, 2.1x the blended ₹20.2.

#### FTL/PTL

**What stands out**

- Oct 2026: Jopadevi carries 60.6% of freight spend.
- Oct 2026: 57.6% of spend sits on lanes with a single carrier.
- Sep 2026: Jopadevi carries 61.9% of freight spend.
- Sep 2026: 48.4% of spend sits on lanes with a single carrier.

**Freight spend and cost per trip**

- Oct 2026: Oct 2026 spend is up 6.6% on Sep 2026 (₹79.49 L to ₹84.73 L).
- Oct 2026: Jun 2026 was the peak at ₹84.74 L.
- Sep 2026: Oct 2026 spend is up 6.6% on Sep 2026 (₹79.49 L to ₹84.73 L).
- Sep 2026: Jun 2026 was the peak at ₹84.74 L.

**Spend by transporter**

- Oct 2026: Reliable spend is up ₹6.22 L in Oct 2026 on Sep 2026 (₹6.84 L to ₹13.06 L).
- Oct 2026: Delhivery Freight Service raised no invoice in Oct 2026.
- Sep 2026: Reliable spend is up ₹6.22 L in Oct 2026 on Sep 2026 (₹6.84 L to ₹13.06 L).
- Sep 2026: Delhivery Freight Service raised no invoice in Oct 2026.

**Transporter share**

- Oct 2026: On PICKUP trips, Jopadevi costs ₹12,313 per trip against ₹6,849 for VS Transport (1.8x).
- Sep 2026: On 32FT trips, Delhivery Freight Service costs ₹66,120 per trip against ₹29,806 for Reliable (2.2x).

**Spend by vehicle type**

- Oct 2026: PICKUP is the biggest spend: ₹19.90 L (26.3% of freight) over 178 trips.
- Sep 2026: 32FT is the biggest spend: ₹25.53 L (32.1% of freight) over 50 trips.

**Cost per trip by vehicle**

- Oct 2026: 32FT costs ₹32,756 per trip, 2.3x the blended ₹14,200.
- Oct 2026: TATA ACE runs the cheapest trips at ₹4,867.
- Sep 2026: 32FT costs ₹51,058 per trip, 3.4x the blended ₹14,942.
- Sep 2026: 10MT runs the cheapest trips at ₹4,819.

**Vehicle type table**

- Oct 2026: The 3 biggest vehicle types carry 71% of freight spend (PICKUP, 20FT, 32FT).
- Oct 2026: 3 of 10 vehicle types are run by a single transporter, so no like-for-like rate check is possible.
- Oct 2026: 12 trips (₹77.90 K) have no vehicle type on the bill.
- Sep 2026: The 3 biggest vehicle types carry 70% of freight spend (32FT, PICKUP, 20FT).
- Sep 2026: 5 of 10 vehicle types are run by a single transporter, so no like-for-like rate check is possible.
- Sep 2026: 110 trips (₹7.67 L) have no vehicle type on the bill.

**Lane detail**

- Oct 2026: The 3 biggest lane and vehicle rows carry 19% of spend (Vapi → Pune PICKUP, Pune → Bangalore 20FT, Hyderabad → Pune 32FT).
- Sep 2026: The 3 biggest lane and vehicle rows carry 23% of spend (Delhi NCR → Delhi NCR 14FT, Pune → Mumbai (vehicle not specified), Hyderabad → Pune 32FT).

**Freight type mix**

- Oct 2026: Full-truck trips are 97.0% of freight spend (489 trips).
- Oct 2026: FTL/PTL trips cost ₹5,340 each against ₹14,979 for FTL (36% of an FTL trip).
- Sep 2026: Full-truck trips are 96.3% of freight spend (479 trips).
- Sep 2026: FTL/PTL trips cost ₹5,540 each against ₹15,982 for FTL (35% of an FTL trip).

**Rate consistency by lane**

- Oct 2026: Hyderabad → Pune 32FT: ₹18,600 to ₹29,400 per trip across 14 trips (middle 80%).
- Oct 2026: 5 of 12 lanes with 5+ trips bill their dearer trips at 1.5x or more their cheaper trips: check the rate card.
- Sep 2026: (hidden: no lines for this month)

**Transporter invoices**

- Oct 2026: 500 bills listed, ₹74.10 L in all.
- Oct 2026: The largest is ₹1.05 L (Reliable, Gurgaon to Bangalore).
- Oct 2026: Jopadevi accounts for 69% of the value of the bills listed.
- Sep 2026: (hidden: no lines for this month)

#### B2C

**What stands out (legs and rate drift)**

- Oct 2026: Reverse and RTO legs are 10.4% of freight, under the 12% watch line.
- Oct 2026: A Reverse leg costs ₹165.24, 1.5x a forward leg.
- Oct 2026: Bluedart B2B cost per kg is up 35.5% since its first month (₹21.77 to ₹29.51).
- Oct 2026: Shadowfax cost per kg is down 64.3% since its first month.
- Sep 2026: Reverse and RTO legs are 17.0% of freight (₹48.70 L).
- Sep 2026: A RTO leg costs ₹169.53, 1.6x a forward leg.
- Sep 2026: Bluedart B2B cost per kg is up 35.5% since its first month (₹21.77 to ₹29.51).
- Sep 2026: Shadowfax cost per kg is down 64.3% since its first month.

**Freight spend and unit cost**

- Oct 2026: Aug 2026 was the peak at ₹3.05 Cr; Oct 2026 is 13.0% below it.
- Oct 2026: Cost per shipment fell 9.8% from May 2026 (₹126.01) to Oct 2026 (₹113.62).
- Sep 2026: Aug 2026 was the peak at ₹3.05 Cr; Oct 2026 is 13.0% below it.
- Sep 2026: Cost per shipment fell 9.8% from May 2026 (₹126.01) to Oct 2026 (₹113.62).

**Courier detail**

- Oct 2026: Shadowfax bills 49.2% of parcels in a heavier slab than declared (limit 30%).
- Oct 2026: Swift bills 42.2% of parcels in a heavier slab than declared (limit 30%).
- Oct 2026: Shadowfax is the cheapest per kg at ₹28.18; Delhivery is the dearest at ₹52.49.
- Sep 2026: ElasticRun bills 31.5% of parcels in a heavier slab than declared (limit 30%).
- Sep 2026: Shadowfax over-weight is 26.7%, 13.4 pts above the blended 13.3%.
- Sep 2026: ElasticRun is the cheapest per kg at ₹25.51; Bluedart is the dearest at ₹47.43.

**Weight slab detail**

- Oct 2026: The 3 biggest slabs (2 kg, 0.5 kg, 1 kg) are 45% of spend (₹1.19 Cr).
- Oct 2026: On the 3 kg slab a return leg costs ₹160 against ₹114 forward (1.4x).
- Sep 2026: The 3 biggest slabs (0.5 kg, 2 kg, 1 kg) are 50% of spend (₹1.43 Cr).
- Sep 2026: On the 3 kg slab a return leg costs ₹157 against ₹115 forward (1.4x).

**Cost by zone**

- Oct 2026: Zone D takes 49.5% of the spend.
- Oct 2026: Zone A is the cheapest at ₹88.15 per parcel.
- Sep 2026: Zone D takes 53.4% of the spend.
- Sep 2026: Zone E costs ₹139.40 per parcel, 1.3x the blended ₹104.18.
- Sep 2026: Zone A is the cheapest at ₹75.95 per parcel.

**Weight slab rate**

- Oct 2026: The 0.5 kg slab costs ₹97.99 per kg, 3.0x the blended ₹32.49.
- Oct 2026: The 2 kg slab is the biggest spend: ₹45.71 L (17.2% of the table).
- Sep 2026: The 0.5 kg slab costs ₹94.70 per kg, 2.7x the blended ₹35.04.
- Sep 2026: The 0.5 kg slab is the biggest spend: ₹56.93 L (19.9% of the table).

**Category detail**

- Oct 2026: Mixed Shipments costs ₹168.19 per forward parcel, 1.6x the blended ₹106.02.
- Oct 2026: Orthotics is the biggest spend at ₹52.98 L.
- Oct 2026: Cushions parcels are billed in a heavier slab than the product weight earns on 36.6% of checked parcels.
- Sep 2026: Mixed Shipments costs ₹158.66 per forward parcel, 1.6x the blended ₹97.13.
- Sep 2026: Footwear is the biggest spend at ₹58.14 L.
- Sep 2026: Pillows parcels are billed in a heavier slab than the product weight earns on 32.6% of checked parcels.

**Like-for-like**

- Oct 2026: Safexpress costs ₹1,426 more per parcel than Urbanbolt, the cheapest on the same lanes (₹1,460.33 against ₹34.31).
- Sep 2026: Safexpress costs ₹1,426 more per parcel than Urbanbolt, the cheapest on the same lanes (₹1,460.33 against ₹34.31).

#### 3PL

**What stands out**

- Oct 2026: Cost per unit is up 20.8% on Sep 2026 (₹20.2 to ₹24.4).
- Oct 2026: Hexalog is the cheapest per unit at ₹20.5; Beyond Sqfeet the dearest at ₹39.5.
- Sep 2026: Cost per unit is down 2.8% on Aug 2026 (₹20.8 to ₹20.2).
- Sep 2026: Hexalog is the cheapest per unit at ₹17.2; Aaj SCM the dearest at ₹43.3.

**3PL warehousing partners**

- Oct 2026: Hexalog carries 62.6% of the warehousing bill.
- Sep 2026: Hexalog carries 66.6% of the warehousing bill.

**Monthly trend**

- Oct 2026: Oct 2026 spend is up 3.5% on Sep 2026 (₹57.77 L to ₹59.79 L).
- Sep 2026: Oct 2026 spend is up 3.5% on Sep 2026 (₹57.77 L to ₹59.79 L).
- Sep 2026: Oct 2026 cost per unit is up 20.8% on Sep 2026 (₹20.2 to ₹24.4).

**Warehouse detail**

- Oct 2026: Hexalog_GGN2 is the cheapest site at ₹18.5 per unit.
- Oct 2026: Losung_Chennai costs ₹309.0 per unit, 12.7x the blended ₹24.4.
- Sep 2026: Hexalog_GGN2 is the cheapest site at ₹15.3 per unit.
- Sep 2026: Gurgaon_Hexalog costs ₹767.3 per unit, 38.0x the blended ₹20.2.

**Spend vs volume**

- Oct 2026: No partner takes 5+ points more of spend than of units.
- Sep 2026: Aaj SCM takes 9.5% of spend for 4.4% of units.

**Warehouse trend**

- Oct 2026: Losung_Hyderabad cost per unit is down 95.5% from Apr 2026 (₹492.3) to Oct 2026 (₹22.4).
- Sep 2026: Gurgaon_Hexalog cost per unit is up 2730.0% from Apr 2026 (₹27.1) to Sep 2026 (₹767.3).
- Sep 2026: Losung_Hyderabad cost per unit is down 95.5% from Apr 2026 (₹492.3) to Oct 2026 (₹22.4).


### Lines that still look odd (for Suraj)

- **Sep 2026 and older: Rate consistency and Transporter invoices are empty.** The page holds the latest 500 bills only (all Oct), so no per-trip percentile can be computed for another month and the card shows its "no lane has 5+ billed trips" note. A real fix needs per-lane P10/P90 added to the existing lane query (new SQL, not done under the no-new-queries rule): see Questions.
- **Trend callouts describe the chart's own window (latest months), not the selected month.** With Sep selected, "Freight spend and cost per trip", "Spend by transporter", 3PL "Monthly trend", and the B2C "Freight spend and unit cost" lines still talk about Oct vs Sep / Aug peak. Each line now names its months, but the page month and the trend month differ in a Sep view.
- **3PL site outliers:** Losung_Chennai ₹309.0 per unit (12.7x, Oct) and Gurgaon_Hexalog ₹767.3 per unit (38.0x) with "+2730%" in the warehouse trend (Sep). Arithmetically right, but a site with almost no units in the month; looks like a volume-matching gap in the data, not a real rate.
- **B2C like-for-like** reads identically in Oct and Sep ("Safexpress costs ₹1,426 more per parcel than Urbanbolt … ₹1,460.33 against ₹34.31"): the cell is not month-specific, or the two couriers share one month of data. Worth a look at the underlying cell.
- **B2C rate drift** ("Shadowfax cost per kg is down 64.3% since its first month", "Bluedart B2B … up 35.5%") is the same in both months by design (first to latest month overall); the Shadowfax fall looks too large to be a rate change.
- **Rate consistency lane names** come from the bill's origin/destination cities (e.g. "Gurgaon → Bangalore"), while Lane detail uses the ledger's grouped lanes ("Delhi NCR → …"), so a lane can be named differently in the two cards.
- **Courier "Bluedart B2B"** is a courier name in the data, not a wording error.

## 3f. Round 6 (last fixes, 15 Dec)

Commit `0ff4e5e3`. New layout only (old layout, old fields, static files and the 7 h / 48 h acceptance rules are untouched).

**1. Overview ▼ / % check.** At this commit the headline badge, the "What stands out" callout and the chart all give **▼3.3% for Oct 2026 (₹4.10 Cr vs ₹4.24 Cr for Sep) and ▲1.0% for Sep 2026 (₹4.24 Cr vs ₹4.20 Cr for Aug)**. 3.3% is the right figure: B2C ₹2.66 Cr + FTL/PTL ledger ₹84.73 L + 3PL ₹59.79 L = ₹4.10 Cr for Oct, against ₹2.87 Cr + ₹79.49 L + ₹57.77 L = ₹4.24 Cr for Sep. I could not reproduce a ▼6.3% on Oct or Sep with the static data. The only way the two could have drifted was that the headline total and the chart's month totals came from two different sources (the page total versus the monthly series, which carried a different FTL base when a month other than the newest was selected, fixed in round 5). They are now one figure: `ovChange()` feeds the badge and the callout, and the selected month's bar in the chart is pinned to the headline components. A vitest renders the headline chip and the callout for Oct and Sep and checks the two percentages are the same string. If ▼6.3% still shows on the live site, send me the screenshot: it would mean live B2C or FTL data differs from the static file.

**2. Selected month, not the latest.** FTL spend trend, transporter trend, 3PL monthly and warehouse trend, B2C trend and rate drift now read "selected month vs the month before it"; "peak" is within the chart window ending at the selected month. With Sep selected they say "Sep 2026 spend is up 24.1% on Aug 2026" and never mention Oct.

**3. Data-quality guards** (`costInsightRules.js` `data`, every tab): rate drift starts at the first month with 100+ shipments (`driftOf`); a 3PL site needs 1,000+ units in the month for any per-unit line, and the Warehouse Detail table shows "units incomplete" instead of ₹/unit and ₹/kg for it (callouts say "Data check: 1 site has incomplete unit counts…"); any % change above 300% becomes "Data check: … moved by more than 300% … confirm the source figures" without quoting the number. Covered by vitest.

**4. Grouped lane names.** Rate consistency, Lane detail and the invoices table/callout all use the grouped names ("Delhi NCR → Bangalore"). The invoices table shows one Lane column (raw pickup and drop in its hover); the grouping is `normalizeLocation` from `scripts/b2b-locations.mjs`, the same function the lane data was built with.

**5. Per-month P10/P90 (approved query change).** The existing lane x vehicle query in `api/logistics-cost.js` now also returns `lv_trips`, `p10`, `p90` (all carriers, per month, lane and vehicle, repeated on each carrier row). Nothing else in the query changed. Rate consistency reads them for the last selected month (or the newest), lanes with 5+ trips; if a payload has no `p10` (the static file) or a transporter / freight-type slicer is on, it falls back to the bill list as in round 5. The subtitle names the month. Not run against live BigQuery or Supabase. Verified on a local in-memory Postgres (PGlite, outside the repo) with synthetic trips: same row count, every old column identical, P10/P90 equal to an independent `percentile_cont` per lane, vehicle and month, null vehicle handled, with and without a transporter + month filter. The page path was checked with a mocked payload (synthetic p10/p90) for Oct and Sep: Sep now lists lanes. Deploy check added to `RELEASE_NOTES.md` (item 7).

SQL diff (`git diff d10c324c -- api/logistics-cost.js`):

```diff
diff --git a/api/logistics-cost.js b/api/logistics-cost.js
index 5cf20816..ae25c3f9 100644
--- a/api/logistics-cost.js
+++ b/api/logistics-cost.js
@@ -1980,10 +1980,22 @@ async function handlerCore(req, res) {
                  MAX(billed)::float8 AS max_cost,
                  SUM(card_rate)::float8 AS card_cost,
                  SUM(variance)::float8 AS variance,
-                 COUNT(card_rate)::int AS priced_trips
-            FROM public.b2b_trip_priced
+                 COUNT(card_rate)::int AS priced_trips,
+                 -- P10 / P90 of the bill per trip for the whole lane + vehicle in this month (all carriers),
+                 -- repeated on each carrier row. Read-only; the columns above are unchanged.
+                 lv.lv_trips, lv.p10, lv.p90
+            FROM public.b2b_trip_priced t
+            CROSS JOIN LATERAL (
+              SELECT COUNT(*)::int AS lv_trips,
+                     percentile_cont(0.1) WITHIN GROUP (ORDER BY p.billed)::float8 AS p10,
+                     percentile_cont(0.9) WITHIN GROUP (ORDER BY p.billed)::float8 AS p90
+                FROM public.b2b_trip_priced p
+               WHERE p.billed > 0${pricedAnd}
+                 AND p.month_year = t.month_year AND p.origin IS NOT DISTINCT FROM t.origin
+                 AND p.dest IS NOT DISTINCT FROM t.dest AND p.vehicle IS NOT DISTINCT FROM t.vehicle
+            ) lv
            WHERE billed > 0${pricedAnd}
-           GROUP BY 1, 2, 3, 4, 5, 6, 7
+           GROUP BY 1, 2, 3, 4, 5, 6, 7, lv.lv_trips, lv.p10, lv.p90
            ORDER BY 9 DESC
         `),
         // ── Rate comparison: same vehicle, different carrier ──
```

Checks: numbers old vs new identical apart from the intended differences (rate consistency's old +% labels and axis ticks are gone); no sideways scroll at 1024/1280/1440/1920 (rail and expanded), no inner table scroll at 1280/1440; vitest 499 pass + the 1 known `pnlAccess` failure (10 tests in `costInsights.test.js`); eslint costV2 clean, page unchanged (9 pre-existing errors + 1 warning); build ok; green/red only; mobile guard `logi6`: 36 identical, none differ.

### Every callout, verbatim (Oct 2026 and Sep 2026)

Rate consistency lines for Oct and Sep were read with the mocked p10/p90 payload (the static file has none); on the live endpoint they come from the new query. Hidden means no lines.

#### Overview

**What stands out**

- Oct 2026: B2C courier is 64.8% of total logistics cost (₹2.66 Cr).
- Oct 2026: Total cost is down 3.3% on Sep 2026.
- Oct 2026: Logistics cost is 9.28% of shipment value.
- Sep 2026: B2C courier is 67.6% of total logistics cost (₹2.87 Cr).
- Sep 2026: Total cost is up 1.0% on Aug 2026.
- Sep 2026: Logistics cost is 8.28% of shipment value.

**B2C courier partners**

- Oct 2026: Bluedart takes 56.9% of B2C spend at ₹96 per shipment and ₹43.57 per kg.
- Oct 2026: Safexpress costs ₹1,937 per shipment (heavy parcels): 17% of spend for 1% of shipments.
- Oct 2026: Shadowfax is the cheapest per kg at ₹28.18; Delhivery the dearest at ₹52.49.
- Sep 2026: Bluedart takes 47.6% of B2C spend at ₹84 per shipment and ₹47.43 per kg.
- Sep 2026: Safexpress costs ₹1,989 per shipment (heavy parcels): 12% of spend for 1% of shipments.
- Sep 2026: ElasticRun is the cheapest per kg at ₹25.51; Bluedart the dearest at ₹47.43.

**FTL/PTL transport partners**

- Oct 2026: Jopadevi carries 60.6% of freight spend over 301 trips (₹17,072 per trip).
- Oct 2026: On PICKUP trips, Jopadevi costs ₹12,313 per trip against ₹6,849 for VS Transport (1.8x).
- Oct 2026: 17 trips (₹9.19 L) are invoiced but not yet priced.
- Sep 2026: Jopadevi carries 61.9% of freight spend over 294 trips (₹16,728 per trip).
- Sep 2026: On 32FT trips, Delhivery Freight Service costs ₹66,120 per trip against ₹29,806 for Reliable (2.2x).

**3PL warehousing partners**

- Oct 2026: Hexalog carries 62.6% of the warehousing bill.
- Oct 2026: Hexalog is the cheapest per unit at ₹20.5.
- Oct 2026: Beyond Sqfeet costs ₹39.5 per unit, 1.6x the blended ₹24.4.
- Sep 2026: Hexalog carries 66.6% of the warehousing bill.
- Sep 2026: Hexalog is the cheapest per unit at ₹17.2.
- Sep 2026: Aaj SCM costs ₹43.3 per unit, 2.1x the blended ₹20.2.

#### FTL/PTL

**What stands out**

- Oct 2026: Jopadevi carries 60.6% of freight spend.
- Oct 2026: 57.6% of spend sits on lanes with a single carrier.
- Sep 2026: Jopadevi carries 61.9% of freight spend.
- Sep 2026: 48.4% of spend sits on lanes with a single carrier.

**Freight spend and cost per trip**

- Oct 2026: Oct 2026 spend is up 6.6% on Sep 2026 (₹79.49 L to ₹84.73 L).
- Oct 2026: Jun 2026 was the peak at ₹84.74 L.
- Sep 2026: Sep 2026 spend is up 24.1% on Aug 2026 (₹64.03 L to ₹79.49 L).
- Sep 2026: Sep 2026 cost per trip is up 7.6% on Aug 2026 (₹13,890 to ₹14,942).
- Sep 2026: Jun 2026 was the peak at ₹84.74 L.

**Spend by transporter**

- Oct 2026: Reliable spend is up ₹6.22 L in Oct 2026 on Sep 2026 (₹6.84 L to ₹13.06 L).
- Oct 2026: Delhivery Freight Service raised no invoice in Oct 2026.
- Sep 2026: Reliable spend is up ₹6.06 L in Sep 2026 on Aug 2026 (₹78.70 K to ₹6.84 L).
- Sep 2026: KM-Logistic spend is down ₹36.70 K in Sep 2026 on Aug 2026 (₹1.89 L to ₹1.52 L).

**Transporter share**

- Oct 2026: On PICKUP trips, Jopadevi costs ₹12,313 per trip against ₹6,849 for VS Transport (1.8x).
- Sep 2026: On 32FT trips, Delhivery Freight Service costs ₹66,120 per trip against ₹29,806 for Reliable (2.2x).

**Spend by vehicle type**

- Oct 2026: PICKUP is the biggest spend: ₹19.90 L (26.3% of freight) over 178 trips.
- Sep 2026: 32FT is the biggest spend: ₹25.53 L (32.1% of freight) over 50 trips.

**Cost per trip by vehicle**

- Oct 2026: 32FT costs ₹32,756 per trip, 2.3x the blended ₹14,200.
- Oct 2026: TATA ACE runs the cheapest trips at ₹4,867.
- Sep 2026: 32FT costs ₹51,058 per trip, 3.4x the blended ₹14,942.
- Sep 2026: 10MT runs the cheapest trips at ₹4,819.

**Vehicle type table**

- Oct 2026: The 3 biggest vehicle types carry 71% of freight spend (PICKUP, 20FT, 32FT).
- Oct 2026: 3 of 10 vehicle types are run by a single transporter, so no like-for-like rate check is possible.
- Oct 2026: 12 trips (₹77.90 K) have no vehicle type on the bill.
- Sep 2026: The 3 biggest vehicle types carry 70% of freight spend (32FT, PICKUP, 20FT).
- Sep 2026: 5 of 10 vehicle types are run by a single transporter, so no like-for-like rate check is possible.
- Sep 2026: 110 trips (₹7.67 L) have no vehicle type on the bill.

**Lane detail**

- Oct 2026: The 3 biggest lane and vehicle rows carry 19% of spend (Vapi → Pune PICKUP, Pune → Bangalore 20FT, Hyderabad → Pune 32FT).
- Sep 2026: The 3 biggest lane and vehicle rows carry 23% of spend (Delhi NCR → Delhi NCR 14FT, Pune → Mumbai (vehicle not specified), Hyderabad → Pune 32FT).

**Freight type mix**

- Oct 2026: Full-truck trips are 97.0% of freight spend (489 trips).
- Oct 2026: FTL/PTL trips cost ₹5,340 each against ₹14,979 for FTL (36% of an FTL trip).
- Sep 2026: Full-truck trips are 96.3% of freight spend (479 trips).
- Sep 2026: FTL/PTL trips cost ₹5,540 each against ₹15,982 for FTL (35% of an FTL trip).

**Rate consistency by lane**

- Oct 2026: Hyderabad → Pune 32FT: ₹19,057 to ₹26,904 per trip across 20 trips (middle 80%).
- Oct 2026: All 16 lanes with 5+ trips are billed within 1.5x between their cheaper and dearer trips.
- Sep 2026: Pune → Mumbai (vehicle not specified): ₹6,849 to ₹9,669 per trip across 80 trips (middle 80%).
- Sep 2026: All 16 lanes with 5+ trips are billed within 1.5x between their cheaper and dearer trips.

**Transporter invoices**

- Oct 2026: 500 bills listed, ₹74.10 L in all.
- Oct 2026: The largest is ₹1.05 L (Reliable, Delhi NCR → Bangalore).
- Oct 2026: Jopadevi accounts for 69% of the value of the bills listed.
- Sep 2026: (hidden: no lines for this month)

#### B2C

**What stands out (legs and rate drift)**

- Oct 2026: Reverse and RTO legs are 10.4% of freight, under the 12% watch line.
- Oct 2026: A Reverse leg costs ₹165.24, 1.5x a forward leg.
- Oct 2026: Bluedart B2B cost per kg is up 35.5% since its first month (₹21.77 to ₹29.51).
- Oct 2026: Shadowfax cost per kg is down 64.3% since its first month.
- Sep 2026: Reverse and RTO legs are 17.0% of freight (₹48.70 L).
- Sep 2026: A RTO leg costs ₹169.53, 1.6x a forward leg.
- Sep 2026: Bluedart cost per kg is up 45.2% since its first month (₹32.67 to ₹47.43).
- Sep 2026: Shadowfax cost per kg is down 61.0% since its first month.

**Freight spend and unit cost**

- Oct 2026: Aug 2026 was the peak at ₹3.05 Cr; Oct 2026 is 13.0% below it.
- Oct 2026: Cost per shipment fell 9.8% from May 2026 (₹126.01) to Oct 2026 (₹113.62).
- Sep 2026: Aug 2026 was the peak at ₹3.05 Cr; Sep 2026 is 6.0% below it.
- Sep 2026: Cost per shipment fell 14.0% from Apr 2026 (₹121.10) to Sep 2026 (₹104.18).

**Courier detail**

- Oct 2026: Shadowfax bills 49.2% of parcels in a heavier slab than declared (limit 30%).
- Oct 2026: Swift bills 42.2% of parcels in a heavier slab than declared (limit 30%).
- Oct 2026: Shadowfax is the cheapest per kg at ₹28.18; Delhivery is the dearest at ₹52.49.
- Sep 2026: ElasticRun bills 31.5% of parcels in a heavier slab than declared (limit 30%).
- Sep 2026: Shadowfax over-weight is 26.7%, 13.4 pts above the blended 13.3%.
- Sep 2026: ElasticRun is the cheapest per kg at ₹25.51; Bluedart is the dearest at ₹47.43.

**Weight slab detail and cost by zone**

- Oct 2026: The 3 biggest slabs (2 kg, 0.5 kg, 1 kg) are 45% of spend (₹1.19 Cr).
- Oct 2026: On the 3 kg slab a return leg costs ₹160 against ₹114 forward (1.4x).
- Sep 2026: The 3 biggest slabs (0.5 kg, 2 kg, 1 kg) are 50% of spend (₹1.43 Cr).
- Sep 2026: On the 3 kg slab a return leg costs ₹157 against ₹115 forward (1.4x).

**Cost by zone**

- Oct 2026: Zone D takes 49.5% of the spend.
- Oct 2026: Zone A is the cheapest at ₹88.15 per parcel.
- Sep 2026: Zone D takes 53.4% of the spend.
- Sep 2026: Zone E costs ₹139.40 per parcel, 1.3x the blended ₹104.18.
- Sep 2026: Zone A is the cheapest at ₹75.95 per parcel.

**Weight slab rate and category**

- Oct 2026: The 0.5 kg slab costs ₹97.99 per kg, 3.0x the blended ₹32.49.
- Oct 2026: The 2 kg slab is the biggest spend: ₹45.71 L (17.2% of the table).
- Sep 2026: The 0.5 kg slab costs ₹94.70 per kg, 2.7x the blended ₹35.04.
- Sep 2026: The 0.5 kg slab is the biggest spend: ₹56.93 L (19.9% of the table).

**Category detail**

- Oct 2026: Mixed Shipments costs ₹168.19 per forward parcel, 1.6x the blended ₹106.02.
- Oct 2026: Orthotics is the biggest spend at ₹52.98 L.
- Oct 2026: Cushions parcels are billed in a heavier slab than the product weight earns on 36.6% of checked parcels.
- Sep 2026: Mixed Shipments costs ₹158.66 per forward parcel, 1.6x the blended ₹97.13.
- Sep 2026: Footwear is the biggest spend at ₹58.14 L.
- Sep 2026: Pillows parcels are billed in a heavier slab than the product weight earns on 32.6% of checked parcels.

**Like-for-like**

- Oct 2026: Safexpress costs ₹1,426 more per parcel than Urbanbolt, the cheapest on the same lanes (₹1,460.33 against ₹34.31).
- Sep 2026: Safexpress costs ₹1,426 more per parcel than Urbanbolt, the cheapest on the same lanes (₹1,460.33 against ₹34.31).

#### 3PL

**What stands out**

- Oct 2026: Cost per unit is up 20.8% on Sep 2026 (₹20.2 to ₹24.4).
- Oct 2026: Hexalog is the cheapest per unit at ₹20.5; Beyond Sqfeet the dearest at ₹39.5.
- Sep 2026: Cost per unit is down 2.8% on Aug 2026 (₹20.8 to ₹20.2).
- Sep 2026: Hexalog is the cheapest per unit at ₹17.2; Aaj SCM the dearest at ₹43.3.

**3PL warehousing partners**

- Oct 2026: Hexalog carries 62.6% of the warehousing bill.
- Sep 2026: Hexalog carries 66.6% of the warehousing bill.

**Monthly trend**

- Oct 2026: Oct 2026 spend is up 3.5% on Sep 2026 (₹57.77 L to ₹59.79 L).
- Sep 2026: Sep 2026 spend is up 13.8% on Aug 2026 (₹50.76 L to ₹57.77 L).

**Warehouse detail**

- Oct 2026: Hexalog_GGN2 is the cheapest site at ₹18.5 per unit.
- Oct 2026: Beyond_Mum costs ₹39.5 per unit, 1.7x the blended ₹23.4.
- Oct 2026: Data check: 1 site has incomplete unit counts (under 1,000 units), so no per-unit rate is shown.
- Sep 2026: Hexalog_GGN2 is the cheapest site at ₹15.3 per unit.
- Sep 2026: Aaj_Kol_Item costs ₹43.3 per unit, 2.2x the blended ₹19.9.
- Sep 2026: Data check: 1 site has incomplete unit counts (under 1,000 units), so no per-unit rate is shown.

**Spend vs volume**

- Oct 2026: No partner takes 5+ points more of spend than of units.
- Sep 2026: Aaj SCM takes 9.5% of spend for 4.4% of units.

**Warehouse trend**

- Oct 2026: Hexalog_GGN2 cost per unit is down 58.7% from Jun 2026 (₹44.8) to Oct 2026 (₹18.5).
- Sep 2026: Gurgaon_Hexalog cost per unit is up 46.8% from Apr 2026 (₹27.1) to Jul 2026 (₹39.8).
- Sep 2026: Hexalog_GGN2 cost per unit is down 65.8% from Jun 2026 (₹44.8) to Sep 2026 (₹15.3).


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

4. Rate consistency by lane for any month: done in round 6 (approved query change); needs the deploy check in `RELEASE_NOTES.md` item 7. Not verifiable locally against real data.
5. If the Overview badge still shows ▼6.3% on the live site, send me the screenshot (see section 3f).

## 8. NavAI
No metric was added, renamed or recalculated, so no NavAI change. (CLAUDE.md rule: nothing to redeploy; merging to main does not redeploy the connector anyway.)
