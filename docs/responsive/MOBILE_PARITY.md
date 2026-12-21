# Mobile parity: phone and tablet (< 1024 px) against the desktop new layout

Branch `fix/mobile-parity` (from `fix/mobile-skeletons` 46cc7f45). Phone and tablet only; desktop is not touched. This file is the audit (written 22 Dec 2026, no feature code yet). Builders tick the **result** columns as they finish.

## MORNING REPORT

_(placeholder: the coordinator fills this in. Branch 1 `fix/mobile-skeletons`: compare link, preview link, 8-line summary, D4 vehicle-data count, C3 Blinkit P&L finding, waiting for OK. Branch 2 `fix/mobile-parity`: compare link (base `fix/mobile-skeletons`), preview link, 6-line summary, the 20-number table (section 6 below, "After" column), waiting for OK. Merge order: branch 1, then branch 2, normal merges only.)_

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

Script: `.parity/check.mjs` (committed; reads only, no BigQuery / Supabase call). Run with the app on 5380 and the cached API on 3020:

```
node .parity/check.mjs --workers 5 --out .parity/after.md --json .parity/after.json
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
| 1 | Overview | Gross revenue | ₹23.56 Cr | ₹23.56 Cr | match | |
| 2 | Overview | Net revenue | ₹17.42 Cr | ₹17.42 Cr | match | |
| 3 | Overview | Return % (value) | 17.3% | 17.3% | match | |
| 4 | Overview | Return % (change) | ▼ 2.1 pt | ▼10.8% | MISMATCH | |
| 5 | Overview | Orders (change) | ▼ 2.1% | — | MISMATCH | |
| 6 | Overview > Marketing card | Ad spend | ₹3.48 Cr | (not shown) | not shown on phone | |
| 7 | Overview > Logistics | Forward shipments (Delivery health) | 2,03,114 | 2,42,374 | MISMATCH | |
| 8 | Overview > Logistics | RTO % (Delivery health) | 10.9% | 9.1% | MISMATCH | |
| 9 | Overview > Top states (drill-down: Maharashtra) | Maharashtra revenue | ₹5.32 Cr | ₹5.32 Cr | match | |
| 10 | Sales > Overall | Gross revenue | ₹23.56 Cr | ₹23.56 Cr | match | |
| 11 | Sales > Overall | Return % (value) | 17.3% | 17.3% | match | |
| 12 | Sales > Overall | Return % (change) | ▼ 2.1 pt | — | MISMATCH | |
| 13 | Sales > D2C | Net revenue (change) | ▼ 7.6% | ▼7.6% | match | |
| 14 | Sales > D2C | Return % (change) | ▼ 1.3 pt | ▲33.1% | MISMATCH | |
| 15 | Sales > D2C > Mobility (sub-tab) | Gross revenue (change) | ▲ 50.2% | ▼94.1% | MISMATCH | |
| 16 | Sales > D2C (drill-down: state Maharashtra) | Maharashtra revenue | ₹2.95 Cr | ₹2.10 Cr | MISMATCH | |
| 17 | Sales > Amazon > Seller Central (sub-tab) | Net revenue | ₹1.90 Cr | ₹1.69 Cr | MISMATCH | |
| 18 | Sales > Amazon > Vendor Central (sub-tab) | Return % | 20.6% | 24.9% | MISMATCH | |
| 19 | Sales > Flipkart | Net revenue (change) | ▲ 67.2% | ▲51.6% | MISMATCH | |
| 20 | Sales > Offline > Stockist (sub-tab) | Credit notes ex GST (tile) | ₹8.36 L | 68.6% | MISMATCH | |
| 21 | Sales > Offline > Stockist (sub-tab) | Return % (tile) | 68.6% | (not shown) | not shown on phone | |
| 22 | Sales > Blinkit | Orders (change) | ▲ 17.1% | ▲17.1% | match | |
| 23 | P&L > D2C | Net revenue | ₹8.74 Cr | ₹8.74 Cr | match | |
| 24 | P&L > D2C | Return % (change, points) | ▼ 1.3 pt | ▼15.1% | MISMATCH | |
| 25 | P&L > D2C | CM1 (rupees) | ₹2.85 Cr | ₹2.85 Cr32.6% | match | |
| 26 | P&L > Overall | Return % (value) | 17.3% | 6.1% | MISMATCH | |
| 27 | P&L > Overall | CM1 shown at all | 30.9% | (not shown) | not shown on phone | |
| 28 | P&L > Offline | Credit notes (ex GST, rupees) | ₹9.12 L | (not shown) | not shown on phone | |
| 29 | P&L > Amazon > Vendor Central (sub-tab) | Gross revenue | ₹3.54 Cr | ₹3.54 Cr | match | |
| 30 | P&L > D2C (drill-down: product row) | Cloud Comfort Arch Support Slippers revenue | ₹73.01 L | ₹73.01 L | match | |
| 31 | Ads > Overall | Orders | 1,32,766 | 1,35,767 | MISMATCH | |
| 32 | Ads > Overall | Cost / order | ₹262 | ₹256 | MISMATCH | |
| 33 | Ads > Overall | ROAS | 5.20x | 5.20x | match | |
| 34 | Ads > Overall | Watchlist: Spending at a loss (products) | 20 | (not shown) | not shown on phone | |
| 35 | Ads > D2C (channel tab) | Ad spend | ₹2.87 Cr | ₹2.87 Cr | match | |
| 36 | Ads > D2C (channel tab) | Breakeven ROAS | 3.92 | (not shown) | not shown on phone | |
| 37 | Ads > Amazon (channel tab) | Cost / order | ₹105 | ₹255 | MISMATCH | |
| 38 | Ads > D2C (drill-down: watchlist rule) | Spending at a loss (products) | 27 | 27 | match | |
| 39 | Inventory > Health | Total inventory (units) | 10,25,699 | 10.26L | match | |
| 40 | Inventory > Health | Days of inventory | 57 | 57 | match | |
| 41 | Inventory > Health | Ready-to-ship cover (days) | 12 | (not shown) | not shown on phone | |
| 42 | Inventory > Health | Website vs warehouse: live with no / critical stock (SKUs) | 51 | (not shown) | not shown on phone | |
| 43 | Inventory > Health (drill-down: PNQ warehouse) | PNQ allocation % | 121% | 121% | match | |
| 44 | Inventory > Sales & allocation | Momentum | −44% | -29% | MISMATCH | |
| 45 | Inventory > Sales & allocation | Fill rate | 38% | 38% | match | |
| 46 | Inventory > Sales & allocation | B2C share of units | 50.8% | 77 | MISMATCH | |
| 47 | Inventory > Sales & allocation (drill-down: PNQ row) | PNQ shipped units | 73,381 | 73,381 | match | |
| 48 | Logistics > Performance (Forward) | RTO % | 6.3% | 6.3% | match | |
| 49 | Logistics > Performance (Forward) | FASR % (change of the rate) | ▲ 6.1% | ▲13.0% | MISMATCH | |
| 50 | Logistics > Performance (Forward) | RASR % (change of the rate) | ▲ 4.7% | ▲11.5% | MISMATCH | |
| 51 | Logistics > Performance > Reverse (sub-tab) | Failed pickup % | 22.6% | (not shown) | not shown on phone | |
| 52 | Logistics > Performance (drill-down: courier Bluedart) | Bluedart RTO % | 7.0% | 6.96 | match | |
| 53 | Logistics > Cost > Overview | Total logistics cost | ₹4.10 Cr | ₹4.10 Cr | match | |
| 54 | Logistics > Cost > Overview | Logistics % of value | 9.28% | 6.01% | MISMATCH | |
| 55 | Logistics > Cost > B2C (sub-tab) | B2C cost (change vs previous month) | ▼ 7.4% | ▼30.1% | MISMATCH | |
| 56 | Logistics > Cost > B2C (drill-down: Bluedart) | Bluedart cost | ₹1.51 Cr | ₹1.51 Cr | match | |
| 57 | Customer > Overview | Customers | 69,943 | 69,943 | match | |
| 58 | Customer > Overview | Repeat revenue % (change, points) | ▼ 1.5 pts | ▼3.9% | MISMATCH | |
| 59 | Customer > Overview | CAC | ₹613 | ₹613 | match | |
| 60 | Customer > Segments & RFM (sub-tab) | Revenue, last 12 months (value) | ₹341.10 Cr | ₹341.10 Cr | match | |
| 61 | Customer > Segments & RFM (sub-tab) | Win-back customers | 10.94 L | 10,94,094 | match | |
| 62 | Customer > Segments & RFM (drill-down: Hibernating) | Hibernating customers | 9.54 L | 9,53,803 | match | |
| 63 | Customer > Support > Overview | Tickets (interactions) per day | 2,745 | 2,745 | match | |
| 64 | Customer > Support > Overview | Avg resolution time | 27.1h | (not shown) | not shown on phone | |
| 65 | Customer > Support > Overview | Callers answered | 95.8% | 95.8% | match | |
| 66 | Customer > Support > Overview | First response (chat) | 42.8m | 42.8m | match | |
| 67 | Customer > Support > Pending (sub-tab) | Pending > 8 days (tickets) | 1,294 | 1,294 | match | |
| 68 | Logistics > Performance > Reverse (sub-tab) | RTO % tile (phone) vs Failed pickup % (desktop) | Failed pickup % 22.6% | RTO % 0.0% | MISMATCH (read by hand: .parity/probe3.mjs) | |
| 69 | Logistics > Performance > Reverse (sub-tab) | FASR % (change) | ▲ 4.0% | ▲53.7% | MISMATCH (read by hand: .parity/probe3.mjs) | |
| 70 | Logistics > Performance > Reverse (sub-tab) | RASR % (change) | ▼ 66.7% | ▼50.8% | MISMATCH (read by hand: .parity/probe3.mjs) | |


Raw JSON: `docs/responsive/parity_baseline/baseline_before.json`.

## 7. Coverage checklist

"Matches desktop" is from the baseline run or the code read; "result" is for builders: fixed / waiting for OK / skip (reason).

| Page | Tab / sub-tab | Drill-down / sheet | Matches desktop? | Status (item) | Result |
|---|---|---|---|---|---|
| Overview | main: hero, Channel scorecard, Product performance, Top states, Logistics & Ops, State of the business | state -> cities sheet, product list full-screen, date picker | tiles yes; Return change no; Orders change no; Logistics no; Marketing missing; pace, gross flow missing | M2, M1, M9, M10, M7, M11, M8, N5 | |
| Sales | Overall | channel share row -> channel tab, category / product / SKU lists + sheets, state / city sheet | gross yes, Return change no, pace missing | M1, M2, M7, M8, M11, M14, N3, N4 | |
| Sales | D2C Overall | return reasons sheet, category list, region / tier | value yes; changes partly; states net | M1, M2, M6, M14, M16 | |
| Sales | D2C > MyFrido | same | no (previous period) | M4, M1 | |
| Sales | D2C > Mobility | same | no (previous period) | M4, M1, N15 | |
| Sales | D2C > Return analysis (Overall / MyFrido / Mobility) | product / payment / reason sheets | label and changes no | M12 | |
| Sales | EBO | Stores list + sheet | values yes; label "Total return %" | M1, M2, M16 | |
| Sales | Amazon Overall | accounts list | no | M3, M1, M2 | |
| Sales | Amazon > Seller Central | category list | no (net, units) | M3 | |
| Sales | Amazon > Vendor Central | accounts list | no (net, return %) | M3 | |
| Sales | Flipkart | | net change no; Delivered % missing | M2, M15, M1 | |
| Sales | Blinkit / Instamart / Zepto | category lists | orders change yes; "Return % not available" note missing | M1 (note) | |
| Sales | CRED / Firstcry / Myntra | category, SKU lists | values yes; no changes shown | M2, M1 | |
| Sales | International | placeholder | no (₹, orders missing) | M13 | |
| Sales | Offline Overall | category list | no (credit notes, return %) | M5, M11 | |
| Sales | Offline > B2B / Stockist / MT GT / Miscellaneous | same | no | M5 | |
| P&L | Overall | margin watchlist, margin matrix, Biggest fixes, product list + sheet | gross, net yes; Return % no; GM / CM1 / CM2 / ROAS missing | M17, M19, M20 | |
| P&L | D2C (Overall / MyFrido / Mobility) | rule list, product sheet | net, CM1 yes; Return % change no | M17, M20, M21 | |
| P&L | EBO, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International | same | Return % change no | M17, M20 | |
| P&L | Amazon Overall / SC / VC | same | gross yes | M17, M20 | |
| P&L | Offline Overall / B2B / Stockist / MT GT / Misc | same | no (credit notes) | M18, M17, M21 | |
| P&L | Product cost Overall / Domestic / Import / In-house | SKU sheet, review sheet, data-health sheet | not baselined (needs Supabase mock) | N8 (verify) | |
| P&L | Product cost Packaging | product / SKU sheet | not baselined | verify | |
| P&L | Planning tools (Price simulator, Breakeven ROAS, B2B costing, PO approval) | result sheet | out of scope, no number change | skip (tools unchanged by the revamp) | |
| Ads | Overall | day sheet, month sheet, rule list, product sheet, category list, share sheet | ROAS, spend yes; Orders, Cost / order no; loss rule and breakeven missing | M22, M23 | |
| Ads | D2C / Amazon / Flipkart / Myntra / Blinkit / Zepto / Instamart | same | D2C spend yes; Amazon cost / order no; breakeven missing | M22, M23 | |
| Ads | CRED | by category / product list | numbers yes, layout old | N7 | |
| Inventory | Health | warehouse sheet, stock explorer (category -> SKU), ageing lists, filters | totals, DOI, allocation yes; cover and website card missing | M35, M36 | |
| Inventory | Health > Out-of-stock loss | OOS SKU sheet | loss, SKUs yes; wording | N13 | |
| Inventory | Health > Inventory cost, Historical inventory (admin) | month sheets | not baselined | verify | |
| Inventory | Sales & allocation | location row sheet, biggest movers, daily sales by product | fill rate, PNQ yes; Momentum, mix no; ship-from missing | M32, M33, M34, M8 | |
| Inventory | Inward | vendor / SKU lists | vendor columns missing | N11 | |
| Logistics | Performance Forward | courier sheet, RTO ageing / delivery ageing / reasons, NDR sheet, weight, geography | RTO yes; FASR / RASR changes no; Total attempted missing | M24, M26, N10 | |
| Logistics | Performance Reverse (Filters > Reverse) | same | no | M25, M24 | |
| Logistics | Cost Overview | partner sheet, month table | total yes; % of value no | M27, M28, M29 | |
| Logistics | Cost B2C | courier sheet, monthly table | cost yes; change no | M28, M29 | |
| Logistics | Cost FTL/PTL | lane / transporter sheets | not baselined; notes missing | M30, M28, M29 | |
| Logistics | Cost 3PL | warehouse sheet | not baselined; notes missing | M30, M28, M29 | |
| Logistics | Courier allocation (Overview, Rule proposals, Pincodes, Standards & cost) | rule / pincode / account views | no (different page and data) | M31 | |
| Logistics | CN received | list | not baselined | verify | |
| Customer | Intelligence Overview | rule list, previous-period sheets | counts yes; Repeat change no | M37, M8 | |
| Customer | Intelligence Acquisition / Retention / Behaviour / Segments / Discounts | cohort heatmap, cross-sell, segment sheet | Segments counts yes, label no | M38, N12 | |
| Customer | Support (Overview, Volume, Speed & SLA, Calls, Demand, Pending, Detailed KPIs as sections) | heatmap full screen, pending lists, TTR sheet | counts yes; tiles missing | M39 | |
| Customer | Agent Activity (Voice / Chat / ORM / Email) | agent sheet | not comparable (API not cached) | verify when the API is reachable | |
| All | Date picker, filter sheets, header, bottom bar, launcher | | phone-specific | skip (desktop patterns: drawers, modals) | |
| All | Alerts bell, notifications sheet | | same data | skip | |
| Documents, NavAI, Profile, COGS, Logistics ledger, Purchase ledger, Packaging BOM | | | no revamp number changes | skip | |

## 8. Visual QA (filled by builders)

| Screen / width | 390 | 360 | 768 | 1366 | Loading + loaded | Result (OK / fixed, before / after shot) |
|---|---|---|---|---|---|---|
| | | | | | | |

## 9. Waiting for OK / unclear

- **M31 Courier allocation on phone** is large (L) and the desktop page is an admin ops tool; confirm scope (Overview + Rule proposals first?).
- **M19 P&L Overall tiles**: desktop Overall now shows GM / CM1 / CM2 (PULSE item 38 still says "not available yet"; the metrics doc is stale). Confirm the phone should show them with the same "Cost sheet couldn't be loaded: estimates" warning.
- **M10 Marketing card** on Overview phone is new UI; confirm it should follow `overview:ads` like desktop.
- **N4 / N5** (Top movers, Needs attention) are extra cards; decide whether they are wanted on phone.
- **Phone Z-RTO tile** (documented as kept on phone in item 60): keep or drop?
- Items that cannot be measured in the cached environment: Agent Activity, Product cost, Inventory cost / History, CN received, FTL/PTL and 3PL changes (listed as "verify").
- The current-day rules (M8, M32) cannot trigger on the fake clock (range ends 11 Dec); test with a range that ends today (12 Dec 2026) in the browser and with unit tests.

## 10. NavAI note

Phone-only presentation changes; no endpoint, metric or definition changes. NavAI: nothing to update unless M10 / M19 change an `api/*` file (they should not). `docs/PULSE_METRICS.md` item 38 ("Overall P&L: CM1 not available yet") and item 60 ("phone still shows the count-based change") become stale after M19 / M24 and should be reworded then; mention a canary redeploy only if connector files change.
