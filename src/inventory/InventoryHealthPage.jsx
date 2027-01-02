import React, { useState, useMemo, useRef, useEffect, useCallback, Children, lazy, Suspense } from 'react'
import CapView from '../shell/CapView.jsx'
import { useIsMobile } from '../responsive/useBreakpoint.js'
import InventoryHealthMobile from './mobile/InventoryHealthMobile.jsx'
import { websiteSkus } from './mobile/healthParity.js'
import {
  IC, fmtNum, fmtInt, fmtDays, GlassCard, KpiTile, StatusChip, SearchableMultiSelect, DraggableTh, SortableTh, ExportButton, exportCsv,
} from './theme.jsx'
import OosLossView from './OosLossView.jsx'
import InventoryCostTable from './InventoryCostTable.jsx'
import HealthDesktopV2 from './desktop/health/HealthDesktopV2.jsx'
import { fmtUnitsShort } from './desktop/shared/ivFormat.js'
import { statusFor } from '../config/metricTargets.js'
import { sellableRows, notForSaleRowUnits, notForSaleText } from './notForSale.js'
import { useViewTracked } from '../viewTrack.js'
import { SOURCES, NOT_MAPPED, SOURCE_KEY, sourceOfFilters, withSource, countBySource } from '../productSource.js'
// Inventory history (admin only), at the end of the page. Its code is a separate chunk, fetched (and its data
// requested) only when the section scrolls into view; if it fails, the section says so and Health is untouched.
const HistoryDesktop = lazy(() => import('./history/HistoryDesktop.jsx'))
const HistoryMobile = lazy(() => import('./history/HistoryMobile.jsx'))
const HistoryCardV2 = lazy(() => import('./desktop/history/HistoryCardV2.jsx')) // new layout only

class HistoryBoundary extends React.Component {
  constructor(p) { super(p); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e) { console.error('[inventory] history section failed:', e?.message || e) }
  render() { return this.state.failed ? <div style={{ fontSize: 12, color: IC.t3, padding: '12px 4px' }}>Inventory history unavailable.</div> : this.props.children }
}
// Renders children only once the placeholder is within 200px of the viewport (then stays mounted).
function LazyOnView({ children, minHeight = 120 }) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !ref.current) return
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '200px 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen])
  return seen ? <HistoryBoundary><Suspense fallback={<div style={{ minHeight }} />}>{children}</Suspense></HistoryBoundary> : <div ref={ref} data-history-placeholder style={{ minHeight }} />
}

// CSV columns, shared by the desktop Export buttons and the mobile "⋯" menu.
const DETAIL_EXPORT_COLS = [
  { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Product ID', key: 'sku' }, { label: 'Location', key: 'location' },
  { label: 'RTD Inventory', key: 'rtdInvt' }, { label: 'RAW Inventory', key: 'rawInvt' }, { label: 'RAW Blocked Inventory', key: 'rawBlockedInvt' },
  { label: 'Total Inventory', key: 'totalInvt' }, { label: 'Avg Sale (all channels)', key: 'avgSaleAll' }, { label: 'Avg Sale (D2C / B2C)', key: 'avgSale' }, { label: 'Best window avg sale', key: 'bestWindowSale' }, { label: 'DOI', key: 'doi' },
  { label: 'Stock Status', key: 'stockStatus' }, { label: 'Website Status', key: 'websiteStatus' },
]
const PIVOT_EXPORT_COLS = [
  { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Product ID', key: 'sku' },
  { label: 'Location', key: 'location' }, { label: 'Total Invt', key: 'totalInvt' }, { label: 'Avg Sale', key: 'avgSale' },
]
const AGEING_EXPORT_COLS = [{ label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Product ID', key: 'sku' }, { label: 'Total Invt', key: 'totalInvt' }, { label: 'Avg Sale', key: 'avgSale' }, { label: 'DOI', key: 'doi' }]

// Mobile: horizontal swipe carousel with header + dots. Desktop: normal 7-col grid.
function KpiCarousel({ children }) {
  const count = Children.count(children)
  const scrollRef = useRef(null)
  const [activeIdx, setActiveIdx] = useState(0)

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const cardW = 160 + 10 // card width + gap
    setActiveIdx(Math.min(count - 1, Math.round(el.scrollLeft / cardW)))
  }, [count])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [onScroll])

  return (
    <>
      {/* Mobile carousel — shown via CSS */}
      <div className="inv-kpi-carousel-wrap" style={{ display: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: IC.t1 }}>Key Metrics</span>
          <span style={{ fontSize: 11, color: IC.t3 }}>{count} tiles · swipe →</span>
        </div>
        <div ref={scrollRef} className="inv-kpi-grid" style={{ display: 'flex', gap: 10 }}>
          {children}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginTop: 10 }}>
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} style={{ width: i === activeIdx ? 16 : 6, height: 6, borderRadius: 3, background: i === activeIdx ? IC.acc : '#C7C7CE', transition: 'all .2s' }} />
          ))}
        </div>
      </div>
      {/* Desktop grid */}
      <div className="inv-kpi-desktop-grid" style={{ display: 'grid', gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`, gap: 10, alignItems: 'stretch' }}>
        {children}
      </div>
    </>
  )
}

// Mobile: horizontal swipe carousel for Warehouse Health. Desktop: GlassCard grid.
function WhCarousel({ locations, filters, facilityTypes }) {
  // Must match the same filtering `cards` applies below (a location with no facility of the
  // active type renders no card at all) — otherwise the "N locations" label and dot-indicator
  // count would overcount past however many cards are actually visible.
  const hasByFacilityType = locations?.some(loc => loc.byFacilityType?.length > 0)
  const activeTypesForCount = (facilityTypes?.length > 0 && hasByFacilityType) ? facilityTypes : null
  const visibleLocations = activeTypesForCount
    ? locations.filter(loc => (loc.byFacilityType || []).some(f => activeTypesForCount.includes(f.facilityType) && f.totalInvt > 0))
    : locations
  const count = visibleLocations.length
  const scrollRef = useRef(null)
  const [activeIdx, setActiveIdx] = useState(0)

  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const cardW = 180 + 8
    setActiveIdx(Math.min(count - 1, Math.round(el.scrollLeft / cardW)))
  }, [count])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [onScroll])

  // Each card's inventory figures (totalInvt/rtdInvt/rawInvt/rawBlockedInvt) are swapped for
  // the sum of just `facilityTypes` at this location — via loc.byFacilityType, computed once
  // per location at cache-generation time. avgSale/doi/allocationPct are left as the
  // location's own unfiltered values: sales/allocation data has no facility identity to split
  // by (only Location grain — see generate-inv-cache.mjs), so a "facility-type-specific DOI"
  // isn't something we actually have data for and showing one would misrepresent the number.
  const activeTypes = hasByFacilityType ? activeTypesForCount : null
  // A location with NO facility of the active type(s) (e.g. DEL has only non-Regular
  // facilities) must not render a card at all — previously every location was mapped
  // unconditionally and just had its numbers summed to zero, producing an empty "—/no data"
  // card for a facility type that was never supposed to appear on this (Regular-only) carousel.
  const cards = visibleLocations
    .map(loc => {
      let cardLoc = loc
      if (activeTypes) {
        const matches = (loc.byFacilityType || []).filter(f => activeTypes.includes(f.facilityType))
        const summed = matches.reduce((acc, f) => ({
          totalInvt: acc.totalInvt + f.totalInvt, rtdInvt: acc.rtdInvt + f.rtdInvt,
          rawInvt: acc.rawInvt + f.rawInvt, rawBlockedInvt: acc.rawBlockedInvt + f.rawBlockedInvt,
        }), { totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0 })
        cardLoc = { ...loc, ...summed }
      }
      return <WarehouseCard key={loc.location} loc={cardLoc} selected={filters.location?.length > 0 && filters.location.includes(loc.location)} />
    })

  return (
    <>
      {/* Mobile carousel */}
      <div className="inv-wh-carousel-wrap" style={{ display: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: IC.t1 }}>Warehouse Health</span>
          <span style={{ fontSize: 11, color: IC.t3 }}>{count} locations · swipe →</span>
        </div>
        <div ref={scrollRef} className="inv-wh-grid-mob" style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch', paddingBottom: 4, scrollbarWidth: 'none' }}>
          {cards}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginTop: 10 }}>
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} style={{ width: i === activeIdx ? 16 : 6, height: 6, borderRadius: 3, background: i === activeIdx ? IC.acc : '#C7C7CE', transition: 'all .2s' }} />
          ))}
        </div>
      </div>
      {/* Desktop GlassCard grid */}
      <div className="inv-wh-desktop-wrap">
        <GlassCard title="Warehouse Health" note={`${count} locations`}>
          <div className="inv-wh-grid" style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(count, 1)}, 1fr)`, gap: 8 }}>
            {cards}
          </div>
        </GlassCard>
      </div>
    </>
  )
}

// Hover text for DOI cells: DOI divides stock by max(B2C avg sale, all-channel order allocation), not by the
// Avg Sale column alone — so show the actual per-day demand used. Mirrors scripts/generate-inv-cache.mjs.
function doiBasisTip(totalInvt, avgSale, orderAllocation) {
  const basis = Math.ceil(Math.max(avgSale || 0, orderAllocation || 0))
  if (!(basis > 0)) return 'No sale in the window, so DOI does not apply'
  return `DOI = Total ${Math.round(totalInvt).toLocaleString('en-IN')} ÷ ${basis}/day demand. Demand = the higher of B2C Avg sale (${Math.round(avgSale || 0)}) and all-channel order allocation (B2C + B2B + PO, ${Math.round(orderAllocation || 0)}/day), so it can be above the Avg sale column.`
}

// Per-day demand DOI divides by: max(B2C avg sale, all-channel order allocation), rounded up. Cache files written after 30 Dec 2026
// carry it as avgSaleAll (SKU and location rows); older files and the API fallback get it from the fields they do have.
export const saleAll = s => s.avgSaleAll ?? Math.ceil(Math.max(s.avgSale || 0, s.orderAllocation || 0))

// DOI bands — must match _inventory_shared.js DOI_BANDS + stockStatus logic.
const REG_DOI_BANDS = { critical: 2, low: 15, sufficient: 45 }
function regStockStatus(doi, avgSale, totalInvt) {
  if (totalInvt === 0) return 'Out of Stock'
  if (avgSale === 0 || avgSale == null) return 'No Demand'
  if (doi <= REG_DOI_BANDS.critical) return 'Critical'
  if (doi <= REG_DOI_BANDS.low) return 'Low'
  if (doi <= REG_DOI_BANDS.sufficient) return 'Sufficient'
  return 'Excess'
}

// Returns per-location inventory totals summed from Regular-type facilities only.
// s.locations[] is pre-aggregated across ALL facility types (warehouse + stores), so
// it can't be used directly when the Regular toggle is active. s.facilities[] carries
// facilityType per entry and is the authoritative source for Regular-only numbers.
// DOI and stockStatus are recomputed from Regular-only totalInvt so they match what's shown.
// avgSale is location-grain (no facility-type split in sales data) — copied as-is.
// Falls back to s.locations when facilities array is absent (legacy JSON).
function regularLocations(s) {
  const hasFacilities = Array.isArray(s.facilities) && s.facilities.length > 0
  if (!hasFacilities) return s.locations || []
  // Use s.locations as the source of which locations to show — it is already filtered by
  // the active location/facility filter in invData. We only look at Regular facilities
  // within those locations to compute RTD/RAW/rawBlocked breakdowns.
  const allowedLocs = new Set((s.locations || []).map(l => l.location))
  const byLoc = new Map()
  for (const f of s.facilities) {
    if (f.facilityType !== 'Regular') continue
    const loc = f.location
    if (!allowedLocs.has(loc)) continue
    if (!byLoc.has(loc)) byLoc.set(loc, { location: loc, totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0, avgSale: null, avgSaleAll: null, doi: null, stockStatus: null })
    const acc = byLoc.get(loc)
    acc.totalInvt += f.totalInvt || 0
    acc.rtdInvt += f.rtdInvt || 0
    acc.rawInvt += f.rawInvt || 0
    acc.rawBlockedInvt += f.rawBlockedInvt || 0
  }
  // Merge avgSale from s.locations (location-grain, not facility-grain — sales data has no
  // facility-type dimension so this is the best available value). Then recompute DOI and
  // stockStatus fresh from Regular-only totalInvt so they match the inventory shown.
  for (const l of s.locations || []) {
    if (byLoc.has(l.location)) {
      const acc = byLoc.get(l.location)
      acc.avgSale = l.avgSale
      acc.avgSaleAll = l.avgSaleAll ?? Math.ceil(acc.avgSale || 0)
      const denom = acc.avgSaleAll
      acc.doi = acc.totalInvt > 0 && denom === 0 ? null : (denom > 0 ? Math.floor(acc.totalInvt / denom) : 0)
      acc.stockStatus = acc.doi == null ? regStockStatus(0, acc.avgSale, acc.totalInvt) : regStockStatus(acc.doi, acc.avgSale, acc.totalInvt)
    }
  }
  return [...byLoc.values()]
}

