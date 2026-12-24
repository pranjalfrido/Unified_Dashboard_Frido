// Phone / tablet Sales: the headline numbers of the desktop headline card, turned into phone tile metrics.
// One adapter: every value, change (points for rates), label, limit and note comes from the same pure functions the desktop
// ChannelTabV2 / HeadlineCard use (channelView.js, headlineData.js, salesTrendData.js, paceData.js); nothing is re-derived here.
import { useContext, useMemo } from 'react'
import { SalesPrevContext } from './salesPrevContext.js'
import { headlineModel } from './desktop/headlineData.js'
import { CHANNELS, channelTotals, channelView, amazonScope, extrasOf, channelReturn, d2cSubPrevSummary, offlineSubPrevSummary, offlineCredit, offlineBreakdown } from './desktop/channelView.js'
import { fmtN } from '../overview/desktop/money.js'
import { rsTotal as fmt } from '../responsive/phoneMoney.js'
import { pctChange, fmtDateRangeHuman } from '../responsive/format.js'
import { todayIST } from '../overview/desktop/salesTrendData.js'
import { monthPace, paceApplies, prevMonthOf, grossBreakdown, shareChanges } from '../overview/desktop/paceData.js'
import { useLastMonth } from '../overview/desktop/useLastMonth.js'
import { mobilityNotListed, mobilityNotListedPill, MOBILITY_NOT_LISTED_TIP } from '../../api/_d2cNet.js'
import { UNITS_AS_ORDERS_TIP } from '../unitsAsOrders.js'
import { stateRows as ovStateRows } from '../overview/desktop/productsStatesData.js'
import { cityItems } from './desktop/overallV2Data.js'

const rupees = v => `₹${Math.round(v || 0).toLocaleString('en-IN')}`
const count = v => fmtN(Math.round(v || 0))
const daysIn = (s, e) => (s && e ? Math.round((Date.parse(e) - Date.parse(s)) / 86400000) + 1 : 1)
const NAMES = { all: 'All channels' }

// The return tile (desktop: "Expected return %", booked "Return %" for Offline and Vendor Central).
export function returnTile({ ret, hm, name, d, loading }) {
  const m = hm.m
  const v = m.totalReturnPct
  const exp = ret?.label !== 'Return %'
  return {
    label: ret?.label || 'Expected return %', tileLabel: exp ? 'Exp. return' : 'Return %',
    def: ret?.tip, value: v == null ? '—' : `${v.toFixed(1)}%`,
    sub: v == null ? `Not available for ${name}` : hm.returns.limit != null ? `limit ${hm.returns.limit}%` : '',
    delta: v == null ? null : d?.returns ?? null, deltaPts: true, deltaLoading: loading && v != null, lowerIsBetter: true, status: hm.returns.status,
  }
}

const RET_TIP = "Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. Same as the Overview. Change is in points. For returns already recorded, see Return analysis (Return % booked so far)."

