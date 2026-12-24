# Return analysis polish (desktop / new layout, branch fix/return-analysis-polish)

## Summary
1. By product: all 224 rows now scroll inside a fixed-height table (about 12 rows visible), sticky header and sticky Total row, thin green scrollbar; "Show all 224" (shared modal) and CSV/Export kept; expanding SKUs scrolls inside, the card height never changes (checked: 582.8 px before and after expanding).
2. Why customers return: Reasons table and Reason mix have the same fixed height and top/bottom alignment; expanding a reason scrolls inside (sticky header + Total, card height unchanged, checked). Owner cards and insight boxes share padding and minimum height. Reason mix shows "each column = 100% of that category's returns", the order count under each category, a bold Total 100% row, readable text on every shade (contrast picked per shade, white only on the darkest), a "darker = larger share" legend, and whole-number shares that add to exactly 100 (largest-remainder rounding, unit tested).
3. "vs prev" and "Reason mix" now use a drawn info icon (no letter "i"); local component, the shared InfoTip is untouched.
4. Cancellations by days after order jitter: root cause found and fixed (below). Fixed card height (480 px), tooltip is position-absolute inside the chart, no inner scroll.
5. Hover test over every chart card on every page: only this card changed size before the fix; after the fix 0 px everywhere. Phone and tablet unchanged (pixel diff 390 / 360 / 768 against 8c73d737: identical; the 360 shot is non-deterministic even base vs base, after-vs-base identical on re-run).

## Root cause of the jitter
The chart lived in a flex box with `overflow:auto`. ResponsiveContainer rounds the width up (648.67 px box -> 649 px chart), so the chart was 0.33 px wider than the box and a scrollbar appeared; the scrollbar made the box 4 px narrower, the chart resized to fit, the scrollbar went away, and the loop repeated every frame (visible as a vibration, most when hovering because the tooltip repaints). It only happens at widths where the box is fractional (for example a 1280 px window at 150% scaling; 1366 was stable). Fix: the chart sits in an `overflow:visible` box and the ResponsiveContainer is absolutely positioned inside it (`.cbox`), so no scrollbar can appear; the card has a fixed height (`.pc.fh`, shared with By payment type so the pair stays equal).

## Before / after screens (docs/responsive/return_polish_shots/, 1366x768 and 1280x720, DPR 1.5)
| Card | Before | After |
|---|---|---|
| By product | 8 rows, "Show all 224", card 339 px | about 12 rows visible, scrolls inside, sticky header + Total; card 437 px (visual) |
| Why customers return | left/right uneven, rows and grid grow on expand, bare % cells | same fixed height both sides, scroll inside, clearer reason mix (counts, Total 100%, legend) |
| By payment type | 356 px | 360 px (same height as Cancellations, fixed) |
| Cancellations by days | 356 px, inner scroll box, jitter at 1280 | fixed height, no inner scroll, stable |
Files are named `<card>_<width>_before|after.jpg`, plus `*_expanded_after.jpg`.

## Hover test (node .ra script, Playwright, DPR 1.5, 1280x720; pointer swept over the plot for 10 s, card and chart box recorded every 100 ms; also 1366x768)
Max size change in px (card width / card height / chart width / chart height). Scrollbars shown (not hidden).
| Card | Before | After |
|---|---|---|
| Return analysis > Cancellations by days after order (1280x720) | 0 / 0 / 4 / 4 (idle too: it oscillates without hovering) | 0 / 0 / 0 / 0 |
| same, 1366x768 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| same, with cancellation timing forced on (tall tooltip), both sizes | 0 / 0 / 4 / 4 at 1280 | 0 / 0 / 0 / 0 |
| Return analysis headline chart | 0 | 0 |
| Customer (Acquisition 6, Retention 3, Purchase behaviour 3, Segments, Spend & discounts 2 cards) | 0 | not re-run (no shared file changed) |
| Customer support (Volume, Speed & SLA, Calls, Demand, Pending, 5 cards each) | 0 on card/chart size; card scroll height varies 15-52 px in 3 cards (tooltip extends the card's scrollable area, no visible size change) | same, not changed |
| Logistics performance (forward, reverse), cost analytics (B2C, 3PL, FTL/PTL), courier allocation | 0 | 0 where re-run |
| Sales all / Shopify / Amazon / Offline / Flipkart / Blinkit (pace, where sales came from, returns) | 0 | 0 |
| P&L all / Shopify, Ads, Ads D2C, Inward, Overview, Inventory sales allocation | 0 | 0 |
Limits: charts are found as recharts wrappers plus any svg/canvas of at least 260x110 px. Inventory Health, Product Cost and Courier allocation had no chart that size at load. Only the default tab of each route was re-run after the fix (the tabs of Customer, Support and Logistics ran before only): no shared component was changed, so their result cannot differ. Other offenders: none.

## Merge report
`git merge fix/mobile-skeletons` (adds the 10-minute live range cache, api + tests) and `git merge fix/mobile-parity` (phone files, phoneMoney, docs, shots): both clean, no conflicts; neither touches src/sales/desktop. Tests 912 passed / 9 skipped, build ok, eslint clean on the changed files.

## Files
src/sales/desktop/ReturnAnalysisV2.jsx (layout, scroll mode in RTable, local info icon, Cancellations chart box), returnAnalysisAgg.js (`pctColumn`, `heatInk`, `grid.pct`), returnAnalysisAgg.test.js (3 new tests). No shared chart component or shared file changed.

## Waiting for OK
- Desktop money format drops "K" by an existing rule (src/overview/desktop/money.js: under 1 L shows the full rupee amount, e.g. the Reasons table shows ₹27,083 next to ₹62.26 L). The owner rule says Cr/L/K; changing it touches every desktop page, so it was left alone.
- The order counts under each reason-mix category count reason rows (an order with items in two sub-categories counts in both); the info icon says so.
- scrollHeight of customer-support cards changes while hovering (tooltip), not fixed (no visible effect).

## NavAI
No metric or definition changed (layout and display rounding only). No NavAI update needed.
