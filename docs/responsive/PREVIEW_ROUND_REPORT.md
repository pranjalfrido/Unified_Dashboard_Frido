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

## A-global 2 (theme, font, badges, strips)

Local commit on `revamp/desktop`. Cached data only, no BigQuery, no `api/*` change. Phone / tablet untouched (all edits are v2 desktop components, `.app-shell.nl` rules or `v2on` / `isDesktopNL()` gated).

### A4. One green theme
- `src/shell/seriesPalette.js`: `SERIES` = `#1f5a3d #2f7a55 #5e9a78 #8fb8a0 #c4dccd`, then slate `#6b7c86 #95a3ab #3f4d55` (only from the 6th series). `TOTAL_NEUTRAL` is now `#c4dccd` (lightest green; Logistics Cost monthly Total bars, lines on top are B2C `#1f5a3d`, FTL/PTL `#2f7a55`, 3PL `#5e9a78`). Single series bars and lines are `#1f5a3d`. Sand / brown / yellow / grey entries are gone.
- Greens `#a8c9b3 #7fae91 #7fb094 #dfe9e3` in every desktop kit (customer, inventory, support, cost, courier allocation, overview, OOS, health) replaced by palette values.
- Ads: channel dots / bars follow palette order (D2C, Amazon, Flipkart, Myntra, Blinkit = greens; Zepto, Instamart, CRED = slate shades; Other = slate). On a single-channel tab (`setAdsSolo`) chart, legend and table dot are all `#1f5a3d`, so Zepto "Last 6 months" is no longer brown/slate. Highest / lowest day bars and the projection hatch are palette greens. Channel table dot matches the chart colour.
- Logistics Cost: Total bars green, drift chart "rest" lines slate (top 5 greens), B2C line / dots / legend square use the palette (were teal `#175a4a`). 3PL, FTL/PTL, B2C charts read from the palette.
- Customer Acquisition trend line (was yellow) = palette green; Inward "Sales units" line and Import source = palette; P&L product bar ("Where each rupee goes") = greens; Sales What-sold / Where cards, Return-analysis buckets (were teal) = palette; Overview logistics outcomes / right column / new-vs-repeat = palette (Lost/damaged is dark red, Cancelled amber: semantic).
- Legacy teal `#1f6f5c` / `#175a4a` legend squares and in-cell bars inside new-layout pages are caught by one `.app-shell.nl` rule in `index.css`; margin-matrix dots (shared with phone) by `.app-shell.nl circle[fill=...]`.
- Colour scan (`.laptop/theme_scan.mjs` + `.laptop/theme_report.py`; every capture-list page and every extra page: 73 pages at 1366x768, Ads on all 8 channel tabs): collects fill / stroke of chart marks, legend dots, thin bars. Final result: **every colour is in {palette, slate shades, semantic red / amber / status green, neutrals}**, except the map / heat-tile green ramps (Sales "Where" state tiles, computed intensity of one green hue, kept by design). Before this round the same scan found 40+ off-palette colours incl. `#c8a96a`, `#8c7651`, `#d8c9a0`, `#9cc4ad`, `#2bb3a3`, `#b4bdb8`, `#d5dbd7`, `#cfd6d2`, `#b9c2bd`, `#d9b45a`.
- Left as semantic on purpose: red / amber / status green dots and bars (watchlists, return limits, growth up / down bars, P&L bridge cost steps, TAT buckets), margin heat cells.

### A5. One font
- Family scan (computed font-family of every visible text node, 73 pages): only `Inter` remains. Found and fixed: `Plus Jakarta Sans` on Product cost pages (inline `TK.display`; now `.app-shell.nl [style*="Plus Jakarta Sans"]` to Inter), `JetBrains Mono` SKU text on P&L channel product table (now `var(--font)`), `"Inter Variable"` first in the Courier allocation stack (now `'Inter'`).
- Logistics Performance "What stands out" and everything below: cause was `h3` without a font-weight (the app resets headings to 400) in `.xg-ch h3` (card titles, 15.5 px / 400) and `.xg-stcard h3` (16 px / 400), while every other page uses 15.5 px / 700 / -0.01em. Fixed both. Same defect found and fixed in Logistics Cost (`.xgc-say h3` was 16 px / 400, `.xgc-pth h3` 15.5 / 400) and the Product cost in-house heading.
- Scale scan (size x weight): card titles 15.5 / 700, section headings 17 / 700, KPI numbers fluid (21.9, 23.2, 35.5, 46.4 px clamp values, left), body 12-13 px. No remaining title-sized text below weight 600 except the `⋯` glyph and the International sales page title line (16 / 400, not touched).

