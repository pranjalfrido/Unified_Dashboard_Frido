// Sales & allocation (new desktop layout): browser-side derivations. No API call, no new query.
// Input = the sales rows the page already loaded (rawRows: sku, category, subCategory, nearestWH, location, qty, rev, ...) and the Health feed's
// per-SKU x location stock. "Local" is today's fill-rate rule (Mumbai and Pune count as one cluster), so the headline equals the Fill rate tile.

import { fmtDay } from '../shared/ivFormat.js'

// "5 – 11 Dec" / "28 Nov – 4 Dec"
export const rangeLabel = (s, e) => {
  if (!s || !e) return ''
  if (s === e) return fmtDay(s)
  const [, ms, ds] = s.split('-'), [, me] = e.split('-')
  return ms === me ? `${Number(ds)} – ${fmtDay(e)}` : `${fmtDay(s)} – ${fmtDay(e)}`
}

export const LOC_ORDER = ['PNQ', 'MUM', 'GGN', 'BLR', 'HYD', 'KOL', 'CHN']
const CLUSTER = { PNQ: ['PNQ', 'MUM'], MUM: ['PNQ', 'MUM'] }
export const clusterOf = c => CLUSTER[c] || [c]
export const isLocal = (loc, nearest) => ((loc === 'PNQ' || loc === 'MUM') ? (nearest === 'PNQ' || nearest === 'MUM') : loc === nearest)

// sku -> Map(location -> { rtd, raw, tot })  (skuKey too, so either code matches)
export function healthIndex(health) {
  if (!health?.skus?.length) return null
  const m = new Map()
  for (const s of health.skus) {
    const byLoc = new Map()
    for (const l of s.locations || []) byLoc.set(l.location, { rtd: l.rtdInvt || 0, raw: l.rawInvt || 0, tot: l.totalInvt || 0 })
    m.set(s.sku, byLoc)
    if (s.skuKey && s.skuKey !== s.sku) m.set(s.skuKey, byLoc)
  }
  return m
}

// What the nearest warehouse itself held of this SKU: 'ready' (RTD), 'raw' (stock but no RTD) or 'none'. (The Pune / Mumbai cluster only widens
// what counts as local, as in today's fill rate; the stock check is against the warehouse that is nearest.)
export function stockClass(idx, sku, nearest, minReady = 1) {
  const e = idx.get(sku)?.get(nearest)
  const rtd = e ? e.rtd : 0, tot = e ? e.tot : 0
  return rtd >= minReady ? 'ready' : tot > 0 ? 'raw' : 'none'
}

const add = (o, q, v) => { o.qty += q; o.rev += v }
const z = () => ({ qty: 0, rev: 0 })

export function buildFlow(rows, idx, { minReady = 1 } = {}) {
  const f = {
    hasStock: !!idx, total: z(),
    b: { local: z(), ready: z(), raw: z(), none: z(), far: z(), unk: z() },
    cells: new Map(), regions: new Map(), cols: new Map(),
    avoid: new Map(), place: new Map(), avoidSku: new Map(), placeSku: new Map(),
  }
  const cache = new Map()
  for (const r of rows || []) {
    const q = r.qty || 0, v = r.rev || 0
    const nearest = r.nearestWH, loc = r.location || 'Unmapped'
    add(f.total, q, v)
    let c = f.cols.get(loc); if (!c) f.cols.set(loc, c = z()); add(c, q, v)
    if (!nearest) { add(f.b.unk, q, v); continue }
    let rg = f.regions.get(nearest)
    if (!rg) f.regions.set(nearest, rg = { demand: z(), local: z(), ready: z(), raw: z(), none: z(), far: z(), farFrom: new Map() })
    add(rg.demand, q, v)
    const ck = `${nearest}>${loc}`
    let cell = f.cells.get(ck); if (!cell) f.cells.set(ck, cell = z()); add(cell, q, v)
    if (isLocal(loc, nearest)) { add(f.b.local, q, v); add(rg.local, q, v); continue }
    let ff = rg.farFrom.get(loc); if (!ff) rg.farFrom.set(loc, ff = z()); add(ff, q, v)
    if (!idx) { add(f.b.far, q, v); add(rg.far, q, v); continue }
    const kk = `${r.sku}|${nearest}`
    let cls = cache.get(kk); if (!cls) cache.set(kk, cls = stockClass(idx, r.sku, nearest, minReady))
    add(f.b[cls], q, v); add(rg[cls], q, v)
    if (cls === 'raw') continue
    const grp = cls === 'ready' ? f.avoid : f.place, sg = cls === 'ready' ? f.avoidSku : f.placeSku
    const gk = `${r.subCategory}|${nearest}|${loc}`
    let g = grp.get(gk); if (!g) grp.set(gk, g = { subCategory: r.subCategory, category: r.category, nearest, loc, qty: 0, rev: 0 }); add(g, q, v)
    const sk = `${r.sku}|${nearest}|${loc}`
    let s = sg.get(sk); if (!s) sg.set(sk, s = { sku: r.sku, subCategory: r.subCategory, category: r.category, nearest, loc, qty: 0, rev: 0 }); add(s, q, v)
  }
  return f
}

