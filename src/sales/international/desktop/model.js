// Sales › International desktop: pure page model. Every sentence, tile and row is built here from the API's data
// (api/_intlSales.js); a rule that does not fire returns nothing, and the view hides that piece. Money is ₹ (already converted).
import { fmt } from '../../../overview/desktop/money.js'
import { STORE_ORDER, storeColour, COUNTRY_NAME, localMoney, pctChange, shareOf, monLabel } from '../intlModel.js'
import { T } from './thresholds.js'
import { monthPace } from '../../../overview/desktop/paceData.js'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const n0 = v => Math.round(v || 0).toLocaleString('en-IN')
export const pct1 = v => `${(v || 0).toFixed(1)}%`
export const dayLabel = iso => (iso ? `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}` : '')
export const rangeText = (s, e) => (s === e ? dayLabel(s) : `${dayLabel(s)} – ${dayLabel(e)}`)
const utc = iso => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000)
const daysIn = mon => new Date(Date.UTC(Number(mon.slice(0, 4)), Number(mon.slice(5, 7)), 0)).getUTCDate()
const addMonths = (mon, k) => { const d = new Date(Date.UTC(Number(mon.slice(0, 4)), Number(mon.slice(5, 7)) - 1 + k, 1)); return d.toISOString().slice(0, 7) }
export function monthsBetween(a, b) { const out = []; for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m); return out }
const plural = (k, one, many = `${one}s`) => `${n0(k)} ${k === 1 ? one : many}`
const listText = xs => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

// ── Period helpers ───────────────────────────────────────────────────────────────────────────────────────────────────
// Revenue per month of a store or country, from the monthly rows (each month at its own rate, as the API converts it).
function monthlyOf(data, pick) {
  const m = new Map()
  for (const x of data.monthly) if (pick(x.store)) m.set(x.mon, (m.get(x.mon) || 0) + x.ex)
  return m
}
const storeCountry = data => Object.fromEntries(data.stores.map(s => [s.store, s.country]))
// This period per month (pro-rated to a 30.4-day month) vs the same months last year, when they are in the 18-month window.
export function vsLastYear(data, pick, curEx) {
  const days = daysBetween(data.start, data.end) + 1
  const months = monthsBetween(data.start.slice(0, 7), data.end.slice(0, 7)).map(m => addMonths(m, -12))
  if (!months.length || months[0] < data.trendStart.slice(0, 7)) return null
  const by = monthlyOf(data, pick)
  const ly = months.reduce((a, m) => a + (by.get(m) || 0), 0) / months.length
  const curMonthly = curEx / days * 30.4375
  return { ly, curMonthly, curEx, pct: ly ? curMonthly / ly * 100 : null, months, monthsText: months.length === 1 ? monLabel(months[0]) : `${monLabel(months[0])} – ${monLabel(months[months.length - 1])}` }
}

// ── Hero ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function heroModel(data) {
  const c = data.totals.cur, p = data.totals.prev
  const base = o => o.orders + o.cxlOrders
  // Amazon rows carry no buyer id, so Customers can only count Shopify buyers.
  const ordersOf = (pf, k) => data.stores.filter(s => s.platform === pf).reduce((a, s) => a + s[k].orders, 0)
  const amz = ordersOf('Amazon', 'cur') + ordersOf('Amazon', 'prev') > 0
  const shop = ordersOf('Shopify', 'cur') + ordersOf('Shopify', 'prev') > 0
  const custs = !shop
    ? { key: 'custs', label: 'Customers', value: '—', delta: null, was: 'Amazon shares no buyer ids', tip: 'Amazon does not share buyer ids, so customers can only be counted for Shopify.' }
    : { key: 'custs', label: 'Customers', value: n0(c.custs), delta: pctChange(c.custs, p.custs), was: `${amz ? 'Shopify only · ' : ''}was ${n0(p.custs)}`, ...(amz && { tip: 'Amazon does not share buyer ids, so this counts Shopify customers only.' }) }
  return {
    ex: c.ex, inv: c.inv, orders: c.orders, prevEx: p.ex, delta: pctChange(c.ex, p.ex), prevLabel: rangeText(data.prevStart, data.prevEnd),
    kpis: [
      { key: 'orders', label: 'Orders', value: n0(c.orders), delta: pctChange(c.orders, p.orders), was: `was ${n0(p.orders)}` },
      { key: 'aov', label: 'AOV', value: fmt(c.aov), delta: pctChange(c.aov, p.aov), was: `was ${fmt(p.aov)}`, tip: 'Revenue without VAT ÷ orders, in ₹.' },
      { key: 'units', label: 'Units', value: n0(c.units), delta: pctChange(c.units, p.units), was: `was ${n0(p.units)}` },
      custs,
      { key: 'cxl', label: 'Cancelled', value: pct1(shareOf(c.cxlOrders, base(c))), chip: plural(c.cxlOrders, 'order'), was: `not in revenue · was ${pct1(shareOf(p.cxlOrders, base(p)))}`, tip: 'Cancelled orders ÷ all orders placed. Cancelled orders are not in revenue.' },
      { key: 'ref', label: 'Refunded', value: fmt(c.refundEx), chip: pct1(shareOf(c.refundEx, c.ex)), was: `by order date · was ${fmt(p.refundEx)}`, tip: 'Refunds without VAT, on the date of the order they belong to.' },
    ],
  }
}