// Mobile inventory detail table — sticky Product ID, scrolled to right on mount so
// Inventory/Avg Sale/DOI are visible by default; Sub-cat revealed by scrolling left.
const MobDetailTable = React.memo(function MobDetailTable({ filteredSkus, tableTotals, expandedSku, setExpandedSku, TABLE_SCROLL_HEIGHT }) {
  const scrollRef = useRef(null)
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = 250
  }, [])

  const P = '5px 6px'
  const W = { sku: 139, sub: 250, inv: 68, avg: 65, doi: 50 }
  const ths = IC.t3, th1 = IC.t1, th2 = IC.t2
  const nb = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  const stickyTd = (bg) => ({ position: 'sticky', left: 0, zIndex: 2, background: bg, padding: P, ...nb })

  return (
    <div className="inv-detail-mobile-only" ref={scrollRef} style={{ maxHeight: TABLE_SCROLL_HEIGHT, overflow: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 9.2, tableLayout: 'fixed', width: W.sku + W.sub + W.inv + W.avg + W.doi }}>
        <colgroup>
          <col style={{ width: W.sku }} /><col style={{ width: W.sub }} />
          <col style={{ width: W.inv }} /><col style={{ width: W.avg }} /><col style={{ width: W.doi }} />
        </colgroup>
        <thead style={{ position: 'sticky', top: 0, zIndex: 3, background: IC.surface }}>
          <tr>
            {[
              { label: 'Product ID', sticky: true, align: 'left' },
              { label: 'Sub-cat', align: 'left' },
              { label: 'Inventory', align: 'right' },
              { label: 'Avg Sale', align: 'right' },
              { label: 'DOI', align: 'right' },
            ].map((col, ci) => (
              <th key={ci} style={{
                padding: P, fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em',
                color: ths, textAlign: col.align, whiteSpace: 'nowrap', overflow: 'hidden',
                ...(col.sticky ? { position: 'sticky', left: 0, zIndex: 4, background: IC.surface } : {}),
              }}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {/* Divider as a real row (genuine table content, 1px tall) — a filler <tr> nested
              INSIDE the sticky <thead> (with its own sticky-left cell) broke the thead's own
              sticky behavior on scroll — putting it here, as the first <tbody> row, avoids the
              nested-sticky-context problem while still sitting flush under the header. */}
          <tr style={{ height: 1 }}>
            <td style={{ padding: 0, height: 1, background: IC.border, position: 'sticky', left: 0, zIndex: 4 }} />
            <td colSpan={4} style={{ padding: 0, height: 1, background: IC.border }} />
          </tr>
          {filteredSkus.map((s, i) => (
            <React.Fragment key={`mob-${s.skuKey || 'sku'}-${i}`}>
              <tr onClick={() => setExpandedSku(s.skuKey)}
                style={{ borderBottom: `1px solid ${IC.border}`, cursor: 'pointer', height: 30 }}>
                <td style={{ ...stickyTd(IC.surface), fontWeight: 600, color: th1 }}>
                  <span style={{ color: ths, marginRight: 3, display: 'inline-block', transform: expandedSku === s.skuKey ? 'rotate(90deg)' : 'none', transition: 'transform .15s', fontSize: 10 }}>›</span>
                  {s.sku}
                </td>
                <td style={{ padding: P, color: th2, ...nb }}>{s.subCategory}</td>
                <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(s.totalInvt)}</td>
                <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtInt(s.avgSale)}</td>
                <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtDays(s.doi)}d</td>
              </tr>
              {expandedSku === s.skuKey && regularLocations(s).filter(l => l.totalInvt > 0 || l.avgSale > 0).map(l => (
                <tr key={`mob-${s.skuKey}-${l.location}`} style={{ background: 'rgba(0,0,0,0.025)', borderBottom: `1px solid ${IC.border}`, height: 26 }}>
                  <td style={{ ...stickyTd('rgba(245,245,246,1)'), color: ths, fontSize: 10.5, paddingLeft: 10 }}>↳ {l.location}</td>
                  <td style={{ padding: P }} />
                  <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(l.totalInvt)}</td>
                  <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtInt(l.avgSale)}</td>
                  <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtDays(l.doi)}d</td>
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr style={{ height: 1 }}>
            <td style={{ padding: 0, height: 1, background: IC.border, position: 'sticky', left: 0, zIndex: 2 }} />
            <td colSpan={4} style={{ padding: 0, height: 1, background: IC.border }} />
          </tr>
          <tr style={{ position: 'sticky', bottom: 0, zIndex: 2, background: IC.surface, height: 30 }}>
            <td style={{ ...stickyTd(IC.surface), fontWeight: 700, fontSize: 10, color: ths }}>{filteredSkus.length} SKUs</td>
            <td style={{ padding: P }} />
            <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(tableTotals.totalInvt)}</td>
            <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(tableTotals.avgSale)}</td>
            <td style={{ padding: P, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtDays(tableTotals.doi)}d</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
})

// "Columns" button + dropdown — the only way back for a column hidden via DraggableTh's
// right-click menu, since a right-click affordance with no visible undo would be a dead end.
function ColumnVisibilityMenu({ columnDefs, order, hidden, onShow }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])
  if (hidden.size === 0) return null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)}
        style={{ fontSize: 11, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', cursor: 'pointer' }}>
        Columns ({hidden.size} hidden)
      </button>
      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', right: 0, zIndex: 50, minWidth: 180,
          background: IC.surfaceHi, border: `1px solid ${IC.border2}`, borderRadius: 8, boxShadow: '0 6px 16px rgba(0,0,0,0.1)', padding: 4,
        }}>
          {order.filter(k => hidden.has(k)).map(k => (
            <button key={k} onClick={() => onShow(k)}
              style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, color: IC.t1, background: 'none', border: 'none', borderRadius: 6, padding: '7px 10px', cursor: 'pointer' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.05)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              ✓ Show {columnDefs[k]?.label || k}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const SLICER_WIDTH = 122
const SLICER_HEIGHT = 30
const TABLE_SCROLL_HEIGHT = '58vh'

// All numeric measure columns share one width, DOI gets its own (shorter values),
// status gets its own (fits the chip), and dimension columns are sized to their
// typical content length rather than forced uniform.
const MEASURE_COL_WIDTH = 88
const DEFAULT_COL_WIDTHS = {
  category: 92, subCategory: 170, sku: 140,
  rtdInvt: MEASURE_COL_WIDTH, rawInvt: MEASURE_COL_WIDTH, rawBlockedInvt: MEASURE_COL_WIDTH,
  totalInvt: MEASURE_COL_WIDTH, avgSaleAll: MEASURE_COL_WIDTH, avgSale: 0, bestWindowSale: 0, doi: 64, stockStatus: 118, websiteStatus: 108,
}

// Columns are grouped so drag-to-reorder only swaps within the same group:
// dimensions (category/sub-category/product id) can only trade places with each other,
// and measures/status with each other — keeps the table structurally sane.
const COLUMN_DEFS = {
  category: { label: 'Category', group: 'dimension', align: 'left' },
  subCategory: { label: 'Sub-category', group: 'dimension', align: 'left' },
  sku: { label: 'Product ID', group: 'dimension', align: 'left' },
  rtdInvt: { label: 'RTD Invt', group: 'measure', align: 'right' },
  rawInvt: { label: 'RAW Invt', group: 'measure', align: 'right' },
  rawBlockedInvt: { label: 'RAW Blocked', group: 'measure', align: 'right' },
  totalInvt: { label: 'Total Invt', group: 'measure', align: 'right' },
  avgSaleAll: { label: 'Avg Sale (all channels)', group: 'measure', align: 'right' },
  avgSale: { label: 'Avg Sale (D2C / B2C)', group: 'measure', align: 'right' },
  bestWindowSale: { label: 'Best window avg sale', group: 'measure', align: 'right' },
  doi: { label: 'DOI', group: 'measure', align: 'right' },
  stockStatus: { label: 'Status', group: 'measure', align: 'right' },
  websiteStatus: { label: 'Website Status', group: 'measure', align: 'right' },
}
const DEFAULT_COL_ORDER = ['category', 'subCategory', 'sku', 'rtdInvt', 'rawInvt', 'rawBlockedInvt', 'totalInvt', 'avgSaleAll', 'avgSale', 'bestWindowSale', 'doi', 'stockStatus', 'websiteStatus']
// Shown only when picked from the Columns menu. Avg sale (all channels) is the figure DOI divides by.
const DEFAULT_HIDDEN_COLS = ['avgSale', 'bestWindowSale']

// Severity order for the Stock Status tiles — worst first, so the sidebar reads as a triage list.
const STOCK_STATUS_ORDER = ['Out of Stock', 'Critical', 'Low', 'Sufficient', 'Excess', 'Dead / No Sale', 'No Demand']
const sortByStatusOrder = statuses => [...statuses].sort((a, b) => {
  const ia = STOCK_STATUS_ORDER.indexOf(a), ib = STOCK_STATUS_ORDER.indexOf(b)
  return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
})

// Allocation % — actual order allocation to a facility/SKU ÷ actual regional (B2C) sale.
// Under 90% reads as under-served (Critical), over 110% as over-allocated relative to
// demand (Excess); the healthy band in between reads as everything-is-fine (positive/green).
function allocationColor(pct) {
  if (pct == null) return IC.t3
  if (pct < 90) return IC.status.Critical.c
  if (pct > 110) return IC.status.Excess.c
  return IC.positive
}

// Website Status — Live/Stock Out on Shopify, kept as its own small badge rather than
// folded into StatusChip/IC.status since it's a distinct concept from stockStatus
// (warehouse DOI-based health) and shouldn't share that palette's meanings. Color also
// flags two mismatch cases against the warehouse's own stockStatus:
// - Live on the site but the warehouse itself is Out of Stock/Critical — red, a real
//   fulfillment risk (selling something that can't actually be shipped).
// - Stock Out on the site despite otherwise-healthy warehouse stock — orange, a
//   listing/sync problem rather than an inventory problem.
function websiteStatusColor(status, stockStatus) {
  const isLive = status === 'Live'
  const warehouseCritical = stockStatus === 'Out of Stock' || stockStatus === 'Critical'
  if (isLive && warehouseCritical) return IC.status.Critical.c
  if (!isLive && !warehouseCritical) return IC.status.Low.c
  return isLive ? IC.positive : IC.status.Critical.c
}
function WebsiteStatusBadge({ status, stockStatus }) {
  const c = websiteStatusColor(status, stockStatus)
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 999,
      background: `${c}22`, border: `1px solid ${c}55`, fontSize: 11, fontWeight: 600, color: c, whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: c }} />
      {status}
    </span>
  )
}

