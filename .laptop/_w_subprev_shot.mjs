// node .laptop/_w_subprev_shot.mjs <old|filled> <out dir>   (filled needs SUBPREV_FIXTURE=<file>); D2C MyFrido at 1366: headline, movers, what-sold, where cards
import fs from 'node:fs'
import { chromium, openPage, pause, VPS } from './_t2lib.mjs'
const mode = process.argv[2], out = process.argv[3]; fs.mkdirSync(out, { recursive: true })
const b = await chromium.launch()
const KEYS = ['prevBySub', 'prevDailyBySub', 'catPrevBySub', 'subCatPrevBySub', 'skuPrevBySub', 'stateMapBySub', 'cityRowsBySub', 'regionRowsBySub', 'tierRowsBySub']
let fx = null
if (mode === 'filled') { const sh = JSON.parse(fs.readFileSync(process.env.SUBPREV_FIXTURE, 'utf8')).shopify; fx = Object.fromEntries(KEYS.map(k => [k, sh[k]])) }
// both the static cut and the /api/bq answers get the synthetic fields on their shopify block
const merge = o => { if (fx && o && o.shopify && typeof o.shopify === 'object') Object.assign(o.shopify, fx); return o }
const hook = fx ? (page => {
  page.context().route(/\/sales-data\.json(\?|$)/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: JSON.stringify(merge(await x.json())) }) })
  page.context().route(/\/api\/bq(\?|$)/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: JSON.stringify(merge(await x.json())) }) })
}) : null
const { ctx, page } = await openPage(b, 'sales/shopify/myfrido', VPS.s1366, { hook })
await pause(3000)
await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
for (const [n, sel] of [['head', '.sv2 > .card:first-of-type'], ['movers', '.card.mv'], ['where', 'section[aria-label="Where"], .sv2 .card:has(h3:text-matches("Where"))']]) { const e = page.locator(sel).first(); if (await e.count()) { await e.scrollIntoViewIfNeeded(); await e.screenshot({ path: `${out}/${mode}_${n}.png` }) } }
const txt = await page.evaluate(() => document.querySelector('.sv2').innerText)
fs.writeFileSync(`${out}/${mode}.txt`, txt)
console.log(mode, 'errs', page.errs, txt.length)
await ctx.close(); await b.close()