export function insights(data, today) {
  const out = []
  const total = data.totals.cur.ex
  const stores = data.stores.filter(s => s.cur.ex > 0).sort((a, b) => b.cur.ex - a.cur.ex)
  const lead = stores[0]
  if (lead && shareOf(lead.cur.ex, total) >= T.topStoreShare && stores.length > 1) {
    out.push({ tone: 'good', key: 'top', text: `${lead.store} is ${pct1(shareOf(lead.cur.ex, total))} of international sales: ${localMoney(lead.localCur, lead.ccy)} from ${plural(lead.cur.orders, 'order')}` })
  }
  const col = collapses(data)[0]
  if (col) out.push({ tone: 'bad', key: 'collapse', text: `${col.name} has almost stopped: ${fmt(col.curEx)} this period, against ≈${fmt(col.ly)} a month in ${col.monthsText}` })
  const late = (data.unfulfilled || []).map(u => ({ ...u, age: daysBetween(u.oldest, today) })).filter(u => u.age > T.ageAmber).sort((a, b) => b.orders - a.orders)[0]
  if (late) out.push({ tone: 'warn', key: 'unf', text: `${plural(late.orders, `${late.store} order`)} ${late.orders === 1 ? 'is' : 'are'} not fulfilled yet, the oldest from ${dayLabel(late.oldest)} (${plural(late.age, 'day')})` })
  return out
}

// Countries first (a whole market stopping), then single stores; biggest last-year level first.
export function collapses(data) {
  const sc = storeCountry(data)
  const countries = [...new Set(data.stores.map(s => s.country))].map(c => {
    const cur = data.stores.filter(s => s.country === c).reduce((a, s) => a + s.cur.ex, 0)
    return { name: COUNTRY_NAME[c] || c, kind: 'country', ...vsLastYear(data, st => sc[st] === c, cur) }
  })
  const stores = data.stores.map(s => ({ name: s.store, kind: 'store', country: s.country, ...vsLastYear(data, st => st === s.store, s.cur.ex) }))
  const hit = r => r.ly >= T.collapseMinLy && r.pct != null && r.pct < T.collapsePct
  const cs = countries.filter(hit).sort((a, b) => b.ly - a.ly)
  const ss = stores.filter(r => hit(r) && !cs.some(c => c.name === (COUNTRY_NAME[r.country] || r.country))).sort((a, b) => b.ly - a.ly)
  return [...cs, ...ss]
}

