import { chromium } from 'playwright'
const b = await chromium.launch()
for (const [W,H,d] of [[1280,720,1.5],[1366,768,1],[1920,1080,1]]) {
  const ctx = await b.newContext({ viewport:{width:W,height:H}, deviceScaleFactor:d, reducedMotion:'reduce' })
  await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1','1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const p = await ctx.newPage(); await p.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  await p.goto('http://127.0.0.1:5240/customer-support?as=admin', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000)
  const r = await p.evaluate(() => { const c = document.querySelector('.xu-chart').getBoundingClientRect(), m = document.querySelector('.xu-cmix').getBoundingClientRect(); const ax = document.querySelector('.xu-chart .recharts-xAxis')?.getBoundingClientRect(); const grid = document.querySelector('.xu-chart .recharts-cartesian-grid')?.getBoundingClientRect(); const box = document.querySelector('.xu-cmix'); const lastKid = [...box.children].at(-1).getBoundingClientRect(); const tiles=[...document.querySelectorAll('.xc-kpi')].map(t=>({l:t.querySelector('.xc-eye')?.textContent, ov: t.scrollWidth>t.clientWidth+1, sub: t.querySelector('.xc-kf span:not([class])')?.textContent, subClip: (()=>{const e=t.querySelector('.xc-kf span:not([class])'); return e? e.scrollWidth>e.clientWidth+1:null})()})); return { chartTop: Math.round(c.top), chartBottom: Math.round(c.bottom), gridTop: grid && Math.round(grid.top), gridBottom: grid && Math.round(grid.bottom), axisTop: ax && Math.round(ax.top), boxTop: Math.round(m.top), boxBottom: Math.round(m.bottom), contentOverflow: box.scrollHeight > box.clientHeight+1, tiles } })
  console.log(W, JSON.stringify(r))
  const el = await p.$('.xu-head'); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: `C:/Users/SurajSingh/AppData/Local/Temp/t4sup_${W}.png` })
  await ctx.close()
}
await b.close()
