-- dbt model: demand_plan_sku  (PROPOSED - not created)
-- One row per master SKU with the planning inputs of Inventory > Demand planning (the browser does the order maths).
-- Rates are units/day on ELIGIBLE days only: day_type in ('in_stock', 'sold_while_oos') and not is_sale_window.
--   now     avg of the last 30 eligible days          normal  trimmed mean (10% each end) of the last 90 eligible days
--   best    80th percentile of 15-day windows (>= 10 eligible days) in the last 12 months
--   sigma   std dev of the last 90 eligible days      in_stock_days_90 / sold_while_oos_90 / backlog_30  (inferred pre-orders)
-- Seasonality, forecast, ABC/XYZ, lifecycle, elasticity, CM1/CM2 and slow/dead are applied exactly as scripts/generate-demand-plan.mjs does
-- (see docs/demand/README.md); only the heavy aggregation is shown here, so the nightly script can be replaced by reading this table.
{{ config(materialized='table', cluster_by=['sku_key']) }}

WITH d AS (SELECT * FROM {{ ref('demand_daily_sku') }}),
el AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY sku_key ORDER BY d DESC) AS rn
  FROM d WHERE day_type IN ('in_stock', 'sold_while_oos') AND NOT is_sale_window),
win15 AS (
  SELECT sku_key, d,
         SAFE_DIVIDE(SUM(demand_units) OVER w, COUNT(*) OVER w) AS rate15, COUNT(*) OVER w AS n15
  FROM el
  WINDOW w AS (PARTITION BY sku_key ORDER BY UNIX_DATE(d) RANGE BETWEEN 14 PRECEDING AND CURRENT ROW)),
best AS (
  SELECT sku_key, APPROX_QUANTILES(rate15, 100)[OFFSET(80)] AS best_rate
  FROM win15 WHERE n15 >= 10 AND d >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 365 DAY) GROUP BY 1),
trim AS (
  SELECT sku_key, demand_units, NTILE(10) OVER (PARTITION BY sku_key ORDER BY demand_units) AS dec FROM el WHERE rn <= 90),
today AS (SELECT sku_key, stock_units, putaway, open_po FROM d QUALIFY ROW_NUMBER() OVER (PARTITION BY sku_key ORDER BY d DESC) = 1),
agg AS (
  SELECT sku_key,
    AVG(IF(rn <= 30, demand_units, NULL)) AS rate_now,
    STDDEV(IF(rn <= 90, demand_units, NULL)) AS sigma,
    MIN(IF(demand_units > 0, d, NULL)) AS first_sale
  FROM el GROUP BY 1),
cnt AS (
  SELECT sku_key,
    COUNTIF(in_stock) AS in_stock_days_90,
    SUM(IF(day_type = 'sold_while_oos', demand_units, 0)) AS sold_while_oos_90
  FROM d WHERE d > DATE_SUB((SELECT MAX(d) FROM d), INTERVAL 90 DAY) GROUP BY 1)
SELECT a.sku_key, a.rate_now,
       (SELECT AVG(demand_units) FROM trim t WHERE t.sku_key = a.sku_key AND t.dec BETWEEN 2 AND 9) AS rate_normal,
       b.best_rate, a.sigma, a.first_sale,
       c.in_stock_days_90, c.sold_while_oos_90,
       t.stock_units, t.putaway, t.open_po
FROM agg a LEFT JOIN best b USING (sku_key) LEFT JOIN cnt c USING (sku_key) LEFT JOIN today t USING (sku_key)
