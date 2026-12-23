import { chromium } from 'playwright'
const [port, route, w, out] = [process.argv[2], process.argv[3], +process.argv[4], process.argv[5]]
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 1024, hasTouch: w < 1024 })
await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await page.goto(`http://127.0.0.1:${port}/${route}?as=admin`, { waitUntil: 'domcontentloaded' })
await new Promise(r => setTimeout(r, 11000))
const info = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="matrix-fixes-v2"]') || document.querySelector('.mx-box')
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const cards = [...el.querySelectorAll(':scope > .card')].map(c => Math.round(c.getBoundingClientRect().height))
  const box = el.querySelector('.mx-box')?.getBoundingClientRect()
  const sv = el.querySelector('svg')?.getBoundingClientRect()
  const rows = el.querySelectorAll('.fx-row').length
  return { cards, box: box && [Math.round(box.width), Math.round(box.height)], sv: sv && [Math.round(sv.width), Math.round(sv.height)], rows }
})
console.log(JSON.stringify(info))
if (info) { await new Promise(r => setTimeout(r, 800)); const el = await page.$('[data-testid="matrix-fixes-v2"]'); if (el) await el.screenshot({ path: out }) }
await b.close()
