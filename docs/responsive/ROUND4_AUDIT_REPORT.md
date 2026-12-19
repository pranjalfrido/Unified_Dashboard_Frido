
## Agent S2 (detail tables, Export, no status strips)

Commits: ac3804e2 (shared pieces + plain Detail tables), category matrix Export commit, 0ca7d7ce (Sales strips), Ads pills commit, 6f2c0a4c (P&L / Inventory / Courier allocation strips), plus the last commit (auto Export + report). npm test 704/704 pass, build OK, ESLint clean on touched files (pre-existing errors in App.jsx / InventoryPage.jsx untouched).

### Tick list
- [x] 1 Detail tables plain: Sales Detail tables "Revenue by channel/category, day by day" (all channels, drill-down included): heat shading and "darker = bigger day" removed; subtitle now "Net revenue · daily". Dark-grey right-aligned numbers, bold Total row + column, sticky header + name column, solid backgrounds, name column fits longest name (cap 260 px, truncates with title).
- [x] Category revenue matrix (every channel, all use FlatCategoryProductMatrix): Total row solid (#f3f6f4 + cover shadow), text #2b3430, first header reads "Category".
- [x] Export button (CSV + Excel): Detail tables (explicit rows: shown measure, granularity, expanded categories, Total row), Category matrix (read from the rendered table: search, sort, expanded SKUs/dates). File names like `frido_sales_revenue_by_channel_gross_daily_2026-12-01_to_2026-12-11.csv`. Verified: file rows/columns equal the on-screen table (12 x 13 and 200 + total).
- [x] Universal auto Export (`TableExportAuto`, desktop new layout only, Overview skipped): any card with a table of 6+ rows and 3+ columns gets the same button in its header unless the card already has its own export. Pages covered: Sales (Return analysis, channel tables), P&L (Channel-wise + Product cost tables), Ads watchlist/products, Inventory, Logistics Performance and Cost tabs, Customer, Support, Courier allocation.
- [x] 8 Strips removed and replaced: Sales channel banner "Data available till..." (Flipkart, Myntra) and "Seller Central only" note (Amazon) and the "Data status" card on Overall + every channel; P&L estimated note + "Net revenue includes estimated" banner text; Ads "report arrives a day late" and "Filtered by" strips; Inventory Sales & allocation data-status card and "showing earlier refresh" note; Courier allocation "update has not arrived" strip. Replaced by: headline pill, header status, footer line, grey "Filtered" pill.
- Kept on purpose (real errors, inside card): P&L "Cost sheet couldn't be loaded"; Courier allocation "Part of the page could not load" (page level, cannot tell which card); Customer/Inventory load-error boxes.

### Shared API for the area agents
- `src/shell/detailTableCss.js` DETAIL_TABLE_CSS: wrap `<div className="dtx"><table>`; `.tot` column, `tr.sum` total row, `tr.sub`, `.dpill.warn|bad` pills.
- `src/shell/ExportButton.jsx`: `<ExportButton get={() => ({headers, rows})} | tableRef={ref} fileName={() => string} sheet="..." />`; `src/shell/exportTable.js`: `exportFileName`, `toCsv`, `downloadCsv/Xlsx`, `readDomTable` (cell `data-x` = raw number).
- `src/shell/EstimatePieces.jsx`: `EstimatedPill {days, note}`, `NotePill {label, note, tone}`, `CardFootNote`; `src/shell/estimates.js`: `headerStatusText`, `estimateNote`, `markEstimated`, `EST` chart constants (opacity 0.4, dash 4 3, labels "estimated" / "still coming in"). `DesktopHeaderV2` props: `estimates {dataTill, estimatedDays, comingIn, note}`, `statusWarn`. `src/sales/desktop/estimateStatus.js` `salesEstimateInfo(data, tab)`.
- Cards that already have their own "Export CSV" link (Ads tables, Inventory) are skipped by the auto button; their pages should migrate to `ExportButton` in the header (not done).

### Not done / decisions
- Chart pattern (c) (lighter estimated days + dashed divider) exists as helper + constants but is not applied to the headline/Ads charts yet. Header status text covers it for now.
- Cohort heatmap, cross-sell affinity and the inventory "Who shipped to whom" grid keep their colour: they are heatmap charts, not detail tables (decision; say if you want them plain).
- Day cells with 0 show a muted dash in the Detail tables (export shows 0).
- Auto export reads rendered rows only: tables that show "50 of 4,630 rows" export the 50 shown. Phone/tablet: all new code is gated to >= 1024 px or desktop-only components (no pixel diff run; not captured).
- Before/after crops: docs/responsive/round4_crops (before_* from the earlier laptop set, after_* from this build): Sales Overall, Flipkart, Ads Blinkit, Inventory Sales & allocation, Detail table, Export.
- Overview untouched except shared HeadlineCard (no change when no estimate is passed).
- NavAI: no metric logic changed; nothing to update.
