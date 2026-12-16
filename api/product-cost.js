/* global process */
import { createClient } from '@supabase/supabase-js'
import { BigQuery } from '@google-cloud/bigquery'
import { getBQ } from './_bq.js'
import { computeDomestic, detailFor, addMonths } from './_productCostCalc.js'
import { computeImport, detailImport, computeOverall, detailOverall } from './_importCostCalc.js'
import { kpis, composition, srcRangeOf, boughtByMonth } from '../src/pnl/productCostViews.js'
import { computePackagingTab, detailPackaging, pkgGapsOf, PKG_GAP_KEYS, boughtUsedWindow, highShareOf, pickerEndMonth } from './_packagingTab.js'
import { pcSpecsFor, PC_SOURCES } from './_permissionMap.js'
import { REVIEW_KEY, REVIEW_ACTIONS, adjFrom, liveLineKeys, buildQueue, buildPkgQueue, PKG_PREFIX, snapshotOf, diffSnapshot, validateAdjustment, reviewStore, prevMonth } from './_pcReview.js'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md). Read-only: computes COGS per SKU per month on request
// from the purchase ledgers (domestic, import, packaging), the Tally-name → SKU mapping (BigQuery, the master), the
// packaging master and BOM. Nothing is written anywhere; product_cogs_monthly is only read, to compare. Runs only when
// the page is opened.
//
// POST { startMonth: 'YYYY-MM', endMonth: 'YYYY-MM', source?: 'domestic'|'import'|'overall'|'inhouse'|'packaging' }
//        packaging (2026-12-11): the Packaging tab (api/_packagingTab.js) — summary and action 'gaps' only.
//        → summary: KPIs / charts / small lists, SKU rows for the end month only, gap counts
//      { …same, action: 'rows', month }                → SKU rows (+ their SKU info) for one month (table, Excel export)
//      { …same, action: 'gaps' }                       → the Gaps lists (loaded when Gaps is opened)
//      { …same, action: 'detail', sku, month }         → drill-down for one SKU and month
// Review & sign-off (reviewers: admins + 'pnl:product-cost:review'; api/_pcReview.js, docs/product-cost/review-signoff.sql):
//      { …same, action: 'review', month? }              → the month's review queue, adjustments, sign-off state
//      { action: 'approve', month, skus, undo?, note? }  → approve / un-approve SKU-months
//      { action: 'adjust', kind, … , reason }            → exclude a purchase line / override a product or packaging rate
//      { action: 'unadjust', id, reason }               → undo an adjustment
//      { …same, action: 'signoff', month, note? }       → sign off a month (snapshot); open items need an admin + note
//      { …same, action: 'reopen', month, reason }       → admin: re-open a signed-off month
// Adjustments change Product Cost's own numbers only (the P&L still uses product_cogs_monthly).
// The response never carries every month's rows, so its size stays flat as months are added (Vercel's 4.5 MB limit).
// Each source fetches only its own data (the Overall sub-tab needs both ledgers, the others one).
// Access: active admins, or a user granted the key of the requested source ('pnl:product-cost:<source>'; the old single
// 'pnl:product-cost' counts as every source). The middleware applies the same rule (api/_permissionMap.js, pcSpecsFor).
// Data health lists (action 'gaps') and the gap counts / cards in the summary are for admins only.
//
// Supabase tables are read with the caller's own login (authenticated role + RLS, the same rights the uploader pages
// use), so this route needs no new grant for the service role.

// Uploads saved from this time on carry the right date: the uploader date fix (PR #102, 2d1a8cf4) went live in production
// at 2026-12-04 06:36:58 UTC. All three ledgers were restored with Tally dates at 06:42 UTC that day, so no stored row is
// shifted any more; only a row inserted before this time would get +1 day. null = correct all rows.
export const PARSER_DATE_FIX_AT = '2026-12-04T06:36:58Z'

const TTL_MS = 10 * 60 * 1000
const cache = new Map() // key → { at, value: Promise }
// The promise is stored before it settles, so concurrent requests (e.g. several tabs loading at once) share one
// in-flight load instead of each starting their own. A failed load is dropped so the next request retries.
const cached = (key, fn, store = cache, ttl = TTL_MS) => {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.value
  const value = Promise.resolve().then(fn)
  store.set(key, { at: Date.now(), value })
  value.catch(() => { if (store.get(key)?.value === value) store.delete(key) })
  if (store.size > 40) store.delete(store.keys().next().value)
  return value
}

// BigQuery results (mapping, item master, 60-day sales) change about once a day, so they are kept for 6 hours in their
// own store (never evicted by the ledger/month keys); the Supabase ledgers keep the 10-minute TTL so a fresh upload
// still shows within 10 minutes.
export const BQ_TTL_MS = 6 * 60 * 60 * 1000
const bqCache = new Map()

function serviceClient() {
  const url = process.env.SUPABASE_PROJECT_URL, key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_SECRET_KEY')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}
function userClient(token) {
  const url = process.env.SUPABASE_PROJECT_URL, anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anon) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_ANON_KEY')
  return createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { autoRefreshToken: false, persistSession: false } })
}

// Who may call this route, for the source asked. `admin` is the service-role client (injected by the unit tests).
export async function checkAccess(req, admin = null) {
  const body = req.body || {}
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return { status: 401, error: 'Unauthorized' }
  admin = admin || serviceClient()
  const { data: u, error } = await admin.auth.getUser(token)
  if (error || !u?.user) return { status: 401, error: 'Invalid session' }
  const { data: p } = await admin.from('user_profiles').select('is_admin, is_active').eq('user_id', u.user.id).maybeSingle()
  if (!p?.is_active) return { status: 403, error: 'Inactive account' }
  const user = { id: u.user.id, email: u.user.email || null }
  if (p.is_admin) return { token, isAdmin: true, isReviewer: true, user }
  const { data: perms } = await admin.from('user_permissions').select('tab').eq('user_id', u.user.id)
  const tabs = (perms || []).map(x => x.tab)
  const need = pcSpecsFor(body)
  if (need.some(k => k !== 'admin' && tabs.includes(k))) return { token, isAdmin: false, isReviewer: tabs.includes(REVIEW_KEY), user }
  return { status: 403, error: body.action === 'gaps' ? 'Data health is for admins and reviewers' : REVIEW_ACTIONS.includes(body.action) ? 'Review is for admins and reviewers' : `No access to Product Cost ${PC_SOURCES.includes(body.source) ? body.source : body.source == null ? 'domestic' : 'source'}` }
}