// Hero chart rows, like the D2C hero: one row per day (or week / month) of the range, with the previous period matched by
// position (day 1 with day 1 …), as the other channel tabs do. Weeks are 7-day blocks from the start; months are calendar months.
const addDaysIso = (iso, k) => new Date(utc(iso) + k * 86400000).toISOString().slice(0, 10)
export function heroTrend(data, { groupBy = 'daily' } = {}) {
  const sumDay = (rows, d) => rows.filter(x => x.d === d).reduce((a, x) => ({ ex: a.ex + x.ex, orders: a.orders + x.orders, units: a.units + (x.units || 0) }), { ex: 0, orders: 0, units: 0 })
  const nDays = Math.max(0, daysBetween(data.start, data.end) + 1)
  const hasPrev = !!data.prevStart && (data.prevDaily || []).length > 0
  const out = []
  for (let i = 0; i < nDays; i++) {
    const date = addDaysIso(data.start, i)
    const c = sumDay(data.daily || [], date)
    const pd = data.prevStart ? addDaysIso(data.prevStart, i) : null
    const p = hasPrev && pd <= data.prevEnd ? sumDay(data.prevDaily, pd) : null
    const key = groupBy === 'weekly' ? Math.floor(i / 7) : groupBy === 'monthly' ? date.slice(0, 7) : date
    let r = out[out.length - 1]
    if (!r || r.key !== key) { r = { key, date, revenue: 0, orders: 0, units: 0, prevRevenue: null, prevOrders: null, prevUnits: null }; out.push(r) }
    r.revenue += c.ex; r.orders += c.orders; r.units += c.units
    if (p) { r.prevRevenue = (r.prevRevenue || 0) + p.ex; r.prevOrders = (r.prevOrders || 0) + p.orders; r.prevUnits = (r.prevUnits || 0) + p.units }
  }
  return out
}

// Month pace (the D2C hero's box): only for a range from the 1st inside the current month. Last month at this point = its
// first k days, from lastMonthDaily (every day of the month before the range).
export function heroPace(data, today) {
  const rows = heroTrend(data).map(r => ({ date: r.date, revenue: r.revenue }))
  const lm = data.lastMonthDaily || []
  const pm = addMonths(data.start.slice(0, 7), -1)
  const lastDaily = Array.from({ length: daysIn(pm) }, (_, i) => lm.filter(x => x.d === `${pm}-${String(i + 1).padStart(2, '0')}`).reduce((a, x) => a + x.ex, 0))
  const lastTotal = lm.reduce((a, x) => a + x.ex, 0)
  return monthPace({ start: data.start, end: data.end, rows, today, totalRev: data.totals.cur.ex, momRev: null, lastTotal, lastDaily: lm.length ? lastDaily : null })
}

export function countryPanel(data) {
  const total = data.totals.cur.ex
  const m = new Map()
  for (const s of data.stores) {
    const a = m.get(s.country) || { country: s.country, name: COUNTRY_NAME[s.country] || s.country, ex: 0, prevEx: 0, orders: 0, prevOrders: 0 }
    a.ex += s.cur.ex; a.prevEx += s.prev.ex; a.orders += s.cur.orders; a.prevOrders += s.prev.orders
    m.set(s.country, a)
  }
  const rows = [...m.values()].filter(r => r.ex > 0 || r.prevEx > 0).sort((a, b) => b.ex - a.ex)
    .map((r, i) => ({ ...r, share: shareOf(r.ex, total), delta: pctChange(r.ex, r.prevEx), colour: COUNTRY_COLOURS[i] || COUNTRY_COLOURS[3] }))
  const tiny = rows.find(r => r.delta != null && Math.min(r.orders, r.prevOrders) < T.tinyBase)
  const note = tiny ? `${tiny.name} growth is on a tiny base: ${plural(Math.min(tiny.orders, tiny.prevOrders), 'order')} ${tiny.orders <= tiny.prevOrders ? 'this period' : 'last period'}.` : ''
  return { rows, note }
}
const COUNTRY_COLOURS = ['#1f5a3d', '#5e9a78', '#8fb8a0', '#c4dccd']

