# Logistics — every control and what it does (desktop mockup v6)

Sidebar Logistics → **Performance** (`/logistics/performance_analytics`) and **Cost** (`/logistics/cost_analytics`), shown as visible sub-items. Today they appear only in a hover flyout. The page is built on the approved Sales / P&L / Ads / Product cost frame: same header, pills, framed tables, section headings and theme.

**Scope (same rule as Product cost):**
- Only the **top of each page** is redesigned: header, tabs and filters, and the headline + KPI rows + trend.
- **Every section below keeps today's content, order and behaviour**, restyled only: framed tables, cards, the theme colours, courier marks, readable fonts instead of the monospace digits.
- No number, formula, filter rule or data source changes (`LOGISTICS_DESKTOP_AUDIT.md` §1.4 definitions, `api/logistics.js`, `api/logistics-cost.js`, the static files, the 7-hour / 48-hour file rules).

The mockup uses the real numbers from the 12 Dec audit screenshots (Performance 1–11 Dec 2026 vs 20–30 Nov; Cost Oct 2026). The following are illustrative and get real values in the build:
- the Reverse tab;
- the FTL/PTL and 3PL KPIs;
- daily chart points other than the visible shape.

## v2 changes (Suraj's review, 15 Dec)
- **Same card heights:** switching Forward / Reverse (or any tab) never changes the height of the headline card. Both tabs have 5 Delivery + 5 Speed tiles, the same box and the same chart height.
- **No fake courier marks:** courier names only. Real logos can replace them later, but only real ones.
- **Insights everywhere:** a "What this says" box at the top of each analysis card (2–4 lines, dot colour = good / bad / watch), plus a "What stands out" card under each headline. The build computes these lines from the same data with fixed rules (worst / best row, rows over threshold, share of total). They are not hand-written.
- **Courier-wise breakdown:** height grows with the rows and stops at 520 px, then scrolls inside with a sticky header and total. A few couriers mean a short table.
- **TAT buckets:** designed view. Each row is a 100% bar split into the 4 buckets (dark green fastest → muted red slowest), the fastest-bucket % on the right, and rows breaching 2+ thresholds marked "needs attention". A Bars / Table toggle keeps today's table.
- **Weight:** one card per slab row: shipments bar, share, in-transit days and RTO % as chips (green better / red worse than average), plus insights.
- **RTO ageing and delivery ageing:** the same bucket bars, plus insights.
- **RTO reasons:** "Why shipments go RTO".
  - Left: customer / order / courier-side totals with a split bar, then "What to act on".
  - Right: a ranked list of all 14 reasons with a group tag, bar, count and %. Grouping: customer = OTP cancellation, unavailable, unreachable, rejected, address, payment; order = already cancelled, mismatch; courier = the rest.
- **NDR:** insights plus red cells where worse than the total.
- **Cost: green theme only** (no yellow, orange or purple anywhere). Every partner table has a **Total** row that equals the headline and the tab's own total (B2C ₹2.66 Cr · 2,33,687 · ₹113.62 · ₹32.49; FTL/PTL ₹84.73 L; 3PL ₹59.79 L). Every B2C table (courier, slab, zone, leg, category) has a total.
- **Cost insights:** each Cost section gets a "What this says" box: courier over-weight billing, slab rate, zone, legs, rate drift, category over-billing and like-for-like.
- **FTL/PTL** adds By vehicle type and Top lanes. **3PL** adds By site. These must use fields that exist in today's data. If one doesn't, show the section with a muted "not in the data yet" note rather than inventing it.

