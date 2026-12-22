// Screenshot every changed screen (read-only, cached API). node .parity/shoot.mjs --port 5430 --out DIR [--widths 390,360,768,1366] [--states loaded,loading] [--only regex] [--user admin] [--set all|asha] [--workers 3]
import { chromium } from 'playwright'
import fs from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const PORT = arg('port', '5430'), OUT = arg('out', '.parity/shots'), WIDTHS = arg('widths', '390,360,768,1366').split(',').map(Number)
const STATES = arg('states', 'loaded').split(','), ONLY = arg('only', ''), USER = arg('user', 'admin'), SET = arg('set', 'all'), W = +arg('workers', 3)
const CH = ['ebo','amazon','flipkart','blinkit','cred','firstcry','instamart','zepto','myntra','international','offline']
const REV = ['btn:Filters', 'btn:Reverse', 'btn:Done']
let ITEMS = [
  ['overview','overview'],
  ['sales_all','sales/all'],['sales_shopify','sales/shopify'],...CH.map(c=>[`sales_${c}`,`sales/${c}`]),
  ['sales_myfrido','sales/shopify/myfrido'],['sales_mobility','sales/shopify/mobility'],
  ['sales_amz_sc','sales/amazon/seller_central'],['sales_amz_vc','sales/amazon/vendor_central'],
  ['sales_returns','sales/shopify/return_analysis'],
  ...['B2B','Stockist','MT GT','Miscellaneous'].map(s=>[`sales_offline_${s.replace(/\W/g,'')}`,'sales/offline',[s]]),
  ['pnl_all','pnl/all'],['pnl_shopify','pnl/shopify'],...CH.map(c=>[`pnl_${c}`,`pnl/${c}`]),
  ['pnl_amz_vc','pnl/amazon',['Vendor Central']],['pnl_off_stockist','pnl/offline',['Stockist']],
  ...['overall','domestic','import','inhouse','packaging'].map(c=>[`pc_${c}`,`pnl/product-cost/${c}`]),
  ['ads_all','ads'],...['D2C','Amazon','Flipkart','Myntra','Blinkit','Zepto','Instamart','CRED'].map(c=>[`ads_${c}`,`ads/${c}`]),
  ['inv_health','inventory/inventory_health'],['inv_sa','inventory/sales_allocation'],['inv_inward','inventory/inward'],
  ['logi_fwd','logistics/performance_analytics'],['logi_rev','logistics/performance_analytics',REV],
  ['cost_overview','logistics/cost_analytics'],['cost_b2c','logistics/cost_analytics',['B2C']],['cost_ftl','logistics/cost_analytics',['FTL/PTL']],['cost_3pl','logistics/cost_analytics',['3PL']],
  ['alloc','logistics/courier_allocation'],['cn_received','cn-received'],
  ['cust_overview','customer'],...['Acquisition','Retention','Purchase behaviour','Segments & RFM','Spend & discounts'].map(t=>[`cust_${t.replace(/\W/g,'')}`,'customer',[t]]),
  ['support_overview','customer-support'],...['Volume','Speed & SLA','Calls','Demand','Pending','Detailed KPIs'].map(t=>[`support_${t.replace(/\W/g,'')}`,'customer-support',[t]]),
  ['agent','agent-activity'],
]
if (SET === 'asha') ITEMS = ITEMS.filter(i => ['overview','sales_all','sales_shopify','pnl_all','ads_all','inv_health','inv_sa','logi_fwd','cost_overview','cust_overview','support_overview'].includes(i[0]))
if (arg('old', '') === '1') ITEMS = ITEMS.map(([id, r, t]) => [id, r, t && t.map(x => ({ 'Purchase behaviour': 'Behaviour', 'Segments & RFM': 'Segments', 'Spend & discounts': 'Discounts' }[x] || x))])
const only = ONLY ? new RegExp(ONLY) : null
const todo = []
for (const it of ITEMS) for (const w of WIDTHS) for (const st of STATES) if ((!only || only.test(it[0])) && !(st === 'loading' && w === 1366 && false)) todo.push([w, st, ...it])
fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch()
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function clickText(page, t) {
  if (t.startsWith('btn:')) { const l = page.getByRole('button', { name: t.slice(4), exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true } return false }
  for (const l of [page.getByRole('tab', { name: t, exact: true }), page.getByRole('button', { name: t, exact: true }), page.getByText(t, { exact: true })]) {
    const n = await l.count()
    for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).scrollIntoViewIfNeeded().catch(() => {}); await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true }
  }
  return false
}
async function one([w, st, id, route, tabs = []]) {
  const small = w < 1024
  const ctx = await b.newContext({ viewport: { width: w, height: small ? 844 : 900 }, isMobile: small, hasTouch: small })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const page = await ctx.newPage()
  await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  let status = 'ok'
  const file = `${OUT}/${id}__${w}__${st}.png`
  try {
    await page.goto(`http://127.0.0.1:${PORT}/${route}?as=${USER}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    if (st === 'loading') { await sleep(900) }
    else {
      const settle = async (min = 4000) => { let last = '', same = 0; const t0 = Date.now(); while (Date.now() - t0 < 60000) { await sleep(1500); const s = await page.evaluate(() => document.body.innerText.length + '|' + /Loading/.test(document.body.innerText)); same = s === last ? same + 1 : 0; last = s; if (same >= 3 && Date.now() - t0 > min && !/true$/.test(s)) break } }
      await settle()
      for (const t of tabs) { if (!(await clickText(page, t))) status = 'tab-missing:' + t; await settle(3000) }
      await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' }).catch(() => {})
      await sleep(400)
    }
    const hs = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (small && hs > 0) status += ` HSCROLL+${hs}`
    // the app scrolls inside a container: grow the viewport to the tallest scroller so the whole page is in one shot
    const need = await page.evaluate(() => { let best = 0, off = 0; for (const e of document.querySelectorAll('*')) { if (e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 300) { const oy = getComputedStyle(e).overflowY; if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > best) { best = e.scrollHeight; off = window.innerHeight - e.clientHeight } } } return best ? best + off : 0 })
    if (need && st === 'loaded') { await page.setViewportSize({ width: w, height: Math.min(Math.max(need, 844), 9000) }); await sleep(1200) }
    await page.screenshot({ path: file, fullPage: false }).catch(e => { status = 'shot-fail' })
  } catch (e) { status = 'ERR ' + String(e.message).slice(0, 80) }
  await ctx.close()
  console.log(w, st, id, status)
}
let i = 0
await Promise.all(Array.from({ length: W }, async () => { while (i < todo.length) await one(todo[i++]) }))
await b.close()
