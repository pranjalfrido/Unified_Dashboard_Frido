import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(__dirname, 'data')

// Fixed display order for warehouse locations — used everywhere a location list is
// rendered (Warehouse Health cards, sidebar tiles, pivot table columns, per-SKU location
// rows, facility allocation list) so the same location always sits in the same spot
// regardless of which metric that view happens to sort by.
export const LOCATION_ORDER = ['PNQ', 'GGN', 'BLR', 'MUM', 'KOL', 'HYD', 'CHN']
export function sortByLocationOrder(items, getLocation = x => x) {
  return [...items].sort((a, b) => {
    const ia = LOCATION_ORDER.indexOf(getLocation(a))
    const ib = LOCATION_ORDER.indexOf(getLocation(b))
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
  })
}

// ── Reference lookups ────────────────────────────────────────────────────
// Sourced from BigQuery `inventory_sales_allocation` (facility_master, state_region_nearest_wh,
// uc_channel_desc). Run `npm run refresh-ref-data` (scripts/refresh-ref-data.mjs) to pull
// fresh rows from BQ and update the api/data/ JSON snapshots. Callers with a live DB
// connection (generate-inv-cache.mjs, api/inventory.js) should query Supabase and pass the rows
// in directly. loadRefData() below reads the local JSON snapshot in api/data/ as a fallback.
let _facilityRows, _channelRows, _regionRows
export function loadRefData() {
  if (!_facilityRows) _facilityRows = JSON.parse(readFileSync(join(DATA_DIR, 'facility_master.json'), 'utf8'))
  if (!_channelRows) _channelRows = JSON.parse(readFileSync(join(DATA_DIR, 'channel_desc.json'), 'utf8'))
  if (!_regionRows) _regionRows = JSON.parse(readFileSync(join(DATA_DIR, 'state_region_wh.json'), 'utf8'))
  return { facilityRows: _facilityRows, channelRows: _channelRows, regionRows: _regionRows }
}

export function buildFacilityMaps(refRows) {
  const { facilityRows, regionRows, channelRows } = refRows || loadRefData()
  const facilityToLocation = new Map()
  const facilityToType = new Map()
  const facilityToStatus = new Map()
  const facilityToDisplayName = new Map()
  // Store_Location: human-readable neighborhood/area name for a store (e.g. "Bangalore
  // Whitefield" for facility code "Bangalore-Whitefield-DS") — populated for Dark Store/Frido
  // Store/Internal Store facilities, not Regular/3PL ones. Used wherever a store needs a
  // recognizable name instead of its raw facility code (e.g. the Other Facilities store search).
  const facilityToStoreLocation = new Map()
  const locationToFacilities = new Map()
  for (const r of facilityRows) {
    if (!r.Facility || !r.Location) continue
    facilityToLocation.set(r.Facility, r.Location)
    facilityToType.set(r.Facility, r.FacilityType || 'Regular')
    facilityToStatus.set(r.Facility, r.FCs_Status_for_Invt || r['FCs Status for Invt'] || 'Not Live')
    facilityToDisplayName.set(r.Facility, r.Facility2 || r.Facility)
    if (r.Store_Location) facilityToStoreLocation.set(r.Facility, r.Store_Location)
    if (!locationToFacilities.has(r.Location)) locationToFacilities.set(r.Location, [])
    locationToFacilities.get(r.Location).push(r.Facility)
  }
  const stateToNearestWH = new Map()
  const stateToRegion = new Map()
  for (const r of regionRows) {
    if (!r.shipping_address_state) continue
    stateToNearestWH.set(norm(r.shipping_address_state), r.nearest_wh)
    stateToRegion.set(norm(r.shipping_address_state), r.region)
  }
  // Derive Location -> Region by majority vote across states that route there
  const locationRegionVotes = new Map()
  for (const r of regionRows) {
    if (!r.nearest_wh || !r.region) continue
    if (!locationRegionVotes.has(r.nearest_wh)) locationRegionVotes.set(r.nearest_wh, new Map())
    const votes = locationRegionVotes.get(r.nearest_wh)
    votes.set(r.region, (votes.get(r.region) || 0) + 1)
  }
  const locationToRegion = new Map()
  for (const [loc, votes] of locationRegionVotes) {
    let best = null, bestCount = -1
    for (const [region, count] of votes) if (count > bestCount) { best = region; bestCount = count }
    locationToRegion.set(loc, best)
  }
  // channel code -> unified channel name
  const channelToUnified = new Map()
  // channel code -> unified_channel2 (coarser grouping — e.g. Amazon/Others/Flipkart/B2B —
  // used for the channel-wise sales bar chart, distinct from the finer unified_channel)
  const channelToUnified2 = new Map()
  // channel code -> channel_description (Purchase Order / Stock transfer / B2C Order / B2B Order / Ignore / Custom)
  const channelToDescription = new Map()
  for (const r of channelRows) {
    if (!r.uniware_channels) continue
    channelToUnified.set(norm(r.uniware_channels), r.unified_channel || r.uniware_channels)
    channelToUnified2.set(norm(r.uniware_channels), r.unified_channel2 || null)
    channelToDescription.set(norm(r.uniware_channels), r.channel_description || null)
  }
  return { facilityToLocation, facilityToType, facilityToStatus, facilityToDisplayName, facilityToStoreLocation, locationToFacilities, stateToNearestWH, stateToRegion, locationToRegion, channelToUnified, channelToUnified2, channelToDescription }
}

