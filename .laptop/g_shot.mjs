// node .laptop/g_shot.mjs <route> <out.png> [--vp 1366x768] [--dpr 1] [--tab Name] [--full] [--scale compact] [--click "text"] [--wait 11000] [--sel css]
import { chromium } from 'playwright'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const [W, H] = arg('vp', '1366x768').split('x').map(Number), DPR = +arg('dpr', '1'), SCALE = arg('scale', 'compact')
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch(`http://127.0.0.1:3001/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [SCALE])
const p = await ctx.newPage(); const CLOCK = new Date('2026-12-12T10:00:00+05:30'); await p.clock.install({ time: CLOCK })
const pause = ms => new Promise(r => setTimeout(r, ms))
await p.goto(`http://127.0.0.1:${arg('port','5240')}/${process.argv[2]}?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(+arg('wait', 11000))
if (arg('tab')) { await p.getByRole('tab', { name: arg('tab'), exact: true }).first().click(); await pause(4000) }
if (arg('click')) { await p.getByText(arg('click'), { exact: true }).first().click(); await pause(2500) }
await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' }); await pause(600)
if (arg('sel')) { const el = p.locator(arg('sel')).first(); await el.scrollIntoViewIfNeeded(); await pause(500); await el.screenshot({ path: process.argv[3] }) }
else if (process.argv.includes('--full')) { const full = await p.evaluate(() => { const e = [...document.querySelectorAll('*')].filter(x => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.clientWidth > 600).sort((a, c) => c.scrollHeight - a.scrollHeight)[0]; return e ? e.scrollHeight : 0 }); await p.setViewportSize({ width: W, height: Math.min(8000, Math.max(H, Math.round(full * 0.76) + 120)) }); await pause(1500); await p.screenshot({ path: process.argv[3] }) }
else await p.screenshot({ path: process.argv[3] })
await b.close()
