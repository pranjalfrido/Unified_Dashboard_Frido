/* global process */
import { createClient } from '@supabase/supabase-js'
import { getBQ } from './_bq.js'
import { computeDomestic, detailFor, addMonths } from './_productCostCalc.js'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md). Read-only: computes the domestic COGS per SKU per month on
// request from the purchase ledgers, the Tally-name → SKU mapping (BigQuery, the master), the packaging master and BOM.
// Nothing is written anywhere; product_cogs_monthly is only read, to compare. Runs only when the page is opened.
//
// POST { startMonth: 'YYYY-MM', endMonth: 'YYYY-MM', source?: 'domestic'|'import'|'inhouse'|'all' }
//      { action: 'detail', sku, month }                    → drill-down for one SKU and month
// Access: active admins, or a user granted 'pnl:product-cost'. (In production the middleware already lets only admins
// reach an /api route that has no rule in api/_permissionMap.js, which is the case for this one.)
//
// Supabase tables are read with the caller's own login (authenticated role + RLS, the same rights the uploader pages
// use), so this route needs no new grant for the service role.

// Uploads saved from this time on carry the right date (the uploader's date fix, not deployed yet). null = correct all rows.
export const PARSER_DATE_FIX_AT = null

const TTL_MS = 10 * 60 * 1000
const cache = new Map() // key → { at, value }
const cached = async (key, fn) => {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value
  const value = await fn()
  cache.set(key, { at: Date.now(), value })
  if (cache.size > 12) cache.delete(cache.keys().next().value)
  return value
}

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

