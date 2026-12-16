// Parity check for rollupInventory (api/_inventory_shared.js) against Inventory Health. Read-only.
//
//   --cache public/inv-data-30d.json
//       Rebuilds this hour's Health stock from the same BigQuery sources export_to_supabase.mjs copied
//       into Supabase for generate-inv-cache.mjs (shelfwise_inventory_corrected + item master + SKU
//       mapping + facility master), runs rollupInventory, and compares RTD / Raw / Raw blocked / total
//       per master SKU × facility with the cache. Any difference → ::error + exit 1, unless an input
//       table changed after this hour's snapshot build (the export may have copied the older version):
//       then it is a SOURCE difference → ::warning listing the SKUs, exit 0.
//   --day YYYY-MM-DD [--masters-dir DIR] [--cache FILE]
//       Same rollup on that day's rows of production.inventory_daily_snapshot; prints per-facility
//       totals. --masters-dir reads im.csv / map.csv / fm.csv (frozen masters) instead of BigQuery.
//
// Every query prints its bytes. No writes anywhere.
import { BigQuery } from '@google-cloud/bigquery'
import { existsSync, readFileSync } from 'fs'
import { rollupInventory } from '../api/_inventory_shared.js'

const PROJECT = 'frido-429506'
const SNAP = `${PROJECT}.production.shelfwise_inventory_corrected`
const DAILY = `${PROJECT}.production.inventory_daily_snapshot`
const ITEM = `${PROJECT}.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master`
const MAP = `${PROJECT}.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping`
const FAC = `${PROJECT}.inventory_sales_allocation.facility_master`
// Exactly the SELECT text export_to_supabase.mjs runs, so BigQuery answers from that run's cached result while
// the tables are unchanged: the check reads the same inputs this hour's export copied to Supabase.
const Q_ITEM = `SELECT Product_Code, Category_Name, Sub_category, Lead_Time, Product_Source, SKU_First_Sales_Date, Type, Name FROM \`${ITEM}\` WHERE Type IS NULL OR UPPER(TRIM(Type)) != 'BUNDLE'`
const Q_MAP = `SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM \`${MAP}\` WHERE TRIM(masterskucode) NOT IN ('', 'not found')`
const Q_FAC = `SELECT Facility, Facility2, Location, FCs_Status_for_Invt, FacilityType, Store_Location FROM \`${FAC}\``
const SNAP_COLS = 'ItemSkuCode, Facility, MAX(Updated) AS Updated, SUM(Inventory) AS Inventory, SUM(InventoryBlocked) AS InventoryBlocked, SUM(RtdInvt) AS RtdInvt, SUM(RawInvt) AS RawInvt, SUM(RawBlockedInvt) AS RawBlockedInvt'

const args = process.argv.slice(2)
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null }
const fail = msg => { console.log(`::error title=inventory_rollup_parity::${msg}`); process.exit(1) }
const bq = new BigQuery({ projectId: PROJECT, ...(existsSync('./sa_key.json') ? { keyFilename: './sa_key.json' } : {}) })

let billedTotal = 0
async function q(label, query) {
  const [job] = await bq.createQueryJob({ query })
  const [rows] = await job.getQueryResults()
  const st = (await job.getMetadata())[0].statistics
  const billed = Number(st.query?.totalBytesBilled || 0)
  billedTotal += billed
  console.log(`  ${label}: ${rows.length} rows, processed ${st.query?.totalBytesProcessed} B, billed ${billed} B`)
  return rows
}
const plain = rows => rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v.value : v])))
const lastModified = async t => { const [ds, tb] = t.split('.').slice(1); const [m] = await bq.dataset(ds).table(tb).getMetadata(); return Number(m.lastModifiedTime) }

function csv(file) {
  const [h, ...ls] = readFileSync(file, 'utf8').trim().split(/\r?\n/)
  const H = h.split(',')
  return ls.map(l => {
    const v = []; let cur = '', quoted = false
    for (const ch of l) { if (ch === '"') quoted = !quoted; else if (ch === ',' && !quoted) { v.push(cur); cur = '' } else cur += ch }
    v.push(cur)
    return Object.fromEntries(H.map((k, i) => [k, v[i] === '' ? null : v[i]]))
  })
}

