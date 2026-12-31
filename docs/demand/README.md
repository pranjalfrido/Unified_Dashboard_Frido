# Demand planning data (Inventory > Demand planning)

Everything here is PROPOSED and read-only. Nothing creates a table in BigQuery or writes to Supabase.

## What runs today (no new tables)
`scripts/generate-demand-plan.mjs` (workflow `.github/workflows/precompute-demand.yml`, daily 21:00 UTC) reads BigQuery
(about 3.6 GB per run; each query is dry-run first, abort above 3 GB per query or 8 GB per run) and writes
`api/data/demand/summary.json.gz` (per SKU) and `api/data/demand/history/<product-slug>.json.gz` (weekly history per product).
The files are served only by the authenticated `/api/demand-plan`. Contract: `PAYLOAD_SCHEMA.md`.
Flags: `--dry` (byte estimates only), `--sample N`, `--cli` (use the authenticated `bq` command line instead of the client), `--out DIR`,
`--cache DIR` (keep raw query results to re-run the maths without BigQuery), `--validate FILE` (the sold-while-out-of-stock check).

Sources: sales `production.fact_all_platform_sales_report` (since Feb 2022, demand channels D2C, Amazon, Flipkart, quick commerce, other
marketplaces and EBO (own retail stores, since 31 Dec 2026); B2B / International kept in `channels90` but not in the rates), stock `production.historical_inventory_till_date_UC`
(live warehouses, from 3 May 2024, same SKU resolution and "_POxx" pack rule as `api/data/inventory_oos.sql`), item master + SKU mapping,
`production.Unicommerce_Purchase_Orders` (open PO, vendor, delivery date), `production.Unicommerce_GRN_Report` (last GRN),
`production.fact_all_platform_ads_report` (ad spend of single-product campaigns, matched by sub-category name), Shopify product tables
(size / colour options), `production.dim_product`, `public/cogs-data.json` (unit cost rate card).

## Rules implemented (see DEMAND_PLAN.md sections 2-5, 10)
- Day types per SKU, from its first sale: in stock, sold while out of stock (zero live stock but orders: inferred pre-order, counted as demand) and
  out of stock (no orders: excluded). Sale-window days (`src/config/demandSaleWindows.js`) are excluded from Now / Normal / Best.
- Now = last 30 eligible days; Normal = trimmed mean (10% each end) of the last 90; Best = 80th percentile of 15-day windows with >= 10 eligible days in
  12 months (best 7 / 15 / 30 windows with dates and the SKU's share of single-product ad spend); Forecast = Normal x damped seasonality x damped trend, with a low / high band.
- Seasonality: category x month, centred 12-month ratio, needs 18+ complete months; pre-May-2024 days have no stock history and count as in stock.
- ABC (80 / 95% of 12-month revenue, not-for-sale excluded), XYZ (weekly CV over 26 weeks), lifecycle, why-low (supply / demand / both), elasticity from clear price steps (else -1.2, estimated).
- Slow / dead: Inventory Health's rule (sub-category stock > 50 units; Dead = days of cover > 200, Slow = > 45; plus SKU-level no sale in 90 days = Dead), constants copied from `scripts/generate-inv-cache.mjs`.
- Not for sale: `isNonPushable` from `src/config/metricTargets.js`; the rows stay in the file with `notForSale: true`.
- CM1 / CM2 per unit are estimates: ASP ex-GST x (1 - 18.9% S&D) - unit cost; CM2 also deducts single-product ad spend per unit (90 days). Unit cost: rate card, `dim_product`, last PO price + COGS band, master cost + band (`costFrom` says which).

## dbt models (deploy in your dbt project; the script can then read `demand_plan_sku` instead of doing the work in JS)
- `agg_daily_sku_channel_sales.sql`: SKU x day x channel bucket units and revenue.
- `demand_daily_sku.sql`: SKU x day with stock, putaway, open PO, day type and sale-window flag. Needs the seed `demand_sale_windows.csv` (same list as `src/config/demandSaleWindows.js`).
- `demand_plan_sku.sql`: the heavy rates (Now / Normal / Best / sigma, in-stock days, sold while out of stock) per SKU. Seasonality, forecast, classes and price maths stay in the script and browser.
