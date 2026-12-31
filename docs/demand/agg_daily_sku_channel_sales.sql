-- dbt model: agg_daily_sku_channel_sales  (PROPOSED - not created; deploy in the dbt project, dataset production)
-- One row per master SKU x order date x channel bucket: units ordered and revenue. Source of the demand history for
-- Inventory > Demand planning (same logic as scripts/generate-demand-plan.mjs, SQL_SALES).
-- Units = ordered units excluding Cancelled and Credit Note lines. Revenue = SellingPrice_Inc_GST (line total).
-- Channel bucket: D2C (Shopify), Amazon, Flipkart, QC (Blinkit/Zepto/Instamart), Mkt (other marketplaces), B2B (offline_sales),
--                 EBO (Retail), Intl (International). Demand channels = D2C, Amazon, Flipkart, QC, Mkt, EBO (EBO added 31 Dec 2026; B2B and Intl stay separate).
{{ config(materialized='incremental', unique_key=['sku_key', 'order_date', 'channel_bucket'], partition_by={'field': 'order_date', 'data_type': 'date'}, cluster_by=['sku_key']) }}

WITH f AS (
  SELECT
    REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[\s_]+', '') AS sku_key,
    OrderDate AS order_date,
    CASE
      WHEN Channel = 'Shopify' THEN 'D2C'
      WHEN Channel = 'Amazon' THEN 'Amazon'
      WHEN Channel = 'Flipkart' THEN 'Flipkart'
      WHEN Channel IN ('Blinkit', 'Zepto', 'Instamart') THEN 'QC'
      WHEN Channel = 'offline_sales' THEN 'B2B'
      WHEN Channel = 'Retail' THEN 'EBO'
      WHEN Channel = 'International' THEN 'Intl'
      WHEN Channel_Group = 'Marketplace' THEN 'Mkt'
      WHEN Channel_Group = 'D2C' THEN 'D2C'
      ELSE 'B2B'
    END AS channel_bucket,
    ItemQty AS qty,
    SellingPrice_Inc_GST AS revenue_inc_gst
  FROM {{ ref('fact_all_platform_sales_report') }}
  WHERE masterskucode IS NOT NULL AND TRIM(masterskucode) != '' AND ItemQty > 0
    AND IFNULL(Order_Status, '') NOT IN ('Cancelled', 'Credit Note')
    {% if is_incremental() %} AND OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 45 DAY) {% endif %}
)
SELECT sku_key, order_date, channel_bucket,
       SUM(qty) AS units,
       SUM(revenue_inc_gst) AS revenue_inc_gst,
       SUM(IF(revenue_inc_gst > 0, qty, 0)) AS priced_units
FROM f GROUP BY sku_key, order_date, channel_bucket