// Sub-category rollup table for Slow-Moving / Dead Stock — click a sub-category row
// to expand into its SKUs.
function SubCatStockTable({ rows, emptyLabel, search = '', v2 = false, title }) {
  const [expanded, setExpanded] = useState(new Set())
  const toggle = key => setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n })
  const [sort, setSort] = useState(null)
  const onSort = key => setSort(prev => prev?.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'subCategory' ? 'asc' : 'desc' })

  if (rows.length === 0) return <div style={{ color: IC.t3, fontSize: 12 }}>{emptyLabel}</div>

  const filtered = search ? rows.filter(r => r.subCategory?.toLowerCase().includes(search.toLowerCase())) : rows
  const sortedRows = sort ? [...filtered].sort((a, b) => {
    const sign = sort.dir === 'asc' ? 1 : -1
    const av = a[sort.key], bv = b[sort.key]
    if (typeof av === 'string') return sign * av.localeCompare(bv)
    return sign * ((av ?? -Infinity) - (bv ?? -Infinity))
  }) : filtered

  const th = (label, key, align = 'right') => (
    <th onClick={() => onSort(key)}
      style={{
        textAlign: align, padding: '6px 8px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em',
        color: sort?.key === key ? IC.t1 : IC.t3, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
        background: IC.surface,
      }}>
      {label}{sort?.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </th>
  )

  const tbl = limited => (
      <div style={v2 ? { paddingRight: 10 } : { maxHeight: 460, overflowY: 'auto', paddingRight: 10 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: 190 }} />
            <col style={{ width: 72 }} />
            <col style={{ width: 64 }} />
            <col style={{ width: 52 }} />
          </colgroup>
          <thead style={{ position: 'sticky', top: 0, background: IC.surface, zIndex: 1 }}>
            <tr>
              {th('Sub-category', 'subCategory', 'left')}
              {th('Total Invt', 'totalInvt')}
              {th('Avg Sale', 'avgSale')}
              {th('DOI', 'doi')}
            </tr>
            {/* Divider as a real filler row (genuine table content, 1px tall) — border/box-shadow
                on this sticky <thead> proved unreliable across several tables on this page. */}
            <tr style={{ height: 1 }}><td colSpan={4} style={{ padding: 0, height: 1, background: IC.border }} /></tr>
          </thead>
          <tbody>
            {(limited ? sortedRows.slice(0, 10) : sortedRows).map((r, i) => {
              const key = `${r.category}|${r.subCategory}`
              const isOpen = expanded.has(key)
              return (
                <React.Fragment key={key + i}>
                  <tr onClick={() => toggle(key)}
                    style={{ borderBottom: `1px solid ${IC.border}`, cursor: 'pointer', height: 30 }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.025)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: IC.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ color: IC.t3, marginRight: 6, display: 'inline-block', transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
                      {r.subCategory}
                      <span style={{ marginLeft: 6, fontSize: 10.5, color: IC.t3, fontWeight: 500 }}>({r.category})</span>
                    </td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(r.totalInvt)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.t2 }}>{fmtNum(r.avgSale)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: IC.t1 }}>{v2 && !(r.avgSale > 0) ? <span style={{ color: IC.t3, fontWeight: 600 }} title="No sale in the window, so days of inventory don't apply">no sale</span> : `${fmtDays(r.doi)}d`}</td>
                  </tr>
                  {isOpen && r.skus.map((s, j) => (
                    <tr key={key + '-' + j} style={{ background: 'rgba(0,0,0,0.02)', borderBottom: `1px solid ${IC.border}`, height: 28 }}>
                      <td style={{ padding: '5px 8px 5px 26px', color: IC.t3, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>↳ {s.sku}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: 11.5, color: IC.t2 }}>{fmtInt(s.totalInvt)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: 11.5, color: IC.t2 }}>{fmtNum(s.avgSale)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontSize: 11.5, color: IC.t1 }}>{v2 && !(s.avgSale > 0) ? <span style={{ color: IC.t3 }} title="No sale in the window">no sale</span> : `${fmtDays(s.doi)}d`}</td>
                    </tr>
                  ))}
                </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
  )
  // New desktop layout: first 10 sub-categories in the card, every one in the View all window (SKU rows still open there)
  return v2 ? <CapView total={sortedRows.length} topN={10} noun="sub-categories" title={title || 'Sub-categories'} sub="Click a sub-category to see its SKUs" width={760} render={tbl} /> : tbl(false)
}