const pickM = (o, m) => (o ? o[m] : 0)

export function flowSummary(f, m) {
  const total = f.total[m], g = k => f.b[k][m]
  const local = g('local'), ready = g('ready'), raw = g('raw'), none = g('none'), far = g('far'), unk = g('unk')
  return { total, local, ready, raw, none, far, unk, localPct: total > 0 ? local / total : null, avoidPct: total > 0 ? ready / total : null, hasStock: f.hasStock }
}

export function colOrder(f) {
  const seen = new Set([...f.cols.keys(), ...f.regions.keys()])
  const known = LOC_ORDER.filter(c => seen.has(c))
  const extra = [...seen].filter(c => !LOC_ORDER.includes(c) && c !== 'Unmapped').sort()
  return [...known, ...extra, ...(seen.has('Unmapped') ? ['Unmapped'] : [])]
}

export function flowMatrix(f, m) {
  const cols = colOrder(f)
  const regionCodes = cols.filter(c => f.regions.has(c))
  const rows = regionCodes.map(code => {
    const rg = f.regions.get(code)
    const cells = {}
    for (const c of cols) cells[c] = pickM(f.cells.get(`${code}>${c}`), m)
    const demand = rg.demand[m]
    return { code, demand, cells, local: rg.local[m], localPct: demand > 0 ? rg.local[m] / demand : null }
  })
  const shipped = {}
  for (const c of cols) shipped[c] = pickM(f.cols.get(c), m)
  return { cols, rows, shipped, total: f.total[m], localPct: f.total[m] > 0 ? f.b.local[m] / f.total[m] : null }
}

export function regionTable(f, m) {
  const out = []
  for (const [code, rg] of f.regions) {
    const demand = rg.demand[m]
    let main = null
    for (const [loc, v] of rg.farFrom) if (!main || v[m] > main.value) main = { loc, value: v[m] }
    out.push({
      code, demand, local: rg.local[m], ready: rg.ready[m], raw: rg.raw[m], none: rg.none[m], far: rg.far[m],
      localPct: demand > 0 ? rg.local[m] / demand : null,
      main,
      shipped: pickM(f.cols.get(code), m),
      allocPct: demand > 0 ? pickM(f.cols.get(code), m) / demand : null,
    })
  }
  return out.sort((a, b) => b.demand - a.demand)
}

const sortDesc = (arr, m) => [...arr].sort((a, b) => b[m] - a[m])
export function flowLists(f, m) {
  return { avoid: sortDesc(f.avoid.values(), m), place: sortDesc(f.place.values(), m), avoidSku: sortDesc(f.avoidSku.values(), m), placeSku: sortDesc(f.placeSku.values(), m) }
}

