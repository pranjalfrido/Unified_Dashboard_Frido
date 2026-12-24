# UI fixes: tables, row heights, chart axes (branch fix/ui-tables-charts)

Look only. No number, formula, API or data file changed. Before/after screenshots are in `before/` and `after/` (1440 px unless the name says otherwise; the day-by-day shot is at 1030 px because the cached range has too few days to scroll at 1440).

## What changed
| # | Spot | Cause | Fix | Before to after |
|---|------|-------|-----|-----------------|
| 1 | Sales, Amazon (and every channel): "Revenue by category, day by day" | in the capped card `th{position:static}` also switched off the sticky left on the **header** of the first column, and the edge shadow was a 1 px line | `.dtx-cap` now keeps the sticky header and first column (solid background, header corner on top), 3 px soft shadow on the right edge, Total row sticky at the bottom (View all window scrolls inside). `src/shell/detailTableCss.js`, `DetailSection.jsx` | `amz_daybyday_narrow__1030.png` |
| 1b | **Every** wide table in the app | each table had its own sticky rules (or none) | one shared rule: `src/shell/stickyTables.js` tags each table inside a horizontally scrolling wrapper (`data-stk`, solid colour taken from the wrapper, so dark tables stay dark); CSS block at the end of `index.css` pins first column + header + footer/Total row. Zero specificity (`:where`), so a table that styles its own first column keeps its look; opt out with `data-no-stk`. | sweep: wide tables without sticky first column 1 to 0 |
| 2 | Category mix, Best sellers (Overview, every channel tab) | the hidden pane (Sub-category / SKUs) set the card height and the visible rows were stretched to it (`height:100%`, `flex:1`); one-row tables stretched to 553 px | hidden pane is `display:none`, rows fixed: 50 px two-line rows, 40 px footer row; cards size to content | Category mix 53-64 px (up to 553) to 50; Best sellers 57 to 50 |
| 2b | Return analysis "Why customers return" / Biggest fixes (P&L) | `height:100%` / `minHeight:100%` on tables; fix rows padded 9 px | auto height; Biggest fixes rows 50 px | reasons 86 to 53 (2-line) / 33; fixes 57 to 51 |
| 2c | Overview Products / States list | `table{height:100%}` | `height:auto` | no stretched rows |
| 3 | P&L Margin matrix (desktop `PnLWatchV2` and shared `MarginMatrix`, laptop and phone) | y range = min..max of every product, tick every 10 | `src/shell/axisRule.js` `axisFor()`: range of the non-outlier products (1.5 x IQR fences) + the CM1 bar, 6 % padding, nice steps, **max 7 ticks** (5 on phone). Outliers are pinned to the axis edge with a small arrow (`EdgeArrow.jsx`); the tooltip keeps the real CM1 (`CM1 -770.4% (off the scale)`). 30 % line and quadrant labels unchanged. The chart card and "Biggest fixes" card now size to their content (`align-items:start`). | `mm_outliers_laptop.png`, `mm_outliers_mobile.png` (two products at about -770 %: axis -40 % to 80 %, 7 ticks) |

## Sweep (item 4)
`sweep.mjs` opens every page / tab / sub-tab (the 74 routes of `shoot.mjs`) at 1440 and 390 px on the cached data and measures: wide tables whose first column is not sticky, table rows over 60 px, crowded or overlapping chart labels, lists of tall rows.
Result (`sweep_before.json` on main, `sweep_after.json` on this branch):
- wide tables without a sticky first column: 1 to 0
- table sections with rows over 60 px: 31 to 2 (the two left are "By payment type" with a 3-line cell, 68 px, and the Return reasons rows that wrap to two lines, 53 px)
- overlapping chart labels: 0 / 0. Axes with more than 8 labels: none (the 10-tick axes the first scan reported are two axes counted together, or axes drawn without labels).
- phone: no wide table without a sticky first column (ResponsiveTable and FullScreenTable already pin it); the only phone change is the Margin matrix axis. Phone list rows (62-74 px, three lines, touch targets) were left as designed.
- hand-drawn charts elsewhere (`niceTicks` in ads, cost, history, product-cost, sales trend) are zero-based and already limited to 4-5 ticks.

## How to reuse
- table: nothing to do (automatic). Put `title` on the first-column cell, `tr.sum` on a Total row.
- chart axis: `axisFor(values, { include: [targetLine], maxTicks: 7 })` then `ax.place(v)` -> `{ v, edge }`; draw `EdgeArrow` when `edge` is set.

## Tests
`src/shell/stickyTables.test.js` (5), `src/shell/axisRule.test.js` (6), `src/responsive/MarginMatrix.test.js` (2: two -770 % products, at most 7 ticks, 2 arrows, real value in tooltip, phone too).

## NavAI
No NavAI change: no endpoint, metric or data file touched.
