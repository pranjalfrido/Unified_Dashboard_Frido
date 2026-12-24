# Ads — every control and what it does (approved mockup v15: Overall + D2C; every other channel tab copies D2C)

Built on the approved Sales / P&L design (`DESKTOP_DESIGN_SYSTEM.md` §1c, §1d, §3). Data = today's ads path (`public/ads-data.json` when the range is inside it, else `/api/bq` ads phases), `useAdsMonthly`, the hidden P&L probe for breakeven ROAS. **No calculation changes** (audit §7). Decisions 14 Dec: Category / Sub-category filters back; new Campaigns table; total-sales ROAS only; CRED in the same layout, reduced.

## Page frame
| Control | Does |
|---|---|
| Header | "Ads" (fixes the Overall tab being titled "Overview"), Live · updated, split date control, Refresh, Alerts |
| Channel pills | Overall, D2C, Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED · logo + name, no numbers; not-allowed pill 35% and not clickable (today's `ADS_KEY_MAP` rule) |
| Filters | Category, Sub-category (restores the existing slicer code: KPIs, trend, campaigns, products recompute; CAC stays unfiltered, said in the ⓘ). Pacing and Last 6 months stay unfiltered (said on the card) |
| Export | per tab: Channels / Platforms, Campaigns, Products, Daily spend CSV, full export |

## Sections, top to bottom (every tab)
1. **Headline**: big ad spend with ▲/▼ (spend down = green), line: sales ex GST · total-sales ROAS · previous spend. **Pacing box** (current-month ranges only): projection at month end, run rate/day, bar with spent (solid) + projected (hatched), marker at last month's total, change vs last month; "no budget source" in the ⓘ. KPI row with separators: Revenue ex GST, ROAS (with BE on channels that have P&L CM1), Orders, Cost/order (D2C: **CAC**, no ▲/▼), CTR (clicks underneath), CPC (CPM underneath). Default chart = **daily spend as bars** (highest / lowest day shaded, previous period dashed). Clicking **Ad spend / Revenue / ROAS** switches the chart (one metric at a time, previous period dashed): fixes today's dual-axis chart where spend looked flat.
2. **Is the spend working?** The question line holds the one-sentence takeaway. No chart card: the spend mix, bubble map, ROAS list and margin bars were all tried and dropped (v6–v11). Then one table: **Channels** on Overall, **Platforms** on channel tabs (D2C: Meta, Google, Additional; Amazon: SP, SB, SD). Its design is in "Channels / Platforms table (v14)" below. It replaces Platform Overview (no more clipped rows) and the Spend-share card.
3. **Ads watchlist** (table form, as P&L): rule, bar, count, impact, detail, "Show products › / Show campaigns ›" (selects the matching pill and scrolls). Same `computeAdsRules` + `ADS_RULES`. Rules popover without developer text. CPC rule shows the real direction.
4. **What is the spend buying?**
   - **Campaigns (new)**: from `ads.campaigns` (already in the API/cache, top 100). Pills: All · Spending at a loss · Spend, no sales · ROAS down ≥ 20% · Not linked to a product. Platform ▾, search, Columns ▾ (Impressions, CPM off by default). Columns: Campaign (name only, no platform name or icon), Linked product (from the campaign master mapping; "Not linked to a product" for all-products campaigns), Spend ▼, vs prev, Clicks, CTR, CPC, **Product ROAS** (the linked product's total-sales ROAS + BE; campaign-level sales are not reported by every platform, so no campaign ROAS), Flags. Sticky total.
   - **Products** (Products / Categories toggle): note line "₹x (y%) of spend isn't linked to a product" (replaces the separate banner), pills All · Spending at a loss · Spend, no sales · ROAS down ≥ 20%, columns Category, Product (spend-share strip), Spend ▼, Share, vs prev, Revenue, ROAS + BE, ROAS vs prev, Flags. Total includes the unlinked spend and the D3 rows (CRED, Flipkart/Myntra estimate) as today.
5. **Over time**: **Daily spend by channel/platform** (stacked bars, one distinct colour per channel, legend with totals, toggle **₹ stacked / Share %** so small channels are visible, late-report days marked) — the shade-only heat table is dropped. **Last 6 months** (Spend / Revenue / ROAS, fixed 6 months): Overall = stacked monthly column chart by channel (totals on top, Dec = so far + hatched projection) above a clean table, one line per cell (value with a small grey ▲/▼ vs the month before) and a trend sparkline per row; single-channel tabs = monthly column chart with values on the bars and Dec as spent (solid) + projected (hatched) at today's run rate.
6. **Data status**: ads file freshness, breakeven from P&L, late reports.

## Same design on every channel tab (decision 14 Dec)
Every channel tab (Amazon, Flipkart, Myntra, Blinkit, Zepto, Instamart, CRED) uses the D2C page as its template. Same sections in the same order, same cards, same table designs (Platforms v14, Campaigns v15, Products, watchlist, Last 6 months single-channel chart), same colours, same spacing and the same wording. Only the differences listed below change. Where a tab has no data for a section, it shows the same card with a one-line muted note; the card is never removed or restyled.

## Per tab
- **Overall**: Channels table; Orders = ad channels only (EBO/offline left out — **needs your OK**, changes Overall orders and cost/order vs today).
- **D2C**: Platforms table (Meta, Google, Additional spend); CAC KPI; campaigns Meta/Google.
- **Amazon**: Platforms = SP / SB / SD (today's Spend Type Split), one breakeven for all three (Amazon's); orders scope SC (said in ⓘ); campaigns are Amazon campaigns, linked product from the campaign master.
- **Flipkart, Myntra**: late-report banner and pending days. Platforms table = one row (the channel) unless today's data splits ad types. Myntra has no P&L CM1, so its ROAS shows "no breakeven".
- **Blinkit, Zepto, Instamart**: note on ad-report lag; Platforms table = one row unless today's data splits ad types.
- **CRED**: same layout; spend is one monthly manual figure allocated by revenue share, so watchlist, campaigns and daily bars are replaced by one note; ROAS colours use the standard rule.

## Open points
1. Overall Orders / Cost per order: ad channels only (recommended) vs today's all-channel count.
2. Campaigns: confirm `ads.campaigns` carries a campaign → product link (campaign master) and previous-period spend; if not, those columns show "—".

## Theme (decision 14 Dec)
- Channel / platform colours stay inside the Frido palette: D2C / Meta deep green #1f5a3d, Amazon #5e9a78, Google / Flipkart sage #8fbfa1 / #a8c9b3, Myntra sand #c9a86a, Blinkit olive #8a7a4e, Zepto slate #6f7f78, Instamart #d9cba6. No brand blues/purples/oranges in charts.
- Status colours: good #2f7a55, warn #b8862b, bad #b5483b, neutral #9aa39e.
- Every table uses the framed P&L table style: tinted header band, rounded frame, lifted sticky total row.

## Channels / Platforms table (v14, 14 Dec; Suraj chose "fewer columns")
- Five columns: Channel (logo, name, note) · Ad spend · Sales · ROAS vs breakeven · Cost / order, plus a ⌄ chevron.
  - **Ad spend:** value, with "▼x% · y% of spend" under it. The change chip is neutral grey, because more or less spend is neither good nor bad.
  - **Sales:** value, with a coloured "▲/▼x% vs prev" under it.
  - **ROAS vs breakeven:** the value, a bar and "+x%".
    - Breakeven always sits at the same spot, a dark tick at 40% of the track, so every row reads "how far past breakeven".
    - The bar is ROAS ÷ BE × 40%, capped at 100% with a › marker.
    - Colour: green at +15% or more, amber at 0 to +15%, red below.
    - No breakeven → hatched track and "no breakeven".
  - **Cost / order:** value, with "n orders" under it.
- Clicking a row opens a light detail line showing Clicks · Impressions · CTR · CPC · Breakeven ROAS. On Overall it also has "Open <channel> ›", which goes to that tab. Clicking again closes it.
- A row with ₹0 spend is one muted line: "no ad spend this period · ₹x sales".
- Total row: Ad spend and Sales with vs prev, blended ROAS, cost per order and orders.
- The ⓘ on the ROAS header explains the breakeven line. On D2C it adds that Meta and Google share sales by daily spend, so their ROAS is the same by design.
- The table shows all rows, with no inner scroll.

## Campaigns table (v15, 14 Dec)
- No marketing platform name or icon under the campaign name (Suraj: doesn't look good). The campaign name can run to 2 lines before it is cut off; the full name shows on hover.

## Breakeven source and cache (15 Dec, decision)
- Ads reads exactly the same P&L source as the P&L page: for a pre-computed window the same `pnl-data*.json` snapshot, otherwise the same live `pnl_detail` group. Breakeven is therefore identical on both pages for any range.
- The Overall result is also kept in the browser (per date range + filter) for 6 hours; a repeat visit shows it with no extra request.
- Tab strip is the Sales / P&L strip (pills, Overall in bold); D2C uses the Shopify logo, as on the Sales tab.

