import { getBQ, requestTimer, runQueriesLimited } from './_bq.js'
import { getPool } from './_db.js'
import { respCached } from './_respCache.js'

// All queries use fact_all_platform_sales_report filtered to Shopify
const TBL = '`frido-429506.production.fact_all_platform_sales_report`'

// Small in-memory cache for all-time queries that only depend on the end date (Repurchase due, C9).
// Lives as long as the server / function instance; 6 h so a new day's orders show up.
const DUE_CACHE = new Map()
const DUE_TTL_MS = 6 * 60 * 60 * 1000
function cachedByKey(key, fn) {
  const hit = DUE_CACHE.get(key)
  if (hit && Date.now() - hit.at < DUE_TTL_MS) return hit.promise
  const promise = fn().catch(err => { DUE_CACHE.delete(key); throw err })
  DUE_CACHE.set(key, { at: Date.now(), promise })
  return promise
}

// Cross-sell totals from EVERY first → second pair (C5, Suraj 27 Oct; the query used to stop at 500
// rows, which left ~35% of customers out of the lift maths). Category grain in full (small); sub-
// category grain with the 8 biggest sub-categories by volume kept and the rest as 'Other' (the same
// top-8 rule the heatmap uses), so the payload stays small.
function crossSellTotals(rows) {
  const add = (m, f, s, n) => { const k = `${f}|||${s}`; m.set(k, (m.get(k) || 0) + n) }
  const cat = new Map()
  rows.forEach(r => { if (r.firstCategory && r.secondCategory) add(cat, r.firstCategory, r.secondCategory, r.customers) })
  const vol = {}
  rows.forEach(r => {
    if (r.firstSubCategory) vol[r.firstSubCategory] = (vol[r.firstSubCategory] || 0) + r.customers
    if (r.secondSubCategory) vol[r.secondSubCategory] = (vol[r.secondSubCategory] || 0) + r.customers
  })
  const top = new Set(Object.entries(vol).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k))
  const sub = new Map()
  rows.forEach(r => {
    if (!r.firstSubCategory || !r.secondSubCategory) return
    add(sub, top.has(r.firstSubCategory) ? r.firstSubCategory : 'Other', top.has(r.secondSubCategory) ? r.secondSubCategory : 'Other', r.customers)
  })
  const out = (m, fk, sk) => [...m.entries()].map(([k, customers]) => { const [f, s] = k.split('|||'); return { [fk]: f, [sk]: s, customers } })
  return { cat: out(cat, 'firstCategory', 'secondCategory'), sub: out(sub, 'firstSubCategory', 'secondSubCategory'), subTop: [...top] }
}

