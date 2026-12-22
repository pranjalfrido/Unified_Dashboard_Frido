# Mobile parity: phone and tablet (< 1024 px) against the desktop new layout

Branch `fix/mobile-parity` (from `fix/mobile-skeletons` 46cc7f45). Phone and tablet only; desktop is not touched. This file started as the audit (22 Dec 2026) and now carries the results: the builders (G1-G4) and then the verifier filled the result columns, the final 87-number check (section 6), the Visual QA (section 8) and the consolidated waiting-for-OK list (section 9). Per-group notes: `parity_results_G1.md` ... `parity_results_G4.md`.

## MORNING REPORT

**Merge order:** branch 1 first, then branch 2 (retarget branch 2 to main after branch 1 merges; merge main into it first if needed, normal merge only). Nothing was merged or pushed to main.

### Branch 1: `fix/mobile-skeletons` (pushed, HEAD 46cc7f45, Vercel check green)
- Compare: https://github.com/pranjalfrido/Unified_Dashboard_Frido/compare/main...fix/mobile-skeletons
- Preview: https://vercel.com/pranjal-tripathi-s-projects/frido-navigator/DqmjL6eHiyjfg8zf5t3inQ3y6Qe1
1. Phone loading skeletons on every page, shared Skeleton kit; loaded phone/tablet identical to main (coverage table in MOBILE_SKELETON_REPORT.md: 31 yes, 6 no with reasons).
2. Inventory "Website vs warehouse" alignment fixed.
3. Desktop skeletons now match their pages; "Still loading. Large range" sits inside the card.
4. D1-D6 chart/table fixes: Product cost trend margins, Ads Channels one-line table, FTL/PTL vehicle top 10 + Other, Lane detail / Transporter invoices top 10 + View all.
5. Universal rules applied: no inner scroll, top 10 + View all, one number format per column.
6. **D4 vehicle data:** 12 unmapped aggregate rows, **132 trips, Rs 14,10,100 (Rs 14.10 L)** = 3.5% of 3,735 trips, 2.5% of Rs 5.73 Cr (Apr-Nov). 9 rows (9 trips, Rs 5,59,200) have a registration number where the size should be (fields swapped); 1 row "0" (Rs 6,000); 2 blank rows (122 trips, Rs 8,44,900). No data written.
7. **C3 Blinkit P&L (1-21 Dec vs 10-30 Nov):** completes locally, no errors, about 3 s plus 0.7 s. Not a client bug: neither range matches a static file, so 4 `/api/bq` calls (`pnl_detail` ~9.9 MB each), each a live BigQuery query in production.
8. Tests 855 pass, 3 known failures; build OK; eslint no worse than main.
- **Waiting for OK:** unit per column app-wide (Cr/L/K vs rupees); Biggest fixes and Import Shipments show 6 rows (not 10); long tables that expand in place (P&L product, Inventory tables, B2C Category, Sales matrices); fix the 12 vehicle rows at source; Blinkit options (A) short server cache in `api/bq.js`, (B) rolling-window files from the nightly job, (C) split `pnl_detail`; CN received loading skeleton not browser-checked. Note: a stash slip by an agent was reverted; the 4 modified files in the main folder are your own earlier changes.

### Branch 2: `fix/mobile-parity` (base `fix/mobile-skeletons`)
- Compare: https://github.com/pranjalfrido/Unified_Dashboard_Frido/compare/fix/mobile-skeletons...fix/mobile-parity
- Preview: see the Vercel check on the branch head (link in my final message).
1. Phone/tablet only; desktop 1366 pixel-identical on 77 of 77 screens.
2. Phone vs desktop numbers: 33 of 70 matched before; **87 of 87 match now**.
3. Built all MUST items (39) and NICE chart colours: rate changes in points, Return % tiles, Orders tiles, Offline credit notes, Logistics Reverse/Cost tiles and notes, P&L Overall GM/CM1/CM2, Ads tiles and colours, Inventory/Customer/Support fixes.
4. Marketing card on Overview phone follows `overview:ads`.
5. QA fixes: Return analysis card shows points, P&L Overall strip hidden, CRED gap, Win-back tile, Customer tab strip.
6. Tests 895 pass, 3 known failures; build OK; eslint identical per file (no new errors).
- **43 of the 87 numbers (range 1-11 Dec vs 20-30 Nov, admin, phone 390):** see section 6 below. Phone prints "pts" where desktop prints "pt"; all values equal.
- **Waiting for OK (16, details in section 9):** Courier allocation phone page; Top movers; Needs attention; Reverse as its own phone tab; Main vendor on Inward; Ads category filter chips; Ads CRED last-6-months chart; Marketing "open Ads" link; hatched part-invoiced bars on Cost trend; ranked-list bar colours via CompactRankRow; reconciling-difference row on D2C Sub-channels; partial-day check on live data; Inventory cost / Historical / Agent Activity numbers (not served by cached API); Inward source colours; two cut tile labels at 360 (same in base); Z-RTO tile dropped (as on desktop).

## 0. How this audit was done

- Read: `docs/PULSE_METRICS.md` (items 1-68), `POLISH_REPORT.md`, `POLISH_PART_A.md`, `POLISH_PART_B.md`, `MOBILE_SKELETON_REPORT.md`, `LAPTOP_POLISH_REPORT.md`, `PNL_D2C_NET_OPTION_C.md`, `RELEASE_CHECKLIST.md`, and the git log `7212ff1a^1..HEAD` (411 commits).
- Compared in the browser, cached API (:3020), fake clock 12 Dec 2026 10:00 IST, admin test login, range 1-11 Dec vs 20-30 Nov: every route and tab at 1366 and at 390 (text dumps in `.parity/text/`, not committed). Where the phone has no equivalent screen the item says so.
- Phone code read: `src/sales/SalesMobileView.jsx`, `mobileChannelConfig.js`, the `salesMobile` branch of each channel tab in `src/App.jsx`, `src/pnl/PnLMobileView.jsx`, `src/ads/AdsMobileView.jsx` (+ the `adsMobileLayout` branch of `AdsTab`), `src/logistics/mobile/*`, `src/inventory/mobile/*`, `src/customer/*Mobile*.jsx`, `src/overview/*Mobile.jsx`, `src/responsive/*`.
- The phone **already matches** desktop on most values (33 of 67 numbers in the baseline: gross, net, ROAS, DOI, customers, CAC, ticket counts, courier numbers...). What differs is mainly (a) the **change shown next to a rate** (phone: relative % of the rate or the ₹ change; desktop: points, or the rate change), (b) **tiles the desktop added** after the phone was built, (c) **labels/definitions** renamed on desktop, (d) a handful of **wrong numbers** (listed under "Wrong numbers").
- Classes: **MUST** = phone shows a different number, change, definition or label than desktop, or misses a key metric/tile. **NICE** = visual consistency. **SKIP** = desktop-only UI pattern.
- Sizes: XS under 1 h, S 1-3 h, M half a day, L 1-2 days.

## 1. Summary

| Group | Pages | MUST | NICE | SKIP |
|---|---|---|---|---|
| G1 | Sales + Overview | 15 (M1-M7, M9-M16) | 5 (N3, N4, N5, N15, N16) | 5 |
| G2 | P&L + Ads | 7 (M17-M23) | 3 (N7, N8, N9) | 2 |
| G3 | Logistics + Courier allocation | 8 (M24-M31) | 1 (N10) | 1 |
| G4 | Inventory + Customer + Support + Agent Activity + shared chart colours / partial day | 9 (M8, M32-M39) | 5 (N1, N2, N11, N12, N13) | 3 |
| **Total** | | **39** | **14** | **11** |


Baseline (section 6): 70 numbers, 33 match, 27 mismatch, 10 not shown on phone.

**After (final code, 22 Dec 2026): 87 numbers, 87 match, 0 mismatch, 0 not shown.** All 14 wrong numbers (W1-W14) now equal the desktop; W14 (Avg net/day change) was read by eye (D2C: Avg net/day and Net revenue both ▼7.6%).

Status of the 39 MUST and 14 NICE items: all MUST items built except M31 (Courier allocation phone page) and the hatching of M29; NICE: N1, N2, N3, N7, N10-N13, N15, N16 built, N8 verified (no change needed), N4, N5, N9 and N11 (Main vendor) waiting for OK. See section 9.

## 2. Wrong numbers found (fix first)

These are not a missing tile but a phone figure that disagrees with desktop for the same page, dates and filters:

| # | Where | Desktop | Phone | Likely cause |
|---|---|---|---|---|
| W1 | Sales > Amazon > Seller Central, Net revenue | ₹1.90 Cr | ₹1.69 Cr | phone nets the whole-Amazon ratio, desktop `amazonScope('sc')` (M3) |
| W2 | Sales > Amazon > Vendor Central, Net / Return % | ₹2.17 Cr / 20.6% | ₹2.38 Cr / 24.9% | same (M3); VC return = returns ÷ ordered revenue (`vcAccountReturnPct`) |
| W3 | Sales > D2C, top state Maharashtra | ₹2.95 Cr (23.5%) | ₹2.10 Cr (23.6%) | phone state/city rows are on net, desktop on gross (M6) |
| W4 | Sales > D2C > Mobility, gross change | ▲ 50.2% | ▼ 94.1% | phone compares the sub-channel with all-D2C previous (M4) |
| W5 | Sales > Flipkart, Net revenue change | ▲ 67.2% | ▲ 51.6% | phone `chg(totalExcRev, prevExcRev)` vs desktop `tileDeltas` (M2) |
| W6 | Overview > Logistics (shipments / RTO % / first attempt / NDR) | 2,03,114 / 10.9% / 79.0% / 20.7% | 2,42,374 / 9.1% / 80.9% / 14.6% | phone uses mixed-direction data, desktop `useForwardLogistics` (M9) |
| W7 | P&L > Overall, Return % | 17.3% | 6.1% | phone sums cancel only (₹1.44 Cr); desktop = Expected return % (M17) |
| W8 | Ads > Overall, Orders / Cost per order | 1,32,766 / ₹262 | 1,35,767 / ₹256 | desktop counts the ad channels only (item 36b) (M22) |
| W9 | Ads > Amazon, Cost per order | ₹105 | ₹255 | wrong order count on phone (M22) |
| W10 | Inventory > Sales & allocation, Momentum | −44% | −29% | phone = last day vs first day (M32) |
| W11 | Inventory > Sales & allocation, B2C share | 50.8% (PO 23.4%, B2B 25.8%) | 77% B2C | different grouping (M33) |
| W12 | Logistics > Cost > Overview, Logistics % of value | 9.28% | 6.01% (its own hero says 9.28%) | B2C basis vs all (M27) |
| W13 | Logistics > Cost > B2C, change | ▼ 7.4% vs previous month | ▼ 30.1% "Nov vs Oct" | phone compares a part-invoiced month (M28) |
| W14 | Sales (all channels), "Avg net/day" tile change (D2C) | n/a (no such tile) | ▼ 35.8% when net is ▼ 7.6% | `dailyNet` change divides net by previous **gross** (M14) |

## 3. Desktop change list, phone status, classification

"Phone?" = does phone/tablet already match. Evidence "B#" = row of the baseline table (section 6).

### 3.1 Numbers, definitions, wording