// A sales row counts toward "B2C" avg sale if its channel_description is exactly
// "B2C Order" — OR if the channel doesn't appear in the channel_desc reference sheet at
// all (~7% of rows: real marketplace/D2C channels like AVC, Amazon Easyship/Flex/Now,
// Flipkart, Myntra that just haven't been added to the mapping sheet yet). Excluding
// them entirely understated Avg Sale; since these are genuine sales, not test/internal
// data, counting them in is the safer default. Only channels EXPLICITLY mapped to a
// non-B2C description (B2B Order, Purchase Order, Stock transfer, Ignore, Custom) are
// excluded from B2C.
export const isB2CChannel = (channel, channelToDescription) => {
  const desc = channelToDescription.get(norm(channel))
  return desc === 'B2C Order' || desc === undefined
}

// "Total Avg Sale" (the all-channel KPI, distinct from the B2C-only figure that drives
// DOI) counts real demand channels — B2C Order, B2B Order, Purchase Order — plus any
// channel unmapped in the reference sheet (same reasoning as isB2CChannel above).
// Channels explicitly mapped to Stock transfer/Ignore/Custom (e.g. VAS, which maps to
// "Ignore") are still excluded — those are known non-sale channels, not just unmapped.
// Sales Type classification (B2C / B2B / Purchase Order) — same "unmapped = B2C" default
// as isB2CChannel above, but returns the actual bucket label instead of a boolean, for use
// as both a filter value and a row classifier. Stock transfer/Ignore/Custom channels
// return null — not a sale, excluded from every sales calculation regardless of filter.
const SALES_TYPE_LABELS = new Set(['B2C Order', 'B2B Order', 'Purchase Order'])
export const salesTypeFor = (channel, channelToDescription) => {
  const desc = channelToDescription.get(norm(channel))
  if (desc === undefined) return 'B2C Order'
  return SALES_TYPE_LABELS.has(desc) ? desc : null
}

const TOTAL_AVG_SALE_CHANNEL_DESCRIPTIONS = new Set(['B2C Order', 'B2B Order', 'Purchase Order'])
export const isTotalAvgSaleChannel = (channel, channelToDescription) => {
  const desc = channelToDescription.get(norm(channel))
  return TOTAL_AVG_SALE_CHANNEL_DESCRIPTIONS.has(desc) || desc === undefined
}

