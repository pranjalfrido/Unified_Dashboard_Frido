// Per-user page access checks for NavAI tools (lib/pageAccess.js). Run: node scripts/test-page-access.mjs
import { checkEndpoint, checkPnl, checkOos, checkCn, checkRawSql, checkInventoryCost, checkHidden, hiddenPageKeys, normaliseAccess } from '../lib/pageAccess.js'
const u = (isAdmin, tabs) => ({ access: normaliseAccess({ isAdmin, tabs }) })
const rows = [
  // Product Cost keys (P&L → Product Cost Analysis) never count as channel P&L access
  ['Product Cost (Domestic) key reads bq', checkEndpoint(u(false, ['ask', 'pnl:product-cost:domestic']), 'bq', {}).ok, false],
  ['Product Cost keys (all four) read pnl-data', checkEndpoint(u(false, ['pnl:product-cost:overall', 'pnl:product-cost:domestic', 'pnl:product-cost:import', 'pnl:product-cost:inhouse']), 'pnl-data', {}).ok, false],
  ['Product Cost key reads pnl-data-lastmonth', checkEndpoint(u(false, ['pnl:product-cost:overall']), 'pnl-data-lastmonth', {}).ok, false],
  ['Product Cost key reads cogs-monthly', checkEndpoint(u(false, ['pnl:product-cost:import']), 'cogs-monthly', {}).ok, false],
  ['Product Cost key reads bq P&L paths', checkEndpoint(u(false, ['pnl:product-cost:overall']), 'bq', { paths: ['pnl.kpis'] }).ok, false],
  ['old single Product Cost key reads pnl-data', checkEndpoint(u(false, ['pnl:product-cost']), 'pnl-data', {}).ok, false],
  // Packaging tab key (2026-12-11): opens P&L → Product Cost → Packaging only, never channel P&L / Sales / COGS data.
  ['Packaging key reads pnl-data', checkEndpoint(u(false, ['pnl:product-cost:packaging']), 'pnl-data', {}).ok, false],
  ['Packaging key reads bq', checkEndpoint(u(false, ['ask', 'pnl:product-cost:packaging']), 'bq', {}).ok, false],
  ['Packaging key reads cogs-monthly', checkEndpoint(u(false, ['pnl:product-cost:packaging']), 'cogs-monthly', {}).ok, false],
  ['Packaging key asks Overall P&L (pnl tool)', checkPnl(u(false, ['pnl:product-cost:packaging']), 'all').ok, false],
  ['channel key + Packaging key reads pnl-data', checkEndpoint(u(false, ['pnl:product-cost:packaging', 'pnl:all']), 'pnl-data', {}).ok, true],
  ['Product Cost key asks Overall P&L (pnl tool)', checkPnl(u(false, ['pnl:product-cost:overall']), 'all').ok, false],
  ['channel key still reads pnl-data', checkEndpoint(u(false, ['pnl:amazon']), 'pnl-data', {}).ok, true],
  ['channel key + Product Cost key reads pnl-data', checkEndpoint(u(false, ['pnl:product-cost:domestic', 'pnl:all']), 'pnl-data', {}).ok, true],
  ['stored group key pnl still reads pnl-data (as before)', checkEndpoint(u(false, ['pnl']), 'pnl-data', {}).ok, true],
  ['admin reads pnl-data', checkEndpoint(u(true, []), 'pnl-data', {}).ok, true],
  ['no access object (direct call) -> denied everywhere', checkEndpoint({ access: normaliseAccess(undefined) }, 'bq', {}).ok, false],
  ['admin reads inward', checkEndpoint(u(true, []), 'inward').ok, true],
  ['inward-only user reads inward', checkEndpoint(u(false, ['inventory:inward']), 'inward-data').ok, true],
  ['inward-only user reads logistics', checkEndpoint(u(false, ['inventory:inward']), 'logistics').ok, false],
  ['sales:shopify user reads bq', checkEndpoint(u(false, ['sales:shopify']), 'bq', {}).ok, true],
  ['sales:shopify user reads bq ads paths', checkEndpoint(u(false, ['sales:shopify']), 'bq', { paths: ['ads.kpis'] }).ok, false],
  ['ads:all user reads bq ads paths', checkEndpoint(u(false, ['ads:all']), 'bq', { paths: ['ads.kpis'] }).ok, true],
  ['unknown endpoint, non-admin', checkEndpoint(u(false, ['overview']), 'financial-mis').ok, false],
  ['pnl:amazon user asks D2C P&L', checkPnl(u(false, ['pnl:amazon']), 'shopify').ok, false],
  ['pnl:amazon user asks Amazon P&L', checkPnl(u(false, ['pnl:amazon']), 'amazon').ok, true],
  ['CN Received: user with only logistics (Performance)', checkCn(u(false, ['ask', 'logistics'])).ok, false],
  ['CN Received: user with only documents', checkCn(u(false, ['ask', 'documents'])).ok, false],
  ['CN Received: logistics:cost:b2c opens it', checkCn(u(false, ['ask', 'logistics:cost:b2c'])).ok, true],
  ['CN Received: logistics:cost opens it', checkCn(u(false, ['ask', 'logistics:cost'])).ok, true],
  ['CN Received: admin', checkCn(u(true, ['ask'])).ok, true],
  ['CN Received: refusal text is the standard one', /ask your admin/i.test(checkCn(u(false, ['ask'])).text), true],
  ['CN Received: an MCP caller (no access field) is authorised by its role', checkCn({ email: 'x', access: undefined }).ok, true],
  ['OOS without inventory tab', checkOos(u(false, ['inventory:sales'])).ok, false],
  ['raw SQL: non-admin with only ask', checkRawSql(u(false, ['ask'])).ok, false],
  ['raw SQL: non-admin with ask + sales tabs, no ask:sql', checkRawSql(u(false, ['ask', 'sales:all'])).ok, false],
  // one NavAI permission (1 Jan 2027): free SQL is admins only, by role; the retired ask:sql key grants nothing
  ['raw SQL: non-admin with ask + retired ask:sql', checkRawSql(u(false, ['ask', 'ask:sql'])).ok, false],
  ['raw SQL: admin', checkRawSql(u(true, [])).ok, true],
  ['raw SQL: refusal text is the polite message', /^Free SQL is for admins only\. Answer from the verified tools/.test(checkRawSql(u(false, ['ask'])).text), true],
  ['ask:sql does not open any page', checkEndpoint(u(false, ['ask', 'ask:sql']), 'bq', {}).ok, false],
  // Overview section keys (21 Dec 2026)
  ['overview-only user: bq without ad paths', checkEndpoint(u(false, ['overview']), 'bq', { paths: ['chMap'] }).ok, true],
  ['overview-only user: bq ads.* refused', checkEndpoint(u(false, ['overview']), 'bq', { paths: ['ads.totals'] }).ok, false],
  ['overview-only user: bq pnlRawAdSpend refused', checkEndpoint(u(false, ['overview']), 'bq', { paths: ['pnlRawAdSpend'] }).ok, false],
  ['sales user: bq pnlAdSpendMap refused', checkEndpoint(u(false, ['sales:shopify']), 'bq', { paths: ['pnlAdSpendMap'] }).ok, false],
  ['overview + overview:ads: bq ads.* allowed', checkEndpoint(u(false, ['overview', 'overview:ads']), 'bq', { paths: ['ads.totals'] }).ok, true],
  ['overview:ads alone does not open bq sales', checkEndpoint(u(false, ['overview:ads']), 'bq', { paths: ['chMap'] }).ok, false],
  ['overview:ads opens ads-data', checkEndpoint(u(false, ['overview', 'overview:ads']), 'ads-data', {}).ok, true],
  ['overview-only user: ads-data refused', checkEndpoint(u(false, ['overview']), 'ads-data', {}).ok, false],
  ['overview:customers opens customer', checkEndpoint(u(false, ['overview', 'overview:customers']), 'customer', {}).ok, true],
  ['overview-only user: customer refused', checkEndpoint(u(false, ['overview']), 'customer', {}).ok, false],
  ['overview:inventory opens inv-data-7d and sales-alloc-data', checkEndpoint(u(false, ['overview', 'overview:inventory']), 'inv-data-7d', {}).ok && checkEndpoint(u(false, ['overview', 'overview:inventory']), 'sales-alloc-data', {}).ok, true],
  ['overview:inventory does not open inv-data-30d', checkEndpoint(u(false, ['overview', 'overview:inventory']), 'inv-data-30d', {}).ok, false],
  ['overview:sales / overview:logistics alone open nothing extra', checkEndpoint(u(false, ['overview:sales', 'overview:logistics']), 'logistics', {}).ok, false],
  ['P&L channel user may read bq ads paths (same as the dashboard rule)', checkEndpoint(u(false, ['pnl:amazon']), 'bq', { paths: ['ads.totals'] }).ok, true],
  ['raw SQL admin', checkRawSql(u(true, [])).ok, true],
  ['MCP user (no access prop) raw SQL', checkRawSql({}).ok, true],
  ['Inventory cost: user with inventory:cost', checkInventoryCost(u(false, ['ask', 'inventory:cost'])).ok, true],
  ['Inventory cost: user with only Inventory Health (inventory) is refused', checkInventoryCost(u(false, ['ask', 'inventory'])).ok, false],
  ['Inventory cost: user with inward only is refused', checkInventoryCost(u(false, ['ask', 'inventory:inward'])).ok, false],
  ['Inventory cost: admin', checkInventoryCost(u(true, ['ask'])).ok, true],
  ['Inventory cost: refusal is the standard text', /ask your admin/i.test(checkInventoryCost(u(false, ['ask'])).text), true],
  ['Inventory cost: an MCP caller (no access field) is authorised by its role', checkInventoryCost({ email: 'x', access: undefined }).ok, true],
  ['cogs-monthly opens with inventory:cost (the card reads it)', checkEndpoint(u(false, ['inventory:cost']), 'cogs-monthly', {}).ok, true],
  ['cogs-monthly stays closed to a user with only inventory (Health)', checkEndpoint(u(false, ['inventory']), 'cogs-monthly', {}).ok, false],
  ['hidden page list is loaded', hiddenPageKeys().length > 0, true],
  ['hidden page: non-admin is refused', checkHidden(u(false, ['ask', 'documents']), 'alerts-phase2').ok, false],
  ['hidden page: the refusal does not mention the page or admins', checkHidden(u(false, ['ask']), 'alerts-phase2').text === "I don't have access to that.", true],
  ['hidden page: admin allowed', checkHidden(u(true, ['ask']), 'alerts-phase2').ok, true],
  ['hidden page: a permission key in the list is refused for non-admin even with the tab', checkHidden(u(false, ['ask', 'documents:cn-manage']), 'documents:cn-manage').ok, false],
  ['hidden page as an endpoint name: non-admin gets the hidden refusal', checkEndpoint(u(false, ['overview']), 'alerts-phase2').text === "I don't have access to that.", true],
  ['a page that is not hidden is unaffected', checkHidden(u(false, ['ask']), 'inventory:cost').ok, true],
]
let failed = 0
const check = (n, got, want) => { const ok = got === want; if (!ok) failed++; console.log(ok ? 'OK  ' : 'FAIL', n, '->', got) }
for (const [n, got, want] of rows) check(n, got, want)

