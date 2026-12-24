import { chromium } from 'playwright'
import fs from 'node:fs'
const [port, out] = process.argv.slice(2)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await page.goto(`http://127.0.0.1:${port}/sales/shopify/return_analysis?as=admin`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(13000)
const t = await page.evaluate(() => [...document.querySelectorAll('section')].map(s => s.innerText).join('\n#####\n'))
fs.writeFileSync(out, t); console.log(t.length)
await b.close()
