# Product Cost Analysis — every control and what it does (desktop mockup v5)

P&L sub-page `/pnl/product-cost/<overall|domestic|import|inhouse>`. It's built on the approved Sales / P&L / Ads frame (`DESKTOP_DESIGN_SYSTEM.md` §1c, §1d, §3), with the same theme, framed table style and section headings.

**Data:** exactly what `POST /api/product-cost` returns today (`summary`, `rows`, `gaps`, `detail`, `shipment`, review actions).

**No calculation changes:**
- COGS / unit = (product rate + packaging) × (1 + band %).
- Overall = (domestic ₹ + import landed ₹) ÷ total qty.
- ASP comes from the last 30 days (60 days when under 10 units). Units and gross profit come from the last 60 days.
- Purchase dates are shifted +1 day.
- The definitions in `PNL_DESKTOP_AUDIT.md` §B4 apply unchanged.

SKUs are shown by code + sub-category / category only, never by product name (existing rule).

## Scope (decision 15 Dec)
Only the **top of the page** is redesigned: the header, tabs and filters, the KPI tiles (now the headline + KPI row + trend chart), the review bar, and the "Where the money goes" + "Needs attention" row. Everything from the **SKU cost explorer down** stays as today, only moved into the new frame. The mockup's top uses the real Oct 2026 figures from the live page; chart points other than Sep / Oct are illustrative.

**Tabs:** Overall · Domestic · Import · In-house (soon) · **Packaging**. Packaging keeps today's content in the new frame.

**Header:** "P&L › Product cost analysis" with the Preview chip, "Calculated <date, time>" and the single month control. The live-users chip, Feedback and alerts stay where the global header has them.