| Desktop change (source) | Phone? | Class | Item |
|---|---|---|---|
| Return % tile on every Sales channel + sub-tab: "Expected return %" (booked "Return %" for Offline and Vendor Central), limit line, change in **points**, "Not available for Blinkit / Instamart / Zepto / International" (item 59) | value yes on most, change no (relative % or none), label "Returns", no limit, Offline shows credit notes % only (B12, B14, B20, B21) | MUST | M1 |
| Headline changes from `tileDeltas` (net, orders, AOV, ASP) with the partial-day rule (item 65, `headlineData.js`) | no: own `chg()` per tab; Overview orders change missing; Amazon / Myntra / CRED / Firstcry show none (config `deltas:false`) (B5, B19) | MUST | M2 |
| Amazon tab: SC gross / VC gross / AOV (SC), SC / VC views from `amazonScope` (item 14i) | tiles yes, numbers differ for SC / VC (B17, B18) | MUST | M3 |
| D2C sub-tabs read their own previous period (`prevBySub`, item 67 / round 4) | no: compares with all-D2C (B15) | MUST | M4 |
| Offline: "Credit notes (ex GST)" tile + "x% of gross", Return % tile = credit notes ÷ gross, on Overall and every sub-tab (items 58, 59, 62) | no: "Credit notes %" only, delta relative (B20, B21) | MUST | M5 |
| D2C location rows (states / cities) on gross (item 14c) | no: net (B16) | MUST | M6 |
| December pace box (projected month, vs previous month at this point, vs previous month total; not on sub-tabs) (items 14a, 14f) | missing everywhere on phone | MUST | M7 |
| Partial current day (IST) excluded from callouts, best / lowest day, "vs average", drawn as "today, partial" (item 65) | phone has no callouts, but the average guide line in `MasterTrendCard` includes today and the last point is not marked | MUST | M8 |
| Overview logistics on forward shipments, matured window (`useForwardLogistics`, `deliveryHealth`) | no (B7, B8) | MUST | M9 |
| Overview Marketing card (ad spend, ROAS, CAC, ad spend % of sales, platform rows) behind `overview:ads` (POLISH_PART_A item 1) | missing on phone (B6) | MUST | M10 |
| "Where gross revenue goes" with the Credit notes line (Overview, Sales Overall, Sales Offline) (item 58) | missing | MUST | M11 |
| Return analysis: "Total return % · booked so far", "Expected 20.2%" next to it, changes in points (items 7, 53, 62) | label "Return %", relative deltas | MUST | M12 |
| International placeholder states ₹ and orders in range | static text | MUST | M13 |
| Flipkart "Delivered %" tile (item 14j) | missing | MUST | M15 |
| EBO Stores column "Booked return %", D2C Sub-channels "Reconciling difference (net basis)" (item 63) | label "Total return %" | MUST | M16 |
| P&L Return % tile / headline sub-line "units · orders · return X.X% · dates" on every channel and Overall (item 59) | phone tile is "Returns ₹ + %" with the ₹ change; Overall shows 6.1% (B24, B26) | MUST | M17 |
| P&L Offline "Credit notes" tile ex GST + Return % tile; step "Credit notes" in Where each rupee goes (item 58) | phone shows ₹10.57 L (incl GST) labelled Returns (B28) | MUST | M18 |
| P&L Overall: Gross margin, CM1, Ad spend, ROAS, CM2 tiles (item 38 now superseded: Overall shows them) | phone says "In progress", shows Gross / Net / Returns / Units only (B27) | MUST | M19 |
| P&L "Room for ads" tile (headroom %, breakeven ROAS) (`roomForAds`) | missing | MUST | M20 |
| P&L step wording "Expected returns" (channel tabs), "Credit notes" (Offline) (item 14h) | phone ladder says "Returns" | MUST | M21 |
| Ads Overall: Orders and Cost / order count ad channels only (item 36b) | no (B31, B32, B37) | MUST | M22 |
| Ads: Breakeven ROAS and Headroom per channel / platform, "Spending at a loss" rule on Overall, D2C tile "BE 3.92x" (items 36b, 55) | missing on Overall (rule absent), absent on tabs (B34, B36) | MUST | M23 |
| Logistics FASR % / RASR % change = change of the rate (item 60) | no: count-based (B49, B50), documented | MUST | M24 |
| Logistics Reverse: "Failed pickup %" replaces RTO %, reverse wording (item 60) | phone Reverse (Filters > Courier direction) shows RTO 0.0% and Z-RTO 0 (B51) | MUST | M25 |
| Delivery row: RTO %, FASR, RASR, Multi-att del, **Total attempted**; Z-RTO tile removed from the row (Round 4) | Total attempted is only in the definition text; Z-RTO tile still on phone (documented) | MUST (tile) / NICE (Z-RTO) | M26, N10 |
| Cost > Overview "Logistics % of value" (B2C basis, freight value pending) | inconsistent (B54) | MUST | M27 |
| Cost: vs previous month is the selected month vs the month before; part-invoiced month rule (`costPartial.js`: hatched bars, left out of callouts and vs-previous) | no (B55) | MUST | M28, M29 |
| Cost: unpriced-invoice note (FTL/PTL) and "sites billed but not matched" note (3PL) | missing | MUST | M30 |
| Courier allocation: new page on weekly files `public/alloc/*.json`, labels of item 51 | phone/tablet keep the old BQ page (`/api/courier-allocation`, rolling window); fails to load on the cached API | MUST | M31 |
| Inventory Sales & allocation Momentum = last 3 vs first 3 days, partial day left out (items 63, 65) | no: last vs first day (B44) | MUST | M32 |
| Sales type split B2C / PO / B2B (units) | phone "Sales mix 77% B2C" (B46) | MUST | M33 |
| "Where orders ship from": shipped from nearest warehouse %, avoidable long hauls, stock-placement gap (item 50) | missing | MUST | M34 |
| Health: Ready-to-ship cover (days) (item 50) | missing (B41) | MUST | M35 |
| Health: Website vs warehouse (live with no / critical stock, "Stock out" with warehouse stock, 3+ D2C units rule, item 66) | missing (B42) | MUST | M36 |
| Customer Overview: Repeat revenue change in points (item 61 family) | relative % (B58) | MUST | M37 |
| Customer Segments: "Revenue, last 12 months" (was "Total lifetime revenue", item 49) | phone label "Lifetime revenue" | MUST | M38 |
| Support tiles: Tickets per day, First response, Avg resolution time, Callers answered, Pending beyond SLA (items 54, 61) | "Interactions", "Chat agent FRT"; Avg resolution time, Pending beyond SLA and Callers answered not tiles (B64) | MUST | M39 |
| Win-back wording: "Win-back pool (hibernating + cannot lose)" (Overview) vs "Win-back customers" (Segments) (item 63) | phone already uses both | match | none |
| Credit-note wording ex GST (tile) / incl. GST (card) (item 62) | phone shows only one (see M5, M11) | MUST | M5, M11 |
| Customer sub-tab names "Acquisition, Retention, Purchase behaviour, Segments & RFM, Spend & discounts" (item 49) | phone "Behaviour", "Segments", "Discounts" | NICE | N12 |
| Section-level Overview access (`overview:ads`, `overview:customers`, `overview:inventory`) (POLISH_PART_A 1) | phone honours the same `sec.*` flags (verified by `sectionAccess.test.js`); Marketing card does not exist (M10) | match | none |
| Support / Agent Activity open on the month to date (1st to yesterday) (item 65) | phone header shows 1-11 Dec on 12 Dec: yes | match | none |
| Mobility "N products not on the Mobility list" note (guard) | not on phone | NICE | N15 |
| Previous-period label ("vs 20 - 30 Nov"), "was ₹X" lines, ₹59,998 not "₹60.00 K", Units / order 8.02 not 8 | no | NICE | N3 |
| Sales "Top movers" (products / categories / SKUs by ₹ change) (item 14b) | missing | NICE | N4 |
| Overview "Needs attention" list (rule-built) | phone has the bell alerts only | NICE | N5 |
| Region / tier note "x% of gross has no location" (item 14c) | verify | NICE | N16 |
| P&L "S&D > X%" pill (item 56) and weighted group rows in the Product cost SKU explorer (item 57) | phone has SnD % sort chip only; weighted rows not verified (needs the Product cost mock API) | NICE | N8 |
| Ads CRED tab: empty state, monthly chart | phone CRED uses the old desktop layout squeezed (axis "12-02", "₹55.73 K") | NICE | N7 |
| Ads Net revenue / Net ROAS columns (E2, laptop Products table only) | not on phone (documented "laptop only") | SKIP | S-a |
| Logistics courier table: all-dash columns hidden, one colour rule (RTO red above Total), Reverse total shows "—" (Part B item 3) | phone rows use their own text | NICE | N10 |
| Inventory Inward: Main vendor, Units / GRN, last-GRN age, vendor Status (item 50) | phone shows avg units / GRN only | NICE | N11 |
| OOS table headers "Days out / Daily sale / Loss so far", "Loss until restock" (item 50) | verify | NICE | N13 |
| "Allocation %" Health vs Sales & allocation use different windows (item 62) | wording only | SKIP | S-b |

### 3.2 Chart rules and tables

