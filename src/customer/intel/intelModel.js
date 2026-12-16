// Customer Intelligence (new desktop layout): pure derivations from the response the page already loads (/api/customer or
// public/customer-data.json). Same formulas as the old CustomerPage in App.jsx, moved here unchanged; nothing is queried.
import { SEG_META, GRID_PLACEMENT } from '../customerDefs.js'

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = n => String(n).padStart(2, '0')
export const isoOf = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
export const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(Date.UTC(y, m - 1, d + n))) }
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
export const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
// "1 Dec", "1 – 14 Dec", "28 Nov – 4 Dec"
export function dayLabel(iso) { if (!iso) return ''; const [, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]}` }
export function rangeLabel(a, b) {
  if (!a || !b) return ''
  if (a === b) return dayLabel(a)
  const [, m1, d1] = a.split('-').map(Number), [, m2, d2] = b.split('-').map(Number)
  return m1 === m2 ? `${d1} – ${d2} ${MON[m2 - 1]}` : `${d1} ${MON[m1 - 1]} – ${d2} ${MON[m2 - 1]}`
}
export function monthLabel(ym) { if (!ym) return ''; const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y}` }
export function monthShort(ym) { if (!ym) return ''; const [, m] = ym.split('-').map(Number); return MON[m - 1] }
// Chart label for a bucket key: a day / week start as "1 Dec", a month as "Dec 2026".
export const bucketLabel = (k, gran) => (gran === 'monthly' ? monthLabel(k) : dayLabel(k))
export const prevPeriod = (start, end) => { const n = daysBetween(start, end) + 1; return { start: addDays(start, -n), end: addDays(start, -1) } }

export const autoGran = (start, end) => { const n = start && end ? daysBetween(start, end) + 1 : 31; return n <= 31 ? 'daily' : n <= 120 ? 'weekly' : 'monthly' }
export function bucketKey(dateStr, gran) {
  if (!dateStr) return 'Unknown'
  if (gran === 'daily') return dateStr
  if (gran === 'weekly') {
    const d = new Date(dateStr), day = d.getDay(), diff = d.getDate() - day + (day === 0 ? -6 : 1)
    return new Date(d.setDate(diff)).toISOString().slice(0, 10)
  }
  return dateStr.slice(0, 7)
}

// Axis ticks in L / Cr (never 80.00L).
const trim = v => String(+v.toFixed(2))
export const axisInr = v => (v >= 1e7 ? `₹${trim(v / 1e7)}Cr` : v >= 1e5 ? `₹${trim(v / 1e5)}L` : v >= 1e3 ? `₹${trim(v / 1e3)}K` : `₹${Math.round(v)}`)
export const axisNum = v => (v >= 1e7 ? `${trim(v / 1e7)}Cr` : v >= 1e5 ? `${trim(v / 1e5)}L` : v >= 1e3 ? `${trim(v / 1e3)}K` : String(Math.round(v)))
export const axisPlain = v => (v >= 1e5 ? `${trim(v / 1e5)}L` : v >= 1e3 ? `${trim(v / 1e3)}K` : String(Math.round(v)))
export const chg = (cur, prev) => (prev ? (cur - prev) / Math.abs(prev) * 100 : null)

// ── Daily series with the incomplete-day guard ──
// A day is incomplete when it is today (IST) or has orders but ₹0 ad spend (the spend table has not loaded yet).
export function dayStatus(custData, end = null, today = todayIST()) {
  const daily = custData?.daily || [], spend = custData?.dailySpend || []
  const spendBy = {}
  spend.forEach(r => { spendBy[r.date] = r.totalSpend || 0 })
  const partial = new Set()
  daily.forEach(r => {
    if (!r.date) return
    if (r.date >= today) partial.add(r.date)
    else if ((r.totalOrders || 0) > 0 && r.date === (end || daily.at(-1)?.date) && !(spendBy[r.date] > 0) && spend.length) partial.add(r.date)
  })
  return partial
}