// One page, retried once after 2 s: Supabase's REST layer now and then answers "Could not query the database for the
// schema cache. Retrying." for a moment.
async function page(build) {
  const first = await build()
  if (!first.error) return first
  await new Promise(r => setTimeout(r, 2000))
  return build()
}

async function fetchAll(sb, table, cols, apply = q => q) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(() => apply(sb.from(table).select(cols)).order('id', { ascending: true, nullsFirst: true }).range(from, from + 999))
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) return out
  }
}
// Tables without an id column: paginate on their own key.
async function fetchAllBy(sb, table, cols, orderCols, apply = q => q) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(() => {
      let q = apply(sb.from(table).select(cols))
      for (const c of orderCols) q = q.order(c, { ascending: true })
      return q.range(from, from + 999)
    })
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) return out
  }
}

// unit_of_measure: for the booking check "bought per Kg / Roll / Box" (Data health, 2026-12-06).
const LEDGER_COLS = 'id, inserted_at, date, product_name, vendor_name, voucher_type, voucher_no, quantity, line_item_gross_total_exc_gst, unit_of_measure'
const IMPORT_COLS = 'id, inserted_at, date, product_name, vendor_name, voucher_type, voucher_no, quantity, gross_total_usd, gross_total_rs, roe, ledger_name'

// Loaders take a Supabase client, or a user's token (then the caller's own login + RLS is used).
const clientOf = x => (typeof x === 'string' ? userClient(x) : x)

// Start of the 60-day sales window as a date literal: the same day BigQuery's DATE_SUB(CURRENT_DATE(), INTERVAL 60 DAY)
// gives (CURRENT_DATE() is UTC). A literal keeps the query text identical all day, so BigQuery's free result cache
// serves every repeat until the sales table changes (CURRENT_DATE() would disable that cache).
export function salesWindowStart(now = new Date(), days = 60) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days))
  return d.toISOString().slice(0, 10)
}
export const BQ_SQL = {
  mapping: 'SELECT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping`',
  items: `
      SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, ANY_VALUE(TRIM(Product_Code)) AS sku, ANY_VALUE(TRIM(Name)) AS name,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Category_Name)) END AS category,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Sub_category)) END AS sub_category
      FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
      WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key`,
  // Last 60 days of sales, ex-GST (same window and statuses as api/cogs-context.js), plus the last 30 days of the same rows
  // for the selling price (ASP): conditional sums in the same scan, so the bytes read don't change.
  sales: (start, start30) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(start30)) throw new Error('bad sales window start')
    return `
      SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key, SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue,
        SUM(IF(OrderDate >= DATE '${start30}', CAST(ItemQty AS FLOAT64), 0)) AS qty30, SUM(IF(OrderDate >= DATE '${start30}', SellingPrice_Exc_GST, 0)) AS revenue30
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate >= DATE '${start}' AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
        AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
      GROUP BY sku_key`
  },
}
// Packaging tab, Bought vs used: units sold in one window [@start, @end] (same table and statuses as `sales`). Both
// dates are query parameters; @end is the last packaging-ledger date (never CURRENT_DATE()), so the text + parameters
// stay the same until a new packaging upload moves that date and BigQuery's result cache serves every repeat.
// Runs only from the Packaging tab (summary / drill-down / review), never for the other tabs or pages.
BQ_SQL.salesRange = `
      SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key, SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate BETWEEN @start AND @end AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
        AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
      GROUP BY sku_key`
const okDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
// Runs salesRange with a bytes cap and logs one line with the bytes billed (cache hits bill 0).
// Dates go in as BigQuery.date(): the library (v8) drops a plain 'YYYY-MM-DD' string typed DATE, so @start/@end were
// NULL, BETWEEN matched nothing and the tab showed Used = 0 (production, 12 Dec).
async function loadRangeBq(start, end) {
  if (!okDay(start) || !okDay(end)) throw new Error('bad sales window')
  const t0 = Date.now()
  const [job] = await getBQ().createQueryJob({ query: BQ_SQL.salesRange, params: { start: BigQuery.date(start), end: BigQuery.date(end) }, types: { start: 'DATE', end: 'DATE' }, maximumBytesBilled: '1000000000' })
  const [rows] = await job.getQueryResults()
  const s = (await job.getMetadata().then(r => r[0]).catch(() => job.metadata))?.statistics?.query || {}
  console.log(`[bq] ${JSON.stringify({ route: 'product-cost', query: 'salesRange', start, end, rows: rows.length, bytesBilled: Number(s.totalBytesBilled || 0), bytesProcessed: Number(s.totalBytesProcessed || 0), cacheHit: !!s.cacheHit, ms: Date.now() - t0 })}`)
  return rows
}
async function queryBqShared() {
  const bq = getBQ()
  const [mapping, items, sales] = await Promise.all([
    bq.query({ query: BQ_SQL.mapping }).then(r => r[0]),
    bq.query({ query: BQ_SQL.items }).then(r => r[0]),
    bq.query({ query: BQ_SQL.sales(salesWindowStart(), salesWindowStart(new Date(), 30)) }).then(r => r[0]),
  ])
  return { mapping, items, sales, salesWindowStart: salesWindowStart() }
}
// The BigQuery loader. Local check tools replace `load` with saved results so checks cost no BigQuery bytes.
export const bqSource = { load: queryBqShared, loadRange: loadRangeBq }
// Units sold in a window as Map(SKU key → { qty, revenue }); null if BigQuery can't be read (the section says so).
export const salesInWindow = win => (!win ? Promise.resolve(null) : cached(`range|${win.from}|${win.to}`, async () => {
  const rows = await bqSource.loadRange(win.from, win.to)
  // No rows for a 60-day window means the read went wrong, not that nothing sold: throw so it isn't cached and the
  // section says "could not be loaded" instead of showing zeros.
  const map = new Map((rows || []).filter(r => r.sku_key).map(r => [r.sku_key, { qty: Number(r.qty) || 0, revenue: Number(r.revenue) || 0 }]))
  if (!map.size) throw new Error('sales window returned no rows')
  return map
}, bqCache, BQ_TTL_MS).catch(() => null))
export const bqShared = () => cached('bq', () => bqSource.load(), bqCache, BQ_TTL_MS)

