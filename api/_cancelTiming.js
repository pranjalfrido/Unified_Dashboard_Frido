// Cancellation timing (Return Analysis > "Cancellations by days after order").
// The fact table only gets a Cancelled_At column once the dbt change in docs/responsive/DBT_CANCELLED_AT.md
// is live. Until then the route keeps the old behaviour (every cancellation in '0-1', timing hidden).
// Not a serverless function (underscore prefix), same as _bq.js.

const FACT = { project: 'frido-429506', dataset: 'production', table: 'fact_all_platform_sales_report' }
const TTL_ABSENT = 10 * 60 * 1000 // re-check often while the column is missing, so it is picked up soon after dbt adds it
const TTL_PRESENT = 6 * 60 * 60 * 1000
let memo = null // { at, info }

// Free metadata call (tables.get): no query, no bytes billed. Returns { present, type } for Cancelled_At.
export async function getCancelledAtColumn(bq, now = Date.now()) {
  if (memo && now - memo.at < (memo.info.present ? TTL_PRESENT : TTL_ABSENT)) return memo.info
  let info = { present: false, type: null }
  try {
    const [meta] = await bq.dataset(FACT.dataset, { projectId: FACT.project }).table(FACT.table).getMetadata()
    const f = (meta?.schema?.fields || []).find(x => String(x.name).toLowerCase() === 'cancelled_at')
    if (f) info = { present: true, type: String(f.type || '').toUpperCase() }
  } catch (e) {
    console.error('[return-analysis] cancelled_at metadata check failed:', e.message)
    if (memo) return memo.info // keep the last known answer on a transient failure
  }
  memo = { at: now, info }
  return info
}
export function _resetCancelledAtMemo() { memo = null }

// SQL expression: the IST cancel DATE of a row. DATE column as is; TIMESTAMP/DATETIME converted to an IST date.
export function cancelDateExpr(type) {
  const t = String(type || '').toUpperCase()
  if (t === 'DATE') return 'Cancelled_At'
  if (t === 'DATETIME') return 'DATE(Cancelled_At)'
  return `DATE(Cancelled_At, 'Asia/Kolkata')`
}

// The cancelByBucket query. col = { present, type }. Absent: the previous query, unchanged ('0-1' for all).
export function cancelByBucketSQL({ sixStart, sixEnd, shWhere, col }) {
  const present = !!col?.present
  const bucket = present
    ? `CASE
            WHEN cancel_date IS NULL THEN 'Unknown'
            WHEN DATE_DIFF(cancel_date, OrderDate, DAY) <= 1 THEN '0-1'
            WHEN DATE_DIFF(cancel_date, OrderDate, DAY) <= 4 THEN '2-4'
            WHEN DATE_DIFF(cancel_date, OrderDate, DAY) <= 7 THEN '5-7'
            WHEN DATE_DIFF(cancel_date, OrderDate, DAY) <= 10 THEN '8-10'
            ELSE '10+'
          END`
    : `'0-1'`
  // Each cancelled order is counted once, under its main product (its highest-value line); an order's
  // cancel date is the same on every line, so MAX over the order's lines is safe.
  return `WITH o AS (
          SELECT OrderId, OrderDate,
            COALESCE(NULLIF(TRIM(Category), ''), 'Others') AS category,
            COALESCE(NULLIF(TRIM(SubCategory), ''), 'Others') AS sub_category,${present ? `
            ${cancelDateExpr(col.type)} AS cancel_date,` : ''}
            ROW_NUMBER() OVER (PARTITION BY OrderId ORDER BY SellingPrice_Inc_GST DESC, SubCategory, Category) AS rn
          FROM \`${FACT.project}.${FACT.dataset}.${FACT.table}\`
          WHERE OrderDate BETWEEN '${sixStart}' AND '${sixEnd}' AND ${shWhere}
            AND Order_Status = 'Cancelled')
        SELECT
          FORMAT_DATE('%b %Y', OrderDate) AS month,
          DATE_TRUNC(OrderDate, MONTH) AS month_dt,
          category,
          sub_category,
          ${bucket} AS bucket,
          COUNT(DISTINCT OrderId) AS cancel_count
        FROM o WHERE rn = 1
        GROUP BY month, month_dt, category, sub_category, bucket
        ORDER BY month_dt, category, sub_category, bucket`
}