// One row per bucket. Same maths as the old Performance Trend: gross ex GST and net are the period's ratios applied to each day's gross.
export function buildSeries(custData, gran, partial = new Set()) {
  const k = custData?.kpis || {}
  const excRatio = k.grossSales > 0 && k.grossExcGst > 0 ? k.grossExcGst / k.grossSales : 1
  const netRatio = k.grossSales > 0 && k.netRevenue > 0 ? k.netRevenue / k.grossSales : 0
  const map = {}
  const row = key => (map[key] ||= { key, grossExc: 0, net: 0, gross: 0, newC: 0, repC: 0, orders: 0, repRev: 0, spend: 0, days: 0, partialDays: 0 })
  ;(custData?.daily || []).forEach(r => {
    const b = row(bucketKey(r.date || '', gran))
    b.gross += r.grossSales || 0
    b.grossExc += (r.grossSales || 0) * excRatio
    b.net += (r.grossSales || 0) * netRatio
    b.newC += r.newCustomers || 0
    b.repC += r.repeatCustomers || 0
    b.orders += r.totalOrders || 0
    b.repRev += r.repeatRevenue || 0
    b.days += 1
    if (partial.has(r.date)) b.partialDays += 1
  })
  ;(custData?.dailySpend || []).forEach(r => { row(bucketKey(r.date || '', gran)).spend += r.totalSpend || 0 })
  return Object.values(map).sort((a, b) => (a.key < b.key ? -1 : 1)).map(r => ({
    ...r,
    label: bucketLabel(r.key, gran),
    partial: r.days > 0 && r.partialDays === r.days,
    aov: r.orders > 0 ? Math.round(r.gross / r.orders) : 0,
    roas: r.spend > 0 ? +(r.grossExc / r.spend).toFixed(2) : 0,
    cac: r.newC > 0 && r.spend > 0 ? Math.round(r.spend / r.newC) : 0,
  }))
}