// Data every source needs: packaging ledger + master + BOM, the Tally-name → SKU mapping (BigQuery, the master), the
// item master (category / sub-category) and the last 60 days of sales.
export async function loadShared(x) {
  const sb = clientOf(x)
  const [packagingRaw, pkgMaster, bom, { mapping, items, sales, salesWindowStart: salesFrom }] = await Promise.all([
    fetchAll(sb, 'purchase_ledger_packaging', LEDGER_COLS),
    fetchAllBy(sb, 'packaging_sku_master', 'packaging_sku, packaging_type, packaging_name, cost_per_unit', ['packaging_sku']),
    fetchAllBy(sb, 'packaging_bom', 'product_code, packaging_sku, qty_per_unit', ['product_code', 'packaging_sku']),
    bqShared(),
  ])
  const itemMaster = new Map(items.map(r => [r.sku_key, r]))
  const sales60 = new Map(sales.filter(r => r.sku_key).map(r => [r.sku_key, { qty: Number(r.qty) || 0, revenue: Number(r.revenue) || 0, qty30: Number(r.qty30) || 0, revenue30: Number(r.revenue30) || 0 }]))
  // sales60From: first day of the 60-day sales window (Packaging tab: bought vs used over the same days).
  return { packagingRaw, pkgMaster, bom, mapping, itemMaster, sales60, sales60From: salesFrom || salesWindowStart(), loadedAt: new Date().toISOString() }
}
export const loadDomesticRaw = x => fetchAll(clientOf(x), 'purchase_ledger_domestic', LEDGER_COLS)
export const loadImportRaw = x => fetchAll(clientOf(x), 'purchase_ledger_import', IMPORT_COLS)

// Domestic + shared (kept for the local check scripts).
export async function loadBase(x) {
  const sb = clientOf(x)
  const [domesticRaw, shared] = await Promise.all([loadDomesticRaw(sb), loadShared(sb)])
  return { domesticRaw, ...shared }
}

export async function loadCurrent(x, startMonth, endMonth) {
  return fetchAllBy(clientOf(x), 'product_cogs_monthly', 'sku, month, cogs, cogs_source', ['sku', 'month'],
    q => q.gte('month', `${addMonths(startMonth, -1)}-01`).lte('month', `${endMonth}-01`))
}

const okMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)
const SOURCES = ['domestic', 'import', 'overall', 'inhouse', 'packaging']

