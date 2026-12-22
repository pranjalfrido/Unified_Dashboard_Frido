// Phone / tablet Ads parity with the desktop Ads page (docs/responsive/MOBILE_PARITY.md M22, M23, N7). Pure helpers that call the desktop
// source-of-truth functions (ads/desktop/adsV2Data.js: channelOrders, channelTableRows, breakevenOf, beStatus); nothing here is a new figure.
import { AD_CHANNELS, PNL_ID, channelOrders, channelTableRows, breakevenOf, beStatus, BE_COLOR, pctChange } from './desktop/adsV2Data.js'

export { breakevenOf, beStatus, BE_COLOR, pctChange }

// Orders, cost per order and their previous-period values, as AdsDesktopV2: the Sales order count per channel (channelOrders), Overall = the
// ad channels only (the Channels table total). Not available by category (`filtered`) or before the live sales payload (`ordersReady`).
export function adsOrders({ tab, data, totals, prevTotals, netRev, prevNetRev, credSpend, channelBE = {}, ordersReady, filtered, heroSpend, prevSpend }) {
  if (filtered || !ordersReady) return { cur: null, prev: null, cpo: null, prevCpo: null }
  let ord
  if (!tab) { const t = channelTableRows({ totals, prevTotals, netRev, prevNetRev, credSpend, data, be: channelBE, ordersReady }); ord = { cur: t.total.orders ?? null, prev: t.total.prevOrders ?? null } }
  else ord = channelOrders(data, tab)
  const cpo = ord.cur > 0 ? heroSpend / ord.cur : null
  const prevCpo = ord.prev > 0 && prevSpend > 0 ? prevSpend / ord.prev : null
  return { ...ord, cpo, prevCpo }
}

// Breakeven ROAS of a channel tab = gross ex GST of its CM1-covered products ÷ their CM1 (sum of the per-product margins).
export function tabBreakeven(margins) {
  const v = Object.values(margins || {})
  if (!v.length) return null
  return breakevenOf(v.reduce((t, x) => t + (x.cm1 || 0), 0), v.reduce((t, x) => t + (x.excRev || 0), 0))
}

// Per-channel breakeven from the hidden Overall P&L pass ({ channels: { shopify: { cm1, cm1ExcRev }, ... } }).
export function channelBreakevens(beHit) {
  const out = {}
  AD_CHANNELS.forEach(c => { const x = beHit?.channels?.[PNL_ID[c.id]]; out[c.id] = x ? breakevenOf(x.cm1, x.cm1ExcRev) : null })
  return out
}

// Overall product breakeven table (spending-at-a-loss rule): { subCategory: breakeven ROAS }, Infinity when CM1 <= 0.
export function overallBeByProd(beHit) {
  return beHit ? Object.fromEntries(Object.entries(beHit.margins || {}).map(([sc, v]) => [sc, v.cm1 > 0 ? v.excRev / v.cm1 : Infinity])) : null
}

// "BE 3.92x · 33% above breakeven" for a ROAS / breakeven pair, with the desktop colour (green 15%+, amber 0-15%, red below).
export function beLine(roas, be) {
  if (be == null || be === Infinity || !(roas > 0)) return null
  const st = beStatus(roas, be)
  return { text: `BE ${be.toFixed(2)}x · ${st.label}`, color: BE_COLOR[st.kind], kind: st.kind }
}

// CRED tab (desktop `cred` block of the Ads page): monthly manual spend, orders, units, AOV, category / product rows with the spend
// allocated by each row's share of CRED revenue.
export function credView(cred = {}) {
  const bc = cred.byCategory || [], bp = cred.byProduct || [], t = cred.totals || {}
  const rev = t.rev || bp.reduce((x, r) => x + (r.rev || 0), 0), orders = t.orders || bc.reduce((x, r) => x + (r.orders || 0), 0), units = t.units || bp.reduce((x, r) => x + (r.units || 0), 0)
  const spend = cred.additionalSpend ?? null, totalRevCat = bc.reduce((x, r) => x + (r.excRev || 0), 0)
  const alloc = r => (spend > 0 && totalRevCat > 0 ? spend * (r.excRev || 0) / totalRevCat : 0)
  return { spend, orders, units, aov: orders > 0 ? rev / orders : null, cats: bc.map(r => ({ name: r.category, spend: alloc(r), rev: r.excRev || 0 })), prods: bp.map(r => ({ cat: r.category, name: r.subCategory, spend: alloc(r), rev: r.excRev || 0 })) }
}
