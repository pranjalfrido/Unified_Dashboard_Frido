# Return analysis: SQL drafts for review (NOT applied, NOT run)

Nothing here was run against BigQuery (no dry runs either) and no `api/*` file was edited. Costs are estimates from the query shape; real bytes need one `--dry_run` each after Suraj approves (a dry run bills nothing). Route for all items: `POST /api/return-analysis` (`api/return-analysis.js`).

Known from the code: the fact table is `frido-429506.production.fact_all_platform_sales_report`; every `WITH q AS (${base})` query reads it through `buildQuery()` for the date range, so each of those queries costs about the same bytes (one scan of the range). I do not know the table's size or whether `OrderDate` is its partition column, so costs are given as "x times the cost of an existing query" instead of GB.

## 1. Cancellation timing: why everything lands in 0-1 days

**Cause: the bucket is a hard-coded string, not a computed value.** In `api/return-analysis.js` the `cancelByBucket` query selects `'0-1' AS bucket`. Commit `b7052f79` (5 Sep 2026, "remove non-existent Cancelled_At column") replaced the original `CASE WHEN DATE_DIFF(DATE(Cancelled_At), OrderDate, DAY) ...` with the literal, because `fact_all_platform_sales_report` has no `Cancelled_At` column (the query returned a 500). So: not a wrong column, not an equal date; the cancel date is simply not in the table the query reads. Every cancelled order is therefore counted as "0-1 days" by construction (42,867 in the cached Dec answer).

**Where a cancel date exists:** the raw Shopify orders table `frido-429506.Frido_BigQuery.Frido_Shopify_orders` has `cancelled_at` (a TIMESTAMP) next to `created_at`, `name`, `id` (the weekly review job `scripts/weekly-review/wbr/ops.mjs` already reads it: latest batch per order via `ROW_NUMBER() OVER (PARTITION BY id ORDER BY _daton_batch_runtime DESC, updated_at DESC) = 1`). This covers D2C (Shopify) orders only, which is exactly what this card shows (`Channel = 'Shopify'`).

**Open point to verify before applying:** the join key. The fact table's `OrderId` must match either Shopify `name` (like `#1234`) or `id`. I could not check without a query. Verification (cheap, one sample): `SELECT OrderId FROM fact_all_platform_sales_report WHERE Channel='Shopify' AND OrderDate = '2026-12-01' LIMIT 10` next to `SELECT id, name FROM Frido_Shopify_orders WHERE DATE(created_at,'Asia/Kolkata') = '2026-12-01' LIMIT 10`. The draft assumes `OrderId = name`; swap to `CAST(id AS STRING)` if that is what matches.

### Proposed diff (`cancelByBucket` in `api/return-analysis.js`)
```diff
       return `WITH o AS (
           SELECT OrderId, OrderDate,
             COALESCE(NULLIF(TRIM(Category), ''), 'Others') AS category,
             COALESCE(NULLIF(TRIM(SubCategory), ''), 'Others') AS sub_category,
             ROW_NUMBER() OVER (PARTITION BY OrderId ORDER BY SellingPrice_Inc_GST DESC, SubCategory, Category) AS rn
           FROM `frido-429506.production.fact_all_platform_sales_report`
           WHERE OrderDate BETWEEN '${sixStart}' AND '${sixEnd}' AND ${shWhere}
-            AND Order_Status = 'Cancelled')
+            AND Order_Status = 'Cancelled'),
+        sc AS (
+          -- one cancel date per Shopify order: latest batch of each order, IST date
+          SELECT name AS order_id, DATE(cancelled_at, 'Asia/Kolkata') AS cancel_date
+          FROM (
+            SELECT name, cancelled_at,
+              ROW_NUMBER() OVER (PARTITION BY id ORDER BY _daton_batch_runtime DESC, updated_at DESC) AS r
+            FROM `frido-429506.Frido_BigQuery.Frido_Shopify_orders`
+            WHERE created_at >= TIMESTAMP(DATE_SUB('${sixStart}', INTERVAL 1 DAY)))
+          WHERE r = 1 AND cancelled_at IS NOT NULL)
         SELECT
           FORMAT_DATE('%b %Y', OrderDate) AS month,
           DATE_TRUNC(OrderDate, MONTH) AS month_dt,
           category,
           sub_category,
