// Pure data for the desktop Sales channel tabs. Every channel tab uses the Overall template, so this file turns the
// /api/bq payload (plus the previous-period summary the page already fetches) into the same shape the Overall
// components read — one "view" per channel. No new queries; every number comes from a field the old tab already reads.
import { channelReturnPcts } from '../../overview/desktop/overviewDesktopData.js'
import { channelReturnStatus, returnPctByChannel } from '../../config/metricTargets.js'
import { titleCase } from './overallV2Data.js'
import { offlineNet } from '../../offlineNet.js'
import { resolvedAggWhere } from '../../../api/_resolvedAgg.js'
import { d2cSubNet } from '../../../api/_d2cNet.js'
import { vcGrossOf } from '../vcGross.js'
import { MIRROR_MARKETS } from '../../config/mirrorMarkets.js'

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

// id = the tab id used by SalesPage. key = chMap / dailyArr key. skuCh = `skuRows.channel` values. obj = per-channel object in the payload.
export const CHANNELS = {
  shopify: { id: 'shopify', name: 'D2C', key: 'Shopify', dailyKeys: ['Shopify'], skuCh: ['Shopify'], obj: 'shopify', catDaily: 'shopify', rich: true, entity: 'Sub-channels', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  ebo: { id: 'ebo', name: 'EBO', key: 'EBO', dailyKeys: ['EBO'], skuCh: ['Retail'], obj: 'ebo', catDaily: 'ebo', rich: true, entity: 'Stores', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  amazon: { id: 'amazon', name: 'Amazon', key: 'Amazon', dailyKeys: ['Amazon'], skuCh: ['Amazon'], obj: 'amzSC', catDaily: 'amazon', entity: 'Accounts', kpis: ['net', 'scGross', 'vcGross', 'orders', 'aov', 'returns'] },
  flipkart: { id: 'flipkart', name: 'Flipkart', key: 'Flipkart', dailyKeys: ['Flipkart'], skuCh: ['Flipkart'], obj: 'flipkart', catDaily: 'flipkart', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'delivered', 'returns'], estimate: true },
  myntra: { id: 'myntra', name: 'Myntra', key: 'Myntra', dailyKeys: ['Myntra'], skuCh: ['Myntra'], obj: 'myntra', catDaily: 'myntra', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'active', 'returns'], estimate: true },
  blinkit: { id: 'blinkit', name: 'Blinkit', key: 'Blinkit', dailyKeys: ['Blinkit'], skuCh: ['Blinkit'], obj: 'blinkit', catDaily: 'blinkit', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  instamart: { id: 'instamart', name: 'Instamart', key: 'Instamart', dailyKeys: ['Instamart'], skuCh: ['Instamart'], obj: 'instamart', catDaily: 'instamart', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  zepto: { id: 'zepto', name: 'Zepto', key: 'Zepto', dailyKeys: ['Zepto'], skuCh: ['Zepto'], obj: 'zepto', catDaily: 'zepto', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  cred: { id: 'cred', name: 'CRED', key: 'CRED', dailyKeys: ['CRED'], skuCh: ['CRED'], obj: 'cred', catDaily: 'cred', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  firstcry: { id: 'firstcry', name: 'Firstcry', key: 'Firstcry', dailyKeys: ['Firstcry'], skuCh: ['Firstcry'], obj: 'firstcry', catDaily: 'firstcry', entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] },
  // Nykaa, Scapia: reported exactly like Firstcry (src/config/mirrorMarkets.js).
  ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.id, { id: m.id, name: m.name, key: m.channel, dailyKeys: [m.channel], skuCh: [m.channel], obj: m.id, catDaily: m.id, entity: 'Categories', kpis: ['net', 'orders', 'aov', 'asp', 'returns'] }])),
  offline: { id: 'offline', name: 'Offline', key: 'offline_sales', dailyKeys: ['offline_sales'], skuCh: ['offline_sales'], obj: 'offline', catDaily: 'offline', entity: 'Sub-channels', kpis: ['net', 'orders', 'aov', 'asp', 'upo', 'credit', 'returns'], noDaily: true },
  international: { id: 'international', name: 'International', key: 'International', dailyKeys: ['International'], skuCh: ['International'], obj: 'international', entity: 'Categories', kpis: [], pending: true },
}
export const CHANNEL_IDS = Object.keys(CHANNELS)
export const isChannelTab = id => !!CHANNELS[id]

// Return % → the channel's own return limit (red threshold), or null when the channel has none.
export const returnLimit = id => returnPctByChannel[CHANNELS[id]?.key]?.red ?? null

// ── Offline sub-channel groups (same prefix rules the old Offline tab uses) ──
const isB2B = sc => sc === 'Shopify B2B' || (sc || '').startsWith('Offline_B2B')
const isStockist = sc => (sc || '').startsWith('Stockist')
export const offlineSubMatch = sub => r => {
  const sc = r.subChannel
  if (!sub || sub === 'all') return true
  if (sub === 'b2b') return isB2B(sc)
  if (sub === 'Stockist') return isStockist(sc)
  if (sub === 'misc') return !isB2B(sc) && !isStockist(sc)
  return sc === sub
}

// ── Category / sub-category / SKU rows for one channel (from the per-SKU × channel rows) ──
export function skuAgg(skuRows = [], skuCh = []) {
  const set = new Set(skuCh)
  const rows = skuRows.filter(r => set.has(r.channel))
  const catMap = {}, subCatMap = {}
  for (const r of rows) {
    const c = r.category || 'Others', s = r.subCategory || 'Others'
    for (const [m, k] of [[catMap, c], [subCatMap, `${c}::${s}`]]) {
      const e = m[k] || (m[k] = { rev: 0, excRev: 0, units: 0, orders: 0, cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0 })
      e.rev += num(r.rev); e.excRev += num(r.exc_rev); e.units += num(r.units); e.orders += num(r.orders)
      e.cancelRev += num(r.cancel_rev); e.rtoRev += num(r.rto_rev); e.cirRev += num(r.cir_rev); e.returnRev += num(r.return_rev)
    }
  }
  return { rows, catMap, subCatMap }
}

