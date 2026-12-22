# Inventory tab: desktop audit (read-only)

Worktree `C:\wt-revamp`, branch `revamp/desktop`. Nothing in the app was edited. Desktop = viewport >= 1024px (`invMobile = bp.width < 1024 || isPhoneLandscape` in `src/InventoryPage.jsx`; 769-1023 gets `InvTabletBar`). Screenshots are 1440 wide, old layout (new-layout switch off), in `C:\wt-revamp-baseline\desktop\` (prefix `inventory_audit_`). Test clock was 12 Dec 2026 10:00 IST. Numbers quoted below are what the cached files showed then.

Abbreviations: DOI = days of inventory; RTD = ready-to-dispatch; WH = warehouse; SC = sub-category; BQ = BigQuery; SB = Supabase; "file:line" is approximate (+-10 lines).

How data was loaded for the audit:
- Health, Sales & Allocation, OOS: real static JSON from `public/` (hourly cache files).
- Inward: real data through the existing `api/inward.js` handler (read-only, NavAI-style secret path, so the non-admin payload, no Data-quality panel).
- Cost detail (COGS): could NOT load real data (needs Supabase via `/api/cogs-monthly`). Only the error state was captured; layout is described from code.

---

## 0. Page shell

### 0.1 Routes and sub-views

| Sub-view | URL | State | Sidebar label | Page title (Topnav) | Source |
|---|---|---|---|---|---|
| Health & overview (incl. Inventory detail, Cost detail) | `/inventory/inventory_health` | `invTab='health'` | Health & Overview | Inventory Health | `InventoryHealthPage.jsx` |
| Sales & Allocation | `/inventory/sales_allocation` | `invTab='sales'` | Sales & Allocation | Sales & Allocation | `SalesAllocationPage.jsx` |
| Inward | `/inventory/inward` | `invTab='inward'` | Inward | Inward | `InwardPage.jsx` |
| OOS loss | none (in-page swap, state `showOos`) | on Health | none | stays "Inventory Health" | `OosLossView.jsx` |

- Routing in `App.jsx` (~20859): `inventory_health` -> health, `sales_allocation` -> sales, else the segment itself.
- Health and Sales are always mounted (`display: contents` / `none`); Inward mounts only when active. Switching is therefore instant for Health/Sales.
- Switching sub-views: (a) sidebar hover submenu (`inventory_audit_nav_inventory_hover_submenu.png`), (b) three icon-only buttons (box, chart, inbox) at the top of the Filters popover on Health and Sales (tooltip labels only). Inward has no in-page switcher.
- Topnav date picker exists only for Sales and Inward (`onTopbarDateControl`). Health has no date control; its window comes from the sidebar-style "Avg Sale Window" 7d/15d/30d and its date range is synced to the Sales & Allocation range.
- Top-right text (Health): "Snapshot <asOf>" and "Latest sales <date>".

### 0.2 Access gating

| Rule | Effect |
|---|---|
| `hasInventoryAccess` (`App.jsx` ~20764) | Needed to see the Inventory nav at all |
| Admin (`allowedTabs == null`) | Everything incl. Cost detail, Unmapped-COGS export, Inward Data-quality panel |
| `inventory:detail` only (`showDetailOnly`) | Hides KPIs, Warehouse Health, pivot, slow/dead, cost; only the Inventory Detail table |
| `inventory:sales` | Sales & Allocation |
| `inventory:inward` (`hasInward`) | Inward; also allowed by `inventory`, `inventory:detail`, `inventory:sales` grants (server `authorizeInward`). A member with ONLY inward access is redirected to the Inward tab |
| `inventory:cost` | Cost detail card (bottom of Health). Not granted to `asha`/`rohan` test members (`inventory_audit_health_member_view.png` shows no cost card) |
| Inward 403 | "No access to Inward" card |
| NavAI | `api/inward.js` accepts `x-navai-secret` (`NAVAI_API_SECRET`, >= 32 chars) as a non-admin read |

### 0.3 Data freshness and fallbacks

| Page | Source | Freshness rule |
|---|---|---|
| Health | `/inv-data-7d.json`, `-15d`, `-30d` (via `useStaticInv`), written hourly by GitHub Action `generate-inv-cache.mjs` and committed | Fresh only if `asOf` within 2 h, else POST `/api/inventory` (Supabase-backed fallback, 9 parallel queries). `public/inv-data.json` is an old file (2026-07-28) not used by this page |
| Sales & Allocation | `/sales-alloc-data.json` (rawRows 1 Apr - 12 Dec 2026, 256 days, columnar) or `/api/sales-allocation` | Usable if `asOf` within 30 days. Date/filter changes inside the file's window are client-side (instant); outside it falls back to the API (600 ms debounce) |
| Inward | POST `/api/inward` per (dates, filters), 300 ms debounce | Server caches 15 min per range, filters applied in JS on cached rows. Stock / avg sale / DOI reused from the Health 7d feed. `public/inward-data.json` exists but the page does not read it |
| OOS | `/oos-data.json` | Valid if under 3 h old, else POST `/api/inventory-oos` (1 h server cache, BQ `production.historical_inventory_till_date_UC`, SQL in `api/data/inventory_oos.sql`) |
| Cost detail | POST `/api/cogs-monthly` (SB table `product_cogs_monthly`, last 6 months through current) | live per load |

Two snapshot times appear on Health: the header "Snapshot 12 Dec 2026, 10:48 am" (`asOf`) and the Filters popover line "Snapshot updated 12 Dec, 03:44 am" (`lastSnapshotUpdated`). They are different fields and differ by hours.

---

## 1. Definitions that must stay identical in any redesign

Source: `api/_inventory_shared.js`, `scripts/generate-inv-cache.mjs`.

| Item | Rule |
|---|---|
| DOI bands | `critical:2, low:15, sufficient:45` |
| Stock status | invt = 0 -> Out of Stock; isDead -> Dead / No Sale; avgSale = 0 -> No Demand; DOI <= 2 Critical; <= 15 Low; <= 45 Sufficient; else Excess |
| Dead SKU | total stock > 0 AND no sale in trailing 90 d AND not a new launch (<= 90 d from `SKU_First_Sales_Date`) |
| DOI | `floor(totalInvt / ceil(max(avgSale, orderAllocation)))`; null when stock > 0 and denominator 0 |
| Avg sale | `ceil(rawQty / windowDays)` per (SKU, nearest-WH location). B2C = channels mapped "B2C Order" or unmapped in `channel_desc`. "Total Avg Sale" = B2C + B2B + PO + unmapped |
| Order allocation | units shipped from facilities of a location / window days |
| Total inventory | RTD + Raw + Raw Blocked; raw SKUs scaled by pack qty |
| RTD Level | rtd / avgSale < 2 -> Low else Sufficient (avgSale 0: Low if no RTD) |
| Stock facilities | Regular + Live only (`isStockFacility`, 10 Dec 2026; "Other Facilities" view removed). Pseudo-SKUs containing COUP / DFA excluded. `SHELF_SPLIT_FACILITIES` (Vadgaon_OPS, Frido_Sudhawadi, Vadgaon_Mobility) use pre-computed RTD/Raw/Blocked from shelf names |
| Warehouse Health | only locations with a Regular facility (DEL excluded); pivot columns limited to PNQ, GGN, BLR, MUM, KOL, HYD, CHN |
| Slow / Dead SC cards | `DEAD_STOCK_DOI=200`, `SLOW_MOVING_DOI=45`, `SUBCAT_QTY_FLOOR=50`; SC with total > 50 units, names starting "sparepart" excluded; notBeingSold = avgSale <= 0. Dead = (notBeingSold && invt > 200) or DOI > 200. Slow = notBeingSold or DOI > 45. UI also hides category "Spare Parts" from both (2026-10-26). Always company-wide |
| Status colours (`IC.status`) | Critical #d03b3b, Low #c98500, Sufficient #199e70, Excess #3987e5, Dead/No Sale #4a5a52, No Demand #9085e9, Out of Stock #6f7d75. KPI DOI red when <= 15. Allocation %: < 90 red, > 110 blue, else green |
| OOS loss | `min(daysOOS,180) x avgDailySale x ASP`; `MIN_WINDOW_DAYS=14`, `WINDOW_DAYS=180`; avgDailySale = B2C units in longest unbroken in-stock run / run length, fallback 180-day avg if run < 14 d; ASP incl. GST, 180 d, all platforms, cancelled excluded; never-in-stock SKUs excluded; ageing buckets 1-7, 8-15, 16-30, 31-60, 60+ |
| OOS since | Day after last D2C sale if D2C sold on 20+ of the prior 30 days and then went silent longer than usual gap (min 3 d); else day after last in-stock snapshot. The API also computes loss-till-restock (lead time) but it is not shown |
| COGS | Per SKU the latest month with cogs > 0. Mapped = own COGS; "Sub-cat avg" = mean of that SC's latest SKU COGS; Missing = not valued. Inventory value = COGS/unit x total invt |
| Inward | Finished goods only; Domestic/Import (3rd party) + Inhouse count; internal transfers excluded; pack-adjusted; SKU master only; GRN floor Apr-25; max range 800 days |

---

## 2. Health & overview (`inventory_audit_health_default.png`, full page ~2,380px tall at 900px viewport)

### 2.1 Top bar and Filters

| Item | Where | Behaviour |
|---|---|---|
| "OOS loss" button | `InventoryHealthPage.jsx` header | title "Out-of-stock SKUs: days out, avg daily sale, ASP and the sale lost"; swaps in the OOS view (section 4) |
| "Filters" + count badge | `InvFilterPopover` | 248px popover, max-height 70vh, scrolls (`..._filters_popover.png`, `..._scrolled.png`, `..._active.png`) |
| Popover order | | switcher icons; snapshot lines; Location tiles; Stock Status tiles (Out of Stock, Critical, Low, Sufficient, Excess, Dead/No Sale, No Demand); Website Status (Live / Stock Out); Avg Sale Window 7d/15d/30d; Facility (Regular only); Category, Sub-category, Product ID (staged draft, Select all / Apply / Clear; `..._category_dropdown.png`); "Clear all" |
| Filter scope | `invData` useMemo (~574) | category, SC, stock status, RTD level, product, location, facility, facility type, all client-side; recomputes KPI summary, locations, status breakdown, lead-time risk. Window change swaps the whole feed file |
| Preset | Overview alert rows | can set `stockStatus` or `scrollTo` (dead stock anchor `id="inv-dead-stock"`) |

### 2.2 KPI row (7 tiles, `KpiCarousel`)

Total Inventory (9.88L), RTD (2.26L), RAW (6.69L), Blocked RAW (92.7K), Avg Sale B2C (10.5K/day), Total Avg Sale (15.2K/day), Days of Inventory (69, red <= 15). Inventory tiles use `regularSummary` from regular SKUs; avg sale and DOI use `data.summary`. Tiles respond to all filters.

### 2.3 Warehouse Health

"Warehouse Health N locations", one `WarehouseCard` per location (carousel): status chip, units, DOI, RTD/RAW bar, Avg Sale, Allocation %. Locations only narrow by the Location filter; they do not narrow by status (see 2.8).

### 2.4 Inventory Detail card (~1377)

| Item | Behaviour |
|---|---|
| Header | "N of M SKUs" (4,620 total), RTD Level multiselect (`..._rtd_level_dropdown.png`), search (250 ms debounce; sku, category, SC), "Columns (n hidden)" menu, "Reset columns", Export CSV |
| Columns (11) | Category, Sub-category, Product ID, RTD Invt, RAW Invt, RAW Blocked, Total Invt, Avg Sale (B2C), DOI, Status, Website Status |
| Interaction | click header = sort (default Avg Sale desc); drag header = reorder within group; drag right edge = resize; drag edge to 0 = hide (hint only in th title; `..._column_hidden.png`) |
| Rows | all 4,620 rendered (`useVirtual=false`), inner scroll max-height 58vh. Row click expands per-location rows (`..._row_expanded.png`) |
| Total row | sticky; sums visible rows; DOI = floor(sum invt / ceil(max(sumAvg, sumAlloc))) |
| Website Status | badge: Live with warehouse Critical/OOS = red; Stock Out while warehouse healthy = orange |
| Export | one row per (SKU, location) (`DETAIL_EXPORT_COLS`) |

### 2.5 Location-Wise Inventory & Avg Sale (`PivotTable`)

Tree category > SC > SKU; per-location Inventory | Avg Sale pairs for PNQ, GGN, BLR, MUM, KOL, HYD, CHN, "Total Invt / Sale", Grand Total; search; Export CSV. Company-wide, ignores sidebar filters (`..._expanded_pivot_slow.png`).

### 2.6 Slow Moving and Dead Stock cards (`SubCatStockTable`)

Two sortable expandable SC tables, each with search and Export. Company-wide. Dead is a subset of Slow (overlapping lists).

### 2.7 Cost detail (`InventoryCostTable.jsx`, bottom of Health, gated `inventory:cost`)

Not loaded with real data. From code:
- Title "Inventory Cost Detail"; note "N SKUs - <rate label> - n not valued". Rate label shows carried-forward info (`cogsRateLabel`, ⓘ).
- Controls: Search SKU; "Category" multiselect (Slow Moving, Dead Stock, plus statuses present); admin-only "Unmapped COGS (n)" export (title "SKUs in this table with no COGS of their own (admin only)"); Export CSV (`COST_EXPORT_COLS`).
- Columns: Category, Sub-category, Product ID, COGS/unit, Total Invt, Avg Sale (B2C), Total Inv Value, DOI, Status, COGS chip (Mapped / Sub-cat avg / Missing, tooltips).
- 300 rows at a time with "Show N more"; max-height 520; sticky Total footer ("n avg - n missing" or "all mapped").
- Error state (captured): "Could not load COGS (cogs-monthly 503). Cost values need the COGS table."

### 2.8 What it does badly (Health)

1. Scoping is inconsistent and unstated. With PNQ + Critical + Low (`..._filtered_pnq_critical_low.png`) the KPIs show 10.4K units / DOI 3 but the PNQ Warehouse Health card still shows 4.83L. Pivot, Slow, Dead are always company-wide with no on-screen note.
2. Sub-view switcher is icon-only and buried at the top of the Filters popover; absent on Inward.
3. Category, Sub-category, Product ID, Facility are below the fold in the 70vh popover.
4. Column hide is a hidden gesture (drag seam to 0). A code comment mentions a right-click menu that does not exist. Sort and drag have no visible affordance.
5. Nested scrolling: page scroll plus 58vh (detail) plus 520px (cost) inner scrollers.
6. Cost detail is the last block, after Slow and Dead; easy to miss.
7. "1 locations" caption, and a single card stretches full width when one location is selected.
8. Two different snapshot times (see 0.3).
9. At 1100px (`..._health_1100.png`): Status and Website columns clip off the right, "AVG SALE (B2C" truncates, pivot headers overlap, warehouse card labels truncate.
10. Dead and Slow lists overlap.

---

## 3. Sales & Allocation (`..._sales_alloc_default.png`, `..._viewport.png`)

### 3.1 Controls

| Item | Behaviour |
|---|---|
| Date range | Topnav `DateRangePicker` (`..._date_picker.png`), presets Today, Yesterday, Last 7 Days, Last 15 Days, MTD, Last Month, Last Quarter, YTD, Last FY, Custom Range; Refresh button. Default 7 days (5-11 Dec) |
| Filters | NONE on desktop. `FilterSidebar` (Category, SC, Product ID, Channel, Sales Type, Facility, Region, "Compare to previous period", Clear all) renders only when `isMobile`. The filters object exists but the desktop Topnav never renders it. So filters and previous-period compare are unreachable on desktop |
| Header text | "Data source: Unicommerce - Snapshot <asOf>", "Latest sales <date>" |

### 3.2 Blocks

| Block | Content | Notes |
|---|---|---|
| 6 KPI tiles | Revenue (Rs 10.01Cr), Units Sold (1.00L), Avg Selling Price (Rs 1.0K), Fill Rate (47%; nearest-WH-correct units / total units, green >= 90%), Momentum (-38%; first vs last day), Sales Type Mix (85% B2C, 4% B2B, 11% PO) | Revenue/Units "vs previous period" ChangeBadge lines exist only if `previousPeriod` is set, which needs the unreachable compare checkbox, so no deltas show |
| Sales Trend | Dual-axis: Units area (left) + Revenue line (right); Daily/Weekly/Monthly `PillToggle`; Export CSV; custom tooltip with units, revenue, ASP (`..._trend_weekly_30d.png`) | No legend |
| 3-column row (`inv-3col-row`, 0.85fr/0.85fr/1fr, fixed card height 270) | Location-Wise Sales vs Allocation (clustered bars; "sales/allocation"; "% of total" of allocation; legend "Sales (region demand)", "Allocation (shipped from here)"); Channel-Wise Sales (`channelSales2`, Revenue/Units, default Units); Category Contribution (top 12, Revenue/Units, default Units) | |
| Top Products (height 380) | SKU / Sub-cat / Category, Revenue/Units, Channel multiselect (`..._top_products_channel_dropdown.png`); ranked list with scroll | |
| Drastic Sales Change | search, Channel multiselect, Export CSV; SKU/SC/Category; Risers/Fallers; Units/Revenue; "Last vs 2nd-last day" / "Last vs 7th-last day"; columns Before, Now, Change % (`..._movers_fallers_sku_7th.png`) | |
| Product-Wise Sales Matrix | search, Channel multiselect, Units/Revenue, Date/Week/Month, Export CSV; category > SC > SKU expandable; sticky Product and Total columns; Grand Total; max-height 480 (`..._matrix_expanded_week.png`) | Hidden on mobile. Week columns labelled by week start |

### 3.3 What it does badly

1. No visible desktop filter control; compare-to-previous unreachable; KPI deltas never appear.
2. Trend chart has no legend; two unlabeled axes.
3. Revenue is the headline KPI but Channel and Category bars default to Units.
4. Drastic Sales Change at SKU / 7th-day level gives noisy -100% rows on 1-3 units.
5. Week buckets labelled by start date, partial weeks not flagged.
6. Fill Rate 47% shown with no definition tooltip on the tile.
7. Three fixed-height cards (270/380) inside a long page; inner scrolls again.
8. At 1100px (`..._sales_alloc_1100.png`) the 3-column row compresses.

---

## 4. OOS loss view (`..._oos_viewport.png`, `..._oos_cross_filtered.png`, `..._oos_back_to_health_state.png`)

Reached from the "OOS loss" button on Health. In-page swap, no URL, topbar title unchanged; Health stays mounted.

| Item | Behaviour |
|---|---|
| Header | "Inventory Health" back button, title "Out-of-stock loss", subtitle "SKUs with no stock in live warehouses today that sold in the last 180 days", "OOS days counted to <asOf>" (title: "Days out of stock and in-stock runs come from the daily stock history, which is updated once a day"), "Latest sales" |
| 5 KPI tiles | Loss of sale opportunity (Rs 93.05L), SKUs out of stock (134), Loss per day (Rs 5.56L), Avg ASP (Rs 9,079), Avg days OOS (22; longest 157 d) |
| Loss by category | top 8 bars; click to filter |
| Stock-out ageing | 5 vertical bars (1-7, 8-15, 16-30, 31-60, 60+); click to filter |
| Cross filter | bars + category multiselect + search all combine (hint only in card note) |
| SKU detail | 62vh scroll. Columns: Category, SKU (+ SC), No. of days OOS (>= 30 red, >= 7 amber, "180+" if never in stock), Avg daily sale, ASP, Loss of sale opportunity, Loss/day, OOS since (+ tag "stock" or "D2C sales stop"), Sales window, Last sale |
| Header tooltips (title attrs, `TIPS`) | daysOos "Calendar days since OOS since (capped at 180)"; oosSince "Day after the last Shopify D2C sale when the SKU had been selling continuously (D2C orders on 20+ of 30 days) and then went silent for longer than its usual gap (at least 3 days); otherwise the day after it last had stock in a live warehouse"; avgDailySale "B2C units per day during the longest unbroken in-stock run of the last 180 days. Runs under 14 days fall back to the 180-day average - see Sales window"; asp "Average selling price (incl. GST), last 180 days, all platforms, cancelled orders excluded"; lossToDate "Days OOS x avg daily sale x ASP"; dailyLoss "Avg daily sale x ASP - what each further day out of stock costs" |
| Export | `OOS_EXPORT_COLS`, file `oos_loss_<asOf>.csv` |

Badly: no URL or title change (cannot be linked or bookmarked, browser back leaves Inventory); cross-filter by clicking bars is undiscoverable; tooltips are title attributes only; loss-till-restock is computed but not shown; day counts update only once a day.

---

## 5. Inward (`..._inward_default.png`, `..._inward_viewport.png`)

### 5.1 Controls

| Item | Behaviour |
|---|---|
| Date range | Topnav picker (same presets), default 1-12 Dec 2026 |
| Range line | "1-12 Dec 2026 - up/down vs 19-30 Nov 2026" plus "updating..." |
| Info tip | "i" popover: "Inward / sales above 1 = stock building." + `meta.notes` + "Finished goods only - N units of raw material / packaging / unresolved SKUs not shown" (`..._info_tip.png`) |
| Filters button | popover: Search SKU (400 ms debounce), Warehouse, Source type, Vendor, Category, Sub-category, Clear all (`..._filters_popover.png`). Removable "Filtered:" chips below |

### 5.2 Blocks

| Block | Content |
|---|---|
| 7 KPI tiles (`KpiDesk`, definition in title attr, arrow vs previous period) | Inward units 2,03,493 ("3rd-party (Domestic/Import) + Inhouse units received in GRNs (pack-adjusted), SKUs in the SKU master only. Internal transfers are excluded."); GRNs 345 ("Distinct GRN codes in the period."); SKUs received 620 ("Distinct SKUs received."); Active vendors 49 ("Vendors (unified name) with at least one GRN."); Inward / sales 0.98x ("Inward units (3rd-party + Inhouse) / sales units (B2C+B2B+PO) in the same period. Above 1 = stock building."); Rejection % 0.0% ("Rejected units / (received + rejected) in the period, 3rd-party + Inhouse only." lower is better); New SKUs 49 ("SKUs whose first-ever inward GRN (since Apr-25) falls inside the selected date range - not just 'not received last period'. Dynamic to any range picked.") |
| Inward trend | LineChart: Total inward, Total sales, Inward/sales (dashed, right axis); grain Auto/Daily/Weekly/Monthly (`..._trend_monthly.png`); tooltip with by-source split |
| Source mix | cards Domestic / Import / Inhouse / Unmapped (units, share, GRNs, avg units/GRN); click toggles the sourceType filter (`..._source_import_filtered.png`). Side by side with trend when width >= 1280 (1.65fr / 1fr), else stacked |
| Vendor performance | 6 columns, fixed height 440, total row, search, Export; row click opens drill-down |
| SKU detail | "By SKU" / "By sub-category" toggle (`..._sku_by_subcat.png`), 7 columns, search, Export; row click opens drill-down; SC view recomputes DOI = floor(sum stock / sum avg sale) |
| Product master | 10 columns, all SKUs, independent of range |
| Vendor master | 8 columns, lifetime since Apr-25 (178 vendors); row click opens vendor drill |
| Data quality (admin only, collapsed) | SKUs not in master; vendors not in mapping; zero/negative qty; "Export full GRN detail (CSV)" (`dq_export`). Not captured (admin payload not available locally) |
| Footer | "Source: Unicommerce GRNs (refined), SKUs resolved through the SKU master - last GRN ... - last sale ... - stock as of ..." |
| Drill modal `LastGrnDrill` | portal, 520px, Esc closes; last 10 distinct GRN days (Date / Units / GRNs) plus full history; vendor mode adds "SKUs supplied - <range>"; SKU / SC modes show vendor line (`..._vendor_drill_modal.png`, `..._sku_drill_modal.png`) |

Tables use `InwardTable`: sortable, sticky header, fixedHeight 440, overflow-x auto.

### 5.3 What it does badly

1. "Inward units" KPI value truncated ("2,03,...") at 1440.
2. Vendor performance clips the last column ("LAST" shows "12 D"); SKU detail clips DOI and Last inward; Product master clips the 10th column. Horizontal scroll is not obvious.
3. Filters popover opens clipped off the right edge ("Search SKU..." cut).
4. SC-view total row has a blank label.
5. Trend legend has three lines but no axis labels (units left, x ratio right).
6. No in-page sub-tab switcher.
7. Five stacked 440px tables with inner scroll; page is very long.
8. Product master and Vendor master are reference lists, not range-dependent, mixed in with range analytics.
9. 1100px (`..._inward_1100.png`) compounds all of the clipping.

---

## 6. Caveats to carry into design

- Everything on Health is a snapshot from an hourly commit; if the cache is older than 2 h the page silently switches to the live Supabase path (can be slower and may differ slightly).
- Sales & Allocation falls back to the API when the range leaves the static window or the file is older than 30 days.
- Facility exclusions: only Regular + Live facilities count toward stock; DEL not a Warehouse Health location; spare parts hidden from Slow/Dead cards.
- OOS days update once a day; sales to "Latest sales".
- Inward is range-driven and uses the Health 7d feed for stock, avg sale and DOI regardless of the Inward date range.
- Cost detail values depend on SB `product_cogs_monthly`; "Sub-cat avg" rows are estimates and must stay labelled.

## 7. Screenshot index (38 files, all `inventory_audit_<name>.png`)

health: default, filters_popover, filters_popover_scrolled, filters_popover_active, filters_category_dropdown, filtered_pnq_critical, filtered_pnq_critical_low, detail_row_expanded, detail_column_hidden, rtd_level_dropdown, expanded_pivot_slow, member_view, 1100. oos: viewport, cross_filtered, cross_filtered_viewport, back_to_health_state. sales_alloc: viewport, default, date_picker, 30d_viewport (actually applied Last 15 Days), trend_weekly_30d, top_products_channel_dropdown, movers_fallers_sku_7th, matrix_expanded_week, after_interactions, 1100. inward: viewport, default, info_tip, filters_popover, source_import_filtered, sku_by_subcat, vendor_drill_modal, sku_drill_modal, trend_monthly, 1100. nav: inventory_hover_submenu.

Not captured: real Cost detail table, Health with 30d window, Inward Data-quality panel, `inventory:detail`-only view, `/api/inventory` fallback state.

## 8. Open questions for the owner

1. Should Sales & Allocation get a visible desktop Filters control and a "compare to previous period" option (KPI deltas currently never show)?
2. Should the sub-view switcher move out of the Filters popover into a visible tab bar?
3. Should Warehouse Health, the pivot, and the Slow/Dead cards respond to filters, or stay company-wide with a visible note?
4. Should OOS loss get its own route or tab (linkable, back-button friendly)?
5. Where should Cost detail sit, given it is gated and currently the last block?
6. Which Inward tables are essential on desktop: Product master and Vendor master included, or moved elsewhere?
7. Which is the canonical snapshot time shown to users: `asOf` (page header) or `lastSnapshotUpdated` (popover)?
8. Default metric for Sales & Allocation bars: Revenue or Units?
9. Keep Drastic Sales Change as last-vs-2nd-last and last-vs-7th-last day, or add a minimum-units floor?
10. Should the Dead/Slow overlap be kept (Dead inside Slow)?
11. Should loss-till-restock (already computed in the OOS API) be shown?
