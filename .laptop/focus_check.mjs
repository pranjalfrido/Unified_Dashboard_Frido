// Focus-ring check (Round 5 item 7): a MOUSE click must leave no ring (outline / box-shadow) on the focused control; Tab focus must show one.
// Usage: node .laptop/focus_check.mjs [--port 5240] [--routes a,b] [--per 12]. Local, read-only (cached data server).
import { chromium } from 'playwright'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5240'), PER = +arg('per', 14)
const ROUTES = (arg('routes', 'overview,sales/all,pnl/all,ads,inventory/inventory_health,inventory/sales_allocation,inventory/inward,logistics/performance_analytics,logistics/cost_analytics,customer,customer-support,logistics/courier_allocation')).split(',')
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')
const pause = ms => new Promise(r => setTimeout(r, ms))
const ringOf = () => {
  const e = document.activeElement; if (!e || e === document.body) return null
  const s = getComputedStyle(e)
  const out = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
  const sh = s.boxShadow !== 'none' && /rgba?\(31, 90, 61|rgb\(0, 128|rgba?\(\d+, \d+, \d+, 0?\.\d+\) 0px 0px 0px [2-4]px/.test(s.boxShadow)
  const lbl = e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (e.textContent || '').trim().slice(0, 24) + '"'
  return { lbl, out, sh, fv: e.matches(':focus-visible'), tag: e.tagName }
}
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/cogs-monthly(\?|$)/, r => r.fulfill({ status: 200, body: JSON.stringify({ rows: [] }), contentType: 'application/json' }))
await ctx.addInitScript(k => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, FLAG_KEY)
const page = await ctx.newPage(); await page.clock.install({ time: CLOCK })
const bad = []; let n = 0
for (const route of ROUTES) {
  try { await page.goto(`http://127.0.0.1:${PORT}/${route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 }); await pause(9000) } catch { console.log(route, 'load failed'); continue }
  const sel = 'button, a[href], [role=tab], [role=button], select, summary, [tabindex="0"], th[onclick], th'
  const count = await page.locator(sel).count()
  const idxs = []; for (let i = 0; i < count && idxs.length < 400; i++) idxs.push(i)
  const step = Math.max(1, Math.floor(idxs.length / PER))
  for (let k = 0; k < idxs.length; k += step) {
    const loc = page.locator(sel).nth(idxs[k])
    try {
      if (!(await loc.isVisible())) continue
      const href = await loc.getAttribute('href'); if (href && !href.startsWith('#') && !/^\/?$/.test(href) && !href.startsWith(page.url().split('?')[0].replace(/^https?:\/\/[^/]+/, ''))) { /* nav link: click it anyway, then come back */ }
      await loc.click({ timeout: 2500, noWaitAfter: true }); await pause(250)
      const r = await page.evaluate(ringOf); n++
      if (r && (r.out || r.sh) && !(r.tag === 'INPUT' || r.tag === 'TEXTAREA')) bad.push({ route, ...r })
      if (!page.url().includes(route.split('/')[0])) { await page.goto(`http://127.0.0.1:${PORT}/${route}?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(6000) }
      await page.keyboard.press('Escape')
    } catch { /* skip */ }
  }
}
// keyboard: Tab must show a ring
await page.goto(`http://127.0.0.1:${PORT}/inventory/inventory_health?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(9000)
let kbOk = 0, kbN = 0
for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); const r = await page.evaluate(ringOf); if (r && r.tag !== 'INPUT' && r.tag !== 'TEXTAREA' && r.tag !== 'SELECT' && !r.lbl.startsWith('div.dsb-rz')) {   // the sidebar resize handle shows its own highlight bar on focus-visible kbN++; if (r.out || r.sh) kbOk++; else console.log('  Tab stop without ring:', r.lbl) } }
// mixed: Tab (ring shown), then a mouse click on another control: ring must go
await page.goto(`http://127.0.0.1:${PORT}/inventory/inventory_health?as=admin`, { waitUntil: 'domcontentloaded' }); await pause(9000)
await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
const va = page.getByRole('button', { name: /View all/ }).first(); await va.click(); await pause(300)
const mx = await page.evaluate(ringOf); n++; if (mx && (mx.out || mx.sh)) bad.push({ route: 'after-Tab click View all', ...mx })
await page.locator('.vam-x').click(); await pause(400)   // mouse close: focus goes back to the opener by script, still no ring
const mc = await page.evaluate(ringOf); n++; if (mc && (mc.out || mc.sh)) bad.push({ route: 'after mouse-close of the modal (focus back on opener)', ...mc })
await page.getByRole('link', { name: /Customer/ }).first().click(); await pause(2500)
const my = await page.evaluate(ringOf); n++; if (my && (my.out || my.sh)) bad.push({ route: 'after-Tab click sidebar Customer', ...my })
console.log(`mouse clicks checked ${n}, with a ring: ${bad.length}`); for (const b of bad) console.log('  RING', b.route, b.lbl, 'outline', b.out, 'shadow', b.sh, ':focus-visible', b.fv)
console.log(`keyboard Tab stops checked ${kbN}, with a ring ${kbOk}`)
await browser.close()
process.exit(bad.length || kbOk < kbN ? 1 : 0)
