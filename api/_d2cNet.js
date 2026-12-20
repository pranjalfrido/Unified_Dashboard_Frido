// D2C net revenue = sum of its sub-channel nets (MyFrido + Mobility). ONE shared place, used by api/bq.js (the D2C channel net in chMap,
// so Sales headline, Overview and the Overall net all carry it) and by the client's sub-tab tiles (src/sales/desktop/channelView.js).
// Per sub-channel: net = (gross - resolved returns) x (ex-GST revenue / gross), the same formula the channel used as a whole;
// Mobility instead uses the manager-defined whitelist sum (subChannelMap.Mobility.netRev, api/bq.js mobilityNetCalc).
// Option C of docs/responsive/D2C_NET_RECONCILIATION.md. Pure, no BQ calls.
import { resolvedAggWhere } from './_resolvedAgg.js'

const num = v => parseFloat(v) || 0

// Net of one D2C sub-channel. sub = 'MyFrido' | 'Mobility'; sm = subChannelMap[sub]; shopify = the Shopify block (resolvedDailySKU rows or the shipped reduction).
export function d2cSubNet(shopify, sub, sm = {}) {
  const want = String(sub).toLowerCase()
  const agg = resolvedAggWhere(shopify || {}, r => r.subChannel === want, ['bySubChannel', want])
  let net
  if (sub === 'Mobility' && sm.netRev != null) net = num(sm.netRev)
  else if (agg.gross > 0) net = (agg.gross - agg.totalReturnRev) * (num(sm.excRev) / agg.gross)
  else net = num(sm.netCalc?.netRev)
  return { net, agg }
}

// D2C channel net = sum over the sub-channels in subChannelMap. Returns null when there is nothing to sum (the channel formula then stays).
export function d2cChannelNet(shopify, subChannelMap) {
  const keys = Object.keys(subChannelMap || {})
  if (!keys.length) return null
  const bySub = {}; let net = 0
  for (const k of keys) { bySub[k] = d2cSubNet(shopify, k, subChannelMap[k]).net; net += bySub[k] }
  return { net, bySub }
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
