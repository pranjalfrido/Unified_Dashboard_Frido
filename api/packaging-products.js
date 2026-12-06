/* global process */
import { createClient } from '@supabase/supabase-js'
import { getBQ } from './_bq.js'
import { respCached } from './_respCache.js'
import { latestPackagingRates } from './_productCostCalc.js'
import { BQ_SQL, BQ_TTL_MS, PARSER_DATE_FIX_AT } from './product-cost.js'

// Packaging BOM's product dropdown: distinct (Category, Sub_category) pairs, live from BigQuery
// item master — bypassing the Supabase-synced item_master table, which hit an unresolved RLS
// permission wall (confirmed 2026-09-30) even after granting a SELECT policy. Reading straight
// from frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master avoids that
// entirely, same source table as api/cogs-context.js's item_master CTE. "Packaging" category
// is excluded — its own SKUs are packaging components, not real products with their own BOM.
//
// GET              → distinct (category, sub_category) pairs
// GET ?detail=1    → one row per Product_Code (2026-12-06: the sheet holds some codes more than once, which made the
//                    BOM upload write the same (product_code, packaging_sku) twice in one batch and fail with
//                    "ON CONFLICT DO UPDATE command cannot affect row a second time"). A code listed under two
//                    different sub-categories keeps the first (alphabetical) and lists the others in
//                    other_sub_categories, so the page can show it for the sheet to be fixed.
// GET ?rates=1     → current Tally rate per packaging SKU, the same rule Product Cost uses (see latestPackagingRates).
//                    Read with the caller's own login, so the ledger's RLS decides who gets rates (admins and Product
//                    Cost users); anyone else gets an empty list and the page falls back to master costs. Never
//                    answer-cached across users for that reason.
const ITEM_FROM = `
      FROM \`frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\`
      WHERE Sub_category IS NOT NULL AND TRIM(Sub_category) != ''
        AND Category_Name IS NOT NULL AND TRIM(Category_Name) != ''
        AND LOWER(TRIM(Category_Name)) != 'packaging'`
const CATEGORY = `CASE WHEN LOWER(TRIM(Category_Name)) LIKE '%spare%' THEN 'Others' ELSE TRIM(Category_Name) END`

export const DETAIL_SQL = `
      SELECT product_code, ANY_VALUE(name) AS name, ANY_VALUE(category) AS category,
        ARRAY_AGG(DISTINCT sub_category ORDER BY sub_category) AS sub_categories
      FROM (
        SELECT TRIM(Product_Code) AS product_code, TRIM(Name) AS name, ${CATEGORY} AS category, TRIM(Sub_category) AS sub_category
        ${ITEM_FROM}
          AND Product_Code IS NOT NULL AND TRIM(Product_Code) != ''
      )
      GROUP BY product_code
      ORDER BY category, product_code`

// BigQuery rows (one per code, sub_categories array) → the shape the page reads.
export function detailRows(rows) {
  return rows.map(r => {
    const subs = Array.isArray(r.sub_categories) ? r.sub_categories.filter(Boolean) : []
    return { product_code: r.product_code, name: r.name, category: r.category, sub_category: subs[0] ?? null, other_sub_categories: subs.slice(1) }
  })
}

async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })
  try {
    const bq = getBQ()
    const wantDetail = req.query?.detail === '1' || req.query?.detail === 'true'
    if (wantDetail) {
      const [rows] = await bq.query({ query: DETAIL_SQL })
      return res.status(200).json({ products: detailRows(rows) })
    }
    const [rows] = await bq.query({ query: `
      SELECT DISTINCT ${CATEGORY} AS category, TRIM(Sub_category) AS sub_category
      ${ITEM_FROM}
      ORDER BY category, sub_category` })
    return res.status(200).json({ products: rows })
  } catch (e) {
    console.error('packaging-products error:', e)
    return res.status(500).json({ error: e.message ?? String(e) })
  }
}

// ── Rates (?rates=1) ────────────────────────────────────────────────────────────────────────────
function userClient(token) {
  const url = process.env.SUPABASE_PROJECT_URL, anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anon) throw new Error('Missing SUPABASE_PROJECT_URL or SUPABASE_ANON_KEY')
  return createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { autoRefreshToken: false, persistSession: false } })
}
async function fetchAllBy(sb, table, cols, orderCols) {
  const out = []
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(cols)
    for (const c of orderCols) q = q.order(c, { ascending: true })
    const { data, error } = await q.range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) return out
  }
}
// Tally-name → SKU mapping: the same BigQuery query Product Cost uses, kept 6 hours per instance (it changes about daily).
let mappingCache = null
function loadMapping() {
  if (mappingCache && Date.now() - mappingCache.at < BQ_TTL_MS) return mappingCache.value
  const value = getBQ().query({ query: BQ_SQL.mapping }).then(r => r[0])
  mappingCache = { at: Date.now(), value }
  value.catch(() => { if (mappingCache?.value === value) mappingCache = null })
  return value
}
const LEDGER_COLS = 'id, inserted_at, date, product_name, vendor_name, voucher_type, voucher_no, quantity, line_item_gross_total_exc_gst'

async function ratesHandler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const sb = userClient(token)
    const [packagingRaw, pkgMaster, mapping] = await Promise.all([
      fetchAllBy(sb, 'purchase_ledger_packaging', LEDGER_COLS, ['id']),
      fetchAllBy(sb, 'packaging_sku_master', 'packaging_sku', ['packaging_sku']),
      loadMapping(),
    ])
    const { asOf, rates } = latestPackagingRates({ packagingRaw, mapping, pkgMaster, fixAt: PARSER_DATE_FIX_AT })
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ available: packagingRaw.length > 0, asOf, rates })
  } catch (e) {
    console.error('packaging-products rates error:', e)
    return res.status(500).json({ error: e.message ?? String(e) })
  }
}

// 30 min answer cache per request (api/_respCache.js) for the item-master reads (the same for every caller); the page
// permission was already checked in middleware.js. Rates are per caller (RLS), so they skip that cache.
const cachedHandler = respCached('packaging-products', 30 * 60 * 1000, handler, { max: 4 })
export default function route(req, res) {
  const wantRates = req.query?.rates === '1' || req.query?.rates === 'true'
  return wantRates ? ratesHandler(req, res) : cachedHandler(req, res)
}