// ── Monthly chart and its stat tiles ─────────────────────────────────────────────────────────────────────────────────
export function monthlyModel(data, { metric = 'ex', months = 18 } = {}) {
  const all = monthsBetween(data.trendStart.slice(0, 7), data.end.slice(0, 7))
  const shown = all.slice(-months)
  const storesSeen = [...STORE_ORDER, ...new Set(data.monthly.map(x => x.store))].filter((s, i, a) => a.indexOf(s) === i && data.monthly.some(x => x.store === s && x.ex > 0))
  const val = (mon, s) => data.monthly.filter(x => x.mon === mon && x.store === s).reduce((a, x) => a + (metric === 'orders' ? x.orders : x.ex), 0)
  const s0 = data.start.slice(0, 7), e0 = data.end.slice(0, 7)
  const rows = shown.map(mon => {
    const by = Object.fromEntries(storesSeen.map(s => [s, val(mon, s)]))
    const ex = storesSeen.reduce((a, s) => a + data.monthly.filter(x => x.mon === mon && x.store === s).reduce((b, x) => b + x.ex, 0), 0)
    const orders = data.monthly.filter(x => x.mon === mon).reduce((a, x) => a + x.orders, 0)
    return { mon, label: monLabel(mon), by, total: Object.values(by).reduce((a, v) => a + v, 0), ex, orders, inRange: mon >= s0 && mon <= e0, partial: mon === e0 && Number(data.end.slice(8)) < daysIn(mon) }
  })
  const max = Math.max(1, ...rows.map(r => r.total))
  const peak = rows.reduce((a, r) => (r.total > (a?.total || 0) ? r : a), null)
  return { rows, stores: storesSeen, max, peak, live: liveTags(data, all, storesSeen) }
}
// "<store> live": the store's first month with sales after liveGapMonths+ empty months (or its first sale ever), in the window.
export function liveTags(data, months, stores) {
  const tags = {}
  for (const s of stores) {
    const has = months.map(m => data.monthly.some(x => x.mon === m && x.store === s && x.ex > 0))
    const first = data.firstSale?.[s]?.slice(0, 7)
    months.forEach((m, i) => {
      const fresh = first && first === m
      const back = i >= T.liveGapMonths && has.slice(i - T.liveGapMonths, i).every(v => !v)
      const ex = data.monthly.filter(x => x.mon === m && x.store === s).reduce((a, x) => a + x.ex, 0)
      if (has[i] && (fresh || (back && ex >= T.liveMinEx))) (tags[m] ||= []).push(s)
    })
  }
  return tags
}

