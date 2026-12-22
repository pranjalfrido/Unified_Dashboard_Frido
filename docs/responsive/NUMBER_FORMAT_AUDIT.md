# Number format rule, View all tables, Visual QA (branch fix/mobile-skeletons)

Owner decision (Dec 2026): TOTALS in Cr / L / K (₹12.4 L, ₹1.86 Cr, ₹45.2 K), PER-UNIT values (AOV, ASP, CAC, cost per order / trip / shipment / kg, per-unit rates, avg ticket) in WHOLE rupees (₹1,245). One format per column.

## The shared rule (code)

| Piece | What it does | File |
|---|---|---|
| `fmt(v)` (totals) | Cr 2 decimals, L 1 decimal, K 1 decimal, exact rupees under 1,000, minus sign for losses (was L / K with 2 decimals, no minus sign: negatives came out as full rupees) | `src/utils.js` |
| `fmtUnit(v)` (per-unit) | whole rupees, Indian grouping | `src/utils.js` |
| `rsTotal`, `rsUnit`, `rsTotalCol(values)` | same rule for the new desktop tables; `rsTotalCol` returns a formatter that writes the whole column in the unit of its largest value | `src/shell/rupees.js` |
| `colTotal: true` on a `DataTable` column | the column shows totals in one Cr / L / K unit | `src/components.jsx` |
| Overview money helper | the Overview-only "no K" variant is gone, it follows `fmt` | `src/overview/desktop/money.js` |
| Unit test | `src/shell/rupees.test.js` | |

NavAI / API payloads: unchanged (display only).

## Every place changed

| Screen | Element | Before | After | File |
|---|---|---|---|---|
| App-wide | every total through `fmt()` (tiles, tables, tooltips, axes) | ₹12.40 L, ₹45.20 K, negatives as ₹-1,24,000 | ₹12.4 L, ₹45.2 K, −₹1.2 L | `src/utils.js` |
| Overview (desktop) | Channels table, Revenue and Net / Gross columns | Cr / L / plain mixed in one column, "no K" | one unit per column, K allowed | `overview/desktop/ChannelsTable.jsx`, `money.js` |
| Overview (desktop) | Channels AOV | whole rupees (already) | whole rupees via `fmtUnit` | same |
| Sales (desktop, all tabs) | Channels / entity tables, Revenue and Net columns, Total row | Cr / L / plain mixed | one unit per column | `sales/desktop/EntityTable.jsx` |
| Sales (desktop) | Category / Product table, Gross and Net columns (rows, SKU lines, Total) | L / K / plain mixed | one unit per column | `App.jsx` (`FlatCategoryProductMatrix`) |
| Sales (phone) | Category AOV column | adaptive (₹1.2K) | whole rupees | `sales/SalesMobileView.jsx` |
| Overview, Sales phone | AOV and ASP tiles | ₹1.25K | ₹1,245 | `App.jsx` (mobile tiles) |
| P&L / Channels (desktop) | Gross, Net, Ad spend, CM2, Total row | whole rupees (D-round) | one Cr / L / K unit per column | `pnl/desktop/PnLOverallV2.jsx` |
| P&L / Biggest fixes | rupee gap column and list | whole rupees (D-round) | one Cr / L / K unit | `pnl/desktop/PnLWatchV2.jsx` |
| Product cost / Import / Shipments | Goods value | whole rupees (D-round) | one Cr / L / K unit | `pnl/ProductCostImport.jsx` |
| Ads (desktop) | Channels, Campaigns, Products, CRED tables: Spend, Revenue / Sales, Net revenue, Total rows | whole rupees (D-round) | one Cr / L / K unit per column | `ads/desktop/AdsTablesV2.jsx` |
| Ads (desktop) | Cost / order column (Channels table), CRED Cost / order and AOV tiles, blended cost per order tile | whole / adaptive | whole rupees | `AdsTablesV2.jsx`, `AdsDesktopV2.jsx` |
| Ads (desktop) | `money()` (tiles, tooltips, pacing) | no K under ₹1 L | Cr / L / K | `ads/desktop/adsFmt.js` |
| Customer (desktop and phone) | AOV (tile sub-lines, per order-number list, band chart), CAC tiles / chart axes / tooltips / call-outs, Avg discount per order, "avg ± std" CAC line | ₹1.2K / ₹45.2K style | whole rupees | `App.jsx`, `customer/CustomerMobileView.jsx`, `customer/intel/IntelTabsA.jsx`, `IntelTabsB.jsx` |
| CRED tab (Sales) | ASP, AOV, Cost per order tiles | adaptive | whole rupees | `App.jsx` |
| Logistics / Cost (B2C, desktop) | Cost per shipment, per kg, Forward / Reverse / RTO per shipment, min / max trip, rate drift first / latest, cheapest-vs-others gap, 2-decimal "₹87.42" | 1 to 2 decimals or K | whole rupees | `LogisticsCostPage.jsx` |
| Logistics / Cost (B2C, desktop) | Category detail: Spend column (+ Total) | Cr / L / K mixed | one unit per column | `LogisticsCostPage.jsx` |
| Logistics / Cost (all tabs, desktop) | Spend / Total / Freight cost columns of the couriers, zones, modes, bands, 3PL, FTL vehicle / lane / invoice tables | Cr / L / K mixed (or whole rupees in the D-round tables) | one unit per column (`colTotal`) | `LogisticsCostPage.jsx`, `components.jsx` |
| Logistics / Cost (FTL/PTL, desktop) | Avg cost per trip, Min, Max, Average, B2B avg per trip | whole rupees or adaptive | whole rupees | `LogisticsCostPage.jsx` |
| Logistics / Cost (3PL) | Cost per unit, per kg (1 decimal) | ₹12.4 | ₹12 | `LogisticsCostPage.jsx`, `logistics/mobile/Cost3plMobile.jsx`, `CostOverviewMobile.jsx` |
| Logistics / Cost (phone: Overview, B2C, 3PL) | Cost per shipment, per kg, per order, forward / reverse legs, per unit | 0 to 2 decimals | whole rupees | `logistics/mobile/CostB2CMobile.jsx`, `CostOverviewMobile.jsx`, `Cost3plMobile.jsx` |
| Inventory / Cost detail (desktop) | Total Inv Value column and Total row | full rupees ₹71,78,813 | one Cr / L / K unit | `inventory/InventoryCostTable.jsx` |