### A6. Strips
- Customer Support: "Yesterday's support data loads at 11:00 IST" strip removed from the desktop page; the text now sits in the headline "Interactions" ⓘ (also still in the What-stands-out watch line when it applies). Phone / legacy pages keep their strip.
- P&L Overall: "Partial: COGS, margins and marketing aren't complete..." strip moved into the headline "Gross revenue" ⓘ. The "Cost sheet couldn't be loaded" alert (logic unchanged, cogs loader untouched) is now one small amber line inside the headline card (`h.banner`, no box). P&L channel tabs: the same alert uses that line; the static `marginInfo` note moved into the headline ⓘ.
- Other standing strips found (kept, they are data / status, not static info): P&L "In progress" note and "estimated days" notes, Ads "◌ pending" foot line, Customer / Inventory freshness chips.

### A8. Badges
- Sales category / entity tables (`EntityTable`, shared by every channel tab: the "FO / PI / CO" two-letter badges) and the Overview channels table no-logo fallback now show an 8 px dot (`#1f5a3d`, slate for muted rows). Ads category / platform tables lost their one-letter fallback badge (the palette dot is already there). Not changed: Logistics Cost courier initials badge (shared with phone) and the Overview "±" adjustment row.

### Verification
- Phone 390 / 360 and tablet 768, flag off and on (114 files) vs previous captures: 0 changed pixels except the two known noise files (Overview tablet 2786, Support phone360 flag 3588). Cost 3PL phone390 now 0.
- Numbers (`.laptop/_numcheck_a4.py`, 1366 and 1920): only differences are Support "00 / 11" tokens (the removed 11:00 strip text) and the Product cost "calculated" timestamp.
- Tests 604 passed, `npm run build` ok, ESLint: no new findings (existing unused-var errors in LogisticsCostPage, SupportDesktopV2 `SecHead`, PerfSectionsV2 `cell` are older).
- Crops: `docs/responsive/preview_round_crops/A4_*`.

## T4 Customer

Local commits on `revamp/desktop`. Cached data only, no BigQuery, no `api/*` change. Phone/tablet untouched (v2 components, `.app-shell.nl`, desktop header only).

### H1 / A7. "What stands out" always even
- `INTEL_RULES.maxLines` and `SUPPORT_INSIGHT_RULES.maxLines` 5 -> 6. If the (deduped, capped) count is odd, the first "next-best" point from a per-tab `extras` list is added (same dedupe, never repeats a line shown); nothing is ever dropped. Support: dedupe now runs BEFORE the cap (before, the page dedupe ran after the cap, so Daily lost the pending line and the calls line and showed 4 by luck).
- Points added on the frozen 1-11 Dec view (Intelligence) and the 11 Dec Daily view (Support):
  - Overview (3 -> 4): "New customers fell 6.3% to 46,808, 23,135 returning." (the other extras are Repeat rate and ROAS vs previous period)
  - Acquisition (1 -> 2): "CAC is ₹613, down 1.1% on the previous period (₹620)." (then New customers change, best weekday)
  - Retention (5 -> 6): "Average retention is 5.0% after month 1 and 1.9% after month 6." (the "1 / 6" tokens in the number diff)
  - Purchase, Segments, Spend were already even (4); extras exist for them (exactly twice buyers, top-revenue segment, full-price share) for other date ranges.
  - Support: Weekly / Monthly were 2 (even); Daily is now 6 (partial-day, contacts per order, chat reply, SLA, pending over 8 days, calls answered) instead of 4. Extras if odd: interactions change, escalation level, FCR level, calls answered, pending, chat reply inside target.
