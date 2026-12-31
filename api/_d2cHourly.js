// D2C hourly sales (Sales > D2C > Today's hourly sales): POST /api/bq { phase: 'd2c_hourly', date, sub }.
//
// Reads the raw Shopify order tables directly (Frido_BigQuery.Frido_Dev_Shopify_orders_partitioned and the Mobility
// one): they are synced every ~30-40 min, while fact_all_platform_sales_report only rebuilds once a day. Both are
// partitioned by created_at, so a call reads only the chosen day and the day before.
//
// Same D2C rule as the D2C tab (reconciled order-for-order and rupee-for-rupee against fact_all_platform_sales_report
// for 24 Dec 2026): orders named #MF… (MyFrido) / #FM… (Mobility), not Retail Store POS orders (EBO), revenue = the
// order's total_price (gross inc GST, cancelled orders included, like the D2C tab's Gross revenue). Each order's
// latest synced copy is used. MyFrido / Mobility here = the Shopify store (order prefix); the D2C tab additionally
// counts Mobility-store lines of non-Mobility products as MyFrido, so a sub-tab can differ slightly. Overall matches.
//
// "So far" comparison: for today, yesterday is cut at the same time of day as today's latest synced order, so a sync
// lag never reads as a sales drop. For a past date both days are complete.
//
// Cost: one query per day for all three store tabs (hourlySnapshotSQL), cached 5 min for today. The store tables hold
// several copies of each order (one per sync), so even two days is a fair read; reading them once keeps it small.
import { getBQ } from './_bq.js'

const T_MF = '`frido-429506.Frido_BigQuery.Frido_Dev_Shopify_orders_partitioned`'
const T_FM = '`frido-429506.Frido_BigQuery.Frido_Dev_Shopify_Mobility_orders_partitioned`'
export const D2C_HOURLY_SUBS = ['', 'MyFrido', 'Mobility']
const TZ = 'Asia/Kolkata'

export const todayIST = (now = new Date()) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)
const prevDay = d => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10) }

export function validateHourlyRequest(body, now = new Date()) {
  const today = todayIST(now)
  const date = body?.date || today
  const sub = body?.sub || ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < '2024-01-01') return { error: 'Bad date' }
  if (!D2C_HOURLY_SUBS.includes(sub)) return { error: 'Bad sub' }
  return { date, sub, isToday: date === today }
}

// One branch per store table: that day + the day before, latest copy of each order, the fields the page needs.
const branch = (table, store) => `
  SELECT '${store}' AS store, name, created_at, SAFE_CAST(total_price AS NUMERIC) AS rev, cancelled_at IS NOT NULL AS cancelled,
    CASE
      WHEN UPPER(payment_gateway_names) LIKE '%PPCOD%' OR financial_status = 'partially_paid' THEN 'Partial COD'
      WHEN UPPER(payment_gateway_names) LIKE '%CASH%' OR UPPER(payment_gateway_names) LIKE '%COD%' THEN 'COD'
      WHEN (payment_gateway_names IS NULL OR TRIM(payment_gateway_names) = '') AND financial_status = 'pending' THEN 'COD'
      ELSE 'Prepaid'
    END AS payment_type,
    (SELECT NULLIF(LOWER(TRIM(na.value)), '') FROM UNNEST(note_attributes) na WHERE LOWER(na.name) = 'utm_source' LIMIT 1) AS utm_source,
    source_name,
    ARRAY(SELECT AS STRUCT COALESCE(NULLIF(TRIM(li.sku), ''), li.title) AS sku, CONCAT(COALESCE(li.title, ''), IF(COALESCE(TRIM(li.variant_title), '') = '', '', CONCAT(' · ', li.variant_title))) AS title,
            COALESCE(li.title, '') AS family, NULLIF(TRIM(li.variant_title), '') AS variant,
            CAST(COALESCE(li.quantity, 0) AS INT64) AS qty,
            COALESCE(SAFE_CAST(li.price AS NUMERIC), 0) * COALESCE(li.quantity, 0) - COALESCE(SAFE_CAST(li.total_discount AS NUMERIC), 0) AS value
          FROM UNNEST(line_items) li) AS lines
  FROM ${table}
  WHERE created_at >= TIMESTAMP_SUB(TIMESTAMP(@d, '${TZ}'), INTERVAL 1 DAY)
    AND created_at < TIMESTAMP_ADD(TIMESTAMP(@d, '${TZ}'), INTERVAL 1 DAY)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id ORDER BY updated_at DESC, _daton_batch_runtime DESC) = 1`

