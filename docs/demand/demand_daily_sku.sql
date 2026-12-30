-- dbt model: demand_daily_sku  (PROPOSED - not created)
-- One row per master SKU x day since the first stock snapshot (3 May 2024): units, live-warehouse stock, putaway, open PO,
-- the day type and the sale-window flag. Drives every rate in demand_plan_sku. Same rules as scripts/generate-demand-plan.mjs:
--   in_stock       live-warehouse units (x pack qty of "_POxx") > 0 on that day's snapshot
--   day_type       'in_stock' | 'sold_while_oos' (zero stock but orders = inferred pre-order) | 'oos' (zero stock, no orders: excluded from every rate)
--   is_sale_window the day falls in a sale event (seed demand_sale_windows = src/config/demandSaleWindows.js): excluded from Now / Normal / Best
{{ config(materialized='table', partition_by={'field': 'd', 'data_type': 'date'}, cluster_by=['sku_key']) }}

WITH live AS (SELECT DISTINCT Facility FROM {{ source('inventory_sales_allocation', 'facility_master') }} WHERE FCs_Status_for_Invt = 'Live'),
sku_map AS (
  SELECT REGEXP_REPLACE(UPPER(TRIM(productid)), r'[\s_]+', '') k, ANY_VALUE(REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[\s_]+', '')) master
  FROM {{ source('sharepoint_to_gcp', 'Frido_Item_Master__productid_sku_mapping') }}
  WHERE TRIM(masterskucode) NOT IN ('', 'not found') GROUP BY 1),
inv AS (
  SELECT h.inventory_date AS d,
         COALESCE(m.master, REGEXP_REPLACE(UPPER(TRIM(SPLIT(SPLIT(h.ItemSkuCode, '_')[OFFSET(0)], '-raw')[OFFSET(0)])), r'[\s_]+', '')) AS sku_key,
         (COALESCE(h.Inventory, 0) + COALESCE(h.InventoryBlocked, 0)) * COALESCE(SAFE_CAST(REGEXP_EXTRACT(UPPER(h.ItemSkuCode), r'P[O0][_\s]*(\d+)') AS INT64), 1) AS units,
         COALESCE(h.PutawayPending, 0) AS putaway, COALESCE(h.OpenPurchase, 0) AS open_po
  FROM {{ source('production', 'historical_inventory_till_date_UC') }} h
  JOIN live USING (Facility)
  LEFT JOIN sku_map m ON m.k = REGEXP_REPLACE(UPPER(TRIM(SPLIT(SPLIT(h.ItemSkuCode, '_')[OFFSET(0)], '-raw')[OFFSET(0)])), r'[\s_]+', '')
  WHERE h.inventory_date >= '2024-05-01' AND NOT REGEXP_CONTAINS(UPPER(h.ItemSkuCode), r'COUP|DFA')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY h.inventory_date, h.Facility, h.ItemSkuCode ORDER BY h.Updated DESC) = 1),
stock AS (SELECT sku_key, d, SUM(units) units, SUM(putaway) putaway, SUM(open_po) open_po FROM inv WHERE sku_key != '' GROUP BY 1, 2),
sales AS (
  SELECT sku_key, order_date AS d,
         SUM(IF(channel_bucket IN ('D2C', 'Amazon', 'Flipkart', 'QC', 'Mkt'), units, 0)) AS demand_units,
         SUM(units) AS all_units,
         SUM(IF(channel_bucket IN ('D2C', 'Amazon', 'Flipkart', 'QC', 'Mkt'), revenue_inc_gst, 0)) AS demand_revenue,
         SUM(IF(channel_bucket IN ('D2C', 'Amazon', 'Flipkart', 'QC', 'Mkt') AND revenue_inc_gst > 0, units, 0)) AS priced_units
  FROM {{ ref('agg_daily_sku_channel_sales') }} GROUP BY 1, 2),
first_sale AS (SELECT sku_key, MIN(d) first_sale_date FROM sales GROUP BY 1),
grid AS (  -- every SKU x snapshot day from its first sale (or first stock) on
  SELECT s.sku_key, c.d FROM (SELECT DISTINCT sku_key FROM stock UNION DISTINCT SELECT sku_key FROM sales) s
  JOIN (SELECT DISTINCT d FROM stock) c ON TRUE
  LEFT JOIN first_sale f USING (sku_key)
  WHERE c.d >= COALESCE(f.first_sale_date, c.d))
SELECT g.sku_key, g.d,
       COALESCE(st.units, 0) AS stock_units, COALESCE(st.putaway, 0) AS putaway, COALESCE(st.open_po, 0) AS open_po,
       COALESCE(sa.demand_units, 0) AS demand_units, COALESCE(sa.all_units, 0) AS all_units,
       COALESCE(sa.demand_revenue, 0) AS demand_revenue, COALESCE(sa.priced_units, 0) AS priced_units,
       COALESCE(st.units, 0) > 0 AS in_stock,
       CASE WHEN COALESCE(st.units, 0) > 0 THEN 'in_stock' WHEN COALESCE(sa.demand_units, 0) > 0 THEN 'sold_while_oos' ELSE 'oos' END AS day_type,
       EXISTS (SELECT 1 FROM {{ ref('demand_sale_windows') }} sw WHERE g.d BETWEEN CAST(sw.start AS DATE) AND CAST(sw.end AS DATE)) AS is_sale_window
FROM grid g
LEFT JOIN stock st USING (sku_key, d)
LEFT JOIN sales sa USING (sku_key, d)
