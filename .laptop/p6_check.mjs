// Phase 6 check: SectionHeading spacing (20 above / 10 below) on each page + Support tab-jump titles not under the sticky bar.
import { chromium } from 'playwright'
const W = +(process.argv[2] || 1366)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: 800 } })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
const page = await ctx.newPage()
await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
const ROUTES = process.argv[3] ? process.argv[3].split(',') : ['overview', 'sales/all', 'ads', 'logistics/performance_analytics', 'logistics/cost_analytics', 'customer-support']
for (const r of ROUTES) {
  await page.goto(`http://127.0.0.1:5240/${r}?as=admin`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14000)
  await page.addStyleTag({ content: '*{animation:none!important;transition:none!important;scroll-behavior:auto!important}' })
  const res = await page.evaluate(() => [...document.querySelectorAll('.nl-sh')].map(h => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' }
    let p = h.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling
    let n = h.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling
    const r = h.getBoundingClientRect()
    return { t: h.textContent.slice(0, 28), above: p ? Math.round(r.top - p.getBoundingClientRect().bottom) : null, below: n ? Math.round(n.getBoundingClientRect().top - r.bottom) : null, h: Math.round(r.height) }
  }))
  console.log('##', r); for (const x of res) console.log('  ', x.t.padEnd(30), 'above', x.above, 'below', x.below, 'h', x.h)
}
if (ROUTES.includes('customer-support')) {
  console.log('## support tab jumps')
  const tabs = await page.locator('.stab').allInnerTexts()
  for (const name of tabs) {
    await page.getByRole('tab', { name, exact: true }).first().click(); await page.waitForTimeout(1500)
    const m = await page.evaluate(() => {
      const bar = document.querySelector('.stab').parentElement.getBoundingClientRect()
      const body = document.querySelector('.xu-body'); const br = body.getBoundingClientRect()
      const titles = [...body.querySelectorAll('h2,h3')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > bar.bottom - 2 && r.top < br.bottom }).map(e => ({ t: e.textContent.slice(0, 30), top: Math.round(e.getBoundingClientRect().top) }))
      return { barBottom: Math.round(bar.bottom), bodyTop: Math.round(br.top), first: titles[0], scrollTop: Math.round(body.scrollTop) }
    })
    console.log('  ', name.padEnd(14), JSON.stringify(m))
  }
}
await b.close()
