# Desktop Logistics audit (worktree C:\wt-revamp, branch revamp/desktop)

Scope: everything reachable from the sidebar "Logistics" item on desktop (viewport >= 1024 px, old layout, new-layout switch OFF): **Performance Analytics**, **Cost Analytics** (4 scopes: Overview, B2C, FTL/PTL, 3PL) and the two drill-down pages opened from Cost: **Courier Allocation** (from B2C) and **CN Received** (from Overview). Adjacent Documents pages (Logistics Bill Ledger, Logistics Credit Notes uploads) are NOT in this audit.

Line numbers: `src/App.jsx` unless a file is named (`LC` = `src/LogisticsCostPage.jsx`, `CA` = `src/CourierAllocationPage.jsx`, `CN` = `src/cn/CnReceivedPage.jsx`). Screenshots are in `C:\wt-revamp-baseline\desktop\` and named `logistics_audit_<view>.png`; they are 1440 px wide, collapsed icon rail, fake clock 12 Dec 2026 10:00 IST (so the default range is MTD = 1-11 Dec 2026). Full-page shots of tall pages were trimmed to real content height.

Abbreviations: "badge" = the green/red ▲/▼ % chip vs the previous period; "static file" = a pre-built `public/logistics-*.json` served from the CDN; "re-fetch" = a filter change that hits `/api/logistics`; "client" = filter applied in the browser to the data already loaded.

How the data was obtained for this audit: Performance and all four Cost scopes loaded REAL data from the repo's static files (`logistics-data-forward.json`, `logistics-data-reverse.json`, `logistics-data-cod/prepaid.json`, `logistics-cost-data.json`, all generated 12 Dec 2026 ~05:22-05:26 UTC). Courier Allocation and CN Received could NOT load locally (both need Supabase: allocation's API route reads the invoice ledger through `SUPABASE_URL`; CN Received calls `supabase.rpc("cn_received_summary")` from the browser). They are described from code only; their screenshots show the error state. No live BigQuery query was run beyond what the handlers would run (none was needed, the static files were accepted by the page).

---------------------------------------------------------------------------
## 0. Shell, navigation, access

### 0.1 Entry points and URLs
| Item | Where | Behaviour |
|---|---|---|
| Sidebar item "Logistics" | App.jsx 3521-3572 | Click goes to Performance (or Cost if the user has no Performance key). The two sub-pages are ONLY in a **hover flyout** (fixed popover to the right of the rail, 200 ms hide delay): "Performance Analytics", "Cost Analytics". There is no visible sub-nav on the page itself on desktop. Shot: `logistics_audit_nav_flyout.png` |
| Sidebar highlight | 3537 | Stays active on `logistics`, `logistics-cost`, `courier-allocation`, `cn-received` |
| URLs | 20854-20858 | `/logistics` and `/logistics/performance_analytics` = Performance; `/logistics/cost_analytics` (legacy `/logistics/cost`) = Cost; `/logistics/courier_allocation`; `/logistics/cn_received`. Cost scope (Overview/B2C/FTL/PTL/3PL) is NOT in the URL; it is component state |
| Topnav title | 5065 | Performance Analytics / Cost Analytics / Courier Allocation / CN Received |
| Top-right of Performance | Topnav 5322-5342 | Live-users pill ("live", admin only), Feedback, bell, global **DateRangePicker** (+ Refresh), **Filters** popover. |
| Top-right of Cost / Allocation / CN | 5322 | NO global date picker (page list excludes `logistics-cost`, `courier-allocation`, `cn-received`); Cost has its own month picker, Allocation a lookback select, CN its own month picker |
| Below 1024 px | 493-495 | Performance renders `PerfMobile`; Cost renders the `Cost*Mobile` cards. Not part of this audit |

### 0.2 Permissions
| Key | Gates |
|---|---|
| `logistics` | Performance page + `/logistics-data*.json` + `/api/returns` (`api/_permissionMap.js` 19-20, 106-107) |
| `logistics:cost` (all) / `logistics:cost:all`, `:b2c`, `:b2b`, `:tpl` | Cost page (`hasCostAccess` 20759); each scope tab is hidden if its own key is missing (LC 6858). Default landing scope for a restricted user: all > b2c > b2b (3526) |
| Courier Allocation, CN Received | No keys of their own: gated by `hasCostAccess` (20990-20991). The "Allocation" button shows only on B2C, "CN Received" only on Overview |
| Actions | `fileClaim`, `updateClaim`, `invalidate` on `/api/logistics-cost` are admin only (`_permissionMap.js` 81); no UI for claims is visible now (Recoverable section is hidden, see 3.2) |

### 0.3 Data sources at a glance
| View | Primary source | Fallback / live |
|---|---|---|
| Performance | static file chosen by direction + payment (see 1.3); each file holds `current` + `previous` period | `POST /api/logistics` (BigQuery, `Clickpost_Shipment_Tracking_Report`, 5-min server cache) when a geo/weight/category filter is set or the file is older than 7 h or its range differs from the picker |
| Performance returns block | `POST /api/returns` (always fetched on date change, but the block is hidden, 1.9) | - |
| Cost (all 4 scopes) | `public/logistics-cost-data.json` (23 MB, accepted if < 48 h old, only with default filters and no cube yet) | `POST /api/logistics-cost` (Supabase invoice ledger + aggregates) with `{...filters, scope}`; `action:'rawExport'` for the raw CSV |
| Courier Allocation | `POST /api/courier-allocation {lookbackDays}` (Clickpost in BigQuery joined to `logistics_invoices_b2c` in Supabase; 10-min server cache; first load 30-60 s) | - |
| CN Received | browser calls Supabase RPC `cn_received_summary` | - |

---------------------------------------------------------------------------
## 1. PERFORMANCE ANALYTICS (`LogisticsPage` 451-3330)

Screens: `logistics_audit_perf_default.png` (full page, Forward, 1-11 Dec), `..._perf_default_viewport.png` (first 900 px), `..._perf_reverse.png` (Reverse direction), plus state shots named below.

### 1.1 Page structure (single scroll column, no tabs)
Order top to bottom, all inside one scroll div (`overflow:auto; padding 16px 20px; gap 14`, 1085):
1. KPI hero + 10 KPI cards (1128-1157)
2. Section "Monthly Trend": 2 charts (1169)
3. Section "Courier Performance": Courier-wise Breakdown table (1324)
4. Section "TAT Bucket Analysis": 4 tables (2405)
5. (hidden) Pickup Ageing (2624)
6. Section "Weight Based Analysis": 2 cards (2750)
7. Section "Geographic": 3 cards (2852)
8. Section "RTO Analysis": 2 tables + RTO Reasons chart (2901)
9. Section "NDR Analysis": 1 table (3065)
10. (hidden, `{false && ...}`) Returns & Exchange Analytics (3186)
11. A "Payment Analytics" block was removed (returns `null`, 2073).

Section titles (`LSectionTitle` 354): tiny 10 px uppercase label with a ▼ caret and a hairline; the whole row collapses the section (`secCollapsed`; screenshot `..._perf_section_collapsed.png`). Collapse state is not persisted. Affordance is weak (9 px caret).

### 1.2 Filters (top-right "Filters" popover, content = `filterSidebarContent` ~985-1030, shell `FilterIconPopover` 15915)
Badge on the button = count of array filters + payment etc. (`lActiveCount` 976, excludes direction and Regular/SDD-NDD). Popover is 220 px wide, scrolls internally; the 11-courier list pushes the geographic dropdowns below the fold (shots `..._perf_filters_open.png`, `..._perf_filters_open_scrolled.png`, `..._perf_filters_pickupstate_dropdown.png`).
| Control | Options | Effect | Refetch or client |
|---|---|---|---|
| Courier Partner (multi chip list with logos) | `COURIERS` (134): Bluedart, Delhivery, Delhivery NDD, Ekart, ElasticRun, Safexpress, Shadowfax, Shiprocket, Skye Air, Swift, Urbane Bolt (+ "Clear" when set) | filters every courier-keyed array | **client** |
| Courier Direction | Forward (default) / Reverse; clicking the active one sets `all` | picks the static file; `all` = `/logistics-data.json` | **static file swap** (live API if file stale) |
| Shipment Type | Regular / SDD/NDD (label is "Shipment Type" but sits under a second row) | NDD set = Delhivery NDD, Skye Air, Urbane Bolt, ElasticRun (665) | **client** |
| Pickup State, Drop State, Drop City | multi-select from `data.filterOpts.pickup_states / drop_states / drop_cities` (`LMultiDropdown` 261) | sent to API as `pickupState/dropState/dropCity` | **live re-fetch** (static files are skipped when any geo/weight filter is set, 537) |
| Payment | COD, Prepaid | one selected = payment static file; both = no filter. Also hides the COD/Prepaid toggles inside the breakdown table | static file swap; client for the byPayment rows |
| Category, Sub-category | multi, options from `filterOpts.categories / sub_categories` (category clears sub-category) | sent as `category/subCategory` | **live re-fetch** |
| Weight Slab | 0-500g, 500g-1kg, 1-2kg, 2-5kg, 5-10kg, 10-20kg, 20-50kg, 50kg+ | sent as `weightSlabs` | **live re-fetch** |
| "✕ Clear All" | clears the geo/payment/category/slab arrays (not courier or direction) | | |
| `zone` filter | exists in state (`lFilters.zone`) and in the client filter (673) but **there is NO control for it** on the desktop popover | | client (dead) |
Notes: the filter state is lifted to `App` (21103) so it survives tab switches and feeds the mobile sheet. While any of courier / category / sub-category is set, the Zone / Facility / Month views of the breakdown table are disabled (tooltip "Clear courier/category filters to use this view", 1348) and the page snaps back to Courier view (498). Client-side courier/SDD-NDD/zone filtering recomputes `kpis` from `byCourier` rows, so numbers can differ slightly from a live API call with the same filter (comment 680).
Category / geo / weight re-fetch cost: two BigQuery calls (current + previous period, 592-593), each 6-20 s.

### 1.3 Date control and data selection
| Item | Behaviour |
|---|---|
| DateRangePicker (3754) | presets Today, Yesterday, Last 7 Days, Last 15 Days, **MTD (default, 1st to yesterday)**, Last Month, Last Quarter, YTD, Last FY, Custom Range; two-month calendar; Cancel/Apply; Refresh button next to it (reloads Logistics via `logisticsFilterUI.onRefresh`, 5326). Shot `..._perf_datepicker.png` |
| Static file name (527-536) | `logistics-data-<forward\|reverse>-<cod\|prepaid>.json`, `logistics-data-<cod\|prepaid>.json`, `logistics-data-<forward\|reverse>.json` or `logistics-data.json` (direction `all`) |
| Static file accepted only if (547) | `asOf` <= 7 h old AND `dateRange` equals the picker range exactly AND not `_placeholder`. The files are an MTD snapshot (start = 1st, end = yesterday) so any other range goes live to BigQuery |
| Previous period | `previous` in the file = same number of days immediately before (generate-logistics-cache.mjs 28-33); live path fires a second request. Feeds every badge |
| Saved copy | last response is saved to `localStorage logistics_stale_v3` and shown if the API fails for the same range |
| COD / Prepaid prefetch | when no payment/geo/category filter, the page also loads the COD and Prepaid files in parallel for the breakdown table's COD / Prepaid toggle |

### 1.4 KPI row (1128-1157). Shots: `..._perf_default_viewport.png`
Hero (left, 1.5fr) + 2x5 grid (right, 5fr). No tooltips and no ⓘ anywhere on the KPI row; the definition is in the small grey sub-line only. Badge = % change vs previous period via `LKpiCard` (324); green/red; `invertColor` for "lower is better"; no badge when |change| >= 999% or previous is 0 / missing.
| Card | Value formula (from `k` = `data.kpis`) | Sub-line | invert |
|---|---|---|---|
| Hero "Total Shipments" | `total_shipments` + badge, area sparkline of `trendData.total` (daily), "GMV: <total_value> (Cr/L)", "<delivered %> Delivered · <rto %> RTO" (RTO % turns red above 15%) | - | no |
| Total Attempted | `total_ofd_attempts` (fmtBig) | "% of total" = attempted / total | no |
| Z-RTO | `z_rto` (RTO with 0 OFD attempts) | "% of total" | yes |
| FASR % (of att.) | `delivered_1attempt / total_ofd_attempts` | "% of total" = delivered_1attempt / total | no |
| RASR % (of att.) | `delivered_multi / total_ofd_attempts` | "% of total" | no |
| Multi-Att Del | `delivered_multi` | "% of total" | no |
| Avg Processing | `avg_processing` days (d1) | "Order → AWB" | yes |
| Avg Pickup TAT | `avg_pickup` | "AWB → pickup" | yes |
| Avg In-Transit | `avg_intransit` | "Pickup → delivery" | yes |
| Avg Fulfilment | `avg_fulfilment` | "Order → delivery" | yes |
| Avg RTO TAT | `avg_rto_tat` | "RTO marked → RTO delivered" | yes |
Definitions that MUST stay identical (SQL in `api/logistics.js` 198-235; same SQL in `scripts/generate-logistics-cache.mjs`): Forward stages Order → AWB (order_date to shipment `created_at`, 0-10 d), AWB → pickup (timestamps, 0-10 d), Pickup → delivery (timestamps, 0-20 d), Order → delivery (dates, 0-20 d); RTO leg RTO mark date → RTO-Delivered (`latest_timestamp`, 0-20 d); RVP/Reverse numbers use `shipment_type='Reverse'` only. Status mapping (`unified_status`, api 132-146) and courier grouping (api 148-163: "Delhivery NDD" = Delhivery AWBs starting 5448) must not change. Unused leftovers: a 7-card `tatKpis` set and a 6-card `qKpis` set and a 4-card `ageingKpis` set are built (2265-2292) but never rendered; the "Smart Alerts" list (`alerts` 888) is computed but not rendered on this page (it feeds nothing visible here).
Observed (shots): Z-RTO "▼ 19.7%" is green (fewer is good); "AVG PROCESSING 0.8d ▲ 0.0%" is red because the change rounds to 0.0 but is positive. Values use a monospace-looking heavy font ("98,421", "0.8d") that renders `0` with a slash-like glyph, hard to read at 14 px.

### 1.5 Monthly Trend section (1169-1322) = 2 chart cards, 1fr 1fr
| Card | Contents | Controls | Source |
|---|---|---|---|
| Shipment Trend | Recharts ComposedChart: area `total` (left axis, K), line `del_pct` (solid), line `rto_pct` (red dashed) (right axis, %), legend Total / Del % / RTO %, hover tooltip | granularity dropdown Daily / Weekly / Monthly (`SmallDropdown`) | `data.byDay / byWeek / byMonth` (deduped by label); with courier/SDD/shipment filters rebuilt from `byCourierDay/Week` |
| Shipment Volume & TAT Trend | bars `total` (left) + 4 lines (right axis, days): Avg Processing (#B14A82), Avg Pickup (#3D6FBE), Avg Intransit (#3F9E5F), Avg Fulfilment (#7A5AA8); legend row | own granularity dropdown Daily/Weekly/Monthly (independent of the first) | `byDay/byWeek/byMonth` |
Dead state: `trendMetric` ('Qty'/'Value') has a full "Value" rendering branch (total_value, rto_value, del_value_pct) but **no toggle exists**, so the Value version is unreachable. Section is titled "Monthly Trend" although it defaults to Daily. X axis shows only 4 labels (first, 1/3, 2/3, last). Screenshot of the dropdown: `..._perf_gran_dropdown.png`.

### 1.6 Courier Performance: "Courier-wise Breakdown" (1324-2160). The most complex component
Card header toggles (one row, 10 buttons, no group labels, 1332-1405): `Tier I | Tier II | Tier III` (single-select, sets `cTier`), `COD | Prepaid` (single-select, hidden when the sidebar Payment filter is set), then view toggles `Courier | Zone | Facility | Month`.
Selection logic (1344-1372): up to 2 views can be active; the first selected stays **primary** (darker pill), a second becomes the **drill** (lighter pill) shown as an expandable caret on each primary row. Clicking a third replaces the drill. The last remaining view cannot be deselected. Result: to see the Zone table alone you must first click Courier OFF after adding Zone. There is no visible hint of this rule.
Data per view: Courier = `byCourier`; Zone = `byZoneFrido` (A-E "Frido zones", rows with `zone_group`); Facility = `byFacility` (pickup city); Month = `byMonthAll`; Tier filter swaps `byCourier/byZoneFrido/byFacility` to the `...Tier` arrays; COD/Prepaid swaps the whole source to the payment file (`cPaymentData`). A `tier` table branch (1816) exists but cannot be reached from the UI (view set has no 'tier'). Daily/weekly/monthly period matrix branch (1595-1640) is also unreachable (cView never 'daily'...).
Columns:
| View | Columns |
|---|---|
| Courier (1555) | Courier (logo + name, sticky first column), Vol %, Total, Del %, RTO %, Canc %, FASR %, RASR %, EDD Breach %, Avg Processing, Avg Pickup, Avg S2D, Avg O2D, Avg RTO TAT (14) |
| Zone | Zone, Vol %, Total, Del %, RTO %, Canc %, FASR %, RASR %, EDD Breach %, Avg Processing, Avg Pickup, Avg S2D, Avg O2D, Avg RTO TAT |
| Facility / Month | as Courier plus Z-RTO % and Avg S2A (16 columns) |
Formulas: Vol % = row total / sum of totals; Del % = delivered/total; RTO %; Canc %; FASR % = `d1 / ofd_total`; RASR % = `rasr_num / ofd_total`; EDD Breach % = `sla_breach / (on_time + sla_breach)`; "S2D" = Avg intransit (pickup → delivery), "O2D" = Avg fulfilment (order → delivery); Z-RTO % = z_rto / total. Totals row (sticky bottom) = sums and total-weighted averages.
Behaviours: header click sorts (courier table via `cSort`, zone/facility/month have their own sort state; default Total desc, Month asc); RTO % is red when above the table's blended RTO %; EDD Breach % shown as `—` for drill rows; table body max-height 720 px with internal scroll (sticky header/footer); drill rows are indented, light `#FAFAF8`; row hover = green glow.
Shots: `..._perf_breakdown_courier.png`, `..._perf_breakdown_courier_zone_drill.png` (Bluedart expanded to zones A-E), `..._perf_breakdown_zone.png`, `..._perf_breakdown_facility.png`, `..._perf_breakdown_month.png`, `..._perf_breakdown_tier1.png`, `..._perf_breakdown_cod.png`.
Courier list: only couriers present in the range (6 on Forward MTD: Bluedart, ElasticRun, Delhivery NDD, Delhivery, Shadowfax, Safexpress; Reverse MTD adds Self Reverse with a letter placeholder instead of a logo and Ekart with a logo).

