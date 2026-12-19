// Round 3 agent G: visit every page/tab (as capture.mjs) and run an in-page probe file.
// node .laptop/g_probe.mjs <probe.js> [--vp 1366x768] [--dpr 1] [--pages id,id] [--extra] [--scale compact]
// probe.js = a file whose content is an arrow function `() => ...` evaluated in the page (returns JSON-able).
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const probe = fs.readFileSync(process.argv[2], 'utf8')
const [W, H] = arg('vp', '1366x768').split('x').map(Number), DPR = +arg('dpr', '1'), SCALE = arg('scale', 'compact')
const pageFilter = arg('pages', null)?.split(','), PORT = arg('port', '5240'), MOCK = '3001'
const CH = ['ebo', 'amazon', 'flipkart', 'blinkit', 'cred', 'firstcry', 'instamart', 'zepto', 'myntra', 'international', 'offline']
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
const EXTRA = [
  ...CH.map(c => ({ route: `sales/${c}`, items: [[`sales_ch_${c}`, null]] })),
  { route: 'sales/shopify/return_analysis', items: [['sales_returns', null]] },
  { route: 'sales/amazon/seller_central', items: [['sales_amazon_sc', null]] },
  ...['shopify', ...CH].map(c => ({ route: `pnl/${c}`, items: [[`pnl_ch_${c}`, null]] })),
  ...['domestic', 'import', 'inhouse', 'packaging'].map(c => ({ route: `pnl/product-cost/${c}`, items: [[`pnl_productcost_${c}`, null]] })),
  ...['D2C', 'Amazon', 'Flipkart', 'Myntra', 'Blinkit', 'Zepto', 'Instamart', 'CRED'].map(c => ({ route: `ads/${c}`, items: [[`ads_ch_${c.toLowerCase()}`, null]] })),
  { route: 'inventory/inventory_health', items: [['inventory_oos_loss', 'btn:Open out-of-stock loss']] },
]
const pause = ms => new Promise(r => setTimeout(r, ms))
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
await ctx.route(/supabase\.co/, r => r.abort())
await ctx.route(/\/api\/product-cost(\?|$)/, async r => { try { const q = r.request(); const x = await fetch(`http://127.0.0.1:${MOCK}/api/product-cost`, { method: 'POST', body: q.postData() || '{}', headers: { 'content-type': 'application/json' } }); r.fulfill({ status: x.status, body: await x.text(), contentType: 'application/json' }) } catch { r.abort() } })
await ctx.addInitScript(([sc]) => { localStorage.setItem('nav.newLayout.00000000-0000-4000-8000-0000000000a1', '1'); localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })); localStorage.setItem('nav.displaySize.00000000-0000-4000-8000-0000000000a1', sc) }, [SCALE])
const p = await ctx.newPage()
const CLOCK = new Date('2026-12-12T10:00:00+05:30')   // same fake clock as capture.mjs so the cached API answers are hit (never live BigQuery)
await p.clock.install({ time: CLOCK })
const out = {}
for (const g of (process.argv.includes('--extra') ? EXTRA : GROUPS)) {
  const items = g.items.filter(([id]) => !pageFilter || pageFilter.includes(id)); if (!items.length) continue
  try { await p.goto(`http://127.0.0.1:${PORT}/${g.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await pause(11000) } catch (e) { console.log(g.route, 'LOAD FAIL'); continue }
  for (const [id, tab] of items) {
    try {
      if (tab) { const t = tab.startsWith('btn:') ? p.getByRole('button', { name: tab.slice(4) }).first() : p.getByRole('tab', { name: tab, exact: true }).first(); if (!(await t.count())) continue; await t.click({ timeout: 8000 }); await pause(4000) }
      await p.clock.setFixedTime(new Date(CLOCK.getTime() + 60000)); out[id] = await p.evaluate(`(${probe})()`)
    } catch (e) { out[id] = { error: e.message.slice(0, 100) } }
    console.log(id, JSON.stringify(out[id]))
  }
}
fs.writeFileSync(arg('out', 'C:/wt-revamp-baseline/laptop/g_probe_out.json'), JSON.stringify(out, null, 1))
await b.close()
