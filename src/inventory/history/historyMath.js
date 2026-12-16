// Historical inventory maths: every number the section shows, for the laptop view, the phone view and the Excel
// (so all three always agree). Pure: no React, no fetch, no theme, so scripts/inventory-history-check.mjs runs it in Node.
export const HISTORY_START = '2026-10-20'
export const MOBILITY_FROM = '2026-12-10'
export const HOURLY_FROM = '2026-12-16'      // Stage 3 merged 16 Dec: from then on each day is written hourly, as Health showed it
export const MAX_DAYS = 90
export const LONG_CHUNK = 15
export const PRESETS = [7, 15, 30]
const LATE_CUTOFF_MIN = 23 * 60              // a day whose last snapshot is before 23:00 IST is flagged "closed early"

export const istToday = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10)
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000)
export function calendar(from, to) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out }

// Same date look as the rest of Inventory: "16 Dec", "16 Dec 2026".
export const fmtDay = (iso, year = false) => (iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '—')
export const fmtIstTime = ts => (ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '')
const istMinutes = ts => { const d = new Date(Date.parse(ts) + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes() }
const istDate = ts => new Date(Date.parse(ts) + 5.5 * 3600e3).toISOString().slice(0, 10)

// range: { preset: 7 | 15 | 30 } or { from, to } (custom). Returns clamped { from, to, days }.
export function resolveRange(range, today = istToday()) {
  let from, to
  if (range && range.preset) { to = today; from = addDays(today, -(range.preset - 1)) } else { from = range?.from || addDays(today, -29); to = range?.to || today }
  if (to > today) to = today
  if (from < HISTORY_START) from = HISTORY_START
  if (from > to) from = to
  if (dayDiff(from, to) + 1 > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1))
  return { from, to, days: dayDiff(from, to) + 1 }
}

// Health's filters that apply here (category, sub-category, product ID, location, facility, search). Stock status,
// RTD level and website status are Health-only: they describe today's stock, not a day in the past.
export function historyFilters(filters = {}, search = '') {
  const a = k => (Array.isArray(filters[k]) && filters[k].length ? [...filters[k]].sort() : undefined)
  return { category: a('category'), subCategory: a('subCategory'), productId: a('productId'), location: a('location'), facility: a('facility'), search: search.trim() || undefined }
}
export function ignoredFilters(filters = {}) {
  const out = []
  if (filters.stockStatus?.length) out.push('Stock status')
  if (filters.rtdLevel?.length) out.push('RTD level')
  if (filters.websiteStatus?.length) out.push('Website status')
  return out
}
export const scopeLabel = f => (f.facility?.length ? (f.facility.length === 1 ? f.facility[0] : `${f.facility.length} facilities`) : f.location?.length ? f.location.join(', ') : 'All facilities')

// ── Pure maths ────────────────────────────────────────────────────────────────
// Per calendar day of the range: { date, hasData, rtd, raw, rawBlocked, total, cutoff, closedEarly, isToday }.
export function dayRows(days, from, to, today = istToday()) {
  const by = new Map((days || []).map(d => [d.date, d]))
  return calendar(from, to).map(date => {
    const d = by.get(date)
    if (!d) return { date, hasData: false, isToday: date === today, rtd: null, raw: null, rawBlocked: null, total: null }
    const total = (d.rtd || 0) + (d.raw || 0) + (d.rawBlocked || 0)
    const closedEarly = date !== today && !!d.cutoff && (istDate(d.cutoff) !== date || istMinutes(d.cutoff) < LATE_CUTOFF_MIN)
    return { date, hasData: true, isToday: date === today, rtd: d.rtd || 0, raw: d.raw || 0, rawBlocked: d.rawBlocked || 0, total, cutoff: d.cutoff, closedEarly, writeModes: d.writeModes || [], mastersMax: d.mastersMax || null }
  })
}

// Opening / closing = nearest day with data inside the range (named on the card).
export function headline(rows) {
  const data = rows.filter(r => r.hasData)
  if (!data.length) return null
  const open = data[0], close = data[data.length - 1]
  const change = close.total - open.total
  return { open, close, change, changePct: open.total ? (change / open.total) * 100 : null, gapDays: rows.length - data.length, gapList: rows.filter(r => !r.hasData) }
}

// SKU totals per range day: Map(date → total) for days with data (0 when the SKU had no stock in scope that day;
// undefined outside the SKU's own days, i.e. before it entered / after it left the item master).
function skuSeries(s, dates, rangeDates, hasData) {
  const val = new Map()
  for (let i = 0; i < s.v.length; i += 2) val.set(dates[s.v[i]], s.v[i + 1])
  const out = []
  for (const d of rangeDates) {
    if (!hasData.has(d) || (s.first && d < s.first) || (s.last && d > s.last)) out.push(null)
    else out.push(val.get(d) || 0)
  }
  return out
}