// Pure: everything the phone needs for one view (id 'all' = Sales > Overall).
export function buildParity({ id, data, prevState, filters, today = todayIST(), offlineSub = null, amzView = null, d2cSub = null, eboSub = null }) {
  const failed = !!prevState?.failed, loading = !!prevState?.loading
  let view = data, prevCh = prevState?.prev || null, ret = null, cfg = {}, extras = {}, name = NAMES.all
  if (id !== 'all') {
    const c = CHANNELS[id]
    // eboSub (EBO MyFrido / Mobility): data and the previous period are already filtered server-side; only the name and pace change
    name = d2cSub || eboSub ? `${c.name} · ${d2cSub || eboSub}` : id === 'amazon' && (amzView === 'sc' || amzView === 'vc') ? `Amazon ${amzView === 'vc' ? 'Vendor' : 'Seller'} Central` : c.name
    const offSub = id === 'offline' && offlineSub && offlineSub !== 'all' ? offlineSub : null
    const base = channelView(data, id, { sub: offlineSub, d2cSub })
    view = id === 'amazon' ? amazonScope(base, data, amzView) : base
    const prevAll = prevState?.prev?.ch?.[id] || null
    const scoped = id === 'amazon' && (amzView === 'sc' || amzView === 'vc')
    const ownPrev = scoped ? prevAll?.scopes?.[amzView] || null : null
    const subPrev = d2cSub ? d2cSubPrevSummary(prevAll, d2cSub, data.shopify) : offSub ? offlineSubPrevSummary(prevAll?.off, offSub) : null
    prevCh = d2cSub || offSub ? subPrev : scoped ? ownPrev || prevAll : prevAll
    const r0 = channelReturn(data, id, { sub: offlineSub, d2cSub, amzView })
    const resolved = id !== 'offline', vc = id === 'amazon' && amzView === 'vc'
    ret = { ...r0, label: resolved && !vc ? 'Expected return %' : 'Return %',
      tip: vc ? 'Vendor Central returns are not taken into account, so it has no Return %.' : resolved
        ? `Cancellations + RTO + customer returns as % of gross${d2cSub ? ` for ${d2cSub}` : scoped ? ` for ${amzView === 'sc' ? 'Seller Central' : 'Vendor Central'}` : ''}. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post (so it is an expected figure until the data matures). For ${c.name}, same value as its row of the Channels table on the Overview. Change is in points${d2cSub ? ' and is not shown on a sub-tab: the previous period has no return split by sub-channel' : ''}.`
        : `Credit notes (incl. GST) as % of gross for ${offSub ? 'this sub-channel' : 'Offline'}; Offline has no cancellations or RTO, credit notes are its returns. Same value as the Offline row of the Channels table on the Overview. Change is in points.` }
    extras = { ...extrasOf(data, id), ...(id === 'offline' ? { credit: offlineCredit(data, offlineSub) } : {}) }
    const o = data[c.obj] || {}
    cfg = { cmpNote: scoped && prevAll && !ownPrev, scope: scoped ? amzView : '', noPace: !!(d2cSub || offSub || eboSub), estDays: c.estimate ? Number(o.estimatedDays) || 0 : 0, chKey: c.dailyKeys.join(','), c }
  }
  const pv = id === 'all' ? prevState?.prev : prevCh
  const hm = headlineModel({ data: view, prev: pv, failed, filters, today, ret })
  const { m, deltas: d } = hm
  const neutral = !!(cfg.estDays || cfg.cmpNote)
  const nd = Math.max(1, daysIn(filters?.start, filters?.end))
  const t = (label, tileLabel, def, value, delta, o = {}) => ({ label, tileLabel, def, value, delta, deltaLoading: loading && delta == null && !failed, ...o })
  const prevName = prevState?.pr ? fmtDateRangeHuman(prevState.pr.start, prevState.pr.end, { withYear: false }) : 'previous period'
  const metrics = {
    gross: t(id === 'all' ? 'Gross revenue' : `${name} · gross revenue`, 'Gross rev', id === 'all' ? 'Gross revenue including GST, all channels. Equals the Gross tile on the Overview for the same dates.' : `Gross revenue including GST of ${name}. Equals the ${name} row of the Channels table on the Overview for the same dates.`,
      fmt(m.totalRev), d?.gross, { sub: `${count(m.totalQty)} units${hm.prevGross > 0 ? ` · ${fmt(hm.prevGross)} in ${prevName}` : ''}`, deltaNeutral: neutral }),
    net: t('Net revenue', 'Net rev', id === 'all' ? 'Net revenue: ex GST, after cancellations, RTO, returns and CIR.' : `Net revenue of ${name}: ex GST, after cancellations, RTO, returns and CIR.`,
      fmt(m.netRevenueCalc), d?.net, { sub: hm.prevOf.net != null ? `was ${fmt(hm.prevOf.net)}` : '', deltaNeutral: neutral }),
    orders: t('Orders', 'Orders', !cfg.c || ['amazon', 'blinkit', 'zepto', 'instamart'].includes(id) ? UNITS_AS_ORDERS_TIP : `Orders of ${name} in the period.`,
      count(m.nOrders), d?.orders, { sub: hm.prevOf.orders ? `was ${count(hm.prevOf.orders)}` : '', deltaNeutral: neutral }),
    aov: t('AOV', 'AOV', id === 'all' ? `Average order value, all channels: gross revenue ÷ orders.${data.scopedAOV > 0 ? ` For D2C, Amazon Seller Central, Myntra, Flipkart, Firstcry and CRED only it is ${rupees(data.scopedAOV)}.` : ''}` : `Average order value of ${name}: gross revenue ÷ orders.`,
      rupees(m.blendedAOV), d?.aov, { sub: hm.prevOf.aov != null ? `was ${rupees(hm.prevOf.aov)}` : '', deltaNeutral: neutral }),
    asp: t('ASP', 'ASP', id === 'all' ? `Average selling price, all channels: gross revenue ÷ units.${data.scopedASP > 0 ? ` For the six channels named under AOV it is ${rupees(data.scopedASP)}.` : ''}` : `Average selling price of ${name}: gross revenue ÷ units.`,
      rupees(m.blendedASP), d?.asp, { sub: hm.prevOf.asp != null ? `was ${rupees(hm.prevOf.asp)}` : '', deltaNeutral: neutral }),
    // Avg net/day: net ÷ days, compared with the previous NET (never the previous gross)
    dailyNet: t('Daily avg net revenue', 'Avg net/day', `Net revenue ÷ ${nd} days. Change is the change in net revenue vs the previous period.`, fmt(m.netRevenueCalc / nd), d?.net, { deltaNeutral: neutral }),
    units: t('Units', 'Units', id === 'all' ? 'Units sold, all channels, in the period.' : `Units sold by ${name} in the period.`, count(m.totalQty), d?.units, { sub: hm.prevOf.units != null ? `was ${count(hm.prevOf.units)}` : '', deltaNeutral: neutral }),
    returnPct: { ...returnTile({ ret: ret || { label: 'Expected return %', tip: RET_TIP }, hm, name, d, loading: loading && !failed }), ...(id === 'all' ? { def: RET_TIP } : {}) },
  }
  if (id === 'amazon' && extras.aovSC) metrics.aov = t('AOV (SC)', 'AOV (SC)', 'Seller Central gross revenue ÷ Seller Central orders. Vendor Central has no order count.', rupees(extras.aovSC.value), extras.aovSC.prev > 0 ? pctChange(extras.aovSC.value, extras.aovSC.prev) : null, { sub: extras.aovSC.prev != null ? `was ${rupees(extras.aovSC.prev)}` : '' })
  if (extras.scGross) metrics.grossSc = t('Gross revenue · Seller Central', 'SC gross', 'Seller Central gross revenue incl. GST.', fmt(extras.scGross.value), extras.scGross.prev > 0 ? pctChange(extras.scGross.value, extras.scGross.prev) : null, { sub: extras.scGross.prev != null ? `was ${fmt(extras.scGross.prev)}` : '' })
  if (extras.vcGross) metrics.grossVc = t('Gross revenue · Vendor Central', 'VC gross', 'Vendor Central gross revenue incl. GST (ordered revenue).', fmt(extras.vcGross.value), extras.vcGross.prev > 0 ? pctChange(extras.vcGross.value, extras.vcGross.prev) : null, { sub: extras.vcGross.prev != null ? `was ${fmt(extras.vcGross.prev)}` : '' })
  if (extras.delivered) metrics.delivered = t('Delivered %', 'Delivered %', 'Share of gross revenue Flipkart reports as delivered. Change is in points.', extras.delivered.value == null ? '—' : `${extras.delivered.value.toFixed(1)}%`, extras.delivered.value != null && extras.delivered.prev != null ? extras.delivered.value - extras.delivered.prev : null, { deltaPts: true })
  if (extras.active) metrics.activeProducts = t('Active products', 'Active products', "Products (SKUs) with at least one sale in the period, from Myntra's report.", count(extras.active.value), extras.active.prev != null ? pctChange(extras.active.value, extras.active.prev) : null)
  if (id === 'offline') {
    const upoNow = m.nOrders > 0 ? m.totalQty / m.nOrders : null, upoPrev = prevCh && prevCh.nOrders > 0 ? prevCh.totalQty / prevCh.nOrders : null
    metrics.upo = t('Units / order', 'Units / order', 'Units ÷ orders.', upoNow == null ? '—' : upoNow.toFixed(2), upoNow != null && upoPrev != null ? pctChange(upoNow, upoPrev) : null, { sub: upoPrev != null ? `was ${upoPrev.toFixed(2)}` : '' })
    const cr = extras.credit
    metrics.credit = t('Credit notes (ex GST)', 'Credit notes', 'Credit notes issued in the period, ex GST, deducted from Offline net revenue. Credit notes are booked on the credit-note date, not the invoice date. The line under it is credit notes (incl. GST) as a % of gross; the change is vs the previous period (lower is better).',
      fmt(cr.value), cr.prev != null && cr.prev > 0 ? pctChange(cr.value, cr.prev) : null, { lowerIsBetter: true, sub: cr.pctOfGross != null ? `${cr.pctOfGross.toFixed(1)}% of gross` : '' })
  }
  const partialNote = hm.partial ? `Today is partial: ▲/▼ compare ${hm.k} complete day${hm.k === 1 ? '' : 's'} with the first ${hm.k} of ${prevName}, and today is left out of the pace.` : null
  let geo = null
  if (id !== 'all' && !(id === 'amazon' && amzView === 'vc')) geo = phoneGeo(view, { d2cSubNoGeo: !!(d2cSub && !view.geoBySub), data, id })
  const nl = d2cSub === 'Mobility' ? mobilityNotListed(data.shopify) : null
  const mobNote = nl?.count > 0 ? `${mobilityNotListedPill(nl.count)}. ${MOBILITY_NOT_LISTED_TIP}.` : null
  return { id, view, hm, ret, cfg, extras, metrics, partialNote, mobNote, name, noPrev: !!view?.noPrev, prevName, loading, failed, geo }
}

