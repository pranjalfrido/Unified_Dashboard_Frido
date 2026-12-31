# Demand planning — management one-pager

Inventory › Demand planning shows, for every SKU and product, what we will sell, when stock runs out, what to order and by when, and what marketing can push next month. It reads a nightly file (not live data), and shows "Data as of …" at the top of every tab; if the file is more than 36 hours old a yellow banner says so.

## The tabs in one line each
- **Summary** — the health of the whole range: critical products, ₹ lost in the stock-out gap, what to order now, overstock, growth, and the marketing plan status.
- **Order planner** — one row per product (expand for SKUs): rate, cover, order-by date, order quantity (click it for the working) and ₹ at cost. Sorted by ₹ lost in the gap.
- **Critical & watch** — products that run out before a new order can arrive, the order-by calendar by week, and SKUs that stock out before their inbound PO lands.
- **Supply vs demand** — two lists: SKUs held back by stock (for the supply team) and SKUs in stock but selling below normal (for marketing).
- **Trends & seasonality** — seasonality by month, units / revenue growth (same as the Sales page) and stock-out-adjusted demand growth vs last year, by Category, Product or SKU. Spare Parts and spare / replacement covers (not for sale) are not shown; covers sold as products are.
- **Variant balance** — products where the variants people buy are out or low while other variants hold big stock; suggested price moves (with margin access).
- **Slow & dead stock** — stock that has stopped moving, with clearance options.
- **Marketing plan** — next month's SKU projection with and without an ad push, whether stock supports it, and where marketing records Push / No push (session + CSV for now).

## Key numbers on today's data (data as of 29 Dec 2026, 3,031 SKUs, 296 products)
- **Critical:** 93 products (129 SKUs). Another 148 SKUs are Overdue and 153 are Order now.
- **₹ lost in the stock-out gap:** about ₹6.7 Cr of sales while waiting for a new order (₹3.1 Cr over the next 30 days).
- **To order now:** 430 SKUs, 1.44 lakh units, about ₹7.1 Cr at cost (24 SKUs have no cost so they are not in that value).
- **Overstock:** 1,351 SKUs; about ₹25.3 Cr at cost above the cover limit (about 1.55 lakh units).
- **Growth vs last year** (12 months Dec 2025 – Nov 2026 vs the year before): units sold +96.6% and gross revenue +80.8% (all channels, same as the Sales page). Demand, stock-out adjusted: like-for-like −10.7%, total +72.8% (48% of this year's demand is SKUs that did not sell last year). Last 30 days like-for-like −15.6%, total +49.5%; last quarter like-for-like −17.4%, total +50.0%. Like-for-like = SKUs that sold in both periods; total minus like-for-like is the effect of new and dropped SKUs. Mobility, Orthotics, Personal Care and Footwear are mostly new SKUs (over half of this year's demand). Footwear: like-for-like +13.9%, total +203.8%.
- **Marketing plan:** nothing entered yet for Jan 2027.

## Open decisions (need you)
1. **Sale dates.** The sale windows that are left out of the demand rates (Republic Day, Prime Day, Independence Day, festive, Diwali, Black Friday, year-end) are my proposed dates (`src/config/demandSaleWindows.js`). Please confirm or correct them.
2. **Thresholds.** The rules are proposals: ABC 80/15/5, CM1 floor 25%, price rise cap +15%, safety-stock z-values, default lead times (Import 75 / Domestic 25 / In-house 10 days), Order-now window 7 days. Confirm or change (`src/config/metricTargets.js`).
3. **Suspect POs.** 18 SKUs have an open PO that looks wrong (a placeholder or far above 12-month sales). They are left out of "available stock". Purchasing should confirm which are real (list in DATA_CHECK.md).
4. **Missing costs.** 181 SKUs have no unit cost (52 of them are for sale). ₹ at cost and CM1 are blank or estimated for them; Product Cost needs to fill them.
5. **Marketing plan saving.** The plan lives in the browser session and CSV only. Saving it to a shared table needs a Supabase table (`docs/demand/marketing_push_plan.sql`, written, **not applied**). Needs your OK to apply.
6. **Access.** New key `inventory:demand:marketing` ("Demand planning – Marketing plan") must be granted to the marketing users. ₹ at cost and CM1/CM2 show only with P&L or Inventory cost access.
7. **Push uplift.** Ad spend is tracked per sub-category, so each SKU's uplift is estimated from its own sales on push days; where a sub-category has too little ad history the page uses 1.5× and tags it "estimated".