### 1.7 TAT Bucket Analysis (2405-2620): 4 tables, 2x2 grid, each a fixed-height (335 px) card
Values shown are % of the row (the "count" mode `tatMode` exists but has no toggle). Totals row pinned under each table. A cell turns **bold red** when its share breaches a threshold (`TAT_CFG` 2342-2368; e.g. Processing 0-1D below 60%, 2-3D above 25%, 4-5D above 6%, 5+D above 5%; Pickup 0-12H below 45% ...; In-transit 0-1d below 25% ...; Fulfilment 0-1D below 3% ...). The thresholds are not explained anywhere on the page.
| Table | Title sub-text | Rows | Columns |
|---|---|---|---|
| Order Processing Time | "(by Facility) order creation → shipment creation" | `tatByFacility` (pickup city) | 0-1D, 2-3D, 4-5D, 5+D |
| Order Pickup Time | "(by Courier) shipment creation → shipment pickup" | `tatByCourierGrouped` | 0-12H, 12-24H, 24-48H, 48H+ |
| In-Transit Time | "(by Courier) shipment pickup → shipment delivery" | `tatByCourier` | 0-1d, 2-3d, 4-5d, 5+d |
| Fulfilment Time | "(by Facility) order creation → shipment delivery" | `tatByFacility` | 0-1D, 2-3D, 4-5D, 5+D |
Titles are 13 px with 9.5 px grey sub-text (tiny). The 4 tables are not aligned in height: In-Transit (6 rows) leaves blank space under Total; Order Processing has a Chennai row of dashes. Reverse view shows rows of `—` (shot `..._perf_reverse.png`).
**Pickup Ageing Analysis** (2624) is hard-disabled (`if (true || ...) return null`).