// Location rows (states, cities) on GROSS revenue, the rows the desktop "Where the sales came from" card and its full table read
// (productsStatesData.stateRows, overallV2Data.cityItems). noLoc = share of gross with no location (item 14c note).
export function phoneGeo(view, { d2cSubNoGeo = false, data = null, id = null } = {}) {
  const v = d2cSubNoGeo ? { ...view, totalRev: channelTotals(data, id).rev } : view
  const st = ovStateRows({ stateMap: v.stateMap || {}, statePrevMap: v.statePrevMap || {}, totalRev: v.totalRev })
  const states = st.rows.map(r => ({ name: r.name, rev: r.value, orders: r.orders, sharePct: r.share, mom: r.delta }))
  const cs = cityItems(v)
  const ctot = cs.reduce((a, c) => a + c.rev, 0)
  const cities = cs.map(c => ({ name: c.name, state: c.state, rev: c.rev, orders: c.orders, sharePct: ctot > 0 ? c.rev / ctot * 100 : 0, mom: c.delta }))
  const noLoc = st.unattributedShare
  const parts = []
  if (d2cSubNoGeo) parts.push('All of D2C: the location data is not split by sub-channel yet')
  if (noLoc > 0.05) parts.push(`${noLoc.toFixed(1)}% of gross has no location ${v.noLocNote ?? '(offline, B2B, international)'}`)
  return { states, cities, note: parts.length ? parts.join(' · ') : null }
}

