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
  const out = { nostick: [], tall: [], ticks: [], overlap: [], lists: [] }
  const label = el => { const c = el.closest('section,.card,.kpi-card,[aria-label]'); const h = c?.querySelector('h1,h2,h3,[class*=title]'); return (c?.getAttribute('aria-label') || h?.textContent || el.className || el.tagName).toString().trim().slice(0, 50) }
  const vis = e => !!(e.offsetParent || e.getClientRects().length)
  for (const t of document.querySelectorAll('table')) {
    if (!vis(t)) continue
    let s = null
    for (let el = t.parentElement; el && el !== document.body; el = el.parentElement) { const o = getComputedStyle(el).overflowX; if (o === 'auto' || o === 'scroll') { s = el; break } }
    if (s && s.scrollWidth > s.clientWidth + 8) { const c = t.querySelector('tbody td, tbody th'); if (c && getComputedStyle(c).position !== 'sticky') out.nostick.push(label(t)) }
    const rows = [...(t.tBodies[0]?.rows || [])]
    const hs = rows.map(r => r.getBoundingClientRect().height).filter(h => h > 0)
    const big = hs.filter(h => h > 60)
    if (big.length >= 2 || (hs.length && big.length === hs.length)) out.tall.push(`${label(t)} Â· ${hs.length} rows, ${big.length} > 60px, max ${Math.round(Math.max(...hs))}`)
  }
  for (const svg of document.querySelectorAll('svg')) {
    if (!vis(svg)) continue
    const tx = [...svg.querySelectorAll('text')].filter(e => (e.textContent || '').trim()).map(e => { const r = e.getBoundingClientRect(); return { r, s: e.textContent.trim() } }).filter(o => o.r.width > 0 && o.r.height > 0)
    let ov = 0
    for (let i = 0; i < tx.length; i++) for (let j = i + 1; j < tx.length; j++) {
      const a = tx[i].r, b = tx[j].r
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (w > 2 && h > 2 && w * h > 0.3 * Math.min(a.width * a.height, b.width * b.height)) ov++
    }
    if (ov) out.overlap.push(`${label(svg)} Â· ${ov} overlapping labels`)
    for (const ax of svg.querySelectorAll('.recharts-yAxis')) { const yt = ax.querySelectorAll('.recharts-cartesian-axis-tick').length; if (yt > 8) out.ticks.push(`${label(svg)} · ${yt} ticks on one y axis`) }
  }
  for (const p of document.querySelectorAll('div,ul,ol,section')) {
    if (!vis(p) || p.closest('table') || p.children.length < 4) continue
    const kids = [...p.children].filter(k => k.getBoundingClientRect().height > 0)
    if (kids.length < 4) continue
    const key = k => k.tagName + '.' + k.className
    if (!kids.every(k => key(k) === key(kids[0]))) continue
    const hs = kids.map(k => k.getBoundingClientRect().height), ws = kids.map(k => k.getBoundingClientRect().width)
    if (Math.min(...ws) < 220 || Math.max(...hs) - Math.min(...hs) > 6) continue
    const h = hs[0]
    if (h > 56 && h < 200) out.lists.push(`${label(p)} · ${kids.length} rows of ${Math.round(h)}px (${key(kids[0]).slice(0, 40)})`)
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
