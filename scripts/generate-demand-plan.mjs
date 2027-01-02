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
import { DEMAND_RULES as R, isNonPushable, TRENDS_EXCLUDE_CATEGORIES } from '../src/config/metricTargets.js'
import { saleDaySet } from '../src/config/demandSaleWindows.js'
import { COGS_BANDS } from '../src/config/cogsBands.js'
import { INCOMING_SQL } from '../api/_inward_core.js'
import { investigateRule, INVESTIGATE_RULE, INVESTIGATE_TEXT } from '../src/demand/investigate.js'
import { normalizeSource } from '../src/productSource.js'
import { fixText } from '../src/demand/format.js'   // r30: item-master names that arrive double-encoded are repaired here too (same fixText as the screens)
import { resolveCartonLine, isSuspectPoQty, unknownRule, FLAG_RULE, sanityFlags, KNOWN_DAYS_MIN, knownInStockDays, stockMode, DAY, mean, std, pct, trimmed, saleMask, dayTypes as dayTypesPure, stockStatus, knownCalendar, stockDayCounts, rateDayIdx, winStats as winStatsPure, splitPoLines, pushUplift, windowUplift, resolvePush, costEstimate, resolveAttrs, PO_RULE, yoyWindows, productInStock, demandAcc, demandMerge, demandFinish, seasonalityIndex, PRODUCT_SEAS, classifySlowDead, incomingPoLines, saleDayRef, effectiveStock, bestSalesWindows, splitProductRate, TINY_STOCK } from './demandPure.mjs'

import { pickFrozenSeason, frozenBlock, buildFrozenSeason, applyFrozenBlock, SEASON_FROZEN_FILE } from './demandPure.mjs'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = n => args.includes(n)
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const DRY = flag('--dry'), SAMPLE = opt('--sample') ? +opt('--sample') : null
const OUT = opt('--out') || join(ROOT, 'api', 'data', 'demand')
const PER_QUERY_CAP = 3e9, RUN_CAP = 8e9
const PROJECT = 'frido-429506', LOCATION = 'asia-south1'
const DEMAND_CH = ['D2C', 'Amazon', 'Flipkart', 'QC', 'Mkt', 'EBO']    // counted as demand (EBO = own retail stores, added 31 Dec 2026; B2B / offline and International stay separate)
const ALL_CH = [...DEMAND_CH, 'B2B', 'Intl']
const CAL_START = '2024-05-01'                                        // first day of the per-day arrays (sales history is read from 2022, monthly totals from there)
// First day of reliable stock history = first day of production.inventory_daily_page (the table behind Inventory Health > Historical inventory; the page backfill starts
// 20 Oct 2026 although V5 itself began 16 Oct). Verified from the data at run time (warning if the table's first day differs). Before it, and on any day the page has
// no rows for (gap days, e.g. 29-30 Nov 2026), stock status is UNKNOWN - never "out of stock".
const STOCK_HISTORY_START = '2026-10-20'
const SND_PCT = 0.189, GST = 1.18                                     // assumed (flagged): D2C S&D share of net (Oct-26 P&L), ASP inc-GST -> ex-GST
// slow / dead thresholds live in demandPure.mjs (SD_RULE, classifySlowDead): slow cover > 45 d, sub-category floor 50 units, dead = no sale in 90 days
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

