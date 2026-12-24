# P&L and Product cost action rules (branch feat/actions-pnl)

Files: `src/pnl/pnlActionRules.js` (P&L, one builder for desktop `PnLChannelTabV2` and phone `PnLMobileView`), `src/pnl/pcActionRules.js` + `pcActions.jsx` (Product cost, fed by the new `facts` object returned by `useCostSummary` / `useImportSummary`).
Thresholds: `ACTION_PNL` and `ACTION_PRODUCT_COST` in `src/config/metricTargets.js`; the P&L bars themselves (CM1, COGS, GM, returns, CM2 target, ASP drop, returns up) are the existing `PNL_RULE_BARS` / overrides, materiality is `PNL_MATERIALITY` (2% of gross or 100 units), minimum ₹ is `ACTION_RULES.minImpactInr` (10,000, proposed).

**₹ impact unit, P&L: per month** (the selected period's figure scaled to 30 days, `ACTION_PNL.perMonthDays`). Product cost: see each row.
Rules: one card per product group; a product is named in one card only (channel card claims the top 3, then loss, thin, COGS-led, S&D, COGS bar). Products with an estimated COGS never appear in a COGS-based card.
**Cost-sheet guard:** when the cost sheet did not load (`cogs.failed` / `cogsFailed`) every COGS is an ASP estimate: ONE grey Data check and every COGS-based card is suppressed (channel CM1, loss, thin, CM1-COGS, COGS/GM bar, scale ads). Price given up, S&D, returns, returns up still fire.
Tabs: every channel tab that has the margin engine (D2C, Amazon, Flipkart, Myntra, Blinkit, Instamart, Zepto, CRED, Firstcry, EBO, Offline). Overall tab has no product rows, so no cards (see "not possible").

## P&L (per channel tab)

| Rule (card id suffix) | Trigger | Action text | Owner | Threshold (config) | Source | Fires on today's cached data? |
|---|---|---|---|---|---|---|
| channel-cm1 (bad) | tab CM1 % < CM1 bar, material non-estimated products below the bar exist | "Fix first: A (raise price ~X% or cut cost); B (check weight slab and courier); C ..." top 3 by ₹ gap; price rise = (bar - cm1)/(1 - bar) | Category | `PNL_RULE_BARS` cm1; `ACTION_PNL.maxNames` | plan (channel CM1 past the bar: top 3) | Suppressed (cost sheet not loaded on the cached server) |
| loss-after-ads (bad) | CM2 < 0 with real ad spend, COGS real | "Pause or cap ads on A, B, C, or raise their price"; why = ROAS vs breakeven ROAS | Marketing | engine rule `loss` | plan | Suppressed on cache (COGS estimated) |
| thin-roas (warn) | 0 < CM2 % < CM2 target, real spend | "Lower bids on ... until ROAS reaches the CM2-at-target level" | Marketing | `cm2Target` per group | plan | Suppressed on cache |
| cm1-cogs (bad) | below CM1 bar, COGS is the drag (Biggest fixes rule), COGS real | "Raise the price of A by about X% to reach the bar, or renegotiate cost to about Y% of net"; Simulate button where the page has a simulator | Category | CM1 bar | plan | Suppressed on cache |
| snd (warn) | S&D-led products below the CM1 bar, plus any material product with S&D > 25% of net | "Check the weight slab, pack size and courier mix for ..."; button opens Logistics cost | Logistics | `ACTION_PNL.sndPctMax` 25 | audit extra (plan had it only as a tag) | Yes: D2C 54 products, Amazon 65 (audit B) |
| cogs-bar (warn) | COGS % above bar or GM % below bar, not already named | "Renegotiate the cost or re-price ..." | Category | COGS / GM bars | plan | Suppressed on cache |
| cogs-estimated (warn) | sheet loaded but material products still on an estimated COGS | "Finance: confirm the cost of ..." + export | Finance | `cogsEstimated` | plan | No (whole tab is estimated on cache, so the Data check shows instead) |
| price-given-up (warn) | ASP down more than 10% vs previous period | "Check the discount, coupon or price override on ..."; impact (prev ASP - ASP) x units | Category | `aspDrop` 10 | audit extra | Yes: Offline 3 products (about ₹45 L in the period), Myntra 4, Amazon 4 |
| returns (warn) | returns % above the tab bar | "Open Return analysis for ... and fix the main reason"; link on D2C, CSV elsewhere (reasons are not on the P&L) | Category | `ret` bar | plan | Yes: D2C 23 products, Amazon 26, EBO 3, Myntra 3 |
| returns-up (warn) | returns up more than 3 pts (2 quick) vs previous period, products not in the returns card | "Check the latest batch, listing change or courier for ..." | Ops | `retUp` | audit extra | Yes: D2C 11, Flipkart 8, Amazon 4, EBO 4 |
| scale-ads (good) | ROAS >= 3 and CM2 % >= 2x the CM2 target, real COGS and spend | "Raise the ad budget on ... and watch ROAS" | Marketing | `scaleMinRoas` 3, `scaleCm2Mult` 2 | proposed | Suppressed on cache |
| cost-sheet (data) | cost sheet not loaded | "Refresh; if it stays, ask Data to check the cost sheet feed" | Data | n/a | audit | Yes, on every tab on cache |
| cogs-over-net (data) | material product with COGS > 100% of net (sheet loaded) | "Check the cost entry for ..." | Data | `cogsOverNetPct` 100 | plan | No (max 96.6% Offline) |
| returns-missing (data) | returns not captured (Blinkit, Instamart, Zepto) | "Ask Data whether the return feed can be added" | Data | flag | audit | Yes: the three quick-commerce tabs |
| mobility-list (data) | products not on the Mobility list (D2C Mobility / all) | "Add the missing products to the Mobility list" | Data | `mobNotListed` | audit | Yes: D2C (2 products) |

Existing watchlist rows stay as the table of counts; the cards are per product group with the action sentence (no line repeats). Biggest fixes keeps its rows (driver tag + Simulate); the cm1-cogs / snd cards carry the action wording for the same products.

## Product cost (Overall, Domestic, Import; desktop `ProductCostPage` / `ProductCostImport`, phone `pcPhone`)
Cards replace the "Needs attention" card (same title) when any fires; the old card is the fallback. Not evaluable on cache (`api/product-cost` 503): tests use fixtures.

| Rule | Trigger | Action | Owner | Threshold | Source | ₹ unit |
|---|---|---|---|---|---|---|
| over50 (bad) | SKUs with COGS > 50% of price | "Renegotiate the rate or raise the price of A, B, C; use the price simulator" + CSV | Category | `over50Pct` 50 | plan | per month: 60-day revenue x excess COGS share / 2 |
| cost-up (warn) | biggest cost increase >= 5% vs last month | "Ask the vendor for the old rate / check the last PO for X" | Supply | `costUpPct` 5 (proposed) | plan | per month: units sold in 60 days / 2 x rise |
| vendor (good) | multi-vendor savings > 0 | "Move the next order of A, B, C to the cheapest vendor" + CSV | Supply | n/a | plan | as the page shows for the range |
| fx (warn, Import) | exchange-rate impact > 0 and >= ₹1 L | "Review hedging and the timing of the next import POs" | Finance | `fxMinInr` 100000 (proposed) | audit extra | the month's impact as on the page |
| data (grey) | pending duty bills, charges not linked, names not mapped, zero duty, flagged charges, no packaging BOM, gap vs P&L COGS | ONE Data check listing each | Data | n/a | plan | none |

## Not possible with the data the pages load
- Return reasons on the P&L (only returned revenue is loaded): the card links to Return analysis (D2C) or exports.
- Overall tab: only channel totals, no product rows; channel-level bars there are already shown in the table.
- Product cost: COGS % trend contributors (`movementBySub`) and the COGS Tracker pre-save warning are not turned into cards.
- Product-level COGS vs a "target cost" for the price-given-up card is not available; it only reports the price move.

## Round 2 (review 24 Dec, items 4-7)
- Names: P&L cards name products by sub-category (`sc`), which is the page's own product name; no SKU code is on the P&L, so nothing to label. Product cost cards (over50, cost-up, vendor, data check "gap vs P&L COGS") now show `Sub-category · SKU` via `skuLabel(code, sub-category)` (never the SKU-master name); `facts.*.name` comes from the page's own `skus[k].sub` (`pcSummary.js`). CSV exports add a `Product` column (sub-category) beside `SKU`.
- ₹ impact: every P&L margin card keeps its per-month figure. No ₹ because: cogs-estimated (the real cost is unknown, so the gap cannot be computed), scale-ads (an upside, not a gap), the data checks. Product cost: all four business cards carry ₹ (over50, cost-up, vendor, fx); only the data check has none.
- "Short by / reorder": none of these cards use that wording, so no "(before open POs / inbound)" note is needed.
- Cap: the P&L and Product cost lists no longer pass their own `max` (phone used 3, Product cost used 4); the framework cap of 6 and "Show all N" now apply on desktop and phone.

## Round 3 (₹ basis, 24 Dec)
Kind / period of every ₹: all P&L cards (channel CM1, loss after ads, thin ROAS, cm1-cogs, S&D, COGS bar, price given up, returns, returns up) = **loss, per month** (the period's gap scaled to 30 days). Product cost over50, cost-up, vendor savings (saving if fixed), FX = **loss, per month**. Cards with no ₹ are unchanged (cogs-estimated, scale-ads, data checks). Tests assert kind + period.
