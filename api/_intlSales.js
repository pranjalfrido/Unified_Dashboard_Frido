// Sales > International: POST /api/bq { phase: 'intl_sales', start, end } (Dec 2026).
//
// International orders are kept in each country's own currency (AED, USD, GBP). Everything here is converted to ₹ the way
// finance's monthly "International Consolidated Sales" file does it, so the page and that file agree:
//   rate     = the month's average USD→INR (ECB rate, published days only, Frido_BigQuery.fx_usd_inr_daily). AED is pegged
//              at 3.6725 per USD. There is no GBP rate in BigQuery, so GBP = USD × 1.30 (UK sales are ~0 since 2025).
//              Checked against finance's Exchange Rates Master: within 0.1% for Sep–Nov 2026.
//   revenue  = the invoice value (what the customer paid, VAT included), and that value without VAT (UAE 5%, UK 20%,
//              US none). Without VAT is the main number, as in finance's "Taxable Amounts in INR".
//   Shopify  = production.fact_shopify_international_orders, one row per order line. In this table total_excl_tax
//              already holds the VAT-inclusive invoice value for UAE (final_total_incl_tax adds VAT a second time), and
//              both are equal for the US, so total_excl_tax is used as the invoice value for every store.
//   Amazon   = fact_all_platform_sales_report rows with SubChannel 'Amazon International' (SellingPrice_Inc_GST is the
//              invoice value in local currency; its Exc_GST column takes Indian GST off, which does not apply here).
//   Voided Shopify orders are left out; cancelled lines are counted apart; refunds sit on the order's own date.
//   ₹0 Shopify draft orders (e.g. a free "12-Week Posture Plan") are not sales: left out of every total, listed in `drafts`.
//   Shopify lines with no SKU get the SKU of the same item name (the US store's 3XL/4XL variant has none on web orders);
//   `noSku` lists them, matched or not.
//   Shipping city / state feed `places` (api/_intlPlaces.js has the clean-up rules).
//   pf ('' | 'Shopify' | 'Amazon') limits everything to one platform (the desktop page's store tabs).
import { getBQ } from './_bq.js'
import { placesSQL, shapePlaces } from './_intlPlaces.js'
import { nriSQL, shapeNri } from './_intlNri.js'

const SHOP = '`frido-429506.production.fact_shopify_international_orders`'
const FACT = '`frido-429506.production.fact_all_platform_sales_report`'
const FX = '`frido-429506.Frido_BigQuery.fx_usd_inr_daily`'
const IM = '`frido-429506.production.item_master_cache`'
// Currency and VAT rules are shared with Overall / the Sales tabs (api/_intlFx.js).
import { AED_PER_USD, GBP_IN_USD, VAT } from './_intlFx.js'
export { AED_PER_USD, GBP_IN_USD, VAT }
export const TREND_MONTHS = 18

