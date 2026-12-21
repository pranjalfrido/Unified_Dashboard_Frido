// Laptop-polish capture: every new-layout tab/sub-tab at four laptop sizes (png + measurement json + numbers txt),
// plus phone/tablet regression shots (png only), with the new-layout flag off and on.
// Usage: node .laptop/capture.mjs <before|after> [--pages id,id] [--vps 1366x768,...] [--workers 4] [--port 5240] [--only laptop|small] [--mock-port 3001]
// Needs: the app on --port (VITE_FEEDBACK_LOCAL=1 build of this worktree) and the local read-only API server (.tmp_live/server_all.mjs, :3020).
// Product cost is answered by a synthetic mock (.tmp_pc/mock_server.mjs, :3001) because the real route needs Supabase credentials.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { OUT_ROOT } from './measure.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const SET = process.argv[2] || 'x'

const PORT = arg('port', '5240'), MOCK = arg('mock-port', '3001'), WORKERS = +arg('workers', '4'), ONLY = arg('only', 'all')
const OUT = `${OUT_ROOT}/bars_${SET}`; fs.mkdirSync(OUT, { recursive: true })
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')

// group = one route loaded once per viewport; items = the tabs clicked inside it (tab null = whatever opens by default)
const GROUPS = [
  { route: 'overview', items: [['overview', null]] },
  { route: 'sales/amazon', items: [['x_sales_amazon', null]] },
  { route: 'sales/flipkart', items: [['x_sales_flipkart', null]] },
  { route: 'sales/offline', items: [['x_sales_offline', null]] },
  { route: 'pnl/shopify', items: [['x_pnl_shopify', null]] },
  { route: 'pnl/amazon', items: [['x_pnl_amazon', null]] },
  { route: 'pnl/product-cost/domestic', items: [['x_pc_domestic', null]] },
  { route: 'pnl/product-cost/import', items: [['x_pc_import', null]] },
  { route: 'pnl/product-cost/packaging', items: [['x_pc_packaging', null]] },
  { route: 'ads/amazon', items: [['x_ads_amazon', null]] },
  { route: 'ads/meta', items: [['x_ads_meta', null]] },
  { route: 'logistics/cn_received', items: [['x_cn_received', null]] },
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
const LAPTOP = ['1280x720', '1366x768', '1440x900', '1920x1080']
const SMALL = [['phone', '390x844'], ['phone', '360x780'], ['tablet', '768x1024']]
let variants = []
const vpArg = arg('vps', null)
if (ONLY !== 'small') for (const v of LAPTOP) if (!vpArg || vpArg.split(',').includes(v)) variants.push({ kind: 'laptop', size: v, flag: true, tag: v })
if (ONLY !== 'laptop') for (const [k, v] of SMALL) for (const flag of [false, true]) if (!vpArg || vpArg.split(',').includes(v)) variants.push({ kind: 'small', size: v, flag, tag: `${k}_${v}${flag ? '_flag' : ''}` })
const pageFilter = arg('pages', null)?.split(',')

const MEASURE = () => {
  const out = []
  const cardOf = el => { let p = el; for (let i = 0; i < 8 && p; i++, p = p.parentElement) { const h = p.querySelector && p.querySelector('b,h3,h2,[class*=title],[class*=ttl],[class*=cap]'); if (h && h.textContent.trim() && !h.closest('svg')) return h.textContent.trim().slice(0, 50) } return '?' }
  const groups = new Map()
  const add = (svg, layerKey, r) => { if (r.width < 1 || r.height < 0.5) return; const k = svg; if (!groups.has(k)) groups.set(k, new Map()); const g = groups.get(k); if (!g.has(layerKey)) g.set(layerKey, []); g.get(layerKey).push(r) }
  for (const svg of document.querySelectorAll('svg')) {
    const sr = svg.getBoundingClientRect(); if (sr.width < 200 || sr.height < 60) continue
    const layers = svg.querySelectorAll('.recharts-bar')
    if (layers.length) layers.forEach((L, i) => { const f0 = L.querySelector('path,rect'); if (f0 && (f0.getAttribute('fill') === 'transparent' || f0.getAttribute('fill') === 'none')) return; L.querySelectorAll('.recharts-bar-rectangle, .recharts-rectangle').forEach(e => { if (e.classList.contains('recharts-rectangle') && e.closest('.recharts-bar-rectangle')) return; const r = e.getBoundingClientRect(); add(svg, 'L' + i, r) }) })
    else if (svg.querySelector(':scope > rect, :scope > g > rect, :scope > g > g > rect')) { svg.querySelectorAll('rect').forEach((e, i) => { const r = e.getBoundingClientRect(); if (r.width > 40 && r.height > 100) return; add(svg, 'R', r) }) }
  }
  for (const box of document.querySelectorAll('.pc-bars')) {
    const bars = [...box.querySelectorAll('div[style*="column-reverse"]')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0)
    if (bars.length) { bars.sort((a, b) => a.left - b.left); let mg = null; for (let i = 1; i < bars.length; i++) { const g = bars[i].left - bars[i - 1].right; mg = mg == null ? g : Math.min(mg, g) } out.push({ title: 'HTML ' + cardOf(box), bars: bars.length, maxThick: +Math.max(...bars.map(b => b.width)).toFixed(1), minGap: mg == null ? null : +mg.toFixed(1), svgH: 0, svgW: 0 }) }
  }
  for (const [svg, layers] of groups) {
    let maxThick = 0, minGap = null, n = 0
    for (const [, rs] of layers) {
      const lefts = new Set(rs.map(r => Math.round(r.left / 2))), tops = new Set(rs.map(r => Math.round(r.top / 2)))
      const vr = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length }
      const horiz = rs.length > 2 ? (vr(rs.map(r => r.height)) < vr(rs.map(r => r.width)) && tops.size >= rs.length * 0.8) : (tops.size > lefts.size * 1.5 && lefts.size <= 3)   // thickness = the side that stays the same from bar to bar
      const key = horiz ? 'top' : 'left', sz = horiz ? 'height' : 'width', end = horiz ? 'bottom' : 'right'
      for (const r of rs) maxThick = Math.max(maxThick, r[sz])
      const uniq = []; for (const r of [...rs].sort((a, b) => a[key] - b[key])) if (!uniq.length || Math.abs(r[key] - uniq[uniq.length - 1][key]) > 1.5) uniq.push(r)
      n += uniq.length
      for (let i = 1; i < uniq.length; i++) { const gp = uniq[i][key] - Math.max(...rs.filter(r => Math.abs(r[key] - uniq[i - 1][key]) <= 1.5).map(r => r[end])); minGap = minGap == null ? gp : Math.min(minGap, gp) }
    }
    const sr = svg.getBoundingClientRect()
    const smp = [...layers].slice(0, 2).map(([k, rs]) => ({ layer: k, n: rs.length, first: rs.slice(0, 3).map(r => `${r.width.toFixed(1)}x${r.height.toFixed(1)}@${r.left.toFixed(0)},${r.top.toFixed(0)}`) }))
    if (maxThick > 0) out.push({ sample: smp, cls: [...new Set([...svg.querySelectorAll('[class*=recharts]')].map(e => e.getAttribute('class').split(' ')[0]))].slice(0, 6), title: cardOf(svg), bars: n, maxThick: +maxThick.toFixed(1), minGap: minGap == null ? null : +minGap.toFixed(1), svgH: Math.round(sr.height), svgW: Math.round(sr.width) })
  }
  return out
}
const pause = ms => new Promise(r => setTimeout(r, ms))
async function settle(page, minMs = 3000, maxMs = 70000) {
  const t0 = Date.now(); let last = null, same = 0
  while (Date.now() - t0 < maxMs) {
    await pause(1500)
    const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length + '|' + document.querySelectorAll('img').length)
    same = s === last ? same + 1 : 0; last = s
    if (same >= 3 && Date.now() - t0 >= minMs) break
  }
  await page.mouse.move(1, 1)
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r }))); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
}
async function freeze(page) {
  await page.clock.setFixedTime(new Date(CLOCK.getTime() + 60000))
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' })
  await pause(500)
}

