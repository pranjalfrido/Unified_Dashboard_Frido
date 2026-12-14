# Ads desktop plan (plan only: nothing built, no `src/` change)

Date: 14 Dec 2026 · branch `revamp/desktop` · inputs: `docs/responsive/mockups/ads_desktop_mockup.html` (v2), `ADS_INTERACTIONS.md`, `ADS_DESKTOP_AUDIT.md`.
All numbers below are for **1–11 Dec 2026**, read from the app's own cached files and the old-layout Ads pages on the local dev server. No new query was run, no data written.

## 0. What I need from you (short)
| # | Decision | My recommendation |
|---|---|---|
| D1 | Overall **Orders / Cost per order** scope | Ad channels only: **1,30,247 orders → ₹267** (today: all channels 1,32,905 → ₹262). Said in the ⓘ. |
| D2 | **Orders scope per channel** (the mockup's channel table and today's channel tabs disagree) | Use the same scope as the revenue behind ROAS (total channel sales): Amazon 41,071 (today's tab: 17,836 = Seller Central only), Flipkart 3,893 (today 1,775 = real days only). Cost/order then reads Amazon ₹111 / Flipkart ₹183 instead of ₹255 / ₹401. |
| D3 | **Campaigns: Linked product and vs-prev columns** need two small query changes (see 3a) | Approve: add `product_name, category` to the existing campaigns grouping, and one more campaigns call for the previous range. Without them those two columns show "—". |
| D4 | **Category / Sub-category filters**: the old code cannot give Orders, CTR, CPC, CPM, cost/order (3c) | Show Spend, Revenue, ROAS, share, trend, products under a filter; show "—" for the five click/order metrics, said on the card. Optional later: keep orders/clicks/impressions in the cache rows (no new SQL). |
| D5 | **ROAS vs breakeven on Overall**: one hidden P&L pass on its Overall tab instead of one per channel (3d) | Approve (small P&L change, no new query). |
| D6 | Tab order: mockup = Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED (today: …Blinkit, Zepto, Instamart, Flipkart, Myntra) | Use the mockup order (matches Sales). |

## 1. Mockup click-through
Opened in a browser (Overall and D2C). The mockup is a static drawing: the **tab pills (Overall, D2C) switch**, and KPI tiles, rules, campaign pills, Filters, Export, row clicks react a little; the Daily dropdown, the Share % toggle and the Products/Categories toggle do not respond. So each control below is mapped from `ADS_INTERACTIONS.md` and the mockup text, not from mockup behaviour. Mockup numbers are placeholders (e.g. orders 1,30,315, D2C 82% of spend); they were not used.

## 2. Control → data source
Legend: **cache** = `public/ads-data.json` (rolling 90 days, sliced by the page for the picked range); **live** = `/api/bq` ads phases (`fast`, `ads_detail`) already called by the page; **monthly** = `useAdsMonthly`; **probe** = hidden P&L pass; **client** = computed in the browser from data the page already holds; **NEW** = needs a query or pipeline change.

| Control (ADS_INTERACTIONS.md) | Source |
|---|---|
| Header title "Ads", live stamp, date control, Refresh, Alerts | shell only (title text fix) |
| Channel pills (not-allowed rule) | `ADS_KEY_MAP` access, no data |
| Filters: Category, Sub-category | cache `adsDailyByCategory` + `salesDailyByCategory` (see 3c) |
| Export (Channels, Campaigns, Products, Daily CSV) | client, from rows on screen. "Full export" (several sheets) = client, like the P&L Full export just built |
| Headline: ad spend, ▲/▼, sales ex GST, total-sales ROAS, previous spend | cache `daily`/`totals` (+ `prevDaily`/`prevTotals` when the previous range is inside the cache, else live `prevTotals`); revenue = live `chMap` ex GST |
| Pacing box (month end projection, run rate, last month) | monthly (current month to yesterday, last month) + client. No budget source exists; said in the ⓘ |
| KPI row: Revenue, ROAS, Orders, Cost/order (CAC on D2C), CTR, CPC | spend/clicks/impressions: cache; revenue: live `chMap`; orders: per-channel live fields (D1, D2); CAC: live `nCusts − repeatCusts` + D2C additional spend (unchanged, unfiltered) |
| ROAS "BE" on KPI and channel rows | probe (3d) |
| Chart: Ad spend bars / Revenue / ROAS switch, previous dashed, highest/lowest day | cache `daily` (+ `prevDaily`), `channelDailyExcRev` for revenue; client |
| ROAS vs breakeven bars | client: ROAS from above; breakeven from probe (3d) |
| Share of spend vs share of sales | cache `totals` + live `chMap` |
| Channels table (Overall) / Platforms table (D2C Meta, Google, Additional; Amazon SP, SB, SD) | spend, clicks, CTR, CPC: cache `totals`; revenue: `chMap`; orders: D1/D2; D2C platform revenue = Shopify sales split by each day's spend share (as today); Amazon SP/SB/SD = **live** `ads.byAdType` (the cache's `byAdType` is a 90-day total, not per range, and today's page already overlays the live one); Additional = `additionalSpend` |
| Row click opens the channel tab | route only |
| Ads watchlist (5 rules, Rules popover, Show products/campaigns) | client: today's `computeAdsRules` over product rows + breakeven; CPC rule from totals |
| Campaigns table + pills + Platform ▾ + search + Columns ▾ | live `ads.campaigns` (3a). The cache's `campaigns` is a 90-day top-100, **not** per range, so the table must read the live payload |
| Campaign "Linked product", "vs prev" | **NEW** (3a) |
| Campaign "Product ROAS" and flags | client: product row ROAS and breakeven (same as Products table) |
| Products / Categories table, "₹x unlinked" note, pills | cache `allSpendDetail` / `spendDetailByPlatform` sliced by range; ROAS vs prev from `prevAdsDailyByCategory` / `prevSalesDailyByCategory` |
| Daily spend by channel (stacked, ₹ / Share %, late-report marks) | cache `daily`, live Flipkart/Myntra `latestRealDate` |
| Last 6 months (Spend, Revenue, ROAS, small Jul–Nov bars) | monthly: spend, clicks, impressions per platform per month + ex-GST sales per channel per month. Complete |
| Data status (file freshness, breakeven from P&L, late reports) | cache `asOf`, probe status, live `latestRealDate` |
| CRED reduced layout | live `cred` (monthly manual spend allocated by revenue share), no watchlist/campaigns |

**Result: every control has a source today except** campaign link-to-product and campaign previous spend (both NEW).

## 3. Answers (read-only)

### a) Campaigns: product link and previous-period spend
`ads.campaigns` rows carry only: platform, ad type, campaign name, spend, revenue, impressions, clicks, orders, CTR, CPC, ROAS. **No product, no category, no previous-period spend.** It is also only the top 100 by spend across all platforms (`LIMIT 100`), and in the cache it is a 90-day total, so the table must use the live payload for the picked range.
The ads fact table does hold `product_name` and `category` per row (the product tables are built from them, with multi-product campaigns split by `_adsSplit.js`), so the link can come from the same table by adding those two columns to the existing campaigns grouping (D3). A comma-mapped campaign would then show several products; the plan shows "3 products" with the names on hover and no single Product ROAS.
Without D3 the columns that show "—": **Linked product, vs prev, Product ROAS, "Not linked to a product" pill and the "Show campaigns ›" jump of the not-linked rule.** The "Spending at a loss" flag needs the product too. Spend, clicks, CTR, CPC stay. Also: "Top N of M" can only say "of the top 100"; per-channel tabs would undercount small channels, so a per-platform limit is part of D3.

### b) Overall Orders and cost per order, 1–11 Dec
Total ad spend ₹3.4767 Cr.
| Scope | Orders | Cost per order |
|---|---|---|
| **Today** (all channels incl. EBO, Offline, Firstcry, CRED; the Sales page shows the same 132.9k) | **1,32,905** | **₹262** |
| Ad channels only (D2C 74,481 + Amazon 41,071 + Flipkart 3,893 + Myntra 4,037 + Blinkit 5,476 + Zepto 795 + Instamart 494) | **1,30,247** | **₹267** (+₹5) |
Gap = EBO 2,470 + Offline 377 + Firstcry 39 + CRED 68 − 296 orders shared between channels. Quick commerce and Amazon Vendor Central count units as orders (order-count correction, 14 Dec). The ▲/▼ for ad-channel orders can be summed from each channel's own `prevOrders` (no new data). Today's per-tab values (old layout) for comparison: Amazon tab 17,836, Flipkart 1,775: these are the D2 mismatch.

### c) Restoring Category / Sub-category filters: does the dead code equal the cached path?
Checked on the cached files, 1–11 Dec, all categories:
- **Spend equals** the unfiltered total per platform to within ₹1 (Meta 2,86,31,194 vs 2,86,31,193, Amazon, Flipkart, etc.).
- **Revenue is not equal for Flipkart and Myntra**: category rows hold real days only, the platform total includes estimated days: Flipkart ₹19.3 L vs ₹42.4 L, Myntra ₹54.1 L vs ₹60.2 L. Shopify −₹5,294 (International). Others within ₹15. So a filtered ROAS on those two channels is not comparable with the unfiltered ROAS.
- **The cache rows have only spend (ads) and revenue (sales): no orders, clicks or impressions** (the live query returns them, the cache generator drops them). The dead code sums `orders`, `clicks`, `impressions` from those rows, so on the cached path Orders, cost/order, CTR, CPC, CPM would all show 0.
- Risk: the block has not run for a long time, CAC deliberately stays unfiltered, pacing and Last 6 months ignore the filter, and a filter must reset when the tab changes.
Recommendation D4. A later improvement (generator keeps the three columns, cache grows) needs no new SQL.

### d) ROAS vs breakeven per channel without the hidden probe per channel?
Today the Ads page mounts one hidden P&L pass **only for the selected channel tab** (D2C, Amazon, Flipkart, Blinkit, Zepto, Instamart) and uses it for per-product breakeven; **on Overall there is no breakeven at all**.
The new P&L Overall already computes, for every channel in one pass, CM1 and its ex-GST base, so channel breakeven = ex-GST revenue ÷ CM1 (the "Room for ads" figure). It lives inside the P&L page and is not exposed. **Plan: one hidden P&L pass on its Overall tab that reports the per-channel breakeven (D5)**: replaces six probes on Overall, no new query, per-product breakeven on channel tabs stays as it is. Channels with no CM1 have no breakeven and are drawn grey: **Myntra, CRED** (Firstcry, Offline, International are not ad channels). Cost: Overall then also waits for the P&L data (25 MB file, already fetched for admins); bars show immediately without the tick and the ticks fill in, as the Ads page does today. Measure in the speed gate.

## 4. Speed baseline, Ads, old layout (same method as `SPEED_BASELINE.md`)
Dev server, old layout, 1–11 Dec, clock fixed to 12 Dec 10:00, cold = empty cache and storage, warm = reload in the same browser. "First numbers" = first ₹ figure on screen; "quiet" = last response in. Harness `.revamp-perf.mjs SET=ads` (scratch, untracked). Noise about ±0.15 s.
| Page | First numbers cold / warm | Quiet cold / warm | Calls | Raw MB |
|---|---|---|---|---|
| Ads Overall | 2.3 s / 2.0 s | 2.6 s / 2.4 s | 6 | 25.1 |
| Ads D2C | 2.2 s / 1.8 s | 4.3 s / 4.0 s | 9 | 25.1 |
| Ads Amazon | 2.2 s / 1.8 s | 4.2 s / 3.9 s | 9 | 25.1 |
| Ads Flipkart | 1.8 s / 1.9 s | 4.0 s / 3.9 s | 9 | 25.1 |
| Ads Blinkit | 1.8 s / 2.0 s | 3.9 s / 4.0 s | 9 | 25.1 |
| Ads CRED | 1.8 s / 1.8 s | 2.1 s / 2.1 s | 5 | 25.1 |
Errors 0, main-thread freezes 0 on every page. Raw bytes are almost all two static files (`ads-data.json` 12.2 MB and `sales-data.json` 10.8 MB, both loaded on every Ads page). Channel tabs add the hidden P&L pass (about 2 s more to quiet), which is where the breakeven comes from. **Gate for the build: no Ads page slower than these numbers (first numbers and quiet), Overall included even though it will now also wait for the all-channel breakeven pass (D5); production-build check before any merge.** Not measured here: date-change stress and filters (the Ads page has no filter control today; to be measured after A3).

## 5. Build plan (after your decisions)
A1 frame + headline + KPI row + chart (new components in `src/ads/desktop/`, behind the admin switch, mobile untouched) → A2 "Is the spend working?" (bars, channels/platforms table, probe change) → A3 watchlist + Campaigns + Products + filters (D3, D4) → A4 Over time, Data status, CRED, per-tab notes, exports → each step: parity vs old layout (no calculation changes; only D1/D2 scope changes and the Overall title), every control clicked, screenshots 1024/1280/1440/1920, mobile guard, tests/lint/build, speed before/after, and the **production-build speed gate** before any merge.
NavAI to update after build (per CLAUDE.md): `PULSE_METRICS.md` (Overall orders/cost-per-order scope, campaigns, breakeven on Overall), `docs/pulse_test_set.csv` rows, `ENDPOINT_MAP.md` only if D3 changes `api/bq.js` output; then remind that NavAI needs a canary redeploy.