// Amazon: the category, product and SKU rows come from Seller Central's own maps, because those are the maps the previous period
// has (the Seller + Vendor Central per-SKU rows have no previous-period twin, so a comparison would read as +1,000% growth).
export function amazonSkuAgg(sc = {}) {
  const catMap = {}, subCatMap = {}, rows = []
  const add = (m, k, v) => { const e = m[k] || (m[k] = { rev: 0, excRev: 0, units: 0, orders: 0, cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0 }); e.rev += num(v.rev); e.excRev += num(v.excRev); e.units += num(v.units); e.orders += num(v.orders); e.cancelRev += num(v.cancelRev); e.rtoRev += num(v.rtoRev); e.cirRev += num(v.cirRev); e.returnRev += num(v.returnRev) }
  for (const [c, fs] of Object.entries(sc.catChannel || {})) for (const v of Object.values(fs)) add(catMap, c, v)
  for (const [c, subs] of Object.entries(sc.subCatChannel || {})) for (const [sub, fs] of Object.entries(subs)) for (const v of Object.values(fs)) add(subCatMap, `${c}::${sub}`, v)
  for (const [c, subs] of Object.entries(sc.skuChannel || {})) for (const [sub, skus] of Object.entries(subs)) for (const [sku, fs] of Object.entries(skus)) {
    const t = { rev: 0, excRev: 0, units: 0, orders: 0, cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0 }
    for (const v of Object.values(fs)) { t.rev += num(v.rev); t.units += num(v.units); t.orders += num(v.orders); t.cancelRev += num(v.cancelRev); t.rtoRev += num(v.rtoRev); t.cirRev += num(v.cirRev); t.returnRev += num(v.returnRev) }
    rows.push({ sku, category: c, subCategory: sub, channel: 'Amazon', units: t.units, orders: t.orders, rev: t.rev, exc_rev: t.excRev, cancel_rev: t.cancelRev, rto_rev: t.rtoRev, cir_rev: t.cirRev, return_rev: t.returnRev })
  }
  return { rows, catMap, subCatMap }
}
const aggFor = (d, id, { d2cSub = null, sub = null } = {}) => {
  if (id === 'amazon') return amazonSkuAgg(d.amzSC)
  if (id === 'shopify' && d2cSub) return d2cSkuAgg(d, d2cSub)
  if (id === 'offline' && sub && sub !== 'all') return offlineSkuAgg(d.offline, sub)
  return skuAgg(d.skuRows, CHANNELS[id].skuCh)
}

// ── D2C sub-tabs (MyFrido / Mobility): every figure comes from rows the payload already holds for that sub-channel ──
// subChannelMap is the reference (it applies the category re-assignment); the raw daily rows differ by ~0.7% for Mobility, so the daily chart is rescaled to it.
export const D2C_SUBS = ['MyFrido', 'Mobility']
export const d2cSubOf = f => (D2C_SUBS.includes(f?.subChannel) ? f.subChannel : null)
// ── EBO sub-tabs (MyFrido / Mobility): filtered server-side (api/_bq.js eboSubChannelCondition), so the payload — current
// AND previous period — is already that store's alone. Only the label and the month pace (its last-month file is all of EBO) change.
const EBO_SUBS = { 'EBO-MyFrido': 'MyFrido', 'EBO-Mobility': 'Mobility' }
export const eboSubOf = f => EBO_SUBS[f?.subChannel] || null
const emptyAgg = () => ({ rev: 0, excRev: 0, units: 0, orders: 0, cancelRev: 0, rtoRev: 0, cirRev: 0, returnRev: 0 })
export function d2cSkuAgg(d, sub) {
  const want = sub.toLowerCase(), catMap = {}, subCatMap = {}, rows = []
  for (const [cat, subs] of Object.entries(d.shopify?.skuMap || {})) for (const [sc, skus] of Object.entries(subs)) for (const [sku, e] of Object.entries(skus)) {
    const r = e?.subChannelRows?.[want]; if (!r) continue
    const row = { sku, category: cat, subCategory: sc, channel: 'Shopify', units: num(r.units), orders: num(r.orders), rev: num(r.rev), exc_rev: num(r.excRev), cancel_rev: num(r.cancelRev), rto_rev: num(r.rtoRev), cir_rev: num(r.cirRev), return_rev: 0 }
    rows.push(row)
    for (const [m, k] of [[catMap, cat], [subCatMap, `${cat}::${sc}`]]) {
      const x = m[k] || (m[k] = emptyAgg())
      x.rev += row.rev; x.excRev += row.exc_rev; x.units += row.units; x.orders += row.orders; x.cancelRev += row.cancel_rev; x.rtoRev += row.rto_rev; x.cirRev += row.cir_rev
    }
  }
  return { rows, catMap, subCatMap }
}
// Totals of one D2C sub-channel (same rule as the old D2C tab: subChannelMap, resolved returns, Mobility's net override)
export function d2cSubTotals(d, sub) {
  const sm = d.subChannelMap?.[sub] || {}
  const rev = num(sm.rev), orders = num(sm.orders), qty = num(sm.qty)
  const { net, agg } = d2cSubNet(d.shopify || {}, sub, sm)   // the same helper api/bq.js sums into the D2C channel net (option C)
  return { rev, excRev: num(sm.excRev), net, orders, qty, aov: orders > 0 ? rev / orders : 0, asp: qty > 0 ? rev / qty : 0, upo: orders > 0 ? qty / orders : 0, returnPct: agg.gross > 0 ? agg.totalReturnRev / agg.gross * 100 : null }
}
// Daily rows of the sub-channel: raw dailySKU rows narrowed to it, scaled so the days add up to the headline (orders are shared out by revenue)
export function d2cSubDaily(d, sub, tot) {
  const want = sub.toLowerCase(), rows = d.shopify?.dailySKU || [], base = dailyFor(d.dailyArr, 'shopify')
  const rv = {}, un = {}
  for (const r of rows) if (r.subChannel === want) { rv[r.date] = (rv[r.date] || 0) + num(r.rev); un[r.date] = (un[r.date] || 0) + num(r.units) }
  const sumR = Object.values(rv).reduce((a, b) => a + b, 0), sumU = Object.values(un).reduce((a, b) => a + b, 0)
  const kr = sumR > 0 ? tot.rev / sumR : 0, ku = sumU > 0 ? tot.qty / sumU : 0
  const ratio = tot.rev > 0 ? tot.net / tot.rev : 1
  return base.map(b => { const g = num(rv[b.date]) * kr; return { date: b.date, Shopify: g, Shopify_net: g * ratio, Shopify_o: tot.rev > 0 ? tot.orders * g / tot.rev : 0, Shopify_u: num(un[b.date]) * ku } })
}
// Offline sub-tab rows: the offline rows carry a sub-channel, so category / product / SKU sections narrow to it
export function offlineSkuAgg(o = {}, sub) {
  const f = offlineSubMatch(sub), rows = [], catMap = {}, subCatMap = {}
  for (const r of (o.skuRows || []).filter(f)) {
    const row = { sku: r.sku, category: r.category, subCategory: r.subCategory, channel: 'offline_sales', units: num(r.units), orders: num(r.orders), rev: num(r.rev), exc_rev: num(r.excRev), cancel_rev: 0, rto_rev: 0, cir_rev: 0, return_rev: 0 }
    rows.push(row)
    for (const [m, k] of [[catMap, r.category], [subCatMap, `${r.category}::${r.subCategory}`]]) {
      const x = m[k] || (m[k] = emptyAgg()); x.rev += row.rev; x.excRev += row.exc_rev; x.units += row.units; x.orders += row.orders
    }
  }
  return { rows, catMap, subCatMap }
}
export function offlineSubDaily(o = {}, sub, dates, tot) {
  const f = offlineSubMatch(sub), rv = {}, od = {}, un = {}
  for (const r of (o.daily || []).filter(f)) { rv[r.date] = (rv[r.date] || 0) + num(r.rev); od[r.date] = (od[r.date] || 0) + num(r.orders); un[r.date] = (un[r.date] || 0) + num(r.units) }
  const sumR = Object.values(rv).reduce((a, b) => a + b, 0), kr = sumR > 0 ? tot.rev / sumR : 0, ratio = tot.rev > 0 ? tot.net / tot.rev : 1
  return dates.map(date => ({ date, offline_sales: num(rv[date]) * kr, offline_sales_net: num(rv[date]) * kr * ratio, offline_sales_o: num(od[date]), offline_sales_u: num(un[date]) }))
}