- Tests: `customerInsights.test.js` (even on every tab at two "today" dates, extras never repeat, never drops, Support dedupe-before-cap).

### H2 / H3
- Acquisition trend line is `#5e9a78` (palette green) in the capture and colour scan.
- Intelligence / Support switch now uses the standard pill tabs (`ScrollTabs` CSS `.st2 .stab`, exported as `SCROLLTABS_CSS`; selected pill green). Desktop header only.

### H-S1. Support headline
- Before: big "Interactions", sparkline, channel mix box, Load row, Resolution row, chart. After: **Service health** row (First response time = chat agent FRT, Resolution rate (FCR), Pending beyond SLA, Escalation rate, Calls answered) + **Load** row (Unique customers, ITO, ITU, Tasks/order, Tasks/unit) + chart with the channel mix box beside it. Same tile pattern (delta chip beside the number). "Unique customers" is no longer chart-linked, so it has no green selected fill; the channel mix box is the 'by channel' chart selector (green outline when selected).
- **What "Interactions 24" meant:** the count of Freshdesk tickets (parent + blank, spam included) of the latest period. In the Daily view that is yesterday, and before 11:00 IST yesterday's data is only partially loaded (the support table rebuilds at 11:00), so the number is a partial-day count (24 instead of ~2,600) and its delta is meaningless. A number that is wrong for part of every morning is not a headline, so it was removed from the lead. Still reachable: channel mix total (4 channels), bar labels of the chart, "Interactions" row in Detailed KPIs, ITO/ITU tiles, What-stands-out lines. The 11:00 IST explanation (A6) now sits in the Service health ⓘ.
- MCR left the headline (kept in Detailed KPIs, "Contact resolution"). "Pending beyond SLA" = the watchlist's pending rule (parent + child open over 8 days; value and "of N pending" identical to the watchlist tile).
- Headline height at 1280 / 1366 / 1440 / 1920: 571.9 / 548.7 / 677.7 / 677.7 -> 483.9 / 460.7 / 538.7 / 538.7.

### H-S2
- Top volume drivers shows the top 8 with "Show all" (12), so the Volume pair is about 560 px instead of 720; the watchlist tiles lost their forced 96 px minimum (height now follows content). Hidden rows are reachable via Show all and the Detailed KPIs "Volume drivers" table.

### H-S3. Agent leaderboard
Not reproducible. On local data it renders at 1366 and 1920 (5 agents, 316 / 340 px high, not clipped by any overflow / display / visibility on its ancestors); it is the last card of Demand and nothing I added caps it. No code change for it. The data-driven guard remains the only way it can vanish (`data && latest`: error banner or still loading).
### H-S4
11:00 IST strip is in the ⓘ (verified); all seven section jumps land at 128 px, below the 100 px sticky bar, at 1366 and 1920.

### Verification
- Gutters 24 / 32, vertical gaps 16 (the 53 px gap is the section heading, as before), max bottom-empty and overflow counts equal; hover test: Customer overview, Acquisition, Support all equal (12 charts); colour scan: only palette + semantic; fonts: Inter only.
- Phone 390/360 and tablet 768, flag off and on (25 Customer files) vs `before`: 0 changed pixels except the known noise Support phone360 flag 3588.
- Numbers (a4 = previous round vs now, 1366): Intelligence only the clock "01 -> 00" and the added points above. Support: removed headline figures 2,603, 3,010, 13.5%, MCR 35.2% (+0.1), one 915 tasks, and drivers rows 9-12 (496, 507, 553, 568 and their %, "per 100 orders" values) now behind Show all; added Pending beyond SLA 1,124 / 5,870, the pending and calls "What stands out" lines (782 / 342, 93.6%, 3.9 pts).
- `npx vitest run` 59 files / 617 tests pass; `npm run build` ok; ESLint clean on touched files.
- Not done: Customer overview headline stays 531.6 at 1366 (A2 target 500) - would need a figure removed. NavAI: Support headline tiles / stands-out counts are display only, nothing to update.
- Crops: `docs/responsive/preview_round_crops/t4_*`.

