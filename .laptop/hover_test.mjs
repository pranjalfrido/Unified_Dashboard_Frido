// Hover test (preview round A1): hovering a chart must never change the host card's height (or any card / the page body),
// and a floating tooltip must appear. For every page of the capture list at 1366x768.
// Usage: node .laptop/hover_test.mjs [--extra] [--pages id,id] [--workers 3] [--port 5240] [--mock-port 3001] [--vp 1366x768]
// Output: C:/wt-revamp-baseline/laptop/hover_test.json (+ _extra.json for --extra), table on stdout. Local, read-only (cached data server).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { OUT_ROOT } from './measure.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5240'), MOCK = arg('mock-port', '3001'), WORKERS = +arg('workers', '3'), VP = arg('vp', '1366x768'), DPR = +arg('dpr', '1'), SCALE = arg('scale', 'larger')   // --scale compact --dpr 1.5: the display-size rule on a high-DPI laptop
const EXTRA_ON = process.argv.includes('--extra'), pageFilter = arg('pages', null)?.split(',')
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')
const GROUPS = [
  { route: 'overview', items: [['overview', null]] },
  { route: 'sales/all', items: [['sales_overall', null]] },
  { route: 'sales/shopify', items: [['sales_channel_shopify', null]] },
  { route: 'pnl/all', items: [['pnl_channelwise_overall', null]] },
  { route: 'pnl/product-cost/overall', items: [['pnl_productcost_overall', null]] },
  { route: 'ads', items: [['ads_overall', null]] },
  { route: 'inventory/inventory_health', items: [['inventory_health', null]] },
  { route: 'inventory/sales_allocation', items: [['inventory_sales_allocation', null]] },
  { route: 'inventory/inward', items: [['inventory_inward', null]] },
  { route: 'logistics/performance_analytics', items: [['logistics_perf_forward', null], ['logistics_perf_reverse', 'Reverse']] },
  { route: 'logistics/cost_analytics', items: [['logistics_cost_overview', null], ['logistics_cost_b2c', 'B2C'], ['logistics_cost_ftlptl', 'FTL/PTL'], ['logistics_cost_3pl', '3PL']] },
  { route: 'customer', items: [['customer_intel_overview', null], ['customer_intel_acquisition', 'Acquisition'], ['customer_intel_retention', 'Retention'], ['customer_intel_purchase', 'Purchase behaviour'], ['customer_intel_segments_rfm', 'Segments & RFM'], ['customer_intel_spend_discounts', 'Spend & discounts']] },
  { route: 'customer-support', items: [['support_overview', null], ['support_volume', 'Volume'], ['support_speed_sla', 'Speed & SLA'], ['support_calls', 'Calls'], ['support_demand', 'Demand'], ['support_pending', 'Pending'], ['support_detailed_kpis', 'Detailed KPIs']] },
  { route: 'logistics/courier_allocation', items: [['alloc_overview', null], ['alloc_rule_proposals', 'Rule proposals'], ['alloc_pincodes', 'Pincodes'], ['alloc_standards_cost', 'Standards & cost']] },
]
const CH = ['ebo', 'amazon', 'flipkart', 'blinkit', 'cred', 'firstcry', 'instamart', 'zepto', 'myntra', 'international', 'offline']
const EXTRA = [
  ...CH.map(c => ({ route: `sales/${c}`, items: [[`sales_ch_${c}`, null]] })),
  { route: 'sales/shopify/return_analysis', items: [['sales_returns', null]] },
  { route: 'sales/shopify/myfrido', items: [['sales_shopify_myfrido', null]] },
  { route: 'sales/shopify/mobility', items: [['sales_shopify_mobility', null]] },
  { route: 'sales/amazon/seller_central', items: [['sales_amazon_sc', null]] },
  { route: 'sales/amazon/vendor_central', items: [['sales_amazon_vc', null]] },
  ...['shopify', ...CH].map(c => ({ route: `pnl/${c}`, items: [[`pnl_ch_${c}`, null]] })),
  ...['domestic', 'import', 'inhouse', 'packaging'].map(c => ({ route: `pnl/product-cost/${c}`, items: [[`pnl_productcost_${c}`, null]] })),
  ...['D2C', 'Amazon', 'Flipkart', 'Myntra', 'Blinkit', 'Zepto', 'Instamart', 'CRED'].map(c => ({ route: `ads/${c}`, items: [[`ads_ch_${c.toLowerCase()}`, null]] })),
  { route: 'inventory/inventory_health', items: [['inventory_oos_loss', 'btn:Open out-of-stock loss']] },
  { route: 'sales/shopify/return_analysis', items: [['sales_returns_months_chart', 'btn:Chart']] },
]
const pause = ms => new Promise(r => setTimeout(r, ms))
async function settle(page, minMs = 3000, maxMs = 70000) {
  const t0 = Date.now(); let last = null, same = 0
  while (Date.now() - t0 < maxMs) {
    await pause(1500)
    const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length)
    same = s === last ? same + 1 : 0; last = s
    const busy = await page.evaluate(() => document.body.innerText.length < 400 || /Loading (the|…|\.\.\.)|Loading…/.test(document.body.innerText))
    if (same >= 3 && Date.now() - t0 >= minMs && (!busy || Date.now() - t0 > 30000)) break
  }
  await page.mouse.move(1, 1)
}

