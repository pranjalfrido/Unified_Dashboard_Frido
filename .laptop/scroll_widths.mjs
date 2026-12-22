// A5: width of every visible scrollbar (offsetWidth - clientWidth / offsetHeight - clientHeight) per page. Usage: node .laptop/scroll_widths.mjs <vp> <dpr> <scale> <route[,route]>
import { chromium } from 'playwright'
const [vp, dpr, sc, routes] = process.argv.slice(2); const [W, H] = vp.split('x').map(Number)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +dpr })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [sc])
const p = await ctx.newPage(); const pause = ms => new Promise(r => setTimeout(r, ms))
for (const r of routes.split(',')) {
  await p.goto(`http://127.0.0.1:5240/${r}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await pause(12000)
  if (process.env.NOATTR) { await p.evaluate(() => document.documentElement.removeAttribute('data-nl')); await pause(500) }
  const res = await p.evaluate(() => { const z = +document.documentElement.getAttribute('data-dscale') || 1; const o = {}; for (const e of document.querySelectorAll('*')) { const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY + s.overflowX)) continue; const v = e.offsetWidth - e.clientWidth, h = e.offsetHeight - e.clientHeight; if (v > 0 || h > 0) { const k = (e.className && String(e.className).split(' ')[0]) || e.tagName; o[k] = [Math.round(Math.max(v, h) * z * 100) / 100, e.scrollHeight > e.clientHeight ? 'v' : 'h', s.scrollbarWidth] } } return o })
  console.log(r, JSON.stringify(res))
}
await b.close()