// Previous-period category / sub-category revenue, from the maps the payload carries for each channel (shapes differ).
const stripSub = k => { const p = k.split('::'); return /^(NON-FBF|FBF)$/.test(p[p.length - 1]) ? p.slice(0, -1).join('::') : k }
function sumByKey(obj, keyFn) {
  const out = {}
  for (const [k, v] of Object.entries(obj || {})) { const n = keyFn(k); out[n] = (out[n] || 0) + (typeof v === 'object' ? num(v?.rev) : num(v)) }
  return out
}
export function prevCatMaps(data, id) {
  const o = data[CHANNELS[id].obj] || {}
  if (id === 'offline') {
    const rows = (o.catPrevRows || []), srows = (o.subCatPrevRows || [])
    const cat = {}, sub = {}
    for (const r of rows) cat[r.category] = (cat[r.category] || 0) + num(r.rev)
    for (const r of srows) { const k = `${r.category}::${r.subcategory ?? r.subCategory}`; sub[k] = (sub[k] || 0) + num(r.rev) }
    return { cat, sub }
  }
  return { cat: sumByKey(o.catPrevMap, stripSub), sub: sumByKey(o.subCatPrevMap, stripSub) }
}

// ── Geography, normalised to the Overall shape ──
const up = s => String(s || '').toUpperCase()
const TIER_LABEL = { 'Tier I': 'Metro', 'Tier II': 'Major City', 'Tier III': 'Town/District' }
// Seller Central orders = FBA + MFN orders (what the existing Amazon page shows and divides gross by); sc.totalOrders also
// counts ~300 orders with no fulfilment type and ~no revenue, which made AOV read lower (₹1,240 vs ₹1,263 on 1–11 Dec).
const scOrdersOf = sc => { const f = (sc.fulfillment || []).reduce((s, x) => s + num(x.orders), 0); return f > 0 ? f : num(sc.totalOrders) }
function stateMapFrom(list, keyF = up) { const m = {}; for (const r of list || []) { const k = keyF(r.state); const e = m[k] || (m[k] = { rev: 0, orders: 0 }); e.rev += num(r.rev); e.orders += num(r.orders) } return m }
function sumMap(prev, keyF) { const m = {}; for (const [k, v] of Object.entries(prev || {})) { const n = keyF(k); m[n] = (m[n] || 0) + (typeof v === 'object' ? num(v?.rev) : num(v)) } return m }
function regionsFrom(cities) { const m = {}; for (const c of cities || []) { if (!c.region) continue; const e = m[c.region] || (m[c.region] = { region: c.region, rev: 0, orders: 0, units: 0 }); e.rev += num(c.rev); e.orders += num(c.orders); e.units += num(c.units) } return Object.values(m) }
function tiersFrom(cities) { const m = {}; for (const c of cities || []) { if (!c.cityTier) continue; const e = m[c.cityTier] || (m[c.cityTier] = { tier: c.cityTier, label: TIER_LABEL[c.cityTier] || '', rev: 0, orders: 0, units: 0 }); e.rev += num(c.rev); e.orders += num(c.orders); e.units += num(c.units) } return Object.values(m) }
const mergeBy = (rows, keyF, fields) => { const m = {}; for (const r of rows || []) { const k = keyF(r); const e = m[k] || (m[k] = { ...r }); if (e !== r) for (const f of fields) e[f] = num(e[f]) + num(r[f]) } return Object.values(m) }

export function geoOf(data, id, sub) {
  const o = data[CHANNELS[id].obj] || {}
  if (id === 'shopify' || id === 'ebo') {
    return { stateMap: Object.fromEntries(Object.entries(o.stateMap || {}).map(([k, v]) => [up(k), { rev: num(v.rev), orders: num(v.orders) }])), statePrevMap: sumMap(o.statePrevMap, up),
      cityRows: o.cityRows || [], cityPrevMap: sumMap(o.cityPrevMap, k => k.split('|')[0]), regionRows: o.regionRows || [], tierRows: o.tierRows || [] }
  }
  if (id === 'amazon') {
    return { stateMap: stateMapFrom(o.states), statePrevMap: sumMap(o.statePrevMap, up), cityRows: o.cities || [], cityPrevMap: o.cityPrevMap || {}, regionRows: o.regionRows || [], tierRows: o.tierRows || [] }
  }
  if (id === 'flipkart') {
    const cities = mergeBy(o.cities, r => `${r.city}|${r.state}`, ['rev', 'orders'])
    return { stateMap: stateMapFrom(o.states), statePrevMap: sumMap(o.statePrevMap, k => up(stripSub(k))), cityRows: cities, cityPrevMap: sumMap(o.cityPrevMap, k => stripSub(k)),
      regionRows: mergeBy(o.regions, r => r.region, ['rev', 'orders']).map(r => ({ region: r.region, rev: r.rev, orders: r.orders })), tierRows: [] }
  }
  if (id === 'offline') {
    const f = offlineSubMatch(sub)
    const cities = mergeBy((o.cityRows || []).filter(f), r => `${r.city}|${r.state}`, ['rev', 'orders'])
    return { stateMap: stateMapFrom((o.stateRows || []).filter(f)), statePrevMap: sumMap(Object.fromEntries((o.statePrevRows || []).filter(f).map(r => [up(r.state), num(r.rev)])), up),
      cityRows: cities, cityPrevMap: Object.fromEntries((o.cityPrevRows || []).filter(f).map(r => [r.city, num(r.rev)])),
      regionRows: mergeBy((o.regionRows || []).filter(f), r => r.region, ['rev', 'orders', 'units']), tierRows: mergeBy((o.tierRows || []).filter(f), r => r.tier, ['rev', 'orders', 'units']) }
  }
  // Myntra, Blinkit, Instamart, Zepto, CRED, Firstcry (International has no geography)
  const cities = o.cities || []
  return { stateMap: stateMapFrom(o.states), statePrevMap: sumMap(o.statePrevMap, up), cityRows: cities, cityPrevMap: o.cityPrevMap || {},
    regionRows: o.regionRows?.length ? o.regionRows : regionsFrom(cities), tierRows: o.tierRows?.length ? o.tierRows : tiersFrom(cities) }
}

