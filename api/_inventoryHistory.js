// Inventory history (the section at the end of Inventory Health): /api/inventory with mode=history.
// Loaded only inside that branch of api/inventory.js (dynamic import), so no other request evaluates this file.
// Admin only: checked here (requireActiveAdmin) whatever PERMISSION_ENFORCE says; api/_permissionMap.js lists the rule.
//
// Reads production.inventory_daily_page (one row per day × facility × master SKU, plus a zero row with facility NULL for
// every item-master SKU with no stock that day). Every query names its date partitions (BETWEEN / IN with constants).
//
// kind=trend    Trend tab. Day totals, facility × day totals and master SKU × day totals for the range (default: the 30
//               days ending today) + the calendar of days with data since 20 Oct. The default request (no dates, no
//               filters) is answered from api/data/inv-history-trend.json, written hourly by
//               scripts/generate-inv-history-trend.mjs, with no BigQuery call; BigQuery only when that file is missing
//               or older than FILE_MAX_AGE, or for filters / custom ranges.
// kind=product  Product history: one master SKU (ms) or a sub-category (cat + sub), facility × day RTD / RAW / RAW blocked.
// kind=date     Stock on a date: SKU × facility rows at the close of `date` (and `compare`, if given).
// kind=long     Excel long sheet: date × facility × master SKU rows with stock, at most 10 days a call.
//
// Filters follow Health: category, subCategory, productId, search narrow which SKUs count; location and facility narrow
// which facilities are summed (a SKU with no row at the selected facilities counts as 0 there).
// Caching: GET answers carry Cache-Control: private (browser only, never a shared CDN cache: the admin check runs here,
// after any CDN) with max-age up to the next hourly write; the same answers are kept in memory for that long.
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getBQ } from './_bq.js'
import { requireActiveAdmin, getAdminClient } from './_auth.js'

const PAGE = '`frido-429506.production.inventory_daily_page`'
export const HISTORY_START = '2026-10-20'
export const MAX_RANGE_DAYS = 90
export const LONG_CHUNK_DAYS = 10 // keeps each answer near 1 MB (Vercel caps a response at 4.5 MB)
export const DEFAULT_DAYS = 30
const MAX_BYTES = String(600 * 1024 * 1024)
const ISO = /^\d{4}-\d{2}-\d{2}$/
// The file reaches the site with the next hourly cache commit (its own commit is [skip ci]), so it is 1–2 h old there.
const FILE_MAX_AGE_MS = 150 * 60 * 1000
const HOUR_MS = 65 * 60 * 1000
// Same folder and read pattern as api/_inventory_shared.js (api/data/*.json ship with the function on Vercel).
export const TREND_FILE = join(dirname(fileURLToPath(import.meta.url)), 'data', 'inv-history-trend.json')
const _cache = new Map()

export const istToday = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10)
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000)

// Query-string values arrive as a string or an array (repeated key); POST bodies as arrays. Never split on commas
// (a category name may contain one).
const list = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(x => String(x).trim()).filter(Boolean).slice(0, 500)
const str = (v, max = 120) => (Array.isArray(v) ? v[0] : v) == null ? '' : String(Array.isArray(v) ? v[0] : v).trim().slice(0, max)

