# ACTION_RULES: every action rule (page, trigger, action text, owner, threshold, proposed or from the plan)

Built on branch `feat/actionable-insights` (framework in `src/actions/`; thresholds in `src/config/metricTargets.js`, blocks `ACTION_*`). One `*ActionRules.js` per page, next to the page's insight rules. Cards read data the page already loads: no new SQL, no writes, no number changed.

How it works
- An action = `{id, severity, problem, why, action, owner, impactInr, button, perm, nav}`; severity bad / warn / good / data. A `data` card is the grey "Data check" (owner Data) and never reaches Top actions.
- Pages publish their list (`usePublishActions`); the Overview "Top actions" (desktop + phone) ranks all published cards by severity then ₹ impact, keeps the user's access keys (`perm`, same keys as the bell alerts) and shows the top 5. The Overview also runs the Sales and Inventory rules itself on the data it loads, so the top 5 does not wait for a page to be opened. Memory only: cards from other pages (P&L, Ads, ...) appear after that page was opened in the session.
- "proposed" = the plan had no value; a conservative default marked `// proposed` in metricTargets.js. Per-rule detail below (each section is the page agent's own table).

---
# Sales and Website vs warehouse: action rules

Code: `src/sales/salesActionRules.js` (rules), `src/sales/useSalesActions.js` (page wiring), `src/sales/SalesActions.jsx` (card list),
`src/inventory/websiteActionRules.js` + `useWebsiteActions.js` + `WebsiteActions.jsx` (Website vs warehouse). Thresholds: `ACTION_SALES` and `ACTION_WEBSITE` in `src/config/metricTargets.js`
(plus the existing `returnPctByChannel` limits and `ALERT_RULES.zeroOrderExcludeChannels`). Tests: `src/sales/salesActionRules.test.js`, `src/inventory/websiteActionRules.test.js`.

₹ impact is **₹ lost a week** (range total / days in the range x 7). Return and COD rules use "the part above the bar / above prepaid".
Data used: the `/api/bq` payload the page already holds, the previous-period summary (`useSalesPrev`, including the `sales_detail` SKU table the movers card already requests), the inventory
snapshot file `/inv-data-7d.json` the Overview already loads (read through `dataCache`, no new request), and for Return analysis its own `/api/return-analysis` response.
`buildSalesActions({ channels, range, prevRange, inv, today, scope, skuScope })` is reusable by the Overview (`channelInputsFromData` builds the channel list from `chMap` and the previous summary's `ch`, which fixes the missing `prevChMap.orders`).

## Sale-period guard (applies to every "down vs previous" demand rule)
`saleGuard(range, prevRange)` names a window from `ACTION_SALES.saleWindows` (proposed list: Black Friday 20-30 Nov, Diwali 1-10 Nov, Christmas 20-26 Dec, Republic Day 19-26 Jan) when the previous period overlaps it by 3+ days and more than the current period does.
Guarded: the channel-drop card and the SKU "check listing" card stay quiet. Kept (with a "previous period included the Black Friday sale" note in Why): any drop whose biggest SKUs are Low / Critical / out of stock, because that is a stock problem whatever the season.

## Rules
| Page | Rule id | Trigger | Action text | Owner | Threshold (config key) | Source | Fires on today's cached data (1-11 Dec vs 20-30 Nov, admin) |
|---|---|---|---|---|---|---|---|
| Sales: All channels and each channel tab | `sales-<ch>-drop` | channel gross down 10%+, or 5%+ and ₹50 L+ ; previous period at least ₹5 L; change at least ₹1 L; no estimated days; Why = orders vs order value, then the 5 biggest SKU drops against stock | stock-driven (40%+ of the biggest drops are Low/Critical/OOS): "Reorder or transfer stock first: <SKUs>" ; order value driven: "Check discounts and combos"; one SKU is 40%+ of the drop: "Check the listing, price and Buy Box for <SKU>"; else "Orders are down: check ad spend and the listings of <SKUs>" | Supply / Category / Sales | `dropPct` 10, `dropSoftPct` 5, `dropSoftInr` ₹50 L (plan); `minChangeInr`, `minPrevInr`, `stockDrivenShare` 40 (proposed) | plan + proposed | YES (desktop): D2C -9.6% (₹1.33 Cr less): "Reorder FR-OHP-BK-L1, FR-OHP-BK-S1 (Critical)", ₹84.6 L a week; Offline -10.2%: "Reorder FR-TNP-WC-BG1, FR-UCNP-B1, FR-TNP-CB1 and 1 more", ₹14.2 L a week. Both carry the Black Friday note. Phone: silent (needs SKU rows, see below) |
| Sales: All channels / channel tab | `sales-<ch>-sku-stock` | a SKU down 25%+ (previous ≥ ₹2 L, drop ≥ ₹1 L) and Low / Critical / out of stock in the inventory file | "Reorder <SKUs>"; Why names the SKU with the least cover (ready units vs sold a day) | Supply | `skuDropPct` 25 (plan), `skuMinPrevInr`, `lowStock` (proposed) | plan | YES: All channels 23 SKUs ₹61.3 L (FR-AWMC-SG1 out of stock, 14 sold a day; FR-EEC-B1; FR-TNP-WC-W1); D2C 17 SKUs ₹45.7 L; Amazon FR-AWMC-B1; EBO FR-EEC-B1; Offline 5 SKUs ₹26.2 L (FR-OHP-BK-L1 critical, 3 ready vs 96/day) |
| Sales: All channels / channel tab | `sales-<ch>-sku-listing` | same, with stock Sufficient / Excess; **suppressed by the sale guard** | "Check the listing, price and Buy Box for <SKUs>" + export | Category | same | plan | NO today (previous period is Black Friday). Fires on a normal previous period (test) |
| Sales: channel tab (and All, per channel) | `sales-<ch>-return` | channel Return % above its own red limit (`returnPctByChannel`); top 3 products by ₹ lost to returns / cancels from the page's `subCatMap`; top reason from `returnReasons` (D2C, EBO) | "For <products>: <fix by reason>": size/fit -> update the size chart and fit guide; damage -> check packaging and quality; not as expected / listing -> fix the listing images and text; received wrong / missing -> audit pick and pack; comfort -> set expectations in the listing. No reason loaded: "Check the return reasons of <products> and fix the biggest one" | Category / Ops | existing `returnPctByChannel` red limit | plan | YES: Amazon 20.7% vs 20% (Active Knee Cap Support, Orthotics Heel Protector, Women's Cloud Comfort Shoes Lace ups lost ₹7.9 L), ₹2.6 L a week |
| Sales: channel tab (and All) | `sales-<ch>-zero` | latest complete day has 0 orders and 0 revenue for a channel averaging 5+ orders a day (CRED, Firstcry, Nykaa, Scapia excluded as in the bell) | **Data check** "<channel> shows 0 orders on <date>... check the data load" | Data | `zeroMinAvgOrders` 5 (proposed), `ALERT_RULES.zeroOrderExcludeChannels` | plan | NO |
| Sales: All channels | `sales-pace` | month pace behind a **loaded monthly target** | "Push <top channels>" | Sales | `paceBehindPct` 5 (proposed) | plan | NO: no target exists in the data (function is wired and tested, not called) |
| Sales > D2C > Return analysis | `sales-ra-cancel` | Cancel % above the page's own 4% limit | "Add a COD confirmation call or OTP step on <top 3 products by cancelled ₹>"; Why = COD vs prepaid cancel %, share of cancels within a day | Ops | `returnLimits.cancelPct` 4 (the red limit the page shows) | plan (page limit) | YES: Cancel 5.8% vs 4%: COD 8.6% vs prepaid 3.9%, 100% within a day; Posture Corrector Pro, Posture Corrector, ErgoLuxe Executive Chair; ₹14.1 L a week |
| Return analysis | `sales-ra-products` | products with return % 15%+ and ₹5 L+ lost; top reason per product from `reasonsBySubCategory` | "<products>: <fix by reason>" (products with the same fix are named together) + export | Category / Ops | `productReturnPct` 15, `productMinLostInr` ₹5 L (proposed) | proposed | YES: 6 products ₹41.7 L: Posture Corrector 16.5% (Back/Neck pain), Car Wedge Seat Cushion 19.1% (too hard), Car Backrest Cushion 19.8% |
| Return analysis | `sales-ra-wrong-item` | "Received Incorrect Size/Product/Colour" and "Missing item" returns of ₹1 L+ | "Audit pick and pack for <top 3 sub-categories>, and add a scan check at dispatch" | Ops | `wrongItemMinInr` ₹1 L (proposed) | audit | YES: 451 orders, ₹13.9 L (Cloud Comfort Arch Support Slippers, Women's Arch Comfort Sandals, Ultimate Deep Sleep Pillow) |
| Return analysis | `sales-ra-cod-gap` | COD total return % 10+ points above prepaid and COD at least 10% of gross | "Offer a small prepaid discount and OTP-verify COD orders, starting with <top 3 products by ₹ lost>" | Marketing | `codGapPts` 10, `codMinSharePct` 10 (proposed) | audit | YES: COD 26.7% vs prepaid 13.5% (RTO 14.4% vs 2.4%), ₹28 L a week |
| Return analysis | `sales-ra-size-exchange` | SKU exchange % 15%+ (the page's red), ₹1 L+, and 50%+ of its exchanges go to the same product in another size | "Show a size guide on <SKUs>, or default the size to <target SKUs>" | Category | `exchangeBarPct` 15 (page rule), `exchangeMinInr` (proposed) | audit | YES: FR-OPC-M1 -> FR-OPC-L1 (91%), FR-OPPC-M1 -> FR-OPPC-L1 (83%), FR-OPPC-S1 -> FR-OPPC-M1 (72%), 5 SKUs ₹18.3 L |
| Return analysis | `sales-ra-cancel-date` | 20%+ of cancelled orders have no cancel date | **Data check** | Data | `cancelUnknownPct` 20 (proposed) | proposed | NO |
| Inventory Health > Website vs warehouse | `website-live-no-stock` | live on the website with Out of Stock / Critical stock and avg sale 5+/day | "Reorder first, or take off the website until stock lands: <top 5 by avg sale>" + export of the list | Supply | `liveNoStockMinAvgSale` 5 (proposed) | audit | YES (inv-data.json): 29 SKUs selling 2,272 units/day: FR-OPPC-L1 564/day, FR-OPPC-M1 510, FR-OPPC-XL1 289. No ₹ (no price in the row) |
| Website vs warehouse | `website-stockout-with-stock` | "Stock Out" on the website, warehouse Sufficient / Excess, avg sale 1+/day and 50+ ready units (the page's own 3+ D2C units rule also applies when the field is loaded) | "Switch these to Live on the website: <top 5 by ready units>" + export | Category | `minAvgSale` 1, `minRtd` 50 (proposed), `minD2cUnits365` 3 (page rule) | audit | YES: 20 SKUs (41 before the floors): FR-OCVP-W1 (615 ready, 7/day), FR-ACC-FEG, FR-FTS-CA-SM1 |
| Website vs warehouse | `website-d2c-missing` | `d2cUnits365` missing on 50%+ of SKUs | **Data check** "re-run the nightly inventory cache" | Data | `missingFieldShare` 50 (proposed) | audit | YES on `inv-data.json` (the file Health reads in this worktree has none); NO on `inv-data-7d.json` |

The two `What stands out` lines `web-crit` and `web-out` (Inventory Health) say the same thing as the two website cards: they are hidden when the matching card fires, so the page shows one or the other.

## Not possible with the data the page loads
- **Ad spend change on a channel** (plan: "Ad spend on Amazon down 32%"): the Sales payload has no ad spend. Left out; it belongs to the Ads page / Overview.
- **SKU rules on the phone**: the previous period's SKU table (`sales_detail`, ~8 MB) is loaded only on desktop; on the phone the channel-drop, return and data-check rules run, the SKU cards do not. With a sale-period previous range the phone therefore shows only the return cards.
- **Pace behind target**: no monthly target is loaded anywhere.
- **₹ impact for the website cards**: the inventory row has no price, so they show no ₹ (they rank by severity, then id).
- **Sub-tabs** (D2C MyFrido / Mobility, Offline sub-channels, Amazon Seller / Vendor Central, EBO stores): previous-period SKU rows exist only per channel, so SKU rules are skipped there; channel drop and return rules still run (Amazon Seller / Vendor Central only when the previous period has its own split).
- **Offline orders vs order value**: B2B orders are lumpy, so the split is not used for Offline.
- Reasons for Amazon, Flipkart, Myntra and other marketplaces: only D2C and EBO load return reasons, so those tabs name products without a reason-based fix.


---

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


---

# Ads action rules (feat/actions-ads)

Code: `src/ads/adsActionRules.js` (pure), `src/ads/AdsActions.jsx` (card list, desktop + phone, publishes to Top actions), thresholds in `ACTION_ADS` (`src/config/metricTargets.js`), reuses `ADS_RULES` (minSpend, noSalesSpend/Roas, unattributedShare, roasDropPct/MinSpend) and `ACTION_RULES.minImpactInr`.
Placement: desktop between the hero card and "Spend and return"; phone between the master trend card and the watchlist. Not shown under a category filter or on CRED.
All ₹ impacts are per week (range total / days x 7). Owner is Marketing except the Data check. perm = `ads:<tab>` (`ads:all` on Overall). Top actions on the Overview hold the list of the last Ads tab opened (one publish key `ads`).
Meta and Google report no revenue, so campaign-level rules skip them. Where campaigns are not loaded (phone) the same rules run on ad types (`ads.byAdType`).

| Rule (id) | Trigger | Action text | Owner | Threshold | Source | Fires on today's cache (1-11 Dec) |
|---|---|---|---|---|---|---|
| Loss products (`ads-loss-products-<tab>`) | watchlist "Spending at a loss" items, weekly loss >= minImpactInr | Lower bids or pause ads on A, B, C and N more until ROAS clears breakeven. Export loss products | Marketing | ADS_RULES.minSpend, ACTION_RULES.minImpactInr | plan row 1/3 | Overall 24 products, 14.7 L loss, 9.4 L/wk (Prime Electric Wheelchair, Five Toe Socks - Solid, Comfort Formal Shoes); D2C 27 (12.4 L/wk); Amazon 18 (1.3 L/wk); Flipkart 7 (43 K/wk) |
| No sales (`ads-no-sales-<tab>`) | product no-sales items + campaigns/ad types with revenue 0 and spend >= campaignNoSalesMinSpend (not Meta/Google) | Pause X; turn it back on only with a fixed test budget. Export | Marketing | ACTION_ADS.campaignNoSalesMinSpend 10 K (proposed), ADS_RULES.noSales* | plan row 2 | Flipkart pla_daily_campaign 49.6 K (31.6 K/wk); D2C product Cloud Seating Combo 69 K (43.9 K/wk) |
| Campaigns / ad types below breakeven (`ads-campaigns-below-be-<tab>`) | revenue reported, spend >= campaignMinSpend, platform ROAS < platform breakeven | Cut budget or pause X. Export cut / pause list | Marketing | campaignMinSpend 25 K (proposed) | plan "campaign" + audit item 8 | Amazon Sponsored Display 1.46x vs 5.12x (1.5 L/wk); Flipkart pla_daily 2.06x vs 3.51x (1.7 L/wk). Phone/ad-type fallback; desktop uses campaigns when loaded |
| Spend up, ROAS down (`ads-spend-up-roas-down-<tab>`) | watchlist "ROAS down" items where spend also rose >= spendUpPct | Return budget to last period's level (normal week), or Hold at today's budget and re-check (sale guard) | Marketing | spendUpPct 25 (proposed), ADS_RULES.roasDrop*, saleWindows (proposed) | audit item 9 | Overall 10 products, 11.3 L more spend (7.2 L/wk, Comfort Formal Shoes +133%/-72%), D2C 6, Amazon 1 (Travel Wheelchair). Sale guard fires: prev period 20-30 Nov is Black Friday, severity warn |
| Channels below breakeven (`ads-channels-below-be`, Overall) | channel ROAS < BE by more than channelBeTolerancePct | Move budget from X to channels well above breakeven | Marketing | channelBeTolerancePct 2 (proposed) | caption on page | No (D2C 3.90x vs 3.92x is inside the tolerance) |
| Scale up channels (`ads-scale-channels`, Overall, good) | channel ROAS >= BE x1.5, spend >= scaleMinSpend, spend not up > 10% | Raise budgets by 20% and watch ROAS for a week | Marketing | scaleRoasAboveBePct 50 (plan "well above"), scaleMinSpend 20 K / scaleSpendMaxUpPct 10 / scaleExtraSpendPct 20 (proposed) | plan | Amazon 11.3x vs 5.12x (and others above BE with spend >= 20 K) |
| Scale up products (`ads-scale-products-<tab>`, good) | product ROAS >= BE x1.5, spend >= 20 K, spend not up > 10% vs previous | Raise bids or budget by 20% and keep stock behind them | Marketing | same | plan | D2C 9 products (Orthotics Posture Corrector 18.2x vs 3.81x, 5.4 L/wk upside); Amazon 7 (2.8 L/wk); Flipkart 1 (Cloud Comfort Arch Support Slippers, 25 K/wk) |
| Unattributed spend (`ads-unattributed-<tab>`, Data check) | unlinked spend / spend > ADS_RULES.unattributedShare | Map these campaigns to products in the campaign master. Export unlinked campaigns | Data | ADS_RULES.unattributedShare 20% | plan / bell | Overall and D2C (40.1%, 1.15 Cr); names the largest unlinked campaigns on desktop |

Skipped, to avoid repeating a line the page already shows or because the data is not there:
- Meta/Google "revenue not reported" Data check: the Platforms table already prints that note.
- Myntra / CRED "no breakeven" Data check: the channel table already says "no P&L CM1, so no breakeven".
- Spend pacing ahead of sales: informational, the pacing tile shows it.
- CPC up: watchlist line, not triggered today (CPC -4%).
- "0 orders in 7 days" per campaign: the page loads range totals only, so the rule is "no revenue in the range".
- Ad-type below breakeven uses the platform's attributed revenue against a total-sales breakeven, so it reads low; the card says so.
- Link buttons / Simulate: the page has no filter intake for deep links, the export carries the named rows.


---

# Inventory action rules

Code: `src/inventory/inventoryActionRules.js`. Thresholds: `ACTION_INVENTORY` in `src/config/metricTargets.js`. Tests: `src/inventory/inventoryActionRules.test.js`.
₹ rule: a ₹ figure is sales value lost in a week (avg sale x ASP x 7, or the OOS file's daily loss x 7). Stock value (₹ tied up) needs the cost sheet, which these pages do not load, so overstock cards quote units. On cached data inventory cost is synthetic, so treat all ₹ here as illustrative.
"Plan" = ACTIONABLE_INSIGHTS_PLAN / AUDIT_B; "proposed" = conservative default, to confirm.

| Rule id | Page | Trigger | Action text | Owner | Threshold keys | Source | Fires on cached data |
|---|---|---|---|---|---|---|---|
| inv-reorder | Health | Top 50 SKUs by avg sale with status Out of Stock / Critical / Low and short >= min units | Reorder N units, largest first (or transfer from X when an Excess warehouse holds >= 500); PO draft CSV | Supply | topSellers, reorderStatuses, targetDays, reorderMinUnits, transferMinExcess | plan (min units proposed) | Yes: 10 SKUs, 18,024 units (FR-UCNP-B1 4,303, FR-WS-GR-LXL1 2,635, FR-ASPI-L1 1,749) |
| inv-transfer | Health | A warehouse Low/Critical/OOS (>= 5/day) while another has Excess >= 500 and can spare units; SKUs H1 names are skipped | Transfer before buying: SKU from to qty; CSV | Supply | transferLocMinSale, transferMinExcess, transferKeepDays, transferMinQty | plan / audit (qty proposed) | Yes: 36 SKUs (FR-OPPC-M1 PNQ to GGN 2,315) |
| inv-overstock | Health | Excess SKUs >= 1,000 units (dead-stock SKUs excluded) | Offer or ads push, stop reordering; carries the warehouse-in-Excess fact (replaces `excess` line) | Category | overstockMinUnits, overstockSkusNamed | plan | Yes: 88 SKUs, 2.81 L units |
| inv-dead | Health | Dead sub-categories >= 100 units (page's own list) | Liquidation offer or ads push, stop reordering (replaces `dead` line) | Category | HEALTH_RULES.deadTopN, INV_COMMON.minUnits | plan | Yes: 85,365 units in top 3 |
| inv-alloc | Health | Warehouse allocation < 70% or > 120% with avg sale >= 500/day (replaces `alloc` line) | Move stock toward regions served from far; export table | Supply | HEALTH_RULES.allocLow/High, allocMinAvgSale | plan / audit | Yes: PNQ 121%, GGN 168% (CHN 1% left out as noise) |
| inv-raw | Health | Raw >= 500 and ready-to-ship < 7 days of sale | Pack or release raw stock for SKUs | Ops | rawMinUnits, rawCoverDays | audit extra | Yes: 44 SKUs; FR-IMP-EHP1 raw 10,350, ready 0 |
| inv-leadtime | Health | Critical/OOS SKU selling >= 5/day, lead time > days of stock (not already in H1) | Place the PO today | Supply | leadMinSale, leadStatuses | plan / audit | Yes: 11 SKUs (60-day lead, 0-1 days stock) |
| inv-oos-reorder | Health + OOS tab | OOS rows; top 10 by daily loss; week of loss >= min impact (replaces `oos` sentence on Health, `perday` on OOS) | Reorder these first, in this order; CSV | Supply | oosTopN, ACTION_RULES.minImpactInr | plan | Yes: 107 SKUs, ₹99.9 L so far, ₹5.2 L a day; top FR-AMEC-B1 |
| inv-oos-long | OOS tab | >= 5 SKUs out > 30 days (replaces `long` line) | Decide reorder or discontinue | Category | OOS_RULES.longDays, oosLongMinSkus | plan (min proposed) | Yes: 26 SKUs, ₹37.4 L |
| inv-oos-has-stock | Health | OOS-listed SKU with >= 20 units in the stock feed and >= ₹1,000/day loss | Release/transfer, or correct the feed | Ops | oosStockMinUnits, oosStockMinDailyLoss | audit extra (proposed floors) | Yes: 14 SKUs, 2,773 units, ₹2.4 L a day (FR-AMEC-B1 97 units at PNQ) |
| inv-oos-data | OOS tab | OOS rows with no name and Uncategorized | Data check | Data | none | audit | Yes: 3 SKUs (FR-ACSL-W-MR-5/7/8) |
| inv-vendor-reject | Inward | Non-internal vendor, >= 500 units received+rejected, rejection >= 3% (red at 10%); `rejection` sentence replaced | Raise with vendor, hold next PO; CSV | Supply | rejectMinPct, rejectBadPct, rejectMinUnits, internalVendor | plan (red 10% proposed) | 1-12 Dec: no. 30-day shape: Kiyoshi Chemicals 20.6% (tested with fixture) |
| inv-over-inward | Inward | SKU in >= 2,000 units, sold < 25% | Hold further POs (names main vendor) | Supply | overInwardMinUnits, overInwardSalesShare | audit extra | Yes: 12 SKUs, FR-OPPC-XL1 13,080 in / 2,399 sold |
| inv-unmapped-vendor | Inward | Unmapped source units >= 100 and >= 1% (replaces `unmapped` line) | Data check: add to vendor mapping | Data | unmappedMinUnits, INWARD_INSIGHT_RULES.unmapped | plan | Yes: 7 vendors, 18,957 units |
| inv-late-pos | Incoming | Open lines past expected date (arriving/stale), pending >= 200 per vendor | Follow up with vendors; PO list CSV | Supply | lateMinPending, lateVendorsNamed | plan (min proposed) | Not on cache (lines not served); tested with fixtures |
| inv-route | Sales & allocation | Fill rate < 90% and >= 500 avoidable far-shipped units (replaces `fill` line) | Fix allocation rule for SKUs; CSV | Ops | SALES_INSIGHT_RULES.fill.target, routeMinUnits | plan (min proposed) | Yes: 17,203 units (14%), FR-CCASS-07-OG1 708 |
| inv-place | Sales & allocation | >= 500 units far because nearest had none (replaces `gap` and `swap` lines and chips) | Place stock where it sells; rebalance swap pair; CSV | Supply | placeMinUnits | plan (min proposed) | Yes: 37,565 units; PNQ/GGN swap |
| inv-surge | Sales & allocation | SKU last-day sale >= 100 and at least doubled, ready cover < 3 days | Release raw and reorder | Supply | surgeMinUnits, surgeMinGrowthPct, surgeCoverDays | audit extra (proposed) | Yes: FR-IMP-EHP1 49 to 1,883/day, ready 0 |

## Not possible with the data the page loads
- Inward delayed past ETA: the Inward tab has no expected dates; built on the Incoming tab, which does (cached API does not serve lines).
- Inbound units in the Health reorder number: open POs are not loaded on Health, so the card says "check open POs".
- ₹ tied up in overstock and the "Missing COGS" data check: need cogs-monthly (503 on cache).
- Website vs warehouse sentences (web-crit / web-out) are left to the Sales agent.
- ₹ for transfer / routing / surge cards: no freight or cost data, so units and revenue moved are quoted instead.


---

# Action rules: Logistics Performance and Logistics Cost

Code: `src/logistics/perfV2/perfActionRules.js`, `src/logistics/costV2/costActionRules.js`. Thresholds: `ACTION_LOGISTICS` and `ACTION_LOGISTICS_COST` in `src/config/metricTargets.js` (plus `PERF_RULES` / `COST_RULES` where the page already had the bar). "Plan" = in ACTIONABLE_INSIGHTS_PLAN / audit C; "proposed" = conservative default, marked `// proposed` in metricTargets.js. ₹ = per month in view for Cost, over the date range shown for Performance (₹180 per extra RTO, proposed).

## Performance (forward and reverse; desktop below "What stands out", phone below the KPI master card)

| Rule id | Trigger | Action text | Owner | Threshold | Source | Fires on today's cache |
|---|---|---|---|---|---|---|
| logi-rto-mix | courier RTO% minus zone-mix expected RTO% >= 0.3 pts, >= 100 excess RTOs, courier >= 3% of volume (forward) | Move <courier>'s zone <z> lanes to a courier with lower RTO there. Button: Courier allocation. ₹ = excess RTOs x 180 | Logistics | PERF_RULES.rtoGapPts, rtoMix.minExcess/minShare, roundTripInr | plan (floor 100 from audit; ₹180 proposed) | Delhivery 9.0% vs 7.5% expected (+186 RTOs), zone D; ₹0.3 L |
| logi-stuck | shipments in transit > 5 days past EDD (`critical_stuck`) >= 100 in total; names couriers with 100+ or 20%+ | Escalate to <couriers> for status; export per courier | Logistics | stuck.minCount/minShare/maxNames | plan (floor proposed) | 3,184: Bluedart 2,421, Delhivery NDD 366, Delhivery 339 |
| logi-edd-zone | courier x zone with 300+ EDD-measured parcels and EDD miss >= blended + 3 pts (forward) | Raise the late lanes with <courier> (zones) ; export courier x zone | Logistics | PERF_RULES.eddGapPts, edd.minVolume | plan | Bluedart zone C 29.4% (5,873 late), zone B 35.1%; Delhivery zone C 26.2%; blended 19.9% |
| logi-cod-rto | COD RTO% >= 3x prepaid and COD >= 60% of RTOs (forward) | Tighten COD: OTP/call before dispatch, prepaid discount; ₹ = (COD RTO% - 12%) x COD parcels x 180; export payment split | Ops | cod.rtoMult/minCodShareOfRto/targetRtoPct | plan (12% target from the audit) | COD 17.3% vs prepaid 1.8%, 79.8% of RTOs; ~2,666 RTOs, ₹4.8 L |
| logi-reverse-cancelled | reverse: cancelled pickups >= 5% overall and per courier (courier >= 3% of volume) | Ask <couriers> why pickups are cancelled; Courier allocation (reverse rules) | Logistics | reverse.cancelledPct/minShare | plan (extends the existing "Failed pickups" line) | Reverse: 22.7% (7,476): Delhivery 26.8%, Shadowfax 15.6% |
| logi-reverse-slow | reverse: courier with >= 40% of delivered return parcels at 5+ days in transit | Move return volume from <couriers> to a faster courier; Courier allocation | Logistics | reverse.slowShare5d | proposed (40%) | Delhivery 47.7%, Shadowfax 82.9% |
| logi-ndr-open | courier x payment with >= 100 open NDRs (NDR - delivered - RTO) and NDR% above blended (forward) | Ask <courier payment> to re-attempt or close the open NDRs first; export NDR by courier | Logistics | ndr.minOpen/minShare | plan (rule from audit P6) | Bluedart COD 1,173 open, Delhivery COD 199 open |
| logi-reason-coverage (grey) | RTO reasons recorded for < 80% of RTOs | Data check card | Data | dataCheck.reasonCoveragePct | proposed | no (coverage 87.6%) |
| RTO "What to act on" lines (existing block, extended) | reason share of RTO above min: rejected by customer 5%, customer unreachable 4%, mismatch 3%, delivery delayed 3%, out of delivery area 2% (original 4 unchanged) | one line per reason, now up to 4 lines (was 3) | page lines | ACTION_LOGISTICS.reasons | plan, mins proposed | OTP cancellation, Customer unavailable, Order already cancelled, Address issue (the 4th was cut before) |

Bug fix (displayed share): `reasonSplit` now merges rows of the same reason (case-insensitive). The page's App.jsx already merges by reason before it reaches this function, so on today's data the displayed shares are identical; the fix protects the raw per-courier shape (the audit read it as understated). `reasonActions` no longer cuts to 3 lines (now 4).

## Cost (desktop above the tab content; phone above the cards; Overview shows every card)

| Rule id | Tab | Trigger | Action text | Owner | Threshold | Source | Fires on today's cache (11 months) |
|---|---|---|---|---|---|---|---|
| cost-same-lane | B2C | forward cell (zone, slab) with 2+ couriers of 50+ parcels, dearest >= 10% above cheapest; ₹ = (dear - cheap) x dear parcels / months | Move <dear>'s zone/slab volume towards <cheap> if EDD and RTO allow; Courier allocation | Logistics | lfl.minN/gapPct (COST_RULES.lfl.gapPct) | plan (audit C6) | Bluedart 64.9 vs Urbanbolt 38.8 (zone A, 1 kg, 38,646 parcels); Bluedart 119.6 vs Swift 97.4; 97 cells, ₹6.5 L / month |
| cost-over-weight | B2C | courier >= 3% of parcels with over-weight > 30% or 5+ pts above blended; ₹ = kg over x its cost per kg / months, floor ₹1 L | Check <courier>'s billed weight on a sample (Export raw invoice rows) and fix master weights; export courier table. Wording "check", not "dispute" | Logistics | overWeight.* | plan (audit C1); ₹ floor proposed | Delhivery 26.2%, Shadowfax 34.1% vs 12.9% blended; ₹4.8 L / month |
| cost-per-kg-drift | B2C | cost per kg up >= 15% since the courier's first month with 100+ parcels AND cost per parcel up >= 5%; part-invoiced months excluded; > 300% move = grey data check | Compare rate card with latest invoices, check slab and zone mix; ₹ = (cost per parcel now - first) x latest parcels | Logistics | drift.* | plan; 15% / 5% proposed (page line watches 5%) | Safexpress +30.8% per kg, +46.2% per parcel (Bluedart +34% per kg is lighter parcels, cost per parcel fell, so no card) |
| cost-lane-above-card | FTL/PTL | lane with 8+ trips and >= ₹1 L above rate card on priced trips | Check the lane bills against the rate card before payment; export lane table | Finance | lane.minTrips/minVarianceInr | plan (audit C9); ₹ floor proposed | Pune to Pune +₹12.3 L, Pune to Hyderabad +₹3.5 L, Delhi NCR local +₹3.2 L; ₹1.9 L / month |
| cost-vendor-concentration | FTL/PTL | one transporter >= 60% of spend (COST_RULES.freight.topShareWatch) | Quote from the cheaper same-vehicle transporter as benchmark (never "switch"); export transporter table; indicative ₹ from the same-vehicle gap | Logistics | vendor.* | plan (audit C10) | Jopadevi 69.5% (₹3.99 Cr); 20FT avg ₹27,198 vs ₹11,461 for VS Transport |
| cost-tpl-dear-partner | 3PL | partner with 5,000+ units at >= 1.25x blended per unit; ₹ = (rate - blended) x units / months, floor ₹1 L | Ask partner to justify the rate (pack sizes) or move volume to the cheapest | Ops | tpl.* | plan (audit C11); floor proposed | WareIQ ₹117.7/unit vs ₹26.9 blended (4.4x), 21,608 units; ₹2.5 L / month |
| cost-unpriced-b2c, cost-bad-zone, cost-unpriced-b2b (grey) | B2C / FTL | unpriced lines worth >= 2% of spend; 1,000+ rows with a bad zone | Data check cards (owner Data) | Data | data.* | plan (audit C12); % proposed | 4,82,372 lines (₹5.38 Cr, 17.8% of B2C spend); 50,677 bad-zone rows |
| cost-partial-months (grey) | all | every month in view is part-invoiced (costPartial.js) | holds all Cost cards back | Data | COST billing cutoff | plan (suppress partial data) | no (10 Dec rule would hold Nov alone) |

## Not possible with the data the page loads
- NDR "call these customers", AWB lists, phone numbers: the page holds counts per courier only; the cards name couriers and export the courier table instead.
- AWB-level stuck / over-weight lists: only the existing "Raw invoice rows" API export has AWB rows.
- Per-SKU or per-product weight actions: the Cost page only has product-name rows (cost per product); no card names a product.
- Pickup delay by courier x facility (audit P10) and weight slab RTO (P11): already shown as lines or on Courier allocation (same-day pickup); not repeated as cards.
- Invoice at full rate / volume discount: lives on Courier allocation (`rate_flags`).

## Needs Suraj's decision
- The Recoverable section is switched off (`RECOVERABLE_VISIBLE=false`). No claimable-rupee card was built. Candidate if re-enabled: rate card vs invoice (Swift billed ₹59.0 L above card, Bluedart ₹6.5 L, ElasticRun ₹4.5 L), worded "check rate card mapping", not "claim".


---

# Customer + Support action rules

Code: `src/customer/customerActionRules.js`, `src/customer/supportActionRules.js`. Config: `ACTION_CUSTOMER`, `ACTION_SUPPORT` in `src/config/metricTargets.js` (plus existing `CUSTOMER_RULES`, `SUPPORT_RULES`, `ACTION_RULES`). All use data the pages already load; no new SQL. Ids: `customer:<tab>:<rule>`, `support:<rule>`.

## Customer (perm `customer`, owner as shown)
| Rule | Page / tab | Trigger | Action text | Owner | Threshold key | Source | Fires today? |
|---|---|---|---|---|---|---|---|
| ltvcac (O1) | Overview | LTV:CAC on margin < 3x | Cut CAC or lift AOV/repeat before scaling spend. ₹ = spend x (1 - lm/3), marked estimate (fixed 35% margin) | Marketing | ltvCacMarginMin | plan | Yes: 1.30x, ~₹1.6 Cr |
| stepdown (O2) | Overview | spend and new customers both down >25% (last 7 vs first 7 complete days), needs 14 complete days | Confirm planned, else restore budget | Marketing | stepPct, stepWindow, stepMinDays | plan / audit | No (11 days, 14-day guard) |
| cacup (A1) | Acquisition | CAC up >=10% and ROAS down; ₹ = CAC rise x new customers | Find costlier campaigns on Ads | Marketing | cacUpPct | plan | No (CAC -1.1%) |
| costly (A2) | Acquisition | >=2 days above avg+1 sd CAC, mean >=15% above avg; ₹ = excess spend | Review what changed on the named days; export of days | Marketing | costlyDays, costlyMinCacUpPct (proposed) | audit | Yes: 8, 10, 11 Dec, ₹9.5 L |
| m1 (R1) | Retention | latest COMPLETE cohort (>=1,000) M1 below 12-cohort avg by >=0.5 pts | Retention push to the cohort; ₹ estimate at AOV | Marketing | m1DropPts, m1MinCohort | plan | No (-0.3 pts) |
| due (B1) | Purchase behaviour | categories with >=10,000 due | Reorder reminder to named categories; ₹ = 1% x due x AOV (estimate) | Marketing | dueMinCustomers, dueTopCategories, dueConversionPct (proposed) | audit | Yes: Orthotics, Pillows, Insoles, Footwear, ~₹38 L |
| cannotlose (S1) | Segments & RFM | Cannot Lose Them >=1,000 customers | Personal win-back; ₹ = 12-month revenue at risk | Marketing | cannotLoseMinCustomers | plan | Yes: 42,824, ₹31.41 Cr |
| migration (S3) | Segments & RFM | segment step >=10,000 customers | Second-order nudge inside 30 days | Marketing | migrationMinCustomers (proposed) | audit | Yes: 30,231 and 25,149 |
| others (data) | Segments & RFM | 'Others' bucket >=5% of revenue | grey Data check | Data | othersMinSharePct (proposed) | audit | Yes: 22,629, ₹35.48 Cr |
| gap (D1) | Spend & discounts | discounted-first repeat rate - full-price > 5 pts | Test smaller first-order discount | Marketing | discountGapPts | plan | No (4.8) |
| deep (D2) | Spend & discounts | category >=75% orders discounted at >=10% avg, >=1,000 orders; ₹ = discount given (estimate) | Cap depth on named categories | Category | discountedOrderPct, discountAvgDiscPct, discountMinOrders (proposed) | audit | Yes: Cushions, Pillows, ~₹32.6 L |
| partial (data) | Overview, Acquisition | a day still loading | grey Data check | Data | - | audit | Not on 1-11 Dec at noon |

Not built: B2 cross-sell (a line already shows the pairs), S2 recent users (same fact as the existing "What stands out" line, folded into S3), R2 inactive base (standing fact). Customer ids / phones are not on the page: every export is counts by group. `segMigration` is loaded but not drawn on the new page; the card states the two dates it spans.

## Support (perm `customer:support`)
| Rule | Trigger | Action | Owner | Threshold key | Source | Fires today? |
|---|---|---|---|---|---|---|
| frt:<channel> (K1) | agent first reply above target, >=20 replies; worst 2 | Add cover at the busiest weekday-hour slot | Support | SUPPORT_RULES.frtTargetSec, frtMinReplies, frtMaxCards | plan | Yes: Chat 42.8m vs 15m; Social 34.8m vs 30m |
| driver:<name> (K2) | dispo7 driver >=100 contacts, up >=10% and >=50; top 3 by rise; why = biggest sub-reasons that rose (day grain only) | Fix the cause; link to Logistics / Return Analysis; owner by reason (Logistics, Ops, Finance) | by reason | driverRisePct, driverMinRise, driverCards (proposed; plan 3%) | plan | Yes: Order Status Query, Exchange, Issue With An Order (Fake Delivery Attempt) |
| pending:parent/child (K3) | group >=20 tickets over 8 days and >=15% of its queue | Close these N, groups named; export ageing table | by group (Finance for refund/UTR, Ops for reverse pickup/retail, else Support) | pendingMinOver, pendingOverShare | plan | Yes |
| missed (K4) | hours with >=5 missed, >=50 calls and >=10% missed; top 3 | Add voice cover at those hours | Support | missedHourMinSharePct (proposed), missedHourMinCalls (proposed) | plan | Yes: 10:00, 11:00, 12:00 |
| escalation (K5) | rate up >=0.3 pts and >=50 escalations | Review escalated tickets with the lead | Support | escalationUpPts, escalationMinCount (proposed) | plan / audit | No (36) |
| partial, unassigned, inbound-frt (K6-K8) | partial latest day; Unassigned >=20% of interactions; Inbound ticket first reply > 24 h | grey Data checks | Data | unassignedMinShare (proposed) | audit | Yes |

Partial day: K1 and K5 (latest-period figures) are held and one grey card says so; pending, missed calls and drivers still show. Not possible with the loaded data: ticket ids, caller numbers, the courier behind a ticket, SKU behind a contact driver.


---

# Courier allocation action cards (src/allocation/allocActionRules.js)

No new triggers: one card per existing alert of `overviewAlerts` (same key, same problem and action sentences), plus the far-warehouse line. Cards replace the old "Alerts" card (desktop and phone) and the "What stands out" lines that became cards. Rule-proposals table and its todo text untouched. Perm: logistics:cost keys (ACTION_ALLOC.perm). Published to Overview as page `courier-allocation`.

| Card id | Trigger (existing) | Why (from page data) | Owner | ₹ impact | Button | Source | Fires today |
|---|---|---|---|---|---|---|---|
| rule5 | rule #5 P1 below 85% | line text "served only 2% since 11 Nov" | Logistics | none | Open rule proposals | plan/existing | yes |
| pickup:<wh> | same-day pickup under 60% and held proposals | N held rules wait; ₹/month of those holds | Logistics | sum of cost_pm of held rules (floor ACTION_ALLOC.minImpactInr, proposed) | Open held rules (Rules tab, held list, warehouse search) | existing | Pune, Delhi |
| acct:<code>:rto | COD returns 3+ pts over mix expectation, 5,000+ parcels | COD share, points above expected | Logistics | gap x COD parcels x ₹180 (proposed) | Open its proposals | existing | Delhivery Surface T2 |
| kol | Kolkata P1 below 85% | first-choice share by month | Logistics | none | Open Kolkata proposals | existing | yes |
| ermin | ElasticRun under 100 NDD/day | shortfall per warehouse | Logistics | none (penalty not in data) | CSV of shortfall | existing | Mumbai, Bengaluru, Kolkata |
| discount | invoices before volume discount | tier now to new, parcels | Finance | Shadowfax tier effect (tier_restated, ~₹85k/month) | CSV invoice vs card | existing | Shadowfax, Delhivery NDD |
| overcard | billed over card by more than 5%, or unpriced zone | text | Finance | (ledger - card) x parcels for accounts over card | CSV invoice audit | existing | Delhivery Heavy, NDD zone D |
| contracts | contract ends in 90 days | renewal terms | Finance | none | Open contracts (Standards tab) | existing | ElasticRun, Urbanbolt |
| far | local share line (far-warehouse lever) | biggest lanes | Supply | rto_yr x ₹180 a year (proposed) | link Inventory sales & allocation | audit A5 | yes |
| deadrules | live rule on silent account | grey Data check | Data | none | none | existing | Rule #8 |
| peak | sale dates empty | grey Data check | Data | none | none | existing | yes |

Proposed thresholds (ACTION_ALLOC in metricTargets.js): minImpactInr 1000, returnCostInr 180.
Not done: audit A1/A2/A3 as separate cards (covered by the pickup and discount cards), A4 pincode COD checks (page has its own cause todo), A6/A7 reverse accounts (not in the alert set).
Link filters are read by the page via takeActionFilters (tab, list, q, acct); on the phone only the tab/account opens.


---


# What fired on today's cached data (1-11 Dec 2026 vs 20-30 Nov, fake clock 12 Dec, admin)

Cached data has no cost sheet (api/cogs-monthly and api/product-cost answer 503), so margin cards are paused and every COGS/CM1/₹-tied-up figure is illustrative. The previous period is Black Friday, so "down vs previous" cards carry a sale-period guard.

| Page | Fired (names, ₹) |
|---|---|
| Overview Top actions | Amazon return 20.7% vs 20% limit; 11 SKUs whose lead time is longer than stock left; 44 SKUs with raw stock but under 7 days ready (FR-IMP-EHP1); 10 of top 50 sellers low (reorder 18,024 units, FR-UCNP-B1 4,303 first); 4 delivery measures below target |
| Sales (all / tabs) | Offline -10.2% (₹22.4 L, reorder FR-TNP-WC-BG1, FR-UCNP-B1, FR-TNP-CB1); D2C -9.6% (₹1.33 Cr, FR-OHP-BK-L1/S1 Critical); 23 SKUs down 25%+ and low/out of stock (₹61.3 L; FR-AWMC-SG1 out of stock, 14/day); Amazon return card |
| Return analysis | cancel 5.8% vs 4%; 451 wrong/missing items (₹13.9 L); COD return 26.7% vs prepaid 13.5%; 6 products at 15%+ return (₹41.7 L); 5 size-exchange SKUs |
| Website vs warehouse | 12 live SKUs with no/critical stock; 6 stock-out with stock; Data check on the stale file (d2cUnits365 missing) |
| Ads | 24 loss products (₹14.7 L, ₹9.4 L/wk); Flipkart pla_daily ₹49.6K, 0 revenue; 10 products spend up / ROAS down (warn, Black Friday); Amazon Sponsored Display 1.46x vs 5.12x break-even, Flipkart pla_daily 2.06x vs 3.51x; scale-up (Amazon, D2C Orthotics Posture Corrector 18.2x vs 3.81x); Data check 40.1% unattributed on D2C (₹1.15 Cr) |
| P&L (cost sheet not loaded) | D2C: returns 23 products ₹1.46 Cr/month, S&D 20 products ₹23.6 L, returns up 4 products, price given up (Active Sports Socks); Amazon, Offline, Flipkart, EBO, Blinkit cards; Data check "cost sheet not loaded" on every tab |
| Product cost | Not evaluable (api 503); fixture tests only |
| Inventory | Health: reorder 10 of top 50 (18,024 units), transfer 36 SKUs, raw not ready 44 SKUs, lead time 11 SKUs, overstock 88 SKUs (2.81 L units), dead stock 85,365 units, allocation PNQ 121% / GGN 168%; OOS: reorder first 107 SKUs (₹5.2 L/day), OOS-but-stock 14 SKUs, long stock-outs 26 SKUs (₹37.4 L); Inward: over-inwarding 12 SKUs (FR-OPPC-XL1 13,080 in / 2,399 sold), Data check 7 unmapped vendors; Sales & allocation: routing 17,203 units, placement 37,565 units, surge FR-IMP-EHP1 |
| Logistics Performance | COD RTO 17.3% vs prepaid 1.8% (₹4.8 L); EDD miss Bluedart zones B/C, Delhivery C; 3,184 shipments stuck (Bluedart 2,421); Delhivery RTO 9.0% vs 7.5% expected; open NDRs Bluedart COD 1,173; reverse pickups cancelled 22.7%; slow reverse transit |
| Logistics Cost | same-lane cheaper courier ~₹6.5 L/month (Bluedart ₹64.9 vs Urbanbolt ₹38.8, zone A); billed above declared weight; Safexpress per-kg +30.8%; FTL Pune to Pune ₹12.3 L over card; Jopadevi 69.5% of FTL spend; WareIQ ₹117.7/unit vs ₹26.9; Data checks 4,82,372 unpriced lines, 50,677 bad-zone rows |
| Courier allocation | 10 business cards (Pune pickup Delhivery NDD 44% ₹1.84 L/month; Delhivery Surface T2 COD returns; Delhi pickup Skye Air; Kolkata rule; Shadowfax/Delhivery NDD invoices at full rate ~₹85K/month; far-warehouse lever ₹2.1 L/year ...) + 2 data checks (dead rule #8, sale dates not set) |
| Customer | LTV:CAC 1.30x vs 3x (~₹1.6 Cr, estimate); 3 costly CAC days (₹9.5 L above avg); 2.27 L customers due to reorder (Orthotics 69,899 ...); 42,824 Cannot-lose-them (₹31.41 Cr); segment slides; discount depth Cushions 80% of orders at 15.3% off; Data check "Others" bucket 22,629 customers |
| Support | chat first reply 42.8 min vs 15 (cover Mon 11-12); pending >8 days 218 child / 419 parent tickets; rising drivers Order Status +32%, Exchange +17%, Fake Delivery Attempt 1,274 vs 773; missed-call hours 10-12; Data checks Unassigned agent, inbound first-reply |

# Needs Suraj's decision
- Logistics Cost "Recoverable" is switched off (RECOVERABLE_VISIBLE=false): no claimable-₹ card built. Candidate if re-enabled: rate card vs invoice (Swift ₹59.0 L above its card, Bluedart ₹6.5 L, ElasticRun ₹4.5 L), worded "check rate card mapping".
- Sale windows list (Black Friday, Diwali, Christmas, Republic Day dates) is mine: please confirm the dates (ACTION_SALES / ACTION_ADS saleWindows).
- No monthly sales target exists in the data: the Sales "pace behind target" rule is coded but never called.
- Not possible without a new approved query: AWB lists and customer phones (NDR "call these"), pincode-level RTO, per-SKU weight, customer lists, ticket IDs, ad spend change per channel on Sales, ad "0 orders in 7 days", inbound units in the reorder number, ₹ tied up in stock without a cost sheet.
- Bug fix to report: RTO reasons share (reasonSplit) now merges case-insensitively (no displayed number changed on today's data); RTO_ACTIONS has five more reasons, "What to act on" shows up to 4 lines.
- Overview Top actions: cards from pages not yet opened in the session (P&L, Ads, Customer, Support, Logistics Cost, Allocation) appear after that page was opened (memory only, per session).