// ── Per-channel daily rows (dailyArr keeps one set of keys per channel; International has its own key and is not part of D2C) ──
export function dailyFor(dailyArr = [], id) {
  const c = CHANNELS[id], K = c.key
  return dailyArr.map(d => {
    const r = { date: d.date, [K]: 0, [`${K}_net`]: 0, [`${K}_o`]: 0, [`${K}_u`]: 0 }
    for (const k of c.dailyKeys) for (const sfx of ['', '_net', '_o', '_u']) r[`${K}${sfx}`] += num(d[`${k}${sfx}`])
    return r
  })
}

// Totals of one channel from chMap. D2C's chMap row is Shopify India only (International has its own chMap row).
export function channelTotals(data, id) {
  const c = CHANNELS[id], m = (data.chMap || {})[c.key] || {}
  const rev = num(m.rev), orders = num(m.orders), qty = num(m.qty)
  return { rev, excRev: num(m.excRev), net: num(m.netRev), orders, qty, aov: orders > 0 ? rev / orders : 0, asp: qty > 0 ? rev / qty : 0, upo: orders > 0 ? qty / orders : 0, returnRev: num(m.returnRev) }
}

// Channel-specific KPIs the headline can show beside the five common ones. value / prev are numbers (prev may be null).
export function extrasOf(data, id) {
  const out = {}
  if (id === 'amazon') {
    const sc = data.amzSC || {}, vc = data.amzVC || {}
    const scG = num(sc.netCalc?.gross), vcG = vcGrossOf(vc), scO = scOrdersOf(sc)
    out.scGross = { value: scG, prev: sc.prevRev != null ? num(sc.prevRev) : null }
    out.vcGross = { value: vcG, prev: vc.prevRev != null ? num(vc.prevRev) : null }
    out.aovSC = { value: scO > 0 ? scG / scO : 0, prev: num(sc.prevOrders) > 0 && sc.prevRev != null ? num(sc.prevRev) / num(sc.prevOrders) : null }
  }
  if (id === 'flipkart') {
    const f = data.flipkart || {}
    const cats = f.categories || [], rev = cats.reduce((s, r) => s + num(r.rev), 0), del = cats.reduce((s, r) => s + num(r.deliveredRev), 0)
    out.delivered = { value: rev > 0 ? del / rev * 100 : null, prev: num(f.prevRev) > 0 && f.prevDeliveredRev != null ? num(f.prevDeliveredRev) / num(f.prevRev) * 100 : null }
  }
  if (id === 'myntra') {
    out.active = { value: num(data.myntra?.totals?.skus), prev: data.myntra?.prevSkus != null ? num(data.myntra.prevSkus) : null }
  }
  return out
}

// Return % for the channel (the Overview channel-row value) with its status against the channel's own limit.
// Expected return % of D2C for the Return analysis page: the same resolved sums as the D2C tab / Overview row,
// narrowed to the page's sub-channel ('MyFrido' / 'Mobility', otherwise everything except International).
export function d2cExpectedReturn(data, subChannel) {
  const rows = data?.shopify?.resolvedDailySKU
  if (!rows?.length) {
    // the quick payload only carries the all-D2C (without International) sums; a sub-channel needs the daily rows
    const a = data?.shopify?.resolvedAgg?.notIntl
    return !subChannel && a && a.n && a.gross > 0 ? a.totalReturnRev / a.gross * 100 : null
  }
  const want = subChannel === 'MyFrido' ? 'myfrido' : subChannel === 'Mobility' ? 'mobility' : null
  const f = rows.filter(x => (want ? x.subChannel === want : x.subChannel !== 'shopify international'))
  const gross = f.reduce((s, x) => s + (x.gross || 0), 0)
  return gross > 0 ? f.reduce((s, x) => s + (x.totalReturnRev || 0), 0) / gross * 100 : null
}

const pctOf = (rows, filter) => {
  const f = (rows || []).filter(filter || (() => true)), g = f.reduce((a, x) => a + num(x.gross), 0)
  return g > 0 ? f.reduce((a, x) => a + num(x.totalReturnRev), 0) / g * 100 : null
}
const aggPct = a => (a && a.gross > 0 ? a.totalReturnRev / a.gross * 100 : null)
// Return % of the view in front of the user. Same definition as the channel's existing figure (the Overview channel row):
// D2C / Amazon / Flipkart / Myntra / EBO / CRED / Firstcry = resolved cancel + RTO + CIR + returns ÷ gross; Offline = credit notes ÷ gross.
// A sub-tab uses its own rows. Blinkit, Zepto, Instamart and International have no return data → null ("Not available").
export function viewReturnPct(data, id, { sub = null, d2cSub = null, amzView = null } = {}) {
  if (id === 'shopify' && d2cSub) return d2cSubTotals(data, d2cSub).returnPct
  if (id === 'offline' && sub && sub !== 'all') { const t = offlineNet(data.offline?.totalsBySub, offlineSubMatch(sub)); return t.revSales > 0 ? t.cnRev / t.revSales * 100 : null }
  if (id === 'amazon' && (amzView === 'sc' || amzView === 'vc')) {
    const ch = amzView === 'sc' ? data.amzSC : data.amzVC
    const own = ch?.resolvedDailySKU?.length ? pctOf(ch.resolvedDailySKU) : amzView === 'sc' ? aggPct(data.amzSC?.resolvedAgg) : null
    if (amzView === 'vc') return null // Vendor Central returns are not taken into account, so it has no Return %
    return own
  }
  return channelReturnPcts(data)[CHANNELS[id].key] ?? null
}
export function channelReturn(data, id, opts = {}) {
  const k = CHANNELS[id].key, v = viewReturnPct(data, id, opts)
  return { value: v, status: channelReturnStatus(k, v), limit: returnLimit(id), name: CHANNELS[id].name }
}
// Offline credit notes (₹ ex-GST) and their share of gross, for the view's sub-channel; prev from prevBySub (same sub filter)
export function offlineCredit(data, sub) {
  const o = data.offline || {}, f = offlineSubMatch(sub)
  const cur = offlineNet(o.totalsBySub, f), prev = (o.prevBySub || []).length ? offlineNet(o.prevBySub, f) : null
  return { value: cur.cnExcRev, pctOfGross: cur.revSales > 0 ? cur.cnRev / cur.revSales * 100 : null, prev: prev ? prev.cnExcRev : null, prevPct: prev && prev.revSales > 0 ? prev.cnRev / prev.revSales * 100 : null, prevReturnPct: prev && prev.revSales > 0 ? prev.cnRev / prev.revSales * 100 : null }
}

