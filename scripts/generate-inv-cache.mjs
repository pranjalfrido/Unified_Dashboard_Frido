// Runs in GitHub Actions — fetches all data from Supabase, computes the full
// inventory payload for 7d/15d/30d windows, writes 3 static JSON files to public/.

import pkg from 'pg'
import { stockFreshnessFlag, staleStockMessage } from '../src/inventory/stockFreshness.js'
import { writeFileSync, readFileSync } from 'fs'
import {
  buildFacilityMaps, norm, normSku, cleanLabel, computeRowInventory, isStockFacility,
  stockStatus, requiredStock, rtdLevel, parseLaunchDate, isNewLaunch, isPseudoSku,
  isB2CChannel, isTotalAvgSaleChannel, buildSkuMap,
  resolveMasterSkuKey, sortByLocationOrder,
} from '../api/_inventory_shared.js'
import { getBQ } from '../api/_bq.js'
import { D2C365_SQL, shouldRunD2c365 } from './inv-d2c365.mjs'
import { bestWindowSql, BEST_WINDOW_DAYS } from './inv-bestwindow.mjs'
import { bestWindowAvg } from '../src/inventory/bestWindow.js'

const { Pool } = pkg
const pool = new Pool({
  connectionString: process.env.SUPABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
})

const DEAD_STOCK_DOI = 200, SLOW_MOVING_DOI = 45, SUBCAT_QTY_FLOOR = 50
const STOCK_STATUS_VALUES = ['Critical', 'Low', 'Sufficient', 'Excess', 'Out of Stock', 'Dead / No Sale', 'No Demand']

const db = await pool.connect()

// Avg sale window ends on the last COMPLETE day: max(order_date) - 1. The latest date in the data
// is the current day's partial feed (the aggregated sales report now carries today's sales as they
// land), so including it would drag avg sale / DOI down and show today as "Latest sales".
const { rows: maxDateRows } = await db.query(`SELECT MAX(order_date) AS max_date FROM sales_window`)
const rawMax = maxDateRows[0]?.max_date
const rawMaxStr = rawMax instanceof Date ? rawMax.toISOString().slice(0, 10) : String(rawMax).slice(0, 10)
const endObj = new Date(rawMaxStr + 'T12:00:00Z'); endObj.setDate(endObj.getDate() - 1)
const end = endObj.toISOString().slice(0, 10)
console.log(`Latest sales date in DB: ${rawMaxStr} → using end=${end} (d-1)`)

// Fetch all tables once — reused across all 3 window computations
console.log('Fetching all tables from Supabase in parallel...')
const t0 = Date.now()
const [c1,c2,c3,c4,c5,c6,c7,c8,c9] = await Promise.all([1,2,3,4,5,6,7,8,9].map(() => pool.connect()))
const [r1,r2,r3,r4,r5,r6,r7,r8,r9] = await Promise.all([
  c1.query(`SELECT item_sku_code AS "ItemSkuCode", facility AS "Facility", updated AS "Updated", inventory AS "Inventory", inventory_blocked AS "InventoryBlocked", rtd_invt AS "RtdInvt", raw_invt AS "RawInvt", raw_blocked_invt AS "RawBlockedInvt" FROM inv_snapshot`),
  c2.query(`SELECT final_sku, facility AS "Facility", state, channel, order_date, qty FROM sales_window`),
  c3.query(`SELECT final_sku, last_sale_date, qty_90d FROM sales_90d`),
  c4.query(`SELECT product_code AS "Product_Code", category_name AS "Category_Name", sub_category AS "Sub_category", lead_time AS "Lead_Time", product_source AS "Product_Source", sku_first_sales_date AS "SKU_First_Sales_Date", type AS "Type" FROM item_master`),
  c5.query(`SELECT productid, masterskucode FROM sku_mapping`),
  c6.query(`SELECT sku, available FROM shopify_inv`),
  c7.query(`SELECT facility AS "Facility", facility2 AS "Facility2", location AS "Location", fcs_status_for_invt AS "FCs_Status_for_Invt", facility_type AS "FacilityType", store_location AS "Store_Location" FROM facility_master`),
  c8.query(`SELECT shipping_address_state, region, nearest_wh FROM state_region_nearest_wh`),
  c9.query(`SELECT uniware_channels, unified_channel, unified_channel2, channel_description FROM uc_channel_desc`),
])
;[c1,c2,c3,c4,c5,c6,c7,c8,c9].forEach(c => c.release())
console.log(`Fetched all data in ${Date.now()-t0}ms`)

const invRows = r1.rows, salesRows = r2.rows, lastSaleRows = r3.rows
const itemMasterRows = r4.rows, skuMappingRows = r5.rows, shopifyInvRows = r6.rows
const facilityRows = r7.rows, regionRows = r8.rows, channelRows = r9.rows

const { facilityToLocation, facilityToType, facilityToStatus, facilityToDisplayName, facilityToStoreLocation, stateToNearestWH, channelToDescription } = buildFacilityMaps({ facilityRows, regionRows, channelRows })
const skuMap = buildSkuMap(skuMappingRows)

const liveOnWebsite = new Set()
for (const r of shopifyInvRows) { if (r.sku) liveOnWebsite.add(normSku(r.sku)) }

const itemMaster = new Map()
for (const r of itemMasterRows) {
  if (!r.Product_Code) continue
  if (norm(r.Type) === 'BUNDLE') continue
  if (norm(r.Category_Name) === 'COMBO') continue
  itemMaster.set(normSku(r.Product_Code), {
    category: cleanLabel(r.Category_Name) || 'Uncategorized',
    subCategory: cleanLabel(r.Sub_category) || 'Uncategorized',
    leadTime: parseFloat(r.Lead_Time) || 0,
    productSource: r.Product_Source || null,
    launchDate: parseLaunchDate(r.SKU_First_Sales_Date),
  })
}