// Biggest two-way swap between warehouses: min(units region A got from B, units region B got from A), excluding the Pune/Mumbai cluster.
export function biggestSwap(f, m) {
  const codes = colOrder(f).filter(c => f.regions.has(c))
  let best = null
  for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) {
    const a = codes[i], b = codes[j]
    if (clusterOf(a).includes(b)) continue
    const ab = pickM(f.cells.get(`${a}>${b}`), m), ba = pickM(f.cells.get(`${b}>${a}`), m)
    const k = Math.min(ab, ba)
    if (!best || k > best.min) best = { a, b, ab, ba, min: k }
  }
  return best
}

// Movers: in the units view a row is noise when both days are under the floor ("1 -> 9"); the revenue view has no floor.
export function splitMovers(rows, metric, floor) {
  if (metric !== 'qty' || !floor) return { shown: rows, hidden: [] }
  const shown = [], hidden = []
  for (const r of rows || []) (Math.max(r.lastVal || 0, r.compareVal || 0) >= floor ? shown : hidden).push(r)
  return { shown, hidden }
}

// Previous period of the same length, computed from the rows already loaded (the server only sends it for ranges outside the saved file).
// Same rule as api/sales-allocation.js: the N days immediately before the range. Returns null when the earlier days are not in the loaded rows.
export function previousPeriodFromRows(rows, filters, start, end, dataStart) {
  if (!rows?.length || !start || !end) return null
  const days = Math.round((new Date(end + 'T00:00:00Z') - new Date(start + 'T00:00:00Z')) / 86400000) + 1
  const pEnd = addDays(start, -1), pStart = addDays(start, -days)
  if (dataStart && pStart < dataStart) return null
  const has = a => a?.length > 0
  let pu = 0, pr = 0, cu = 0, cr = 0
  for (const r of rows) {
    if (r.date > end || r.date < pStart) continue
    if (has(filters.category) && !filters.category.includes(r.category)) continue
    if (has(filters.subCategory) && !filters.subCategory.includes(r.subCategory)) continue
    if (has(filters.sku) && !filters.sku.includes(r.sku)) continue
    if (has(filters.channel) && !filters.channel.includes(r.channel) && !filters.channel.includes(r.channel2)) continue
    if (has(filters.salesType) && !filters.salesType.includes(r.salesType)) continue
    if (has(filters.facility) && !filters.facility.includes(r.facility)) continue
    if (has(filters.region) && !filters.region.includes(r.region)) continue
    if (r.date <= pEnd) { pu += r.qty; pr += r.rev } else if (r.date >= start) { cu += r.qty; cr += r.rev }
  }
  if (!(pu > 0)) return null
  return { range: { start: pStart, end: pEnd }, totalUnits: Math.round(pu), totalRevenue: Math.round(pr), unitsChangePct: (cu - pu) / pu * 100, revenueChangePct: pr > 0 ? (cr - pr) / pr * 100 : null, fromRows: true }
}

// Column labels for the Product matrix + "part" marks for a partial first / last week (or month) inside the chosen range.
const pad = n => String(n).padStart(2, '0')
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = iso => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`
export function matrixColumnInfo(columns, granularity, start, end) {
  const info = new Map()
  for (const col of columns) {
    if (granularity === 'date') { info.set(col, { label: dayLabel(col), part: false }); continue }
    if (granularity === 'week') {
      const last = addDays(col, 6)
      info.set(col, { label: dayLabel(col), part: !!((start && col < start) || (end && last > end)) })
      continue
    }
    if (granularity === 'month') {
      const [y, mo] = col.split('-').map(Number)
      const first = `${col}-01`, lastD = new Date(Date.UTC(y, mo, 0)).getUTCDate(), last = `${col}-${pad(lastD)}`
      info.set(col, { label: `${MON[mo - 1]} ${y}`, part: !!((start && first < start) || (end && last > end)) })
      continue
    }
    info.set(col, { label: col, part: false })
  }
  return info
}