// Previous-period summary of one channel, same field names as prevSummary() so tileDeltas() and the chart read it unchanged.
export function chSummary(d, id) {
  const c = CHANNELS[id], t = channelTotals(d, id), rows = dailyFor(d.dailyArr, id)
  const ratio = t.rev > 0 ? t.net / t.rev : 1
  const sk = aggFor(d, id)
  const skuRev = {}; for (const r of sk.rows) skuRev[r.sku || 'Unknown'] = (skuRev[r.sku || 'Unknown'] || 0) + num(r.rev)
  const g = c.pending ? { regionRows: [], tierRows: [] } : geoOf(d, id)
  return {
    totalRev: t.rev, netRevenueCalc: t.net, nOrders: t.orders, totalQty: t.qty, blendedAOV: t.aov, blendedASP: t.asp, totalReturnPct: channelReturnPcts(d)[c.key] ?? null,
    daily: rows.map(r => ({ date: r.date, revenue: r[c.key], netRevenue: r[c.key] * ratio, orders: r[`${c.key}_o`], units: r[`${c.key}_u`] })),
    regionRows: (g.regionRows || []).map(({ region, rev }) => ({ region, rev })), tierRows: (g.tierRows || []).map(({ tier, rev }) => ({ tier, rev })), skuRev,
    extras: extrasOf(d, id),
    // Offline: the previous period's own sub-channel rows, so a sub-tab can compare with its own part of it
    ...(id === 'offline' ? { off: { totalsBySub: d.offline?.totalsBySub || [], daily: d.offline?.daily || [], regionRows: d.offline?.regionRows || [], tierRows: d.offline?.tierRows || [], skuRows: (d.offline?.skuRows || []).map(r => ({ subChannel: r.subChannel, sku: r.sku, rev: r.rev })) } } : {}),
    // D2C: previous-period gross per sub-channel (feeds the "vs prev" column of the Sub-channels table)
    ...(id === 'shopify' ? { subRev: Object.fromEntries(Object.entries(d.subChannelMap || {}).map(([k, v]) => [k, num(v?.rev)])) } : {}),
    // Amazon: the same summary for Seller Central and Vendor Central alone, so each sub-view compares with its own part of the previous period
    ...(id === 'amazon' && d.amzSC && d.amzVC ? { scopes: { sc: scopeSummary(d, rows, 'sc'), vc: scopeSummary(d, rows, 'vc') } } : {}),
  }
}
function scopeSummary(d, rows, scope) {
  const v = amazonScope({ dailyArr: rows, prevDailyArr: [] }, d, scope)
  return {
    totalRev: v.totalRev, netRevenueCalc: v.netRevenueCalc, nOrders: v.nOrders, totalQty: v.totalQty, blendedAOV: v.blendedAOV, blendedASP: v.totalQty > 0 ? v.totalRev / v.totalQty : 0, totalReturnPct: null,
    daily: v.dailyArr.map(r => ({ date: r.date, revenue: r.Amazon, netRevenue: r.Amazon_net, orders: r.Amazon_o, units: r.Amazon_u })),
    regionRows: [], tierRows: [], skuRev: {}, extras: {},
  }
}