### 1.8 Weight Based Analysis (2750-2850): 2 cards, 1fr 1fr, both 330 px tall
| Card | Contents | Control |
|---|---|---|
| Shipment Allocation by Weight | ranked horizontal bars of the 8 slabs with count/₹ and % | **Qty / Value** toggle (`wMetric`); list scrolls inside (max-height 225 px) so the two smallest slabs (20-50kg, 50kg+) are hidden below the fold in the default view; Value mode formats ₹ K/L/Cr (shot `..._perf_weight_value.png`) |
| Delivery Performance by Weight Slab | bars = shipments (K axis), lines = RTO % (red) and Intrasit TAT (blue, sic) on the right axis, tooltip with 3 values, legend | none |
Source `data.byWeightSlab` (slab, total, total_value, rto_pct, avg_tat); slab "Unknown" dropped; rendered only if rows exist. Slab thresholds (grams) are defined in `api/logistics.js` 100-112 and the popover list; they must match.

### 1.9 Geographic (2852-2900): 3 cards in one row
"Total Shipments by Drop City" (top 10 destination cities), "... by Pickup City" (top 10 origin cities), "... by Drop State" (top 10 destination states). Each: one-accent horizontal bars + count + % of the top-10 sum, inner scroll; heights 340/343/340 px (not equal). A per-card Forward/Reverse/All mix state (`geoShipType`) exists but has no control. Reverse MTD data shows odd city names (Maval) and "Maharashtra" vs "Maharshatra" style duplicates are not merged (data caveat, see 1.12).

