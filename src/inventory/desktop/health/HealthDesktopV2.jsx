import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Card, Seg, Tile, Group, SplitBox, Stands, ExportMenu, Chips, Info, QuickPills } from '../shared/ivKit.jsx'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import FilterDrawer from '../../../shell/FilterDrawer.jsx'
import ExportButton from '../../../shell/ExportButton.jsx'
import ViewAllModal from '../../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../../shell/useViewAll.js'
import { chipsFor } from '../../../shell/filterKit.js'
import { IV_STATUS, IV_STATUS_ORDER, statusColor, allocClass, fmtInt, fmtUnitsShort, fmtIstTime } from '../shared/ivFormat.js'
import { healthLines, stockOutRows } from './healthInsights.js'
import { useOosData, stockedSkus, oosSummary } from '../../oosData.js'
import { useWebsiteActions } from '../../useWebsiteActions.js'
import OosLossView from '../../OosLossView.jsx'
import { usePublishActions } from '../../../actions/useActions.js'
import { rankActions } from '../../../actions/actionModel.js'
import { buildHealthActions } from '../../inventoryActionRules.js'
import { notForSaleText } from '../../notForSale.js'

// Inventory Health, new desktop layout. Every number comes from the same derived values the old page uses (passed in as `m` by
// InventoryHealthPage.jsx): this file only lays them out. Nothing here fetches except the OOS file the OOS view already reads.
const SORT_KEYS = ['category', 'subCategory', 'sku', 'rtdInvt', 'rawInvt', 'rawBlockedInvt', 'totalInvt', 'avgSaleAll', 'avgSale', 'bestWindowSale', 'doi', 'stockStatus', 'websiteStatus']
const SHORT = { category: 'Category', subCategory: 'Sub-category', sku: 'Product ID', rtdInvt: 'RTD', rawInvt: 'RAW', rawBlockedInvt: 'Blocked', totalInvt: 'Total', avgSaleAll: 'Avg sale', avgSale: 'D2C avg', bestWindowSale: 'Best window', doi: 'DOI', stockStatus: 'Status', websiteStatus: 'Website' }
const doiBand = d => (d == null ? '' : d <= 2 ? 'Critical' : d <= 15 ? 'Low' : d <= 45 ? 'Sufficient' : 'Excess')
const dd = v => (v === '—' || v == null || v === '' ? '—' : `${v}d`)
const BAD = new Set(['Out of Stock', 'Critical'])

function StatusLabel({ s }) { return <span className="iv-st"><i className="iv-dot" style={{ background: statusColor(s) }} />{s}</span> }

function WebChip({ status, stock }) {
  const live = status === 'Live'
  const red = live && BAD.has(stock)
  const c = red ? IV_STATUS.Critical : live ? IV_STATUS.Sufficient : (BAD.has(stock) ? IV_STATUS['Dead / No Sale'] : IV_STATUS.Low)
  return <span className="iv-st" style={{ color: red ? IV_STATUS.Critical : undefined }}><i className="iv-dot" style={{ background: c }} />{live ? 'Live' : 'Stock out'}</span>
}

function useClickAway(open, setOpen) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const on = e => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('[data-smsel-panel]')) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open, setOpen])
  return ref
}

function ColumnsMenu({ order, hidden, toggle, reset, labels }) {
  const [open, setOpen] = useState(false)
  const ref = useClickAway(open, setOpen)
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="iv-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>Columns ▾</button>
      {open && (
        <div className="iv-menu" role="menu" style={{ right: 'auto', left: 0, minWidth: 220 }}>
          <b>Show columns</b>
          {order.map(k => (
            <button key={k} type="button" role="menuitemcheckbox" aria-checked={!hidden.has(k)} onClick={() => toggle(k)}>{hidden.has(k) ? '☐' : '☑'} {labels[k]}</button>
          ))}
          <button type="button" onClick={reset} style={{ color: '#1f5a3d', fontWeight: 700 }}>Reset columns</button>
        </div>
      )}
    </div>
  )
}