## T3 Logistics, Courier allocation

Local commits on `revamp/desktop`, cached data only, no BigQuery, no `api/*` change. Desktop only (`.app-shell.nl` / `v2on` / `isDesktopNL()`); phone and tablet untouched.

### Performance
- G1 font: "What stands out" and the sections below use the same 15.5 / 700 titles (verified in the font scan: only Inter).
- G2 courier watch strip ("Watch ... · Best ..."): one line (`.xg-call.xg-one`, nowrap + ellipsis, no min-height, 2 px / 8 px margins). `Callout` got an opt-in `line` prop; the TAT cards keep their two-line callouts.
- G3 Weight slab: the empty full-width table card is now table (left) + chart (right): bars = shipments (or value, follows the Qty / Value switch) `#1f5a3d`, RTO % line red `#b5483b` on a second axis, tooltip as the other charts. Same numbers; chart added only.
- G4 NDR tiles: % beside the number (A10), verified.
- G5 Reverse (App.jsx `fetchLogistics`): (1) `logistics_stale_v3` now stores `shipmentType` and `paymentMode` and the fallback is matched on date range + shipment type + payment mode (`src/logisticsStale.js`, 5 vitest cases; copies saved before the fields existed count as "all"); (2) `rawCodData` / `rawPrepaidData` are reset when the direction changes (`lastDirRef`). Same inputs behave as before. Reverse now shows reverse data at 1280 / 1366 / 1440 / 1920 (the old 1280 / 1440 captures showed Forward numbers). Not touched: the first-render `staleData` state (line ~551) still seeds from localStorage regardless of direction; it is only used while `rawData` is null.
- Headline height 552.7 at 1366 (was 558.2; the minimum without removing a figure; A2 target 500 not reachable).

### Cost
- G-C1 headline 457 / 498 (B2C-FTL / Overview) at 1366, unchanged from the A2 round (checked).
- G-C2 sub-tabs (Overview / B2C / FTL/PTL / 3PL) now use the shared `ScrollTabs` strip with `.stab` pills (green selected pill, white pills with border), same as Sales / Ads / Performance. `CostStrip` right-hand buttons keep their place.
- G-C3 date control: Cost works in billing months, so it keeps `MonthRangePicker` (same semantics). In the standard header (`.dh2 .dctl`) the month pill is now restyled to the shared look: no border / fill of its own, mint left half, 13 / 600 text, calendar icon, no dropdown arrow; the "N mo" chip stays (it carries information the date picker has no equivalent for). Because the rule is in `DesktopHeaderV2`, Product cost (same picker) gets the same look.
- G-C4 Monthly trend greens verified (palette).
- G-C5 Category detail: "What this says" removed (`categoryLines` import dropped; the function stays in `costInsights.js`); at >= 1360 px the 11-column table no longer wraps (one line per row, right-aligned numbers).
- G-C6 Like-for-like filters: the chip rows are replaced by four `SearchSelect` dropdowns (All zones / All weights / All legs / All slabs), the same component as the Cost filter panel; same state (`lflZones`, `lflBands`, `lflLegs`, `lflSlab`). Phone / tablet keep their chips.
- G-C7 "Where the money goes": ONE card with a Zone / Leg pill switch in the header (sub-category dropdown stays beside it for Zone). The card is full width with chart on the left and table on the right (nothing to pair it with, so "same height as neighbour" became "no empty space"). Switching changes the card height by about 120 px (the Zone view has the "What this says" box); Leg view shows the donut + table.
- G-C8 Rate card exposure: tables of 7+ columns use 5 px column padding so the right-hand columns are no longer clipped; the two cards keep the equal-height rule.
- G-C9 / G-C10 tables (every table in `.xgc-flow` cards, all sub-tabs incl. 3PL and FTL/PTL): first column left, numeric (centre-aligned in source) columns right-aligned with 8 px padding, text columns (Transporter, Lane, Vehicle, Vehicle No., Type) left. Done by CSS on the `text-align` the table already sets, plus `align` left on those five text columns in v2 only.
- A7 "What stands out": Performance Forward 4, Reverse 4, Cost B2C 4, FTL/PTL 2, 3PL 2 were already even. **Cost Overview had 3**: added the next-largest segment through the same rule config (`overviewLines`, loop over the remaining segments by size until even; same `fmt` / `pct`): "FTL/PTL freight is 20.7% of total logistics cost (₹84.73L)." (local data). Courier allocation Overview 6, Pincodes 4, Standards 4 even; Rule proposals has no such card.

