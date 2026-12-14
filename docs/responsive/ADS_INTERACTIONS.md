# Ads — every control and what it does (mockup v1: Overall + D2C)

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
2. **Is the spend working?** First a visual row: **ROAS vs breakeven** (one bar per channel/platform, black tick = P&L breakeven, colour green 15%+ headroom / amber close / red below / grey no breakeven, "x% headroom" label; scale capped at 14x with › for longer bars) and **Share of spend vs share of sales** (paired bars per channel). Then one **Channels** table (Overall) / **Platforms** table (D2C: Meta, Google, Additional; Amazon: SP, SB, SD): Spend ▼, vs prev, Share of spend, Revenue, ROAS + BE (red below breakeven, amber within 15%), Orders, Cost/order, Clicks, CTR, CPC. Replaces Platform Overview (no more clipped rows) and the Spend-share card. Row click opens the channel tab.
3. **Ads watchlist** (table form, as P&L): rule, bar, count, impact, detail, "Show products › / Show campaigns ›" (selects the matching pill and scrolls). Same `computeAdsRules` + `ADS_RULES`. Rules popover without developer text. CPC rule shows the real direction.
4. **What is the spend buying?**
   - **Campaigns (new)**: from `ads.campaigns` (already in the API/cache, top 100). Pills: All · Spending at a loss · Spend, no sales · ROAS down ≥ 20% · Not linked to a product. Platform ▾, search, Columns ▾ (Impressions, CPM off by default). Columns: Campaign (platform dot), Linked product (from the campaign master mapping; "Not linked to a product" for all-products campaigns), Spend ▼, vs prev, Clicks, CTR, CPC, **Product ROAS** (the linked product's total-sales ROAS + BE; campaign-level sales are not reported by every platform, so no campaign ROAS), Flags. Sticky total.
   - **Products** (Products / Categories toggle): note line "₹x (y%) of spend isn't linked to a product" (replaces the separate banner), pills All · Spending at a loss · Spend, no sales · ROAS down ≥ 20%, columns Category, Product (spend-share strip), Spend ▼, Share, vs prev, Revenue, ROAS + BE, ROAS vs prev, Flags. Total includes the unlinked spend and the D3 rows (CRED, Flipkart/Myntra estimate) as today.
5. **Over time**: **Daily spend by channel/platform** (stacked bars, one distinct colour per channel, legend with totals, toggle **₹ stacked / Share %** so small channels are visible, late-report days marked) — the shade-only heat table is dropped. **Last 6 months** (Spend / Revenue / ROAS, fixed 6 months, ▲/▼ vs previous month, small Jul–Nov bars per row), fits at 1024.
6. **Data status**: ads file freshness, breakeven from P&L, late reports.

## Per tab
- **Overall**: Channels table; Orders = ad channels only (EBO/offline left out — **needs your OK**, changes Overall orders and cost/order vs today).
- **D2C**: Platforms table (Meta, Google, Additional spend); CAC KPI; campaigns Meta/Google.
- **Amazon** (v2): Platforms = SP / SB / SD (today's Spend Type Split), orders scope SC (said in ⓘ).
- **Flipkart, Myntra** (v2): late-report banner and pending days.
- **Blinkit, Zepto, Instamart** (v2): note on ad-report lag.
- **CRED** (v2): same layout; spend is one monthly manual figure allocated by revenue share, so watchlist, campaigns and daily bars are replaced by one note; ROAS colours use the standard rule.

## Open points
1. Overall Orders / Cost per order: ad channels only (recommended) vs today's all-channel count.
2. Campaigns: confirm `ads.campaigns` carries a campaign → product link (campaign master) and previous-period spend; if not, those columns show "—".
