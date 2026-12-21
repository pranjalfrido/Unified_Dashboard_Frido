// node .laptop/_fo_probe.mjs <port> <route> <outdir> : load route flag-off with fake clock, dump /api responses + full text of app-main
import { chromium } from 'playwright'
import fs from 'node:fs'
const [PORT, ROUTE, OUT] = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
await ctx.route(/supabase\.co|127\.0\.0\.1:9\//, r => r.abort())
const ON = process.env.FLAGON === '1'; await ctx.addInitScript(on => { const k = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'; if (on) { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) } else localStorage.removeItem(k) }, ON)
const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
let n = 0
page.on('response', async r => { const u = r.url(); if (!/\/api\//.test(u) || r.request().method() !== 'POST') return; try { const t = await r.text(); fs.writeFileSync(`${OUT}/r${String(n++).padStart(2,'0')}_${u.split('/api/')[1].split('?')[0]}.json`, JSON.stringify({ req: r.request().postData(), res: t })) } catch {} })
await page.goto(`http://127.0.0.1:${PORT}/${ROUTE}?as=admin`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(25000)
fs.writeFileSync(`${OUT}/text.txt`, await page.evaluate(() => document.querySelector('.app-main')?.innerText || document.body.innerText))
await b.close()