// One query per day for all three store tabs (Overall / MyFrido / Mobility). The two store tables are read once: orders
// are boiled down in SQL to small groups (store prefix × day × window × hour × payment type × source × cancelled), each
// carrying its products, and rowsForSub() below adds the groups up into the rows shapeHourly() reads. The earlier version
// ran six queries per store tab, each re-reading both tables: for one day and all three tabs that was about 7.9 GiB,
// this is about 0.45 GiB (measured Dec 2026), with the same numbers.
// day: 'cur' (the chosen day) / 'prev' (the day before). w: 'cur' (the chosen day, up to the cutoff), 'cmp' (the day
// before up to the same time of day), 'rest' (rest of the day before).
const dayStart = `TIMESTAMP(@d, '${TZ}')`
export const hourlySnapshotSQL = () => `
WITH raw AS (${branch(T_MF, 'MyFrido')}
  UNION ALL ${branch(T_FM, 'Mobility')}
),
o AS (
  SELECT *, IF(name LIKE '#MF%', 'MyFrido', 'Mobility') AS pfx,
    IF(created_at >= ${dayStart}, 'cur', 'prev') AS day, EXTRACT(HOUR FROM created_at AT TIME ZONE '${TZ}') AS hr
  FROM raw
  WHERE (name LIKE '#MF%' OR name LIKE '#FM%') AND COALESCE(source_name, '') != 'Retail Store'
),
-- Today's cutoff = the newest order synced in either store (how far the Shopify sync has got), not the newest order of the
-- chosen store: Mobility can go an hour without an order, and yesterday must still be cut at the sync time. Every copy of
-- an order has the same created_at, so this reads that one column of today's partition only.
cut AS (
  SELECT IF(@isToday, COALESCE((SELECT MAX(created_at) FROM (
      SELECT created_at FROM ${T_MF} WHERE created_at >= ${dayStart} AND created_at < TIMESTAMP_ADD(${dayStart}, INTERVAL 1 DAY)
      UNION ALL
      SELECT created_at FROM ${T_FM} WHERE created_at >= ${dayStart} AND created_at < TIMESTAMP_ADD(${dayStart}, INTERVAL 1 DAY))), ${dayStart}),
    TIMESTAMP_ADD(${dayStart}, INTERVAL 1 DAY)) AS c
),
ow AS (
  SELECT o.*, CASE WHEN day = 'cur' THEN 'cur' WHEN created_at <= TIMESTAMP_SUB(cut.c, INTERVAL 1 DAY) THEN 'cmp' ELSE 'rest' END AS w
  FROM o CROSS JOIN cut
),
g AS (
  SELECT pfx, day, w, hr, payment_type, COALESCE(utm_source, CONCAT('~', COALESCE(NULLIF(source_name, ''), 'unknown'))) AS source, cancelled,
    COUNT(*) AS orders, SUM(rev) AS rev, SUM((SELECT SUM(qty) FROM UNNEST(lines))) AS units, MAX(created_at) AS latest,
    ARRAY_CONCAT_AGG(ARRAY(SELECT AS STRUCT l.sku, l.title, l.family, l.variant, l.qty, l.value, name FROM UNNEST(lines) l)) AS ls
  FROM ow GROUP BY pfx, day, w, hr, payment_type, source, cancelled
)
SELECT (SELECT c FROM cut) AS cutoff,
  ARRAY(
    SELECT AS STRUCT g.* EXCEPT (ls),
      -- an order sits in exactly one group, so products' order counts can be added across groups. A SKU sold under two
      -- names takes the same one every time (MAX here and in rowsForSub; it used to be ANY_VALUE, so its family could change).
      ARRAY(SELECT AS STRUCT x.sku, MAX(x.title) AS title, MAX(x.family) AS family, MAX(x.variant) AS variant,
              SUM(x.qty) AS units, SUM(x.value) AS value, COUNT(DISTINCT x.name) AS orders
            FROM UNNEST(g.ls) x GROUP BY x.sku) AS lines
    FROM g) AS grps`