// ── Warehouse health cards ────────────────────────────────────────────────────────────────────────────────────────────
function WarehouseCards({ locations, filters }) {
  const locSel = filters.location?.length ? new Set(filters.location) : null
  const stSel = filters.stockStatus?.length ? new Set(filters.stockStatus) : null
  const cards = locations.filter(l => (l.totalInvt > 0 || l.avgSale > 0) && (!locSel || locSel.has(l.location)) && (!stSel || stSel.has(l.stockStatus)))
  const over = cards.filter(l => l.allocationPct != null && l.allocationPct > 110)
  const under = cards.filter(l => l.allocationPct != null && l.allocationPct < 90)
  const topCover = [...cards].filter(l => l.doi != null).sort((a, b) => b.doi - a.doi)[0]
  const chips = [
    over.length && { label: 'Over-shipping', tone: 'watch', text: over.map(l => `${l.location} ${Math.round(l.allocationPct)}%`).join(', ') },
    under.length && { label: 'Under-served', tone: 'bad', text: under.map(l => `${l.location} ${Math.round(l.allocationPct)}%`).join(', ') },
    topCover && { label: 'Most cover', tone: 'watch', text: `${topCover.location} ${fmtInt(topCover.doi)} days` },
  ].filter(Boolean)
  return (
    <Card title="Warehouse health" info={`DOI = stock ÷ the larger of Avg sale and the orders allocated to the warehouse per day, so stock ÷ Avg sale shown here can differ from DOI. Allocation = units shipped from the warehouse per day ÷ its average sale (all sales types), over the last ${filters.avgSaleWindowDays || 7} days. Sales & allocation shows a different Allocation: shipped ÷ regional demand for the dates picked there.`} sub={`${cards.length} ${cards.length === 1 ? 'location' : 'locations'}${locSel || stSel ? ' · following the Location and Status filters' : ''}`}>
      {cards.length ? <Chips items={chips} /> : null}
      {cards.length === 0 ? <div className="iv-note">No warehouse matches the filters.</div> : (
        <div className="iv-wh" style={{ '--n': 7 }}>
          {cards.map(l => {
            const rtd = l.totalInvt > 0 ? l.rtdInvt / l.totalInvt * 100 : 0
            const al = l.allocationPct
            const pos = al == null ? null : Math.min(150, Math.max(0, al)) / 150 * 100
            return (
              <div className="iv-whc" key={l.location} style={{ borderTop: `3px solid ${statusColor(l.stockStatus)}` }}>
                <div className="h"><span>{l.location}</span><span className="iv-st" title={l.stockStatus}><i className="iv-dot" style={{ background: statusColor(l.stockStatus) }} /><span className="t">{l.stockStatus}</span></span></div>
                <div className="u" title={`${fmtInt(l.totalInvt)} units`}>{fmtUnitsShort(l.totalInvt)} <span className="iv-note">units</span></div>
                <div className="r"><span>DOI</span><b className={l.doi != null && l.doi > 90 ? 'red' : ''}>{l.doi == null ? '–' : `${fmtInt(l.doi)} d`}</b></div>
                <div className="iv-bar2" title={`RTD ${fmtInt(l.rtdInvt)} · RAW ${fmtInt(l.rawInvt)}`}><i style={{ width: `${rtd}%`, background: '#1f5a3d' }} /><i style={{ width: `${100 - rtd}%`, background: '#8fb8a0' }} /></div>
                <div className="r"><span>RTD {fmtUnitsShort(l.rtdInvt)}</span><span>RAW {fmtUnitsShort(l.rawInvt)}</span></div>
                <div className="r"><span>Avg sale</span><b>{fmtInt(l.avgSale)}/d</b></div>
                <div className="r"><span>Allocation</span><b className={`iv-ar ${allocClass(al)}`}>{al == null ? '–' : `${Math.round(al)}%`}</b></div>
                <div className="iv-band" title="Healthy band 90–110%"><span className="z" style={{ left: `${90 / 150 * 100}%`, width: `${20 / 150 * 100}%` }} />{pos != null && <span className="m" style={{ left: `calc(${pos}% - 1px)` }} />}</div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

// ── Inventory detail ──────────────────────────────────────────────────────────────────────────────────────────────────
function DetailCard({ m }) {
  const { data, filters, setFilters, regularSkus, rawSkus, detailSkus, tableTotals, sort, onSort, expandedSku, toggleExpandedSku, regularLocations, COLUMN_DEFS, DEFAULT_COL_ORDER, DEFAULT_HIDDEN_COLS, saleAll, fmtDays } = m
  const [hidden, setHidden] = useState(() => new Set(DEFAULT_HIDDEN_COLS))
  const baseOrder = DEFAULT_COL_ORDER.filter(k => SORT_KEYS.includes(k))
  const [order, setOrder] = useState(baseOrder)
  const [dragKey, setDragKey] = useState(null)
  const [wOver, setWOver] = useState({}) // widths set by dragging a header edge (weights: the table still fills its card)
  const moveCol = (from, to) => { if (!from || !to || from === to) return; setOrder(o => { const n = o.filter(k => k !== from); n.splice(n.indexOf(to), 0, from); return n }) }
  const cols = order.filter(k => !hidden.has(k))
  const labels = Object.fromEntries(order.map(k => [k, COLUMN_DEFS[k]?.label || SHORT[k]]))
  const toggleCol = k => setHidden(h => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n })
  // Status counts: the same rows as the table but ignoring the Status filter itself, so each option shows what picking it would give.
  const counts = useMemo(() => {
    let rows = rawSkus || regularSkus // unfiltered feed, so every status keeps its count while one is picked
    if (filters.category?.length) rows = rows.filter(r => filters.category.includes(r.category))
    if (filters.subCategory?.length) rows = rows.filter(r => filters.subCategory.includes(r.subCategory))
    if (filters.productId?.length) rows = rows.filter(r => filters.productId.includes(r.sku))
    if (filters.rtdLevel?.length) rows = rows.filter(r => filters.rtdLevel.includes(r.rtdLevel))
    if (filters.websiteStatus?.length) rows = rows.filter(r => filters.websiteStatus.includes(r.websiteStatus))
    if (filters.location?.length) {
      const set = new Set(filters.location)
      rows = rows.filter(r => (Array.isArray(r.facilities) && r.facilities.length > 0)
        ? r.facilities.some(f => f.facilityType === 'Regular' && set.has(f.location) && (f.totalInvt || 0) > 0)
        : (r.locations || []).some(l => set.has(l.location) && (l.totalInvt || 0) > 0))
    }
    const c = {}
    for (const r of rows) c[r.stockStatus] = (c[r.stockStatus] || 0) + 1
    return { c, total: rows.length }
  }, [rawSkus, regularSkus, filters.category, filters.subCategory, filters.productId, filters.rtdLevel, filters.websiteStatus, filters.location])
  const st = filters.stockStatus || []
  const stValue = st.length === 1 ? st[0] : '__all'
  const stOptions = [['__all', 'All', { count: fmtInt(counts.total) }], ...IV_STATUS_ORDER.filter(s => counts.c[s]).map(s => [s, s, { dot: IV_STATUS[s], count: fmtInt(counts.c[s]) }])]
  const rtd = filters.rtdLevel || []
  const rtdOpts = data.filterOptions?.rtdLevels || []
  const rtdValue = rtd.length === 1 ? rtd[0] : '__all'
  // Rows are windowed against the page scroller: only the rows in (and just around) view are in the DOM, so the long table stays quick and
  // has no inner scroll box. Row height is fixed (34 px); an expanded SKU adds its location rows (30 px each).
  // Only the first 50 rows are drawn; "Show 50 more" adds 50. Search, filters and status chips act on the full list, and Export uses the full list.
  // New layout: the card shows the first 10 rows; View all opens the whole list in a window (search / filters / status chips act on the full list, Export uses it).
  // "View all" expands the same table in place: the box keeps its fixed height (.iv-dscroll) and scrolls, so there is no popup.
  const [showAll, setShowAll] = useState(false)
  const shownSkus = useMemo(() => (showAll ? detailSkus : detailSkus.slice(0, 10)), [detailSkus, showAll])
  const more = detailSkus.length > 10
  const tblRef = useRef(null)
  useEffect(() => { const el = tblRef.current && tblRef.current.closest('.iv-dscroll'); if (el && !showAll) el.scrollTop = 0 }, [showAll])
  const [win, setWin] = useState({ s: 0, e: 80 })
  const exIdx = expandedSku == null ? -1 : shownSkus.findIndex(s => s.skuKey === expandedSku)
  const exExtra = exIdx < 0 ? 0 : (Math.max(1, regularLocations(shownSkus[exIdx]).filter(l => l.totalInvt > 0 || l.avgSale > 0).length)) * 30
  useEffect(() => {
    const tbl = tblRef.current
    if (!tbl) return undefined
    const sc = tbl.closest('.iv-dscroll') || tbl.closest('.page-scroll') || document.scrollingElement
    let raf = 0
    const calc = () => {
      raf = 0
      const body = tbl.tBodies[0]
      if (!body) return
      const bodyTop = body.getBoundingClientRect().top
      const scTop = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top
      const h = sc === document.scrollingElement ? window.innerHeight : sc.clientHeight
      let off = scTop - bodyTop
      if (exIdx >= 0 && off > (exIdx + 1) * 34 + exExtra) off -= exExtra
      const s = Math.max(0, Math.floor(off / 34) - 20)
      const e = Math.min(shownSkus.length, Math.ceil((off + h) / 34) + 20)
      setWin(w => (w.s === s && w.e === e ? w : { s, e }))
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(calc) }
    calc()
    sc.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on)
    return () => { sc.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf) }
  }, [shownSkus, exIdx, exExtra])
  const wS = Math.min(win.s, shownSkus.length), wE = Math.min(Math.max(win.e, wS), shownSkus.length)
  const topH = wS * 34 + (exIdx >= 0 && exIdx < wS ? exExtra : 0)
  const botH = (shownSkus.length - wE) * 34 + (exIdx >= wE ? exExtra : 0)
  const WID0 = { category: 9, subCategory: 21, sku: 14, rtdInvt: 7, rawInvt: 8, rawBlockedInvt: 8, totalInvt: 8, avgSaleAll: 10, avgSale: 10, bestWindowSale: 10, doi: 7, stockStatus: 11, websiteStatus: 9 }
  const WID = { ...WID0, ...wOver }
  const widSum = cols.reduce((a, k) => a + (WID[k] || 8), 0) || 1
  const cell = (s, k) => {
    switch (k) {
      case 'category': return s.category
      case 'subCategory': return s.subCategory
      case 'sku': return <><span className={`iv-chev${expandedSku === s.skuKey ? ' open' : ''}`}>›</span>{s.sku}</>
      case 'rtdInvt': return fmtInt(s.rtdInvt)
      case 'rawInvt': return fmtInt(s.rawInvt)
      case 'rawBlockedInvt': return fmtInt(s.rawBlockedInvt)
      case 'totalInvt': return <b>{fmtInt(s.totalInvt)}</b>
      case 'avgSaleAll': return <span title="All channels (B2C + B2B + PO) per day. DOI divides by this.">{fmtInt(saleAll(s))}</span>
      case 'avgSale': return fmtInt(s.avgSale)
      case 'bestWindowSale': return <span title="Best average per day over any 7+ day run in the last 90 days, all channels">{s.bestWindowSale == null ? '—' : fmtInt(s.bestWindowSale)}</span>
      case 'doi': return <b>{dd(fmtDays(s.doi))}</b>
      case 'stockStatus': return <StatusLabel s={s.stockStatus} />
      case 'websiteStatus': return <WebChip status={s.websiteStatus} stock={s.stockStatus} />
      default: return null
    }
  }
  const tot = k => {
    if (k === 'category') return 'Total'
    if (k === 'sku') return <span className="iv-note">{fmtInt(detailSkus.length)} SKUs</span>
    if (k === 'rtdInvt') return fmtInt(tableTotals.rtdInvt)
    if (k === 'rawInvt') return fmtInt(tableTotals.rawInvt)
    if (k === 'rawBlockedInvt') return fmtInt(tableTotals.rawBlockedInvt)
    if (k === 'totalInvt') return fmtInt(tableTotals.totalInvt)
    if (k === 'avgSaleAll') return fmtInt(tableTotals.avgSaleAll)
    if (k === 'avgSale') return fmtInt(tableTotals.avgSale)
    if (k === 'doi') return dd(fmtDays(tableTotals.doi))
    return null
  }
  const isNum = k => ['rtdInvt', 'rawInvt', 'rawBlockedInvt', 'totalInvt', 'avgSaleAll', 'avgSale', 'bestWindowSale', 'doi'].includes(k)
  const detailTbl = limited => (
        <div className={limited ? 'iv-dscroll' : undefined}>
        <table className="iv-tbl iv-dtl" ref={limited ? tblRef : null}>
          <colgroup>{cols.map(k => <col key={k} style={{ width: `${(WID[k] || 8) / widSum * 100}%` }} />)}</colgroup>
          <thead>
            <tr>{cols.map(k => {
              const on = sort.key === k
              return <th key={k} className={isNum(k) ? 'r' : ''} draggable onDragStart={e => { setDragKey(k); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k) }} onDragOver={e => { if (dragKey) e.preventDefault() }} onDrop={e => { e.preventDefault(); moveCol(dragKey, k); setDragKey(null) }} onDragEnd={() => setDragKey(null)} title={`${labels[k]} — click to sort, drag to reorder`} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} onClick={() => onSort(k)} style={{ cursor: 'pointer' }}>{SHORT[k]}{on ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}<span className="iv-rsz" draggable={false} role="separator" aria-label={`Resize ${labels[k]} column`} onClick={e => e.stopPropagation()} onMouseDown={e => {
                e.preventDefault(); e.stopPropagation()
                const x0 = e.clientX, w0 = WID[k] || 8, perPx = widSum / ((tblRef.current && tblRef.current.offsetWidth) || 1000)
                const mv = ev => setWOver(o => ({ ...o, [k]: Math.max(3, w0 + (ev.clientX - x0) * perPx) }))
                const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up) }
                window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up)
              }} /></th>
            })}</tr>
          </thead>
          <tbody>
            {limited && topH > 0 && <tr style={{ height: topH }} aria-hidden="true"><td colSpan={cols.length} style={{ padding: 0, border: 0, height: topH }} /></tr>}
            {(limited ? shownSkus.slice(wS, wE) : detailSkus).map((s, rel) => {
              const i = (limited ? wS : 0) + rel
              const open = expandedSku === s.skuKey
              const locs = open ? regularLocations(s).filter(l => l.totalInvt > 0 || l.avgSale > 0) : null
              return (
                <React.Fragment key={`${s.skuKey || 'sku'}-${i}`}>
                  <tr className="row" onClick={() => toggleExpandedSku(s.skuKey)}>{cols.map(k => <td key={k} className={isNum(k) ? 'r' : ''}>{cell(s, k)}</td>)}</tr>
                  {open && locs.length === 0 && <tr className="loc"><td colSpan={cols.length} className="iv-note" style={{ paddingLeft: 34 }}>No location-level stock.</td></tr>}
                  {open && locs.map(l => (
                    <tr className="loc" key={s.skuKey + l.location}>{cols.map(k => {
                      let v = null
                      if (k === 'sku') v = <span style={{ paddingLeft: 18, color: '#76807b' }}>↳ {l.location}</span>
                      else if (k === 'rtdInvt') v = fmtInt(l.rtdInvt)
                      else if (k === 'rawInvt') v = fmtInt(l.rawInvt)
                      else if (k === 'rawBlockedInvt') v = fmtInt(l.rawBlockedInvt)
                      else if (k === 'totalInvt') v = <b>{fmtInt(l.totalInvt)}</b>
                      else if (k === 'avgSaleAll') v = fmtInt(l.avgSaleAll ?? l.avgSale)
                      else if (k === 'avgSale') v = fmtInt(l.avgSale)
                      else if (k === 'doi') v = <b>{dd(fmtDays(l.doi))}</b>
                      else if (k === 'stockStatus') v = <StatusLabel s={l.stockStatus} />
                      return <td key={k} className={isNum(k) ? 'r' : ''}>{v}</td>
                    })}</tr>
                  ))}
                </React.Fragment>
              )
            })}
            {limited && botH > 0 && <tr style={{ height: botH }} aria-hidden="true"><td colSpan={cols.length} style={{ padding: 0, border: 0, height: botH }} /></tr>}
            {detailSkus.length === 0 && <tr><td colSpan={cols.length} className="iv-note" style={{ padding: 24, textAlign: 'center' }}>No SKUs match the filters.</td></tr>}
          </tbody>
          <tfoot><tr className="tot">{cols.map(k => <td key={k} className={isNum(k) ? 'r' : ''}>{tot(k)}</td>)}</tr></tfoot>
        </table>
        </div>
  )
  return (
    <Card title="Inventory detail" sub={`${fmtInt(detailSkus.length)} of ${fmtInt(data.rawSkuCount ?? data.skus.length)} SKUs`} className="iv-detail"
      ctl={<>
        <input className="iv-input" placeholder="Search product, category…" aria-label="Search inventory detail" onChange={m.handleSearchChange} />
        <ExportMenu title="Export CSV" items={[{ label: 'Inventory detail', onClick: () => m.exportCsv('inventory_detail.csv', m.DETAIL_EXPORT_COLS, m.exportRows.detail) }]} />
      </>}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 12px' }}>
        <QuickPills label="Stock status" value={stValue} options={stOptions} onChange={v => setFilters(f => ({ ...f, stockStatus: v === '__all' ? [] : [v] }))} />
        {rtdOpts.length > 0 && <QuickPills label="RTD level" value={rtdValue} options={[['__all', 'RTD level: all'], ...rtdOpts.map(o => [o, o])]} onChange={v => setFilters(f => ({ ...f, rtdLevel: v === '__all' ? [] : [v] }))} />}
        <ColumnsMenu order={order} hidden={hidden} toggle={toggleCol} reset={() => { setHidden(new Set(DEFAULT_HIDDEN_COLS)); setOrder(baseOrder); setWOver({}) }} labels={labels} />
      </div>
      {detailTbl(true)}
      {more && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 4px 0', fontSize: 12, color: '#76807b' }}>
          <span>{showAll ? `All ${fmtInt(detailSkus.length)} SKUs · scroll inside the table` : `Top 10 of ${fmtInt(detailSkus.length)} SKUs`}</span>
          <button type="button" onClick={() => setShowAll(v => !v)} style={{ border: 'none', background: 'none', color: '#1f5a3d', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'var(--font)', padding: '2px 0' }}>{showAll ? 'Show top 10 ↑' : `View all ${fmtInt(detailSkus.length)} →`}</button>
        </div>
      )}
    </Card>
  )
}

