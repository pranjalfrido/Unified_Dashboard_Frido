// Product Cost Analysis: pure view helpers over the /api/product-cost payload. They take the filtered rows, so every
// section follows the page filters. No React here, so they're easy to test and reuse.
import { COGS_BANDS } from '../config/cogsBands.js'

export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
// Fixed month names: some locales spell September "Sept".
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthLabel = ym => {
  if (!ym) return ''
  const [y, m] = ym.split('-').map(Number)
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`
}
export const inr = (v, d = 2) => (v == null || !Number.isFinite(Number(v)) ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`)
export const bandLabel = pct => COGS_BANDS.find(b => b.pct === pct)?.label || ''

// Basis of a row's number, in words (the badge).
export function basisOf(r) {
  if (r.rb === 'carried') return { key: 'carried', label: `Carried from ${monthLabel(r.rf)}` }
  return { key: 'ledger', label: `Ledger ${monthLabel(r.m)}` }
}
export function packBasisLabel(pb) {
  return { ledger: 'Packaging: ledger', carried: 'Packaging: carried', master: 'Packaging: master fallback', missing: 'Packaging: cost missing', noBom: 'No BOM' }[pb] || pb
}

// Overall rows arrive without the previous month's numbers (marked hp) to keep the response small: rebuild them from
// the same SKU's row for the month before, exactly as the server would have sent them.
export function hydratePrev(rows) {
  if (!rows.some(r => r.hp)) return rows
  const at = new Map(rows.map(r => [`${r.k}|${r.m}`, r]))
  return rows.map(r => {
    if (!r.hp) return r
    const p = at.get(`${r.k}|${addMonths(r.m, -1)}`)
    const { hp, ...x } = r // eslint-disable-line no-unused-vars
    return { ...x, prev: p ? p.cogs : null, prevRate: p ? p.rate : null, prevPack: p ? p.pack : null, prevBand: p ? p.band ?? null : null, prevVendor: p ? p.vendor ?? null : null }
  })
}

export function filterRows(rows, skus, f) {
  const q = (f.search || '').trim().toLowerCase()
  return rows.filter(r => {
    const s = skus[r.k] || {}
    if (f.month && r.m !== f.month) return false
    if (f.category && s.cat !== f.category) return false
    if (f.sub && s.sub !== f.sub) return false
    if (f.vendor && r.vendor !== f.vendor) return false
    if (f.basis) {
      if (f.basis === 'ledger' && r.rb !== 'ledger') return false
      if (f.basis === 'carried' && r.rb !== 'carried') return false
      if (['master', 'missing', 'noBom'].includes(f.basis) && r.pb !== f.basis) return false
    }
    if (q && !(r.k.toLowerCase().includes(q) || String(s.name || '').toLowerCase().includes(q) || String(s.sub || '').toLowerCase().includes(q))) return false
    return true
  })
}

const sum = (a, f) => a.reduce((x, r) => x + (f(r) || 0), 0)
const pct = (a, b) => (b ? (a - b) / b : null)

// Weight for "weighted" averages: units sold in the last 60 days, so best sellers count most.
const w = (r, skus) => skus[r.k]?.qty60 || 0

// Selling price (ASP) ex-GST: last 30 days' revenue ÷ units; if fewer than 10 units sold in 30 days, the last 60 days.
// { asp, days: 30 | 60, units } or null. COGS % of price everywhere uses this same ASP (and these units as the weight),
// so the ASP column and COGS % always agree.
export const ASP_MIN_UNITS_30 = 10
export function aspInfo(s) {
  if (!s) return null
  if (s.qty30 >= ASP_MIN_UNITS_30 && s.rev30 > 0) return { asp: s.rev30 / s.qty30, days: 30, units: s.qty30 }
  if (s.qty60 > 0 && s.rev60 > 0) return { asp: s.rev60 / s.qty60, days: 60, units: s.qty60 }
  return null
}