// The calculation for one request, given a Supabase client to read with (the handler passes the caller's own login).
// The drill-down (action 'detail') reuses the cached calculation. Review & sign-off: `store` (api/_pcReview.js
// reviewStore, service role) holds the adjustments / approvals / sign-offs; `user` is who acts.
export async function runProductCost(body, sb, { isAdmin = true, isReviewer = isAdmin, user = null, store = null, now = new Date() } = {}) {
  const { startMonth = '2026-04', source = 'domestic', action } = body || {}
  let { endMonth } = body || {}
  if (!SOURCES.includes(source)) return { status: 400, json: { error: `source must be one of ${SOURCES.join(', ')}` } }
  if (source === 'inhouse') return { status: 200, json: { source, notAvailable: true, message: 'In-house is not available yet (Phase 3).' } }
  // The month's sign-off is one thing for every tab: from Packaging it runs exactly as from Overall (same rules, same counts).
  if (source === 'packaging' && (action === 'signoff' || action === 'reopen')) return runProductCost({ ...body, source: 'overall' }, sb, { isAdmin, isReviewer, user, store })
  // Data health lists: admins and reviewers; review actions: reviewers (checked before any data is read).
  if (action === 'gaps' && !isAdmin && !isReviewer) return { status: 403, json: { error: 'Data health is for admins and reviewers' } }
  if (REVIEW_ACTIONS.includes(action) && !isReviewer) return { status: 403, json: { error: 'Review is for admins and reviewers' } }
  if (REVIEW_ACTIONS.includes(action) && !store) return { status: 503, json: { error: 'Review store not available' } }
  if (action === 'adjust' || action === 'unadjust') return reviewWrite(body, { store, user })

  // Adjustments (small table, read on every request so a change shows at once on every instance): part of the cache keys.
  let adjRows = [], adjError = null
  if (store) { try { adjRows = await store.adjustments() } catch (e) { adjError = e.message } }
  const adj = adjFrom(adjRows), v = adj.version
  const both = action === 'signoff' // the sign-off snapshot covers Overall, Domestic and Import
  const shared = await cached('shared', () => loadShared(sb))
  const domRaw = source !== 'import' || both ? await cached('domRaw', () => loadDomesticRaw(sb)) : null
  const impRaw = source !== 'domestic' || both ? await cached('impRaw', () => loadImportRaw(sb)) : null
  // Packaging builds on the Overall calculation (goods rate per SKU, the copied Data health lists); its rows are not sent.
  if (source === 'packaging' && action && !['gaps', 'pkgDetail', 'pkgRows', 'review', 'approve'].includes(action)) return { status: 400, json: { error: 'Packaging: summary, gaps, pkgDetail, pkgRows, review and approve only' } }
  const calcSource = source === 'packaging' ? 'overall' : source
  const domFor = (s, e, current) => computeDomestic({ ...shared, domesticRaw: domRaw, current, startMonth: s, endMonth: e, fixAt: PARSER_DATE_FIX_AT, adj })
  const impFor = (s, e, current) => computeImport({ ...shared, importRaw: impRaw, current, startMonth: s, endMonth: e, fixAt: PARSER_DATE_FIX_AT, adj })
  // Packaging (Suraj, 12 Dec): the range the shared month picker gives (to the calendar month before today), not capped at
  // Overall's latest complete month; months with no packaging data / a partial last month are said so on the cards.
  if (source === 'packaging' && !okMonth(endMonth)) endMonth = pickerEndMonth(now)
  if (!okMonth(endMonth)) {
    // Default end: the latest COMPLETE month of purchase data (dates corrected). A month whose data stops before
    // month-end is partial and only shown when picked. Overall: the earlier of the two sources.
    const probe = await cached(`probe|${calcSource}`, async () => {
      if (calcSource === 'domestic') return domFor('2026-04', '2026-04', [])
      if (calcSource === 'import') return impFor('2026-04', '2026-04', [])
      const a = domFor('2026-04', '2026-04', []), b = impFor('2026-04', '2026-04', [])
      return { latestCompleteMonth: [a.latestCompleteMonth, b.latestCompleteMonth].filter(Boolean).sort()[0], latestDataMonth: a.latestDataMonth }
    })
    endMonth = probe.latestCompleteMonth || probe.latestDataMonth || '2026-04'
  }
  if (!okMonth(startMonth) || startMonth > endMonth) return { status: 400, json: { error: 'startMonth / endMonth must be YYYY-MM, start ≤ end' } }
  const current = await cached(`cur|${startMonth}|${endMonth}`, () => loadCurrent(sb, startMonth, endMonth))
  const calcOf = async src => {
    const d = src !== 'import' ? await cached(`dom|${startMonth}|${endMonth}|${v}`, async () => domFor(startMonth, endMonth, current)) : null
    const i = src !== 'domestic' ? await cached(`imp|${startMonth}|${endMonth}|${v}`, async () => impFor(startMonth, endMonth, current)) : null
    if (src === 'domestic') return { calc: d, dom: d, imp: i }
    if (src === 'import') return { calc: i, dom: d, imp: i }
    return { calc: await cached(`all|${startMonth}|${endMonth}|${v}`, async () => computeOverall({ ...shared, dom: d, imp: i, current, startMonth, endMonth, fixAt: PARSER_DATE_FIX_AT, adj })), dom: d, imp: i }
  }
  const { calc, dom, imp } = await calcOf(calcSource)
  // Packaging tab for one month (end month = m); light = no sales window / goods rates (enough for the review queue's
  // open count, whose "to review" reasons don't use them).
  const pkgTabFor = async (m, overallCalc, light = false) => {
    const key = `pkg${light ? 'q' : ''}|${startMonth}|${m}|${v}`
    const tab = await pkgTabBuild(key, m, overallCalc, light)
    // A tab built while the window's sales couldn't be read isn't kept: the next open tries BigQuery again.
    if (tab.window && !tab.window.salesLoaded) cache.delete(key)
    return tab
  }
  const pkgTabBuild = (key, m, overallCalc, light) => cached(key, async () => {
    const win = light ? null : boughtUsedWindow(shared.packagingRaw, PARSER_DATE_FIX_AT)
    const salesWin = light ? null : await salesInWindow(win)
    return computePackagingTab({ ...shared, startMonth, endMonth: m, fixAt: PARSER_DATE_FIX_AT, adj, overallRows: overallCalc ? overallCalc.rows.filter(r => r.m === m) : [], overallPrevRows: overallCalc ? overallCalc.rows.filter(r => r.m === prevMonth(m)) : [], overallAllRows: overallCalc ? overallCalc.rows : [], win, salesWin })
  })
  // Sign-off option B (Suraj, 11 Dec): open packaging "to review" items count in the month's sign-off — only while the
  // month is not signed off (a signed month stays signed; nothing is re-opened). 0 when there is no review store.
  const pkgOpenFor = async m => {
    if (!store) return 0
    const sos = await store.signoffs(m)
    if (sos.some(x => x.status === 'signed')) return 0
    const d = dom || await cached(`dom|${startMonth}|${endMonth}|${v}`, async () => computeDomestic({ ...shared, domesticRaw: domRaw || await cached('domRaw', () => loadDomesticRaw(sb)), current, startMonth, endMonth, fixAt: PARSER_DATE_FIX_AT, adj }))
    const tab = await pkgTabFor(m, null, true)
    const [aps, prevAps] = await Promise.all([store.approvals(m), store.approvals(prevMonth(m))])
    const pick = list => new Map(list.filter(a => String(a.sku).startsWith(PKG_PREFIX)).map(a => [a.sku, a]))
    return buildPkgQueue({ tab, gaps: pkgGapsOf(d.gaps), month: m, approvals: pick(aps), prevApprovals: pick(prevAps) }).counts.open
  }
  if (source === 'packaging') return packagingRun({ body, action, calc, shared, endMonth, adjRows, adjError, domRaw, isAdmin, isReviewer, user, store, pkgTabFor })
  if (action === 'detail') {
    const { sku, month } = body || {}
    if (!sku || !okMonth(month)) return { status: 400, json: { error: 'sku and month (YYYY-MM) required' } }
    const json = source === 'domestic' ? detailFor(dom, sku, month) : source === 'import' ? detailImport(imp, sku, month) : detailOverall(calc, dom, imp, detailFor, sku, month)
    return { status: 200, json: cleanNames(json) }
  }
  if (action === 'rows') {
    const { month } = body || {}
    if (!okMonth(month)) return { status: 400, json: { error: 'month (YYYY-MM) required' } }
    return { status: 200, json: cleanNames({ month, ...rowsFor(calc, [month]) }) }
  }
  if (action === 'gaps') return { status: 200, json: cleanNames({ gaps: calc.gaps }) }
  if (action === 'shipment') {
    // Import: one shipment's lines and every charge voucher linked to it (Shipments table → drawer).
    if (source !== 'import' || !imp) return { status: 400, json: { error: 'shipment is for source import' } }
    return { status: 200, json: cleanNames(shipmentDetail(imp, String(body?.id || ''))) }
  }

  // ── Review & sign-off ──
  const month = REVIEW_ACTIONS.includes(action) ? (body?.month || endMonth) : endMonth
  if (REVIEW_ACTIONS.includes(action) && (!okMonth(month) || !calc.range.includes(month))) return { status: 400, json: { error: 'month must be inside the range' } }
  const live = () => (domRaw ? liveLineKeys({ domesticRaw: domRaw, packagingRaw: shared.packagingRaw, fixAt: PARSER_DATE_FIX_AT }) : null)
  const reviewState = async (c, m) => {
    const [aps, prevAps, sos] = await Promise.all([store.approvals(m), store.approvals(prevMonth(m)), store.signoffs(m)])
    const approvals = new Map(aps.map(a => [a.sku, a]))
    const q = buildQueue({ calc: c, month: m, approvals, prevApprovals: new Map(prevAps.map(a => [a.sku, a])) })
    const signed = sos.find(x => x.status === 'signed') || null
    const changed = signed ? diffSnapshot(signed.snapshot?.[source] || {}, snapshotOf(c, m)) : []
    return { q, sos, signed, changed }
  }
  if (action === 'approve') {
    const skus = [...new Set((Array.isArray(body?.skus) ? body.skus : []).map(String).filter(Boolean))].slice(0, 2000)
    if (!skus.length) return { status: 400, json: { error: 'skus required' } }
    if (body?.undo) { await store.unapprove(month, skus); return { status: 200, json: { ok: true, month, undone: skus.length } } }
    const cogsBy = new Map(calc.rows.filter(r => r.m === month).map(r => [r.k, r.cogs]))
    const rows = skus.filter(k => cogsBy.has(k)).map(k => ({ month, sku: k, cogs: cogsBy.get(k), source, note: body?.note ? String(body.note).slice(0, 500) : null, reviewed_by: user?.id ?? null, reviewed_by_email: user?.email ?? null, reviewed_at: new Date().toISOString() }))
    if (!rows.length) return { status: 400, json: { error: 'none of these SKUs has a cost this month' } }
    await store.approve(rows)
    return { status: 200, json: { ok: true, month, approved: rows.length } }
  }
  if (action === 'signoff') {
    const { signed, q } = await reviewState((await calcOf('overall')).calc, month)
    if (signed) return { status: 409, json: { error: `${month} is already signed off — re-open it first` } }
    const pkgOpen = await pkgOpenFor(month)
    const open = q.counts.open + pkgOpen
    const note = String(body?.note || '').trim()
    if (open > 0 && !isAdmin) return { status: 403, json: { error: `${open} item${open === 1 ? '' : 's'} still to review${pkgOpen ? ` (incl. ${pkgOpen} packaging)` : ''} — only an admin can sign off with open items` } }
    if (open > 0 && note.length < 3) return { status: 400, json: { error: `${open} item${open === 1 ? '' : 's'} still open: a note is required to sign off` } }
    const snapshot = {}
    for (const src of ['overall', 'domestic', 'import']) snapshot[src] = snapshotOf((await calcOf(src)).calc, month)
    const row = await store.addSignoff({ month, status: 'signed', open_items: open, note: note || null, snapshot, signed_by: user?.id ?? null, signed_by_email: user?.email ?? null })
    return { status: 200, json: { ok: true, month, signoff: { ...row, snapshot: undefined } } }
  }
  if (action === 'reopen') {
    if (!isAdmin) return { status: 403, json: { error: 'Only an admin can re-open a signed-off month' } }
    const reason = String(body?.reason || '').trim()
    if (reason.length < 3) return { status: 400, json: { error: 'A reason is required' } }
    const sos = await store.signoffs(month)
    const signed = sos.find(x => x.status === 'signed')
    if (!signed) return { status: 409, json: { error: `${month} is not signed off` } }
    await store.reopen(signed.id, { id: user?.id ?? null, email: user?.email ?? null, reason })
    return { status: 200, json: { ok: true, month } }
  }
  if (action === 'review') {
    const { q, sos, signed, changed } = await reviewState(calc, month)
    const keys = live()
    const adjustments = adjRows.map(a => ({ ...a, active: !a.removed_at, stale: !a.removed_at && a.kind === 'exclude_line' && keys ? !keys.has(a.line_key) : false }))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    return { status: 200, json: cleanNames({ month, source, queue: q.items, counts: q.counts, adjustments, isAdmin,
      signoff: signed ? { ...signed, snapshot: undefined } : null, history: sos.map(x => ({ ...x, snapshot: undefined })), changed: changed.slice(0, 300), changedCount: changed.length }) }
  }

  const sum = forCaller(summaryOf(calc, endMonth, source), isAdmin || isReviewer)
  // Reviewers: the end month's review progress for the page's Review bar (counts only; the list comes with action 'review').
  let review = null
  if (isReviewer && store) {
    try {
      const { q, signed, changed } = await reviewState(calc, endMonth)
      const keys = live()
      const active = adjRows.filter(a => !a.removed_at)
      const pkgOpen = await pkgOpenFor(endMonth)
      review = { canReview: true, isAdmin, month: endMonth, counts: q.counts, signoffCounts: { ...q.counts, open: q.counts.open + pkgOpen, pkgOpen }, changedCount: changed.length,
        signoff: signed ? { status: signed.status, by: signed.signed_by_email, at: signed.signed_at, openItems: signed.open_items, note: signed.note } : null,
        adjustments: active.length, stale: keys ? active.filter(a => a.kind === 'exclude_line' && !keys.has(a.line_key)).length : 0 }
    } catch (e) { review = { canReview: true, isAdmin, error: e.message } }
  } else if (isReviewer) review = { canReview: true, isAdmin, error: adjError || 'Review store not available' }
  return { status: 200, json: { ...sum, startMonth, endMonth, source, loadedAt: shared.loadedAt, dateFixAt: PARSER_DATE_FIX_AT, ...(review ? { review } : {}),
    sources: { domestic: true, import: true, overall: true, inhouse: false, packaging: true } } }
}