### 1.10 RTO Analysis (2901-3060)
| Card | Contents | Control |
|---|---|---|
| RTO Ageing | table per courier: Total RTO, 0-1D, 2-4D, 5-7D, 8-10D, 10+D as % of that courier's RTO; totals row; "—" for zero | base toggle **Order Creation / Shipment Creation / Pickup Date** (default Pickup Date); subtitle changes ("<base> → RTO mark date"). Shot `..._perf_rto_ageing_ordercreation.png` |
| RTO Delivery Ageing | same buckets for "RTO mark date → delivered back" with Total RTO DEL | none |
| RTO Reasons - Shipment Count & % of Total RTO | vertical gradient bar chart, one bar per reason, % labelled above bars | none; reasons from `rtoReasons`; text "No RTO reason data available." if empty |
The reasons chart uses rotated 45 deg x labels that are **clipped at the bottom** ("mismatch or unavailable", "...quired - delivery pending" are cut off in the default shot) and bars past the 5th are slivers. On mobile a ranked list is used instead (3039).

### 1.11 NDR Analysis (3065-3185)
One card "NDR - Courier-wise Breakdown" with toggle **All / COD / PREPAID** (`ndrPayFilter`, client filter on `ndrByCourier`, which is NOT filtered by the courier/zone slicers: `ndrByCourier: raw.ndrByCourier` at 786). Columns: Courier, Total Shipments, NDR Count (ofd_attempts >= 2), NDR % (ndr_count/total_shipments), →DEL % (ndr_del/ndr_count), →RTO % (ndr_rto/ndr_count), DEL 2nd ATT, DEL 3rd ATT, DEL 3+ ATT, AVG ATT, AVG S2D, AVG O2D; Total row; max-height 450 px. Shot `..._perf_ndr_cod.png`.
(Note KPI "NDR" definition in the SQL comments: denominator is shipments with >= 1 attempt, but the table's NDR % uses ALL shipments; keep as is, they are different measures.)

### 1.12 Hidden / dead UI to decide on
Returns & Exchange Analytics (3186-3330, `/api/returns`) is fully built but switched off with `{false && ...}` and the API is still called on every date change (wasted request). Pickup Ageing hard-off. `tatKpis/qKpis/ageingKpis`, `alerts`, `trendMetric`, `tatMode`, `geoShipType`, `tatCourierView`, `lopsTab`, `payTrendGran`, `zone` filter have state or computation but no UI.

### 1.13 Data caveats (Performance)
- **zone_by_frido window**: `Clickpost_Shipment_Tracking_Report` had a legacy scheduled query that rebuilt the table without `zone_by_frido` daily 09:00-10:25 IST, making live `/api/logistics` fail with "Name zone_by_frido not found" and the 09:xx cache run fail. Per the owner's note (31 Oct) the legacy query was disabled and a check on 1 Nov was pending; treat any 09:00-10:30 failure as this first. The API defaults a missing zone to 'D' (`COALESCE(c.zone_by_frido,'D')`, api 127), so Zone-D share is inflated if zones are missing.
- Courier `zone` column is empty; the Zone view is the Frido-derived zone, not the courier's.
- The static file is an MTD snapshot rebuilt hourly by the GitHub Actions cron; "ready" shipments of the last days are immature (delivery/RTO % understate); Overview uses a maturity-adjusted window (`getMaturityAdjustedRange`), Performance does not. A `--matured` build (`logistics-data-matured.json`) is coded in the script but not yet generated (script comment 12-16).
- ClickPost quirks: `NoStatusExist` is reclassified from `latest_remark` containing "delivered"/"rto" (api 135, 137); a shipment is deduplicated by AWB keeping the earliest `created_at` (QUALIFY); `created_at` date (not order date) is the range filter; pickup/delivery timestamps are strings parsed with SAFE.PARSE; "Self Reverse" and other courier strings fall through as raw `courier_partner` names (not in the filter list).
- Weight, geography (state/city casing) and `pickup_city` as "facility" are raw upstream fields; Chennai shows 30 shipments / 0 RTO.
- Client-recomputed KPIs under a courier/zone/SDD filter are weighted rebuilds (see 1.2).
- In the first shots the static fallback also rendered a first "Updated" state; the page shows no "as of" timestamp or freshness badge for the static file.

### 1.14 What the current desktop Performance view does badly (seen in the screenshots)
1. **Hidden navigation**: the two sub-pages exist only in a hover flyout on the rail (`..._nav_flyout.png`); nothing on the page says "Performance vs Cost".
2. **All filters are in a 220 px popover behind a small "Filters" button**; courier list (11 rows) pushes the geographic/category filters below the fold; direction (Forward/Reverse) and Regular/SDD-NDD, which change every number, are not visible on the page afterwards. There is no active-filter strip (the mobile view has one); the only cue is a numeric badge that excludes direction/SDD.
3. **The page's default silently means "Forward only"** (98,421 vs 118,660 with all directions) with nothing on screen stating it.
4. Density is uneven: KPI cards are tiny (14 px values, 10 px sub-lines), hero is dominated by a big number; 10 KPIs with no grouping (volume / quality / time) and no definitions or tooltips.
5. Courier-wise Breakdown: 10 toggles in a row with no group labels; the 2-view/primary/drill rule is invisible; header labels truncate ("AVG PROC...", "AVG RT..." in `..._perf_default_viewport.png`), Facility names truncate ("Bengal...", "Hydera..." in `..._perf_breakdown_facility.png`); "Delhivery NDD" wraps to two lines and makes that row taller; Tier toggles filter but there is no "Tier" table and no indication what Tier I/II/III means; Month view only ever shows the current month.
6. TAT tables: bold-red threshold cells have no legend; tables are different heights with dead space; the 9.5 px sub-titles are barely legible.
7. Weight card clips two slabs behind an inner scroll; weight/geography cards are different heights (330/340/343) so rows do not align.
8. RTO Reasons chart: rotated labels clipped; long tail of 0.0-0.7% bars carry no information.
9. Charts: two near-identical trend charts side by side with separate granularity dropdowns; x axis shows 4 ticks; the legend of the second chart mixes bar and 4 lines on different axes.
10. Several fully built blocks (Returns & Exchange, Pickup Ageing, Value trend) are invisible, and `/api/returns` is still called.
11. Total page height ~3,700 px at 1440 with 8 collapsible sections and no in-page jump links.

---------------------------------------------------------------------------
## 2. COST ANALYTICS: PAGE SHELL (`LogisticsCostPage` LC 1433-6991)

### 2.1 Layout and controls (LC 6770-6990, shots `logistics_audit_cost_overview.png` etc.)
`.lc-page` = optional left filter sidebar + main column (padding 6/24/40/14).
| Control | Where | Behaviour |
|---|---|---|
| Scope tabs: Overview / B2C / FTL/PTL / 3PL | LC 6857-6877 (`SCOPES` 202) | 4 equal-width (80 px) pill buttons, tooltips from `hint`; scope is state, not URL; switching scrolls to top; each tab gated by `logistics:cost:<id>` |
| "N filter(s)" badge | 6902 | not on Overview; counts active slicers. NOTE it shows "1 filter" on B2C / FTL/PTL / 3PL by default because the billing-period filter (2026-10) counts as a filter |
| ⓘ Data information | `DataInfo` 714-880, 6918 | hover-only 16 px circle; 330 px popover listing per ledger: months of data (count + range), couriers / transporters / partners / sites, shipments, site-months billed. Overview shows all three ledgers. (Also on phones as a sheet.) Shot `..._cost_datainfo_overview.png` |
| "⚖ Allocation" | B2C only, 6938 | opens Courier Allocation (section 6) |
| "₹ CN Received" | Overview only, 6958 | opens CN Received (section 7) |
| Billing-month picker (`MonthRangePicker`) | 6980 | chip "Oct 2026 · 1 mo ▾". Popover: quick picks Latest month / Last 3 months / Last 6 months / FY 26-27 to date / All available (with their ranges) + tab "Range" (year grid, click start then end) / "Pick months" (individual months) + Clear / Cancel / Apply (shots `..._cost_monthpicker_open.png`, `..._cost_monthpicker_pickmonths.png`). Month selection is stored **per scope** (`monthsByScope` 1453). Default = latest billing month with data (`defaultBillingMonth` 381); here Oct 2026 although today is Dec 2026, because ledgers lag. Not linked to the global date picker |
| Export menu | `ExportMenu` 579, 6984 | "EXPORT AS CSV" list of the scope's tables with row counts + "Raw invoice rows (AWB level)" (server `rawExport`, month required, row cap server side) + "Export all N tables". B2C list: By courier 8, Cost by zone 5, Weight slab detail 143, Shipment leg 3, Monthly trend 10, Effective rate drift by courier 10, Courier rate grid 712, Like-for-like 829, Lane detail 40 (shot `..._cost_export_menu_b2c.png`; Overview shot `..._cost_export_menu_overview.png`) |
| "Refreshing" pulse dot + 55% opacity | 6892, 6975 | shown while a re-fetch is running; the page holds the previous render |
| Left sidebar (B2C, FTL/PTL, 3PL only) | 3963-4130; collapse handle `button.sb-toggle` 6840 | **collapsed by default** to a 16 px "›" tab; opens a ~220 px filter column (shots `..._cost_b2c_sidebar_open.png`, `..._cost_b2b_sidebar_open.png`, `..._cost_tpl_sidebar_open.png`). Overview has no sidebar and no filters |
Sidebar contents by scope: B2C = Courier Partner (logo rows, multi), Shipment Leg chips (Forward, FWD, Reverse, RTO), Billing Status segmented (Overbilled / Clean), Filters: Billing Period, Zone, Payment, Service Type, Weight Slab, Exact Weight Slab, Pickup City, Drop City (all multi `SearchSelect`). FTL/PTL = Transporter list, Freight Type chips, Vehicle Size, Billing Period (+ lane/city filters). 3PL = 3PL Partner list (options include WareIQ which billed nothing in the period), Billing Period, Warehouse, Location, "Clear All (n)".
Filter handling: a default (no-filter) view reads the whole base response and a client "cube" (`filterCube` 1368) so most B2C slicer changes are instant; filters outside the cube (exact slab, band, city, etc.) re-POST `/api/logistics-cost` (`isCubeFilter` 1352).

### 2.2 Cost data and caveats
- Source of truth is a hand-uploaded invoice ledger in Supabase, aggregated to `public/logistics-cost-data.json` hourly or nightly (GitHub Actions `precompute-inventory.yml`; the heavy full rebuild only runs outside business hours / when the ledger changed). The page accepts the file only if < 48 h old and no filters; otherwise it calls `/api/logistics-cost` (Hobby/Pro function limits apply; large).
- Top-level keys of the file (for reference): `byZone, byMode, byMonth, byCourier, byPay, byAcct, byBand, totals, byLane, likeForLike, rateDrift, byProduct, cube (27,120 rows), subCube (16,467), rateGrid, slabCosts, trendAll, health, claims, options, b2b, b2bLanes, b2bTotals, b2bTrans, b2bMonths, b2bTypes, b2bVar, b2bVarMonths, b2bTransMonths, b2bVehicles, b2bLaneVeh, b2bRateCmp, b2bSole, fixedVeh, fixedVehMonths, tplTotals, tplPartners, tplMonths, tplWarehouses, tplWhMonths, asOf, heavyAsOf`.
- `health` counts bad data: zero_cost, bad_zone, implausible_wt, no_declared_wt, unpriced, corrupt_awb (listed in the file; only shipment counts are surfaced in ⓘ).
- Cost freshness: the visible billing month is Oct 2026 (latest invoice month) while the dashboard date is Dec: the page does not say how old the latest month is.
- Courier names are not identical to Performance names ("Bluedart B2B", "Urbanbolt", "SkyAir" vs "Skye Air", "Urbane Bolt").
- Returns: "Wasted freight" and Cost-by-leg rely on forward/reverse/RTO leg classification; RTO leg cost is **net of the bundled forward leg** for six couriers (Delhivery, Ekart, ElasticRun, Shadowfax, SkyAir, Swift) per `RTO_NOTE` (LC 1431); Bluedart and Urbanbolt pass through. This text must be preserved wherever RTO cost is shown.

---------------------------------------------------------------------------
## 3. COST: OVERVIEW (LC 4170-4560). Shot `logistics_audit_cost_overview.png`

### 3.1 Sections
| # | Section | Contents | Controls |
|---|---|---|---|
| 1 | KPI block (4184-4262) | Hero "Total Logistics Cost" (sum of 3 streams) with sub "x.xx% of shipment value" and "<parcels> parcels · <trips> freight trips", area sparkline (6-month window); 6 tiles in 3x2: B2C Courier Cost (% of spend), FTL/PTL Freight Cost (% of spend), 3PL Warehousing Cost (% of spend or "no warehousing bills"), Partners (carriers + 3PL, sub "13 carriers · 4 3PL · 6 sites"), B2C Shipment Value ("goods moved by courier"), Logistics % of Value ("B2C basis · freight value pending" when FTL value missing, else "all cost ÷ all shipment value") | none; tiles have ellipsis-truncated one-line subs with title tooltips (`Tile` 400) |
| 2 | Monthly Trend (4282) "both ledgers bill in rupees, so one axis is fair" | stacked/bar total with 3 lines: 3PL warehousing, B2C courier, FTL/PTL freight, Total | window buttons **3M / 6M / 12M / All** (default 6M) |
| 3 | B2C Courier Partners (4387) "8 of 10 partners · ₹2.66 Cr" (tooltip lists absent partners) | one card per courier: logo, name, share %, cost, shipments, ₹/shipment, ₹/kg, % of value | none (not clickable) |
| 4 | FTL/PTL Transport Partners (4423) | card per transporter: initials badge, share, cost, trips, ₹/trip, vehicles, dominant vehicle; plus "Rental Fixed Vehicle" card (fixed monthly vehicles, ₹/month, "2026-10 = 2026-08 (carried)") | none |
| 5 | 3PL Warehousing Partners (4509) | card per partner: share, cost, sites, ₹/month, ₹/unit, ₹/kg | none |
Overview mobile carousel (`CostKpiCarousel`) is hidden on desktop. The "Partners" tile counts 17 vs the 8+5+4 cards.
### 3.2 Notes
- Overview has no filters and no sidebar (months only). Cards are non-interactive: there is no drill from a partner card to its scope tab.
- Trend chart: lines drawn on a ₹ axis from 0 to ₹6 Cr, bars dominate; the three streams are visually separated mostly by line colour only; dots with a white ring make the chart busy (shot).
- Overview card grids use 5-across / 4-across with orphaned last rows ("Rental Fixed Vehicle" alone, "Ekart" alone).

---------------------------------------------------------------------------
## 4. COST: B2C (LC 5560-6770). Shot `logistics_audit_cost_b2c.png` (+ `..._cost_b2c_sidebar_open.png`)

KPI block (5563-5620): Hero "Total Logistics Cost" + badge "▼ 7.4% MoM" (green when cost falls), "6.01% of GMV", "2.34L invoices · 8.17L kg billed", sparkline; tiles: Total Shipment Value ("goods shipped"), Cost per Kg ("8.17L kg billed"), Avg Cost / Shipment ("freight ÷ invoices"), Surcharge % of Freight (surcharge ₹ of billed ₹), Wasted Freight (Returns) (red; "N legs · x% of spend"). Removed on request in Oct 2026 and commented out: Should Have Paid, Actually Billed, Weight Disputes (the data is still computed).
| # | Section | Contents | Controls / drill |
|---|---|---|---|
| 1 | Monthly Trend (5631) "6 of 10 periods" | "Freight spend and unit cost": bars = total spend (left), lines = avg/shipment and cost per kg (right) + a period table (Period, Freight Cost, Shipments, Avg Cost/Shipment, Cost/kg, Billed Wt, % of GMV, Share of Spend) | **1M / 3M / 6M / All** buttons (disabled with tooltip "only N periods uploaded") |
| 2 | By Courier Partner (5780) | table: Courier (logo), Shipments, Cost, Avg Cost/Shipment, Cost/kg, **Over Wt** (n (%), red when high), **Under Wt**, Share of Spend (bar) | none (read only) |
| 2b | Weight slab detail (card inside) | per billable slab (0.5 kg ... 12 kg + heavier): Shipments, Total Spend, Avg Cost/Shipment, Cost/kg, Forward, Reverse, RTO, Share (bar) | search "Find a weight slab…"; shows the first ~12 slabs (143 exist) |
| 3 | Where The Money Goes (5950) | **Cost by zone** (bar chart A-E + table Zone, Shipments, Avg cost/shipment, Cost/kg, Share) with a "All sub-categories" `SearchSelect`; **Cost by leg** donut (Forward / Reverse / RTO) + table (Mode, Shipments, Cost, Avg cost/shipment, Share) | click a zone bar or a donut slice = toggles the zone / mode **filter** ("Click a bar to filter by zone", "Click a slice to filter by leg") |
| 4 | Rate Card Exposure (6172) "cost behaviour across billing slabs" | "Cost per shipment vs cost per kg, by weight slab" (bars + legend, table Slab / Shipments / Total cost / Share / Avg cost per shipment / Cost per kg / Overbilled) and "Effective rate drift by courier" (₹/kg per month multi-line + table Courier / First / Latest / Drift (red when rising) / Months) | none |
| 5 | (hidden) Recoverable (6382) | "Spend and claim by courier", "Escalation priority"; guarded by `RECOVERABLE_VISIBLE = false` (LC 1424) | - |
| 6 | Cost by Product (6471) "category → sub-category, per shipment by leg. RTO is the return leg only" | "Category detail": expandable rows (+ Category, click to open sub-categories): Shipments, Spend, Forward, Reverse, **RTO NET** (dotted-underline header with `RTO_NOTE` tooltip), Cost/Order, Billed Slab, Actual Wt, Avg Billed Wt, Over Wt, Under Wt | search "Find a category or sub-category…"; Product filter is not applied when other filters are active (`productFiltersNotApplied` 1258) |
| 7 | Like-for-Like Courier Cost (6618) "same zone, same weight slab, same leg — the only fair comparison" | filter chips: Zone (A-E), Weight band (0-1 kg ... 50 kg+), Shipment Leg (Forward / Reverse / RTO / FWD), Specific Slab dropdown; a horizontal bar chart by courier + table Courier, Shipments, Avg ₹, ₹/kg, vs Cheapest (green "cheapest", red "+₹x"); footnote "Cost only — this does not account for SLA, coverage or damage rates…" | min 50 shipments per courier per cell |
Exports (see 2.1) cover tables 1, 2, 2b, 3 and 4-7 (11 tables).
Observed problems: scope is dominated by the monthly table that repeats the chart; Bluedart B2B and Bluedart appear as separate couriers; "Weight slab detail" card shows an unlabelled search box and a long list with inner scroll; the rate-drift chart has 10 near-identical green lines and no legend interaction (shot full page); the B2C full-page height was ~4,300 px (the raw screenshot had ~1,400 px of blank tail caused by the tall viewport, trimmed); Like-for-like needs 4 chip groups before showing any result; "1 filter" badge is always on (billing month).

---------------------------------------------------------------------------
## 5. COST: FTL/PTL (LC 4560-5160). Shot `logistics_audit_cost_b2b.png`
KPI block: Hero "Total Freight Cost" + "▼ 5.0% MoM", "532 trips · 33 lanes", sparkline; tiles Avg Cost / Trip (₹14,200, "across 33 lanes"), Rental Fixed Vehicle (₹2.35 L, "4 vehicles · ... · 1 mo carried"), Vehicle Types (10, "PICKUP leads · ₹19.90 L"), Dearest Vehicle (₹32,756 "32FT per trip"), Top Transporter Share (68.0% red, "Jopadevi · ₹51.39 L"), Top 3 Lane Share (44.8%), Single-Sourced Spend (57.6% "27 of 33 lanes, one carrier"), Transporters (5, "₹1.53 L on the smallest").
| # | Section | Contents | Controls |
|---|---|---|---|
| 1 | Monthly Trend (4670) | bars spend, lines cost/trip and FTL share %, + period table (Period, Freight Cost, Trips, Avg cost/trip, FTL share, Share of spend) | 1M/3M/6M/All |
| 2 | Transporter Trend (4785) | "Spend by transporter" multi-line (gaps = no invoice) + "Transporter share" table (Transporter, Trips, Total Spend, Avg cost/trip, Share) | none |
| 3 | Vehicle Type Analysis (4831) | "Spend by vehicle type" bar, "Cost per trip by vehicle" horizontal bar, table Vehicle / Trips / Total Spend / Avg cost-trip / Lanes / Transporters / Share | none |
| 4 | Lane Detail (4923) | one row per lane + vehicle: Lane, Vehicle, Trips, Total, Avg cost/trip, Min, Max, Carriers | search "Find a lane or vehicle…" |
| 5 | Freight Type & Carrier Rates (4945) | Freight type mix donut (FTL 97.0%, PTL 3.0%) + table; "Rate consistency by lane" bars of cheapest-to-dearest spread with explanatory paragraph | none |
| 6 | Transporter Invoices (5094) "most recent 500 bills" | invoice-level table (Period, Transporter, Origin, Destination, Vehicle, Vehicle No., Type, Total) | none (and the ⓘ-less 500-row cap) |
Observed problems: the monthly chart plots **FTL share % (95%) on a 0-16k right axis so the line sits flat on zero** (shot `..._cost_b2b_sidebar_open.png`, dotted line along the baseline); rate-consistency spreads of +9150%, +6289% dominate with no cap or note on data validity; "Single-sourced" and "Top transporter share" are red/amber with no definition; the page is the longest (about 3,500 px of real content).

---------------------------------------------------------------------------
## 6. COST: 3PL (LC 5160-5560). Shot `logistics_audit_cost_tpl.png`
KPI block: Hero "Total Warehousing Cost" + red badge "▲ 20.8% ₹/unit vs 2026-09" and "₹59.79 L per month · 4 partners · 6 sites"; tiles Cost / Unit, Cost / kg, Avg Unit Weight, Cost / Site / Month, Operations (% of spend), Rental ("fixed, volume-blind"), Warehousing % of Value; (Top Site Share and Top Partner Share tiles exist at 5239-5245 but are not in the default shot).
| # | Section | Contents |
|---|---|---|
| 1 | 3PL Partners (5248) | cards: share, cost, sites, ₹/month, ₹/unit, ₹/kg |
| 2 | Monthly Trend (5288) "cost per unit against spend" | bars total spend; lines Operations, Other, Rental, ₹/unit (right axis) |
| 3 | Warehouse Detail (5371) "per-unit costs are per SITE" | searchable table (Find a facility, pincode or partner…): Facility, Pincode, Location, Partner (or "n contracts"), Units, Weight, Total, ₹/unit, ₹/kg |
| 4 | Rate by Partner (5414) | "Cost per unit by partner" horizontal bars; "Spend vs volume" paired bars (% of spend vs % of units) |
| 5 | Warehouse Trend (5479) | ₹/unit per site per month, 6 lines |
Observed problems: Warehouse Trend is dominated by one outlier (Aaj_Kol_Item at ~₹500 in Apr) so every other site is a flat line at the bottom, and one orphan dot at the right edge; "Losung_Chennai ₹309/unit" in the table is an extreme outlier with no flag; the hero's red badge competes with the sub-line.

---------------------------------------------------------------------------
## 7. COURIER ALLOCATION (`CourierAllocationPage` CA, route 22007). NOT loadable locally (shots `logistics_audit_courier_allocation.png` = "Could not load: API 500", Supabase not configured locally)
From code (CA 75-701, `api/courier-allocation.js`):
| Item | Behaviour |
|---|---|
| Header | "← Cost Analytics" back, title "Courier Allocation", subtitle "Which courier should carry which weight and zone · uses rolling performance window, not dashboard date range"; right: **lookback select** (30 / 60 / **90** / 180 days; re-fetches), "↓ Export CSV" |
| Payment toggle | Prepaid / COD (COD and Prepaid never mix; COD RTO ~23% vs Prepaid ~1.6% in the code comment) |
| Sliders | Cost (60), RTO (25), Speed (15), 0-100, re-score instantly client-side, "Reset" |
| Answer card | "Recommended move · <payment>": one sentence "Shift N shipments off <couriers> onto <couriers> — worth ₹X a month" + 4 Stats: Saving / month, <pay> RTO %, Shipments analysed, Zoned % (coverage) |
| By weight range card | table Weight, Shipments, "Current mix → recommended" (bars), Landed ₹, Saving/mo; click a band to expand slab detail with per-courier columns; "All weights" total row |
| By zone card | metric toggle **Landed ₹ / RTO % / Transit**, matrix Courier x Zones A-E ("A · same city", "B · same state", "C · metro-metro", "D · rest of India", "E · NE, J&K"); cells under 500 shipments greyed and never marked best; tooltip "n shipments" |
| "How this is calculated" | toggle revealing method note (landed cost = invoice grossed up for RTO return leg / delivery rate; resolved shipments only; moves capped by pincode reach; cells < MIN cell never drive a recommendation) |
| Loading | spinner panel "First load takes 30-60 seconds; cached for 10 minutes after" with a seconds counter |
Gating: `hasCostAccess`. Source: cost from `public.logistics_invoices_b2c` (Supabase), behaviour from Clickpost (BigQuery). Numbers (landed cost formula, weights default 60/25/15, `ZONE_MIN` 500) must stay identical.

---------------------------------------------------------------------------
## 8. CN RECEIVED (`CnReceivedPage` CN, route 22014). NOT loadable locally (shot `logistics_audit_cn_received.png` = "Could not load credit notes: TypeError: Failed to fetch")
From code (CN 1-560): opened from Cost Overview's "CN Received"; "← Cost Analytics" back; title "Credit notes received", sub "All formats · INR ex-GST · last upload <date>"; right: `MonthRangePicker` "Invoice months" (default last 12 months with data, "Reset range") and **Export** (xlsx, `buildExport`). Content: 4 KPI cards (All formats, B2C, FTL/PTL, 3PL: received CN, invoice value, share), "Received CN by month" stacked bar by format + % of invoice line, "By format" table with expandable partner rows, "Received by reason" chart and "Top partners" (top 5, "Show all partners (n)", "show zero" toggle), "Month by format" table (latest 6, "Show all months"). Layout: 4-up KPIs below 1200 px become 2-up; two cards in a row become stacked. Source RPC `cn_received_summary`. Uploads live in Documents → Logistics Credit Notes (button "Open uploads" only on the phone header).

---------------------------------------------------------------------------
## 9. Cross-cutting items that must survive a redesign
1. Stage definitions (Section 1.4): Order → AWB → pickup → delivery are FORWARD only; RTO = AWB → RTO mark → RTO delivery; RVP = reverse only; same wording on laptop and phone, Overview and Logistics.
2. KPI formulas in 1.4/1.6 (FASR and RASR use `total_ofd_attempts` as base; EDD Breach % = breach / (on-time + breach); "O2D" = order → delivery; "S2D" = pickup → delivery).
3. Default direction = Forward; default range = MTD (1st to yesterday); previous period = same length immediately before.
4. Re-fetch vs client rules (1.2): courier, SDD/NDD, zone client-side; direction/payment swap static files; pickup/drop state, drop city, category, sub-category, weight slab hit `/api/logistics` live.
5. Static-file acceptance rules (7 h / exact range for Performance; 48 h and default filters for Cost).
6. Cost: RTO_NOTE wording; Billing month per scope; B2C cube-vs-API filter split; "Wasted Freight" definition; hidden Recoverable section stays hidden unless the owner says otherwise.
7. Gating keys (0.2) and the "restricted users see only permitted scopes" behaviour; admin-only claim actions.
8. Exports: the CSV lists in 2.1 (11 tables on B2C, raw AWB export) and CN's xlsx export; Courier Allocation CSV.
9. NavAI sync: any change to these pages or metric logic requires the NavAI checklist in CLAUDE.md (ENDPOINT_MAP.md, PULSE_METRICS/PLAYBOOK wording, `frido-data-connector/lib/`, repo-scope.json, `docs/pulse_test_set.csv`) and a canary redeploy reminder for Suraj. A pure layout change does not.

---------------------------------------------------------------------------
## 10. Screenshot index (all in C:\wt-revamp-baseline\desktop\, 44 files)
Performance: `logistics_audit_perf_default.png`, `..._perf_default_viewport.png`, `..._perf_reverse.png`, `..._perf_filters_open.png`, `..._perf_filters_open_scrolled.png`, `..._perf_filters_pickupstate_dropdown.png`, `..._perf_datepicker.png`, `..._perf_gran_dropdown.png`, `..._perf_section_collapsed.png`, `..._perf_breakdown_courier.png`, `..._perf_breakdown_courier_zone_drill.png`, `..._perf_breakdown_zone.png`, `..._perf_breakdown_facility.png`, `..._perf_breakdown_month.png`, `..._perf_breakdown_tier1.png`, `..._perf_breakdown_cod.png`, `..._perf_rto_ageing_ordercreation.png`, `..._perf_weight_value.png`, `..._perf_ndr_cod.png`, `..._nav_flyout.png`.
Cost: `..._cost_overview.png` (+`_viewport`), `..._cost_b2c.png` (+`_viewport`, `_sidebar_open`, `_category_expanded`, `_zone_card`, `_leg_card`, `_weightslab_card`, `_lfl_viewport`), `..._cost_b2b.png` (+`_viewport`, `_sidebar_open`), `..._cost_tpl.png` (+`_viewport`, `_sidebar_open`), `..._cost_monthpicker_open.png`, `..._cost_monthpicker_pickmonths.png`, `..._cost_datainfo_overview.png`, `..._cost_export_menu_overview.png`, `..._cost_export_menu_b2c.png`.
Error-state only (no data locally): `..._courier_allocation.png`, `..._courier_allocation_viewport.png`, `..._cn_received.png`.
Caveats about the shots: the category-expanded shot shows the highlighted row but not an opened sub-category list (expansion verified from code only); the Cost month and sidebar filters were not exercised beyond opening them (live re-fetch would have called the heavy API).

---------------------------------------------------------------------------
## 11. Open questions for the owner
1. Should Performance default to **Forward only** as now, or show all directions with Forward/Reverse as a visible switch on the page? (Today the headline number silently excludes reverse.)
2. Should the sub-navigation (Performance / Cost, and the Cost scopes Overview / B2C / FTL/PTL / 3PL) become visible tabs on the page instead of a hover flyout and a scope pill?
3. Keep or retire the hidden blocks: Returns & Exchange Analytics, Pickup Ageing, the Value (₹) version of Shipment Trend, the 7/6/4-card TAT/quality/ageing KPI sets, Recoverable (Cost). If retired, stop the unused `/api/returns` call.
4. Should the TAT-bucket red thresholds (e.g. processing 0-1D under 60%) be shown with a legend, and who owns them?
5. Tier I/II/III filter in the breakdown: what does it mean and should a Tier table exist? Same for the unreachable Zone-by-tier views.
6. Courier-wise Breakdown: keep the "two views, primary + drill" model or simplify to one dimension selector plus an expand option?
7. Should Performance use the maturity-adjusted window (as Overview does) or stay MTD? The `--matured` static build exists but is not generated.
8. Cost default month is the latest invoice month (Oct 2026 while it is Dec): should the page state the lag, and should Performance and Cost share one date control?
9. The Cost "1 filter" badge counts the default billing month: should the month be excluded from the filter count?
10. Which Cost scopes/tiles are priority for the owner? (FTL/PTL monthly chart plots FTL share on the wrong axis scale; rate-consistency spreads of +9150% and 3PL outliers like ₹309/unit may need caps or flags.)
11. Courier Allocation and CN Received could not be checked with real data here. Should they stay as separate full pages reached from Cost, or become tabs/panels inside Cost?
12. Courier naming: unify "Skye Air / SkyAir", "Urbane Bolt / Urbanbolt", "Bluedart / Bluedart B2B" across Performance and Cost?
