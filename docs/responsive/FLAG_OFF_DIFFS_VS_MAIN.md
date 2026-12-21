# Flag-off number differences vs main (21 Dec 2026)

Method: worktree of `origin/main` (d0537ee8) vs `revamp/desktop` (19a71184 + the one fix below), both served by Vite against the same cached API server (port 3020, fake clock 12 Dec 2026 10:00 IST, range 1-11 Dec), new-layout flag OFF (no `nav.newLayout` key), 1366x768 and 1920x1080. Every numeric token of the page body was extracted and compared as a multiset (`.laptop/_pd.mjs` + `.laptop/_fo_cmp.py`): 18 default pages plus 47 sub-tabs (Sales channels and sub-tabs, P&L channels, Ads channels, Product cost tabs, Inward). Probes with full text: `.laptop/_fo_probe.mjs`, `_fo_loss.mjs`, `_fo_an.mjs`. No BigQuery or Supabase call.

Identical on both sizes (no token differs): Customer, Customer Support, Agent Activity, Inventory Health, Sales & allocation, Inward, Logistics Performance, Logistics Cost, Sales Shopify (all sub-tabs), EBO, Flipkart, Myntra, CRED, Firstcry, International, Returns analysis, P&L Amazon / Flipkart / EBO / Blinkit / CRED / Myntra / International, Product cost (4 tabs; mock ledgers), Ads Amazon / Flipkart / Myntra / CRED. The Courier allocation page differed once at 1920 only (a still-loading capture); a re-run was identical (flag-off shows the same page as main).

## 1. The two differences that were queried

### 1a. Ads (Overall) Orders 1,35,767 vs 1,19,024, Cost per order, arrows
Reproduced from the cached `/api/bq` payload (`{start:2026-12-01,end:2026-12-11,phase:fast}`): `nOrders` = 1,19,024 (server). `unitsAsOrders()` (src/unitsAsOrders.js, applied once where the payload becomes `data`) raises it by 16,743 = Amazon 29,362 -> 43,029 (+13,667: Seller Central orders + Vendor Central units 25,544 replace VC lines), Blinkit 3,220 -> 6,060 (+2,840), Zepto 657 -> 879 (+222), Instamart 480 -> 494 (+14). Result 1,35,767, Cost per order = spend / orders 292 -> 256. Approved: `ORDER_COUNT_CORRECTION.md` (Suraj, 14 Dec: where a channel gives no order data, orders = units; VC and Blinkit/Zepto/Instamart).
Arrows: main Orders ▼5.4% / Cost per order ▼1.3%; head showed ▲7.9% / ▼13.5%. That was a **bug**: the Ads Overall tile compared the new-basis current count with the server's previous-period count (`data.prevOrders` = 1,25,777, still counted the old way; 1,35,767 / 1,25,777 = +7.9%). The rule's own doc (section 5.2) says such comparisons must be hidden; Ads Overall was missed. Fixed in `src/App.jsx` (AdsTab `prevOrders`: 0 when `data.ordersBasisChanged` and no channel selected), so both ▲/▼ show nothing for Overall; channel tabs (Amazon SC, Blinkit, Zepto, Instamart, D2C) were already like-for-like.

### 1b. Ads D2C "Spending at a loss" 34 vs 30 (rule card 27 vs 23)
Watchlist rule (`computeAdsRules`): product ROAS < breakeven ROAS, where breakeven = P&L Gross ex GST / CM1 per product (hidden P&L probe; CM1 <= 0 means no ROAS breaks even). The P&L D2C product net changed with D2C net option C (Mobility products on the manager whitelist net, `PNL_D2C_NET_OPTION_C.md`, Suraj 20 Dec), which lowers CM1 on Mobility rows. Reproduced on the P&L D2C tab (same payload, main -> head), 1-11 Dec:

