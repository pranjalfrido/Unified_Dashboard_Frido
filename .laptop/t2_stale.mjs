// Preview round T2 F1/F3 check: inv-data-*.json made stale (asOf 25 h before the fake clock) and POST /api/inventory answered with 500
// (what the preview does without the DB env var). New layout: Health / Sales & allocation / Inward must show the stale snapshot with an inline note, no "API error".
// Usage: node .laptop/t2_stale.mjs [--flagoff]   (needs Vite :5240 and the cached data server :3020)
import { chromium } from 'playwright'
const PORT = 5240, FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const flagOn = !process.argv.includes('--flagoff')
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
let invCalls = 0
await ctx.route(/\/inv-data-\d+d\.json/, async r => {
  const resp = await r.fetch(); const j = await resp.json()
  j.asOf = new Date(new Date('2026-12-12T10:00:00+05:30').getTime() - 25 * 3600e3).toISOString()
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) })
})
await ctx.route(/\/api\/inventory(\?|$)/, r => { if (r.request().method() === 'POST') { invCalls++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"No database URL configured"}' }) } return r.fallback() })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/cogs-monthly(\?|$)/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"rows":[]}' }))
await ctx.addInitScript(([k, on]) => { if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, [FLAG_KEY, flagOn])
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
const out = {}
for (const [id, route] of [['health', 'inventory/inventory_health'], ['sales', 'inventory/sales_allocation'], ['inward', 'inventory/inward']]) {
  await page.goto(`http://127.0.0.1:${PORT}/${route}?as=admin`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(14000)
  const t = await page.evaluate(() => document.body.innerText)
  out[id] = {
    apiError: /API error/.test(t), note: (t.match(/Showing data from[^\n]*/) || [null])[0], invPosts: invCalls,
    avoidable: id === 'sales' ? (t.match(/Avoidable[\s\S]{0,60}/) || [null])[0] : undefined,
  }
  await page.screenshot({ path: `C:/wt-revamp-baseline/laptop/t2_stale_${id}${flagOn ? '' : '_flagoff'}.png` })
}
console.log(JSON.stringify(out, null, 1))
await browser.close()
