// D2C net before / after option C on the payload the Sales page holds (cached range). node .laptop/_w_d2cnet.mjs -> JSON
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const b = await chromium.launch()
const { ctx, page } = await openPage(b, 'sales/shopify', VPS.s1366)
for (let i = 0; i < 40; i++) {
  const ok = await page.evaluate(() => { const el = document.querySelector('.sv2'); if (!el) return false; const key = Object.keys(el).find(k => k.startsWith('__reactFiber$')); let f = el[key]; while (f) { const p = f.memoizedProps; if (p && p.data && p.data.subChannelMap && p.filters) return true; f = f.return } return false })
  if (ok) break; await pause(1500)
}
const out = await page.evaluate(async () => {
  const el = document.querySelector('.sv2'); const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'))
  let f = el[key], data = null, filters = null
  while (f) { const p = f.memoizedProps; if (p && p.data && p.data.subChannelMap && p.filters) { data = p.data; filters = p.filters; break } f = f.return }
  const m = await import('/src/sales/desktop/channelView.js'), n = await import('/api/_d2cNet.js')
  const sum = c => Object.values(c).reduce((s, v) => s + (v.netRev || 0), 0)
  const cr = x => +(x / 1e7).toFixed(4)
  const tiles = Object.fromEntries(['MyFrido', 'Mobility'].map(s => [s, cr(m.d2cSubTotals(data, s).net)]))
  const ent = m.entityRows(data, 'shopify', {}).rows
  const before = { headline: cr(data.chMap.Shopify.netRev), overall: cr(data.netRevenueCalc), chMapSum: cr(sum(data.chMap)), gross: cr(data.chMap.Shopify.rev) }
  const chMap2 = JSON.parse(JSON.stringify(data.chMap)); const ap = n.applyD2cSubChannelNet(chMap2, data.shopify, data.subChannelMap)
  const after = { headline: cr(chMap2.Shopify.netRev), overall: cr(data.netRevenueCalc - data.chMap.Shopify.netRev + chMap2.Shopify.netRev), chMapSum: cr(sum(chMap2)) }
  const rawDelta = chMap2.Shopify.netRev - data.chMap.Shopify.netRev
  const channels = Object.fromEntries(Object.entries(data.chMap).map(([k, v]) => [k, { net: cr(v.netRev || 0), pctGross: v.rev > 0 ? +((v.netRev / v.rev) * 100).toFixed(1) : null }]))
  return { range: [filters.start, filters.end], tiles, tableRows: ent.map(r => [r.name, cr(r.net)]), tableTotal: cr(ent.reduce((s, r) => s + r.net, 0)), before, after, deltaRupees: Math.round(rawDelta), channels, bySub: Object.fromEntries(Object.entries(ap ? n.d2cChannelNet(data.shopify, data.subChannelMap).bySub : {}).map(([k, v]) => [k, cr(v)])), pctReturn: m.viewReturnPct(data, 'shopify', {}) }
})
console.log(JSON.stringify(out, null, 1))
await ctx.close(); await b.close()
