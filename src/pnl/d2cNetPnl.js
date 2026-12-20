// P&L D2C net revenue under option C (docs/responsive/D2C_NET_RECONCILIATION.md): D2C net = MyFrido net + Mobility net, one
// calculation shared with Sales (api/_d2cNet.js). Pure functions, no React.
//  - withD2cChannelNet(data): the payload with chMap.Shopify.netRev and netRevenueCalc on the option-C basis. Idempotent: a cache
//    rebuilt after the change (api/bq.js applies the same helper) is returned as is; an older cache is corrected here by the same amount.
//  - d2cOverallRows(sh, subChannelMap): the D2C "Overall" Product P&L rows so that products add up to the channel net:
//    MyFrido rows keep the MyFrido net scale, Mobility rows carry the manager whitelist net (per Category::SubCategory).
import { netRevenueOf } from './pnlUtils.js'
import { shopifyNetScaleSums } from '../../api/_pnlAgg.js'
import { d2cChannelNet, d2cSubNet } from '../../api/_d2cNet.js'

const pick = v => ({ rev: v.rev || 0, excRev: v.excRev || 0, units: v.units || v.aspUnits || 0, returnUnits: v.returnUnits || 0, cancelRev: v.cancelRev || 0, codCancelRev: v.codCancelRev || 0, rtoRev: v.rtoRev || 0, cirRev: v.cirRev || 0, exchRev: v.exchRev || 0, returnRev: v.returnRev || 0 })

// The P&L payload may carry rows (static pnl-data*.json) or reductions (live pnl_detail): both go through shopifyNetScaleSums.
const pnlAgg = sh => want => shopifyNetScaleSums(sh, want)

export function withD2cChannelNet(data) {
  const sh = data?.shopify, cm = data?.chMap?.Shopify
  if (!sh || !cm) return data
  const d = d2cChannelNet(sh, data.subChannelMap, pnlAgg(sh))
  // inputs not loaded yet (fast phase) or no sub-channel data: leave the payload as it is
  if (!d || !d.reliable || !(d.net > 0)) return data
  const delta = d.net - (parseFloat(cm.netRev) || 0)
  if (Math.abs(delta) < 0.5) return data
  return { ...data, chMap: { ...data.chMap, Shopify: { ...cm, netRev: d.net } }, netRevenueCalc: (parseFloat(data.netRevenueCalc) || 0) + delta, d2cNetShift: delta }
}

// Row set for one D2C sub-channel key ('myfrido' | 'mobility') or all India rows (null), as { cat: { sc: row } }.
export function accumSubCat(sh, subChKey) {
  const out = {}
  Object.entries(sh.skuMap || {}).forEach(([cat, scMap]) => Object.entries(scMap).forEach(([sc, skuMap]) => Object.values(skuMap).forEach(v => {
    const rows = v.subChannelRows || {}
    const keys = subChKey ? (rows[subChKey] ? [subChKey] : []) : Object.keys(rows).filter(k => k !== 'shopify international')
    if (!keys.length) return
    if (!out[cat]) out[cat] = {}
    if (!out[cat][sc]) out[cat][sc] = { rev: 0, excRev: 0, units: 0, returnUnits: 0, cancelRev: 0, codCancelRev: 0, rtoRev: 0, cirRev: 0, exchRev: 0, returnRev: 0 }
    const acc = out[cat][sc]
    keys.forEach(k => { const r = rows[k]; acc.rev += r.rev || 0; acc.excRev += r.excRev || 0; acc.units += r.units || 0; acc.returnUnits += r.returnUnits || 0; acc.cancelRev += r.cancelRev || 0; acc.codCancelRev += r.codCancelRev || 0; acc.rtoRev += r.rtoRev || 0; acc.cirRev += r.cirRev || 0; acc.exchRev += r.exchRev || 0 })
  })))
  Object.keys(out).forEach(c => Object.keys(out[c]).forEach(s => { out[c][s] = pick(out[c][s]) }))
  return out
}