// r10: the stock date is the latest day of production.inventory_daily_page (same source as the stock history), no longer the UC snapshot table.
const SQL_ASOF = `SELECT CAST(MAX(OrderDate) AS STRING) sales_max, (SELECT CAST(MAX(inventory_date) AS STRING) FROM \`${PROJECT}.production.inventory_daily_page\` WHERE inventory_date >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY)) stock_max FROM \`${PROJECT}.production.fact_all_platform_sales_report\` WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY)`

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
// r9 stock history = Inventory Health > Historical inventory (api/_inventoryHistory.js): production.inventory_daily_page, one row per day x facility x master SKU
// (+ a zero row with facility NULL per item-master SKU without stock). A SKU is in stock on a day when SUM(rtd + raw + raw_blocked) over the rows with a facility
// (Regular + Live facilities, pack size already applied by rollupInventory when the page was built) is > 0 (Health's SKU query keeps st != 0; negatives are treated as no stock).
// Returns one row per master SKU: the day offsets (from STOCK_HISTORY_START) with stock. Small: only the stock columns of ~70 daily partitions.
const PAGE_TABLE = `\`${PROJECT}.production.inventory_daily_page\``
// r13: for DEMAND the day counts as in stock only with SELLABLE stock = rtd + raw (raw_blocked, the only blocked bucket of the page, is excluded); a day with only blocked stock = out of stock.
// Inventory Health keeps rtd + raw + raw_blocked (api/_inventoryHistory.js, unchanged). New cache names (stock_page_r13 / stock_qty_r13 / stock_now_r13).
const SQL_STOCK_PAGE = asof => `SELECT master_sku k, STRING_AGG(CAST(DATE_DIFF(d, DATE '${STOCK_HISTORY_START}', DAY) AS STRING), ',' ORDER BY d) days
FROM (SELECT inventory_date d, master_sku, SUM(IFNULL(rtd, 0) + IFNULL(raw, 0)) st FROM ${PAGE_TABLE}
  WHERE inventory_date BETWEEN DATE '${STOCK_HISTORY_START}' AND DATE '${asof}' AND facility IS NOT NULL GROUP BY d, master_sku HAVING st > 0)
GROUP BY k`
// r12: the same page and rule, but with the stock UNITS per day ("dayOffset:units,..." for days with stock > 0): a day whose stock is smaller than one typical sale day
// of the SKU (and without a sale) is treated as likely out of stock for the RATES only (demandPure.effectiveStock). Same ~37 MB scan as stock_page.
// r13: sellable units; column b = day offsets with ONLY blocked stock (sellable <= 0, raw_blocked > 0) = known out of stock ("blocked-only days").
const SQL_STOCK_QTY = asof => `SELECT master_sku k, STRING_AGG(IF(st > 0, CONCAT(CAST(DATE_DIFF(d, DATE '${STOCK_HISTORY_START}', DAY) AS STRING), ':', CAST(CAST(ROUND(st) AS INT64) AS STRING)), NULL), ',' ORDER BY d) q,
  STRING_AGG(IF(st <= 0 AND bl > 0, CAST(DATE_DIFF(d, DATE '${STOCK_HISTORY_START}', DAY) AS STRING), NULL), ',' ORDER BY d) b
FROM (SELECT inventory_date d, master_sku, SUM(IFNULL(rtd, 0) + IFNULL(raw, 0)) st, SUM(IFNULL(raw_blocked, 0)) bl FROM ${PAGE_TABLE}
  WHERE inventory_date BETWEEN DATE '${STOCK_HISTORY_START}' AND DATE '${asof}' AND facility IS NOT NULL GROUP BY d, master_sku HAVING st > 0 OR bl > 0)
GROUP BY k`
// calendar of days that have page data (a day without rows = unknown). Starts a few days before STOCK_HISTORY_START to confirm the table's first day.
const SQL_STOCK_DAYS = asof => `SELECT CAST(inventory_date AS STRING) d, COUNT(*) n, COUNT(DISTINCT facility) facs FROM ${PAGE_TABLE}
WHERE inventory_date BETWEEN DATE_SUB(DATE '${STOCK_HISTORY_START}', INTERVAL 10 DAY) AND DATE '${asof}' GROUP BY d ORDER BY d`
// r10: stock now = the same page and the same rule as the stock history: the page's latest day, per master SKU and facility, rtd + raw + raw_blocked
// (rows with a facility; pack size already applied when the page was built). Putaway is NOT in the page, so it still comes from historical_inventory_till_date_UC
// for the same day (putaway only, never stock; 0 when that day is missing there). open_po is not used (open POs come from the POs query).
const SQL_NOW = day => `SELECT master_sku k, ANY_VALUE(sku) code, facility Facility, SUM(IFNULL(rtd, 0) + IFNULL(raw, 0)) units, SUM(IFNULL(raw_blocked, 0)) blocked
FROM ${PAGE_TABLE} WHERE inventory_date = DATE '${day}' AND facility IS NOT NULL GROUP BY k, Facility`
const SQL_PUTAWAY = day => `${FN}
WITH ${SKU_MAP}, ${LIVE}, ${INV_ROWS(`'${day}'`, `'${day}'`)}
SELECT COALESCE(m.master, norm_sku(final_sku(code))) k, SUM(putaway) putaway
FROM inv_rows LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(code)) GROUP BY 1 HAVING putaway != 0`
// Last GRN per SKU = the SAME table and filters as Inventory > Inward (api/_inward_core.js GRN_FILTERED_CTES + LAST_SKU_SQL):
//   production.unicommerce_grn_refined, GRN date = GRNDate (first 10 chars), from 2025-04-01, no PKG codes, no myfrido-Vadgaon_Traceability, no invoice marked WRONG,
//   Internal-vendor (intra-company transfer) receipts dropped, quantity x the "RAW PO<n>" pack size. A GRN is many partial lines, so r9 SUMS every line of the SKU on the
//   latest GRN date (before, one line - the largest - was shown, e.g. "9 May - 10 units"). Same key mapping (master SKU) as the rest of the generator.
// r11: the last GRN shown is the last VENDOR GRN: besides vendor_type Internal, a vendor whose name equals an own facility (Vadgaon_Mobility, Frido_Sudhawadi, ... = every Facility /
// Facility2 in api/data/facility_master.json) is an internal transfer, not a purchase. The Inward page keeps its own rule (Internal vendor type only); the difference is deliberate.
const FAC_NAMES = (() => { const set = new Set(); try { for (const f of JSON.parse(readFileSync(join(ROOT, 'api', 'data', 'facility_master.json'), 'utf8'))) for (const n of [f.Facility, f.Facility2]) if (n) set.add(String(n).trim().toUpperCase()) } catch { /* facility list optional */ } return [...set] })()
const facSqlList = FAC_NAMES.map(n => `'${n.replace(/'/g, "\\'")}'`).join(', ') || "''"
const SQL_GRN = `${FN}
WITH ${SKU_MAP},
vm AS (SELECT vendor_name, ANY_VALUE(vendor_type) vendor_type FROM \`${PROJECT}.production.vendor_mapping\` GROUP BY 1),
g AS (SELECT COALESCE(m.master, norm_sku(final_sku(u.ItemSkuCode))) k, SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(u.GRNDate, 1, 10)) grn_date,
    SAFE_CAST(u.QuantityReceived AS FLOAT64) * COALESCE(SAFE_CAST(REGEXP_EXTRACT(u.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') AS INT64), 1) qty
  FROM \`${PROJECT}.production.unicommerce_grn_refined\` u LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(u.ItemSkuCode)) LEFT JOIN vm ON vm.vendor_name = u.VendorName
  WHERE u.ItemSkuCode IS NOT NULL AND NOT REGEXP_CONTAINS(UPPER(u.ItemSkuCode), r'PKG') AND u.Facility != 'myfrido-Vadgaon_Traceability'
    AND NOT REGEXP_CONTAINS(UPPER(IFNULL(CAST(u.GRNInvoiceNo AS STRING), '')), r'WRONG') AND COALESCE(vm.vendor_type, 'Unmapped') != 'Internal' AND UPPER(TRIM(IFNULL(u.VendorName, ''))) NOT IN (${facSqlList})),
d AS (SELECT k, grn_date, SUM(IFNULL(qty, 0)) qty FROM g WHERE grn_date >= DATE '2025-04-01' GROUP BY k, grn_date)
SELECT k, CAST(grn_date AS STRING) grn_date, CAST(qty AS FLOAT64) qty FROM d QUALIFY ROW_NUMBER() OVER (PARTITION BY k ORDER BY grn_date DESC) = 1`
const SQL_PO = `${FN}
WITH ${SKU_MAP}, p AS (SELECT COALESCE(m.master, norm_sku(final_sku(ItemSkuCode))) k, VendorName vendor, UnitPrice, SAFE_CAST(Created AS TIMESTAMP) cr,
    PurchaseOrderStatus st, PendingQuantity pend, SAFE_CAST(NULLIF(DeliveryDate, '') AS DATE) eta
  FROM \`${PROJECT}.production.Unicommerce_Purchase_Orders\` u LEFT JOIN sku_map m ON m.k = norm_sku(final_sku(ItemSkuCode))
  WHERE ItemSkuCode IS NOT NULL AND UnitPrice > 1),
lastv AS (SELECT k, vendor, UnitPrice FROM p WHERE st IN ('APPROVED','COMPLETE','CREATED','AMENDED') AND NOT REGEXP_CONTAINS(UPPER(IFNULL(vendor,'')), r'INTERNAL|^FRIDO_') QUALIFY ROW_NUMBER() OVER (PARTITION BY k ORDER BY cr DESC) = 1),
openpo AS (SELECT k, SUM(pend) open_qty, CAST(MIN(eta) AS STRING) eta FROM p WHERE st IN ('APPROVED','CREATED','AMENDED') AND pend > 0 AND cr >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 180 DAY) GROUP BY k)
SELECT COALESCE(lastv.k, openpo.k) k, lastv.vendor, lastv.UnitPrice unit_price, openpo.open_qty, openpo.eta FROM lastv FULL JOIN openpo ON lastv.k = openpo.k`
// pending PO lines: r9 = the Inventory > POs query itself (api/_inward_core.js INCOMING_SQL): one row per base PO + SKU, APPROVED copy with pending > 0,
// received = GRN units. incomingPoLines (demandPure.mjs) turns the rows into lines (pending = ordered - received); splitPoLines then filters placeholder quantities.
// r11: own variant of that query (api/_inward_core.js stays unchanged): live = APPROVED or AMENDED copy with pending > 0 (counted); a line whose only open copies are CREATED is a
// draft (reported as draftPo, not counted). One row per base PO + SKU, so a PO with an AMENDED and an APPROVED copy is one line. st = status of the latest live copy (AMENDED first on a same-day tie).
const sqlSwap = (sql, a, b) => { if (sql.split(a).length !== 2) throw new Error('INCOMING_SQL changed: cannot patch ' + a.slice(0, 40)); return sql.replace(a, () => b) }
const SQL_POLINES = [
  ["WHERE p.PurchaseOrderStatus IN ('APPROVED', 'COMPLETE')", "WHERE p.PurchaseOrderStatus IN ('APPROVED', 'AMENDED', 'CREATED', 'COMPLETE')"],
  ["(po.st = 'APPROVED' AND po.pending_qty > 0) AS is_open", "(po.st IN ('APPROVED', 'AMENDED') AND po.pending_qty > 0) AS is_open, (po.st = 'CREATED' AND po.pending_qty > 0) AS is_draft"],
  ["COUNTIF(is_open) AS open_copies", "COUNTIF(is_open) AS open_copies, COUNTIF(is_draft) AS draft_copies, MAX(IF(is_draft, eta, NULL)) AS eta_draft,\n    ARRAY_AGG(IF(is_open, st, NULL) IGNORE NULLS ORDER BY created DESC, st ASC LIMIT 1)[SAFE_OFFSET(0)] AS live_st"],
  ["HAVING open_copies > 0", "HAVING open_copies > 0 OR draft_copies > 0"],
  ["l.copies AS cp, l.open_copies AS oc", "l.copies AS cp, l.open_copies AS oc, l.live_st AS st, CAST(l.eta_draft AS STRING) AS eta_d"],
  // r19: cartons ordered and the pack size (from the PO item code _PO<n>) as separate columns, for the carton-line rule
  ["MAX(IF(is_carton AND NOT is_suffix_copy, order_qty * pack, NULL)) AS ordered_cartons,", "MAX(IF(is_carton AND NOT is_suffix_copy, order_qty * pack, NULL)) AS ordered_cartons,\n    MAX(IF(is_carton AND NOT is_suffix_copy, order_qty, NULL)) AS cartons_n, MAX(IF(is_carton AND NOT is_suffix_copy, pack, NULL)) AS pack_n,"],
  // r21: the part of received that came in on GRN lines WITHOUT the _PO<n> pack suffix (plain units: cartons for a carton line, see receivedPieces in demandPure.mjs)
  ["        * COALESCE(SAFE_CAST(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') AS INT64), 1)) AS received,", "        * COALESCE(SAFE_CAST(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') AS INT64), 1)) AS received,\n    SUM(IF(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') IS NULL, SAFE_CAST(g.QuantityReceived AS FLOAT64), 0)) AS received_plain,"],
  ["IFNULL(g.received, 0) AS r,", "IFNULL(g.received, 0) AS r, IFNULL(g.received_plain, 0) AS rp,"],
  ["l.ordered_plain AS op, l.ordered_cartons AS oc_pcs,", "l.ordered_plain AS op, l.ordered_cartons AS oc_pcs, l.cartons_n AS cn, l.pack_n AS pk,"],
].reduce((q, [a, b]) => sqlSwap(q, a, b), INCOMING_SQL)
// r20: the largest quantity ever received against ONE PO for a SKU (GRN history since GRN_FLOOR): the "largest single past PO" ceiling for accepting a carton conversion
const SQL_POHIST = INCOMING_SQL.slice(0, INCOMING_SQL.indexOf('line AS (')) + `
po_unit AS (
  SELECT base_po, sku, MAX(IF(is_carton AND NOT is_suffix_copy, order_qty, NULL)) AS cartons_n, MAX(IF(is_carton AND NOT is_suffix_copy, pack, NULL)) AS pack_n
  FROM pr WHERE sku IS NOT NULL GROUP BY 1, 2
),
hist0 AS (
  SELECT REGEXP_REPLACE(REGEXP_REPLACE(TRIM(g.POCode), r'^\\.+|\\.+$', ''), r'([-_]RTD)?(-[0-9]{1,2})?$', '') AS base_po, m.product_code AS sku,
    SUM(IF(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') IS NULL, 0, SAFE_CAST(g.QuantityReceived AS FLOAT64) * SAFE_CAST(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') AS INT64))) AS recv_suffixed,
    SUM(IF(REGEXP_EXTRACT(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?([0-9]+)$') IS NULL, SAFE_CAST(g.QuantityReceived AS FLOAT64), 0)) AS recv_plain
  FROM ${'`frido-429506.production.unicommerce_grn_refined`'} g
  JOIN skumap s ON s.productid = TRIM(REGEXP_REPLACE(REGEXP_REPLACE(g.ItemSkuCode, r'[-_]RAW[-_]?PO[-_]?[0-9]+$', ''), r'[-_]RAW$', ''))
  JOIN master m ON m.product_code = s.masterskucode
  WHERE SAFE.PARSE_DATE('%Y-%m-%d', SUBSTR(g.GRNDate, 1, 10)) >= DATE '2025-04-01'
    AND NOT REGEXP_CONTAINS(UPPER(IFNULL(CAST(g.GRNInvoiceNo AS STRING), '')), r'WRONG')
    AND g.POCode IS NOT NULL
  GROUP BY 1, 2
),
-- r21: plain GRN units on a carton PO line are cartons when they do not exceed the cartons ordered (+10%): convert them to pieces on the line's own pack, so the past-PO ceiling is in pieces like the pending quantity (same rule as receivedPieces in demandPure.mjs)
hist AS (
  SELECT h.base_po, h.sku, h.recv_suffixed + h.recv_plain * IF(u.pack_n > 1 AND h.recv_plain > 0 AND h.recv_plain <= 1.1 * u.cartons_n, u.pack_n, 1) AS received
  FROM hist0 h LEFT JOIN po_unit u USING (base_po, sku)
)
SELECT UPPER(REGEXP_REPLACE(sku, r'[\\s_]+', '')) AS k, MAX(received) AS max_po, COUNT(*) AS n_po FROM hist WHERE received > 0 GROUP BY 1`
const SQL_DIM = `SELECT norm_sku_ AS k, cogs, size, colour FROM (SELECT REGEXP_REPLACE(UPPER(TRIM(sku_code)), r'[\\s_]+', '') norm_sku_, SAFE_CAST(cogs AS FLOAT64) cogs, NULLIF(TRIM(sku_size),'') size, NULLIF(TRIM(sku_color),'') colour FROM \`${PROJECT}.production.dim_product\`)`
const SQL_ADS = asof => `SELECT LOWER(TRIM(product_name)) pn, CAST(report_date AS STRING) d, SUM(spend) spend FROM \`${PROJECT}.production.fact_all_platform_ads_report\`
  WHERE report_date >= DATE_SUB('${asof}', INTERVAL 800 DAY) AND report_date <= '${asof}' AND spend > 0 AND product_name IS NOT NULL AND product_name NOT LIKE '%,%' AND LOWER(TRIM(product_name)) != 'all' GROUP BY 1, 2`