// ── Packaging tab (api/_packagingTab.js) ──
// Summary (+ the Review bar's counts), gaps (the copied packaging Data health lists), pkgDetail (one packaging SKU's
// drill-down, read-only, for anyone who may open the tab), review + approve at packaging-SKU level (reviewers). Exclusions
// and overrides use the existing adjust / unadjust actions (packaging ledger lines, skuKind 'packaging').
async function packagingRun({ body, action, calc, shared, endMonth, adjRows, adjError, domRaw, isAdmin, isReviewer, user, store, pkgTabFor }) {
  const g = pkgGapsOf(calc.gaps)
  const month = body?.month || endMonth
  if ((action === 'pkgDetail' || action === 'pkgRows' || action === 'review' || action === 'approve') && (!okMonth(month) || !calc.range.includes(month))) return { status: 400, json: { error: 'month must be inside the range' } }
  // The month's own figures (rates, queue) for review / approve / drill-down; the summary uses the end month.
  const pk = await pkgTabFor(action && action !== 'gaps' ? month : endMonth, calc)
  // Data health on this tab: "Packaging over 30% of goods" counted like Cost by product (end month, Overall goods rate),
  // so the card and the table give the same number. Overall / Domestic keep their own list.
  const gh = { ...g, ...(g.pkgHighShare ? { pkgHighShare: highShareOf(pk) } : {}) }
  if (action === 'gaps') return { status: 200, json: cleanNames({ gaps: gh }) }
  // The cost explorer's month (one month's materials: value / qty bought, rate vs the month before).
  if (action === 'pkgRows') return { status: 200, json: cleanNames({ month, materials: pk.materials }) }
  if (action === 'pkgDetail') {
    if (!body?.sku) return { status: 400, json: { error: 'sku required' } }
    return { status: 200, json: cleanNames(detailPackaging(pk, String(body.sku), month)) }
  }
  const live = () => (domRaw ? liveLineKeys({ domesticRaw: domRaw, packagingRaw: shared.packagingRaw, fixAt: PARSER_DATE_FIX_AT }) : null)
  const pkgState = async m => {
    const [aps, prevAps, sos] = await Promise.all([store.approvals(m), store.approvals(prevMonth(m)), store.signoffs(m)])
    const pick = list => new Map(list.filter(a => String(a.sku).startsWith(PKG_PREFIX)).map(a => [a.sku, a]))
    const q = buildPkgQueue({ tab: pk, gaps: g, month: m, approvals: pick(aps), prevApprovals: pick(prevAps) })
    // The month's sign-off counts the product queue + packaging "to review" (option B; a signed month is left as it is).
    const prodQ = buildQueue({ calc, month: m, approvals: new Map(aps.filter(a => !String(a.sku).startsWith(PKG_PREFIX)).map(a => [a.sku, a])), prevApprovals: new Map(prevAps.filter(a => !String(a.sku).startsWith(PKG_PREFIX)).map(a => [a.sku, a])) })
    return { q, prodQ, sos, signed: sos.find(x => x.status === 'signed') || null }
  }
  if (action === 'approve') {
    const keys = [...new Set((Array.isArray(body?.skus) ? body.skus : []).map(String).filter(Boolean))].slice(0, 2000)
    if (!keys.length) return { status: 400, json: { error: 'skus required' } }
    const ids = keys.map(k => PKG_PREFIX + k)
    if (body?.undo) { await store.unapprove(month, ids); return { status: 200, json: { ok: true, month, undone: ids.length } } }
    const rateBy = new Map(pk.materials.map(x => [x.k, x.rate]))
    const rows = keys.filter(k => rateBy.get(k) != null).map(k => ({ month, sku: PKG_PREFIX + k, cogs: rateBy.get(k), source: 'packaging', note: body?.note ? String(body.note).slice(0, 500) : null, reviewed_by: user?.id ?? null, reviewed_by_email: user?.email ?? null, reviewed_at: new Date().toISOString() }))
    if (!rows.length) return { status: 400, json: { error: 'none of these packaging SKUs has a rate this month' } }
    await store.approve(rows)
    return { status: 200, json: { ok: true, month, approved: rows.length } }
  }
  if (action === 'review') {
    const { q, sos, signed } = await pkgState(month)
    const keys = live()
    const adjustments = adjRows.map(a => ({ ...a, active: !a.removed_at, stale: !a.removed_at && a.kind === 'exclude_line' && keys ? !keys.has(a.line_key) : false }))
      .filter(a => a.sku_kind === 'packaging').sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    return { status: 200, json: cleanNames({ month, source: 'packaging', queue: q.items, counts: q.counts, adjustments, isAdmin,
      signoff: signed ? { ...signed, snapshot: undefined } : null, history: sos.map(x => ({ ...x, snapshot: undefined })), changed: [], changedCount: 0 }) }
  }
  const { _detail, ...out } = pk // eslint-disable-line no-unused-vars
  const health = isAdmin || isReviewer ? { gapCounts: Object.fromEntries(PKG_GAP_KEYS.map(k => [k, (gh[k] || []).length])), gapCards: gapCards(gh).map(c => (c.key === 'pkgHighShare' ? { ...c, scope: 'end month, Overall goods rate, every SKU with a BOM (= Cost by product)' } : c)) } : { gapCounts: {}, gapCards: [], gapsHidden: true }
  let review = null
  if (isReviewer && store) {
    try {
      const { q, prodQ, signed } = await pkgState(endMonth)
      const keys = live()
      const active = adjRows.filter(a => !a.removed_at && a.sku_kind === 'packaging')
      review = { canReview: true, isAdmin, month: endMonth, counts: q.counts, signoffCounts: { ...prodQ.counts, open: prodQ.counts.open + (signed ? 0 : q.counts.open), pkgOpen: signed ? 0 : q.counts.open }, changedCount: 0,
        signoff: signed ? { status: signed.status, by: signed.signed_by_email, at: signed.signed_at, openItems: signed.open_items, note: signed.note } : null,
        adjustments: active.length, stale: keys ? active.filter(a => a.kind === 'exclude_line' && !keys.has(a.line_key)).length : 0 }
    } catch (e) { review = { canReview: true, isAdmin, error: e.message } }
  } else if (isReviewer) review = { canReview: true, isAdmin, error: adjError || 'Review store not available' }
  return { status: 200, json: cleanNames({ ...out, ...health, ...(review ? { review } : {}), loadedAt: shared.loadedAt, dateFixAt: PARSER_DATE_FIX_AT, sources: { domestic: true, import: true, overall: true, inhouse: false, packaging: true } }) }
}