export const norm = s => (s == null ? '' : String(s).trim().toUpperCase())
export const normSku = s => norm(s).replace(/[\s_]+/g, '')
// Trims whitespace-only variants of the same label (e.g. "Footwear" vs "Footwear ")
// so they don't fragment into duplicate rows in charts/tables.
export const cleanLabel = s => (s == null ? '' : String(s).trim())

// Final_SKU parsing — cut at whichever comes first: the first underscore, or a
// hyphen-prefixed "-RAW"/"-raw" segment; else keep the full string. Trailing
// underscores become spaces, then trimmed. Two independent cut points (not "cut
// before RAW anywhere in the string") because inward-time naming inconsistently
// uses either separator — taking whichever is earliest handles both without
// over-truncating codes where the real product code itself contains an underscore
// segment before a later "_RAW_"/"_PO.." suffix (e.g. "FR-CBS-BL1_COVER_RAW_PO165").
export function parseFinalSku(itemSkuCode) {
  const sku = String(itemSkuCode || '')
  const underscorePos = sku.indexOf('_')
  const rawHyphenMatch = /-raw/i.exec(sku)
  const rawHyphenPos = rawHyphenMatch ? rawHyphenMatch.index : -1
  let cutPos = sku.length
  if (underscorePos >= 0) cutPos = Math.min(cutPos, underscorePos)
  if (rawHyphenPos >= 0) cutPos = Math.min(cutPos, rawHyphenPos)
  const base = sku.slice(0, cutPos)
  return base.replace(/_/g, ' ').trim()
}

// ── ProductId → Master SKU mapping ───────────────────────────────────────────
// Duplicate/alias SKUs get created at inward time (e.g. FR-EHP-G1 inwarded as a
// stand-in for FR-IMP-EHP1) — the productid_sku_mapping sheet is the source of
// truth for "these are really the same product." Every SKU-bearing query must
// resolve through this BEFORE the item-master lookup, or a duplicate's stock/sales
// sit under a key the item master doesn't recognize and silently vanish as
// "Uncategorized" instead of rolling into the real product's totals.
export function buildSkuMap(mappingRows) {
  const map = new Map()
  for (const r of mappingRows) {
    const productId = normSku(r.productid)
    const masterSku = normSku(r.masterskucode)
    if (!productId || !masterSku) continue
    map.set(productId, masterSku)
  }
  return map
}

// Resolves a raw ItemSkuCode/final_sku through parseFinalSku, then through the
// productid→masterskucode map — falling back to the parsed code itself when no
// mapping row exists (most SKUs aren't duplicated and map to themselves).
export function resolveMasterSkuKey(rawSkuCode, skuMap) {
  const finalSku = parseFinalSku(rawSkuCode)
  const key = normSku(finalSku)
  if (!key) return { key, finalSku }
  const mapped = skuMap.get(key)
  return mapped ? { key: mapped, finalSku: mapped } : { key, finalSku }
}

// Pack_Qty — digits after "PO"/"P0" (letter-O or zero, case-insensitive), tolerating an
// optional underscore/space between the marker and the number (seen in the data as
// "_PO25", "_PO_25", "_P0_40"); default 1.
export function parsePackQty(itemSkuCode) {
  const sku = String(itemSkuCode || '')
  const match = /P[O0][_\s]*(\d+)/i.exec(sku)
  if (!match) return 1
  const qty = parseInt(match[1], 10)
  return Number.isFinite(qty) && qty > 0 ? qty : 1
}

// "RAW" plus its recurring inward-time typo variants "RW"/"RWA" — matched only as a
// standalone hyphen/underscore-delimited segment (e.g. "-RW", "_RW_", "-RWA") so real
// product codes that merely contain "RW" as part of a longer token (color/size suffixes
// like "-RW1", or unrelated codes like "SCRW") aren't misclassified as raw material.
export const isRawSkuText = sku => {
  const s = String(sku || '').toUpperCase()
  if (s.includes('RAW')) return true
  return /[_-]RWA?(?=[_-]|$)/.test(s)
}

