// Hover test (preview round A1): hovering a chart must never change the host card's height (or any card / the page body),
// and a floating tooltip must appear. For every page of the capture list at 1366x768.
// Usage: node .laptop/hover_test.mjs [--extra] [--pages id,id] [--workers 3] [--port 5240] [--mock-port 3001] [--vp 1366x768]
// Output: C:/wt-revamp-baseline/laptop/hover_test.json (+ _extra.json for --extra), table on stdout. Local, read-only (cached data server).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { OUT_ROOT } from './measure.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5240'), MOCK = arg('mock-port', '3001'), WORKERS = +arg('workers', '3'), VP = arg('vp', '1366x768')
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

// ---- theme scan (preview round A4/A5): chart-mark colours + font families/sizes per page ----
const scanFn = () => {
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 }
  const hex = c => { const m = c && c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/); if (!m) return null; if (m[4] !== undefined && +m[4] < 0.05) return null; return '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join('') }
  const col = {}
  const add = (c, where, e) => { if (e) where += ' <' + e.tagName + '.' + String(e.getAttribute('class') || '').slice(0, 40) + ' < ' + String(e.parentElement?.getAttribute('class') || '').slice(0, 40) + '>'; if (!c) return; col[c] = col[c] || { n: 0, where: new Set() }; col[c].n++; if (col[c].where.size < 6) col[c].where.add(where) }
  const titleOf = el => { let p = el; for (let i = 0; i < 8 && p; i++, p = p.parentElement) { const h = p.querySelector && p.querySelector('b,h3,h2,[class*=title],[class*=ttl]'); if (h && h.textContent.trim() && !h.closest('svg')) return h.textContent.trim().slice(0, 30) } return '?' }
  for (const svg of document.querySelectorAll('svg')) {
    const r = svg.getBoundingClientRect(); if (r.width < 120 || r.height < 40 || !vis(svg)) continue
    const t = titleOf(svg)
    for (const e of svg.querySelectorAll('rect,path,circle,polyline,line,polygon')) {
      if (e.closest('.recharts-cartesian-axis,.recharts-cartesian-grid,.recharts-legend-wrapper,defs,clipPath')) continue
      const cs = getComputedStyle(e); const f = cs.fill, s = cs.stroke
      const br = e.getBoundingClientRect(); if (br.width < 1 && br.height < 1) continue
      if (f !== 'none') add(hex(f), t + ' [fill]', e)
      if (s !== 'none' && parseFloat(cs.strokeWidth) > 0 && e.tagName !== 'line') add(hex(s), t + ' [stroke]', e)
      if (e.tagName === 'line' && parseFloat(cs.strokeWidth) >= 1.5) add(hex(s), t + ' [line]', e)
    }
  }
  // legend dots / swatches and thin html bars
  for (const e of document.querySelectorAll('div,span,i,b,li')) {
    if (e.children.length > 0 && e.tagName !== 'I') { if (e.querySelector('div,span,i')) continue }
    const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || !vis(e)) continue
    const bg = hex(getComputedStyle(e).backgroundColor); if (!bg) continue
    const small = r.width <= 14 && r.height <= 14, bar = r.height <= 14 && r.width > 14 && !e.textContent.trim() && getComputedStyle(e).borderRadius !== '0px'
    if ((small && !e.textContent.trim()) || bar) add(bg, titleOf(e) + (small ? ' [dot]' : ' [bar]'), e)
  }
  const fonts = {}, fonts2 = {}
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let n; while ((n = w.nextNode())) {
    const tx = n.textContent.trim(); if (!tx) continue
    const p = n.parentElement; if (!p || ['SCRIPT', 'STYLE'].includes(p.tagName) || !vis(p)) continue
    const cs = getComputedStyle(p); const k = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim() + '|' + cs.fontSize
    fonts[k] = fonts[k] || { n: 0, ex: [] }; fonts[k].n++
    const k2 = k + '|w' + cs.fontWeight + '|ls' + cs.letterSpacing + '|ff' + cs.fontFeatureSettings + '|fv' + cs.fontVariantNumeric + '|lh' + cs.lineHeight
    fonts2[k2] = fonts2[k2] || { n: 0, ex: [] }; fonts2[k2].n++; if (fonts2[k2].ex.length < 2) fonts2[k2].ex.push(tx.slice(0, 28) + ' @' + titleOf(p))
    if (fonts[k].ex.length < 3) fonts[k].ex.push(tx.slice(0, 28) + ' @' + titleOf(p))
  }
  return { col: Object.fromEntries(Object.entries(col).map(([k, v]) => [k, { n: v.n, where: [...v.where] }])), fonts, fonts2 }
}
const OUT = `${OUT_ROOT}/underline_scan_${process.argv.includes('--extra') ? 'extra' : 'main'}_${arg('tag', 'x')}.json`
const results = {}
const [W, H] = VP.split('x').map(Number)
async function runGroups(browser, groups, log) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  let curRoute = ''
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch(`http://127.0.0.1:${MOCK}/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
  await ctx.route(/\/api\/cogs-monthly(\?|$)/, async r => {
    if (!curRoute.startsWith('inventory')) return r.fallback()
    r.fulfill({ status: 200, body: JSON.stringify({ rows: [] }), contentType: 'application/json' })
  })
  await ctx.addInitScript(([k]) => { localStorage.setItem(k, '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) }, [FLAG_KEY])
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
        const r0 = await page.evaluate(() => { const out = []; for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue; if (!cs.textDecorationLine.includes('underline')) continue; const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' '); if (!own) continue; out.push({ t: own.slice(0, 40), px: parseFloat(cs.fontSize), cls: (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0, 40), tag: el.tagName }) } return out })
        results[id] = r0
        log(`${id}: ${r0.length} underlined: ` + r0.map(x => `${x.t}(${x.px}px)`).slice(0, 8).join(' | '))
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