async function handler(req, res) {
  const timer = requestTimer('customer')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { start, end } = req.body || {}
  if (!start || !end) return res.status(400).json({ error: 'start and end required' })

  try {
    const bq = getBQ()
    const run = q => bq.query({ query: q, maximumBytesBilled: '10000000000' }).then(([rows]) => rows)
    const s = start, e = end
    // prev period: same duration immediately before
    const ms = new Date(s).getTime(), me = new Date(e).getTime()
    const dur = me - ms
    const ps = new Date(ms - dur - 86400000).toISOString().slice(0, 10)
    const pe = new Date(ms - 86400000).toISOString().slice(0, 10)
    // Mature-window return rate (same RATE_COVERAGE_FLOOR/rollingStart/rollingEnd convention as
    // api/bq.js's shReturnRateMature etc.) — orders in the last 14 days haven't fully settled their
    // RTO/CIR/Cancelled status yet, so net_revenue below must NOT deduct those flags directly off
    // recent orders (confirmed bug 2026-10-22: this silently overstated net_revenue for any recent
    // date range, since an order that will eventually turn out RTO'd/cancelled still reads as
    // "clean" until Order_Status settles — the same bug class D2C/EBO had before the resolved-engine
    // fix). Immature orders instead get this rolling 30-day rate applied to their revenue.
    const todayD = new Date()
    const matureEndD = new Date(todayD); matureEndD.setDate(matureEndD.getDate() - 14)
    const matureEnd = matureEndD.toISOString().slice(0, 10)
    const rollingStartD = new Date(matureEndD); rollingStartD.setDate(rollingStartD.getDate() - 29)
    const rollingStart = rollingStartD.toISOString().slice(0, 10)

    const queries = {

      // Q1 — KPIs for the selected period (Shopify only)
      kpis: `WITH first_dates AS (
  SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId
),
mature_rate AS (
  SELECT SAFE_DIVIDE(
    SUM(CASE WHEN LOWER(Order_Status) IN ('rto','rto initiated','rto delivered','cir return','cir','cancelled','cancel') THEN SellingPrice_Exc_GST ELSE 0 END),
    SUM(SellingPrice_Exc_GST)
  ) AS return_rate
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND DATE(OrderDate) BETWEEN '${rollingStart}' AND '${matureEnd}'
    AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
),
period AS (
  SELECT o.CustomerId, o.OrderId, DATE(o.OrderDate) AS order_date,
    o.SellingPrice_Inc_GST AS rev_inc, o.SellingPrice_Exc_GST AS rev_exc,
    o.voucher_code,
    CASE WHEN LOWER(o.Order_Status) IN ('rto','rto initiated','rto delivered') THEN 1 ELSE 0 END AS is_rto,
    CASE WHEN LOWER(o.Order_Status) IN ('cir return','cir') THEN 1 ELSE 0 END AS is_cir,
    CASE WHEN LOWER(o.Order_Status) IN ('cancelled','cancel') THEN 1 ELSE 0 END AS is_cancelled,
    DATE(o.OrderDate) <= DATE('${matureEnd}') AS is_mature,
    f.first_date
  FROM ${TBL} o
  JOIN first_dates f USING (CustomerId)
  WHERE o.Channel = 'Shopify'
    AND DATE(o.OrderDate) BETWEEN '${s}' AND '${e}'
    AND o.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(o.OrderId AS STRING), r'_EX')

),
order_agg AS (
  SELECT OrderId, first_date,
    SUM(rev_inc) AS order_rev_inc,
    SUM(rev_exc) AS order_rev_exc,
    MAX(is_rto) AS is_rto,
    MAX(is_cir) AS is_cir,
    MAX(is_cancelled) AS is_cancelled,
    MAX(is_mature) AS is_mature,
    ANY_VALUE(CustomerId) AS CustomerId,
    ANY_VALUE(voucher_code) AS voucher_code
  FROM period
  GROUP BY OrderId, first_date
)
SELECT
  COUNT(DISTINCT CustomerId) AS total_customers,
  COUNT(DISTINCT CASE WHEN first_date BETWEEN DATE('${s}') AND DATE('${e}') THEN CustomerId END) AS new_customers,
  COUNT(DISTINCT CASE WHEN first_date < DATE('${s}') THEN CustomerId END) AS returning_customers,
  COUNT(DISTINCT OrderId) AS total_orders,
  ROUND(SUM(order_rev_inc), 0) AS gross_sales,
  ROUND(SUM(order_rev_exc), 0) AS gross_exc_gst,
  ROUND(SAFE_DIVIDE(SUM(order_rev_inc), COUNT(DISTINCT OrderId)), 0) AS aov,
  ROUND(SUM(CASE WHEN first_date < DATE('${s}') THEN order_rev_inc ELSE 0 END), 0) AS repeat_revenue,
  -- Mature orders: real RTO/CIR/Cancelled deduction (settled, trustworthy). Immature orders (last
  -- 14 days): Order_Status hasn't settled, so apply the rolling 30-day return rate to revenue
  -- instead of the live (incomplete) flags — same fix class as D2C/EBO's resolved-engine rollout.
  ROUND(
    SUM(CASE WHEN is_mature THEN
      order_rev_exc
      - CASE WHEN is_rto = 1 THEN order_rev_exc ELSE 0 END
      - CASE WHEN is_cir = 1 THEN order_rev_exc ELSE 0 END
      - CASE WHEN is_cancelled = 1 THEN order_rev_exc ELSE 0 END
    ELSE order_rev_exc * (1 - COALESCE((SELECT return_rate FROM mature_rate), 0)) END)
  , 0) AS net_revenue,
  COUNT(DISTINCT CASE WHEN voucher_code IS NOT NULL AND TRIM(voucher_code) != '' THEN OrderId END) AS discounted_orders,
  COUNT(DISTINCT CASE WHEN voucher_code IS NULL OR TRIM(voucher_code) = '' THEN OrderId END) AS non_discounted_orders
FROM order_agg`,

      // Q2 — daily new vs repeat (frontend aggregates to weekly/monthly)
      monthly: `WITH first_dates AS (
  SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId
),
period AS (
  SELECT o.CustomerId, o.OrderId, DATE(o.OrderDate) AS order_date,
    o.SellingPrice_Inc_GST AS rev, o.SellingPrice_Exc_GST AS rev_exc, f.first_date
  FROM ${TBL} o
  JOIN first_dates f USING (CustomerId)
  WHERE o.Channel = 'Shopify'
    AND DATE(o.OrderDate) BETWEEN '${s}' AND '${e}'
    AND o.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(o.OrderId AS STRING), r'_EX')
   
)
SELECT
  CAST(order_date AS STRING) AS day,
  COUNT(DISTINCT CustomerId) AS customers_acquired,
  COUNT(DISTINCT OrderId) AS total_orders,
  ROUND(SUM(rev), 0) AS gross_sales,
  ROUND(SUM(rev_exc), 0) AS gross_sales_exc,
  ROUND(SUM(CASE WHEN first_date < DATE('${s}') THEN rev ELSE 0 END), 0) AS repeat_revenue,
  ROUND(SUM(CASE WHEN first_date BETWEEN DATE('${s}') AND DATE('${e}') THEN rev ELSE 0 END), 0) AS new_revenue,
  COUNT(DISTINCT CASE WHEN first_date BETWEEN DATE('${s}') AND DATE('${e}') THEN CustomerId END) AS new_customers,
  COUNT(DISTINCT CASE WHEN first_date < DATE('${s}') THEN CustomerId END) AS repeat_customers,
  COUNT(DISTINCT CASE WHEN first_date BETWEEN DATE('${s}') AND DATE('${e}') THEN OrderId END) AS new_orders,
  COUNT(DISTINCT CASE WHEN first_date < DATE('${s}') THEN OrderId END) AS repeat_orders
FROM period
GROUP BY day
ORDER BY day`,

      // Q3 — cohort retention (all-time, last 18 months of cohorts) with revenue
      cohort: `WITH first_orders AS (
  SELECT CustomerId, DATE_TRUNC(MIN(DATE(OrderDate)), MONTH) AS cohort_month
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId
),
all_orders AS (
  SELECT CustomerId, DATE_TRUNC(DATE(OrderDate), MONTH) AS order_month,
    COUNT(DISTINCT OrderId) AS order_count,
    SUM(SellingPrice_Exc_GST) AS revenue
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId, order_month
),
cohort_data AS (
  SELECT f.cohort_month,
    DATE_DIFF(a.order_month, f.cohort_month, MONTH) AS cohort_index,
    COUNT(DISTINCT a.CustomerId) AS customers,
    ROUND(SUM(a.revenue), 0) AS revenue
  FROM first_orders f
  JOIN all_orders a USING (CustomerId)
  WHERE f.cohort_month >= '2024-01-01'
    AND f.cohort_month <= DATE_TRUNC(DATE('${e}'), MONTH)
    AND DATE_DIFF(a.order_month, f.cohort_month, MONTH) BETWEEN 0 AND 54
  GROUP BY cohort_month, cohort_index
)
SELECT FORMAT_DATE('%Y-%m', cohort_month) AS cohort_month, cohort_index, customers, revenue
FROM cohort_data
ORDER BY cohort_month, cohort_index`,

      // Q4 — first vs second purchase cross-sell (revenue-weighted category per order)
      crossSell: `WITH
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name, Sub_category
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
order_items AS (
  SELECT
    CustomerId, OrderId,
    MIN(OrderDate) AS order_date,
    COALESCE(pm.masterskucode, CAST(t.masterskucode AS STRING)) AS masterskucode,
    SUM(t.SellingPrice_Exc_GST) AS item_rev
  FROM ${TBL} t
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
  GROUP BY CustomerId, OrderId, COALESCE(pm.masterskucode, CAST(t.masterskucode AS STRING))
),
order_top_item AS (
  -- pick the highest-revenue SKU per order to represent the order's category
  SELECT CustomerId, OrderId, MIN(order_date) AS order_date, masterskucode
  FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY CustomerId, OrderId ORDER BY item_rev DESC, masterskucode) AS rn
    FROM order_items
  ) sub
  WHERE rn = 1
  GROUP BY CustomerId, OrderId, masterskucode
),
order_with_rank AS (
  SELECT
    o.CustomerId, o.OrderId, o.order_date,
    ROW_NUMBER() OVER (PARTITION BY o.CustomerId ORDER BY o.order_date, o.OrderId) AS rn,
    o.masterskucode
  FROM order_top_item o
),
fp AS (
  SELECT r.CustomerId, im.Category_Name AS first_category, im.Sub_category AS first_sub_category
  FROM order_with_rank r
  LEFT JOIN item_master im ON r.masterskucode = im.sku
  WHERE r.rn = 1
),
sp AS (
  SELECT r.CustomerId, im.Category_Name AS second_category, im.Sub_category AS second_sub_category
  FROM order_with_rank r
  LEFT JOIN item_master im ON r.masterskucode = im.sku
  WHERE r.rn = 2
)
SELECT
  fp.first_category, fp.first_sub_category,
  sp.second_category, sp.second_sub_category,
  COUNT(DISTINCT fp.CustomerId) AS customers
FROM fp
JOIN sp USING (CustomerId)
WHERE fp.first_category IS NOT NULL AND sp.second_category IS NOT NULL
GROUP BY first_category, first_sub_category, second_category, second_sub_category
HAVING COUNT(DISTINCT fp.CustomerId) > 0
ORDER BY customers DESC`, // every pair (C5): the totals use all of them; only the display list is cut to 500 below

      // Q5 â€” RFM segments (trailing 12 months up to end date)
      rfm: `WITH customer_stats AS (
  SELECT
    CustomerId,
    DATE_DIFF(DATE('${e}'), MAX(DATE(OrderDate)), DAY) AS recency_days,
    COUNT(DISTINCT OrderId) AS frequency,
    ROUND(SUM(SellingPrice_Exc_GST), 0) AS monetary
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) > DATE_SUB(DATE('${e}'), INTERVAL 365 DAY)
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
),
scored AS (
  SELECT *,
    CASE WHEN recency_days <= 30 THEN 5 WHEN recency_days <= 60 THEN 4 WHEN recency_days <= 90 THEN 3 WHEN recency_days <= 180 THEN 2 ELSE 1 END AS r_score,
    CASE WHEN frequency >= 5 THEN 5 WHEN frequency >= 4 THEN 4 WHEN frequency >= 3 THEN 3 WHEN frequency >= 2 THEN 2 ELSE 1 END AS f_score,
    CASE WHEN monetary >= 10000 THEN 5 WHEN monetary >= 5000 THEN 4 WHEN monetary >= 2000 THEN 3 WHEN monetary >= 1000 THEN 2 ELSE 1 END AS m_score
  FROM customer_stats
),
segmented AS (
  SELECT *,
    CASE
      WHEN r_score >= 4 AND f_score >= 4 THEN 'Champions'
      WHEN r_score >= 3 AND f_score >= 3 THEN 'Loyal Customers'
      WHEN r_score >= 4 AND f_score <= 2 THEN 'Recent Users'
      WHEN r_score >= 3 AND m_score >= 3 THEN 'Potential Loyalists'
      WHEN r_score <= 2 AND f_score >= 3 THEN 'Cannot Lose Them'
      WHEN r_score <= 2 AND f_score >= 2 THEN 'Hibernating'
      -- C6 (Suraj 27 Oct): bought 61-90 days ago, low frequency, under 2,000 (fell through to the ELSE)
      WHEN r_score = 3 THEN 'About To Sleep'
      WHEN monetary >= 5000 THEN 'Others'
      ELSE 'Hibernating'
    END AS segment
  FROM scored
)
SELECT segment,
  COUNT(*) AS customers,
  ROUND(SUM(monetary), 0) AS total_revenue,
  ROUND(AVG(monetary), 0) AS avg_revenue,
  ROUND(AVG(frequency), 2) AS avg_frequency,
  ROUND(AVG(recency_days), 0) AS avg_recency
FROM segmented
GROUP BY segment
ORDER BY total_revenue DESC`,

      // Q6 â€” purchase frequency distribution (all-time)
      freqDist: `WITH freq AS (
  SELECT CustomerId, COUNT(DISTINCT OrderId) AS orders
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
)
SELECT
  CASE WHEN orders = 1 THEN 'Very Low (1 Order)' WHEN orders = 2 THEN 'Low (2 Orders)' WHEN orders = 3 THEN 'Medium (3 Orders)' WHEN orders BETWEEN 4 AND 5 THEN 'High (4-5 Orders)' ELSE 'Very High (5+ Orders)' END AS frequency_label,
  COUNT(*) AS customers,
  ROUND(SUM(orders), 0) AS total_orders
FROM freq
GROUP BY frequency_label
ORDER BY MIN(orders)`,

      // Q7 â€” monetary distribution (all-time)
      monetaryDist: `WITH customer_ltv AS (
  SELECT CustomerId, ROUND(SUM(SellingPrice_Inc_GST), 0) AS monetary
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
)
SELECT
  CASE WHEN monetary < 2000 THEN '0-2K' WHEN monetary < 5000 THEN '2K-5K' WHEN monetary < 10000 THEN '5K-10K' WHEN monetary < 50000 THEN '10K-50K' ELSE '50K+' END AS bucket,
  COUNT(*) AS customers,
  ROUND(SUM(monetary), 0) AS total_revenue,
  ROUND(AVG(monetary), 0) AS avg_revenue
FROM customer_ltv
GROUP BY bucket
ORDER BY MIN(monetary)`,

      // Q8 — inactivity buckets as of the end date (C1, Suraj 27 Oct): only orders up to the end
      // date count, so a past range no longer puts customers who ordered after it into "Active"
      inactivity: `WITH last_purchase AS (
  SELECT CustomerId, MAX(DATE(OrderDate)) AS last_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
)
SELECT
  CASE WHEN DATE_DIFF(DATE('${e}'), last_date, DAY) < 30 THEN 'Active (<30 Days)' WHEN DATE_DIFF(DATE('${e}'), last_date, DAY) < 60 THEN 'Inactive 30-59 Days' WHEN DATE_DIFF(DATE('${e}'), last_date, DAY) < 90 THEN 'Inactive 60-89 Days' ELSE 'Inactive 90+ Days' END AS bucket,
  COUNT(*) AS customers
FROM last_purchase
GROUP BY bucket
ORDER BY MIN(DATE_DIFF(DATE('${e}'), last_date, DAY))`,

      // Q9 — discount distribution using actual Listing_Price & Discount columns (Shopify only)
      discountDist: `WITH
first_dates AS (
  SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId
),
order_agg AS (
  SELECT
    o.OrderId, o.CustomerId,
    ANY_VALUE(f.first_date) AS first_date,
    SUM(o.SellingPrice_Exc_GST) AS order_rev_exc,
    SUM(o.Listing_Price) AS total_listing,
    SUM(o.Discount) AS total_discount
  FROM ${TBL} o
  JOIN first_dates f USING (CustomerId)
  WHERE o.Channel = 'Shopify'
    AND DATE(o.OrderDate) BETWEEN '${s}' AND '${e}'
    AND o.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(o.OrderId AS STRING), r'_EX')
   
  GROUP BY o.OrderId, o.CustomerId
),
bucketed AS (
  SELECT
    OrderId, CustomerId, order_rev_exc,
    CASE
      WHEN total_listing IS NULL OR total_listing = 0 THEN 'No Price Data'
      WHEN total_discount IS NULL OR total_discount = 0 THEN '0%'
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.05 THEN '0–5%'
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.10 THEN '5–10%'
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.20 THEN '10–20%'
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.30 THEN '20–30%'
      ELSE '30%+'
    END AS discount_bucket,
    CASE
      WHEN total_listing IS NULL OR total_listing = 0 THEN 6
      WHEN total_discount IS NULL OR total_discount = 0 THEN 0
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.05 THEN 1
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.10 THEN 2
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.20 THEN 3
      WHEN SAFE_DIVIDE(total_discount, total_listing) <= 0.30 THEN 4
      ELSE 5
    END AS sort_order,
    CASE WHEN first_date BETWEEN DATE('${s}') AND DATE('${e}') THEN 'new' ELSE 'repeat' END AS customer_type,
    ROUND(SAFE_DIVIDE(total_discount, total_listing) * 100, 1) AS disc_pct
  FROM order_agg
)
SELECT
  discount_bucket,
  sort_order,
  COUNT(DISTINCT OrderId) AS total_orders,
  COUNTIF(customer_type = 'new') AS first_orders,
  COUNTIF(customer_type = 'repeat') AS repeat_orders,
  ROUND(SAFE_DIVIDE(SUM(order_rev_exc), COUNT(DISTINCT OrderId)), 0) AS aov_exc,
  COUNT(DISTINCT CustomerId) AS unique_customers,
  ROUND(AVG(disc_pct), 1) AS avg_disc_pct
FROM bucketed
GROUP BY discount_bucket, sort_order
ORDER BY sort_order`,

      // Q10 â€” ads KPIs
      adsKpis: `SELECT platform, ROUND(SUM(spend), 0) AS spend, ROUND(SUM(revenue), 0) AS revenue, ROUND(SUM(orders), 0) AS orders
FROM \`frido-429506.production.fact_all_platform_ads_report\`
WHERE report_date BETWEEN '${s}' AND '${e}' AND platform IN ('Meta', 'Google')
GROUP BY platform`,

      // Q11 — daily ad spend (Meta + Google combined) for trend chart
      dailySpend: `SELECT CAST(report_date AS STRING) AS day, ROUND(SUM(spend), 0) AS total_spend
FROM \`frido-429506.production.fact_all_platform_ads_report\`
WHERE report_date BETWEEN '${s}' AND '${e}' AND platform IN ('Meta', 'Google')
GROUP BY day ORDER BY day`,

      // Q12 — prev period KPIs
      prevKpis: `WITH first_dates AS (
  SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date
  FROM ${TBL} WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX') GROUP BY CustomerId
),
mature_rate AS (
  SELECT SAFE_DIVIDE(
    SUM(CASE WHEN LOWER(Order_Status) IN ('rto','rto initiated','rto delivered','cir return','cir','cancelled','cancel') THEN SellingPrice_Exc_GST ELSE 0 END),
    SUM(SellingPrice_Exc_GST)
  ) AS return_rate
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND DATE(OrderDate) BETWEEN '${rollingStart}' AND '${matureEnd}'
    AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
),
period AS (
  SELECT o.CustomerId, o.OrderId, DATE(o.OrderDate) AS order_date,
    o.SellingPrice_Inc_GST AS rev_inc, o.SellingPrice_Exc_GST AS rev_exc,
    f.first_date,
    CASE WHEN LOWER(o.Order_Status) IN ('rto','rto initiated','rto delivered') THEN 1 ELSE 0 END AS is_rto,
    CASE WHEN LOWER(o.Order_Status) IN ('cir return','cir') THEN 1 ELSE 0 END AS is_cir,
    CASE WHEN LOWER(o.Order_Status) IN ('cancelled','cancel') THEN 1 ELSE 0 END AS is_cancelled,
    DATE(o.OrderDate) <= DATE('${matureEnd}') AS is_mature
  FROM ${TBL} o JOIN first_dates f USING (CustomerId)
  WHERE o.Channel = 'Shopify' AND DATE(o.OrderDate) BETWEEN '${ps}' AND '${pe}' AND o.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(o.OrderId AS STRING), r'_EX')
),
order_agg AS (
  SELECT OrderId, first_date,
    SUM(rev_inc) AS order_rev_inc, SUM(rev_exc) AS order_rev_exc,
    MAX(is_rto) AS is_rto, MAX(is_cir) AS is_cir, MAX(is_cancelled) AS is_cancelled,
    MAX(is_mature) AS is_mature,
    ANY_VALUE(CustomerId) AS CustomerId
  FROM period GROUP BY OrderId, first_date
)
SELECT
  COUNT(DISTINCT CustomerId) AS total_customers,
  COUNT(DISTINCT CASE WHEN first_date BETWEEN DATE('${ps}') AND DATE('${pe}') THEN CustomerId END) AS new_customers,
  COUNT(DISTINCT CASE WHEN first_date < DATE('${ps}') THEN CustomerId END) AS returning_customers,
  COUNT(DISTINCT OrderId) AS total_orders,
  ROUND(SUM(order_rev_inc), 0) AS gross_sales,
  ROUND(SUM(order_rev_exc), 0) AS gross_exc_gst,
  ROUND(SAFE_DIVIDE(SUM(order_rev_inc), COUNT(DISTINCT OrderId)), 0) AS aov,
  ROUND(SUM(CASE WHEN first_date < DATE('${ps}') THEN order_rev_inc ELSE 0 END), 0) AS repeat_revenue,
  -- Same mature/immature split as Q1 above — see its comment for the bug this fixes.
  ROUND(
    SUM(CASE WHEN is_mature THEN
      order_rev_exc
      - CASE WHEN is_rto = 1 THEN order_rev_exc ELSE 0 END
      - CASE WHEN is_cir = 1 THEN order_rev_exc ELSE 0 END
      - CASE WHEN is_cancelled = 1 THEN order_rev_exc ELSE 0 END
    ELSE order_rev_exc * (1 - COALESCE((SELECT return_rate FROM mature_rate), 0)) END)
  , 0) AS net_revenue
FROM order_agg`,

      // Q13 — prev period ads
      prevAdsKpis: `SELECT platform, ROUND(SUM(spend), 0) AS spend
FROM \`frido-429506.production.fact_all_platform_ads_report\`
WHERE report_date BETWEEN '${ps}' AND '${pe}' AND platform IN ('Meta', 'Google')
GROUP BY platform`,

      // Q14 — discount depth vs repeat rate using actual Listing_Price & Discount columns (all-time, Shopify only)
      // For each discount % bucket: of customers whose FIRST-EVER order fell in that bucket,
      // what % went on to place a second order (ever)?
      discountRepeatRate: `WITH
order_agg AS (
  SELECT CustomerId, OrderId, MIN(DATE(OrderDate)) AS order_date,
    SAFE_DIVIDE(SUM(Discount), NULLIF(SUM(Listing_Price), 0)) AS disc_ratio
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId, OrderId
),
ranked AS (
  SELECT CustomerId, OrderId, order_date, disc_ratio,
    ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn,
    COUNT(DISTINCT OrderId) OVER (PARTITION BY CustomerId) AS total_orders
  FROM order_agg
),
first_orders AS (
  SELECT CustomerId, disc_ratio, total_orders
  FROM ranked WHERE rn = 1
),
bucketed AS (
  SELECT CustomerId, total_orders,
    CASE
      WHEN disc_ratio IS NULL OR disc_ratio = 0 THEN '0% (Full Price)'
      WHEN disc_ratio <= 0.10 THEN '1–10%'
      WHEN disc_ratio <= 0.20 THEN '11–20%'
      WHEN disc_ratio <= 0.30 THEN '21–30%'
      WHEN disc_ratio <= 0.40 THEN '31–40%'
      ELSE '40%+'
    END AS discount_bucket,
    CASE
      WHEN disc_ratio IS NULL OR disc_ratio = 0 THEN 0
      WHEN disc_ratio <= 0.10 THEN 1
      WHEN disc_ratio <= 0.20 THEN 2
      WHEN disc_ratio <= 0.30 THEN 3
      WHEN disc_ratio <= 0.40 THEN 4
      ELSE 5
    END AS sort_order
  FROM first_orders
)
SELECT
  discount_bucket,
  sort_order,
  COUNT(DISTINCT CustomerId) AS total_customers,
  COUNTIF(total_orders > 1) AS repeat_customers,
  ROUND(SAFE_DIVIDE(COUNTIF(total_orders > 1), COUNT(DISTINCT CustomerId)) * 100, 1) AS repeat_rate
FROM bucketed
GROUP BY discount_bucket, sort_order
ORDER BY sort_order`,

      // Q15 — days between 1st and 2nd purchase (all-time, not date-filtered)
      daysToSecondPurchase: `WITH
orders AS (
  SELECT CustomerId, OrderId, MIN(DATE(OrderDate)) AS order_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId, OrderId
),
ranked AS (
  SELECT CustomerId, order_date,
    ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn
  FROM orders
),
gaps AS (
  SELECT
    o1.CustomerId,
    DATE_DIFF(o2.order_date, o1.order_date, DAY) AS days_to_second
  FROM ranked o1
  JOIN ranked o2 ON o1.CustomerId = o2.CustomerId AND o2.rn = 2
  WHERE o1.rn = 1 AND DATE_DIFF(o2.order_date, o1.order_date, DAY) >= 0
),
bucketed AS (
  SELECT CustomerId,
    CASE
      WHEN days_to_second <= 7   THEN '0-7d'
      WHEN days_to_second <= 30  THEN '8-30d'
      WHEN days_to_second <= 60  THEN '31-60d'
      WHEN days_to_second <= 90  THEN '61-90d'
      WHEN days_to_second <= 180 THEN '91-180d'
      ELSE '180d+'
    END AS bucket,
    days_to_second
  FROM gaps
)
SELECT
  bucket,
  COUNT(DISTINCT CustomerId) AS customers,
  CASE bucket WHEN '0-7d' THEN 0 WHEN '8-30d' THEN 1 WHEN '31-60d' THEN 2 WHEN '61-90d' THEN 3 WHEN '91-180d' THEN 4 ELSE 5 END AS sort_order
FROM bucketed
GROUP BY bucket
ORDER BY sort_order`,

      // Q16 — AOV by order number (1st through 6th+), revenue-weighted, all-time
      aovByOrderNumber: `WITH
order_totals AS (
  SELECT CustomerId, OrderId, MIN(DATE(OrderDate)) AS order_date,
    SUM(SellingPrice_Exc_GST) AS order_rev
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId, OrderId
),
ranked AS (
  SELECT CustomerId, OrderId, order_rev,
    ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS order_num
  FROM order_totals
),
capped AS (
  SELECT
    CASE WHEN order_num >= 6 THEN '6th+' ELSE CONCAT(CAST(order_num AS STRING), CASE order_num WHEN 1 THEN 'st' WHEN 2 THEN 'nd' WHEN 3 THEN 'rd' ELSE 'th' END) END AS order_label,
    CASE WHEN order_num >= 6 THEN 6 ELSE order_num END AS order_sort,
    order_rev
  FROM ranked
)
SELECT
  order_label,
  order_sort,
  ROUND(AVG(order_rev), 0) AS aov,
  COUNT(*) AS customers
FROM capped
GROUP BY order_label, order_sort
ORDER BY order_sort`,

      // Q17 — median days to 2nd purchase per first-purchase category (all-time)
      repurchaseCycleByCategory: `WITH
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
order_cat AS (
  SELECT t.CustomerId, t.OrderId, MIN(DATE(t.OrderDate)) AS order_date,
    ANY_VALUE(COALESCE(im.Category_Name, im2.Category_Name)) AS category
  FROM ${TBL} t
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  LEFT JOIN item_master im ON TRIM(CAST(t.masterskucode AS STRING)) = im.sku
  LEFT JOIN item_master im2 ON pm.masterskucode = im2.sku
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
  GROUP BY t.CustomerId, t.OrderId
),
ranked AS (
  SELECT CustomerId, OrderId, order_date, category,
    ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn
  FROM order_cat
),
gaps AS (
  SELECT o1.CustomerId, o1.category AS first_category,
    DATE_DIFF(o2.order_date, o1.order_date, DAY) AS days_gap
  FROM ranked o1
  JOIN ranked o2 ON o1.CustomerId = o2.CustomerId AND o2.rn = 2
  WHERE o1.rn = 1 AND o1.category IS NOT NULL AND DATE_DIFF(o2.order_date, o1.order_date, DAY) >= 0
)
SELECT
  first_category,
  COUNT(*) AS repeat_customers,
  APPROX_QUANTILES(days_gap, 4)[OFFSET(1)] AS p25_days,
  APPROX_QUANTILES(days_gap, 2)[OFFSET(1)] AS median_days,
  APPROX_QUANTILES(days_gap, 4)[OFFSET(3)] AS p75_days
FROM gaps
GROUP BY first_category
HAVING COUNT(*) >= 5
ORDER BY median_days`,

      // Q18 — basket composition: single vs multi-category orders
      basketComposition: `WITH
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
order_cats AS (
  SELECT t.OrderId,
    COUNT(DISTINCT COALESCE(im.Category_Name, im2.Category_Name)) AS distinct_categories,
    COUNT(DISTINCT t.masterskucode) AS distinct_skus,
    SUM(t.ItemQty) AS total_items
  FROM ${TBL} t
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  LEFT JOIN item_master im ON TRIM(CAST(t.masterskucode AS STRING)) = im.sku
  LEFT JOIN item_master im2 ON pm.masterskucode = im2.sku
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
    AND DATE(t.OrderDate) BETWEEN '${s}' AND '${e}'
  GROUP BY t.OrderId
)
SELECT
  COUNT(*) AS total_orders,
  COUNTIF(distinct_categories = 1) AS single_cat_orders,
  COUNTIF(distinct_categories > 1) AS multi_cat_orders,
  ROUND(AVG(distinct_categories), 2) AS avg_categories_per_order,
  ROUND(AVG(distinct_skus), 2) AS avg_skus_per_order,
  ROUND(AVG(total_items), 2) AS avg_items_per_order
FROM order_cats`,

      // Q19 — purchase behavior KPIs (repeat rate, avg orders, avg days between orders, multi-cat customers)
      purchaseBehaviorKpis: `WITH
all_orders AS (
  SELECT CustomerId, OrderId, MIN(DATE(OrderDate)) AS order_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId, OrderId
),
customer_stats AS (
  SELECT CustomerId,
    COUNT(DISTINCT OrderId) AS total_orders,
    MIN(order_date) AS first_order,
    MAX(order_date) AS last_order
  FROM all_orders
  GROUP BY CustomerId
),
gaps AS (
  SELECT o1.CustomerId, DATE_DIFF(o2.order_date, o1.order_date, DAY) AS gap
  FROM (SELECT CustomerId, OrderId, order_date, ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn FROM all_orders) o1
  JOIN (SELECT CustomerId, OrderId, order_date, ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn FROM all_orders) o2
    ON o1.CustomerId = o2.CustomerId AND o2.rn = o1.rn + 1
  WHERE DATE_DIFF(o2.order_date, o1.order_date, DAY) >= 0
),
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
customer_cats AS (
  SELECT t.CustomerId,
    COUNT(DISTINCT COALESCE(im.Category_Name, im2.Category_Name)) AS distinct_categories
  FROM ${TBL} t
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  LEFT JOIN item_master im ON TRIM(CAST(t.masterskucode AS STRING)) = im.sku
  LEFT JOIN item_master im2 ON pm.masterskucode = im2.sku
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
    AND DATE(t.OrderDate) <= DATE('${e}')
  GROUP BY t.CustomerId
)
SELECT
  COUNT(DISTINCT cs.CustomerId) AS total_customers,
  COUNTIF(cs.total_orders >= 2) AS repeat_customers,
  ROUND(AVG(cs.total_orders), 2) AS avg_orders_per_customer,
  ROUND(AVG(g.avg_gap), 0) AS avg_days_between_orders,
  COUNTIF(cc.distinct_categories > 1) AS multi_cat_customers
FROM customer_stats cs
LEFT JOIN (SELECT CustomerId, AVG(gap) AS avg_gap FROM gaps GROUP BY CustomerId) g USING (CustomerId)
LEFT JOIN customer_cats cc USING (CustomerId)`,

      // Q20 — order frequency histogram (1,2,3,4,5,6+) all-time
      orderFreqDist: `WITH freq AS (
  SELECT CustomerId, COUNT(DISTINCT OrderId) AS orders
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
    AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
)
SELECT
  CASE WHEN orders >= 6 THEN '6+' ELSE CAST(orders AS STRING) END AS order_count,
  CASE WHEN orders >= 6 THEN 6 ELSE orders END AS sort_order,
  COUNT(*) AS customers
FROM freq
GROUP BY order_count, sort_order
ORDER BY sort_order`,

      // Q21 — repeat rate by first-order discount status
      discountRepeatRateByFirst: `WITH
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
all_orders AS (
  SELECT
    t.CustomerId,
    t.OrderId,
    MIN(DATE(t.OrderDate)) AS order_date,
    SAFE_DIVIDE(SUM(t.Discount), NULLIF(SUM(t.Listing_Price), 0)) AS disc_pct
  FROM ${TBL} t
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
    AND DATE(t.OrderDate) <= DATE('${e}')
  GROUP BY t.CustomerId, t.OrderId
),
ranked AS (
  SELECT *,
    ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn
  FROM all_orders
),
first_orders AS (
  SELECT CustomerId, order_date AS first_date,
    CASE WHEN disc_pct > 0 THEN 'Discounted' ELSE 'Non-Discounted' END AS first_order_type
  FROM ranked WHERE rn = 1
),
second_orders AS (
  SELECT CustomerId FROM ranked WHERE rn = 2
)
SELECT
  fo.first_order_type,
  COUNT(DISTINCT fo.CustomerId) AS total_customers,
  COUNT(DISTINCT so.CustomerId) AS repeat_customers,
  ROUND(SAFE_DIVIDE(COUNT(DISTINCT so.CustomerId), COUNT(DISTINCT fo.CustomerId)) * 100, 1) AS repeat_rate
FROM first_orders fo
LEFT JOIN second_orders so USING (CustomerId)
GROUP BY fo.first_order_type`,

      // Q22 — category-wise discount analysis
      categoryDiscountAnalysis: `WITH
first_dates AS (
  SELECT CustomerId, MIN(DATE(OrderDate)) AS first_date
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX')
  GROUP BY CustomerId
),
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL AND Category_Name IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
order_agg AS (
  SELECT
    t.OrderId, t.CustomerId,
    ANY_VALUE(f.first_date) AS first_date,
    COALESCE(im.Category_Name, im2.Category_Name) AS category,
    SUM(t.SellingPrice_Exc_GST) AS order_rev,
    SUM(t.Listing_Price) AS total_listing,
    SUM(t.Discount) AS total_discount
  FROM ${TBL} t
  JOIN first_dates f USING (CustomerId)
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  LEFT JOIN item_master im ON TRIM(CAST(t.masterskucode AS STRING)) = im.sku
  LEFT JOIN item_master im2 ON pm.masterskucode = im2.sku
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
    AND DATE(t.OrderDate) BETWEEN '${s}' AND '${e}'
  GROUP BY t.OrderId, t.CustomerId, COALESCE(im.Category_Name, im2.Category_Name)
),
with_repeat AS (
  SELECT *,
    CASE WHEN first_date < DATE('${s}') THEN 'repeat' ELSE 'new' END AS customer_type,
    SAFE_DIVIDE(total_discount, NULLIF(total_listing, 0)) AS disc_ratio
  FROM order_agg
  WHERE category IS NOT NULL
)
SELECT
  category,
  COUNT(DISTINCT OrderId) AS total_orders,
  ROUND(SAFE_DIVIDE(COUNTIF(total_discount > 0), COUNT(DISTINCT OrderId)) * 100, 1) AS discounted_order_pct,
  ROUND(AVG(CASE WHEN total_discount > 0 THEN disc_ratio * 100 END), 1) AS avg_disc_pct,
  ROUND(SAFE_DIVIDE(SUM(order_rev), COUNT(DISTINCT OrderId)), 0) AS aov,
  ROUND(SAFE_DIVIDE(COUNTIF(customer_type = 'repeat'), COUNT(DISTINCT OrderId)) * 100, 1) AS repeat_order_pct
FROM with_repeat
GROUP BY category
HAVING COUNT(DISTINCT OrderId) >= 50
ORDER BY total_orders DESC
LIMIT 20`,

      // Q23 — Repurchase due (C9, Suraj 27 Oct): per category, customers whose LAST order in that
      // category (up to the end date) is 1–2× the category's median days to 2nd purchase (the same
      // all-time median as Q17), plus a coarse days-since-last-order distribution. One row per
      // category, cached for 6 h per end date.
    }
    const [queryResults, repurchaseDue] = await Promise.all([
      runQueriesLimited(bq, queries, timer),
      cachedByKey(`due:${e}`, () => run(`WITH
item_master AS (
  SELECT DISTINCT TRIM(Product_Code) AS sku, Category_Name
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
  WHERE Product_Code IS NOT NULL
),
pid_map AS (
  SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode
  FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE productid IS NOT NULL AND masterskucode IS NOT NULL
),
order_cat AS (
  SELECT t.CustomerId, t.OrderId, MIN(DATE(t.OrderDate)) AS order_date,
    ANY_VALUE(COALESCE(im.Category_Name, im2.Category_Name)) AS category
  FROM ${TBL} t
  LEFT JOIN pid_map pm ON TRIM(CAST(t.ProductId AS STRING)) = pm.productid
  LEFT JOIN item_master im ON TRIM(CAST(t.masterskucode AS STRING)) = im.sku
  LEFT JOIN item_master im2 ON pm.masterskucode = im2.sku
  WHERE t.Channel = 'Shopify' AND t.CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(t.OrderId AS STRING), r'_EX')
  GROUP BY t.CustomerId, t.OrderId
),
ranked AS (
  SELECT CustomerId, order_date, category, ROW_NUMBER() OVER (PARTITION BY CustomerId ORDER BY order_date, OrderId) AS rn
  FROM order_cat
),
gaps AS (
  SELECT o1.category AS category, DATE_DIFF(o2.order_date, o1.order_date, DAY) AS days_gap
  FROM ranked o1
  JOIN ranked o2 ON o1.CustomerId = o2.CustomerId AND o2.rn = 2
  WHERE o1.rn = 1 AND o1.category IS NOT NULL AND DATE_DIFF(o2.order_date, o1.order_date, DAY) >= 0
),
med AS (
  SELECT category, APPROX_QUANTILES(days_gap, 2)[OFFSET(1)] AS median_days
  FROM gaps GROUP BY category HAVING COUNT(*) >= 5
),
last_in_cat AS (
  SELECT CustomerId, category, DATE_DIFF(DATE('${e}'), MAX(order_date), DAY) AS days_since
  FROM order_cat
  WHERE category IS NOT NULL AND order_date <= DATE('${e}')
  GROUP BY CustomerId, category
)
SELECT l.category, m.median_days,
  COUNTIF(m.median_days > 0 AND l.days_since BETWEEN m.median_days AND 2 * m.median_days) AS due_customers,
  COUNT(*) AS customers,
  COUNTIF(l.days_since <= 30) AS d0_30,
  COUNTIF(l.days_since BETWEEN 31 AND 60) AS d31_60,
  COUNTIF(l.days_since BETWEEN 61 AND 90) AS d61_90,
  COUNTIF(l.days_since BETWEEN 91 AND 180) AS d91_180,
  COUNTIF(l.days_since BETWEEN 181 AND 365) AS d181_365,
  COUNTIF(l.days_since > 365) AS d365p
FROM last_in_cat l
JOIN med m USING (category)
GROUP BY l.category, m.median_days
ORDER BY due_customers DESC`)),
    ])
    const qr = Object.fromEntries(queryResults.map(({ key, rows }) => [key, rows]))
    const { kpis, monthly, cohort, crossSell, rfm, freqDist, monetaryDist, inactivity, discountDist, adsKpis, dailySpend, prevKpis, prevAdsKpis, discountRepeatRate, daysToSecondPurchase, aovByOrderNumber, repurchaseCycleByCategory, basketComposition, purchaseBehaviorKpis, orderFreqDist, discountRepeatRateByFirst, categoryDiscountAnalysis } = qr

    // Fetch additional (offline) spend from Postgres for the selected date range.
    // Pro-rate partial months: only include the fraction of each month that falls within [s, e]
    // so a partial-month date range doesn't silently pull the full calendar month's spend.
    const additionalSpendFor = async (rs, re) => {
    let additionalSpend = 0
    try {
      const db = getPool()
      const startDate = new Date(rs)
      const endDate = new Date(re)
      const months = []
      const cur = new Date(startDate.getFullYear(), startDate.getMonth(), 1)
      while (cur <= endDate) {
        const ym = cur.toISOString().slice(0, 7)
        if (!months.includes(ym)) months.push(ym)
        cur.setMonth(cur.getMonth() + 1)
      }
      const placeholders = months.map((_, i) => `$${i + 1}`).join(',')
      const { rows } = await db.query(
        `SELECT TO_CHAR(month_year::timestamp, 'YYYY-MM') AS ym, SUM(total_spend_ex_gst::numeric) AS total
         FROM markting_spend
         WHERE channeltomap = 'D2C'
           AND is_additional_spend = 'yes'
           AND TO_CHAR(month_year::timestamp, 'YYYY-MM') IN (${placeholders})
         GROUP BY ym`,
        months
      )
      for (const row of rows) {
        const monthSpend = parseFloat(row.total) || 0
        if (monthSpend === 0) continue
        const [yr, mo] = row.ym.split('-').map(Number)
        const monthStart = new Date(yr, mo - 1, 1)
        const monthEnd = new Date(yr, mo, 0) // last day of month
        const daysInMonth = monthEnd.getDate()
        const overlapStart = startDate > monthStart ? startDate : monthStart
        const overlapEnd = endDate < monthEnd ? endDate : monthEnd
        const overlapDays = Math.max(0, (overlapEnd - overlapStart) / 86400000 + 1)
        additionalSpend += monthSpend * (overlapDays / daysInMonth)
      }
      additionalSpend = Math.round(additionalSpend)
    } catch (_) {
      additionalSpend = 0
    }
    return additionalSpend
    }
    // CA5: the previous period now includes its own additional spend, so Total Spend / CAC ▲▼ compare like with like
    const [additionalSpend, pAdditionalSpend] = await Promise.all([additionalSpendFor(s, e), additionalSpendFor(ps, pe)])

    const k = kpis[0] || {}
    const metaAds = adsKpis.find(r => r.platform === 'Meta') || {}
    const googleAds = adsKpis.find(r => r.platform === 'Google') || {}
    const metaSpend = parseFloat(metaAds.spend) || 0
    const googleSpend = parseFloat(googleAds.spend) || 0
    const totalSpend = metaSpend + googleSpend + additionalSpend
    const grossSales = parseFloat(k.gross_sales) || 0
    const grossExcGst = parseFloat(k.gross_exc_gst) || 0
    const totalCustomers = parseInt(k.total_customers) || 0
    const newCustomers = parseInt(k.new_customers) || 0
    const returningCustomers = parseInt(k.returning_customers) || 0
    const netRevenue = parseFloat(k.net_revenue) || 0
    const cac = newCustomers > 0 ? totalSpend / newCustomers : 0
    // ltv12: avg revenue per customer over trailing 12 months from rfm query
    const rfmTotalRev = rfm.reduce((s, r) => s + (parseFloat(r.total_revenue) || 0), 0)
    const rfmTotalCust = rfm.reduce((s, r) => s + (parseInt(r.customers) || 0), 0)
    const ltv12 = rfmTotalCust > 0 ? rfmTotalRev / rfmTotalCust : 0
    const ltvCac = cac > 0 ? ltv12 / cac : 0

    // Segment migration: compare segments at prev period end vs current end
    const segMigration = await run(`WITH
prev_stats AS (
  SELECT CustomerId,
    DATE_DIFF(DATE('${pe}'), MAX(DATE(OrderDate)), DAY) AS recency_days,
    COUNT(DISTINCT OrderId) AS frequency,
    ROUND(SUM(SellingPrice_Exc_GST), 0) AS monetary
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX') AND DATE(OrderDate) <= DATE('${pe}')
  GROUP BY CustomerId
),
prev_seg AS (
  SELECT CustomerId,
    CASE
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 4
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 4 THEN 'Champions'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 3
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 3 THEN 'Loyal Customers'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 4
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) <= 2 THEN 'Recent Users'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 3
       AND (CASE WHEN monetary>=10000 THEN 5 WHEN monetary>=5000 THEN 4 WHEN monetary>=2000 THEN 3 WHEN monetary>=1000 THEN 2 ELSE 1 END) >= 3 THEN 'Potential Loyalists'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) <= 2
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 3 THEN 'Cannot Lose Them'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) <= 2
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 2 THEN 'Hibernating'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) = 3 THEN 'About To Sleep' -- C6
      WHEN monetary >= 5000 THEN 'Others'
      ELSE 'Hibernating'
    END AS segment
  FROM prev_stats
),
curr_stats AS (
  SELECT CustomerId,
    DATE_DIFF(DATE('${e}'), MAX(DATE(OrderDate)), DAY) AS recency_days,
    COUNT(DISTINCT OrderId) AS frequency,
    ROUND(SUM(SellingPrice_Exc_GST), 0) AS monetary
  FROM ${TBL}
  WHERE Channel = 'Shopify' AND CustomerId IS NOT NULL AND NOT REGEXP_CONTAINS(CAST(OrderId AS STRING), r'_EX') AND DATE(OrderDate) <= DATE('${e}')
  GROUP BY CustomerId
),
curr_seg AS (
  SELECT CustomerId,
    CASE
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 4
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 4 THEN 'Champions'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 3
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 3 THEN 'Loyal Customers'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 4
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) <= 2 THEN 'Recent Users'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) >= 3
       AND (CASE WHEN monetary>=10000 THEN 5 WHEN monetary>=5000 THEN 4 WHEN monetary>=2000 THEN 3 WHEN monetary>=1000 THEN 2 ELSE 1 END) >= 3 THEN 'Potential Loyalists'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) <= 2
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 3 THEN 'Cannot Lose Them'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) <= 2
       AND (CASE WHEN frequency>=5 THEN 5 WHEN frequency>=4 THEN 4 WHEN frequency>=3 THEN 3 WHEN frequency>=2 THEN 2 ELSE 1 END) >= 2 THEN 'Hibernating'
      WHEN (CASE WHEN recency_days<=30 THEN 5 WHEN recency_days<=60 THEN 4 WHEN recency_days<=90 THEN 3 WHEN recency_days<=180 THEN 2 ELSE 1 END) = 3 THEN 'About To Sleep' -- C6
      WHEN monetary >= 5000 THEN 'Others'
      ELSE 'Hibernating'
    END AS segment
  FROM curr_stats
)
SELECT p.segment AS from_segment, c.segment AS to_segment, COUNT(*) AS customers
FROM prev_seg p JOIN curr_seg c USING (CustomerId)
WHERE p.segment != c.segment
GROUP BY from_segment, to_segment
ORDER BY customers DESC
LIMIT 50`)

    const pk = prevKpis[0] || {}
    const pMeta = prevAdsKpis.find(r => r.platform === 'Meta') || {}
    const pGoogle = prevAdsKpis.find(r => r.platform === 'Google') || {}
    const pTotalSpend = (parseFloat(pMeta.spend) || 0) + (parseFloat(pGoogle.spend) || 0) + pAdditionalSpend
    const pGrossSales = parseFloat(pk.gross_sales) || 0
    const pTotalCustomers = parseInt(pk.total_customers) || 0
    const pNewCustomers = parseInt(pk.new_customers) || 0
    const pReturningCustomers = parseInt(pk.returning_customers) || 0
    const pRepeatRevenue = parseFloat(pk.repeat_revenue) || 0
    const pNetRevenue = parseFloat(pk.net_revenue) || 0

    timer.finish(res)
    res.json({
      kpis: {
        grossSales,
        grossExcGst,
        totalSpend,
        metaSpend,
        googleSpend,
        additionalSpend,
        totalCustomers,
        newCustomers,
        returningCustomers,
        repeatRate: totalCustomers > 0 ? returningCustomers / totalCustomers : 0,
        roas: totalSpend > 0 ? grossExcGst / totalSpend : 0,
        cac,
        ltv12,
        ltvCac,
        aov: parseFloat(k.aov) || 0,
        acquisitionRate: totalCustomers > 0 ? newCustomers / totalCustomers : 0,
        repeatRevenue: parseFloat(k.repeat_revenue) || 0,
        repeatRevenueRate: grossSales > 0 ? (parseFloat(k.repeat_revenue) || 0) / grossSales : 0,
        netRevenue,
        netRevenueRate: grossExcGst > 0 ? netRevenue / grossExcGst : 0,
        discountedOrders: parseInt(k.discounted_orders) || 0,
        nonDiscountedOrders: parseInt(k.non_discounted_orders) || 0,
        totalOrders: parseInt(k.total_orders) || 0,
      },
      prevKpis: {
        grossSales: pGrossSales,
        grossExcGst: parseFloat(pk.gross_exc_gst) || 0,
        totalSpend: pTotalSpend,
        metaSpend: parseFloat(pMeta.spend) || 0,
        googleSpend: parseFloat(pGoogle.spend) || 0,
        totalCustomers: pTotalCustomers,
        newCustomers: pNewCustomers,
        returningCustomers: pReturningCustomers,
        repeatRate: pTotalCustomers > 0 ? pReturningCustomers / pTotalCustomers : 0,
        roas: pTotalSpend > 0 ? (parseFloat(pk.gross_exc_gst) || 0) / pTotalSpend : 0,
        cac: pNewCustomers > 0 ? pTotalSpend / pNewCustomers : 0,
        aov: parseFloat(pk.aov) || 0,
        acquisitionRate: pTotalCustomers > 0 ? pNewCustomers / pTotalCustomers : 0,
        repeatRevenue: pRepeatRevenue,
        repeatRevenueRate: pGrossSales > 0 ? pRepeatRevenue / pGrossSales : 0,
        netRevenue: pNetRevenue,
        netRevenueRate: pGrossSales > 0 ? pNetRevenue / pGrossSales : 0,
        totalOrders: parseInt(pk.total_orders) || 0,
      },
      daily: monthly.map(r => ({
        date: r.day,
        customersAcquired: parseInt(r.customers_acquired) || 0,
        totalOrders: parseInt(r.total_orders) || 0,
        grossSales: parseFloat(r.gross_sales) || 0,
        grossSalesExc: parseFloat(r.gross_sales_exc) || 0,
        repeatRevenue: parseFloat(r.repeat_revenue) || 0,
        newRevenue: parseFloat(r.new_revenue) || 0,
        newSales: parseFloat(r.new_revenue) || 0,
        repeatSales: parseFloat(r.repeat_revenue) || 0,
        newCustomers: parseInt(r.new_customers) || 0,
        repeatCustomers: parseInt(r.repeat_customers) || 0,
        newOrders: parseInt(r.new_orders) || 0,
        repeatOrders: parseInt(r.repeat_orders) || 0,
      })),
      cohort: cohort.map(r => ({
        cohortMonth: r.cohort_month,
        cohortIndex: parseInt(r.cohort_index),
        customers: parseInt(r.customers),
        revenue: parseFloat(r.revenue) || 0,
      })),
      // display rows: the 500 biggest pairs (as before); totals: every pair (crossSellTotals)
      ...(() => {
        const all = crossSell.map(r => ({
          firstCategory: r.first_category,
          firstSubCategory: r.first_sub_category,
          secondCategory: r.second_category,
          secondSubCategory: r.second_sub_category,
          customers: parseInt(r.customers),
        }))
        return { crossSell: all.slice(0, 500), crossSellTotals: crossSellTotals(all) }
      })(),
      rfm: rfm.map(r => ({
        segment: r.segment,
        customers: parseInt(r.customers),
        totalRevenue: parseFloat(r.total_revenue) || 0,
        avgRevenue: parseFloat(r.avg_revenue) || 0,
        avgFrequency: parseFloat(r.avg_frequency) || 0,
        avgRecency: parseFloat(r.avg_recency) || 0,
      })),
      segMigration: segMigration.map(r => ({
        from: r.from_segment,
        to: r.to_segment,
        customers: parseInt(r.customers) || 0,
      })),
      freqDist: freqDist.map(r => ({
        label: r.frequency_label,
        customers: parseInt(r.customers) || 0,
        totalOrders: parseInt(r.total_orders) || 0,
      })),
      monetaryDist: monetaryDist.map(r => ({
        bucket: r.bucket,
        customers: parseInt(r.customers) || 0,
        revenue: parseFloat(r.total_revenue) || 0,
        avgRevenue: parseFloat(r.avg_revenue) || 0,
      })),
      inactivity: inactivity.map(r => ({
        bucket: r.bucket,
        customers: parseInt(r.customers) || 0,
      })),
      discountDist: discountDist.map(r => ({
        bucket: r.discount_bucket,
        totalOrders: parseInt(r.total_orders) || 0,
        firstOrders: parseInt(r.first_orders) || 0,
        repeatOrders: parseInt(r.repeat_orders) || 0,
        aovExc: parseFloat(r.aov_exc) || 0,
        uniqueCustomers: parseInt(r.unique_customers) || 0,
        avgDiscPct: parseFloat(r.avg_disc_pct) || 0,
      })),
      dailySpend: dailySpend.map(r => ({
        date: r.day,
        totalSpend: parseFloat(r.total_spend) || 0,
      })),
      discountRepeatRate: discountRepeatRate.map(r => ({
        bucket: r.discount_bucket,
        totalCustomers: parseInt(r.total_customers) || 0,
        repeatCustomers: parseInt(r.repeat_customers) || 0,
        repeatRate: parseFloat(r.repeat_rate) || 0,
      })),
      daysToSecondPurchase: daysToSecondPurchase.map(r => ({
        bucket: r.bucket,
        customers: parseInt(r.customers) || 0,
      })),
      aovByOrderNumber: aovByOrderNumber.map(r => ({
        orderLabel: r.order_label,
        aov: parseFloat(r.aov) || 0,
        customers: parseInt(r.customers) || 0,
      })),
      repurchaseCycleByCategory: repurchaseCycleByCategory.map(r => ({
        category: r.first_category,
        repeatCustomers: parseInt(r.repeat_customers) || 0,
        p25Days: parseInt(r.p25_days) || 0,
        medianDays: parseInt(r.median_days) || 0,
        p75Days: parseInt(r.p75_days) || 0,
      })),
      basketComposition: (() => {
        const r = basketComposition[0] || {}
        return {
          totalOrders: parseInt(r.total_orders) || 0,
          singleCatOrders: parseInt(r.single_cat_orders) || 0,
          multiCatOrders: parseInt(r.multi_cat_orders) || 0,
          avgCategoriesPerOrder: parseFloat(r.avg_categories_per_order) || 0,
          avgSkusPerOrder: parseFloat(r.avg_skus_per_order) || 0,
          avgItemsPerOrder: parseFloat(r.avg_items_per_order) || 0,
        }
      })(),
      purchaseBehaviorKpis: (() => {
        const r = purchaseBehaviorKpis[0] || {}
        const total = parseInt(r.total_customers) || 0
        const repeat = parseInt(r.repeat_customers) || 0
        const multiCat = parseInt(r.multi_cat_customers) || 0
        return {
          totalCustomers: total,
          repeatCustomers: repeat,
          repeatRate: total > 0 ? parseFloat((repeat / total * 100).toFixed(1)) : 0,
          avgOrdersPerCustomer: parseFloat(r.avg_orders_per_customer) || 0,
          avgDaysBetweenOrders: parseInt(r.avg_days_between_orders) || 0,
          multiCatCustomers: multiCat,
          multiCatRate: total > 0 ? parseFloat((multiCat / total * 100).toFixed(1)) : 0,
        }
      })(),
      orderFreqDist: orderFreqDist.map(r => ({
        orderCount: r.order_count,
        customers: parseInt(r.customers) || 0,
      })),
      discountRepeatRateByFirst: discountRepeatRateByFirst.map(r => ({
        type: r.first_order_type,
        totalCustomers: parseInt(r.total_customers) || 0,
        repeatCustomers: parseInt(r.repeat_customers) || 0,
        repeatRate: parseFloat(r.repeat_rate) || 0,
      })),
      categoryDiscountAnalysis: categoryDiscountAnalysis.map(r => ({
        category: r.category,
        totalOrders: parseInt(r.total_orders) || 0,
        discountedOrderPct: parseFloat(r.discounted_order_pct) || 0,
        avgDiscPct: parseFloat(r.avg_disc_pct) || 0,
        aov: parseFloat(r.aov) || 0,
        repeatOrderPct: parseFloat(r.repeat_order_pct) || 0,
      })),
      // C9: Repurchase due per category (as of the end date)
      repurchaseDue: repurchaseDue.map(r => ({
        category: r.category,
        medianDays: parseInt(r.median_days) || 0,
        dueCustomers: parseInt(r.due_customers) || 0,
        customers: parseInt(r.customers) || 0,
        buckets: { '0–30': parseInt(r.d0_30) || 0, '31–60': parseInt(r.d31_60) || 0, '61–90': parseInt(r.d61_90) || 0, '91–180': parseInt(r.d91_180) || 0, '181–365': parseInt(r.d181_365) || 0, '365+': parseInt(r.d365p) || 0 },
      })),
    })
  } catch (err) {
    console.error('[customer]', err)
    timer.finish(res)
    res.status(500).json({ error: err.message })
  }
}

// 30 min answer cache per request (api/_respCache.js); the page permission was already checked in middleware.js.
export default respCached('customer', 30 * 60 * 1000, handler, { max: 16 })
