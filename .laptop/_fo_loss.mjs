import { chromium } from 'playwright'
import fs from 'node:fs'
const [PORT, OUT] = process.argv.slice(2)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.route(/supabase\.co|127\.0\.0\.1:9\//, r => r.abort())
await ctx.addInitScript(() => { localStorage.removeItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1') })
const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await page.goto(`http://127.0.0.1:${PORT}/ads/D2C?as=admin`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(25000)
await page.getByText('Spending at a loss', { exact: true }).first().click()
await page.waitForTimeout(2500)
const t = await page.evaluate(() => document.querySelector('.app-main').innerText)
fs.writeFileSync(OUT, t); await b.close()