// Pseudo-SKUs (coupon/gift-card/administrative codes like COUP1000, COUP500, DFA...)
// are not physical stock and must be excluded from every inventory computation.
export const isPseudoSku = sku => {
  const s = String(sku || '').toUpperCase()
  return s.includes('COUP') || s.includes('DFA')
}

// Total Inventory / Raw_Inventory / RTD_Inventory — mirrors the 3 calculated columns.
// The query supplying `row` must already be deduplicated to one row per (ItemSkuCode,
// Facility) — taking the latest by Updated/_daton_batch_runtime — and must select
// Inventory_st/InventoryBlocked_st (cast to numeric, aliased to the base names) —
// those are where live data actually is on this table today. See api/inventory.js.
//
// Vadgaon_OPS is a special case: its RTD/Raw/Raw-Blocked split is computed upstream (in
// refresh_inventory_snapshot_hourly.mjs) directly from Shelfwise shelf names — any shelf
// containing "RTD" is RTD (RTD-RACK-* included — RTD wins the tie), any shelf containing
// "RACK" (and not "RTD") is Raw, with its GOOD_INVENTORY quantity going to RawInvt and its
// blocked quantity going to RawBlockedInvt (PKG/RTN/QC-prefixed shelves are deliberately
// excluded entirely from Vadgaon_OPS, unlike every other facility). Total = RTD + Raw +
// Raw Blocked, same as every other facility. Those pre-computed sums arrive as
// row.RtdInvt/row.RawInvt/row.RawBlockedInvt and are used as-is here — the pack-qty/
// raw-SKU-text heuristic below does not apply to this facility.
// Frido_Sudhawadi (RTD / RAW shelves) and Vadgaon_Mobility (RTD / RAW shelves, DEFAULT and
// RESERVE shelves ignored) use the same pre-computed columns.
// Stock is counted from Regular + Live facilities only (10-Dec-2026): the inventory source
// (V5 shelfwise) carries no Dark Store / Frido Store stock, and Inventory Health shows Regular
// facilities only — so every stock total (Inventory Health, Sales Allocation dead stock, Inward,
// weekly review, alerts) uses this one rule and shows the same number.
export const isStockFacility = (facility, facilityToStatus, facilityToType) =>
  facilityToStatus.get(facility) === 'Live' && (facilityToType.get(facility) || 'Regular') === 'Regular'

