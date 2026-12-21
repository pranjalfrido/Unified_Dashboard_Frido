# Sales desktop — plan for the approved mockup (13 Dec 2026)

Status: **plan only, nothing built.** Waiting for Suraj's answers (section 5) before S2.
Sources read: `SALES_DESKTOP_BUILD_PROMPT.md`, `docs/responsive/mockups/sales_desktop_mockup.html` (opened at 1440, all 14 pages screenshotted to `C:\wt-revamp-baseline\mockup\`), `SALES_INTERACTIONS.md`, `DESKTOP_DESIGN_SYSTEM.md` §1c, §1d, §3, §8, §10.

## 0. Things that disagree (not picked silently)
1. Version labels: the file is named v17, its `<title>` says v16, `SALES_INTERACTIONS.md` says it is the companion to v14. I used the file as the look. Please confirm there is no newer one.
2. Interactions spec §0 says the right half of the date control is a **comparison picker** (previous period, same period last month, last year, custom) stored in a new `filters.compare`. Today the whole page is built on the previous period only. See question 1.
3. `DESKTOP_DESIGN_SYSTEM.md` §2 "Shape" (no border, beige) and §1d "Colours" (1 px border, `#eef2f0`) disagree; §1d says it replaces §2, so I follow §1d.
4. `SALES_INTERACTIONS.md` lists a "Comments" feature as not built; nothing in S2–S4 draws comment markers.

## 1. S1 versus the mockup
| | What |
|---|---|
| **Keeps** | One-number-per-metric definitions (AOV/ASP all channels, "6 channels: …" in the sub-line and ⓘ); Returns % change in points and its ⓘ breakdown; Daily avg net = net vs net; the "Filtered by" chips (restyled to the dashed strip, "from Overview" suffix added); sideways-scrolling tab strip with fade edges and active-in-view; the tests that Sales Overall = Overview for the same range; `useSalesPrev` (same previous period as the Overview). |
| **Changes** | Header (Overview-style: Updated pill, live pill, text Refresh) → §1c header: title + "● Live · updated …", split date control, icon Refresh, Alerts. Needs a `variant` on `DesktopHeader`; the Overview keeps today's header until S5. Tab strip → filled-green pills, logo + name, no numbers, Filters + Export at its right end (today they sit on a separate row). Hero card + 8 tiles → one headline card: big Gross + change pill, context line (orders · units · previous · MoM · YoY), December pace box, KPI row (Net, Orders, AOV, ASP, Returns %) with fine separators and no boxes, "Charting …" line, Daily ▾, chart. Chart: old smoothed chart → current solid green, comparison grey dashed, straight lines, best/lowest-day dots (> 25% from the daily average), partial today dashed. Tile label "Daily avg net" is no longer on Sales Overall (not in the KPI row); its definition stays in the tests. |
| **Removed** | Repeat rate, GST, Revenue at risk tiles; the customer payload fetch for Sales (I will delete the S1 effect in `App.jsx`; nothing else on the page needs it). |
| **New** | Sections below the headline: Channels table (Gross/Net), Top movers + "View all movers" modal, What sold? (Category mix + Best sellers), Where? (States map / Cities / City tier + Full table modal), The detail (Revenue by channel day by day, Category matrix), Data status strip, region/tier/state/city filters in the Filters popover, EBO exports, Cancellation % line. |

## 2. Where every control's data comes from today
✅ = field already in the `/api/bq` payload or a file the app already loads. ⚠ = a gap (see section 4).

| Control | Source |
|---|---|
| Header text "Live · updated" | `data.asOf` ✅ (amber dot when older than 7 h) |
| Date range left half | existing `DateRangePicker` ✅ |
| Date comparison right half | ⚠ question 1 |
| Channel pills, permissions | `allowedTabs`, existing `TABS` + `CHANNEL_LOGOS` ✅ |
| Filters popover: category, sub-category, SKU, payment, voucher, launch age | existing ✅ |
| Filters: region, city tier, state, city | already reach BigQuery through `buildBqExtra` ✅ (no new query); popover options from `regionRows`, `tierRows`, `stateMap`, `cityRows` ✅ |
| "Filtered by" strip | `activeSalesFilters` ✅ |
| Export (Overall: channel 3 sheets, matrix CSV, states & cities, full) | existing `handleAllExport` ✅ |
| Gross, Net, Orders, AOV, ASP, Returns % + change pills + "was …" | `totalRev`, `netRevenueCalc`, `nOrders`, `salesMetrics`, previous-period summary from `useSalesPrev` ✅ (Returns "limit 19.5%" from `DESKTOP_METRIC_TARGETS.returnPct`) |
| MoM / YoY | `momRev`, `yoyRev` ✅ |
| December pace | sales so far ÷ complete days × days in month; "vs Nov" from `sales-data-lastmonth.json` (the Overview's `RightColumn` already reads it) ✅; `month-totals.json` does not exist yet (not needed) |
| Chart (all 5 measures, Daily/Weekly/Monthly, tooltip) | `dailyArr` + `dailyRows()` (net uses each channel's own ratio, as the Overview) + `prevDailyArr` ✅ |
| Partial today | `todayIST()` + `completeDays()` already in `salesTrendData.js` ✅ (`isPartialDay` is not a field; computed) |
| Channels table, Gross/Net, "Not in the page total" Myntra row | `chMap`, `prevChMap`, `channelReturnPcts`; Overview `ChannelsTable` already does this with the adjustment row ✅ |
| Return % pill per channel limit | `returnPctByChannel` ✅ |
| Daily trend sparkline per channel | `dailyArr` ✅ |
| Top movers — Products / Categories | `subCatMap` vs `subCatPrevMap`, `catMap` vs `catPrevMap` ✅ |
| Top movers — **SKUs** | ⚠ Overall `skuRows` has no previous-period map (only channel payloads have `skuPrevMap`). See question 2 |
| Movers modal: search, channel filter, min change, 25/page, sort, CSV, ₹ and % change, Return % | ✅ for Products/Categories; Return % from `cancel_rev + rto_rev + cir_rev + return_rev` on `skuRows` ✅ |
| Movers modal: **daily trend** column | ⚠ question 3 |
| Category mix (two 100% bars, share change in pt, top product, 3 smallest folded) | `catMap/catPrevMap`, `subCatMap/subCatPrevMap`, top product from `skuRows` ✅ |
| Best sellers — Products | `subCatMap` ✅; change vs `subCatPrevMap` ✅ |
| Best sellers — SKUs (change %) | ⚠ same as SKU movers |
| States: tile map, region bar, top 8 | `stateMap`, `statePrevMap`, `regionRows` ✅. The tile-map layout (state → grid cell) is a static table I add; no data |
| Cities bubbles + top 6, City tier | `cityRows`, `cityPrevMap`, `tierRows` ✅ (tier previous period: verify in S2; if missing, change pill hidden for tier, not guessed) |
| Full table modal | existing `ShopifyGeoRichTable` data ✅ |
| Revenue by channel, day by day | `dailyArr` (net: `_net` keys only where present, see BACKLOG) ✅ |
| Category revenue matrix | existing `FlatCategoryProductMatrix` (restyled only) ✅ |
| Data status strip | `asOf`, Overview `DataStatus` pattern, `estimatedDays`, `latestRealDate` ✅ |
| Channel tabs (S3): sub-channel toggles, banners, KPI sets, tables, movers, what sold, where, Returns card, return reasons, detail | per-tab `…Prev` maps already exist in `/api/bq` for Shopify, EBO, Amazon SC/VC, Flipkart, Blinkit, Instamart, Zepto, CRED, Firstcry, Myntra, Offline, International ✅. D2C/EBO Returns card rates ✅ from existing kpis. Per-category day-by-day on channel tabs and the matrix "▸ by date" use the existing `/api/cat-daily` ✅. I will verify each tab's fields as I build it and list any gap before building that tab |
| S4 Return analysis | existing `/api/return-analysis` (`topProductsPaymentType`, `monthlyTable`, `exchangeSkuDetail`, …) ✅; back-to-D2C restore uses existing `rememberSalesSpot` ✅ |

## 3. Build shape (so the plan is checkable)
- New code in `src/sales/desktop/`: header variant, pill strip, headline card (+ pace box, KPI row, chart), tables, movers + modal, what-sold, where (tile map), detail tables, data strip. Existing Overview components are reused where they already match (`ChannelsTable`, `Spark`, `delta`, `InfoTip`, `DataStatus`), with opt-in props only.
- Everything behind the admin "Use new layout" switch, ≥ 1024 px. Old Sales page code is not edited except to branch to the new components.
- One local commit per phase (S2, S3, S4, S5). After each phase: screenshots at 1024/1280/1440/1920, no horizontal overflow reported as `scrollWidth`, every control clicked once (pass/fail list), §8 checklist ticked, numbers parity table, mobile 36/36 with the agreed noise rule, no console errors.
- Tests: Sales Overall = Overview tiles (kept), channel rows + adjustment = Gross tile, mover lists sum to the category deltas, plus formula tests for the new calculations.

## 4. Verification with real data (item 6)
No mocked previous-period data any more. My plan: run the dev server against the real data **read-only**, the same way I did for logistics (SELECTs under your gcloud login through the scratchpad shim; no writes, no credential files opened by me). That gives the real current and previous-period payloads for 1–11 Dec and 20–30 Nov. For each tab I will give a table: Sales page vs Overview page vs baseline (`baseline-numbers.json` / the cached payload), for Gross, Net, orders, units, AOV, ASP, Returns %, per-channel rows. Fractional orders or 0.0% everywhere = stop and report. If you would rather I use only the cached `public/sales-data.json` (current period only, no previous period), say so; deltas then cannot be checked on real data.

## 5. Questions that need your answer before S2
1. **Comparison picker (right half of the date control).** Today everything compares with the previous period only (server-computed). "Same period last month / last year / custom" has to come from a second full `/api/bq` call for the other dates (existing query, different dates, no new SQL, but one more BigQuery run each time the choice changes, and every "vs" on the page must switch to it). Options: (a) build all four now; (b) build the control with "Previous period" only now and add the others later (the control draws only what works). Recommendation: (b) for S2, (a) in a later step.
2. **SKU movers and SKU best sellers on Overall.** Overall has no previous-period SKU map. Option: keep the previous-period `skuRows` from the second payload I already fetch for the previous period (no new SQL). Recommendation: yes, extend the stored previous-period summary.
3. **"Daily trend" column in the "All movers" modal.** No per-product / per-SKU daily series exists in any payload. It needs a **new BigQuery query** (revenue by day by sub-category and SKU), or the column is dropped from the modal. Recommendation: drop it for now (the modal keeps rank, name, category, this period, comparison, ₹ and % change, Return %). I will not write a new query without your OK.
4. **Delivered % KPI on Flipkart** (S3): "no colour, no target" per the spec; I will show it neutral unless you say otherwise.
5. Confirm the file to build from is the one in the repo (v17 file name; title says v16; spec says v14).

No other new queries are needed. Nothing in this plan changes an endpoint or a metric the NavAI connector uses.
