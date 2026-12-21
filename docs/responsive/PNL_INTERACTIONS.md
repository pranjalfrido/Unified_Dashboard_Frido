# P&L · Channel-wise — every control and what it does (mockup v1)

Built on the approved Sales design (`DESKTOP_DESIGN_SYSTEM.md` §1c, §1d, §3). Data = today's `/api/bq` payload (`fast` + `pnl_detail`), `/api/cogs-monthly`, `/snd-rates.json`. **No new queries. No calculation changes.** Every number must equal today's P&L page (audit §A5).

Mockup covers **all 13 channel tabs** and **4 planning tools**. Every channel tab uses the D2C template; only sections with no data source are dropped (never shown as zero).

## Page frame (all tabs)
| Control | Does |
|---|---|
| Header | "P&L", "● Live · updated …", split date control, Refresh, Alerts (same as Sales) |
| Channel pills | 13 pills, logo + name, no numbers. Pill the user can't open: shown at 35% opacity, not clickable (today's rule) |
| Filters | Category, sub-category, launch age (same as Sales). Region/tier/state/city are not offered (costs aren't split by location) |
| Export | Per-tab menu: product P&L CSV (today's columns), watchlist products CSV, full export |
| Sub-view row | D2C: Overall / MyFrido / Mobility. Amazon: Overall / Seller Central / Vendor Central. Offline: Overall / B2B / Stockist / MT GT / Misc. Tabs without sub-views: no pill (the old static pill is removed). Right side: **Planning tools** buttons (D2C: Price simulator, Breakeven ROAS; Offline: B2B costing, PO approval) |

## Channel tab (D2C template), top to bottom
1. **Headline card**
   - Big gross incl. GST with ▲/▼, line: units · ASP · previous gross.
   - **Room for ads box**: ROAS vs breakeven ROAS (gross ex GST ÷ CM1) on a bar, headroom % = ROAS ÷ breakeven − 1, and "Ads use x% of CM1". Tabs without ad spend: box shows CM1 vs the CM1 bar instead.
   - KPI row with separators: Net revenue, Gross margin %, CM1 %, Ad spend, ROAS, **CM2** (₹, % of net, change). Tabs without marketing: Net, GM %, S&D %, CM1 %, Returns %. Each shows change and a sub-line.
   - Chart: gross (default) and net per day, current solid, previous dashed, best/lowest day. Only Gross and Net are clickable: margin % have no daily series on most tabs (`dailyPnL` exists only on Amazon; on Amazon the % lines are offered too).
2. **Where each rupee goes** (replaces Contribution waterfall): bridge Gross → Returns → GST → Net → COGS → GM → S&D → CM1 → Ad spend → CM2. Each step: ₹, % (of gross for returns/net, of net after that), change vs previous (inverted colours for cost lines). Toggle ₹ / % of net. Steps with no source are dropped, never drawn as zero. Numbers = the KPI numbers (`kpiSummary`), so card and bridge can't disagree.
3. **Where is margin leaking?** (section heading)
   - **Margin watchlist** as a table: rule, bar, products, impact bar, ₹ at stake, revenue, "Show in table ›". Header: "N products need action (2+ rules or a loss) · M checked", **Rules for <channel> ▾** popover (bars + materiality note). Click a rule = filters the Product P&L table to those products (chip "Loss after ads · 37 ×"). Same engine (`useMarginRules`, `PNL_RULE_BARS`, `PNL_MATERIALITY`). Hidden on In-progress tabs.
   - **Margin matrix** (revenue sqrt scale × CM1 %, CM1 bar line, median line, quadrants Grow / Stars / Review / Fix first; click a dot = scroll to and highlight the product row) next to **Biggest fixes** (every product below the CM1 bar, scrolling inside the card, largest ₹ shortfall first; tag = the cost line dragging CM1 most; **Simulate ›** opens the Price simulator on that product on D2C, B2B costing on Offline; no button elsewhere). Same height.
4. **Product P&L** (was Financial View). **Quick-filter pills** under the title, each with its product count: All · Loss after ads · CM2 below 15% · CM1 below 30% · Returns > 25% · COGS > 50% · COGS estimated · "vs last period ▾" (ASP down > 10%, Returns up > 3 pts). Same rules, bars and materiality as the watchlist (`useMarginRules`, `PNL_RULE_BARS`); one pill at a time; All clears it. The subtitle becomes "37 products · Loss after ads" and the Total row sums only the visible products (as today's FV total). Clicking a watchlist rule selects the matching pill and scrolls to the table. One table (no separate "All columns" view): Category: All ▾ filter, search (product or SKU), Columns ▾ (adds Units, ASP, Ex GST; hide any column; saved per tab), Export CSV. Row click = expand SKUs (as today). Sticky header and total row, scroll inside the card (max 480 px).
   - Product-wise, sorted by gross (decision 14 Dec: no category grouping). Columns: Category · Product (with a slim **"where each ₹100 of net goes" strip** under the name: COGS · S&D · Ads · CM2 left over; a loss runs past the 100 mark, hatched red; units · ASP on hover) · Gross ▼ · Net · Returns (% of gross) · COGS · GM · S&D · CM1 · Ads · ROAS (breakeven under it) · CM2 · Flags (1 chip + "+n"). All % except Returns are % of net. Fixed column widths.
   - Only cells that break a rule are coloured (amber = rule broken, red = loss).
   - **COGS estimate marker**: "~" before COGS % (e.g. ~59.0%, tooltip "COGS estimated from ASP") where a product's COGS is the ASP fallback; page banner + `est.` on KPI cards when `/api/cogs-monthly` fails (decision 14 Dec).
   - **Fixes the audit defect**: Breakeven and Flags must show on first load; column order must not be fixed at mount (`useReorderableColumns`).
5. **Data status strip**: Sales & P&L updated …; COGS source (cost sheet months, or "estimated" when it failed); estimate days.

## Overall tab (channel comparison) — decision 14 Dec
- Note strip "Partial": margins exist only where the channel has cost data (GM 11, CM1 8, CM2 7 channels). Totals are over those channels, never filled in.
- Headline: gross all channels; CM2 box over the CM2 channels with the list of channels not in it; KPI row Net, GM %, CM1 ₹, Ad spend, CM2 ₹ each with "n channels"; gross/net chart.
- **Channels table**: Channel (logo, note why a cost is missing), Gross, Net, Net % of gross, GM %, CM1 %, CM1 ₹, Ad spend, ROAS, CM2 ₹, CM2 %; "—" with hover reason; "Not in the page total" row and All-channels total. **Gross and net must equal the Sales Channels table.** Row click opens the channel's P&L.
- **Where the profit comes from**: CM1 ₹ by channel with share; **Margin vs size**: CM1 % vs net (sqrt), average line.
- Margin % per channel = that channel tab's own `kpiSummary` (no new calculation).

## Planning tools (D2C; Offline gets B2B costing + PO approval in v2)
- Opened from the sub-view row. Tool row: "← D2C P&L", tabs to switch tools (fixes Offline's "can't switch tool" problem), note "nothing here is saved to the P&L".
- **Price simulator**: product / variant picker + baseline strip (9 numbers); Levers (listing price, discount, volume change, target ROAS, return rate) + Reset; Breakeven discount box; Planned CM2 headline with Loss tag; now vs planned ladder (Gross, Net, GM, CM1, CM2); GM % / S&D % / CM1 % / CM2 % now → planned. Same maths as `PriceSimulator.jsx`.
- **Breakeven ROAS**: inputs (or "Check a launched product ▾"), per-unit P&L (selling price, net, COGS, GM, S&D, CM1), Breakeven ROAS headline + CM2 at target ROAS, saved scenarios with Remove. Same maths and store as today.

## Every channel tab: what differs (same template, same order, same table and pills)
| Tab | Sub-views | Chain ends at | Headline box | Notes / differences |
|---|---|---|---|---|
| D2C | Overall / MyFrido / Mobility | CM2 | Room for ads | Tools: Price simulator, Breakeven ROAS; Simulate on Biggest fixes |
| Amazon | Overall (SC + VC) / Seller Central / Vendor Central | CM2 (Overall), CM1 (SC, VC) | Room for ads | Note: ad spend isn't split by account. Bars: marketplace, returns 20% |
| Flipkart | — | CM2 | Room for ads | Estimate banner (last N days, margins on actual net). Bars: marketplace, COGS 55% |
| Blinkit, Instamart, Zepto | — | CM2 | Room for ads | Note: returns not captured (net = gross ex GST); no Returns column, KPI or pill. Bars: quick commerce |
| EBO | — | CM2 (allocated marketing 1.5%, no ROAS) | CM1 vs bar | Mktg column instead of Ads/ROAS; **Store-wise P&L** card (Store, Gross, Net, GM, CM1, CM2, Rent, Utilities, EBITDA partial ₹ and %; "Unmapped / other" row; missing fixed costs listed in the footer, not shown as zero) |
| Offline | Overall / B2B / Stockist / MT GT / Misc | CM1 | CM1 vs bar | Credit notes instead of returns (KPI, bridge step, CN column, pill). Tools: B2B costing, PO approval (switchable); "Cost it" on Biggest fixes. Bars: store, COGS 60% |
| Myntra, CRED, Firstcry | — | Gross margin | Gross margin vs bar | No S&D or ad source: KPIs Net, GM, Returns, COGS; no matrix / fixes (note says why); pills include "GM below x%" |
| International | — | Net | — | In progress card: gross, net, "COGS onward: not available" |
| Overall | — | CM2 over the channels that have it | Room for ads (ad channels) | Channel comparison (decision 14 Dec) |

Rule bars per tab: `PNL_RULE_BARS` (D2C cm1 30 / cogs 50 / ret 25 / cm2 15; marketplace cm1 20 / cogs 45 / gm 40 / ret 15 / cm2 10; quick commerce cm1 18 / cogs 45 / gm 35 / ret 5 / cm2 8; small cm1 20 / cogs 45 / gm 40 / ret 10 / cm2 10; store cm1 30 / cogs 50 / gm 40 / ret 10; overrides Flipkart COGS 55, Amazon returns 20, Offline COGS 60). Pill labels show each tab's own bar.

## Offline tools
- **B2B costing**: Solve price / Solve profit; assumptions (product, COGS/unit, volumetric weight, MRP, GST, EBITDA target, buyer's price, qty); cost lines each toggled ₹/unit or % of price; result per unit and % of price, EBITDA at buyer's price with Meets target tag, "Prices to know" (price for target EBITDA, break-even price). Same maths as `B2BCostingCalculator.jsx`.
- **PO approval**: party, lines (product, qty, price, COGS, weight slab, value), freight / truck / software / incentive / asset / minimum profit, bulk upload; verdict Approve / Reject vs minimum profit with the breakdown. Same maths as `POApprovalChecker.jsx`.
- Tool tabs switch between the two (fixes today's "can't switch tool on Offline").

## Open questions (before build)
1. **Returns on Overall P&L = 6.0% vs Sales Expected return % 17.7%** for the same range (audit screenshot). D2C agrees (20.8%). Which definition does the P&L Returns use per channel (COD cancellations excluded on D2C, `PP:2053`)? It needs its own name if it differs from Sales.
2. EBO store-wise P&L (20 columns) and Offline tools: in v2.
3. Mockup numbers: D2C is from the audit (COGS estimated, because the cost sheet couldn't load locally); other channels' margins are illustrative.