// Units + gross revenue per Category / SubCategory / SKU for the two YoY windows: the SAME base query as the Sales tab (api/bq.js: buildQuery with intlRupees),
// so the numbers equal the Sales page for those dates (all channels, all statuses). per: T = this year window, L = the year before.
const SQL_SALESPAGE = (buildQuery, w) => `WITH q AS (${buildQuery(w.lastStart, w.thisEnd, { intlRupees: true })})
SELECT COALESCE(Category, 'Others') cat, COALESCE(SubCategory, 'Others') sub, UPPER(TRIM(MasterSKU)) sku, IF(OrderDate >= '${w.thisStart}', 'T', 'L') per, SUM(ItemQty) units, SUM(SellingPrice_Inc_GST) rev
FROM q GROUP BY 1, 2, 3, 4`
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
  const [ao] = await runQuery('asof_r10', SQL_ASOF)
  const today = new Date().toISOString().slice(0, 10)
  if (DRY) {
    // estimates only: use today as the end date for the remaining dry runs
    const asof = iso(Date.now() - DAY)
    await runQuery('items', SQL_ITEMS); await runQuery('map', SQL_MAP); await runQuery('sales', SQL_SALES(asof)); await runQuery('stock_page_r13', SQL_STOCK_PAGE(asof)); await runQuery('stock_days', SQL_STOCK_DAYS(asof)); await runQuery('stock_qty_r13', SQL_STOCK_QTY(asof))
    await runQuery('stock_now_r13', SQL_NOW(asof)); await runQuery('putaway_r10', SQL_PUTAWAY(asof)); await runQuery('grn_r11', SQL_GRN); await runQuery('po', SQL_PO); await runQuery('po_lines_r11', SQL_POLINES); await runQuery('po_hist_r20', SQL_POHIST); await runQuery('dim', SQL_DIM); await runQuery('ads', SQL_ADS(asof)); await runQuery('shopify', SQL_SHOPIFY)
    { const { buildQuery } = await import('../api/_bq.js'); await runQuery('salespage', SQL_SALESPAGE(buildQuery, yoyWindows(asof))) }
    log(`DRY total ${(bytesTotal / 1e9).toFixed(3)} GB (cap 8 GB)`); return
  }
  // last COMPLETE day (today's feed is partial), never beyond the latest stock snapshot
  const salesMax = ao.sales_max, stockMax = ao.stock_max
  const asOf = iso(Math.min(T(salesMax) - DAY, T(stockMax)))
  log('asOf', asOf, 'stock snapshot', stockMax)

  const soft = (name, sql) => runQuery(name, sql).catch(e => { warnings.push(`Optional source "${name}" failed and was skipped: ${String(e.message).slice(0, 120)}`); return [] })
  const [items, mapRows, sales, stockPage, stockDays, now, putawayRows, stockQty] = await Promise.all([
    runQuery('items', SQL_ITEMS), runQuery('map', SQL_MAP), runQuery('sales', SQL_SALES(asOf)), runQuery('stock_page_r13', SQL_STOCK_PAGE(asOf)), runQuery('stock_days', SQL_STOCK_DAYS(asOf)), runQuery('stock_now_r13', SQL_NOW(stockMax)), runQuery('putaway_r10', SQL_PUTAWAY(stockMax)), runQuery('stock_qty_r13', SQL_STOCK_QTY(asOf)),
  ])
  const { buildQuery } = await import('../api/_bq.js')
  const [grn, po, poLines, poHist, dim, adsRows, shop, salesPage] = await Promise.all([soft('grn_r11', SQL_GRN), soft('po', SQL_PO), soft('po_lines_r11', SQL_POLINES), soft('po_hist_r20', SQL_POHIST), soft('dim', SQL_DIM), soft('ads', SQL_ADS(asOf)), soft('shopify', SQL_SHOPIFY), soft('salespage', SQL_SALESPAGE(buildQuery, yoyWindows(asOf)))])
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
  const incoming = incomingPoLines(poLines, normKey)
  for (const r of incoming.lines) { const k = resolve(r.k); const a = poLinesK.get(k) || poLinesK.set(k, []).get(k); a.push({ po: r.po, qty: r.qty, eta: r.eta, vendor: r.vendor, status: r.status, ordered: r.ordered, received: r.received, created: r.created }) }
  const draftK = new Map()   // r11: CREATED (draft) lines, not counted
  for (const r of incoming.draft) { const k = resolve(r.k); const a = draftK.get(k) || draftK.set(k, []).get(k); a.push({ po: r.po, status: r.status, ordered: r.ordered, received: r.received, pending: r.qty, created: r.created, eta: r.eta }) }
  if (!poLines.length) warnings.push('PO line query returned nothing: open PO falls back to the aggregated Unicommerce figure (placeholder check not applied)')

  // ---- calendar ----
  const d0 = T(CAL_START), dN = T(asOf)
  const nDays = Math.round((dN - d0) / DAY) + 1
  const dayIdx = d => Math.round((T(d) - d0) / DAY)
  const dateAt = i => iso(d0 + i * DAY)
  const saleSet = saleDaySet()
  const isSale = saleMask(saleSet, dateAt, nDays)
  const asOfMonth = +asOf.slice(5, 7)

  // ---- per-SKU daily demand (demand channels), all-time per-month for seasonality ----
  const skus = new Map()  // key -> record
  const rec = k => { let r = skus.get(k); if (!r) { r = { k, daily: new Float32Array(nDays), rev: new Float32Array(nDays), qp: new Float32Array(nDays), ch90: {}, ch365: {}, monthly: new Map(), saleDays: new Map(), firstSale: null, lastSale: null, revKeyed: 0 }; skus.set(k, r) } return r }
  const ch90From = nDays - 90
  for (const row of sales) {
    const k = resolve(row.k)
    const r = rec(k)
    const d = row.d
    const u = {}; let dem = 0
    for (const c of ALL_CH) { u[c] = +row['u_' + c] || 0; if (DEMAND_CH.includes(c)) dem += u[c] }
    const tot = dem + u.B2B + u.Intl
    if (tot > 0) { if (!r.firstSale || d < r.firstSale) r.firstSale = d; if (!r.lastSale || d > r.lastSale) r.lastSale = d }
    const i = dayIdx(d)
    const ym = d.slice(0, 7)
    r.monthly.set(ym, (r.monthly.get(ym) || 0) + dem)
    if (dem > 0) r.saleDays.set(ym, (r.saleDays.get(ym) || 0) + 1)
    if (i >= 0 && i < nDays) {
      r.daily[i] += dem; r.rev[i] += +row.rev || 0; r.qp[i] += +row.qp || 0
      if (i >= ch90From) for (const c of ALL_CH) if (u[c]) r.ch90[c] = (r.ch90[c] || 0) + u[c]
      if (i >= nDays - 365) for (const c of ALL_CH) if (u[c]) r.ch365[c] = (r.ch365[c] || 0) + u[c]
    }
  }
  // sold-from-first-sale anywhere in time (for 'New')
  // ---- stock history (Inventory Health > Historical inventory) -> tri-state stock status per day ----
  // 1 = stock > 0 on that page day, 0 = page day without stock, -1 (unknown) = before STOCK_HISTORY_START or a day the page has no rows for.
  const pageDays = stockDays.map(r => r.d).filter(d => d >= STOCK_HISTORY_START)
  const pageMin = stockDays.length ? stockDays[0].d : null
  if (pageMin !== STOCK_HISTORY_START) warnings.push(`inventory_daily_page first day is ${pageMin}, not STOCK_HISTORY_START ${STOCK_HISTORY_START}: check the constant in generate-demand-plan.mjs`)
  const pageSet = new Set(pageDays)
  const stockGapDays = []; for (let t = T(STOCK_HISTORY_START); t <= dN; t += DAY) if (!pageSet.has(iso(t))) stockGapDays.push(iso(t))
  const knownCal = knownCalendar(pageDays, STOCK_HISTORY_START, dayIdx, nDays)   // 1 = the page has data for the day
  const shIdx = dayIdx(STOCK_HISTORY_START)
  const inDays = new Map()   // k -> day indices with stock
  for (const row of stockPage) {
    const k = resolve(row.k); const a = inDays.get(k) || inDays.set(k, []).get(k)
    for (const o of String(row.days || '').split(',')) if (o !== '') a.push(shIdx + +o)
  }
  const noStockStatus = stockStatus(knownCal, null)   // shared by every SKU without a stocked day (known days = out, others unknown)
  const insC = new Map()
  const insOf = k => { let v = insC.get(k); if (!v) { const d = inDays.get(k); v = d ? stockStatus(knownCal, d) : noStockStatus; insC.set(k, v) } return v }
  // ---- stock now ----
  const stockNow = new Map()
  for (const row of now) {
    const k = resolve(row.k)
    let s = stockNow.get(k); if (!s) { s = { stock: 0, blocked: 0, putaway: 0, wh: {}, code: row.code }; stockNow.set(k, s) }
    const u = +row.units || 0, wh = whOf.get(row.Facility) || row.Facility
    s.stock += u; s.blocked += Math.max(0, +row.blocked || 0)
    if (u) s.wh[wh] = (s.wh[wh] || 0) + u
  }
  for (const row of putawayRows) {   // putaway only (not in the page), same day, UC table; never adds stock
    const k = resolve(row.k); const s = stockNow.get(k); if (s) s.putaway += +row.putaway || 0
  }
  // ---- ads (single-product campaigns only, by sub-category name) ----
  const adsBySub = new Map() // lower(sub) -> Float32Array(nDays)
  for (const r of adsRows) {
    const i = dayIdx(r.d); if (i < 0 || i >= nDays) continue
    let a = adsBySub.get(r.pn); if (!a) { a = new Float32Array(nDays); adsBySub.set(r.pn, a) }
    a[i] += +r.spend || 0
  }

  // ---- r19: carton PO lines with unclear units (see resolveCartonLine in demandPure.mjs) ----
  // item-master carton size: a master code <SKU>_PO<n> (the master has almost none: checked 31 Dec 2026, 2 codes, neither a carton of a sold SKU)
  const masterPack = new Map()
  for (const it of item.values()) { const m = /^(.+?)[-_]PO[-_]?(\d+)$/i.exec(it.sku || ''); if (m && +m[2] > 0) masterPack.set(resolve(normKey(m[1])), +m[2]) }
  // r20: the carton conversion needs the SKU's Normal rate, known only while its plan row is built. cartonFor(k, normal) resolves the unclear
  // lines of one SKU against that rate (population uses units12m/365 as a stand-in: a SKU with no sales has 0 either way).
  const maxPastK = new Map(); for (const r of poHist) { const k = resolve(r.k); maxPastK.set(k, Math.max(maxPastK.get(k) || 0, +r.max_po || 0)) }
  const cartonK = new Map()
  for (const c of incoming.unclearLines) { const k = resolve(c.k); (cartonK.get(k) || cartonK.set(k, []).get(k)).push(c) }
  const cartonCache = new Map()
  const cartonFor = (k, normal, forecast = 0) => {
    const isImport = normalizeSource(item.get(k)?.source) === 'Import'
    const key = k + '|' + Math.round((normal || 0) * 100) + '|' + Math.round((forecast || 0) * 100)
    const hit = cartonCache.get(key); if (hit) return hit
    const out = { live: [], draft: [], reports: [] }
    const u12 = Object.values(skus.get(k)?.ch365 || {}).reduce((x, y) => x + y, 0)
    for (const c of cartonK.get(k) || []) {
      const res = resolveCartonLine(c, u12, masterPack.get(k) || null, { normal, forecast, import: isImport, maxPast: maxPastK.get(k) || 0 })
      out.reports.push({ po: c.po, status: c.status, live: c.live, cartons: c.cartons, pack: res.pack, typed: c.typed, received: res.receivedPieces ?? c.received, pieces: res.pieces, rule: res.rule, reason: res.reason || null, pending: res.pending, monthsOfDemand: res.monthsOfDemand ?? null, counted: res.counted && c.live })
      if (!res.counted || !(res.pending > 0)) continue
      if (c.live) out.live.push({ po: c.po, qty: res.pending, eta: c.eta, vendor: c.vendor, status: c.status, ordered: res.pieces, received: res.receivedPieces ?? c.received, created: c.created, assumed: res.rule })
      else out.draft.push({ po: c.po, status: 'CREATED', ordered: res.pieces, received: res.receivedPieces ?? c.received, pending: res.pending, created: c.created, eta: c.eta })
    }
    cartonCache.set(key, out); return out
  }
  const normalProxy = k => Object.values(skus.get(k)?.ch365 || {}).reduce((x, y) => x + y, 0) / 365
  const poLinesAll = (k, normal, forecast = 0) => [...(poLinesK.get(k) || []), ...cartonFor(k, normal, forecast).live]
  const nAssumed = [...cartonK.keys()].filter(k => cartonFor(k, normalProxy(k), normalProxy(k)).reports.some(l => l.live && !l.counted)).length
  if (incoming.unclear) warnings.push(`Open PO: ${incoming.unclear} carton PO lines with unclear units were read by rule (item-master carton size, else plausibility vs 12-month sales, a demand ceiling of 12 months Import / 6 months other and the largest past PO); ${nAssumed} SKUs have a line left out ("PO line left out - check")`)

  // ---- population ----
  const recent365 = nDays - 365
  const pop = []
  const hasOpenPo = k => splitPoLines(poLinesAll(k, normalProxy(k), normalProxy(k)), Object.values(skus.get(k)?.ch365 || {}).reduce((x, y) => x + y, 0)).openPo > 0   // valid lines only (placeholder quantities do not keep a SKU)
  for (const [k, r] of skus) {
    const it = item.get(k); if (!it || it.is_bundle) continue
    if (/COUP|DFA/.test(k)) continue
    const sn = stockNow.get(k)
    let units365 = 0; for (let i = recent365; i < nDays; i++) units365 += r.daily[i]
    const sold90 = Object.values(r.ch90).some(v => v > 0)   // any channel (B2B / international too) in the last 90 days
    if (units365 <= 0 && !sold90 && !(sn && sn.stock > 0) && !hasOpenPo(k)) continue   // r11: an open PO keeps the SKU in the plan (sales in the last 90 days are inside the 365-day test)
    pop.push(k)
  }
  // r11: SKUs with an open PO but no sales and no stock row at all are still planned (stock 0, flagged notInStockTable)
  for (const k of new Set([...poLinesK.keys(), ...cartonK.keys()])) if (!skus.has(k) && item.has(k) && !item.get(k).is_bundle && !/COUP|DFA/.test(k) && hasOpenPo(k)) { rec(k); pop.push(k) }
  for (const [k, sn] of stockNow) if (!skus.has(k) && item.has(k) && !item.get(k).is_bundle && sn.stock > 0 && !/COUP|DFA/.test(k)) { rec(k); pop.push(k) }
  { const inPop = new Set(pop); const skipped = [...skus].filter(([k, r]) => !inPop.has(k) && Object.values(r.ch90).some(v => v > 0)); const noItem = skipped.filter(([k]) => !item.has(k)).length, bund = skipped.filter(([k]) => item.get(k)?.is_bundle).length
    if (skipped.length) warnings.push(`${skipped.length} SKU codes sold in the last 90 days are not planned (${bund} bundles / combos - components are planned instead, ${noItem} not in the item master, ${skipped.length - bund - noItem} coupon / DFA codes)`) }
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
  const modeC = new Map()   // r10: per SKU 'known' (>= KNOWN_DAYS_MIN known in-stock days since STOCK_HISTORY_START) or 'legacy' (unknown zero-sale days count as in-stock zero-demand days)
  const modeOf = k => { let m = modeC.get(k); if (!m) { m = stockMode(knownInStockDays(insOf(k), shIdx, nDays)); modeC.set(k, m) } return m }
  // r12: effective stock for the RATES (see demandPure.splitProductRate): a known stocked day with fewer units than one typical sale day and no sale = likely out of stock.
  const qtyRows = new Map(stockQty.map(r => [resolve(r.k), r.q]))
  const blkRows = new Map(stockQty.map(r => [resolve(r.k), r.b]))   // r13: day offsets with blocked-only stock
  const blkDaysC = new Map(); const blockedOnlyDays = (k) => { let v = blkDaysC.get(k); if (v == null) { v = 0; const b = blkRows.get(k); if (b) for (const o of String(b).split(',')) { const i = shIdx + +o; if (o !== '' && i >= nDays - 90 && i < nDays && knownCal[i] === 1) v++ } blkDaysC.set(k, v) } return v }
  const insRC = new Map(), tinyDaysC = new Map()
  const insR = k => {
    let v = insRC.get(k); if (v) return v
    const base = insOf(k), q = qtyRows.get(k), r = skus.get(k)
    if (!q || !r) { insRC.set(k, base); return base }
    const qty = new Float32Array(nDays)
    for (const o of String(q).split(',')) { const [a, b] = o.split(':'); const i = shIdx + +a; if (i >= 0 && i < nDays) qty[i] = +b }
    const ref = saleDayRef(r.daily, nDays - TINY_STOCK.refDays, nDays)
    v = effectiveStock(base, qty, r.daily, ref)
    let t = 0; for (let i = nDays - 90; i < nDays; i++) if (base[i] === 1 && v[i] === 0) t++
    tinyDaysC.set(k, t); insRC.set(k, v); return v
  }
  const rateModeC = new Map(); const rateModeOf = k => { let m = rateModeC.get(k); if (!m) { m = stockMode(knownInStockDays(insR(k), shIdx, nDays)); rateModeC.set(k, m) } return m }
  const rtC = new Map(); const rateTypes = k => { let v = rtC.get(k); if (!v) { const r = skus.get(k); v = dayTypesPure(r.daily, insR(k), r.firstSale ? dayIdx(r.firstSale) : null, nDays, { unknown: unknownRule(rateModeOf(k)) }); rtC.set(k, v) } return v }
  const dtC = new Map(); const dayTypesCache = k => { let v = dtC.get(k); if (!v) { const r = skus.get(k); v = dayTypesPure(r.daily, insOf(k), r.firstSale ? dayIdx(r.firstSale) : null, nDays, { unknown: unknownRule(modeOf(k)) }); dtC.set(k, v) } return v }
  // r10: the known-days-only rule belongs to the CURRENT planning rates only (Now / Normal / Best / sigma / windows, via dayTypesCache). Everything that looks back
  // over the pre-20-Oct period (YoY, growth, seasonality, per-SKU YoY, weekly rate series, push uplift, history weeks) uses dayTypesHist: every unknown day is an in-stock
  // day (zero demand when nothing sold), no backlog / lost sales inferred (the pre-r9 behaviour).
  const dtH = new Map(); const dayTypesHist = k => { let v = dtH.get(k); if (!v) { const r = skus.get(k); v = dayTypesPure(r.daily, insOf(k), r.firstSale ? dayIdx(r.firstSale) : null, nDays, { unknown: 'in' }); dtH.set(k, v) } return v }
  // category x month seasonality (30 Dec round 5): the demand of a category in a month = the SUM of its SKUs' stock-out-adjusted daily rates
  // (SKU units that month / SKU active days that month). Active = on sale (from the first sale) and known in stock or sold that day. r9: before
  // STOCK_HISTORY_START (and on page gap days) the stock status is unknown, so only days WITH a sale are active there (no stock assumption either way).
  // A SKU-month needs >= PRODUCT_SEAS.minActive (7) active days.
  const skuMonthC = new Map()
  const skuMonth = k => {   // ym -> { u, active, rate }
    let v = skuMonthC.get(k); if (v) return v
    v = new Map(); skuMonthC.set(k, v)
    const r = skus.get(k); if (!r || !r.firstSale) return v
    const ins = insOf(k), fs = T(r.firstSale)
    for (const [ym, u] of r.monthly) {
      const mStart = T(ym + '-01'), y = +ym.slice(0, 4), mo = +ym.slice(5, 7), dim = new Date(Date.UTC(y, mo, 0)).getUTCDate()
      let active = 0
      if (mStart + dim * DAY <= d0) active = r.saleDays.get(ym) || 0     // month before the per-day arrays: unknown stock, active = days with a sale
      else for (let dd = 0; dd < dim; dd++) {
        const t = mStart + dd * DAY; if (t < fs || t > dN) continue
        const i = Math.round((t - d0) / DAY)
        if (ins[i] !== 0 || r.daily[i] > 0) active++   // r10: unknown (-1) counts as in stock; only a KNOWN out-of-stock day without sales is left out
      }
      if (active >= PRODUCT_SEAS.minActive) v.set(ym, { u, active, rate: u / active })
    }
    return v
  }
  // Per category: seasonality index + months of history, from the SKUs in `keys` (all SKUs, or only one source's).
  const seasonFor = keys => {
    const seasonality = {}, seasonMonths = {}
    const catRate = new Map() // cat -> Map(ym -> summed SKU rate)
    for (const k of keys) {
      const cat = catOf(k).category
      const m = catRate.get(cat) || catRate.set(cat, new Map()).get(cat)
      for (const [ym, x] of skuMonth(k)) m.set(ym, (m.get(ym) || 0) + x.rate)
    }
    for (const [cat, m] of catRate) {
      const full = [...m.keys()].filter(ym => ym < asOf.slice(0, 7)).sort()      // complete months only
      seasonMonths[cat] = full.length
      if (cat === 'Others') continue
      const si = seasonalityIndex(full.map(ym => ({ ym, rate: m.get(ym) })))
      if (si.idx) seasonality[cat] = si.idx
    }
    return { seasonality, seasonMonths }
  }
  // r9: seasonal factors are frozen for the month (api/data/demand/seasonality-frozen.json.gz, stamped with the month of the data). Reused while the as-of
  // month equals the stamp; the first run of a new month (or --refreeze) recomputes everything and rewrites the file next to summary.json.gz.
  const seasonKey = asOf.slice(0, 7)
  const frozenPath = opt('--season-frozen') || join(ROOT, 'api', 'data', 'demand', SEASON_FROZEN_FILE)
  const frozenFile = (() => { try { return JSON.parse(gunzipSync(readFileSync(frozenPath))) } catch { return null } })()
  const frozenPick = pickFrozenSeason(frozenFile, seasonKey, { force: flag('--refreeze') })
  const frozenBlocks = frozenPick.reuse ? frozenPick.blocks : null
  console.log(`seasonality: ${frozenPick.reuse ? `reusing the factors frozen for ${seasonKey}` : `recomputing and freezing for ${seasonKey} (${frozenPick.reason})`}`)
  const { seasonality, seasonMonths } = frozenBlocks ? frozenBlocks.all : seasonFor(popSel)
  const seasOf = (cat, mo) => (seasonality[cat] ? seasonality[cat][mo - 1] : 1)
  const monthsAhead = cat => { // average season index over the next 30 days
    let s = 0; for (let j = 1; j <= 30; j++) s += seasOf(cat, +iso(dN + j * DAY).slice(5, 7)); return s / 30
  }

  // ---- slow/dead by sub-category (Inventory Health rule) ----
  const subAgg = new Map()
  const sku30 = k => { const r = skus.get(k); let u = 0; for (let i = nDays - 30; i < nDays; i++) u += r.daily[i]; return u / 30 }

  // ---- r12: product-level rates split across the SKUs with little in-stock history ----
  const splitByK = new Map(); const prodSplit = new Map()
  {
    const byProd = new Map(); for (const k of popSel) { const p = prodOfK.get(k); (byProd.get(p) || byProd.set(p, []).get(p)).push(k) }
    for (const [p, ks] of byProd) {
      const res = splitProductRate({ skus: ks.map(k => ({ key: k, daily: skus.get(k).daily, ins: insR(k), firstSaleIdx: skus.get(k).firstSale ? dayIdx(skus.get(k).firstSale) : null })), isSale, nDays, shIdx, rules: R })
      prodSplit.set(p, res); for (const [k, v] of res.perSku) splitByK.set(k, { ...v, productMode: res.productMode, product: res.product })
    }
  }
  // ---- per-SKU compute ----
  const out = []
  const aspCache = new Map()
  for (const k of popSel) {
    const r = skus.get(k), it = item.get(k), sn = stockNow.get(k) || { stock: 0, putaway: 0, openPo: 0, wh: {} }
    const { category, subCategory } = catOf(k)
    const productKey = `${category}::${subCategory}`
    const dtk = dayTypesCache(k)
    const { zero, swo, stocked, startIdx } = dtk
    const elig = rateTypes(k).elig   // r12: eligibility for the rates uses the effective stock (likely-out-of-stock days dropped)
    const sp = splitByK.get(k)?.source === 'split' ? splitByK.get(k) : null
    const eligH = dayTypesHist(k).elig   // look-back eligibility (r10), see dayTypesHist
    const rateDays = rateDayIdx(elig, isSale, startIdx, nDays) // eligible, non-sale day indices (ascending)
    const last = n => rateDays.slice(-n).map(i => r.daily[i])
    const now30 = sp ? sp.now : mean(last(R.nowDays))
    const norm90 = sp ? sp.normal : trimmed(last(R.normalDays), R.trimPct)
    // r15: Best = best sales window (7 / 15 / 30 days, 12 months, in-stock days; demandPure.bestSalesWindows). Own windows per size; a size with no qualifying own window
    // (thin history) is estimated from the product's window x the SKU's share (splitByK .bestW / .bestWx, est: true). Sale days included (bestW) / excluded (bestWx).
    const adArr = adsBySub.get(subCategory.toLowerCase())
    const pDaily = prodDaily.get(productKey)
    const spl = splitByK.get(k)
    const fIdx = r.firstSale ? dayIdx(r.firstSale) : null
    const ownB = bestSalesWindows(r.daily, insR(k), isSale, nDays, { firstIdx: fIdx }), ownBx = bestSalesWindows(r.daily, insR(k), isSale, nDays, { excludeSale: true, firstIdx: fIdx })
    const fmtW = (b, len, withAd) => {
      if (!b) return null
      const o = { rate: r2(b.rate), start: dateAt(b.e - len + 1), end: dateAt(b.e), days: b.days }
      if (b.est) o.est = true
      if (withAd) { let ad = null; if (adArr) { let sp = 0, pu = 0, su = 0; for (let i = b.e - len + 1; i <= b.e; i++) { sp += adArr[i]; pu += pDaily[i]; su += r.daily[i] } ad = sp > 0 && pu > 0 ? Math.round(sp * su / pu) : 0 } o.adSpend = ad }
      return o
    }
    const pickW = (own, est) => { const o = {}, e = {}; for (const len of [7, 15, 30]) { const key = 'd' + len; const b = own[key] || (est && est[key]) || null; e[key] = !!(b && b.est); o[key] = b } return { o, e } }
    const bw = pickW(ownB, spl && spl.bestW), bwx = pickW(ownBx, spl && spl.bestWx)
    const bestW = { d7: fmtW(bw.o.d7, 7), d15: fmtW(bw.o.d15, 15), d30: fmtW(bw.o.d30, 30) }
    const bestWx = { d7: fmtW(bwx.o.d7, 7), d15: fmtW(bwx.o.d15, 15), d30: fmtW(bwx.o.d30, 30) }
    const bestEstW = bw.e, bestEst = bw.e.d30
    const bestRate = bw.o.d30 ? bw.o.d30.rate : Math.max(now30, norm90)   // no window at all (product too new): current level
    const best = { w7: fmtW(bw.o.d7, 7, true), w15: fmtW(bw.o.d15, 15, true), w30: fmtW(bw.o.d30, 30, true) }
    const sig = sp ? sp.sigma : std(last(R.normalDays))
    const rdN = sp ? sp.rateDays : rateDays   // rate days of the product (split) or of the SKU itself
    const trendRaw = norm90 > 0 ? now30 / norm90 - 1 : 0
    const trendF = Math.min(R.trendCap[1], Math.max(R.trendCap[0], 1 + R.trendDamp * trendRaw))
    const seasRef = (() => { const m = {}; for (const i of rdN.slice(-90)) { const mo = +dateAt(i).slice(5, 7); m[mo] = (m[mo] || 0) + 1 } const n = Object.values(m).reduce((s, x) => s + x, 0) || 1; return Object.entries(m).reduce((s, [mo, c]) => s + seasOf(category, +mo) * c / n, 0) || 1 })()
    const seasF = 1 + R.seasonalDamp * (monthsAhead(category) / seasRef - 1)
    const hasData = rdN.length >= 7
    const forecast = norm90 * seasF * trendF
    const spread = Math.max(0.15, Math.min(0.6, norm90 > 0 ? sig / (norm90 * Math.sqrt(Math.max(7, Math.min(30, rdN.length)))) + 0.1 : 0.3))
    // stock-day counts
    // r9: only KNOWN stock days count (unknown days are neither in stock nor out of stock); sold-while-OOS / lost units only on known zero-stock days
    const c90 = stockDayCounts(dtk, nDays - 90, nDays, startIdx)
    const inStockDays90 = c90.ins, stockKnownDays90 = c90.known, oosDays90 = c90.oos
    const inShare90 = stockKnownDays90 >= 14 ? inStockDays90 / stockKnownDays90 : null   // null = too few known days to judge
    let swo90 = 0, lost90 = 0, backlog = 0
    for (let i = nDays - 90; i < nDays; i++) { if (i < startIdx) continue; if (swo[i]) swo90 += r.daily[i]; else if (zero[i]) lost90 += norm90 }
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
        if (i >= startIdx) { if (zero[i]) oos++; else if (stocked[i]) ins++; if (swo[i]) sw += r.daily[i] }
        if (eligH[i] && !isSale[i]) { un += r.daily[i]; nel++ } if (isSale[i]) sale++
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
    const win = (from, to) => { const a = []; for (let i = from; i < to; i++) if (i >= startIdx && i >= 0 && i < nDays && eligH[i] && !isSale[i]) a.push(r.daily[i]); return a }
    const rateYoY = len => { const cur = win(nDays - len, nDays), ly = win(nDays - len - 365, nDays - 365); return cur.length >= 10 && ly.length >= 10 && mean(ly) > 0 ? mean(cur) / mean(ly) - 1 : null }
    const yoy30 = rateYoY(30), yoyQ = rateYoY(90)
    const firstSale = r.firstSale, lastSale = r.lastSale
    const daysSinceFirst = firstSale ? Math.round((dN - T(firstSale)) / DAY) : null
    const lastSaleDays = lastSale ? Math.round((dN - T(lastSale)) / DAY) : null
    const base = { sku: it.sku, product: productKey, name: fixText(it.name), category, subCategory }
    const source = normalizeSource(it.source)   // src/productSource.js: the one Product_Source mapping (Inventory tabs use it too)
    const ltOk = it.lead_time > 0
    const srcForDef = source || 'Domestic'
    // lifecycle
    const seasAmp = seasonality[category] ? Math.max(...seasonality[category]) / Math.min(...seasonality[category]) : 1
    let lifecycle
    if (lastSaleDays == null || (lastSaleDays > 90 && sn.stock >= 0 && u12 === 0)) lifecycle = 'Dormant'
    else if (daysSinceFirst != null && daysSinceFirst < R.newProductDays) lifecycle = 'New'
    else if (sn.stock > 0 && norm90 >= 0.3 && now30 <= norm90 * (1 - R.fallenStarDrop) && (inShare90 == null || inShare90 >= 60 / 90)) lifecycle = 'Fallen star'
    else if ((yoyQ != null && yoyQ < -0.25) || trendRaw < -0.25) lifecycle = 'Declining'
    else if (trendRaw > 0.2 && (yoyQ == null || yoyQ > 0)) lifecycle = 'Growing'
    else if (Math.abs(trendRaw) < 0.15) lifecycle = 'Stable'
    else if (seasAmp >= 1.5) lifecycle = 'Seasonal'
    else lifecycle = 'Stable'
    const below = hasData && now30 < 0.8 * norm90
    const supply = sn.stock <= 0 || (inShare90 != null && inShare90 < 72 / 90)
    const why = below && supply ? 'both' : below ? 'demand' : supply && (norm90 > 0 && lastSaleDays != null && lastSaleDays <= 90) ? 'supply' : null
    // attributes
    const dm = dimK.get(k)
    const { size, colour, sizeKnown, attrFrom } = resolveAttrs({ master: { size: it.size || dm?.size || null, colour: it.colour || dm?.colour || null }, shopify: shopK.get(k) || null, sku: it.sku })
    // cost
    const g = grnK.get(k), p = poK.get(k)
    const units12m = Object.values(r.ch365).reduce((x, y) => x + y, 0)
    const cf = cartonFor(k, norm90, forecast), poLinesNow = poLinesAll(k, norm90, forecast)
    const poSplit = poLines.length ? splitPoLines(poLinesNow, units12m) : { openPo: p?.open_qty || 0, openPoEta: p?.eta || null, openPoRaw: p?.open_qty || 0, openPoSuspectQty: 0, openPoSuspect: false, suspect: [] }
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
    // r14: Investigate chip. Known SELLABLE in-stock days (the rates' own flag, incl. the tiny-stock rule) in the last 30 days; rule in src/demand/investigate.js.
    let inStockDays30 = 0; { const ir = insR(k); for (let i = Math.max(0, nDays - INVESTIGATE_RULE.window); i < nDays; i++) if (ir[i] === 1) inStockDays30++ }
    const investigate = investigateRule(r2(bestRate), r2(now30), inStockDays30, nfs)
    out.push({
      inStockDays30, investigate,
      sku: it.sku, _k: k, product: productKey, name: fixText(it.name), category, subCategory, source,
      size, colour, sizeKnown, attrFrom, vendor: p?.vendor || null, carton: packOf(sn.code || it.sku), moq: null,
      lt: ltOk ? it.lead_time : R.defaultLeadTime[srcForDef], ltFrom: ltOk ? 'master' : 'default',
      stock: sn.stock, putaway: sn.putaway, openPo: poSplit.openPo, openPoEta: poSplit.openPoEta, openPoSuspect: poSplit.openPoSuspect, openPoRaw: poSplit.openPoRaw, openPoSuspectQty: poSplit.openPoSuspectQty, openPoLines: poLinesNow.filter(l => +l.qty > 0).map(l => ({ po: l.po, status: l.status || 'APPROVED', ordered: l.ordered ?? null, received: l.received ?? null, pending: l.qty, created: l.created || null, eta: l.eta || null, counted: !isSuspectPoQty(+l.qty, units12m) })),
      poAssumed: cf.reports.some(l => l.live && !l.counted), poLeftOut: cf.reports.some(l => l.live && !l.counted), poConverted: cf.reports.filter(l => l.live && l.counted && (l.rule === 'cartons' || l.rule === 'master')).length, poAssumedLines: cf.reports.filter(l => l.live).map(l => ({ ...l, live: undefined })), draftPo: [...(draftK.get(k) || []), ...cf.draft].reduce((a, l) => a + l.pending, 0), draftPoLines: [...(draftK.get(k) || []), ...cf.draft], notInStockTable: !stockNow.has(k), backlog: Math.round(backlog), stockByWh: sn.wh,
      channels90: r.ch90,
      rates: { now: r2(now30), normal: r2(norm90), best: r2(bestRate), forecast: r2(forecast), forecastLow: r2(forecast * (1 - spread)), forecastHigh: r2(forecast * (1 + spread)) },
      best, bestW, bestWx, bestEst, bestEstW, sigma: r2(sig), abc: 'C', xyz, rev12m: Math.round(rev12), lifecycle, why, trend: r4(trendRaw), yoy30: r4(yoy30), yoyQ: r4(yoyQ),
      firstSale, lastSale, lastGrn: g?.grn_date || null, lastGrnQty: g ? Math.round(g.qty) : null,
      blockedStock: Math.round(sn.blocked || 0), blockedOnlyDays90: blockedOnlyDays(k), rateMode: sp ? sp.productMode : rateModeOf(k), rateSource: sp ? 'split' : 'own', rateInStockDays: knownInStockDays(insR(k), shIdx, nDays), tinyStockDays90: tinyDaysC.get(k) || 0, rateShare: splitByK.get(k) ? r4(splitByK.get(k).share) : null, productRates: sp ? { now: r2(sp.product.now), normal: r2(sp.product.normal), best: sp.product.bestW && sp.product.bestW.d30 ? r2(sp.product.bestW.d30.rate) : null, bestW: sp.product.bestW && Object.fromEntries(Object.entries(sp.product.bestW).map(([d, b]) => [d, b && { rate: r2(b.rate), days: b.days }])), mode: sp.productMode, knownInStockDays: splitByK.get(k) && prodSplit.get(prodOfK.get(k)).productKnownIn } : null, knownInStockDays: knownInStockDays(insOf(k), shIdx, nDays), inStockDays90, stockKnownDays90, oosDays90, soldWhileOos90: Math.round(swo90), lostUnits90: Math.round(lost90),
      asp: r2(asp), unitCost: r2(unitCost), cm1PerUnit: r2(cm1), cm2PerUnit: r2(cm2), costFrom, costEstimate: cmeta.costEstimate, costNote: cmeta.costNote,
      mrp: r2(mrp), priceNow: r2(priceNow), priceMax: r2(priceMax || null), discountPct: mrp && priceNow ? r4(1 - priceNow / mrp) : null,
      elasticity: { value: r2(elast), nSteps, estimated },
      lastAdPush: null, notForSale: nfs, slowDead: null, lastSaleDays, doi: null,
      _poSuspect: poSplit.suspect, _units12m: units12m, _weeks: weeks, _rev12: rev12, _s30: sku30(k), _isDeadSku: sn.stock > 0 && lastSaleDays != null ? lastSaleDays > 90 && !(daysSinceFirst != null && daysSinceFirst < R.newProductDays) : sn.stock > 0 && lastSaleDays == null,
    })
  }

  if (opt('--dump-stock60')) {   // per-SKU stock-day counts over the last 60 days (page days only), for the Health cross-check in docs/demand/DATA_CHECK.md; not committed output
    writeFileSync(opt('--dump-stock60'), JSON.stringify(out.map(s => { const ins = insOf(s._k); let i1 = 0, o0 = 0, u = 0; for (let i = nDays - 60; i < nDays; i++) { if (ins[i] === 1) i1++; else if (ins[i] === 0) o0++; else u++ } return { sku: s.sku, k: s._k, ins60: i1, oos60: o0, unk60: u, inStockDays90: s.inStockDays90, stockKnownDays90: s.stockKnownDays90, oosDays90: s.oosDays90 } })))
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
    // r9: Dead = no sale in 90 days only; a SKU that sold recently is at most Slow (classifySlowDead in demandPure.mjs)
    s.slowDead = classifySlowDead({ stock: s.stock, subStock: a.stock, subAvg30: a.avg, sku30: s._s30, subCategory: s.subCategory, lastSaleDays: s.lastSaleDays, isNew: !s._isDeadSku && s.lastSaleDays != null && s.lastSaleDays > 90 })
    s.rate30 = r4(s._s30)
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
    const sk = s.subCategory.toLowerCase(), r = skus.get(s._k), el = dayTypesHist(s._k).elig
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
    const sk = s.subCategory.toLowerCase(), r = skus.get(s._k), el = dayTypesHist(s._k).elig
    const own = s.notForSale ? null : rPush(pushUplift({ daily: r.daily, elig: el, isSale, ad: adsBySub.get(sk), from: pFrom, to: pTo }))
    s.push = resolvePush(own, subPush.get(sk))
    if (s.lastAdPush) {
      const x = windowUplift({ daily: r.daily, elig: el, isSale, ws: dayIdx(s.lastAdPush.start), we: dayIdx(s.lastAdPush.end) })
      s.lastPush = { start: s.lastAdPush.start, end: s.lastAdPush.end, adSpend: s.lastAdPush.adSpend, x: r2(x) }
      // r10: a push that ended less than 30 days ago is still running / not measurable: running = true; prev = the latest earlier push that ended 30+ days ago, measured the same way
      if (dN - T(s.lastAdPush.end) < 30 * DAY) {
        s.lastPush.running = true
        const pv = (pushByProduct.get(s.product) || []).find(w => dN - T(w.end) >= 30 * DAY)
        if (pv) s.lastPush.prev = { start: pv.start, end: pv.end, x: r2(windowUplift({ daily: r.daily, elig: el, isSale, ws: dayIdx(pv.start), we: dayIdx(pv.end) })) }
      }
    } else s.lastPush = null
  }

  // ---- growth + YoY: ONE demand method (demandPure.mjs demandAcc) ----
  // Demand of a group = SUM of its SKUs' stock-out-adjusted daily demand (SKU units / SKU in-stock days in the window); Total = all SKUs, Like-for-like =
  // SKUs that sold in both windows. For-sale SKUs only (spare / replacement covers are notForSale and stay out; covers sold as products stay in); Trends also excludes TRENDS_EXCLUDE_CATEGORIES (Spare Parts).
  const prodList = new Map()
  out.forEach((s, i) => { const p = prodList.get(s.product) || { key: s.product, name: s.subCategory, category: s.category, subCategory: s.subCategory, source: s.source, skuIdx: [] }; p.skuIdx.push(i); prodList.set(s.product, p) })
  const yw = yoyWindows(asOf)
  const YW = { a0: dayIdx(yw.thisStart), a1: dayIdx(yw.thisEnd) + 1, b0: dayIdx(yw.lastStart), b1: dayIdx(yw.lastEnd) + 1 }
  const W30 = { a0: nDays - 30, a1: nDays, b0: nDays - 395, b1: nDays - 365 }, WQ = { a0: nDays - 90, a1: nDays, b0: nDays - 455, b1: nDays - 365 }
  // Trend blocks (YoY demand, growth, seasonality per product, Sales-page YoY) for a set of SKUs: all of them, or one source's (summary.bySource[source]).
  const trendsFor = (outF, popF, full, srcName = 'all') => {
  const popSet = new Set(popF)
  const itemsOf = s => { const dt = dayTypesHist(s._k); return { daily: skus.get(s._k).daily, elig: dt.elig, stocked: dt.stocked } }
  const trendOk = s => !s.notForSale && !TRENDS_EXCLUDE_CATEGORIES.includes(s.category)
  const prodItems = new Map(), prodOk = new Map(), pIns = new Map(), stkIns = new Map(), allOk = []
  for (const s of outF) {
    const it = itemsOf(s)
    ;(prodItems.get(s.product) || prodItems.set(s.product, []).get(s.product)).push(it)
    if (trendOk(s)) { (prodOk.get(s.product) || prodOk.set(s.product, []).get(s.product)).push(it); allOk.push(it) }
  }
  for (const [p, items] of prodItems) { pIns.set(p, productInStock(items, nDays)); stkIns.set(p, productInStock(items.map(x => ({ elig: x.stocked })), nDays)) }
  const accOf = items => ({ y: demandAcc(items, nDays, YW), d30: demandAcc(items, nDays, W30), q: demandAcc(items, nDays, WQ) })
  const mergeAcc = list => ({ y: demandMerge(list.map(a => a.y)), d30: demandMerge(list.map(a => a.d30)), q: demandMerge(list.map(a => a.q)) })
  const catOfProd = new Map(outF.map(s => [s.product, s.category]))
  const prodAcc = new Map(), catAccs = new Map()
  for (const [p, items] of prodOk) { const a = accOf(items); prodAcc.set(p, a); const c = catOfProd.get(p); (catAccs.get(c) || catAccs.set(c, []).get(c)).push(a) }
  const gRound = G => G && ({ lfl: r4(G.lfl), total: r4(G.total), rateThis: r4(G.rateThis), rateLast: r4(G.rateLast), lflRateThis: r4(G.lflRateThis), lflRateLast: r4(G.lflRateLast), enteringRate: r4(G.enteringRate), leavingRate: r4(G.leavingRate), newShare: r4(G.newShare), mixChanged: G.mixChanged, skusAll: G.skusAll, skusBoth: G.skusBoth, skusEntering: G.skusEntering, skusLeaving: G.skusLeaving })
  const yoy = { byCategory: {}, byProduct: {}, all: null, windows: yw }
  const growthByProduct = {}, byCategory = {}
  const fin = a => ({ y: demandFinish(a.y), d30: demandFinish(a.d30), q: demandFinish(a.q) })
  const gFields = f => ({ likeForLike30: r4(f.d30?.lfl), total30: r4(f.d30?.total), likeForLikeQ: r4(f.q?.lfl), totalQ: r4(f.q?.total) })
  for (const [p, a] of prodAcc) { const f = fin(a); yoy.byProduct[p] = gRound(f.y); growthByProduct[p] = gFields(f) }
  for (const [c, l] of catAccs) { const f = fin(mergeAcc(l)); yoy.byCategory[c] = gRound(f.y); byCategory[c] = { ...gFields(f), yoyLfl: f.y ? r4(f.y.lfl) : null, yoyTotal: f.y ? r4(f.y.total) : null, yoyMixChanged: f.y ? f.y.mixChanged : null } }
  const allF = fin(mergeAcc([...prodAcc.values()]))
  yoy.all = gRound(allF.y)
  if (full) for (const s of out) { const Y = demandFinish(demandAcc([itemsOf(s)], nDays, YW)); s.yoy12 = Y ? r4(Y.total) : null }
  if (full && opt('--dump-yoy')) {   // per-SKU units / in-stock days of one category in the two 12-month windows (docs/demand/YOY_EXAMPLES.md); not committed output
    const cat = opt('--dump-cat') || 'Insoles', rows = []
    for (const s of out) {
      if (s.category !== cat || !trendOk(s)) continue
      const it = itemsOf(s), w = (f, t) => { let u = 0, d = 0; for (let i = Math.max(0, f); i < Math.min(nDays, t); i++) if (it.elig[i]) { d++; u += it.daily[i] } return { u, d } }
      const x = w(YW.a0, YW.a1), y = w(YW.b0, YW.b1); rows.push({ sku: s.sku, uT: x.u, dT: x.d, uL: y.u, dL: y.d })
    }
    writeFileSync(opt('--dump-yoy'), JSON.stringify(rows))
  }
  const seasonalityYoY = {}
  for (const cat of Object.keys(yoy.byCategory)) if (yoy.byCategory[cat]) seasonalityYoY[cat] = r2(1 + yoy.byCategory[cat].total)
  // month-on-month: last 12 blocks of 30 days, like-for-like, averaged
  const mg = []
  for (let m = 0; m < 12; m++) { const to = nDays - m * 30; const g = demandFinish(demandAcc(allOk, nDays, { a0: to - 30, a1: to, b0: to - 60, b1: to - 30 })); if (g && g.lfl != null) mg.push(g.lfl) }
  const sumShare = (() => { let n = 0, d = 0; for (const s of outF) { if (s.notForSale || !(s.rates.normal > 0)) continue; n += s.inStockDays90; d += s.stockKnownDays90 } return d ? n / d : null })()
  // per-product seasonality + 12-month trend: product demand = sum of its SKUs' monthly rates (needs >= 18 months; below that the UI uses the category pattern)
  const seasonalityByProduct = {}, trend12ByProduct = {}, productHistory = {}
  {
    const asOfYm = asOf.slice(0, 7)
    const prodK = new Map(); for (const k of popF) { const p = prodOfK.get(k); (prodK.get(p) || prodK.set(p, []).get(p)).push(k) }
    for (const [p, list] of prodK) {
      const cat = catOfProd.get(p); if (cat === 'Others') continue
      const m = new Map(); for (const k of list) for (const [ym, x] of skuMonth(k)) m.set(ym, (m.get(ym) || 0) + x.rate)
      const full = [...m.keys()].filter(ym => ym < asOfYm).sort()
      const ps_ = seasonalityIndex(full.map(ym => ({ ym, rate: m.get(ym) })), { minMonths: PRODUCT_SEAS.minMonths })
      productHistory[p] = { monthsInStock: ps_.months }
      if (ps_.idx) { seasonalityByProduct[p] = ps_.idx; trend12ByProduct[p] = yoy.byProduct[p] ? yoy.byProduct[p].total : null }
    }
  }
  const ss = full ? { seasonality, seasonMonths } : seasonFor(popF)
  const g30 = allF.d30, gq = allF.q
  const growth = {
    last30VsLY: r4(g30?.lfl), lastQuarterVsLY: r4(gq?.lfl), likeForLikeSkus: g30 ? g30.skusBoth : 0, unitsLast30VsLY: r4(g30?.total), avgMonthlyGrowth12m: r4(mg.length ? mean(mg) : null), inStockDaysShare90: r4(sumShare), stockKnownDays90: knownCal.slice(nDays - 90).reduce((a, x) => a + x, 0), stockDataFrom: STOCK_HISTORY_START,
    likeForLike: { last30: r4(g30?.lfl), lastQuarter: r4(gq?.lfl), skus: g30 ? g30.skusBoth : 0 },
    total: { last30: r4(g30?.total), lastQuarter: r4(gq?.total) },
    yoy: yoy.all && { lfl: yoy.all.lfl, total: yoy.all.total, mixChanged: yoy.all.mixChanged },
    byCategory, byProduct: growthByProduct,
  }
  // ---- Sales-page YoY: units and gross revenue (all channels, all statuses, same SQL as the Sales tab: api/_bq.js buildQuery) ----
  const salesYoY = (() => {
    if (!salesPage.length) return null
    const z = () => ({ uT: 0, uL: 0, rT: 0, rL: 0 })
    const all = z(), cat = {}, prod = {}, bySkuK = new Map()
    const add = (a, T_, u, v) => { if (T_) { a.uT += u; a.rT += v } else { a.uL += u; a.rL += v } }
    for (const row of salesPage) {
      if (!full && !(row.sku && popSet.has(resolve(normKey(row.sku))))) continue   // per-source: only rows tied to one of its SKUs
      const T_ = row.per === 'T', u = +row.units || 0, v = +row.rev || 0, c = row.cat || 'Others'
      add(all, T_, u, v); add(cat[c] || (cat[c] = z()), T_, u, v); add(prod[`${c}::${row.sub || 'Others'}`] || (prod[`${c}::${row.sub || 'Others'}`] = z()), T_, u, v)
      if (row.sku) { const k = resolve(normKey(row.sku)); add(bySkuK.get(k) || bySkuK.set(k, z()).get(k), T_, u, v) }
    }
    const fz = a => ({ unitsThis: Math.round(a.uT), unitsLast: Math.round(a.uL), revThis: Math.round(a.rT), revLast: Math.round(a.rL), unitsYoy: a.uL > 0 ? r4(a.uT / a.uL - 1) : null, revYoy: a.rL > 0 ? r4(a.rT / a.rL - 1) : null })
    const mapObj = o => Object.fromEntries(Object.entries(o).map(([k, a]) => [k, fz(a)]))
    const skuOfK = new Map(outF.map(s => [s._k, s.sku])), bySku = {}
    for (const [k, a] of bySkuK) { const sku = skuOfK.get(k); if (sku) bySku[sku] = [Math.round(a.uT), Math.round(a.uL), Math.round(a.rT), Math.round(a.rL)] }
    return { windows: yw, basis: 'Sales tab: all channels, all order statuses (gross, inc GST), order date, same SQL as the Sales page', all: fz(all), byCategory: mapObj(cat), byProduct: mapObj(prod), bySku }
  })()

  const live = { yoy, growth, salesYoY, seasonalityYoY, seasonalityByProduct, trend12ByProduct, productHistory, seasonality: ss.seasonality, seasonMonths: ss.seasonMonths, pIns, stkIns, prodAcc, allOk }
  if (!frozenBlocks) frozenOut[srcName] = frozenBlock(live)                         // fresh factors: written to the frozen file below
  if (!frozenBlocks) return live
  const res = applyFrozenBlock(live, frozenBlocks[srcName])                           // frozen month: the stored factors replace the live ones
  // the 12-month trend is live data: one entry for each product that has a frozen per-product seasonality (the sets agree even when the live stock history moved)
  res.trend12ByProduct = Object.fromEntries(Object.keys(res.seasonalityByProduct || {}).map(p => [p, live.yoy.byProduct[p] ? live.yoy.byProduct[p].total : null]))
  return res
  }
  const frozenOut = {}
  const T0 = trendsFor(out, popSel, true)
  const { yoy, growth, salesYoY, seasonalityYoY, seasonalityByProduct, trend12ByProduct, productHistory, pIns, stkIns } = T0
  const bySource = {}
  for (const src of ['Import', 'Domestic', 'In-house']) {
    const outS = out.filter(x => (x.source || 'Domestic') === src)
    if (!outS.length) continue
    const keysS = new Set(outS.map(x => x._k))
    const t = trendsFor(outS, popSel.filter(k => keysS.has(k)), false, src)
    bySource[src] = { growth: t.growth, yoy: t.yoy, salesYoY: t.salesYoY, seasonality: t.seasonality, seasonMonths: t.seasonMonths, seasonalityYoY: t.seasonalityYoY, seasonalityByProduct: t.seasonalityByProduct, trend12ByProduct: t.trend12ByProduct, productHistory: t.productHistory }
  }

  // ---- slugs, history, summary ----
  const used = new Set(), slugs = new Map()
  for (const key of [...prodList.keys()].sort()) { let s = slugOf(key), n = 2; const b = s; while (used.has(s)) s = `${b}-${n++}`; used.add(s); slugs.set(key, s) }
  const products = [...prodList.values()].map(p => {
    const pb = prodSplit.get(p.key)?.product
    const pw = (o, excl) => { const r = {}; for (const len of [7, 15, 30]) { const b = o && o['d' + len]; r['d' + len] = b ? { rate: r2(b.rate), start: dateAt(b.e - len + 1), end: dateAt(b.e), days: b.days } : null } return r }
    return { ...p, slug: slugs.get(p.key), bestW: pw(pb && pb.bestW), bestWx: pw(pb && pb.bestWx) }
  })
  const summary = {
    asOf, stockAsOf: new Date(T(stockMax) + 86399000).toISOString(), generatedAt: new Date().toISOString(),
    firstSalesDate: '2022-02-12', firstStockDate: STOCK_HISTORY_START, stockHistoryStart: STOCK_HISTORY_START, stockDataFrom: STOCK_HISTORY_START, stockGapDays,
    sourceDefaults: { Import: { lt: R.defaultLeadTime.Import, review: R.reviewDays.Import, floorDays: R.floorDays.Import }, Domestic: { lt: R.defaultLeadTime.Domestic, review: R.reviewDays.Domestic, floorDays: R.floorDays.Domestic }, 'In-house': { lt: R.defaultLeadTime['In-house'], review: R.reviewDays['In-house'], floorDays: R.floorDays['In-house'] }, proposed: true },
    seasonFrozenFor: frozenBlocks ? frozenFile.frozenFor : seasonKey,
    seasonality, seasonMonths, seasonalityYoY, seasonalityByProduct, trend12ByProduct, productHistory, yoy, growth, salesYoY, bySource, pushBySubCategory, warnings: [], products,
    skus: out.map(s => { const o = { ...s }; for (const k of Object.keys(o)) if (k.startsWith('_')) delete o[k]; o.skuIdx = undefined; delete o.skuIdx; return o }),
  }
  // ---- r10: sanity flags (order qty > 5x the reference payload, forecast / now rate > 3x Normal). Flagged, never changed. ----
  // Order qty = the planner's own number (src/demand/plan.js planSku with default controls). Reference = optional --ref-orders file { SKU: qty } (r7 payload).
  {
    const { planSku, defaultControls } = await import('../src/demand/plan.js')
    const ref = opt('--ref-orders') ? JSON.parse(readFileSync(opt('--ref-orders'), 'utf8')) : null
    const ctl = defaultControls(), today = iso(dN + DAY)
    const flags = []
    for (const s of summary.skus) {
      const row = planSku(s, ctl, today, summary), q7 = ref ? (ref[s.sku] ?? 0) : null
      const f = sanityFlags({ orderQty: row.orderQty, refQty: q7, now: s.rates.now, normal: s.rates.normal, forecast: s.rates.forecast })
      if (f.length) flags.push({ sku: s.sku, f, q: row.orderQty, q7, now: s.rates.now, normal: s.rates.normal, fc: s.rates.forecast, mode: s.rateMode })
    }
    summary.investigate = { n: summary.skus.filter(s => s.investigate).length, products: new Set(summary.skus.filter(s => s.investigate).map(s => s.product)).size, rule: { ...INVESTIGATE_RULE, text: INVESTIGATE_TEXT } }
    summary.flags = { rule: { qtyMult: FLAG_RULE.qtyMult, rateMult: FLAG_RULE.rateMult, minQty: FLAG_RULE.minQty }, ref: ref ? 'r7' : null, n: flags.length, list: flags }
  }
  summary.stockSource = 'production.inventory_daily_page'
  summary.rateModes = { knownDaysMin: KNOWN_DAYS_MIN, known: summary.skus.filter(s => s.rateMode === 'known').length, legacy: summary.skus.filter(s => s.rateMode === 'legacy').length, own: summary.skus.filter(s => s.rateSource === 'own').length, split: summary.skus.filter(s => s.rateSource === 'split').length }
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
    'Open PO (valid lines only; suspect placeholder lines excluded, see openPoRaw) = pending qty per open PO line, the SAME definition as Inventory > POs: one line per PO code + SKU (copies of one order count once), APPROVED, pending = ordered - GRN received (r9); openPoEta = earliest PO delivery date of the valid lines; backlog = units sold on zero-stock days in the last 30 days (inferred)',
    `Stock history = Inventory Health > Historical inventory (inventory_daily_page) from ${STOCK_HISTORY_START}${stockGapDays.length ? `; no data on ${stockGapDays.join(', ')}` : ''}. Before that (and on gap days) stock status is UNKNOWN: SKUs with >= ${KNOWN_DAYS_MIN} known in-stock days since then (${summary.rateModes.known} SKUs) compute Now / Normal / Best / sigma from known days only (unknown days left out, also those with a sale); the others (${summary.rateModes.legacy} SKUs) count every unknown day as a normal in-stock day (zero demand when nothing sold); no sold-while-out-of-stock / lost sales / backlog is inferred on unknown days. Stock now = latest day of the same page (${stockMax}).${summary.flags.n ? ` ${summary.flags.n} SKUs are flagged for review (summary.flags).` : ''} Best rate, seasonality and YoY use the older sales: stock data from ${STOCK_HISTORY_START}`,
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
  // r9: freshly computed seasonal factors are written next to summary.json.gz; the workflow copies the file to api/data/demand
  if (!frozenBlocks) writeFileSync(join(OUT, SEASON_FROZEN_FILE), gzipSync(Buffer.from(JSON.stringify(buildFrozenSeason(seasonKey, frozenOut))), { level: 9 }))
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
    const weeks = [...wk.values()].sort((a, b) => (a.w < b.w ? -1 : 1)).map(x => { const i0 = Math.round((T(x.w) - d0) / DAY); let ins = 0, el = 0; for (let j = 0; j < 7; j++) { const i = i0 + j; if (i < 0 || i >= nDays) continue; if (psd[i]) el++; if (psi[i]) ins++ } let unk = 0; for (let j = 0; j < 7; j++) { const i = i0 + j; if (i < 0 || (i < nDays && !knownCal[i])) unk++ } return { w: x.w, units: Math.round(x.units), oosDays: x.oosDays, inStockDays: ins, eligDays: el, unkDays: unk, soldWhileOos: Math.round(x.soldWhileOos), price: x._q ? Math.round(x._rv / x._q) : null } })
    const ch = {}, whs = {}; let lg = null
    for (const s of list) { for (const [c, v] of Object.entries(s.channels90)) ch[c] = (ch[c] || 0) + v; for (const [c, v] of Object.entries(s.stockByWh)) whs[c] = (whs[c] || 0) + v; if (s.lastGrn) { if (!lg || s.lastGrn > lg.date) lg = { date: s.lastGrn, qty: s.lastGrnQty || 0 }; else if (s.lastGrn === lg.date) lg.qty += s.lastGrnQty || 0 } }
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