// ── The view the Overall components read ──
export function channelView(data, id, { sub, d2cSub = null } = {}) {
  const c = CHANNELS[id], t = channelTotals(data, id)
  const offSub = id === 'offline' && sub && sub !== 'all' ? sub : null
  const sk = aggFor(data, id, { d2cSub, sub: offSub }), geo = geoOf(data, id, sub)
  const o = data[c.obj] || {}
  // D2C sub-tab: previous period and location of the sub-channel itself, when the data carries the per-sub fields (older cached files lack them)
  const dk = id === 'shopify' && d2cSub ? d2cSub.toLowerCase() : null
  const pSub = dk ? o.prevBySub?.[dk] || null : null
  // Return values per state / city are left out on purpose: per-sub-channel returnRev is the booked figure, not the resolved one (release checklist: resolved returns per sub-channel geo)
  const geoSub = dk && o.stateMapBySub?.[dk] ? { stateMap: Object.fromEntries(Object.entries(o.stateMapBySub[dk]).map(([k, v]) => [up(k), { rev: num(v.rev), orders: num(v.orders) }])), statePrevMap: {}, cityRows: (o.cityRowsBySub?.[dk] || []).map(({ city, state, region, orders, rev }) => ({ city, state, region, orders, rev })), cityPrevMap: {}, regionRows: o.regionRowsBySub?.[dk] || [], tierRows: o.tierRowsBySub?.[dk] || [] } : null
  // Offline's total comes from totalsBySub so the sub-view buttons change it; the "Overall" view equals the Overview row.
  let tot = t
  if (offSub) {
    const rows = (o.totalsBySub || []).filter(offlineSubMatch(sub))
    const gross = rows.reduce((s, r) => s + num(r.revSales), 0), orders = rows.reduce((s, r) => s + num(r.orders), 0), units = rows.reduce((s, r) => s + num(r.units), 0)
    const net = offlineNet(rows).netRev
    tot = { ...t, rev: gross, net, orders, qty: units, aov: orders > 0 ? gross / orders : 0, asp: units > 0 ? gross / units : 0, upo: orders > 0 ? units / orders : 0 }
  }
  if (id === 'shopify' && d2cSub) tot = { ...t, ...d2cSubTotals(data, d2cSub) }
  let dailyArr = dailyFor(data.dailyArr, id)
  if (id === 'shopify' && d2cSub) dailyArr = d2cSubDaily(data, d2cSub, tot)
  if (offSub) dailyArr = offlineSubDaily(o, sub, dailyArr.map(d => d.date), tot)
  const prevCh = (data.prevChMap || {})[c.key] || {}
  const prevRows = o.prevDaily || []
  // Previous period of a sub-tab: Offline has it per sub-channel (categories, daily, totals); D2C only has gross per sub-channel,
  // so a D2C sub-tab never compares against the wider D2C: orders / categories / products / days carry no previous figure.
  const pv = id === 'shopify' && d2cSub ? { cat: o.catPrevBySub?.[dk] || {}, sub: o.subCatPrevBySub?.[dk] || {} } : offSub ? prevCatMapsOffline(o, sub) : prevCatMaps(data, id)
  const prevOff = offSub ? offlineNet(o.prevBySub, offlineSubMatch(sub)) : null
  const prevRev = id === 'shopify' && d2cSub ? num(pSub?.rev) || num(data.prevSubChannelRev?.[d2cSub]) || undefined : offSub ? prevOff.revSales || undefined : num(prevCh.rev) || undefined
  return {
    __channel: id, source: data.source, asOf: data.asOf, noPrev: !!(id === 'shopify' && d2cSub && !pSub), d2cSub, geoBySub: !!geoSub,
    totalRev: tot.rev, totalExcRev: tot.excRev, netRevenueCalc: tot.net, nOrders: tot.orders, totalQty: tot.qty, aspQty: tot.qty, blendedAOV: tot.aov,
    prevRev, prevOrders: id === 'shopify' && d2cSub ? (pSub ? pSub.orders || undefined : undefined) : offSub ? prevOff.orders || undefined : o.prevOrders,
    dailyArr, chMap: { [c.key]: { rev: tot.rev, excRev: tot.excRev, netRev: tot.net, orders: tot.orders, qty: tot.qty } }, prevChMap: { [c.key]: id === 'shopify' && d2cSub ? (pSub ? { rev: pSub.rev, excRev: pSub.excRev, orders: pSub.orders, units: pSub.units } : {}) : prevCh },
    prevDailyArr: id === 'shopify' && d2cSub ? (pSub ? o.prevDailyBySub?.[dk] || [] : []) : id === 'offline' ? mergeDaily(prevRows, sub) : prevRows,
    catMap: sk.catMap, subCatMap: sk.subCatMap, skuRows: sk.rows, catPrevMap: pv.cat, subCatPrevMap: pv.sub,
    noLocNote: id === 'amazon' ? '(Vendor Central)' : '', scopeNote: id === 'amazon' ? 'Seller Central' : '',
    ...(geoSub || geo), estimatedDays: o.estimatedDays, latestRealDate: o.latestRealDate,
  }
}
// Offline previous-period categories, narrowed to one sub-channel
function prevCatMapsOffline(o, sub) {
  const f = offlineSubMatch(sub), cat = {}, sc = {}
  for (const r of (o.catPrevRows || []).filter(f)) cat[r.category] = (cat[r.category] || 0) + num(r.rev)
  for (const r of (o.subCatPrevRows || []).filter(f)) { const k = `${r.category}::${r.subcategory ?? r.subCategory}`; sc[k] = (sc[k] || 0) + num(r.rev) }
  return { cat, sub: sc }
}
// Offline prevDaily has one row per day × sub-channel: add them up per day, in the order of the current days
function mergeDaily(rows = [], sub) {
  const f = offlineSubMatch(sub), m = {}
  for (const r of rows.filter(f)) m[r.date] = (m[r.date] || 0) + num(r.rev)
  return Object.keys(m).sort().map(date => ({ date, rev: m[date] }))
}

// ── Entity table (the table under the headline): D2C sub-channels, Amazon accounts, Offline sub-channels, EBO stores, others categories ──
// Rows: { key, name, type?, value (gross), net?, prev?, orders?, units?, returnPct? }
export function entityRows(data, id, { sub, prevSub = null, d2cSub = null } = {}) {
  const c = CHANNELS[id], o = data[c.obj] || {}
  if (id === 'shopify') {
    const sm = data.subChannelMap || {}
    const rows = Object.entries(sm).filter(([k]) => !['International', 'Shopify B2B', 'Shopify International', 'Unknown', 'Retail Store'].includes(k)).map(([k, v]) => ({
      key: k, name: k, value: num(v.rev), net: num(v.netCalc?.netRev), orders: num(v.orders), units: num(v.qty), returnPct: v.netCalc?.totalReturnPct != null ? v.netCalc.totalReturnPct * 100 : null, prev: prevSub?.[k] > 0 ? prevSub[k] : null }))
      // MyFrido / Mobility rows show exactly what their own sub-tab headline shows (net + Return %), so the table never contradicts the tile
      .map(r => { if (!D2C_SUBS.includes(r.key)) return r; const t = d2cSubTotals(data, r.key); return { ...r, net: t.net, returnPct: t.returnPct ?? r.returnPct } })
    return { title: 'Sub-channels', rows: d2cSub ? rows.filter(r => r.key === d2cSub) : rows }
  }
  if (id === 'amazon') {
    const rows = [
      ...(o.fulfillment || []).map(f => ({ key: `SC·${f.type}`, name: `SC · ${f.type}`, type: 'Seller Central', value: num(f.rev), net: null, orders: num(f.orders), units: num(f.units), returnPct: null, prev: f.type === 'FBA' && o.prevFbaRev != null ? num(o.prevFbaRev) : f.type === 'MFN' && o.prevRev != null && o.prevFbaRev != null && num(o.prevRev) - num(o.prevFbaRev) > 0 ? num(o.prevRev) - num(o.prevFbaRev) : null })), // MFN = Seller Central previous total minus its FBA part (both already in the payload)
      ...((data.amzVC?.accounts) || []).map(a => ({ key: `VC·${a.account}`, name: a.account, type: 'Vendor Central', value: num(a.orderedRev), net: num(a.orderedExcRev), orders: num(a.orderedUnits), units: num(a.orderedUnits), returnPct: null /* Vendor Central returns are not taken into account */, prev: a.prevOrderedRev > 0 ? num(a.prevOrderedRev) : null })),
    ]
    return { title: 'Accounts', rows, hasType: true, netTip: 'Vendor Central rows show ordered revenue ex GST (Vendor Central returns are not taken into account). Seller Central rows have no net per row. Return % is for Seller Central only.' }
  }
  if (id === 'offline') {
    const prev = Object.fromEntries((o.prevBySub || []).map(r => [r.subChannel, r]))
    const rows = (o.totalsBySub || []).filter(offlineSubMatch(sub)).map(r => ({ key: r.subChannel, name: r.subChannel.replace(/^(Offline_B2B_|Stockist_)/, ''), type: isB2B(r.subChannel) ? 'B2B' : isStockist(r.subChannel) ? 'Stockist' : 'Other',
      value: num(r.revSales), net: offlineNet([r]).netRev, orders: num(r.orders), units: num(r.units), returnPct: num(r.revSales) > 0 ? Math.abs(num(r.cnRev)) / num(r.revSales) * 100 : null, prev: prev[r.subChannel] ? num(prev[r.subChannel].revSales) : null }))
    return { title: 'Sub-channels', rows, hasType: true, returnLabel: 'Credit notes %' }
  }
  if (id === 'ebo') {
    const m = {}
    for (const r of o.storeRows || []) {
      const e = m[r.storeName] || (m[r.storeName] = { key: r.storeName, name: r.storeName, value: 0, net: 0, orders: 0, units: 0, lost: 0, prev: null })
      e.value += num(r.gross); e.net += num(r.netRev); e.orders += num(r.orders); e.units += num(r.units); e.lost += num(r.cancelRev) + num(r.rtoRev) + num(r.returnRev) + num(r.cirRev)
    }
    const stores = Object.values(m).map(e => ({ ...e, muted: e.name === 'Unmapped / Other', returnPct: e.value > 0 ? e.lost / e.value * 100 : null }))
    // every sale untagged (the store master maps no store in this range): the table would be one row of 100%, so the card shows a note instead
    const allUnmapped = stores.length > 0 && stores.every(r => r.muted)
    return { title: 'Stores', allUnmapped, rows: stores, returnLabel: 'Booked return %', returnTip: 'Returns booked in the period. The headline Expected return % uses resolved returns, so they differ.' }
  }
  // Categories of every other channel (all of them)
  const sk = skuAgg(data.skuRows, c.skuCh), pv = prevCatMaps(data, id)
  const cats = Array.isArray(o.categories) ? Object.fromEntries(o.categories.map(r => [r.category, r])) : {}
  const rows = Object.entries(sk.catMap).filter(([, v]) => v.rev > 0).map(([k, v]) => ({ key: k, name: k, value: v.rev, net: null, orders: cats[k]?.orders ?? null, units: v.units, returnPct: v.rev > 0 ? (v.cancelRev + v.rtoRev + v.cirRev + v.returnRev) / v.rev * 100 : null, prev: pv.cat[k] ?? null }))
  return { title: 'Categories', rows }
}

