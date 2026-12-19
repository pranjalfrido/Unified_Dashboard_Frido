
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

## Agent S1 (focus rings, KPI row alignment, sidebar)
Commit 1f8fea56 (local). Files: `src/index.css` (end of file, "Round 4 (agent S1)"), `src/shell/DesktopSidebar.jsx`, `src/customer/support/SupportHeadV2.jsx`, `src/customer/support/supportV2Css.js`. No api/* edits, no tab-component edits beyond Support head.

### Tick list
- [x] 9. No black focus box anywhere (shared CSS, desktop >= 1024 px with the new layout).
- [x] 6. KPI rows line up; Support Load row has a 6th tile (Avg resolution time).
- [x] 7. Sidebar polish (desktop only).

### 9. Focus box: cause and fix
- Cause (reproduced, before crop in `round4_crops/focus_tile_before_after.png`): any element that has no ring of its own gets Chrome's default keyboard-focus ring, `outline: auto 1px rgb(16,16,16)` = the black rectangle. Selected KPI tiles (`div role=button tabindex=0`, Enter/Space or Tab after a click) are the obvious case. Older components also set `outline: none` inline on dozens of buttons, so keyboard users got no ring there at all. Keyboard-focusable scroll regions (`.stk`, `.ct2sc`, `.iv-dscroll`) showed the black ring too.
- Fix (one block, zero-specificity so every component's own ring still wins): mouse/touch click never draws an outline; `:focus-visible` draws one 2 px `#1f5a3d` ring (inset on scroll regions); an inline `outline:none` on a button/select/tab no longer hides the keyboard ring; `-webkit-tap-highlight-color: transparent` (touch laptops). The selected state is untouched (green underline on tiles, green/white pills and tabs).
- Measured with a Tab walk (70 stops per page, 1366 px) before vs after, count of stops with a black/none ring: Sales Overall 36 to 1, Sales Flipkart 28 to 2, P&L 21 to 0, Ads 25 to 0, Inventory Health 21 to 1, Logistics Performance 41 to 3, Customer Intelligence 22 to 2, Customer Support 46 to 2. The remainder are by design: the sidebar resize handle (own highlight), Recharts svg (outline off on purpose), text inputs (own border highlight).
- Click test (mouse click, computed outline = none, selected style intact), crops `round4_crops/s1_focus_after_click_8pages.png` (Sales Flipkart Orders tile and sub-tab, Sales Overall pill and channel tab, P&L tab, Inventory tile, Logistics Performance tile, Customer tile, Support tile, Courier allocation tab) and keyboard ring crops `s1_focus_after_tab_keyboard.png`.
- Places: every page, tab, sub-tab, pill, toggle, chip, tile, link, row button on Overview, Sales (all channels and sub-tabs), Return analysis, P&L (Channel-wise, Product cost), Ads, Inventory, Logistics (Performance, Cost, Courier allocation), Customer (Intelligence, Support), NavAI, Documents, Inbox, because it is a global rule. Not applied below 1024 px (phone/tablet keep their own rules).

### 6. KPI row alignment
- Support headline: Service health 6 tiles, Load 5 tiles on a 5-column grid. Both rows now share the 6-column grid at >= 1280 px (below that both use the existing 3-column wrap, 2 x 3). New 6th Load tile: **Avg resolution time** = `res_sum / res_n` of the "All" channels row, format hours, lower is better, sub line "N resolved tickets", ⓘ text. Why this one: it is already in the payload (the ART row of Resolution, all channels); CSAT has no survey data in BigQuery (the model's own note says so), reopen rate has no field, tickets per agent has no per-period agent count across channels (agents are only counted per channel). No SQL or API change. For 11 Dec 1-day view: 10.0h, 2,289 resolved tickets. Crops: `s1_support_before.png`, `s1_support_after.png`.
- Audit of every headline card at 1366 x 768 DPR1, 1280 x 720 DPR1.5 (and 1920 for the capture set), tile left edges per row:
  - Two-row headline cards: Customer Support (6 + 6, fixed), Logistics Performance Forward (5 + 5, aligned), Customer Intelligence Overview (4 + 4, aligned).
  - Single-row: Overview, Sales Overall and every channel (5, or 4 on Blinkit/Instamart/Zepto), P&L Channel-wise (6), Ads Overall and every channel (6), Inventory Health (5), Logistics Reverse (5), Logistics Cost Overview/B2C/FTL-PTL (5) and 3PL (7), Customer Intelligence tabs (4 or 5), Product cost (5 tiles in one row per tab).
  - Side-by-side tile groups (Overview "Logistics and ops" 4 + 4, Return analysis "Why customers return" 3 + 3, Inventory Sales and allocation) are separate panels, not stacked rows, left as designed.
  - Result: no misaligned two-row headline card remains.

### 7. Sidebar (desktop only)
Already existed: grouped headings, active light-green fill, thin guide line for sub-items, user card, rail with flyout/tooltip, collapse. Added: more space between groups (24 px above the 2nd and 3rd heading), selected item = light green fill + 3 px dark-green left bar + bold (700) label + darker green hover, badge vertically centred (20 px pill, centred), subtle divider between "Give feedback" and the user card plus a stronger line above the footer, same left bar in the collapsed rail (centred icons, name tooltip on hover/focus unchanged). Gold logo markup not touched. Crops: `round4_crops/sidebar_before_after.png`, `sidebar_rail_before_after.png`.

### Checks
- Phone/tablet pixel diff vs a clean worktree of 66627348 (separate Vite on :5271, dummy env): 9 pages (Overview, Sales Overall, Support, Customer Intelligence, Logistics Forward, Inventory Health, P&L Channel-wise, Ads Overall, Courier allocation) x 390, 360, 768, flag off and on = 54 captures, **0 differing pixels**.
- Laptop (1366, 1920) vs the same base: sidebar-only diffs at x < 240 on Overview, Customer Intelligence (expected, shared sidebar). Number lists: the only figures added by S1 are the new Support tile (10.0h, 2,289 resolved tickets, 63.7% change); other number differences in those captures come from the parallel S2/S3 work in the same worktree (Export buttons, P&L "return 17.3%" line), not from S1.
- Hover test (Support, Logistics Performance): 8 charts, 0 unequal heights, 0 missing tooltips, 0 outside viewport.
- `npm test` 715 passed; `npm run build` ok; ESLint clean on the three touched JSX files.

### Decisions / not done
- Focus ring and tap-highlight are scoped to `>= 1024 px` and `.app-shell.nl`, as phone/tablet must stay identical; the old (non-new-layout) desktop keeps its previous behaviour.
- Text inputs keep their own border highlight (no ring added) and the sidebar resizer keeps its own highlight.
- Recharts svg tabindex elements keep `outline: none` (existing rule); not a clickable control.
- The vite on :5240 is shared with the other agents, so a few captures can show their half-written changes; base-vs-after differences outside S1's scope are listed above.
- NavAI: no metric logic changed except a display tile (avg resolution time, same expression as the existing ART row); nothing to update beyond an optional mention in the support metrics list.