### Courier allocation
- G-11: `allocData.js` loads with `authFetch(BASE + name, { cache: 'no-cache' })` (same fetcher `loadDataFile` uses, adds the Supabase Bearer token; local Vite dev without middleware works as before). All four tabs load with no HTTP 401.
- **For Suraj / lead (not done, `api/_permissionMap.js` is off limits):** non-admins need a FILE_RULES entry for `/alloc/*.json` (unmatched = admin-only). Suggested: `[/^\/alloc\/.+\.json$/, [COST], ...]` — Suraj's decision on who may see the page.

### Verification
- Sizes 1280 / 1366 / 1440 / 1920: gutters 24 / 32; vertical gaps 16 (heading gaps 52-67 as before; the largest gap on Cost B2C fell from 202 to 114); bottom-empty max 37 (Performance Forward), 178 Reverse (data artefact, as before), others <= 22; overflow counts equal or lower.
- Hover test: 24 charts on my pages, 0 unequal, 0 without tooltip, 0 outside viewport.
- Theme / font scan: only Inter; colours are palette + semantic red / amber / status green / neutrals.
- Phone 390x844, 360x780, tablet 768x1024, flag off and on: 36 files vs `before`, 36 identical (0 changed pixels).
- Numbers: Performance Forward only chart-axis ticks added; Reverse same plus axis ticks (and the Forward-vs-Reverse cache collision no longer present at 1280 / 1440); Cost B2C: only the hidden "Cost by leg" card text moves behind the Zone / Leg switch (same figures appear in the Leg view); Cost Overview: the added point above; FTL/PTL, 3PL, alloc: no differences.
- `npx vitest run` 59 files / 617 tests pass; `npm run build` ok; ESLint clean on touched files except the older `cell` unused variable in `PerfSectionsV2.jsx` (and the existing App.jsx / LogisticsCostPage.jsx findings, count unchanged).
- Crops: `docs/responsive/preview_round_crops/t3_*` (before left, after right; alloc after only because before showed HTTP 401 on preview).
- NavAI: layout only for the pages; the extra Cost Overview "What stands out" line is the only wording change (`PULSE_METRICS.md` mirrors need nothing; no metric logic changed). No NavAI redeploy needed.

## T2 Ads, Inventory

Local commits on `revamp/desktop`. Cached data only (no BigQuery, no Supabase), no `api/*` change. Phone / tablet code untouched: every edit is in desktop-only v2 components, `@media (min-width:1024px)` CSS, or behind `v2on` (Inventory). Before-set for numbers / sizes = `C:\wt-revamp-baseline\laptop\a4` (HEAD of the previous round); after = `t2f`; phone / tablet after = `t2s`.

