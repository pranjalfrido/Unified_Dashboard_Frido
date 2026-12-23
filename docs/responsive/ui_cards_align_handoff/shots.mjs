import { chromium } from 'playwright'
const [port, tag] = [process.argv[2], process.argv[3]]
const D = 'docs/responsive/ui_cards_align_handoff/'
const jobs = [
  ['pnl/all', 1440, 'section[aria-label="Margin vs size"]', `${tag}_margin_vs_size_1440`],
  ['sales/all', 1440, 'div.g2:has(.bs)', `${tag}_category_best_1440`],
  ['pnl/shopify', 390, 'svg[aria-label^="Margin matrix"]', `${tag}_matrix_phone_390`, 'card'],
  ['pnl/shopify', 1100, '[data-testid="matrix-fixes-v2"]', `${tag}_matrix_1100`],
]
const b = await chromium.launch()
for (const [route, w, sel, name, up] of jobs) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 1024, hasTouch: w < 1024, deviceScaleFactor: 1 })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const page = await ctx.newPage()
  await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  await page.goto(`http://127.0.0.1:${port}/${route}?as=admin`, { waitUntil: 'domcontentloaded' })
  await new Promise(r => setTimeout(r, 11000))
  let el = await page.$(sel)
  if (el && up) el = (await el.evaluateHandle(e => e.parentElement.parentElement)).asElement()
  if (el) { await el.scrollIntoViewIfNeeded(); await new Promise(r => setTimeout(r, 700)); await el.screenshot({ path: `${D}${name}.png` }); console.log('ok', name) } else console.log('MISSING', name)
  await ctx.close()
}
await b.close()
