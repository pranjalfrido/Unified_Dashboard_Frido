// node .laptop/_w_inbox_docs.mjs <port> <outdir>: Inbox (/feedback) and Documents (/documents) at 390 and 768, new-layout flag off and on (png only, for base-vs-head pixel diff)
import fs from 'node:fs'
import { chromium } from 'playwright'
const [port, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true })
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1', CLOCK = new Date('2026-12-12T10:00:00+05:30')
const pause = ms => new Promise(r => setTimeout(r, ms))
const b = await chromium.launch()
for (const [W, H] of [[390, 844], [768, 1024]]) for (const flag of [false, true]) for (const route of ['feedback', 'documents']) {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  await ctx.route(/supabase\.co|\/api\/feedback/, r => r.abort())
  await ctx.addInitScript(([k, on]) => { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, [FLAG_KEY, flag])
  const page = await ctx.newPage(); await page.clock.install({ time: CLOCK })
  await page.goto(`http://127.0.0.1:${port}/${route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await pause(6000); await page.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' }); await pause(500)
  const len = await page.evaluate(() => document.body.innerText.length)
  await page.screenshot({ path: `${out}/${route}_${W}${flag ? '_flag' : ''}.png`, fullPage: true }); console.log(route, W, flag, 'textlen', len)
  await ctx.close()
}
await b.close()