// ── Website vs warehouse ──────────────────────────────────────────────────────────────────────────────────────────────
const COLS = [
  { key: 'sku', label: 'Product ID' }, { key: 'subCategory', label: 'Sub-category' }, { key: 'stockStatus', label: 'Stock status' },
  { key: 'rtdInvt', label: 'RTD', num: true }, { key: 'totalInvt', label: 'Total', num: true }, { key: 'avgSale', label: 'Avg sale', num: true }, { key: 'websiteStatus', label: 'Website' },
]
const COLS_STOCKOUT = [...COLS.slice(0, 6), { key: 'd2cUnits365', label: 'D2C units, 12 mo', num: true }, COLS[6]]

function WebsiteVsWarehouse({ skus }) {
  const [modal, setModal] = useState(null)   // 'live' | 'out' | null: "View all" opens a modal, the card keeps its height
  const va = useViewAll()
  const liveBad = useMemo(() => skus.filter(s => s.websiteStatus === 'Live' && BAD.has(s.stockStatus)).sort((a, b) => (b.avgSale || 0) - (a.avgSale || 0)), [skus])
  const so = useMemo(() => stockOutRows(skus), [skus])
  const outStock = so.rows
  const MODALS = {
    live: { title: 'Live on the website with no or critical stock', sub: 'Sorted by avg sale', rows: liveBad, columns: COLS, file: 'website_live_no_stock' },
    out: { title: 'Out of stock on website, in stock at warehouse', sub: so.filtered ? 'SKUs with 3+ D2C units sold in the last 12 months · sorted by ready stock' : 'Sorted by ready stock', rows: outStock, columns: so.filtered ? COLS_STOCKOUT : COLS, file: 'website_stockout_with_stock' },
  }
  const open = k => { setModal(k); va.show() }
  const list = (rows, k, title, sub, file, third, info) => (
    <div className="iv-wlist">
      <div className="iv-wl-h"><b><span className="iv-wl-tt" title={title}>{title}</span>{info && <Info text={info} label={`About ${title}`} />}</b><span className="iv-note">{sub}</span></div>
      <div className="iv-wl-t"><table className="iv-tbl" style={{ tableLayout: 'fixed' }}>
        <colgroup><col style={{ width: '31%' }} /><col style={{ width: '41%' }} /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /></colgroup>
        <thead><tr><th>Product ID</th><th>Sub-category</th><th className="r">{third[0]}</th><th className="r">Total</th></tr></thead>
        <tbody>
          {rows.slice(0, 5).map(s => <tr key={s.skuKey || s.sku}><td title={s.sku} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sku}</td><td title={s.subCategory} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.subCategory}</td><td className="r">{fmtInt(s[third[1]])}</td><td className="r">{fmtInt(s.totalInvt)}</td></tr>)}
          {rows.length === 0 && <tr><td colSpan={4} className="iv-note" style={{ padding: 16, textAlign: 'center' }}>None.</td></tr>}
        </tbody>
      </table></div>
      <div className="iv-wl-f">
        {rows.length > 5 ? <button type="button" className="iv-link" onClick={() => open(k)}>{`View all ${fmtInt(rows.length)}`}</button> : <span />}
        <ExportButton disabled={!rows.length} fileName={file} sheet={title} get={() => ({ headers: MODALS[k].columns.map(c => c.label), rows: rows.map(r => MODALS[k].columns.map(c => (c.get ? c.get(r) : r[c.key]))) })} />
      </div>
    </div>
  )
  const M = modal && MODALS[modal]
  return (
    <Card title="Website vs warehouse" sub="Where the website and the warehouse disagree">
      <div className="iv-g2" style={{ gap: 22 }}>
        {list(liveBad, 'live', 'Live on the website with no or critical stock', `${fmtInt(liveBad.length)} SKUs · top 5 by avg sale`, 'website_live_no_stock.csv', ['Avg sale', 'avgSale'])}
        {list(outStock, 'out', 'Out of stock on website, in stock at warehouse',
          `${fmtInt(outStock.length)} SKUs · top 5 by ready stock`,
          'website_stockout_with_stock.csv', ['RTD', 'rtdInvt'],
          so.filtered ? 'SKUs with 3+ D2C units sold in the last 12 months. D2C = MyFrido + Mobility (Shopify India), cancelled orders left out. Website says Stock out but the warehouse has ready or other stock.' : 'Website says Stock out but the warehouse has stock. The filter to SKUs with 3+ D2C units sold in the last 12 months starts with the next data refresh; until then every such SKU is listed.')}
      </div>
      {M && va.open && <ViewAllModal title={M.title} sub={M.sub} noun="SKUs" rows={M.rows} columns={M.columns} fileName={M.file} onClose={() => { setModal(null); va.close() }} rowKey={r => r.skuKey || r.sku} />}
    </Card>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export default function HealthDesktopV2({ m }) {
  const { data, filters, setFilters, v2, regularSummary, whLocations, regularSkus, asOf, showDetailOnly, FilterPanel } = m
  const { open: oosOpen, setOpen: setOosOpen, active } = v2
  const [oosEver, setOosEver] = useState(false)
  const openOos = () => { setOosEver(true); setOosOpen(true) }
  const oosMounted = oosEver || oosOpen // mounted on first open, then kept (hidden) so the view keeps its state
  // The OOS file is only needed for the last "What stands out" line and the OOS view: ask for it after Health's first paint (idle), not in the critical path.
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!active || idle) return
    const go = () => setIdle(true)
    if (typeof window.requestIdleCallback === 'function') { const h = window.requestIdleCallback(go, { timeout: 1500 }); return () => window.cancelIdleCallback(h) }
    const t = setTimeout(go, 600); return () => clearTimeout(t)
  }, [active, idle])
  const oos = useOosData(active && (idle || oosMounted))
  const oosRows = useMemo(() => stockedSkus(oos.data), [oos.data])
  const oosSum = useMemo(() => (oosRows.length ? oosSummary(oosRows) : null), [oosRows])
  const sum = data.summary
  const rtdCover = sum.totalAvgSale > 0 ? regularSummary.rtdInvt / sum.totalAvgSale : null
  const win = filters.avgSaleWindowDays || 7
  const filterChips = [['location', 'Location'], ['stockStatus', 'Status'], ['websiteStatus', 'Website'], ['facility', 'Facility'], ['category', 'Category'], ['subCategory', 'Sub-category'], ['productId', 'Product']]
    .flatMap(([k, l]) => chipsFor(l, filters[k], v => setFilters(f => ({ ...f, [k]: v })), k))
  const filterCount = Object.entries(filters).reduce((a, [k, v]) => a + (k === 'avgSaleWindowDays' ? 0 : Array.isArray(v) ? v.length : v ? 1 : 0), 0)
  // Website vs warehouse ignores the Status filter (it is about the website's status vs the warehouse's own): with a Status filter on, take the unfiltered feed, still narrowed by category / sub-category / product.
  const webSkus = useMemo(() => {
    if (!filters.stockStatus?.length || !m.rawSkus) return regularSkus
    const has = (a, v) => !a?.length || a.includes(v)
    return m.rawSkus.filter(r => has(filters.category, r.category) && has(filters.subCategory, r.subCategory) && has(filters.productId, r.sku))
  }, [filters.stockStatus, filters.category, filters.subCategory, filters.productId, m.rawSkus, regularSkus])
  useWebsiteActions(webSkus, oos.data ? oosRows : null)
  // Action cards (Reorder, transfer, overstock ...): the unfiltered feed, so the list does not move with the page filters.
  const actions = useMemo(() => rankActions(buildHealthActions({ skus: m.rawSkus || data.skus, locations: whLocations, dead: m.filteredDead, oosRows: oos.data ? oosRows : null })), [m.rawSkus, data.skus, whLocations, m.filteredDead, oos.data, oosRows])
  usePublishActions('inventory-health', actions, asOf ? `snapshot ${fmtIstTime(asOf)}` : '')
  const lines = useMemo(() => healthLines({ locations: whLocations, skus: webSkus, dead: m.filteredDead, oosSummary: oosSum }), [whLocations, webSkus, m.filteredDead, oosSum])
  const snap = asOf ? fmtIstTime(asOf) : ''
  const ex = m.exportRows
  return (
    <>
      <TabControls active={active && !oosOpen}>
        {!oosOpen && <>
          <Seg label="Avg sale window" value={win} options={[[7, 'Avg sale 7d'], [15, '15d'], [30, '30d']]} onChange={v => setFilters(f => ({ ...f, avgSaleWindowDays: v }))} />
          <button type="button" className="iv-btn" onClick={openOos} title="Out-of-stock SKUs: days out, avg daily sale, ASP and the sale lost">Out-of-stock loss ›</button>
        </>}
        <FilterDrawer count={filterCount} chips={filterChips} onClear={() => setFilters(f => ({ avgSaleWindowDays: f.avgSaleWindowDays }))}><FilterPanel data={data} filters={filters} setFilters={setFilters} open popover drawer /></FilterDrawer>
        {!oosOpen && <ExportMenu title="Export CSV" items={[
          { label: 'Inventory detail', onClick: () => m.exportCsv('inventory_detail.csv', m.DETAIL_EXPORT_COLS, ex.detail) },
          { label: 'Location-wise inventory', onClick: () => m.exportCsv('location_wise_inventory.csv', m.PIVOT_EXPORT_COLS, ex.pivot) },
          { label: 'Slow moving', onClick: () => m.exportCsv('slow_moving.csv', m.AGEING_EXPORT_COLS, ex.slow) },
          { label: 'Dead stock', onClick: () => m.exportCsv('dead_stock.csv', m.AGEING_EXPORT_COLS, ex.dead) },
        ]} />}
      </TabControls>

      {oosMounted && (
        <div className="iv-wrap" style={{ display: oosOpen ? 'flex' : 'none' }}>
          <OosLossView v2 lastSalesDate={m.lastSalesDate} onBack={() => setOosOpen(false)} active={oosOpen} />
        </div>
      )}

      <div className="iv-wrap" style={{ display: oosOpen ? 'none' : 'flex' }}>
        {!showDetailOnly && (
          <Card className="iv-headcard">
            <div className="iv-hero">
              <div>
                <div className="iv-hl">Total inventory<Info label="About Total inventory" text={`Ready-to-dispatch + raw + blocked raw, Regular facilities (Live included), as of the snapshot${data.lastSnapshotUpdated ? ` (warehouse data last updated ${fmtIstTime(data.lastSnapshotUpdated.replace('Z', '') + '+05:30')})` : ''}. Raw SKUs are scaled by pack quantity.`} /></div>
                <div className="iv-big">{fmtInt(regularSummary.totalInvt)} <span className="iv-note" style={{ fontSize: 14, fontWeight: 600 }}>units</span></div>
                <div className="iv-ctx">{fmtInt(data.rawSkuCount ?? data.skus.length)} SKUs · {whLocations.filter(l => l.totalInvt > 0).length} {whLocations.filter(l => l.totalInvt > 0).length === 1 ? 'warehouse' : 'warehouses'} · Regular + Live facilities{snap ? ` · snapshot ${snap}` : ''}</div>
              </div>
              <SplitBox title="Stock by form" total={fmtUnitsShort(regularSummary.totalInvt)} rows={[
                { label: 'Ready to dispatch', value: regularSummary.rtdInvt, color: '#1f5a3d', text: `${fmtUnitsShort(regularSummary.rtdInvt)} · ${regularSummary.totalInvt ? (regularSummary.rtdInvt / regularSummary.totalInvt * 100).toFixed(1) : 0}%` },
                { label: 'Raw', value: regularSummary.rawInvt, color: '#5e9a78', text: `${fmtUnitsShort(regularSummary.rawInvt)} · ${regularSummary.totalInvt ? (regularSummary.rawInvt / regularSummary.totalInvt * 100).toFixed(1) : 0}%` },
                { label: 'Blocked raw', value: regularSummary.rawBlockedInvt, color: '#c9826f', text: `${fmtUnitsShort(regularSummary.rawBlockedInvt)} · ${regularSummary.totalInvt ? (regularSummary.rawBlockedInvt / regularSummary.totalInvt * 100).toFixed(1) : 0}%` },
              ]} />
            </div>
            <Group n={5}>
              <Tile label="Avg sale (B2C)" info={`Units per day over the last ${win} days (B2C orders).`} value={fmtInt(sum.avgSaleB2C)} sub="units / day" />
              <Tile label="Total avg sale" info="B2C + B2B + PO + unmapped channels, units per day." value={fmtInt(sum.totalAvgSale)} sub="units / day" />
              <Tile label="Days of inventory" info="Total inventory ÷ average daily sale (or order allocation, if higher)." value={fmtInt(sum.doi)} sub={`days · ${doiBand(sum.doi)}`} />
              <Tile label="Blocked raw" info="Raw stock that is blocked (not usable yet)." value={fmtUnitsShort(regularSummary.rawBlockedInvt)} sub="units" />
              <Tile label="Ready-to-ship cover" info="Ready-to-dispatch units ÷ total avg sale: how many days the stock that can ship today would last." value={rtdCover == null ? '–' : fmtInt(rtdCover)} sub="days · RTD ÷ total avg sale" />
            </Group>
          </Card>
        )}

        {!showDetailOnly && <WarehouseCards locations={whLocations} filters={filters} />}
        {!showDetailOnly && <Stands lines={lines} sub={snap ? `Snapshot ${snap}` : undefined} onLink={openOos} />}

        {!showDetailOnly && <WebsiteVsWarehouse skus={webSkus} />}

        <DetailCard m={m} />

        {!showDetailOnly && <>
          <Card title="Stock and sale by location" sub="Company-wide · filters don't apply" ctl={<>
            <input className="iv-input" placeholder="Search category / sub-category / SKU…" value={m.pivotSearch} onChange={e => m.setPivotSearch(e.target.value)} aria-label="Search the location table" />
          </>}>
            <div className="iv-scroll iv-pvt"><m.PivotTable pivot={m.filteredPivot} search={m.pivotSearch} facilityTypeFilter={['Regular']} /></div>
          </Card>
          <Card title="Slow and dead stock" sub="Company-wide · filters don't apply">
            <div className="iv-note" style={{ margin: '-6px 0 12px' }}>Slow: no sale or more than 45 days of cover. Dead: more than 200 days of cover (or no sale and over 200 units) — dead is part of slow. Sub-categories over 50 units; spare parts left out.</div>
            <div className="iv-g2" style={{ gap: 22 }}>
              <div style={{ minWidth: 0 }}>
                <div className="iv-wl-h"><b>Slow moving</b><input className="iv-input" style={{ minWidth: 150 }} placeholder="Search…" value={m.slowSearch} onChange={e => m.setSlowSearch(e.target.value)} aria-label="Search slow moving" /></div>
                <m.SubCatStockTable rows={m.filteredSlow} emptyLabel="No slow-moving sub-categories flagged." search={m.slowSearch} title="Slow moving" />
                {m.nfs?.slow > 0 && <div className="iv-note" style={{ marginTop: 8 }}>{notForSaleText(m.nfs.slow)}</div>}
              </div>
              <div id="inv-dead-stock" style={{ minWidth: 0 }}>
                <div className="iv-wl-h"><b>Dead stock</b><input className="iv-input" style={{ minWidth: 150 }} placeholder="Search…" value={m.deadSearch} onChange={e => m.setDeadSearch(e.target.value)} aria-label="Search dead stock" /></div>
                <m.SubCatStockTable rows={m.filteredDead} emptyLabel="No dead stock right now." search={m.deadSearch} title="Dead stock" />
                {m.nfs?.dead > 0 && <div className="iv-note" style={{ marginTop: 8 }}>{notForSaleText(m.nfs.dead)}</div>}
              </div>
            </div>
          </Card>
          {m.historyNode}
          {m.costNode}
        </>}
      </div>
    </>
  )
}
