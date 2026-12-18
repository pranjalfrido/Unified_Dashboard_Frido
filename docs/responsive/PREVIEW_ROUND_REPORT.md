# Preview round report

## A-global (hover, headline)

Rules A1, A2, A9, A10. Local commits on `revamp/desktop`, nothing pushed. No BigQuery was used (cached local data only); no `api/*` change. Phone and tablet code paths untouched (all edits are in desktop-only components or `@media (min-width:1024px)` blocks).

### A1. Hover never changes a card's height
- Cause found: the shared trend `Chart` (`src/overview/desktop/SalesTrend.jsx`) draws its hover tooltip in a `.st-tip` box, but the `.st-tip` / `.st-chart` styles only lived in the Overview `SalesTrend` block. Everywhere else the chart is drawn (Overview headline, Sales overall + every channel headline, Sales Returns, P&L headline) the tooltip had no CSS, so it was a plain block under the chart and the card grew about 20 px (1.5 cm) while hovering. Fix: the chart now carries its own tooltip CSS (`position:absolute; pointer-events:none`, kept inside the chart width, nowrap). One fix covers all those cards.
- Other charts already used floating tooltips (Ads `av2-tip`, recharts tooltips, Inventory history, Where-gross-revenue map). Two charts only had browser `<title>` tooltips (Logistics Cost monthly chart, P&L Margin-vs-size dots): both now have a styled floating tooltip (`.xgc-tip`, `.dottip`), absolute, pointer-events none, clamped inside the chart box. The P&L channel Margin matrix (`MarginMatrix`, shared with the phone layout) keeps its native `<title>` tooltips: they never touch the layout and the phone must stay identical.
- Two chart types have no hover detail at all (every value is printed on the chart): P&L Product cost trend line and Ads "Last 6 months". Nothing can grow there.
- Test `.laptop/hover_test.mjs` (1366x768, every page of the capture list plus the extra list: channels, returns, product-cost sub-tabs, OOS loss). For each chart it measures every outermost card and the page body before, while hovering (5x2 grid plus the centres of the chart's own interactive children) and after leaving; records equality (+-0.5 px) and whether a floating tooltip appeared and stayed in the viewport. Before the fix: Overview and Sales overall headline charts changed by 20 px. After: **164 charts on 64 pages, all equal (max change 0.0 px), 145 with a floating tooltip, 8 with a native title tooltip only, 11 with no hover detail by design (printed values), 0 tooltips outside the viewport.** Raw data: `C:\wt-revamp-baseline\laptop\hover_test.json` (capture list, 88 charts / 27 pages) and `hover_test_extra.json` (76 charts / 37 pages).

| page | charts | height equal (±0.5 px) | floating tooltip | native title only | max change px |
|---|---|---|---|---|---|
| overview | 1 | 1 | 1 | 0 | 0 |
| sales_overall | 2 | 2 | 2 | 0 | 0 |
| pnl_productcost_overall | 1 | 1 | 0 | 0 | 0 |
| pnl_channelwise_overall | 2 | 2 | 2 | 0 | 0 |
| sales_channel_shopify | 3 | 3 | 3 | 0 | 0 |
| ads_overall | 3 | 3 | 2 | 0 | 0 |
| logistics_perf_forward | 1 | 1 | 1 | 0 | 0 |
| inventory_sales_allocation | 1 | 1 | 1 | 0 | 0 |
| inventory_inward | 1 | 1 | 1 | 0 | 0 |
| logistics_perf_reverse | 1 | 1 | 1 | 0 | 0 |
| customer_intel_overview | 1 | 1 | 1 | 0 | 0 |
| logistics_cost_overview | 2 | 2 | 2 | 0 | 0 |
| support_overview | 5 | 5 | 5 | 0 | 0 |
| customer_intel_acquisition | 6 | 6 | 6 | 0 | 0 |
| logistics_cost_b2c | 7 | 7 | 7 | 0 | 0 |
| customer_intel_retention | 3 | 3 | 3 | 0 | 0 |
| support_volume | 5 | 5 | 5 | 0 | 0 |
| customer_intel_purchase | 3 | 3 | 3 | 0 | 0 |
| customer_intel_segments_rfm | 1 | 1 | 1 | 0 | 0 |
| support_speed_sla | 5 | 5 | 5 | 0 | 0 |
| logistics_cost_ftlptl | 7 | 7 | 7 | 0 | 0 |
| customer_intel_spend_discounts | 2 | 2 | 2 | 0 | 0 |
| support_calls | 5 | 5 | 5 | 0 | 0 |
| logistics_cost_3pl | 5 | 5 | 5 | 0 | 0 |
| support_demand | 5 | 5 | 5 | 0 | 0 |
| support_pending | 5 | 5 | 5 | 0 | 0 |
| support_detailed_kpis | 5 | 5 | 5 | 0 | 0 |
| sales_ch_flipkart | 2 | 2 | 2 | 0 | 0 |
| sales_ch_amazon | 2 | 2 | 2 | 0 | 0 |
| sales_ch_ebo | 3 | 3 | 3 | 0 | 0 |
| sales_ch_blinkit | 2 | 2 | 2 | 0 | 0 |
| sales_ch_cred | 2 | 2 | 2 | 0 | 0 |
| sales_ch_firstcry | 2 | 2 | 2 | 0 | 0 |
| sales_ch_instamart | 2 | 2 | 2 | 0 | 0 |
| sales_ch_zepto | 2 | 2 | 2 | 0 | 0 |
| sales_ch_myntra | 2 | 2 | 2 | 0 | 0 |
| sales_returns | 2 | 2 | 2 | 0 | 0 |
| sales_ch_offline | 2 | 2 | 2 | 0 | 0 |
| sales_shopify_myfrido | 3 | 3 | 3 | 0 | 0 |
| sales_shopify_mobility | 3 | 3 | 3 | 0 | 0 |
| pnl_ch_shopify | 2 | 2 | 1 | 1 | 0 |
| sales_amazon_sc | 2 | 2 | 2 | 0 | 0 |
| sales_amazon_vc | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_ebo | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_amazon | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_flipkart | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_blinkit | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_cred | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_firstcry | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_instamart | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_zepto | 2 | 2 | 1 | 1 | 0 |
| pnl_ch_myntra | 1 | 1 | 1 | 0 | 0 |
| pnl_ch_international | 1 | 1 | 1 | 0 | 0 |
| pnl_productcost_domestic | 1 | 1 | 0 | 0 | 0 |
| pnl_ch_offline | 2 | 2 | 1 | 1 | 0 |
| pnl_productcost_import | 1 | 1 | 0 | 0 | 0 |
| ads_ch_amazon | 3 | 3 | 2 | 0 | 0 |
| ads_ch_flipkart | 3 | 3 | 2 | 0 | 0 |
| ads_ch_d2c | 3 | 3 | 2 | 0 | 0 |
| ads_ch_myntra | 3 | 3 | 2 | 0 | 0 |
| ads_ch_zepto | 3 | 3 | 2 | 0 | 0 |
| ads_ch_blinkit | 3 | 3 | 2 | 0 | 0 |
| ads_ch_instamart | 3 | 3 | 2 | 0 | 0 |
| inventory_oos_loss | 1 | 1 | 1 | 0 | 0 |

### A2. Headline cards shorter (1366x768, px; old = previous round, limit asked <= 500)

| Page | Before | After | Note |
|---|---|---|---|
| Overview | 549.8 | 499.8 | pill beside number cannot fit in the narrow card (right column), so deltas stay under the value; saved by chart 200 px, tighter tile rows, "6 channels" lines on one line |
| Sales overall | 556.0 | 484.5 | pace box 2 text lines + bar, pill beside number |
| Sales every channel (D2C shown; all channels use the same card) | 534.0 | 484.5 | same |
| P&L overall | about 588 | 520.2 | Room-for-ads box is the floor (bar + two notes); minimum without removing a sentence |
| Logistics Cost overview | 553.8 | 497.6 | legend rows, chart 176 px below 1440 |
| Logistics Cost B2C / FTL-PTL / 3PL | 505.8 / 529.8 / 505.8 | 457.3 / 457.3 / 438.1 | |
| Ads overall | 539.3 | 515.8 | pace box compacted; tiles keep pill + sub on one row (3 rows already) |
| Customer overview | 558.4 | 531.6 | tiles: pill beside number |
| Customer Acquisition / Spend | 474.2 / 493.4 | 448.9 / 468.2 | |
| Logistics Performance (Forward / Reverse) | 558.2 | 552.7 | minimum: hero + two tile groups + status box + chart + legend, no figure may go |
| Support (all 7 tabs) | 558.2 | 548.7 | same reason |
| Inventory Inward / Sales and allocation | 536.7 / 525.9 | unchanged | already compacted in the fix round; the Source box sets the height |

Not reached <= 500 (minimum reported, because getting lower would mean removing a figure or a sentence): P&L 520, Ads 516, Customer overview 532, Inward 537, Sales and allocation 526, Logistics Performance 553, Support 549. Charts: 200 px below 1440 px on Overview, Sales and P&L (was 220 / 230); Cost 176 px; others were already <= 200. Chart heights at 1440 and above are unchanged.
- Top-right box (Sales / Overview card): December pace is now a header line + a thin bar + one comparison line (was header, bar, two wrapped lines). P&L Room-for-ads box is wider (clamp 360-570 px) so its notes use fewer lines. Cost Spend-split box legend tightened.
- Crops (old left, new right): `docs/responsive/preview_round_crops/a2_*.png`.

### A9. Underline
Ads big number and the selected Ads KPI value no longer get `text-decoration: underline` (selected state keeps the green label). No other tab had one (checked all `underline` rules in desktop CSS: only hover-underlines on links).

### A10. Delta beside the number
- Sales / Overview headline tiles and P&L headline tiles: delta pill next to the value (was on its own line), "was ..." line below. Tiles wrap back to the old stacked layout only when value + pill do not fit (Overview card, narrow).
- Logistics Performance and Support tiles (`.xg-kgrp .xc-kpi`) and Customer Intelligence tiles (`.xu-kpi`): pill beside the number, sub text on its own line (3 rows before and after, so no height gain, but consistent).
- Logistics Performance NDR flow tiles: the % sits beside the number (`.xg-fl`).
- Ads and Cost tiles keep pill + sub on one row (already 3 rows; putting the pill beside the number made 6 of 6 tiles wrap at 1366).

### Verification
- Gutters 24 (32 at 1920) unchanged on every page and size; vertical gaps 16 (changes of 0.1 px only); max bottom-empty and overflow counts equal or lower than the previous round on all four sizes (the only "bottom-empty 178" is Logistics Performance Reverse, present before, data/cache artefact).
- Phone and tablet (390x844, 360x780, 768x1024, flag off and on) vs `before`: 114 files, 0 changed pixels except the known noise Overview tablet 2786 and Support phone360 flag 3588.
- Numbers (before = previous round text, after = this round) at 1280, 1366, 1440, 1920: no change except the P&L Product cost mock "Calculated ..." clock text, and Logistics Performance Reverse at 1280 / 1440 (the local cache answered the Reverse request with the Forward file in the old capture and with the real Reverse file now: same cache-key collision as item i of the fix round; 1366 and 1920 are identical).
- `npx vitest run` 58 files / 604 tests pass; `npm run build` ok; ESLint clean on every touched file.
- NavAI: layout only, nothing to update.