// Month pace box (not on sub-tabs, only for a range that starts on the 1st and sits in the current month).
export function buildPace({ par, filters, today, last }) {
  const applies = paceApplies(filters?.start, filters?.end, today) && !par.cfg.noPace
  if (!applies) return null
  const view = par.view, hm = par.hm
  return monthPace({ start: filters.start, end: filters.end, rows: hm.rows, today, totalRev: hm.m.totalRev, momRev: view?.momRev, lastTotal: last?.total, lastDaily: last?.daily })
}

// Hook: the parity bundle of the active view, or null when disabled (desktop) or the data is not complete yet.
export function useSalesParity({ enabled, id, data, filters, offlineSub = null, amzView = null, d2cSub = null, eboSub = null }) {
  const prevState = useContext(SalesPrevContext)
  const today = todayIST()
  const par = useMemo(() => {
    if (!enabled || !data || !filters?.start) return null
    try { return buildParity({ id, data, prevState, filters, today, offlineSub, amzView, d2cSub, eboSub }) } catch { return null }
  }, [enabled, id, data, prevState, filters?.start, filters?.end, today, offlineSub, amzView, d2cSub, eboSub]) // eslint-disable-line react-hooks/exhaustive-deps
  const applies = !!par && paceApplies(filters.start, filters.end, today) && !par.cfg.noPace
  const pm = applies ? prevMonthOf(filters.start) : null
  const last = useLastMonth(applies, pm?.start, pm?.end, par?.cfg.chKey || '', par?.cfg.scope || '')
  const pace = useMemo(() => (par && applies ? buildPace({ par, filters, today, last }) : null), [par, applies, last, filters?.start, filters?.end, today]) // eslint-disable-line react-hooks/exhaustive-deps
  return par ? { ...par, pace, paceAll: !!(par.cfg.scope && last?.all), loadingLast: applies && !last } : null
}