const ISO = /^\d{4}-\d{2}-\d{2}$/
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export function prevRange(start, end) {
  const days = Math.round((new Date(`${end}T00:00:00Z`) - new Date(`${start}T00:00:00Z`)) / 86400000) + 1
  const pe = addDays(start, -1)
  return { start: addDays(pe, -(days - 1)), end: pe }
}
// First day of the month TREND_MONTHS - 1 months before the end date's month (the trend always shows TREND_MONTHS months).
export function trendStart(end) {
  const d = new Date(`${end.slice(0, 7)}-01T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - (TREND_MONTHS - 1))
  return d.toISOString().slice(0, 10)
}

export function validateIntlRequest(body) {
  const { start, end } = body || {}
  if (!ISO.test(start || '') || !ISO.test(end || '')) return { error: 'start and end must be YYYY-MM-DD' }
  if (start > end) return { error: 'start is after end' }
  if (start < '2024-01-01') return { error: 'start is too early' }
  if ((new Date(end) - new Date(start)) / 86400000 > 1100) return { error: 'range is too long' }
  const pf = body.platform == null || body.platform === '' ? '' : String(body.platform)
  if (!PLATFORMS.includes(pf)) return { error: 'platform must be Shopify or Amazon' }
  const prev = prevRange(start, end)
  const ts = trendStart(end)
  return { start, end, ps: prev.start, pe: prev.end, ts, lo: prev.start < ts ? prev.start : ts, pf }
}
export const PLATFORMS = ['', 'Shopify', 'Amazon']
const SHOP_STORE = `CONCAT('Shopify ', CASE source_system WHEN 'shopify_usa' THEN 'US' WHEN 'shopify_uae' THEN 'UAE' WHEN 'shopify_uk' THEN 'UK' ELSE UPPER(REPLACE(source_system, 'shopify_', '')) END)`
const DRAFT0 = `(IFNULL(source_name, '') = 'shopify_draft_order' AND IFNULL(CAST(total_excl_tax AS FLOAT64), 0) = 0)`

// One row per order line, every store, already in ₹. @lo/@hi bound the scan; @s/@e is the range, @ps/@pe the one before it.
export function intlBaseSQL() {
  return `
WITH fxd AS (
  SELECT rate_date, source_date, ARRAY_AGG(usd_inr ORDER BY fetched_at DESC LIMIT 1)[OFFSET(0)] AS usd_inr FROM ${FX} GROUP BY 1, 2
),
fxm AS (SELECT FORMAT_DATE('%Y-%m', rate_date) AS mon, AVG(IF(rate_date = source_date, usd_inr, NULL)) AS usd, COUNTIF(rate_date = source_date) AS days FROM fxd GROUP BY 1),
fx0 AS (SELECT usd FROM fxm WHERE usd IS NOT NULL ORDER BY mon LIMIT 1),
skumap AS (SELECT item_name AS nm, ARRAY_AGG(UPPER(TRIM(sku)) ORDER BY order_date DESC LIMIT 1)[OFFSET(0)] AS sku FROM ${SHOP} WHERE sku IS NOT NULL AND TRIM(sku) != '' GROUP BY 1),
raw AS (
  SELECT 'Shopify' AS platform,
    CASE source_system WHEN 'shopify_usa' THEN 'US' WHEN 'shopify_uae' THEN 'UAE' WHEN 'shopify_uk' THEN 'UK' ELSE UPPER(REPLACE(source_system, 'shopify_', '')) END AS country,
    CAST(order_id AS STRING) AS oid, order_date AS d, NULLIF(UPPER(TRIM(sku)), '') AS sku, item_name AS nm, CAST(qty AS FLOAT64) AS qty,
    CAST(total_excl_tax AS FLOAT64) AS inv, cancelled_at IS NOT NULL AS cxl,
    CAST(IFNULL(refunded_total_incl_tax, 0) AS FLOAT64) * IFNULL(SAFE_DIVIDE(CAST(total_excl_tax AS FLOAT64), CAST(final_total_incl_tax AS FLOAT64)), 1) AS refund,
    customer_id AS cust,
    COALESCE(NULLIF(LOWER(utm_source), ''), REGEXP_EXTRACT(LOWER(referring_site), r'https?://(?:www\\.|l\\.|m\\.)?([^/]+)'), NULLIF(source_name, ''), '(direct)') AS src,
    IFNULL(order_fulfillment_status, '') AS ful, order_name AS oname,
    shipping_city AS city_raw, shipping_state AS state_raw
  FROM ${SHOP}
  WHERE order_date BETWEEN @lo AND @hi AND (financial_status IS NULL OR financial_status != 'voided') AND NOT ${DRAFT0}
  UNION ALL
  SELECT 'Amazon', Country, OrderId, OrderDate, NULLIF(REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', ''), ''), CAST(NULL AS STRING), CAST(ItemQty AS FLOAT64),
    CAST(SellingPrice_Inc_GST AS FLOAT64), IFNULL(Order_Status, '') = 'Cancelled', 0, CustomerId, CAST(NULL AS STRING), '', CAST(OrderId AS STRING),
    CAST(City AS STRING), CAST(State AS STRING)
  FROM ${FACT}
  WHERE Channel = 'International' AND SubChannel = 'Amazon International' AND OrderDate BETWEEN @lo AND @hi
),
lines AS (
  SELECT r.* REPLACE (COALESCE(r.sku, sm.sku) AS sku), r.platform = 'Shopify' AND r.sku IS NULL AS nosku, CONCAT(platform, ' ', country) AS store,
    CASE country WHEN 'UAE' THEN 'AED' WHEN 'US' THEN 'USD' WHEN 'UK' THEN 'GBP' ELSE '?' END AS ccy,
    CASE country WHEN 'UAE' THEN ${VAT.UAE} WHEN 'UK' THEN ${VAT.UK} ELSE 0 END AS vat,
    COALESCE(m.usd, (SELECT usd FROM fx0)) * CASE country WHEN 'UAE' THEN 1 / ${AED_PER_USD} WHEN 'UK' THEN ${GBP_IN_USD} ELSE 1 END AS rate,
    CASE WHEN r.d BETWEEN @s AND @e THEN 'cur' WHEN r.d BETWEEN @ps AND @pe THEN 'prev' END AS p
  FROM raw r LEFT JOIN fxm m ON m.mon = FORMAT_DATE('%Y-%m', r.d) LEFT JOIN skumap sm ON r.sku IS NULL AND r.platform = 'Shopify' AND sm.nm = r.nm
  WHERE @pf = '' OR r.platform = @pf
),
l AS (SELECT *, inv * rate AS inv_inr, inv / (1 + vat) * rate AS ex_inr, refund / (1 + vat) * rate AS refund_ex_inr FROM lines)`
}

const ACTIVE = 'NOT cxl'
export const INTL_QUERIES = {
  totals: `SELECT p, SUM(IF(${ACTIVE}, ex_inr, 0)) AS ex, SUM(IF(${ACTIVE}, inv_inr, 0)) AS inv,
    COUNT(DISTINCT IF(${ACTIVE}, CONCAT(store, oid), NULL)) AS orders, SUM(IF(${ACTIVE}, qty, 0)) AS units,
    COUNT(DISTINCT IF(cxl, CONCAT(store, oid), NULL)) AS cxl_orders, SUM(IF(cxl, ex_inr, 0)) AS cxl_ex,
    SUM(IF(${ACTIVE}, refund_ex_inr, 0)) AS refund_ex, COUNT(DISTINCT IF(${ACTIVE}, cust, NULL)) AS custs
    FROM l WHERE p IS NOT NULL GROUP BY p`,
  stores: `SELECT p, store, platform, country, ANY_VALUE(ccy) AS ccy, SUM(IF(${ACTIVE}, inv, 0)) AS inv_local, SUM(IF(${ACTIVE}, ex_inr, 0)) AS ex,
    SUM(IF(${ACTIVE}, inv_inr, 0)) AS inv, COUNT(DISTINCT IF(${ACTIVE}, oid, NULL)) AS orders, SUM(IF(${ACTIVE}, qty, 0)) AS units,
    COUNT(DISTINCT IF(cxl, oid, NULL)) AS cxl_orders, SUM(IF(${ACTIVE}, refund_ex_inr, 0)) AS refund_ex
    FROM l WHERE p IS NOT NULL GROUP BY 1, 2, 3, 4`,
  monthly: `SELECT FORMAT_DATE('%Y-%m', d) AS mon, store, SUM(IF(${ACTIVE}, ex_inr, 0)) AS ex, COUNT(DISTINCT IF(${ACTIVE}, oid, NULL)) AS orders
    FROM l WHERE d >= @ts AND d <= @e GROUP BY 1, 2`,
  // Both periods (the hero chart draws the previous one dashed), plus 'pm' = every day of the month before @s, for the
  // month pace ("vs last month at this point"). A 'pm' day can also be a 'prev' day: they are separate rows.
  daily: `SELECT p, d, store, SUM(IF(${ACTIVE}, ex_inr, 0)) AS ex, COUNT(DISTINCT IF(${ACTIVE}, oid, NULL)) AS orders, SUM(IF(${ACTIVE}, qty, 0)) AS units
    FROM l WHERE p IS NOT NULL GROUP BY 1, 2, 3
    UNION ALL
    SELECT 'pm', d, store, SUM(IF(${ACTIVE}, ex_inr, 0)), COUNT(DISTINCT IF(${ACTIVE}, oid, NULL)), SUM(IF(${ACTIVE}, qty, 0))
    FROM l WHERE d BETWEEN DATE_TRUNC(DATE_SUB(@s, INTERVAL 1 MONTH), MONTH) AND LAST_DAY(DATE_SUB(@s, INTERVAL 1 MONTH)) GROUP BY 1, 2, 3`,
  products: `, names AS (SELECT UPPER(TRIM(sku)) AS sku, ARRAY_AGG(item_name ORDER BY order_date DESC LIMIT 1)[OFFSET(0)] AS nm FROM ${SHOP} WHERE sku IS NOT NULL AND TRIM(sku) != '' GROUP BY 1)
    SELECT COALESCE(l.sku, l.nm, '(no SKU)') AS k, ANY_VALUE(l.sku) AS sku, COALESCE(ANY_VALUE(l.nm), ANY_VALUE(n.nm)) AS nm, ANY_VALUE(im.Category_Name) AS cat,
      STRING_AGG(DISTINCT l.store, ', ') AS stores,
      SUM(IF(p = 'cur', qty, 0)) AS units, COUNT(DISTINCT IF(p = 'cur', CONCAT(l.store, oid), NULL)) AS orders, SUM(IF(p = 'cur', ex_inr, 0)) AS ex,
      SUM(IF(p = 'prev', ex_inr, 0)) AS prev_ex, SUM(IF(p = 'prev', qty, 0)) AS prev_units
    FROM l LEFT JOIN names n ON n.sku = l.sku LEFT JOIN ${IM} im ON im.sku_key = l.sku
    WHERE p IS NOT NULL AND ${ACTIVE} GROUP BY 1 HAVING ex > 0 OR prev_ex > 0 ORDER BY ex DESC, prev_ex DESC LIMIT 40`,
  sources: `SELECT src, COUNT(DISTINCT IF(p = 'cur', CONCAT(store, oid), NULL)) AS orders, SUM(IF(p = 'cur', ex_inr, 0)) AS ex, SUM(IF(p = 'prev', ex_inr, 0)) AS prev_ex
    FROM l WHERE platform = 'Shopify' AND p IS NOT NULL AND ${ACTIVE} GROUP BY 1 HAVING orders > 0 OR prev_ex > 0 ORDER BY ex DESC LIMIT 40`,
  unfulfilled: `SELECT store, COUNT(DISTINCT oid) AS orders, MIN(d) AS oldest, SUM(ex_inr) AS ex
    FROM l WHERE platform = 'Shopify' AND p = 'cur' AND ${ACTIVE} AND ful != 'fulfilled' GROUP BY 1`,
  rates: `SELECT mon, usd, days FROM fxm WHERE mon BETWEEN FORMAT_DATE('%Y-%m', @s) AND FORMAT_DATE('%Y-%m', @e) ORDER BY mon`,
  // Desktop page extras.
  unfulfilledList: `SELECT store, ANY_VALUE(oname) AS oname, MIN(d) AS d, SUM(ex_inr) AS ex, SUM(qty) AS units
    FROM l WHERE platform = 'Shopify' AND p = 'cur' AND ${ACTIVE} AND ful != 'fulfilled' GROUP BY store, oid ORDER BY d, oname LIMIT 500`,
  noSku: `SELECT nm, LOGICAL_OR(sku IS NOT NULL) AS matched, SUM(qty) AS units, COUNT(*) AS line_count
    FROM l WHERE p = 'cur' AND nosku AND ${ACTIVE} GROUP BY nm ORDER BY units DESC`,
  drafts: `SELECT ${SHOP_STORE} AS store, order_name AS oname, MIN(order_date) AS d, ANY_VALUE(item_name) AS item, LOGICAL_OR(cancelled_at IS NOT NULL) AS cxl
    FROM ${SHOP} WHERE @pf IN ('', 'Shopify') AND order_date BETWEEN @s AND @e AND ${DRAFT0} GROUP BY 1, 2 ORDER BY d`,
  olderOpen: `SELECT ${SHOP_STORE} AS store, COUNT(DISTINCT order_id) AS orders, MIN(order_date) AS oldest
    FROM ${SHOP} WHERE @pf IN ('', 'Shopify') AND order_date < @s AND IFNULL(order_fulfillment_status, '') != 'fulfilled' AND cancelled_at IS NULL
      AND IFNULL(financial_status, '') NOT IN ('voided', 'refunded') AND NOT ${DRAFT0} GROUP BY 1`,
  // By state and city (shipping address, cleaned in api/_intlPlaces.js).
  places: placesSQL(),
  // India link (NRI proxy) on Shopify orders: counts only (api/_intlNri.js).
  nri: nriSQL(),
  firstSale: `SELECT store, MIN(d) AS d FROM (
      SELECT ${SHOP_STORE} AS store, 'Shopify' AS pf, order_date AS d FROM ${SHOP} WHERE NOT ${DRAFT0}
      UNION ALL SELECT CONCAT('Amazon ', Country), 'Amazon', OrderDate FROM ${FACT} WHERE Channel = 'International' AND SubChannel = 'Amazon International')
    WHERE @pf = '' OR pf = @pf GROUP BY 1`,
}

const n = v => (v == null ? 0 : typeof v === 'object' && 'value' in v ? Number(v.value) : Number(v)) || 0
const day = v => (v == null ? null : typeof v === 'object' && 'value' in v ? v.value : String(v).slice(0, 10))
const dailyOf = (rows, keep) => (rows || []).filter(x => keep(x.p)).map(x => ({ d: day(x.d), store: x.store, ex: n(x.ex), orders: n(x.orders), units: n(x.units) }))
const totalsOf = r => {
  const t = { ex: n(r?.ex), inv: n(r?.inv), orders: n(r?.orders), units: n(r?.units), cxlOrders: n(r?.cxl_orders), cxlEx: n(r?.cxl_ex), refundEx: n(r?.refund_ex), custs: n(r?.custs) }
  t.aov = t.orders ? t.ex / t.orders : 0
  return t
}

// 'facebook', 'facebook.com', 'l.facebook.com' … are one source; the same for instagram and google.
export const sourceName = src => {
  const s = String(src || '(direct)').toLowerCase()
  for (const k of ['facebook', 'instagram', 'google', 'youtube', 'bing']) if (s === k || s.includes(`${k}.`)) return k
  return s
}
export function mergeSources(rows) {
  const m = new Map()
  for (const x of rows) {
    const k = sourceName(x.src)
    const a = m.get(k) || { src: k, orders: 0, ex: 0, prevEx: 0 }
    a.orders += n(x.orders); a.ex += n(x.ex); a.prevEx += n(x.prev_ex)
    m.set(k, a)
  }
  return [...m.values()].sort((a, b) => b.ex - a.ex || b.prevEx - a.prevEx)
}

export function shapeIntl(v, r) {
  const tot = p => totalsOf((r.totals || []).find(x => x.p === p))
  const storeMap = new Map()
  for (const x of r.stores || []) {
    const s = storeMap.get(x.store) || { store: x.store, platform: x.platform, country: x.country, ccy: x.ccy, cur: totalsOf(null), prev: totalsOf(null), localCur: 0, localPrev: 0 }
    const t = totalsOf({ ex: x.ex, inv: x.inv, orders: x.orders, units: x.units, cxl_orders: x.cxl_orders, refund_ex: x.refund_ex })
    if (x.p === 'cur') { s.cur = t; s.localCur = n(x.inv_local) } else { s.prev = t; s.localPrev = n(x.inv_local) }
    storeMap.set(x.store, s)
  }
  const stores = [...storeMap.values()].filter(s => s.cur.ex || s.prev.ex || s.cur.cxlOrders).sort((a, b) => b.cur.ex - a.cur.ex || b.prev.ex - a.prev.ex)
  const rates = (r.rates || []).map(x => {
    const usd = n(x.usd)
    return { mon: x.mon, usd, aed: usd / AED_PER_USD, gbp: usd * GBP_IN_USD, days: n(x.days) }
  })
  return {
    start: v.start, end: v.end, prevStart: v.ps, prevEnd: v.pe, trendStart: v.ts,
    totals: { cur: tot('cur'), prev: tot('prev') },
    stores,
    monthly: (r.monthly || []).map(x => ({ mon: x.mon, store: x.store, ex: n(x.ex), orders: n(x.orders) })),
    daily: dailyOf(r.daily, p => p == null || p === 'cur'),
    prevDaily: dailyOf(r.daily, p => p === 'prev'),
    lastMonthDaily: dailyOf(r.daily, p => p === 'pm'),
    products: (r.products || []).map(x => ({ key: x.k, sku: x.sku || null, name: x.nm || x.sku || '(no name)', category: x.cat || null, stores: x.stores || '', units: n(x.units), orders: n(x.orders), ex: n(x.ex), prevEx: n(x.prev_ex), prevUnits: n(x.prev_units) })),
    sources: mergeSources(r.sources || []),
    unfulfilled: (r.unfulfilled || []).map(x => ({ store: x.store, orders: n(x.orders), oldest: day(x.oldest), ex: n(x.ex) })),
    rates,
    platform: v.pf || '',
    unfulfilledList: (r.unfulfilledList || []).map(x => ({ store: x.store, order: x.oname || '', d: day(x.d), ex: n(x.ex), units: n(x.units) })),
    noSku: (r.noSku || []).map(x => ({ name: x.nm || '(no name)', matched: !!x.matched, units: n(x.units), lines: n(x.line_count) })),
    drafts: (r.drafts || []).map(x => ({ store: x.store, order: x.oname || '', d: day(x.d), item: x.item || '', cancelled: !!x.cxl })),
    olderOpen: (r.olderOpen || []).map(x => ({ store: x.store, orders: n(x.orders), oldest: day(x.oldest) })),
    places: shapePlaces(r.places),
    nri: shapeNri(r.nri),
    firstSale: Object.fromEntries((r.firstSale || []).map(x => [x.store, day(x.d)])),
  }
}

const cache = new Map() // key → { at, body }
const TTL = 30 * 60 * 1000

export async function intlSalesHandler(req, res, timer) {
  const v = validateIntlRequest(req.body)
  if (v.error) return res.status(400).json({ error: v.error })
  const key = `${v.start}|${v.end}|${v.pf}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL && req.body?.nocache !== true) {
    timer?.markCacheHit?.(`intlSales|${key}`); timer?.finish?.(res)
    return res.json(hit.body)
  }
  timer?.markCacheMiss?.(`intlSales|${key}`)
  try {
    const bq = getBQ()
    const base = intlBaseSQL()
    const params = { s: v.start, e: v.end, ps: v.ps, pe: v.pe, ts: v.ts, lo: v.lo, hi: v.end, pf: v.pf }
    const entries = await Promise.all(Object.entries(INTL_QUERIES).map(async ([k, q]) => {
      const [rows] = await bq.query({ query: `${base}\n${q}`, params, location: 'asia-south1', maximumBytesBilled: '5000000000' })
      return [k, rows]
    }))
    const body = shapeIntl(v, Object.fromEntries(entries))
    if (cache.size > 100) cache.clear()
    cache.set(key, { at: Date.now(), body })
    timer?.finish?.(res)
    return res.json(body)
  } catch (e) {
    timer?.finish?.(res)
    return res.status(500).json({ error: String(e.message || e).slice(0, 300) })
  }
}