### Ads (every channel: Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED)
- E1 no underline: verified, none (A9 fix holds on all 9 tabs).
- E2 colours: theme scan (`.laptop/theme_scan.mjs`, tag t2, 13 pages incl. all Ads tabs): only palette greens, slate, semantic red / amber and neutrals; fonts: Inter only.
- E3 Campaigns "vs prev": the coloured pill (background bar) is now plain right-aligned text, green or red (`.av2 table.camp .dl`). Same for the Products table so both match.
- E4 Products "vs prev" and "ROAS vs prev": the two columns already exist in the code (`ProductsTable`, same `prevByProd` / `prevByCat` source as the campaigns table, previous period from `adsPrevByProd` in App.jsx) and are filled in every capture (D2C 225 products, Amazon 224, Zepto 16 ...). Nothing was missing in the code; where a product has no previous spend the cell shows "—". If the preview showed them missing, the likely reasons are a narrow window (the table scrolls sideways under 760 px of content) or the previous-period request not yet loaded. Not changed beyond the plain-text style (E3). The campaigns table is empty in the local cache for every channel (no campaign file cached), so its columns could only be checked by headers, not by values.
- E5 "Platforms" table and "Daily spend by platform" now exist only on Overall (as Channels / by channel), D2C (Meta, Google) and Amazon (SP, SD, SB). Hidden on Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED. The "Platforms (CSV)" export entry is hidden with them. The "Spend and return" heading stays (watchlist follows).
- E6 "Last 6 months": one grouped pair per month, spend `#1f5a3d` + revenue ex GST `#8fb8a0`, bars at most 34 px (measured at 1920), hatched projection for the running month on both bars. Hover tooltip floats (card height unchanged: hover test 0.0 px change on all 9 tabs) with spend, revenue, ROAS and spend change vs the month before. The Spend / Revenue / ROAS switch now only drives the per-channel table below the chart (Overall only; the channel tabs have no table). The old value labels above the bars and the "▲ n%" axis labels are gone from the chart (the figures are in the tooltip / table).
- E7 CRED: the headline note is shorter and says when no spend is entered for the month; the empty "Spend and return" heading is gone; the Last 6 months card now shows on CRED too (CRED sales per month from the same monthly request; the page did not load it for CRED, the component loads it itself, `useAdsMonthly(isCred)`, session-cached). CRED spend is one manual figure and is not charted. Bars show revenue only; if there were no sales in the 6 months the card says so.
- E8 Flipkart / Myntra "N days with revenue not loaded yet": the amber banner strip above the page is replaced by one small inline line under the chart legend ("◌ N days with revenue not loaded yet ... · ○ marks them on the chart"). The local cache has no pending days for Flipkart (no note renders in the captures), so this was checked by code reading and CSS only.
- A2 headline at 1366: Overall 515.8 -> 475.8; every channel tab 532.3 -> 492.3 (chart 164 px below 1440, chart-head margins 8 / 2). At 1280 channels 494.5, D2C 511.8 (its KPI sub-text wraps one more line; minimum without shortening a figure). 1440+ unchanged (chart 260 px as before).

### Inventory
- F1 hardening (new layout only): `useStaticInv(..., keepStale = v2on)` keeps the stale `inv-data-*d.json`; if the live `/api/inventory` fallback fails and a stale snapshot exists, the page shows it with "Showing data from <time> (live refresh failed)" (small amber line under the tab bar) instead of "API error 500". With the new layout off the code path is the old one. Test `.laptop/t2_stale.mjs`: snapshot made 25 h old + `/api/inventory` answered 500: Health, Sales & allocation and Inward all show the snapshot and the note, no error (crop `t2_stale_note_health.png`). Cause (environment, not code): the preview's static `inv-data-*.json` is older than 2 h (the hourly bot commits never reach a feature-branch preview), so the page falls to `/api/inventory`, which needs the Postgres URL (`SUPABASE_URL`); the preview environment lacks it or cannot reach the DB, so it answers 500. Durable fix = add that variable to the Vercel Preview scope (or merge main so the files are fresh).
- F2 Sales & allocation: headline 525.9 -> 485.9 (chart 160 px below 1440). "By region" Local / Avoidable / No stock are computed by `buildFlow` and show with data (PNQ 17,680 avoidable, 12,390 no stock ...; also with the stale snapshot in the F1 test): no hidden condition, they were dashes only because the stock snapshot was null (F1). With no snapshot the card now says why. Top products / Biggest movers: equal height at 1366 (451 / 451, equalizer already present; Show all keeps both capped).
- A3: the 1,430 px "Where orders ship from" card is split into four cards, none above 484 px at 1366: Where orders ship from (summary, 314), Who shipped to whom (422), By region (394), Long hauls to fix (484). Same content and numbers; two section captions renamed.
- F3 Inward "SKUs received" Avg sale / DOI / Stock now: they read the same `invData`; they populate with the local data and, with F1, from the stale snapshot too (stale test, Inward shows the table with the note, no error). No Inward code change needed.
- A2: Inward 536.7 -> 496.7, Sales & allocation 525.9 -> 485.9 (`.iv-headcard .iv-chart` 160 px at 1024-1439). Health 255.9 unchanged.
- A7 "What stands out": new `evenFill` (`inventoryInsightRules.js`) adds the strongest spare point when the count is odd instead of dropping one (drops only when no spare exists). Spares come from the same page data with the same guards, wording in the rule config (`SPARE_TEXT`, `SALES_INSIGHT_RULES.spare`). Pages: Sales & allocation (added, was 4 points, now 6): "Travel Neck Pillow Without Case fell from 11,199 to 419 units a day (▼96%)." and the existing riser line (3D Eye Mask 112 -> 5,709) is no longer dropped. Health, Inward and Out-of-stock loss already had an even count with this data; their spares (coolest / warmest warehouse cover, Out of Stock or Critical SKUs; largest vendor / source; biggest loss SKU / average days out) are covered by a unit test only. Allocation and Customer pages use the old `evenLines` (not touched, other agents).