// ---- in-page helpers (installed once per page as window.__ht) ----
function installHelpers() {
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.02 && r.width > 0 && r.height > 0 }
  const scrollers = [...document.querySelectorAll('*')].filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50 && e.clientWidth > 600)
    .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
  const root = scrollers[0] || document.scrollingElement
  const isCard = e => {
    if (e.closest('svg')) return false
    const r = e.getBoundingClientRect(); if (r.width < 240 || r.height < 40 || !vis(e)) return false
    const s = getComputedStyle(e)
    const classHit = /(^|\s)[\w-]*card(\s|$)|(^|\s)card(\s|$)|-card/.test(typeof e.className === 'string' ? e.className : '')
    const styleHit = parseFloat(s.borderTopLeftRadius) >= 6 && (s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0) && s.backgroundColor !== 'rgba(0, 0, 0, 0)'
    return classHit || styleHit
  }
  const hostOf = el => { let h = null; for (let p = el; p && p !== root && p !== document.body; p = p.parentElement) if (isCard(p)) h = p; return h }
  const floatingEl = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const ps = getComputedStyle(p).position; if (ps === 'absolute' || ps === 'fixed') return true } return false }
  const allCards = () => { const c = [...root.querySelectorAll('*')].filter(e => isCard(e) && !floatingEl(e)); const s = new Set(c); return c.filter(e => { for (let p = e.parentElement; p && p !== root; p = p.parentElement) if (s.has(p)) return false; return true }) }
  const hasMouse = e => { const k = Object.keys(e).find(k => k.startsWith('__reactProps$')); if (!k) return false; const p = e[k]; return !!(p && (p.onMouseMove || p.onMouseEnter || p.onMouseOver || p.onPointerMove)) }
  const label = e => { const part = n => n.tagName.toLowerCase() + [...(n.classList || [])].slice(0, 2).map(c => '.' + c).join(''); const o = []; let n = e; for (let i = 0; i < 3 && n && n !== root; i++, n = n.parentElement) o.unshift(part(n)); return o.join('>') }
  // chart targets: recharts wrappers, svgs >=160x50 (not icons), and any element with react mouse handlers >=120x40 that holds an svg or is a bar/grid chart-like
  const targets = () => {
    const raw = []
    for (const e of root.querySelectorAll('.recharts-wrapper, svg, [class]')) {
      const r = e.getBoundingClientRect()
      if (r.width < 120 || r.height < 24 || !vis(e)) continue
      if (e.tagName === 'svg') { if (e.closest('button,a') && r.width < 200) continue; if (r.width < 160 || r.height < 50) continue; if (e.closest('.recharts-wrapper') && !e.classList.contains('recharts-surface')) continue; raw.push(e); continue }
      if (e.classList.contains('recharts-wrapper')) { raw.push(e); continue }
      if (hasMouse(e) && r.height < 500 && !isCard(e) && !/^(BUTTON|A|INPUT|SELECT|LABEL|TR|TD|TH|OPTION|TEXTAREA|LI|SPAN|TABLE|TBODY|THEAD)$/.test(e.tagName) && !e.closest('table,nav,header,button,a,[role=tablist]') && r.width >= 120) raw.push(e)
    }
    // keep outermost target (drop ones that contain another target? keep the outer), drop duplicates inside
    const set = new Set(raw)
    const out = raw.filter(e => { for (let p = e.parentElement; p && p !== root; p = p.parentElement) if (set.has(p)) return false; return true })
    return out
  }
  window.__ht = { vis, root, hostOf, allCards, targets, label, snap: () => ({ cards: allCards().map(c => Math.round(c.getBoundingClientRect().height * 10) / 10), scroll: root.scrollHeight }) }
  // floating-layer signature: all absolute/fixed visible elements with text in the document
  window.__ht.floats = () => { const o = new Set(); for (const e of document.querySelectorAll('body *')) { if (e.closest('svg') && e.tagName !== 'svg' && e.tagName !== 'text') { if (e.tagName !== 'text' && e.tagName !== 'tspan') continue } const s = getComputedStyle(e); const t = (e.textContent || '').trim(); if (!t || t.length > 400) continue; if ((s.position === 'absolute' || s.position === 'fixed') && vis(e)) o.add(e) } return o }
}