export function statTiles(data) {
  const tiles = []
  const mm = monthlyModel(data, { metric: 'ex', months: 18 })
  const days = daysBetween(data.start, data.end) + 1
  const curMonthly = data.totals.cur.ex / days * 30.4375
  const peak = mm.peak
  const oneMonth = data.start.slice(0, 7) === data.end.slice(0, 7)
  const label = oneMonth ? monLabel(data.end.slice(0, 7)) : 'This period'
  if (peak && peak.total > 0) {
    if (oneMonth && peak.mon === data.end.slice(0, 7)) tiles.push({ key: 'peak', value: 'Peak', tone: 'good', title: `${label} is the best month`, sub: `of the last 18 · ${fmt(peak.total)}${peak.partial ? ' so far' : ''}` })
    else tiles.push({ key: 'peak', value: `${Math.round(curMonthly / peak.total * 100)}%`, tone: curMonthly < peak.total * 0.5 ? 'bad' : 'nu', title: `${label} vs the ${peak.label} peak`, sub: `≈${fmt(curMonthly)} a month vs ${fmt(peak.total)}` })
  }
  const falls = [...collapses(data), ...fallers(data)].filter((r, i, a) => a.findIndex(x => x.name === r.name) === i).sort((a, b) => (b.ly - b.curMonthly) - (a.ly - a.curMonthly))
  const f = falls[0]
  if (f) tiles.push({ key: 'fall', value: `−${Math.abs(f.pct != null ? Math.round(f.pct - 100) : -100)}%`, tone: 'bad', title: `${f.name} vs ${f.monthsText}`, sub: `≈${fmt(f.curMonthly)} a month vs ${fmt(f.ly)}` })
  const g = fastestGrowing(data, mm)
  if (g) tiles.push({ key: 'grow', value: `×${g.multiple >= 10 ? Math.round(g.multiple) : g.multiple.toFixed(1)}`, tone: 'good', title: `${g.store} since ${g.fromLabel}`, sub: `${fmt(g.from)} in ${g.fromLabel} → ${fmt(g.to)} in ${g.toLabel}${g.partial ? ' so far' : ''}` })
  const st = stuckStores(data, mm)[0]
  if (st) tiles.push({ key: 'stuck', value: `${st.months} mo`, tone: 'warn', title: `${st.store} under ${fmt(T.stuckUnder)} a month`, sub: `since ${st.sinceLabel} · was ${fmt(st.before)} in ${st.beforeLabel}` })
  return tiles
}
function fallers(data) {
  const sc = storeCountry(data)
  const rows = [
    ...[...new Set(data.stores.map(s => s.country))].map(c => ({ name: COUNTRY_NAME[c] || c, ...vsLastYear(data, st => sc[st] === c, data.stores.filter(s => s.country === c).reduce((a, s) => a + s.cur.ex, 0)) })),
    ...data.stores.map(s => ({ name: s.store, ...vsLastYear(data, st => st === s.store, s.cur.ex) })),
  ]
  return rows.filter(r => r.ly > 0 && r.curMonthly < r.ly)
}
export function fastestGrowing(data, mm) {
  const end = data.end.slice(0, 7)
  const cands = mm.stores.map(s => {
    const liveMon = Object.entries(mm.live).filter(([, ss]) => ss.includes(s)).map(([m]) => m).sort().pop()
    const withSales = mm.rows.filter(r => r.by[s] > 0)
    const fromMon = liveMon && liveMon < end ? liveMon : withSales[0]?.mon
    const fromRow = mm.rows.find(r => r.mon === fromMon), toRow = mm.rows.find(r => r.mon === end)
    if (!fromRow || !toRow || fromMon === end) return null
    const from = fromRow.by[s], to = toRow.by[s]
    return from > 0 && to > from ? { store: s, from, to, multiple: to / from, fromLabel: fromRow.label, toLabel: toRow.label, partial: toRow.partial } : null
  }).filter(Boolean)
  return cands.sort((a, b) => b.multiple - a.multiple)[0] || null
}
export function stuckStores(data, mm) {
  const end = data.end.slice(0, 7)
  const out = []
  for (const s of mm.stores) {
    const rows = mm.rows.filter(r => r.mon <= end)
    let i = rows.length - 1
    while (i >= 0 && rows[i].by[s] < T.stuckUnder) i--
    const run = rows.length - 1 - i
    if (i < 0 || run < T.stuckMonths) continue
    out.push({ store: s, months: run, sinceLabel: rows[i + 1].label, before: rows[i].by[s], beforeLabel: rows[i].label })
  }
  return out.sort((a, b) => b.months - a.months || b.before - a.before)
}

// ── Stores table ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function storesTable(data) {
  const total = data.totals.cur.ex
  const rows = data.stores.filter(s => s.cur.ex > 0 || s.prev.ex > 0 || s.cur.cxlOrders).map(s => ({
    store: s.store, ccy: s.ccy, colour: storeColour(s.store), local: localMoney(s.localCur, s.ccy),
    ex: s.cur.ex, inv: s.cur.inv, orders: s.cur.orders, units: s.cur.units, aov: s.cur.aov,
    aovLocal: s.ccy === 'USD' && s.cur.orders ? localMoney(s.localCur / s.cur.orders, s.ccy) : '',
    share: shareOf(s.cur.ex, total), delta: pctChange(s.cur.ex, s.prev.ex), isNew: !s.prev.ex && s.cur.ex > 0, gone: !s.cur.ex && s.prev.ex > 0,
    cxl: s.cur.cxlOrders, refund: s.cur.refundEx,
  }))
  const c = data.totals.cur, p = data.totals.prev
  return { rows, total: { ex: c.ex, inv: c.inv, orders: c.orders, units: c.units, aov: c.aov, delta: pctChange(c.ex, p.ex), cxl: c.cxlOrders, refund: c.refundEx } }
}
export function ratesChip(data) {
  const r = (data.rates || []).find(x => x.mon === data.end.slice(0, 7)) || (data.rates || []).slice(-1)[0]
  if (!r || !r.usd) return ''
  return `${MON[Number(r.mon.slice(5, 7)) - 1]} rates · USD ${r.usd.toFixed(2)} · AED ${r.aed.toFixed(2)} · GBP ${r.gbp.toFixed(2)}`
}