-          '0-1' AS bucket,
+          CASE
+            WHEN sc.cancel_date IS NULL THEN 'Unknown'
+            WHEN DATE_DIFF(sc.cancel_date, o.OrderDate, DAY) <= 1 THEN '0-1'
+            WHEN DATE_DIFF(sc.cancel_date, o.OrderDate, DAY) <= 4 THEN '2-4'
+            WHEN DATE_DIFF(sc.cancel_date, o.OrderDate, DAY) <= 7 THEN '5-7'
+            WHEN DATE_DIFF(sc.cancel_date, o.OrderDate, DAY) <= 10 THEN '8-10'
+            ELSE '10+'
+          END AS bucket,
           COUNT(DISTINCT OrderId) AS cancel_count
-        FROM o WHERE rn = 1
+        FROM o LEFT JOIN sc ON sc.order_id = o.OrderId WHERE rn = 1
         GROUP BY month, month_dt, category, sub_category, bucket
```
Frontend: the `Unknown` bucket must be ignored (or shown as grey) by `cancelShares()` and the stacked bars; then set `CANCEL_TIMING_AVAILABLE = true` in `src/sales/desktop/ReturnAnalysisV2.jsx` to bring back the legend, the bucket tooltip and the two takeaway boxes. Bump `CACHE_VERSION` to 12 in the route.

**Cost / runtime estimate:** the first CTE is unchanged. The new part scans `Frido_Shopify_orders` for 6 months, only 5 columns (`id`, `name`, `cancelled_at`, `created_at`, `updated_at`, `_daton_batch_runtime`; the heavy nested `line_items` is NOT read), but the table keeps one row per order per Daton batch, so it is larger than the order count suggests. The weekly review job already does this same scan (with `line_items` unnest, so heavier) for a 4-6 week range. Estimate: about the same bytes as one existing `WITH q AS (${base})` query over 6 months or less, plus about 1-3 s of runtime for the window function and join; it runs in parallel with the other 15+ queries (QUERY_CONCURRENCY = 12), so the page's wall time should move by under 2 s. Needs a dry run to confirm.

## 2a. Order counts per product, payment type and month

**Why:** the mockup's "Orders" tile and the Orders column in the payment and month tables. Today the payload has units (`qty`) only.

**Diff** (add one aggregate to each of these queries; `q` already exposes `OrderId`, see `buildQuery()`): `kpiCurrent`, `kpiPrev`, `byCategorySubCategory`, `bySkuVariant`, `byMonth`, `byPaymentType` (and `byProductTypes`, `dailyTrend` if wanted).
```diff
 byPaymentType: `WITH q AS (${base})
   SELECT COALESCE(NULLIF(TRIM(PaymentMode), ''), 'Unknown') AS payment_type,
     ${netRevenueSelectFragment('q')},
     SUM(ItemQty) AS qty,
+    COUNT(DISTINCT OrderId) AS orders,
 ...
 kpiCurrent: `WITH q AS (${base}) SELECT ${netRevenueSelectFragment('q')}, COUNT(DISTINCT OrderId) AS orders FROM q WHERE ${shWhere}`,
 kpiPrev:    `WITH q AS (${prevBase}) SELECT ${netRevenueSelectFragment('q')}, COUNT(DISTINCT OrderId) AS orders FROM q WHERE ${shWhere}`,
```
Response mapping (`withPct` and the `kpis` block): `orders: parseInt(row.orders) || 0`, `kpis.orders`, `kpis.prevOrders`. Meaning: per product / SKU an order is counted once per product it contains, so product rows add to MORE than the total (state this in the UI); payment and month rows add to the total except orders that mix payment modes (none expected).