// Validated request, or { error }. Dates are IST calendar days.
export function parseHistoryRequest(q = {}, now = Date.now()) {
  const kind = str(q.kind) || 'trend'
  if (!['trend', 'product', 'date', 'long'].includes(kind)) return { error: 'Unknown kind' }
  const today = istToday(now)
  const filters = {
    category: list(q.category), subCategory: list(q.subCategory), productId: list(q.productId),
    location: list(q.location), facility: list(q.facility), search: str(q.search, 100).toLowerCase(),
  }
  const base = { kind, today, ...filters }
  if (kind === 'date') {
    const date = str(q.date), compare = str(q.compare)
    for (const d of [date, compare].filter(Boolean)) {
      if (!ISO.test(d)) return { error: 'Dates must be YYYY-MM-DD' }
      if (d < HISTORY_START || d > today) return { error: `Dates must be between ${HISTORY_START} and today` }
    }
    if (!date) return { error: 'date is required' }
    return { ...base, date, compare: compare && compare !== date ? compare : '' }
  }
  const explicit = !!(str(q.from) || str(q.to))
  const to = str(q.to) || today
  const from = str(q.from) || addDays(to, -(DEFAULT_DAYS - 1))
  if (!ISO.test(from) || !ISO.test(to)) return { error: 'Dates must be YYYY-MM-DD' }
  if (from > to) return { error: 'from is after to' }
  if (to > today) return { error: 'to is after today' }
  if (to < HISTORY_START) return { error: `History starts ${HISTORY_START}` }
  const f = from < HISTORY_START ? HISTORY_START : from
  const limit = kind === 'long' ? LONG_CHUNK_DAYS : MAX_RANGE_DAYS
  if (dayDiff(f, to) + 1 > limit) return { error: `At most ${limit} days per request` }
  const r = { ...base, from: f, to }
  if (kind === 'product') {
    r.ms = str(q.ms); r.cat = str(q.cat); r.sub = str(q.sub)
    if (!r.ms && !r.sub) return { error: 'ms or sub is required' }
  }
  if (kind === 'trend') {
    const noFilters = !Object.values(filters).some(v => (Array.isArray(v) ? v.length : v))
    r.isDefault = !explicit && noFilters
  }
  return r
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
  return { attr: and(attr), scope: and(scope), scopeOrNull: scope.length ? ` AND (facility IS NULL OR (${scope.join(' AND ')}))` : '', params, types }
}

const RANGE = 'inventory_date BETWEEN DATE(@from) AND DATE(@to)'
const TS = c => `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%SZ', ${c})`
const TOT = 'IFNULL(rtd, 0) + IFNULL(raw, 0) + IFNULL(raw_blocked, 0)'

