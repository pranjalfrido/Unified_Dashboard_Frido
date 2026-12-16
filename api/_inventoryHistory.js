// Historical inventory (Inventory Health > "Historical inventory" section): POST /api/inventory with mode: 'history'.
// Reads production.inventory_daily_page (one row per day × facility × master SKU, written hourly / backfilled by
// scripts/inventory-daily-page.mjs, plus a zero row with facility NULL for every item-master SKU that had no stock that
// day). Admin only: checked here (requireActiveAdmin) whatever PERMISSION_ENFORCE says and whatever the NavAI secret
// lets through the middleware; api/_permissionMap.js lists the same rule so the middleware also refuses it.
//
// kind 'summary' — per-day totals (RTD / RAW / RAW blocked) for the range and filters, with each day's cutoff/meta.
// kind 'detail'  — the same days, plus facility × day totals and master SKU × day totals (the stuck-stock window of
//                  30 days is always fetched, even for a 7-day range). facs = facilities where the SKU had stock in the
//                  requested range (any facility, whatever the facility filter): "stock elsewhere" on the OOS list;
//                  everLast = last day since 20 Oct with stock anywhere (null = never stocked since history began).
// kind 'long'    — date × facility × master SKU rows with stock, for the Excel's long sheet, at most 15 days a call.
//
// Filters follow Health: category, subCategory, productId, search narrow which SKUs count; location and facility narrow
// which facilities are summed (a SKU with no row at the selected facilities counts as 0 there, as Health shows it).
// Requests without mode: 'history' never reach this file (api/inventory.js), so the Health payload is unchanged.
import { getBQ } from './_bq.js'
import { requireActiveAdmin, getAdminClient } from './_auth.js'

const PAGE = '`frido-429506.production.inventory_daily_page`'
export const HISTORY_START = '2026-10-20'
export const MAX_RANGE_DAYS = 90
export const STUCK_WINDOW_DAYS = 30
export const LONG_CHUNK_DAYS = 15
const MAX_BYTES = String(600 * 1024 * 1024)
const ISO = /^\d{4}-\d{2}-\d{2}$/
const CACHE_TTL_MS = 10 * 60 * 1000
const _cache = new Map()

export const istToday = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10)
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000)

const list = v => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : [])
  .map(x => String(x).trim()).filter(Boolean).slice(0, 1000)

// Validated request, or { error }. Dates are IST calendar days; `to` defaults to today, `from` to 30 days before.
export function parseHistoryRequest(body = {}, now = Date.now()) {
  const kind = body.kind || 'summary'
  if (!['summary', 'detail', 'long'].includes(kind)) return { error: 'Unknown kind' }
  const today = istToday(now)
  const to = body.to == null || body.to === '' ? today : String(body.to)
  const from = body.from == null || body.from === '' ? addDays(to, -29) : String(body.from)
  if (!ISO.test(from) || !ISO.test(to)) return { error: 'Dates must be YYYY-MM-DD' }
  if (from > to) return { error: 'from is after to' }
  if (to > today) return { error: 'to is after today' }
  if (to < HISTORY_START) return { error: `History starts ${HISTORY_START}` }
  const f = from < HISTORY_START ? HISTORY_START : from
  const span = dayDiff(f, to) + 1
  if (span > (kind === 'long' ? LONG_CHUNK_DAYS : MAX_RANGE_DAYS)) return { error: `At most ${kind === 'long' ? LONG_CHUNK_DAYS : MAX_RANGE_DAYS} days per request` }
  const q = typeof body.search === 'string' ? body.search.trim().toLowerCase().slice(0, 100) : ''
  return {
    kind, from: f, to, today,
    category: list(body.category), subCategory: list(body.subCategory), productId: list(body.productId),
    location: list(body.location), facility: list(body.facility), search: q,
  }
}

// WHERE pieces + params. attr = which SKUs count; scope = which facilities are summed.
export function historyFilters(r) {
  const params = {}, types = {}
  const attr = [], scope = []
  const arr = (name, vals) => { params[name] = vals; types[name] = ['STRING'] }
  if (r.category.length) { attr.push('category IN UNNEST(@category)'); arr('category', r.category) }
  if (r.subCategory.length) { attr.push('sub_category IN UNNEST(@subCategory)'); arr('subCategory', r.subCategory) }
  if (r.productId.length) { attr.push('(sku IN UNNEST(@productId) OR master_sku IN UNNEST(@productId))'); arr('productId', r.productId) }
  if (r.search) {
    attr.push(`(STRPOS(LOWER(IFNULL(sku, '')), @q) > 0 OR STRPOS(LOWER(master_sku), @q) > 0 OR STRPOS(LOWER(IFNULL(category, '')), @q) > 0 OR STRPOS(LOWER(IFNULL(sub_category, '')), @q) > 0)`)
    params.q = r.search; types.q = 'STRING'
  }
  if (r.facility.length) { scope.push('facility IN UNNEST(@facility)'); arr('facility', r.facility) }
  if (r.location.length) { scope.push('location IN UNNEST(@location)'); arr('location', r.location) }
  const and = xs => xs.map(x => ` AND ${x}`).join('')
  return { attr: and(attr), scope: and(scope), params, types }
}