## v3 changes (Suraj's review, 15 Dec): calmer, more readable
- **Insights are always dynamic.** Every highlight, "What this says" and callout line is computed from the loaded data by rules in one config file, so it changes with the date range, tab and filters. Nothing is fixed text. With no data, the line hides.
- **Callout lines instead of boxes** inside analysis cards: one quiet line of labelled chips (Slowest / Fastest / Watch / Best), red or green label only. The "What stands out" card under each headline keeps the bullet list.
- **TAT buckets:** one colour per row. A green bar shows the share done in the fastest bucket, followed by its %, the middle buckets as small grey numbers and the slowest bucket. Red only where a value is outside its target band. The Bars / Table toggle stays.
- **Weight:** a compact table instead of long bars. Columns: Shipments, Share (mini bar), Delivered, In-transit, O2D, RTO, NDR, COD share, grouped as Volume / Outcome / Speed / Problems. Red where worse than average. Use only columns the weight-slab data already has; hide any that don't exist.
- **RTO ageing and delivery ageing:** plain tables with a "share of RTO, by days" group header, red only on outliers.
- **RTO reasons:** the reasons list scrolls inside a fixed height (about 6 rows visible), so the card is short. The customer / order / courier totals and "What to act on" sit on the left.
- **NDR:** adds a flow strip on top: Shipments → Hit an NDR → Delivered later / Went RTO / Still open. Grouped headers.
- **Headers never wrap or break oddly.** Labels are short and single-line (EDD miss, Process, S2D, O2D, ₹ / parcel…). The full name is in the hover title. Related columns get a small group header (Volume / Outcome % / Avg days). Headers never ellipsis-cut at 1280+.
- **Alignment (v4):** cards side by side line up. They have the same header height, a callout area of fixed height (2 lines), tables starting at the same top and the same height, and the same row list (RTO delivery ageing lists every courier from RTO ageing, with "—" where there's nothing).
- **One chart colour (v5):** every single-series chart (bars or line) uses the main green #1f5a3d on every tab: B2C, FTL/PTL, 3PL, zone, Performance. Lighter greens appear only as the extra parts of a stacked bar.
- **Reverse:** gets its own "What stands out" card and courier callouts (failed pickups, slowest and best courier), like Forward.

## Performance
| Control | Does |
|---|---|
| Header | "Logistics › Performance analytics", live status (snapshot time), the split **date control** (range + "vs" previous period, same presets as today, MTD default), Refresh. |
| Tabs (pills) | **Forward · Reverse**: today's Courier Direction filter, moved out of the popover because it changes the whole page. "All directions" is not offered as a tab (it stays reachable from Filters → Direction: All). |
| Search | **None.** Today's page has no AWB or order lookup, so v6 has no search box. A shipment lookup would be a new feature with a new query: not part of this revamp. |
| Filters | One popover, wider (300 px) so nothing is below the fold: Courier, Shipment type (Regular / SDD-NDD), Payment (COD / Prepaid), Pickup state, Drop state, Drop city, Category, Sub-category, Weight slab, Clear all. Same behaviour as today: courier and shipment type apply in the browser; geography, category and weight reload. A note says the reload takes 6–20 s. |
| Export | Courier breakdown, TAT buckets, RTO and NDR, raw shipments (CSVs today's code can produce; drop any that don't exist). |

**Headline (replaces the hero + 10 KPI cards):**
- **Big number:** Total shipments, with ▲/▼ vs the previous period. Context line: direction, range, GMV, comparison period.
- **Right box:** Shipment status as one bar: Delivered / In transit + OFD / RTO / Cancelled, with %. It replaces "66.8% Delivered · 3.5% RTO".
- **KPI row "Delivery":** Total attempted, FASR (of att.), RASR (of att.), Multi-att del, Z-RTO. Same formulas and sub-lines ("% of total").
- **KPI row "Speed · days, lower is better":** Avg processing, Avg pickup, Avg in-transit, Avg fulfilment, Avg RTO TAT.
  - A badge is green when the time falls (`invertColor` as today).
  - A change that rounds to 0.0% is grey, not red. This fixes the "0.8d ▲0.0%" red badge.
- **Every tile gets an ⓘ** with its definition. Today there are none.
- **Trend chart** (full width, replaces the two Monthly Trend cards):
  - Default: bars = shipments, lines = Delivered % and RTO % (RTO dashed red).
  - Clicking any Speed tile switches to bars = shipments with the 4 TAT lines (processing / pickup / in-transit / fulfilment, today's colours).
  - Daily / Weekly / Monthly dropdown (one, shared). The section is called what it shows, not "Monthly Trend".

**Sections below (today's content, restyled):**
- Each section heading is the theme's heading with a ▾ caret, and clicking it collapses the section, as today.
- **Courier performance:** Courier-wise breakdown, same 14 or 16 columns and the same rules.
  - The header toggles are grouped and labelled: [Tier I · II · III] [COD · Prepaid] **View** [Courier · Zone · Facility · Month].
  - The drill rule is said in the footer: pick one view, add a second to drill.
  - Courier marks are coloured squares until real logos load. RTO % is red above the blended RTO %.
- **TAT bucket analysis:** the 4 tables in a 2 × 2 grid, same buckets.
  - Cells over the threshold are bold red, as today. The thresholds show in the section note and in header tooltips.
  - Equal-height cards.
- **Weight based analysis:** Shipment allocation by weight (Qty / Value) and Delivery performance by weight slab (bars + in-transit TAT + RTO %).
- **Geographic:** three bar lists: drop city, pickup city, drop state.
- **RTO analysis:**
  - RTO ageing, with "from: Order / Shipment / Pickup date".
  - RTO delivery ageing.
  - RTO reasons, as a two-column ranked list (bar, %, count) instead of the rotated-label bar chart.
- **NDR analysis:** courier-wise breakdown, All / COD / Prepaid. → RTO % is red above 15%.
- **Status line:** snapshot time and source, previous period, colour rule.

## Cost
| Control | Does |
|---|---|
| Header | "Logistics › Cost analytics", "Invoices to <date> · calculated <time>", and the **month control** (the same split style as the date control: month or range, then "vs <previous>"). It replaces today's separate month picker; the 3M / 6M / 12M / All chart toggles stay. |
| Tabs (pills) | **Overview · B2C · FTL/PTL · 3PL** (today's scope buttons; a tab is hidden if the user lacks its key, as today). |
| Right of the tabs | Overview: **₹ CN received** (opens CN Received, as today), Export. B2C: active-filter chip ("1 filter"), **Allocation ›** (opens Courier Allocation), Export. |

**Overview:**
- **Headline:** Total logistics cost (big number, ▲/▼ vs the previous month; green when cost falls), context line (% of shipment value, parcels, freight trips, partners, previous month).
- **Right box:** the month's spend split into B2C courier / FTL-PTL freight / 3PL warehousing.
- **KPI row:** B2C courier cost, FTL/PTL freight, 3PL warehousing (click any of the three to chart spend by type), B2C shipment value, Logistics % of value.
- **Chart:** spend by type, stacked per month.
- **Below:** B2C courier partners, FTL/PTL transport partners and 3PL warehousing partners. Each is one framed table instead of a wall of partner cards: share bar, cost, shipments / trips / sites, ₹ per shipment / trip / month, ₹ per kg or unit, % of value. Same numbers as today's cards. Clicking a partner opens it on its tab.

**B2C:**
- **Headline:** B2C courier cost, with the context line (% of GMV, invoices, kg billed, return legs).
- **Right box:** spend by leg (Forward / Reverse / RTO).
- **KPI row:** Cost per shipment, Cost per kg (each switches the chart), Shipment value, Surcharge % of freight, Wasted freight.
- **Below, today's sections in order, restyled:**
  - Monthly trend table (1M / 3M / 6M / All).
  - By courier partner (over-weight red above 30%; Allocation ›).
  - Weight slab detail (search; show all slabs).
  - Where the money goes: cost by zone (bar + table, click to filter) and cost by leg (split bar + table, click to filter).
  - Rate card exposure: slab table + effective rate drift table.
  - Cost by product: category → sub-category, expandable, with search.
  - Like-for-like courier cost: Zone / Weight / Leg pickers + table, with the cost-only caveat.

**FTL/PTL and 3PL:** the same headline pattern (cost, right-box split, KPI row, chart), then their partner table. Today's remaining sections follow in the same restyled cards.

**Courier Allocation and CN Received:** today's pages unchanged, placed in the new frame (header + back link to Cost). They need Supabase, so check them with real data during the build.

## States
- **Loading:** skeleton of the same layout.
- **Live re-fetch** (geo / category / weight filters on Performance): keep today's data on screen with a "Reloading…" chip until the new data arrives.
- **Error:** a card saying what failed, with Try again. The saved copy (`logistics_stale_v3`) shows with "showing the last saved data from <time>", as today.

## Theme
- **Couriers:** a small square mark per courier (real logo when available).
- **Cost parts:** B2C #1f5a3d, FTL/PTL #5e9a78, 3PL #c9a86a; legs Forward #1f5a3d, Reverse #5e9a78, RTO #c9826f.
- **Status:** good #2f7a55, warn #b8862b, bad #b5483b.
- **Class prefixes:** the mockup classes are `xg-` (plus the shared `xc-` / `xl-`). Use a page-scoped prefix in the build.

## Decisions I made (confirm or change)
1. **Forward / Reverse become tabs.** Direction is the main split of the page, so it shouldn't sit inside Filters. "All" stays in Filters.
2. **One trend chart** that switches by tile, instead of the two Monthly Trend cards. It also fixes the "Monthly" title on a daily chart.
3. **Partner cards become partner tables** on Cost Overview, with the same numbers. That's easier to compare across 17 partners.
4. **RTO reasons become a ranked list** instead of the rotated-label bar chart.
5. **Performance and Cost show as sub-items under Logistics in the sidebar**, not only in the hover flyout.