export function netOfRows(subCatData, netScale = 1, map = {}) {
  let gross = 0, excRev = 0, net = 0, returnRev = 0, units = 0
  Object.entries(subCatData || {}).forEach(([cat, scMap]) => Object.entries(scMap).forEach(([sc, d]) => {
    const r = netRevenueOf(d, sc, map, cat, netScale)
    gross += r.gross; excRev += r.excRev; units += r.units; returnRev += r.totalReturnRev; net += r.net
  }))
  return { gross, excRev, net, units, returnRev }
}

// The MyFrido scale factor: the Sales/shared-helper MyFrido net (api/_d2cNet.js d2cSubNet, the same number as the Sales sub-tab) over the
// same rows' raw net, so the P&L MyFrido rows add up to exactly the Sales MyFrido net. Without sub-channel data the former P&L
// reconciliation (resolved gross - returns) x row ex-GST ratio is used.
export function sub1Scale(sh, subCatData, variant, subChannelMap) {
  const raw = netOfRows(subCatData).net
  if (!(raw > 0)) return 1
  const sm = subChannelMap?.MyFrido
  if (sm) { const r = d2cSubNet(sh, 'MyFrido', sm, pnlAgg(sh)); if (r.reliable && r.net > 0) return r.net / raw }
  const { gross, totalReturnRev } = shopifyNetScaleSums(sh, variant)
  const gstRatio = gross > 0 ? 1 - (netOfRows(subCatData).excRev / gross) : 0
  return (gross - totalReturnRev) * (1 - gstRatio) / raw
}

// Whitelist (api/bq.js mobilityNetBySubCat, keyed by bare SubCategory) -> 'Category::SubCategory' keys against the rows of the view.
export function reconcileMobilityNet(mobilityNetBySubCat, subCatData) {
  const out = {}
  const scToCats = new Map()
  Object.entries(subCatData).forEach(([cat, scMap]) => Object.keys(scMap).forEach(sc => { if (!scToCats.has(sc)) scToCats.set(sc, []); scToCats.get(sc).push(cat) }))
  Object.entries(mobilityNetBySubCat || {}).forEach(([sc, val]) => {
    const cats = scToCats.get(sc)
    if (!cats || !cats.length) {
      const othersCat = Object.keys(subCatData).find(cat => subCatData[cat]?.Others) || 'Others'
      out[`${othersCat}::Others`] = (out[`${othersCat}::Others`] || 0) + val
    } else if (cats.length === 1) out[`${cats[0]}::${sc}`] = (out[`${cats[0]}::${sc}`] || 0) + val
    else {
      const g = cats.map(cat => subCatData[cat]?.[sc]?.rev || 0), tot = g.reduce((s, x) => s + x, 0)
      cats.forEach((cat, i) => { out[`${cat}::${sc}`] = (out[`${cat}::${sc}`] || 0) + (tot > 0 ? val * (g[i] / tot) : val / cats.length) })
    }
  })
  return out
}

// D2C Overall rows: { netScale (MyFrido factor, applies to every row without an override), override ('Cat::Sc' -> net of the whole row =
// Mobility whitelist net + MyFrido part at the MyFrido scale), net (sum of the rows) }.
export function d2cOverallRows(sh, subCatDataAll, subChannelMap) {
  const my = accumSubCat(sh, 'myfrido'), mob = accumSubCat(sh, 'mobility')
  const netScale = sub1Scale(sh, my, 'myfrido', subChannelMap)
  const wl = reconcileMobilityNet(sh.mobilityNetBySubCat, mob)
  const override = {}
  Object.entries(mob).forEach(([cat, scMap]) => Object.entries(scMap).forEach(([sc]) => {
    const key = `${cat}::${sc}`
    const mobPart = wl[key] != null ? wl[key] : 0 // not in the manager whitelist = no net (the whitelist total is the Mobility net)
    const myRow = my[cat]?.[sc]
    override[key] = mobPart + (myRow ? netRevenueOf(myRow, sc, {}, cat, netScale).net : 0)
  }))
  // whitelist keys that matched no Mobility row cannot attach to a row; carried so the table can show them as a reconciling amount
  const orphan = Object.entries(wl).filter(([k]) => override[k] == null).reduce((s, [, v]) => s + v, 0)
  const n = netOfRows(subCatDataAll, netScale, override)
  return { netScale, override, orphan, ...n }
}
