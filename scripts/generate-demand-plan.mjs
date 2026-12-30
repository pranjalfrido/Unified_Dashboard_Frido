// Inventory > Demand planning: nightly, READ-ONLY build (30 Dec 2026).
//   node scripts/generate-demand-plan.mjs [--dry] [--sample N] [--cli] [--out DIR]
// Writes api/data/demand/summary.json.gz and api/data/demand/history/<product-slug>.json.gz (contract: docs/demand/PAYLOAD_SCHEMA.md).
// No new tables, no BigQuery / Supabase writes. Every query is dry-run first: one query > 3 GB or a run total > 8 GB aborts.
// Auth: the same mechanism as the other generate-*.mjs (api/_bq.js getBQ(): GCP_SA_KEY env or sa_key.json at the repo root).
// With --cli (or when neither exists) queries go through the already-authenticated `bq` command line instead (local testing).
import { writeFileSync, mkdirSync, readdirSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { spawnSync, spawn } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEMAND_RULES as R, isNonPushable } from '../src/config/metricTargets.js'
import { saleDaySet } from '../src/config/demandSaleWindows.js'
import { COGS_BANDS } from '../src/config/cogsBands.js'
import { DAY, mean, std, pct, trimmed, saleMask, dayTypes as dayTypesPure, rateDayIdx, winStats as winStatsPure, splitPoLines, pushUplift, windowUplift, resolvePush, likeForLike, totalGrowth, costEstimate, resolveAttrs, PO_RULE, yoyWindows, productInStock, yoyAcc, yoyMerge, yoyFinish, productSeasonality } from './demandPure.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = n => args.includes(n)
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const DRY = flag('--dry'), SAMPLE = opt('--sample') ? +opt('--sample') : null
const OUT = opt('--out') || join(ROOT, 'api', 'data', 'demand')
const PER_QUERY_CAP = 3e9, RUN_CAP = 8e9
const PROJECT = 'frido-429506', LOCATION = 'asia-south1'
const DEMAND_CH = ['D2C', 'Amazon', 'Flipkart', 'QC', 'Mkt']          // counted as demand (DECISIONS: B2B, EBO, International shown separately)
const ALL_CH = [...DEMAND_CH, 'B2B', 'EBO', 'Intl']
const STOCK_START = '2024-05-01'
const SND_PCT = 0.189, GST = 1.18                                     // assumed (flagged): D2C S&D share of net (Oct-26 P&L), ASP inc-GST -> ex-GST
const SLOW_DOI = 45, DEAD_DOI = 200, SUBCAT_QTY_FLOOR = 50            // Inventory Health (scripts/generate-inv-cache.mjs) - same constants
const warnings = []

