import { getBQ } from './_bq.js'
import { getPool } from './_db.js'
import { stockFreshnessFlag } from '../src/inventory/stockFreshness.js'
import {
  buildFacilityMaps, norm, normSku, cleanLabel, computeRowInventory, isStockFacility,
  stockStatus, requiredStock, rtdLevel, parseLaunchDate, isNewLaunch, isPseudoSku, REORDER_POINT_DOI,
  isB2CChannel, isTotalAvgSaleChannel, buildSkuMap, resolveMasterSkuKey, sortByLocationOrder,
} from './_inventory_shared.js'

const DEAD_STOCK_WINDOW_DAYS = 90

// Module-level caches — survive across requests on the same warm Vercel instance.
// Static reference tables (item master, SKU mapping, Shopify) cached 24h.
// Dynamic hourly tables (snapshot, sales) cached 60 min to match BQ scheduled refresh.
const _cache = {}
const TTL_1H  = 60 * 60 * 1000
const TTL_24H = 24 * 60 * 60 * 1000

async function cachedQuery(key, ttl, fn) {
  const now = Date.now()
  if (_cache[key] && now - _cache[key].at < ttl) return _cache[key].data
  const data = await fn()
  _cache[key] = { data, at: now }
  return data
}
// Avg Sale anchors to the latest date that actually has sales data, not the requested
// `end` — the pipeline can lag by a day or more, and a same-day/partial row would
// otherwise silently drag the average down. Extra days are fetched beyond the requested
// range so that anchor-date search always has enough history to fall back through.
const SALES_LOOKBACK_BUFFER_DAYS = 5
// Fixed enum of every possible stockStatus() output — see _inventory_shared.js — kept static
// so the Stock Status slicer always offers every option regardless of other active filters.
const STOCK_STATUS_VALUES = ['Critical', 'Low', 'Sufficient', 'Excess', 'Out of Stock', 'Dead / No Sale', 'No Demand']

function matchesMulti(value, filterCsv) {
  if (!filterCsv) return true
  const vals = filterCsv.split(',').map(v => v.trim()).filter(Boolean)
  return vals.length === 0 || vals.includes(value)
}
function splitCsv(v) {
  return v ? v.split(',').map(x => x.trim()).filter(Boolean) : null
}

const INV_CACHE_TTL_MS = 55 * 60 * 1000 // 55 minutes

async function getInvCache(db, key) {
  try {
    const { rows } = await db.query(`SELECT payload, created_at FROM inv_cache WHERE cache_key = $1`, [key])
    if (!rows.length) return null
    if (Date.now() - new Date(rows[0].created_at).getTime() > INV_CACHE_TTL_MS) return null
    return rows[0].payload
  } catch { return null }
}

async function setInvCache(db, key, payload) {
  try {
    await db.query(`INSERT INTO inv_cache(cache_key, payload, created_at) VALUES($1,$2,NOW()) ON CONFLICT(cache_key) DO UPDATE SET payload=EXCLUDED.payload, created_at=NOW()`, [key, JSON.stringify(payload)])
  } catch (e) { console.warn('inv_cache write failed:', e.message) }
}

