// T4: screenshot the card holding a heading (text match) at a size. node _t4el.mjs route tab|- W H dpr outPrefix "Heading A" "Heading B" ...
import { chromium } from 'playwright'
const [,, route, tab, W, H, dpr, out, ...heads] = process.argv
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +dpr, reducedMotion: 'reduce' })
await ctx.addInitScript(() => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1','1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
const p = await ctx.newPage(); await p.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
await p.goto(`http://127.0.0.1:5240/${route}?as=admin`, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000)
await p.clock.resume?.().catch(()=>{})
if (tab && tab !== '-') { await p.getByRole('tab', { name: tab, exact: true }).first().click(); await p.waitForTimeout(2500) }
let i = 0
for (const h of heads) {
  const loc = p.locator('h3', { hasText: h }).first()
  if (!(await loc.count())) { console.log('no heading', h); continue }
  await loc.scrollIntoViewIfNeeded()
  const info = await loc.evaluate(el => { const c = el.closest('.xg-card,.xg-tcard,.card-hoverable,.xc-card,section') ; const r = c.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) } })
  console.log(h, JSON.stringify(info))
  const card = await loc.evaluateHandle(el => el.closest('.xg-card,.xg-tcard,.card-hoverable,.xc-card,section'))
  await card.asElement().screenshot({ path: `${out}_${i++}.png` })
}
await b.close()