**Second bar:** source pills on the left (no counts, as on every tab). On the right: search "SKU or category", Filters (Category, Sub-category, Vendor in one popover, same lists as today) and Export ("Download Excel" for the SKU table's current view, plus All months and Data health lists). This replaces the three dropdowns, the search box and the green Download Excel button.

**KPI tiles → headline:**
- The big number is COGS % of price, with ▲/▼ in points.
- The right box shows the month's purchases booked, split into Domestic / Import landed / Not in COGS.
- The other five tiles become the KPI row: Purchase spend (neutral chip, "was ₹…"), COGS / unit vs prev month, SKUs costed (+n vs prev), Value mapped, Not in COGS (₹, red "n gaps", "all uploaded months").
- The sparklines are replaced by one full-width trend chart that switches when you click the Purchase spend or COGS / unit tile.

**Review bar:** "Review · <month>", "n to review · n also flagged", progress bar, "x of n reviewed", **Start review** (primary) / **Sign off <month>…**, as today.

**Row 2:** Where the money goes (2/3) with a short subtitle and nice ₹ axis ticks, and Needs attention (1/3, 5 lines + "All n"), as today, restyled.

## Page frame
| Control | Does |
|---|---|
| Sidebar | P&L › **Product cost analysis** highlighted (Channel-wise P&L is its sibling). |
| Title + **Preview** chip | The amber chip opens a popover in plain words: not used in P&L yet, how COGS is built, Overall blend, bands, the +1 day date shift. It replaces the small chip + `PREVIEW_INFO`. |
| "Calculated <date, time>" | When `/api/product-cost` last calculated. |
| **One month control** (header, styled like the split date control) | Left: purchase-month range (Apr – Nov 2026, "8 months"; first month fixed 2026-04, last = last full month). Right: "costed month **Nov** · vs **Oct**" = the range's last month and the month before. **Decision:** this replaces the three month controls (range + KPI end month + SKU-table month dropdown). The charts use the range; tiles, SKU table, "What changed" and Needs attention use the costed month. To look at another month, move the range end. |
| Source pills | Overall · Domestic · Import · In-house (greyed, "soon"). No counts (same as other tabs). Only sources the user may open (`pnl:product-cost:<source>`; admins all). |
| Filters | Category, Sub-category, Vendor (existing `SearchableMultiSelect` lists). They apply to the whole page. "Not in COGS" stays unfiltered and says so in its ⓘ. Hidden on In-house. |
| Export | SKU table (Excel, current view), All months (Excel, one row per SKU-month), Data health lists (Excel); Import adds Shipments (Excel). |

## Sections, top to bottom (Overall and Domestic)
1. **Headline**
   - **Big number:** COGS % of price (sales-weighted, costed month), with ▲/▼ in points vs the month before. Up is bad (red).
   - **Context line:** previous month and the April starting point.
   - **Right box:** purchases booked in the costed month, as one bar split into Domestic / Import landed / Not in COGS, with the total.
   - **KPI row (with separators):**
     - Spend in COGS: mapped purchase spend, with a neutral change chip.
     - COGS / unit vs prev month: sales-weighted.
     - SKUs costed: x of y sold.
     - Value mapped: %.
     - Not in COGS: ₹ and gap count, linking to Data health.
   - **Chart:** one point per month across the range. It shows COGS % of price by default. Clicking "Spend in COGS" switches it to purchase spend stacked by source; clicking "COGS / unit" switches it to the weighted COGS / unit line.
   - The partial-month rule is unchanged: if the costed month is partial, deltas are hidden and the chart point is hatched.
2. **Review bar** (reviewers only): "Review · <month>", progress bar, "x of y flagged SKUs checked · n adjusted · n changed since last sign-off", **Open review**, **Sign off <month>…**. Same `pcReviewDesk` actions. Non-reviewers don't see the bar, and the page closes the gap with no empty space.
**v2 decision (Suraj, 15 Dec):** everything below the headline and trend keeps today's page as it is (`pcDesk.jsx` CostView / `ProductCostImport.jsx`): same sections, order, content and wording, only restyled to the dashboard theme (cards, framed table, list rows, colours, spacing). No extra section headings, takeaways, flag columns or mini bars.

3. **Row 2, two cards (2 : 1 width)**
   - **Where the money goes:** toggle Spend by source (default) / Cost build-up.
     - Spend by source: stacked ₹ Cr bars per month with the total on top, Domestic · Import (landed) · Not in COGS (unmapped, buy-backs). Overall only for Import.
     - Cost build-up: share of COGS by part, sales-weighted.
     - Filters switch it to SKU-mapped purchases only, as today.
   - **Needs attention:** today's list, up to 5 lines (dot · text · sub-line · value) with "All n" opening the full list. Click works as today (filter the table / open the SKU / scroll). "Nothing stands out this month." when empty.
4. **SKU cost explorer:** today's table in the framed table style (tinted header, sticky lifted total).
   - **Header:** "n SKUs · n sub-categories · costed in <month>".
   - **Controls:** Sub-category / SKU, Expand all / Collapse all, source dropdown (Overall), Columns ▾ (saved per source). The table-month dropdown goes; the header control sets the month (decision 1).
   - **Quick-filter pills with counts:** All, COGS > 50%, Rising > 10%, Falling > 10%, No BOM, Carried forward, Provisional, Big gap vs P&L.
   - **Columns** are today's defaults, now at every width:
     - Overall: SKU (code + "sub-category · category · notes" such as carried from / no BOM / provisional) · Source (Dom / Imp chip, "carried" in grey) · Qty bought · Value bought · Cost split bar · COGS / unit · ASP · vs prev month · COGS % price (red bold above 50%) · Units sold · Sales 60d (default sort) · Gross profit.
     - Domestic: the same, without Source.
     - Import: adds Landed / unit after Cost split.
     - P&L COGS and Gap vs P&L move to Columns ▾. Today they only show at ≥ 1680 px.
   - **Group rows:** sub-category, red "n > 50%" pill, "n SKUs · category", weighted figures. Each open group ends with "+ n more".
   - **Footer:** cost split legend, "group figures weighted by units sold · ASP ex GST, last 30 days", All months (Excel).
5. **SKU drawer:** as in v1 (click any SKU).
6. **Row 4, two cards, as today (Suraj, 15 Dec: keep them as they are, restyled only)**
   - **Cost movement:** header toggles Sub-category / SKU (default Sub-category) and Increases / Decreases. Subtitle "<month> vs <prev> · COGS per unit, weighted by units sold".
     - Rows: sub-category name, "n SKUs · category", prev → now, cause chip (Rate / Vendor / Packaging / Exchange rate…), ±% (red up, green down).
     - Footer: "Show all n sub-categories".
     - Clicking a sub-category opens its SKUs; clicking a SKU opens the SKU drawer.
   - **Vendor savings:** header toggle Sub-category / SKU, with the total saving (₹2.21 Cr) in green at the right of the header. Subtitle "n SKUs bought from 2+ vendors in n sub-categories · saving if every unit had been bought at the best rate, <range>".
     - Rows: sub-category, "n SKUs with 2+ vendors · category · best <vendor>", rate range, ₹ saving.
     - Footer: "Show all n sub-categories" and "Vendor spend".
7. **Data health** (admins and reviewers): "Data health · ₹x of purchases not in COGS". Up to 7 gap cards plus "n more gap types", each card with title, scope, ₹ / count and "Fix in <where>". Click opens the list.
8. **Data status line:** ledgers uploaded (date, time, last purchase date), sales & ASP window, packaging master + BOM coverage. Plus "numbers are a preview and differ from the P&L until it switches over".

## Import tab
- **Headline** as v1: Landed ÷ goods, right box, KPI row, chart.
- Below it, today's Import page in the theme:
  - **Row 2:** Landed cost by month (stacked: Goods, Duty, Freight + CHA, Goods not mapped) + Needs attention list.
  - **SKU cost explorer:** with Landed / unit.
  - **Shipments** (list rows: invoice · vendor, date · landed ÷ goods, status chip, goods ₹, Show all) + **Duty and charges by sub-category** (goods ₹, duty % · F+CHA %, multiplier).
  - **Cost movement** + **Import vendors** (shipments, SKUs, last date, goods ₹, landed ₹).
  - **Data health**, with the Linking and reconciliation card on top.

## Domestic tab
- The Overall layout with domestic numbers only. There is no Source column, no duty or freight parts, and no import rules.

## In-house tab
- A single centred card: "In-house products come in Phase 3". It shows the four building blocks (raw material, BOM, conversion cost, packaging + band) and the dependency: the validated RM / spare-parts SKU master. No filters, no export.

## States
- **Loading:** skeleton of the same layout (tiles, chart, table rows), no placeholder numbers.
- **Error:** a card in the page body saying what failed in plain words, with **Try again**. It replaces the single red line.
- **No purchase data for the costed month:** the tiles say "No purchase data yet for <month>" and the table shows the last month that has data, said in the sub-title.

## Decisions I made (confirm or change)
1. **One month control** instead of three (see Page frame).
2. **Roles:** non-reviewers don't see the Review bar, and non-admins don't see Data health. The layout closes up with no empty space, and "Not in COGS" shows "—" for non-admins, as today.
3. **Same columns at every width:** the ≥ 1680 px-only columns (Cost split, P&L COGS, Gap vs P&L) stop depending on width. Cost split is on by default; P&L COGS and Gap are in Columns ▾.
4. **Default sort** stays Sales 60d, as today.
5. **Data health stays on the same page**, at the bottom, rather than becoming its own sub-page.

## Theme
Frido palette as on the other tabs.
- **Cost parts:** product #1f5a3d, duty #5e9a78, freight + CHA #a8c9b3, packaging #c9a86a, direct expense #d9cba6, not in COGS #d9a08f.
- **Status:** good #2f7a55, warn #b8862b, bad #b5483b.
- **New CSS classes** are prefixed `xc-` (mockup) so nothing clashes with the Sales / P&L styles. Use a page-scoped prefix in the build too.
