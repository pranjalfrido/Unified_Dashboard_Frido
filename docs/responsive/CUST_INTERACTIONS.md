# Customer — every control and what it does (desktop mockup v2, 16 Dec 2026)

Pages: **Customer Intelligence** (`/customer`, 6 sub-tabs) and **Customer Support** (`/customer-support`). The frame is the approved Sales / P&L / Logistics one: same header, pills, cards, framed tables and theme. Desktop only (≥ 1024 px). The phone view (`CustomerMobileView.jsx`, `CustomerSupportMobile.jsx`) does not change.

**Scope rule (same as Product cost and Logistics):**
- The **top of every tab** is redesigned: header, tabs, headline, KPI rows, trend chart, "What stands out".
- **Every section below keeps today's content and behaviour**, restyled and re-laid-out as in the mockup.
- No number, formula, query, cache or data source changes. Definitions in `CUSTOMER_DESKTOP_AUDIT.md` §8 and §7.3 stay exactly as they are.
- No new API calls or queries. Every new element (split boxes, sparklines, insights, "Over 8d", exports) is computed in the browser from the response the page already loads.

Mockup numbers: Intelligence from the 1–14 Dec 2026 capture; Support from Fri 11 Dec 2026. Volume drivers and pending ageing come from the 14 Dec capture. Daily chart bars are read off today's charts (approximate). The build uses live values everywhere.

## Header (both pages)
| Control | Does |
|---|---|
| Title | "Customer", with an **Intelligence \| Support** switch next to it. It goes to `/customer` or `/customer-support`, the same routes as today. Each side shows only if the user has its key (`customer`, `customer:support`), as today. The sidebar keeps both as sub-items. |
| Status | Intelligence: "Orders to <date> · <time>". Support: "Rebuilt daily 11:00 IST". |
| Date control | Intelligence: the split range control ("1 – 14 Dec" vs "17 – 30 Nov"), same presets and same global range as today. Support: its own range, as today (default yesterday), shown "Fri 11 Dec vs Fri 4 Dec". The two ranges stay separate, as today. |
| Refresh / Export | As today. Intelligence gets an Export menu (see below). Support keeps its CSV menu. |

## Intelligence

**Sub-tabs (pills):** Overview · Acquisition · Retention · Purchase behaviour · Segments & RFM · Spend & discounts. They are the same six tabs (renamed only: "Acquisition & Trends" → "Acquisition", "Retention Cohort" → "Retention", "Spend & Discounts" → "Spend & discounts"). One fetch serves all tabs, so switching stays instant. The sub-tab stays React state, as today; no new routing.

**Export (new, client-side only):** cohort heatmap, RFM segments, cross-sell pairs, repurchase due, daily KPIs. Each is a CSV built from the loaded response. Drop any whose data isn't in the response.

**Every tab top:**
- **Headline card:**
  - big number with ▲/▼ vs the previous period, and a context line;
  - a small sparkline under the number (time-series tabs only);
  - a right-hand split box;
  - KPI tiles in labelled rows, each with ⓘ (definitions from the audit).
- **Trend chart (time-series tabs only):** clicking a tile switches what it charts. It has one Daily / Weekly / Monthly switch with today's auto-pick rule (≤ 31 days daily, ≤ 120 weekly, else monthly).
- **"What stands out" card:** 2–5 insight cards in two columns. Each has a coloured edge for its tone: good green, bad red, watch muted red. All are computed by rules (see Insights).