// KPI tiles for the end month vs the month before. rowsAll = filtered rows across months (no month filter).
export function kpis(rowsAll, skus, spendByMonth, endMonth, gapsCount) {
  const prevMonth = addMonths(endMonth, -1)
  const at = m => rowsAll.filter(r => r.m === m)
  const cur = at(endMonth), prev = at(prevMonth)
  const sp = m => spendByMonth.find(x => x.m === m) || { domestic: 0, unmappedDomestic: 0 }
  const s1 = sp(endMonth), s0 = sp(prevMonth)
  const mappedPct = s => (s.domestic + s.unmappedDomestic > 0 ? s.domestic / (s.domestic + s.unmappedDomestic) : null)
  // Weighted average COGS on the same SKUs in both months.
  const prevBy = new Map(prev.map(r => [r.k, r]))
  const both = cur.filter(r => prevBy.has(r.k) && w(r, skus) > 0)
  const wavg = (list, get) => { const ww = sum(list, r => w(r, skus)); return ww ? sum(list, r => get(r) * w(r, skus)) / ww : null }
  const avgNow = wavg(both, r => r.cogs), avgPrev = wavg(both, r => prevBy.get(r.k).cogs)
  // COGS % of selling price, sales-weighted: Σ COGS × units ÷ Σ ASP × units, with the ASP and units of aspInfo().
  const cogsPctOf = list => {
    const sold = list.map(r => [r, aspInfo(skus[r.k])]).filter(([, a]) => a)
    const rev = sum(sold, ([, a]) => a.asp * a.units)
    return rev ? sum(sold, ([r, a]) => r.cogs * a.units) / rev : null
  }
  return {
    spend: { value: s1.domestic, prev: s0.domestic, delta: pct(s1.domestic, s0.domestic) },
    skus: { value: new Set(cur.map(r => r.k)).size, prev: new Set(prev.map(r => r.k)).size },
    mapped: { value: mappedPct(s1), prev: mappedPct(s0) },
    avgCogs: { value: avgNow, prev: avgPrev, delta: pct(avgNow, avgPrev), n: both.length },
    cogsPct: { value: cogsPctOf(cur), prev: cogsPctOf(prev) },
    gaps: { value: gapsCount },
  }
}

// COGS composition (product · packaging · direct expense), sales-weighted where possible.
export function composition(rows, skus) {
  const ww = r => w(r, skus) || 1
  // Import duty and freight + CHA per unit (Overall rows: duty / fc; Import rows: duty / frt + cha; domestic: none).
  const duty = r => r.duty || 0, fc = r => (r.fc ?? ((r.frt || 0) + (r.cha || 0))) || 0
  const product = sum(rows, r => r.rate * ww(r)), packaging = sum(rows, r => r.pack * ww(r)), dexp = sum(rows, r => r.dexp * ww(r))
  const duties = sum(rows, r => duty(r) * ww(r)), freight = sum(rows, r => fc(r) * ww(r))
  const total = product + duties + freight + packaging + dexp
  return total ? { product: product / total, duties: duties / total, freight: freight / total, packaging: packaging / total, dexp: dexp / total } : null
}

// Top 10 increases / decreases month on month, each with its main cause.
export function movement(rows, skus) {
  const list = rows.filter(r => r.prev > 0 && r.cogs !== r.prev).map(r => {
    const dRate = r.rate - (r.prevRate ?? r.rate), dPack = r.pack - (r.prevPack ?? r.pack)
    const bandEffect = (r.band ?? 0) !== (r.prevBand ?? 0) ? (r.rate + r.pack) * ((r.band ?? 0) - (r.prevBand ?? 0)) : 0
    // Import rows: duty + freight / CHA per unit changed (landed − goods rate, vs the month before). Domestic: none.
    const dExtras = r.landed != null && r.prevLanded != null && r.prevRate != null ? (r.landed - r.rate) - (r.prevLanded - r.prevRate) : 0
    const parts = [['rate', Math.abs(dRate)], ['packaging', Math.abs(dPack)], ['band', Math.abs(bandEffect)], ['extras', Math.abs(dExtras)]].sort((a, b) => b[1] - a[1])
    let cause = parts[0][0]
    if (cause === 'rate' && r.prevVendor && r.vendor && r.prevVendor !== r.vendor) cause = 'vendor'
    const label = { rate: 'Rate', vendor: 'Vendor', packaging: 'Packaging', band: 'Band', extras: 'Duty' }[cause]
    return { ...r, s: skus[r.k] || {}, d: r.cogs - r.prev, dPct: (r.cogs - r.prev) / r.prev, cause: label }
  })
  const up = list.filter(x => x.d > 0).sort((a, b) => b.dPct - a.dPct).slice(0, 10)
  const down = list.filter(x => x.d < 0).sort((a, b) => a.dPct - b.dPct).slice(0, 10)
  return { up, down }
}

