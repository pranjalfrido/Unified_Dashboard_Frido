// usage: node .laptop/_y_probe.mjs <route> <WxH> <evalfile.js> [clickTabName] [out.png]  -- evaluates the file's expression in the page and prints JSON
import { chromium } from 'playwright'
import fs from 'node:fs'
const [route, size, evalFile, tab, png] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', 'larger') })
const p = await ctx.newPage(); p.on('pageerror', e => console.log('PAGEERR', String(e.message).slice(0, 300))); await p.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await p.goto(`http://127.0.0.1:5240/${route}?as=admin`, { waitUntil: 'domcontentloaded' })
await p.waitForTimeout(+(process.env.WAIT||14000))
if (tab && tab !== '-') { await p.getByRole('tab', { name: tab, exact: true }).first().click(); await p.waitForTimeout(3000) }
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
const r = await p.evaluate(fs.readFileSync(evalFile, 'utf8'))
console.log(JSON.stringify(r, null, 1))
if (png) { await p.screenshot({ path: png }) }
await b.close()
