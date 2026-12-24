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

## Round 2 (review of 24 Dec)

Campaign cards (no-sales, below-breakeven) now name the campaign with the product it advertises, e.g. "SP-Heel (Heel Protector)" (first product of the campaign master's list; not repeated if the name already has it). Ads cards name products by sub-category, never SKU codes, so `skuLabel` is not needed. Every business card already carries ₹ a week; the grey "spend not linked to a product" data check has no ₹ (unmapped spend is not a loss). Cap 6 with "Show all N" on desktop and phone (the page-level max of 5 / 3 was removed). No reorder numbers on Ads.

Round 3 kinds (all per week): loss-products, no-sales, campaigns-below-BE, channels-below-BE = loss; spend-up-ROAS-down (extra spend to take back) = atRisk; scale-up cards (good) = atRisk basis, shown as "upside".