// The snapshot's groups → the rows the six old queries returned, for one store tab ('' = both). Pure (unit-tested).
export function rowsForSub(snap, sub = '') {
  const gs = (snap?.grps || []).filter(g => !sub || g.pfx === sub)
  const add = (m, key, init, fn) => { const e = m.get(key) || init(); fn(e); m.set(key, e) }
  const hourly = new Map(), payment = new Map(), sources = new Map(), products = new Map(), cur = new Map()
  let latest = null, curOrders = 0
  for (const g of gs) {
    const rev = n(g.rev), orders = n(g.orders), units = n(g.units), cx = g.cancelled === true
    add(hourly, `${g.day}|${g.hr}`, () => ({ day: g.day, hr: n(g.hr), orders: 0, rev: 0, c_orders: 0, c_rev: 0, units: 0 }), e => {
      e.orders += orders; e.rev += rev; e.units += units; if (cx) { e.c_orders += orders; e.c_rev += rev }
    })
    add(payment, `${g.w}|${g.payment_type}`, () => ({ w: g.w, payment_type: g.payment_type, orders: 0, rev: 0, units: 0, c_orders: 0, c_rev: 0 }), e => {
      e.orders += orders; e.rev += rev; e.units += units; if (cx) { e.c_orders += orders; e.c_rev += rev }
    })
    add(sources, `${g.w}|${g.source}`, () => ({ w: g.w, source: g.source, orders: 0, rev: 0 }), e => { e.orders += orders; e.rev += rev })
    if (g.day === 'cur') {
      curOrders += orders
      const t = ts(g.latest)
      if (t && (!latest || new Date(t) > new Date(latest))) latest = t
    }
    for (const l of g.lines || []) {
      add(products, `${g.w}|${l.sku}`, () => ({ w: g.w, sku: l.sku, title: null, family: null, variant: null, units: 0, value: 0, orders: 0 }), e => {
        e.units += n(l.units); e.value += n(l.value); e.orders += n(l.orders)
        for (const f of ['title', 'family', 'variant']) if (l[f] != null && (e[f] == null || l[f] > e[f])) e[f] = l[f]
      })
      if (g.w === 'cur') cur.set(l.sku, (cur.get(l.sku) || 0) + n(l.value))
    }
  }
  // Hour by hour for today's top 25 SKUs (the product drawer): day = cur / prev, whole days.
  const top = new Set([...cur.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([s]) => s))
  const productHours = new Map()
  for (const g of gs) for (const l of g.lines || []) {
    if (!top.has(l.sku)) continue
    add(productHours, `${g.day}|${g.hr}|${l.sku}`, () => ({ day: g.day, hr: n(g.hr), sku: l.sku, units: 0, value: 0 }), e => { e.units += n(l.units); e.value += n(l.value) })
  }
  return {
    hourly: [...hourly.values()], payment: [...payment.values()], sources: [...sources.values()],
    products: [...products.values()], product_hours: [...productHours.values()],
    meta: [{ cutoff: ts(snap?.cutoff), latest, cur_orders: curOrders }],
  }
}
// Shopify source_name for orders without a UTM source. The numeric ones are sales-channel app ids; labels inferred from the
// order tags they carry (Dec 2026): frido-checkout / frido-inhouse, Clickpost_ReplacementExchange, agent_EMP… / serv.
const SOURCE_LABELS = {
  '432505978881': 'Website checkout',
  '232378302465': 'Website checkout (bank-offer app)',
  '3366107': 'Clickpost exchange / replacement',
  '398097514497': 'Agent / service orders',
  shopify_draft_order: 'Draft orders (agents)',
  web: 'Shopify web',
}
export const sourceLabel = s => {
  if (!s || s[0] !== '~') return { label: s || 'unknown', utm: true }
  const raw = s.slice(1)
  return { label: `No UTM · ${SOURCE_LABELS[raw] || (raw.startsWith('channel:') ? 'Other sales channel' : raw)}`, utm: false, raw }
}
const n = v => (v == null ? 0 : Number(v) || 0)
const ts = v => (v == null ? null : (v.value ?? v))

