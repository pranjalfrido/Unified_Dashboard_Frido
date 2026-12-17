# Laptop polish report

## Phase notes / decisions

### Phase 1: Frame (G1, G2, S1, S2)

Branch revamp/desktop, local only. All CSS is desktop-only (`.app-shell.nl` = new shell, which exists only at >= 1024 px with the flag on, `@media (min-width:1024px)`, or inside v2 components).

**Shared frame (defined once)**

- `src/index.css` (end): `.app-shell.nl .app-main` defines `--gut` (24 px, 32 px from 1440), `--card-pad` / `--pad-card` (16px 18px, 18px 20px from 1440). `.page-scroll` = `16px var(--gut) 40px`; `.page-scroll.pg-strip` (page has a strip above the scroller) = `12px var(--gut) 40px`. The legacy 22 px stack gap on `.page-scroll > div[style*=flex-direction:column]` is 16 px in the new shell. `.cogs-pg` padding removed in the new shell.
- `src/App.jsx`: `app-shell nl` class when `newShell`; Sales scroller gets `pg-strip`.
- `src/shell/DesktopHeaderV2.jsx`: header 64 -> 52 px, title 22 -> 19 px; its own `--gut` definition removed (now only in index.css).

**Per file**

- Strip = 8 px under header + 40 px high (`box-sizing:content-box;height:40px;padding:8px gut 0`): `sales/desktop/ScrollTabs.jsx` (Sales, Ads, Support), `pnl/desktop/PnLFrameV2.jsx` (`.pv2-sr`, `.pv2-ts`), `inventory/desktop/shared/ivCss.js` (`.iv-pillbar`, `.iv-tabbar`), `customer/intel/intelCss.js` (`.xu-pillbar`), `logistics/costV2/costV2Css.js` (`.xgc-strip`, `.xgc-back`), `allocation/caCss.js` (`.tabs5`). The strip bottom borders on pillbars/tabbars/tabs5 are dropped (the gap to the first card is now the 12 px body padding).
- Body padding `12px gut 40px`, gap 16: `.xc-body` (P&L Product cost, Support, Logistics perf: `pcV2Css.js`), `.xgc-body`, `.iv-wrap`, `.xu-wrap`, `.ca-root .wrap`.
- Removed per-tab wrappers: `.xu-wrap` / `.iv-wrap` max-width 1680 + auto margin, `.ca-root .wrap` max-width and its own `--gut:clamp(...)` (Courier allocation now uses the shared gutter), Overview wrapper `maxWidth:1680`, `.sv2.page` / `.ra.page` / `.av2` own gutter and 40-48 px bottom padding (the page scroller owns it now; Ads top 18 px removed), CogsPage `24px 32px` (via `.cogs-pg`, phone untouched). Decision: I removed the 1680 wrappers outright instead of keeping a centred 1600 box at >= 1680, because the 1920 acceptance wants card edge = viewport - gut and strip and cards must stay equal at every width (the strip is full width).
- Logistics Cost B2C/FTL/3PL left 41 vs right 24: the 16 px filter-panel collapse handle (`.sb-toggle`) sat in the flex row and pushed the body right. It now overlays the left gutter (`margin-right:-16px`, still clickable). Residual 1 px (border).
- Card gaps 16 px: Sales `.g2`, Ads `.two`, P&L `.mf` + `.pvo` stack, `.xg-grid2`, `.xu-g2/g3`, `.iv-g2/g3`, Inward list gap, Support list gap, `.xgc-flow`, Overview section margins (20 -> 16).
- Section headings 20 above / 10 below (spacing only, component comes in phase 6): Sales `.qh` and Ads `.sec` (`margin:4px 0 -6px` inside a 16 px gap), Overview `.ov-sec` (`4px 0 10px` on top of the 16 px card margin).
- Card padding via `--card-pad`: sv2 `.card`, `.iv-card`, `.xu-card` (Intel + Support), `.xc-card`, `.xg-card/.xg-tcard/.xg-stcard`, `.xgc-card`, `.ca-root .card`, Overview `.ct2`, `.st`; legacy `Card` (components.jsx) picks it up in the new shell. Kept as they were (so inner layout does not break): Logistics `card-hoverable` under 1440 (16px 14px) and xgc legacy sections under 1440 (18px 14px), the Inventory history card (`.iv-card.iv-h-card` pinned at 20px 22px, only gutters change).

**Phone / tablet check** (capture 390x844, 360x780, 768x1024, flag off and on, 114 files): sizes all identical; 4 files differ by 800-3600 scattered anti-aliased text pixels with the same layout (Overview tablet, support_overview phone 360 flag, inventory_inward phone 390, pnl_productcost tablet). These are capture noise, not our change: the set of differing files changes from run to run, and with all my edits stashed (original code) Overview tablet and support_overview phone-flag still produce exactly the same pixel counts (2786 and 3588) against `before`. No phone/tablet CSS path was touched (every rule is under `.app-shell.nl` at >= 1024, or in v2-only components).

**Tests**: `npx vitest run` 56 files / 589 tests pass; `npm run build` ok.

**Measured gutters** (first card left from sidebar right / viewport minus rightmost card right; before -> after; sidebar 240 px). Full numbers in the capture JSONs.


#### 1366x768

| page | before L/R | after L/R | min vertical gap after |
|---|---|---|---|
| ads_overall | 40/40 | 24/24 | 15.9 |
| alloc_overview | 27.3/27.3 | 24/24 | 16 |
| alloc_pincodes | 27.3/27.3 | 24/24 | 16 |
| alloc_rule_proposals | 27.3/27.3 | 24/24 | 16 |
| alloc_standards_cost | 27.3/27.3 | 24/24 | 16 |
| customer_intel_acquisition | 24/24 | 24/24 | 15.9 |
| customer_intel_overview | 24/24 | 24/24 | 15.9 |
| customer_intel_purchase | 24/24 | 24/24 | 15.9 |
| customer_intel_retention | 24/24 | 24/24 | 15.9 |
| customer_intel_segments_rfm | 24/24 | 24/24 | 15.9 |
| customer_intel_spend_discounts | 24/24 | 24/24 | 15.9 |
| inventory_health | 24/24 | 24/24 | 15.9 |
| inventory_inward | 24/24 | 24/24 | 16 |
| inventory_sales_allocation | 24/24 | 24/24 | 16 |
| logistics_cost_3pl | 41/24 | 25/24 | 16 |
| logistics_cost_b2c | 41/24 | 25/24 | 16 |
| logistics_cost_ftlptl | 41/24 | 25/24 | 16 |
| logistics_cost_overview | 24/24 | 24/24 | 16 |
| logistics_perf_forward | 24/24 | 24/24 | 16 |
| logistics_perf_reverse | 24/24 | 24/24 | 16 |
| overview | 16/16 | 24/24 | 16 |
| pnl_channelwise_overall | 16/16 | 24/24 | 15.9 |
| pnl_productcost_overall | 24/24 | 24/24 | 15.9 |
| sales_channel_shopify | 40/40 | 24/24 | 15.9 |
| sales_overall | 40/40 | 24/24 | 16 |
| support_calls | 24/24 | 24/24 | 16 |
| support_demand | 24/24 | 24/24 | 16 |
| support_detailed_kpis | 24/24 | 24/24 | 16 |
| support_overview | 24/24 | 24/24 | 16 |
| support_pending | 24/24 | 24/24 | 16 |
| support_speed_sla | 24/24 | 24/24 | 16 |
| support_volume | 24/24 | 24/24 | 16 |