// Adjustments are written without any calculation (the next request recalculates under the new version).
async function reviewWrite(body, { store, user }) {
  if (body.action === 'unadjust') {
    const reason = String(body?.reason || '').trim()
    if (!body?.id) return { status: 400, json: { error: 'id required' } }
    if (reason.length < 3) return { status: 400, json: { error: 'A reason is required' } }
    const out = await store.removeAdjustment(String(body.id), { id: user?.id ?? null, email: user?.email ?? null, reason })
    if (!out?.length) return { status: 404, json: { error: 'Adjustment not found or already removed' } }
    return { status: 200, json: { ok: true } }
  }
  const v = validateAdjustment(body)
  if (v.error) return { status: 400, json: { error: v.error } }
  const row = await store.addAdjustment({ ...v.row, created_by: user?.id ?? null, created_by_email: user?.email ?? null })
  return { status: 200, json: { ok: true, adjustment: row } }
}

// The summary as one caller may see it: not an admin → no Data health (gap counts, gap cards, the no-BOM list, the import
// linking / reconciliation table), marked
// gapsHidden so the page hides that section. Admins get it unchanged.
// `isAdmin` here = may see Data health (admins and reviewers).
export function forCaller(sum, isAdmin) {
  return isAdmin ? sum : { ...sum, gapCounts: {}, gapCards: [], noBomBySub: [], ...(sum.linking ? { linking: [] } : {}), gapsHidden: true }
}