// Raw query rows → page payload. Pure (unit-tested in src/sales/d2c/hourly/d2cHourly.test.js).
export function shapeHourly({ date, sub, isToday }, r) {
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, rev: 0, orders: 0, units: 0, cRev: 0, cOrders: 0, prevRev: 0, prevOrders: 0, prevUnits: 0, prevCRev: 0, prevCOrders: 0 }))
  for (const x of r.hourly || []) {
    const h = hours[n(x.hr)]
    if (!h) continue
    if (x.day === 'cur') Object.assign(h, { rev: n(x.rev), orders: n(x.orders), units: n(x.units), cRev: n(x.c_rev), cOrders: n(x.c_orders) })
    else Object.assign(h, { prevRev: n(x.rev), prevOrders: n(x.orders), prevUnits: n(x.units), prevCRev: n(x.c_rev), prevCOrders: n(x.c_orders) })
  }
  const tot = ws => (r.payment || []).filter(x => ws.includes(x.w)).reduce((a, x) => ({ rev: a.rev + n(x.rev), orders: a.orders + n(x.orders), units: a.units + n(x.units), cRev: a.cRev + n(x.c_rev), cOrders: a.cOrders + n(x.c_orders) }), { rev: 0, orders: 0, units: 0, cRev: 0, cOrders: 0 })
  const withAov = t => ({ ...t, aov: t.orders ? t.rev / t.orders : 0 })
  const by = (rows, keyOf, extra = () => ({})) => {
    const m = new Map()
    for (const x of rows || []) {
      const k = keyOf(x)
      const e = m.get(k) || { key: k, rev: 0, orders: 0, prevRev: 0, prevOrders: 0, ...extra(x) }
      if (x.w === 'cur') { e.rev += n(x.rev ?? x.value); e.orders += n(x.orders); if ('units' in e) e.units += n(x.units) }
      else if (x.w === 'cmp') { e.prevRev += n(x.rev ?? x.value); e.prevOrders += n(x.orders); if ('prevUnits' in e) e.prevUnits += n(x.units) }
      m.set(k, e)
    }
    return [...m.values()].filter(e => e.rev || e.orders || e.prevRev || e.prevOrders)
  }
  const ORDER = ['Prepaid', 'COD', 'Partial COD']
  const payment = by(r.payment, x => x.payment_type).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
  // Cancelled orders per payment type (today / comparison window), for the desktop Payment mix.
  for (const p of payment) {
    Object.assign(p, { cRev: 0, cOrders: 0, prevCRev: 0, prevCOrders: 0 })
    for (const x of r.payment || []) {
      if (x.payment_type !== p.key) continue
      if (x.w === 'cur') { p.cRev += n(x.c_rev); p.cOrders += n(x.c_orders) } else if (x.w === 'cmp') { p.prevCRev += n(x.c_rev); p.prevCOrders += n(x.c_orders) }
    }
  }
  const sources = by(r.sources, x => x.source).sort((a, b) => b.rev - a.rev || b.prevRev - a.prevRev).map(e => ({ ...e, ...sourceLabel(e.key) }))
  const allProducts = by(r.products, x => x.sku, x => ({ title: x.title || x.sku, family: x.family || x.title || x.sku, variant: x.variant || null, units: 0, prevUnits: 0 }))
  // Share base for products = line value of every product sold (not just the top 25).
  const productTotals = allProducts.reduce((a, p) => ({ value: a.value + p.rev, prevValue: a.prevValue + p.prevRev, units: a.units + p.units, prevUnits: a.prevUnits + p.prevUnits }), { value: 0, prevValue: 0, units: 0, prevUnits: 0 })
  const ph = new Map()
  for (const x of r.product_hours || []) {
    const e = ph.get(x.sku) || { v: Array(24).fill(0), u: Array(24).fill(0), pv: Array(24).fill(0), pu: Array(24).fill(0) }
    const h = n(x.hr)
    if (h < 0 || h > 23) continue
    if (x.day === 'cur') { e.v[h] += n(x.value); e.u[h] += n(x.units) } else { e.pv[h] += n(x.value); e.pu[h] += n(x.units) }
    ph.set(x.sku, e)
  }
  const products = [...allProducts].sort((a, b) => b.rev - a.rev).slice(0, 25)
    .map(({ key, title, family, variant, rev, orders, units, prevRev, prevUnits }) => ({ sku: key, title, family, variant, value: rev, orders, units, prevValue: prevRev, prevUnits, hours: ph.get(key) || null }))
  // Top movers (desktop): the 50 products with the biggest ₹ change vs the comparison, either way, from every product
  // (today's top 25 alone would miss a product that fell out of it).
  const productMovers = allProducts.filter(p => p.rev !== p.prevRev).sort((a, b) => Math.abs(b.rev - b.prevRev) - Math.abs(a.rev - a.prevRev)).slice(0, 50)
    .map(({ key, title, family, variant, rev, orders, units, prevRev, prevUnits }) => ({ sku: key, title, family, variant, value: rev, orders, units, prevValue: prevRev, prevUnits }))
  // Product families: variants (size / colour) of the same product title added up.
  const fam = new Map()
  for (const p of allProducts) {
    const e = fam.get(p.family) || { family: p.family, value: 0, prevValue: 0, units: 0, prevUnits: 0, variants: 0 }
    e.value += p.rev; e.prevValue += p.prevRev; e.units += p.units; e.prevUnits += p.prevUnits; if (p.rev || p.units) e.variants += 1
    fam.set(p.family, e)
  }
  const families = [...fam.values()].filter(f => f.value || f.prevValue).sort((a, b) => b.value - a.value).slice(0, 25)
  const meta = (r.meta || [])[0] || {}
  return {
    date, prevDate: prevDay(date), sub, isToday,
    cutoff: ts(meta.cutoff), latestOrderAt: ts(meta.latest),
    totals: { cur: withAov(tot(['cur'])), cmp: withAov(tot(['cmp'])), prevFull: withAov(tot(['cmp', 'rest'])) },
    hours, payment, sources, products, productMovers, productTotals, families,
  }
}