| Tab | Headline | Split box | KPI rows | Chart / below |
|---|---|---|---|---|
| Overview | Gross sales (orders · AOV) | Customers: new / returning | *Sales and acquisition*: Customers, Ad spend, ROAS, CAC · *Value*: Net revenue, Repeat revenue, LTV (12-month revenue), LTV:CAC | Chart: gross sales bars + ad spend line; tiles switch it to new/returning, ad spend, CAC + ROAS. Below: watchlist (6 rules, clickable, "Open ›"), the two ledgers side by side (Ad spend and acquisition / Revenue and lifetime value), each with a one-line note. |
| Acquisition | New customers | new / returning share | CAC, ROAS, Acquisition rate, LTV:CAC, Payback | Chart: new customers + gross sales; CAC/ROAS tiles switch to CAC + ROAS. Below, in aligned pairs: New vs returning · Day of week; Spend and sales · CAC efficiency (CAC line, dashed average line, costly / efficient callout). |
| Retention | Avg M1 retention | Latest complete cohort: customers, M1, 12-cohort average | Avg M6, Inactive 90+, Avg orders / customer, "Drops below 2%" (first month under 2%) | No time chart. Blended retention curve (full width) · Cohort quality and Cohort size vs retention (pair) · Cohort heatmap at full height, no inner scroll, months 6 / 12 / 24 / 36 (fixes today's "14"). |
| Purchase behaviour | Repeat purchase rate (lifetime) | Orders: single / multi-category | Avg orders / customer, Days between orders, Multi-category customers, Categories / order | Cross-sell affinity grid with full category names (rotated headers), diagonal greyed, "Best bundle candidates" panel. Lift / Rate % / Count + Category / Sub-category toggles as today. **Count** view replaces the clipped "Top category pairs" table. **Repurchase cycle and due**: one full-width table (median cycle bar, due window, due-now bar, % of buyers, total). Then 3 small charts (days to 2nd purchase, orders per customer, AOV by order number) and 2 summary cards (basket composition, cross-category customers). |
| Segments & RFM | Customers analysed | Customers by action: win-back / review / grow | Revenue at risk, Healthy base revenue, Revenue last 12 months, Win-back customers | RFM segments list (bar, customers, revenue, share, action chip) and RFM grid (larger cells: name, action, customers, ₹, share) side by side. Purchase frequency, Monetary, Inactivity (90+ highlighted). |
| Spend & discounts | Discounted order share | Orders: discounted / full price | Ad spend, ROAS, CAC, Avg discount / order, Payback | Chart: ad spend + gross sales. Discount distribution (bars + one line; AOV / Disc % / Rev % / Repeat) · Discounted vs full price (split + one table with total). Discount by category (bars, 4 metric toggles). |

## Support

**Section bar (pills, sticky):** Overview · Volume · Speed & SLA · Calls · Demand · Pending · Detailed KPIs, plus the **Daily / Weekly / Monthly** switch (today's grain pill, moved here) and Export. The pills scroll to today's anchors.

- **Headline card:**
  - **Big number:** Interactions, with a sparkline (last 7 periods).
  - **Context line:** "Fri 11 Dec vs Fri 4 Dec (3,007) · parent + blank tickets, spam included".
  - **Split box:** channel mix.
  - **KPI rows:**
    - *Load*: Unique customers, Interactions / order, Interactions / unit, Tasks / order, Tasks / unit.
    - *Resolution and speed*: FCR, MCR, Escalation rate, Chat agent FRT, Calls answered (unique).
  - **Calls answered (overall):** stays in the Calls section.
  - **Chart:** interactions by channel (stacked); tiles switch it to orders + ITO, and to chat agent FRT.
  - **Colours:** green or red follows whether up is good for that metric (ITO up = red, FRT down = green, MCR down = green). Rates change in points, volumes in %, as today.
- **What stands out** (rules), then the **Support watchlist** (4 tiles, "Go to section ›").
- **Volume:** Top volume drivers (bars, count, ▲/▼ coloured, "per 100 orders" sub-line with the Logistics / Return analysis links) · Channel mix (bars with count and share, the 2,720 vs 2,755 note, the interactions-by-channel chart).
- **Speed and SLA:** Agent first response (channel toggle, area line, target callout) · SLA attainment (bar = period, tick = previous, change in pts).
- **Calls:** Inbound call funnel (bars, unique missed in red, answer rate / AHT / ACW tiles) · Answered vs missed by hour.
- **Demand:** Contact heatmap (rounded cells) · Orders vs interactions. Agent leaderboard with a **Chat / email / social | Voice** toggle: voice rows show interactions only, so the FRT/ART columns aren't full of "n/a".
- **Pending tickets · ageing:**
  - Parent and Child tables, today's rows and buckets.
  - A new **Over 8d** column (sum of the 9–10, 11–15 and 15+ buckets); red when over 15% of the row.
  - Cells tinted by size.
  - Top groups first, with "Show all".
- **Detailed KPIs:** today's sections and tables. The period switch (Last 7 days / 4 weeks / 3 months) and % / Count sit on this card. Tables grow to fit, with no 300 px inner scroll.
- **Status line:** sources, rebuild time, compare rule, and "not yet: CSAT, plans".

## Insights (all computed; none hand-written)
One config file (e.g. `src/customer/customerInsightRules.js`), same pattern as `perfInsightRules.js` / `costInsightRules.js` with `makeDedupe()`. Each rule has an id, tone, threshold and a template filled from the response. A line hides when its data is missing or too small. Examples from the mockup:
- **Overview:**
  - gross sales change, plus a step change in daily sales (last 7 days' average vs the first 7 when they differ by more than 25%);
  - spend falling faster than sales (ROAS ▲ / CAC ▼);
  - channel concentration (one channel > 90% of spend);
  - LTV:CAC on revenue vs on margin.
- **Acquisition:** CAC step change between halves of the range (> 20%); Payback; best weekday (> 10% above average).
- **Retention:** first month under 2%; latest complete cohort M1 vs the 12-cohort average; cohort size growth vs M1 spread; Inactive 90+.
- **Purchase behaviour:** one-time share; top 3 lift pairs (≥ 1,000 customers); top due-now categories; AOV growth 1st → 6th+.
- **Segments:** win-back share and ₹; Cannot lose them; Champions + Loyal share; Recent users.
- **Spend & discounts:** discounted share and average discount; discounted vs full price AOV and repeat; most-discounted categories; highest-AOV discount band.
- **Support:**
  - contacts per order vs the change in contacts and in orders: when ITO rises but interactions fall, say the rise comes from fewer orders;
  - FRT vs target and SLA drops over 10 pts. Chat wording: "Chat agent first reply takes <X> against a <target> target; only <Y>% of chats are answered within 40 s." The chat target is the config value (15 min, `metricTargets.js`, the single source) and the tile sub-line reads "target 15 min". 40 s is only the SLA attainment threshold;
  - pending over 8 days and its top group;
  - calls answered and FCR when they improve.

**Data guards:**
- **Incomplete day:** the end date is today, or the day has orders but ₹0 ad spend because it hasn't loaded. That day is faded in charts, left out of sparklines and insight maths, and named in one watch line.
- **Incomplete cohort:** the cohort of the end date's previous month (Nov while in Dec) has under a full M1 month. It is faded in charts, left out of the cohort-quality line, and never called "latest". The "latest complete cohort" is the month before it.
- **Support before 11:00 IST:** yesterday is partial. Keep today's grey strip and grey deltas; insights say "partial".
- **No ratio insight on a base under 100** (customers, orders or tickets).

## Fixes that come with the redesign
- **Top category pairs:** no longer clipped; it becomes the cross-sell Count view.
- **Months selector:** offers only 6 / 12 / 24 / 36. Today it shows "14", which isn't one of its own options.
- **RFM rules ⓘ:** corrected to match the code. About To Sleep is R = 3, Others is M ≥ 5000, everything else is Hibernating; list all segments that exist.
- **Label renames only:** "Total lifetime revenue" → **"Revenue, last 12 months"** (the value is the 12-month RFM window). Sub-tab names as above.
- **Axes:** ₹ in L / Cr, dates as "1 Dec" (no ISO dates).
- **Watchlist tiles look clickable;** rules sit in a "Rules ▾" popover.
- **Agent leaderboard:** no columns of "n/a (voice)".
- **Support Detailed KPIs:** the grain switch sits next to its tables.

## Decisions (proposed in the plan, approved with the mockup on 16 Dec)
1. **Repeat numbers:** the three keep separate labels and none becomes the headline. Repeat purchase rate (lifetime) leads Purchase behaviour; Repeat revenue % sits on Overview; the period returning share is the Overview split box.
2. **Support Interactions** keep today's definition (Parent + blank, spam included). The ⓘ says it differs from the WBR "Tickets created".
3. **Segment migration card** stays switched off; the unrendered Overview insight banner is replaced by "What stands out".
4. **Intelligence and Support date ranges** stay separate.
5. **Chat FRT target (16 Dec, Suraj):** keep 15 min from the config. 40 s is the SLA threshold only, never a target.
6. **Support TTR table (16 Dec, Suraj):** keep every period. A measure switch on the card (Created · Resolved · Pending · Avg TTR) shows resolver groups as rows and all periods plus "vs prev" as columns for the chosen measure, so it fits at 1280 with no sideways scroll. Numbers are unchanged and the Export still writes the full table.

## Theme
- **Colours:** green only — main #1f5a3d, then #2f7a55 · #5e9a78 · #a8c9b3 · #c4dccd; bad #b5483b, watch / second series #c9826f. No yellow, orange, blue or purple. A single-series chart uses one green.
- **Bars and charts:**
  - bars have rounded tops;
  - line charts may have a soft area fill;
  - charts of 8 bars or fewer show values on the bars.
- **Cards:**
  - Cards side by side line up: same header height, one callout line, legend, chart pinned to the bottom.
  - Lists fill the card.
  - No scroll inside a card except the full-screen views that exist today.
- **Single-line headers:** short labels, full names in the title attribute.
- **Class prefix:** the mockup uses `xu-` (plus the shared `xg-` / `xc-` / `xl-`). Use a page-scoped prefix in the build.

## NavAI
- **Label-only renames:** add them to the metric sheet on the branch (no redeploy): "Revenue, last 12 months", the sub-tab names, FCR / MCR wording.
- **Values:** no metric value changes, so the NavAI logic doesn't change.
