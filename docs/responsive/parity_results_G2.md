# Mobile parity results - G2 (P&L + Ads, phone/tablet < 1024 px)

Branch fix/mobile-parity. Desktop code untouched; desktop 1366 pixel-identical (loaded: all 20 screens identical; loading: 0-30 px shimmer noise).
Tested on cached API (fake clock 12 Dec 2026 10:00 IST), range 1-11 Dec, no live BigQuery.

## Built
- M17 Return % tile on every P&L channel: label "Exp. return" (Offline: "Return %"), value and change in points, limit in sub-line. Overall = Expected return % 17.3%. Gross hero sub-line: units, orders, return %, dates.
- M18 Offline Credit notes (ex GST) tile and booked Return % tile.
- M19 P&L Overall tiles GM, CM1, Ad spend, ROAS, CM2 from desktop `comparisonTotals`. PULSE_METRICS item 38 is stale (says phone has no GM/CM1/CM2 on Overall); update the wording.
- M20 "Room for ads" card on every channel (desktop `roomForAds`).
- M21 Step wording "Expected returns" / "Credit notes" in "Where each rupee goes" (desktop `bridgeSteps`).
- M22 Ads orders and cost/order (Overall counts ad channels only; Amazon uses `channelOrders`).
- M23 Breakeven ROAS and headroom on Ads tiles/rows, and Overall "Spending at a loss" rule (needs the hidden P&L pass, so it appears once that loads).
- N7 Ads CRED phone layout (revenue hero, orders, units, AOV, lists by revenue, spend note).
- NICE chart colours: single bars #2f7a55, bars+lines #5e9a78/#1f5a3d/#6b7c86, stacked 5-shade green ramp.
- Shared helpers: `src/pnl/pnlParityMobile.js`, `src/ads/adsParityMobile.js` (+12 unit tests, pass). Additive kit change: `CompactRankRow` `sub`/`subColor`.

## Waiting for OK / not built
| Item | Reason |
|---|---|
| N9 Ads category filter chips on phone | New phone filter UI (the unused `AdsMobCatDropdown` exists); data path already works. Not in MUST list. |
| N8 Product cost weighted group rows | Needs Supabase-backed mock on 3001; not compared. Unverified, no change made. |
| N8 S&D pill | Desktop quick filter; phone SnD % sort chip covers it. SKIP. |
| Ads CRED "Last 6 months" chart | `useAdsMonthly` is off for CRED; new data path. |
| P&L Overall channel table, "Where the profit comes from", "Margin vs size" | Desktop table/chart layouts. SKIP. |
| Planning tools | No number change. SKIP. |

Environment note: "Cost sheet couldn't be loaded" strip shows on all P&L tabs in the cached env because the COGS API is not served there.

## Phone vs desktop numbers (24 checked, `.parity/check_g2.mjs`, 24/24 match)
| # | Page | Metric | Desktop | Phone | Result |
|---|---|---|---|---|---|
| 1 | P&L > D2C | Net revenue | ₹8.74 Cr | ₹8.74 Cr | match |
| 2 | P&L > D2C | Return % (change, points) | ▼ 1.3 pt | ▼1.3 pts | match |
| 3 | P&L > D2C | CM1 (rupees) | ₹2.85 Cr | ₹2.85 Cr | match |
| 4 | P&L > Overall | Return % (value) | 17.3% | 17.3% | match |
| 5 | P&L > Overall | CM1 shown at all | 30.9% | 30.9% | match |
| 6 | P&L > Offline | Credit notes (ex GST, rupees) | ₹9.12 L | ₹9.12 L | match |
| 7 | P&L > Amazon > Vendor Central (sub-tab) | Gross revenue | ₹3.54 Cr | ₹3.54 Cr | match |
| 8 | P&L > D2C (drill-down: product row) | Cloud Comfort Arch Support Slippers revenue | ₹73.01 L | ₹73.01 L | match |
| 9 | P&L > Amazon > Seller Central (sub-tab) | Expected return % (value) | 13.9% | 13.9% | match |
| 10 | P&L > Amazon > Seller Central (sub-tab) | Expected return % (change, points) | ▼ 3.0 pt | ▼3.0 pts | match |
| 11 | P&L > Offline > Stockist (sub-tab) | Credit notes (ex GST, rupees) | ₹8.36 L | ₹8.36 L | match |
| 12 | P&L > Offline > Stockist (sub-tab) | Return % (value) | 68.6% | 68.6% | match |
| 13 | P&L > Overall | Net revenue | ₹17.24 Cr | ₹17.24 Cr | match |
| 14 | Ads > Overall | Orders (change) | ▼ 2.1% | ▼2.1% | match |
| 15 | Ads > Amazon (channel tab) | Orders | 43,029 | 43,029 | match |
| 16 | Ads > Amazon (channel tab) | Breakeven ROAS | 5.12 | 5.12 | match |
| 17 | Ads > Overall | Orders | 1,32,766 | 1,32,766 | match |
| 18 | Ads > Overall | Cost / order | ₹262 | ₹262 | match |
| 19 | Ads > Overall | ROAS | 5.20x | 5.20x | match |
| 20 | Ads > Overall | Watchlist: Spending at a loss (products) | 20 | 20 | match |
| 21 | Ads > D2C (channel tab) | Ad spend | ₹2.87 Cr | ₹2.87 Cr | match |
| 22 | Ads > D2C (channel tab) | Breakeven ROAS | 3.92 | 3.92 | match |
| 23 | Ads > Amazon (channel tab) | Cost / order | ₹105 | ₹105 | match |
| 24 | Ads > D2C (drill-down: watchlist rule) | Spending at a loss (products) | 27 | 27 | match |

