# Today's pages — what is on them (old layout)

Captured read-only: old layout (switch OFF), admin, 1440 px, rail sidebar, default date range (Logistics, Customer, Inward 1–14/15 Dec 2026; Sales & Allocation 5–11 Dec). Real data through the local read-only server (BigQuery with the existing handlers). Screenshots are in `C:\wt-revamp-baseline\desktop\today\` as `today_<page>_<subpage>_<tab>_full.png` / `_top.png`, and `…_<what>_open.png` for drawers, popovers and expanded rows. No code was changed for this part.

## What did not load (and why)
- **Logistics › Cost Analytics** (`today_logistics_cost_*`): page frame only, data call fails (500) — it reads Supabase, no credentials here.
- **Logistics › Courier Allocation** (`today_logistics_courier_allocation_*`): same, Supabase (500).
- **Logistics › CN Received** (`today_logistics_cn_received_*`): "Could not load credit notes: TypeError: Failed to fetch" (its endpoint is not served by the local server).
- **Inventory Health**: uses the saved file `public/inv-data.json` (snapshot 12 Dec 2026, 10:48 am); the browser clock was set to 12 Dec 11:30 so the file counts as fresh, otherwise the page falls to `/api/inventory` (Supabase, fails). The Cost detail part reads `/api/cogs-monthly` (503), so cost columns are empty. Inventory Inward: "current stock" shows "—" (`/api/inventory` 503).
- Every page: `/api/feedback` and `/api/alerts` 503 (Supabase), so no alert bell content.
- Customer › Purchase Behavior: the "Top category pairs" table runs past the right edge of its card at 1440 px.
- Ads (expanded nav): Campaigns and Products tables show 0 rows and "Sales & P&L loading…" in the footer at capture time (their detail data had not arrived through the local server).

## Logistics › Performance Analytics (`logistics`) — `today_logistics_performance_default_*`
Header: title, live dot, Feedback, bell, date range (1 Dec–14 Dec), Refresh, Filters (panel: Courier Partner list, Courier Direction Forward/Reverse, Shipment Type Regular / SDD-NDD — `…_filters_open`; date picker `…_date_picker_open`).
Sections top to bottom:
1. KPI strip: Total shipments (big, with GMV and delivered/RTO line) + 10 tiles (Total attempted, Z-RTO, FASR %, RASR %, Multi-att del, Avg processing, Avg pickup TAT, Avg in-transit, Avg fulfilment, Avg RTO TAT).
2. Monthly trend: Shipment trend (line, Daily dropdown) and Shipment volume & TAT trend (bars + lines, Daily dropdown).
3. Courier performance: Courier-wise breakdown table with tabs Tier I / Tier II / Tier III / COD / Prepaid (filters) and Courier / Zone / Facility / Month (grouping) — `…_courier_<tab>_full`; row click opens a courier detail (`…_courier_row_bluedart_open`).
4. TAT bucket analysis: four tables — Order processing time (by facility), Order pickup time (by courier), In-transit time (by courier), Fulfilment time (by facility).
5. Weight based analysis: Shipment allocation by weight (bars, Qty/Value toggle — `…_weight_value_open`) and Delivery performance by weight slab (bars + lines).
6. Geographic: Drop city, Pickup city, Drop state (top-10 bar lists).
7. RTO analysis: RTO ageing (tabs Order Creation / Shipment Creation / Pickup Date — `…_rto_ageing_order_creation_open`), RTO delivery ageing, RTO reasons chart.
8. NDR analysis: NDR courier-wise table with All / COD / Prepaid (`…_ndr_cod_open`).

## Inventory
**Health & Overview (`inventory/health`)** — `today_inventory_health_*`: title, snapshot/latest-sales stamp, OOS loss link, Filters (`…_filters_open`). Sections: 7 KPI tiles (Total, RTD, Raw, Blocked raw, Avg sale B2C, Total avg sale, Days of inventory); Warehouse Health (7 location cards, `…_warehouse_card_pnq_open`); Inventory Detail table (RTD Level dropdown `…_rtd_level_dropdown_open`, search, Export CSV; SKU rows expand per location `…_sku_row_expanded_open`); Location-wise inventory & avg sale; Slow moving sub-categories; Dead stock sub-categories; Inventory cost detail.
**Sales & Allocation (`inventory/sales_allocation`)** — `today_inventory_sales_allocation_<daily|weekly|monthly>_*`: data-source stamp; 6 KPI tiles (Revenue, Units, ASP, Fill rate, Momentum, Sales type mix); Sales trend (Daily/Weekly/Monthly, Export CSV); Location-wise sales vs allocation; Channel-wise sales and Category contribution (Revenue/Units toggles — `…_channel_revenue_toggle_open`); Top products; Drastic sales change; Product-wise sales matrix. Date picker `…_date_picker_open`.
**Inward (`inventory/inward`)** — `today_inventory_inward_by_sku_*`, `…_by_subcategory_*`: date range, Filters (`…_filters_open`); 7 KPI tiles; Inward trend (Auto/Daily/Weekly/Monthly — `…_trend_weekly_open`); Source mix (click to filter — `…_source_mix_domestic_open`); Vendor performance table (row `…_vendor_row_open`); SKU detail (By SKU / By sub-category, row `…_sku_row_drawer_open`); Product master; Vendor master.

## Customer
**Customer Intelligence (`customer`)** — 6 tabs; shared header (date range, Refresh).
- Overview (`…_overview_*`): 8 KPI tiles; Customer health watchlist (6 rules, info popover `…_watchlist_info_open`, "Rules for Customer" `…_rules_dropdown_open`); Ad spend & acquisition and Revenue & lifetime value tables; Performance trend chart (metric and Daily/Weekly/Monthly toggles).
- Acquisition & Trends (`…_acquisition_trends_*`): 6 KPI tiles; Acquisition over time; New vs repeat; CAC vs ROAS trend; Day-of-week seasonality; Spend vs sales vs ROAS; Spend vs CAC; CAC efficiency band.
- Retention Cohort (`…_retention_cohort_*`): 4 tiles; Blended retention curve; Cohort quality trend; Cohort size vs retention; Cohort heatmap (Customers/Sales, %/Count, months selector).
- Purchase Behavior (`…_purchase_behavior_*`): 5 tiles; Cross-sell affinity heatmap (+ Top 5 opportunities); Repurchase cycle by category; Repurchase due table; Days to second purchase; Order frequency; AOV by order number; Basket composition; Cross-category customers; Top category pairs.
- Segments & RFM (`…_segments_rfm_*`): win-back summary bar; 4 tiles; RFM segments list; RFM grid; Purchase frequency; Monetary distribution; Inactivity distribution.
- Spend & Discounts (`…_spend_discounts_*`): 6 tiles; Spend vs sales; Discount distribution; Discounted vs non-discounted orders; Category-wise discount analysis.
**Customer Support (`customer-support`)** — `today_customer_support_<daily|weekly|monthly>_*`: source line (Freshdesk · Ozonetel · Shopify D2C), Daily/Weekly/Monthly view switch, data-load note, Export menu (`…_export_menu_open`), date picker. Sections: 12 KPI tiles; Support watchlist (`…_rules_dropdown_open`); Volume (Interactions by channel, Channel mix); Speed & SLA (Agent first response time, SLA attainment); Calls (Inbound call funnel, Answered vs missed by hour); Demand (Contact heatmap, Orders vs interactions, Top volume drivers, Agent leaderboard); Pending tickets — ageing (Parent and Child tables); Detailed KPIs (Day/Week/Month; Channel performance table); a list of collapsible sections (Orders & interaction conversion, Interactions, Tasks, Contact resolution, Escalations, SLA, Calls, Agents available, TTR, Volume drivers).

## Ads (expanded nav) — `C:\wt-revamp-baseline\desktop\ads_<tab>_<1024|1280|1920>_exp.png`
Tabs: overall, d2c, amazon, flipkart, blinkit, zepto, instamart, myntra, cred — 27 new files (new Ads layout ON as before, expanded sidebar, real data for the default range 1–14 Dec). Document width equals window width in all of them.

## Repo state
Main is still `d10c324c`; nothing pushed; no source change in this part. Part 2's report is `PC_REPORT.md`.
