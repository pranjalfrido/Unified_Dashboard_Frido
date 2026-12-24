// Writes a copy of public/sales-data.json with SYNTHETIC per-D2C-sub-channel previous-period and geo fields (the cached file predates them).
// node .laptop/_w_subprev_fixture.mjs <out.json>   -> use with SUBPREV_FIXTURE=<out.json> in capture.mjs / a probe. Numbers are scaled copies, for layout only.
import fs from 'node:fs'
const d = JSON.parse(fs.readFileSync('public/sales-data.json', 'utf8')), sh = d.shopify
const tot = Object.values(d.subChannelMap).reduce((a, v) => a + v.rev, 0)
const out = { prevBySub: {}, prevDailyBySub: {}, catPrevBySub: {}, subCatPrevBySub: {}, skuPrevBySub: {}, stateMapBySub: {}, cityRowsBySub: {}, regionRowsBySub: {}, tierRowsBySub: {} }
for (const [k, v] of Object.entries(d.subChannelMap)) {
  const key = k.toLowerCase(), share = v.rev / tot, f = share * 0.9
  out.prevBySub[key] = { rev: v.rev * 0.9, excRev: (v.excRev || 0) * 0.9, orders: Math.round(v.orders * 0.92), units: Math.round((v.qty || v.orders) * 0.92) }
  out.prevDailyBySub[key] = (sh.prevDaily || []).map(x => ({ date: x.date, rev: x.rev * f }))
  out.catPrevBySub[key] = Object.fromEntries(Object.entries(sh.catPrevMap || {}).map(([c, r]) => [c, r * f]))
  out.subCatPrevBySub[key] = Object.fromEntries(Object.entries(sh.subCatPrevMap || {}).map(([c, r]) => [c, r * f]))
  out.skuPrevBySub[key] = Object.fromEntries(Object.entries(sh.skuPrevMap || {}).map(([c, m]) => [c, Object.fromEntries(Object.entries(m).map(([sc, ss]) => [sc, Object.fromEntries(Object.entries(ss).map(([sku, r]) => [sku, r * f]))]))]))
  out.stateMapBySub[key] = Object.fromEntries(Object.entries(sh.stateMap || {}).map(([s, x]) => [s, { ...x, rev: x.rev * share, orders: Math.round(x.orders * share), units: Math.round((x.units || 0) * share), cities: { size: 1 }, rtoOrders: 0, returnRev: 0 }]))
  out.cityRowsBySub[key] = (sh.cityRows || []).map(x => ({ ...x, rev: x.rev * share, orders: Math.round(x.orders * share) }))
  out.regionRowsBySub[key] = (sh.regionRows || []).map(x => ({ ...x, rev: x.rev * share, orders: Math.round(x.orders * share) }))
  out.tierRowsBySub[key] = (sh.tierRows || []).map(x => ({ ...x, rev: x.rev * share, orders: Math.round(x.orders * share) }))
}
Object.assign(sh, out)
fs.writeFileSync(process.argv[2], JSON.stringify(d))
console.log('subs', Object.keys(out.prevBySub))