export function historySql(r, f) {
  // Calendar 20 Oct → today (cutoff per day; Stock on a date resolves gap days with it) + this range's totals in scope. Reads inventory_date + snapshot_cutoff for the
  // calendar; the totals only for the range's partitions.
  const days = `
WITH m AS (SELECT inventory_date d, MAX(snapshot_cutoff) cutoff FROM ${PAGE}
           WHERE inventory_date BETWEEN DATE('${HISTORY_START}') AND DATE(@today) GROUP BY d),
t AS (SELECT inventory_date d, SUM(IFNULL(rtd, 0)) s_rtd, SUM(IFNULL(raw, 0)) s_raw, SUM(IFNULL(raw_blocked, 0)) s_rb
      FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope} GROUP BY d)
SELECT CAST(m.d AS STRING) d, ${TS('m.cutoff')} cutoff, t.s_rtd rtd, t.s_raw raw, t.s_rb rb FROM m LEFT JOIN t USING (d) ORDER BY d`
  const fac = `
SELECT CAST(inventory_date AS STRING) d, facility f, ANY_VALUE(location) loc,
       SUM(IFNULL(rtd, 0)) s_rtd, SUM(IFNULL(raw, 0)) s_raw, SUM(IFNULL(raw_blocked, 0)) s_rb
FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope} GROUP BY d, f ORDER BY d, f`
  // Master SKU × day in scope (latest category / sub-category), item-master days (first..last) and whether the SKU had
  // stock in scope on any day since 20 Oct (never stocked = no).
  const sku = `
WITH b AS (SELECT inventory_date d, facility, location, master_sku, category, sub_category, ${TOT} t
           FROM ${PAGE} WHERE ${RANGE}${f.attr}),
meta AS (SELECT master_sku, ARRAY_AGG(STRUCT(category, sub_category) ORDER BY d DESC LIMIT 1)[OFFSET(0)] m,
                CAST(MIN(d) AS STRING) first_d, CAST(MAX(d) AS STRING) last_d FROM b GROUP BY master_sku),
sc AS (SELECT master_sku, d, SUM(t) st FROM b WHERE facility IS NOT NULL${f.scope} GROUP BY master_sku, d HAVING st != 0),
sca AS (SELECT master_sku, ARRAY_AGG(STRUCT(CAST(d AS STRING) AS d, st AS t) ORDER BY d) days FROM sc GROUP BY master_sku),
ever AS (SELECT DISTINCT master_sku FROM ${PAGE}
         WHERE inventory_date BETWEEN DATE('${HISTORY_START}') AND DATE(@to) AND facility IS NOT NULL${f.attr}${f.scope} AND ${TOT} > 0)
SELECT meta.master_sku ms, meta.m.category cat, meta.m.sub_category sub, first_d, last_d, sca.days, ever.master_sku IS NOT NULL ever
FROM meta LEFT JOIN sca USING (master_sku) LEFT JOIN ever USING (master_sku) ORDER BY ms`
  const product = `
SELECT CAST(inventory_date AS STRING) d, master_sku ms, facility f, ANY_VALUE(location) loc,
       SUM(IFNULL(rtd, 0)) rtd, SUM(IFNULL(raw, 0)) raw, SUM(IFNULL(raw_blocked, 0)) rb
FROM ${PAGE} WHERE ${RANGE} AND ${r.ms ? 'master_sku = @ms' : 'sub_category = @sub AND category = @cat'}${f.scopeOrNull}
GROUP BY d, ms, f ORDER BY d, ms, f`
  const date = `
SELECT CAST(inventory_date AS STRING) d, master_sku ms, ANY_VALUE(category) cat, ANY_VALUE(sub_category) sub, facility f,
       SUM(IFNULL(rtd, 0)) rtd, SUM(IFNULL(raw, 0)) raw, SUM(IFNULL(raw_blocked, 0)) rb
FROM ${PAGE} WHERE inventory_date IN (DATE(@d1), DATE(@d2))${f.attr}${f.scopeOrNull}
GROUP BY d, ms, f`
  const long = `
SELECT CAST(inventory_date AS STRING) d, facility f, master_sku ms, IFNULL(rtd, 0) rtd, IFNULL(raw, 0) raw, IFNULL(raw_blocked, 0) rb
FROM ${PAGE} WHERE ${RANGE} AND facility IS NOT NULL${f.attr}${f.scope}
  AND (IFNULL(rtd, 0) != 0 OR IFNULL(raw, 0) != 0 OR IFNULL(raw_blocked, 0) != 0)
ORDER BY d, f, ms`
  return { days, fac, sku, product, date, long }
}

const n = v => (v == null ? 0 : Math.round(Number(v) * 1000) / 1000)
const idxOf = (m, a, k) => { let i = m.get(k); if (i == null) { i = a.length; a.push(k); m.set(k, i) } return i }