const RANGE = 'inventory_date BETWEEN DATE(@from) AND DATE(@to)'
const TS = c => `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%SZ', ${c})`

export function historySql(r, f) {
  // The collapsed line (summary) needs totals and cutoffs only; the meta columns (source, write mode, masters) are
  // read for the expanded view (footnote, flags), which costs ~8 MB more per 30 days.
  const lite = r.kind === 'summary'
  const days = `
WITH m AS (
  SELECT inventory_date d, MAX(snapshot_cutoff) cutoff, ${lite ? 'CAST(NULL AS STRING) src, CAST(NULL AS STRING) modes, CAST(NULL AS TIMESTAMP) mmin, CAST(NULL AS TIMESTAMP) mmax' : `ANY_VALUE(cutoff_source) src,
         STRING_AGG(DISTINCT write_mode, ',') modes, MIN(masters_as_of) mmin, MAX(masters_as_of) mmax`}
  FROM ${PAGE} WHERE ${RANGE} GROUP BY d),
t AS (
  SELECT inventory_date d, SUM(IFNULL(rtd, 0)) s_rtd, SUM(IFNULL(raw, 0)) s_raw, SUM(IFNULL(raw_blocked, 0)) s_rb
  FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope} GROUP BY d)
SELECT CAST(m.d AS STRING) d, ${TS('m.cutoff')} cutoff, m.src, m.modes, ${TS('m.mmin')} mmin, ${TS('m.mmax')} mmax,
       IFNULL(t.s_rtd, 0) rtd, IFNULL(t.s_raw, 0) raw, IFNULL(t.s_rb, 0) rb
FROM m LEFT JOIN t USING (d) ORDER BY d`
  const fac = `
SELECT CAST(inventory_date AS STRING) d, facility f, ANY_VALUE(location) loc,
       SUM(IFNULL(rtd, 0)) s_rtd, SUM(IFNULL(raw, 0)) s_raw, SUM(IFNULL(raw_blocked, 0)) s_rb
FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope} GROUP BY d, f ORDER BY d, f`
  const sku = `
WITH b AS (
  SELECT inventory_date d, facility, location, master_sku, sku, category, sub_category,
         IFNULL(rtd, 0) + IFNULL(raw, 0) + IFNULL(raw_blocked, 0) t
  FROM ${PAGE} WHERE ${RANGE}${f.attr}),
meta AS (
  SELECT master_sku, ARRAY_AGG(STRUCT(sku, category, sub_category) ORDER BY d DESC LIMIT 1)[OFFSET(0)] m,
         CAST(MIN(d) AS STRING) first_d, CAST(MAX(d) AS STRING) last_d
  FROM b GROUP BY master_sku),
sc AS (SELECT master_sku, d, SUM(t) st FROM b WHERE facility IS NOT NULL${f.scope} GROUP BY master_sku, d HAVING st != 0),
sca AS (SELECT master_sku, ARRAY_AGG(STRUCT(CAST(d AS STRING) AS d, st AS t) ORDER BY d) days FROM sc GROUP BY master_sku),
anyw AS (SELECT master_sku, ARRAY_AGG(DISTINCT facility ORDER BY facility) facs FROM b WHERE facility IS NOT NULL AND t > 0 AND d >= DATE(@rfrom) GROUP BY master_sku),
ever AS (
  SELECT master_sku, CAST(MAX(inventory_date) AS STRING) ever_last
  FROM ${PAGE} WHERE inventory_date BETWEEN DATE('${HISTORY_START}') AND DATE(@to) AND facility IS NOT NULL${f.attr}
    AND IFNULL(rtd, 0) + IFNULL(raw, 0) + IFNULL(raw_blocked, 0) > 0
  GROUP BY master_sku)
SELECT meta.master_sku ms, meta.m.sku sku, meta.m.category cat, meta.m.sub_category sub, first_d, last_d, sca.days, anyw.facs, ever.ever_last
FROM meta LEFT JOIN sca USING (master_sku) LEFT JOIN anyw USING (master_sku) LEFT JOIN ever USING (master_sku)
ORDER BY ms`
  const long = `
SELECT CAST(inventory_date AS STRING) d, facility f, master_sku ms, IFNULL(rtd, 0) rtd, IFNULL(raw, 0) raw, IFNULL(raw_blocked, 0) rb
FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope}
  AND (IFNULL(rtd, 0) != 0 OR IFNULL(raw, 0) != 0 OR IFNULL(raw_blocked, 0) != 0)
ORDER BY d, f, ms`
  return { days, fac, sku, long }
}

const n = v => (v == null ? 0 : Math.round(Number(v) * 1000) / 1000)