const N = n => Math.round(n).toLocaleString('en-IN')
function facilityTotals(rows) {
  const t = {}
  for (const r of rows) { const a = t[r.facility] || (t[r.facility] = { rtd: 0, raw: 0, rawBlocked: 0, total: 0 }); a.rtd += r.rtd; a.raw += r.raw; a.rawBlocked += r.rawBlocked; a.total += r.total }
  return t
}
function cacheRows(cache) {
  const out = new Map()
  for (const s of cache.skus) for (const f of s.facilities || []) {
    out.set(`${s.skuKey || s.sku}|${f.facility}`, { masterSku: s.skuKey || s.sku, sku: s.sku, facility: f.facility, rtd: f.rtdInvt || 0, raw: f.rawInvt || 0, rawBlocked: f.rawBlockedInvt || 0, total: f.totalInvt || 0 })
  }
  return out
}
// Compares at master SKU × facility grain; a key missing on one side counts as all zeros there.
function compare(mine, cache) {
  const m = new Map(mine.map(r => [`${r.masterSku}|${r.facility}`, r]))
  const keys = new Set([...m.keys(), ...cache.keys()])
  const diffs = []
  let displayDiff = 0
  const Z = { rtd: 0, raw: 0, rawBlocked: 0, total: 0 }
  for (const k of keys) {
    const a = m.get(k) || Z, b = cache.get(k) || Z
    if (['rtd', 'raw', 'rawBlocked', 'total'].some(f => Math.abs(a[f] - b[f]) > 1e-6)) diffs.push({ key: k, mine: a, cache: b })
    else if (a.sku && b.sku && a.sku !== b.sku) displayDiff++
  }
  return { keys: keys.size, diffs, displayDiff }
}
function printFacilityTable(mineRows, cacheMap) {
  const a = facilityTotals(mineRows), b = cacheMap ? facilityTotals([...cacheMap.values()]) : null
  const fs = [...new Set([...Object.keys(a), ...(b ? Object.keys(b) : [])])].sort()
  console.log(`  facility | RTD | Raw | Raw blocked | total${b ? ' | cache total | diff' : ''}`)
  const T = { rtd: 0, raw: 0, rawBlocked: 0, total: 0, c: 0 }
  for (const f of fs) {
    const x = a[f] || { rtd: 0, raw: 0, rawBlocked: 0, total: 0 }, c = b ? (b[f]?.total || 0) : null
    T.rtd += x.rtd; T.raw += x.raw; T.rawBlocked += x.rawBlocked; T.total += x.total; if (b) T.c += c
    console.log(`  ${f} | ${N(x.rtd)} | ${N(x.raw)} | ${N(x.rawBlocked)} | ${N(x.total)}${b ? ` | ${N(c)} | ${N(x.total - c)}` : ''}`)
  }
  console.log(`  TOTAL | ${N(T.rtd)} | ${N(T.raw)} | ${N(T.rawBlocked)} | ${N(T.total)}${b ? ` | ${N(T.c)} | ${N(T.total - T.c)}` : ''}`)
}

async function masters(dir) {
  if (dir) {
    console.log(`masters: frozen CSVs in ${dir}`)
    return { itemMasterRows: csv(`${dir}/im.csv`), skuMappingRows: csv(`${dir}/map.csv`), facilityRows: csv(`${dir}/fm.csv`) }
  }
  console.log('masters: BigQuery (same SELECTs as export_to_supabase.mjs)')
  const [itemMasterRows, skuMappingRows, facilityRows] = await Promise.all([q('item master', Q_ITEM), q('sku mapping', Q_MAP), q('facility master', Q_FAC)])
  return { itemMasterRows: plain(itemMasterRows), skuMappingRows: plain(skuMappingRows), facilityRows: plain(facilityRows) }
}