// ── shapes (pure; checked in scripts/inventory-history-check.mjs) ──
// calendar: [[date, cutoff]] for every day with data since 20 Oct. days: [[date, rtd, raw, rb]] for the range's days with data.
export function shapeDays(rows, r) {
  const calendar = rows.map(x => [x.d, x.cutoff || null])
  const days = rows.filter(x => x.d >= r.from && x.d <= r.to).map(x => [x.d, n(x.rtd), n(x.raw), n(x.rb)])
  return { calendar, days }
}
export function shapeFacilities(rows, dates) {
  const names = [...new Set(rows.map(x => x.f))].sort()
  const loc = names.map(f => rows.find(x => x.f === f)?.loc || null)
  const at = new Map(dates.map((d, i) => [d, i]))
  return { names, loc, rows: rows.filter(x => at.has(x.d)).map(x => [at.get(x.d), names.indexOf(x.f), n(x.s_rtd), n(x.s_raw), n(x.s_rb)]) }
}
// skus: [ms, cat, sub, ...one value per day with data] for SKUs with stock in scope on a day of the range; null on a day
// the SKU was not in the item master, 0 when it was but had no stock. counts: item-master SKUs on the last day with data,
// and how many of them never had stock in scope since 20 Oct.
export function shapeSkus(rows, dates) {
  const at = new Map(dates.map((d, i) => [d, i]))
  const last = dates[dates.length - 1]
  const out = []
  let master = 0, never = 0
  for (const x of rows) {
    if (last && x.first_d <= last && x.last_d >= last) { master++; if (!x.ever) never++ }
    if (!(x.days || []).some(p => at.has(p.d) && Number(p.t) > 0)) continue
    const v = dates.map(d => (d < x.first_d || d > x.last_d ? null : 0))
    for (const p of x.days || []) { const i = at.get(p.d); if (i != null) v[i] = n(p.t) }
    out.push([x.ms, x.cat || '', x.sub || '', ...v])
  }
  return { skus: out, counts: { master, never } }
}
export function shapeProduct(rows, dates) {
  const fac = [], fi = new Map(), skus = [], si = new Map(), loc = {}
  const at = new Set(dates)
  const data = []
  for (const x of rows) {
    if (!at.has(x.d)) continue
    const s = idxOf(si, skus, x.ms)
    if (x.f == null) { data.push([x.d, -1, s, 0, 0, 0]); continue }
    loc[x.f] = x.loc || null
    data.push([x.d, idxOf(fi, fac, x.f), s, n(x.rtd), n(x.raw), n(x.rb)])
  }
  return { facilities: fac, locations: fac.map(f => loc[f]), skus, rows: data }
}
export function shapeDate(rows, dates) {
  const fac = [], fi = new Map(), skus = [], si = new Map(), meta = new Map()
  const data = rows.map(x => {
    const s = idxOf(si, skus, x.ms)
    if (!meta.has(x.ms) || x.d === dates[0]) meta.set(x.ms, [x.cat || '', x.sub || ''])
    return [dates.indexOf(x.d), s, x.f == null ? -1 : idxOf(fi, fac, x.f), n(x.rtd), n(x.raw), n(x.rb)]
  })
  return { facilities: fac, skus: skus.map(ms => [ms, ...meta.get(ms)]), rows: data }
}
export function shapeLong(rows) {
  const dates = [], facs = [], skus = [], di = new Map(), fi = new Map(), si = new Map()
  return { dates, facilities: facs, skus, rows: rows.map(x => [idxOf(di, dates, x.d), idxOf(fi, facs, x.f), idxOf(si, skus, x.ms), n(x.rtd), n(x.raw), n(x.rb)]) }
}

async function runQuery(bq, query, params, f) {
  const p = { ...f.params, ...params }
  const types = { ...f.types }
  for (const k of Object.keys(params)) types[k] = 'STRING'
  const [job] = await bq.createQueryJob({ query, params: p, types, maximumBytesBilled: MAX_BYTES, useQueryCache: true })
  const [rows] = await job.getQueryResults({ autoPaginate: true })
  const [meta] = await job.getMetadata()
  return { rows, bytes: Number(meta?.statistics?.query?.totalBytesBilled || 0), cacheHit: !!meta?.statistics?.query?.cacheHit }
}

export async function buildHistory(r, { bq = getBQ() } = {}) {
  const f = historyFilters(r)
  const sql = historySql(r, f)
  const range = { from: r.from, to: r.to }
  if (r.kind === 'trend') {
    const [d, fa, s] = await Promise.all([runQuery(bq, sql.days, { ...range, today: r.today }, f), runQuery(bq, sql.fac, range, f), runQuery(bq, sql.sku, range, f)])
    const { calendar, days } = shapeDays(d.rows, r)
    const dates = days.map(x => x[0])
    const { skus, counts } = shapeSkus(s.rows, dates)
    return { kind: 'trend', source: 'bigquery', from: r.from, to: r.to, today: r.today, historyStart: HISTORY_START, calendar, days, fac: shapeFacilities(fa.rows, dates), skus, counts, bytesBilled: d.bytes + fa.bytes + s.bytes }
  }
  if (r.kind === 'product') {
    const p = await runQuery(bq, sql.product, { ...range, ms: r.ms, sub: r.sub, cat: r.cat }, f)
    const dates = [...new Set(p.rows.map(x => x.d))].sort()
    return { kind: 'product', from: r.from, to: r.to, ms: r.ms || null, cat: r.cat || null, sub: r.sub || null, ...shapeProduct(p.rows, dates), bytesBilled: p.bytes }
  }
  if (r.kind === 'date') {
    const dates = [r.date, r.compare].filter(Boolean)
    const q = await runQuery(bq, sql.date, { d1: dates[0], d2: dates[1] || dates[0] }, f)
    return { kind: 'date', dates, ...shapeDate(q.rows, dates), bytesBilled: q.bytes }
  }
  const l = await runQuery(bq, sql.long, range, f)
  return { kind: 'long', from: r.from, to: r.to, ...shapeLong(l.rows), bytesBilled: l.bytes }
}

