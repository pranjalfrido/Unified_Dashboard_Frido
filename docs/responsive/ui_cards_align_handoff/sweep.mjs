// Sweep: for every page/tab at the given widths list (a) wide tables whose first column is not sticky, (b) very tall table rows,
// (c) crowded / overlapping chart tick labels. node .parity/sweep.mjs --port 5441 --widths 1440,390 --out FILE [--only regex]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5441'), WIDTHS = arg('widths', '1440,390').split(',').map(Number), OUT = arg('out', '.parity/sweep.json'), ONLY = arg('only', '')
const src = fs.readFileSync('.parity/shoot.mjs', 'utf8')
const CH = ['ebo','amazon','flipkart','blinkit','cred','firstcry','instamart','zepto','myntra','international','offline']
const REV = ['btn:Filters', 'btn:Reverse', 'btn:Done']
const block = src.slice(src.indexOf('let ITEMS = ['), src.search(/\]\r?\nif \(SET/) + 1).replace('let ITEMS =', 'return')
const ITEMS = new Function('CH', 'REV', block)(CH, REV)
const only = ONLY ? new RegExp(ONLY) : null
const todo = []
for (const it of ITEMS) for (const w of WIDTHS) if (!only || only.test(it[0])) todo.push([w, ...it])
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function clickText(page, t) {
  if (t.startsWith('btn:')) { const l = page.getByRole('button', { name: t.slice(4), exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click().catch(() => {}); return true } return false }
  for (const l of [page.getByRole('tab', { name: t, exact: true }), page.getByRole('button', { name: t, exact: true }), page.getByText(t, { exact: true })]) {
    const n = await l.count()
    for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).scrollIntoViewIfNeeded().catch(() => {}); await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true }
  }
  return false
}
const SCAN = () => {
  const out = { rows: [], svgText: [] }
  const vis = e => !!(e.offsetParent || e.getClientRects().length)
  const label = el => { const h = el.querySelector('h1,h2,h3,[class*=title],[class*=ct]'); return ((h?.textContent || el.className || el.tagName) + '').trim().replace(/\s+/g, ' ').slice(0, 40) }
  const isCard = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 180 && r.height > 90 && (parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)') && (cs.borderRadius !== '0px') }
  // side-by-side cards: siblings in one parent whose tops line up (same row) but heights differ
  for (const p of document.querySelectorAll('div,section')) {
    if (!vis(p) || p.children.length < 2) continue
    const kids = [...p.children].filter(k => vis(k) && isCard(k))
    if (kids.length < 2) continue
    const rs = kids.map(k => k.getBoundingClientRect())
    const rowsMap = []
    rs.forEach((r, i) => { let g = rowsMap.find(g => Math.abs(g.top - r.top) < 6); if (!g) rowsMap.push(g = { top: r.top, idx: [] }); g.idx.push(i) })
    for (const g of rowsMap) {
      if (g.idx.length < 2) continue
      const hs = g.idx.map(i => rs[i].height)
      if (Math.max(...hs) - Math.min(...hs) > 6) out.rows.push(`${g.idx.map(i => label(kids[i])).join(' | ')} -> ${hs.map(Math.round).join(' / ')}`)
    }
  }
  // SVG whose viewBox is scaled to the box: text drawn bigger/smaller than its font size
  for (const svg of document.querySelectorAll('svg')) {
    if (!vis(svg)) continue
    const vb = svg.viewBox?.baseVal
    if (!vb || !vb.width) continue
    const k = svg.getBoundingClientRect().width / vb.width
    if (!svg.querySelector('text')) continue
    if (Math.abs(k - 1) > 0.08) out.svgText.push(`${(svg.getAttribute('aria-label') || svg.closest('section,.card,.kpi-card')?.querySelector('h3')?.textContent || 'svg').slice(0, 40)} . scale ${k.toFixed(2)} (vb ${Math.round(vb.width)}x${Math.round(vb.height)})`)
  }
  return out
}
const b = await chromium.launch()
const res = {}
let i = 0
async function one([w, id, route, tabs = []]) {
  const small = w < 1024
  const ctx = await b.newContext({ viewport: { width: w, height: small ? 844 : 900 }, isMobile: small, hasTouch: small })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const page = await ctx.newPage()
  await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  try {
    await page.goto(`http://127.0.0.1:${PORT}/${route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await sleep(9000)
    for (const t of tabs) { await clickText(page, t); await sleep(3500) }
    // scroll through the page so lazy cards render
    await page.evaluate(async () => { const sc = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement; for (let y = 0; y < sc.scrollHeight; y += 700) { sc.scrollTop = y; await new Promise(r => setTimeout(r, 250)) } sc.scrollTop = 0 })
    await sleep(2500)
    res[`${id}@${w}`] = await page.evaluate(SCAN)
  } catch (e) { res[`${id}@${w}`] = { error: String(e.message).slice(0, 80) } }
  await ctx.close()
  console.log(w, id, JSON.stringify(res[`${id}@${w}`]).slice(0, 160))
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1))
}
await Promise.all(Array.from({ length: 3 }, async () => { while (i < todo.length) await one(todo[i++]) }))
await b.close()
