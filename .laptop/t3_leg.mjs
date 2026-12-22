// quick DOM query: node .laptop/q.mjs <route> <w> <h> "<js expression run in page>" [tab-name]
import { chromium } from 'playwright'
const [route, W, H, outpng, tab] = process.argv.slice(2)
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: +W, height: +H }, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const x = await fetch('http://127.0.0.1:3001/api/product-cost', { method: 'POST', body: r.request().postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
await ctx.addInitScript(k => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, FLAG_KEY)
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
const pause = ms => new Promise(r => setTimeout(r, ms))
await page.goto(`http://127.0.0.1:5240/${route}?as=admin`, { waitUntil: 'domcontentloaded' })
let last = '', same = 0; for (let i = 0; i < 50 && same < 3; i++) { await pause(1200); const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length); same = s === last ? same + 1 : 0; last = s }
if (tab) { await page.getByRole('tab', { name: tab, exact: true }).first().click(); await pause(3000) }
await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })

await page.getByRole('tab', { name: 'Leg', exact: true }).first().click(); await pause(1500)
const card = page.locator('.card-hoverable', { has: page.getByRole('tab', { name: 'Leg', exact: true }) }).first()
await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: outpng })
await b.close()