// The hourly file for the default Trend request: { generatedAt, data }. null when missing / unreadable / too old.
export function readTrendFile(now = Date.now(), file = TREND_FILE) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'))
    const age = now - Date.parse(j.generatedAt)
    if (!j.data || !(age >= 0) || age > FILE_MAX_AGE_MS || j.data.to !== istToday(now)) return null
    return j
  } catch { return null }
}

// When this answer can next change: an hourly write (table modified + ~1 h) for anything touching the last two days;
// older days change only through a rare repair, so 6 h.
let _mod = { at: 0, value: 0 }
async function tableModified(bq) {
  if (Date.now() - _mod.at < 60_000) return _mod.value
  try {
    const [m] = await bq.dataset('production').table('inventory_daily_page').getMetadata()
    _mod = { at: Date.now(), value: Number(m.lastModifiedTime) || 0 }
  } catch { _mod = { at: Date.now(), value: 0 } }
  return _mod.value
}
export function maxAgeSeconds(r, { now = Date.now(), modified = 0, generatedAt = null } = {}) {
  const lastDay = r.kind === 'date' ? [r.date, r.compare].filter(Boolean).sort().pop() : r.to
  const recent = lastDay >= addDays(istToday(now), -1)
  if (!recent) return 6 * 3600
  const base = generatedAt ? Date.parse(generatedAt) : modified
  if (!base) return 300
  return Math.max(60, Math.min(3900, Math.round((base + HOUR_MS - now) / 1000)))
}

// `deps`: tests pass { admin, bq, trendFile }. Vercel calls (req, res) through api/inventory.js (GET or POST).
export default async function historyHandler(req, res, deps = {}) {
  let who
  try { who = await requireActiveAdmin(req, deps.admin || getAdminClient()) } catch (e) {
    console.error('[inventory-history] auth check failed:', e.message)
    return res.status(500).json({ error: 'Could not check access' })
  }
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  const r = parseHistoryRequest(req.method === 'GET' ? req.query || {} : req.body || {})
  if (r.error) return res.status(400).json({ error: r.error })
  const send = (data, maxAge) => {
    res.setHeader('Cache-Control', req.method === 'GET' ? `private, max-age=${maxAge}` : 'no-store')
    res.setHeader('Vary', 'Authorization')
    return res.json(data)
  }
  try {
    if (r.isDefault) {
      const file = readTrendFile(Date.now(), deps.trendFile)
      if (file) return send({ ...file.data, source: 'file', generatedAt: file.generatedAt, bytesBilled: 0 }, maxAgeSeconds(r, { generatedAt: file.generatedAt }))
    }
    const bq = deps.bq || getBQ()
    const modified = await tableModified(bq)
    const key = JSON.stringify(r) + modified
    const hit = _cache.get(key)
    const maxAge = maxAgeSeconds(r, { modified })
    if (hit && Date.now() - hit.at < maxAge * 1000) return send({ ...hit.data, cached: true }, maxAge)
    const data = await buildHistory(r, { bq })
    if (_cache.size > 200) _cache.clear()
    _cache.set(key, { at: Date.now(), data })
    return send(data, maxAge)
  } catch (e) {
    console.error('[inventory-history]', e.message)
    return res.status(500).json({ error: 'History unavailable' })
  }
}