#### 1280x720

| page | before L/R | after L/R | min vertical gap after |
|---|---|---|---|
| ads_overall | 40/40 | 24/24 | 16 |
| alloc_overview | 25.6/25.6 | 24/24 | 16 |
| alloc_pincodes | 25.6/25.6 | 24/24 | 15.9 |
| alloc_rule_proposals | 25.6/25.6 | 24/24 | 16 |
| alloc_standards_cost | 25.6/25.6 | 24/24 | 16 |
| customer_intel_acquisition | 24/24 | 24/24 | 15.9 |
| customer_intel_overview | 24/24 | 24/24 | 15.9 |
| customer_intel_purchase | 24/24 | 24/24 | 15.9 |
| customer_intel_retention | 24/24 | 24/24 | 15.9 |
| customer_intel_segments_rfm | 24/24 | 24/24 | 15.9 |
| customer_intel_spend_discounts | 24/24 | 24/24 | 15.9 |
| inventory_health | 24/24 | 24/24 | 15.9 |
| inventory_inward | 24/24 | 24/24 | 16 |
| inventory_sales_allocation | 24/24 | 24/24 | 16 |
| logistics_cost_3pl | 41/24 | 25/24 | 16 |
| logistics_cost_b2c | 41/24 | 25/24 | 16 |
| logistics_cost_ftlptl | 41/24 | 25/24 | 16 |
| logistics_cost_overview | 24/24 | 24/24 | 16 |
| logistics_perf_forward | 24/24 | 24/24 | 16 |
| logistics_perf_reverse | 24/24 | 24/24 | 16 |
| overview | 16/16 | 24/24 | 15.9 |
| pnl_channelwise_overall | 16/16 | 24/24 | 15.9 |
| pnl_productcost_overall | 24/24 | 24/24 | 15.9 |
| sales_channel_shopify | 40/40 | 24/24 | 15.9 |
| sales_overall | 40/40 | 24/24 | 16 |
| support_calls | 24/24 | 24/24 | 15.9 |
| support_demand | 24/24 | 24/24 | 15.9 |
| support_detailed_kpis | 24/24 | 24/24 | 15.9 |
| support_overview | 24/24 | 24/24 | 15.9 |
| support_pending | 24/24 | 24/24 | 15.9 |
| support_speed_sla | 24/24 | 24/24 | 15.9 |
| support_volume | 24/24 | 24/24 | 15.9 |

#### 1920x1080

| page | before L/R | after L/R | min vertical gap after |
|---|---|---|---|
| ads_overall | 48/48 | 32/32 | 15.9 |
| alloc_overview | 36/36 | 32/32 | 16 |
| alloc_pincodes | 36/36 | 32/32 | 15.9 |
| alloc_rule_proposals | 36/36 | 32/32 | 16 |
| alloc_standards_cost | 36/36 | 32/32 | 16 |
| customer_intel_acquisition | 32/32 | 32/32 | 15.9 |
| customer_intel_overview | 32/32 | 32/32 | 15.9 |
| customer_intel_purchase | 32/32 | 32/32 | 15.9 |
| customer_intel_retention | 32/32 | 32/32 | 15.9 |
| customer_intel_segments_rfm | 32/32 | 32/32 | 15.9 |
| customer_intel_spend_discounts | 32/32 | 32/32 | 15.9 |
| inventory_health | 32/32 | 32/32 | 15.9 |
| inventory_inward | 32/32 | 32/32 | 15.9 |
| inventory_sales_allocation | 32/32 | 32/32 | 16 |
| logistics_cost_3pl | 49/32 | 33/32 | 16 |
| logistics_cost_b2c | 49/32 | 33/32 | 16 |
| logistics_cost_ftlptl | 49/32 | 33/32 | 16 |
| logistics_cost_overview | 32/32 | 32/32 | 16 |
| logistics_perf_forward | 32/32 | 32/32 | 15.9 |
| logistics_perf_reverse | 32/32 | 32/32 | 15.9 |
| overview | 16/16 | 32/32 | 16 |
| pnl_channelwise_overall | 16/16 | 32/32 | 15.9 |
| pnl_productcost_overall | 32/32 | 32/32 | 15.9 |
| sales_channel_shopify | 48/48 | 32/32 | 15.9 |
| sales_overall | 48/48 | 32/32 | 16 |
| support_calls | 32/32 | 32/32 | 16 |
| support_demand | 32/32 | 32/32 | 16 |
| support_detailed_kpis | 32/32 | 32/32 | 16 |
| support_overview | 32/32 | 32/32 | 16 |
| support_pending | 32/32 | 32/32 | 16 |
| support_speed_sla | 32/32 | 32/32 | 16 |
| support_volume | 32/32 | 32/32 | 16 |

**Left over / not done in phase 1**
- Logistics Performance "Courier performance" 3-card row and the Cost card trios use an inline legacy grid with `gap:14px` (horizontal gap 14, not 16); needs a component edit (later phase).
- Overview has a 12 px horizontal gap in one inner row at 1920 (not a card row).
- Support/Customer pages show a conditional info banner above the first card when data is partial; the 12 px rule applies to the first card only when no banner is shown.
- Strip bottom border lines on Inventory/Customer/Courier allocation sticky bars were dropped; the sticky bar keeps its background so scrolled content slides under it without a line.
- Card padding and the Overview Needs attention / hero sizes were not redesigned (phases 2-5).

### Phase 2: Equal heights and truncation (G3, G7)

All CSS is desktop-only (`.app-shell.nl`, `@media (min-width:1024px)`, or v2 desktop components). Files: `src/index.css` (34 px rows), `overview/desktop/{ProductsStates,MarketingCustomers,RightColumn,NeedsAttention}.jsx`, `sales/desktop/{WhatSold,MoversCard}.jsx`, `ads/desktop/AdsDesktopV2.jsx`, `pnl/desktop/PnLOverallV2.jsx`, `customer/intel/intelCss.js`, `logistics/{perfV2/perfCss,costV2/costV2Css}.js`, `inventory/desktop/shared/ivCss.js`, `allocation/caCss.js`.

