# Ads desktop revamp — Phase A1 report (frame + Overall + D2C)

Branch `revamp/desktop`, worktree `C:\wt-revamp`. Local commits only: `c33dede3` (mockup v4 + interactions copied), `96e8f721` (campaign query), `040f93a3` (A1 build). Nothing pushed, nothing on main. New layout only appears behind the admin "Use new layout" switch on screens ≥ 1024 px; the old layout and the phone view are untouched.

## What was built
- Frame: header "Ads", pill tabs in the Sales order (D6), Filters (disabled until A3) and Export menu, headline card (spend, ▲▼ vs previous period, pacing box), 6-cell KPI strip, chart (Daily / Weekly / Monthly, click Ad spend / Revenue / ROAS to switch).
- "Is the spend working?": ROAS vs breakeven bars, share of spend vs share of sales, Channels table (Overall) / Platforms table (D2C), sortable, row click opens the channel.
- Ads watchlist with Rules popover and "Show products / campaigns ›" jumps.
- "What is the spend buying?": Campaigns table (pills, platform select, search, Columns, linked product, vs prev, product ROAS + breakeven, flags, CSV) and Products / Categories table.
- Over time: stacked daily spend by channel (₹ / Share %), Last 6 months chart + table + sparklines, Data status.

## Decisions applied
| | |
|---|---|
| D1 | Overall Orders = ad channels only (D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED), with ⓘ and the sub-line "ad channels only". |
| D2 | Per-channel orders are the Sales/Overview numbers (`chMap`): Amazon SC orders + VC units, quick-commerce units as orders, Flipkart with estimated days. Orders show "—" until that live data arrives so they never flicker between bases. |
| D3 | Campaign query returns linked product(s)/category from the campaign master, previous-period spend, current-period clicks/impressions/orders, per-platform top 50 with "N of M". Same read-only SELECT in `api/bq.js` and `scripts/generate-ads-cache.mjs`. Nothing written. |
| D4 | Wired for A3 (KPIs already render "—" with ⓘ when a category filter is set). |
| D5 | One hidden P&L pass (`PnLPage … summaryOnly withChannelBE`) after the top of the page gives each channel's and each product's breakeven on Overall. |
| D6 | Tab order = Sales order. |

## One thing you should know about the data path (flag, not a new query)
On the cached path the Ads page makes no live `/api/bq` fast call (only the static `ads-data.json`), so the new campaign columns could not arrive through it. I added a light request `POST /api/bq {adsCampaigns:true,start,end}` that runs the **same approved D3 SELECT** and nothing else (cached 5 min server-side, sessionStorage client-side). No additional SQL beyond D3.

## Parity vs the old Ads layout (same data, read-only)
Ranges: 1–11 Dec (vs 20–30 Nov) and 1–30 Nov (vs 2–31 Oct).

Identical: spend and ▲▼, revenue and total-sales ROAS, clicks, CTR, CPC, CPM, CAC (₹613 / ₹641) and new customers, Meta/Google spend and Δ, Shopify orders (74,481 / 1,81,290) and Δ, watchlist counts and amounts (26 / 1 / 40.1 % / 11 / CPC for D2C, 1–11 Dec), per-platform channel spend and revenue, last-6-months table, pacing.

Differences (every one listed):
1. Overall Orders: 1,32,905 ▲5.7 % → **1,30,315 ▼3.9 %** (1–11 Dec); 3,49,974 ▲6.6 % → **3,41,575 ▼14.1 %** (Nov). Cause: D1 (ad channels only) + D2 (Sales basis; the old number counted units differently and mixed bases in the previous period). Cost/order moves with it: ₹262 → ₹267 (Dec), ₹257 → ₹264 (Nov).
2. KPI strip: Total clicks and Impressions are no longer separate tiles (clicks shown under CTR, CPM under CPC); Cost/order moved into the Platforms/Channels tables on D2C.
3. New: breakeven (channel, product) on Overall and D2C, campaign columns (linked product, vs prev, product ROAS), Overall pacing box, revenue vs previous with "was …".
4. Dashed previous-period line on the chart is spend only (previous revenue is gross inc-GST, not ex GST, so not comparable).
5. Header title "Ads" (was "Ads Analytics" / "D2C Ads Analytics").
6. Tab order = Sales order (was D2C, Amazon, Blinkit, …).
7. Campaigns: top 50 per platform (was a global top 100 without products).

## Gate
- Controls clicked (script `.tmp_ads_click.mjs`, all passed; Export downloads verified): tabs, date picker, refresh, chart metric/granularity, KPI cell switches, table sorts, pills, platform select, search, Columns, Rules popover, Show products/campaigns jumps, Products/Categories toggle, Export menu, Daily/Share toggle, Last 6 months metric toggle. No console errors beyond the known local 404s (no Supabase locally).
- Screenshots 1024 / 1280 / 1440 / 1920 for Overall and D2C: `scrollWidth == window width` in all 8, no clipped cells (Flags column and campaign widths fixed during this pass).
- Tests: 481 + 8 new pass, the 1 known `pnlAccess` failure unchanged. Lint: no new problems (ads files clean; App.jsx and PnLPage keep their existing ones). `vite build` OK.
- Mobile guard (36 shots vs main `e343f91e`): 21 identical; 15 differ = the 12 accepted Overview/Sales order/AOV diffs + `customer/375x812`, `logistics/375x812`, `logistics/844x390`. Those 3 are not caused by this work: re-captured on HEAD twice, logistics is byte-identical to the main control and stable between runs; customer is stable between runs on HEAD but differs from the control (the earlier S3 guard's customer shot matched this control, its control differed — live data drift; no customer/logistics file is touched by the Ads commits). Mobile Ads has no changes.
- Speed (`SPEED_BASELINE.md`, Ads A1): first numbers not slower on any page; **Overall quiet time 2.6 → 4.4 s (+4 calls) — does not meet "not slower"**, caused by the D5 breakeven pass (local cogs-monthly 404+retry artefact included). Parked for your decision (accept, or put the pass behind a click).

## Open / parked
- **Flipkart breakeven mismatch**: on Overall the hidden pass gives Flipkart ≈ 12.7x; the P&L Flipkart tab shows 13.64x. Locally there is no cost sheet (COGS is an estimate from ASP), so both are "est." — to be re-checked against the channel's own tab in A2 once the tab is built, and on production data.
- Overall total breakeven chip on the ROAS KPI is not built; there is no full-workbook Excel export (the Export menu offers the table CSVs: channels/platforms, campaigns, products/categories, daily spend; the old layout had a platform-overview export only).
- Amazon SP/SB/SD, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED tabs: A2. Category / sub-category filters: A3.

## NavAI (no redeploy)
See the NavAI section in `ADS_A3_REPORT.md` (written at the end of the three phases). **Reminder: NavAI needs a canary redeploy** for any of this to reach it.