export const SHELF_SPLIT_FACILITIES = new Set(['Vadgaon_OPS', 'Frido_Sudhawadi', 'Vadgaon_Mobility'])
export function computeRowInventory(row) {
  if (SHELF_SPLIT_FACILITIES.has(row.Facility)) {
    const rtdInvt = Number(row.RtdInvt || 0)
    const rawInvt = Number(row.RawInvt || 0)
    const rawBlockedInvt = Number(row.RawBlockedInvt || 0)
    return { totalInventory: rtdInvt + rawInvt + rawBlockedInvt, rawInvt, rawBlockedInvt, rtdInvt, packQty: 1 }
  }

  const inv2 = Number(row.Inventory || 0)
  const blocked2 = Number(row.InventoryBlocked || 0)
  const packQty = parsePackQty(row.ItemSkuCode)
  const isRawCategory = isRawSkuText(row.ItemSkuCode) || String(row.ItemSkuCode || '').toLowerCase() === 'raw'
  // Available and blocked are both scaled by Pack_Qty for raw SKUs (a "_RAW_PO24" row is a
  // carton count, so 73 cartons of 24 = 1,752 real units — and the same applies to blocked
  // cartons). Reported to callers separately so "Blocked Raw Inventory" isn't folded into RAW.
  //
  // NOTE (21-Sept-2026): a live Hexalog_GGN2 Shelfwise export appeared to show _RAW_PO##/
  // _PKG_PO## row Quantity values already summed to real per-shelf units without needing this
  // multiplication (see git history around 19-Sept for that trace) — scaling was removed for
  // ~2 days on that basis, then explicitly restored per direct instruction. Kept as-is here;
  // if this needs revisiting, re ­trace against a fresh live export rather than assuming
  // either direction.
  const isRawFacilityRow = row.Facility === 'myfrido-Vadgaon_ITEM' || packQty > 1 || isRawCategory

  if (isRawFacilityRow) {
    // Raw rows: scale both available and blocked by Pack_Qty
    const rawInvt = packQty * inv2
    const rawBlockedInvt = packQty * blocked2
    return { totalInventory: rawInvt + rawBlockedInvt, rawInvt, rawBlockedInvt, rtdInvt: 0, packQty }
  } else {
    // RTD is available inventory only — InventoryBlocked is never counted as RTD (blocked
    // stock isn't ready-to-dispatch by definition). Blocked units are reported as rawBlockedInvt
    // so they appear in the RAW BLOCKED column rather than silently inflating totalInventory.
    return { totalInventory: inv2 + blocked2, rawInvt: 0, rawBlockedInvt: blocked2, rtdInvt: inv2, packQty }
  }
}

// RTD Level — matches the original PBIX RTDLevelFilter: RTD_Invt ÷ Avg_Sale < 2 → "Low", else "Sufficient".
export function rtdLevel(rtdInvt, avgSale) {
  if (avgSale === 0) return rtdInvt > 0 ? 'Sufficient' : 'Low'
  return rtdInvt / avgSale < 2 ? 'Low' : 'Sufficient'
}

// ── Stock status (roadmap v2 thresholds — simple, configurable-later bands) ──
// Critical <= 2d, Low 2-15d, Sufficient 15-45d, Excess > 45d.
// "Dead / No Sale" overrides all of the above when there's been no sale in the
// trailing dead-stock window (default 90d) and the SKU isn't a recent launch.
export const DOI_BANDS = { critical: 2, low: 15, sufficient: 45 }
export const REORDER_POINT_DOI = 15 // matches the Low/Sufficient boundary

export function stockStatus(doi, avgSale, invt, { isDead = false } = {}) {
  if (invt === 0) return 'Out of Stock'
  if (isDead) return 'Dead / No Sale'
  if (avgSale === 0) return 'No Demand'
  if (doi <= DOI_BANDS.critical) return 'Critical'
  if (doi <= DOI_BANDS.low) return 'Low'
  if (doi <= DOI_BANDS.sufficient) return 'Sufficient'
  return 'Excess'
}

export function requiredStock(avgSale, leadTime, productSource, totalInvt) {
  const bufferDays = productSource === 'Outsourced' ? 35 : productSource === 'Imported' ? 45 : 30
  const bufferStock = avgSale * bufferDays
  const ltRequirement = avgSale * (leadTime || 0)
  return bufferStock + ltRequirement - totalInvt
}

// ── Launch date parsing (item_master.SKU_First_Sales_Date; "NaT" = missing) ──
export function parseLaunchDate(raw) {
  if (!raw || raw === 'NaT') return null
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
}

export function isNewLaunch(launchDate, asOfDate, windowDays = 90) {
  if (!launchDate) return false
  const diffDays = (asOfDate - launchDate) / 86400000
  return diffDays >= 0 && diffDays <= windowDays
}

