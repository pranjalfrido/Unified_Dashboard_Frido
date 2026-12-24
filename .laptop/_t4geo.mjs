import { chromium } from 'playwright'
const b = await chromium.launch()
for (const [W,H,d] of [[1280,720,1.5],[1366,768,1],[1920,1080,1]]) for (const rev of [false,true]) {
  const ctx = await b.newContext({ viewport:{width:W,height:H}, deviceScaleFactor:d, reducedMotion:'reduce' })
  await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1','1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const p = await ctx.newPage(); await p.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  await p.goto('http://127.0.0.1:5240/logistics/performance_analytics?as=admin', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000)
  if (rev) { await p.getByRole('tab', { name: 'Reverse', exact: true }).first().click(); await p.waitForTimeout(3000) }
  const r = await p.evaluate(() => { const g = document.querySelector('.xg-geo'); if (!g) return null; return [...g.children].map(c => { const bars = c.querySelectorAll('[style*="border-radius: 4px"]'); const r = c.getBoundingClientRect(); const first = c.children[2]?.getBoundingClientRect(); return { t: Math.round(r.top), h: Math.round(r.height), title: c.children[0]?.textContent, firstBarTop: first ? Math.round(first.top - r.top) : null, kids: c.children[2]?.firstElementChild?.children.length } }) })
  console.log(W, rev ? 'reverse' : 'forward', JSON.stringify(r))
  if (r) { const el = await p.$('.xg-geo'); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: `C:/Users/SurajSingh/AppData/Local/Temp/t4geo_${W}_${rev?'r':'f'}.png` }) }
  await ctx.close()
}
await b.close()
