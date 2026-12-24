import { useMemo, useState } from 'react'
import { SkeletonStack, CardError } from '../../../shell/Skeleton.jsx'
import { LastGrnDrill } from '../../InwardPage.jsx'
import { useDqExport } from '../../useInward.js'
import {
  autoGrain, rollup, fmtRange, fmtDayYear, pctChange, stockIndex, attachStock, fmtUnits, fmtRatio, fmtPct, SOURCE_TYPES, fmtDay,
} from '../../inwardUtils.js'
import { Card, Seg, Tile, Stands, Spark, Info, GranSeg, ExportMenu } from '../shared/ivKit.jsx'
import IwTable from './IwTable.jsx'
import { NDelta, IwSource, IwChart, IwFilters } from './IwBits.jsx'
import { downloadCsv } from './iwDownload.js'
import { IW_CSS } from './iwCss.js'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import { SalesRangeControl } from '../sales/SalesControls.jsx'
import { SALES_CSS } from '../sales/salesCss.js'
import { inwardInsights } from './inwardInsights.js'
import ActionList from '../../../actions/ActionCard.jsx'
import { usePublishActions } from '../../../actions/useActions.js'
import { rankActions } from '../../../actions/actionModel.js'
import { buildInwardActions, coveredLines, INWARD_LINE_COVERED } from '../../inventoryActionRules.js'
import {
  istToday, agoText, shortVendor, vendorRows, mainVendorIndex, skuTableRows, subCatTableRows, vendorMasterRows, rollupSubCats, sparkValues, ACTIVE_DAYS,
} from './inwardModel.js'

const DQ_SKU_COLS = [
  { label: 'GRN date', key: 'grnDate' }, { label: 'GRN code', key: 'grnCode' }, { label: 'GRN SKU code', key: 'itemSkuCode' },
  { label: 'Final SKU code', key: 'finalSkuCode' }, { label: 'Reason', key: 'reason' }, { label: 'Facility', key: 'facility' },
  { label: 'Vendor name', key: 'vendorName' }, { label: 'Vendor code', key: 'vendorCode' }, { label: 'GRN invoice no', key: 'grnInvoiceNo' },
  { label: 'GRN invoice date', key: 'grnInvoiceDate' }, { label: 'PO code', key: 'poCode' }, { label: 'PO date', key: 'poDate' },
  { label: 'Qty received', key: 'quantityReceived' }, { label: 'Qty rejected', key: 'quantityRejected' }, { label: 'Pack qty', key: 'packQty' },
  { label: 'Units (pack-adjusted)', key: 'units' }, { label: 'Rejection reason', key: 'rejectionReason' }, { label: 'GRN item status', key: 'grnItemStatus' },
]
const DQ_VENDOR_COLS = [
  { label: 'GRN date', key: 'grnDate' }, { label: 'GRN code', key: 'grnCode' }, { label: 'GRN SKU code', key: 'itemSkuCode' },
  { label: 'Resolved SKU', key: 'resolvedSku' }, { label: 'Facility', key: 'facility' }, { label: 'Vendor name', key: 'vendorName' },
  { label: 'Vendor code', key: 'vendorCode' }, { label: 'GRN invoice no', key: 'grnInvoiceNo' }, { label: 'GRN invoice date', key: 'grnInvoiceDate' },
  { label: 'PO code', key: 'poCode' }, { label: 'PO date', key: 'poDate' }, { label: 'Qty received', key: 'quantityReceived' },
  { label: 'Qty rejected', key: 'quantityRejected' }, { label: 'Pack qty', key: 'packQty' }, { label: 'Units (pack-adjusted)', key: 'units' },
  { label: 'Rejection reason', key: 'rejectionReason' }, { label: 'GRN item status', key: 'grnItemStatus' },
]

const u = v => (v == null || Number.isNaN(v) ? '' : fmtUnits(v))
const dash = v => (v == null || Number.isNaN(v) ? '—' : fmtUnits(v))
const vendorCell = r => (r.mainVendor ? <span title={r.mainVendor}>{shortVendor(r.mainVendor)}</span> : <span className="iv-mu2">—</span>)
const doiCell = r => (r.doi == null ? '—' : <b className={r.doi > 90 ? 'red' : ''} style={r.doi > 90 ? { color: 'var(--bad)' } : undefined}>{r.doi}d</b>)