// ── rollupInventory — Inventory Health's stock numbers at master SKU × facility grain ─────────
// One function so Historical Inventory (and later, if switched, the Health cache itself) can
// produce Health's numbers from any snapshot. It repeats generate-inv-cache.mjs's inventory steps
// exactly, using only the helpers above: drop pseudo SKUs → keep Regular + Live facilities
// (isStockFacility) → resolve to the master SKU (resolveMasterSkuKey) → split each row
// (computeRowInventory) → sum per master SKU × facility → keep only SKUs Health keeps (in the item
// master, not BUNDLE/COMBO, category not blank/'Uncategorized'). Pure: no I/O, nothing at load.
// Inputs use the same column names generate-inv-cache.mjs selects from Supabase:
//   snapshotRows   { ItemSkuCode, Facility, Inventory, InventoryBlocked, RtdInvt, RawInvt, RawBlockedInvt }
//   itemMasterRows { Product_Code, Category_Name, Sub_category, Type }
//   skuMappingRows { productid, masterskucode }
//   facilityRows   facility master rows, as buildFacilityMaps reads them
// Returns { rows, dropped }: rows = [{ facility, location, masterSku, sku, category, subCategory,
// rtd, raw, rawBlocked, total }] (sku = display code, as Health shows it); dropped = per-facility
// units left out, by reason (pseudo, noKey, notInItemMaster, blankCategory), for diagnosis.
// BUNDLE/COMBO SKUs count as notInItemMaster, as they do in Health.
export function rollupInventory({ snapshotRows, itemMasterRows, skuMappingRows, facilityRows }) {
  const { facilityToLocation, facilityToType, facilityToStatus } = buildFacilityMaps({ facilityRows, regionRows: [], channelRows: [] })
  const skuMap = buildSkuMap(skuMappingRows)
  const master = new Map()
  for (const r of itemMasterRows) {
    if (!r.Product_Code) continue
    if (norm(r.Type) === 'BUNDLE') continue
    if (norm(r.Category_Name) === 'COMBO') continue
    master.set(normSku(r.Product_Code), {
      category: cleanLabel(r.Category_Name) || 'Uncategorized',
      subCategory: cleanLabel(r.Sub_category) || 'Uncategorized',
    })
  }
  const dropped = {}
  const drop = (facility, reason, units) => {
    const d = dropped[facility] || (dropped[facility] = { pseudo: 0, noKey: 0, notInItemMaster: 0, blankCategory: 0 })
    d[reason] += units
  }
  const acc = new Map()
  const displaySku = new Map()
  for (const row of snapshotRows) {
    if (!isStockFacility(row.Facility, facilityToStatus, facilityToType)) continue
    if (isPseudoSku(row.ItemSkuCode)) { drop(row.Facility, 'pseudo', computeRowInventory(row).totalInventory); continue }
    const { key, finalSku } = resolveMasterSkuKey(row.ItemSkuCode, skuMap)
    const inv = computeRowInventory(row)
    if (!key) { drop(row.Facility, 'noKey', inv.totalInventory); continue }
    const m = master.get(key)
    if (!m) { drop(row.Facility, 'notInItemMaster', inv.totalInventory); continue }
    if (m.category === 'Uncategorized') { drop(row.Facility, 'blankCategory', inv.totalInventory); continue }
    // Health shows the inventory row's display code once it differs from the key (first one seen)
    if (!displaySku.has(key) || (displaySku.get(key) === key && finalSku !== key)) displaySku.set(key, finalSku)
    const mapKey = `${key}|${row.Facility}`
    let a = acc.get(mapKey)
    if (!a) {
      a = {
        facility: row.Facility, location: facilityToLocation.get(row.Facility) || 'Unmapped', masterSku: key, sku: key,
        category: m.category, subCategory: m.subCategory, rtd: 0, raw: 0, rawBlocked: 0, total: 0,
      }
      acc.set(mapKey, a)
    }
    a.rtd += inv.rtdInvt; a.raw += inv.rawInvt; a.rawBlocked += inv.rawBlockedInvt; a.total += inv.totalInventory
  }
  const rows = [...acc.values()]
  for (const r of rows) r.sku = displaySku.get(r.masterSku) || r.masterSku
  return { rows, dropped }
}