// ── Returns card (D2C and EBO): daily rates from the per-date sums the page already holds (resolvedAgg.byDate) ──
export const RATE_KEYS = [['total', 'Expected return %'], ['rto', 'RTO %'], ['cir', 'CIR %'], ['cancel', 'Cancel %'], ['exch', 'Exchange %']]
export function returnsModel(data, id, { d2cSub = null } = {}) {
  const sh = data[CHANNELS[id].obj] || {}
  const a = id === 'shopify' && d2cSub ? resolvedAggWhere(sh, r => r.subChannel === d2cSub.toLowerCase(), ['bySubChannel', d2cSub.toLowerCase()]) : sh.resolvedAgg
  if (!a || !(a.gross > 0)) return null
  const p = x => (a.gross > 0 ? x / a.gross * 100 : null)
  const tiles = { total: p(a.totalReturnRev), rto: p(num(a.rto) + num(a.return)), cir: p(a.cir), cancel: p(a.cancel), exch: p(a.exchange) }
  const days = Object.entries(a.byDate || {}).sort((x, y) => x[0].localeCompare(y[0])).map(([date, v]) => {
    const g = num(v.gross), q = x => (g > 0 ? num(x) / g * 100 : null)
    return { date, total: q(v.totalReturnRev), rto: q(num(v.rtoRev) + num(v.returnRev)), cir: q(v.cirRev), cancel: q(v.cancelRev), exch: q(v.exchRev) }
  })
  return { tiles, days }
}
// "Why customers return": return reasons grouped, biggest first
export function reasonGroups(reasons = []) {
  const m = {}; let tot = 0
  for (const r of reasons) { const k = r.reason || 'Unknown'; m[k] = (m[k] || 0) + num(r.orders); tot += num(r.orders) }
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([name, orders]) => ({ name: titleCase(name), orders, share: tot > 0 ? orders / tot * 100 : 0 }))
}

// ── Detail: revenue by category, day by day (from /api/cat-daily's date × category map) ──
// mode 'gross' | 'net' | 'units'; net = the day's gross × the channel's net ÷ gross for the range (same rule as the Overall table).
export function catHeatTable({ subCatDateMap = {}, dates = [], mode = 'net', group = 'daily', ratio = 1 }) {
  const bucket = d => {
    const dt = new Date(`${d}T00:00:00Z`)
    if (group === 'weekly') { const w = new Date(dt); w.setUTCDate(w.getUTCDate() - ((w.getUTCDay() + 6) % 7)); return w.toISOString().slice(0, 10) }
    if (group === 'monthly') return d.slice(0, 7)
    if (group === 'quarterly') return `${dt.getUTCFullYear()}-Q${Math.floor(dt.getUTCMonth() / 3) + 1}`
    return d
  }
  const cols = [], idx = {}
  for (const d of dates) { const b = bucket(d); if (!(b in idx)) { idx[b] = cols.length; cols.push({ key: b, first: d }) } }
  const rows = Object.entries(subCatDateMap).map(([cat, subs]) => {
    const cells = cols.map(() => 0)
    const children = []
    for (const [sub, days] of Object.entries(subs)) {
      const sc = cols.map(() => 0)
      for (const [date, v] of Object.entries(days)) {
        const b = idx[bucket(date)]; if (b == null) continue
        const x = mode === 'units' ? num(v.units) : mode === 'net' ? num(v.rev) * ratio : num(v.rev)
        sc[b] += x; cells[b] += x
      }
      children.push({ key: `${cat}\u0001${sub}`, name: sub, cells: sc, total: sc.reduce((s, v) => s + v, 0) })
    }
    return { key: cat, name: cat, cells, total: cells.reduce((s, v) => s + v, 0), subs: children.filter(r => r.total !== 0).sort((a, b) => b.total - a.total) }
  }).filter(r => r.total !== 0).sort((a, b) => b.total - a.total)
  const totals = cols.map((_, i) => rows.reduce((s, r) => s + r.cells[i], 0))
  return { cols, rows, totals, grand: totals.reduce((s, v) => s + v, 0) }
}

