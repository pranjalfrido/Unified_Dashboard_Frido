// Inventory history: every number the section shows (laptop, phone and the Excel files), from the API answers of
// api/_inventoryHistory.js. Pure: no React, no fetch, no theme, so scripts/inventory-history-check.mjs runs it in Node.
export const HISTORY_FROM = '2026-10-20'
export const MAX_DAYS = 90
export const LONG_CHUNK = 10 // days per Excel long request (api/_inventoryHistory.js LONG_CHUNK_DAYS)
const LATE_CUTOFF_MIN = 23 * 60 // a past day whose last snapshot is before 23:00 IST "closed early"

export const istToday = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10)
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000)
export function calendarDays(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out }

// Dates "16 Dec" (year optional); numbers with Indian commas; no data = blank (never "—").
export const fmtDay = (iso, year = false) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '')
export const fmtTime = ts => (ts ? new Date(Date.parse(ts) + 5.5 * 3600e3).toISOString().slice(11, 16) : '')
export const num = v => (v == null ? '' : Math.round(v).toLocaleString('en-IN'))
export function big(v) {
  if (v == null) return ''
  const a = Math.abs(v), s = v < 0 ? '−' : ''
  if (a >= 1e7) return `${s}${(a / 1e7).toFixed(2)}Cr`
  if (a >= 1e5) return `${s}${(a / 1e5).toFixed(2)}L`
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(1)}K`
  return `${s}${Math.round(a).toLocaleString('en-IN')}`
}
export const signed = v => (v == null ? '' : v > 0 ? `+${big(v)}` : v < 0 ? big(v) : '0')
export function pct(open, close) {
  if (open == null || close == null) return { text: '', v: null }
  if (open === 0) return close > 0 ? { text: 'new', v: Infinity } : { text: '0%', v: 0 }
  const p = ((close - open) / open) * 100
  return { text: `${p > 0 ? '+' : ''}${p.toFixed(1)}%`, v: p }
}

// Health's filters that apply here; stock status, RTD level and website status describe today's stock only.
export function historyParams(filters = {}, search = '') {
  const out = {}
  for (const k of ['category', 'subCategory', 'productId', 'location', 'facility']) if (Array.isArray(filters[k]) && filters[k].length) out[k] = [...filters[k]].sort()
  if (search && search.trim()) out.search = search.trim()
  return out
}
export const hasFilters = p => Object.keys(p).length > 0
export const scopeLabel = (f = {}) => (f.facility?.length ? (f.facility.length === 1 ? f.facility[0] : `${f.facility.length} facilities`) : f.location?.length ? f.location.join(', ') : 'All facilities')

// ── Trend ─────────────────────────────────────────────────────────────────────
// The trend answer → { from, to, today, calendar Map(date → cutoff), days [every calendar day of the answer's range],
// skus [{ ms, cat, sub, v (one value per day, null on a gap day or before the SKU was in the item master) }],
// subcats (same shape, summed), fac, counts, source }.
export function buildTrend(resp) {
  const today = resp.today
  const calendar = new Map(resp.calendar.map(([d, c]) => [d, c]))
  const byDay = new Map(resp.days.map(([d, rtd, raw, rb]) => [d, { rtd, raw, rb }]))
  const dates = resp.days.map(x => x[0]) // days with data, the order of the API's per-SKU values
  const days = calendarDays(resp.from, resp.to).map(date => {
    const has = calendar.has(date)
    const t = byDay.get(date) || { rtd: 0, raw: 0, rb: 0 }
    const cutoff = calendar.get(date) || null
    const isToday = date === today
    const ist = cutoff ? new Date(Date.parse(cutoff) + 5.5 * 3600e3) : null
    const closedEarly = has && !isToday && !!ist && (ist.toISOString().slice(0, 10) !== date || ist.getUTCHours() * 60 + ist.getUTCMinutes() < LATE_CUTOFF_MIN)
    return has ? { date, hasData: true, isToday, cutoff, closedEarly, rtd: t.rtd, raw: t.raw, rb: t.rb, total: t.rtd + t.raw + t.rb }
      : { date, hasData: false, isToday, cutoff: null, closedEarly: false, rtd: null, raw: null, rb: null, total: null }
  })
  const at = new Map(days.map((d, i) => [d.date, i]))
  const place = vals => { const v = days.map(() => null); dates.forEach((d, j) => { v[at.get(d)] = vals[j] }); return v }
  const skus = resp.skus.map(([ms, cat, sub, ...vals]) => ({ ms, cat, sub, v: place(vals) }))
  const sub = new Map()
  for (const s of skus) {
    const k = `${s.cat}|${s.sub}`
    let g = sub.get(k)
    if (!g) { g = { key: k, cat: s.cat, sub: s.sub, n: 0, v: days.map(() => null) }; sub.set(k, g) }
    g.n++
    s.v.forEach((x, i) => { if (x != null) g.v[i] = (g.v[i] || 0) + x })
  }
  // A sub-category's day with data counts as 0 when none of its stocked SKUs had a value (all outside the master).
  for (const g of sub.values()) days.forEach((d, i) => { if (d.hasData && g.v[i] == null) g.v[i] = 0 })
  const facDays = new Map()
  for (const [di, fi, rtd, raw, rb] of resp.fac.rows) {
    const d = dates[di]
    if (!facDays.has(d)) facDays.set(d, new Map())
    facDays.get(d).set(resp.fac.names[fi], { rtd, raw, rb })
  }
  return { from: resp.from, to: resp.to, today, source: resp.source, generatedAt: resp.generatedAt || null, bytesBilled: resp.bytesBilled || 0, calendar, days, skus, subcats: [...sub.values()], facilities: resp.fac.names, facLoc: Object.fromEntries(resp.fac.names.map((f, i) => [f, resp.fac.loc[i]])), facDays, counts: resp.counts }
}

// 7d / 15d slice of a 30-day model, or the whole model (custom range). idx = indexes into model.days.
export function rangeOf(model, preset) {
  const to = model.to
  const from = typeof preset === 'number' ? [addDays(to, -(preset - 1)), model.from].sort().pop() : model.from
  const idx = model.days.map((d, i) => (d.date >= from && d.date <= to ? i : -1)).filter(i => i >= 0)
  return { from, to, idx, days: idx.map(i => model.days[i]) }
}
const firstLast = (model, r) => {
  const data = r.idx.filter(i => model.days[i].hasData)
  return [data[0], data[data.length - 1]]
}

export function gapRuns(days) {
  const runs = []
  days.forEach((d, i) => {
    if (d.hasData) return
    const last = runs[runs.length - 1]
    if (last && last.end === i - 1) last.end = i
    else runs.push({ start: i, end: i })
  })
  return runs.map(r => ({ ...r, from: days[r.start].date, to: days[r.end].date }))
}

// Went OOS = had stock on a day with data in the range and hit 0 on another. With "out of stock all period" (in the item
// master, no stock at any point of the range, stock at some point since 20 Oct) and "never stocked since 20 Oct", every
// item-master SKU that was out of stock in the range is counted once (same OOS rule as Health: total 0, missing = 0).
export function trendCards(model, r) {
  const [fi, li] = firstLast(model, r)
  if (fi == null) return null
  const open = model.days[fi], close = model.days[li]
  let went = 0, stocked = 0
  for (const s of model.skus) {
    const v = r.idx.map(i => s.v[i])
    const has = v.some(x => x != null && x > 0)
    if (has) stocked++
    if (has && v.some(x => x === 0)) went++
  }
  const dataDays = r.days.filter(d => d.hasData).length
  return { open, close, change: close.total - open.total, changePct: pct(open.total, close.total), wentOos: went, outAll: Math.max(0, model.counts.master - stocked - model.counts.never), neverStocked: model.counts.never, dataDays, gapDays: r.days.length - dataDays }
}

// Biggest movers: sub-category rows carry "SKUs went OOS", SKU rows their own OOS days.
export function movers(model, r, level) {
  const [fi, li] = firstLast(model, r)
  if (fi == null) return []
  const went = new Map()
  if (level !== 'sku') for (const s of model.skus) {
    const v = r.idx.map(i => s.v[i])
    if (v.some(x => x != null && x > 0) && v.some(x => x === 0)) went.set(`${s.cat}|${s.sub}`, (went.get(`${s.cat}|${s.sub}`) || 0) + 1)
  }
  const src = level === 'sku' ? model.skus : model.subcats
  return src.map(s => {
    const spark = r.idx.map(i => s.v[i])
    const open = s.v[fi], close = s.v[li]
    const change = (close ?? 0) - (open ?? 0)
    return level === 'sku'
      ? { key: s.ms, name: s.ms, sub: s.sub, cat: s.cat, ms: s.ms, open, close, change, pct: pct(open, close), spark, oosDays: spark.filter(x => x === 0).length, wentOos: null }
      : { key: s.key, name: s.sub, sub: s.cat, cat: s.cat, open, close, change, pct: pct(open, close), spark, oosDays: null, wentOos: went.get(s.key) || 0 }
  }).filter(m => m.open || m.close || m.wentOos || m.spark.some(x => x > 0))
}

// ── Product history ───────────────────────────────────────────────────────────
// The product answer → per day with data: stock per facility (missing pair = 0, like Health). Facilities: those with
// stock in the range, or all facilities (the trend's list plus any in the answer).
export function productHistory(resp, r, { allFacilities = false, allList = [], meta = null } = {}) {
  if (!resp) return null
  const by = new Map(), tot = new Map()
  for (const [d, fi, , rtd, raw, rb] of resp.rows) {
    if (fi < 0) continue
    const f = resp.facilities[fi], t = rtd + raw + rb
    if (!by.has(d)) by.set(d, new Map())
    const m = by.get(d)
    const c = m.get(f) || { rtd: 0, raw: 0, rb: 0, t: 0 }
    c.rtd += rtd; c.raw += raw; c.rb += rb; c.t += t
    m.set(f, c)
    tot.set(f, (tot.get(f) || 0) + t)
  }
  const stocked = [...tot.entries()].filter(([, t]) => t > 0).sort((a, b) => b[1] - a[1]).map(([f]) => f)
  const every = [...new Set([...allList, ...resp.facilities])]
  const facilities = allFacilities ? [...stocked, ...every.filter(f => !stocked.includes(f)).sort()] : stocked
  const days = r.days.map(day => {
    if (!day.hasData) return { ...day, cells: null, total: null, parts: null }
    const m = by.get(day.date) || new Map()
    const cells = facilities.map(f => m.get(f)?.t ?? 0)
    return { ...day, cells, parts: facilities.map(f => m.get(f) || { rtd: 0, raw: 0, rb: 0, t: 0 }), total: [...m.values()].reduce((a, x) => a + x.t, 0) }
  })
  const isSub = !resp.ms
  return {
    title: resp.ms || resp.sub, isSub, cat: isSub ? resp.cat : meta?.cat || '', sub: isSub ? null : meta?.sub || '',
    skuCount: resp.skus.length, facilities, stockedCount: stocked.length, allCount: every.length, days,
    oosDays: days.filter(d => d.total === 0).length, empty: !resp.rows.length,
  }
}

// The SKUs under a sub-category chart: opening → closing and OOS days, most stock first.
export function subSkus(model, sel, r, masterCount = null) {
  const [fi, li] = firstLast(model, r)
  const rows = model.skus.filter(s => s.sub === sel.sub && s.cat === sel.cat).map(s => {
    const spark = r.idx.map(i => s.v[i])
    return { ms: s.ms, open: fi == null ? null : s.v[fi], close: li == null ? null : s.v[li], oosDays: spark.filter(x => x === 0).length, spark }
  }).filter(s => s.spark.some(x => x != null && x > 0)).sort((a, b) => (b.close ?? 0) - (a.close ?? 0))
  return { rows, noStock: masterCount == null ? 0 : Math.max(0, masterCount - rows.length) }
}

// Autocomplete over Health's item master ([{ sku, category, subCategory }], already loaded): matching sub-categories
// first, then SKUs.
export function masterIndex(skus = []) {
  const list = skus.map(s => ({ ms: s.sku, sub: s.subCategory || '', cat: s.category || '' }))
  const subs = new Map()
  for (const x of list) { const k = `${x.cat}|${x.sub}`; subs.set(k, (subs.get(k) || 0) + 1) }
  return { list, byMs: new Map(list.map(x => [x.ms, x])), subCount: subs }
}
export function searchAll(index, q, limit = 8) {
  const s = q.trim().toLowerCase()
  if (!s) return []
  const out = []
  for (const [k, n] of index.subCount) {
    const [cat, sub] = k.split('|')
    if (sub && sub.toLowerCase().includes(s)) out.push({ type: 'sub', cat, sub, n })
    if (out.length >= 3) break
  }
  for (const x of index.list) {
    if (out.length >= limit) break
    if (x.ms.toLowerCase().includes(s) || x.sub.toLowerCase().includes(s)) out.push({ type: 'sku', ...x })
  }
  return out
}

// ── Stock on a date ───────────────────────────────────────────────────────────
// A day without data falls back to the nearest earlier day with data (or the first day, before any data).
export function resolveDate(model, date) {
  const cal = [...model.calendar.keys()].sort()
  if (model.calendar.has(date)) return { asked: date, shown: date, fellBack: false, closedEarly: false }
  const prior = [...cal].reverse().find(d => d < date) || cal[0]
  const cutoff = model.calendar.get(prior)
  const ist = cutoff ? new Date(Date.parse(cutoff) + 5.5 * 3600e3) : null
  return { asked: date, shown: prior, fellBack: true, closedEarly: !!ist && prior !== model.today && ist.getUTCHours() * 60 + ist.getUTCMinutes() < LATE_CUTOFF_MIN, closedAt: fmtTime(cutoff) }
}

// SKU rows at one day's close: every item-master SKU of that day (zero rows included), facilities with stock under it.
export function stockOn(resp, date) {
  if (!resp) return []
  const di = resp.dates.indexOf(date)
  const by = new Map()
  for (const [d, si, fi, rtd, raw, rb] of resp.rows) {
    if (d !== di) continue
    let s = by.get(si)
    if (!s) { const [ms, cat, sub] = resp.skus[si]; s = { ms, cat, sub, rtd: 0, raw: 0, rb: 0, facs: [] }; by.set(si, s) }
    s.rtd += rtd; s.raw += raw; s.rb += rb
    if (fi >= 0 && rtd + raw + rb) s.facs.push({ f: resp.facilities[fi], rtd, raw, rb, t: rtd + raw + rb })
  }
  return [...by.values()].map(s => ({ ...s, total: s.rtd + s.raw + s.rb, facs: s.facs.sort((a, b) => b.t - a.t) }))
}
export function compareRows(resp, a, b) {
  const base = stockOn(resp, a)
  if (!b) return base.map(x => ({ ...x, change: null }))
  const other = new Map(stockOn(resp, b).map(x => [x.ms, x]))
  const out = base.map(x => ({ ...x, change: (other.get(x.ms)?.total ?? 0) - x.total }))
  // SKUs only in the compare day (added to the master later) show as 0 → their stock.
  const seen = new Set(base.map(x => x.ms))
  for (const [ms, o] of other) if (!seen.has(ms)) out.push({ ms, cat: o.cat, sub: o.sub, rtd: 0, raw: 0, rb: 0, total: 0, facs: [], change: o.total, notInMaster: true })
  return out
}

export function footnotes(model, r) {
  const out = []
  const gaps = gapRuns(r ? r.days : model.days)
  if (gaps.length) out.push(`No data ${gaps.map(g => (g.from === g.to ? fmtDay(g.from) : `${fmtDay(g.from).split(' ')[0]}–${fmtDay(g.to)}`)).join(', ')} (sync down).`)
  for (const d of r ? r.days : model.days) if (d.closedEarly) out.push(`${fmtDay(d.date)} closed at ${fmtTime(d.cutoff)} (last snapshot that day).`)
  out.push('History from 20 Oct · Vadgaon Mobility from 10 Dec · before 10 Dec rebuilt from V5 (Health used V3 then).')
  out.push('Days before 16 Dec were backfilled with the item master as of 15–16 Dec; from 16 Dec on, as Health showed it each day.')
  return out
}

// ── Excel ─────────────────────────────────────────────────────────────────────
// Trend (3 sheets): master SKU × day, facility × day, long (date × facility × master SKU, RTD / RAW / RAW blocked).
export function trendSheets(model, r, longParts) {
  const dd = r.days.filter(d => d.hasData)
  const idx = r.idx.filter(i => model.days[i].hasData)
  const s1 = [['Master SKU', 'Category', 'Sub-category', ...dd.map(d => d.date)]]
  for (const s of model.skus) {
    const v = idx.map(i => s.v[i])
    if (v.some(x => x)) s1.push([s.ms, s.cat, s.sub, ...v.map(x => x ?? '')])
  }
  const s2 = [['Facility', 'Location', 'Measure', ...dd.map(d => d.date)]]
  for (const f of model.facilities) for (const [k, label] of [['rtd', 'RTD'], ['raw', 'RAW'], ['rb', 'RAW blocked']]) s2.push([f, model.facLoc[f] || '', label, ...dd.map(d => model.facDays.get(d.date)?.get(f)?.[k] ?? 0)])
  s2.push(['All facilities', '', 'Total', ...dd.map(d => d.total)])
  const s3 = [['Date', 'Facility', 'Master SKU', 'RTD', 'RAW', 'RAW blocked', 'Total']]
  for (const p of longParts) for (const [di, fi, si, rtd, raw, rb] of p.rows) s3.push([p.dates[di], p.facilities[fi], p.skus[si], rtd, raw, rb, rtd + raw + rb])
  return { s1, s2, s3 }
}
export function productSheet(hist, resp) {
  const head = ['Date', 'Facility', 'RTD', 'RAW', 'RAW blocked', 'Total']
  const rows = [hist.isSub ? [...head.slice(0, 2), 'Master SKU', ...head.slice(2)] : head]
  for (const [d, fi, si, rtd, raw, rb] of [...resp.rows].sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))) {
    if (fi < 0) continue
    const base = [d, resp.facilities[fi]]
    rows.push(hist.isSub ? [...base, resp.skus[si], rtd, raw, rb, rtd + raw + rb] : [...base, rtd, raw, rb, rtd + raw + rb])
  }
  return rows
}
export function daySheet(rows, a, b) {
  const head = ['Category', 'Sub-category', 'Product ID', 'RTD', 'RAW', 'RAW blocked', 'Total', 'Status', ...(b ? [`Change to ${b}`] : [])]
  return [head, ...rows.map(x => [x.cat, x.sub, x.ms, x.rtd, x.raw, x.rb, x.total, x.total === 0 ? 'Out of Stock' : '', ...(b ? [x.change] : [])])]
}