async function testPage(page, id, rec) {
  await page.evaluate(installHelpers)
  const n = await page.evaluate(() => window.__ht.targets().length)
  for (let i = 0; i < n; i++) {
    const info = await page.evaluate(i => {
      const h = window.__ht, t = h.targets()[i]; if (!t) return null
      t.scrollIntoView({ block: 'center', behavior: 'instant' })
      const host = h.hostOf(t); const r = t.getBoundingClientRect()
      return { native: t.querySelectorAll('title').length, label: h.label(t), host: host ? h.label(host) : null, hostH: host ? Math.round(host.getBoundingClientRect().height * 10) / 10 : null, rect: { x: r.x, y: r.y, w: r.width, h: r.height } }
    }, i)
    if (!info) continue
    await pause(120)
    const r = await page.evaluate(i => { const t = window.__ht.targets()[i]; const b = t.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } }, i)
    const Z = await page.evaluate(() => +document.documentElement.getAttribute('data-dscale') || 1)
    const [vw, vh] = await page.evaluate(() => [innerWidth, innerHeight])   // page (scaled) coordinates; the mouse needs screen px = page px x Z
    const x0 = Math.max(r.x, 0), x1 = Math.min(r.x + r.w, vw), y0 = Math.max(r.y, 60), y1 = Math.min(r.y + r.h, vh)
    if (x1 - x0 < 40 || y1 - y0 < 30) { rec.push({ page: id, ...info, skipped: 'offscreen' }); continue }
    const before = await page.evaluate(() => { const h = window.__ht; return { ...h.snap(), f: h.floats().size, txt: document.body.innerText.length } })
    await page.evaluate(() => { window.__ht.f0 = window.__ht.floats() })
    // plus the centres of up to 8 descendants that carry their own mouse handlers (small dots / segments the grid can miss)
    const kids = await page.evaluate(i => { const h = window.__ht, t = h.targets()[i]; const out = []; for (const e of t.querySelectorAll('*')) { const k = Object.keys(e).find(k => k.startsWith('__reactProps$')); const p = k && e[k]; if (p && (p.onMouseMove || p.onMouseEnter || p.onMouseOver)) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push([r.x + r.width / 2, r.y + r.height / 2]) } } const step = Math.max(1, Math.floor(out.length / 8)); return out.filter((_, j) => j % step === 0).slice(0, 8) }, i)
    const pos = kids.filter(([x, y]) => x > 0 && x < vw && y > 60 && y < vh); for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) for (const fy of [0.35, 0.7]) pos.push([x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy])
    let maxDev = 0, tip = false, inflow = false, tipInside = true, devAt = null, tipSize = []
    for (const [x, y] of pos) {
      await page.mouse.move(x * Z, y * Z, { steps: 3 }); await pause(90)
      const d = await page.evaluate(([i, bef]) => {
        const h = window.__ht, s = h.snap()
        let dev = Math.abs(s.scroll - bef.scroll); s.cards.forEach((c, k) => { dev = Math.max(dev, Math.abs(c - (bef.cards[k] ?? c))) }); if (s.cards.length !== bef.cards.length) dev = 999
        const now = h.floats(); const added = [...now].filter(e => !h.f0.has(e))
        // visible tooltip candidates: new floating element, small, text, and kept inside viewport
        const tips = added.filter(e => { const r = e.getBoundingClientRect(); return r.width < 480 && r.height < 300 })
        const ins = tips.every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 })
        const pe = tips.map(e => getComputedStyle(e).pointerEvents)
        return { dev, n: tips.length, ins, sz: tips.slice(0, 1).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })[0] || null, pe, txt: tips.slice(0, 1).map(e => e.textContent.trim().slice(0, 40))[0] || '' }
      }, [i, before])
      if (d.dev > maxDev) { maxDev = d.dev; devAt = [Math.round(x), Math.round(y)] }
      if (d.n) { tip = true; tipSize.push(d.sz); if (!d.ins) tipInside = false }
    }
    // text-in-flow check: did the host card's text grow while hovering but without a floating element? (covered by dev)
    await page.mouse.move(1, 1); await pause(150)
    const after = await page.evaluate(([bef]) => { const s = window.__ht.snap(); let dev = Math.abs(s.scroll - bef.scroll); s.cards.forEach((c, k) => { dev = Math.max(dev, Math.abs(c - (bef.cards[k] ?? c))) }); return dev }, [before])
    const native = info.native
    rec.push({ page: id, chart: info.label, host: info.host, hostH: info.hostH, size: [Math.round(r.w), Math.round(r.h)], maxDuring: Math.round(maxDev * 10) / 10, devAt, afterLeave: Math.round(after * 10) / 10, tooltip: tip, nativeTitle: native, tipInViewport: tipInside, equal: maxDev <= 0.5 && after <= 0.5 })
  }
}