function WarehouseCard({ loc, selected }) {
  const rtdPct = loc.totalInvt > 0 ? (loc.rtdInvt / loc.totalInvt) * 100 : 0
  const borderColor = IC.status[loc.stockStatus]?.c || IC.border
  const allocColor = allocationColor(loc.allocationPct)
  return (
    <div style={{
      background: selected ? 'rgba(0,0,0,0.055)' : IC.surface,
      border: selected ? `1.5px solid ${IC.t2}` : `1px solid ${IC.border}`,
      borderRadius: 12, padding: '10px 11px', minWidth: 0,
      display: 'flex', flexDirection: 'column', gap: 6, borderTop: `3px solid ${borderColor}`,
      transition: 'background 0.15s, border 0.15s',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: IC.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{loc.location}</span>
        <StatusChip status={loc.stockStatus} />
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 4 }}>
        <div style={{ fontSize: 17, fontWeight: 700, color: IC.t1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden' }}>{fmtNum(loc.totalInvt)}<span style={{ fontSize: 10.5, color: IC.t3, fontWeight: 400 }}> units</span></div>
        <div style={{ fontSize: 11, color: IC.t2, whiteSpace: 'nowrap', flexShrink: 0 }}>DOI <b style={{ color: IC.t1, fontVariantNumeric: 'tabular-nums' }}>{fmtDays(loc.doi)}d</b></div>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: 'rgba(0,0,0,0.06)', overflow: 'hidden', display: 'flex' }}>
        <div style={{ width: `${rtdPct}%`, background: IC.acc }} />
        <div style={{ width: `${100 - rtdPct}%`, background: IC.t3 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: IC.t3, gap: 4 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>RTD {fmtNum(loc.rtdInvt)}</span>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>RAW {fmtNum(loc.rawInvt)}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 4, borderTop: `1px solid ${IC.border}` }}>
        <div style={{ fontSize: 10.5, color: IC.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Avg Sale: <b style={{ color: IC.t1 }}>{fmtNum(loc.avgSale)}</b></div>
        <div style={{ fontSize: 10.5, color: IC.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Allocation: <b style={{ color: allocColor }}>{loc.allocationPct == null ? '—' : `${loc.allocationPct.toFixed(0)}%`}</b></div>
      </div>
    </div>
  )
}

// ── Left filter sidebar (mirrors the Logistics page pattern) ─────────────────
// Location & Stock Status render as a uniform tile grid; everything below follows
// the drill order Facility Type → Facility → Category → Sub-category → Product ID.
// RTD Level lives on the Inventory Detail table itself, not here.
const SIDEBAR_WIDTH = 220

function SidebarSectionTitle({ title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0 4px' }}>
      <div style={{ width: 3, height: 12, borderRadius: 2, background: IC.accBorder, flexShrink: 0 }} />
      <span style={{ fontSize: 10, fontWeight: 800, color: IC.t2, letterSpacing: '.05em', textTransform: 'uppercase' }}>{title}</span>
    </div>
  )
}

function TileToggle({ label, active, onClick }) {
  return (
    <button onClick={onClick}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = IC.hoverBg }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.background = IC.surface }}
      style={{
        padding: '7px 4px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: active ? 700 : 500,
        background: active ? IC.accDim : IC.surface, color: active ? IC.t1 : IC.t2,
        border: `1.5px solid ${active ? IC.accBorder : IC.border}`, textAlign: 'center',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', transition: 'background .12s, border-color .12s',
      }}>
      {label}
    </button>
  )
}

function MobileAccordionSlicer({ label, options, selected, onChange, getKey, getLabel }) {
  const [open, setOpen] = useState(false)
  const key = getKey || (o => o)
  const lbl = getLabel || (o => o)
  const selCount = selected.length
  const toggle = k => {
    const next = selected.includes(k) ? selected.filter(x => x !== k) : [...selected, k]
    onChange(next)
  }
  return (
    <div style={{ borderRadius: 8, border: `1px solid ${IC.border}`, overflow: 'hidden' }}>
      <div onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', padding: '9px 12px', cursor: 'pointer', background: selCount > 0 ? IC.accDim : IC.surface, gap: 8 }}>
        <span style={{ flex: 1, fontSize: 12.5, fontWeight: selCount > 0 ? 700 : 500, color: IC.t1 }}>{label}</span>
        {selCount > 0 && (
          <>
            <span style={{ fontSize: 10, fontWeight: 700, background: IC.accBorder, color: '#fff', borderRadius: 10, padding: '1px 7px' }}>{selCount}</span>
            <button onClick={e => { e.stopPropagation(); onChange([]) }} style={{ background: 'none', border: 'none', color: IC.t2, fontSize: 14, cursor: 'pointer', padding: '0 2px', lineHeight: 1 }}>✕</button>
          </>
        )}
        <span style={{ fontSize: 13, color: IC.t3, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s', lineHeight: 1 }}>›</span>
      </div>
      {open && (
        <div style={{ background: IC.page, borderTop: `1px solid ${IC.border}`, maxHeight: 220, overflowY: 'auto' }}>
          {options.length === 0 && <div style={{ padding: '10px 12px', fontSize: 12, color: IC.t3 }}>No options</div>}
          {options.map(o => {
            const k = key(o), l = lbl(o), checked = selected.includes(k)
            return (
              <div key={k} onClick={() => toggle(k)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', cursor: 'pointer', background: checked ? IC.accDim : 'transparent' }}>
                <div style={{ width: 16, height: 16, borderRadius: 4, flexShrink: 0, border: `2px solid ${checked ? IC.accBorder : IC.border2}`, background: checked ? IC.accBorder : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {checked && <span style={{ fontSize: 9, color: '#fff', lineHeight: 1 }}>✓</span>}
                </div>
                <span style={{ fontSize: 12.5, color: checked ? IC.t1 : IC.t2, fontWeight: checked ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function FilterSidebar({ data, filters, setFilters, open, onClose, isMobile, sidebarTop, popover, drawer = false }) {
  const opts = data.filterOptions
  const srcCounts = useMemo(() => data.sourceCounts || countBySource(data.skus), [data])   // SKUs per source, incl. Not mapped (the page's data may already be narrowed: InventoryPage attaches the full counts)
  const srcSel = sourceOfFilters(filters)   // Product source: one choice, kept across the Inventory tabs (src/productSource.js)
  const setSrc = v => setFilters(f => withSource(f, v))
  // Facility slicer offers Regular facilities only — the page shows Regular facilities only
  // (the Other Facilities view was removed 10-Dec-2026; the inventory source no longer carries
  // Dark Store / Frido Store / Internal Store stock).
  const facilityOptionsForView = useMemo(
    () => opts.facilities.filter(f => f.facilityType === 'Regular'),
    [opts.facilities]
  )
  // Location tiles: only locations that have a Regular facility (e.g. DEL, which has only a
  // Frido Store, would otherwise filter the page down to nothing).
  const locationOptions = useMemo(() => {
    const regLocs = new Set(facilityOptionsForView.map(f => f.location))
    return opts.locations.filter(l => regLocs.has(l))
  }, [opts.locations, facilityOptionsForView])
  const set = (key, arr) => setFilters(f => ({ ...f, [key]: arr }))
  const toggleTile = (key, value) => setFilters(f => {
    const cur = f[key] || []
    const next = cur.includes(value) ? cur.filter(v => v !== value) : [...cur, value]
    return { ...f, [key]: next }
  })
  const anyActive = ['category', 'subCategory', 'facility', 'productId', 'location', 'stockStatus', 'websiteStatus', SOURCE_KEY]
    .some(k => filters[k]?.length)

  // On mobile: renders as a fixed overlay drawer. On desktop: position:fixed panel anchored
  // to --sb/--nav CSS variables (see comment below for why measured approach was dropped).
  if (isMobile) {
    if (!open) return null
    return (
      <>
        <div className="inv-filter-backdrop" onClick={onClose} />
        <div className="inv-filter-drawer" style={{ background: '#FAFBFF', borderRight: `1px solid ${IC.border}`, display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 12px 16px', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
            {sidebarTop}
            <button onClick={onClose} style={{ background: '#F0F2F5', border: 'none', color: IC.t2, fontSize: 14, cursor: 'pointer', padding: '4px 8px', lineHeight: 1, borderRadius: 8 }}>✕</button>
          </div>
          <SidebarSectionTitle title="Location" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            {locationOptions.map(loc => (
              <TileToggle key={loc} label={loc} active={(filters.location || []).includes(loc)} onClick={() => toggleTile('location', loc)} />
            ))}
          </div>
          <SidebarSectionTitle title="Stock Status" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            {sortByStatusOrder(opts.stockStatuses).map(s => (
              <TileToggle key={s} label={IC.status[s]?.label || s} active={(filters.stockStatus || []).includes(s)} onClick={() => toggleTile('stockStatus', s)} />
            ))}
          </div>
          <SidebarSectionTitle title="Website Status" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            {['Live', 'Stock Out'].map(s => (
              <TileToggle key={s} label={s} active={(filters.websiteStatus || []).includes(s)} onClick={() => toggleTile('websiteStatus', s)} />
            ))}
          </div>
          <SidebarSectionTitle title="Product Source" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            {SOURCES.map(s => <TileToggle key={s} label={s} active={srcSel === s} onClick={() => setSrc(s)} />)}
          </div>
          {srcSel === 'All' && srcCounts[NOT_MAPPED] > 0 && <div style={{ fontSize: 11, color: IC.t3 }}>{srcCounts[NOT_MAPPED]} SKUs have no source ({NOT_MAPPED}): shown only under All</div>}
          <div style={{ height: 1, background: IC.border, margin: '2px 0' }} />
          <SidebarSectionTitle title="Avg Sale Window" />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {[7, 15, 30].map(d => (
              <TileToggle key={d} label={`${d}d`} active={(filters.avgSaleWindowDays || 7) === d} onClick={() => setFilters(f => ({ ...f, avgSaleWindowDays: d }))} />
            ))}
          </div>
          <div style={{ height: 1, background: IC.border, margin: '2px 0' }} />
          <SidebarSectionTitle title="Filters" />
          <MobileAccordionSlicer label="Facility" options={facilityOptionsForView} selected={filters.facility || []} onChange={v => set('facility', v)} getKey={o => o.facility} getLabel={o => o.facility} />
          <MobileAccordionSlicer label="Category" options={opts.categories} selected={filters.category || []} onChange={v => set('category', v)} />
          <MobileAccordionSlicer label="Sub-category" options={opts.subCategories} selected={filters.subCategory || []} onChange={v => set('subCategory', v)} />
          <MobileAccordionSlicer label="Product ID" options={opts.productIds} selected={filters.productId || []} onChange={v => set('productId', v)} getKey={o => o.sku} getLabel={o => o.sku} />
          {anyActive && (
            <button onClick={() => setFilters({})} style={{ fontSize: 11.5, color: '#D93025', background: '#FFF0EE', border: '1px solid #F5B8B2', borderRadius: 8, padding: '7px 0', cursor: 'pointer', fontWeight: 600, marginTop: 4 }}>
              ✕ Clear all filters
            </button>
          )}
        </div>
      </>
    )
  }

  return (
    <div style={popover ? { display: 'contents' } : {
      width: open ? SIDEBAR_WIDTH : 0, minWidth: open ? SIDEBAR_WIDTH : 0, transition: 'width .2s ease, min-width .2s ease',
      overflow: 'hidden', flexShrink: 0,
      // Width-reserver only: its child is position:fixed. Deliberately transparent so the
      // page ground shows around the floating panel card.
    }}>
      <div style={{
        width: popover ? (drawer ? '100%' : 248) : SIDEBAR_WIDTH, padding: popover ? 0 : '12px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 10,
        ...(popover ? (drawer ? {} : { maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 }) : { background: IC.surface }),
        ...(!popover && open ? {
          position: 'fixed', top: 'calc(var(--nav) + 18px)', left: 'calc(var(--sb) + 18px)',
          height: 'calc(var(--app-h) - var(--nav) - 30px)', overflowY: 'auto', paddingRight: 10,
          borderRadius: 16, boxShadow: '0 2px 4px rgba(26,28,35,.04),0 4px 12px rgba(26,28,35,.06)',
        } : {}),
      }}>
        {sidebarTop}
        <SidebarSectionTitle title="Location" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {locationOptions.map(loc => (
            <TileToggle key={loc} label={loc} active={(filters.location || []).includes(loc)} onClick={() => toggleTile('location', loc)} />
          ))}
        </div>

        <SidebarSectionTitle title="Stock Status" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {sortByStatusOrder(opts.stockStatuses).map(s => (
            <TileToggle key={s} label={IC.status[s]?.label || s} active={(filters.stockStatus || []).includes(s)} onClick={() => toggleTile('stockStatus', s)} />
          ))}
        </div>

        <SidebarSectionTitle title="Website Status" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {['Live', 'Stock Out'].map(s => (
            <TileToggle key={s} label={s} active={(filters.websiteStatus || []).includes(s)} onClick={() => toggleTile('websiteStatus', s)} />
          ))}
        </div>

        <SidebarSectionTitle title="Product Source" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {SOURCES.map(s => <TileToggle key={s} label={s} active={srcSel === s} onClick={() => setSrc(s)} />)}
        </div>
        {srcSel === 'All' && srcCounts[NOT_MAPPED] > 0 && <div style={{ fontSize: 11, color: IC.t3 }}>{srcCounts[NOT_MAPPED]} SKUs have no source ({NOT_MAPPED}): shown only under All</div>}

        <div style={{ height: 1, background: IC.border, margin: '2px 0' }} />
        <SidebarSectionTitle title="Avg Sale Window" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {[7, 15, 30].map(d => (
            <TileToggle key={d} label={`${d}d`} active={(filters.avgSaleWindowDays || 7) === d} onClick={() => setFilters(f => ({ ...f, avgSaleWindowDays: d }))} />
          ))}
        </div>

        <div style={{ height: 1, background: IC.border, margin: '2px 0' }} />
        <SidebarSectionTitle title="Filters" />
        <SearchableMultiSelect label="Facility" options={facilityOptionsForView} selected={filters.facility || []} onChange={v => set('facility', v)}
          getKey={o => o.facility} getLabel={o => o.facility} width={SIDEBAR_WIDTH - 24} height={SLICER_HEIGHT} />
        <SearchableMultiSelect label="Category" options={opts.categories} selected={filters.category || []} onChange={v => set('category', v)}
          width={SIDEBAR_WIDTH - 24} height={SLICER_HEIGHT} />
        <SearchableMultiSelect label="Sub-category" options={opts.subCategories} selected={filters.subCategory || []} onChange={v => set('subCategory', v)}
          width={SIDEBAR_WIDTH - 24} height={SLICER_HEIGHT} />
        <SearchableMultiSelect label="Product ID" options={opts.productIds} selected={filters.productId || []} onChange={v => set('productId', v)}
          getKey={o => o.sku} getLabel={o => o.sku} width={SIDEBAR_WIDTH - 24} height={SLICER_HEIGHT} />

        {anyActive && (
          <button onClick={() => setFilters({})} style={{ fontSize: 11, color: IC.t3, background: 'none', border: `1px solid ${IC.border}`, borderRadius: 6, padding: '5px 0', cursor: 'pointer' }}>
            ✕ Clear all
          </button>
        )}
      </div>
    </div>
  )
}

// ── Collapsible pivot table: Category > Sub-category > SKU rows, Location columns ──
const PivotV2 = p => <PivotTable v2 {...p} />
const SubCatV2 = p => <SubCatStockTable v2 {...p} />
// Each location shows Invt and Avg Sale side by side (not toggled) so both are visible together.
function PivotTable({ pivot, search, facilityTypeFilter, v2 = false }) {
  const [expanded, setExpanded] = useState(new Set())
  const toggle = key => setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n })

  // When one or more Facility Types are selected, each (SKU, Location) cell's totalInvt is
  // swapped for the sum of just those types at that location (via byLocation[loc].byFacilityType,
  // computed once per cell at cache-generation time). avgSale is left unfiltered — sales data
  // has no facility-type dimension to split by (only Location grain), so there's no real
  // facility-type-specific Avg Sale to show; the SKU's own row-level totalInvt is swapped the
  // same way by summing the filtered per-location cells.
  const activeTypes = facilityTypeFilter?.length > 0 ? facilityTypeFilter : null
  const cellInvt = (v) => {
    if (!activeTypes || !v) return v?.totalInvt || 0
    return activeTypes.reduce((s, t) => s + (v.byFacilityType?.[t] || 0), 0)
  }

  const tree = useMemo(() => {
    const cats = new Map()
    for (const r of pivot.rows) {
      if (!cats.has(r.category)) cats.set(r.category, { name: r.category, byLoc: {}, totalInvt: 0, avgSale: 0, subs: new Map() })
      const cat = cats.get(r.category)
      if (!cat.subs.has(r.subCategory)) cat.subs.set(r.subCategory, { name: r.subCategory, byLoc: {}, totalInvt: 0, avgSale: 0, skus: [] })
      const sub = cat.subs.get(r.subCategory)
      let rowTotalInvt = 0
      for (const loc of pivot.locations) rowTotalInvt += cellInvt(r.byLocation[loc])
      const skuRow = activeTypes ? { ...r, totalInvt: rowTotalInvt } : r
      sub.skus.push(skuRow)
      sub.totalInvt += rowTotalInvt
      sub.avgSale += r.avgSale
      cat.totalInvt += rowTotalInvt
      cat.avgSale += r.avgSale
      for (const loc of pivot.locations) {
        const v = r.byLocation[loc] || { totalInvt: 0, avgSale: 0 }
        const invt = cellInvt(v)
        cat.byLoc[loc] = { totalInvt: (cat.byLoc[loc]?.totalInvt || 0) + invt, avgSale: (cat.byLoc[loc]?.avgSale || 0) + v.avgSale }
        sub.byLoc[loc] = { totalInvt: (sub.byLoc[loc]?.totalInvt || 0) + invt, avgSale: (sub.byLoc[loc]?.avgSale || 0) + v.avgSale }
      }
    }
    return [...cats.values()].sort((a, b) => b.totalInvt - a.totalInvt)
  }, [pivot, activeTypes])

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return tree
    return tree
      .map(cat => {
        const catMatches = cat.name.toLowerCase().includes(q)
        const subs = [...cat.subs.values()].filter(sub => {
          const subMatches = catMatches || sub.name.toLowerCase().includes(q)
          return subMatches || sub.skus.some(s => s.sku.toLowerCase().includes(q))
        }).map(sub => {
          const subMatches = catMatches || sub.name.toLowerCase().includes(q)
          const skus = subMatches ? sub.skus : sub.skus.filter(s => s.sku.toLowerCase().includes(q))
          return { ...sub, skus }
        })
        return subs.length ? { ...cat, subs: new Map(subs.map(s => [s.name, s])) } : null
      })
      .filter(Boolean)
  }, [tree, search])

  // Auto-expand every category/sub-category while searching so matches are visible
  // without needing to manually click into each branch.
  useEffect(() => {
    if (!search.trim()) return
    const next = new Set()
    for (const cat of filteredTree) {
      next.add(`c:${cat.name}`)
      for (const sub of cat.subs.values()) next.add(`s:${cat.name}|${sub.name}`)
    }
    setExpanded(next)
  }, [filteredTree, search])

  // Grand total across every category — same shape as a category node so it can
  // reuse locCell() directly.
  const grandTotal = useMemo(() => {
    const g = { byLoc: {}, totalInvt: 0, avgSale: 0 }
    for (const cat of tree) {
      g.totalInvt += cat.totalInvt
      g.avgSale += cat.avgSale
      for (const loc of pivot.locations) {
        const v = cat.byLoc[loc] || { totalInvt: 0, avgSale: 0 }
        g.byLoc[loc] = { totalInvt: (g.byLoc[loc]?.totalInvt || 0) + v.totalInvt, avgSale: (g.byLoc[loc]?.avgSale || 0) + v.avgSale }
      }
    }
    return g
  }, [tree, pivot.locations])

  const pf = x => (v2 ? fmtUnitsShort(x) : fmtInt(x))
  const SUBCOL_W = 48
  // isLeaf: true for a SKU row's own byLocation (raw cells, never filtered yet — cellInvt()
  // must run). false for cat/sub/grandTotal .byLoc rollups, which were already filtered while
  // building `tree` above — running cellInvt() on those again would look for a .byFacilityType
  // key they don't carry and silently collapse to 0 instead of passing the correct total through.
  const locCell = (obj, loc, color, isLeaf) => {
    const v = obj[loc] || { totalInvt: 0, avgSale: 0 }
    const invt = isLeaf ? cellInvt(v) : (v.totalInvt || 0)
    return (
      <td key={loc} style={{ padding: v2 ? '8px 6px' : '8px 12px', borderRight: `1px solid ${IC.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontVariantNumeric: 'tabular-nums' }}>
          <span title={v2 ? `${fmtInt(invt)} units` : undefined} style={{ color, flex: 1, textAlign: 'right', paddingRight: 4 }}>{v2 ? fmtUnitsShort(invt) : fmtInt(invt)}</span>
          <span title={v2 ? `${fmtInt(v.avgSale)} per day` : undefined} style={{ color: IC.t3, flex: 1, textAlign: 'right' }}>{v2 ? fmtUnitsShort(v.avgSale) : fmtInt(v.avgSale)}</span>
        </div>
      </td>
    )
  }

  return (
    <div style={{ minWidth: 0 }}>
      <div style={v2 ? undefined : { maxHeight: TABLE_SCROLL_HEIGHT, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: v2 ? '19%' : 200 }} />
            {pivot.locations.map(loc => <col key={loc} style={{ width: v2 ? `${72 / Math.max(1, pivot.locations.length)}%` : 100 }} />)}
            <col style={{ width: v2 ? '9%' : 110 }} />
          </colgroup>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>
              <th rowSpan={2} style={{ textAlign: 'left', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: IC.t3, padding: '6px 10px', borderRight: `1px solid ${IC.border}`, position: 'sticky', left: 0, background: IC.surface, zIndex: 3, whiteSpace: 'nowrap' }}>Category / Sub-category / SKU</th>
              {pivot.locations.map(loc => (
                <th key={loc} style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: IC.t3, padding: '6px 6px 2px', borderRight: `1px solid ${IC.border}`, background: IC.surface }}>{loc}</th>
              ))}
              <th rowSpan={2} style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: IC.t3, padding: '6px 6px', background: IC.surface }}>Total<br />Invt / Sale</th>
            </tr>
            <tr>
              {pivot.locations.map(loc => (
                <th key={loc} style={{ fontSize: 11, fontWeight: 600, color: IC.t3, padding: '0 6px 6px', borderRight: `1px solid ${IC.border}`, background: IC.surface }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ flex: 1, textAlign: 'right', paddingRight: 4 }}>{v2 ? 'Stock' : 'Inventory'}</span><span style={{ flex: 1, textAlign: 'right' }}>{v2 ? 'Sale' : 'Avg Sale'}</span></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Divider as a real row (genuine table content, 1px tall) — a filler <tr> nested
                INSIDE the sticky <thead> (with its own sticky-left cell) broke the thead's own
                sticky behavior on scroll — putting it here, as the first <tbody> row, avoids the
                nested-sticky-context problem while still sitting flush under the header. */}
            <tr style={{ height: 1 }}>
              <td style={{ padding: 0, height: 1, background: IC.border, position: 'sticky', left: 0, zIndex: 3 }} />
              <td colSpan={pivot.locations.length + 1} style={{ padding: 0, height: 1, background: IC.border }} />
            </tr>
            {filteredTree.map(cat => {
              const catKey = `c:${cat.name}`
              const catOpen = expanded.has(catKey)
              return (
                <React.Fragment key={catKey}>
                  <tr onClick={() => toggle(catKey)} style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.02)', borderBottom: `1px solid ${IC.border}` }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.045)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,0,0,0.02)'}>
                    <td style={{ padding: '8px 12px', fontWeight: 700, color: IC.t1, position: 'sticky', left: 0, background: IC.surface, borderRight: `1px solid ${IC.border}` }}>
                      <span style={{ display: 'inline-block', width: 14, transform: catOpen ? 'rotate(90deg)' : 'none', transition: 'transform .12s', color: IC.t3 }}>›</span>
                      {cat.name}
                    </td>
                    {pivot.locations.map(loc => locCell(cat.byLoc, loc, IC.t1))}
                    <td title={v2 ? `${fmtInt(cat.totalInvt)} units / ${fmtInt(cat.avgSale)} per day` : undefined} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>
                      {pf(cat.totalInvt)} <span style={{ color: IC.t3, fontWeight: 500 }}>/ {pf(cat.avgSale)}</span>
                    </td>
                  </tr>
                  {catOpen && [...cat.subs.values()].sort((a, b) => b.totalInvt - a.totalInvt).map(sub => {
                    const subKey = `s:${cat.name}|${sub.name}`
                    const subOpen = expanded.has(subKey)
                    return (
                      <React.Fragment key={subKey}>
                        <tr onClick={() => toggle(subKey)} style={{ cursor: 'pointer', borderBottom: `1px solid ${IC.border}` }}
                          onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.03)'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                          <td style={{ padding: '6px 10px 6px 28px', color: IC.t2, position: 'sticky', left: 0, background: IC.surface, borderRight: `1px solid ${IC.border}` }}>
                            <span style={{ display: 'inline-block', width: 14, transform: subOpen ? 'rotate(90deg)' : 'none', transition: 'transform .12s', color: IC.t3 }}>›</span>
                            {sub.name}
                          </td>
                          {pivot.locations.map(loc => locCell(sub.byLoc, loc, IC.t2))}
                          <td title={v2 ? `${fmtInt(sub.totalInvt)} units / ${fmtInt(sub.avgSale)} per day` : undefined} style={{ padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>
                            {pf(sub.totalInvt)} <span style={{ color: IC.t3 }}>/ {pf(sub.avgSale)}</span>
                          </td>
                        </tr>
                        {subOpen && sub.skus.sort((a, b) => b.totalInvt - a.totalInvt).map(sku => (
                          <tr key={sku.sku} style={{ borderBottom: `1px solid ${IC.border}`, background: 'rgba(0,0,0,0.015)' }}>
                            <td style={{ padding: '5px 10px 5px 46px', color: IC.t3, fontSize: 12, position: 'sticky', left: 0, background: IC.surface, borderRight: `1px solid ${IC.border}` }}>{sku.sku}</td>
                            {pivot.locations.map(loc => locCell(sku.byLocation, loc, IC.t3, true))}
                            <td title={v2 ? `${fmtInt(sku.totalInvt)} units / ${fmtInt(sku.avgSale)} per day` : undefined} style={{ padding: '5px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.t2, fontSize: 12 }}>
                              {pf(sku.totalInvt)} <span style={{ color: IC.t3 }}>/ {pf(sku.avgSale)}</span>
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    )
                  })}
                </React.Fragment>
              )
            })}
          </tbody>
          <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 2 }}>
            <tr style={{ height: 1 }}>
              <td style={{ padding: 0, height: 1, background: IC.border, position: 'sticky', left: 0, zIndex: 3 }} />
              <td colSpan={pivot.locations.length + 1} style={{ padding: 0, height: 1, background: IC.border }} />
            </tr>
            <tr style={{ background: IC.surface }}>
              <td style={{ padding: '7px 10px', fontWeight: 700, color: IC.t1, position: 'sticky', left: 0, background: IC.surface, borderRight: `1px solid ${IC.border}` }}>Grand Total</td>
              {pivot.locations.map(loc => locCell(grandTotal.byLoc, loc, IC.t1))}
              <td title={v2 ? `${fmtInt(grandTotal.totalInvt)} units / ${fmtInt(grandTotal.avgSale)} per day` : undefined} style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>
                {pf(grandTotal.totalInvt)} <span style={{ color: IC.t2, fontWeight: 600 }}>/ {pf(grandTotal.avgSale)}</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

function InvFilterPopover({ filters, setFilters, data, sidebarTop, isMobile, setSidebarOpen }) {
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef(null)
  React.useEffect(() => {
    const handler = e => {
      if (ref.current && !ref.current.contains(e.target) && !e.target.closest('[data-smsel-panel]')) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])
  const activeCount = filters ? Object.values(filters).reduce((a, v) => a + (Array.isArray(v) ? v.length : v ? 1 : 0), 0) : 0
  if (isMobile) {
    return (
      <button onClick={() => setSidebarOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 7, border: `1px solid ${activeCount > 0 ? IC.accBorder : IC.border2}`, background: activeCount > 0 ? IC.accDim : IC.surface, color: IC.t1, cursor: 'pointer' }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="7" y1="12" x2="17" y2="12" /><line x1="10" y1="18" x2="14" y2="18" /></svg>
        Filters{activeCount > 0 && <span style={{ background: IC.accBorder, color: '#fff', borderRadius: 10, fontSize: 10, fontWeight: 700, padding: '1px 6px' }}>{activeCount}</span>}
      </button>
    )
  }
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 7, border: `1px solid ${activeCount > 0 ? IC.accBorder : IC.border2}`, background: activeCount > 0 ? IC.accDim : IC.surface, color: IC.t1, cursor: 'pointer' }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="7" y1="12" x2="17" y2="12" /><line x1="10" y1="18" x2="14" y2="18" /></svg>
        Filters
        {activeCount > 0 && <span style={{ background: IC.accBorder, color: '#fff', borderRadius: 10, fontSize: 10, fontWeight: 700, padding: '1px 6px', minWidth: 16, textAlign: 'center' }}>{activeCount}</span>}
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '110%', right: 0, zIndex: 200, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 9, boxShadow: '0 8px 28px rgba(0,0,0,.18)', padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 260, maxHeight: '70vh', overflowY: 'auto' }}>
          <FilterSidebar data={data} filters={filters} setFilters={setFilters} open popover sidebarTop={sidebarTop} />
        </div>
      )}
    </div>
  )
}

const InventoryHealthInner = React.memo(function InventoryHealthInner({ data, filters, setFilters, sidebarTop, sidebarOpen, setSidebarOpen, asOf, lastSalesDate, allowedTabs, isAdmin = false, invMobile = false, onMenu, v2 = null }) {
  const viewInventoryKpiSummary = useViewTracked('view_inventory_kpi_summary')
  const viewInventoryStockStatus = useViewTracked('view_inventory_stock_status')
  const viewInventoryDoiTable = useViewTracked('view_inventory_doi_table')
  const isMobile = useIsMobile()
  const [search, setSearch] = useState('')
  const searchDebounceRef = useRef(null)
  const handleSearchChange = useCallback(e => {
    const val = e.target.value
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(() => setSearch(val), 250)
  }, [])
  const [expandedSku, setExpandedSku] = useState(null)
  const toggleExpandedSku = useCallback(skuKey => setExpandedSku(k => k === skuKey ? null : skuKey), [])

  const tableScrollRef = useRef(null)
  const vScrollTopRef = useRef(0)
  const [vScrollTop, setVScrollTop] = useState(0)
  const rafRef = useRef(null)
  const ROW_H = 34
  const OVERSCAN = 15
  const useVirtual = false
  useEffect(() => {
    const el = tableScrollRef.current
    if (!el) return
    const onScroll = () => {
      vScrollTopRef.current = el.scrollTop
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => setVScrollTop(el.scrollTop))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => { el.removeEventListener('scroll', onScroll); if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [])
  const [colWidths, setColWidths] = useState(DEFAULT_COL_WIDTHS)
  // Column visibility IS its width — dragging a header border to 0 hides it (Excel's own
  // model), rather than a separate hidden-columns Set that could drift out of sync with the
  // width state. Restoring remembers the width the column had right before it was hidden
  // (DraggableTh's own last-nonzero-width tracking handles the "drag the thin seam back
  // open" case; lastNonZeroWidths below backs the "Columns" menu's one-click restore).
  const [colOrder, setColOrder] = useState(DEFAULT_COL_ORDER)
  const hiddenCols = useMemo(() => new Set(colOrder.filter(k => (colWidths[k] ?? DEFAULT_COL_WIDTHS[k]) === 0)), [colOrder, colWidths])
  const [dragCol, setDragCol] = useState(null)
  const [sort, setSort] = useState({ key: 'avgSaleAll', dir: 'desc' })
  const [pivotSearch, setPivotSearch] = useState('')
  const [slowSearch, setSlowSearch] = useState('')
  const [deadSearch, setDeadSearch] = useState('')

  // "OOS loss" view (top-right button): shown in place of the page until its back button is
  // pressed. Both stay MOUNTED and are swapped with display:none - unmounting this page meant
  // rebuilding the KPI tiles and the big SKU table on every "back", which was visibly slow, and
  // remounting the OOS view re-fetched its data. oosOpened delays mounting it until first use.
  const [showOos, setShowOos] = useState(false)
  const [oosOpened, setOosOpened] = useState(false)
  const openOos = () => { setOosOpened(true); setShowOos(true) }

  // Remembers each column's last nonzero width so hiding it (dragging to 0) and later
  // restoring it — via the seam drag or the "Columns" menu — brings back its old size
  // instead of some arbitrary default.
  const lastNonZeroWidthsRef = React.useRef({ ...DEFAULT_COL_WIDTHS })
  const setColWidth = (key, w) => {
    if (w > 0) lastNonZeroWidthsRef.current[key] = w
    setColWidths(prev => ({ ...prev, [key]: Math.max(0, w) }))
  }
  const restoreColumn = key => setColWidth(key, lastNonZeroWidthsRef.current[key] || DEFAULT_COL_WIDTHS[key] || 100)
  const onSort = key => setSort(prev => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })
  const reorderCols = (draggedKey, targetKey) => setColOrder(prev => {
    const next = [...prev]
    const from = next.indexOf(draggedKey), to = next.indexOf(targetKey)
    if (from === -1 || to === -1) return prev
    next.splice(from, 1)
    next.splice(to, 0, draggedKey)
    return next
  })
  const isDefaultColLayout = colOrder.every((k, i) => k === DEFAULT_COL_ORDER[i]) && colOrder.every(k => (colWidths[k] ?? DEFAULT_COL_WIDTHS[k]) === DEFAULT_COL_WIDTHS[k])
  const resetColLayout = () => { setColOrder(DEFAULT_COL_ORDER); setColWidths(DEFAULT_COL_WIDTHS); lastNonZeroWidthsRef.current = { ...DEFAULT_COL_WIDTHS } }

  // Inventory Detail is scoped to Regular-type facilities only — a SKU's own totalInvt/
  // rtdInvt/rawInvt/rawBlockedInvt are pre-summed across every facility, so re-deriving just
  // the Regular portion means summing its own `.facilities` array (each entry carries its
  // facilityType) instead of trusting the SKU-level fields directly. avgSale/doi/stockStatus
  // are left as the SKU's existing company-wide figures — sales data has no facility-type
  // dimension to split by (only Location grain), so there's no true "Regular-only Avg Sale" to
  // compute; using the full figure is the best available approximation.
  //
  // The Facility slicer (filters.facility) further narrows this down to one or more specific
  // Regular facilities (e.g. just Vadgaon_OPS) — previously a dead filter here (same class of
  // bug as the old Facility Type slicer): the sidebar control existed and looked like it was
  // filtering, but this table's numbers never actually read it.
  const selectedFacilitySet = filters.facility?.length > 0 ? new Set(filters.facility) : null
  // Location narrows which facilities' stock gets summed too, same as the Facility slicer —
  // previously only filteredSkus read filters.location (to decide which SKU rows show up at
  // all), while regularSkus kept summing every Regular facility regardless, so picking "Pune"
  // still showed each SKU's company-wide total instead of just its Pune-location total.
  const selectedLocationSet = filters.location?.length > 0 ? new Set(filters.location) : null
  const regularSkus = useMemo(() => {
    if (!data) return []
    return data.skus.map(s => {
      // s.facilities (with facilityType) is the preferred source; fall back to s.locations
      // when the cached JSON was generated before the facilities field was added to the script.
      const hasFacilities = Array.isArray(s.facilities) && s.facilities.length > 0
      if (hasFacilities) {
        let reg = s.facilities.filter(f => f.facilityType === 'Regular')
        if (selectedFacilitySet) reg = reg.filter(f => selectedFacilitySet.has(f.facility))
        if (selectedLocationSet) reg = reg.filter(f => selectedLocationSet.has(f.location))
        const totalInvt = reg.reduce((sum, f) => sum + (f.totalInvt || 0), 0)
        const rtdInvt = reg.reduce((sum, f) => sum + (f.rtdInvt || 0), 0)
        const rawInvt = reg.reduce((sum, f) => sum + (f.rawInvt || 0), 0)
        const rawBlockedInvt = reg.reduce((sum, f) => sum + (f.rawBlockedInvt || 0), 0)
        return { ...s, totalInvt, rtdInvt, rawInvt, rawBlockedInvt }
      }
      // Legacy JSON: s.locations[] has location/totalInvt/rtdInvt/rawInvt/rawBlockedInvt
      // All entries are Regular warehouses (no facilityType discrimination possible).
      let locs = s.locations || []
      if (selectedLocationSet) locs = locs.filter(l => selectedLocationSet.has(l.location))
      const totalInvt = locs.reduce((sum, l) => sum + (l.totalInvt || 0), 0)
      const rtdInvt = locs.reduce((sum, l) => sum + (l.rtdInvt || 0), 0)
      const rawInvt = locs.reduce((sum, l) => sum + (l.rawInvt || 0), 0)
      const rawBlockedInvt = locs.reduce((sum, l) => sum + (l.rawBlockedInvt || 0), 0)
      return { ...s, totalInvt, rtdInvt, rawInvt, rawBlockedInvt }
    })
  }, [data, selectedFacilitySet, selectedLocationSet])
  // Phone: Website vs warehouse card (same SKU rule as the desktop card, see mobile/healthParity.js)
  const webSkus = useMemo(() => (invMobile ? websiteSkus({ filters, regularSkus, rawSkus: v2?.rawSkus || null }) : null), [invMobile, filters, regularSkus, v2?.rawSkus])

  // KPI row totals for the Regular view — summed from regularSkus (Regular-only inventory),
  // not data.summary (company-wide across every facility type).
  const regularSummary = useMemo(() => {
    const t = { totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0 }
    for (const s of regularSkus) {
      t.totalInvt += s.totalInvt; t.rtdInvt += s.rtdInvt; t.rawInvt += s.rawInvt; t.rawBlockedInvt += s.rawBlockedInvt
    }
    return t
  }, [regularSkus])

  // Warehouse Health cards were still reading data.locations[].byFacilityType — a
  // server-precomputed breakdown by facility TYPE only (Regular/Dark Store/etc.), with no
  // per-facility granularity. So picking a specific Facility in the sidebar (e.g. just
  // Vadgaon_OPS) correctly narrowed the KPI tiles/table above (via regularSkus, which does
  // respect filters.facility) but the PNQ card kept showing the sum of EVERY Regular facility
  // at that location, not just the selected one. Only build this per-location, facility-scoped
  // override when a Facility filter is actually active — otherwise pass through undefined so
  // WhCarousel keeps using the cheaper precomputed data.locations as before.
  const facilityScopedLocations = useMemo(() => {
    if (!selectedFacilitySet || !data) return null
    const byLoc = new Map()
    for (const s of regularSkus) {
      // s.facilities has per-facility granularity needed for Facility slicer;
      // legacy JSON only has s.locations (no facility-level split available).
      const entries = Array.isArray(s.facilities) && s.facilities.length > 0
        ? s.facilities.filter(f => f.facilityType === 'Regular' && selectedFacilitySet.has(f.facility))
        : [] // legacy JSON: can't scope by facility name, byLoc stays empty
      for (const f of entries) {
        const acc = byLoc.get(f.location) || { totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0 }
        acc.totalInvt += f.totalInvt || 0
        acc.rtdInvt += f.rtdInvt || 0
        acc.rawInvt += f.rawInvt || 0
        acc.rawBlockedInvt += f.rawBlockedInvt || 0
        byLoc.set(f.location, acc)
      }
    }
    // avgSale/allocationPct stay as the location's original values — sales data has no
    // facility-level split. Recompute doi and stockStatus from the scoped totalInvt so the
    // card's DOI badge and status chip reflect the selected facility's actual inventory.
    return data.locations.map(loc => {
      const scoped = byLoc.get(loc.location)
      if (!scoped) return { ...loc, totalInvt: 0, rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0, doi: 0, stockStatus: 'Out of Stock', byFacilityType: [] }
      const denom = Math.ceil(loc.avgSale || 0)
      const doi = scoped.totalInvt > 0 && denom === 0 ? null : (denom > 0 ? Math.floor(scoped.totalInvt / denom) : 0)
      const stockStatus = doi == null ? regStockStatus(0, loc.avgSale, scoped.totalInvt) : regStockStatus(doi, loc.avgSale, scoped.totalInvt)
      return { ...loc, ...scoped, doi, stockStatus, byFacilityType: [{ facilityType: 'Regular', ...scoped }] }
    })
  }, [selectedFacilitySet, regularSkus, data])

  // Every sidebar/table slicer below was previously a "dead" filter on this table — each
  // control existed, visually toggled active, and even fed data.filterOptions correctly, but
  // filteredSkus never actually read filters.location/stockStatus/category/subCategory/
  // productId/rtdLevel. The table always showed all 2,427 SKUs no matter what was selected
  // (the note showing "X of 2,427 SKUs" was a live tell — X never moved). Only filters.facility
  // was wired in (fixed earlier). All of them now actually narrow the rows shown.
  const filteredSkus = useMemo(() => {
    if (!data) return []
    let rows = regularSkus
    if (filters.category?.length) rows = rows.filter(r => filters.category.includes(r.category))
    if (filters.subCategory?.length) rows = rows.filter(r => filters.subCategory.includes(r.subCategory))
    if (filters.productId?.length) rows = rows.filter(r => filters.productId.includes(r.sku))
    if (filters.stockStatus?.length) rows = rows.filter(r => filters.stockStatus.includes(r.stockStatus))
    if (filters.rtdLevel?.length) rows = rows.filter(r => filters.rtdLevel.includes(r.rtdLevel))
    if (filters.websiteStatus?.length) rows = rows.filter(r => filters.websiteStatus.includes(r.websiteStatus))
    if (filters.location?.length) {
      const locSet = new Set(filters.location)
      rows = rows.filter(r => {
        const hasFacilities = Array.isArray(r.facilities) && r.facilities.length > 0
        if (hasFacilities) return r.facilities.some(f => f.facilityType === 'Regular' && locSet.has(f.location) && (f.totalInvt || 0) > 0)
        return (r.locations || []).some(l => locSet.has(l.location) && (l.totalInvt || 0) > 0)
      })
    }
    const { key, dir } = sort
    const sign = dir === 'asc' ? 1 : -1
    rows = [...rows].sort((a, b) => {
      const av = key === 'avgSaleAll' ? saleAll(a) : a[key], bv = key === 'avgSaleAll' ? saleAll(b) : b[key]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'string') return sign * av.localeCompare(bv)
      return sign * (av - bv)
    })
    return rows
  }, [data, regularSkus, filters.category, filters.subCategory, filters.productId, filters.stockStatus, filters.rtdLevel, filters.websiteStatus, filters.location, sort])

  // Search applies only to Inventory Detail table — not to pivot/slow-moving/dead-stock
  const detailSkus = useMemo(() => {
    if (!search.trim()) return filteredSkus
    const q = search.trim().toLowerCase()
    return filteredSkus.filter(r => r.sku.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || r.subCategory.toLowerCase().includes(q))
  }, [filteredSkus, search])

  // Footer totals for the Inventory Detail table — sums the measure columns across
  // whatever's currently visible (search + slicers applied), so it reads as "total for
  // what I'm looking at," not the whole unfiltered dataset.
  const tableTotals = useMemo(() => {
    const t = { rtdInvt: 0, rawInvt: 0, rawBlockedInvt: 0, totalInvt: 0, avgSale: 0, orderAllocation: 0, avgSaleAll: 0 }
    for (const s of detailSkus) {
      t.rtdInvt += s.rtdInvt
      t.rawInvt += s.rawInvt
      t.rawBlockedInvt += s.rawBlockedInvt
      t.totalInvt += s.totalInvt
      t.avgSale += s.avgSale
      t.orderAllocation += s.orderAllocation
      t.avgSaleAll += saleAll(s)
    }
    const denominator = Math.ceil(Math.max(t.avgSale, t.orderAllocation))
    t.doi = denominator > 0 ? Math.floor(t.totalInvt / denominator) : null
    return t
  }, [detailSkus])

  // Location-Wise Inventory pivot — always company-wide, not affected by sidebar filters.
  const filteredPivot = useMemo(() => {
    const WH_LOCATIONS = new Set(['PNQ', 'GGN', 'BLR', 'MUM', 'KOL', 'HYD', 'CHN'])
    return {
      locations: data.pivot.locations.filter(l => WH_LOCATIONS.has(l)),
      rows: data.pivot.rows,
    }
  }, [data])

  // Slow Moving / Dead Stock — always company-wide from the pre-computed cache,
  // not affected by sidebar filters. Spare Parts is left out of both (display filter only,
  // decided 2026-10-26; the cache's own "sparepart" check never matched "Spare Parts").
  // Spare covers / spare parts (not for sale) are taken out of both lists and shown as a separate line.
  const filteredSlowMoving = useMemo(() => sellableRows(data.slowMoving), [data])
  const filteredDeadStock = useMemo(() => sellableRows(data.deadStock), [data])
  const nfs = useMemo(() => ({ slow: notForSaleRowUnits(data.slowMoving), dead: notForSaleRowUnits(data.deadStock) }), [data])

  // Export rows flatten each sub-category's collapsed `skus[]` array to one row per SKU —
  // the on-screen table stays collapsed-by-default, but the CSV needs the SKU-level detail.
  // SKU code sets behind the two cards, used by the Inventory Cost Detail filter.
  const slowSkuSet = useMemo(() => new Set(filteredSlowMoving.flatMap(sc => sc.skus.map(s => s.sku))), [filteredSlowMoving])
  const deadSkuSet = useMemo(() => new Set(filteredDeadStock.flatMap(sc => sc.skus.map(s => s.sku))), [filteredDeadStock])
  const slowMovingExportRows = useMemo(() => {
    return filteredSlowMoving.flatMap(sc => sc.skus.map(s => ({
      category: sc.category, subCategory: sc.subCategory, sku: s.sku,
      totalInvt: s.totalInvt, avgSale: s.avgSale, doi: s.doi,
    })))
  }, [filteredSlowMoving])
  const deadStockExportRows = useMemo(() => {
    return filteredDeadStock.flatMap(sc => sc.skus.map(s => ({
      category: sc.category, subCategory: sc.subCategory, sku: s.sku,
      totalInvt: s.totalInvt, avgSale: s.avgSale, doi: s.doi,
    })))
  }, [filteredDeadStock])

  // Location-Wise export: one row per SKU, with a single "Location" column carrying each
  // location's own row — i.e. one row per (SKU, location), not one wide row per SKU.
  const pivotExportRows = useMemo(() => {
    return filteredPivot.rows.flatMap(r =>
      filteredPivot.locations.map(loc => {
        const v = r.byLocation[loc] || { totalInvt: 0, avgSale: 0 }
        return {
          category: r.category, subCategory: r.subCategory, sku: r.sku,
          location: loc, totalInvt: v.totalInvt, avgSale: v.avgSale,
        }
      })
    )
  }, [filteredPivot])

  // Inventory Detail export: one row per (SKU, location) — mirrors the on-screen table's
  // expand-to-locations view, but flattened for CSV instead of collapsed by default.
  const inventoryDetailExportRows = useMemo(() => {
    return detailSkus.flatMap(s =>
      regularLocations(s)
        .filter(l => l.totalInvt > 0 || l.avgSale > 0)
        .map(l => ({
          category: s.category, subCategory: s.subCategory, sku: s.sku, location: l.location,
          rtdInvt: l.rtdInvt, rawInvt: l.rawInvt, rawBlockedInvt: l.rawBlockedInvt,
          totalInvt: l.totalInvt, avgSaleAll: l.avgSaleAll ?? saleAll(l), avgSale: l.avgSale, bestWindowSale: s.bestWindowSale ?? '', doi: l.doi, stockStatus: l.stockStatus,
          websiteStatus: s.websiteStatus,
        }))
    )
  }, [detailSkus])

  // Mobile "⋯" menu: the same four CSV exports as the desktop Export buttons. Registered once per
  // mobile/desktop switch (the rows are read from a ref when tapped): some filters rebuild the rows
  // on every render, and re-registering then would loop through the parent's state.
  const exportRowsRef = useRef(null)
  useEffect(() => { exportRowsRef.current = { inventoryDetailExportRows, pivotExportRows, slowMovingExportRows, deadStockExportRows } })
  useEffect(() => {
    if (!onMenu) return
    const rows = k => exportRowsRef.current?.[k] || []
    onMenu(invMobile ? [
      { id: 'detail', group: 'Export CSV', label: 'Inventory detail', onSelect: () => exportCsv('inventory_detail.csv', DETAIL_EXPORT_COLS, rows('inventoryDetailExportRows')) },
      { id: 'pivot', group: 'Export CSV', label: 'Location-wise inventory', onSelect: () => exportCsv('location_wise_inventory.csv', PIVOT_EXPORT_COLS, rows('pivotExportRows')) },
      { id: 'slow', group: 'Export CSV', label: 'Slow moving', onSelect: () => exportCsv('slow_moving.csv', AGEING_EXPORT_COLS, rows('slowMovingExportRows')) },
      { id: 'dead', group: 'Export CSV', label: 'Dead stock', onSelect: () => exportCsv('dead_stock.csv', AGEING_EXPORT_COLS, rows('deadStockExportRows')) },
    ] : [])
  }, [onMenu, invMobile])

  if (!data) return null

  // Users with only inventory:detail access see just the Inventory Detail table — KPIs and
  // Warehouse Health are hidden. Full inventory access (or admin) sees everything.
  const showDetailOnly = allowedTabs != null && !allowedTabs.includes('inventory') && allowedTabs.includes('inventory:detail')

  // Below 1024px: the mobile view (INVENTORY_MOBILE_REDESIGN_PROMPT.md §2), Regular facilities only.
  if (invMobile) {
    return (
      <InventoryHealthMobile data={data} regular={regularSummary} locations={facilityScopedLocations || data.locations} lastSalesDate={lastSalesDate}
        showDetailOnly={showDetailOnly}
        skus={filteredSkus} pivot={filteredPivot} regularLocations={regularLocations} filterKey={JSON.stringify(filters)}
        rtdLevel={filters.rtdLevel || []} setRtdLevel={v => setFilters(f => ({ ...f, rtdLevel: v }))} rtdOptions={data.filterOptions?.rtdLevels || []}
        slow={filteredSlowMoving} dead={filteredDeadStock} nfs={nfs}
        allowedTabs={allowedTabs} detailSkus={detailSkus} slowSkus={slowSkuSet} deadSkus={deadSkuSet} webSkus={webSkus}
        history={isAdmin && !showDetailOnly ? <LazyOnView><HistoryMobile filters={filters} skus={data.skus} /></LazyOnView> : null} />
    )
  }

  // New desktop layout (admin "Use new layout"): same derived values, laid out by HealthDesktopV2. The old render below is untouched.
  if (v2) {
    const costNode = (allowedTabs == null || allowedTabs.includes('inventory:cost')) ? <InventoryCostTable v2 skus={detailSkus} isAdmin={allowedTabs == null} slowSkus={slowSkuSet} deadSkus={deadSkuSet} /> : null
    // New-layout Inventory history card (v7.5): same data and endpoints as main's history section, laid out as one card.
    const historyNode = isAdmin && !showDetailOnly ? <LazyOnView minHeight={520}><HistoryCardV2 filters={filters} search={search} skus={data.skus} /></LazyOnView> : null
    return (
      <HealthDesktopV2 m={{ historyNode,
        data, filters, setFilters, v2: { open: v2.oosOpen, setOpen: v2.setOosOpen, active: v2.active }, rawSkus: v2.rawSkus, regularSummary, whLocations: facilityScopedLocations || data.locations, regularSkus,
        asOf, lastSalesDate, showDetailOnly, FilterPanel: FilterSidebar, detailSkus, tableTotals, sort, onSort, expandedSku, toggleExpandedSku, regularLocations, COLUMN_DEFS, DEFAULT_COL_ORDER, DEFAULT_HIDDEN_COLS, saleAll, fmtDays,
        handleSearchChange, exportCsv, DETAIL_EXPORT_COLS, PIVOT_EXPORT_COLS, AGEING_EXPORT_COLS,
        exportRows: { detail: inventoryDetailExportRows, pivot: pivotExportRows, slow: slowMovingExportRows, dead: deadStockExportRows },
        costNode, pivotSearch, setPivotSearch, filteredPivot, PivotTable: PivotV2, SubCatStockTable: SubCatV2, slowSearch, setSlowSearch, deadSearch, setDeadSearch, filteredSlow: filteredSlowMoving, filteredDead: filteredDeadStock, nfs,
      }} />
    )
  }

  // The collapse-toggle button used to sit in normal document flow right after the fixed
  // sidebar, assuming it would land flush against the sidebar's edge — but a position:fixed
  // sibling doesn't participate in flow at all, so this button's actual position depended on
  // where its own flow-placeholder happened to land, not on the sidebar's real edge. Fixing
  // the button's own position relative to the same --sb CSS variable the sidebar uses keeps
  // them locked together.
  return (
    <>
    {oosOpened && (
      <div className="inv-main-content" style={{ display: showOos ? 'block' : 'none', flex: 1, minWidth: 0, paddingLeft: 12, paddingRight: 24, paddingTop: 16 }}>
        <OosLossView onBack={() => setShowOos(false)} lastSalesDate={lastSalesDate} />
      </div>
    )}
    <div style={{ display: showOos ? 'none' : 'flex', gap: 0 }}>
      {isMobile && <FilterSidebar data={data} filters={filters} setFilters={setFilters} open={sidebarOpen} onClose={() => setSidebarOpen(false)} isMobile={isMobile} sidebarTop={sidebarTop} />}

      {/* The collapse toggle is position:fixed and docked against the nav rail, so it no
          longer sits where content begins - this padding is just the page gutter. */}
      <div className="inv-main-content" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18, paddingLeft: 12, paddingRight: 24, paddingTop: 16 }}>

{/* Top row: snapshot info + OOS loss + Filters popover, right-aligned */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {asOf && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1, lineHeight: 1.3 }}>
                <span style={{ fontSize: 10.5, color: IC.t3, whiteSpace: 'nowrap' }}>
                  Snapshot {new Date(asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata', hour12: true })}
                </span>
                {lastSalesDate && (
                  <span style={{ fontSize: 10.5, color: IC.t3, whiteSpace: 'nowrap' }}>
                    Latest sales {new Date(lastSalesDate + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                )}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button onClick={openOos} title="Out-of-stock SKUs: days out, avg daily sale, ASP and the sale lost"
                style={{ fontSize: 11, fontWeight: 600, color: IC.acc, background: IC.accDim, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                OOS loss ↗
              </button>
              <InvFilterPopover filters={filters} setFilters={setFilters} data={data} sidebarTop={sidebarTop} isMobile={isMobile} setSidebarOpen={setSidebarOpen} />
            </div>
          </div>
        </div>

        <>

        {/* KPI row — desktop: 7-col grid; mobile: swipe carousel */}
        {!showDetailOnly && <div ref={viewInventoryKpiSummary}><KpiCarousel>
          <KpiTile compact label="Total Inventory" value={fmtNum(regularSummary.totalInvt)} unit="units" icon="/inv-icon-total.png" />
          <KpiTile compact label="RTD Inventory" value={fmtNum(regularSummary.rtdInvt)} unit="units" icon="/inv-icon-rtd.jpg" />
          <KpiTile compact label="RAW Inventory" value={fmtNum(regularSummary.rawInvt)} unit="units" icon="/inv-icon-raw.png" />
          <KpiTile compact label="Blocked RAW" value={fmtNum(regularSummary.rawBlockedInvt)} unit="units" accent={IC.status.Low.c} icon="/inv-icon-blocked.png" />
          <KpiTile compact label="Avg Sale (B2C)" value={fmtNum(data.summary.avgSaleB2C)} unit="units/day" icon="/inv-icon-avgsale.png" />
          <KpiTile compact label="Total Avg Sale" value={fmtNum(data.summary.totalAvgSale)} unit="units/day" icon="/inv-icon-totalavgsale.png" />
          <KpiTile compact label="Days of Inventory" value={data.summary.doi} unit="days" accent={statusFor('doiTile', data.summary.doi) === 'bad' ? IC.status.Critical.c : IC.positive} icon="/inv-icon-doi.png" />
        </KpiCarousel></div>}

        {/* Warehouse Health — desktop: GlassCard grid; mobile: swipe carousel */}
        {!showDetailOnly && <div ref={viewInventoryStockStatus}><WhCarousel locations={facilityScopedLocations || data.locations} filters={filters} facilityTypes={['Regular']} /></div>}


        {/* Main inventory table */}
        <div className="inv-detail-card" ref={viewInventoryDoiTable}><GlassCard
          title="Inventory Detail"
          note={<span className="inv-detail-desktop-only">{`${fmtInt(detailSkus.length)} of ${fmtInt(data.rawSkuCount ?? data.skus.length)} SKUs`}</span>}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="inv-detail-desktop-only"><SearchableMultiSelect label="RTD Level" options={data.filterOptions.rtdLevels} selected={filters.rtdLevel || []}
                onChange={v => setFilters(f => ({ ...f, rtdLevel: v }))} width={SLICER_WIDTH} height={SLICER_HEIGHT} /></span>
              <input placeholder="Search…" onChange={handleSearchChange}
                className="inv-detail-search"
                style={{ background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', color: IC.t1, fontSize: 12, width: 238, maxWidth: '100%', boxSizing: 'border-box' }} />
              <span className="inv-detail-desktop-only"><ColumnVisibilityMenu columnDefs={COLUMN_DEFS} order={colOrder} hidden={hiddenCols} onShow={restoreColumn} /></span>
              {!isDefaultColLayout && (
                <span className="inv-detail-desktop-only">
                  <button onClick={resetColLayout}
                    style={{ fontSize: 11, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer' }}>
                    ↺ Reset columns
                  </button>
                </span>
              )}
              <span className="inv-detail-desktop-only"><ExportButton filename="inventory_detail.csv" rows={inventoryDetailExportRows} columns={DETAIL_EXPORT_COLS} /></span>
            </div>
          }
        >
        {/* Mobile table: sticky Product ID + 6 scrollable cols */}
        <MobDetailTable filteredSkus={detailSkus} tableTotals={tableTotals} expandedSku={expandedSku} setExpandedSku={toggleExpandedSku} TABLE_SCROLL_HEIGHT={TABLE_SCROLL_HEIGHT} />
        {/* Desktop table */}
        <div className="inv-detail-desktop-only" ref={tableScrollRef} style={{ maxHeight: TABLE_SCROLL_HEIGHT, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: IC.surface }}>
              <tr>
                {colOrder.map(key => {
                  const def = COLUMN_DEFS[key]
                  return (
                    <DraggableTh key={key} label={def.label} sortKey={key} sortState={sort} onSort={onSort} align={def.align}
                      width={colWidths[key] ?? DEFAULT_COL_WIDTHS[key]} onResize={w => setColWidth(key, w)}
                      group={def.group} onReorder={reorderCols} dragState={dragCol} setDragState={setDragCol} />
                  )
                })}
              </tr>
              {/* Divider as a real filler row (genuine table content, 1px tall) — border/box-shadow
                  on this sticky <thead> proved unreliable across several tables on this page. */}
              <tr style={{ height: 1 }}><td colSpan={colOrder.length} style={{ padding: 0, height: 1, background: IC.border }} /></tr>
            </thead>
            <tbody>
              {(() => {
                const containerH = tableScrollRef.current ? tableScrollRef.current.clientHeight : window.innerHeight * 0.58
                const startIdx = useVirtual ? Math.max(0, Math.floor(vScrollTop / ROW_H) - OVERSCAN) : 0
                const endIdx = useVirtual ? Math.min(detailSkus.length, Math.ceil((vScrollTop + containerH) / ROW_H) + OVERSCAN) : detailSkus.length
                const topSpacerH = useVirtual ? startIdx * ROW_H : 0
                const bottomSpacerH = useVirtual ? (detailSkus.length - endIdx) * ROW_H : 0
                return (
                  <>
                    {topSpacerH > 0 && <tr style={{ height: topSpacerH }}><td colSpan={colOrder.length} /></tr>}
                    {detailSkus.slice(startIdx, endIdx).map((s, relIdx) => {
                const i = startIdx + relIdx
                const activeLocations = regularLocations(s).filter(l => l.totalInvt > 0 || l.avgSale > 0)
                return (
                  <React.Fragment key={`${s.skuKey || 'sku'}-${i}`}>
                    <tr onClick={() => toggleExpandedSku(s.skuKey)}
                      className="inv-sku-row"
                      style={{ borderBottom: `1px solid ${IC.border}`, height: 34, contentVisibility: 'auto', containIntrinsicSize: '0 34px' }}>
                      {colOrder.map(key => {
                        if (hiddenCols.has(key)) return <td key={key} style={{ padding: 0, width: 0, overflow: 'hidden' }} />
                        const def = COLUMN_DEFS[key]
                        const cellStyle = { padding: '7px 10px', textAlign: def.align, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
                        if (key === 'category') return <td key={key} style={{ ...cellStyle, color: IC.t2 }}>{s.category}</td>
                        if (key === 'subCategory') return <td key={key} style={{ ...cellStyle, color: IC.t2 }}>{s.subCategory}</td>
                        if (key === 'sku') return (
                          <td key={key} style={{ ...cellStyle, fontWeight: 600, color: IC.t1 }}>
                            <span style={{ color: IC.t3, marginRight: 6, display: 'inline-block', transform: expandedSku === s.skuKey ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
                            {s.sku}
                          </td>
                        )
                        if (key === 'rtdInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>{fmtInt(s.rtdInvt)}</td>
                        if (key === 'rawInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(s.rawInvt)}</td>
                        if (key === 'rawBlockedInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.status.Low.c }}>{fmtInt(s.rawBlockedInvt)}</td>
                        if (key === 'totalInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtInt(s.totalInvt)}</td>
                        if (key === 'avgSaleAll') return <td key={key} title="All channels (B2C + B2B + PO), per day. DOI divides by this." style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(saleAll(s))}</td>
                        if (key === 'avgSale') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(s.avgSale)}</td>
                        if (key === 'bestWindowSale') return <td key={key} title="Best average per day over any 7+ day run in the last 90 days, all channels" style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{s.bestWindowSale == null ? '—' : fmtInt(s.bestWindowSale)}</td>
                        if (key === 'doi') return <td key={key} title={doiBasisTip(s.totalInvt, s.avgSale, s.orderAllocation)} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: IC.t1 }}>{fmtDays(s.doi)}d</td>
                        if (key === 'stockStatus') return <td key={key} style={cellStyle}><StatusChip status={s.stockStatus} /></td>
                        if (key === 'websiteStatus') return <td key={key} style={cellStyle}><WebsiteStatusBadge status={s.websiteStatus} stockStatus={s.stockStatus} /></td>
                        return null
                      })}
                    </tr>
                    {expandedSku === s.skuKey && activeLocations.length === 0 && (
                      <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: `1px solid ${IC.border}`, height: 30 }}>
                        <td colSpan={colOrder.length} style={{ padding: '6px 10px 6px 34px', color: IC.t3, fontSize: 11.5 }}>No location-level stock.</td>
                      </tr>
                    )}
                    {expandedSku === s.skuKey && activeLocations.map(l => (
                      <tr key={s.skuKey + l.location} className="inv-loc-row" style={{ background: 'rgba(0,0,0,0.02)', borderBottom: `1px solid ${IC.border}`, height: 30 }}>
                        {colOrder.map(key => {
                          if (hiddenCols.has(key)) return <td key={key} style={{ padding: 0, width: 0, overflow: 'hidden' }} />
                          const def = COLUMN_DEFS[key]
                          const cellStyle = { padding: '6px 10px', textAlign: def.align, fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
                          // Category/Sub-category stay blank on location rows — the location label
                          // sits one tab in, directly under the Product ID column (not the row start).
                          if (key === 'category') return <td key={key} style={cellStyle} />
                          if (key === 'subCategory') return <td key={key} style={cellStyle} />
                          if (key === 'sku') return <td key={key} style={{ ...cellStyle, color: IC.t3, paddingLeft: 24 }}>↳ {l.location}</td>
                          if (key === 'rtdInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>{fmtInt(l.rtdInvt)}</td>
                          if (key === 'rawInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t2 }}>{fmtInt(l.rawInvt)}</td>
                          if (key === 'rawBlockedInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.status.Low.c }}>{fmtInt(l.rawBlockedInvt)}</td>
                          if (key === 'totalInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t1, fontWeight: 700 }}>{fmtInt(l.totalInvt)}</td>
                          if (key === 'avgSaleAll') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t2 }}>{fmtInt(l.avgSaleAll ?? l.avgSale)}</td>
                          if (key === 'avgSale') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t2 }}>{fmtInt(l.avgSale)}</td>
                          if (key === 'bestWindowSale') return <td key={key} style={cellStyle} />
                          if (key === 'doi') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums', color: IC.t1, fontWeight: 700 }}>{fmtDays(l.doi)}d</td>
                          if (key === 'stockStatus') return <td key={key} style={cellStyle}><StatusChip status={l.stockStatus} /></td>
                          if (key === 'websiteStatus') return <td key={key} style={cellStyle} />
                          return null
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                )
                    })}
                    {bottomSpacerH > 0 && <tr style={{ height: bottomSpacerH }}><td colSpan={colOrder.length} /></tr>}
                  </>
                )
              })()}
            </tbody>
            <tfoot>
              {/* Total row — sticky to the bottom of the scroll area, sums whatever's
                  currently visible (search + slicers applied). This table has no vertical
                  borders between its category/sub-category/sku columns anywhere (data rows
                  included — separated by padding alone, by design), so its Total/SKU-count
                  cells were reading as merged once the footer background shifted off pure
                  white — kept on IC.surface here (unlike the header, and unlike every other
                  table's footer on this page) specifically to preserve that separation. */}
              <tr style={{ height: 1 }}><td colSpan={colOrder.length} style={{ padding: 0, height: 1, background: IC.border }} /></tr>
              <tr style={{
                position: 'sticky', bottom: 0, zIndex: 1, background: IC.surface, height: 34,
              }}>
                {colOrder.map(key => {
                  if (hiddenCols.has(key)) return <td key={key} style={{ padding: 0, width: 0, overflow: 'hidden' }} />
                  const def = COLUMN_DEFS[key]
                  const cellStyle = { padding: '7px 10px', textAlign: def.align, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, color: IC.t1 }
                  if (key === 'category') return <td key={key} style={cellStyle}>Total</td>
                  if (key === 'subCategory') return <td key={key} style={cellStyle} />
                  if (key === 'sku') return <td key={key} style={{ ...cellStyle, fontSize: 11, color: IC.t3, fontWeight: 500 }}>{detailSkus.length} SKUs</td>
                  if (key === 'rtdInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.rtdInvt)}</td>
                  if (key === 'rawInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.rawInvt)}</td>
                  if (key === 'rawBlockedInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.rawBlockedInvt)}</td>
                  if (key === 'totalInvt') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.totalInvt)}</td>
                  if (key === 'avgSaleAll') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.avgSaleAll)}</td>
                  if (key === 'avgSale') return <td key={key} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtInt(tableTotals.avgSale)}</td>
                  if (key === 'bestWindowSale') return <td key={key} style={cellStyle} />
                  if (key === 'doi') return <td key={key} title={doiBasisTip(tableTotals.totalInvt, tableTotals.avgSale, tableTotals.orderAllocation)} style={{ ...cellStyle, fontVariantNumeric: 'tabular-nums' }}>{fmtDays(tableTotals.doi)}d</td>
                  if (key === 'stockStatus') return <td key={key} style={cellStyle} />
                  if (key === 'websiteStatus') return <td key={key} style={cellStyle} />
                  return null
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </GlassCard></div>

      {/* Location-wise pivot table — hidden on mobile */}
      {!showDetailOnly && <>
      <div className="inv-detail-desktop-only"><GlassCard title="Location-Wise Inventory & Avg Sale"
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="text" value={pivotSearch} onChange={e => setPivotSearch(e.target.value)}
              placeholder="Search category / sub-category / SKU…"
              style={{ fontSize: 11.5, padding: '6px 10px', borderRadius: 7, background: IC.surface, color: IC.t1, border: `1px solid ${IC.border2}`, width: 260, boxSizing: 'border-box' }} />
            <ExportButton filename="location_wise_inventory.csv" rows={pivotExportRows} columns={PIVOT_EXPORT_COLS} />
          </div>
        }>
        <PivotTable pivot={filteredPivot} search={pivotSearch} facilityTypeFilter={['Regular']} />
      </GlassCard></div>

      {/* Slow-moving + Dead stock — each card sits in its own minWidth:0 wrapper div,
          on top of GlassCard's own minWidth:0, so this two-card row can't be pushed wider
          than its grid track by anything inside (e.g. SubCatStockTable's own scroll area)
          — the actual cause of the page-wide horizontal scroll/misalignment bug reported
          earlier. Belt-and-suspenders: the constraint is enforced at both the grid-item
          wrapper level and the card level, not relying on either alone. */}
      <div className="inv-2col-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'stretch', paddingBottom: 20 }}>
        <div style={{ minWidth: 0 }}>
        <GlassCard title={<><span className="inv-detail-desktop-only">Slow Moving Sub-categories</span><span className="inv-detail-mobile-only">Slow Moving</span></>}
          action={<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input placeholder="Search…" value={slowSearch} onChange={e => setSlowSearch(e.target.value)}
              className="inv-detail-search"
              style={{ background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', color: IC.t1, fontSize: 12, width: 238, maxWidth: '100%', boxSizing: 'border-box' }} />
            <span className="inv-detail-desktop-only"><ExportButton filename="slow_moving.csv" rows={slowMovingExportRows} columns={AGEING_EXPORT_COLS} /></span>
          </div>}>
          <SubCatStockTable rows={filteredSlowMoving} emptyLabel="No slow-moving sub-categories flagged." search={slowSearch} />
          {nfs.slow > 0 && <div style={{ fontSize: 11, color: IC.t3, marginTop: 8 }}>{notForSaleText(nfs.slow)} (spare covers, left out of the list)</div>}
        </GlassCard>
        </div>

        <div id="inv-dead-stock" style={{ minWidth: 0, scrollMarginTop: 12 }}>
        <GlassCard title={<><span className="inv-detail-desktop-only">Dead Stock Sub-categories</span><span className="inv-detail-mobile-only">Dead Stock</span></>}
          action={<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input placeholder="Search…" value={deadSearch} onChange={e => setDeadSearch(e.target.value)}
              className="inv-detail-search"
              style={{ background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', color: IC.t1, fontSize: 12, width: 238, maxWidth: '100%', boxSizing: 'border-box' }} />
            <span className="inv-detail-desktop-only"><ExportButton filename="dead_stock.csv" rows={deadStockExportRows} columns={AGEING_EXPORT_COLS} /></span>
          </div>}>
          <SubCatStockTable rows={filteredDeadStock} emptyLabel="No dead stock right now." search={deadSearch} />
          {nfs.dead > 0 && <div style={{ fontSize: 11, color: IC.t3, marginTop: 8 }}>{notForSaleText(nfs.dead)} (spare covers, left out of the list)</div>}
        </GlassCard>
        </div>
      </div>

      {/* Inventory history (admin only): follows Health's filters + search; loads when scrolled into view. */}
      {isAdmin && !showDetailOnly && <LazyOnView><HistoryDesktop filters={filters} search={search} skus={data.skus} /></LazyOnView>}

      {/* Bottom of the page: same SKUs as Inventory Detail (slicers + search applied), valued at COGS.
          COGS-based valuation: admins, plus members granted 'inventory:cost' (Profile > permissions). */}
      {(allowedTabs == null || allowedTabs.includes('inventory:cost')) && <div style={{ paddingBottom: 20 }}><InventoryCostTable skus={detailSkus} isAdmin={allowedTabs == null} slowSkus={slowSkuSet} deadSkus={deadSkuSet} /></div>}
      </>}

        </>
      </div>
    </div>
    </>
  )
})

// TEMP: warehouse data feed (Daton/Uniware sync into Unicommerce_V5_Inventory_Shelfwise_Inventory)
// has been stuck since 31-Dec-2026 15:44 UTC, so Health's numbers are not trustworthy right now.
// Remove this flag and the <MaintenanceOverlay> below once the feed is confirmed fixed.
const HEALTH_UNDER_MAINTENANCE = true

function MaintenanceOverlay() {
  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: 50,
      backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
      background: 'rgba(15, 17, 21, 0.35)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, padding: '32px 40px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.25)', textAlign: 'center', maxWidth: 380,
      }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🛠️</div>
        <div style={{ fontSize: 18, fontWeight: 700, color: '#111', marginBottom: 8 }}>
          Inventory Health is under maintenance
        </div>
        <div style={{ fontSize: 14, color: '#666', lineHeight: 1.5 }}>
          We're fixing a data feed issue. Numbers on this page may be inaccurate right now. Check back shortly.
        </div>
      </div>
    </div>
  )
}

export default function InventoryHealthPage({ data, filters, setFilters, sidebarTop, asOf, lastSalesDate, allowedTabs, isAdmin = false, invMobile, onMenu, v2 = null }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  if (!data) return null
  return (
    <div style={{ position: 'relative' }}>
      <InventoryHealthInner
        data={data} filters={filters} setFilters={setFilters}
        sidebarTop={sidebarTop} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen}
        asOf={asOf} lastSalesDate={lastSalesDate} allowedTabs={allowedTabs} isAdmin={isAdmin} invMobile={invMobile} onMenu={onMenu} v2={v2}
      />
      {HEALTH_UNDER_MAINTENANCE && <MaintenanceOverlay />}
    </div>
  )
}

// Exported so InventoryPage can render this panel inside the top-bar Filters popover.
export { FilterSidebar as HealthFilterSidebar }
