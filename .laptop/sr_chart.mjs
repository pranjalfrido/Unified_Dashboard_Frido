import { chromium } from 'playwright'
const b = await chromium.launch()
for (const [W, H] of [[1366, 768], [1440, 900], [1920, 1080]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: H } })
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const p = await ctx.newPage()
  await p.goto('http://127.0.0.1:5240/logistics/cost_analytics?as=admin'); await p.waitForTimeout(14000)
  const r = await p.evaluate(() => { const o = []; for (const s of document.querySelectorAll('.xgc-chart, .xgc-body svg.recharts-surface')) { const q = s.getBoundingClientRect(); o.push(`${s.tagName}.${(s.getAttribute('class') || '').slice(0, 30)} h=${Math.round(q.height)} w=${Math.round(q.width)}`) } const bars = [...document.querySelectorAll('.xgc-body .recharts-bar-rectangle path, .xgc-body .xgc-chart rect')].slice(0, 6).map(e => Math.round(e.getBoundingClientRect().width)); return { o, bars } })
  console.log(W, JSON.stringify(r)); await ctx.close()
}
await b.close()