| Product | Net main -> head | CM1% main -> head | Breakeven ROAS main -> head | Ads ROAS | Flag |
|---|---|---|---|---|---|
| Carbon Fiber Electric Wheelchair | 3.76 L -> 2.10 L | 43.2 -> -1.9 | 4.73x -> none (CM1 < 0) | 54.08x | newly flagged |
| Carbon Fiber X Electric Wheelchair | 10.76 L -> 4.83 L | 44.9 -> -22.6 | 2.79x -> none | 7.85x | newly flagged |
| Foldable Electric Wheelchair | 5.76 L -> 3.31 L | 40.2 -> -3.9 | 2.92x -> none | 8.11x | newly flagged |
| Cruise Mobility Scooter | 4.87 L -> 2.98 L | 41.3 -> 4.1 | 3.00x -> 49.02x | 9.29x | newly flagged |
| Heavy Duty Recliner Electric Wheelchair | 3.79 L -> 2.56 L | 41.9 -> 14.0 | 2.43x -> 10.77x | 6.23x | newly flagged |
| Smart Recliner Mattress | 2.37 L -> 2.42 L | 27.9 -> 29.2 | 4.06x -> 3.80x | 3.89x | **no longer** flagged |

+5 -1 = +4: rule card 23 -> 27 products, "products flagged" 30 -> 34, loss -Rs 13.16 L -> -Rs 19.46 L, spend at risk Rs 46.35 L -> Rs 49.62 L. Approved consequence of option C (no code defect). Same code, real data: on the live server the P&L probe uses the same helper.

## 2. All flag-off differences vs main

Status: approved = traced to a documented, approved change; bug fixed = no approved reason, fixed in this round; needs OK = no approved reason and the fix is larger than a client-side one-liner.

| # | Page | Number | Main | Head | Reason | Approved by | Status |
|---|---|---|---|---|---|---|---|
| 1 | Overview | Orders, all channels | 1,19,024 | 1,35,767 | orders = units for VC and quick commerce | ORDER_COUNT_CORRECTION.md (Suraj 14 Dec) | approved |
| 2 | Overview | AOV, all channels | ₹1,957 | ₹1,735 | gross / new order count | same | approved |
| 3 | Overview | Amazon orders / AOV | 29,362 / ₹1,980 | 43,029 / ₹1,336 | SC orders + VC units | same | approved |
| 4 | Overview | Blinkit orders / AOV | 3,220 / ₹2,269 | 6,060 / ₹1,206 | units as orders | same | approved |
| 5 | Overview | Zepto orders / AOV | 657 / ₹1,470 | 879 / ₹1,099 | units as orders | same | approved |
| 6 | Overview | Instamart orders / AOV | 480 / ₹1,411 | 494 / ₹1,371 | units as orders (Instamart row flagged "please confirm" in the doc) | same | approved |
| 7 | Sales All | Orders chart axis (k) | 119 | 135.8 | same count | same | approved |
| 8 | Sales Amazon | Orders (Overall view) | 17,485 | 43,029 | SC 17,485 + VC units 25,544 | same | approved |
| 9 | Sales Amazon > Vendor Central | Orders | 0 | 25,544 | VC orders = units | same | approved |
| 10 | Sales Blinkit | Orders / AOV / ▲▼ / state and city order shares | 3,220 / ₹2,269 / 5.6% 9.0% | 6,060 / ₹1,206 / 1.6% 17.1% (arrow percentages) | units as orders, previous period recounted the same way | same | approved |
| 11 | Sales Zepto | Orders / AOV / ▲▼ / state and city order shares (45 tokens) | 657 / ₹1,470 | 879 / ₹1,099 | same | same | approved |
| 12 | Sales Instamart | Orders / AOV / ▲▼ / state and city shares (28 tokens) | 480 / ₹1,411 | 494 / ₹1,371 | same | same | approved |
| 13 | Ads Overall | Orders, Cost per order values | 1,19,024 / ₹292 | 1,35,767 / ₹256 | same count | same | approved |
| 14 | Ads Overall | Orders and Cost per order ▲/▼ | ▼5.4% / ▼1.3% | ▲7.9% / ▼13.5% (false) -> hidden | previous period was counted the old way | rule's own section 5.2 | **bug fixed** (this round) |
| 15 | Ads Blinkit / Zepto / Instamart | Orders, Cost per order, ▲▼ | e.g. Blinkit 3,220 / ₹58 | 6,060 / ₹31 | same count, like-for-like previous | ORDER_COUNT_CORRECTION | approved |
| 16 | Ads D2C | Spending at a loss: products flagged / rule card / loss / spend | 30 / 23 / -13.16 L / 46.35 L | 34 / 27 / -19.46 L / 49.62 L | D2C net option C lowers Mobility CM1 (section 1b) | PNL_D2C_NET_OPTION_C.md (Suraj 20 Dec) | approved |
| 17 | P&L Overall | Net revenue (hero + Financial view), % of gross, ▼% | 17.42 Cr, 74.0%, ▼1.9% | 17.24 Cr, 73.2%, ▼2.8% | D2C net option C (-0.18 Cr on 1-11 Dec) | PNL_D2C_NET_OPTION_C.md | approved |
| 18 | P&L Overall | Net per rupee tile (₹17.42 appears twice) | ₹17.42 | ₹17.24 | same | same | approved |
| 19 | P&L Overall | **Product P&L table, Total row net** | 17.42 Cr (= headline) | 17.42 Cr (headline 17.24 Cr) | the all-channel product rows are a formula net per sub-category across channels; option C is applied to the channel net and to the D2C tab rows only | not covered by the option C doc (it states "Product P&L rows tie to the channel net" for D2C only) | **needs OK** (below) |
| 20 | P&L D2C | Net 8.92 -> 8.74 Cr, GM / CM1 / CM2 and their %, Mobility product rows, watchlist lines (380 tokens) | 8.92 Cr, CM1% 34.0, CM2 ₹16.23 L | 8.74 Cr, CM1% 32.6, CM2 -₹1.68 L | D2C net = MyFrido net + Mobility whitelist net; Mobility rows (e.g. Carbon Fiber X 10.76 L -> 4.83 L) | PNL_D2C_NET_OPTION_C.md | approved |
| 21 | P&L Offline | Net 86.9% -> 87.3% of gross, GM 45.1 -> 45.3%, CM1 38.4 -> 38.6%, gross margin ₹77.61 L -> ₹78.34 L, CM1 ₹66.07 L -> ₹66.80 L (510 tokens) | | | credit notes taken off at ex-GST value, like Sales | RELEASE_NOTES.md item 2; OFFLINE_CN_REPORT.md | approved |
| 22 | Sales Offline | Credit notes % badge | ▼73.5% | ▼70.5% | badge now compares the rate (not the amount) with the previous period; lower is better | CN_E2_REPORT.md item 5, BACKLOG.md:25 | approved |
| 23 | Profile | New rows "Use new layout" (Preview) and "Display size" (admin only; no number change elsewhere) | absent | present | Option A opt-in switch | release decision (Option A), PREVIEW_ROUND2_REPORT.md A1 | approved |