### Verification
- Sizes 1280 / 1366 / 1440 / 1920 (`t2f`): gutters 24 (32 at 1440+, 1920) on every page, vertical gaps 16 (15.9-16.1), no horizontal scroll, max bottom-empty unchanged, overflow counts equal or lower (Blinkit / Instamart 2 -> 1).
- Hover test (1366): 23 charts on 13 pages, all equal (0.0 px), all with a floating tooltip (`t2_hover_main.json`, `t2_hover_extra.json`).
- Phone / tablet (390x844, 360x780, 768x1024, flag off and on): Ads overall + Inventory Health / Sales / Inward, 24 files vs `before`: 0 changed pixels. The Ads channel tabs and OOS loss have no `before` set on phone / tablet (extra pages); they use `AdsMobileView` / the mobile Inventory views, which this round does not touch (CRED monthly loader is inside the desktop component).
- Numbers (1366, a4 vs t2f): Health, Inward, OOS loss identical. Ads: only removals / additions in E5 (hidden Platforms and Daily-by-platform sections), E6 (chart labels / axis), E7, E8; Sales & allocation: the two added "What stands out" points, the four split-card captions and the Units / Revenue switches repeated on each card. No figure changed.
- `npx vitest run` 59 files / 617 tests pass (new test for `evenFill`); `npm run build` ok; ESLint clean on touched files except the older `InventoryPage.jsx` findings (5 errors, same as HEAD).
- Crops: `docs/responsive/preview_round_crops/t2_*` (before left, after right).
- NavAI: layout only; the Sales & allocation "What stands out" can now show up to six points (the new spare rules): nothing in the connector copies this text.


## T1 Overview, Sales, P&L

Local commits on `revamp/desktop`. Cached data only (no BigQuery), no `api/*` change, phone/tablet code untouched (desktop-only components / `.app-shell.nl` CSS). Captures: before = previous round `a4` set (copied to `laptop/t1base`), after = `laptop/t1fin` (1366 all Sales/P&L channel tabs + Overview; 1280/1440/1920 for Overview, Sales overall, D2C, Offline, Myntra, P&L overall, Amazon, D2C).

