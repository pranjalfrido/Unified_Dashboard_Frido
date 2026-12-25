// Laptop (1440) vs phone (390): the Actions panel must list the same action ids on every page.
// Read-only, cached API (port 3020), fake clock 12 Dec 2026. Usage: node scripts/actions-parity/ids.mjs [port=5491] [outDir for open screenshots]
import { chromium } from 'playwright'
import fs from 'node:fs'
const PORT = process.argv[2] || '5491', OUT = process.argv[3] || ''
const summary = fs.readFileSync('public/actions-summary.json', 'utf8')
const PAGES = [['overview', 'overview'], ['sales', 'sales/all'], ['inventory', 'inventory/inventory_health'], ['logistics', 'logistics/performance_analytics'], ['logistics-cost', 'logistics/cost'], ['pnl', 'pnl/all'], ['ads', 'ads'], ['customer', 'customer'], ['support', 'customer-support']]
const b = await chromium.launch(); const sleep = ms => new Promise(r => setTimeout(r, ms))
async function ids(route, w, shot) {
  const small = w < 1024
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: small, hasTouch: small })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  await ctx.route(/\/api\/actions-summary/, r => r.fulfill({ status: 200, contentType: 'application/json', body: summary }))
  const page = await ctx.newPage()
  await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  await page.goto(`http://127.0.0.1:${PORT}/${route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await sleep(35000) // page data + the idle load of the previous period's detail
  const btn = page.locator(small ? '[data-testid="actions-chip"]' : '[data-testid="actions-button"]')
  let out = null
  if (await btn.count()) {
    await btn.first().click(); await sleep(900)
    if (shot) await page.screenshot({ path: shot })
    for (let i = 0; i < 12; i++) { const m = page.locator('[data-testid="apn-more"]'); if (!(await m.count())) break; await m.first().click(); await sleep(150) }
    out = await page.$$eval('[data-testid="action-row"]', els => els.map(e => e.getAttribute('data-action-id')))
  }
  await ctx.close(); return out
}
let bad = 0
await Promise.all(PAGES.map(async ([id, route]) => {
  const [lap, ph] = await Promise.all([ids(route, 1440, OUT && ['overview', 'sales'].includes(id) ? `${OUT}/${id}_1440_open.png` : ''), ids(route, 390, OUT && ['overview', 'sales'].includes(id) ? `${OUT}/${id}_390_open.png` : '')])
  const L = new Set(lap || []), P = new Set(ph || [])
  const onlyL = [...L].filter(x => !P.has(x)), onlyP = [...P].filter(x => !L.has(x))
  const ok = !onlyL.length && !onlyP.length
  if (!ok) bad++
  console.log(`${ok ? 'SAME' : 'DIFF'} ${id}: laptop ${lap ? lap.length : 'no button'}, phone ${ph ? ph.length : 'no button'}${ok ? '' : ` | only laptop: ${onlyL.join(',')} | only phone: ${onlyP.join(',')}`}`)
}))
await b.close(); process.exit(bad ? 1 : 0)