// SKU rows for some months, with the SKU info (name, category, sales) they refer to.
function rowsFor(calc, months) {
  const rows = calc.rows.filter(r => months.includes(r.m))
  const skus = {}
  for (const r of rows) if (calc.skus[r.k]) skus[r.k] = calc.skus[r.k]
  return { rows, skus }
}

// The summary: everything except the per-month rows (end month only; the page fetches the month before for KPIs) and the Gaps lists (counts
// only). Filter choices (categories / sub-categories) come from every SKU in the range.
// srcRange: { sku: 'D' | 'I' | 'DI' } = the sources each SKU was bought from in the range (every month, not only the
// end month), for the Source column; SKUs not bought in the range are left out (carried forward).
export function summaryOf(calc, endMonth, source) {
  const src = source || (calc.rows.some(r => r.landed != null) ? 'import' : calc.rows.some(r => r.src) ? 'overall' : 'domestic')
  const { _detail, rows, skus, gaps, ...rest } = calc // eslint-disable-line no-unused-vars
  // End month only: a month's rows grow with every SKU ever bought (carried forward), so one month per response.
  const rowMonths = [endMonth].filter(m => calc.range.includes(m))
  const subs = new Map()
  for (const s of Object.values(skus)) if (s.sub) subs.set(s.sub, s.cat || null)
  return cleanNames({ ...rest, ...rowsFor(calc, rowMonths), rowMonths,
    gapCounts: Object.fromEntries(Object.entries(gaps).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])),
    gapCards: gapCards(gaps), noBomBySub: noBomBySub(gaps.noBom || []), kpiSeries: kpiSeries(calc), srcRange: srcRangeOf(calc.rows, src), boughtByMonth: boughtByMonth(calc.rows, calc.range, src),
    facets: { cats: [...new Set(Object.values(skus).map(s => s.cat).filter(Boolean))].sort(), subs: [...subs].map(([sub, cat]) => ({ sub, cat })).sort((a, b) => a.sub.localeCompare(b.sub)) } })
}