// Everything the expanded view shows, from one detail response. `range` = resolveRange().
export function buildView(detail, range, today = istToday()) {
  if (!detail) return null
  const rows = dayRows(detail.days.filter(d => d.date >= range.from && d.date <= range.to), range.from, range.to, today)
  const dates = detail.days.map(d => d.date)
  const rangeDates = rows.map(r => r.date)
  const hasData = new Set(rows.filter(r => r.hasData).map(r => r.date))
  const dataDays = hasData.size
  const skus = detail.skus.map(s => {
    const series = skuSeries(s, dates, rangeDates, hasData)
    const counted = series.filter(v => v != null)
    const oosDays = counted.filter(v => v <= 0).length
    let lastIn = null
    series.forEach((v, i) => { if (v != null && v > 0) lastIn = rangeDates[i] })
    const lastVal = [...series].reverse().find(v => v != null)
    return { ms: s.ms, sku: s.sku, cat: s.cat, sub: s.sub, facs: s.facs, everLast: s.everLast ?? null, series, counted: counted.length, oosDays, lastIn, closing: lastVal ?? null, stockedAnywhere: s.everLast != null || s.facs.length > 0 }
  })
  // Health's rule (generate-inv-cache.mjs seeds every item-master SKU; total 0 = Out of Stock): every item-master SKU
  // counts, a missing SKU × facility pair is 0. SKUs with no stock anywhere since 20 Oct are counted too, listed last.
  const oos = skus.filter(s => s.oosDays > 0).sort((a, b) => (b.stockedAnywhere - a.stockedAnywhere) || b.oosDays - a.oosDays || (a.sku < b.sku ? -1 : 1))
  const neverStocked = skus.filter(s => !s.stockedAnywhere && s.oosDays > 0).length
  // Out of stock on the closing day = Health's "Out of Stock" count for that day.
  const head = headline(rows)
  const ci = head ? rangeDates.indexOf(head.close.date) : -1
  const oosClose = ci < 0 ? null : { date: head.close.date, count: skus.filter(s => s.series[ci] != null && s.series[ci] <= 0).length }

  // Sub-category × day (same sums as the SKU rows, grouped by each SKU's latest category).
  const subMap = new Map()
  for (const s of skus) {
    const k = `${s.cat}\u0000${s.sub}`
    let g = subMap.get(k)
    if (!g) { g = { key: k, cat: s.cat, sub: s.sub, series: rangeDates.map(d => (hasData.has(d) ? 0 : null)), skus: 0 }; subMap.set(k, g) }
    g.skus++
    s.series.forEach((v, i) => { if (v != null) g.series[i] += v })
  }
  const subcats = [...subMap.values()].sort((a, b) => (a.cat === b.cat ? (a.sub < b.sub ? -1 : 1) : a.cat < b.cat ? -1 : 1))

  return { range, rows, head, dataDays, skus, oos, neverStocked, oosClose, subcats, facilityDays: detail.facilityDays, stuckFrom: detail }
}

// Stuck stock: SKUs with stock on every day with data in the last n days (ending at the range end) and no day where
// it fell vs the previous day with data. Uses the detail's own window (the API always sends at least 30 days).
export function stuckStock(detail, n, to, today = istToday()) {
  if (!detail) return { rows: [], gapDays: 0, from: to }
  const from = addDays(to, -(n - 1))
  const win = dayRows(detail.days.filter(d => d.date >= from && d.date <= to), from, to, today)
  const dates = detail.days.map(d => d.date)
  const winDates = win.map(r => r.date)
  const hasData = new Set(win.filter(r => r.hasData).map(r => r.date))
  const out = []
  if (hasData.size >= 2) {
    for (const s of detail.skus) {
      const series = skuSeries(s, dates, winDates, hasData).filter(v => v != null)
      if (series.length !== hasData.size || series.some(v => v <= 0)) continue
      let fell = false
      for (let i = 1; i < series.length; i++) if (series[i] < series[i - 1]) { fell = true; break }
      if (fell) continue
      out.push({ ms: s.ms, sku: s.sku, cat: s.cat, sub: s.sub, facs: s.facs, start: series[0], now: series[series.length - 1], change: series[series.length - 1] - series[0] })
    }
  }
  out.sort((a, b) => b.now - a.now)
  return { rows: out, gapDays: win.length - hasData.size, from, dataDays: hasData.size }
}