## Deliberately left, and why

| Place | Reason |
|---|---|
| CPC (Ads, Sales tiles, campaigns table) | per-click price is under ₹10; whole rupees would hide a ±30% move. Stays 2 decimals. Owner call if you want whole rupees anyway |
| Product cost rates (landed cost per unit, purchase rate, packaging rate, `unit()` / `rate()` in `pnl/productCostFmt.js`, `pcPhone*`) | cost-accounting rates where paise matter (labels at ₹0.35); kept at 2 decimals under ₹1,000 |
| Courier allocation rate card (₹/shipment, 1 decimal) | rate card lines compare to the paisa; owned by the Courier allocation round |
| Day-by-day matrices (Sales revenue by channel / category, Customer cohort grids, Ads month matrix) | a column is a day or month shared by channels of very different size; one unit per column would show ₹0.01 Cr for small channels. Cells stay adaptive Cr / L / K |
| Impact / "₹ at stake" / return-impact columns that carry different kinds of amounts in one list | not one measure per column |
| Mixed Cr / L / K inside Overview cards other than Channels (Top sub-categories, Top states, Marketing), Customer tables, Return analysis tables | same rule applies by design (`fmt`), but each is a ranked list where rows are the units; column-level units not added in this pass |
| Pulse / NavAI answer tables and chat | API payload and NavAI formatting untouched |
| Phone Overview / Sales / P&L tiles | totals already Cr / L / K through `fmt` (only the decimals changed) |

## View all

Same pattern everywhere (desktop, new layout, 1024 px and up): the card shows the first rows (top 10, same order as before), no inner scroll, a footer "Top 10 of N · View all N" opens a window with every row. Totals row stays and covers all rows; Export / CSV still uses the full data. Phone and tablet tables are unchanged.