// Amazon sub-views: Seller Central / Vendor Central change the headline, the daily chart and the table; the category, product and
// location sections keep the Amazon-wide rows (the payload has no Seller / Vendor split for them). Returns the view with its totals swapped.
export function amazonScope(view, data, scope) {
  if (scope !== 'sc' && scope !== 'vc') return view
  const sc = data.amzSC || {}, vc = data.amzVC || {}, all = (data.chMap || {}).Amazon || {}
  const byDate = (rows, f) => { const m = {}; for (const r of rows || []) m[r.date] = (m[r.date] || 0) + num(f(r)); return m }
  let rev, net, orders, qty, day, dayO, dayU
  if (scope === 'sc') {
    rev = num(sc.netCalc?.gross); net = num(sc.netCalc?.netRev); orders = scOrdersOf(sc); qty = num(sc.totalUnits); day = byDate(sc.daily, r => r.rev); dayO = byDate(sc.daily, r => r.orders); dayU = byDate(sc.daily, r => r.units)
  } else {
    rev = vcGrossOf(vc); net = Math.max(0, num(all.netRev) - num(sc.netCalc?.netRev)); qty = (vc.accounts || []).reduce((s, a) => s + num(a.orderedUnits), 0); orders = qty /* Vendor Central reports units, not orders: units count as orders */; day = byDate(vc.daily, r => r.orderedRev); dayO = dayU = byDate(vc.daily, r => r.orderedUnits)
  }
  const ratio = rev > 0 ? net / rev : 1
  const dailyArr = view.dailyArr.map(d => ({ date: d.date, Amazon: num(day[d.date]), Amazon_net: num(day[d.date]) * ratio, Amazon_o: num(dayO[d.date]), Amazon_u: num(dayU[d.date]) }))
  return { ...view, totalRev: rev, netRevenueCalc: net, nOrders: orders, totalQty: qty, aspQty: qty, blendedAOV: orders > 0 ? rev / orders : 0, dailyArr, chMap: { Amazon: { rev, excRev: rev, netRev: net, orders, qty } },
    prevRev: scope === 'sc' ? num(sc.prevRev) || undefined : num(vc.prevRev) || undefined, prevOrders: scope === 'sc' ? sc.prevOrders : undefined,
    prevDailyArr: scope === 'sc' ? (sc.prevDaily || []) : view.prevDailyArr.map(() => ({ rev: null })) }
}

// Offline: where gross (inc. GST) goes. Net revenue is ex-GST sales minus ex-GST credit notes (src/offlineNet.js); credit notes are
// shown inc. GST (as in the Credit notes % column); GST is what is left, so the three parts add up to gross exactly.
export function offlineBreakdown(data, sub) {
  const o = data?.offline || {}
  const f = offlineSubMatch(sub)
  const part = rows => {
    const t = offlineNet(rows || [], f)
    const gross = t.revSales, cn = t.cnRev
    return { gross, net: t.netRev, cn, gst: gross - cn - t.netRev }
  }
  const cur = part(o.totalsBySub)
  const prev = (o.prevBySub || []).length ? part(o.prevBySub) : null
  const parts = [
    { key: 'net', label: 'Net revenue', value: cur.net },
    { key: 'cn', label: 'Credit notes (incl. GST)', value: cur.cn },
    { key: 'gst', label: 'GST', value: cur.gst },
  ].map(p => ({ ...p, pct: cur.gross > 0 ? p.value / cur.gross * 100 : 0, prevPct: prev && prev.gross > 0 ? prev[p.key] / prev.gross * 100 : null }))
  return { gross: cur.gross, parts }
}

// ── Previous-period summary of a sub-tab (same shape as chSummary, so the headline, movers and where-cards read it unchanged) ──
// Offline: the previous period's own rows of that sub-channel. D2C MyFrido / Mobility: only gross is known per sub-channel (subRev), so every
// other field is null / empty and the cards show "not available" instead of comparing with all of D2C.
export function offlineSubPrevSummary(off, sub) {
  if (!off) return null
  const f = offlineSubMatch(sub), t = offlineNet(off.totalsBySub, f), ratio = t.revSales > 0 ? t.netRev / t.revSales : 1
  const dm = {}
  for (const r of (off.daily || []).filter(f)) { const e = dm[r.date] || (dm[r.date] = { rev: 0, orders: 0, units: 0 }); e.rev += num(r.rev); e.orders += num(r.orders); e.units += num(r.units) }
  const skuRev = {}; for (const r of (off.skuRows || []).filter(f)) skuRev[r.sku || 'Unknown'] = (skuRev[r.sku || 'Unknown'] || 0) + num(r.rev)
  return {
    totalRev: t.revSales, netRevenueCalc: t.netRev, nOrders: t.orders, totalQty: t.units, blendedAOV: t.orders > 0 ? t.revSales / t.orders : 0, blendedASP: t.units > 0 ? t.revSales / t.units : 0,
    totalReturnPct: t.revSales > 0 ? t.cnRev / t.revSales * 100 : null,
    daily: Object.keys(dm).sort().map(date => ({ date, revenue: dm[date].rev, netRevenue: dm[date].rev * ratio, orders: dm[date].orders, units: dm[date].units })),
    regionRows: mergeBy((off.regionRows || []).filter(f), r => r.region, ['rev']).map(r => ({ region: r.region, rev: r.rev })),
    tierRows: mergeBy((off.tierRows || []).filter(f), r => r.tier, ['rev']).map(r => ({ tier: r.tier, rev: r.rev })), skuRev, extras: {},
  }
}
// cur = the current payload's D2C block: its prevBySub / prevDailyBySub / regionRowsBySub... hold the previous period of each sub-channel (absent in older cached files).
// Net revenue and return % stay null: the previous period has no per-sub-channel return split, so those deltas stay blank.
export function d2cSubPrevSummary(prevAll, sub, cur = null) {
  if (!prevAll) return null
  const key = String(sub).toLowerCase(), p = cur?.prevBySub?.[key]
  const g = num(prevAll.subRev?.[sub])
  if (!p) return { totalRev: g > 0 ? g : null, netRevenueCalc: null, nOrders: null, totalQty: null, blendedAOV: null, blendedASP: null, totalReturnPct: null, daily: [], regionRows: null, tierRows: null, skuRev: null, extras: {}, subRev: prevAll.subRev }
  const skuRev = {}
  for (const subs of Object.values(cur.skuPrevBySub?.[key] || {})) for (const skus of Object.values(subs)) for (const [sku, rev] of Object.entries(skus)) skuRev[sku || 'Unknown'] = (skuRev[sku || 'Unknown'] || 0) + num(rev)
  return {
    totalRev: p.rev > 0 ? p.rev : g > 0 ? g : null, netRevenueCalc: null, nOrders: p.orders, totalQty: p.units, blendedAOV: p.orders > 0 ? p.rev / p.orders : 0, blendedASP: p.units > 0 ? p.rev / p.units : 0, totalReturnPct: null,
    daily: (cur.prevDailyBySub?.[key] || []).map(r => ({ date: r.date, revenue: num(r.rev) })),
    regionRows: (cur.regionRowsBySub?.[key] || []).map(({ region, rev }) => ({ region, rev })), tierRows: (cur.tierRowsBySub?.[key] || []).map(({ tier, rev }) => ({ tier, rev })),
    skuRev, extras: {}, subRev: prevAll.subRev,
  }
}
