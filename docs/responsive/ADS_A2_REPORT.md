# Ads desktop revamp — Phase A2 report (channel tabs)

Commit `32bf2298` on `revamp/desktop` (local only; nothing pushed, nothing on main). New layout only behind the admin switch, ≥ 1024 px. Phone view unchanged.

## What was built
Every tab now uses the new layout: Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED (D6 order).
- **Amazon**: Platforms table = SP / SB / SD (spend, share, clicks, CTR, CPC); revenue, ROAS, orders and vs prev are "—" per ad type because Amazon does not split sales by ad type (said under the table); share card = share of spend by ad type; orders = Seller Central orders + Vendor Central units (ⓘ).
- **Flipkart, Myntra**: late-report banner at the top, ○ markers on days without revenue, those days left out of the revenue/ROAS chart views, note under the chart.
- **Blinkit, Zepto, Instamart**: note that the ad report can arrive about a day late.
- **CRED (reduced)**: headline, Revenue ex GST, ROAS, Orders, Cost/order, Units, AOV; one note replaces the daily chart, ROAS-vs-breakeven, watchlist, campaigns and Over time; a category / product table (revenue, spend shared by revenue, ROAS) with search and sort.
- Channel tabs: ROAS vs breakeven for that channel (Myntra and CRED: "no breakeven (no P&L CM1)"), share of spend vs share of sales by category, watchlist, campaigns (platform-specific, top 50 of N), products/categories, stacked daily, Last 6 months, Data status.

## Parity vs old layout (same data, read-only; 1–11 Dec and 1–30 Nov)
Identical on all 7 tabs, both ranges: spend, ROAS, CTR, CPC (revenue follows from spend × ROAS). Differences:
1. **Orders — Amazon** 17,836 → 41,071 (Dec), 55,295 → 1,19,858 (Nov): D2 (Seller Central orders + Vendor Central units, the Sales/Overview number). **Flipkart 1–11 Dec** 1,775 → 3,893 (Dec; estimated days now included, as on Sales). Flipkart Nov, Myntra, Blinkit, Zepto, Instamart, CRED orders identical.
2. Spend formatting: Zepto / Instamart show full rupees below ₹1 L (₹95,758) where the old page showed ₹95.76 K.
3. Clicks / impressions tiles gone (clicks under CTR, CPM under CPC); CRED: ASP and "Gross revenue inc GST" tiles dropped (Units and AOV kept).
4. New on every tab: breakeven, pacing, campaign linked product / vs prev, "was …" revenue, chart metric switch.
5. CRED shows ₹0 spend for 1–11 Dec (no manual figure entered for December yet), as before.

## Breakeven parity (the item parked in A1)
Flipkart breakeven = 12.75x on both Overall and the Flipkart tab (same pass, same data) — consistent. The P&L page's own Flipkart tab shows 13.64x locally; that comes from P&L's own estimate of the incl./excl. margin pool and is a P&L-side difference that predates this work. Local data has no cost sheet, so all breakevens here are "est."; recheck on production data.

## Observation to know
On a tab whose ad report arrives late (Blinkit) the campaigns list is read live while the page total comes from the hourly ads file: Blinkit campaigns sum to ₹1.86 L against the tab's ₹1.68 L here because the static file here dates from 12 Dec 05:26 UTC and the live query has since received late rows. In production the file is regenerated hourly, so the gap is limited to the lag window; the "N% of the ad spend" note in the campaigns header can exceed 100% in that window.

## Gate
- Controls: same click-through as A1 on Amazon and CRED (CRED table toggle, search, sort checked separately); no console errors beyond the known local 404s. Amazon has no platform filter in campaigns (one platform).
- Screenshots 1024 / 1920 for all 7 tabs (and 1440 for Amazon, Flipkart, Myntra, Blinkit, CRED viewed): `scrollWidth == window width` everywhere. Wide tables scroll sideways inside their card below ~1100 px (campaigns Flags column can be off to the right at 1024).
- Tests 489 pass + the 1 known `pnlAccess` failure; lint clean for `src/ads`; build OK.
- Mobile guard (36 shots vs main `e343f91e`): 21 identical; 15 differ = the 12 accepted Overview/Sales + customer 360, customer 768, inventory 360. These 3 are live-data timing: re-captured on HEAD, customer 360/768 are byte-identical to the control; inventory 360 is stable on HEAD but the main control itself differs between this and the earlier A1 run (A1 ctl ≠ A2 ctl). No inventory/customer file is touched.
- Speed: see `SPEED_BASELINE.md` (Ads A2): channel tabs unchanged vs baseline; Overall quiet time still +1.8 s (parked).

## NavAI (no redeploy)
Added on the branch: `docs/PULSE_METRICS.md` item 36b (Overall orders scope, per-channel orders, breakeven on Ads, campaign columns, category-filter "—", CRED reduced tab) and 3 test rows (136–138) in `docs/pulse_test_set.csv`. **Not edited (rule: connector folder untouched):** `frido-data-connector/knowledge/PULSE_METRICS.md` mirror and `ENDPOINT_MAP.md` — the `/api/bq` ads `campaigns` rows now carry `prevSpend, nPlatform, products[], categories[]`, are limited to the top 50 per platform and are current-period only; there is also a new light request `{adsCampaigns:true,start,end}` used only by the page. No connector logic copies Ads campaign output. **NavAI needs a canary redeploy** after the mirror is updated.
