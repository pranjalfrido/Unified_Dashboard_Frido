// node .laptop/_a_pt.mjs <port> <outDir>   phone 390x844 + tablet 768x1024, flag off/on, Sales + P&L, several tabs
import { chromium } from 'playwright'
import fs from 'node:fs'
const [port, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true })
const pause = ms => new Promise(r => setTimeout(r, ms))
const b = await chromium.launch()
const jobs = []
for (const [vp, W, H] of [['phone', 390, 844], ['tablet', 768, 1024]]) for (const flag of [0, 1]) for (const route of ['sales', 'pnl']) for (const tab of ['-', 'D2C', 'Offline', 'Amazon']) jobs.push({ vp, W, H, flag, route, tab })
async function run(j) {
  const ctx = await b.newContext({ viewport: { width: j.W, height: j.H }, deviceScaleFactor: 1 })
  await ctx.route(/supabase\.co|127\.0\.0\.1:9\//, r => r.abort())
  await ctx.addInitScript(([f]) => { if (f) localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1') }, [j.flag])
  const p = await ctx.newPage(); const CLOCK = new Date('2026-12-12T10:00:00+05:30'); await p.clock.install({ time: CLOCK })
  await p.goto(`http://127.0.0.1:${port}/${j.route}?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(9000)
  if (j.tab !== '-') { const t = p.locator('[role=tab],button.stab,button').filter({ hasText: new RegExp('^' + j.tab) }).first(); try { await t.click({ timeout: 4000 }); await pause(4000) } catch { } }
  await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
  await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' }); await pause(500)
  const full = await p.evaluate(() => { const e = [...document.querySelectorAll('*')].filter(x => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.clientWidth > 300).sort((a, c) => c.scrollHeight - a.scrollHeight)[0]; return e ? e.scrollHeight : 0 })
  await p.setViewportSize({ width: j.W, height: Math.min(6000, Math.max(j.H, full + 80)) }); await pause(1500)
  await p.screenshot({ path: `${out}/${j.vp}_f${j.flag}_${j.route}_${j.tab}.png` }); await ctx.close()
}
const q = [...jobs]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await run(q.shift()) }))
await b.close(); console.log('done', jobs.length)
