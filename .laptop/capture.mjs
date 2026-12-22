// Laptop-polish capture: every new-layout tab/sub-tab at four laptop sizes (png + measurement json + numbers txt),
// plus phone/tablet regression shots (png only), with the new-layout flag off and on.
// Usage: node .laptop/capture.mjs <before|after> [--pages id,id] [--vps 1366x768,...] [--workers 4] [--port 5240] [--only laptop|small] [--mock-port 3001]
// Needs: the app on --port (VITE_FEEDBACK_LOCAL=1 build of this worktree) and the local read-only API server (.tmp_live/server_all.mjs, :3020).
// Product cost is answered by a synthetic mock (.tmp_pc/mock_server.mjs, :3001) because the real route needs Supabase credentials.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { measurePage, pageText, OUT_ROOT } from './measure.mjs'
import { barsInPage, scanInPage, chartsInPage } from './scan.mjs'
const PALETTE = ['#1f5a3d', '#5e9a78', '#c8a96a', '#6b7c86', '#a8c9b3', '#8c7651', '#d8c9a0', '#e3e8e5']

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const SET = process.argv[2]
if (!/^[a-z0-9_]+$/.test(SET)) { console.error('first argument must be before or after'); process.exit(1) }
const PORT = arg('port', '5240'), MOCK = arg('mock-port', '3001'), WORKERS = +arg('workers', '4'), ONLY = arg('only', 'all')
const DPR = +arg('dpr', '1'), SCALE = arg('scale', 'larger')   // --scale compact turns the display-size rule on (default keeps the old unscaled look); --dpr 1.5 emulates a high-DPI laptop
const OUT = `${OUT_ROOT}/${SET}`; fs.mkdirSync(OUT, { recursive: true })
const FLAG_KEY = 'nav.newLayout.00000000-0000-4000-8000-0000000000a1'
const CLOCK = new Date('2026-12-12T10:00:00+05:30')

// group = one route loaded once per viewport; items = the tabs clicked inside it (tab null = whatever opens by default)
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
// --extra: the sweep pages that have no mockup / were not in STEP 0 (every Sales / P&L / Ads channel, Returns, Product cost sub-tabs, OOS loss)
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
const LAPTOP = ['1280x720', '1366x768', '1440x900', '1920x1080']
const SMALL = [['phone', '390x844'], ['phone', '360x780'], ['tablet', '768x1024']]
let variants = []
const vpArg = arg('vps', null)
if (ONLY !== 'small') for (const v of (vpArg ? vpArg.split(',').filter(x => /^\d+x\d+$/.test(x) && +x.split('x')[0] >= 1024) : LAPTOP)) variants.push({ kind: 'laptop', size: v, flag: true, tag: v })
if (ONLY !== 'laptop') for (const [k, v] of SMALL) for (const flag of [false, true]) if (!vpArg || vpArg.split(',').includes(v)) variants.push({ kind: 'small', size: v, flag, tag: `${k}_${v}${flag ? '_flag' : ''}` })
const EXTRA_ON = process.argv.includes('--extra')
const pageFilter = arg('pages', null)?.split(',')

