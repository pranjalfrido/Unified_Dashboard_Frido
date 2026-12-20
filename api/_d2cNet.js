// D2C net revenue = sum of its sub-channel nets (MyFrido + Mobility). ONE shared place, used by api/bq.js (the D2C channel net in chMap,
// so Sales headline, Overview and the Overall net all carry it) and by the client's sub-tab tiles (src/sales/desktop/channelView.js).
// Per sub-channel: net = (gross - resolved returns) x (ex-GST revenue / gross), the same formula the channel used as a whole;
// Mobility instead uses the manager-defined whitelist sum (subChannelMap.Mobility.netRev, api/bq.js mobilityNetCalc).
// Option C of docs/responsive/D2C_NET_RECONCILIATION.md. Pure, no BQ calls.
import { resolvedAggWhere } from './_resolvedAgg.js'

const num = v => parseFloat(v) || 0

// Net of one D2C sub-channel. sub = 'MyFrido' | 'Mobility'; sm = subChannelMap[sub]; shopify = the Shopify block (resolvedDailySKU rows or the shipped reduction).
// aggFn (optional): where the resolved gross / returns come from when the payload carries reductions instead of rows (the P&L's pnl_detail
// phase: api/_pnlAgg.js shopifyNetScaleSums). Same formula either way. reliable = false when the inputs are absent (net then falls back to netCalc).
export function d2cSubNet(shopify, sub, sm = {}, aggFn) {
  const want = String(sub).toLowerCase()
  const agg = aggFn ? aggFn(want) : resolvedAggWhere(shopify || {}, r => r.subChannel === want, ['bySubChannel', want])
  let net, reliable = true
  if (sub === 'Mobility' && sm.netRev != null) net = num(sm.netRev)
  else if (agg.gross > 0) net = (agg.gross - agg.totalReturnRev) * (num(sm.excRev) / agg.gross)
  else { net = num(sm.netCalc?.netRev); reliable = false }
  return { net, agg, reliable }
}

// D2C channel net = sum over the sub-channels in subChannelMap. Returns null when there is nothing to sum (the channel formula then stays).
export function d2cChannelNet(shopify, subChannelMap, aggFn) {
  const keys = Object.keys(subChannelMap || {})
  if (!keys.length) return null
  const bySub = {}; let net = 0, reliable = true
  for (const k of keys) { const r = d2cSubNet(shopify, k, subChannelMap[k], aggFn); bySub[k] = r.net; net += r.net; if (!r.reliable) reliable = false }
  return { net, bySub, reliable }
}

// Sets chMap.Shopify.netRev to the sub-channel sum. Returns { before, after } or null if not applied.
export function applyD2cSubChannelNet(chMap, shopify, subChannelMap) {
  if (!chMap?.Shopify) return null
  const d = d2cChannelNet(shopify, subChannelMap)
  if (!d || !(d.net > 0)) return null
  const before = num(chMap.Shopify.netRev)
  chMap.Shopify.netRev = d.net
  return { before, after: d.net }
}

// ---- Mobility whitelist guard (desktop Sales + P&L, no SQL change) ----
// The Mobility net is the manager whitelist sum (shopify.mobilityNetBySubCat: net per SubCategory for the whitelisted order / payment
// statuses). A product (SubCategory) that sold on Mobility but has no entry there carries Mobility gross and NO Mobility net (net stays 0,
// as before). This returns those products so Sales and the P&L can show them instead of hiding them. One place, pure, no BQ calls.
// Input: the Shopify block of the payload (skuMap with per-SKU subChannelRows.mobility, mobilityNetBySubCat).
// Output: { items: [{ key: 'Category::SubCategory', category, subCategory, gross }], count, gross, reliable }.
// reliable = false when the whitelist map or the row detail is not in the payload (nothing can be said, so nothing is flagged).
export const MOBILITY_NOT_LISTED_LABEL = 'Not on Mobility list'
export const MOBILITY_NOT_LISTED_TIP = 'Net is 0 until the product is added to the Mobility list'
export const mobilityNotListedPill = n => `${n} ${n === 1 ? 'product' : 'products'} not on Mobility list`

export function mobilityNotListed(shopify) {
  const wl = shopify?.mobilityNetBySubCat, skuMap = shopify?.skuMap
  if (!wl || typeof wl !== 'object' || !skuMap || typeof skuMap !== 'object') return { items: [], count: 0, gross: 0, reliable: false }
  const acc = {}
  for (const [cat, scMap] of Object.entries(skuMap)) for (const [sc, skus] of Object.entries(scMap || {})) {
    if (Object.prototype.hasOwnProperty.call(wl, sc)) continue
    for (const e of Object.values(skus || {})) {
      const rev = num(e?.subChannelRows?.mobility?.rev)
      if (rev <= 0) continue
      const key = `${cat}::${sc}`
      acc[key] = acc[key] || { key, category: cat, subCategory: sc, gross: 0 }
      acc[key].gross += rev
    }
  }
  const items = Object.values(acc).filter(i => i.gross > 0).sort((a, b) => b.gross - a.gross)
  return { items, count: items.length, gross: items.reduce((s, i) => s + i.gross, 0), reliable: true }
}

// key -> gross, for the row lookups in the tables
export const mobilityNotListedMap = r => Object.fromEntries((r?.items || []).map(i => [i.key, i.gross]))