// Rows → the compact JSON the section reads (pure, tested in scripts/inventory-history-check.mjs).
export function shapeDays(rows) {
  return rows.map(x => ({
    date: x.d, cutoff: x.cutoff || null, source: x.src || null,
    writeModes: x.modes ? String(x.modes).split(',').sort() : [], mastersMin: x.mmin || null, mastersMax: x.mmax || null,
    rtd: n(x.rtd), raw: n(x.raw), rawBlocked: n(x.rb),
  }))
}
export function shapeFacilities(rows) {
  const facs = [...new Set(rows.map(x => x.f))].sort()
  const loc = {}
  for (const x of rows) loc[x.f] = x.loc || null
  return { facilities: facs.map(f => ({ facility: f, location: loc[f] })), rows: rows.map(x => [x.d, facs.indexOf(x.f), n(x.s_rtd), n(x.s_raw), n(x.s_rb)]) }
}
// days: sorted list of dates the arrays index into. v = [dayIndex, total, dayIndex, total, …] (non-zero days only).
export function shapeSkus(rows, dates) {
  const at = new Map(dates.map((d, i) => [d, i]))
  return rows.map(x => {
    const v = []
    for (const p of x.days || []) { const i = at.get(p.d); if (i != null) v.push(i, n(p.t)) }
    return { ms: x.ms, sku: x.sku || x.ms, cat: x.cat || '', sub: x.sub || '', first: x.first_d, last: x.last_d, v, facs: x.facs || [], everLast: x.ever_last || null }
  })
}
export function shapeLong(rows) {
  const facs = [], skus = [], fi = new Map(), si = new Map()
  const idx = (m, a, k) => { let i = m.get(k); if (i == null) { i = a.length; a.push(k); m.set(k, i) } return i }
  return { facilities: facs, skus, rows: rows.map(x => [x.d, idx(fi, facs, x.f), idx(si, skus, x.ms), n(x.rtd), n(x.raw), n(x.rb)]) }
}

async function runQuery(bq, query, r, f, extra = {}) {
  const [job] = await bq.createQueryJob({
    query, params: { ...f.params, ...extra, from: r.from, to: r.to }, types: { ...f.types, ...Object.fromEntries(Object.keys(extra).map(k => [k, 'STRING'])), from: 'STRING', to: 'STRING' },
    maximumBytesBilled: MAX_BYTES, useQueryCache: true,
  })
  const [rows] = await job.getQueryResults({ autoPaginate: true })
  const [meta] = await job.getMetadata()
  return { rows, bytes: Number(meta?.statistics?.query?.totalBytesBilled || 0), cacheHit: !!meta?.statistics?.query?.cacheHit }
}

export async function buildHistory(r, { bq = getBQ() } = {}) {
  const f = historyFilters(r)
  const sql = historySql(r, f)
  if (r.kind === 'summary') {
    const d = await runQuery(bq, sql.days, r, f)
    return { kind: 'summary', from: r.from, to: r.to, today: r.today, historyStart: HISTORY_START, days: shapeDays(d.rows), bytesBilled: d.bytes }
  }
  if (r.kind === 'long') {
    const l = await runQuery(bq, sql.long, r, f)
    return { kind: 'long', from: r.from, to: r.to, ...shapeLong(l.rows), bytesBilled: l.bytes }
  }
  // detail: fetch at least the stuck-stock window ending at `to`.
  const wide = { ...r, from: [r.from, addDays(r.to, -(STUCK_WINDOW_DAYS - 1))].sort()[0] }
  if (wide.from < HISTORY_START) wide.from = HISTORY_START
  const [d, fa, s] = await Promise.all([runQuery(bq, sql.days, wide, f), runQuery(bq, sql.fac, wide, f), runQuery(bq, sql.sku, wide, f, { rfrom: r.from })])
  const days = shapeDays(d.rows)
  const dates = days.map(x => x.date)
  return {
    kind: 'detail', from: r.from, to: r.to, fetchedFrom: wide.from, today: r.today, historyStart: HISTORY_START,
    days, facilityDays: shapeFacilities(fa.rows), skus: shapeSkus(s.rows, dates), bytesBilled: d.bytes + fa.bytes + s.bytes,
  }
}

// `deps`: tests pass { admin, bq }. Vercel calls (req, res) through api/inventory.js.
export default async function historyHandler(req, res, deps = {}) {
  let who
  try { who = await requireActiveAdmin(req, deps.admin || getAdminClient()) } catch (e) {
    console.error('[inventory-history] auth check failed:', e.message)
    return res.status(500).json({ error: 'Could not check access' })
  }
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  const r = parseHistoryRequest(req.body || {})
  if (r.error) return res.status(400).json({ error: r.error })
  const key = JSON.stringify(r)
  const hit = _cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return res.json(hit.data)
  try {
    const data = await buildHistory(r, deps)
    if (_cache.size > 200) _cache.clear()
    _cache.set(key, { at: Date.now(), data })
    res.setHeader('Cache-Control', 'no-store')
    return res.json(data)
  } catch (e) {
    console.error('[inventory-history]', e.message)
    return res.status(500).json({ error: 'History unavailable' })
  }
}