| Desktop change | Phone? | Class | Item |
|---|---|---|---|
| One green series ramp `SERIES` (#1f5a3d, #2f7a55, #5e9a78, #8fb8a0, #c4dccd, slate after 5), single bars `BAR_ONE` #2f7a55, lines #1f5a3d (`src/shell/seriesPalette.js`) | phone line is #1f5a3d (ok); stacked ramps use a different green/grey ramp (`StackedBucketRow` SHADES #1f5a3d, #5f8f75, #9cc4ad, #d5dbd7, #eeebe4; `PerfMobile` buckets), `InventoryCostMobile` uses blue (#2f6fb3, #e8f0fa) | NICE | N1 |
| Hide a change column that is all dashes (POLISH_PART_A item 8) | phone sort chips "vs Prev" can be all "—" | NICE | N2 |
| Partial day drawn faded / "today, partial" (item 65) | no | MUST | M8 |
| Part-invoiced month hatched (Cost charts) | no | MUST | M29 |
| RTO % own red axis on the Performance chart | phone draws one metric at a time (tile switches the chart) | SKIP | S-c |
| Top-10 tables with View all modal, Export buttons, CSV, drawers, sticky columns, tooltips, hover, "click a tile to chart it" | phone uses ranked lists, full-screen lists, sheets (tile tap switches the chart already) | SKIP | S-d |
| Desktop-only text panels: "What stands out", best / lowest day callouts | phone has Watchlist cards; no callout text to fix | SKIP | S-e |
| Header status pill (estimated days, "Data till"), Filters drawer, sidebar | phone has its own header, banners and filter sheets | SKIP | S-f |
| Category Revenue Matrix, Channels table, Courier-wise table, heat tables, Ads campaigns table | phone ranked rows / sheets | SKIP | S-g |
| Feedback inbox filter drawer | phone keeps inline dropdowns (POLISH_PART_A item 7, documented) | SKIP | S-h |

Pages with no desktop numbers changed (Documents, NavAI, Profile, COGS ledger, Logistics ledger, Purchase ledger, Packaging BOM): out of scope.

## 4. Items: what to change, where, source of truth, size

Group label per item. **Desktop source of truth** is read, never copied: import the same pure function.

### G1 - Sales + Overview

Files G1 may edit: `src/sales/SalesMobileView.jsx`, `src/sales/mobileChannelConfig.js`, `src/sales/salesMobileData.js`, `src/sales/ReturnAnalysisMobile.jsx`, `src/sales/returnAnalysisData.js` (phone part), `src/overview/BusinessStateMobile.jsx`, `ChannelScorecardMobile.jsx`, `LogisticsOpsMobile.jsx`, `TopStatesMobile.jsx`; new `src/sales/salesParityMobile.js` (one adapter that turns `channelView.js` results into the phone `metrics` object, so each tab's mobile branch shrinks to a call). In `src/App.jsx` only: `OverviewPage` (lines ~5885-6345, the `ovMobile` branch and `trendMetrics`) and the `if (salesMobile)` branch of `AllTab, ShopifyTab, EBOTab, AmazonTab, FlipkartTab, BlinkitTab, InstaTab, ZeptoTab, CredTab, FirstcryTab, MyntraTab, OfflineTab, ChannelTab` (lines ~8611-16010).

| ID | Item | Phone files / functions | Desktop source of truth | Size |
|---|---|---|---|---|
| M1 | Return % tile everywhere: value, label, limit, change in points (`DeltaBadge pts`, `deltaPts` on the metric), "Not available for X" | `mobileChannelConfig.js` (`returnPct` tile keys), `mMetrics.returnPct` of each tab; `SalesMobileView` tiles | `channelView.js`: `viewReturnPct`, `channelReturn`, `returnLimit`; `config/metricTargets.js` `returnPctByChannel`, `channelReturnStatus`; delta from `headlineModel().deltas.returnPct` (`headlineData.js`) | M |
| M2 | Net / AOV / ASP / Orders changes from `tileDeltas`; Orders tile with change on every channel; show changes on Amazon, Myntra, CRED, Firstcry (`deltas:true`, "—" where the desktop hides) | each tab's `mMetrics`, `mobileChannelConfig.js` (`deltas`, tiles), Overview `trendMetrics` | `headlineData.js` `headlineModel`; `overview/desktop/salesTrendData.js` `tileDeltas`, `completeDays`, `dailyRows` | M |
| M3 | Amazon Overall / SC / VC numbers and changes | `AmazonTab` mobile branch, `mobileChannelConfig['amazon:*']` | `channelView.js` `amazonScope`, `channelView(data,'amazon',..)`, `vcAccountReturnPct`, `chSummary` scopes; tiles `SC gross`, `VC gross`, `AOV (SC)` as `ChannelTabV2.jsx` `kpis` | M |
| M4 | D2C MyFrido / Mobility: own previous period, "—" when absent | `ShopifyTab` mobile branch (`isD2CSubChFiltered`) | `channelView.js` `d2cSubTotals`, `d2cSubPrevSummary`, `channelView(..., {d2cSub})` (`pSub`, `noPrev`) | S |
| M5 | Offline: Credit notes (ex GST) tile + "x% of gross" + change (lower is better); Return % tile (credit notes ÷ gross); wording "(ex GST)" on the tile, "(incl. GST)" on card rows; on Overall and each sub-tab | `OfflineTab` mobile branch; config `offline` tiles | `channelView.js` `offlineCredit`, `offlineBreakdown`; `offlineNet.js` | S |
| M6 | D2C (and check EBO / Amazon / others) state and city revenue on gross | `ShopifyTab` mobile branch `geoRows(stateRows,...)` | `channelView.js` `geoOf`, `geoSub`; `overallV2Data.js` `stateTileValues`, `cityItems` | S |
| M7 | December pace card (not on sub-tabs, `noPace`) | `SalesMobileView` new `PaceCard` under the master card; Overview mobile branch | `overview/desktop/paceData.js` `paceApplies`, `monthPace`, `prevMonthOf`; `HeadlineCard.jsx` pace box wording | M |
| M9 | Overview Logistics: forward-only, matured window | `OverviewPage` `logM`, `LogisticsOpsMobile.jsx` props | `overview/desktop/useForwardLogistics.js`, `logisticsData.js` `deliveryHealth`, `pageNdr` | M |
| M10 | Overview Marketing card (+ Customers LTV : CAC, orders / customer) | new `src/overview/MarketingMobile.jsx`; `OverviewPage` `sec.ads` | `overview/desktop/marketingData.js` `marketingData`, `customersData`; access `overview/sectionAccess.js` | M |
| M11 | "Where gross revenue goes" card with Credit notes line (Overview, Sales Overall, Offline) | new `src/responsive/GrossFlowCard.jsx` is shared, so put it in `src/sales/GrossFlowMobile.jsx` | `overview/desktop/paceData.js` `grossBreakdown`, `breakdownParts`, `shareChanges`; `channelView.js` `offlineBreakdown` | M |
| M12 | Return analysis: tile "Total return % · booked so far", "Expected x%", changes in points | `ReturnAnalysisMobile.jsx`, `returnAnalysisData.js` | `desktop/ReturnAnalysisV2.jsx`, `returnAnalysisAgg.js`, `channelView.js` `d2cExpectedReturn` | M |
| M13 | International placeholder: ₹ and orders in the range, "not part of the D2C total" | `mobileChannelConfig.international`, `ChannelTab` | `desktop/ChannelTabV2.jsx` placeholder text (item 14) | XS |
| M14 | Remove / fix "Avg net/day" change (net ÷ days vs previous gross ÷ days) | `mMetrics.dailyNet` in every tab | no desktop tile: compare net with previous net (`prevNet`) or drop the tile | XS |
| M15 | Flipkart "Delivered %" tile | `FlipkartTab` mobile branch, config `flipkart` | `channelView.js` `extrasOf`, `ChannelTabV2.jsx` kpis | XS |
| M16 | EBO Stores column "Booked return %"; D2C Sub-channels reconciling row wording | `SalesMobileView.jsx` `StoresCard` sorts; D2C footer | `channelView.js` `entityRows` (`returnLabel`, `returnTip`), `d2cSubPrevSummary` | XS |
| N3 | Previous-range label, "was ₹X", ₹59,998 format, Units / order decimals | `MasterTrendCard` sub-line props from each tab | `HeadlineCard.jsx` | S |
| N4 | Top movers card | new card in `SalesMobileView` (Overall only) | `overallV2Data.js` `moverItems`, `topMovers` | M |
| N5 | Overview "Needs attention" | new card | `overview/desktop/attentionRules.js`, `attentionText.js` | M |
| N15 | Mobility "not on the Mobility list" note | `ShopifyTab` mobile branch note | `pnl/mobilityNotListed`, `MOBILITY_WHITELIST_GUARD.md` | XS |
| N16 | "x% of gross has no location" note | `RegionTierCard` note | `channelView.js` `geoOf` | XS |

### G2 - P&L + Ads

Files G2 may edit: `src/pnl/PnLMobileView.jsx`, `src/pnl/PnLChannelTab.jsx` (the `mobileExtras` and `<PnLMobileView ...>` props, line ~493), `src/pnl/PnLPage.jsx` (phone Overall), `src/pnl/kpiSummary.js`, `src/pnl/pcPhone*.jsx` (N8), `src/responsive/useMarginRules.js`, `src/responsive/WatchlistCard.jsx`, `src/responsive/BiggestFixes.jsx`, `src/ads/AdsMobileView.jsx`, `src/ads/adsData.js`; in `src/App.jsx` only the `adsMobileLayout` branch of `AdsTab` (~12480-12615).

| ID | Item | Phone files / functions | Desktop source of truth | Size |
|---|---|---|---|---|
| M17 | P&L Return % tile value / label / points change; Overall value = Expected return % (17.3%); headline sub-line "units · orders · return X.X% · dates" | `PnLMobileView.jsx` `all.returns`, `tileKeys`; Overall `returnRev` in `PnLChannelTab.jsx`; hero sub text | `pnl/desktop/PnLChannelTabV2.jsx` lines ~53-60 (`returns` tile), `pnlV2Data.js` `pctChange`, `bridgeSteps` | M |
| M18 | Offline Credit notes tile (ex GST) + Return % tile; "Credit notes" ladder step | `PnLMobileView` tiles for `tab==='offline'`; `creditNote` prop from `PnLChannelTab` | `PnLChannelTabV2.jsx` `creditNote` tile (line ~60), `channelView.js` `offlineCredit` | S |
| M19 | Overall tiles GM, CM1, Ad spend, ROAS, CM2 | `PnLMobileView.tileKeys` (`inProgress` for Overall), `PnLPage.jsx` Overall model | `pnl/desktop/PnLOverallV2.jsx` model, `pnlV2Data.js` `overallRoom`, `comparisonTotals` | L |
| M20 | Room for ads tile | `PnLMobileView` new tile | `pnlV2Data.js` `roomForAds`, `overallRoom` | S |
| M21 | "Expected returns" / "Credit notes" step wording | `PnLMobileView` margin ladder card | `PnLChannelTabV2.jsx` / `pnlV2Data.js` `bridgeSteps` labels | XS |
| M22 | Ads Overall Orders and Cost / order = ad channels only; Amazon (and other channel) cost / order from `channelOrders` | `AdsTab` mobile branch (`currentOrders`, `costPerOrder`, `orders` tile) | `ads/desktop/adsV2Data.js` `channelOrders`, `channelTableRows` | S |
| M23 | Breakeven ROAS + headroom on Platform overview and the D2C / channel tile sub-line; "Spending at a loss" rule on Overall | `AdsMobileView` `overview` rows, `watch` for Overall; `adsBeRoas` for Overall in `AdsTab` | `adsV2Data.js` `breakevenOf`, `beStatus`, `channelTableRows`; commit "live ranges read the P&L detail group for Overall breakeven" | M |
| N7 | Ads CRED phone layout (own cards, no squeezed desktop chart) | `AdsMobileView` + `AdsTab` (`selPlatform !== 'CRED'` guard) | desktop CRED empty-state text (`ads_CRED`) | M |
| N8 | P&L "S&D > X%" pill; Product cost weighted group rows (verify first with the mock API) | `PnLMobileView` chips; `pcPhoneSku.jsx` | `pnl/desktop/sndPill.js`; `pcDesk.jsx` group rows (item 57) | M |
| N9 | Ads: category / sub-category filter chips (A3) in the phone filter sheet - verify | `AdsMobileView` | `ads/desktop/AdsDesktopV2.jsx` | S |

### G3 - Logistics + Courier allocation

Files G3 may edit: `src/logistics/mobile/*` (`PerfMobile.jsx`, `perfMobileData.js`, `Cost*Mobile.jsx`, `costMobileData.js`), new `src/allocation/CourierAllocMobile.jsx`, `src/CourierAllocationPage.jsx`, `src/LogisticsCostPage.jsx` and `src/logistics/costV2/*` (read; additive exports only), in `src/App.jsx` only the `LogisticsPage` mobile branches (`logMobile`, ~511-3500).

| ID | Item | Phone files / functions | Desktop source of truth | Size |
|---|---|---|---|---|
| M24 | FASR / RASR change = relative change of the rate | `PerfMobile.jsx` metrics `fasr`, `rasr` (`delta`) via `kpiDelta`; add `rateDelta(k,pk,num,den)` to `perfMobileData.js` | `perfV2/PerfHeadV2.jsx` `chgOf(rt(...))` lines 69-72 | XS |
| M25 | Reverse: "Failed pickup %" tile (cancelled ÷ reverse shipments, rise is red), reverse wording in definitions; FASR / RASR reverse changes follow M24 | `PerfMobile.jsx` `rto` tile when `lFilters.shipmentType==='reverse'` | `PerfHeadV2.jsx` lines 69-72 (`rev`) | S |
| M26 | "Total attempted" tile (95.0K, change of the count) | `PerfMobile.jsx` metrics | `PerfHeadV2.jsx` | XS |
| M27 | Cost Overview "% of value": one basis (B2C, freight value pending) | `CostOverviewMobile.jsx` | `LogisticsCostPage.jsx` / `costV2/CostV2Bits.jsx` headline | S |
| M28 | Cost deltas = selected month vs previous month; correct subtitle "Oct vs Sep"; same on FTL/PTL and 3PL | `CostB2CMobile.jsx`, `CostFtlMobile.jsx`, `Cost3plMobile.jsx`, `costMobileData.js` | `costV2/CostHeaderBits.jsx`, headline in `LogisticsCostPage.jsx` | S |
| M29 | Part-invoiced months: hatched bars, excluded from vs-previous and callouts | Cost mobile charts | `costV2/costPartial.js` (+ test), `costHatch.js` | M |
| M30 | Unpriced invoices / unmatched sites notes (and hide vs-previous while present) | `CostFtlMobile.jsx`, `Cost3plMobile.jsx` | `costV2/CostV2Bits.jsx` note, `VehicleBits.jsx` | S |
| M31 | Courier allocation on phone from `public/alloc/*.json`: Overview, Rule proposals, Pincodes, Standards & cost, new labels (item 51). Recommended first cut: Overview + Rule proposals; rest "waiting for OK" if time runs out | new `CourierAllocMobile.jsx`; `App.jsx` route (`CourierAllocationPage` now used < 1024) | `allocation/CourierAllocDesktop.jsx`, `allocData.js`, `allocInsightRules.js` | L |
| N10 | Courier table: hide all-dash columns, one colour rule (RTO red above Total), tile sub-lines "x of y shipments", Z-RTO tile after the five Delivery tiles | `PerfMobile.jsx`, `perfMobileData.js` | `perfV2/CourierTableStyle.jsx` `markRto`, `PerfHeadV2.jsx` | S |

### G4 - Inventory + Customer + Support + Agent Activity + shared chart colours / partial day

Files G4 may edit: `src/inventory/mobile/*`, `src/inventory/history/HistoryMobile.jsx`, `src/customer/CustomerMobileView.jsx`, `CustomerSupportMobile.jsx`, `src/customer/customerDefs.js` (labels), `src/AgentActivityPage.jsx`, **all shared phone kit** `src/responsive/*.jsx` / `*.js` (owner: G4), `src/utils.js` `C.m` palette. Others import from the kit but send kit changes to G4 (additive props only, see 5).

| ID | Item | Phone files / functions | Desktop source of truth | Size |
|---|---|---|---|---|
| M8 | Partial day: average guide line without today, last point drawn faded + "today, partial" in the scrub label, never a "best / worst day" claim | `responsive/MasterTrendCard.jsx` (`avg`, `ScrubChart`), `StackedDailyBars.jsx`; callers pass nothing new (uses the range end vs IST today) | `shell/partialDay.js` `partialIndex`, `withoutPartial`, `rangeIncludesToday`, `istTodayStr` | M |
| M32 | Momentum = last 3 vs first 3 days (2-5 day ranges use half), partial day left out; def text | `inventory/mobile/SalesAllocMobile.jsx` line ~38, `saMobileData.js` | `inventory/desktop/sales/salesInsights.js` `momentum3` | XS |
| M33 | Sales type B2C / PO / B2B (units %) | `SalesAllocMobile.jsx` "Sales mix" tile, `saMobileData.js` | `inventory/desktop/sales/SalesDesktopV2.jsx` sales-type tile (`fd`) | S |
| M34 | Where orders ship from (3 tiles + local/far/no-stock split) | new card in `SalesAllocMobile.jsx` | `salesInsights.js` `flowChips`, `buildSalesStands`; `SalesDesktopV2.jsx` "Where orders ship from" | M |
| M35 | Ready-to-ship cover tile | `InventoryHealthMobile.jsx` | `inventory/desktop/health/HealthDesktopV2.jsx` line ~400 | S |
| M36 | Website vs warehouse card (both lists, `d2cUnits365 >= 3` rule, "card lists every row" fallback) | new `inventory/mobile/WebsiteVsWarehouse.jsx` | `health/healthInsights.js` `stockOutRows`, `STOCKOUT_MIN_D2C_UNITS`; `HealthDesktopV2.jsx` lines 275-350 | M |
| M37 | Repeat revenue change in points | `CustomerMobileView.jsx` | `customer/intel` Overview tile (`IntelTabsA.jsx`) | XS |
| M38 | "Revenue, last 12 months" label (phone "Lifetime revenue"), check `customerRules.js` wording | `CustomerMobileView.jsx` Segments, `customerDefs.js` | `intel/IntelTabsB.jsx` Segments | XS |
| M39 | Support tiles: Tickets per day, First response, Avg resolution time (hours, resolved count in the info), Callers answered (unique callers), Pending beyond SLA | `CustomerSupportMobile.jsx` master metrics | `customer/support/SupportHeadV2.jsx`, `supportModel.js` | S |
| N1 | Chart colours: use `SERIES` ramp for stacked bars / buckets, `BAR_ONE` for single bars; no blue; red / amber only for status | `responsive/StackedBucketRow.jsx` SHADES, `StackedDailyBars` series colours (callers in App), `logistics/mobile/PerfMobile.jsx` ramp, `inventory/mobile/InventoryCostMobile.jsx`, `OosLossMobile.jsx` | `shell/seriesPalette.js` | S |
| N2 | Hide sort chip / column that is all "—" | `responsive/MobileRankedList.jsx`, `FullScreenList.jsx`, `rankSort.js` | `sales/desktop/EntityTable.jsx` (hide rule) | S |
| N11 | Inward: Main vendor, Units / GRN, last-GRN age, vendor Status | `inventory/mobile` Inward (via `InwardPage`) | `inventory/desktop/inward/*`, `inwardUtils.js` | S |
| N12 | Customer tab names as desktop | `CustomerMobileView.jsx` tab chips | `customer/frame/CustomerFrameV2.jsx` | XS |
| N13 | OOS wording / Loss until restock | `OosLossMobile.jsx` | `inventory/desktop/oos/oosInsights.js` | XS |

## 5. File sets, collisions, order of work

| Group | Owns | Reads only |
|---|---|---|
| G1 | `src/sales/*Mobile*`, `src/sales/mobileChannelConfig.js`, `salesMobileData.js`, `ReturnAnalysisMobile.jsx`, `src/overview/*Mobile.jsx`, new `salesParityMobile.js`, `MarketingMobile.jsx`, `GrossFlowMobile.jsx`; `App.jsx`: OverviewPage + Sales channel tabs | `src/sales/desktop/*`, `src/overview/desktop/*`, `config/metricTargets.js`, `offlineNet.js` |
| G2 | `src/pnl/PnLMobileView.jsx`, `PnLChannelTab.jsx`, `PnLPage.jsx`, `kpiSummary.js`, `pcPhone*.jsx`, `src/ads/AdsMobileView.jsx`, `adsData.js`, `responsive/useMarginRules.js`, `WatchlistCard.jsx`, `BiggestFixes.jsx`; `App.jsx`: AdsTab mobile branch | `src/pnl/desktop/*`, `src/ads/desktop/*` |
| G3 | `src/logistics/mobile/*`, `src/allocation/CourierAllocMobile.jsx` (new), `src/CourierAllocationPage.jsx`; `App.jsx`: LogisticsPage mobile branches | `src/logistics/perfV2/*`, `costV2/*`, `src/allocation/*Desktop*` |
| G4 | `src/inventory/mobile/*`, `inventory/history/HistoryMobile.jsx`, `src/customer/*Mobile*.jsx`, `AgentActivityPage.jsx`, **`src/responsive/*`**, `src/utils.js` `C.m` | `src/inventory/desktop/*`, `src/customer/{intel,support,frame}/*`, `shell/partialDay.js`, `shell/seriesPalette.js` |

**Shared files (collision risks)**

1. `src/App.jsx` (22,600 lines) is touched by all four groups. Work in disjoint functions (ranges above), keep each edit to the call site (`<X ... />` props or the `mMetrics` object) and put logic in the new group modules. Do not reformat or move code. Merge the four groups with normal merges; conflicts, if any, are in different hunks.
2. `src/responsive/*` (MasterTrendCard, DeltaBadge, MobileRankedList, WatchlistCard, StackedBucketRow...) are used by every page. G4 owns them. G1-G3 may rely on **existing** props (`deltaPts`, `pts`, `deltasHidden`, `deltaLoading`, `lowerIsBetter`, `valueColor`, `sub`, `def`) and must not edit these files; if a new prop is needed, ask G4 (G4 lands M8, N1, N2 first, additive props only, in one early commit). Exception: `WatchlistCard.jsx` and `useMarginRules.js` belong to G2.
3. `src/utils.js`, `src/shell/seriesPalette.js`, `src/config/metricTargets.js`, `src/index.css`: read-only for everyone except G4 (`utils.js` palette); no desktop CSS may change.
4. Desktop code is read only. Never edit `src/*/desktop/*`, `perfV2`, `costV2`, `src/shell/*` except adding an `export` to a pure function if it is private; add that as its own commit with a unit test and check desktop pixel output is unchanged.
5. Order: G4 shared kit (M8, N1, N2) first; G1-G3 in parallel; Visual QA and baseline re-run last.

**Rules for every builder**

- Use the desktop pure function (listed) and show what it returns; do not re-derive. Add a vitest per adapter (phone value equals desktop value for the same fixture).
- Phone-sized components only (cards, tiles, ranked rows, sheets), no squeezed desktop layout.
- Quality gate: a screenshot at 390, 360, 768 and 1366 of every changed screen, loading and loaded; fix overlap / cut-off text, uneven card heights, wrapped titles, horizontal scroll, empty gaps, off-theme colours or fonts. Cannot be made clean: revert that item and list it under waiting for OK.
- Phone / tablet only: 1366 must stay pixel-identical (run `.laptop/capture.mjs` before / after for the pages touched).
- Run `node .parity/check.mjs --only <letters>` for the pages touched and paste the "After" column.

## 6. Spot check of 20+ numbers (phone vs desktop)

Script: `.parity/check.mjs` (committed, the single script for all sections: `--port`, `--only`, `--match`, `--out`, `--json`; reads only, no BigQuery / Supabase call). Needs the app with `VITE_FEEDBACK_LOCAL=1 VITE_API_URL=http://127.0.0.1:3020 VITE_SUPABASE_URL=http://127.0.0.1:1 VITE_SUPABASE_ANON_KEY=x` and the cached API on 3020:

```
node .parity/check.mjs --port 5430 --workers 4 --out docs/responsive/parity_baseline/after.md --json docs/responsive/parity_baseline/after.json
node .parity/check.mjs --only S            # one group: O Overview, S Sales, P P&L, A Ads, I Inventory, L Logistics, C Customer, U Support
node .parity/check.mjs --match "Seller Central|Stockist"
```

Reading rules (same date range 1-11 Dec vs 20-30 Nov, same filters = none, admin, fake clock 12 Dec 10:00 IST):

| Section | Desktop reading (1366) | Phone reading (390, touch) | API field behind it |
|---|---|---|---|
| Overview | tile / table text on `overview` | hero tile, scorecard row, Logistics card | `sales-data.json` / `/api/bq` `chMap`, `useForwardLogistics` (`/logistics-data-forward.json`) |
| Sales | headline tile by label (`NET REVENUE`, `EXPECTED RETURN %`...); sub-tab by clicking the pill or the route `/sales/amazon/seller_central`; state row `Maharashtra` | `MasterTrendCard` tile by label (`NET REV`, `RETURNS`); sub-tab chip; tap on the state row (sheet) | `chMap`, `prevChMap`, `offline.totalsBySub`, `amzSC/amzVC`, `shopify.prevBySub`, `stateMap` |
| P&L | tile by label on `/pnl/<channel>`, sub-tab pill | tile by label; product row tap | `pnl-data.json` kpis, `kpiSummary` |
| Ads | tile by label on `/ads`, `/ads/D2C`; rule row | tile; tap rule (full-screen list count) | `ads-data.json`, `channelOrders` |
| Inventory | tile by label; warehouse card `PNQ` | tile; tap `PNQ` (sheet) | `inv-data.json`, `sales-alloc-data.json` |
| Logistics | tile by label on Performance; courier row; Reverse = Reverse pill (desktop) / Filters > Courier direction > Reverse (phone) | tile; courier row text; filter sheet | `/logistics-data-forward.json`, `/api/logistics` `kpis`, `byCourier` |
| Customer | tile by label; Segments & RFM tab; segment row | tile; Segments chip; segment sheet | `customer-data.json` |
| Support | tile by label on `/customer-support` | tile (hero / small tiles); Calls section | `/api/customer` support payload |

Not in the table because the cached environment cannot serve them: **Agent Activity** (`/api/agent-activity`: both layouts show "Couldn't load this card") and **Product cost** (`/api/product-cost` needs Supabase; the mock server is synthetic). Both are covered by code review in the checklist.

### Baseline (before any fix, current code)

70 numbers (67 by script, 3 Reverse rows read by hand with `.parity/probe3.mjs`). 33 match, 27 mismatch, 10 not shown on phone. Every section has at least one sub-tab row and one drill-down row (marked in the Page column; Support's drill-down is the Pending sub-tab section, there is no numeric sheet).

| # | Page | Metric | Desktop | Phone | Result (before) | After |
|---|---|---|---|---|---|---|
| 1 | Overview | Gross revenue | ₹23.56 Cr | ₹23.56 Cr | match | ₹23.56 Cr (match) |
| 2 | Overview | Net revenue | ₹17.42 Cr | ₹17.42 Cr | match | ₹17.42 Cr (match) |
| 3 | Overview | Return % (value) | 17.3% | 17.3% | match | 17.3% (match) |
| 4 | Overview | Return % (change) | ▼ 2.1 pt | ▼10.8% | MISMATCH | ▼2.1 pts (match) |
| 5 | Overview | Orders (change) | ▼ 2.1% | — | MISMATCH | ▼2.1% (match) |
| 6 | Overview > Marketing card | Ad spend | ₹3.48 Cr | (not shown) | not shown on phone | ₹3.48 Cr (match) |
| 7 | Overview > Logistics | Forward shipments (Delivery health) | 2,03,114 | 2,42,374 | MISMATCH | 2,03,114 (match) |
| 8 | Overview > Logistics | RTO % (Delivery health) | 10.9% | 9.1% | MISMATCH | 10.9% (match) |
| 9 | Overview > Top states (drill-down: Maharashtra) | Maharashtra revenue | ₹5.32 Cr | ₹5.32 Cr | match | ₹5.32 Cr (match) |
| 10 | Sales > Overall | Gross revenue | ₹23.56 Cr | ₹23.56 Cr | match | ₹23.56 Cr (match) |
| 11 | Sales > Overall | Return % (value) | 17.3% | 17.3% | match | 17.3% (match) |
| 12 | Sales > Overall | Return % (change) | ▼ 2.1 pt | — | MISMATCH | ▼2.1 pts (match) |
| 13 | Sales > D2C | Net revenue (change) | ▼ 7.6% | ▼7.6% | match | ▼7.6% (match) |
| 14 | Sales > D2C | Return % (change) | ▼ 1.3 pt | ▲33.1% | MISMATCH | ▼1.3 pts (match) |
| 15 | Sales > D2C > Mobility (sub-tab) | Gross revenue (change) | ▲ 50.2% | ▼94.1% | MISMATCH | ▲50.2% (match) |
| 16 | Sales > D2C (drill-down: state Maharashtra) | Maharashtra revenue | ₹2.95 Cr | ₹2.10 Cr | MISMATCH | ₹2.95 Cr (match) |
| 17 | Sales > Amazon > Seller Central (sub-tab) | Net revenue | ₹1.90 Cr | ₹1.69 Cr | MISMATCH | ₹1.90 Cr (match) |
| 18 | Sales > Amazon > Vendor Central (sub-tab) | Return % | 20.6% | 24.9% | MISMATCH | 20.6% (match) |
| 19 | Sales > Flipkart | Net revenue (change) | ▲ 67.2% | ▲51.6% | MISMATCH | ▲67.2% (match) |
| 20 | Sales > Offline > Stockist (sub-tab) | Credit notes ex GST (tile) | ₹8.36 L | 68.6% | MISMATCH | ₹8.36 L (match) |
| 21 | Sales > Offline > Stockist (sub-tab) | Return % (tile) | 68.6% | (not shown) | not shown on phone | 68.6% (match) |
| 22 | Sales > Blinkit | Orders (change) | ▲ 17.1% | ▲17.1% | match | ▲17.1% (match) |
| 23 | P&L > D2C | Net revenue | ₹8.74 Cr | ₹8.74 Cr | match | ₹8.74 Cr (match) |
| 24 | P&L > D2C | Return % (change, points) | ▼ 1.3 pt | ▼15.1% | MISMATCH | ▼1.3 pts (match) |
| 25 | P&L > D2C | CM1 (rupees) | ₹2.85 Cr | ₹2.85 Cr32.6% | match | ₹2.85 Cr (match) |
| 26 | P&L > Overall | Return % (value) | 17.3% | 6.1% | MISMATCH | 17.3% (match) |
| 27 | P&L > Overall | CM1 shown at all | 30.9% | (not shown) | not shown on phone | 30.9% (match) |
| 28 | P&L > Offline | Credit notes (ex GST, rupees) | ₹9.12 L | (not shown) | not shown on phone | ₹9.12 L (match) |
| 29 | P&L > Amazon > Vendor Central (sub-tab) | Gross revenue | ₹3.54 Cr | ₹3.54 Cr | match | ₹3.54 Cr (match) |
| 30 | P&L > D2C (drill-down: product row) | Cloud Comfort Arch Support Slippers revenue | ₹73.01 L | ₹73.01 L | match | ₹73.01 L (match) |
| 31 | Ads > Overall | Orders | 1,32,766 | 1,35,767 | MISMATCH | 1,32,766 (match) |
| 32 | Ads > Overall | Cost / order | ₹262 | ₹256 | MISMATCH | ₹262 (match) |
| 33 | Ads > Overall | ROAS | 5.20x | 5.20x | match | 5.20x (match) |
| 34 | Ads > Overall | Watchlist: Spending at a loss (products) | 20 | (not shown) | not shown on phone | 20 (match) |
| 35 | Ads > D2C (channel tab) | Ad spend | ₹2.87 Cr | ₹2.87 Cr | match | ₹2.87 Cr (match) |
| 36 | Ads > D2C (channel tab) | Breakeven ROAS | 3.92 | (not shown) | not shown on phone | 3.92 (match) |
| 37 | Ads > Amazon (channel tab) | Cost / order | ₹105 | ₹255 | MISMATCH | ₹105 (match) |
| 38 | Ads > D2C (drill-down: watchlist rule) | Spending at a loss (products) | 27 | 27 | match | 27 (match) |
| 39 | Inventory > Health | Total inventory (units) | 10,25,699 | 10.26L | match | 10.26L (match) |
| 40 | Inventory > Health | Days of inventory | 57 | 57 | match | 57 (match) |
| 41 | Inventory > Health | Ready-to-ship cover (days) | 12 | (not shown) | not shown on phone | 12 (match) |
| 42 | Inventory > Health | Website vs warehouse: live with no / critical stock (SKUs) | 51 | (not shown) | not shown on phone | 51 (match) |
| 43 | Inventory > Health (drill-down: PNQ warehouse) | PNQ allocation % | 121% | 121% | match | 121% (match) |
| 44 | Inventory > Sales & allocation | Momentum | −44% | -29% | MISMATCH | −44% (match) |
| 45 | Inventory > Sales & allocation | Fill rate | 38% | 38% | match | 38% (match) |
| 46 | Inventory > Sales & allocation | B2C share of units | 50.8% | 77 | MISMATCH | 50.8% (match) |
| 47 | Inventory > Sales & allocation (drill-down: PNQ row) | PNQ shipped units | 73,381 | 73,381 | match | 73,381 (match) |
| 48 | Logistics > Performance (Forward) | RTO % | 6.3% | 6.3% | match | 6.3% (match) |
| 49 | Logistics > Performance (Forward) | FASR % (change of the rate) | ▲ 6.1% | ▲13.0% | MISMATCH | ▲6.1% (match) |
| 50 | Logistics > Performance (Forward) | RASR % (change of the rate) | ▲ 4.7% | ▲11.5% | MISMATCH | ▲4.7% (match) |
| 51 | Logistics > Performance > Reverse (sub-tab) | Failed pickup % | 22.6% | (not shown) | not shown on phone | 22.6% (match) |
| 52 | Logistics > Performance (drill-down: courier Bluedart) | Bluedart RTO % | 7.0% | 6.96 | match | 6.96 (match) |
| 53 | Logistics > Cost > Overview | Total logistics cost | ₹4.10 Cr | ₹4.10 Cr | match | ₹4.10 Cr (match) |
| 54 | Logistics > Cost > Overview | Logistics % of value | 9.28% | 6.01% | MISMATCH | 9.28% (match) |
| 55 | Logistics > Cost > B2C (sub-tab) | B2C cost (change vs previous month) | ▼ 7.4% | ▼30.1% | MISMATCH | ▼7.4% (match) |
| 56 | Logistics > Cost > B2C (drill-down: Bluedart) | Bluedart cost | ₹1.51 Cr | ₹1.51 Cr | match | ₹1.51 Cr (match) |
| 57 | Customer > Overview | Customers | 69,943 | 69,943 | match | 69,943 (match) |
| 58 | Customer > Overview | Repeat revenue % (change, points) | ▼ 1.5 pts | ▼3.9% | MISMATCH | ▼1.5 pts (match) |
| 59 | Customer > Overview | CAC | ₹613 | ₹613 | match | ₹613 (match) |
| 60 | Customer > Segments & RFM (sub-tab) | Revenue, last 12 months (value) | ₹341.10 Cr | ₹341.10 Cr | match | ₹341.10 Cr (match) |
| 61 | Customer > Segments & RFM (sub-tab) | Win-back customers | 10.94 L | 10,94,094 | match | 10,94,094 (match) |
| 62 | Customer > Segments & RFM (drill-down: Hibernating) | Hibernating customers | 9.54 L | 9,53,803 | match | 9,53,803 (match) |
| 63 | Customer > Support > Overview | Tickets (interactions) per day | 2,745 | 2,745 | match | 2,745 (match) |
| 64 | Customer > Support > Overview | Avg resolution time | 27.1h | (not shown) | not shown on phone | 27.1h (match) |
| 65 | Customer > Support > Overview | Callers answered | 95.8% | 95.8% | match | 95.8% (match) |
| 66 | Customer > Support > Overview | First response (chat) | 42.8m | 42.8m | match | 42.8m (match) |
| 67 | Customer > Support > Pending (sub-tab) | Pending > 8 days (tickets) | 1,294 | 1,294 | match | 1,294 (match) |
| 68 | Logistics > Performance > Reverse (sub-tab) | RTO % tile (phone) vs Failed pickup % (desktop) | Failed pickup % 22.6% | RTO % 0.0% | MISMATCH (read by hand: .parity/probe3.mjs) | 22.6% (match) |
| 69 | Logistics > Performance > Reverse (sub-tab) | FASR % (change) | ▲ 4.0% | ▲53.7% | MISMATCH (read by hand: .parity/probe3.mjs) | ▲4.0% (match) |
| 70 | Logistics > Performance > Reverse (sub-tab) | RASR % (change) | ▼ 66.7% | ▼50.8% | MISMATCH (read by hand: .parity/probe3.mjs) | ▼66.7% (match) |


### Final spot check (final code, 22 Dec 2026)

All 87 numbers of the script (87 match, 0 mismatch, 0 not shown on phone, 0 reader failed): `docs/responsive/parity_baseline/after.md` / `after.json`. Same page, date range (1 - 11 Dec 2026 vs 20 - 30 Nov), filters (none), admin login and cached API for desktop (1366) and phone (390). Selection of 40 below, at least one sub-tab and one drill-down per section (Overview has no sub-tab: its Logistics and Marketing cards stand in; Support has no numeric sheet: the agent leaderboard row is its drill-down).

| # | Section | Page | Metric | Desktop | Phone | Match |
|---|---|---|---|---|---|---|
| 1 | O | Overview | Gross revenue | ₹23.56 Cr | ₹23.56 Cr | match |
| 2 | O | Overview | Return % (change) | ▼ 2.1 pt | ▼2.1 pts | match |
| 3 | O | Overview | Orders (change) | ▼ 2.1% | ▼2.1% | match |
| 4 | O | Overview > Marketing card | Ad spend | ₹3.48 Cr | ₹3.48 Cr | match |
| 5 | O | Overview > Logistics | Forward shipments (Delivery health) | 2,03,114 | 2,03,114 | match |
| 6 | O | Overview > Logistics | NDR % | 20.7% | 20.7% | match |
| 7 | O | Overview > Top states (drill-down: Maharashtra) | Maharashtra revenue | ₹5.32 Cr | ₹5.32 Cr | match |
| 8 | S | Sales > Overall | Return % (change) | ▼ 2.1 pt | ▼2.1 pts | match |
| 9 | S | Sales > D2C > Mobility (sub-tab) | Gross revenue (change) | ▲ 50.2% | ▲50.2% | match |
| 10 | S | Sales > D2C (drill-down: state Maharashtra) | Maharashtra revenue | ₹2.95 Cr | ₹2.95 Cr | match |
| 11 | S | Sales > Amazon > Vendor Central (sub-tab) | Return % | 20.6% | 20.6% | match |
| 12 | S | Sales > Offline > Stockist (sub-tab) | Credit notes ex GST (tile) | ₹8.36 L | ₹8.36 L | match |
| 13 | S | Sales > D2C > Return analysis | Total return % booked so far (value) | 17.2% | 17.2% | match |
| 14 | S | Sales > D2C > Return analysis (drill-down: product row) | Orthotics Posture Corrector total return % | 16.5% | 16.5% | match |
| 15 | P | P&L > Overall | Return % (value) | 17.3% | 17.3% | match |
| 16 | P | P&L > Overall | CM1 shown at all | 30.9% | 30.9% | match |
| 17 | P | P&L > Amazon > Seller Central (sub-tab) | Expected return % (change, points) | ▼ 3.0 pt | ▼3.0 pts | match |
| 18 | P | P&L > Offline > Stockist (sub-tab) | Credit notes (ex GST, rupees) | ₹8.36 L | ₹8.36 L | match |
| 19 | P | P&L > D2C (drill-down: product row) | Cloud Comfort Arch Support Slippers revenue | ₹73.01 L | ₹73.01 L | match |
| 20 | A | Ads > Overall | Orders | 1,32,766 | 1,32,766 | match |
| 21 | A | Ads > Amazon (channel tab) | Breakeven ROAS | 5.12 | 5.12 | match |
| 22 | A | Ads > D2C (drill-down: watchlist rule) | Spending at a loss (products) | 27 | 27 | match |
| 23 | I | Inventory > Health | Ready-to-ship cover (days) | 12 | 12 | match |
| 24 | I | Inventory > Health (drill-down: PNQ warehouse) | PNQ allocation % | 121% | 121% | match |
| 25 | I | Inventory > Sales & allocation | Momentum | −44% | −44% | match |
| 26 | I | Inventory > Sales & allocation | B2C share of units | 50.8% | 50.8% | match |
| 27 | I | Inventory > Sales & allocation (drill-down: PNQ row) | PNQ shipped units | 73,381 | 73,381 | match |
| 28 | L | Logistics > Performance (Forward) | FASR % (change of the rate) | ▲ 6.1% | ▲6.1% | match |
| 29 | L | Logistics > Performance > Reverse (sub-tab) | Failed pickup % | 22.6% | 22.6% | match |
| 30 | L | Logistics > Performance > Reverse (sub-tab) | RASR % (change of the rate) | ▼ 66.7% | ▼66.7% | match |
| 31 | L | Logistics > Performance (drill-down: courier Bluedart) | Bluedart RTO % | 7.0% | 6.96 | match |
| 32 | L | Logistics > Cost > Overview | Logistics % of value | 9.28% | 9.28% | match |
| 33 | L | Logistics > Cost > B2C (sub-tab) | B2C cost (change vs previous month) | ▼ 7.4% | ▼7.4% | match |
| 34 | L | Logistics > Cost > B2C (drill-down: Bluedart) | Bluedart cost | ₹1.51 Cr | ₹1.51 Cr | match |
| 35 | C | Customer > Overview | Repeat revenue % (change, points) | ▼ 1.5 pts | ▼1.5 pts | match |
| 36 | C | Customer > Segments & RFM (sub-tab) | Revenue, last 12 months (value) | ₹341.10 Cr | ₹341.10 Cr | match |
| 37 | C | Customer > Segments & RFM (drill-down: Hibernating) | Hibernating customers | 9.54 L | 9,53,803 | match |
| 38 | U | Customer > Support > Overview | Avg resolution time | 27.1h | 27.1h | match |
| 39 | U | Customer > Support > Pending (sub-tab) | Pending > 8 days (tickets) | 1,294 | 1,294 | match |
| 40 | U | Customer > Support > Agent leaderboard (drill-down: agent row) | Surajit Sarkar interactions | 1,608 | 1,608 | match |

Reader notes: the phone tile labels differ from desktop in places by design ("Exp. return" / "Returns" for "Expected return %", "Net rev" for "Net revenue"); the script maps them. The Offline Return % is booked (credit notes / gross), as on desktop. Phone changes in points are printed "pts", desktop "pt".

Raw JSON: `docs/responsive/parity_baseline/baseline_before.json` (before), `docs/responsive/parity_baseline/after.json` (after).

Round 3 (23 Dec 2026, after items 5a-5d and the number format): `node .parity/check.mjs` re-run, 87 match, 0 mismatch, 0 not shown on phone. No number changed value; only the display format of L / K totals (one decimal) and per-unit values (whole rupees), which the 0.75 % display tolerance of the script covers.

## 7. Coverage checklist

"Matches desktop" is from the baseline run or the code read; "result" is for builders: fixed / waiting for OK / skip (reason).

| Page | Tab / sub-tab | Drill-down / sheet | Matches desktop? | Status (item) | Result |
|---|---|---|---|---|---|
| Overview | main: hero, Channel scorecard, Product performance, Top states, Logistics & Ops, State of the business | state -> cities sheet, product list full-screen, date picker | tiles yes; Return change no; Orders change no; Logistics no; Marketing missing; pace, gross flow missing | M2, M1, M9, M10, M7, M11, M8, N5 | fixed (M2 headline from the same model, M7 pace card, M9 forward logistics on the matured window, M10 Marketing card gated by `overview:ads`, M11 gross-flow card, M8); Top movers / Needs attention / Marketing "open Ads" link: waiting for OK |
| Sales | Overall | channel share row -> channel tab, category / product / SKU lists + sheets, state / city sheet | gross yes, Return change no, pace missing | M1, M2, M7, M8, M11, M14, N3, N4 | fixed (M1, M2, M7, M8, M14, N3, N16); M11 card skipped (desktop Sales Overall has none); N4 Top movers: waiting for OK |
| Sales | D2C Overall | return reasons sheet, category list, region / tier | value yes; changes partly; states net | M1, M2, M6, M14, M16 | fixed (M1, M2, M6, M14, M16); "Reconciling difference (net basis)" row: waiting for OK (not reproducible in the cached data) |
| Sales | D2C > MyFrido | same | no (previous period) | M4, M1 | fixed (M4, M1) |
| Sales | D2C > Mobility | same | no (previous period) | M4, M1, N15 | fixed (M4, M1, N15) |
| Sales | D2C > Return analysis (Overall / MyFrido / Mobility) | product / payment / reason sheets | label and changes no | M12 | fixed (M12; the entry card on D2C now shows the change in points too, found in QA) |
| Sales | EBO | Stores list + sheet | values yes; label "Total return %" | M1, M2, M16 | fixed (M1, M2, M16) |
| Sales | Amazon Overall | accounts list | no | M3, M1, M2 | fixed (M3, M1, M2) |
| Sales | Amazon > Seller Central | category list | no (net, units) | M3 | fixed (M3) |
| Sales | Amazon > Vendor Central | accounts list | no (net, return %) | M3 | fixed (M3) |
| Sales | Flipkart | | net change no; Delivered % missing | M2, M15, M1 | fixed (M2, M15, M1) |
| Sales | Blinkit / Instamart / Zepto | category lists | orders change yes; "Return % not available" note missing | M1 (note) | fixed (M1: "Not available" tile) |
| Sales | CRED / Firstcry / Myntra | category, SKU lists | values yes; no changes shown | M2, M1 | fixed (M2, M1) |
| Sales | International | placeholder | no (₹, orders missing) | M13 | fixed (M13) |
| Sales | Offline Overall | category list | no (credit notes, return %) | M5, M11 | fixed (M5, M11) |
| Sales | Offline > B2B / Stockist / MT GT / Miscellaneous | same | no | M5 | fixed (M5) |
| P&L | Overall | margin watchlist, margin matrix, Biggest fixes, product list + sheet | gross, net yes; Return % no; GM / CM1 / CM2 / ROAS missing | M17, M19, M20 | fixed (M17, M19, M20, M21; QA: the old "In progress" strip is gone from Overall because it contradicted the new tiles) |
| P&L | D2C (Overall / MyFrido / Mobility) | rule list, product sheet | net, CM1 yes; Return % change no | M17, M20, M21 | fixed (M17, M20, M21) |
| P&L | EBO, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International | same | Return % change no | M17, M20 | fixed (M17, M20; International return shows "—" as desktop) |
| P&L | Amazon Overall / SC / VC | same | gross yes | M17, M20 | fixed (M17, M20) |
| P&L | Offline Overall / B2B / Stockist / MT GT / Misc | same | no (credit notes) | M18, M17, M21 | fixed (M18, M17, M21) |
| P&L | Product cost Overall / Domestic / Import / In-house | SKU sheet, review sheet, data-health sheet | not baselined (needs Supabase mock) | N8 (verify) | matches (checked on the Supabase-backed mock on :3001: tiles and weighted group rows equal desktop, N8); no change needed |
| P&L | Product cost Packaging | product / SKU sheet | not baselined | verify | skip: unchanged by this branch (no number or wording change); render checked only |
| P&L | Planning tools (Price simulator, Breakeven ROAS, B2B costing, PO approval) | result sheet | out of scope, no number change | skip (tools unchanged by the revamp) | skip: tools unchanged by the revamp |
| Ads | Overall | day sheet, month sheet, rule list, product sheet, category list, share sheet | ROAS, spend yes; Orders, Cost / order no; loss rule and breakeven missing | M22, M23 | fixed (M22, M23) |
| Ads | D2C / Amazon / Flipkart / Myntra / Blinkit / Zepto / Instamart | same | D2C spend yes; Amazon cost / order no; breakeven missing | M22, M23 | fixed (M22, M23); category filter chips (N9): waiting for OK |
| Ads | CRED | by category / product list | numbers yes, layout old | N7 | fixed (N7); "Last 6 months" chart: waiting for OK |
| Inventory | Health | warehouse sheet, stock explorer (category -> SKU), ageing lists, filters | totals, DOI, allocation yes; cover and website card missing | M35, M36 | fixed (M35, M36) |
| Inventory | Health > Out-of-stock loss | OOS SKU sheet | loss, SKUs yes; wording | N13 | fixed (N13) |
| Inventory | Health > Inventory cost, Historical inventory (admin) | month sheets | not baselined | verify | fixed (N1 colours); numbers not comparable in the cached environment (API not served): verify after deploy |
| Inventory | Sales & allocation | location row sheet, biggest movers, daily sales by product | fill rate, PNQ yes; Momentum, mix no; ship-from missing | M32, M33, M34, M8 | fixed (M32, M33, M34, M8) |
| Inventory | Inward | vendor / SKU lists | vendor columns missing | N11 | partly fixed (N11: Status, last-GRN age, Units / GRN); Main vendor: waiting for OK |
| Logistics | Performance Forward | courier sheet, RTO ageing / delivery ageing / reasons, NDR sheet, weight, geography | RTO yes; FASR / RASR changes no; Total attempted missing | M24, M26, N10 | fixed (M24, M26, N10) |
| Logistics | Performance Reverse (Filters > Reverse) | same | no | M25, M24 | fixed (M25, M24); a separate Reverse tab on the phone: waiting for OK (stays under Filters) |
| Logistics | Cost Overview | partner sheet, month table | total yes; % of value no | M27, M28, M29 | fixed (M27, M28); hatched part-invoiced bars (M29): waiting for OK |
| Logistics | Cost B2C | courier sheet, monthly table | cost yes; change no | M28, M29 | fixed (M28, M30); hatching waiting for OK |
| Logistics | Cost FTL/PTL | lane / transporter sheets | not baselined; notes missing | M30, M28, M29 | fixed (M28, M30; by code and unit test, no desktop figure to compare); hatching waiting for OK |
| Logistics | Cost 3PL | warehouse sheet | not baselined; notes missing | M30, M28, M29 | fixed (M28, M30; by code and unit test); hatching waiting for OK |
| Logistics | Courier allocation (Overview, Rule proposals, Pincodes, Standards & cost) | rule / pincode / account views | no (different page and data) | M31 | waiting for OK (M31): the phone keeps the old BigQuery-based page; draft plan in section 9 |
| Logistics | CN received | list | not baselined | verify | skip: no revamp number change, not baselined |
| Customer | Intelligence Overview | rule list, previous-period sheets | counts yes; Repeat change no | M37, M8 | fixed (M37, M8) |
| Customer | Intelligence Acquisition / Retention / Behaviour / Segments / Discounts | cohort heatmap, cross-sell, segment sheet | Segments counts yes, label no | M38, N12 | fixed (M38, N12, change in points, N1 colours) |
| Customer | Support (Overview, Volume, Speed & SLA, Calls, Demand, Pending, Detailed KPIs as sections) | heatmap full screen, pending lists, TTR sheet | counts yes; tiles missing | M39 | fixed (M39, N1) |
| Customer | Agent Activity (Voice / Chat / ORM / Email) | agent sheet | not comparable (API not cached) | verify when the API is reachable | skip: `/api/agent-activity` is not served by the cached API (both layouts show "Couldn't load this card"); no number or wording changed; verify after deploy |
| All | Date picker, filter sheets, header, bottom bar, launcher | | phone-specific | skip (desktop patterns: drawers, modals) | skip: phone-specific |
| All | Alerts bell, notifications sheet | | same data | skip | skip: same data |
| Documents, NavAI, Profile, COGS, Logistics ledger, Purchase ledger, Packaging BOM | | | no revamp number changes | skip | skip: no revamp number changes |

## 8. Visual QA

Every changed screen was captured by the verifier at 390, 360, 768 and 1366 (admin, cached API, fake clock 12 Dec 2026 10:00 IST), loaded and loading (first 0.9 s), and looked at, for this branch and for the base `fix/mobile-skeletons` (46cc7f45). 77 routes / tabs x 4 widths = 308 loaded shots each; the phone shots are one tall page (the app scrolls inside its container, so the viewport is grown to the tallest scroller). Automatic checks on every phone screen at 390 / 360 / 768: `document.scrollWidth - innerWidth` = 0 (no horizontal scroll anywhere) and a DOM scan for text that runs past the screen or is cut by overflow (`.parity/overflow.mjs`; only ellipsis on long product / account names and scrolling chip rows remain, plus the three pre-existing tile labels listed below). Scripts: `.parity/shoot.mjs`, `.parity/overflow.mjs`, `.parity/sheet.py` (the before / after pixel comparison is a short Pillow `ImageChops.difference` loop over the same file names; shots themselves are not committed except the compact set below).

Compact set (downscaled JPEG, 3.5 MB): `docs/responsive/parity_shots/<screen>_390_before.jpg` (base) and `<screen>_390_after.jpg`, plus `_360_after`, `_768_after` for the screens fixed in QA and `loading_390_before.jpg` / `loading_390_after.jpg` (first-paint montage of 8 screens).

| Screen | 390 | 360 | 768 | 1366 | Loading + loaded | Result (shots) |
|---|---|---|---|---|---|---|
| Overview | OK | OK | OK | identical | both OK | OK. New: Marketing card (admin only), pace, gross-flow, logistics block (`overview_390_before/after`). Asha: no Marketing card (page 823 px shorter) |
| Sales Overall, Amazon (Overall / SC / VC), Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, EBO, International | OK | OK | OK | identical | both OK | OK (`sales_all_*`, `sales_flipkart_*`) |
| Sales D2C, MyFrido, Mobility | OK | OK | OK | identical | both OK | **fixed**: the "Return analysis" entry card showed the change as relative % (▼20.2%) while its page and the desktop say points; now ▼4.3 pts (`sales_shopify_390_before/after`) |
| Sales Return analysis | OK | OK | OK | identical | both OK | OK (`sales_returns_*`); header title not cut at 360 |
| Sales Offline (Overall, B2B, Stockist, MT GT, Misc) | OK | OK | OK | identical | both OK | OK. Known: hero sub-line wraps to a second line at 360, not clipped (`sales_offline_*`) |
| P&L Overall | OK | OK | OK | identical | both OK | **fixed**: the old "In progress ... they show —" strip contradicted the new GM / CM1 / CM2 tiles; removed on Overall only (`pnl_all_390_before/after`, `pnl_all_768_after`) |
| P&L D2C, EBO, Amazon, Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, International, Offline (+ Stockist) | OK | OK | OK | identical | both OK | OK (`pnl_offline_*`) |
| Product cost Overall / Domestic / Import / In-house / Packaging | OK | OK | OK | identical | both OK | unchanged (pixel-identical to base) |
| Ads Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart | OK | OK | OK | identical | both OK | OK (`ads_all_*`); bars on the green ramp |
| Ads CRED | OK | OK | OK | identical | both OK | **fixed**: empty band between the hero text and the tiles (spacer 10 px to 0) (`ads_CRED_*`) |
| Inventory Health, Sales & allocation, Inward | OK | OK | OK | identical | both OK | OK (`inv_health_*`, `inv_sa_*`); M8 partial day is visible on the Inward trend (dashed last point, hollow dot: the range ends today). Source mix: round 3 (23 Dec) moved the phone to the chart-theme greens, see the round 3 table below |
| Logistics Performance (Forward, Reverse via Filters) | OK | OK | OK | identical | both OK | OK (`logi_fwd_*`, `logi_rev_*`) |
| Logistics Cost (Overview, B2C, FTL/PTL, 3PL) | OK | OK | OK | identical | both OK | OK; part-invoiced note on all four (`cost_overview_*`) |
| Courier allocation, CN received | OK | OK | OK | identical | both OK | unchanged (pixel-identical to base at all four widths; CN received renders a short page in the cached environment) |
| Customer Overview, Acquisition, Retention, Purchase behaviour, Spend & discounts | OK | OK | OK | identical | both OK | OK; **fixed**: the second-level tab strip now keeps the selected tab centred (before, at 360 the selected tab sat on the right edge with "Acquisition" cut) |
| Customer Segments & RFM | OK | OK | OK | identical | both OK | **fixed**: tile label "Win-back customers" was cut ("WIN-BACK CUSTOME..."), the tile now reads "Win-back" (full name in the info) (`cust_SegmentsRFM_390_before/after`, `_360_after`) |
| Support (Overview ... Detailed KPIs, one long page) | OK | OK | OK | identical | both OK | OK; 12 tiles even (`support_overview_*`) |
| Agent Activity | error card | same | same | identical | same | unchanged: the cached API does not serve it |

Round 3 fixed the two cut tile labels ("Days between orders", "Avg discount / order" now read "Order gap", "Avg disc. / order"). Pre-existing, not changed by this branch (identical in the base): summary-hero cards (Customer Segments, Retention, CRED) leave a small gap between the hero text and the tiles; the P&L Margin matrix is cramped. Not reverted, not touched.

Pixel diff (phone and tablet, admin and asha, base vs this branch, loaded): every difference falls in an intended area. List by page: Overview (+1,392 px: pace, gross flow, Marketing, logistics; asha +834 without Marketing), Sales (all channels +260 to +630: Return % / Orders tiles, pace card, location note; Offline +630: credit notes + gross-flow card; International: ₹ and orders; Return analysis: tile changes in points only), P&L (+330 to +840: tiles, Room for ads, ladder wording; Overall +836), Ads (+61 to +186: breakeven strip, loss rule; CRED new layout, Myntra / Logistics / Customer Acquisition: chart colours only, same height), Inventory (Health +1,205, Sales & allocation +941: ship-from, website vs warehouse, cover tile; Inward 130 px: partial-day dashed point), Logistics (Forward: Total attempted tile, chart colours; Reverse -255: failed-pickup tile, empty card hidden; Cost +77: part-invoiced note), Customer (tab strip text, points changes, colours, "Revenue, 12 mo"), Support (+137: four tiles). Identical to base: Courier allocation, Agent Activity, Product cost (5 tabs). Desktop 1366 admin: 77 of 77 screens identical to the base (one 34 px anti-aliasing speck at y = 3073 on Logistics Cost B2C), re-checked after the QA fixes. The old desktop layout no longer exists in this branch (the new layout is always on), so there is no second 1366 layout to compare.

### Round 3 Visual QA (23 Dec 2026): items 5a-5d and the number format

Captured at 390, 360, 768 (loaded and the first 0.9 s) and 1366 for all 77 routes / tabs, on this branch and on the base `8c73d737` (throwaway worktree, Vite 5451), admin, cached API, fake clock 12 Dec 2026 10:00 IST; the 60 affected screens were looked at in contact sheets, the changed areas at full size. Compact set (JPEG, 3.0 MB): `docs/responsive/parity_shots2/<screen>_390_before|after.jpg`, `_360_after`, `_768_after`, `_390_loading_after` for Overview, the four Cost tabs, Customer (Purchase behaviour, Spend & discounts), Inward, Ads, Sales, P&L and Support.

| Screen | 390 | 360 | 768 | 1366 | Loading + loaded | Result |
|---|---|---|---|---|---|---|
| Overview: Marketing card "Open Ads →" (5a) | OK | OK | OK | identical | both OK | link sits on the title row, aligned right, 44 px tap height; card header is 21 px taller than before (the link row); not shown for users without Ads access |
| Logistics Cost Overview, B2C, FTL/PTL, 3PL: hatched part-invoiced month (5b) | OK | OK | OK | identical | both OK | stripes + dashed outline on the last month, "Part-invoiced" in the legend; the strip above the chart is unchanged. The cached run uses today's date, so Nov 2026 is the part-invoiced month |
| Ranked lists (Overview Product performance / States, Sales, P&L, Ads, Customer, Support, Inventory) (5c) | OK | OK | OK | identical | both OK | single bars `#2f7a55`; stacked bars unchanged (already the ramp); red / amber status tones kept |
| Inventory Inward: Source mix + vendor tags (5c) | OK | OK | OK | identical | both OK | dots Domestic dark green, Import mid green, Inhouse light green, Unmapped lightest; no blue / amber left on the phone; desktop Inward unchanged |
| Customer Purchase behaviour, Spend & discounts: tile labels (5d) | OK | OK | OK | identical | both OK | "ORDER GAP" and "AVG DISC. / ORDER" fit on one line at 360, tiles equal height in the row; hero line still reads the full name |
| All phone screens listed in `NUMBER_FORMAT_PHONE.md` | OK | OK | OK | identical | both OK | one format per column; no clipped values at 360 (longest: `₹1,12,345`-style per-unit values and `₹23.56 Cr`); Ads watchlist lines now `−₹13.6 L loss` like the rest of the page |
| Unchanged screens: Courier allocation, CN received, Product cost (Overall, Import, In-house), Agent Activity | OK | OK | OK | identical | both OK | pixel-identical to the base at all widths (Product cost Domestic / Packaging: 29-33 px at 360, anti-aliasing) |

Automatic checks on the new shots: no horizontal scroll at 390 / 360 / 768 on any of the 77 screens. Pixel diff against the base: at 1366 all 77 screens are identical except 11 where 34-1,042 px differ; the same 11 differ between two captures of the BASE itself (1 px sticky-header jitter), so they are noise (re-captured: base vs this branch identical on 10, and `sales_cred` differs by a 1 px vertical shift only). On phone and tablet every changed screen differs only where a number changed format, a bar changed colour, the Marketing card got its link, or a chart got its hatch; the only height changes are Overview +21 px (Marketing link row), B2C, FTL/PTL and 3PL Cost -24 to -48 px at 360 / 390 (the shorter whole-rupee per-shipment / per-unit text no longer wraps to a second line); Cost Overview and all Cost tabs at 768 unchanged in height. `node .parity/check.mjs`: 87 of 87 numbers still match (run twice, before and after the last change).

## 9. Waiting for OK (consolidated)

Nothing below is shipped; each has a reason and, where useful, a draft.

| # | Item | Why not done | Draft / what is needed |
|---|---|---|---|
| 1 | **Courier allocation phone page (M31)** | Large (L); the desktop page is an admin ops tool on weekly files `public/alloc/*.json`; the phone / tablet keeps the old BigQuery-based page (it also fails on the cached API) | New `src/allocation/CourierAllocMobile.jsx` reading `public/alloc/*.json` through `allocData.js`; cut 1 = Overview + Rule proposals as ranked lists and sheets; cut 2 = Pincodes and Standards & cost; route below 1024 px. Needs scope OK |
| 2 | Top movers (N4) | Extra card, owner decision | Top 3 up / top 3 down categories vs previous period, same rows as the desktop card |
| 3 | Needs attention (N5) | Extra card, owner decision | Channels over the return limit or with falling net, tap to open the channel |
| 4 | Reverse as its own tab on the phone | Owner: stays under Filters > Courier direction | Add a Reverse pill to the Performance header |
| 5 | Main vendor on Inward (N11) | Needs the vendor master index on the phone cards | Pass `mainVendorIndex` to the Inward phone lists |
| 6 | Ads category filter chips (N9) | New phone filter UI, not in the MUST list | The unused `AdsMobCatDropdown` exists; data path already works |
| 7 | Ads CRED "Last 6 months" chart | `useAdsMonthly` is off for CRED, new data path | Enable the monthly hook for CRED |
| 8 | **DONE (23 Dec, round 3, 5a)** Marketing card "open Ads" link (Overview) | Built: `OverviewPage` takes `onOpenAds` (only when the user has Ads access, `hasAdsAccess`); the card's "Open Ads →" link goes to `/ads` | none |
| 9 | **DONE (23 Dec, round 3, 5b)** Hatched part-invoiced bars on the phone Cost trend (M29) | Built: optional `partialKeys` prop on `MasterTrendCard` (default off, no other user changes); the Cost Overview / B2C / FTL-PTL / 3PL trends hatch the part-invoiced month (same stripes and dashed outline as desktop), "Part-invoiced" in the legend, the strip above the chart says "(hatched in the chart)"; the month stays out of every vs-previous change | none |
| 10 | **DONE (23 Dec, round 3, 5c)** Chart colours via `CompactRankRow` (G1) | Built: single ranked bars `#2f7a55` (hover `#1f5a3d` where a pointer exists) in `CompactRankRow`, `RankedRow` (both layouts), Channel scorecard share bars, Marketing rows, Support ranked rows, P&L store rows, CN received bars; stacked bars already take the 5-shade ramp (`barTheme.js`, `StackedBucketRow`, `StackedDailyBars`). Status colours (red / amber bar tones) kept on purpose | none |
| 11 | "Reconciling difference (net basis)" row on D2C Sub-channels (M16) | The row appears only with an old data file; not reproducible in the cached data | Verify on a live range |
| 12 | Partial-day check on live data (M8) | The cached data has no 12 Dec; on Sales and Overview no range ends today. The rule is covered by unit tests and is visible on the Inward trend (range 1-12 Dec: dashed last point, hollow dot) | Look at a Sales / Overview range ending today after the first live deploy |
| 13 | Inventory cost, Historical inventory, Agent Activity, CN received numbers | The cached API does not serve them ("Couldn't load this card") | Compare after deploy; no number or wording changed |
| 14 | **DONE (23 Dec, round 3, 5c)** Inward "Source mix" dots and vendor tags on the phone | Built phone-only: the dots use the green ramp (Domestic `#1f5a3d`, Import `#5e9a78`, Inhouse `#8fb8a0`, Unmapped `#c4dccd`) and the vendor / SKU tags use green tints; the desktop Inward uses `IW_SOURCE_COLORS` (unchanged) and the legacy page keeps its colours at >= 1024 px | none |
| 15 | **DONE (23 Dec, round 3, 5d)** Cut tile labels at 360 ("Days between orders", "Avg discount / order") | Tile labels now "Order gap" and "Avg disc. / order" (`tileLabel`); the full names stay in the hero line and the info text; tile heights are equal in the row | none |
| 16 | Phone Z-RTO tile | Dropped on the phone Delivery row (owner decision, as on desktop) | none |

Round 3 (23 Dec 2026, `fix/mobile-parity`): rows 8, 9, 10, 14 and 15 are built (5a-5d) and the app-wide number format is applied on the phone screens of this branch (`docs/responsive/NUMBER_FORMAT_PHONE.md`). Still waiting for OK: rows 1-7 (not built, owner's call), 11 and 12 (need live data), 13 and 16. Two number-format choices need the owner's OK: rupees per kg and Ads CPC keep decimals (see the "Deliberately left" table in `NUMBER_FORMAT_PHONE.md`).

Verified, no longer waiting: **Product cost weighted group rows (N8)**: compared on the Supabase-backed mock (:3001, read-only), Overall tab, Oct 26: purchase spend ₹4.42 Cr, COGS % of price 46.9% ▲0.3 pts, 75 SKUs costed, not in COGS ₹3.8 L, 37 SKUs above 50%; Ergo Chair ₹4,239 / ₹10,130 / +0.9% / 41.8% / ₹2.08 Cr, Mattress Topper, Cloud Comfort Shoes and Slippers rows equal the desktop (phone rounds rupees, e.g. ₹329 for ₹328.60). The "S&D > X%" pill stays a desktop quick filter (the phone SnD % sort chip covers it).

Environment note: the cached environment shows "Cost sheet couldn't be loaded" on P&L and "Couldn't load this card" on Inventory history; these are the missing COGS and history APIs, not the screens.

## 10. NavAI note

Phone-only presentation changes; no endpoint, metric or definition changed (`api/*` untouched). Wording refreshed in `docs/PULSE_METRICS.md` and `frido-data-connector/knowledge/PULSE_METRICS.md`: item 38 (Overall P&L now shows GM / CM1 / CM2 / ROAS tiles on desktop and phone), item 60 (phone rate tiles show the change of the rate; Z-RTO tile dropped). Nothing else for NavAI: `ENDPOINT_MAP.md`, `repo-scope.json`, the connector `lib/` logic and `docs/pulse_test_set.csv` need no change. The two wording edits only reach NavAI after the connector is redeployed (canary, manual `gcloud deploy`); until then NavAI answers keep the old wording of items 38 and 60.

## 11. Integration and checks (verifier, 22 Dec 2026)

- Integrity: tree clean after G1-G4 (no stray hunks); the two per-group copies of the check script were merged into one `.parity/check.mjs`.
- Tests: `npx vitest run`: 895 pass, 3 known failures (`navaiPnlConsistency` x2: International split; `sales/desktop/subTabs` x1: previous-period fields), all present in the base.
- Build: `npm run build` OK. ESLint on the 57 source files changed since 46cc7f45: 17 errors before and after, identical per file (`InventoryHealthPage` 5, `SalesAllocationPage` 2, `PnLChannelTab` 3, `PnLPage` 7), no new ones.
- QA fixes made by the verifier: Return analysis entry card in points, P&L Overall "In progress" strip removed, CRED hero gap, Win-back tile label, Customer second-level tab strip centred, check-script readers for the final labels.

## 12. Visual QA round 4 (final head after the skeletons merge, 22 Dec 2026)

Shots: `docs/responsive/parity_shots3/` (loaded, admin, cached API, clock 12 Dec 2026). Automated horizontal-overflow check (`documentElement.scrollWidth - innerWidth`) in `.parity/shoot.mjs`: 0 px on every screen at 390, 360 and 768. Every screen was looked at (390 all; 360 and 768 contact sheets of Cost x3, all Customer tabs, Sales Overall/D2C/Amazon/EBO/Offline B2B/Zepto).

| Screen | 390 | 360 | 768 |
|---|---|---|---|
| Customer Overview | OK | OK | OK |
| Customer Acquisition | OK | OK | OK |
| Customer Retention | fixed (odd note "Hero vs the earlier half ... as on laptop" reworded) | fixed (same) | fixed (same) |
| Customer Purchase behaviour (Order gap, Multi-category) | fixed (percent column mixed "1%" and "1.1%": now one decimal) | fixed | fixed |
| Customer Segments & RFM | OK | OK | OK |
| Customer Spend & discounts (Avg disc. / order) | fixed (percent columns "15%", "78%" now "15.0%", "78.0%") | fixed | fixed |
| Sales Overall, D2C, MyFrido, Mobility | OK | OK | OK |
| Sales EBO, Amazon (SC/VC), Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra | OK | OK | OK |
| Sales Offline (Overall, B2B, Stockist, MT GT, Misc) | OK | OK | OK |
| Sales International | OK (placeholder card) | OK | OK |
| Cost Overview | OK | OK | OK |
| Cost B2C (part-invoiced hatch + note, Return in points) | OK | left: courier rows wrap to 3 lines (sub line + over-wt), shared row, readable | OK |
| Cost 3PL | OK | left: 2 site rows wrap one extra line | OK |

Fixed (file `src/customer/CustomerMobileView.jsx`): percentages on Purchase behaviour (days to 2nd purchase, order frequency, one-time share, repeat/multi-category rate), Spend & discounts (discount bands rev %, category-wise %, repeat %) now always one decimal (they came from `parseFloat(x.toFixed(1))`, which drops ".0"); Retention hero note reworded.

Left: MT GT with no data shows "Top 0 of 0 categories" (empty-state wording, same as base); hero cards on snapshot tabs keep the ~35 px space where the trend would be (shared `MasterTrendCard`); "Multi-category cust." tile label wraps at 390 (tile heights stay equal). Parity features confirmed present: hatched part-invoiced bars and note on Cost, Return % change in points, "Order gap", "Avg disc. / order". The Overview Marketing link is outside the screens covered here. Cost row sheets (tap a courier / zone) were not re-captured in this round.