let lastSnapshotUpdated = null
for (const row of invRows) {
  const upd = row.Updated?.value || row.Updated
  const ups = upd instanceof Date ? upd.toISOString() : upd
  if (ups && (!lastSnapshotUpdated || ups > lastSnapshotUpdated)) lastSnapshotUpdated = ups
}
// Freshness of the stock data itself (its latest Unicommerce batch), not of this file: the page, NavAI and the
// alerts read stockFreshness to say "stale since <time>" instead of showing stock from a dead feed as current.
const stockFreshness = stockFreshnessFlag(lastSnapshotUpdated)
const staleMsg = staleStockMessage(lastSnapshotUpdated)
if (staleMsg) console.log(`::warning title=Inventory data stale::${staleMsg}`)

const lastSaleBySkuKey = new Map()
for (const r of lastSaleRows) {
  if (isPseudoSku(r.final_sku)) continue
  const { key } = resolveMasterSkuKey(r.final_sku, skuMap)
  if (!key) continue
  const _ld = r.last_sale_date?.value || r.last_sale_date
  const rowDate = _ld instanceof Date ? _ld.toISOString().slice(0,10) : (_ld ? String(_ld).slice(0,10) : null)
  const rowQty = Number(r.qty_90d || 0)
  const existing = lastSaleBySkuKey.get(key)
  if (!existing) { lastSaleBySkuKey.set(key, { lastSaleDate: rowDate, qty90d: rowQty }) }
  else { existing.qty90d += rowQty; if (rowDate && (!existing.lastSaleDate || rowDate > existing.lastSaleDate)) existing.lastSaleDate = rowDate }
}

// 12-month D2C units per SKU (stock-out table rule: 3+ units). One BigQuery scan of ~196 MB, so it is NOT run hourly: only in the
// nightly window (workflow `costgate`, 21:00 UTC) or as a catch-up when the previous value is over 36 h old (see scripts/inv-d2c365.mjs).
// Otherwise the previous file's per-SKU values and stamp are carried forward unchanged. Failure never fails the run.
let d2cBySkuKey = null, d2cAsOf = null
{
  let prev = null
  try { prev = JSON.parse(readFileSync('public/inv-data-30d.json', 'utf8')) } catch { /* no previous file */ }
  const prevAsOf = prev?.d2cUnits365AsOf || null
  const gate = shouldRunD2c365({ nightly: process.env.D2C365_NIGHTLY === 'true', prevAsOf })
  console.log(`d2cUnits365: ${gate.run ? 'running the 12-month query' : 'skipped'} (${gate.reason})`)
  if (gate.run) {
    try {
      const [rows] = await getBQ().query({ query: D2C365_SQL })
      d2cBySkuKey = new Map()
      for (const r of rows) {
        if (isPseudoSku(r.final_sku)) continue
        const { key } = resolveMasterSkuKey(r.final_sku, skuMap)
        if (key) d2cBySkuKey.set(key, (d2cBySkuKey.get(key) || 0) + Number(r.units || 0))
      }
      d2cAsOf = new Date().toISOString()
      console.log(`d2cUnits365: ${d2cBySkuKey.size} SKUs with D2C sales in the last 12 months`)
    } catch (e) { console.warn(`d2cUnits365 query failed, carrying the previous values forward: ${e.message}`) }
  }
  if (!d2cBySkuKey && prevAsOf && Array.isArray(prev?.skus)) {
    d2cBySkuKey = new Map(); d2cAsOf = prevAsOf
    for (const s of prev.skus) if (s.skuKey && s.d2cUnits365 != null) d2cBySkuKey.set(s.skuKey, s.d2cUnits365)
  }
}

// Best-window avg sale per SKU (all channels counted in total avg sale; best average over any run of 7+ days in the last 90 complete days).
// Nightly like d2cUnits365: other hourly runs carry the previous values forward; a failure never fails the run.
const toDateStrEarly = d => { const v = d?.value || d; if (v instanceof Date) return v.toISOString().slice(0,10); return String(v).slice(0,10) }
let bestWinBySkuKey = null, bestWinAsOf = null
{
  let prev = null
  try { prev = JSON.parse(readFileSync('public/inv-data-30d.json', 'utf8')) } catch { /* no previous file */ }
  const prevAsOf = prev?.bestWindowAsOf || null
  const gate = shouldRunD2c365({ nightly: process.env.D2C365_NIGHTLY === 'true', prevAsOf })
  console.log(`bestWindowSale: ${gate.run ? 'running the 90-day query' : 'skipped'} (${gate.reason})`)
  if (gate.run) {
    try {
      const [rows] = await getBQ().query({ query: bestWindowSql(end) })
      const startMs = Date.parse(end + 'T00:00:00Z') - (BEST_WINDOW_DAYS - 1) * 86400000
      const series = new Map()
      for (const r of rows) {
        if (isPseudoSku(r.final_sku) || !isTotalAvgSaleChannel(r.channel, channelToDescription)) continue
        const { key } = resolveMasterSkuKey(r.final_sku, skuMap)
        if (!key) continue
        const ds = toDateStrEarly(r.order_date)
        const idx = Math.round((Date.parse(ds + 'T00:00:00Z') - startMs) / 86400000)
        if (idx < 0 || idx >= BEST_WINDOW_DAYS) continue
        let a = series.get(key); if (!a) { a = new Float64Array(BEST_WINDOW_DAYS); series.set(key, a) }
        a[idx] += Number(r.qty || 0)
      }
      bestWinBySkuKey = new Map()
      for (const [key, a] of series) { const b = bestWindowAvg(a, 7); if (b != null) bestWinBySkuKey.set(key, Math.ceil(b)) }
      bestWinAsOf = new Date().toISOString()
      console.log(`bestWindowSale: ${bestWinBySkuKey.size} SKUs with 7+ days of sales history`)
    } catch (e) { console.warn(`bestWindowSale query failed, carrying the previous values forward: ${e.message}`) }
  }
  if (!bestWinBySkuKey && prevAsOf && Array.isArray(prev?.skus)) {
    bestWinBySkuKey = new Map(); bestWinAsOf = prevAsOf
    for (const s of prev.skus) if (s.skuKey && s.bestWindowSale != null) bestWinBySkuKey.set(s.skuKey, s.bestWindowSale)
  }
}