// Margin check: COGS vs selling price (ASP ex-GST, aspInfo), flag COGS > 50% of price, ranked by 60-day revenue.
export function margin(rows, skus) {
  return rows.filter(r => aspInfo(skus[r.k])).map(r => {
    const s = skus[r.k], asp = aspInfo(s).asp
    return { ...r, s, asp, cogsPct: asp > 0 ? r.cogs / asp : null, weak: asp > 0 && r.cogs / asp > 0.5 }
  }).sort((a, b) => b.s.rev60 - a.s.rev60)
}

// New vs current COGS (product_cogs_monthly): sub-category level and the biggest SKU variances.
export function newVsCurrent(rows, skus) {
  const withCur = rows.filter(r => r.cur > 0)
  const bySub = new Map()
  for (const r of withCur) {
    const s = skus[r.k] || {}, k = s.sub || '(no sub-category)'
    const e = bySub.get(k) || { sub: k, cat: s.cat, n: 0, newSum: 0, curSum: 0 }
    const ww = s.qty60 || 1
    e.n += 1; e.newSum += r.cogs * ww; e.curSum += r.cur * ww
    bySub.set(k, e)
  }
  const subs = [...bySub.values()].map(e => ({ ...e, varPct: e.curSum ? (e.newSum - e.curSum) / e.curSum : null })).sort((a, b) => Math.abs(b.varPct) - Math.abs(a.varPct))
  const skuVar = withCur.map(r => ({ ...r, s: skus[r.k] || {}, varPct: (r.cogs - r.cur) / r.cur })).sort((a, b) => Math.abs(b.varPct) - Math.abs(a.varPct)).slice(0, 25)
  return { subs, skuVar, compared: withCur.length, total: rows.length }
}

// Packaging as % of COGS by sub-category (rows with a BOM only).
export function packagingBySub(rows, skus) {
  const by = new Map()
  for (const r of rows) {
    if (r.pb === 'noBom') continue
    const s = skus[r.k] || {}, k = s.sub || '(no sub-category)'
    const e = by.get(k) || { sub: k, n: 0, pack: 0, cogs: 0 }
    const ww = s.qty60 || 1
    e.n += 1; e.pack += r.pack * ww; e.cogs += r.cogs * ww
    by.set(k, e)
  }
  return [...by.values()].map(e => ({ ...e, pct: e.cogs ? e.pack / e.cogs : null })).sort((a, b) => b.pct - a.pct)
}

// ── SKU explorer grouped views (Category · Sub-category · SKU) ─────────────────
// Group totals for a list of SKU rows. Averages are weighted by units sold in each SKU's ASP window (aspInfo().units),
// so they agree with the ASP and COGS % columns; SKUs with no sales in that window carry no weight (avg COGS falls back
// to a plain mean when none of the group's SKUs sold).
// Units sold and gross profit over the last 60 days: Sales 60d − COGS / unit × units sold (60d). Null when nothing sold.
export const units60 = s => s?.qty60 || 0
export const grossProfit60 = (r, s) => (units60(s) > 0 ? (s.rev60 || 0) - (r.cogs || 0) * units60(s) : null)