## Baseline rows before -> after
| Item | Before | After |
|---|---|---|
| P&L Overall Return % | 6.1% | 17.3% (= desktop Expected return) |
| P&L D2C Return change | ▼15.1% | ▼1.3 pts |
| P&L Overall CM1 | not shown | 30.9% |
| P&L Offline credit notes | not shown | ₹9.12 L |
| Ads Overall orders | 1,35,767 | 1,32,766 |
| Ads Overall cost/order | ₹256 | ₹262 |
| Ads Overall loss rule | not shown | 20 products |
| Ads D2C breakeven | not shown | 3.92 |
| Ads Amazon cost/order | ₹255 | ₹105 |

## Coverage checklist
| Page / tab / drill-down | Matches desktop | Result |
|---|---|---|
| P&L Overall | yes | fixed (M17, M19, M20, M21) |
| P&L D2C Overall / MyFrido / Mobility | yes | fixed (M17, M20, M21) |
| P&L EBO, Flipkart, Blinkit, CRED, Firstcry, Instamart, Zepto, Myntra, International | yes | fixed (International return shows "—" as desktop) |
| P&L Amazon Overall / Seller Central / Vendor Central | yes | fixed |
| P&L Offline Overall / B2B / Stockist / MT GT / Misc | yes | fixed (M18 credit notes, return %) |
| P&L drill-downs (product, category, partner), sheets | yes (row checked) | unchanged numbers |
| Product cost Overall / Domestic / Import / In-house, Packaging | not compared | waiting for OK (needs 3001 mock) |
| Planning tools | n/a | skip |
| Ads Overall / D2C / Amazon / Flipkart / Blinkit / Zepto / Instamart | yes | fixed (M22, M23) |
| Ads Myntra | yes | fixed (no breakeven: no P&L CM1, noted on screen) |
| Ads CRED | yes | fixed (N7), 6-month chart waiting |
| Ads drill-downs (watchlist rules, category/product lists) | yes | fixed |
| Ads category filter | no | waiting (N9) |

## Visual QA
20 screens (P&L Overall, D2C, EBO, Amazon, Flipkart, Blinkit, CRED, Myntra, International, Offline; Ads Overall, D2C, Amazon, Flipkart, Blinkit, Myntra, CRED, etc.) x 390 / 360 / 768 / 1366 x loaded / loading: 160 shots, all OK, no horizontal scroll. Fixed during QA: tile % cut off (dropped tile value where a delta shows), "₹-0" in the ladder, CRED hero showing "—", missing breakeven on D2C/channel tabs. Before/after shots in `.parity/g2/before` and `.parity/g2/after` (not committed).
Pixel diff vs fix/mobile-skeletons: 390 loading 0 px; 390 loaded differs on P&L and Ads screens only where intended (new tiles, Room for ads, ladder, BE strip, loss rule, CRED layout); Ads Myntra 24k px only.

## Checks
Tests: 12 new pass; full run 3 known failures (navaiPnlConsistency x2, sales/desktop/subTabs x1). Build OK. ESLint on touched files: no new errors.
NavAI: phone-only change, nothing to update.