// Server cache: one snapshot per day serves all three store tabs. Today's is fresh for 5 minutes, a past day's for 6 hours.
// Requests that arrive while a snapshot is being read share that read.
const cache = new Map() // date → { at, ttl, snap }
const inflight = new Map() // date → Promise<snap>
const TTL_TODAY = 5 * 60 * 1000, TTL_PAST = 6 * 60 * 60 * 1000

async function readSnapshot(v) {
  const bq = getBQ()
  const [rows] = await bq.query({ query: hourlySnapshotSQL(), params: { d: v.date, isToday: v.isToday }, location: 'asia-south1', maximumBytesBilled: '5000000000' })
  return rows[0] || { cutoff: null, grps: [] }
}

export async function d2cHourlyHandler(req, res, timer) {
  const v = validateHourlyRequest(req.body)
  if (v.error) return res.status(400).json({ error: v.error })
  const key = `${v.date}|${v.sub}`
  const hit = cache.get(v.date)
  if (hit && Date.now() - hit.at < hit.ttl && req.body?.nocache !== true) {
    timer?.markCacheHit?.(`d2cHourly|${key}`); timer?.finish?.(res)
    return res.json(shapeHourly(v, rowsForSub(hit.snap, v.sub)))
  }
  timer?.markCacheMiss?.(`d2cHourly|${key}`)
  try {
    let p = req.body?.nocache === true ? null : inflight.get(v.date)
    if (!p) {
      p = readSnapshot(v)
      inflight.set(v.date, p)
      p.then(snap => {
        if (cache.size > 60) cache.clear()
        cache.set(v.date, { at: Date.now(), ttl: v.isToday ? TTL_TODAY : TTL_PAST, snap })
      }, () => {}).finally(() => { if (inflight.get(v.date) === p) inflight.delete(v.date) })
    }
    const snap = await p
    const body = shapeHourly(v, rowsForSub(snap, v.sub))
    timer?.finish?.(res)
    return res.json(body)
  } catch (e) {
    timer?.finish?.(res)
    return res.status(500).json({ error: String(e.message || e).slice(0, 300) })
  }
}