// ── Products ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// "Frido Orthotics Posture Corrector Pro - 3XL/4XL" → family "Frido Orthotics Posture Corrector Pro", variant "3XL/4XL".
export function splitName(name) {
  const i = String(name || '').lastIndexOf(' - ')
  return i > 0 ? { family: name.slice(0, i), variant: name.slice(i + 3) } : { family: name || '', variant: '' }
}
const SIZE_RANK = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5, '2XL': 5, '3XL': 6, '4XL': 7, '5XL': 8 }
// 'L' → 3; a two-size variant such as 'XL/2XL' sits between its sizes (4.5).
export function sizeRank(v) {
  const parts = String(v || '').toUpperCase().replace(/\s+/g, '').split('/')
  const r = parts.map(x => SIZE_RANK[x])
  if (!parts[0] || r.some(x => x == null)) return null
  return r.length === 1 ? r[0] : (r[0] + r[r.length - 1]) / 2
}

export function productsModel(data) {
  const live = data.products.filter(p => p.ex > 0 || p.prevEx > 0)
  const total = live.reduce((a, p) => a + p.ex, 0)
  const variants = live.filter(p => p.ex > 0).map(p => {
    const { family, variant } = splitName(p.name)
    return { key: p.key, family, variant, sku: p.sku, category: p.category, stores: p.stores, units: p.units, orders: p.orders, ex: p.ex, prevEx: p.prevEx,
      share: shareOf(p.ex, total), delta: p.prevEx ? pctChange(p.ex, p.prevEx) : null, isNew: !p.prevEx }
  })
  const fm = new Map()
  for (const p of live) {
    const { family } = splitName(p.name)
    const a = fm.get(family) || { key: family, family, variant: '', category: p.category, stores: new Set(), units: 0, ex: 0, prevEx: 0, variants: 0 }
    a.units += p.units; a.ex += p.ex; a.prevEx += p.prevEx; if (p.ex > 0) a.variants++
    for (const s of String(p.stores || '').split(', ').filter(Boolean)) a.stores.add(s)
    fm.set(family, a)
  }
  const families = [...fm.values()].filter(f => f.ex > 0).map(f => ({ ...f, stores: [...f.stores].join(', '), share: shareOf(f.ex, total), delta: f.prevEx ? pctChange(f.ex, f.prevEx) : null, isNew: !f.prevEx }))
    .sort((a, b) => b.ex - a.ex)
  const top = families[0]
  let sizes = null
  if (top && top.share >= T.familyShare) {
    const vs = variants.filter(v => v.family === top.family)
    if (vs.length >= 2 && vs.every(v => sizeRank(v.variant) != null)) {
      const segs = vs.slice().sort((a, b) => sizeRank(a.variant) - sizeRank(b.variant)).map(v => ({ size: v.variant, ex: v.ex, units: v.units, share: shareOf(v.ex, top.ex) }))
      const large = segs.filter(s => sizeRank(s.size) >= SIZE_RANK.L).reduce((a, s) => a + s.ex, 0)
      const big = segs.slice().sort((a, b) => b.ex - a.ex)[0]
      sizes = {
        family: top.family, ex: top.ex, share: shareOf(top.ex, data.totals.cur.ex || total), segs,
        sentence: `L and larger are ${pct1(shareOf(large, top.ex))} of ${top.family} sales; ${big.size} sells most (${plural(big.units, 'unit')}).`,
      }
    }
  }
  const noSku = data.noSku || []
  const matchedUnits = noSku.filter(x => x.matched).reduce((a, x) => a + x.units, 0)
  const count = rows => ({ grew: rows.filter(r => !r.isNew && r.delta > 0).length, isNew: rows.filter(r => r.isNew).length, fell: rows.filter(r => !r.isNew && r.delta < 0).length })
  return {
    variants: variants.sort((a, b) => b.ex - a.ex), families, sizes, top,
    noSkuNote: matchedUnits > 0 ? `${plural(matchedUnits, 'unit')} had no SKU · matched by name` : '',
    footLeft: top ? `${plural(families.length, 'product')} sold abroad · ${top.family} = ${pct1(top.share)}` : '',
    counts: { variants: count(variants), families: count(families) },
  }
}