export default async function inventoryHandler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  // Historical inventory (admin only, reads production.inventory_daily_page). Loaded only inside this branch, so
  // nothing in that module (or its imports) is evaluated for any other request: the default path stays as before.
  // GET (?mode=history&kind=...) so the browser can cache the answer (Cache-Control: private); POST still accepted.
  const historyGet = req.method === 'GET' && req.query && req.query.mode === 'history'
  if (req.method !== 'POST' && !historyGet) return res.status(405).json({ error: 'Method not allowed' })
  if (historyGet || (req.body && req.body.mode === 'history')) {
    let historyHandler
    try { ({ default: historyHandler } = await import('./_inventoryHistory.js')) } catch (e) {
      console.error('[inventory] history module failed to load:', e.message)
      return res.status(500).json({ error: 'History unavailable' })
    }
    return historyHandler(req, res)
  }

  const {
    start, end, category, subCategory, location, facility, facilityType,
    stockStatus: stockStatusFilter, productId, rtdLevel: rtdLevelFilter, avgSaleWindowDays,
  } = req.body
  if (!start || !end) return res.status(400).json({ error: 'Missing start or end date' })

  const db = getPool()
  // Cache key covers everything that affects computation (attribute filters are re-applied from cached skus)
  // inv2: payload gained facilities / byFacilityType (Regular-only views) — don't serve older entries
  const cacheKey = `inv2|${start}|${end}|${location||''}|${facility||''}|${facilityType||''}|${avgSaleWindowDays||7}`
  const cached = await getInvCache(db, cacheKey)
  if (cached) {
    const slimLoc = l => ({ location: l.location, totalInvt: l.totalInvt, rawInvt: l.rawInvt, rawBlockedInvt: l.rawBlockedInvt, rtdInvt: l.rtdInvt, avgSale: l.avgSale, doi: l.doi, stockStatus: l.stockStatus })
    return res.json({ ...cached, skus: cached.skus.map(s => ({ ...s, locations: s.locations?.map(slimLoc) })) })
  }
  // Avg Sale / Allocation % now average over the literal [start, end] request range (see
  // `daysInRange` below) so they're directly comparable to Sales & Allocation's own Fill %,
  // which is computed the same way. avgSaleWindowDaysVal no longer sizes that averaging
  // window — it only pads how far back the sales fetch reaches, so the sidebar's 7/15/30d
  // toggle still has SOME effect (a larger value fetches more history) but no longer
  // controls the averaging period itself.
  const avgSaleWindowDaysVal = Math.max(1, Math.min(90, parseInt(avgSaleWindowDays, 10) || 7))

  try {
    const [invRows, salesRows, lastSaleRows, itemMasterRows, skuMappingRows, shopifyInvRows, facilityRows, regionRows, channelRows] = await Promise.all([
      cachedQuery('inv',     TTL_1H,  async () => { const { rows } = await db.query(`SELECT item_sku_code AS "ItemSkuCode", facility AS "Facility", updated AS "Updated", inventory AS "Inventory", inventory_blocked AS "InventoryBlocked", rtd_invt AS "RtdInvt", raw_invt AS "RawInvt", raw_blocked_invt AS "RawBlockedInvt" FROM inv_snapshot`); return rows }),
      cachedQuery('sales',   TTL_1H,  async () => { const { rows } = await db.query(`SELECT final_sku, facility AS "Facility", state, channel, order_date, qty FROM sales_window`); return rows }),
      cachedQuery('last90',  TTL_1H,  async () => { const { rows } = await db.query(`SELECT final_sku, last_sale_date, qty_90d FROM sales_90d`); return rows }),
      cachedQuery('master',  TTL_24H, async () => { const { rows } = await db.query(`SELECT product_code AS "Product_Code", category_name AS "Category_Name", sub_category AS "Sub_category", lead_time AS "Lead_Time", product_source AS "Product_Source", sku_first_sales_date AS "SKU_First_Sales_Date", type AS "Type" FROM item_master`); return rows }),
      cachedQuery('skumap',  TTL_24H, async () => { const { rows } = await db.query(`SELECT productid, masterskucode FROM sku_mapping`); return rows }),
      cachedQuery('shopify', TTL_24H, async () => { const { rows } = await db.query(`SELECT sku, available FROM shopify_inv`); return rows }),
      cachedQuery('facility_master', TTL_24H, async () => { const { rows } = await db.query(`SELECT facility AS "Facility", facility2 AS "Facility2", location AS "Location", fcs_status_for_invt AS "FCs_Status_for_Invt", facility_type AS "FacilityType", store_location AS "Store_Location" FROM facility_master`); return rows }),
      cachedQuery('state_region',   TTL_24H, async () => { const { rows } = await db.query(`SELECT shipping_address_state, region, nearest_wh FROM state_region_nearest_wh`); return rows }),
      cachedQuery('channel_desc',   TTL_24H, async () => { const { rows } = await db.query(`SELECT uniware_channels, unified_channel, unified_channel2, channel_description FROM uc_channel_desc`); return rows }),
    ])

    const { facilityToLocation, facilityToType, facilityToStatus, facilityToDisplayName, stateToNearestWH, channelToDescription } = buildFacilityMaps({ facilityRows, regionRows, channelRows })

    const daysInRange = Math.max(1, Math.round((new Date(end) - new Date(start)) / 86400000) + 1)
    const endDate = new Date(end)

    const skuMap = buildSkuMap(skuMappingRows)

    // ── Website Status lookup — normalized SKU -> live on Shopify (available > 0 in
    // at least one store), keyed the same way as the item master/SKU rollup below. ──
    const liveOnWebsite = new Set()
    for (const r of shopifyInvRows) {
      if (!r.sku) continue
      liveOnWebsite.add(normSku(r.sku))
    }

    // ── Item master lookup, keyed by normalized SKU ──────────────────────────
    const itemMaster = new Map()
    for (const r of itemMasterRows) {
      if (!r.Product_Code) continue
      // Bundles are multi-component kits, not physical stock at the component level —
      // this dashboard reports simple/component-level SKUs only. "Combo" is a bundle-only
      // category (kept as a belt-and-suspenders exclusion alongside the Type check).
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

    // ── Last snapshot update — completely slicer-independent, computed off the raw
    // inventory rows before any facility/location/attribute filter is applied. ──
    let lastSnapshotUpdated = null
    for (const row of invRows) {
      const upd = row.Updated?.value || row.Updated
      if (upd && (!lastSnapshotUpdated || upd > lastSnapshotUpdated)) lastSnapshotUpdated = upd
    }

    // ── Last-sale-in-90d lookup (dead stock detection, independent of selected range) ──
    // Dead stock detection from pre-computed 90d table
    const lastSaleBySkuKey = new Map()
    for (const r of lastSaleRows) {
      if (isPseudoSku(r.final_sku)) continue
      const { key } = resolveMasterSkuKey(r.final_sku, skuMap)
      if (!key) continue
      const _ld = r.last_sale_date?.value || r.last_sale_date
      const rowDate = _ld instanceof Date ? _ld.toISOString().slice(0, 10) : (_ld ? String(_ld).slice(0, 10) : null)
      const rowQty = Number(r.qty_90d || 0)
      const existing = lastSaleBySkuKey.get(key)
      if (!existing) {
        lastSaleBySkuKey.set(key, { lastSaleDate: rowDate, qty90d: rowQty })
      } else {
        existing.qty90d += rowQty
        if (rowDate && (!existing.lastSaleDate || rowDate > existing.lastSaleDate)) existing.lastSaleDate = rowDate
      }
    }

    // ── Facility-level filters (always applied — these scope which physical stock counts at all) ──
    // "Not Live" facilities hold virtual/non-operational inventory and never count, regardless
    // of any slicer. Facility/FacilityType slicers narrow this further. Location is handled
    // separately below because the pivot table needs a location-unfiltered pass too.
    const facilityFilterVals = splitCsv(facility)
    const facilityTypeFilterVals = splitCsv(facilityType)
    const baseLiveInvRows = invRows.filter(row => {
      if (isPseudoSku(row.ItemSkuCode)) return false
      if (!isStockFacility(row.Facility, facilityToStatus, facilityToType)) return false
      if (facilityFilterVals && !facilityFilterVals.includes(row.Facility)) return false
      if (facilityTypeFilterVals && !facilityTypeFilterVals.includes(facilityToType.get(row.Facility))) return false
      return true
    })
    const cleanSalesRowsUnanchored = salesRows.filter(row => !isPseudoSku(row.final_sku))

    let maxSalesDate = null
    for (const row of cleanSalesRowsUnanchored) {
      const d = row.order_date?.value || row.order_date
      const ds = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)
      if (ds && (!maxSalesDate || ds > maxSalesDate)) maxSalesDate = ds
    }

    // ── Avg Sale window ───────────────────────────────────────────────────────
    // Uses the literal requested [start, end] range directly — this is what makes
    // Warehouse Health's Allocation %/Avg Sale numbers comparable to Sales & Allocation's
    // own Fill % (both now computed over the same selected date range, kept in sync from
    // the frontend — see InventoryPage.jsx). Trade-off: if the range includes a day the
    // pipeline hasn't fully landed yet, that partial day can drag the average down — no
    // longer auto-excluded via anchoring to the latest complete sales date, as before.
    const cleanSalesRows = cleanSalesRowsUnanchored.filter(row => {
      const d = row.order_date?.value || row.order_date
      const ds = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)
      return ds >= start && ds <= end
    })

    const locationFilterVals = splitCsv(location)

    // ── Core aggregation, parameterized so it can run with or without the location filter ──
    // (the pivot table needs every location visible regardless of what's selected in the slicer).
    function aggregate({ respectLocationFilter }) {
      const liveInvRows = respectLocationFilter && locationFilterVals
        ? baseLiveInvRows.filter(row => locationFilterVals.includes(facilityToLocation.get(row.Facility) || 'Unmapped'))
        : baseLiveInvRows

      // Key by (SKU, Facility) so facilityType filter is applied at the right grain,
      // then roll up to (SKU, Location) for display. Per-facility data is kept on
      // each location entry so the client can re-aggregate when filtering by facilityType.
      const invBySkuFacility = new Map()
      let lastUpdated = null
      for (const row of liveInvRows) {
        const { key, finalSku } = resolveMasterSkuKey(row.ItemSkuCode, skuMap)
        if (!key) continue
        const loc = facilityToLocation.get(row.Facility) || 'Unmapped'
        const facilityType = facilityToType.get(row.Facility) || 'Regular'
        const { totalInventory, rawInvt, rawBlockedInvt, rtdInvt } = computeRowInventory(row)
        const mapKey = `${key}|${row.Facility}`
        if (!invBySkuFacility.has(mapKey)) {
          invBySkuFacility.set(mapKey, { sku: finalSku, skuKey: key, facility: row.Facility, facilityType, location: loc, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0 })
        }
        const acc = invBySkuFacility.get(mapKey)
        acc.totalInvt += totalInventory
        acc.rawInvt += rawInvt
        acc.rawBlockedInvt += rawBlockedInvt
        acc.rtdInvt += rtdInvt
        const upd = row.Updated?.value || row.Updated
        if (upd && (!lastUpdated || upd > lastUpdated)) lastUpdated = upd
      }

      const invBySkuLoc = new Map()
      for (const [, entry] of invBySkuFacility) {
        const mapKey = `${entry.skuKey}|${entry.location}`
        if (!invBySkuLoc.has(mapKey)) {
          invBySkuLoc.set(mapKey, { sku: entry.sku, skuKey: entry.skuKey, location: entry.location, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, facilities: [] })
        }
        const acc = invBySkuLoc.get(mapKey)
        acc.totalInvt += entry.totalInvt
        acc.rawInvt += entry.rawInvt
        acc.rawBlockedInvt += entry.rawBlockedInvt
        acc.rtdInvt += entry.rtdInvt
        acc.facilities.push({ facility: entry.facility, facilityType: entry.facilityType, totalInvt: entry.totalInvt, rawInvt: entry.rawInvt, rawBlockedInvt: entry.rawBlockedInvt, rtdInvt: entry.rtdInvt })
      }

      // ── Sales: Avg_Sale (region-based, B2C-only — drives every downstream calc) ──
      // and a separate all-channel total (B2C+B2B+POs) kept only for the "Total Avg Sale" KPI —
      // and Order_Allocation (facility-based, all channels).
      const avgSaleBySkuLoc = new Map() // B2C-only — the primary "avg sale" used everywhere
      // "All channels" here means B2C Order + B2B Order + Purchase Order only — real demand
      // channels, not every uniware_channels value. Stock transfer/Ignore/Custom (e.g. VAS,
      // which maps to "Ignore") aren't sales and must not inflate this figure.
      const totalAvgSaleBySkuLoc = new Map()
      const allocBySkuLoc = new Map()
      for (const row of cleanSalesRows) {
        const { key } = resolveMasterSkuKey(row.final_sku, skuMap)
        if (!key) continue
        const qty = Number(row.qty || 0)
        const isB2C = isB2CChannel(row.channel, channelToDescription)
        const countsTowardTotal = isTotalAvgSaleChannel(row.channel, channelToDescription)

        const nearestWH = stateToNearestWH.get(norm(row.state))
        if (nearestWH && (!respectLocationFilter || !locationFilterVals || locationFilterVals.includes(nearestWH))) {
          const mapKey = `${key}|${nearestWH}`
          if (countsTowardTotal) totalAvgSaleBySkuLoc.set(mapKey, (totalAvgSaleBySkuLoc.get(mapKey) || 0) + qty)
          if (isB2C) avgSaleBySkuLoc.set(mapKey, (avgSaleBySkuLoc.get(mapKey) || 0) + qty)
        }

        // Gated by countsTowardTotal (real B2C/B2B/PO demand only) so this matches Sales &
        // Allocation's facilityAllocation.qty exactly — previously ungated, so Stock
        // transfer/Ignore/Custom rows (e.g. inter-warehouse transfers) inflated a
        // receiving location's allocation far beyond its actual customer-order fulfillment.
        const facilityLocation = facilityToLocation.get(row.Facility)
        if (countsTowardTotal && facilityLocation && (!respectLocationFilter || !locationFilterVals || locationFilterVals.includes(facilityLocation))) {
          const mapKey = `${key}|${facilityLocation}`
          allocBySkuLoc.set(mapKey, (allocBySkuLoc.get(mapKey) || 0) + qty)
        }
      }

      // ── Merge into SKU x Location rows ───────────────────────────────────────
      const allKeys = new Set([...invBySkuLoc.keys(), ...avgSaleBySkuLoc.keys(), ...totalAvgSaleBySkuLoc.keys(), ...allocBySkuLoc.keys()])
      const skuLocRows = []
      for (const mapKey of allKeys) {
        const [skuKey, loc] = mapKey.split('|')
        const invEntry = invBySkuLoc.get(mapKey)
        const totalInvt = invEntry?.totalInvt || 0
        const rawInvt = invEntry?.rawInvt || 0
        const rawBlockedInvt = invEntry?.rawBlockedInvt || 0
        const rtdInvt = invEntry?.rtdInvt || 0
        const sku = invEntry?.sku || skuKey

        // avgSale is B2C-only — the basis for every DOI/status/required-stock calc below.
        // Raw (unrounded) qty is carried alongside so roll-ups (SKU-level, location-level)
        // can sum the RAW totals and round once, rather than summing already-rounded
        // per-location averages — summing rounded values compounds ceil() error upward
        // (e.g. 7 locations each rounded up by <1 unit adds up to +7, not +1).
        const rawQty = avgSaleBySkuLoc.get(mapKey) || 0
        const avgSale = Math.ceil(rawQty / daysInRange)
        const rawTotalQty = totalAvgSaleBySkuLoc.get(mapKey) || 0
        const totalAvgSale = Math.ceil(rawTotalQty / daysInRange)
        const orderAllocation = (allocBySkuLoc.get(mapKey) || 0) / daysInRange
        const denominator = Math.ceil(Math.max(avgSale, orderAllocation))
        const doi = totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(totalInvt / denominator) : 0)
        const thirtyDayReq = Math.round(avgSale * 30)
        const inventoryShort = Math.round(thirtyDayReq - totalInvt)
        // Allocation % — actual order allocation to this facility ÷ actual regional (B2C) sale,
        // same definition as the Warehouse Health cards — but here at SKU × location grain, so it
        // reads as "is this SKU over/under-allocated at this specific location."
        const allocationPct = avgSale > 0 ? (orderAllocation / avgSale) * 100 : null

        const master = itemMaster.get(skuKey)
        const leadTime = master?.leadTime || 0
        const productSource = master?.productSource || null

        const last90 = lastSaleBySkuKey.get(skuKey)
        const newLaunch = isNewLaunch(master?.launchDate, endDate)
        const isDead = totalInvt > 0 && (last90?.qty90d || 0) === 0 && !newLaunch

        skuLocRows.push({
          sku, skuKey, location: loc,
          category: master?.category || 'Uncategorized',
          subCategory: master?.subCategory || 'Uncategorized',
          totalInvt, rawInvt, rawBlockedInvt, rtdInvt,
          facilities: invEntry?.facilities || [],
          avgSale, rawAvgSaleQty: rawQty, totalAvgSale, rawTotalAvgSaleQty: rawTotalQty, orderAllocation, allocationPct,
          doi, thirtyDayReq, inventoryShort,
          rtdLevel: rtdLevel(rtdInvt, avgSale),
          stockStatus: doi == null ? stockStatus(0, avgSale, totalInvt, { isDead }) : stockStatus(doi, avgSale, totalInvt, { isDead }),
          requiredStock: Math.round(requiredStock(avgSale, leadTime, productSource, totalInvt)),
          leadTime, productSource, newLaunch, isDead,
          lastSaleDate: last90?.lastSaleDate || null,
        })
      }

      // ── Roll up to SKU level (across whichever locations survived the filter) ──
      const rolledSkuMap = new Map()
      for (const r of skuLocRows) {
        if (!rolledSkuMap.has(r.skuKey)) {
          rolledSkuMap.set(r.skuKey, {
            sku: r.sku, skuKey: r.skuKey, category: r.category, subCategory: r.subCategory,
            totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, rawAvgSaleQty: 0, rawTotalAvgSaleQty: 0, orderAllocation: 0,
            leadTime: r.leadTime, productSource: r.productSource, newLaunch: r.newLaunch,
            lastSaleDate: r.lastSaleDate,
            locations: [],
          })
        }
        const acc = rolledSkuMap.get(r.skuKey)
        acc.totalInvt += r.totalInvt
        acc.rawInvt += r.rawInvt
        acc.rawBlockedInvt += r.rawBlockedInvt
        acc.rtdInvt += r.rtdInvt
        // Sum the RAW (unrounded) qty across locations, not the per-location rounded
        // avgSale/totalAvgSale — see the rawAvgSaleQty comment above skuLocRows.push(...).
        acc.rawAvgSaleQty += r.rawAvgSaleQty
        acc.rawTotalAvgSaleQty += r.rawTotalAvgSaleQty
        acc.orderAllocation += r.orderAllocation
        acc.locations.push({
          location: r.location, totalInvt: r.totalInvt, rawInvt: r.rawInvt, rawBlockedInvt: r.rawBlockedInvt, rtdInvt: r.rtdInvt,
          avgSale: r.avgSale, doi: r.doi, stockStatus: r.stockStatus, facilities: r.facilities,
        })
      }

      let rolled = [...rolledSkuMap.values()].map(s => {
        const avgSale = Math.ceil(s.rawAvgSaleQty / daysInRange)
        const totalAvgSale = Math.ceil(s.rawTotalAvgSaleQty / daysInRange)
        const denominator = Math.ceil(Math.max(avgSale, s.orderAllocation))
        const doi = s.totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(s.totalInvt / denominator) : 0)
        const isDead = s.totalInvt > 0 && !s.locations.some(l => l.stockStatus !== 'Dead / No Sale' && l.stockStatus !== 'Out of Stock') && s.locations.some(l => l.stockStatus === 'Dead / No Sale')
        const status = doi == null ? stockStatus(0, avgSale, s.totalInvt, { isDead }) : stockStatus(doi, avgSale, s.totalInvt, { isDead })
        const daysSinceLastSale = s.lastSaleDate ? Math.round((endDate - new Date(s.lastSaleDate)) / 86400000) : null
        const thirtyDayReq = Math.round(avgSale * 30)
        const inventoryShort = Math.round(thirtyDayReq - s.totalInvt)
        // Blended allocation % across every location this SKU sits in — mirrors DOI's
        // rolled-up-vs-per-location split (see acc.locations above for the per-location figure).
        const allocationPct = avgSale > 0 ? (s.orderAllocation / avgSale) * 100 : null
        return {
          ...s,
          avgSale, totalAvgSale,
          doi, allocationPct, stockStatus: status, isDead, daysSinceLastSale,
          thirtyDayReq, inventoryShort,
          rtdLevel: rtdLevel(s.rtdInvt, avgSale),
          requiredStock: Math.round(requiredStock(avgSale, s.leadTime, s.productSource, s.totalInvt)),
          locations: sortByLocationOrder(s.locations, l => l.location),
          // Flat per-facility list (with location), same shape as scripts/generate-inv-cache.mjs —
          // the client sums only Regular facilities from it for the Regular view (KPIs, Inventory
          // Detail). Without it the client falls back to s.locations, which counts every facility type.
          facilities: s.locations.flatMap(l => (l.facilities || []).map(f => ({ location: l.location, ...f }))),
          // Website Status — Live if this SKU shows available > 0 on Shopify (either
          // store); Stock Out otherwise, including SKUs Shopify doesn't carry at all.
          websiteStatus: liveOnWebsite.has(normSku(s.sku)) ? 'Live' : 'Stock Out',
        }
      }).sort((a, b) => b.totalInvt - a.totalInvt)

      // Drop SKUs with no item-master match ("Uncategorized") — not real, identifiable products.
      rolled = rolled.filter(s => s.category !== 'Uncategorized')

      return { skus: rolled, skuLocRows, lastUpdated }
    }

    // Run aggregate once (without location filter) — pivot needs all locations and
    // the location slicer is rarely used. skuLocRows carry per-location data so the
    // location-filtered KPIs/locations grid are derived from them below without a second pass.
    const unscoped = aggregate({ respectLocationFilter: false })
    let skus = unscoped.skus
    const skuLocRows = unscoped.skuLocRows

    // ── Filter option lists, computed BEFORE attribute filters are applied, so dropdowns don't shrink ──
    const liveFacilities = [...facilityToStatus.keys()].filter(f => isStockFacility(f, facilityToStatus, facilityToType))
    const filterOptions = {
      categories: [...new Set(skus.map(s => s.category))].sort(),
      subCategories: [...new Set(skus.map(s => s.subCategory))].sort(),
      // Locations/stock statuses are filter CRITERIA lists, not "what's left after filtering" —
      // derived from all live facilities (unaffected by the Facility/Facility Type slicers), the
      // same way facilities/facilityTypes already are, so selecting one slicer doesn't blank out another.
      locations: sortByLocationOrder([...new Set(liveFacilities.map(f => facilityToLocation.get(f)).filter(Boolean))]),
      stockStatuses: STOCK_STATUS_VALUES,
      rtdLevels: ['Low', 'Sufficient'],
      facilityTypes: [...new Set(liveFacilities.map(f => facilityToType.get(f)))].sort(),
      facilities: liveFacilities.map(f => ({
        facility: f,
        displayName: facilityToDisplayName.get(f) || f,
        location: facilityToLocation.get(f),
        facilityType: facilityToType.get(f),
      })).sort((a, b) => a.location.localeCompare(b.location) || a.facility.localeCompare(b.facility)),
      productIds: skus.map(s => ({ sku: s.sku, category: s.category })).sort((a, b) => a.sku.localeCompare(b.sku)),
    }

    const allSkus = skus

    // Every downstream view (Location tiles, Warehouse Health, status breakdown) must
    // reflect these same attribute filters — scope skuLocRows to the SKUs that survived
    // and apply the location filter in JS (aggregate now runs once without it).
    const survivingSkuKeys = new Set(skus.map(s => s.skuKey))
    const scopedSkuLocRows = skuLocRows.filter(r =>
      survivingSkuKeys.has(r.skuKey) &&
      (!locationFilterVals || locationFilterVals.includes(r.location))
    )

    // ── Summary KPIs ──────────────────────────────────────────────────────────
    const totalInvt = skus.reduce((sum, s) => sum + s.totalInvt, 0)
    const totalRaw = skus.reduce((sum, s) => sum + s.rawInvt, 0)
    const totalRawBlocked = skus.reduce((sum, s) => sum + s.rawBlockedInvt, 0)
    const totalRtd = skus.reduce((sum, s) => sum + s.rtdInvt, 0)
    const totalAvgSaleB2C = skus.reduce((sum, s) => sum + s.avgSale, 0)
    const totalAvgSaleAllChannels = skus.reduce((sum, s) => sum + s.totalAvgSale, 0)
    const companyDenominator = Math.ceil(Math.max(totalAvgSaleB2C, skus.reduce((sum, s) => sum + s.orderAllocation, 0)))
    const companyDOI = companyDenominator > 0 ? Math.floor(totalInvt / companyDenominator) : 0

    const statusCounts = {}
    for (const s of skus) statusCounts[s.stockStatus] = (statusCounts[s.stockStatus] || 0) + 1
    // Dominant/aggregate stock-health status across the whole brand — the most common
    // status among currently-filtered SKUs (B2C-avg-sale basis, per the KPI's corner note).
    let dominantStatus = null, dominantCount = -1
    for (const [status, count] of Object.entries(statusCounts)) {
      if (count > dominantCount) { dominantStatus = status; dominantCount = count }
    }

    // ── Per-location rollup (for the warehouse health grid + Location tiles) ──
    // Scoped to the exact same SKU set as the main table (category/subCategory/
    // stockStatus/rtdLevel/productId filters all apply here too).
    const locationMap = new Map()
    for (const r of scopedSkuLocRows) {
      if (!locationMap.has(r.location)) locationMap.set(r.location, { location: r.location, totalInvt: 0, rawInvt: 0, rawBlockedInvt: 0, rtdInvt: 0, rawAvgSaleQty: 0, rawTotalAvgSaleQty: 0, orderAllocation: 0 })
      const acc = locationMap.get(r.location)
      acc.totalInvt += r.totalInvt
      acc.rawInvt += r.rawInvt
      acc.rawBlockedInvt += r.rawBlockedInvt
      acc.rtdInvt += r.rtdInvt
      // Sum RAW qty across every SKU at this location, not each SKU's already-rounded
      // avgSale/totalAvgSale — same reasoning as the SKU roll-up above.
      acc.rawAvgSaleQty += r.rawAvgSaleQty
      acc.rawTotalAvgSaleQty += r.rawTotalAvgSaleQty
      acc.orderAllocation += r.orderAllocation
    }
    // byFacilityType: per-location inventory by facility type, as in scripts/generate-inv-cache.mjs —
    // the Warehouse Health cards show only the Regular part on the Regular view.
    const locFacilityTypeMap = new Map() // location -> Map(facilityType -> totals)
    for (const r of scopedSkuLocRows) {
      if (!r.location || r.location === 'Unmapped') continue
      if (!locFacilityTypeMap.has(r.location)) locFacilityTypeMap.set(r.location, new Map())
      const ftMap = locFacilityTypeMap.get(r.location)
      for (const f of r.facilities || []) {
        if (!ftMap.has(f.facilityType)) ftMap.set(f.facilityType, { facilityType: f.facilityType, totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0 })
        const acc = ftMap.get(f.facilityType)
        acc.totalInvt += f.totalInvt; acc.rtdInvt += f.rtdInvt; acc.rawInvt += f.rawInvt; acc.rawBlockedInvt += f.rawBlockedInvt
      }
    }
    const locations = sortByLocationOrder([...locationMap.values()].filter(l => {
      if (l.location === 'Unmapped') return false
      // Exclude locations that have no Regular facility — e.g. DEL only has a Frido Store.
      return [...(locFacilityTypeMap.get(l.location)?.values() || [])].some(f => f.facilityType === 'Regular')
    }).map(l => {
      const avgSale = Math.ceil(l.rawAvgSaleQty / daysInRange)
      const totalAvgSale = Math.ceil(l.rawTotalAvgSaleQty / daysInRange)
      const denominator = Math.ceil(Math.max(avgSale, l.orderAllocation))
      const doi = l.totalInvt > 0 && denominator === 0 ? null : (denominator > 0 ? Math.floor(l.totalInvt / denominator) : 0)
      // Allocation % — actual order allocation to this facility ÷ regional demand across ALL
      // sales types (matches Sales & Allocation page's Fill % = allocation ÷ sales, which also
      // counts B2C+B2B+PO demand, not B2C-only).
      const allocationPct = totalAvgSale > 0 ? (l.orderAllocation / totalAvgSale) * 100 : null
      const byFacilityType = [...(locFacilityTypeMap.get(l.location)?.values() || [])]
      return { ...l, avgSale, totalAvgSale, doi, allocationPct, stockStatus: doi == null ? stockStatus(0, avgSale, l.totalInvt, {}) : stockStatus(doi, avgSale, l.totalInvt, {}), byFacilityType }
    }), l => l.location)

    // ── Lead-time risk: imported/outsourced SKUs with low DOI ─────────────────
    const leadTimeRisk = skus
      .filter(s => s.productSource && s.productSource !== 'Inhouse' && s.leadTime > 0 && s.doi != null && s.totalInvt > 0)
      .map(s => ({ sku: s.sku, category: s.category, leadTime: s.leadTime, productSource: s.productSource, doi: s.doi, stockStatus: s.stockStatus, avgSale: s.avgSale }))
      .filter(s => s.doi <= s.leadTime + 10)
      .sort((a, b) => (a.doi - a.leadTime) - (b.doi - b.leadTime))
      .slice(0, 20)

    // ── Slow-moving / Dead stock: rolled up to sub-category, expandable to SKU ──
    // Sub-category DOI = blended totalInvt / avgSale across the sub-category. When
    // avgSale is 0 (not being sold), there's no meaningful days-of-inventory number —
    // per product decision, DOI is shown as the total inventory qty itself in that case,
    // and the row automatically qualifies for both lists (an unsold SKU is both slow-moving
    // and dead stock candidate) as long as it clears the qty floor.
    const SLOW_MOVING_DOI = 45
    const DEAD_STOCK_DOI = 200
    const SUBCAT_QTY_FLOOR = 50

    const subCatMap = new Map() // key: category|subCategory
    for (const s of skus) {
      const key = `${s.category}|${s.subCategory}`
      if (!subCatMap.has(key)) subCatMap.set(key, { category: s.category, subCategory: s.subCategory, totalInvt: 0, avgSale: 0, skus: [] })
      const acc = subCatMap.get(key)
      acc.totalInvt += s.totalInvt
      acc.avgSale += s.avgSale
      acc.skus.push(s)
    }
    const subCatRows = [...subCatMap.values()]
      .filter(sc => sc.totalInvt > SUBCAT_QTY_FLOOR)
      // Sparepart sub-categories aren't real sellable stock (chair/mobility spare parts) —
      // excluded from Slow-Moving/Dead Stock only, not the main Inventory Detail table.
      .filter(sc => !sc.subCategory?.toLowerCase().startsWith('sparepart'))
      .map(sc => {
        const notBeingSold = sc.avgSale <= 0
        const doi = notBeingSold ? Math.round(sc.totalInvt) : Math.floor(sc.totalInvt / sc.avgSale)
        return {
          category: sc.category, subCategory: sc.subCategory,
          totalInvt: Math.round(sc.totalInvt), avgSale: +sc.avgSale.toFixed(2), doi, notBeingSold,
          skus: sc.skus
            .filter(s => s.totalInvt > 0)
            .map(s => ({
              sku: s.sku, totalInvt: Math.round(s.totalInvt), avgSale: +s.avgSale.toFixed(2),
              doi: s.avgSale > 0 ? s.doi : Math.round(s.totalInvt),
            }))
            .sort((a, b) => b.totalInvt - a.totalInvt),
        }
      })

    const slowMoving = subCatRows
      .filter(sc => sc.notBeingSold || sc.doi > SLOW_MOVING_DOI)
      .sort((a, b) => b.totalInvt - a.totalInvt)
    // Dead stock: either selling so slowly that 200+ days of stock remain, OR completely
    // stalled (zero sales) with stock above the same 200-unit threshold — both paths use
    // the same DEAD_STOCK_DOI number so a "not being sold" row can't qualify with a much
    // smaller stock level than a merely-slow-moving one would need.
    const deadStock = subCatRows
      .filter(sc => (sc.notBeingSold && sc.totalInvt > DEAD_STOCK_DOI) || sc.doi > DEAD_STOCK_DOI)
      .sort((a, b) => b.totalInvt - a.totalInvt)

    // ── Pivot: Category > Sub-category > SKU rows, Location columns ──────────
    // Always reflects every location, regardless of the Location slicer — built from a
    // second aggregation pass that skips the location filter but keeps every other one
    // (facility, facilityType, category, subCategory, productId, stockStatus, rtdLevel)
    // in sync with the main table.
    let pivotSkus = unscoped.skus
    if (category) pivotSkus = pivotSkus.filter(s => matchesMulti(s.category, category))
    if (subCategory) pivotSkus = pivotSkus.filter(s => matchesMulti(s.subCategory, subCategory))
    if (stockStatusFilter) pivotSkus = pivotSkus.filter(s => matchesMulti(s.stockStatus, stockStatusFilter))
    if (rtdLevelFilter) pivotSkus = pivotSkus.filter(s => matchesMulti(s.rtdLevel, rtdLevelFilter))
    if (productId) pivotSkus = pivotSkus.filter(s => matchesMulti(s.sku, productId))

    const pivotLocations = sortByLocationOrder([...new Set(pivotSkus.flatMap(s => s.locations.map(l => l.location)))])
    const pivotRows = pivotSkus.map(s => ({
      sku: s.sku, category: s.category, subCategory: s.subCategory,
      totalInvt: Math.round(s.totalInvt), avgSale: s.avgSale,
      // byFacilityType per cell (inventory only; avgSale is location-grain), as in the static cache
      byLocation: Object.fromEntries(s.locations.map(l => [l.location, {
        totalInvt: Math.round(l.totalInvt), avgSale: l.avgSale,
        byFacilityType: (l.facilities || []).reduce((acc, f) => { acc[f.facilityType] = (acc[f.facilityType] || 0) + (f.totalInvt || 0); return acc }, {}),
      }])),
    }))

    const payload = {
      asOf: lastSnapshotUpdated,
      lastSnapshotUpdated, stockFreshness: stockFreshnessFlag(lastSnapshotUpdated),
      lastSalesDate: maxSalesDate,
      // Last COMPLETE day (max - 1): maxSalesDate is today's partial feed. The page's
      // "Latest sales" label and its first range auto-correction read this field.
      lastSalesDateConsidered: maxSalesDate
        ? new Date(new Date(String(maxSalesDate).slice(0, 10) + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10)
        : null,
      avgSaleWindowDays: avgSaleWindowDaysVal,
      avgSaleWindow: { start, end },
      dateRange: { start, end, days: daysInRange },
      deadStockWindowDays: DEAD_STOCK_WINDOW_DAYS,
      reorderPointDoi: REORDER_POINT_DOI,
      filterOptions,
      summary: {
        totalInvt: Math.round(totalInvt),
        rawInvt: Math.round(totalRaw),
        rawBlockedInvt: Math.round(totalRawBlocked),
        rtdInvt: Math.round(totalRtd),
        avgSale: Math.round(totalAvgSaleB2C),
        avgSaleB2C: Math.round(totalAvgSaleB2C),
        totalAvgSale: Math.round(totalAvgSaleAllChannels),
        doi: companyDOI,
        stockStatus: dominantStatus,
        skuCount: skus.length,
        criticalLowCount: skus.filter(s => s.stockStatus === 'Critical' || s.stockStatus === 'Low').length,
        // SKU-level isDead (no sale in trailing 90d) — matches statusBreakdown's "Dead / No Sale"
        // bucket and src/InventoryPage.jsx's client-side filtered recompute. deadStock (below) is
        // a separate sub-category-level DOI>200 rollup used only by its own detail table — using
        // it here previously made this KPI tile disagree with everything else that shows a
        // "dead stock" count for the same data.
        deadStockCount: skus.filter(s => s.isDead).length,
        deadStockUnits: skus.filter(s => s.isDead).reduce((s, r) => s + r.totalInvt, 0),
      },
      statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      locations,
      leadTimeRisk,
      deadStock,
      slowMoving,
      pivot: { locations: pivotLocations, rows: pivotRows },
      skus,
    }
    // Cache full data; send slimmed sku.locations over the wire (saves ~850KB)
    setInvCache(db, cacheKey, { ...payload, skus: allSkus })
    const slimLoc = l => ({ location: l.location, totalInvt: l.totalInvt, rawInvt: l.rawInvt, rawBlockedInvt: l.rawBlockedInvt, rtdInvt: l.rtdInvt, avgSale: l.avgSale, doi: l.doi, stockStatus: l.stockStatus })
    res.json({ ...payload, skus: skus.map(s => ({ ...s, locations: s.locations?.map(slimLoc) })) })
  } catch (e) {
    console.error('[inventory]', e.message)
    res.status(500).json({ error: e.message })
  }
}
