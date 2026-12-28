// Sales > International: client side of POST /api/bq { phase: 'intl_sales' } (api/_intlSales.js).
// Pure helpers for the desktop and phone views, plus the data hook. All money is ₹, already converted by the API.
import { useCallback, useEffect, useRef, useState } from 'react'
import { authFetch } from '../../authFetch.js'
import { SERIES } from '../../shell/seriesPalette.js'

const API = import.meta.env?.VITE_API_URL || ''

// Stores in a fixed order so each keeps its colour whatever the date range holds.
export const STORE_ORDER = ['Shopify US', 'Shopify UAE', 'Amazon UAE', 'Shopify UK', 'Amazon UK']
const STORE_COLOURS = { 'Shopify US': SERIES[0], 'Shopify UAE': SERIES[2], 'Amazon UAE': SERIES[5], 'Shopify UK': SERIES[3], 'Amazon UK': SERIES[6] }
export const storeColour = s => STORE_COLOURS[s] || SERIES[7]
export const COUNTRY_NAME = { US: 'United States', UAE: 'UAE', UK: 'United Kingdom' }
const CCY_SIGN = { USD: '$', AED: 'AED ', GBP: '£' }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const pctChange = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null)
export const shareOf = (part, whole) => (whole ? (part / whole) * 100 : 0)
export const monLabel = mon => `${MON[Number(mon.slice(5, 7)) - 1]} ${mon.slice(2, 4)}`
const dayLabel = iso => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`
export const rangeLabel = (s, e) => (s === e ? dayLabel(s) : `${dayLabel(s)} – ${dayLabel(e)}`)

// Local-currency amount: "$14.6 K", "AED 1,259", "£910".
export function localMoney(v, ccy) {
  const sign = CCY_SIGN[ccy] ?? `${ccy} `
  const a = Math.abs(v || 0)
  const body = a >= 100000 ? `${(a / 1000).toFixed(0)} K` : a >= 10000 ? `${(a / 1000).toFixed(1)} K` : Math.round(a).toLocaleString('en-IN')
  return `${v < 0 ? '−' : ''}${sign}${body}`
}

// Headline: totals for the range and the one before it, with % changes.
export function headline(data) {
  const c = data.totals.cur, p = data.totals.prev
  const cancelBase = c.orders + c.cxlOrders
  return {
    ex: c.ex, inv: c.inv, vat: c.inv - c.ex, orders: c.orders, units: c.units, aov: c.aov, custs: c.custs,
    refundEx: c.refundEx, refundPct: shareOf(c.refundEx, c.ex), cancelPct: shareOf(c.cxlOrders, cancelBase), cxlOrders: c.cxlOrders,
    prev: p,
    delta: { ex: pctChange(c.ex, p.ex), orders: pctChange(c.orders, p.orders), aov: pctChange(c.aov, p.aov), units: pctChange(c.units, p.units), custs: pctChange(c.custs, p.custs) },
  }
}

// Countries: share of revenue (without VAT) in the range.
export function countrySplit(data) {
  const m = new Map()
  for (const s of data.stores) m.set(s.country, (m.get(s.country) || 0) + s.cur.ex)
  const total = data.totals.cur.ex
  return [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([country, ex]) => ({ country, name: COUNTRY_NAME[country] || country, ex, share: shareOf(ex, total) }))
}

// Stores table rows: the range vs the one before, share of the range.
export function storeRows(data) {
  const total = data.totals.cur.ex
  return data.stores.map(s => ({
    ...s, share: shareOf(s.cur.ex, total), delta: pctChange(s.cur.ex, s.prev.ex), isNew: !s.prev.ex && s.cur.ex > 0, gone: !s.cur.ex && s.prev.ex > 0,
    aovLocal: s.cur.orders ? s.localCur / s.cur.orders : 0, colour: storeColour(s.store),
  }))
}

// Monthly trend: every month from trendStart to the end month, stacked by store, with the range's months marked.
export function monthlySeries(data) {
  const months = []
  const d = new Date(`${data.trendStart.slice(0, 7)}-01T00:00:00Z`)
  const last = data.end.slice(0, 7)
  while (d.toISOString().slice(0, 7) <= last) { months.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1) }
  const stores = STORE_ORDER.filter(s => data.monthly.some(x => x.store === s && x.ex > 0))
  const extra = [...new Set(data.monthly.filter(x => x.ex > 0 && !STORE_ORDER.includes(x.store)).map(x => x.store))]
  const all = [...stores, ...extra]
  const s0 = data.start.slice(0, 7), e0 = data.end.slice(0, 7)
  const rows = months.map(mon => {
    const by = Object.fromEntries(all.map(s => [s, 0]))
    let orders = 0
    for (const x of data.monthly) if (x.mon === mon) { by[x.store] = (by[x.store] || 0) + x.ex; orders += x.orders }
    return { mon, label: monLabel(mon), by, total: Object.values(by).reduce((a, v) => a + v, 0), orders, inRange: mon >= s0 && mon <= e0, partial: mon === e0 && data.end.slice(8) < daysIn(mon) }
  })
  const max = Math.max(1, ...rows.map(r => r.total))
  const peak = rows.reduce((a, r) => (r.total > (a?.total || 0) ? r : a), null)
  return { rows, stores: all, max, peak }
}
const daysIn = mon => String(new Date(Date.UTC(Number(mon.slice(0, 4)), Number(mon.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')

// Products: share of the range, change vs the one before.
export function productRows(data) {
  const total = data.products.reduce((a, p) => a + p.ex, 0)
  return data.products.filter(p => p.ex > 0).map(p => ({ ...p, share: shareOf(p.ex, total), delta: p.prevEx ? pctChange(p.ex, p.prevEx) : null, isNew: !p.prevEx }))
}

// One or two plain sentences on what moved, for the top of the page.
export function summaryLines(data) {
  const h = headline(data)
  const rows = storeRows(data).filter(s => s.cur.ex > 0 || s.prev.ex > 0)
  const out = []
  if (!h.ex && !h.prev.ex) return ['No international orders in this period or the one before.']
  const lead = rows[0]
  if (lead && lead.cur.ex > 0) out.push(`${lead.store} is ${lead.share.toFixed(0)}% of international sales (${localMoney(lead.localCur, lead.ccy)} from ${lead.cur.orders.toLocaleString('en-IN')} orders).`)
  const newOnes = rows.filter(s => s.isNew).map(s => s.store)
  const gone = rows.filter(s => s.gone).map(s => s.store)
  const down = rows.filter(s => !s.isNew && !s.gone && s.delta != null && s.delta <= -50).map(s => `${s.store} ${s.delta.toFixed(0)}%`)
  const bits = []
  if (newOnes.length) bits.push(`new this period: ${newOnes.join(', ')}`)
  if (down.length) bits.push(`down sharply: ${down.join(', ')}`)
  if (gone.length) bits.push(`no sales now: ${gone.join(', ')}`)
  if (bits.length) out.push(`${bits.join('; ')}.`.replace(/^./, c => c.toUpperCase()))
  return out
}

// Data hook: one request per date range (and store tab: platform '' | 'Shopify' | 'Amazon', desktop only), kept in memory so
// switching back is instant. The phone view calls it without a platform, so its request is unchanged.
const memo = new Map()
const inflight = new Map()
const intlKey = (start, end, platform) => `${start}|${end}|${platform || ''}`
async function fetchIntl(start, end, platform, nocache) {
  const res = await authFetch(`${API}/api/bq`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phase: 'intl_sales', start, end, ...(platform ? { platform } : {}), ...(nocache ? { nocache: true } : {}) }) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
  return body
}
function remember(key, body) { memo.set(key, body); if (memo.size > 30) memo.delete(memo.keys().next().value) }
// Background fetch of another tab, so switching to it shows at once. Errors are ignored (the tab loads normally on click).
export function prefetchIntl(start, end, platform) {
  const key = intlKey(start, end, platform)
  if (!start || !end || memo.has(key) || inflight.has(key)) return
  const p = fetchIntl(start, end, platform).then(b => remember(key, b)).catch(() => {}).finally(() => inflight.delete(key))
  inflight.set(key, p)
}
export function useIntlSales(start, end, platform = '') {
  const key = intlKey(start, end, platform)
  const [state, setState] = useState(() => (memo.has(key) ? { loading: false, error: null, data: memo.get(key), key } : { loading: true, error: null, data: null, key }))
  const seq = useRef(0)
  const load = useCallback(async (nocache = false) => {
    const my = ++seq.current
    if (!nocache && memo.has(key)) { setState({ loading: false, error: null, data: memo.get(key), key }); return }
    setState(s => ({ ...s, loading: true, error: null }))
    try {
      const body = !nocache && inflight.has(key) ? (await inflight.get(key), memo.get(key) || await fetchIntl(start, end, platform)) : await fetchIntl(start, end, platform, nocache)
      if (my !== seq.current) return
      remember(key, body)
      setState({ loading: false, error: null, data: body, key })
    } catch (e) {
      if (my === seq.current) setState(s => ({ ...s, loading: false, error: String(e.message || e) }))
    }
  }, [key, start, end, platform])
  useEffect(() => { if (start && end) load() }, [load, start, end])
  return { ...state, reload: () => load(true) }
}

export const RULES_TEXT = 'Orders from the Shopify US, UAE and UK stores and Amazon UAE / UK, in each country\'s own currency, converted to ₹ at the month\'s average rate (ECB USD→INR, published days; AED pegged at 3.6725 per USD; GBP = USD × 1.30). Revenue without VAT is the main number (UAE VAT 5%, UK 20%, US none), as in finance\'s monthly International Consolidated Sales file. Cancelled orders are counted apart; refunds sit on the order\'s own date. International is not part of the D2C total.'
