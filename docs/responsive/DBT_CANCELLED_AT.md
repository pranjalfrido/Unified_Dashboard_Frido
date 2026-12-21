# dbt change: Cancelled_At on production.fact_all_platform_sales_report

Status (checked 19 Dec 2026 via `bq show --schema`, metadata only): the column **already exists** in the table: `Cancelled_At`, type `DATE`, last column. I could not check how many rows are filled (no data queries were allowed). Use the validation query at the end.

The dbt repo is not in this repo (no dbt project, `dbt_project.yml` or model file here; the only references are comments saying the table is "a dbt model", rewritten once a day, partitioned on `OrderDate`). So the SQL below is model-agnostic: put it where the model that builds `production.fact_all_platform_sales_report` reads its Shopify rows.

## Contract the dashboard route relies on
- Column name: `Cancelled_At`.
- Type: **DATE**, the cancel day in **IST** (Asia/Kolkata). `OrderDate` is already an IST DATE, so `DATE_DIFF(Cancelled_At, OrderDate, DAY)` is "days from order to cancel".
- NULL for: orders that are not cancelled, and every non-Shopify channel. NULL on a cancelled order shows as "timing unknown" on the page.
- Same value on every line of an order.
- The route (`api/_cancelTiming.js`) also accepts TIMESTAMP (it converts with `DATE(Cancelled_At, 'Asia/Kolkata')`), but DATE is what to build.

## Step 1: staging model, one row per Shopify order (compute once)
`Frido_BigQuery.Frido_Shopify_orders` is about 132 GB, unpartitioned, one row per order per Daton batch (19.3 M rows). Do not join it raw inside the fact model. Make a small staging model (view is not enough: materialise as a table or incremental) that dedupes once:

```sql
-- stg_shopify_cancelled_at  (materialized: table, or incremental on updated_at)
SELECT
  name                                         AS shopify_order_name,   -- e.g. '#1234', same value as fact.OrderId for Shopify
  DATE(cancelled_at, 'Asia/Kolkata')           AS cancelled_at_ist
FROM (
  SELECT name, cancelled_at,
    ROW_NUMBER() OVER (PARTITION BY id ORDER BY _daton_batch_runtime DESC, updated_at DESC) AS rn   -- latest batch per order
  FROM `frido-429506.Frido_BigQuery.Frido_Shopify_orders`
  -- incremental run: WHERE updated_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 3 DAY)   (full refresh: no filter)
)
WHERE rn = 1
  AND cancelled_at IS NOT NULL                 -- keep only cancelled orders: the join then only has to find these
```
Only 5 columns are read (`id`, `name`, `cancelled_at`, `updated_at`, `_daton_batch_runtime`); the heavy nested `line_items` is not touched. If the model is incremental, merge on `shopify_order_name`, and let a later batch overwrite an earlier one (an order can be cancelled after it was first loaded; an un-cancel is rare but would also come through the latest batch).

## Step 2: join in the fact model
In the final select of the model that builds the fact table, for the Shopify rows:
```sql
LEFT JOIN {{ ref('stg_shopify_cancelled_at') }} sc
       ON s.Channel = 'Shopify'
      AND sc.shopify_order_name = s.OrderId          -- confirm: fact.OrderId = Shopify `name` (see check 2 below)
...
SELECT ..., sc.cancelled_at_ist AS Cancelled_At      -- DATE, NULL when not cancelled / not Shopify
```
Notes:
- Join on `name`, not `id` (the fact table carries the order name). Names can repeat across stores/test orders: the staging model is deduped on `id`, so if one `name` could map to two ids, also dedupe the staging table on `name` (keep the latest `updated_at`) so the join cannot fan out rows. Check 3 below proves there is no fan-out.
- Do not filter on `Order_Status = 'Cancelled'` for the column: fill it whenever Shopify has a cancel date.
- No change to any other column or to the grain.

## Validation queries (run after the model rebuilds)
1. Column and type:
```sql
SELECT column_name, data_type FROM `frido-429506.production.INFORMATION_SCHEMA.COLUMNS`
WHERE table_name = 'fact_all_platform_sales_report' AND column_name = 'Cancelled_At';   -- expect DATE
```
2. Coverage: cancelled Shopify orders with and without a date, by month (should be close to 100 % with a date; the rest is the page's "timing unknown"):
```sql
SELECT FORMAT_DATE('%Y-%m', OrderDate) AS month,
  COUNT(DISTINCT IF(Cancelled_At IS NOT NULL, OrderId, NULL)) AS with_date,
  COUNT(DISTINCT IF(Cancelled_At IS NULL,     OrderId, NULL)) AS without_date
FROM `frido-429506.production.fact_all_platform_sales_report`
WHERE Channel = 'Shopify' AND Order_Status = 'Cancelled' AND OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 6 MONTH)
GROUP BY month ORDER BY month;
```
3. No fan-out, row count unchanged (run before and after the change on one month):
```sql
SELECT COUNT(*) AS n, SUM(SellingPrice_Inc_GST) AS gross
FROM `frido-429506.production.fact_all_platform_sales_report` WHERE OrderDate BETWEEN '2026-11-01' AND '2026-11-30';   -- identical before/after
```
4. Sanity of the gap (expect mostly 0 to 3, no large negatives):
```sql
SELECT DATE_DIFF(Cancelled_At, OrderDate, DAY) AS days, COUNT(DISTINCT OrderId) AS orders
FROM `frido-429506.production.fact_all_platform_sales_report`
WHERE Channel = 'Shopify' AND Order_Status = 'Cancelled' AND Cancelled_At IS NOT NULL AND OrderDate >= '2026-10-01'
GROUP BY days ORDER BY days;
```

## What happens on the dashboard
Return Analysis (desktop) and the phone card read the column automatically: `api/return-analysis.js` checks the table schema (free metadata call, no query billed, re-checked every 10 min while absent), and sets `cancelTimingAvailable`. With the column the chart shows the 0-1 / 2-4 / 5-7 / 8-10 / 10+ buckets, a grey "timing unknown" share, and the takeaway boxes. The answer cache is 30 min, so allow up to about 30 min after the dbt run.