**What changed**
- Stretch: Overview `.ps2` and `.mc2` (`align-items:stretch`, footers `margin-top:auto`; Products table rows grow to fill the card next to the States map card), Ads `.two`, P&L "Where the profit comes from / Margin vs size" (bars spread, SVG centred), Customer xu-g2/xu-g3 cards (RFM segment rows and Purchase frequency / Inactivity bars grow, capped 60-64 px), Overview right column (December pace rows share the spare height), Logistics Cost "Cost per unit by partner" chart grows to the height of its pair.
- Names: Overview Products and Marketing names one line + ellipsis + `title`; Sales Category mix cell is two lines (category bold, top product muted with ellipsis, both with title), sub-category tooltips; Top movers grid is name (1fr) + 40 px bar + fixed 78+64 px (+8 gap = 150 px) number block, 16 px between halves. Best sellers already showed 10 rows and matches Category mix height (checked at 1280/1366).
- Sales Category mix GROWTH column: not clipped at 1280 (table fits the card, no overflow).
- Row height 34 px below 1440 px: `.sv2`, Ads `.atbl/.ctab`, P&L `.pvo`, `.iv-tbl`, `.xu-tbl`, `.xg-tbl`, `.xgc-pt`, Overview `.ct2` tables (index.css, desktop + <1440 only).
- Phase-1 leftovers: Logistics Performance/Cost inline `gap:14` grids are 16 px (CSS attribute selector under `.xg-body`/`.xgc-body`, no JSX change); Overview Needs attention row gap 12 -> 16; the bottom border line on the Inventory, Customer and Courier-allocation sticky bars is back as an inset shadow (no height change, 8/12 px spacing kept).
- Extra width fixes found while checking 1280: Customer RFM segments table (bar column hidden below 1440, columns fit), Customer Discounted vs full price table (tighter cells, note under the value).

**Decisions**
- `.iv-g2.iv-eq` on Inventory Sales allocation stays `align-items:start`: that page fills the shorter card with as many rows as the height allows ("Top 16 of 239"); stretching it changed the number of rows shown (10 vs 16), i.e. visible numbers. Reverted; it measures 15.5 px empty anyway.
- Overview Products card: when the States card is taller (map), the Products table rows grow (about 50 px) instead of leaving a blank gap; at 1366 the name column is narrower because the Share bar is hidden and numeric columns are tightened below 1440.
- No fake content added anywhere.

**Largest empty space at a card bottom, 1366x768 (before -> after)**

| page | before | after |
|---|---|---|
| ads_overall | 4.3 -> 4.3 |
| alloc_overview | 14.8 -> 14.8 |
| alloc_pincodes | 14.8 -> 14.8 |
| alloc_rule_proposals | 2 -> 2 |
| alloc_standards_cost | 14.8 -> 14.8 |
| customer_intel_acquisition | 15.5 -> 15.5 |
| customer_intel_overview | 15.5 -> 15.5 |
| customer_intel_purchase | 29.5 -> 29.5 |
| customer_intel_retention | 15.5 -> 15.5 |
| customer_intel_segments_rfm | 86.3 -> 21 |
| customer_intel_spend_discounts | 15.5 -> 15.5 |
| inventory_health | 21.8 -> 21.8 |
| inventory_inward | 15.5 -> 15.5 |
| inventory_sales_allocation | 15.5 -> 15.5 |
| logistics_cost_3pl | 125.5 -> 16 |
| logistics_cost_b2c | 14.8 -> 14.8 |
| logistics_cost_ftlptl | 15.5 -> 15.5 |
| logistics_cost_overview | 14.8 -> 14.8 |
| logistics_perf_forward | 34.3 -> 34.3 |
| logistics_perf_reverse | 34.3 -> 34.3 |
| overview | 72 -> 13.2 |
| pnl_channelwise_overall | 44.2 -> 5.3 |
| pnl_productcost_overall | 20 -> 20 |
| sales_channel_shopify | 16 -> 16 |
| sales_overall | 16 -> 16 |
| support_calls | 20.3 -> 20.3 |
| support_demand | 20.3 -> 20.3 |
| support_detailed_kpis | 20.3 -> 20.3 |
| support_overview | 20.3 -> 20.3 |
| support_pending | 20.3 -> 20.3 |
| support_speed_sla | 20.3 -> 20.3 |
| support_volume | 20.3 -> 20.3 |

At 1280 and 1440 all pages are <= 37 px (Logistics performance); at 1920 only Overview "Where gross revenue goes" reports 121.8 (the legend is pinned to the card bottom, the measure cannot see it through the grid wrapper; visually the card is full) and Logistics performance 34.3. All pages at all four sizes: no card above 60 px.

**Phone / tablet check** (390x844, 360x780, 768x1024, flag off and on, 114 files vs `before`): sizes all identical; 7 files differ by 600-3600 scattered pixels (ads_overall tablet 1728, customer_intel_acquisition phone390 flag 602, logistics_cost_3pl tablet 1092, overview tablet 2786, pnl_productcost phone360 1839, sales_overall phone390 flag 1152, support_overview phone360 flag 3588). Noise, as in phase 1: with all phase-2 edits stashed, the same pages produce a different set of differing files (customer_intel_acquisition tablet 660, pnl_productcost phone390 1915) and the ones above come out identical to `before`. No rule outside `.app-shell.nl` / >= 1024 px was added.

**Numbers check** (visible text numbers, `.txt`, 128 laptop files before vs after): identical except (a) layout-dependent display on pages that are not content-changed by this phase and that already differed after phase 1: Customer Retention x-axis tick labels (M3, M5... vs M2, M4), Inventory Health 1920 (2 more table rows shown), Sales channel 1920 (region labels show the change %), (b) P&L Product cost mock server clock text ("Calculated ... 17 Dec 09:21 vs 10:16"), (c) Logistics Cost B2C 1280: one axis tick label ("1 - 2 kg") thinned by the chart. Phase 2 vs phase 1 differs only in (b), (c) and Inventory Sales allocation (fixed by reverting the stretch, see decisions).

**Left over**
- Small clipped bits that existed before the round: Sales channel tab return tile label (`.rtile`, 130/117 px) and its 1040 px table (scrolls on purpose); Inventory Health table header cell (240/197); Logistics performance `.xg-fl` flow labels (13 px); P&L `.tt` line (35 px) at 1280; Ads `.rtrk`; Overview `.rc-h` 10 px at 1280.
- Customer Segments & RFM: the Inactivity card sits alone in the last row (empty right half); that belongs to phase 3 (G4/S15).
- Table row height 34 px is set by CSS and not measured per row.

### Phase 3: Headline cards (G4, G5)

