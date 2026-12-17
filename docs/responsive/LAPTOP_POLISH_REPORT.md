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