// Display fix: Tally / item-master names carry a broken character ("Chair ï¿½ Tan"). Every `name` / `tallyNames` string
// in a response shows "–" instead. Stored data and the calculation are untouched.
const BAD_CHAR = /\s*(?:ï¿½|\uFFFD)\s*/g
// Also UTF-8 dashes / quotes read as Windows-1252 ("â€“", "â€”", "â€™").
export const cleanName = s => (typeof s === 'string' ? s.replace(BAD_CHAR, ' – ').replace(/\s*â€[“”"–—]\s*/g, ' – ').replace(/â€[™˜]/g, "'").replace(/\s{2,}/g, ' ').trim() : s)
export function cleanNames(o) {
  if (Array.isArray(o)) return o.map(cleanNames)
  if (o && typeof o === 'object' && !(o instanceof Date)) {
    const out = {}
    for (const [k, v] of Object.entries(o)) out[k] = (k === 'name' || k === 'tallyNames') && typeof v === 'string' ? cleanName(v) : cleanNames(v)
    return out
  }
  return o
}

// KPI sparklines: the page's own KPI formulas (src/pnl/productCostViews.js) month by month, unfiltered.
function kpiSeries(calc) {
  const spend = calc.spendByMonth
    ? calc.spendByMonth.map(x => (x.total != null ? { ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal } : x))
    : null
  return calc.range.map(m => {
    const out = { m }
    if (spend) {
      const k = kpis(calc.rows, calc.skus, spend, m, 0)
      Object.assign(out, { spend: k.spend.value, mapped: k.mapped.value, avgCogs: k.avgCogs.delta, cogsPct: k.cogsPct.value, skus: k.skus.value })
    }
    const c = composition(calc.rows.filter(r => r.m === m), calc.skus)
    if (c) out.comp = c
    return out
  })
}

// Gap cards: one per gap type, with the ₹ at stake and where it is fixed (sorted by ₹ on the page).
const sumOf = (list, f) => (list || []).reduce((a, x) => a + (Number(f(x)) || 0), 0)
const GAP_DEFS = [
  ['unmappedDomestic', 'Unmapped Tally names: domestic', 'purchase', x => x.value, 'SKU mapping sheet', 'all uploaded months'],
  ['unmappedPackaging', 'Unmapped Tally names: packaging', 'purchase', x => x.value, 'SKU mapping sheet', 'all uploaded months'],
  ['unmappedImport', 'Unmapped Tally names: import', 'purchase', x => x.value, 'SKU mapping sheet', 'all uploaded months'],
  ['soldNoCost', 'Sold, no purchase cost', 'revenue', x => x.revenue60, 'Tally (purchase) / SKU mapping sheet', 'sold in the last 60 days'],
  ['noBom', 'Sold with no packaging BOM', 'revenue', x => x.revenue60, 'Packaging BOM page', 'sold in the last 60 days'],
  ['pkgNoCost', 'Packaging SKUs with no cost', 'none', () => 0, 'Packaging BOM page (master cost)', 'packaging master and BOM today'],
  ['pkgNotInMaster', 'Packaging bought, not in master', 'purchase', x => x.spend, 'Packaging BOM page (master)', 'all uploaded months'],
  ['multiSku', 'Names mapped to two SKUs', 'none', () => 0, 'SKU mapping sheet', 'mapping sheet today'],
  ['rateOutliers', 'Lines at an unusual rate', 'purchase', x => x.rate * x.qty, 'Tally', 'all uploaded months'],
  ['stockistExcluded', 'Excluded vendors (stockist buy-backs)', 'purchase', x => x.value, 'Accounts (vendor list in config)', 'all uploaded months'],
  // Left out of the rate (2026-12-08). ₹ = the purchase value / the charges kept out of the rate.
  ['debitReversals', 'Purchases re-booking a debit note (left out of the rate)', 'purchase', x => x.value, 'Accounts (check the re-booking)', 'all uploaded months'],
  ['sampleShipments', 'Sample-size import shipments (left out of the rate)', 'purchase', x => x.charges, 'Accounts (charges on the right shipment?)', 'all uploaded months'],
  ['unallocated', 'Import charges not linked', 'purchase', x => x.value, 'Accounts / earlier import export', 'all uploaded months'],
  ['flagged', 'Import links over 60% of goods', 'purchase', x => x.value, 'Accounts', 'all uploaded months'],
  ['partial', 'Import vouchers only partly linked', 'purchase', x => x.value - x.linked, 'Accounts', 'all uploaded months'],
  ['zeroDuty', 'Zero-duty import SKUs', 'purchase', x => x.goods, 'Accounts (confirm exemption)', 'picked months'],
  ['pending', 'Import shipments, charges pending', 'purchase', x => x.goods, 'Accounts (duty bill)', 'picked months'],
  // Booking checks (2026-12-06): wrong ledger / unit / item, and packaging costs that can't be right. Not "not in COGS".
  ['productAsPackaging', 'Products booked in the packaging ledger', 'purchase', x => x.value, 'Accounts (re-book in Tally) / SKU mapping sheet', 'all uploaded months'],
  ['packagingAsProduct', 'Packaging booked in the product ledger', 'purchase', x => x.value, 'Accounts (re-book in Tally)', 'all uploaded months'],
  ['pkgOddRate', 'Packaging at an unusual rate or bulk unit', 'purchase', x => x.rate * x.qty, 'Accounts (unit) / BOM qty', 'all uploaded months'],
  ['pkgMixedItems', 'Packaging SKUs with two different items', 'none', () => 0, 'SKU mapping sheet / new packaging SKU', 'all uploaded months'],
  ['pkgHighShare', 'Packaging over 30% of goods', 'revenue', x => x.revenue60, 'Packaging BOM / master / mapping', 'end month, sold in the last 60 days'],
  ['pkgMasterOnly', 'Packaging priced from the master only (≥ ₹40)', 'none', () => 0, 'Packaging master (confirm the cost)', 'packaging master and BOM today'],
]
function gapCards(gaps) {
  return GAP_DEFS.filter(([k]) => Array.isArray(gaps[k]) && gaps[k].length)
    .map(([key, title, kind, f, fix, scope]) => ({ key, title, kind, count: gaps[key].length, value: Math.round(sumOf(gaps[key], f)), fix, scope }))
    .sort((a, b) => b.value - a.value || b.count - a.count)
}
function noBomBySub(list) {
  const by = new Map()
  for (const x of list) {
    const k = x.sub || '(no sub-category)'
    const e = by.get(k) || { sub: k, cat: x.cat || null, n: 0, revenue60: 0, top: [] }
    e.n += 1; e.revenue60 += x.revenue60 || 0; if (e.top.length < 3) e.top.push(x.sku)
    by.set(k, e)
  }
  return [...by.values()].sort((a, b) => b.revenue60 - a.revenue60).slice(0, 10)
}

// One import shipment with its lines (SKU / Tally name, qty, goods and each charge part) and linked vouchers.
function shipmentDetail(imp, id) {
  const s = imp._detail.shipById.get(id)
  if (!s) return { error: 'not found', id }
  const linkOut = imp._detail.linkOut
  const links = imp._detail.links.filter(l => l.shipments.includes(id)).map(linkOut).sort((a, b) => (a.date < b.date ? -1 : 1))
  const r2 = x => Math.round(x * 100) / 100
  const lines = s.lines.map(g => ({ sku: g.sku, name: g.name, qty: g.qty, usd: r2(g.usd), goods: r2(g.value), duty: r2(g.parts.customDuty + g.parts.sws + g.parts.caidc + g.parts.cess), freight: r2(g.parts.freight), cha: r2(g.parts.cha) }))
  return { id, date: s.date, voucher: s.voucher, vendor: s.vendor, roe: s.roe, usd: r2(s.usd), goods: r2(s.goods), duty: r2(s.duty), freight: r2(s.parts.freight), cha: r2(s.parts.cha), landed: r2(s.landed), status: s.status, lines, links }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  let access
  try { access = await checkAccess(req) } catch (e) { return res.status(500).json({ error: e.message }) }
  if (!access.token) return res.status(access.status).json({ error: access.error })
  try {
    // Cached per process for 10 minutes; every caller passed the same access check, so the data is shared.
    let store = null
    try { store = reviewStore(serviceClient()) } catch { store = null }
    const out = await runProductCost(req.body, userClient(access.token), { isAdmin: access.isAdmin, isReviewer: access.isReviewer, user: access.user, store })
    res.setHeader('Cache-Control', 'no-store')
    return res.status(out.status).json(out.json)
  } catch (e) {
    console.error('product-cost error:', e)
    return res.status(500).json({ error: e.message ?? String(e) })
  }
}
