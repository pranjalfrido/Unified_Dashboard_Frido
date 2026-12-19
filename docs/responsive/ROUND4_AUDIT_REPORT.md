# Round 4 + audit report

## Phase 1 summary (pushed before Phase 2)
1. Detail tables plain (no heat colouring), shared Export button (CSV/XLSX) on Sales detail tables and auto-added to any 6+ row, 3+ column table (Overview skipped). Agent S2.
2. No full-width notice strips: replaced by "incl. N estimated days" headline pill, header status "Live · data till <date> · n days estimated", card footers. Real errors stay inside their card (P&L cost sheet, Customer/Inventory load errors, Courier allocation partial-load banner).
3. Sub-tabs now filter the data. Cause: new layout D2C sub-tabs only set filters.subChannel and ChannelTabV2 read D2C-wide chMap.Shopify; narrowing existed only in the old ChannelTab. Fixed for D2C and Offline; Amazon/Return analysis/P&L already worked. Details: SUBTAB_BUG_FINDINGS.md.
4. Previous period per D2C sub-tab has only gross; other deltas blank (never compared with all of D2C). SQL drafts for the rest are in the Agent A section.
5. Return % tile on every Sales channel (Blinkit, Instamart, Zepto, International: "Not available") and on P&L Overall + every channel (sub-line "units · orders · return X.X%").
6. Credit notes tile on Sales Offline (all sub-tabs) and P&L Offline.
7. No black focus box: Chrome default focus ring replaced by one green keyboard-only ring (index.css, >=1024 px new layout).
8. KPI rows line up: Support Load row gets a 6th tile "Avg resolution time" (CSAT, reopen rate, tickets per agent are not in the data). Sidebar polish done.
9. Checks: 715 tests, build ok; phone/tablet 0 differing pixels in S1 (54 captures, 9 pages) and A (32 captures, Sales+P&L); S2's own phone diff was not run (covered by S1/A on those pages; remaining pages go to the final check).
10. Not done in Phase 1: hover test and DPR 1.5 numbers pass for Agent A, 1920 tile-edge measurement, estimated-days pattern on charts outside Sales/P&L, own Export links on Ads/Inventory cards still not on the shared button.

---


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

## Agent A (Sales + P&L: sub-tabs, Return %, Credit notes, NavAI docs)

Commits: 7caa2cfe (sub-tabs + Return % + Credit notes, Sales), 04f626dc (P&L tiles), 0e641b1a (estimated-days chart pattern, sub-tab net), lint-fix commit, c4f9532e (NavAI docs), this report commit. npm test 715/715, build OK, ESLint clean on touched files (the D2CReturnAnalysisTab.jsx errors are old).

### Tick list
- [x] 2 Sub-tabs filter the data: D2C MyFrido / Mobility, Offline B2B / Stockist / MT GT / Miscellaneous. Amazon Seller / Vendor Central, Return analysis and P&L sub-tabs already worked (checked, unchanged). Ads sub-views: tabs work; Meta / Google ROAS are spend-share allocations by construction (D2C platform revenue = Shopify net x platform spend share), so both show the same ROAS: needs wording "allocated by spend" (not changed, definition change needs OK).
- [x] 3 Return % tile on every Sales channel tab and sub-tab; P&L Overall + every channel tab (tile + sub-line "return X.X%").
- [x] 4 Offline Credit notes tile: Sales Offline Overall + every sub-tab, P&L Offline.
- [x] 5 NavAI docs (PULSE_METRICS 59 in both copies, PLAYBOOK both copies, ENDPOINT_MAP, repo-scope.json, pulse_test_set.csv rows 154-157). S1 report section was not present, so the Support KPI is not covered.
- [x] Estimated-days chart pattern (lighter dashed line after a divider labelled "estimated") on Sales channel headline charts and P&L headline chart: `Chart` in `src/overview/desktop/SalesTrend.jsx` got an opt-in `estFrom` prop (null elsewhere, so the Overview chart is unchanged).
- [ ] Own Export links to ExportButton: none on Sales / P&L tables (S2 auto button already covers them).