const baseLiveInvRows = invRows.filter(row => {
  if (isPseudoSku(row.ItemSkuCode)) return false
  if (!isStockFacility(row.Facility, facilityToStatus, facilityToType)) return false
  return true
})

const toDateStr = d => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0,10); return String(d).slice(0,10) }

// Inventory aggregation — keyed by (SKU, Facility), NOT (SKU, Location). A Location (city)
// can host more than one Facility of different Facility Types (e.g. a Regular facility and a
// non-Regular one in the same city) — collapsing to Location here would make the Facility Type
// filter downstream unable to distinguish them, silently including the wrong facility's stock
// whenever "Regular" (or any other type) is selected. Facility Type is carried on each entry so
// it survives into the per-SKU facility breakdown; Location-level rollups for display are
// derived FROM this facility-level data, after any Facility Type filtering has been applied.
const invBySkuFacility = new Map()
for (const row of baseLiveInvRows) {
  const { key, finalSku } = resolveMasterSkuKey(row.ItemSkuCode, skuMap)
  if (!key) continue
  const loc = facilityToLocation.get(row.Facility) || 'Unmapped'
  const facilityType = facilityToType.get(row.Facility) || 'Regular'
  const { totalInventory, rawInvt, rawBlockedInvt, rtdInvt } = computeRowInventory(row)
  const mapKey = `${key}|${row.Facility}`
  if (!invBySkuFacility.has(mapKey)) invBySkuFacility.set(mapKey, { sku: finalSku, skuKey: key, location: loc, facility: row.Facility, facilityType, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0 })
  const acc = invBySkuFacility.get(mapKey)
  acc.totalInvt += totalInventory; acc.rawInvt += rawInvt; acc.rawBlockedInvt += rawBlockedInvt; acc.rtdInvt += rtdInvt
}

// Roll up to (SKU, Location) for the main aggregation path
const invBySkuLoc = new Map()
for (const [, entry] of invBySkuFacility) {
  const mapKey = `${entry.skuKey}|${entry.location}`
  if (!invBySkuLoc.has(mapKey)) invBySkuLoc.set(mapKey, { sku: entry.sku, skuKey: entry.skuKey, location: entry.location, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, facilities: [] })
  const acc = invBySkuLoc.get(mapKey)
  acc.totalInvt += entry.totalInvt; acc.rawInvt += entry.rawInvt; acc.rawBlockedInvt += entry.rawBlockedInvt; acc.rtdInvt += entry.rtdInvt
  acc.facilities.push({ facility: entry.facility, facilityType: entry.facilityType, storeLocation: facilityToStoreLocation.get(entry.facility) || null, totalInvt: entry.totalInvt, rawInvt: entry.rawInvt, rawBlockedInvt: entry.rawBlockedInvt, rtdInvt: entry.rtdInvt })
}

const cleanSalesRowsAll = salesRows.filter(row => !isPseudoSku(row.final_sku))

