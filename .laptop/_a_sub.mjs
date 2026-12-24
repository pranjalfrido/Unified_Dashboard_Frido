// node .laptop/_a_sub.mjs <route> <outPrefix> <channelTab> [subTab] [--port 5240] [--vp 1366x768] [--dpr 1] [--full]
import { chromium } from 'playwright'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const [route, out, tab, sub] = process.argv.slice(2).filter(a => !a.startsWith('--') && !/^\d+(x\d+)?(\.\d+)?$/.test(a))
const [W, H] = arg('vp', '1366x768').split('x').map(Number), DPR = +arg('dpr', '1')
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', 'compact') })
await ctx.route(/\/api\/bq/, async r => { const resp = await r.fetch(); let j; try { j = await resp.json() } catch { return r.fulfill({ response: resp }) } if (process.argv.includes('--est') && j) { for (const k of ['flipkart','myntra']) if (j[k]) { j[k].estimatedDays = 4; j[k].latestRealDate = '2026-12-07' } } r.fulfill({ response: resp, json: j }) })
const p = await ctx.newPage(); const errs = []; p.on('response', r => { if (r.status() >= 500) errs.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 90) + ' ' + (r.request().postData() || '').slice(0, 200)) }); p.on('pageerror', e => errs.push(String(e).slice(0, 200))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)) })
const CLOCK = new Date('2026-12-12T10:00:00+05:30'); await p.clock.install({ time: CLOCK })
const pause = ms => new Promise(r => setTimeout(r, ms))
await p.goto(`http://127.0.0.1:${arg('port', '5240')}/${route}?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(+arg('wait', 11000))
if (tab && tab !== '-') { await p.locator('[role=tab],button.stab').filter({ hasText: new RegExp('^' + tab + '$') }).first().click(); await pause(4500) }
for (const sb of (sub && sub !== '-' ? sub.split(',') : [])) { await p.locator('.sr [role=tab]').filter({ hasText: new RegExp('^' + sb + '$') }).first().click(); await pause(4500); console.log(sb, 'body has error:', await p.evaluate(() => /could not load/i.test(document.body.innerText))) }
await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' }); await pause(600)
if (process.argv.includes('--full')) { const full = await p.evaluate(() => { const e = [...document.querySelectorAll('*')].filter(x => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.clientWidth > 600).sort((a, c) => c.scrollHeight - a.scrollHeight)[0]; return e ? e.scrollHeight : 0 }); await p.setViewportSize({ width: W, height: Math.min(9000, Math.max(H, Math.round(full * 1.0) + 120)) }); await pause(2500) }
await p.screenshot({ path: out + '.png' }); console.log(await p.evaluate(() => [...document.querySelectorAll('[role=tab],button.stab')].map(e => e.textContent.trim()).join(' | ')))
const txt = await p.evaluate(() => [...document.querySelectorAll('section.card, .card')].map(c => ({ aria: c.getAttribute('aria-label') || c.querySelector('h3')?.textContent || '', text: c.innerText.replace(/\s+/g, ' ').slice(0, 700) })))
import fs from 'node:fs'; fs.writeFileSync(out + '.json', JSON.stringify({ errs, cards: txt }, null, 1))
console.log(out, 'errs', errs.length, errs.slice(0, 3))
await b.close()