| Item | Status |
|---|---|
| B1 hover heights (Overview, Sales overall, D2C, P&L overall) | `.laptop/hover_test.mjs`: 8 charts, all equal (0.0 px), all floating tooltips, none outside viewport |
| B2 Ad spend and customers: 4 KPIs per card | Marketing: Ad spend, ROAS, CAC, new **Ad spend % of sales**. Customers: Customers, New customers, Repeat rate, **LTV : CAC** (moved up from the second row; target text now in the tile tooltip). Cards equal height (406 px at 1366, was 387/361) |
| C1 hover tooltip | verified (see B1; Sales channel tabs in the earlier A1 table, unchanged) |
| C2 Sales headline <= 500 | 484.5 at 1366 on Overall and every channel tab; Offline at 1280 was 507 (pace box wrapped to 3 lines) now one comparison line |
| C3 Products and categories | Category mix + Best sellers: inner scroll (max 456 px body, sticky table head), both 538 px (was 798) on Overall and every channel; Detail table cap 480 px (card 546, was 608 at 1440) |
| C4 D2C sub-channel vs previous | filled from the previous period's `subChannelMap.rev` (already in the fast Sales payload; `chSummary(prev).subRev`). Rows with no previous revenue keep "—". New figures: MyFrido +12.0%, Mobility +50.2% on the test data |
| C5 FO/PI/CO badges | verified gone on Myntra (and all channel tabs, dot only) |
| C6 Offline | headline 484.5 at 1366; 1280 fixed (see C2); tall cards: only Products/Detail (capped) |
| D1 cost-sheet alert | unchanged logic; renders as the small amber line inside the headline |
| D2 P&L headline <= 500 | 1366: Overall 545 -> 497, channel tabs 532 -> 484 (D2C/Amazon/Flipkart/Blinkit/Instamart/Zepto), 508 -> 460 (CRED/Firstcry/Myntra), 490 -> 442 (EBO/Offline). Cause: chart 156 px below 1440 (was 200), tile bottom padding 10 -> 6. The amber alert line (preview environment only) is included in these numbers. 1440+ unchanged (about 565-575) |
| D3 "Where each rupee goes" label boxes | root cause: Sales `.sv2 .sb` (100x6 grey bar rule) leaked onto the P&L `.sb` caption; now flex centred, full column width |
| D4 Product P&L table | bars removed (strip + legend + `stripOf`); Category 120 px, Product flexible (min 170, ellipsis + title), numeric columns fixed and right-aligned (Gross 88, Net 76, Returns 80, COGS 64, GM/S&D/CM1/Ads 52, ROAS 64, CM2 60, Flags 84); fits 1366 (table 1014 vs 1038 px), at 1280 it scrolls sideways inside the card with Category + Product frozen. Header now sticky (an inline `position:relative` in the shared `Th` used to win). Card capped: body 340 px (card 532, was 672). "Gross ▾ ▼" double arrow now "Gross ▼". Only on channel tabs: P&L Overall has no product table (it shows the 11-channel comparison, capped to 372 px body, card 558 vs 732) |
| A7 What stands out | none of Overview, Sales, P&L has a "What stands out" card (Overview = Needs attention, P&L = Margin watchlist), so no point added |

### Numbers (1366, before vs after text tokens)
Only differences: Overview `3x` (LTV : CAC "target >= 3x" subtitle, now in the tooltip), new `19.2%` and `0.5` (Ad spend % of sales and its change in points; 19.2% = ad spend 3.48 Cr / ex-GST sales of the channels that run ads, = 1 / ROAS 5.20); Overview ROAS tile subtitle "ex-GST sales / spend" removed (text, in tooltip + info); every P&L channel tab lost the strip legend (`2`, `Rs100`); the three D2C pages gained `12.0%` and `50.2%` (C4). Ad spend % of sales previous period = prev ad spend / prev ex-GST sales of the same channels (Ads page rule, CRED excluded because the payload has no previous CRED spend). LTV:CAC uses the Customer page field `kpis.ltvCac` as before.

### Verification
Gutters 24 (32 at 1920), no page overflow, bottom-empty <= 16 (Sales) / <= 8 (P&L, Overview). Phone 390/360 and tablet 768, flag off and on, for Overview, Sales overall, D2C and P&L overall vs `before`: 0 changed pixels except the known Overview tablet 2786. Theme scan clean (only the known map-tile green ramp), fonts Inter only. vitest 617 pass, build ok, ESLint clean on touched files. Crops: `preview_round_crops/t1_*.png` (top = before, bottom = after). Note: running `hover_test.mjs --pages` overwrites the shared `hover_test.json` with the subset.
NavAI: layout plus one derived figure (Ad spend % of sales = 1 / ROAS), nothing to update beyond that.