**Cost / runtime:** no extra scan. The columns are already read by these queries (`OrderId` is in the base CTE), so bytes billed should be unchanged; `COUNT(DISTINCT)` adds CPU only (hash set per group). Runtime estimate: +0 to 1 s on the largest (`bySkuVariant`, many groups). Risk: none on existing numbers (new fields only).

## 2b. Reason change vs previous period

**Why:** the "vs prev" column of the reasons table (placeholder today).

**Diff:** duplicate the three reason queries (`returnReasons`, `exchangeReasons`, `reasonsBySubCategory`) for the previous range (`ps`, `pe` are already computed in the handler). Minimum needed for the column is the two list queries (all products); `reasonsBySubCategory` is only needed if the change should also follow the product filter.
```diff
+      prevReturnReasons: `SELECT COALESCE(NULLIF(TRIM(Customer_Return_Reason), ''), 'Unknown') AS reason,
+          COALESCE(NULLIF(TRIM(Customer_Sub_Reason), ''), 'Unknown') AS sub_reason,
+          COUNT(DISTINCT OrderId) AS count, SUM(SellingPrice_Inc_GST) AS revenue_impact
+        FROM `frido-429506.production.fact_all_platform_sales_report`
+        WHERE OrderDate BETWEEN '${ps}' AND '${pe}' AND ${shWhere}
+          AND Order_Status IN ('RTO', 'Return', 'CIR')
+          AND Customer_Return_Reason IS NOT NULL AND TRIM(Customer_Return_Reason) != ''
+        GROUP BY reason, sub_reason`,
+      prevExchangeReasons: /* the exchangeReasons query with '${ps}' / '${pe}' */,
```
Response: `prevReturnReasons`, `prevExchangeReasons` (same shape as the current ones). Frontend: the page already groups reasons; the column shows the change in share (points) = share now - share previous, using the same canonical reason names (`canonReason`). Because the previous period is as immature as the current one is not (it is older), shares move with maturity: label it "vs previous period" as the rest of the page does.

**Cost / runtime:** 2 more queries, each the same shape and about the same bytes as the current-range reason queries (same length of range, raw fact table, 5 columns). The route runs about 17 queries today, so this adds about 10-12% to bytes billed per cold request; wall time unchanged if concurrency allows (12 slots; today's 17 queries already queue), worst case +1 query round of a few seconds. Cached for 30 minutes like the rest. Also affects the hourly pre-built `public/return-analysis-data.json` job (the job that writes it): one more pair of queries per prebuilt view.

## 2c. Previous period's daily total return % (the grey dashed line)

**Why:** today the chart shows a flat dashed line at the previous period's whole-period total because only `kpis.prevReturnPct` exists.

**Diff:** one query, the existing `dailyTrend` on the previous base (`prevBase` is already built in the handler):
```diff
+      prevDailyTrend: `WITH q AS (${prevBase})
+        SELECT CAST(OrderDate AS STRING) AS date, ${netRevenueSelectFragment('q')},
+          SUM(ItemQty) AS qty
+        FROM q WHERE ${shWhere}
+        GROUP BY date ORDER BY date`,
```
Response: `prevDailyTrend: rows.map(withPct...)` in the same shape as `dailyTrend`. Frontend (`ReturnChartV2` gets `prevRows`): plot day i of the previous period against day i of this one (same length by construction); keep the flat line as the fallback when the field is missing.

**Cost / runtime:** one more query over the previous range with the same grouping as `dailyTrend`: bytes about equal to `kpiPrev` (it scans the same rows). Option to make it free: derive `kpiPrev` from the sum of `prevDailyTrend` rows and drop that query (the sums are identical; I checked that for the current period in the vitest reconciliation), net bytes unchanged. Recommended only after a parity run, because it touches an existing number's source. Runtime +0 to 1 s in parallel.

## Not drafted (left as placeholders, as asked)
6-month per-product trend; exact reason x category order counts; owners for RTO / cancel reasons.