async function checkAccess(req) {
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return { status: 401, error: 'Unauthorized' }
  const admin = serviceClient()
  const { data: u, error } = await admin.auth.getUser(token)
  if (error || !u?.user) return { status: 401, error: 'Invalid session' }
  const { data: p } = await admin.from('user_profiles').select('is_admin, is_active').eq('user_id', u.user.id).maybeSingle()
  if (!p?.is_active) return { status: 403, error: 'Inactive account' }
  if (p.is_admin) return { token }
  const { data: perms } = await admin.from('user_permissions').select('tab').eq('user_id', u.user.id)
  if ((perms || []).some(x => x.tab === 'pnl:product-cost')) return { token }
  return { status: 403, error: 'Product Cost Analysis is for admins' }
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

const LEDGER_COLS = 'id, inserted_at, date, product_name, vendor_name, voucher_type, voucher_no, quantity, line_item_gross_total_exc_gst'

export async function loadBase(token) {
  const sb = userClient(token)
  const bq = getBQ()
  const [domesticRaw, packagingRaw, pkgMaster, bom, mapping, items, sales] = await Promise.all([
    fetchAll(sb, 'purchase_ledger_domestic', LEDGER_COLS),
    fetchAll(sb, 'purchase_ledger_packaging', LEDGER_COLS),
    fetchAllBy(sb, 'packaging_sku_master', 'packaging_sku, packaging_type, packaging_name, cost_per_unit', ['packaging_sku']),
    fetchAllBy(sb, 'packaging_bom', 'product_code, packaging_sku, qty_per_unit', ['product_code', 'packaging_sku']),
    bq.query({ query: 'SELECT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping`' }).then(r => r[0]),
    bq.query({ query: `
      SELECT REGEXP_REPLACE(UPPER(TRIM(Product_Code)), r'[^A-Z0-9-]', '') AS sku_key, ANY_VALUE(TRIM(Product_Code)) AS sku, ANY_VALUE(TRIM(Name)) AS name,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Category_Name)) END AS category,
        CASE WHEN LOWER(ANY_VALUE(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE ANY_VALUE(TRIM(Sub_category)) END AS sub_category
      FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
      WHERE Product_Code IS NOT NULL AND TRIM(Product_Code) != '' GROUP BY sku_key` }).then(r => r[0]),
    // Last 60 days of sales, ex-GST (same window and statuses as api/cogs-context.js).
    bq.query({ query: `
      SELECT REGEXP_REPLACE(UPPER(TRIM(masterskucode)), r'[^A-Z0-9-]', '') AS sku_key, SUM(CAST(ItemQty AS FLOAT64)) AS qty, SUM(SellingPrice_Exc_GST) AS revenue
      FROM \`frido-429506.production.fact_all_platform_sales_report\`
      WHERE OrderDate >= DATE_SUB(CURRENT_DATE(), INTERVAL 60 DAY) AND Order_Status NOT IN ('Cancelled', 'RTO', 'Return', 'CIR')
        AND masterskucode IS NOT NULL AND TRIM(masterskucode) != ''
      GROUP BY sku_key` }).then(r => r[0]),
  ])
  const itemMaster = new Map(items.map(r => [r.sku_key, r]))
  const sales60 = new Map(sales.filter(r => r.sku_key).map(r => [r.sku_key, { qty: Number(r.qty) || 0, revenue: Number(r.revenue) || 0 }]))
  return { domesticRaw, packagingRaw, pkgMaster, bom, mapping, itemMaster, sales60, loadedAt: new Date().toISOString() }
}

export async function loadCurrent(token, startMonth, endMonth) {
  const sb = userClient(token)
  return fetchAllBy(sb, 'product_cogs_monthly', 'sku, month, cogs, cogs_source', ['sku', 'month'],
    q => q.gte('month', `${addMonths(startMonth, -1)}-01`).lte('month', `${endMonth}-01`))
}

const okMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  let access
  try { access = await checkAccess(req) } catch (e) { return res.status(500).json({ error: e.message }) }
  if (!access.token) return res.status(access.status).json({ error: access.error })
  const { startMonth = '2026-04', source = 'domestic', action } = req.body || {}
  let { endMonth } = req.body || {}
  if (source === 'import' || source === 'inhouse') return res.status(200).json({ source, notAvailable: true, message: source === 'import' ? 'Import is not available yet (Phase 2).' : 'In-house is not available yet (Phase 3).' })
  try {
    const base = await cached('base', () => loadBase(access.token))
    if (!okMonth(endMonth)) {
      // Default end: the latest month with domestic purchase data (dates corrected).
      // Default end: the latest COMPLETE month of domestic purchase data (dates corrected). A month whose data stops
      // before month-end (e.g. Sep 2026, to 15 Sep) is partial and only shown when picked.
      const probe = await cached('probe', async () => computeDomestic({ ...base, current: [], startMonth: '2026-04', endMonth: '2026-04', fixAt: PARSER_DATE_FIX_AT }))
      endMonth = probe.latestCompleteMonth || probe.latestDataMonth || '2026-04'
    }
    if (!okMonth(startMonth) || startMonth > endMonth) return res.status(400).json({ error: 'startMonth / endMonth must be YYYY-MM, start ≤ end' })
    const calc = await cached(`calc|${startMonth}|${endMonth}`, async () => {
      const current = await loadCurrent(access.token, startMonth, endMonth)
      return computeDomestic({ ...base, current, startMonth, endMonth, fixAt: PARSER_DATE_FIX_AT })
    })
    res.setHeader('Cache-Control', 'no-store')
    if (action === 'detail') {
      const { sku, month } = req.body || {}
      if (!sku || !okMonth(month)) return res.status(400).json({ error: 'sku and month (YYYY-MM) required' })
      return res.status(200).json(detailFor(calc, sku, month))
    }
    const { _detail, ...summary } = calc // eslint-disable-line no-unused-vars
    return res.status(200).json({ ...summary, startMonth, endMonth, source: 'domestic', loadedAt: base.loadedAt, dateFixAt: PARSER_DATE_FIX_AT,
      sources: { domestic: true, import: false, inhouse: false } })
  } catch (e) {
    console.error('product-cost error:', e)
    return res.status(500).json({ error: e.message ?? String(e) })
  }
}
