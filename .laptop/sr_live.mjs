// quick: node .laptop/sr_live.mjs route|tab  [route|tab ...] --w 1366 --h 768 [--shot dir]
import { chromium } from 'playwright'
import fs from 'node:fs'
import { measurePage } from './measure.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const W = +arg('w', 1366), H = +arg('h', 768), SHOT = arg('shot', null)
const items = process.argv.slice(2).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'))
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const x = await fetch('http://127.0.0.1:3001/api/product-cost', { method: 'POST', body: r.request().postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
await ctx.addInitScript(k => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, FLAG_KEY)
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
const pause = ms => new Promise(r => setTimeout(r, ms))
async function settle() { let last = '', same = 0; for (let i = 0; i < 40 && same < 3; i++) { await pause(1200); const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length); same = s === last ? same + 1 : 0; last = s } }
let cur = ''
for (const it of items) {
  const [route, tab] = it.split('|')
  if (route !== cur) { await page.goto(`http://127.0.0.1:5240/${route}?as=admin`, { waitUntil: 'domcontentloaded' }); await settle(); cur = route }
  if (tab) { await page.getByRole('tab', { name: tab, exact: true }).first().click(); await settle() }
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
  await page.clock.setFixedTime(new Date('2026-12-12T10:01:00+05:30'))
  const m = await measurePage(page)
  console.log(it, 'head', m.headlineCard?.height, 'lG', m.leftGutter, 'rG', m.rightGutter, 'maxEmpty', m.maxBottomEmpty, 'gaps', JSON.stringify([...new Set(m.verticalGaps.map(g => g.gap ?? g))].slice(0, 8)), 'ovf', m.overflowElements.filter(o => !o.scrollsOnPurpose && !o.ellipsis).length)
  if (SHOT) {
    fs.mkdirSync(SHOT, { recursive: true })
    const full = Math.min(16000, Math.max(H, Math.ceil(m.root.top + m.root.scrollHeight)))
    await page.setViewportSize({ width: W, height: full }); await pause(1200)
    await page.screenshot({ path: `${SHOT}/${it.replace(/[|/]/g, '_')}__${W}.png` })
    await page.setViewportSize({ width: W, height: H }); await pause(300)
  }
}
await b.close()
