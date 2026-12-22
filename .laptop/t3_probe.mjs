// node .laptop/t3_probe.mjs <route> <vp> <dpr> <js-file-or-expr> [--scale compact|larger] [--tab X] [--shot out.png --sel css]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const [W, H] = process.argv[3].split('x').map(Number), DPR = +process.argv[4]
const code = fs.existsSync(process.argv[5]) ? fs.readFileSync(process.argv[5], 'utf8') : process.argv[5]
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [arg('scale', 'larger')])
const p = await ctx.newPage(); const CLOCK = new Date('2026-12-12T10:00:00+05:30'); await p.clock.install({ time: CLOCK })
const pause = ms => new Promise(r => setTimeout(r, ms))
await p.goto(`http://127.0.0.1:5240/${process.argv[2]}?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(11000)
if (arg('tab')) { await p.getByRole('tab', { name: arg('tab'), exact: true }).first().click(); await pause(4000) }
await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000)); await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' }); await pause(500)
if (arg('shot')) { const el = p.locator(arg('sel')).first(); await el.scrollIntoViewIfNeeded(); await pause(400); await el.screenshot({ path: arg('shot') }) }
console.log(JSON.stringify(await p.evaluate(code), null, 1))
await b.close()
