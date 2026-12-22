import { chromium } from 'playwright'
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
const page = await ctx.newPage(); await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await page.goto('http://127.0.0.1:5240/customer-support?as=admin', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14000)
const r = await page.evaluate(() => { const d = document.querySelector('.xu-det'); const trs = [...d.querySelectorAll('tbody tr')]; return { n: trs.length, hs: [...new Set(trs.map(t => Math.round(t.getBoundingClientRect().height)))], cells: [...new Set([...d.querySelectorAll('tbody td')].map(t => Math.round(t.getBoundingClientRect().height)))], th: [...new Set([...d.querySelectorAll('thead th')].map(t => Math.round(t.getBoundingClientRect().height)))], html: d.querySelector('tbody td')?.outerHTML.slice(0, 300) } })
console.log(JSON.stringify(r)); await b.close()