// ---------- BigQuery access ----------
let bytesTotal = 0
const log = (...a) => console.log('[demand]', ...a)
let client = null
async function getClient() {
  if (client !== null) return client
  if (flag('--cli')) return (client = false)
  if (process.env.GCP_SA_KEY || existsSync(join(ROOT, 'sa_key.json'))) {
    const { getBQ } = await import('../api/_bq.js')
    return (client = getBQ())
  }
  return (client = false)
}
function cliQuery(sql, dry) {
  const base = ['query', '--use_legacy_sql=false', `--location=${LOCATION}`, `--project_id=${PROJECT}`]
  if (dry) {
    const r = spawnSync('bq', [...base, '--dry_run', '--format=json'], { input: sql, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 1e8 })
    const m = /"totalBytesProcessed":\s*"(\d+)"/.exec(r.stdout || '')
    if (!m) throw new Error('dry run failed: ' + (r.stderr || r.stdout).slice(0, 400))
    return +m[1]
  }
  return new Promise((resolve, reject) => {
    const p = spawn('bq', [...base, '--format=csv', '--max_rows=100000000'], { shell: process.platform === 'win32' })
    const chunks = []; let err = ''
    p.stdout.on('data', c => chunks.push(c)); p.stderr.on('data', c => { err += c })
    p.on('close', code => code ? reject(new Error('bq failed: ' + err.slice(0, 400))) : resolve(parseCsv(Buffer.concat(chunks).toString('utf8'))))
    p.stdin.end(sql)
  })
}
function parseCsv(s) {
  const rows = []; let row = [], f = '', q = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = '' }
    else f += c
  }
  if (f || row.length) { row.push(f); rows.push(row) }
  const hdr = rows.shift() || []
  return rows.filter(r => r.length === hdr.length).map(r => { const o = {}; hdr.forEach((h, i) => { o[h] = r[i] === '' ? null : r[i] }); return o })
}
const plain = v => (v && typeof v === 'object' && 'value' in v ? v.value : v)
const CACHE = opt('--cache')
async function runQuery(name, sql) {
  if (CACHE && !DRY) { const f = join(CACHE, name + '.json.gz'); if (existsSync(f)) { log(`${name}: from cache`); return JSON.parse(gunzipSync(readFileSync(f)).toString('utf8')) } }
  const rows = await runQuery_(name, sql)
  if (CACHE && !DRY) { mkdirSync(CACHE, { recursive: true }); writeFileSync(join(CACHE, name + '.json.gz'), gzipSync(Buffer.from(JSON.stringify(rows)))) }
  return rows
}
async function runQuery_(name, sql) {
  const c = await getClient()
  let bytes
  if (c) {
    const [job] = await c.createQueryJob({ query: sql, location: LOCATION, dryRun: true })
    bytes = +job.metadata.statistics.totalBytesProcessed
  } else bytes = cliQuery(sql, true)
  log(`${name}: dry run ${(bytes / 1e9).toFixed(3)} GB`)
  if (bytes > PER_QUERY_CAP) throw new Error(`${name}: ${bytes} bytes exceeds the 3 GB per-query cap`)
  if (bytesTotal + bytes > RUN_CAP) throw new Error(`${name}: run total would exceed the 8 GB cap`)
  bytesTotal += bytes
  if (DRY) return []
  const t0 = Date.now()
  let rows
  if (c) {
    const [job] = await c.createQueryJob({ query: sql, location: LOCATION })
    rows = []; let tok
    do {
      const [r, next] = await job.getQueryResults({ maxResults: 100000, pageToken: tok, autoPaginate: false })
      for (const x of r) { const o = {}; for (const k in x) o[k] = plain(x[k]); rows.push(o) }
      tok = next?.pageToken
    } while (tok)
  } else rows = await cliQuery(sql, false)
  log(`${name}: ${rows.length} rows in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  return rows
}

// ---------- SQL ----------
const FN = `
CREATE TEMP FUNCTION norm_sku(s STRING) AS (REGEXP_REPLACE(UPPER(TRIM(s)), r'[\\s_]+', ''));
CREATE TEMP FUNCTION final_sku(s STRING) AS (TRIM(REPLACE(SUBSTR(s, 1, LEAST(
  IF(STRPOS(s, '_') > 0, STRPOS(s, '_') - 1, LENGTH(s)),
  IF(STRPOS(LOWER(s), '-raw') > 0, STRPOS(LOWER(s), '-raw') - 1, LENGTH(s)))), '_', ' ')));
`
const SKU_MAP = `sku_map AS (
  SELECT norm_sku(productid) AS k, ANY_VALUE(norm_sku(masterskucode)) AS master
  FROM \`${PROJECT}.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\`
  WHERE TRIM(masterskucode) NOT IN ('', 'not found') AND norm_sku(productid) != '' GROUP BY 1)`
const LIVE = `live AS (SELECT DISTINCT Facility FROM \`${PROJECT}.inventory_sales_allocation.facility_master\` WHERE FCs_Status_for_Invt = 'Live')`
const INV_ROWS = (from, to) => `inv_rows AS (
  SELECT h.inventory_date AS d, h.Facility, h.ItemSkuCode AS code,
         (COALESCE(h.Inventory, SAFE_CAST(h.Inventory_st AS INT64), 0) + COALESCE(h.InventoryBlocked, SAFE_CAST(h.InventoryBlocked_st AS INT64), 0))
           * COALESCE(SAFE_CAST(REGEXP_EXTRACT(UPPER(h.ItemSkuCode), r'P[O0][_\\s]*(\\d+)') AS INT64), 1) AS units,
         COALESCE(h.OpenPurchase, SAFE_CAST(h.OpenPurchase_st AS INT64), 0) AS open_po,
         COALESCE(h.PutawayPending, SAFE_CAST(h.PutawayPending_st AS INT64), 0) AS putaway
  FROM \`${PROJECT}.production.historical_inventory_till_date_UC\` h JOIN live USING (Facility)
  WHERE h.inventory_date BETWEEN ${from} AND ${to} AND NOT REGEXP_CONTAINS(UPPER(h.ItemSkuCode), r'COUP|DFA')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY h.inventory_date, h.Facility, h.ItemSkuCode ORDER BY h.Updated DESC) = 1)`

const SQL_ASOF = `SELECT CAST(MAX(OrderDate) AS STRING) sales_max, (SELECT CAST(MAX(inventory_date) AS STRING) FROM \`${PROJECT}.production.historical_inventory_till_date_UC\` WHERE inventory_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY)) stock_max FROM \`${PROJECT}.production.fact_all_platform_sales_report\` WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY)`

const SQL_ITEMS = `${FN}
SELECT norm_sku(Product_Code) AS k, ANY_VALUE(TRIM(Product_Code)) sku, ANY_VALUE(TRIM(Name)) name, ANY_VALUE(TRIM(Category_Name)) category, ANY_VALUE(TRIM(Sub_category)) sub_category,
  ANY_VALUE(NULLIF(TRIM(Product_Source), '')) source, ANY_VALUE(SAFE_CAST(Lead_Time AS FLOAT64)) lead_time,
  ANY_VALUE(NULLIF(TRIM(Size), '')) size, ANY_VALUE(NULLIF(TRIM(Color), '')) colour, ANY_VALUE(SAFE_CAST(MRP AS FLOAT64)) mrp, ANY_VALUE(SAFE_CAST(Cost_Price AS FLOAT64)) cost_price,
  LOGICAL_OR(UPPER(TRIM(Type)) = 'BUNDLE' OR UPPER(TRIM(Category_Name)) = 'COMBO') is_bundle, LOGICAL_AND(TRIM(IFNULL(Enabled,'1')) IN ('0','0.0')) disabled,
  ANY_VALUE(NULLIF(TRIM(sku_status), '')) sku_status
FROM \`${PROJECT}.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master\` WHERE Product_Code IS NOT NULL GROUP BY 1`
const SQL_MAP = `${FN}
SELECT norm_sku(productid) k, ANY_VALUE(norm_sku(masterskucode)) master FROM \`${PROJECT}.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping\` WHERE TRIM(masterskucode) NOT IN ('', 'not found') AND norm_sku(productid) != '' GROUP BY 1`
const chCase = `CASE WHEN Channel = 'Shopify' THEN 'D2C' WHEN Channel = 'Amazon' THEN 'Amazon' WHEN Channel = 'Flipkart' THEN 'Flipkart'
  WHEN Channel IN ('Blinkit','Zepto','Instamart') THEN 'QC' WHEN Channel = 'offline_sales' THEN 'B2B' WHEN Channel = 'Retail' THEN 'EBO' WHEN Channel = 'International' THEN 'Intl'
  WHEN Channel_Group = 'Marketplace' THEN 'Mkt' WHEN Channel_Group = 'D2C' THEN 'D2C' ELSE 'B2B' END`
const SQL_SALES = asof => `${FN}
WITH f AS (SELECT norm_sku(masterskucode) k, OrderDate d, ${chCase} b, ItemQty q, SellingPrice_Inc_GST p
  FROM \`${PROJECT}.production.fact_all_platform_sales_report\`
  WHERE OrderDate >= '2022-01-01' AND OrderDate <= '${asof}' AND masterskucode IS NOT NULL AND TRIM(masterskucode) != '' AND ItemQty > 0
    AND IFNULL(Order_Status, '') NOT IN ('Cancelled', 'Credit Note'))
SELECT k, CAST(d AS STRING) d,
${ALL_CH.map(c => `  SUM(IF(b='${c}', q, 0)) u_${c}`).join(',\n')},
  SUM(IF(b IN (${DEMAND_CH.map(c => `'${c}'`).join(',')}), p, 0)) rev, SUM(IF(b IN (${DEMAND_CH.map(c => `'${c}'`).join(',')}) AND p > 0, q, 0)) qp
FROM f GROUP BY k, d`
const SQL_RUNS = asof => `${FN}
WITH ${SKU_MAP}, ${LIVE}, ${INV_ROWS(`'${STOCK_START}'`, `'${asof}'`)},
keyed AS (SELECT d, COALESCE(m.master, norm_sku(final_sku(code))) k, units FROM inv_rows LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(code))),
stock_day AS (SELECT k, d, SUM(units) units FROM keyed WHERE k != '' GROUP BY k, d),
cal AS (SELECT d, ROW_NUMBER() OVER (ORDER BY d) idx FROM (SELECT DISTINCT d FROM inv_rows)),
ins AS (SELECT s.k, s.d, c.idx FROM stock_day s JOIN cal c USING (d) WHERE s.units > 0),
isl AS (SELECT k, d, idx - ROW_NUMBER() OVER (PARTITION BY k ORDER BY d) grp FROM ins),
snap AS (SELECT k, MIN(d) first_snap FROM stock_day GROUP BY k)
SELECT k, CAST(MIN(d) AS STRING) run_start, CAST(MAX(d) AS STRING) run_end, CAST(ANY_VALUE(first_snap) AS STRING) first_snap FROM isl JOIN snap USING (k) GROUP BY k, grp`
const SQL_NOW = asof => `${FN}
WITH ${SKU_MAP}, ${LIVE}, ${INV_ROWS(`'${asof}'`, `'${asof}'`)}
SELECT COALESCE(m.master, norm_sku(final_sku(code))) k, ANY_VALUE(code) code, Facility, SUM(units) units, SUM(putaway) putaway, SUM(open_po) open_po
FROM inv_rows LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(code)) GROUP BY 1, Facility`
const SQL_GRN = `${FN}
WITH ${SKU_MAP}, g AS (SELECT COALESCE(m.master, norm_sku(final_sku(\`Item SkuCode\`))) k, DATE(\`GRN Date\`) grn_date, \`Quantity Received\` qty
  FROM \`${PROJECT}.production.Unicommerce_GRN_Report\` g LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(\`Item SkuCode\`)) WHERE \`GRN Date\` >= '2024-01-01' AND \`Quantity Received\` > 0)
SELECT k, CAST(grn_date AS STRING) grn_date, CAST(qty AS FLOAT64) qty FROM g QUALIFY ROW_NUMBER() OVER (PARTITION BY k ORDER BY grn_date DESC, qty DESC) = 1`
const SQL_PO = `${FN}
WITH ${SKU_MAP}, p AS (SELECT COALESCE(m.master, norm_sku(final_sku(ItemSkuCode))) k, VendorName vendor, UnitPrice, SAFE_CAST(Created AS TIMESTAMP) cr,
    PurchaseOrderStatus st, PendingQuantity pend, SAFE_CAST(NULLIF(DeliveryDate, '') AS DATE) eta
  FROM \`${PROJECT}.production.Unicommerce_Purchase_Orders\` u LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(ItemSkuCode))
  WHERE ItemSkuCode IS NOT NULL AND UnitPrice > 1),
lastv AS (SELECT k, vendor, UnitPrice FROM p WHERE st IN ('APPROVED','COMPLETE','CREATED','AMENDED') AND NOT REGEXP_CONTAINS(UPPER(IFNULL(vendor,'')), r'INTERNAL|^FRIDO_') QUALIFY ROW_NUMBER() OVER (PARTITION BY k ORDER BY cr DESC) = 1),
openpo AS (SELECT k, SUM(pend) open_qty, CAST(MIN(eta) AS STRING) eta FROM p WHERE st IN ('APPROVED','CREATED','AMENDED') AND pend > 0 AND cr >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 180 DAY) GROUP BY k)
SELECT COALESCE(lastv.k, openpo.k) k, lastv.vendor, lastv.UnitPrice unit_price, openpo.open_qty, openpo.eta FROM lastv FULL JOIN openpo ON lastv.k = openpo.k`
// pending PO lines (one row per PO line): the generator filters placeholder / implausible quantities (scripts/demandPure.mjs splitPoLines)
const SQL_POLINES = `${FN}
WITH ${SKU_MAP}
SELECT COALESCE(m.master, norm_sku(final_sku(ItemSkuCode))) k, ItemSkuCode code, POCode po, VendorName vendor, PendingQuantity pend, OrderQuantity ordered, CAST(SAFE_CAST(NULLIF(DeliveryDate, '') AS DATE) AS STRING) eta, PurchaseOrderStatus st
FROM \`${PROJECT}.production.Unicommerce_Purchase_Orders\` u LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(ItemSkuCode))
WHERE ItemSkuCode IS NOT NULL AND UnitPrice > 1 AND PurchaseOrderStatus IN ('APPROVED','CREATED','AMENDED') AND PendingQuantity > 0 AND SAFE_CAST(Created AS TIMESTAMP) >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 180 DAY)`
const SQL_DIM = `SELECT norm_sku_ AS k, cogs, size, colour FROM (SELECT REGEXP_REPLACE(UPPER(TRIM(sku_code)), r'[\\s_]+', '') norm_sku_, SAFE_CAST(cogs AS FLOAT64) cogs, NULLIF(TRIM(sku_size),'') size, NULLIF(TRIM(sku_color),'') colour FROM \`${PROJECT}.production.dim_product\`)`
const SQL_ADS = asof => `SELECT LOWER(TRIM(product_name)) pn, CAST(report_date AS STRING) d, SUM(spend) spend FROM \`${PROJECT}.production.fact_all_platform_ads_report\`
  WHERE report_date >= DATE_SUB('${asof}', INTERVAL 800 DAY) AND report_date <= '${asof}' AND spend > 0 AND product_name IS NOT NULL AND product_name NOT LIKE '%,%' AND LOWER(TRIM(product_name)) != 'all' GROUP BY 1, 2`
const SQL_SHOPIFY = `WITH sv AS (
${[['Frido_Shopify_products', 'frido'], ['Frido_Mobility_Shopify_products', 'mobility'], ['Frido_Arcatron_Shopify_products', 'arcatron']].map(([t, s]) => `SELECT '${s}' store, v.sku, v.option1, v.option2,
 (SELECT STRING_AGG(o.name, '|' ORDER BY o.position) FROM UNNEST(p.options) o) optnames
FROM (SELECT * FROM \`${PROJECT}.Frido_BigQuery.${t}\` QUALIFY ROW_NUMBER() OVER (PARTITION BY id ORDER BY updated_at DESC) = 1) p, UNNEST(p.variants) v`).join('\nUNION ALL\n')}
) SELECT REGEXP_REPLACE(UPPER(TRIM(sku)), r'[\\s_]+', '') k, option1, option2, optnames FROM sv WHERE IFNULL(sku, '') != ''`

// ---------- helpers ----------
const iso = t => new Date(t).toISOString().slice(0, 10)
const T = s => Date.parse(s + 'T00:00:00Z')
const r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100
const r4 = v => v == null || !isFinite(v) ? null : Math.round(v * 10000) / 10000
const slugOf = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'x'
const normKey = s => String(s || '').toUpperCase().replace(/[\s_]+/g, '')
const packOf = sku => { const m = /P[O0][_\s]*(\d+)/i.exec(sku || ''); return m ? +m[1] : null }
const costBand = base => (COGS_BANDS.find(b => base <= b.upTo) || { pct: 0 }).pct


// ---------- main ----------
async function main() {
  const t0 = Date.now()
  const [ao] = await runQuery('asof', SQL_ASOF)
  const today = new Date().toISOString().slice(0, 10)
  if (DRY) {
    // estimates only: use today as the end date for the remaining dry runs
    const asof = iso(Date.now() - DAY)
    await runQuery('items', SQL_ITEMS); await runQuery('map', SQL_MAP); await runQuery('sales', SQL_SALES(asof)); await runQuery('stock_runs', SQL_RUNS(asof))
    await runQuery('stock_now', SQL_NOW(asof)); await runQuery('grn', SQL_GRN); await runQuery('po', SQL_PO); await runQuery('po_lines', SQL_POLINES); await runQuery('dim', SQL_DIM); await runQuery('ads', SQL_ADS(asof)); await runQuery('shopify', SQL_SHOPIFY)
    log(`DRY total ${(bytesTotal / 1e9).toFixed(3)} GB (cap 8 GB)`); return
  }
  // last COMPLETE day (today's feed is partial), never beyond the latest stock snapshot
  const salesMax = ao.sales_max, stockMax = ao.stock_max
  const asOf = iso(Math.min(T(salesMax) - DAY, T(stockMax)))
  log('asOf', asOf, 'stock snapshot', stockMax)

  const soft = (name, sql) => runQuery(name, sql).catch(e => { warnings.push(`Optional source "${name}" failed and was skipped: ${String(e.message).slice(0, 120)}`); return [] })
  const [items, mapRows, sales, runs, now] = await Promise.all([
    runQuery('items', SQL_ITEMS), runQuery('map', SQL_MAP), runQuery('sales', SQL_SALES(asOf)), runQuery('stock_runs', SQL_RUNS(asOf)), runQuery('stock_now', SQL_NOW(stockMax)),
  ])
  const [grn, po, poLines, dim, adsRows, shop] = await Promise.all([soft('grn', SQL_GRN), soft('po', SQL_PO), soft('po_lines', SQL_POLINES), soft('dim', SQL_DIM), soft('ads', SQL_ADS(asOf)), soft('shopify', SQL_SHOPIFY)])
  log(`BigQuery total ${(bytesTotal / 1e9).toFixed(3)} GB`)

  // ---- reference data ----
  const alias = new Map(mapRows.map(r => [r.k, r.master]))
  const item = new Map(items.map(r => [r.k, { ...r, lead_time: r.lead_time == null ? null : +r.lead_time, mrp: r.mrp == null ? null : +r.mrp, cost_price: r.cost_price == null ? null : +r.cost_price, is_bundle: r.is_bundle === true || r.is_bundle === 'true', disabled: r.disabled === true || r.disabled === 'true' }]))
  const resolve = k => (item.has(k) ? k : (alias.get(k) && item.has(alias.get(k)) ? alias.get(k) : k))
  const facMaster = JSON.parse(readFileSync(join(ROOT, 'api', 'data', 'facility_master.json'), 'utf8'))
  const whOf = new Map(facMaster.map(f => [f.Facility, f.Location || f.Facility]))
  let rateCard = {}
  try { rateCard = JSON.parse(readFileSync(join(ROOT, 'public', 'cogs-data.json'), 'utf8')) } catch { warnings.push('public/cogs-data.json missing: unit cost from other sources only') }
  const rateCardK = new Map(Object.entries(rateCard).map(([s, v]) => [normKey(s), v]))
  const dimK = new Map(dim.map(r => [r.k, { ...r, cogs: r.cogs == null ? null : +r.cogs }]))
  const grnK = new Map(grn.map(r => [r.k, { ...r, qty: +r.qty }]))
  const poK = new Map(po.map(r => [r.k, { ...r, unit_price: r.unit_price == null ? null : +r.unit_price, open_qty: +r.open_qty || 0 }]))
  const shopK = new Map(shop.map(r => [r.k, r]))
  const poLinesK = new Map()
  for (const r of poLines) { const k = resolve(r.k); const a = poLinesK.get(k) || poLinesK.set(k, []).get(k); a.push({ po: r.po, qty: +r.pend || 0, eta: r.eta || null, vendor: r.vendor }) }
  if (!poLines.length) warnings.push('PO line query returned nothing: open PO falls back to the aggregated Unicommerce figure (placeholder check not applied)')

  // ---- calendar ----
  const d0 = T(STOCK_START), dN = T(asOf)
  const nDays = Math.round((dN - d0) / DAY) + 1
  const dayIdx = d => Math.round((T(d) - d0) / DAY)
  const dateAt = i => iso(d0 + i * DAY)
  const saleSet = saleDaySet()
  const isSale = saleMask(saleSet, dateAt, nDays)
  const asOfMonth = +asOf.slice(5, 7)

  // ---- per-SKU daily demand (demand channels), all-time per-month for seasonality ----
  const skus = new Map()  // key -> record
  const rec = k => { let r = skus.get(k); if (!r) { r = { k, daily: new Float32Array(nDays), rev: new Float32Array(nDays), qp: new Float32Array(nDays), ch90: {}, ch365: {}, monthly: new Map(), firstSale: null, lastSale: null, revKeyed: 0 }; skus.set(k, r) } return r }
  const ch90From = nDays - 90
  for (const row of sales) {
    const k = resolve(row.k)
    const r = rec(k)
    const d = row.d
    const u = {}; let dem = 0
    for (const c of ALL_CH) { u[c] = +row['u_' + c] || 0; if (DEMAND_CH.includes(c)) dem += u[c] }
    const tot = dem + u.B2B + u.EBO + u.Intl
    if (tot > 0) { if (!r.firstSale || d < r.firstSale) r.firstSale = d; if (!r.lastSale || d > r.lastSale) r.lastSale = d }
    const i = dayIdx(d)
    const ym = d.slice(0, 7)
    r.monthly.set(ym, (r.monthly.get(ym) || 0) + dem)
    if (i >= 0 && i < nDays) {
      r.daily[i] += dem; r.rev[i] += +row.rev || 0; r.qp[i] += +row.qp || 0
      if (i >= ch90From) for (const c of ALL_CH) if (u[c]) r.ch90[c] = (r.ch90[c] || 0) + u[c]
      if (i >= nDays - 365) for (const c of ALL_CH) if (u[c]) r.ch365[c] = (r.ch365[c] || 0) + u[c]
    }
  }
  // sold-from-first-sale anywhere in time (for 'New')
  // ---- stock runs -> inStock flags ----
  const inStock = new Map() // k -> Uint8Array(nDays)  (1 = in stock)
  const firstSnap = new Map()
  for (const row of runs) {
    const k = resolve(row.k)
    let a = inStock.get(k); if (!a) { a = new Uint8Array(nDays); inStock.set(k, a) }
    const s = Math.max(0, dayIdx(row.run_start)), e = Math.min(nDays - 1, dayIdx(row.run_end))
    for (let i = s; i <= e; i++) a[i] = 1
    const fs = firstSnap.get(k); if (!fs || row.first_snap < fs) firstSnap.set(k, row.first_snap)
  }
  // ---- stock now ----
  const stockNow = new Map()
  for (const row of now) {
    const k = resolve(row.k)
    let s = stockNow.get(k); if (!s) { s = { stock: 0, putaway: 0, openPo: 0, wh: {}, code: row.code }; stockNow.set(k, s) }
    const u = +row.units || 0, wh = whOf.get(row.Facility) || row.Facility
    s.stock += u; s.putaway += +row.putaway || 0; s.openPo += +row.open_po || 0
    if (u) s.wh[wh] = (s.wh[wh] || 0) + u
  }
  // ---- ads (single-product campaigns only, by sub-category name) ----
  const adsBySub = new Map() // lower(sub) -> Float32Array(nDays)
  for (const r of adsRows) {
    const i = dayIdx(r.d); if (i < 0 || i >= nDays) continue
    let a = adsBySub.get(r.pn); if (!a) { a = new Float32Array(nDays); adsBySub.set(r.pn, a) }
    a[i] += +r.spend || 0
  }

  // ---- population ----
  const recent365 = nDays - 365
  const pop = []
  for (const [k, r] of skus) {
    const it = item.get(k); if (!it || it.is_bundle) continue
    if (/COUP|DFA/.test(k)) continue
    const sn = stockNow.get(k)
    let units365 = 0; for (let i = recent365; i < nDays; i++) units365 += r.daily[i]
    if (units365 <= 0 && !(sn && sn.stock > 0)) continue
    pop.push(k)
  }
  for (const [k, sn] of stockNow) if (!skus.has(k) && item.has(k) && !item.get(k).is_bundle && sn.stock > 0 && !/COUP|DFA/.test(k)) { rec(k); pop.push(k) }
  const unknownStock = [...stockNow.keys()].filter(k => !item.has(k) && stockNow.get(k).stock > 0).length
  if (unknownStock) warnings.push(`${unknownStock} stocked codes are not in the item master (packaging / raw materials): not planned`)
  let popSel = [...new Set(pop)]
  if (SAMPLE) popSel = popSel.slice(0, SAMPLE)
  const bundleSold = [...skus.keys()].filter(k => item.get(k)?.is_bundle).length
  warnings.push(`${bundleSold} bundle / combo SKUs with sales are excluded (components are planned instead)`)

  // ---- product = category::subCategory ----
  const catOf = k => { const it = item.get(k); return { category: it.category || 'Others', subCategory: it.sub_category || 'Others' } }
  const prodOfK = new Map()
  for (const k of popSel) { const c = catOf(k); prodOfK.set(k, `${c.category}::${c.subCategory}`) }
  const prodDaily = new Map()  // product -> Float32Array daily demand (all SKUs in pop)
  for (const k of popSel) { const p = prodOfK.get(k); let a = prodDaily.get(p); if (!a) { a = new Float32Array(nDays); prodDaily.set(p, a) } const d = skus.get(k).daily; for (let i = 0; i < nDays; i++) a[i] += d[i] }

  // ---- eligibility per SKU ----
  const firstSnapIdx = k => { const fs = firstSnap.get(k); return fs ? Math.max(0, dayIdx(fs)) : nDays }
  const dtC = new Map(); const dayTypesCache = k => { let v = dtC.get(k); if (!v) { const r = skus.get(k); v = dayTypesPure(r.daily, inStock.get(k), r.firstSale ? dayIdx(r.firstSale) : null, nDays); dtC.set(k, v) } return v }
  // category x month seasonality (all years, pre-stock-window months assumed in stock)
  const seasonality = {}, seasonalityYoY = {}
  {
    const catMonth = new Map() // cat -> Map(ym -> {u, d})
    for (const k of popSel) {
      const r = skus.get(k), cat = catOf(k).category
      if (!r.firstSale) continue
      const ins = inStock.get(k)
      const fs = T(r.firstSale)
      // days per month the SKU was on sale and (in stock or unknown-before-window)
      const m = catMonth.get(cat) || new Map(); catMonth.set(cat, m)
      for (const [ym, u] of r.monthly) {
        const mStart = T(ym + '-01'), y = +ym.slice(0, 4), mo = +ym.slice(5, 7)
        const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate()
        let active = 0
        for (let dd = 0; dd < dim; dd++) {
          const t = mStart + dd * DAY; if (t < fs || t > dN) continue
          const i = Math.round((t - d0) / DAY)
          if (i < 0) active++; else if (ins && ins[i]) active++; else if (r.daily[i] > 0) active++
        }
        if (active < 10) continue
        const x = m.get(ym) || { u: 0, d: 0 }; x.u += u; x.d += active; m.set(ym, x)
      }
    }
    for (const [cat, m] of catMonth) {
      const yms = [...m.keys()].sort()
      const full = yms.filter(ym => ym < asOf.slice(0, 7))        // complete months only
      if (full.length < 18 || cat === 'Others') continue
      const rate = new Map(full.map(ym => [ym, m.get(ym).u / m.get(ym).d]))
      const ratios = Array.from({ length: 12 }, () => [])
      full.forEach((ym, idx) => {
        // centred 12-month mean as the base (needs 6 months each side)
        const around = full.slice(Math.max(0, idx - 6), idx + 7).map(x => rate.get(x))
        if (idx < 6 || idx + 6 >= full.length) return
        const base = mean(around); if (base > 0) ratios[+ym.slice(5, 7) - 1].push(rate.get(ym) / base)
      })
      if (ratios.some(a => !a.length)) continue
      const idx = ratios.map(a => mean(a)); const mu = mean(idx)
      seasonality[cat] = idx.map(x => r2(Math.min(2.5, Math.max(0.4, x / mu))))
      const yr = full.filter(ym => ym >= iso(dN - 365 * DAY).slice(0, 7)), ly = full.filter(ym => ym >= iso(dN - 730 * DAY).slice(0, 7) && ym < iso(dN - 365 * DAY).slice(0, 7))
      if (yr.length >= 6 && ly.length >= 6) seasonalityYoY[cat] = r2(mean(yr.map(x => rate.get(x))) / mean(ly.map(x => rate.get(x))))
    }
  }
  const seasOf = (cat, mo) => (seasonality[cat] ? seasonality[cat][mo - 1] : 1)
  const monthsAhead = cat => { // average season index over the next 30 days
    let s = 0; for (let j = 1; j <= 30; j++) s += seasOf(cat, +iso(dN + j * DAY).slice(5, 7)); return s / 30
  }

  // ---- slow/dead by sub-category (Inventory Health rule) ----
  const subAgg = new Map()
  const sku30 = k => { const r = skus.get(k); let u = 0; for (let i = nDays - 30; i < nDays; i++) u += r.daily[i]; return u / 30 }

  // ---- per-SKU compute ----
  const out = []
  const aspCache = new Map()
  for (const k of popSel) {
    const r = skus.get(k), it = item.get(k), sn = stockNow.get(k) || { stock: 0, putaway: 0, openPo: 0, wh: {} }
    const { category, subCategory } = catOf(k)
    const productKey = `${category}::${subCategory}`
    const { elig, zero, swo, startIdx } = dayTypesCache(k)
    const rateDays = rateDayIdx(elig, isSale, startIdx, nDays) // eligible, non-sale day indices (ascending)
    const last = n => rateDays.slice(-n).map(i => r.daily[i])
    const now30 = mean(last(R.nowDays))
    const norm90 = trimmed(last(R.normalDays), R.trimPct)
    // best: P80 of 15-day windows over the last 12 months (>= 10 eligible days), and best 7/15/30 windows
    const winStats = (len, minEl) => winStatsPure(r.daily, elig, isSale, startIdx, nDays, len, minEl)
    const w15 = winStats(R.bestWindowDays, 10)
    const bestRate = w15.length ? pct(w15.map(x => x.rate), R.bestPercentile) : Math.max(norm90, now30)
    const adArr = adsBySub.get(subCategory.toLowerCase())
    const pDaily = prodDaily.get(productKey)
    const bestWin = len => {
      const w = winStats(len, Math.ceil(len * 0.7)); if (!w.length) return null
      const b = w.reduce((m, x) => (x.rate > m.rate ? x : m))
      let ad = null
      if (adArr) { let sp = 0, pu = 0, su = 0; for (let i = b.e - len + 1; i <= b.e; i++) { sp += adArr[i]; pu += pDaily[i]; su += r.daily[i] } ad = sp > 0 && pu > 0 ? Math.round(sp * su / pu) : 0 }
      return { rate: r2(b.rate), start: dateAt(b.e - len + 1), end: dateAt(b.e), adSpend: ad }
    }
    const best = { w7: bestWin(7), w15: bestWin(15), w30: bestWin(30) }
    const sig = std(last(R.normalDays))
    const trendRaw = norm90 > 0 ? now30 / norm90 - 1 : 0
    const trendF = Math.min(R.trendCap[1], Math.max(R.trendCap[0], 1 + R.trendDamp * trendRaw))
    const seasRef = (() => { const m = {}; for (const i of rateDays.slice(-90)) { const mo = +dateAt(i).slice(5, 7); m[mo] = (m[mo] || 0) + 1 } const n = Object.values(m).reduce((s, x) => s + x, 0) || 1; return Object.entries(m).reduce((s, [mo, c]) => s + seasOf(category, +mo) * c / n, 0) || 1 })()
    const seasF = 1 + R.seasonalDamp * (monthsAhead(category) / seasRef - 1)
    const hasData = rateDays.length >= 7
    const forecast = norm90 * seasF * trendF
    const spread = Math.max(0.15, Math.min(0.6, norm90 > 0 ? sig / (norm90 * Math.sqrt(Math.max(7, Math.min(30, rateDays.length)))) + 0.1 : 0.3))
    // stock-day counts
    let inStockDays90 = 0, swo90 = 0, lost90 = 0, backlog = 0
    for (let i = nDays - 90; i < nDays; i++) { if (i < startIdx) continue; if (!zero[i]) inStockDays90++; if (swo[i]) swo90 += r.daily[i]; else if (zero[i]) lost90 += norm90 }
    for (let i = nDays - 30; i < nDays; i++) if (swo[i]) backlog += r.daily[i]
    // revenue 12m, ASP
    let rev12 = 0, u12 = 0, rev90 = 0, qp90 = 0, rev14 = 0, qp14 = 0
    for (let i = nDays - 365; i < nDays; i++) { rev12 += r.rev[i]; u12 += r.qp[i]; if (i >= nDays - 90) { rev90 += r.rev[i]; qp90 += r.qp[i] } if (i >= nDays - 14) { rev14 += r.rev[i]; qp14 += r.qp[i] } }
    const asp = qp90 > 0 ? rev90 / qp90 : (u12 > 0 ? rev12 / u12 : null)
    const priceNow = qp14 > 0 ? rev14 / qp14 : asp
    // weekly series: price per week (inc GST) and eligible-day rate, for history + elasticity
    const weeks = []
    const firstMon = (() => { const t = T(r.firstSale || asOf); const wd = (new Date(t).getUTCDay() + 6) % 7; return t - wd * DAY })()
    for (let w0 = firstMon; w0 <= dN; w0 += 7 * DAY) {
      const i0 = Math.round((w0 - d0) / DAY)
      let units = 0, oos = 0, ins = 0, sw = 0, rv = 0, q = 0, un = 0, nel = 0, sale = 0
      for (let j = 0; j < 7; j++) {
        const i = i0 + j; if (i < 0 || i >= nDays || i > nDays - 1) continue
        units += r.daily[i]; rv += r.rev[i]; q += r.qp[i]
        if (i >= startIdx) { if (zero[i]) oos++; else ins++; if (swo[i]) sw += r.daily[i] }
        if (elig[i] && !isSale[i]) { un += r.daily[i]; nel++ } if (isSale[i]) sale++
      }
      weeks.push({ w: iso(w0), units, oos, ins, sw, price: q > 0 ? rv / q : null, un, nel, sale })
    }
    // elasticity from clear price steps on in-stock, non-sale weeks
    let steps = [], elast = R.defaultElasticity, nSteps = 0, estimated = true
    {
      const okW = w => w.price != null && w.nel >= 4 && w.sale === 0 && w.oos === 0
      for (let a = 4; a + 4 < weeks.length; a++) {
        const before = weeks.slice(a - 3, a), after = weeks.slice(a, a + 3)
        if (!before.every(okW) || !after.every(okW)) continue
        const p1 = mean(before.map(w => w.price)), p2 = mean(after.map(w => w.price))
        if (Math.abs(Math.log(p2 / p1)) < 0.04) continue
        const r1 = mean(before.map(w => w.un / w.nel)), r2_ = mean(after.map(w => w.un / w.nel))
        if (r1 <= 0 || r2_ <= 0) continue
        if (steps.length && a - steps[steps.length - 1].a < 6) continue
        steps.push({ a, e: Math.log(r2_ / r1) / Math.log(p2 / p1) })
      }
      nSteps = steps.length
      if (nSteps >= R.minPriceSteps) { const m = pct(steps.map(s => s.e), 0.5); if (m < -0.2 && m > -4) { elast = m; estimated = false } }
    }
    // price extremes
    let priceMax = 0; for (let w = Math.max(0, weeks.length - 52); w < weeks.length; w++) if (weeks[w].price > priceMax) priceMax = weeks[w].price
    const mrp = it.mrp > 0 ? it.mrp : (dimK.get(k)?.mrp || null)
    // classes: ABC after the loop; XYZ from weekly CV (last 26 weeks, eligible-day rate)
    const wr = weeks.slice(-26).filter(w => w.nel >= 4).map(w => w.un / w.nel)
    const cv = wr.length >= 8 && mean(wr) > 0 ? std(wr) / mean(wr) : null
    const xyz = cv == null ? 'Z' : cv < R.xyzCut[0] ? 'X' : cv <= R.xyzCut[1] ? 'Y' : 'Z'
    // YoY on eligible, non-sale days
    const win = (from, to) => { const a = []; for (let i = from; i < to; i++) if (i >= startIdx && i >= 0 && i < nDays && elig[i] && !isSale[i]) a.push(r.daily[i]); return a }
    const rateYoY = len => { const cur = win(nDays - len, nDays), ly = win(nDays - len - 365, nDays - 365); return cur.length >= 10 && ly.length >= 10 && mean(ly) > 0 ? mean(cur) / mean(ly) - 1 : null }
    const yoy30 = rateYoY(30), yoyQ = rateYoY(90)
    const firstSale = r.firstSale, lastSale = r.lastSale
    const daysSinceFirst = firstSale ? Math.round((dN - T(firstSale)) / DAY) : null
    const lastSaleDays = lastSale ? Math.round((dN - T(lastSale)) / DAY) : null
    const base = { sku: it.sku, product: productKey, name: it.name, category, subCategory }
    const source = it.source && ['Import', 'Domestic', 'In-house'].includes(it.source) ? it.source : null
    const ltOk = it.lead_time > 0
    const srcForDef = source || 'Domestic'
    // lifecycle
    const seasAmp = seasonality[category] ? Math.max(...seasonality[category]) / Math.min(...seasonality[category]) : 1
    let lifecycle
    if (lastSaleDays == null || (lastSaleDays > 90 && sn.stock >= 0 && u12 === 0)) lifecycle = 'Dormant'
    else if (daysSinceFirst != null && daysSinceFirst < R.newProductDays) lifecycle = 'New'
    else if (sn.stock > 0 && norm90 >= 0.3 && now30 <= norm90 * (1 - R.fallenStarDrop) && inStockDays90 >= 60) lifecycle = 'Fallen star'
    else if ((yoyQ != null && yoyQ < -0.25) || trendRaw < -0.25) lifecycle = 'Declining'
    else if (trendRaw > 0.2 && (yoyQ == null || yoyQ > 0)) lifecycle = 'Growing'
    else if (Math.abs(trendRaw) < 0.15) lifecycle = 'Stable'
    else if (seasAmp >= 1.5) lifecycle = 'Seasonal'
    else lifecycle = 'Stable'
    const below = hasData && now30 < 0.8 * norm90
    const supply = sn.stock <= 0 || inStockDays90 < 72
    const why = below && supply ? 'both' : below ? 'demand' : supply && (norm90 > 0 && lastSaleDays != null && lastSaleDays <= 90) ? 'supply' : null
    // attributes
    const dm = dimK.get(k)
    const { size, colour, sizeKnown, attrFrom } = resolveAttrs({ master: { size: it.size || dm?.size || null, colour: it.colour || dm?.colour || null }, shopify: shopK.get(k) || null, sku: it.sku })
    // cost
    const g = grnK.get(k), p = poK.get(k)
    const units12m = Object.values(r.ch365).reduce((x, y) => x + y, 0)
    const poSplit = poLines.length ? splitPoLines(poLinesK.get(k), units12m) : { openPo: p?.open_qty || 0, openPoEta: p?.eta || null, openPoRaw: p?.open_qty || 0, openPoSuspectQty: 0, openPoSuspect: false, suspect: [] }
    let unitCost = null, costFrom = null
    if (rateCardK.get(k)?.cogs > 0) { unitCost = rateCardK.get(k).cogs; costFrom = 'rate-card' }
    else if (dm?.cogs > 0) { unitCost = dm.cogs; costFrom = 'dim_product' }
    else if (p?.unit_price > 1) { unitCost = p.unit_price * (1 + costBand(p.unit_price)); costFrom = 'po-price+band' }
    else if (it.cost_price > 0) { unitCost = it.cost_price * (1 + costBand(it.cost_price)); costFrom = 'master+band' }
    // ad spend per unit (product level, single-product campaigns, last 90 days)
    let adPerUnit = 0
    if (adArr) { let sp = 0, pu = 0; for (let i = nDays - 90; i < nDays; i++) { sp += adArr[i]; pu += pDaily[i] } adPerUnit = pu > 0 ? sp / pu : 0 }
    const cmeta = costEstimate(costFrom, unitCost)
    const net = priceNow ? priceNow / GST : null
    const cm1 = net != null && unitCost != null ? net * (1 - SND_PCT) - unitCost : null
    const cm2 = cm1 != null ? cm1 - adPerUnit : null
    const nfs = isNonPushable({ category, subCategory, sku: it.sku })
    out.push({
      sku: it.sku, _k: k, product: productKey, name: it.name, category, subCategory, source,
      size, colour, sizeKnown, attrFrom, vendor: p?.vendor || null, carton: packOf(sn.code || it.sku), moq: null,
      lt: ltOk ? it.lead_time : R.defaultLeadTime[srcForDef], ltFrom: ltOk ? 'master' : 'default',
      stock: sn.stock, putaway: sn.putaway, openPo: poSplit.openPo, openPoEta: poSplit.openPoEta, openPoSuspect: poSplit.openPoSuspect, openPoRaw: poSplit.openPoRaw, openPoSuspectQty: poSplit.openPoSuspectQty, backlog: Math.round(backlog), stockByWh: sn.wh,
      channels90: r.ch90,
      rates: { now: r2(now30), normal: r2(norm90), best: r2(bestRate), forecast: r2(forecast), forecastLow: r2(forecast * (1 - spread)), forecastHigh: r2(forecast * (1 + spread)) },
      best, sigma: r2(sig), abc: 'C', xyz, rev12m: Math.round(rev12), lifecycle, why, trend: r4(trendRaw), yoy30: r4(yoy30), yoyQ: r4(yoyQ),
      firstSale, lastSale, lastGrn: g?.grn_date || null, lastGrnQty: g ? Math.round(g.qty) : null,
      inStockDays90, soldWhileOos90: Math.round(swo90), lostUnits90: Math.round(lost90),
      asp: r2(asp), unitCost: r2(unitCost), cm1PerUnit: r2(cm1), cm2PerUnit: r2(cm2), costFrom, costEstimate: cmeta.costEstimate, costNote: cmeta.costNote,
      mrp: r2(mrp), priceNow: r2(priceNow), priceMax: r2(priceMax || null), discountPct: mrp && priceNow ? r4(1 - priceNow / mrp) : null,
      elasticity: { value: r2(elast), nSteps, estimated },
      lastAdPush: null, notForSale: nfs, slowDead: null, lastSaleDays, doi: null,
      _poSuspect: poSplit.suspect, _units12m: units12m, _weeks: weeks, _rev12: rev12, _s30: sku30(k), _isDeadSku: sn.stock > 0 && lastSaleDays != null ? lastSaleDays > 90 && !(daysSinceFirst != null && daysSinceFirst < R.newProductDays) : sn.stock > 0 && lastSaleDays == null,
    })
  }

  if (opt('--validate')) {   // "sold while out of stock" check on named products (written to the given file, not committed)
    const rows = []
    for (const s of out) {
      if (!/vajra gaming|3d posture plus ergonomic|aeromesh ergo chair$/i.test(s.subCategory)) continue
      const r = skus.get(s._k), { zero, swo, startIdx } = dayTypesCache(s._k)
      let zd = 0, swd = 0, swu = 0, tot = 0, first = null
      for (let i = startIdx; i < nDays; i++) { tot += r.daily[i]; if (zero[i]) { zd++; if (swo[i]) { swd++; swu += r.daily[i] } } }
      rows.push({ sku: s.sku, name: s.name, firstSale: r.firstSale, daysSinceFirst: nDays - startIdx, zeroStockDays: zd, zeroStockDaysWithOrders: swd, unitsOnZeroStockDays: Math.round(swu), totalUnits: Math.round(tot), shareOfUnits: tot ? r4(swu / tot) : null, stockNow: s.stock })
    }
    writeFileSync(opt('--validate'), JSON.stringify(rows, null, 1))
  }
  // ---- ABC on 12-month revenue (not-for-sale excluded from the ranking) ----
  {
    const ranked = out.filter(s => !s.notForSale && s._rev12 > 0).sort((a, b) => b._rev12 - a._rev12)
    const tot = ranked.reduce((s, x) => s + x._rev12, 0); let cum = 0
    for (const s of ranked) { cum += s._rev12; s.abc = cum - s._rev12 < R.abcCut[0] * tot ? 'A' : cum - s._rev12 < R.abcCut[1] * tot ? 'B' : 'C' }
  }
  // ---- slow / dead: Inventory Health sub-category rule + SKU-level no-sale-90d dead ----
  for (const s of out) {
    const a = subAgg.get(s.product) || { stock: 0, avg: 0 }; a.stock += s.stock; a.avg += s._s30; subAgg.set(s.product, a)
    s.doi = s._s30 > 0 ? Math.floor(s.stock / s._s30) : (s.stock > 0 ? Math.round(s.stock) : null)
  }
  for (const s of out) {
    const a = subAgg.get(s.product)
    if (s.stock <= 0) continue
    let sd = null
    if (a.stock > SUBCAT_QTY_FLOOR && !s.subCategory.toLowerCase().startsWith('sparepart')) {
      const notSold = a.avg <= 0, doi = notSold ? Math.round(a.stock) : Math.floor(a.stock / a.avg)
      if ((notSold && a.stock > DEAD_DOI) || doi > DEAD_DOI) sd = 'Dead'
      else if (notSold || doi > SLOW_DOI) sd = 'Slow'
    }
    if (s._isDeadSku) sd = 'Dead'
    s.slowDead = sd
  }
  // ---- last ad push per product ----
  const pushByProduct = new Map()
  for (const [key] of prodDaily) {
    const sub = key.split('::')[1].toLowerCase(), a = adsBySub.get(sub); if (!a) continue
    const wk = []; for (let e = nDays - 1; e >= 6; e -= 7) { let sp = 0; for (let i = e - 6; i <= e; i++) sp += a[i]; wk.push({ e, sp }) }
    const avg = mean(wk.slice(0, 52).map(x => x.sp)); const pushes = []
    for (const w of wk) if (w.sp > 1.5 * avg && w.sp > 5000) pushes.push({ start: dateAt(w.e - 6), end: dateAt(w.e), adSpend: Math.round(w.sp) })
    if (pushes.length) pushByProduct.set(key, pushes)
  }
  for (const s of out) { const p = pushByProduct.get(s.product); if (p) s.lastAdPush = p[0] }

  // ---- marketing push uplift (last 365 days, in-stock non-sale days; ad = single-product ad spend of the sub-category) ----
  const pFrom = nDays - 365, pTo = nDays
  const pooled = new Map() // lower(sub) -> { daily, elig, isSale }
  for (const s of out) {
    if (s.notForSale) continue
    const sk = s.subCategory.toLowerCase(), r = skus.get(s._k), el = dayTypesCache(s._k).elig
    let g = pooled.get(sk); if (!g) { g = { daily: new Float32Array(nDays), elig: new Uint8Array(nDays) }; pooled.set(sk, g) }
    for (let i = pFrom; i < pTo; i++) if (el[i]) { g.daily[i] += r.daily[i]; g.elig[i] = 1 }
  }
  const r1 = v => (v == null || !isFinite(v) ? null : Math.round(v * 100) / 100)
  const rPush = u => (u ? { x: r2(u.x), daysOn: u.daysOn, daysOff: u.daysOff, threshold: r2(u.threshold), adPerDay: r2(u.adPerDay) } : null)
  const subPush = new Map(), pushBySubCategory = {}
  for (const [sk, g] of pooled) {
    const u = pushUplift({ daily: g.daily, elig: g.elig, isSale, ad: adsBySub.get(sk), from: pFrom, to: pTo })
    if (u) { subPush.set(sk, rPush(u)); pushBySubCategory[out.find(s => s.subCategory.toLowerCase() === sk).subCategory] = { x: r2(u.x), daysOn: u.daysOn, daysOff: u.daysOff, threshold: r2(u.threshold) } }
  }
  for (const s of out) {
    const sk = s.subCategory.toLowerCase(), r = skus.get(s._k), el = dayTypesCache(s._k).elig
    const own = s.notForSale ? null : rPush(pushUplift({ daily: r.daily, elig: el, isSale, ad: adsBySub.get(sk), from: pFrom, to: pTo }))
    s.push = resolvePush(own, subPush.get(sk))
    if (s.lastAdPush) {
      const x = windowUplift({ daily: r.daily, elig: el, isSale, ws: dayIdx(s.lastAdPush.start), we: dayIdx(s.lastAdPush.end) })
      s.lastPush = { start: s.lastAdPush.start, end: s.lastAdPush.end, adSpend: s.lastAdPush.adSpend, x: r2(x) }
    } else s.lastPush = null
  }

  // ---- growth ----
  const prodList = new Map()
  out.forEach((s, i) => { const p = prodList.get(s.product) || { key: s.product, name: s.subCategory, category: s.category, subCategory: s.subCategory, source: s.source, skuIdx: [] }; p.skuIdx.push(i); prodList.set(s.product, p) })
  // like-for-like growth: SKUs with >= 10 eligible days in BOTH windows; sum of their per-day rates (new launches do not inflate it)
  // total growth: plain demand-channel units vs the same window last year, INCLUDING SKUs that did not exist last year
  const lflItems = cat => out.filter(s => !s.notForSale && (!cat || s.category === cat)).map(s => ({ daily: skus.get(s._k).daily, elig: dayTypesCache(s._k).elig }))
  const W30 = [nDays - 30, nDays, nDays - 395, nDays - 365], WQ = [nDays - 90, nDays, nDays - 455, nDays - 365]
  const g30 = likeForLike(lflItems(), ...W30), gq = likeForLike(lflItems(), ...WQ)
  const mg = []
  for (let m = 0; m < 12; m++) { const to = nDays - m * 30, g = likeForLike(lflItems(), to - 30, to, to - 60, to - 30); if (g.g != null) mg.push(g.g) }
  const unitsBy = (from, to) => { const t = { all: 0 }; for (const row of sales) { const i = dayIdx(row.d); if (i < from || i >= to) continue; let u = 0; for (const c of DEMAND_CH) u += +row['u_' + c] || 0; if (!u) continue; t.all += u; const cat = item.get(resolve(row.k))?.category || 'Others'; t[cat] = (t[cat] || 0) + u } return t }
  const uN30 = unitsBy(nDays - 30, nDays), uL30 = unitsBy(nDays - 395, nDays - 365), uNQ = unitsBy(nDays - 90, nDays), uLQ = unitsBy(nDays - 455, nDays - 365)
  const sumShare = (() => { let n = 0, d = 0; for (const s of out) { if (s.notForSale || !(s.rates.normal > 0)) continue; n += s.inStockDays90; d += 90 } return d ? n / d : null })()
  // ---- ONE YoY method (see demandPure.mjs yoyAcc): avg daily units on in-stock days, last 12 complete months vs the same months a year earlier ----
  const yw = yoyWindows(asOf)
  const YW = { a0: dayIdx(yw.thisStart), a1: dayIdx(yw.thisEnd) + 1, b0: dayIdx(yw.lastStart), b1: dayIdx(yw.lastEnd) + 1 }
  const itemsOf = s => { const dt = dayTypesCache(s._k); return { daily: skus.get(s._k).daily, elig: dt.elig, stocked: Uint8Array.from(dt.zero, (z, i) => (i >= dt.startIdx && !z ? 1 : 0)) } }
  const prodItems = new Map(), prodAcc = new Map(), pIns = new Map(), stkIns = new Map()
  for (const s of out) { const a = prodItems.get(s.product) || prodItems.set(s.product, []).get(s.product); a.push(itemsOf(s)) }
  for (const [p, items] of prodItems) { prodAcc.set(p, yoyAcc(items, nDays, YW)); pIns.set(p, productInStock(items, nDays)); stkIns.set(p, productInStock(items.map(x => ({ elig: x.stocked })), nDays)) }
  const yoyRound = Y => Y && ({ lfl: r4(Y.lfl), total: r4(Y.total), mixChanged: Y.mixChanged, newUnitShare: r4(Y.newUnitShare), rateThis: r4(Y.rateThis), rateLast: r4(Y.rateLast), unitsThis: Math.round(Y.unitsThis), unitsLast: Math.round(Y.unitsLast), daysThis: Y.daysThis, daysLast: Y.daysLast, skusBoth: Y.skusBoth, skusAll: Y.skusAll })
  const yoy = { byCategory: {}, byProduct: {}, all: null, windows: yw }
  const catOfProd = new Map(out.map(s => [s.product, s.category]))
  const catAccs = new Map()
  for (const [p, a] of prodAcc) { yoy.byProduct[p] = yoyRound(yoyFinish(a)); const c = catOfProd.get(p); (catAccs.get(c) || catAccs.set(c, []).get(c)).push(a) }
  for (const [c, l] of catAccs) yoy.byCategory[c] = yoyRound(yoyFinish(yoyMerge(l)))
  yoy.all = yoyRound(yoyFinish(yoyMerge([...prodAcc.values()])))
  for (const s of out) { const Y = yoyFinish(yoyAcc([itemsOf(s)], nDays, YW)); s.yoy12 = Y ? r4(Y.total) : null }
  for (const c of Object.keys(seasonalityYoY)) delete seasonalityYoY[c]
  for (const cat of Object.keys(yoy.byCategory)) if (yoy.byCategory[cat]) seasonalityYoY[cat] = r2(1 + yoy.byCategory[cat].total)
  // per-product seasonality + 12-month trend (needs >= 18 months with >= 7 in-stock days; below that the UI uses the category pattern)
  const seasonalityByProduct = {}, trend12ByProduct = {}, productHistory = {}
  {
    const asOfYm = asOf.slice(0, 7)
    for (const [p, items] of prodItems) {
      const cat = catOfProd.get(p); if (cat === 'Others') continue
      const ps = pIns.get(p), skuRecs = out.filter(s => s.product === p).map(s => skus.get(s._k))
      const pu = new Float32Array(nDays); for (const r of skuRecs) for (let i = 0; i < nDays; i++) pu[i] += r.daily[i]
      const mUnits = new Map(); let fs = null
      for (const r of skuRecs) { if (r.firstSale && (!fs || r.firstSale < fs)) fs = r.firstSale; for (const [ym, u] of r.monthly) mUnits.set(ym, (mUnits.get(ym) || 0) + u) }
      if (!fs) continue
      const rows = []
      for (const [ym, u] of mUnits) {
        if (ym >= asOfYm) continue
        const y = +ym.slice(0, 4), mo = +ym.slice(5, 7), dim = new Date(Date.UTC(y, mo, 0)).getUTCDate(), mStart = T(ym + '-01')
        let active = 0
        for (let dd = 0; dd < dim; dd++) { const t = mStart + dd * DAY; if (t < T(fs)) continue; const i = Math.round((t - d0) / DAY); if (i < 0 || ps[i] || pu[i] > 0) active++ }
        rows.push({ ym, u, d: active })
      }
      const ps_ = productSeasonality(rows)
      productHistory[p] = { monthsInStock: ps_.months }
      if (ps_.idx) { seasonalityByProduct[p] = ps_.idx; trend12ByProduct[p] = yoy.byProduct[p] ? yoy.byProduct[p].total : null }
    }
  }  const byCategory = {}
  for (const cat of [...new Set(out.map(s => s.category))].sort()) {
    byCategory[cat] = { likeForLike30: r4(likeForLike(lflItems(cat), ...W30).g), total30: r4(totalGrowth(uN30[cat] || 0, uL30[cat] || 0)), likeForLikeQ: r4(likeForLike(lflItems(cat), ...WQ).g), totalQ: r4(totalGrowth(uNQ[cat] || 0, uLQ[cat] || 0)), yoyLfl: yoy.byCategory[cat] ? yoy.byCategory[cat].lfl : null, yoyTotal: yoy.byCategory[cat] ? yoy.byCategory[cat].total : null, yoyMixChanged: yoy.byCategory[cat] ? yoy.byCategory[cat].mixChanged : null }
  }
  const growth = {
    last30VsLY: r4(g30.g), lastQuarterVsLY: r4(gq.g), likeForLikeSkus: g30.n, unitsLast30VsLY: r4(totalGrowth(uN30.all, uL30.all)), avgMonthlyGrowth12m: r4(mg.length ? mean(mg) : null), inStockDaysShare90: r4(sumShare),
    likeForLike: { last30: r4(g30.g), lastQuarter: r4(gq.g), skus: g30.n },
    total: { last30: r4(totalGrowth(uN30.all, uL30.all)), lastQuarter: r4(totalGrowth(uNQ.all, uLQ.all)) },
    yoy: yoy.all && { lfl: yoy.all.lfl, total: yoy.all.total, mixChanged: yoy.all.mixChanged },
    byCategory,
  }

  // ---- slugs, history, summary ----
  const used = new Set(), slugs = new Map()
  for (const key of [...prodList.keys()].sort()) { let s = slugOf(key), n = 2; const b = s; while (used.has(s)) s = `${b}-${n++}`; used.add(s); slugs.set(key, s) }
  const products = [...prodList.values()].map(p => ({ ...p, slug: slugs.get(p.key) }))
  const summary = {
    asOf, stockAsOf: new Date(T(stockMax) + 86399000).toISOString(), generatedAt: new Date().toISOString(),
    firstSalesDate: '2022-02-12', firstStockDate: '2024-05-03',
    sourceDefaults: { Import: { lt: R.defaultLeadTime.Import, review: R.reviewDays.Import, floorDays: R.floorDays.Import }, Domestic: { lt: R.defaultLeadTime.Domestic, review: R.reviewDays.Domestic, floorDays: R.floorDays.Domestic }, 'In-house': { lt: R.defaultLeadTime['In-house'], review: R.reviewDays['In-house'], floorDays: R.floorDays['In-house'] }, proposed: true },
    seasonality, seasonalityYoY, seasonalityByProduct, trend12ByProduct, productHistory, yoy, growth, pushBySubCategory, warnings: [], products,
    skus: out.map(s => { const o = { ...s }; for (const k of Object.keys(o)) if (k.startsWith('_')) delete o[k]; o.skuIdx = undefined; delete o.skuIdx; return o }),
  }
  const noCostList = out.filter(s => s.unitCost == null)
  const suspectList = out.filter(s => s.openPoSuspect)
  const noSize = out.filter(s => !s.sizeKnown).length
  summary.noCostSkus = noCostList.length; summary.suspectPoSkus = suspectList.length; summary.unknownSizeSkus = noSize
  const noLt = out.filter(s => s.ltFrom === 'default').length, noSrc = out.filter(s => !s.source).length, noCost = out.filter(s => s.unitCost == null).length
  const attrN = { master: 0, shopify: 0, sku: 0 }; out.forEach(s => { if (s.size || s.colour) attrN[s.attrFrom]++ })
  summary.warnings = [
    ...warnings,
    `Lead_Time blank for ${noLt} SKUs: source default used`,
    `Product_Source blank for ${noSrc} SKUs: treated as Domestic defaults, source shown as unknown`,
    `Unit cost missing for ${noCost} SKUs: CM1/CM2 not shown for them. Sources: ${['rate-card', 'dim_product', 'po-price+band', 'master+band'].map(c => `${c} ${out.filter(s => s.costFrom === c).length}`).join(', ')}`,
    `CM1 assumes S&D ${Math.round(SND_PCT * 100)}% of ex-GST net price and GST ${Math.round((GST - 1) * 100)}%; CM2 deducts the product's single-product ad spend per unit (90d): estimates`,
    `PO quantity looks wrong on ${suspectList.length} SKUs (qty >= ${PO_RULE.placeholderMinQty} and a round placeholder, or more than max(${PO_RULE.absFloor}, ${PO_RULE.salesMult} x 12-month sales)): those lines are left out of open PO / available`,
    `${noCostList.length} SKUs have no unit cost (shown as "no cost"); cost on the others is an ESTIMATE unless costFrom is dim_product (rate card is the stale July sheet)`,
    `Size unknown for ${noSize} SKUs (shown as "size ?")`,
    `Size / colour: master ${attrN.master}, Shopify options ${attrN.shopify}, parsed from SKU ${attrN.sku}`,
    'Open PO (valid lines only; suspect placeholder lines excluded, see openPoRaw) = pending qty of APPROVED/CREATED/AMENDED Unicommerce POs created in the last 180 days (openPoEta = earliest PO delivery date, optional extra field); backlog = units sold on zero-stock days in the last 30 days (inferred)',
    'Pre-3-May-2024 days have no stock history: assumed in stock for seasonality only',
  ]
  if (opt('--lists')) {   // lists for DATA_CHECK.md (not committed)
    writeFileSync(opt('--lists'), JSON.stringify({
      suspectPo: suspectList.map(s => ({ sku: s.sku, product: s.name, category: s.category, openPoRaw: s.openPoRaw, suspectQty: s.openPoSuspectQty, validQty: s.openPo, units12m: s._units12m, lines: s._poSuspect.map(x => ({ ...x }))})),
      noCost: noCostList.map(s => ({ sku: s.sku, product: s.name, category: s.category, rev12m: s.rev12m })),
      unknownSize: out.filter(s => !s.sizeKnown).map(s => ({ sku: s.sku, product: s.name, category: s.category, attrFrom: s.attrFrom })),
      attrCounts: out.reduce((m, s) => { m[s.attrFrom] = (m[s.attrFrom] || 0) + 1; return m }, {}),
    }, null, 1))
  }
  // ---- write ----
  rmSync(join(OUT, 'history'), { recursive: true, force: true })
  mkdirSync(join(OUT, 'history'), { recursive: true })
  const gz = o => gzipSync(Buffer.from(JSON.stringify(o)), { level: 9 })
  const sBuf = gz(summary)
  writeFileSync(join(OUT, 'summary.json.gz'), sBuf)
  let hist = 0, histMax = 0
  const byProd = new Map(); out.forEach(s => { (byProd.get(s.product) || byProd.set(s.product, []).get(s.product)).push(s) })
  for (const [key, list] of byProd) {
    const wk = new Map()
    for (const s of list) for (const w of s._weeks) {
      const x = wk.get(w.w) || { w: w.w, units: 0, oosDays: 0, inStockDays: 0, soldWhileOos: 0, _rv: 0, _q: 0, _n: 0 }
      x.units += w.units; x.soldWhileOos += w.sw
      x.oosDays = Math.max(x.oosDays, w.oos); x.inStockDays = Math.max(x.inStockDays, w.ins)   // days with any live SKU stocked ~ max across variants
      if (w.price != null) { x._rv += w.price * w.units; x._q += w.units }
      wk.set(w.w, x)
    }
    // inStockDays = days when ANY SKU of the product was stocked; eligDays = days it could be bought (stocked or sold, any SKU: the day count of summary.yoy)
    const psd = pIns.get(key), psi = stkIns.get(key)
    const weeks = [...wk.values()].sort((a, b) => (a.w < b.w ? -1 : 1)).map(x => { const i0 = Math.round((T(x.w) - d0) / DAY); let ins = 0, el = 0; for (let j = 0; j < 7; j++) { const i = i0 + j; if (i < 0 || i >= nDays) continue; if (psd[i]) el++; if (psi[i]) ins++ } return { w: x.w, units: Math.round(x.units), oosDays: x.oosDays, inStockDays: ins, eligDays: el, soldWhileOos: Math.round(x.soldWhileOos), price: x._q ? Math.round(x._rv / x._q) : null } })
    const ch = {}, whs = {}; let lg = null
    for (const s of list) { for (const [c, v] of Object.entries(s.channels90)) ch[c] = (ch[c] || 0) + v; for (const [c, v] of Object.entries(s.stockByWh)) whs[c] = (whs[c] || 0) + v; if (s.lastGrn && (!lg || s.lastGrn > lg.date)) lg = { date: s.lastGrn, qty: s.lastGrnQty } }
    const h = { key, weeks, channels90: ch, warehouses: whs, lastGrn: lg, adPushes: (pushByProduct.get(key) || []).slice(0, 6) }
    const b = gz(h); hist += b.length; histMax = Math.max(histMax, b.length)
    writeFileSync(join(OUT, 'history', slugs.get(key) + '.json.gz'), b)
  }
  const stats = { skus: out.length, products: byProd.size, summaryGzBytes: sBuf.length, summaryRawBytes: JSON.stringify(summary).length, historyFiles: byProd.size, historyGzBytes: hist, historyMaxGzBytes: histMax, bqGB: +(bytesTotal / 1e9).toFixed(3), seconds: Math.round((Date.now() - t0) / 1000), asOf }
  log(JSON.stringify(stats))
  if (hist > 25e6) throw new Error('history dir exceeds 25 MB')
  if (sBuf.length > R.payloadMaxBytesGzip) throw new Error('summary exceeds payloadMaxBytesGzip')
  writeFileSync(join(OUT, 'build-stats.json'), JSON.stringify(stats))
}
main().catch(e => { console.error('[demand] FAILED', e); process.exit(1) })