// (e) every endpoint NavAI can call: a user with no tabs is refused, an admin is allowed, and a user holding only the page's
// own tab is allowed while one holding only some other page's tab is refused.
const { ENDPOINTS } = await import('../lib/dashboardApi.js')
const ONLY = { 'bq': 'sales:shopify', 'pnl-data': 'pnl:all', 'pnl-data-lastmonth': 'pnl:all', 'ads-data': 'ads:all', 'return-analysis': 'sales:shopify', 'returns': 'sales:all', 'cat-daily': 'sales:amazon', 'cogs-monthly': 'pnl:amazon', 'logistics': 'logistics', 'logistics-data': 'logistics', 'logistics-data-forward': 'logistics', 'logistics-data-forward-cod': 'logistics', 'logistics-data-forward-prepaid': 'logistics', 'logistics-data-forward-lastmonth': 'logistics', 'logistics-data-reverse': 'logistics', 'logistics-cost-data': 'logistics:cost:b2c', 'courier-allocation': 'logistics:cost:all', 'inventory': 'inventory', 'inventory-oos': 'inventory', 'inv-data-7d': 'inventory', 'inv-data-15d': 'inventory', 'inv-data-30d': 'inventory:detail', 'sales-allocation': 'inventory:sales', 'sales-alloc-data': 'inventory:sales', 'inward': 'inventory:inward', 'inward-data': 'inventory:inward', 'customer': 'customer', 'customer-support': 'customer:support' }
const unknown = Object.keys(ENDPOINTS).filter(e => !(e in ONLY))
check('every NavAI endpoint has a page rule in this test', unknown.length === 0, true)
for (const e of Object.keys(ENDPOINTS)) {
  const mine = ONLY[e], other = ['documents', 'overview'].includes(mine) ? 'ask' : (mine.startsWith('logistics') ? 'customer' : 'logistics')
  check(`${e}: user with no tabs refused`, checkEndpoint(u(false, []), e, {}).ok, false)
  check(`${e}: user with only the page's tab (${mine}) allowed`, checkEndpoint(u(false, [mine]), e, {}).ok, true)
  check(`${e}: user with only another page's tab (${other}) refused`, checkEndpoint(u(false, [other]), e, {}).ok, false)
  check(`${e}: admin allowed`, checkEndpoint(u(true, []), e, {}).ok, true)
}
check('financial-mis (removed) is not callable', 'financial-mis' in ENDPOINTS, false)
check('logistics-cost live endpoint (write actions in its body) is not callable', 'logistics-cost' in ENDPOINTS, false)

console.log(failed ? failed + ' check(s) FAILED' : 'All checks passed')
process.exit(failed ? 1 : 0)