// Inventory → Inward, new desktop layout (admin "Use new layout", ≥ 1024 px). Same data and same numbers as InwardPage; browser-side derivation only.
export default function InwardDesktopV2({ data, loading, error, status, invData, invLoading, filters, setFilters, v2 }) {
  const [grainSel, setGrainSel] = useState('auto')
  const [chartSel, setChartSel] = useState('units') // 'units' | 'ratio'
  const [drill, setDrill] = useState(null)
  const [skuView, setSkuView] = useState('sku')
  const [vendorQ, setVendorQ] = useState('')
  const [skuQ, setSkuQ] = useState('')
  const [refTab, setRefTab] = useState('vendor')
  const [refQ, setRefQ] = useState({ vendor: '', product: '' })
  const [dqOpen, setDqOpen] = useState(false)
  const { fetchRows: fetchDqRows, loading: dqLoading } = useDqExport()

  const today = useMemo(() => istToday(), [])
  const meta = data?.meta, opts = data?.filterOptions || {}, k = data?.kpis
  const idx = useMemo(() => stockIndex(invData), [invData])
  const skuRows = useMemo(() => attachStock(data?.skus, idx), [data?.skus, idx])
  const subCatRows = useMemo(() => rollupSubCats(skuRows), [skuRows])
  const productRows = useMemo(() => attachStock(data?.masterSkus, idx).map(r => ({ ...r, _key: r.skuKey })), [data?.masterSkus, idx])
  const main = useMemo(() => mainVendorIndex(data?.vendorMaster, data?.masterSkus), [data?.vendorMaster, data?.masterSkus])
  const vendors = useMemo(() => vendorRows(data?.vendors, k?.cur?.skus), [data?.vendors, k?.cur?.skus])
  const skuTable = useMemo(() => skuTableRows(skuRows, main, k?.cur?.grns), [skuRows, main, k?.cur?.grns])
  const subTable = useMemo(() => subCatTableRows(subCatRows, main, null), [subCatRows, main])
  const vMaster = useMemo(() => vendorMasterRows(data?.vendorMaster, today), [data?.vendorMaster, today])
  const grain = grainSel === 'auto' ? autoGrain(meta?.days || 0) : grainSel
  const trend = useMemo(() => rollup(data?.daily || [], grain).map((r, i, a) => ({ ...r, ratio: r.sales > 0 ? r.total / r.sales : null, partial: grain === 'daily' && a.length > 1 && i === a.length - 1 && r.date === today })), [data?.daily, grain, today]) // partial = today (IST), Round 5 item 6
  const types = useMemo(() => (opts.sourceTypes || SOURCE_TYPES).filter(t => (data?.daily || []).some(d => d[t])), [opts.sourceTypes, data?.daily])
  const spark = useMemo(() => sparkValues(data?.daily), [data?.daily])
  const acts = useMemo(() => rankActions(buildInwardActions({ data, mainVendorOf: s => main.sku(s.skuKey) })), [data, main])
  usePublishActions('inventory-inward', acts, meta ? fmtRange(meta.start, meta.end) : '')
  const lines = useMemo(() => inwardInsights(data, coveredLines(acts, INWARD_LINE_COVERED)), [data, acts])
  const activeSources = filters.sourceType || []
  const toggleSource = t => setFilters(f => { const cur = f.sourceType || []; return { ...f, sourceType: cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t] } })

  if (status === 403 && !data) {
    return <div className="iv-wrap"><div className="iv-state">No access to Inward. Ask an admin to give you <b>Inventory → Inward</b> in Profile → Team.</div></div>
  }

  const d = key => pctChange(k?.cur?.[key], k?.prev?.[key])
  const finishedGoodsUnits = data?.dataQuality ? data.dataQuality.unmappedSku.units : (meta?.excludedPkgUnits || 0)
  const finishedNote = `Finished goods only · ${fmtUnits(finishedGoodsUnits)} units of raw material / packaging / unresolved SKUs not shown`
  const unitsInfo = `3rd-party (Domestic/Import) + Inhouse units received in GRNs (pack-adjusted), SKUs in the SKU master only. Internal transfers are excluded.${(meta?.notes || []).map(n => ` ${n}`).join('')} ${finishedNote}`
  const kpis = k ? [
    { id: 'grns', label: 'GRNs', value: fmtUnits(k.cur.grns), delta: <NDelta pct={d('grns')} neutral />, sub: 'GRN codes', info: 'Distinct GRN codes in the period.' },
    { id: 'skus', label: 'SKUs received', value: fmtUnits(k.cur.skus), delta: <NDelta pct={d('skus')} neutral />, sub: 'distinct SKUs', info: 'Distinct SKUs received.' },
    { id: 'vendors', label: 'Active vendors', value: fmtUnits(k.cur.vendors), delta: <NDelta pct={d('vendors')} neutral />, sub: 'with a GRN', info: 'Vendors (unified name) with at least one GRN.' },
    { id: 'ratio', label: 'Inward / sales', value: fmtRatio(k.cur.ratio), delta: <NDelta pct={d('ratio')} neutral />, sub: `sales ${fmtUnits(k.cur.salesUnits)}`, info: 'Inward units (3rd-party + Inhouse) ÷ sales units (B2C+B2B+PO) in the same period. Above 1 = stock building. Click to chart it.', click: () => setChartSel('ratio'), sel: chartSel === 'ratio' },
    { id: 'rej', label: 'Rejection', value: fmtPct(k.cur.rejectionPct), delta: <NDelta pct={d('rejectionPct')} low />, sub: `${fmtUnits(k.cur.rejected)} units`, info: 'Rejected units ÷ (received + rejected) in the period, 3rd-party + Inhouse only.' },
    { id: 'new', label: 'New SKUs', value: fmtUnits(k.cur.newSkus), sub: 'first GRN ever', info: 'SKUs whose first-ever inward GRN (since Apr-25) falls inside the selected date range, not just "not received last period".' },
  ] : []

  // ── Exports ──
  const vCols = [{ label: 'Vendor', key: 'vendor' }, { label: 'Source', key: 'sourceType' }, { label: 'GRNs', key: 'grns' }, { label: 'Units', key: 'units' }, { label: 'Share', csv: r => (r.share == null ? '' : (r.share * 100).toFixed(1)) }, { label: 'SKUs', key: 'skus' }, { label: 'Units / GRN', csv: r => (r.unitsPerGrn == null ? '' : r.unitsPerGrn.toFixed(0)) }, { label: 'Last GRN', key: 'lastGrn' }]
  const skuCsvCols = [{ label: 'SKU', key: 'sku' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Main vendor (lifetime)', key: 'mainVendor' }, { label: 'GRNs', key: 'grns' }, { label: 'Inward units', key: 'units' }, { label: 'Current stock', key: 'stock' }, { label: 'Avg sale /day', key: 'avgSale' }, { label: 'DOI', key: 'doi' }, { label: 'Last inward', key: 'lastInward' }]
  const subCsvCols = [{ label: 'Sub-category', key: 'subCategory' }, { label: 'SKUs', key: 'skuCount' }, { label: 'Main vendor (lifetime)', key: 'mainVendor' }, { label: 'Inward units', key: 'units' }, { label: 'Current stock', key: 'stock' }, { label: 'Avg sale /day', key: 'avgSale' }, { label: 'DOI', key: 'doi' }, { label: 'Last inward', key: 'lastInward' }]
  const vmCsvCols = [{ label: 'Vendor', key: 'vendor' }, { label: 'Source', key: 'sourceType' }, { label: 'Last GRN', key: 'lastGrn' }, { label: 'Units (range)', key: 'rangeUnits' }, { label: 'Lifetime GRNs', key: 'lifetimeGrns' }, { label: 'Lifetime units', key: 'lifetimeUnits' }, { label: 'SKUs supplied', key: 'skuCount' }, { label: 'Products supplied', csv: r => (r.productsSupplied || []).map(p => p.subCategory).join('; ') }, { label: `Status (active = GRN in last ${ACTIVE_DAYS} days)`, csv: r => (r.active ? 'Active' : 'Inactive') }]
  const pmCsvCols = [{ label: 'SKU', key: 'sku' }, { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' }, { label: 'Current stock', key: 'stock' }, { label: 'Avg sale /day', key: 'avgSale' }, { label: 'DOI', key: 'doi' }, { label: 'Last inward', key: 'lastInward' }, { label: 'Last inward qty', key: 'lastInwardQty' }, { label: 'Last inward vendor(s)', csv: r => (r.lastInwardVendors || []).join('; ') }, { label: 'Inward qty (range)', key: 'rangeQty' }]
  const rng = meta ? `${meta.start}_${meta.end}` : ''
  const exVendors = () => downloadCsv(`inward_vendors_${rng}.csv`, vCols, vendors.rows)
  const exSkus = () => (skuView === 'sku' ? downloadCsv(`inward_skus_${rng}.csv`, skuCsvCols, skuTable.rows) : downloadCsv(`inward_subcategories_${rng}.csv`, subCsvCols, subTable.rows))
  const exVMaster = () => downloadCsv('inward_vendor_master.csv', vmCsvCols, vMaster)
  const exPMaster = () => downloadCsv('inward_product_master.csv', pmCsvCols, productRows)
  const exDq = async kind => {
    if (!meta) return
    const rows = await fetchDqRows(kind, meta.start, meta.end).catch(() => null)
    if (!rows) return
    const cols = kind === 'vendor' ? DQ_VENDOR_COLS : DQ_SKU_COLS
    downloadCsv(`inward_dq_${kind}_grn_detail_${meta.start}_${meta.end}.csv`, cols.map(c => ({ label: c.label, csv: r => r[c.key] ?? '' })), rows)
  }
  const tabItems = [
    { label: 'Vendor performance (CSV)', onClick: exVendors },
    { label: `${skuView === 'sku' ? 'SKU detail' : 'Sub-category detail'} (CSV)`, onClick: exSkus },
    ...(data?.dataQuality ? [
      { label: 'Full GRN detail · SKUs not in master (admin)', onClick: () => exDq('sku'), disabled: dqLoading },
      { label: 'Full GRN detail · vendors not in mapping (admin)', onClick: () => exDq('vendor'), disabled: dqLoading },
    ] : []),
  ]
  const actions = (
    <div className="iv-in-act-slot">
      {v2?.dates && v2?.setDates && <SalesRangeControl dates={v2.dates} setDates={v2.setDates} compare prevRange={meta?.prevStart ? { start: meta.prevStart, end: meta.prevEnd } : null} hideCompare />}
      <IwFilters opts={opts} filters={filters} setFilters={setFilters} />
      {data && <ExportMenu title="Export · Inward" items={tabItems} />}
    </div>
  )

  // ── Tables ──
  const vendorCols = [
    { key: 'vendor', label: 'Vendor', w: 28, render: r => <b title={r.vendor}>{r.vendor}</b>, text: r => r.vendor },
    { key: 'sourceType', label: 'Source', w: 12, render: r => (r.sourceType === 'Unmapped' ? <span className="iv-ac bad">Unmapped</span> : r.sourceType), text: r => r.sourceType },
    { key: 'grns', label: 'GRNs', num: true, w: 7, text: r => u(r.grns) },
    { key: 'units', label: 'Units', num: true, w: 10, render: r => <b>{u(r.units)}</b>, text: r => u(r.units) },
    { key: 'share', label: 'Share', num: true, w: 11, render: r => (r.share == null ? '' : <span className="iv-in-bar"><i style={{ width: `${Math.min(100, r.share * 100)}%` }} />{(r.share * 100).toFixed(1)}%</span>), title: 'Share of inward units (of the vendors listed)' },
    { key: 'skus', label: 'SKUs', num: true, w: 6, text: r => u(r.skus), title: 'Distinct SKUs received from this vendor' },
    { key: 'unitsPerGrn', label: 'Units / GRN', num: true, w: 9, text: r => u(r.unitsPerGrn), title: 'Average units per GRN' },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 15, sort: r => r.lastGrn, render: r => (r.lastGrn ? <>{fmtDay(r.lastGrn)}<em>· {agoText(r.lastGrn, today)}</em></> : ''), title: 'Date of the latest GRN, and days since' },
  ]
  const skuCols = [
    { key: 'sku', label: 'SKU', w: 17, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku },
    { key: 'subCategory', label: 'Sub-category', w: 20, render: r => <span className="iv-mu2">{r.subCategory}</span>, text: r => r.subCategory },
    { key: 'mainVendor', label: 'Main vendor (lifetime)', w: 19, render: vendorCell, text: r => r.mainVendor || '', title: 'Vendor with the most units for this SKU across all GRNs' },
    { key: 'grns', label: 'GRNs', num: true, w: 5, text: r => u(r.grns), title: 'Distinct GRNs that included this SKU in the range' },
    { key: 'units', label: 'Inward', num: true, w: 8, render: r => <b>{u(r.units)}</b>, text: r => u(r.units), title: 'Inward units in the range' },
    { key: 'stock', label: 'Stock now', num: true, w: 8, render: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)), title: 'Current stock, Health 7-day feed (Regular facilities)' },
    { key: 'avgSale', label: 'Avg sale', num: true, w: 8, render: r => dash(r.avgSale), title: 'Avg sale per day' },
    { key: 'doi', label: 'DOI', num: true, w: 7, render: doiCell, title: 'Days of inventory' },
    { key: 'lastInward', label: 'Last inward', num: true, w: 10, render: r => (r.lastInward ? fmtDay(r.lastInward) : '—'), sort: r => r.lastInward },
  ]
  const subCols = [
    { key: 'subCategory', label: 'Sub-category', w: 25, render: r => <b>{r.subCategory}</b>, text: r => r.subCategory },
    { key: 'skuCount', label: 'SKUs', num: true, w: 6, text: r => u(r.skuCount) },
    { key: 'mainVendor', label: 'Main vendor (lifetime)', w: 24, render: vendorCell, text: r => r.mainVendor || '', title: 'Vendor with the most units for this sub-category across all GRNs' },
    { key: 'units', label: 'Inward', num: true, w: 9, render: r => <b>{u(r.units)}</b>, text: r => u(r.units), title: 'Inward units in the range' },
    { key: 'stock', label: 'Stock now', num: true, w: 9, render: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)), title: 'Current stock, Health 7-day feed (Regular facilities)' },
    { key: 'avgSale', label: 'Avg sale', num: true, w: 8, render: r => dash(r.avgSale), title: 'Avg sale per day (summed)' },
    { key: 'doi', label: 'DOI', num: true, w: 7, render: doiCell, title: 'Days of inventory: summed stock ÷ summed avg sale' },
    { key: 'lastInward', label: 'Last inward', num: true, w: 12, render: r => (r.lastInward ? fmtDay(r.lastInward) : '—'), sort: r => r.lastInward },
  ]
  const vmCols = [
    { key: 'vendor', label: 'Vendor', w: 17, render: r => <b title={r.vendor}>{r.vendor}</b>, text: r => r.vendor },
    { key: 'sourceType', label: 'Source', w: 10, text: r => r.sourceType },
    { key: 'lastGrn', label: 'Last GRN', num: true, w: 8, render: r => fmtDay(r.lastGrn), sort: r => r.lastGrn },
    { key: 'rangeUnits', label: 'Range units', num: true, w: 9, text: r => u(r.rangeUnits), title: 'Units (range): units received in the selected date range' },
    { key: 'lifetimeGrns', label: 'Lifetime GRNs', num: true, w: 10, text: r => u(r.lifetimeGrns) },
    { key: 'lifetimeUnits', label: 'Lifetime units', num: true, w: 10, text: r => u(r.lifetimeUnits) },
    { key: 'skuCount', label: 'SKUs supplied', num: true, w: 9, text: r => u(r.skuCount) },
    { key: 'productsSupplied', label: 'Products supplied', w: 19, render: r => <span className="iv-mu2">{(r.productsSupplied || []).map(p => p.subCategory).join(', ') || '—'}</span>, text: r => (r.productsSupplied || []).map(p => p.subCategory).join(', ') || '—' },
    { key: 'active', label: 'Status', w: 8, render: r => <span className={`iv-in-active${r.active ? '' : ' off'}`} style={r.active ? undefined : { background: '#eef0ef', color: '#5d6762' }}>{r.active ? 'Active' : 'Inactive'}</span>, text: r => (r.active ? 'Active' : 'Inactive'), sort: r => (r.active ? 1 : 0), title: `Active = a GRN in the last ${ACTIVE_DAYS} days` },
  ]
  const pmCols = [
    { key: 'sku', label: 'SKU', w: 12, render: r => <b className="iv-in-sku">{r.sku}</b>, text: r => r.sku },
    { key: 'category', label: 'Category', w: 9, text: r => r.category },
    { key: 'subCategory', label: 'Sub-category', w: 17, render: r => <span className="iv-mu2">{r.subCategory}</span>, text: r => r.subCategory },
    { key: 'stock', label: 'Stock now', num: true, w: 7, render: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)), title: 'Current stock' },
    { key: 'avgSale', label: 'Avg sale', num: true, w: 7, render: r => dash(r.avgSale), title: 'Avg sale /day' },
    { key: 'doi', label: 'DOI', num: true, w: 6, render: doiCell },
    { key: 'lastInward', label: 'Last inward', num: true, w: 8, render: r => (r.lastInward ? fmtDay(r.lastInward) : '—'), sort: r => r.lastInward },
    { key: 'lastInwardQty', label: 'Last qty', num: true, w: 8, render: r => dash(r.lastInwardQty), title: 'Last inward qty' },
    { key: 'lastInwardVendors', label: 'Last vendor(s)', w: 16, render: r => <span className="iv-mu2">{(r.lastInwardVendors || []).join(', ') || '—'}</span>, text: r => (r.lastInwardVendors || []).join(', ') || '—', title: 'Last inward vendor(s)' },
    { key: 'rangeQty', label: 'Range qty', num: true, w: 10, text: r => u(r.rangeQty), title: 'Inward qty (range)' },
  ]

  const loadingFirst = !data && !error
  const rangeCtx = meta ? `${fmtRange(meta.start, meta.end)} vs ${fmtRange(meta.prevStart, meta.prevEnd)} · finished goods, pack-adjusted · internal transfers left out` : ''
  const dq = data?.dataQuality
  const sourceTotal = (data?.sourceMix || []).reduce((a, s) => a + (s.units || 0), 0)
  const vq = vendorQ, sq = skuQ

  return (
    <>
      <style>{IW_CSS}{SALES_CSS}</style>
      <TabControls>{actions}</TabControls>
      <div className="iv-wrap">
        {error && !data && <CardError retry={v2?.refresh} detail={error} />}
        {error && data && <div role="alert" className="iv-note" style={{ color: 'var(--bad)' }}>⚠ Couldn't refresh: {error} (showing the last result)</div>}
        {loadingFirst && <SkeletonStack layout="inventory" label="Loading inward" />}
        {data && k && (
          <div className={loading ? 'iv-fade' : undefined} style={{ display: 'flex', flexDirection: 'column', gap: 16, transition: 'opacity .2s' }}>
            <section className="iv-card iv-headcard iv-compact" aria-label="Inward headline">
              <div className="iv-hero">
                <div className="iv-in-hl" role="button" tabIndex={0} onClick={() => setChartSel('units')} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setChartSel('units') } }} aria-pressed={chartSel === 'units'} title="Chart inward and sales units">
                  <span className="iv-hl">Inward units <span onClick={e => e.stopPropagation()}><Info text={unitsInfo} label="About Inward units" /></span></span>
                  <div className="iv-big">{fmtUnits(k.cur.units)}<NDelta pct={d('units')} neutral /></div>
                  <div className="iv-ctx">{rangeCtx}{loading ? ' · updating…' : ''}</div>
                  <div className="iv-spk"><Spark vals={spark} /><span>inward units per day</span></div>
                </div>
                <IwSource rows={data.sourceMix || []} active={activeSources} onToggle={toggleSource} total={sourceTotal} />
              </div>
              <div className="iv-krow" style={{ '--n': kpis.length, marginTop: 16 }}>
                {kpis.map(t => <Tile key={t.id} label={t.label} info={t.info} value={t.value} delta={t.delta} sub={t.sub} sel={t.sel} onClick={t.click} />)}
              </div>
              <div className="iv-chartbar">
                <span>Charting <b>{chartSel === 'units' ? 'Inward and sales units' : 'Inward ÷ sales'}</b> · {fmtRange(meta.start, meta.end)}, one {grain === 'daily' ? 'bar per day' : grain === 'weekly' ? 'bar per week' : 'bar per month'} · click Inward ÷ sales to switch</span>
                <GranSeg value={grain} onChange={setGrainSel} />
              </div>
              <div className="iv-leg">
                {chartSel === 'units'
                  ? <><span style={{ '--c': '#1f5a3d' }}><i className="b" />Inward units</span><span style={{ '--c': '#5e9a78' }}><i className="l" />Sales units</span></>
                  : <span style={{ '--c': '#1f5a3d' }}><i className="l" />Inward ÷ sales (1.0× = inward matches sales)</span>}
              </div>
              <IwChart data={trend} grain={grain} mode={chartSel} types={types} />
            </section>

            <ActionList actions={acts} title="What to do" />

            <Stands lines={lines} sub={meta ? `${fmtRange(meta.start, meta.end)} vs ${fmtRange(meta.prevStart, meta.prevEnd)}` : undefined} />

            <Card title="Vendors" sub={`${vendors.rows.length} vendors · click a row for its last 10 GRN days`}
              ctl={<><input className="iv-in-search" type="search" value={vendorQ} onChange={e => setVendorQ(e.target.value)} placeholder="Search vendor…" aria-label="Search vendors" /><ExportMenu title="Export" items={[{ label: 'Vendor performance (CSV)', onClick: exVendors }]} /></>}>
              <IwTable label="Vendors" columns={vendorCols} rows={vendors.rows} total={(fr, searching) => (searching ? { ...vendors.total, vendor: `Total · ${fr.length}`, grns: fr.reduce((a, r) => a + r.grns, 0), units: fr.reduce((a, r) => a + r.units, 0), share: null, skus: null, unitsPerGrn: null } : vendors.total)}
                defaultSort={{ key: 'units', dir: 'desc' }} search={(r, q) => r.vendor.toLowerCase().includes(q)} q={vq}
                onRowClick={r => setDrill({ mode: 'vendor', id: r.vendor, subtitle: r.sourceType })} />
            </Card>

            <Card title="SKUs received" sub={skuView === 'sku' ? `${skuTable.rows.length} SKUs · click a row for its last 10 GRN days` : `${subTable.rows.length} sub-categories · click a row for its last 10 GRN days`}
              info={skuView === 'subcat' ? 'Units summed, DOI recomputed from summed stock ÷ summed avg sale.' : undefined}
              ctl={<><Seg label="SKU detail view" value={skuView} onChange={setSkuView} options={[['sku', 'By SKU'], ['subcat', 'By sub-category']]} /><input className="iv-in-search" type="search" value={skuQ} onChange={e => setSkuQ(e.target.value)} placeholder={skuView === 'sku' ? 'Search SKU or sub-category…' : 'Search sub-category…'} aria-label="Search SKUs" /><ExportMenu title="Export" items={[{ label: `${skuView === 'sku' ? 'SKU detail' : 'Sub-category detail'} (CSV)`, onClick: exSkus }]} /></>}>
              {skuView === 'sku' ? (
                <IwTable key="sku" label="SKUs received" columns={skuCols} rows={skuTable.rows} total={(fr, searching) => (searching ? { ...skuTable.total, sku: `Total · ${fr.length}`, grns: null, units: fr.reduce((a, r) => a + r.units, 0) } : skuTable.total)}
                  defaultSort={{ key: 'units', dir: 'desc' }} q={sq} search={(r, q) => r.sku.toLowerCase().includes(q) || String(r.subCategory || '').toLowerCase().includes(q)}
                  onRowClick={r => setDrill({ mode: 'sku', id: r.sku, subtitle: r.subCategory })} />
              ) : (
                <IwTable key="sub" label="Sub-categories received" columns={subCols} rows={subTable.rows} total={fr => ({ ...subTable.total, subCategory: `Total · ${fr.length}`, skuCount: fr.reduce((a, r) => a + r.skuCount, 0), units: fr.reduce((a, r) => a + r.units, 0) })}
                  defaultSort={{ key: 'units', dir: 'desc' }} q={sq} search={(r, q) => r.subCategory.toLowerCase().includes(q)}
                  onRowClick={r => setDrill({ mode: 'subcat', id: r.subCategory, subtitle: r.category })} />
              )}
            </Card>

            <Card title="Reference lists" sub="not tied to the date range"
              ctl={<>
                <Seg label="Reference list" value={refTab} onChange={setRefTab} options={[['vendor', `Vendor master · ${vMaster.length.toLocaleString('en-IN')}`], ['product', `Product master · ${productRows.length.toLocaleString('en-IN')}`]]} />
                <input className="iv-in-search" type="search" value={refQ[refTab]} onChange={e => setRefQ(s => ({ ...s, [refTab]: e.target.value }))} placeholder={refTab === 'vendor' ? 'Search vendor, source type…' : 'Search SKU, category, sub-category…'} aria-label="Search reference list" />
                <ExportMenu title="Export" items={[{ label: 'Vendor master (CSV)', onClick: exVMaster }, { label: 'Product master (CSV)', onClick: exPMaster }]} />
              </>}>
              {refTab === 'vendor' ? (
                <IwTable key="vm" label="Vendor master" columns={vmCols} rows={vMaster} defaultSort={{ key: 'lastGrn', dir: 'desc' }} scrollAll q={refQ.vendor}
                  search={(r, q) => r.vendor.toLowerCase().includes(q) || String(r.sourceType || '').toLowerCase().includes(q)} onRowClick={r => setDrill({ mode: 'vendor', id: r.vendor, subtitle: r.sourceType })} />
              ) : (
                <IwTable key="pm" label="Product master" columns={pmCols} rows={productRows} defaultSort={{ key: 'avgSale', dir: 'desc' }} scrollAll q={refQ.product}
                  search={(r, q) => r.sku.toLowerCase().includes(q) || String(r.subCategory || '').toLowerCase().includes(q) || String(r.category || '').toLowerCase().includes(q)} />
              )}
            </Card>

            {dq && (
              <Card title="Data quality" sub="Admins only · rows excluded from or flagged on this page, for the selected range"
                ctl={<button type="button" className="iv-btn" aria-expanded={dqOpen} onClick={() => setDqOpen(o => !o)}>{dqOpen ? 'Hide' : 'Show'}</button>}>
                <div className="iv-in-dq">
                  <span>SKU not in SKU master: <b>{fmtUnits(dq.unmappedSku.count)}</b> codes · {fmtUnits(dq.unmappedSku.lines)} lines · {fmtUnits(dq.unmappedSku.units)} units (excluded)</span>
                  <span>Vendors not in vendor mapping: <b>{fmtUnits(dq.unmappedVendor.count)}</b> · {fmtUnits(dq.unmappedVendor.units)} units (shown as "Unmapped")</span>
                  <span>Zero / negative quantity: <b>{fmtUnits(dq.badQty.lines)}</b> lines</span>
                </div>
                {dqOpen && (
                  <>
                    <div className="iv-in-dqh"><b>GRN SKUs not in the SKU master</b><button type="button" className="iv-btn" disabled={dqLoading} onClick={() => exDq('sku')}>{dqLoading ? 'Exporting…' : 'Export full GRN detail (CSV)'}</button></div>
                    <IwTable label="SKUs not in SKU master" rows={dq.unmappedSku.rows.map((r, i) => ({ ...r, _key: `${r.itemSkuCode}-${i}` }))} defaultSort={{ key: 'units', dir: 'desc' }}
                      columns={[{ key: 'itemSkuCode', label: 'GRN SKU code', w: 20 }, { key: 'finalSku', label: 'Final SKU', w: 18 }, { key: 'reason', label: 'Reason', w: 30 }, { key: 'lines', label: 'Lines', num: true, w: 10, text: r => u(r.lines) }, { key: 'units', label: 'Units', num: true, w: 10, text: r => u(r.units) }, { key: 'lastDate', label: 'Last GRN', num: true, w: 12, render: r => fmtDayYear(r.lastDate), sort: r => r.lastDate }]} />
                    <div className="iv-in-dqh"><b>Vendors not in vendor mapping</b><button type="button" className="iv-btn" disabled={dqLoading} onClick={() => exDq('vendor')}>{dqLoading ? 'Exporting…' : 'Export full GRN detail (CSV)'}</button></div>
                    <IwTable label="Vendors not in vendor mapping" rows={dq.unmappedVendor.rows.map(r => ({ ...r, _key: r.vendorName }))} defaultSort={{ key: 'units', dir: 'desc' }}
                      columns={[{ key: 'vendorName', label: 'Vendor name', w: 50 }, { key: 'lines', label: 'Lines', num: true, w: 15, text: r => u(r.lines) }, { key: 'units', label: 'Units', num: true, w: 15, text: r => u(r.units) }, { key: 'lastDate', label: 'Last GRN', num: true, w: 20, render: r => fmtDayYear(r.lastDate), sort: r => r.lastDate }]} />
                    <div className="iv-in-dqh"><b>Zero or negative quantities</b></div>
                    <IwTable label="Zero or negative quantities" rows={dq.badQty.rows.map((r, i) => ({ ...r, _key: `${r.grnCode}-${r.itemSkuCode}-${i}` }))} defaultSort={{ key: 'lastDate', dir: 'desc' }}
                      columns={[{ key: 'grnCode', label: 'GRN', w: 30 }, { key: 'itemSkuCode', label: 'GRN SKU code', w: 28 }, { key: 'quantityReceived', label: 'Qty received', num: true, w: 14, text: r => String(r.quantityReceived ?? '—') }, { key: 'lines', label: 'Lines', num: true, w: 10, text: r => u(r.lines) }, { key: 'lastDate', label: 'GRN date', num: true, w: 18, render: r => fmtDayYear(r.lastDate), sort: r => r.lastDate }]} />
                  </>
                )}
              </Card>
            )}

            <div className="iv-in-foot">
              Source: Unicommerce GRNs (refined), SKUs resolved through the SKU master · last GRN {fmtDayYear(meta.lastGrnDate)} ({agoText(meta.lastGrnDate, today) || '—'}) · last sale {fmtDayYear(meta.lastSalesDate)}
              {invData?.asOf ? ` · stock as of ${new Date(invData.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}` : ''}
            </div>
          </div>
        )}
      </div>
      {drill && <LastGrnDrill mode={drill.mode} id={drill.id} subtitle={drill.subtitle} isPhone={false} onClose={() => setDrill(null)} range={meta} />}
    </>
  )
}
