# Inventory — every control and what it does (desktop mockup v4, 16 Dec 2026)

Sub-tabs on the page: **Health · Sales & allocation · Inward · Out-of-stock loss**. Desktop only (≥ 1024 px). The phone and tablet views (`invMobile`, `InvTabletBar`, the mobile Inventory pages) do not change.

**Scope rule (same as Customer, Logistics and Product cost):**
- The **top of every sub-tab** is redesigned: tab bar, controls, headline, KPI rows, chart, "What stands out".
- **Every section below keeps today's content and behaviour**, restyled and laid out as in the mockup.
- No number, formula, query, cache or data source changes. Every definition in `INVENTORY_DESKTOP_AUDIT.md` §1 stays exactly as it is: DOI bands, status rules, dead / slow rules, avg sale, allocation, facility rules, OOS loss and "OOS since", COGS, inward.
- No new API calls. New elements (status mix, ready-to-ship cover, allocation bands, insights, the minimum-units floor) are computed in the browser from data the page already loads.

**Mockup numbers:**
- **Health:** the 12 Dec snapshot.
- **Sales & allocation:** 5–11 Dec.
- **Inward:** 1–15 Dec.
- **OOS:** to 12 Dec.

**Illustrative in the mockup** (each page footer says so):
- the Sales change badges (compare is unreachable on today's desktop page);
- the Inward daily chart points and the SKU stock / DOI columns (stock didn't load in the capture);
- the "Loss until restock" value.

## Frame
| Control | Does |
|---|---|
| Header | "Inventory" and one status line: "Stock snapshot <asOf> · sales to <latest sale date>". This replaces the two different snapshot times today (asOf is the one shown; `lastSnapshotUpdated` moves into the Health ⓘ). There's no date picker in the header, because each sub-tab has its own control in the tab bar. |
| Tab bar | **Health · Sales & allocation · Inward · Out-of-stock loss**, visible pills. They replace the icon-only switcher inside the Filters popover. **OOS becomes a sub-tab:** the same component and data, chosen by a pill; Health → "OOS loss" still opens it. It stays page state as today; no new route is needed. |
| Sidebar | Inventory sub-items: Health, Sales & allocation, Inward, Out-of-stock loss. |
| Right of the tabs | **Health:** Avg sale 7d / 15d / 30d (today's window, now visible), Filters, Export. **Sales:** date range ("5 – 11 Dec vs 28 Nov – 4 Dec"), Filters, Export. **Inward:** date range, Filters, Export. **OOS:** "OOS days to <date>", Filters (category, sub-category, days bucket, search), Export. |

## Health
- **Headline:** Total inventory with its context line (SKUs, warehouses, Regular + Live facilities, snapshot). The split box is **stock by form**: RTD / Raw / Blocked raw.
- **KPI row "Demand and cover":**
  - Avg sale (B2C), Total avg sale, Days of inventory (with its band), Blocked raw;
  - **Ready-to-ship cover** = RTD ÷ total avg sale (new, browser-side). It makes the "mostly raw" problem visible: 15 days vs 69.
- **Stock health:** one bar of the 4,620 SKUs by status (`statusBreakdown` from the Health feed), plus clickable status chips that set the Status filter.
- **What stands out:** see Insights.
- **Warehouse health:** the 7 locations in one row of equal cards: status, units, DOI (red over 90 days), RTD / Raw bar, avg sale, and allocation % with a 90–110% band marker. A callout line names the over-shipping, under-served and most-cover locations. The cards now follow **both** the Location and the Status filter; today they ignore Status.
- **Inventory detail:**
  - Quick status chips (All · Out of stock · Critical · Low · Excess · Dead), RTD level, search, a visible **Columns ▾** menu (show / hide / reset; drag-to-reorder still works), Export.
  - **Units | Value** switch. Value shows today's Cost detail columns (COGS / unit, total value, Mapped / Sub-cat avg / Missing chip), gated by `inventory:cost`. The separate Cost detail block at the bottom goes away; its numbers and gating are unchanged.
  - Same 11 columns. Rows are virtualised; the header and total stay sticky; no 58vh inner box. Row click expands per-location rows, as today.
  - Website "Live" turns red when the warehouse is Critical or out of stock, as today.
- **Stock and sale by location:** today's pivot.
  - Headers are grouped by location (Stock / Sale), and stock is in L / K, with exact numbers in the hover.
  - It's labelled **"Company-wide · filters don't apply"**, the decision for today's behaviour.
- **Slow and dead stock:**
  - One card with both lists side by side, labelled company-wide.
  - The rule line says Dead is part of Slow.
  - Same thresholds (45 / 200 days, over 50 units, spare parts left out).

## Sales & allocation
- **Filters:** the desktop now shows the Filters popover (Category, Sub-category, Product ID, Channel, Sales type, Facility, Region), plus **compare to the previous period**. Both already exist in code but render only on the phone. The data path is today's: changes inside the saved file's window are instant; outside it, the page calls the API.
- **Headline:** Revenue (▲/▼ vs the previous period once compare is on), with a context line, a units sparkline and the sales-type split.
- **KPI row:** Units, ASP, Fill rate (with its definition and the 90% target), Momentum (first vs last day), Top channel. A chart of units + revenue follows.
- **Where orders ship from** (replaces "Location-wise sales vs allocation"). It's computed in the browser from the `rawRows` the page already loads (`nearestWH`, `location`, `sku`, `qty`) and the Health feed's per-SKU × location stock. Health is always mounted, so there's no new call. It has four parts:
  1. **Headline strip:**
     - shipped from the nearest warehouse: % and units (= today's fill rate; Mumbai and Pune count as one cluster, as today);
     - **avoidable long hauls:** shipped far although the nearest warehouse has ready stock;
     - **stock-placement gap:** shipped far because the nearest warehouse has none;
     - one 4-part bar and 4 chips: local / far with ready stock at the nearest / far with only raw at the nearest / far with no stock at the nearest.
  2. **Flow matrix:**
     - rows = the customer's nearest warehouse (region), columns = the warehouse that shipped, cells = units;
     - the local cells (the diagonal, plus Mumbai↔Pune) in green, far cells tinted red by size;
     - row Demand and Local %, column totals = Shipped (allocation).
  3. **By region:** demand, a "how it was served" 4-part bar, Local %, Avoidable, No stock, the main far source, and Allocation % (shipped ÷ demand, red < 90, muted red > 110).
  4. **Two action lists:**
     - *Avoidable*: sub-categories shipped far while the nearest had ready stock, with the flow (e.g. "PNQ region ← GGN"). That's a routing fix.
     - *Stock to place*: sub-categories where the nearest had none. That's a transfer / replenishment fix.
     - Both export to CSV at SKU level.

  A callout names the biggest swap (e.g. Pune ↔ Gurugram) and the regions with no local stock.

  **Caveat** (shown in the footer): "had stock" uses the latest Health snapshot, not stock on the order day. In the build, say so on the card. A Units / Revenue switch applies to the whole card.
- **Channels and Categories:**
  - aligned pair, Revenue / Units toggle;
  - **default Revenue** to match the headline (the mockup shows Units because the captured values are units);
  - the long tail sits in the footer.
- **Top products and Biggest movers:**
  - aligned pair, with toolbars inside the cards so titles don't wrap;
  - movers get a **minimum-units floor**: rows under 20 units hide behind "Show all"; the threshold is in config.
- **Product-wise sales:** today's matrix. A partial first or last week is marked "part".

## Inward
- **Headline:** Inward units, with context (range, finished goods, pack-adjusted, transfers left out), a sparkline, and the source split (Domestic / Inhouse / Import / Unmapped; Unmapped in muted red).
- **KPI row:** GRNs, SKUs received, Active vendors, **Inward / sales** (above 1 = stock building), Rejection, New SKUs. A chart follows: inward bars + sales line. Clicking Inward / sales switches to the ratio, with the 1.0 line.
- **Source mix:** 4 cards with units, share, GRNs and units per GRN. Clicking one sets the source filter, as today.
- **Vendors and SKUs received:** full width each, so no column is clipped.
  - **Vendors:** source, GRNs, units, share bar, SKUs, last GRN; top 10 + Show all.
  - **SKUs:** By SKU / By sub-category, inward, stock now, DOI.
  - Row click opens today's drill modal. The sub-category total row has its label.
- **Reference lists:** Vendor master | Product master, in one card, labelled "not tied to the date range", with search and export. Today they sit among the range analytics.
- **Filters popover:** opens inside the viewport. Today it's clipped off the right edge.

## Out-of-stock loss
- **Headline:**
  - Loss of sale opportunity, with the formula in the context line;
  - **split box: loss by days out** (the 5 ageing buckets with SKU counts);
  - **KPI row:** SKUs out of stock, Loss per day, Avg ASP, Avg days out (longest), **Loss until restock**. The last is already computed by the OOS API and shown for the first time.
- **Charts:** Loss by category and Stock-out ageing, as an aligned pair.
  - "Click a bar to filter" is visible.
  - Active filters show as a chip.
  - The two oldest buckets are muted red.
- **SKU table:** today's columns. "Out since" keeps its "stock / D2C sales stop" tag. Header tooltips use today's TIPS text. There's no 62vh box. Days out is red at 30+ days and muted red at 7+.

## Insights (computed; none hand-written)
Put every rule in one config file, `src/inventory/inventoryInsightRules.js`, with `makeDedupe()`. Lines hide when data is missing.
- **Health:**
  - RTD share of stock and ready-to-ship cover vs DOI (when RTD cover < ⅓ of DOI);
  - warehouses in Excess and the highest DOI;
  - allocation outliers (< 70% or > 120%);
  - top dead-stock sub-categories by units;
  - website Live while Critical / OOS (count and top SKU).
- **Sales:**
  - fill rate, with the avoidable share (far shipments while the nearest had ready stock);
  - the biggest two-way swap between warehouses;
  - the largest stock-placement gap (sub-category, flow);
  - momentum with the peak day;
  - top riser above the units floor;
  - channel concentration.
- **Inward:**
  - inward change and the inward / sales reading;
  - vendor concentration (top 3 share);
  - unmapped-source units;
  - rejection;
  - new SKUs.
- **OOS:**
  - top 2 categories' share of the loss;
  - SKUs out over 30 days and their loss share;
  - loss per day with the top SKU;
  - high-ASP concentration.

**Guards:**
- no % insight on a base under 100 units;
- Health insights say "snapshot" with its time;
- OOS days update once a day (say so).

## Status colours (green theme, desktop only)
| Status | Colour |
|---|---|
| Out of stock | #8f2f24 |
| Critical | #b5483b |
| Low | #c9826f |
| Sufficient | #1f5a3d |
| Excess | #5e9a78 |
| Dead / no sale | #8a948f |
| No demand | #c4cbc7 |

- Labels always show next to the dot.
- Apply this through a page-scoped desktop map, so the phone's `IC.status` colours don't change.
- Allocation %: red under 90, muted red over 110, green inside.

## Fixes that come with the redesign
- **Inward:** the truncated "Inward units" value; clipped Vendor / SKU / Product master columns; the Filters popover off-screen; the blank sub-category total label.
- **Health:**
  - the "1 locations" wording;
  - a single selected warehouse no longer stretches to full width;
  - columns clipped at 1100 px;
  - the hidden column-hide gesture now has a visible menu.
- **Sales:** no desktop filters / compare; the trend chart without a legend or axis labels; no fill-rate definition; noisy −100% movers.

## Decisions (proposed in the plan and kept; change any)
1. OOS loss becomes the fourth sub-tab (same component; page state, no new route).
2. The pivot and slow / dead cards stay company-wide, with a visible label. Warehouse cards follow the Location and Status filters.
3. Cost detail moves into Inventory detail as the Value view (same gating).
4. Sales & allocation charts default to Revenue; the movers floor is 20 units.
5. One snapshot time in the header (asOf).
6. "Loss until restock" is shown (already computed by the API).
7. The Product and Vendor masters move to a Reference lists card on Inward.

## Class prefix
The mockup uses `iv-` (plus the shared `xu-` / `xg-` / `xc-`). Use a page-scoped prefix in the build.

## NavAI
- Label-only changes go in the metric sheet on the branch (no redeploy): "Ready-to-ship cover" (new, derived), "Loss until restock" (newly shown), the sub-tab names.
- No metric value changes.


## v5 changes (Suraj, 16 Dec) — same design as the other tabs; these override anything above
The layout, headline card, tables and bar lists stay exactly as in the v3 mockup and the other revamped tabs. There are no in-cell data bars, no heat tiles and no new card styles. Content changes only:
- **Health — What stands out:** "stock is mostly raw" is removed. The website lines now give counts and point to the list:
  - 62 SKUs live on the website with no or critical stock;
  - 105 SKUs "Stock out" on the website with stock in the warehouse.
- **Health — new card "Website vs warehouse":** two plain tables side by side, from `websiteStatus` × `stockStatus` in the Health feed.
  - **Live + no or critical stock:** top 5 by avg sale;
  - **"Stock out" + stock:** top 5 by ready stock;
  - each with "View all n" and an export.
- **Health — Stock health:** the same bar and chips, now with real SKU counts (`statusBreakdown`). The chips are grouped under "Needs stock · 2,366", "Healthy · 469" and "Too much stock · 1,785".
- **Health — Inventory cost detail stays its own card** (gated by `inventory:cost`), moved up directly under Inventory detail. It has today's columns and rules, plus All / Slow moving / Dead stock chips and search. Decision 3 changes: there's no Units | Value switch on Inventory detail.
- **Health — Slow and dead:** "no sale" is shown instead of a number of days when avg sale is 0.
- **Inward:** the separate Source mix card is removed. The headline split box shows the 4 sources with GRN counts and is clickable to filter.
  - **Vendors** gain **Units / GRN** and "last GRN · n d ago".
  - **SKUs received** gain **Main vendor, GRNs, Avg sale, Last inward**.
  - **Reference lists** gain **Status** (Active = a GRN in the last 30 days).
  - Add a new field only if it's derivable from the loaded GRN rows / Health feed; otherwise drop it and say so in the report.
- **Sales & allocation:** unchanged from v3, including the "Where orders ship from" card.
- **OOS:** unchanged from v3.

## v6 changes (Suraj, 16 Dec) — override v5 where they differ
- **What stands out has an even number of points on every tab.**
  - **Health:** 6 points. A new last point says 134 selling SKUs are out of stock, ₹93.05 L lost so far and ₹5.56 L each day, with an "Open out-of-stock loss" link.
  - **Sales:** 6 points.
  - **Inward:** 4 points. "50 SKUs were received for the first time" is removed; the New SKUs KPI stays.
  - **OOS:** 4 points.
  - The build keeps the count even. If a rule yields an odd number, drop the weakest point.
- **Health:** the Stock health card is removed. Warehouse health now sits directly under the headline card. The status counts move into the Inventory detail toggle.
- **Out-of-stock loss is no longer a sub-tab or a sidebar item.**
  - It opens from Health, through a plain "Out-of-stock loss ›" button in the Health tab bar (same style as Filters / Export: white, grey border, no red, no amount) and through the insight link.
  - Its tab bar shows "‹ Health" and the title "Out-of-stock loss" instead of the pills.
  - The content is unchanged.
- **Toggles (segmented controls):** 34 px tall, matching the buttons beside them.
  - Light green-grey track with a 1 px border; 12.5 px labels.
  - The active option is white with green text and a thin green ring; hover lightens.
  - Status options carry a colour dot and a muted SKU count, e.g. "● Critical 67".
  - Inventory detail: status toggle + RTD level + Columns on one row; search and Export in the card header.
  - Applied to every toggle on the Inventory page.

## v7 addition (Suraj, 16 Dec): Inventory history card on Health
This follows the new Historical inventory work on main (#149–#151: `production.inventory_daily_page` and `api/inventory.js` `mode=history`). It replaces the current full-width history section, and uses the same data and endpoints. No new query.
- **Health card order (v7.5, final; overrides any earlier position):**
  1. headline + KPIs;
  2. Warehouse health;
  3. What stands out;
  4. Website vs warehouse;
  5. **Inventory detail**;
  6. **Stock and sale by location**;
  7. **Slow and dead stock**;
  8. **Inventory history** (admin only, as today);
  9. **Inventory cost detail** (cost access only).

  This replaces v5's "cost detail directly under Inventory detail".
- **One card, one view.**
  - **Header:** "Inventory history" (i), with the sub-line "daily stock since 20 Oct · admin only" and an Export button (Excel: full range, 3 sheets, as today).
  - **The (i) carries today's footnotes:**
    - Health filters apply; the stock-status filter doesn't;
    - 29–30 Nov have no data (sync was down);
    - the earlier rebuild and item-master notes.
  - **Toolbar:** range 7 / 15 / 30 days / Custom, plus "17 Nov – 16 Dec · 28 days with data" on the left; view switch **Trend | Product history | Stock on a date** on the right.
- **Trend view (v7.2: v7 layout with the blank space removed):** two columns from 1280 px, stacked below that.
  - **Left column,** top to bottom:
    - 4 compact tiles: Opening (date), Closing (date, time), Change (% and units), Went out of stock (SKUs during the range, red). They show 2 × 2 below 1440 px;
    - 2 summary lines from rules (even count);
    - **Daily stock**, with the Total | RTD | RAW switch right-aligned on the chart's header line (above the chart).
  - **The chart fills whatever height is left,** so its bottom lines up with the bottom of the movers list. It is redrawn to the container size on load and on resize, so there's never blank space under it.
  - Chart details:
    - y-axis scaled to the data, with L labels;
    - no-data days as a hatched band, joined by a dashed line;
    - opening and closing drawn as solid points;
    - hovering a point shows Total, RTD, RAW and RAW blocked.
  - **Right column, Biggest movers:** Sub-category | SKU switch. **Rising 5** and **Falling 5**. Each row shows name, category · opening → closing, a sparkline (green or red), the change in K and the %. "Show all n ›" is pinned at the bottom and opens the full table: today's columns, with SKUs that went out of stock. Clicking a row opens Product history for it.
  - No inner frame; a thin divider separates the two columns. Compact spacing: the card body is about 480 px tall at 1440 px.
- **Product history (a specific sub-category, product or SKU):**
  - **Ways to open it:**
    - the view switch;
    - **clicking any row in Biggest movers**, which opens that item's history.
  - **Picker row:** a search box (type a sub-category, product or SKU) with a Sub-category | Product | SKU switch. The range and the Health filters still apply.
  - **Left side:**
    - 4 tiles: Opening (with the RTD / RAW split), Closing (with the split), Change (% and units, with the inward dates that drove it), Days with no ready stock (company-wide, plus the warehouses that had such days);
    - **Daily stock** chart: RTD and RAW stacked per day, no-data days left empty, and a warehouse switch (All warehouses / Pune / Delhi / More ▾) right-aligned above the chart.
  - **Right side:**
    - **By warehouse:** Opening, Closing, Change % and Days with no RTD (red when more than 0);
    - **SKUs in this sub-category** (or the warehouses, for a single SKU), with "All n SKUs ›". Clicking a SKU drills down to it.
  - Both columns are the same height.
- **Stock on a date:**
  - **Picker row:** a date picker (any day since 20 Oct), a Sub-category | Product | SKU | Warehouse switch, and a note.
  - **Table:** the item, stock on that date, today, change (green or red) and %, with a total row for all items. Top 5 are shown, with "Show all n".
  - **Export:** the full day, by SKU × warehouse.
- **Numbers:** must equal today's history section on the same range and filters (parity check). Totals in the mockup are from the live screen of 16 Dec; the per-day RTD / RAW split is illustrative.

### v7.5: finding any item
- **"Find a product or SKU…"** box in the history card's toolbar, next to the view switch. Clicking it switches to Product history with the search open.
- **Product history search box:** type 2+ letters of a sub-category, product name or SKU code. Results are grouped (Sub-categories / Products / SKUs), each with category, SKU count and current units. Keyboard: ↑ ↓ and Enter.
  - Any item that had stock since 20 Oct can be found.
  - ✕ clears the box.
  - Picking an item loads its history for the selected range.
- Other ways in: clicking a mover row, or a SKU in "SKUs in this sub-category".