// Replace the tab's own headline tiles with the desktop ones (keys the tab keeps, e.g. rto % / cir %, stay as they were).
// Avg net/day tile: net revenue ÷ days, change = change in net revenue. ONE function for Sales and Overview (live feedback 1, item 1).
export function dailyNetTile({ netRev, start, end, delta, neutral = false, loading = false }) {
  const nd = Math.max(1, daysIn(start, end))
  return { label: 'Daily avg net revenue', tileLabel: 'Avg net/day', def: `Net revenue ÷ ${nd} days. Change is the change in net revenue vs the previous period.`, value: fmt(netRev / nd), delta, deltaNeutral: neutral, deltaLoading: loading && delta == null }
}

export function applyParity(base, par, keys = null) {
  if (!par) return base
  const out = { ...base }
  for (const [k, v] of Object.entries(par.metrics)) {
    if (keys && !keys.includes(k)) continue
    out[k] = { ...(base[k] || {}), ...v, point: base[k]?.point, prevPoint: base[k]?.prevPoint, fmtPoint: base[k]?.fmtPoint }
    if (k === 'gross' && base[k]?.compare) out[k].compare = [{ label: 'vs prev', delta: v.delta }, ...base[k].compare]
  }
  return out
}

// Gross-flow card data: Overview / Sales Overall (all parts) and Offline (net / credit notes / GST).
export function flowCard({ id, data, sub, prevParts }) {
  if (id === 'offline') {
    const b = offlineBreakdown(data, sub)
    return { gross: b.gross, parts: b.parts.map(p => ({ ...p, change: p.prevPct != null ? p.pct - p.prevPct : null })), offline: true }
  }
  const b = grossBreakdown(data)
  const ch = shareChanges(b.parts, prevParts)
  return { gross: b.gross, parts: b.parts.map(p => ({ ...p, change: ch?.[p.key] ?? null })), negativeBalance: b.negativeBalance }
}