// ── Needs attention ──────────────────────────────────────────────────────────────────────────────────────────────────
export function attentionModel(data, today) {
  const ordersOf = Object.fromEntries(data.stores.map(s => [s.store, s.cur.orders]))
  const unf = (data.unfulfilled || []).filter(u => u.orders > 0).map(u => {
    const age = daysBetween(u.oldest, today)
    return { key: `u-${u.store}`, kind: 'unf', store: u.store, orders: u.orders, share: shareOf(u.orders, ordersOf[u.store] || 0), oldest: u.oldest, age, tone: age > T.ageRed ? 'bad' : age > T.ageAmber ? 'warn' : 'nu' }
  }).sort((a, b) => b.orders - a.orders)
  const rows = [...unf]
  const older = (data.olderOpen || []).filter(o => o.orders > 0)
  if (older.length) {
    const k = older.reduce((a, o) => a + o.orders, 0)
    const oldest = older.slice().sort((a, b) => (a.oldest < b.oldest ? -1 : 1))[0]
    rows.push({ key: 'older', kind: 'older', tone: 'nu', title: `${plural(k, 'older open order')} from before ${dayLabel(data.start)}`,
      sub: `${older.map(o => `${o.store} ${o.orders}`).join(' · ')} · oldest ${dayLabel(oldest.oldest)} ${oldest.oldest.slice(0, 4)}` })
  }
  const nosku = data.noSku || []
  if (nosku.length) {
    const lines = nosku.reduce((a, x) => a + x.lines, 0), unmatched = nosku.filter(x => !x.matched)
    rows.push({ key: 'nosku', kind: 'nosku', tone: unmatched.length ? 'warn' : 'nu', title: `${plural(lines, 'order line')} without a SKU`,
      sub: unmatched.length ? `not matched: ${listText(unmatched.map(x => `${x.name} (${plural(x.units, 'unit')})`))}` : `all matched by name: ${listText(nosku.map(x => splitName(x.name).variant || x.name))}` })
  }
  const drafts = data.drafts || []
  if (drafts.length) rows.push({ key: 'drafts', kind: 'drafts', tone: 'nu', title: `${plural(drafts.length, '₹0 draft order')} left out`, sub: `${listText(drafts.map(d => `${d.order}${d.cancelled ? ' (cancelled)' : ''}`))} · ${listText([...new Set(drafts.map(d => d.item))])}` })
  return { rows, allFulfilled: unf.length === 0, list: data.unfulfilledList || [] }
}

// ── Traffic sources ──────────────────────────────────────────────────────────────────────────────────────────────────
export function sourcesModel(data) {
  const rows = (data.sources || []).filter(s => s.ex > 0 || s.orders > 0)
  const total = rows.reduce((a, s) => a + s.ex, 0)
  const out = rows.map(s => ({ ...s, share: shareOf(s.ex, total) }))
  const top = out[0]
  const shopOrders = rows.reduce((a, s) => a + s.orders, 0)
  return { rows: out, insight: top && top.share >= T.sourceShare ? `${top.src} brings ${pct1(top.share)} of Shopify sales (${n0(top.orders)} of ${plural(shopOrders, 'order')}).` : '' }
}

// ── Footer ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export function footerText(data) {
  const stores = data.stores.map(s => `${s.store} (${s.ccy})`)
  return [
    `Stores: ${stores.length ? listText(stores) : 'none in this period'}.`,
    'Converted to ₹ at each month\'s average rate (ECB USD→INR on published days; AED pegged at 3.6725 per USD; GBP = USD × 1.30), so every month in the chart uses its own rate.',
    'Revenue without VAT is the main number (UAE 5%, UK 20%, US none), as in finance\'s International Consolidated Sales file.',
    'Cancelled orders are not in revenue and are counted apart. Refunds are shown without VAT on the date of the order they belong to. ₹0 draft orders are left out.',
  ]
}
