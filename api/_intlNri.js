// Sales > International, "India link" check (Dec 2026): how many Shopify international orders look like NRI / Indian buyers.
// There is no NRI field, so an order is flagged when it has at least one India link:
//   email  = its email has ordered on an Indian store (MyFrido or Mobility, online or experience store:
//            production.fact_shopify_myfrido_mobility_all_orders; staff domains left out). The strongest signal. (Indian-store
//            accounts that never ordered are not counted; int_frido_shopify_customers is also a ~4 GB view.)
//   phone  = an Indian mobile number (+91 / 0091 / 91 + 10 digits starting 6-9) on the order, billing or shipping address.
//   address= billing or shipping country is India.
//   locale = the browser locale is Indian (en-IN, hi-IN …).
// Only counts leave BigQuery: no email, phone or name is returned. Amazon has no contact data, so it cannot be checked.
// It is a floor: an NRI with a local number and a new email is not caught; a gift sent abroad by an Indian customer is.
const RAW = {
  'Shopify US': '`frido-429506.Frido_BigQuery.Frido_Shopify_USA_orders`',
  'Shopify UAE': '`frido-429506.Frido_BigQuery.Frido_Shopify_UAE_orders`',
  'Shopify UK': '`frido-429506.Frido_BigQuery.Frido_Shopify_UK_orders`',
}
const IN_ORDERS = '`frido-429506.production.fact_shopify_myfrido_mobility_all_orders`'
const STAFF = String.raw`@(myfrido|arcatron|frido)\.`
const IN_PHONE = String.raw`^(\+91|0091|91)[6-9][0-9]{9}$`
const ph = col => String.raw`REGEXP_CONTAINS(REGEXP_REPLACE(IFNULL(${col}, ''), r'[^0-9+]', ''), r'${IN_PHONE}')`

// Appended to intlBaseSQL() (continues its WITH list). One row per period × store.
export function nriSQL() {
  const raw = Object.entries(RAW).map(([store, t]) => `SELECT '${store}' AS store, CAST(id AS STRING) AS oid, phone, customer_locale AS loc,
      LOWER(TRIM(COALESCE(NULLIF(email, ''), contact_email))) AS em,
      billing_address[SAFE_OFFSET(0)].phone AS bp, billing_address[SAFE_OFFSET(0)].country AS bc,
      shipping_address[SAFE_OFFSET(0)].phone AS sp, shipping_address[SAFE_OFFSET(0)].country AS sc, _daton_batch_runtime AS rt
    FROM ${t} WHERE DATE(created_at) BETWEEN DATE_SUB(@lo, INTERVAL 2 DAY) AND DATE_ADD(@hi, INTERVAL 2 DAY)`).join('\n    UNION ALL ')
  return `, nraw AS (
    SELECT * EXCEPT (rt) FROM (${raw})
    QUALIFY ROW_NUMBER() OVER (PARTITION BY store, oid ORDER BY rt DESC) = 1
  ),
  inem AS (SELECT DISTINCT LOWER(TRIM(customer_email)) AS em FROM ${IN_ORDERS} WHERE customer_email LIKE '%@%' AND NOT REGEXP_CONTAINS(LOWER(customer_email), r'${STAFF}')),
  nord AS (SELECT p, store, oid, SUM(ex_inr) AS ex FROM l WHERE platform = 'Shopify' AND p IS NOT NULL AND NOT cxl GROUP BY 1, 2, 3),
  nsig AS (
    SELECT o.p, o.store, o.ex,
      i.em IS NOT NULL AS f_email,
      (${ph('r.phone')} OR ${ph('r.bp')} OR ${ph('r.sp')}) AS f_phone,
      (LOWER(IFNULL(r.bc, '')) = 'india' OR LOWER(IFNULL(r.sc, '')) = 'india') AS f_addr,
      REGEXP_CONTAINS(LOWER(IFNULL(r.loc, '')), r'-in$') AS f_loc
    FROM nord o LEFT JOIN nraw r ON r.store = o.store AND r.oid = o.oid
    LEFT JOIN inem i ON i.em = r.em AND r.em LIKE '%@%' AND NOT REGEXP_CONTAINS(r.em, r'${STAFF}')
  )
  SELECT p, store, COUNT(*) AS orders, SUM(ex) AS ex,
    COUNTIF(f_email OR f_phone OR f_addr OR f_loc) AS flagged, SUM(IF(f_email OR f_phone OR f_addr OR f_loc, ex, 0)) AS flagged_ex,
    COUNTIF(f_email) AS f_email, COUNTIF(f_phone) AS f_phone, COUNTIF(f_addr) AS f_addr, COUNTIF(f_loc) AS f_loc
  FROM nsig GROUP BY 1, 2`
}

const nf = v => (v == null ? 0 : typeof v === 'object' && 'value' in v ? Number(v.value) : Number(v)) || 0
export function shapeNri(rows) {
  return (rows || []).map(x => ({ p: x.p, store: x.store, orders: nf(x.orders), ex: nf(x.ex), flagged: nf(x.flagged), flaggedEx: nf(x.flagged_ex),
    email: nf(x.f_email), phone: nf(x.f_phone), addr: nf(x.f_addr), locale: nf(x.f_loc) }))
}
