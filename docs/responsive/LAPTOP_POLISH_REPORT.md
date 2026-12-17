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