const pause = ms => new Promise(r => setTimeout(r, ms))
async function settle(page, minMs = 3000, maxMs = 70000) {
  const t0 = Date.now(); let last = null, same = 0
  while (Date.now() - t0 < maxMs) {
    await pause(1500)
    const s = await page.evaluate(() => document.body.innerText.length + '|' + document.querySelectorAll('svg').length + '|' + document.querySelectorAll('img').length)
    same = s === last ? same + 1 : 0; last = s
    // still loading = the splash logo (tiny page text) or a visible "Loading" line: keep waiting (up to maxMs)
    const busy = await page.evaluate(() => document.body.innerText.length < 400 || /Loading (the|…|\.\.\.)|Loading…/.test(document.body.innerText))
    if (same >= 3 && Date.now() - t0 >= minMs && (!busy || Date.now() - t0 > 30000)) break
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
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: small, hasTouch: small, deviceScaleFactor: small ? 1 : DPR, reducedMotion: 'reduce', acceptDownloads: false })
  let curRoute = ''
  await ctx.route(/supabase\.co/, r => r.abort())
  await ctx.route(/\/api\/product-cost(\?|$)/, async r => {
    try { const q = r.request(); const x = await fetch(`http://127.0.0.1:${MOCK}/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch (e) { r.abort() }
  })
  // RA_FIXTURE=<file>: answer /api/return-analysis from a local JSON file (synthetic fields for pages whose cached answer predates a field)
  if (process.env.RA_FIXTURE) await ctx.route(/\/api\/return-analysis(\?|$)/, r => r.fulfill({ status: 200, body: fs.readFileSync(process.env.RA_FIXTURE, 'utf8'), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }))
  // SUBPREV_FIXTURE=<file>: answer /sales-data.json from a local file (cache copy with synthetic per-D2C-sub-channel previous-period and geo fields: filled state of the Sales D2C sub-tabs)
  if (process.env.SUBPREV_FIXTURE) await ctx.route(/\/sales-data\.json(\?|$)/, r => r.fulfill({ status: 200, body: fs.readFileSync(process.env.SUBPREV_FIXTURE, 'utf8'), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }))
  // ADS_FIXTURE=<file>: answer /ads-data.json from a local file (E2: cache copy with synthetic net-revenue fields, to show the filled state)
  if (process.env.ADS_FIXTURE) await ctx.route(/\/ads-data\.json(\?|$)/, r => r.fulfill({ status: 200, body: fs.readFileSync(process.env.ADS_FIXTURE, 'utf8'), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }))
  await ctx.route(/\/api\/cogs-monthly(\?|$)/, async r => {
    if (!curRoute.startsWith('inventory')) return r.fallback()
    let b = {}; try { b = JSON.parse(r.request().postData() || '{}') } catch { /* empty */ }
    r.fulfill({ status: 200, body: JSON.stringify(mockCogs(b)), contentType: 'application/json' })
  })
  await ctx.addInitScript(([k, on, sc]) => {
    if (on) localStorage.setItem(k, '1'); else localStorage.removeItem(k)
    localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false }))
    localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc)
  }, [FLAG_KEY, v.flag, SCALE])
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 160)))
  await page.clock.install({ time: CLOCK })
  for (const g of (EXTRA_ON ? EXTRA : GROUPS)) {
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
          const t = tab.startsWith('btn:') ? page.getByRole('button', { name: tab.slice(4) }).first() : page.getByRole('tab', { name: tab, exact: true }).first()
          if (!(await t.count())) { log(`${v.tag} ${id} skipped (no tab "${tab}" in this layout)`); continue }
          await t.click({ timeout: 8000 }); await settle(page, 2500)
        }
        await freeze(page)
        if (!small) {
          const m = await measurePage(page); m.page = id; m.route = g.route; m.tab = tab; m.pageErrors = errs.slice(-3)
          try { m.bars = await page.evaluate(barsInPage); m.scan = await page.evaluate(scanInPage, PALETTE); m.charts = await page.evaluate(chartsInPage) } catch (e) { m.scanError = String(e.message).slice(0, 120) }
          fs.writeFileSync(base + '.json', JSON.stringify(m, null, 1))
          fs.writeFileSync(base + '.txt', await pageText(page))
          const zz = await page.evaluate(() => +document.documentElement.getAttribute('data-dscale') || 1)
          const full = Math.min(16000, Math.max(H, Math.ceil((m.root.top + m.root.scrollHeight) * zz)))
          await page.setViewportSize({ width: W, height: full }); await pause(1500)
          await page.screenshot({ path: base + '.png' })
          await page.setViewportSize({ width: W, height: H }); await pause(500)
          log(`${v.tag} ${id} ok  cards=${m.cardCount} lG=${m.leftGutter} rG=${m.rightGutter} head=${m.headlineCard?.height} maxEmpty=${m.maxBottomEmpty} overflow=${m.overflowElements.filter(o => !o.scrollsOnPurpose).length} apiErr=${m.flags.apiError}`)
        } else {
          await page.addStyleTag({ content: '.app-shell,.app-main,.app-main>div,.page-scroll{height:auto!important;max-height:none!important;overflow-x:clip!important;overflow-y:visible!important}' }); await pause(800)
          await page.screenshot({ path: base + '.png', fullPage: true })
          log(`${v.tag} ${id} ok`)
          // the release-heights style stays on this page; reload the route for the next tab so every shot starts clean
          if (items.length > 1) { await page.reload({ waitUntil: 'domcontentloaded' }); await settle(page) }
        }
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