const t0 = Date.now()
if (opt('--day')) {
  const day = opt('--day')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail(`bad --day ${day}`)
  console.log(`rollupInventory on ${DAILY}, ${day}`)
  const snapshotRows = plain(await q('daily snapshot', `SELECT ${SNAP_COLS} FROM \`${DAILY}\` WHERE inventory_date = DATE '${day}' GROUP BY ItemSkuCode, Facility`))
  if (!snapshotRows.length) fail(`no rows for ${day} in ${DAILY}`)
  const { rows, dropped } = rollupInventory({ snapshotRows, ...(await masters(opt('--masters-dir'))) })
  const cache = opt('--cache') ? cacheRows(JSON.parse(readFileSync(opt('--cache'), 'utf8'))) : null
  printFacilityTable(rows, cache)
  if (cache) { const c = compare(rows, cache); console.log(`  master SKU × facility keys ${c.keys}, differing ${c.diffs.length}, display-code-only differences ${c.displayDiff}`); for (const d of c.diffs.slice(0, 20)) console.log(`   ${d.key} mine ${JSON.stringify(d.mine)} cache ${JSON.stringify(d.cache)}`) }
  console.log('  dropped (units):', JSON.stringify(dropped))
} else if (opt('--cache')) {
  const file = opt('--cache')
  const cache = JSON.parse(readFileSync(file, 'utf8'))
  console.log(`rollupInventory vs ${file} (asOf ${cache.asOf}, lastSnapshotUpdated ${cache.lastSnapshotUpdated})`)
  const [snapMod, itemMod, mapMod, facMod] = await Promise.all([SNAP, ITEM, MAP, FAC].map(lastModified))
  const [snapRaw, m] = await Promise.all([q('snapshot', `SELECT ${SNAP_COLS} FROM \`${SNAP}\` GROUP BY ItemSkuCode, Facility`), masters(null)])
  const snapshotRows = plain(snapRaw)
  const maxUpd = snapshotRows.reduce((x, r) => (r.Updated && r.Updated > x ? r.Updated : x), '')
  const { rows } = rollupInventory({ snapshotRows, ...m })
  const c = compare(rows, cacheRows(cache))
  printFacilityTable(rows, cacheRows(cache))
  console.log(`  master SKU × facility keys ${c.keys}, differing ${c.diffs.length}, display-code-only differences ${c.displayDiff}`)
  const iso = ms => new Date(ms).toISOString()
  console.log(`  snapshot built ${iso(snapMod)}, max Updated ${maxUpd || '-'}; item master modified ${iso(itemMod)}, sku mapping ${iso(mapMod)}, facility master ${iso(facMod)}`)
  console.log(`  bytes billed this run: ${billedTotal} (${(billedTotal / 1048576).toFixed(1)} MB), ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  if (c.diffs.length) {
    for (const d of c.diffs.slice(0, 20)) console.log(`   ${d.key} mine ${JSON.stringify(d.mine)} cache ${JSON.stringify(d.cache)}`)
    // The cache was built from Supabase copies made right after this hour's snapshot build. If the
    // snapshot no longer matches the cache, or a master changed after that build, the inputs differ.
    const snapMoved = Date.parse(maxUpd) !== Date.parse(cache.lastSnapshotUpdated) || snapMod > Date.parse(cache.asOf)
    const changed = [['item master', itemMod], ['sku mapping', mapMod], ['facility master', facMod]].filter(([, t]) => t > snapMod).map(([n]) => n)
    if (snapMoved || changed.length) {
      const why = [snapMoved && 'snapshot rebuilt after the cache', changed.length && `${changed.join(', ')} changed after this hour's snapshot build`].filter(Boolean).join('; ')
      console.log(`::warning title=inventory_rollup_parity::SOURCE difference, not a logic difference (${why}). ${c.diffs.length} master SKU × facility rows differ: ${[...new Set(c.diffs.map(d => d.key.split('|')[0]))].slice(0, 30).join(', ')}`)
      process.exit(0)
    }
    fail(`rollupInventory differs from ${file} on ${c.diffs.length} master SKU × facility rows with unchanged inputs: ${c.diffs.slice(0, 10).map(d => d.key).join(', ')}`)
  }
  console.log('  PASS: identical to the cache at master SKU × facility grain')
} else {
  console.log('usage: node scripts/inventory-rollup-parity.mjs --cache public/inv-data-30d.json | --day YYYY-MM-DD [--masters-dir DIR] [--cache FILE]')
  process.exit(1)
}