// ── Cohorts (Retention) ──
export function cohortModel(cohort = [], mode = 'customer', end = null) {
  const map = {}, base0 = {}, rev0 = {}
  let maxIdx = 0
  cohort.forEach(r => {
    const cm = r.cohortMonth || r.cohort_month || ''
    const idx = r.cohortIndex ?? r.cohort_index ?? 0
    ;(map[cm] ||= {})[idx] = r
    if (idx === 0) { base0[cm] = r.customers || 0; rev0[cm] = r.revenue || 0 }
    if (idx > maxIdx) maxIdx = idx
  })
  const months = Object.keys(map).sort()
  const baseOf = cm => (mode === 'customer' ? base0[cm] || 0 : rev0[cm] || 0)
  const valOf = r => (mode === 'customer' ? r?.customers || 0 : r?.revenue || 0)
  // M1 month must have ended before the end date for a cohort to be complete.
  const nextMonth = cm => { const [y, m] = cm.split('-').map(Number); const d = new Date(Date.UTC(y, m, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}` }
  const isComplete = cm => !end || nextMonth(cm) < end.slice(0, 7)
  const retAt = (cm, idx) => { const b = baseOf(cm); const r = map[cm]?.[idx]; return b && r ? +(valOf(r) / b * 100).toFixed(2) : null }
  const wavg = (idx, useMonths = months) => { let s = 0, t = 0; useMonths.forEach(cm => { const b = baseOf(cm), r = map[cm]?.[idx]; if (b && r) { s += valOf(r); t += b } }); return t > 0 ? s / t * 100 : 0 }
  const half = Math.floor(months.length / 2)
  const wavgHalf = idx => { let s = 0, t = 0; months.forEach((cm, i) => { if (i >= half) return; const b = baseOf(cm), r = map[cm]?.[idx]; if (b && r) { s += valOf(r); t += b } }); return t > 0 ? s / t * 100 : 0 }
  const curve = []
  for (let i = 1; i <= maxIdx; i++) curve.push({ m: `M${i}`, i, pct: +wavg(i).toFixed(2) })
  const quality = months.map(cm => { const p = retAt(cm, 1); return p == null ? null : { cohort: cm, label: monthShort(cm), m1: p, size: base0[cm] || 0, complete: isComplete(cm) } }).filter(Boolean)
  let ceil = 0
  months.forEach(cm => { for (let i = 1; i <= maxIdx; i++) { const p = retAt(cm, i); if (p != null && p > ceil) ceil = p } })
  return { map, months, base0, rev0, maxIdx, baseOf, valOf, retAt, wavg, avgM1: wavg(1), avgM6: wavg(6), prevM1: wavgHalf(1), prevM6: wavgHalf(6), curve, quality, heatCeil: Math.max(ceil * 1.1, 5), isComplete }
}

// ── Cross-sell (Purchase behaviour): same lift / rate / count as the old heatmap ──
export function crossModel(custData, isSub) {
  const { crossSell = [], crossSellTotals = null } = custData || {}
  const raw = (isSub ? crossSellTotals?.sub : crossSellTotals?.cat) || crossSell || []
  const fk = isSub ? 'firstSubCategory' : 'firstCategory', sk = isSub ? 'secondSubCategory' : 'secondCategory'
  const vol = {}
  raw.forEach(r => { const f = r[fk], s = r[sk]; if (f) vol[f] = (vol[f] || 0) + r.customers; if (s) vol[s] = (vol[s] || 0) + r.customers })
  const TOP = isSub ? 8 : 9
  const top = Object.entries(vol).filter(([k]) => !(isSub && crossSellTotals?.sub && k === 'Other')).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([k]) => k)
  const key = (r, role) => { const x = role === 'first' ? r[fk] : r[sk]; return top.includes(x) ? x : (x ? 'Other' : null) }
  const cols = [...top, ...(raw.some(r => !top.includes(r[sk])) ? ['Other'] : [])]
  const rows = [...top, ...(raw.some(r => !top.includes(r[fk])) ? ['Other'] : [])]
  const count = {}
  raw.forEach(r => { const f = key(r, 'first'), s = key(r, 'second'); if (!f || !s) return; (count[f] ||= {})[s] = (count[f][s] || 0) + r.customers })
  const off = (f, c) => (f === c ? 0 : (count[f]?.[c] || 0))
  const colT = {}; cols.forEach(c => { colT[c] = rows.reduce((s, f) => s + off(f, c), 0) })
  const grand = Object.values(colT).reduce((a, b) => a + b, 0)
  const rowT = {}; rows.forEach(f => { rowT[f] = cols.reduce((s, c) => s + off(f, c), 0) })
  const lift = (f, s) => { const cnt = count[f]?.[s] || 0, rt = rowT[f] || 0, cs = grand > 0 ? (colT[s] || 0) / grand : 0; return !rt || !cs ? null : parseFloat(((cnt / rt) / cs).toFixed(2)) }
  const rate = (f, s) => { const cnt = count[f]?.[s] || 0, rt = rowT[f] || 0; return rt > 0 ? parseFloat((cnt / rt * 100).toFixed(1)) : 0 }
  const pairs = []
  rows.forEach(f => cols.forEach(s => { if (f === s) return; const cnt = count[f]?.[s] || 0; if (cnt < 10) return; const lv = lift(f, s); if (lv && lv > 1) pairs.push({ f, s, lift: lv, count: cnt }) }))
  pairs.sort((a, b) => b.lift - a.lift)
  let maxCnt = 1
  rows.forEach(f => cols.forEach(s => { if (f !== s) maxCnt = Math.max(maxCnt, count[f]?.[s] || 0) }))
  // Most common first → second pairs at category grain (the old "Top category pairs"), every pair, no clipping.
  const pm = new Map()
  ;(crossSellTotals?.cat || crossSell).forEach(r => { const k = `${r.firstCategory}|||${r.secondCategory}`; pm.set(k, (pm.get(k) || 0) + r.customers) })
  const topPairs = [...pm.entries()].map(([k, customers]) => { const [first, second] = k.split('|||'); return { first, second, customers } }).sort((a, b) => b.customers - a.customers)
  return { rows, cols, count, lift, rate, top5: pairs.slice(0, 5), pairs, maxCnt, topPairs }
}

// ── Discounts: same bucket rules as the old tab ──
export function discountModel(discountDist = [], repeatByFirst = []) {
  const isDisc = r => r.bucket !== '0%' && r.bucket !== 'No Price Data'
  const sum = (arr, f) => arr.reduce((s, r) => s + f(r), 0)
  const dOrders = sum(discountDist.filter(isDisc), r => r.totalOrders || 0)
  const nOrders = sum(discountDist.filter(r => !isDisc(r)), r => r.totalOrders || 0)
  const all = sum(discountDist, r => r.totalOrders || 0)
  const revAll = sum(discountDist, r => (r.totalOrders || 0) * (r.aovExc || 0))
  const dRev = sum(discountDist.filter(isDisc), r => (r.totalOrders || 0) * (r.aovExc || 0))
  const nRev = sum(discountDist.filter(r => !isDisc(r)), r => (r.totalOrders || 0) * (r.aovExc || 0))
  const dBuckets = discountDist.filter(r => isDisc(r) && (r.avgDiscPct || 0) > 0)
  const dbOrders = sum(dBuckets, r => r.totalOrders || 0)
  const discValue = sum(dBuckets, r => (r.totalOrders || 0) * (r.aovExc || 0) * ((r.avgDiscPct || 0) / 100))
  return {
    dOrders, nOrders, all, revAll, dRev, nRev,
    dAov: dOrders > 0 ? dRev / dOrders : 0, nAov: nOrders > 0 ? nRev / nOrders : 0,
    discValuePerOrder: dbOrders > 0 ? discValue / dbOrders : null,
    avgDiscPct: dbOrders > 0 ? sum(dBuckets, r => (r.avgDiscPct || 0) * (r.totalOrders || 0)) / dbOrders : null,
    rows: discountDist.map(r => ({ ...r, revPct: revAll > 0 ? parseFloat(((r.totalOrders || 0) * (r.aovExc || 0) / revAll * 100).toFixed(1)) : 0, repeatPct: (r.totalOrders || 0) > 0 ? parseFloat(((r.repeatOrders || 0) / (r.totalOrders || 0) * 100).toFixed(1)) : 0 })),
    repD: repeatByFirst.find(r => r.type === 'Discounted'), repN: repeatByFirst.find(r => r.type === 'Non-Discounted'),
  }
}

// ── RFM ──
export const AT_RISK = new Set(['WIN-BACK', 'URGENT SAVE'])
export const HEALTHY = new Set(['Champions', 'Loyal Customers'])
export function rfmModel(rfm = [], inactivity = []) {
  const sorted = [...rfm].sort((a, b) => (b.totalRevenue || 0) - (a.totalRevenue || 0))
  const totalRev = rfm.reduce((s, r) => s + (r.totalRevenue || 0), 0)
  const totalCust = rfm.reduce((s, r) => s + (r.customers || 0), 0)
  const atRiskSegs = rfm.filter(r => { const m = SEG_META[r.segment]; return m && AT_RISK.has(m.action) })
  const atRiskRev = atRiskSegs.reduce((s, r) => s + (r.totalRevenue || 0), 0)
  const atRiskCust = atRiskSegs.reduce((s, r) => s + (r.customers || 0), 0)
  const healthyRev = rfm.filter(r => HEALTHY.has(r.segment)).reduce((s, r) => s + (r.totalRevenue || 0), 0)
  const cells = Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => []))
  rfm.forEach(seg => { const p = GRID_PLACEMENT[seg.segment]; if (p) cells[p.row][p.col].push(seg) })
  const inact90 = inactivity.filter(r => (r.bucket || '').includes('90')).reduce((s, r) => s + (r.customers || 0), 0)
  return { sorted, totalRev, totalCust, atRiskSegs, atRiskRev, atRiskCust, healthyRev, cells, inact90, maxRev: sorted[0]?.totalRevenue || 1 }
}

export const csvOf = (header, rows) => [header, ...rows].map(r => r.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\n')