// ---- synthetic answers for the two routes the read-only local server cannot serve (no credentials by rule) ----
const invSkus = (() => { try { return JSON.parse(fs.readFileSync('public/inv-data.json', 'utf8')).skus.map(s => [s.sku, s.category, s.subCategory]) } catch { return [] } })()
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }
function mockCogs(body) {
  const want = Array.isArray(body.skus) ? new Set(body.skus) : null
  const months = []; const [sy, sm] = body.startMonth.slice(0, 7).split('-').map(Number), [ey, em] = body.endMonth.slice(0, 7).split('-').map(Number)
  for (let y = sy, m = sm; y < ey || (y === ey && m <= em); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, '0')}-01`)
  const rows = []
  for (const [sku, cat, sub] of invSkus) { if (want && !want.has(sku)) continue; for (const month of months) rows.push({ sku, month, cogs: 60 + (hash(sku) % 340), category: cat, subCategory: sub, cogsSource: 'mock', carriedFromMonth: null }) }
  return { rows }
}

async function runVariant(browser, v, log) {
  const [W, H] = v.size.split('x').map(Number)
  const small = v.kind === 'small'
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: small, hasTouch: small, deviceScaleFactor: 1, reducedMotion: 'reduce', acceptDownloads: false })
  let curRoute = ''
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.route(/\/api\/product-cost(\?|$)/, async r => {
    try { const q = r.request(); const x = await fetch(`http://127.0.0.1:${MOCK}/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch (e) { r.abort() }
  })
  await ctx.route(/\/api\/cogs-monthly(\?|$)/, async r => {
    if (!curRoute.startsWith('inventory')) return r.fallback()
    let b = {}; try { b = JSON.parse(r.request().postData() || '{}') } catch { /* empty */ }
    r.fulfill({ status: 200, body: JSON.stringify(mockCogs(b)), contentType: 'application/json' })
  })
  await ctx.addInitScript(([k, on]) => {
    if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k)
    localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false }))
  }, [FLAG_KEY, v.flag])
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 160)))
  await page.clock.install({ time: CLOCK })
  for (const g of GROUPS) {
    const items = g.items.filter(([id]) => !pageFilter || pageFilter.includes(id))
    if (!items.length) continue
    curRoute = g.route
    try {
      await page.goto(`http://127.0.0.1:${PORT}/${g.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      await settle(page)
    } catch (e) { for (const [id] of items) log(`${v.tag} ${id} FAILED load ${e.message.slice(0, 80)}`); continue }
    for (const [id, tab] of items) {
      const base = `${OUT}/${id}__${small ? v.tag.replace(/^(phone|tablet)_/, '$1_') : v.size}`
      try {
        if (tab) {
          const t = page.getByRole('tab', { name: tab, exact: true }).first()
          if (!(await t.count())) { log(`${v.tag} ${id} skipped (no tab "${tab}" in this layout)`); continue }
          await t.click({ timeout: 8000 }); await settle(page, 2500)
        }
        await freeze(page)
        const res = await page.evaluate(MEASURE)
        fs.writeFileSync(base + '.bars.json', JSON.stringify(res, null, 1))
        const mx = res.reduce((m, c) => Math.max(m, c.maxThick), 0), mg = res.reduce((m, c) => Math.min(m, c.minGap ?? 1e9), 1e9)
        log(`${v.tag} ${id} charts=${res.length} maxBar=${mx.toFixed(1)} minGap=${mg === 1e9 ? '-' : mg.toFixed(1)} ${res.filter(c => c.maxThick > 34.5 || (c.minGap != null && c.minGap < 11.5)).map(c => c.title.slice(0, 28) + ':' + c.maxThick.toFixed(0) + '/' + (c.minGap ?? '-')).join(' | ')}`)
      } catch (e) { log(`${v.tag} ${id} FAILED ${e.message.split('\n')[0].slice(0, 100)}`) }
    }
  }
  await ctx.close()
}

const logf = `${OUT}/_capture.log`; const lines = []
const log = s => { console.log(s); lines.push(s); fs.writeFileSync(logf, lines.join('\n')) }
const browser = await chromium.launch()
const queue = [...variants]
await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, async () => { while (queue.length) { const v = queue.shift(); try { await runVariant(browser, v, log) } catch (e) { log(`${v.tag} VARIANT FAILED ${e.message.slice(0, 100)}`) } } }))
await browser.close()
log('done')
