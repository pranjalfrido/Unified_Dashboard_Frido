// A1: popovers / tooltips / pickers line up at scale. Usage: node .laptop/scale_popovers.mjs <vpWxH> <dpr> <compact|larger>
import { chromium } from 'playwright'
const [W, H] = (process.argv[2] || '1280x720').split('x').map(Number), DPR = +(process.argv[3] || 1.5), SC = process.argv[4] || 'compact'
const PORT = 5240
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [SC])
const p = await ctx.newPage()
const pause = ms => new Promise(r => setTimeout(r, ms))
const out = []
const near = (name, a, bx, tol) => { // a = anchor box {x,y,width,height} (screen px), bx = floating box; gap between their rects
  const dx = Math.max(0, bx.x - (a.x + a.width), a.x - (bx.x + bx.width)), dy = Math.max(0, bx.y - (a.y + a.height), a.y - (bx.y + bx.height))
  const inside = bx.x >= -1 && bx.y >= -1 && bx.x + bx.width <= W + 1 && bx.y + bx.height <= H + 1
  out.push(`${name}: gap ${dx.toFixed(0)}/${dy.toFixed(0)} px (screen), inside window ${inside}, ${Math.abs(dx) <= tol && Math.abs(dy) <= tol ? 'OK' : 'MISALIGNED'}`)
}
await p.goto(`http://127.0.0.1:${PORT}/overview?as=admin`); await pause(9000)
console.log('scale attr', await p.evaluate(() => [document.documentElement.getAttribute('data-dscale'), innerWidth, innerHeight, devicePixelRatio]))
// 1 InfoTip (position:fixed from rect)
const ic = p.locator('.rc-info > button').first(); const ib = await ic.boundingBox(); await ic.hover(); await pause(300)
const tip = p.locator('.rc-tip').first(); if (await tip.count()) near('InfoTip', ib, await tip.boundingBox(), 14); else out.push('InfoTip: not found')
await p.screenshot({ path: `C:/wt-revamp-baseline/laptop/_pop_${SC}_info.png` })
await p.mouse.move(5, 5)
// 2 chart hover tooltip (.st-tip absolute, from mouse position)
const svg = p.locator('svg').filter({ has: p.locator('path') }).nth(0)
const chart = p.locator('.st-c svg, .st-chart svg, svg[role=img]').first()
const cb = (await chart.count()) ? await chart.boundingBox() : null
if (cb) { const mx = cb.x + cb.width * 0.5, my = cb.y + cb.height * 0.5; await p.mouse.move(mx - 20, my); await p.mouse.move(mx, my, { steps: 4 }); await pause(300)
  const t = p.locator('.st-tip').first(); if (await t.count()) near('Chart tooltip vs mouse', { x: mx, y: my, width: 0, height: 0 }, await t.boundingBox(), 160); else out.push('Chart tooltip: not shown'); await p.screenshot({ path: `C:/wt-revamp-baseline/laptop/_pop_${SC}_chart.png` }) } else out.push('chart not found')
await p.mouse.move(5, 5)
// 3 date picker
const dp = p.getByRole('button', { name: /Dec 2026/ }).first()
if (await dp.count()) { const db = await dp.boundingBox(); await dp.click(); await pause(500)
  const pb = await p.evaluate(() => { const c = [...document.querySelectorAll('div')].filter(e => { const s = getComputedStyle(e); return (s.position === 'absolute' || s.position === 'fixed') && /Last 7|Yesterday|Today|Custom/.test(e.textContent) && e.getBoundingClientRect().width > 200 && e.getBoundingClientRect().width < 900 && e.children.length }); const e = c.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height)[0]; if (!e) return null; const r = e.getBoundingClientRect(), z = +document.documentElement.getAttribute('data-dscale') || 1; return { x: r.x * z, y: r.y * z, width: r.width * z, height: r.height * z } })
  if (pb) near('Date picker', db, pb, 30); else out.push('Date picker popup not found')
  await p.screenshot({ path: `C:/wt-revamp-baseline/laptop/_pop_${SC}_date.png` }); await p.keyboard.press('Escape') } else out.push('date button not found')
console.log(out.join('\n')); await b.close()