// Value bought in the row's month, on the basis of "Where the money goes": domestic at purchase value ex-GST, import at landed
// value (goods + duty + freight + CHA). Overall rows already carry it as spend (domestic ₹ + import landed ₹); Import rows
// carry goods only as spend, so qty × landed. Months with no purchase (carried forward) have no qty → 0.
export const valueBought = r => (r.landed != null ? (r.qty || 0) * r.landed : r.spend ?? (r.qty || 0) * (r.rate || 0))
export function groupStats(list, skus) {
  let qty = 0, value = 0, rev60 = 0, sold60 = 0, gp60 = 0, over50 = 0, cogsW = 0, uAll = 0, aspW = 0, pctNum = 0, pctDen = 0, dNum = 0, dDen = 0, gNum = 0, gDen = 0, curW = 0, curU = 0
  const split = { product: 0, extras: 0, pack: 0, dexp: 0 }
  const anySold = list.some(r => (aspInfo(skus[r.k])?.units || 0) > 0)
  for (const r of list) {
    const s = skus[r.k] || {}, a = aspInfo(s), u = a ? a.units : 0
    qty += r.qty || 0; value += valueBought(r); rev60 += s.rev60 || 0; sold60 += units60(s); gp60 += grossProfit60(r, s) ?? 0
    if (a && r.cogs / a.asp > 0.5) over50 += 1
    if (u > 0) {
      cogsW += r.cogs * u; uAll += u; aspW += a.asp * u; pctNum += r.cogs * u; pctDen += a.asp * u
      if (r.prev > 0) { dNum += (r.cogs - r.prev) * u; dDen += r.prev * u }
      if (r.cur > 0) { gNum += (r.cogs - r.cur) * u; gDen += r.cur * u; curW += r.cur * u; curU += u }
    }
    const ww = anySold ? u : 1 // cost split weighted by units sold; equal weights when none of the group sold
    split.product += (r.rate || 0) * ww; split.extras += ((r.duty || 0) + (r.fc ?? ((r.frt || 0) + (r.cha || 0)))) * ww
    split.pack += (r.pack || 0) * ww; split.dexp += (r.dexp || 0) * ww
  }
  const n = list.length
  return {
    n, qty, value, rev60, units60: sold60, gp60: sold60 ? gp60 : null, over50, split,
    avgCogs: uAll ? cogsW / uAll : n ? list.reduce((a, r) => a + (r.cogs || 0), 0) / n : null,
    avgAsp: uAll ? aspW / uAll : null,
    cogsPct: pctDen ? pctNum / pctDen : null,
    dPct: dDen ? dNum / dDen : null,
    gap: gDen ? gNum / gDen : null,
    avgCur: curU ? curW / curU : null,
  }
}
// Tree for a view: 'sku' → the rows; 'sub' → sub-category groups with their SKUs; 'cat' → categories → sub-categories →
// SKUs. Category and sub-category come from the SKU master (skus[k].cat / .sub).
export function groupTree(rows, skus, view) {
  if (view === 'sku') return rows.map(r => ({ type: 'sku', key: r.k, r }))
  const catOf = r => skus[r.k]?.cat || '(no category)', subOf = r => skus[r.k]?.sub || '(no sub-category)'
  const subGroups = (list, cat) => {
    const by = new Map()
    for (const r of list) { const k = `${cat ?? catOf(r)}|${subOf(r)}`; (by.get(k) || by.set(k, []).get(k)).push(r) }
    return [...by].map(([k, items]) => ({ type: 'group', level: 'sub', key: `s:${k}`, name: subOf(items[0]), cat: catOf(items[0]), items, stats: groupStats(items, skus), children: items.map(r => ({ type: 'sku', key: r.k, r })) }))
  }
  if (view === 'sub') return subGroups(rows)
  const byCat = new Map()
  for (const r of rows) { const c = catOf(r); (byCat.get(c) || byCat.set(c, []).get(c)).push(r) }
  return [...byCat].map(([c, items]) => ({ type: 'group', level: 'cat', key: `c:${c}`, name: c, cat: c, items, stats: groupStats(items, skus), children: subGroups(items, c) }))
}