| Table | Rows in card | View all window | Notes |
|---|---|---|---|
| P&L / Product P&L (224 rows, expandable SKU rows) | 10 (a product opened from "Biggest fixes" is always shown) | same table, all rows, SKU rows expand inside it | `pnl/desktop/PnLProductTableV2.jsx`. Filters, search, sort and column picker of the card apply; Export CSV in the window too |
| Sales / Category / Product matrix (200+ rows, expandable SKU rows) | 10 | same table, all rows | `App.jsx`. The card export reads a hidden full copy, so the file still holds every row |
| Sales / Revenue by channel or category, day by day | all up to 12 rows; over 12 (categories) top 10 | full matrix with expandable sub-categories | `sales/desktop/DetailSection.jsx`. 11 channels fit, so no View all there |
| Logistics / Cost / B2C / Category detail (14 categories, expandable sub-categories) | 10 categories (plus any opened) | all categories, expand rows work | `LogisticsCostPage.jsx` |
| Inventory / Health / Inventory detail (4,630 SKUs, expandable location rows) | 10 (was 50 + "Show 50 more" in place) | all rows, expand rows work | `inventory/desktop/health/HealthDesktopV2.jsx` |
| Inventory / Health / Slow moving, Dead stock (183 / 57 sub-categories, expandable SKUs) | 10 each | all rows, SKUs expand | `inventory/InventoryHealthPage.jsx` |
| Inventory / Health / Inventory cost detail (4,630 SKUs; was "Show 300 more" in place) | 10 | all rows | `inventory/InventoryCostTable.jsx` |
| Biggest fixes, Import Shipments | 6 (unchanged, as decided) | existing View all | |
| Already converted in earlier rounds (Channels, RTO reasons, Packaging products, Ads products and campaigns, Logistics vehicle / lane / invoices / slabs) | unchanged | unchanged | |

Shared kit added: `src/shell/CapView.jsx` (card version + window version of any table, so expandable child rows keep working in the window).

Not converted: none left that scrolls inside its card at 1366 (checked with the scroll audit on 31 routes). Inventory Inward detail and Sales and allocation tables had no inner scroll at 1366.

## Visual QA

Loaded-state full-page screenshots, admin test login, cached API (fake clock 12 Dec 2026). Phone and tablet were compared pixel by pixel against commit `82bf84a2` (throwaway worktree, since removed). Screenshots: `docs/responsive/format_viewall_shots/`.

| Screen | 1366 | 768 | 390 | 360 | Result |
|---|---|---|---|---|---|
| Sales matrix (Category / Product), day-by-day matrices | card + View all viewed | diff only in number format | diff only in number format | same | OK. Fixed: hidden export copy stretched the page, modal lost its sticky Total row, 11-row channel matrix was capped for nothing (now caps above 12 rows) |
| P&L Product P&L card and window | viewed | not changed | not changed | not changed | OK. Fixed: window showed 10 rows and a blank area (CSS specificity) |
| Inventory detail, Slow / Dead stock, Cost detail | viewed | n/a (desktop table) | n/a | n/a | OK. Fixed: cost detail Total Inv Value was full rupees |
| Logistics Cost B2C Category detail | viewed | per-unit now whole rupees | same | same | OK |
| Logistics Cost Overview, B2C, FTL/PTL, 3PL (phone) | viewed | numbers only | numbers only | numbers only | OK. Layout unchanged; Cost/kg, Cost/shipment now whole rupees |
| Overview channel tiles (phone) | n/a | numbers only | viewed | numbers only | OK. Totals follow Cr 2dp / L 1dp / K 1dp |
| Sales phone, Customer phone, Ads, CRED | n/a | numbers only | viewed | numbers only | OK. AOV / ASP / CAC whole rupees |
| Screens not meant to change (Product Cost tabs, Inventory Sales allocation / Inward, Logistics performance, Courier allocation, CN received, Profile, Documents, Cogs, Packaging BOM, Customer support, Agent activity, Notifications, Feedback) | 8 of 17 identical; others differ only by load timing (skeleton caught in one run) or sub-1000 pixel clock noise | same | same | same | OK. Customer Behaviour, Sales EBO, Courier allocation, Packaging BOM re-captured on both builds: identical except number format |

On phone, 69 of 123 shots differ from the base. Every difference checked is a number-format change (L now 1 decimal, K 1 decimal, per-unit values whole rupees); no layout moved. Size differences in the first run (Courier allocation, Packaging BOM, EBO, Customer Behaviour) were captures taken before the page had loaded, and vanished on re-capture.

## Tests, build, lint

- `npx vitest run`: 94 files, 870 passed, 9 skipped, 0 failed (includes `rupees.test.js` and `liveRangeCache.test.js`).
- `npm run build`: passes.
- ESLint on changed files: no new errors against `82bf84a2`. One unused helper per file that this work created (`rs0`, `fmtShort`) was removed. The remaining errors in `App.jsx` and `LogisticsCostPage.jsx` were there before.

## NavAI

No change needed. The shared formatters only change what the browser prints. No API payload, endpoint or metric definition changed. The live-range cache keeps the response shape of `/api/bq` (see `LIVE_RANGE_CACHE.md`). A NavAI redeploy is not required for this work.

## Waiting for OK

Nothing reverted. Columns that mix units on purpose are listed under "deliberately left" above.