const OUT = `${OUT_ROOT}/hover_test${EXTRA_ON ? '_extra' : ''}${DPR !== 1 || SCALE !== 'larger' ? `_dpr${DPR}_${SCALE}` : ''}.json`
const results = []
const [W, H] = VP.split('x').map(Number)
async function runGroups(browser, groups, log) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, reducedMotion: 'reduce' })
  let curRoute = ''
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch(`http://127.0.0.1:${MOCK}/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
  await ctx.route(/\/api\/cogs-monthly(\?|$)/, async r => {
    if (!curRoute.startsWith('inventory')) return r.fallback()
    r.fulfill({ status: 200, body: JSON.stringify({ rows: [] }), contentType: 'application/json' })
  })
  await ctx.addInitScript(([k, sc]) => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [FLAG_KEY, SCALE])
  const page = await ctx.newPage()
  await page.clock.install({ time: CLOCK })
  for (const g of groups) {
    const items = g.items.filter(([id]) => !pageFilter || pageFilter.includes(id)); if (!items.length) continue
    curRoute = g.route
    try { await page.goto(`http://127.0.0.1:${PORT}/${g.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await settle(page) } catch (e) { log(`${g.route} load FAILED`); continue }
    for (const [id, tab] of items) {
      try {
        if (tab) {
          const t = tab.startsWith('btn:') ? page.getByRole('button', { name: tab.slice(4) }).first() : page.getByRole('tab', { name: tab, exact: true }).first()
          if (!(await t.count())) { log(`${id} skipped (no tab)`); continue }
          await t.click({ timeout: 8000 }); await settle(page, 2500)
        }
        await page.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
        const rec = []; await testPage(page, id, rec); results.push(...rec)
        log(`${id}: ${rec.length} charts, unequal ${rec.filter(r => r.equal === false).length}, no tooltip ${rec.filter(r => !r.skipped && !r.tooltip).length}`)
        fs.writeFileSync(OUT, JSON.stringify(results, null, 1))
      } catch (e) { log(`${id} FAILED ${e.message.split('\n')[0].slice(0, 120)}`) }
    }
  }
  await ctx.close()
}
const log = s => console.log(s)
const browser = await chromium.launch()
const all = EXTRA_ON ? EXTRA : GROUPS
const queue = [...all]
await Promise.all(Array.from({ length: WORKERS }, async () => { while (queue.length) { const g = queue.shift(); try { await runGroups(browser, [g], log) } catch (e) { log(`group ${g.route} FAILED ${e.message.slice(0, 100)}`) } } }))
await browser.close()
fs.writeFileSync(OUT, JSON.stringify(results, null, 1))
const tested = results.filter(r => !r.skipped)
console.log(`TOTAL charts ${tested.length}, equal ${tested.filter(r => r.equal).length}, unequal ${tested.filter(r => !r.equal).length}, no tooltip ${tested.filter(r => !r.tooltip).length}, tooltip outside viewport ${tested.filter(r => r.tooltip && !r.tipInViewport).length}`)