All CSS is desktop-only (v2 components that exist only in the new layout, or `@media (min-width:1024px)`). No api/* change.

**What changed**
- Customer (`intelCss.js`) and Inventory (`ivCss.js`) hero: the 1439 px collapse is gone. Two columns down to 1100 px (collapse below 1100), summary box column `clamp(340px,27vw,380px)`, gap 24, box padding 12/14. Tile rows (`.xu-krow` / `.iv-krow` after the hero) stay in one row from 1100 px (they used to go 2 per row below 1280). The P&L / Support / Logistics shared `.xc-hero` (pcV2Css) now collapses below 1100 instead of 1279 (same pattern, so Support follows it).
- `Group` (Customer and Inventory kits): `title` is optional; without a title a 1 px divider (14 above, 10 below) is drawn. Removed the "Demand and cover" heading (Inventory Health) and "Value at stake" (Customer Segments & RFM). Other group headings (Customer Overview "Sales and acquisition" / "Value", Acquisition, Retention, Purchase, Spend; Inventory OOS) are unchanged.
- Chart heights: Customer headline chart 220 px at 1024-1439 (260 default from 1440, `.xu-hero ~ .xu-chart`); Customer side charts (inside `.xu-g2` / `.xu-g3`) max 200 px; Support main chart 220 px below 1440; Logistics Performance chart 200 px below 1440; Sales `HeadlineCard` chart 220 below 1440, 260 from 1440 (via `useViewportWidth`).
- Logistics Performance tile groups (Delivery, Speed): 14 px above (was 20) and 12 px padding (was 16), i.e. 10 px less per group. Shipment status box stays top-right.
- Sales `HeadlineCard`: new prop `showPace` (default true; phase 5 passes false on Overview). The top row no longer wraps (left block `flex:1`, pace box `flex:0 0 clamp(340px,27vw,380px)`; wraps again below 1100), so the December pace box is always top-right. Tile row margin 22 -> 16, chart caption margin 16 -> 12.
- Customer "What stands out" (`Stands` in intelKit, all six Intelligence pages): an odd number of insights is cut to the even number below it by dropping the last (lowest priority) line; the rule engine and `customerInsightRules.js` are untouched, no text is invented. One line stays full width. Effect now: Overview shows 2 (the LTV:CAC line is dropped), Retention shows 2 (the "Nov 2026 cohort has not finished its first month" note is dropped), Acquisition / Purchase / Segments / Spend already had even counts. Decision: dropping rather than adding, as the rule engine has no 4th Overview line today.
- Segments & RFM Inactivity card alone in the last row: from 1280 to 1439 the 3-card row is 2 columns, so the odd last card now spans both columns (`.xu-g3>.xu-card:last-child:nth-child(odd)`).

**Headline card height at 1366x768 (before -> after, px; limit 560)**

| page | before | after (1366) | after 1280 | after 1920 |
|---|---|---|---|---|
| overview | 595 | 595 (>560) | 595 | 505 |
| sales_overall | 584 | 556 | 554 | 569 |
| ads_overall | 651 | 643 (>560) | 643 | 647 |
| inventory_health | 332 | 291 | 289 | 298 |
| logistics_perf_forward | 820 | 728 (>560) | 735 | 793 |
| customer_intel_overview | 991 | 781 (>560) | 774 | 813 |
| customer_intel_acquisition | 856 | 647 (>560) | 642 | 676 |
| customer_intel_retention | 425 | 286 | 297 | 293 |
| customer_intel_purchase | 449 | 310 | 308 | 293 |
| customer_intel_segments_rfm | 448 | 291 | 289 | 298 |
| customer_intel_spend_discounts | 790 | 612 (>560) | 627 | 634 |
| support_overview | 894 | 832 (>560) | 827 | 866 |

Flags above 560: Overview (phase 5 replaces this card), Ads (643, not in this phase's list), Logistics Performance (728: it holds two 5-tile groups plus the chart; the plan's -10 px per tile row and 200 px chart do not reach 560, ~170 px would have to go), Customer Overview (781, 8 tiles in two groups + chart), Acquisition (647) and Spend & discounts (612) (two tile groups + chart), Support (832, two tile rows + chart). Sales 556, Inventory Health 291, Retention 286, Purchase 310, Segments & RFM 291 pass. Not forced lower because that would need removing tile rows (content) or the chart.

**Phone / tablet check** (390x844, 360x780, 768x1024, flag off and on, 114 files vs `before`, two full runs): all sizes identical in the final run. Scattered-pixel diffs (600-3600 px) move around from run to run (run 1: 15 files incl. 4 pnl_productcost height diffs of 18 px; run 2: 8 different files). The pnl_productcost height diff vanished on a re-run with my edits and was also absent with edits stashed, so it is the synthetic mock server, not CSS. The persistent ones (Overview tablet 2786 px, Support overview phone 360 flag 3588 px, Support tablet flag 3461, Customer acquisition phone 360 flag 617) have exactly the same pixel counts as in phase 1/2 where they were shown identical with all edits stashed. No rule outside >= 1024 px or the new-layout components was added.

**Numbers check** (laptop `.txt`, after vs phase 2 after): identical except (a) the clock text "loaded 10:00/10:01" (capture timing), (b) P&L Product cost mock-server clock ("Calculated"), (c) removed headings "Demand and cover" and "Value at stake" (label only), (d) Customer Overview and Retention lost the odd third insight line (3.72x / 1.30x / 35% in the LTV:CAC sentence; the Nov 2026 cohort note) by the even-grid rule. Every tile / table number is unchanged.

**Tests**: `npx vitest run` 56 files / 589 tests pass; `npm run build` ok.

**Left over**
- Headlines above 560 as listed (needs a content decision).
- Customer / Inventory bars are still full width (phase 4).
- Inventory OOS / Inward / Sales hero use the same widened box and one-row tiles with their own group headings (not changed).

### Phase 4: Bars and colours (G6, S10, S13, S14)

All changes are desktop-only: v2-only components, or helpers in `src/shell/seriesPalette.js` that return the legacy value unless the new shell is on (`setDesktopNL(newShell)` is set in `App` before children render; phone/tablet never turn it on).

**Palette file**: `src/shell/seriesPalette.js` exports `SERIES` (#1f5a3d, #5e9a78, #c8a96a, #6b7c86, #a8c9b3, #8c7651, #d8c9a0), `TOTAL_NEUTRAL` (#e3e8e5), `BAR_MAX` 34, `BAR_GAP` 12 and helpers `dBar`, `dGap`, `kGap`, `sc`, `barWidth`, `isDesktopNL`.

**Charts changed**
- Logistics Cost: `CostChart` ("Spend by type", B2C/FTL/3PL headline charts) is now drawn at real pixel size (ResizeObserver) so bars are at most 34 px with 12 px gaps; height 192 px below 1440, 240 from 1440. Colours: `COST_COLORS`, `V2_SER`, `V2_MODE`, `V2_OVS`, `V2_DRIFT` now come from the palette. Monthly trend: Total = grey bars (#e3e8e5, also the FTL / 3PL / courier total bars), B2C line #1f5a3d, 3PL sand #c8a96a, FTL/PTL slate #6b7c86 (as mockup J). Every Cost bar chart: max 34 px, `barCategoryGap` 12 (v2on only). Drift lines dash from the 8th courier. Like-for-like chart grows with its row count so rows keep a gap.
- Customer (XChart kit) and Inventory (XChart kit, Inward chart, Inventory sales chart): max 34, width-aware gap (12 px while a slot is >= 16 px, else 25 percent). Second series (line over bars) uses SERIES[2] (`G.l2`) instead of the terracotta `G.watch`; Returning = SERIES[1]. Inward source colours: Import now #c8a96a.
- Customer Support (all V2 charts): max 34; channel colours Chat/Inbound/Social/Email = SERIES[0..3]; Orders bar SERIES[0] with the interactions/answer-rate line SERIES[2]; Missed stays the watch colour.
- Logistics Performance chart: bar max 34; Delivered % line SERIES[2]; speed lines SERIES[0..3]; RTO stays red.
- Sales Return Analysis (cancellation buckets): max 34, gap 12; bucket teal colours kept (ordered buckets, semantic).
- Ads: bars `barWidth(band)` (daily chart, daily stacked, monthly channel columns). Channel colours snapped to the palette in stacking order (D2C/Meta, Amazon/Google, Flipkart, Myntra, Blinkit, Zepto, Instamart; CRED / Other neutral grey).
- P&L Product cost (Domestic, Import, Packaging "Where the money goes" / "Landed cost" / "Where packaging money goes"): bar max 34 px, series colours from the palette via `sc()` (new layout only, the old desktop layout keeps its colours); detail drawer 6-month trend also.

**Decisions**
- Channel colours: Ads keeps one colour per channel across its chart, legend and table, but taken from the palette in stacking order; other pages colour by series order. Overview and Sales have no multi-series bar charts (line trends, thin share bars, map tiles), so nothing changed there. Thin `.bt` / share bars in tables are untouched.
- Dense charts cannot honour 12 px gaps (Customer Retention "Cohort size vs retention": 35 cohorts in a half-width card, 5 px bars, ~6 px gap at 1366; Ads daily with very many days): a slot under 16 px uses a percentage gap. Noted as an exception.
- FTL/PTL on the Monthly trend is slate (mockup J) while the Spend-by-type stack uses SERIES[1] sage for FTL (also mockup J).

**Max bar width / min gap per page** (px, `.laptop/bars.mjs`, 1366 / 1920; horizontal bar charts measured by thickness; SVG and `.pc-bars` bars; 0 = no bar chart on page)
| page | max bar | min gap 1366 / 1920 |
|---|---|---|
| overview, sales (all tabs), pnl channel, inventory health, courier allocation, CN received | 0 (no bar charts; Sales "West/South" matches are map tiles) | - |
| pnl product cost (overall/domestic/import) | 34 | 62.6 / 113.2 |
| pnl product cost packaging | 34 | 50.0 / 96.2 |
| ads overall | 34 | 54.0 / 102.5 |
| inventory sales allocation | 34 | 98.3 / 174.6 |
| inventory inward | 34 | 47.8 / 92.3 |
| logistics performance (fwd / rev) | 34 | 52.7 / 101.3 |
| logistics cost overview | 34 | 126.7 / 214.3 |
| logistics cost B2C | 34 | 24.0 / 24.0 |
| logistics cost FTL/PTL | 34 (the lane-spread transparent helper layer is now capped at 16) | 10 / 10 (horizontal) |
| logistics cost 3PL | 34 | 60.8 / 60.8 |
| customer overview / acquisition / purchase / segments / spend | 34 | 24.5 to 50.2 / 29.6 to 98.7 |
| customer retention | 5 (1366), 19 (1920) | 5.8 / 12.8 (dense exception) |
| customer support (all tabs) | 34 | 24.2 / 40.3 |
Before (same script): Ads 46/46/80, Cost overview 73-110, B2C 73, FTL 64-73, 3PL 54-66, Customer 38-56, Support 64, Inventory 46, Performance 46, P&L 64.

**Checks**
- Phone / tablet (390x844, 360x780, 768x1024, flag off and on, 114 files vs `before`): sizes identical; 3 files differ: overview tablet 2786 px and support_overview phone 360 flag 3588 px (the same counts proven noise in phases 1-3), logistics_cost_3pl phone 390 flag 979 px, which was 0 on re-capture (noise).
- Numbers (`.txt`, 128 laptop files vs phase 3): identical except the capture clock text (10:00 to 10:01), the P&L mock-server clock, and Customer Retention 1366 shows one more axis tick (40K) on the cohort-size chart. No tile / table number changed.
- `npx vitest run` 56 files / 589 tests pass; `npm run build` ok.

## Phase 5b notes (Logistics Performance TAT cards S12, Ads channel icons S11)

**Changed** (desktop new layout only: `src/logistics/perfV2/PerfSectionsV2.jsx` + `perfCss.js`, `src/ads/desktop/AdsTablesV2.jsx` + `AdsDesktopV2.jsx`)
- All four TAT cards (processing, pickup, in-transit, fulfilment): Bars view is now one 100% stacked bar per row (14 px), fixed bucket colours #1f5a3d / #a8c9b3 / #d9a25a / #b5483b (not the series palette), a legend row above, and two number columns "Fastest" and "Slow tail". Segment hover title = bucket label + %. Names stay one line (ellipsis + title), cards keep equal heights (grid stretch), Table toggle and its code are untouched.
- Bucket definitions: Fastest % = first bucket's share (0-1d / 0-12h / 0-1d / 0-1d); Slow tail % = share of the last two buckets (4-5 + 5+ days; 24-48h + 48h+ for pickup), per the mockup note. Both are computed from the same bucket counts as the old cards (share = bucket / row total; in-transit total = delivered). Segment widths use unrounded shares so every row sums to exactly 100.
- Colour rule kept from today: the Fastest % turns red when the existing target band for that card flags the first bucket (`tatRed`); Slow tail % turns red when the existing band flags the last bucket. No new thresholds.
- Ads: the Channels table and the "Last 6 months" channel table now show the channel logo (same `logos` as the Ads channel chips) with a small colour dot beside it (dot = the channel's `chColor`, the series colour used in the Ads charts and legends). The coloured squares are gone; a channel without a logo gets a neutral letter tile plus the dot. Channel-tab "Series" rows (SP/SB/SD) have no logos, so they show a neutral tile plus dot. Other Ads tables (rules, campaigns, products) have no channel rows.

**Decisions**
- Mockup column "4d+" is the last two buckets; for pickup (hours) the same rule applies (last two buckets), named "Slow tail" in every card.
- Footnote of the cards reworded to describe the bars (old text "bar = share done in the fastest bucket" no longer true).
- Total row also gets a stacked bar.

**Checks**
- DOM check at 1440 (all four cards, every row): segment % == Table view % for each bucket, segments sum to 100 (+-0.35 rounding), Fastest == segment 1, Slow tail == segment 3 + 4: 0 mismatches (8/7/7/8 rows).
- Numbers `.txt` before (phase 4) vs after: Ads identical at all 4 sizes. Logistics Performance Forward/Reverse: the only differences are the bar-view middle-bucket % columns (2-3d, 4-5d no longer printed separately; replaced by one Slow tail %), the header words, "within ..." labels and the footnote text. No Table-view or other number changed. NUMBERS token count 709 to 641.
- Measure: gutters 24/32, card gaps 16, maxBottomEmpty 34-37 (unchanged), non-purposeful overflow 6 (unchanged). Ads vertical gaps differ by 0.1 px (sub-pixel).
- Phone/tablet (390x844, 360x780, 768x1024, flag off + on) for Ads and Logistics Performance vs `before`: 0 differing pixels in all 12 files.
- Crops in `C:\wt-revamp-baseline\laptop\crops\`: `5b_tat_before.png` / `5b_tat_after.png`, `5b_ads_tbl0_before/after.png` (Channels), `5b_ads_tbl1_before/after.png` (Last 6 months). Note: the `_after` Ads crops were taken with the real clock, `_before` from the frozen-clock capture, so their numbers differ; only the icons/dots are compared.

## Phase 5a notes (Overview: blocks G, F, A, B, C)

Files (all desktop-only Overview v2, `src/overview/desktop/`): `NeedsAttention.jsx`, `attentionText.js`(+test), `OverviewDesktopV2.jsx`, `ProductsStates.jsx`, `productsStatesData.js`(+test), `stateRegions.js`(+test), `MarketingCustomers.jsx`, `LogisticsOps.jsx`, plus heading text in `ChannelsTable.jsx` / `StateOfBusiness.jsx`. Shared file touched: `sales/desktop/HeadlineCard.jsx` (new optional prop `onOpenSales`, 3 lines; Sales never passes it, so Sales is unchanged). `LogisticsOpsMobile.jsx`, `index.css`, `App.jsx` not touched.

**Per block**
- G Needs attention: 3 lines (title, one fact line, link), ~68 px tall, 5 in one row from 1280 (min column 172 px, 16 px gaps; 3 + "Show all" at ~1024). Text is shortened only in the display layer (`attentionText.js`): same numbers, e.g. "₹12.56 Cr vs ₹13.89 Cr · −₹1.33 Cr". Full title and fact stay in `title` tooltips. `attentionRules.js` untouched.
- F Top card: Sales `HeadlineCard` with `showPace={false}`, chart / dropdown / best-lowest marks identical to Sales, no weekend band. "Open Sales" link top right. Right column (pace + Where gross revenue goes) stretches to the same height (pace card natural height, breakdown card absorbs the rest and spaces its bar and legend).
- A: "Top sub-categories" + "Top states", equal height, names one line + ellipsis + title. India map removed; "Share by region" bar (West / South / North / East & NE / Not recorded) from `stateRegions.js`; 9 states; "Not mapped" and "State not recorded" rows moved to the card footers (with their old tooltips); Revenue / Growth toggle.
- B: 1:1 columns, equal height, Marketing top 4 platforms + "+ 3 smaller platforms · ₹3.29 L" (Show all expands), notes moved into ⓘ, Customers reordered as in the mockup (3 tiles, new/repeat bar, 3 tiles, footer) and filled to the same height. "Open Ads" / "Open Customer" links added (mockup).
- C: ring + big Delivered %, ended-up bar, 4 tiles (RTO %, First attempt, NDR with "x% resolved", Zero-att. RTO), Speed and SLA with Forward / RTO / Reverse toggle (stage chips then SLA bars), ~300 px tall (was ~856 px at 1366). Not-matured state shows the existing text in one amber pill; matured shows the existing green badge. SLA breach, Reattempt % and the separate Delivered tile are dropped (Delivered is the ring).

**Decisions (not hard rules)**
- Region list: Madhya Pradesh -> West, Chhattisgarh -> East, Rajasthan / UP / Uttarakhand -> North, Andaman & Nicobar / Lakshadweep -> South (the data's own "Central" region is folded into those). Anything not in the list (US states, Dubai, "Others") plus sales with no state = "Not recorded", so the five parts add up to Gross.
- Growth toggle ranks states by the absolute rupee change vs the previous period (largest move up or down first) and shows a signed "Change" column instead of the Share bar. Reason: the mockup note says it answers "where are we losing", which a plain highest-first ranking would hide. Uses `stateMap` / `statePrevMap` already loaded.
- Share bar uses the mockup greens (not the multi-series palette): it is a sequential share, not series.
- Products table below 700 px card width drops Units and Net rev (mockup shows 5 columns); at 1680+ it shows Category, Units and Net rev again. Names get the room.
- Heading renames done for all five Overview sections now (Revenue by channel, What sold and where, Ad spend and customers, Delivery and operations, Stock position); the shared `SectionHeading` is still phase 6.
- Tile label "Expected return %" kept (it is what Sales' card says; the mockup's "Returns %" would change Sales).
- Needs attention link keeps "→" (like every other Overview link), mockup uses "›". Gap is 16 px (mockup 10) to match the 16 px rule.
- "New Delhi" and "Delhi" are separate rows in the state data (pre-existing); not merged, because that would change numbers.
- Delivery stage chips use the desktop card's own labels; "x of y" counts of the SLA bars moved into the bar's tooltip (mockup has % only), and the share % in the ended-up legend moved into tooltips.

**Overview page height (full page, px) before -> after:** 1280: 4291 -> 3068, 1366: 4106 -> 3021, 1440: 3995 -> 3154, 1920: 3841 -> 3089.

**Measurements (after):** left / right gutter 24 (1280, 1366), 32 (1440, 1920); horizontal gaps 16; vertical gaps 16 between cards (56 where a section heading sits between); headline card 546 (1280), 550 (1366), 580 (1440, 260 px chart, same as Sales), 554 (1920); bottom-empty max 8 to 13 px at 1280 / 1366 / 1440; at 1920 the tool reports 122 on the right-column breakdown card but the screenshot shows 14 px (its legend is `display:contents` rows the tool cannot measure; same number before this change); no clipped overflow (only the sidebar / bell 3-5 px, as before). Section card heights: Needs attention 68; Delivery and operations 299 (target ~300); sub-categories and states equal (533 at 1366); marketing and customers equal (361).

**Numbers check (Overview `.txt` before vs after, 1366; the other sizes behave the same).** Every figure in the headline card matches (Gross ₹23.56 Cr ▼5.3%, Net ₹17.42 Cr ▼1.9%, Orders 1,35,767 ▼2.1%, AOV ₹1,735 ▼3.3%, ASP ₹1,367 ▲11.2%, Return 17.3% ▼2.1 pt). Differences, all explained:
1. Headings renamed (5 sections), "Products" -> "Top sub-categories", "States" -> "Top states", "Marketing & customers" etc.
2. Needs attention text shortened (numbers identical); "Open Logistics" etc. unchanged.
3. Old trend card: "Gross rev / Net rev / Orders / Units / AOV / ASP / Expected return %" tiles -> headline number + Net revenue / Orders / AOV / ASP / Expected return %. The Units tile is gone (units 1,72,337 stay in the line under the big number); its ▼14.8% delta is not shown. New text from the Sales card: "was ₹17.77 Cr", "was 1,38,623", "6 channels: ₹1,566 / ₹1,215", "limit 19.5%", MoM ▲6.9%, YoY ▲67.0%, "₹24.88 Cr in 20 – 30 Nov", best / lowest day marks (+51% / −28% vs average), no "weekend" band or legend.
3b. These "new" numbers are the same ones the Sales tab shows for the same range (held equal by `headlineModel` and its test).
4. Sub-categories: Net rev column hidden at this width (hidden below 700 px card width). "Not mapped ₹4.63 L 0.2%" row -> footer "₹4.63 L (0.2%) not mapped to a sub-category".
5. States: map legend (Low / High) gone; Rajasthan (10th row) not shown because 9 states are listed (still in Show all); "State not recorded ₹4.13 Cr 17.5%" -> footer; new region shares West 31%, South 23%, North 19%, East & NE 9%, Not recorded 18% (new, from the state rows).
6. Marketing: Blinkit / Zepto / Instamart rows -> "+ 3 smaller platforms · ₹3.29 L" (1.84 L + 95,758 + 49,396); "Share of spend" header -> "Share"; the long note is a tooltip. Customers: the long note is a tooltip, footer keeps the ₹12.56 Cr.
7. Delivery: Delivered tile = ring (87.0%); Reattempt % (9.4%) and SLA breach % (—) dropped; NDR resolved 44.9% is now the NDR tile's sub-text; "red below 89%" target lines moved to tile tooltips; legend percentages in tooltips; RTO and Reverse stage / SLA numbers (8.6d, 4.9d, 13.4d, 65.0%, 96.4%, 13,965 of 21,473 ...) appear when the RTO / Reverse toggle is chosen (checked by clicking: Reverse shows "—" for every value, as before). "x of y" counts for Forward are in tooltips.
8. Stock position heading only.

**Checks**
- Phone / tablet Overview (390x844, 360x780, 768x1024, flag off + on) vs `before`: 0 differing pixels in 5 of 6 files; tablet 768 flag off = 2786 px, the known scattered noise (same count as phases 1-4). Sales overall + Sales Shopify, all 6 phone / tablet files each: 0.
- `npx vitest run`: 58 files / 602 tests pass (new: stateRegions 7, attentionText 4, stateGrowthRows 2). `npm run build` ok.
- Interaction check (Playwright, 1366): Growth toggle, RTO / Reverse toggle and Marketing "Show all" work, no page errors (`.laptop/_p5a_interact.mjs`).
- Crops (before / after, 1366) in `C:\wt-revamp-baseline\laptop\crops\`: `overview_5a_{G,F,A,B,C}_before_1366.png` and `overview_5a_{G,F,A,B,C}_after_1366.png`.

**NavAI note (CLAUDE.md sync rule):** layout only, no endpoint or metric logic changed; nothing for NavAI to update.

## Phase 6 notes (small fixes and wording: G8 SectionHeading, even "What stands out", Support)

**Files:** new `src/shell/SectionHeading.jsx` (+ `plainTitle()`), CSS `.nl-sh` in `src/index.css` (inside `@media (min-width:1024px)`, scoped `.app-shell.nl`); Overview x5 (ChannelsTable, ProductsStates, MarketingCustomers, LogisticsOps, StateOfBusiness), Sales (WhatSold, WhereCard, DetailSection, ReturnAnalysisV2), `AdsDesktopV2.jsx`, Support (`SupportSectionsV2.jsx` SecHead, `SupportDesktopV2.jsx`, `SupportHeadV2.jsx`, `supportV2Css.js`), Logistics (`App.jsx`: `LSectionTitle`, Courier performance, `perfCss.js`), Logistics Cost (`LogisticsCostPage.jsx` `SectionHdr`, `costV2Css.js`, `CostV2Bits.jsx`), Customer Intelligence (`intelCss.js`), `.laptop/measure.mjs` (new `headings` list), `.laptop/p6_check.mjs`, `.laptop/p6_rows.mjs`.

**SectionHeading:** 17 px / 700 title + optional muted 12.5 px note on one line, no rule, no "?" / "&". Two spacings, both measured 20 px above / 10 px below: default (inside the 16 px flex-gap pages: Sales, Ads, Support, Logistics, Cost) and `nl-sh-b` (block flow: Overview). Collapsible variant keeps the caret + click/Enter/Space (Logistics sections, Cost sections). Shared phone components (`LSectionTitle`, `SectionHdr`) switch to it only when `isDesktopNL()` is true; phone/tablet keep their old markup.

**Rename table applied:** Overview Revenue by channel / What sold and where / Ad spend and customers / Delivery and operations / Stock position; Sales Products and categories / Channels and states / Detail tables; Returns: Return drivers, Trend over time (was "Over time"); Ads Spend and return / Campaigns and products / Revenue by category (CRED) / Trend over time; Logistics Courier performance; Support Pending tickets by age (Volume, Speed and SLA, Calls, Demand unchanged); "Detailed KPIs" section heading removed (card title kept, `#cs-kpis` moved onto the card so the tab still jumps to it).
Other headings converted with `plainTitle` (sentence case, "&" -> "and"): Logistics perf TAT bucket analysis, Weight based analysis, Geographic, RTO analysis, NDR analysis; Logistics Cost Monthly trend, B2C courier partners, FTL/PTL transport partners, 3PL warehousing partners, Warehousing partners, Warehouse detail/trend, Rate by partner, Transporter trend/invoices, Vehicle type analysis, Lane detail, Freight type and carrier rates, By courier partner, Where the money goes, Rate card exposure, Cost by product, Like-for-like courier cost, Recoverable.
**Headings found with no heading element at all (cards only, nothing to convert):** Inventory (3 pages), P&L (both), Courier allocation (4), Customer Intelligence (6). Overview "December pace" and "Where gross revenue goes" are card titles, not section headings.
**Left as is (not headings):** tab labels "Speed & SLA" (Support), "Segments & RFM", "Spend & discounts" (Customer), "Standards & cost" (Allocation) and "FTL/PTL"; they are also phone tab names, so changing them would touch phone/tablet. Card titles with "?" (e.g. Info tooltips) untouched.

**What stands out:** Logistics Performance, Logistics Cost (`CostSay`), Customer Intelligence and Customer Support now show a plain 2-column list straight in the card (no grey/white nested box, "Highlights" label hidden; one column below 1200 px). Even count: Logistics perf already even (4); Cost, Support: odd drops the last (lowest-priority) line; Customer Intelligence already even (kit). Rule engines untouched. Dropped line seen in captures: Logistics Cost overview "Logistics cost is 9.28% of shipment value." (the only numeric change).

**Support:** `scroll-margin-top:16px` on `.xu-card` / `[id^=cs-]` and 12 px on `.nl-sh`; the tab strip sits above the scroller so nothing is covered: after each tab click at 1366 the first title top is 128-156 px, strip bottom 99 px (Child tickets sits below the Pending heading, never under the bar). KPI table rows now 34 px (were 36/48).

**Decisions:** note text under headings kept (Sales Detail tables, Ads, Support); sentence case for legacy titles with acronyms kept (FTL/PTL, B2C, 3PL, SLA); old `.qh/.sec/.ov-sec/.xu-qh` CSS removed where unused (kept `.sv2 .qh`, `.av2 .sec`, harmless).

**Checks:** DOM audit (`headings` in the 1366 and 1920 json of every page): 164 SectionHeading instances, all 17 px / 700, none with "?" or "&"; no section-level heading outside SectionHeading. Numbers (after_p5 vs after, 1280/1366/1920): only heading text changed, plus the 9.28% line above; P&L Product cost differs only by its "Calculated ..." clock text. Phase-5 Overview 1366 files were overwritten by a partial capture (compared at 1280 and 1920 instead). Phone/tablet vs `before`: 0 px except known noise (Overview tablet 2786, Support phone360 flag 3588) and two one-offs (Cost ftlptl phone360 1179, Cost overview tablet flag 408) that re-capture to 0 vs before. vitest 58 files / 602 tests, build ok. Phase-5 set kept at `C:\wt-revamp-baseline\laptop\after_p5`.

**NavAI:** layout/wording only, no endpoint or metric logic changed; nothing for NavAI.

## Self-review and sweep

### Part 1: mockup comparison

Method: `laptop_polish_mockup.html` opened at 1400 px, each block (G, F, A, B, C, D, E, I, J) screenshotted (`.laptop/sr_mock.mjs`) and compared by eye with the real section at 1366x768 (new layout, test admin). Crops are in `C:\wt-revamp-baseline\laptop\crops\`: `sr_<block>_mock.png`, `sr_<block>_real_before.png` (phase-6 state), `sr_<block>_real_after.png` (`.laptop/sr_crops.py`). Quick measuring tool: `.laptop/sr_live.mjs`.

**Per block**
- G (top bar, strip, Needs attention): matches (3 lines, 5 in a row, 16 px gap vs mockup 10 by the 16 px rule). One difference left: mockup return card says "(limit 20%)"; the rule engine does not carry the limit in its lines, so adding it would be new logic: not done.
- F (Overview top card): matches (number, units under it, 5 tiles, chart, pace + where gross goes in the right column). Tiles keep the "was ..." / "6 channels" sub-lines Sales has (mockup is shorter; Sales is not changed).
- A (what sold and where): matches (equal height, one-line names, region bar, 9 states, footers, Revenue/Growth). Rows are 40 px, not the mockup's 35, because the states card sets the height and the table fills it (no empty space, which is the intent).
- B (ad spend and customers): matches, nothing changed.
- C (delivery and operations): matches; 299 px. Mockup colours low SLA bars lighter; real keeps one colour (target lines are in tooltips). Not changed.
- D (Inventory Health headline): real box was taller than the mockup's (3 stacked legend rows). Tighter box gap, tile line heights and divider: 291 -> 256 px (mockup ~215; the legend keeps its % figures, so not inline). `ivCss.js`, scoped `.iv-headcard`, history card untouched.
- E (P&L Where the money goes + Needs attention): matches (equal height, 34 px bars). Import series is the mid green of the shared palette (mockup shows a lighter one); kept for the one-palette rule.
- I (TAT stacked bars): matches. The summary line sits in a 40 px min-height slot so the left and right cards keep their legends level; the title wraps to two lines at 531 px card width (mockup one line). Left.
- J (Cost chart): 192 px at 1366, 240 px at 1440 and 1920, bars 34 px (checked in the browser at 1366 / 1440 / 1920, `.laptop/sr_chart.mjs`). Headline card 586 -> 554.

**Headline card heights at 1366x768 (limit 560), before -> after**
| page | before | after | how |
|---|---|---|---|
| Overview | 550 | 550 | no change |
| Sales | 556 | 556 | no change |
| Ads | 643 | 551 | chart 200 px below 1440 (260 from 1440), pacing box 29vw wide (run-rate line on one line), tile and chart-caption spacing |
| Logistics Performance | 728 | 559 | chart 180 px, group headings sit on the divider line, tile value 24 px / tighter rows, status box padding, caption spacing |
| Logistics Cost | 586 | 554 | box padding, tile and caption spacing |
| Customer Overview | 781 | 579 | sparkline beside the big number (from 1280 px), group headings on the divider, New/Returning legend inline, chart 180 px, tile spacing. Minimum reached 579: the last 19 px would need the chart legend moved into the caption row or a chart under the 180 px floor |
| Customer Acquisition | 647 | 484 | same rules |
| Customer Spend and discounts | 612 | 484 | same rules |
| Support | 832 | 625 | sparkline beside the number, channel mix in two columns (box 400 px), chart 180 px, tile spacing. Minimum reached 625: two rows of 5 tiles + a 180 px chart + caption and legend rows is about 560 only if a tile row or the chart legend goes; no tile or number was removed |
| Inventory Health | 291 | 256 | see D |
Other widths (after): Logistics Performance 559 at 1280, 643 at 1440 / 1920 (260 px chart from 1440, as Sales); Support 625 / 699; Customer Overview 575 / 657 / 663; Ads 569 / 615 / 615. The 560 limit is a 1366 requirement.
Customer charts are now 180 px at 1024-1439 on every Intelligence tab (was 220) so the tabs stay consistent; plan said 220, the 560 limit forced it.

**Dropped figures on Overview (phase 5a), decided per mockup**
- Units tile and its change: mockup F has no Units tile; units stay in the line under the big number as in the mockup. The change figure (14.8%) stays dropped (mockup does not show it).
- Net rev column in sub-categories: mockup A has 5 columns (name, revenue, share, vs prev, return %), no Net rev. Stays hidden at laptop width (shown again at 1680+).
- Reattempt %: mockup C has four tiles (RTO %, First attempt, NDR with resolved %, Zero-attempt RTO), no Reattempt. Stays dropped; it is on the Logistics page.
- "x of y" counts on the SLA bars: mockup shows % only. They stay in the bar tooltips.
- Needs-attention "(limit 20%)": see G.
So nothing from phase 5a was restored; each dropped figure is absent from the mockup too.

**Dense-chart gaps under 12 px (left as is):** Overview and Sales daily sparklines in table rows, Support daily bars when 7+ stacked, Logistics Performance headline combo chart with 11 bars at 1280 px, Customer 10-12 day bars at 1280 px. All have bars at the 34 px cap or narrower with the gap set by the plot width.

**Other notes:** Inventory Inward (730) and Sales allocation (678) first wide card is not a headline card (not in the plan list). Ads tile sub-text still clips with an ellipsis at 1366 ("ad channe..."); no tooltip added.

**Checks after the fixes:** gutters 24 / 24 (1280, 1366), 32 / 32 (1440, 1920), card gaps 16 (52 where a section heading sits between), max bottom-empty 4-34 px, no new overflow (Logistics Cost 3PL / B2C left gutter 25, as before). `npx vitest run` 58 files / 602 tests pass; `npm run build` ok.
NavAI: layout only; nothing to update.

**Phone / tablet after the fixes** (390x844, 360x780, 768x1024, flag off and on, all pages, vs `before` with `.tmp_pc/pdiff.py`): 0 differing pixels everywhere except scattered capture noise: Overview tablet (both flags) 2786 and Support overview phone 360 flag 3588 (identical counts to every earlier phase) plus seven one-offs (customer_intel_overview phone360 885, logistics_cost_3pl phone360 941 / tablet 1092, logistics_cost_overview phone360 flag 418, pnl_productcost phone390 flag 1915, pnl_channelwise tablet 1324 both flags) that re-capture to 0 vs `before`. All CSS added is inside `@media (min-width:1024px+)`, `:has` rules at 1280+, or v2-only components; the Customer `Group` heading span is desktop-only (`intelKit` is imported by the v2 Customer pages only).