### Sub-tab fix (what was done)
`channelView(data, id, { sub, d2cSub })` (src/sales/desktop/channelView.js): D2C sub totals from `subChannelMap` (+ resolved returns, Mobility net override, same rule as the old D2C tab); categories / products / SKUs from `shopify.skuMap[..].subChannelRows`; daily from `shopify.dailySKU` rescaled to the headline (orders shared by revenue); returns card from `resolvedAggDetail.bySubChannel`. Offline sub: SKU / category rows, daily, previous categories and previous totals from `offline.skuRows / daily / catPrevRows / subCatPrevRows / prevBySub`; the previous-period summary of a sub-tab (`offlineSubPrevSummary`) uses the previous period's own rows of that sub-channel (chSummary now carries `off`, merged with the detail phase in App.jsx). Sub-channels table: one row on a sub-tab (D2C; Offline already filtered). Category-by-day table: `api/cat-daily.js` got an optional whitelisted `subChannel` (one WHERE; D2C raw SubChannel, so ~0.7% from the headline for Mobility). Not verified against live BQ (cached server has no such key: card shows "could not be loaded" in the cached run).
- Where on a D2C sub-tab: previous period is only known as gross per sub-channel. So Net / Orders / AOV / ASP / Return % changes are blank (grey), Top movers shows an explanation, Category mix drops the previous bar and share change, Best sellers show no "new" / change, December pace card is hidden. Never compared with whole D2C.
- Location card and "Why customers return" stay D2C-wide and are labelled so.
- Decision: sub-tab headline Net follows the old D2C tab rule; the Sub-channels row Net on a sub-tab is set equal to it (the table's netCalc value differed: MyFrido 8.48 vs 8.28 Cr in the 1-11 Dec cache). Mobility's manager net override means MyFrido net + Mobility net (8.74 Cr) is not equal to Overall net (8.91 Cr); gross and orders add up exactly.
- Tests (src/sales/desktop/subTabs.test.js, 11 tests): headline gross equals its Sub-channels row, sub-tabs sum to the channel, entity table single row, daily sums to headline, prev fields empty, Offline groups sum to Overall, credit notes add up, Return % rules.
- Extra finding ("The dashboard could not load" after D2C MyFrido to Mobility): not an app error. The text comes from the boot watchdog in index.html: if nothing has drawn after 12 s, it reloads once, and a second boot within 120 s (same browser session, `sessionStorage frido.bootReloadAt`) shows that message. A second `page.goto` in one capture session while the dev server was busy compiling hits exactly that. Clicking sub-tabs MyFrido, Mobility, Overall, Mobility, MyFrido in one session: no error, and the /api/bq request is identical for both subs. No code change.

### Return % per channel
| Channel | Page | Field / formula | Status |
|---|---|---|---|
| D2C (+MyFrido / Mobility) | Sales | `shopify.resolvedAgg` / `resolvedDailySKU` total return rev ÷ gross, sub from `bySubChannel`; "Expected return %", limit 25 | yes; sub change blank |
| Amazon (+Seller / Vendor) | Sales | `amzSC` + `amzVC` resolved rows ÷ gross; limit 20 | yes (Seller / Vendor from own rows) |
| Flipkart, Myntra, EBO, CRED, Firstcry | Sales | `<ch>.resolvedAgg` ÷ gross; limits 15 / 15 / 10 / 10 / 10 | yes |
| Offline (+ sub-tabs) | Sales | credit notes incl. GST ÷ gross ("Return %", booked); limit 10 | yes, sub change real |
| Blinkit, Instamart, Zepto | Sales | no return data | tile says "Not available for <channel>" |
| International | Sales | pending card, no tiles | not available |
| All channel tabs | P&L | returned revenue of the "Expected returns / Credit notes" step ÷ gross | yes; Blinkit / Instamart / Zepto / International "Not available for <tab>" |
| Overall | P&L | `salesMetrics(data).totalReturnPct` (= Sales Overview) | yes; no change shown (no previous figure) |

### Checks
- Numbers 1366 (1-11 Dec cache, base 66627348 vs now): Sales Overall, D2C, EBO identical. Changed only by additions: Amazon, Flipkart, Blinkit, Offline gain the Return % tile (Offline also Credit notes: ₹9.12 L, 5.4% of gross, Return % 5.4%, limit 10%); Flipkart 13.5% (limit 15%); Blinkit "Not available for Blinkit". P&L Overall sub-line gains "return 17.3%" and a tile. Sub-tab pages now differ from Overall (intended): MyFrido 11.74 Cr, 74,282 orders, return 20.4%; Offline B2B 1.82 Cr, 363 orders. Not run at DPR 1.5 / 1280x720 or 1920 (budget).
- Phone 390x844 and tablet 768x1024, flag off and on, Sales and P&L, tabs default / D2C / Offline / Amazon (32 captures each side, clean temp worktree of 66627348 on a spare port): 0 differing pixels in all 32. Renders verified. The temp worktree folder `C:\wt-a-base` still holds only a node_modules junction (git entry removed; Claude's safety check blocked the final rmdir): delete it by hand, it is a link, not a copy.
- Hover test not run (budget). The only chart change is the opt-in estimated-days drawing.
- Crops: docs/responsive/round4_crops/A_sales_d2c_myfrido.png, A_sales_offline_tiles.png, A_sales_flipkart_estimated_chart.png.

### SQL drafts (not built)
1. Previous period per D2C sub-channel (orders, units, daily, categories, SKUs): add `SubChannel` to the GROUP BY of `prevShopify`, `prevShopifyDaily`, `shSubCategoryPrev`, `shSKUPrev` in api/bq.js (extra column, same scan); then fill `d2cSubPrevSummary` and drop the `noPrev` flag.
2. Geo by sub-channel: `GROUP BY SubChannel` in the D2C state / city / region / tier CTEs of api/bq.js and a `subChannel` field on `stateMap` rows; then remove the "all of D2C" label.
3. Return reasons per sub-channel: `SubChannel` column in the `returnReasons` query (the Return analysis API already has it).
4. Amazon SC / VC previous period (scopes) per account type for category / SKU rows.

### NavAI
Updated (docs only): PULSE_METRICS 59 (both copies), PULSE_PLAYBOOK (both), ENDPOINT_MAP (cat-daily `subChannel`, note 3a), repo-scope.json (+channelView.js, cat-daily.js), pulse_test_set.csv 154-157. No lib code changed. Reminder: NavAI needs a canary redeploy to pick up the knowledge files (merging to main does not redeploy).
