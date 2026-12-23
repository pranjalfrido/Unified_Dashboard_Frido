# fix/ui-cards-align — follow-up to fix/ui-tables-charts

Rules (shared, not per page):
1. **Cards in one row are the same height.** Side-by-side cards stretch to the taller one again (`align-items: stretch`). The earlier
   "size to content" change is reverted for: P&L Margin matrix + Biggest fixes (`PnLWatchV2.jsx`), the older P&L matrix/fixes row
   (`PnLChannelTab.jsx`), Sales Category mix + Best sellers (`WhatSold.jsx`). The tall-row bug stays fixed (rows are fixed-height,
   no `height:100%` on tables/lists), so the extra space is blank card space at the bottom, never stretched rows.
2. **Charts are drawn 1:1 in screen pixels** (`src/shell/useBoxSize.js`): the SVG gets the real width of its box instead of
   `viewBox` + `width:100%`, so axis labels, quadrant labels, the bar label and captions are always 11–12 px.
   Applied to: Margin matrix (desktop, `PnLWatchV2.jsx`), `MarginMatrix.jsx` (older laptop layout + phone), Margin vs size (`PnLOverallV2.jsx`).
3. **Margin matrix:** chart height follows the card (420–480 px, 480 on a 1440 screen). Quadrant labels (GROW / STARS / REVIEW / FIX FIRST)
   sit in a strip above and below the plot area, so a marker pinned to the edge never covers a label.
4. **Biggest fixes:** top 10 rows (was 6), 40 px rows with the normal 13/12 px text, "Top 10 of N" + "View all N →" pinned to the card bottom.

Sweep (`sweep.mjs`, cached data, every page/tab at 1440 and 390; flags side-by-side cards of different height and SVG text scaled > 8 %):
- before (previous branch): Category mix | Best sellers 719 / 616 px (Sales, every channel), Margin matrix | Biggest fixes 527 / 439 px, Margin vs size scale 1.40
- after: 0 card rows with different heights, 0 scaled chart text (except the India tile map: 0.85, tile geometry, labels ≈ 10 px, unchanged).

Screenshots: before_* / after_* in this folder. Numbers are unchanged. NavAI: no change needed.