// Footnote text (same on laptop and phone).
export function footnote(detailDays) {
  const back = (detailDays || []).filter(d => (d.writeModes || []).includes('backfill') && d.mastersMax)
  const asOf = [...new Set(back.map(d => istDate(d.mastersMax)))].sort()
  const asOfText = asOf.length ? (asOf.length === 1 ? fmtDay(asOf[0]) : `${fmtDay(asOf[0])} – ${fmtDay(asOf[asOf.length - 1])}`) : fmtDay('2026-12-15')
  return `History from ${fmtDay(HISTORY_START)} · Vadgaon Mobility from ${fmtDay(MOBILITY_FROM)} · before ${fmtDay(MOBILITY_FROM)} rebuilt from V5 (Health used V3 then) · Before ${fmtDay(HOURLY_FROM)}: backfilled with the item master as of ${asOfText}; from then on, as Health showed it each day.`
}

// ── Excel (built in the browser) ─────────────────────────────────────────────
// Sheet 1 master SKU × day, sheet 2 facility × day, sheet 3 long (date, facility, master SKU, RTD, RAW, RAW blocked).
// Gap days are blank, never 0. The long sheet is fetched in 15-day pieces (each response stays small).
export function excelSheets(view, longParts) {
  const days = view.rows
  const head = d => fmtDay(d.date, true) + (d.hasData ? '' : ' (no data)')
  const s1 = [['Master SKU', 'Product ID', 'Category', 'Sub-category', ...days.map(head)]]
  for (const s of view.skus) if (s.counted > 0) s1.push([s.ms, s.sku, s.cat, s.sub, ...s.series.map(v => (v == null ? null : v))])
  const fd = view.facilityDays
  const at = new Map(days.map((d, i) => [d.date, i]))
  const fac = fd.facilities.map(f => [f.facility, f.location || '', ...days.map(d => (d.hasData ? 0 : null))])
  for (const [date, fi, rtd, raw, rb] of fd.rows) { const i = at.get(date); if (i != null) fac[fi][2 + i] += rtd + raw + rb }
  const s2 = [['Facility', 'Location', ...days.map(head)], ...fac]
  const s3 = [['Date', 'Facility', 'Master SKU', 'RTD', 'RAW', 'RAW blocked']]
  const longRows = []
  for (const p of longParts) for (const [d, fi, si, rtd, raw, rb] of p.rows) longRows.push([d, p.facilities[fi], p.skus[si], rtd, raw, rb])
  for (const d of days) if (!d.hasData) longRows.push([d.date, d.isToday ? 'No data yet (today)' : 'No data (sync down)', null, null, null, null])
  longRows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] < b[2] ? -1 : 1))
  for (const r of longRows) s3.push([fmtDay(r[0], true), ...r.slice(1)])
  return { s1, s2, s3 }
}

// ── Day-wise table rows (laptop table, phone table and FullScreenTable) ─────────
export function dayHeader(r) {
  if (!r.hasData) return { label: fmtDay(r.date), sub: r.isToday ? 'no data yet' : 'no data', title: r.isToday ? 'No data yet (today)' : 'No data (sync down)' }
  if (r.isToday) return { label: fmtDay(r.date), sub: `as of ${fmtIstTime(r.cutoff)}`, title: `Today, last snapshot ${fmtIstTime(r.cutoff)}` }
  if (r.closedEarly) return { label: fmtDay(r.date), sub: `closed ${fmtIstTime(r.cutoff)}`, title: `Closed before 23:00: last snapshot ${fmtIstTime(r.cutoff)}` }
  return { label: fmtDay(r.date), sub: null, title: null }
}
// A table cell: blank on a day without data; otherwise Health's fmtInt look (full Indian commas, an exact 0 as '—').
export const cell = v => (v == null ? '' : v === 0 ? '—' : Math.round(v).toLocaleString('en-IN'))

export function dayWiseRows(view, mode) {
  if (mode === 'sku') {
    return view.skus.filter(s => s.series.some(v => v != null && v !== 0)).sort((a, b) => (b.closing || 0) - (a.closing || 0))
      .map(s => ({ key: s.ms, label: s.sku, sub: s.sub, title: `${s.sku} · master ${s.ms}`, cells: s.series.map(v => ({ text: cell(v) })) }))
  }
  const total = { key: '__total', label: 'Total', strong: true, cells: view.rows.map(r => ({ text: r.hasData ? cell(r.total) : '' })) }
  return [total, ...view.subcats.filter(g => g.series.some(v => v)).map(g => ({ key: g.key, label: g.sub || '—', sub: g.cat, cells: g.series.map(v => ({ text: cell(v) })) }))]
}