function computePayload(windowDays) {
  const startDate = new Date(end)
  startDate.setDate(startDate.getDate() - (windowDays - 1))
  const start = startDate.toISOString().slice(0, 10)
  const endDateObj = new Date(end)

  const cleanSalesRows = cleanSalesRowsAll.filter(row => {
    const ds = toDateStr(row.order_date?.value || row.order_date)
    return ds >= start && ds <= end
  })
  console.log(`  [${windowDays}d] Sales rows in range: ${cleanSalesRows.length} (${start} → ${end})`)

  const avgSaleBySkuLoc = new Map()
  const totalAvgSaleBySkuLoc = new Map()
  const allocBySkuLoc = new Map()
  // Company-wide B2C and total avg sale per SKU — counts ALL orders regardless of which WH has
  // inventory. The per-location maps above only accumulate sales at WHs that also have inventory
  // for the SKU, so multi-WH products (e.g. W1 stocked only at PNQ+GGN) dropped orders shipped
  // from other regions, making avgSale lower than the Shopify-only Sales Tab DRR.
  const rawB2CSaleBySkuKey = new Map()
  const rawTotalSaleBySkuKey = new Map()
  for (const row of cleanSalesRows) {
    const { key } = resolveMasterSkuKey(row.final_sku, skuMap)
    if (!key) continue
    const qty = Number(row.qty || 0)
    const isB2C = isB2CChannel(row.channel, channelToDescription)
    const countsTowardTotal = isTotalAvgSaleChannel(row.channel, channelToDescription)
    const nearestWH = stateToNearestWH.get(norm(row.state))
    if (nearestWH) {
      const mapKey = `${key}|${nearestWH}`
      if (countsTowardTotal) totalAvgSaleBySkuLoc.set(mapKey, (totalAvgSaleBySkuLoc.get(mapKey)||0) + qty)
      if (isB2C) avgSaleBySkuLoc.set(mapKey, (avgSaleBySkuLoc.get(mapKey)||0) + qty)
    }
    if (isB2C) rawB2CSaleBySkuKey.set(key, (rawB2CSaleBySkuKey.get(key)||0) + qty)
    if (countsTowardTotal) rawTotalSaleBySkuKey.set(key, (rawTotalSaleBySkuKey.get(key)||0) + qty)
    const facilityLocation = facilityToLocation.get(row.Facility)
    if (countsTowardTotal && facilityLocation) {
      const mapKey = `${key}|${facilityLocation}`
      allocBySkuLoc.set(mapKey, (allocBySkuLoc.get(mapKey)||0) + qty)
    }
  }

  // Facility-level rows: inventory is genuinely per-facility (invBySkuFacility), but sales/
  // allocation are only ever attributed at Location grain (nearest-warehouse-by-state has no
  // facility identity) — so every facility within the same Location shares that Location's
  // avgSale/allocation figures. This is the best granularity the sales data supports; it does
  // NOT affect the Facility Type bug fix, which is about INVENTORY being wrongly pooled across
  // facility types within a location, not about sales attribution.
  const allFacilityKeys = new Set(invBySkuFacility.keys())
  const skuFacilityRows = []
  for (const mapKey of allFacilityKeys) {
    const invEntry = invBySkuFacility.get(mapKey)
    const { skuKey, location: loc, facility, facilityType } = invEntry
    const totalInvt = invEntry.totalInvt || 0
    const rawInvt = invEntry.rawInvt || 0
    const rawBlockedInvt = invEntry.rawBlockedInvt || 0
    const rtdInvt = invEntry.rtdInvt || 0
    const sku = invEntry.sku || skuKey
    const locKey = `${skuKey}|${loc}`
    const rawQty = avgSaleBySkuLoc.get(locKey) || 0
    const avgSale = Math.ceil(rawQty / windowDays)
    const rawTotalQty = totalAvgSaleBySkuLoc.get(locKey) || 0
    const totalAvgSale = Math.ceil(rawTotalQty / windowDays)
    const orderAllocation = (allocBySkuLoc.get(locKey) || 0) / windowDays
    const denominator = Math.ceil(Math.max(avgSale, orderAllocation))
    const doi = totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(totalInvt / denominator) : 0)
    const master = itemMaster.get(skuKey)
    const last90 = lastSaleBySkuKey.get(skuKey)
    const newLaunch = isNewLaunch(master?.launchDate, endDateObj)
    const isDead = totalInvt > 0 && (last90?.qty90d || 0) === 0 && !newLaunch
    skuFacilityRows.push({
      sku, skuKey, location: loc, facility, facilityType,
      category: master?.category || 'Uncategorized',
      subCategory: master?.subCategory || 'Uncategorized',
      totalInvt, rawInvt, rawBlockedInvt, rtdInvt,
      facilities: invEntry?.facilities || [],
      avgSale, rawAvgSaleQty: rawQty, totalAvgSale, rawTotalAvgSaleQty: rawTotalQty,
      orderAllocation, allocationPct: avgSale > 0 ? (orderAllocation/avgSale)*100 : null,
      doi, thirtyDayReq: Math.round(avgSale*30), inventoryShort: Math.round(avgSale*30 - totalInvt),
      rtdLevel: rtdLevel(rtdInvt, avgSale),
      stockStatus: doi == null ? stockStatus(0, avgSale, totalInvt, {isDead}) : stockStatus(doi, avgSale, totalInvt, {isDead}),
      requiredStock: Math.round(requiredStock(avgSale, master?.leadTime||0, master?.productSource||null, totalInvt)),
      leadTime: master?.leadTime || 0, productSource: master?.productSource || null,
      newLaunch, isDead, lastSaleDate: last90?.lastSaleDate || null,
    })
  }
  // skuLocRows: rolled up from facility grain to (SKU, Location) — used below for the
  // company-wide Location cards, which show ALL facility types combined by default. Facility
  // Type filtering (done client-side / in api/inventory.js) operates on skuFacilityRows'
  // `facility`/`facilityType` fields directly, not on this pre-rolled view.
  // doi/stockStatus must be recomputed AFTER totalInvt is fully summed across every facility at
  // this location — spreading them in from whichever facility row happened to be inserted first
  // (the old `{ ...r, totalInvt: 0, ... }` pattern) left them permanently stale against a
  // different facility's totalInvt (often 0, if that facility was seen first), producing rows
  // like totalInvt=90 / doi=0 / stockStatus="Out of Stock" once the real total was summed in.
  const skuLocMap = new Map()
  for (const r of skuFacilityRows) {
    // Same Uncategorized exclusion as locFacilityTypeMap above — skuLocRows (built from this
    // map) feeds both locationMap (Warehouse Health cards' own totalInvt) and rolledSkuMap's
    // locations/facilities arrays, so leaving Uncategorized rows in here would reintroduce the
    // same card-vs-table mismatch even after fixing locFacilityTypeMap on its own.
    if (r.category === 'Uncategorized') continue
    const locKey = `${r.skuKey}|${r.location}`
    // byFacility: one entry per facility contributing to this (sku, location), each carrying
    // its own facilityType — this is what lets a location's SKU-level total be re-split by
    // Facility Type (Warehouse Health cards, Location-Wise pivot). Named distinctly from the
    // unrelated `facilities` field already on `r` (shelf-level detail from invBySkuFacility,
    // not location-siblings) to avoid the two colliding when spread below.
    if (!skuLocMap.has(locKey)) skuLocMap.set(locKey, { ...r, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, byFacility: [] })
    const acc = skuLocMap.get(locKey)
    acc.totalInvt += r.totalInvt; acc.rawInvt += r.rawInvt; acc.rawBlockedInvt += r.rawBlockedInvt; acc.rtdInvt += r.rtdInvt
    acc.byFacility.push({ facility: r.facility, facilityType: r.facilityType, totalInvt: r.totalInvt, rawInvt: r.rawInvt, rawBlockedInvt: r.rawBlockedInvt, rtdInvt: r.rtdInvt })
  }
  // Recompute doi/isDead/stockStatus/rtdLevel/requiredStock/thirtyDayReq/inventoryShort for
  // each (sku, location) using the summed totalInvt — the initial spread from the first
  // facility row can carry a stale totalInvt=0 (and everything derived from it) from whichever
  // facility happened to be inserted first, before the real per-location total was summed in.
  const skuLocRows = [...skuLocMap.values()].map(r => {
    const denominator = Math.ceil(Math.max(r.avgSale, r.orderAllocation))
    const doi = r.totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(r.totalInvt / denominator) : 0)
    const master = itemMaster.get(r.skuKey)
    const last90 = lastSaleBySkuKey.get(r.skuKey)
    const newLaunch = isNewLaunch(master?.launchDate, endDateObj)
    const isDead = r.totalInvt > 0 && (last90?.qty90d || 0) === 0 && !newLaunch
    return {
      ...r, doi, isDead,
      thirtyDayReq: Math.round(r.avgSale * 30), inventoryShort: Math.round(r.avgSale * 30 - r.totalInvt),
      rtdLevel: rtdLevel(r.rtdInvt, r.avgSale),
      stockStatus: doi == null ? stockStatus(0, r.avgSale, r.totalInvt, { isDead }) : stockStatus(doi, r.avgSale, r.totalInvt, { isDead }),
      requiredStock: Math.round(requiredStock(r.avgSale, master?.leadTime || 0, master?.productSource || null, r.totalInvt)),
    }
  })

  const rolledSkuMap = new Map()

  // Seed every item-master SKU (excluding BUNDLE/COMBO — already filtered when itemMaster was
  // built) so that SKUs with no Live-facility inventory row still appear in the table.
  // Sales and inventory fill in below via the same loops as before; anything that stays at
  // zero will show as Out of Stock with its avg sale data still visible.
  for (const [skuKey, master] of itemMaster) {
    if (rolledSkuMap.has(skuKey)) continue
    const last90 = lastSaleBySkuKey.get(skuKey)
    const newLaunch = isNewLaunch(master.launchDate, endDateObj)
    rolledSkuMap.set(skuKey, {
      sku: skuKey, skuKey, category: master.category, subCategory: master.subCategory,
      totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, rawAvgSaleQty: 0, rawTotalAvgSaleQty: 0, orderAllocation: 0,
      leadTime: master.leadTime, productSource: master.productSource, newLaunch, lastSaleDate: last90?.lastSaleDate || null,
      locations: [], facilities: [],
    })
  }

  for (const r of skuFacilityRows) {
    if (!rolledSkuMap.has(r.skuKey)) {
      rolledSkuMap.set(r.skuKey, {
        sku: r.sku, skuKey: r.skuKey, category: r.category, subCategory: r.subCategory,
        totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, rawAvgSaleQty: 0, rawTotalAvgSaleQty: 0, orderAllocation: 0,
        leadTime: r.leadTime, productSource: r.productSource, newLaunch: r.newLaunch, lastSaleDate: r.lastSaleDate,
        locations: [], facilities: [],
      })
    }
    const acc = rolledSkuMap.get(r.skuKey)
    // Use the inventory-row's sku (display code) if the item-master seed left it as skuKey
    if (acc.sku === acc.skuKey && r.sku !== r.skuKey) acc.sku = r.sku
    acc.totalInvt += r.totalInvt; acc.rawInvt += r.rawInvt; acc.rawBlockedInvt += r.rawBlockedInvt; acc.rtdInvt += r.rtdInvt
    // rawAvgSaleQty/rawTotalAvgSaleQty/orderAllocation are Location-grain, not Facility-grain —
    // summing per facility row here would double/triple-count a location with several
    // facilities, since every facility row for that location repeats the SAME location sales
    // figures. Accumulate them once per (sku, location) instead, via skuLocRows below.
    acc.facilities.push({ location: r.location, facility: r.facility, facilityType: r.facilityType, totalInvt: r.totalInvt, rawInvt: r.rawInvt, rawBlockedInvt: r.rawBlockedInvt, rtdInvt: r.rtdInvt })
  }
  for (const r of skuLocRows) {
    const acc = rolledSkuMap.get(r.skuKey)
    if (!acc) continue
    // rawAvgSaleQty/rawTotalAvgSaleQty set below from all-WH maps — only accumulate orderAllocation here
    acc.orderAllocation += r.orderAllocation
    acc.locations.push({ location: r.location, totalInvt: r.totalInvt, rawInvt: r.rawInvt, rawBlockedInvt: r.rawBlockedInvt, rtdInvt: r.rtdInvt, avgSale: r.avgSale, avgSaleAll: Math.ceil(Math.max(r.avgSale, r.orderAllocation)), doi: r.doi, stockStatus: r.stockStatus, facilities: r.byFacility })
  }
  // Set company-wide avg sale from all-WH maps — counts ALL B2C orders per SKU regardless of
  // which WH has inventory, fixing the bug where SKUs stocked only at PNQ+GGN dropped orders
  // from BLR/KOL/HYD/MUM/CHN, making avgSale lower than the Sales Tab DRR.
  for (const [skuKey, acc] of rolledSkuMap) {
    const b2c = rawB2CSaleBySkuKey.get(skuKey) || 0
    const total = rawTotalSaleBySkuKey.get(skuKey) || 0
    acc.rawAvgSaleQty = b2c
    acc.rawTotalAvgSaleQty = total
  }

  let skus = [...rolledSkuMap.values()].map(s => {
    const avgSale = Math.ceil(s.rawAvgSaleQty / windowDays)
    const totalAvgSale = Math.ceil(s.rawTotalAvgSaleQty / windowDays)
    const denominator = Math.ceil(Math.max(avgSale, s.orderAllocation))
    const doi = s.totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(s.totalInvt / denominator) : 0)
    // SKU-wide dead check: no sale ANYWHERE in the trailing 90d and not a recent launch — same
    // rule used at the facility/location grain above (lines 273/349/392). The previous
    // "every location must independently read Dead/No Sale or Out of Stock" rule undercounted:
    // a SKU selling a trickle at just one of several warehouses escaped the dead-stock count
    // entirely, even though most of its inventory was genuinely stagnant elsewhere.
    const skuMaster = itemMaster.get(s.skuKey)
    const skuLast90 = lastSaleBySkuKey.get(s.skuKey)
    const skuNewLaunch = isNewLaunch(skuMaster?.launchDate, endDateObj)
    const isDead = s.totalInvt > 0 && (skuLast90?.qty90d || 0) === 0 && !skuNewLaunch
    const status = doi == null ? stockStatus(0, avgSale, s.totalInvt, {isDead}) : stockStatus(doi, avgSale, s.totalInvt, {isDead})
    const daysSinceLastSale = s.lastSaleDate ? Math.round((endDateObj - new Date(s.lastSaleDate)) / 86400000) : null
    return {
      ...s, avgSale, totalAvgSale, doi, allocationPct: avgSale > 0 ? (s.orderAllocation/avgSale)*100 : null,
      avgSaleAll: denominator, // the per-day demand DOI divides by: max(B2C avg sale, all-channel order allocation)
      ...(bestWinBySkuKey ? { bestWindowSale: bestWinBySkuKey.get(s.skuKey) ?? null } : {}),
      stockStatus: status, isDead, daysSinceLastSale,
      thirtyDayReq: Math.round(avgSale*30), inventoryShort: Math.round(avgSale*30 - s.totalInvt),
      rtdLevel: rtdLevel(s.rtdInvt, avgSale),
      requiredStock: Math.round(requiredStock(avgSale, s.leadTime, s.productSource, s.totalInvt)),
      locations: sortByLocationOrder(s.locations, l => l.location),
      websiteStatus: liveOnWebsite.has(normSku(s.sku)) ? 'Live' : 'Stock Out',
      ...(d2cBySkuKey ? { d2cUnits365: d2cBySkuKey.get(s.skuKey) || 0 } : {}),
    }
  }).sort((a, b) => b.totalInvt - a.totalInvt).filter(s => s.category !== 'Uncategorized')

  const totalInvt = skus.reduce((s,r) => s+r.totalInvt, 0)
  const totalRaw = skus.reduce((s,r) => s+r.rawInvt, 0)
  const totalRawBlocked = skus.reduce((s,r) => s+r.rawBlockedInvt, 0)
  const totalRtd = skus.reduce((s,r) => s+r.rtdInvt, 0)
  const totalAvgSaleB2C = skus.reduce((s,r) => s+r.avgSale, 0)
  const totalAvgSaleAll = skus.reduce((s,r) => s+r.totalAvgSale, 0)
  const compDenom = Math.ceil(Math.max(totalAvgSaleB2C, skus.reduce((s,r) => s+r.orderAllocation, 0)))
  const compDOI = compDenom > 0 ? Math.floor(totalInvt/compDenom) : 0
  const statusCounts = {}
  for (const s of skus) statusCounts[s.stockStatus] = (statusCounts[s.stockStatus]||0)+1
  let dominantStatus = null, dominantCount = -1
  for (const [st,cnt] of Object.entries(statusCounts)) { if (cnt > dominantCount) { dominantStatus = st; dominantCount = cnt } }

  // locationMap is built from the already-filtered `skus` (Uncategorized excluded) so that
  // WH health cards match the KPI tiles and table — previously built from raw skuLocRows,
  // which included Uncategorized SKUs (316 rows / ~30k units at PNQ alone) and made the
  // card totals higher than every other number on the page.
  const categorizedSkuKeys = new Set(skus.map(s => s.skuKey))
  const locationMap = new Map()
  for (const r of skuLocRows) {
    if (!categorizedSkuKeys.has(r.skuKey)) continue
    if (!locationMap.has(r.location)) locationMap.set(r.location, { location: r.location, totalInvt:0, rawInvt:0, rawBlockedInvt:0, rtdInvt:0, rawAvgSaleQty:0, rawTotalAvgSaleQty:0, orderAllocation:0 })
    const acc = locationMap.get(r.location)
    acc.totalInvt+=r.totalInvt; acc.rawInvt+=r.rawInvt; acc.rawBlockedInvt+=r.rawBlockedInvt; acc.rtdInvt+=r.rtdInvt
    acc.rawAvgSaleQty+=r.rawAvgSaleQty; acc.rawTotalAvgSaleQty+=r.rawTotalAvgSaleQty; acc.orderAllocation+=r.orderAllocation
  }
  // byFacilityType: per-location breakdown of inventory by facilityType — used by
  // WhCarousel to show/hide cards when the Regular vs Other Facilities tab is active, and to
  // build a company-wide Facility Type summary. Built from invBySkuFacility (facility grain)
  // so facilityType is available. Uncategorized (no item_master category mapping) SKUs are
  // excluded from `skus` below (the SKU table/KPI tiles) — must be excluded here too, via
  // categorizedSkuKeys, or this Warehouse Health breakdown counts stock the rest of the
  // dashboard hides, producing a card total that doesn't match the KPI tiles/table for the
  // same facility/location (confirmed: 30,748 units / 316 rows at PNQ alone).
  const locFacilityTypeMap = new Map() // location -> Map(facilityType -> {totalInvt,rtdInvt,rawInvt,rawBlockedInvt})
  for (const [, entry] of invBySkuFacility) {
    if (!categorizedSkuKeys.has(entry.skuKey)) continue
    if (!entry.location || entry.location === 'Unmapped') continue
    if (!locFacilityTypeMap.has(entry.location)) locFacilityTypeMap.set(entry.location, new Map())
    const ftMap = locFacilityTypeMap.get(entry.location)
    if (!ftMap.has(entry.facilityType)) ftMap.set(entry.facilityType, { facilityType: entry.facilityType, totalInvt:0, rtdInvt:0, rawInvt:0, rawBlockedInvt:0 })
    const acc = ftMap.get(entry.facilityType)
    acc.totalInvt+=entry.totalInvt; acc.rtdInvt+=entry.rtdInvt; acc.rawInvt+=entry.rawInvt; acc.rawBlockedInvt+=entry.rawBlockedInvt
  }
  const facilityTypeSummary = (() => {
    const m = new Map()
    for (const ftMap of locFacilityTypeMap.values()) {
      for (const r of ftMap.values()) {
        if (!m.has(r.facilityType)) m.set(r.facilityType, { facilityType: r.facilityType, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0 })
        const acc = m.get(r.facilityType)
        acc.totalInvt += r.totalInvt; acc.rawInvt += r.rawInvt; acc.rawBlockedInvt += r.rawBlockedInvt; acc.rtdInvt += r.rtdInvt
      }
    }
    return [...m.values()].sort((a, b) => b.totalInvt - a.totalInvt)
  })()

  const locations = sortByLocationOrder([...locationMap.values()].filter(l => {
    if (l.location === 'Unmapped') return false
    // Exclude locations that have no Regular facility — e.g. DEL only has Frido Store
    // (Frido_00015). Including them would show a WH Health card on the Regular tab with
    // Frido Store inventory, which doesn't belong there.
    const byFacilityType = [...(locFacilityTypeMap.get(l.location)?.values() || [])]
    return byFacilityType.some(f => f.facilityType === 'Regular')
  }).map(l => {
    const avgSale = Math.ceil(l.rawAvgSaleQty/windowDays)
    const totalAvgSale = Math.ceil(l.rawTotalAvgSaleQty/windowDays)
    const denominator = Math.ceil(Math.max(avgSale, l.orderAllocation))
    const doi = l.totalInvt>0 && denominator===0 ? null : (denominator>0 ? Math.floor(l.totalInvt/denominator) : 0)
    const byFacilityType = [...(locFacilityTypeMap.get(l.location)?.values() || [])]
    return { ...l, avgSale, totalAvgSale, doi, allocationPct: totalAvgSale>0?(l.orderAllocation/totalAvgSale)*100:null, stockStatus: doi==null?stockStatus(0,avgSale,l.totalInvt,{}):stockStatus(doi,avgSale,l.totalInvt,{}), byFacilityType }
  }), l => l.location)

  const subCatMap = new Map()
  for (const s of skus) {
    const key = `${s.category}|${s.subCategory}`
    if (!subCatMap.has(key)) subCatMap.set(key, { category: s.category, subCategory: s.subCategory, totalInvt: 0, avgSale: 0, skuList: [] })
    const acc = subCatMap.get(key)
    acc.totalInvt += s.totalInvt; acc.avgSale += s.avgSale; acc.skuList.push(s)
  }
  const subCatRows = [...subCatMap.values()]
    .filter(sc => sc.totalInvt > SUBCAT_QTY_FLOOR && !sc.subCategory?.toLowerCase().startsWith('sparepart'))
    .map(sc => {
      const notBeingSold = sc.avgSale <= 0
      const doi = notBeingSold ? Math.round(sc.totalInvt) : Math.floor(sc.totalInvt / sc.avgSale)
      return {
        category: sc.category, subCategory: sc.subCategory,
        totalInvt: Math.round(sc.totalInvt), avgSale: +sc.avgSale.toFixed(2), doi, notBeingSold,
        skus: sc.skuList.filter(s => s.totalInvt > 0)
          .map(s => ({ sku: s.sku, totalInvt: Math.round(s.totalInvt), avgSale: +s.avgSale.toFixed(2), doi: s.avgSale > 0 ? s.doi : Math.round(s.totalInvt) }))
          .sort((a,b) => b.totalInvt - a.totalInvt),
      }
    })
  const deadStock = subCatRows.filter(sc => (sc.notBeingSold && sc.totalInvt > DEAD_STOCK_DOI) || sc.doi > DEAD_STOCK_DOI).sort((a,b) => b.totalInvt - a.totalInvt)
  const slowMoving = subCatRows.filter(sc => sc.notBeingSold || sc.doi > SLOW_MOVING_DOI).sort((a,b) => b.totalInvt - a.totalInvt)
  const leadTimeRisk = skus.filter(s => s.productSource && s.productSource !== 'Inhouse' && s.leadTime>0 && s.doi!=null && s.totalInvt>0 && s.doi<=s.leadTime+10)
    .map(s => ({ sku: s.sku, category: s.category, leadTime: s.leadTime, productSource: s.productSource, doi: s.doi, stockStatus: s.stockStatus, avgSale: s.avgSale }))
    .sort((a,b) => (a.doi-a.leadTime)-(b.doi-b.leadTime)).slice(0, 20)

  const liveFacilities = [...facilityToStatus.keys()].filter(f => isStockFacility(f, facilityToStatus, facilityToType))
  const filterOptions = {
    categories: [...new Set(skus.map(s=>s.category))].sort(),
    subCategories: [...new Set(skus.map(s=>s.subCategory))].sort(),
    locations: sortByLocationOrder([...new Set(liveFacilities.map(f=>facilityToLocation.get(f)).filter(Boolean))]),
    stockStatuses: STOCK_STATUS_VALUES,
    rtdLevels: ['Low','Sufficient'],
    facilityTypes: [...new Set(liveFacilities.map(f=>facilityToType.get(f)))].sort(),
    facilities: liveFacilities.map(f => ({ facility:f, displayName:facilityToDisplayName.get(f)||f, location:facilityToLocation.get(f), facilityType:facilityToType.get(f), storeLocation:facilityToStoreLocation.get(f)||null })).sort((a,b)=>a.location.localeCompare(b.location)||a.facility.localeCompare(b.facility)),
    productIds: skus.map(s=>({sku:s.sku, category:s.category})).sort((a,b)=>a.sku.localeCompare(b.sku)),
  }
  const pivotLocations = sortByLocationOrder([...new Set(skus.flatMap(s=>s.locations.map(l=>l.location)))])
  const pivotRows = skus.map(s => ({
    sku: s.sku, category: s.category, subCategory: s.subCategory,
    totalInvt: Math.round(s.totalInvt), avgSale: s.avgSale,
    // byFacilityType per location cell — same reasoning as Warehouse Health's byFacilityType
    // above: inventory can be split by facility type (each facility carries its own type),
    // avgSale cannot (only attributed at Location grain), so a facility-type filter swaps in
    // just the inventory total for that cell, leaving avgSale as the location's own value.
    byLocation: Object.fromEntries(s.locations.map(l=>[l.location,{
      totalInvt:Math.round(l.totalInvt), avgSale:l.avgSale,
      byFacilityType: (l.facilities||[]).reduce((acc,f)=>{
        acc[f.facilityType] = (acc[f.facilityType]||0) + (f.totalInvt||0)
        return acc
      }, {}),
    }])),
  }))

  return {
    asOf: new Date().toISOString(), avgSaleWindowDays: windowDays,
    ...(d2cAsOf ? { d2cUnits365AsOf: d2cAsOf } : {}),
    ...(bestWinAsOf ? { bestWindowAsOf: bestWinAsOf } : {}),
    avgSaleWindow: { start, end },
    lastSalesDateConsidered: end, lastSnapshotUpdated, stockFreshness,
    summary: {
      totalInvt: Math.round(totalInvt), rawInvt: Math.round(totalRaw), rawBlockedInvt: Math.round(totalRawBlocked),
      rtdInvt: Math.round(totalRtd), avgSale: Math.round(totalAvgSaleB2C), avgSaleB2C: Math.round(totalAvgSaleB2C),
      totalAvgSale: Math.round(totalAvgSaleAll), doi: compDOI, stockStatus: dominantStatus, skuCount: skus.length,
      criticalLowCount: skus.filter(s=>s.stockStatus==='Critical'||s.stockStatus==='Low').length,
      // SKU-level isDead (no sale in trailing 90d), NOT the deadStock array below (a separate
      // sub-category-level DOI>200 rollup used only by the "Dead Stock Sub-categories" table) —
      // using the sub-category definition here previously made this KPI tile disagree with the
      // "Dead / No Sale" bucket in statusBreakdown for the exact same cached data (49/235K vs
      // 250/50K units), and disagreed with src/InventoryPage.jsx's OWN filtered-view recompute
      // (which already used isDead), so the number would silently change definition the moment
      // any filter was touched. Both consumers of this tile now agree unconditionally.
      deadStockCount: skus.filter(s=>s.isDead).length, deadStockUnits: skus.filter(s=>s.isDead).reduce((s,r)=>s+r.totalInvt,0),
    },
    statusBreakdown: Object.entries(statusCounts).map(([status,count])=>({status,count})),
    locations, facilityTypeSummary, leadTimeRisk, deadStock, slowMoving,
    pivot: { locations: pivotLocations, rows: pivotRows },
    filterOptions, skus,
  }
}

for (const days of [7, 15, 30]) {
  console.log(`\nComputing ${days}d window...`)
  const payload = computePayload(days)
  const json = JSON.stringify(payload)
  writeFileSync(`public/inv-data-${days}d.json`, json)
  console.log(`Written public/inv-data-${days}d.json — ${(json.length/1024).toFixed(0)}KB, ${payload.skus.length} SKUs`)
}

db.release()
await pool.end()
