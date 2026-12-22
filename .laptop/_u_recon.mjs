// D2C net reconciliation: runs the real aggregation code (src/sales/desktop/channelView.js) on the payload the Sales page holds.
// node .laptop/_u_recon.mjs <route e.g. sales/shopify> -> prints JSON
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const route = process.argv[2] || 'sales/shopify'
const b = await chromium.launch()
const { ctx, page } = await openPage(b, route, VPS.s1366)
for (let i = 0; i < 40; i++) {
  const ok = await page.evaluate(() => { const el = document.querySelector('.sv2'); if (!el) return false; const key = Object.keys(el).find(k => k.startsWith('__reactFiber$')); let f = el[key]; while (f) { const p = f.memoizedProps; if (p && p.data && p.data.subChannelMap && p.filters) return !!(p.data.shopify?.resolvedDailySKU?.length); f = f.return } return false })
  if (ok) break; await pause(1500)
}
const out = await page.evaluate(async () => {
  const el = document.querySelector('.sv2'); const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'))
  let f = el[key], data = null, filters = null
  while (f) { const p = f.memoizedProps; if (p && p.data && p.data.subChannelMap && p.filters) { data = p.data; filters = p.filters; break } f = f.return }
  if (!data) return { err: 'no data' }
  const m = await import('/src/sales/desktop/channelView.js')
  const ra = await import('/api/_resolvedAgg.js')
  const aggs = Object.fromEntries(['myfrido', 'mobility'].map(w => { const a = ra.resolvedAggWhere(data.shopify || {}, r => r.subChannel === w, ['bySubChannel', w]); return [w, { gross: a.gross, ret: a.totalReturnRev, cancel: a.cancel, rto: a.rto, cir: a.cir, exch: a.exchange, ret2: a.return }] }))
  const subRows = [...new Set((data.shopify?.resolvedDailySKU || []).map(r => r.subChannel))]
  const subGross = {}; for (const r of data.shopify?.resolvedDailySKU || []) subGross[r.subChannel] = (subGross[r.subChannel] || 0) + (r.gross || 0)
  const subs = ['MyFrido', 'Mobility']
  const tot = {}; for (const s of subs) tot[s] = m.d2cSubTotals(data, s)
  const ent = m.entityRows(data, 'shopify', {}).rows
  const ch = m.channelTotals(data, 'shopify')
  const view = m.channelView(data, 'shopify', { sub: null, d2cSub: null })
  const sm = data.subChannelMap
  const smv = Object.fromEntries(Object.entries(sm).map(([k, v]) => [k, { rev: v.rev, excRev: v.excRev, netRev: v.netRev, orders: v.orders, qty: v.qty, nc: v.netCalc && Object.fromEntries(Object.entries(v.netCalc).filter(([, x]) => typeof x !== 'object')) }]))
  const cm = data.chMap?.D2C || data.chMap?.Shopify || null
  const cmKeys = Object.keys(data.chMap || {})
  const sh = data.shopify || {}
  return { filters: { start: filters.start, end: filters.end }, tot, ent: ent.map(r => ({ n: r.name, gross: r.value, net: r.net, ret: r.returnPct, o: r.orders })), ch, viewNet: view.netRevenueCalc, viewRev: view.totalRev, smv, cmKeys, chMapShopify: data.chMap?.Shopify, shNetCalc: sh.netCalc && Object.fromEntries(Object.entries(sh.netCalc).filter(([, x]) => typeof x !== 'object')), shResolved: sh.resolvedAgg && Object.fromEntries(Object.entries(sh.resolvedAgg).filter(([, x]) => typeof x !== 'object')), notIntl: sh.resolvedAgg?.notIntl, subKeys: Object.keys(sm), aggs, subRows, subGross, chMapAll: data.chMap?.Shopify, overrideInfo: { mobNetRev: sm.Mobility?.netRev, mobNcNet: sm.Mobility?.netCalc?.netRev } }
})
console.log(JSON.stringify(out, null, 1))
await ctx.close(); await b.close()