Counts: 23 rows; 21 approved, 1 bug fixed, 1 needs OK. Pages with no difference: all others listed at the top.

## 3. Item 19 (needs OK) and the proposed fix

Flag-off P&L Overall now shows net 17.24 Cr in the hero and the Financial view, but the Product P&L table's Total row still adds to 17.42 Cr (on main both are 17.42). The gap (0.18 Cr here; 0.27 Cr on 1-15 Dec) is the Mobility whitelist effect. `channelData.all` builds its rows from `data.subCatMap` (all channels, one formula net per sub-category, no channel split), so the D2C Mobility override cannot be applied row by row without splitting D2C out of each sub-category. Options: (a) add one labelled reconciling row "D2C net rule (option C)" = headline net - sum of rows, as D3 does for CRED / Flipkart estimates in Ads (client only, small, my recommendation); (b) per-row D2C option C using `d2cOverallRows` for the Shopify part of each sub-category (larger). Not applied: choice of presentation needs Suraj. The new layout's Overall page has no product table, so it is flag-off only.

## 4. Caveats
- Sales and Overview D2C net (flag off) are unchanged from main in this capture (8.92 Cr) while the P&L D2C tab shows 8.74 Cr. Cause: the cached payload on port 3020 was built before the API computed option C (`withD2cChannelNet` corrects only the P&L side when the payload's Shopify net differs). After the post-merge cache rebuild (runbook) the API returns option C at the source and Sales, Overview and P&L agree. Until the rebuild, production Sales/Overview D2C net stay at the old figure while the P&L shows the new one.
- Capture compares numbers only (not wording or pixels; pixel diff was done in release prep).
- The range is 1-11 Dec; 1-30 Nov numbers were not recaptured here.
