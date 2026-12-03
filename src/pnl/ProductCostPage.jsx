import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { C } from '../utils.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import BottomSheet from '../responsive/BottomSheet.jsx'
import PnlSubPageSwitch from './PnlSubPageSwitch.jsx'
import { DetailBody, CostWaterfall } from './ProductCostDetail.jsx'
import { MONTHS, inr, filterRows, hydratePrev, kpis, composition, movement, margin, newVsCurrent, packagingBySub, monthLabel, basisOf, packBasisLabel, addMonths } from './productCostViews.js'
import ImportView from './ProductCostImport.jsx'
import { useProductCost } from './useProductCost.js'
import { pctTxt, crore, fmtQty, download, sel, th, td, num } from './productCostFmt.js'
import { Section, Tile, Badge, SimpleTable, SortTh, NotYet } from './productCostUi.jsx'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md). Admin-only. Four sub-tabs (/pnl/product-cost/<sub>):
// Overall (domestic + import blended), Domestic (Phase 1), Import (Phase 2), In-house (not yet). Each sub-tab reads
// /api/product-cost for its own source only, when it is open. Nothing here changes any other page's numbers: the P&L
// keeps product_cogs_monthly.
const FIRST_MONTH = '2026-04'
const M = C.m

const PC_TABS = [['overall', 'Overall'], ['domestic', 'Domestic'], ['import', 'Import'], ['inhouse', 'In-house']]

// Sub-tab switch (laptop: segmented control; phone: chips).
export function SubTabs({ active, onSub, phone }) {
  return (
    <div role="tablist" aria-label="Product cost source" style={{ display: 'flex', gap: phone ? 6 : 2, overflowX: 'auto', ...(phone ? {} : { padding: 3, borderRadius: 10, background: C.hov, border: `1px solid ${C.border}`, width: 'fit-content' }) }}>
      {PC_TABS.map(([id, l]) => {
        const on = id === active
        return <button key={id} type="button" role="tab" aria-selected={on} onClick={on ? undefined : () => onSub(id)}
          style={phone
            ? { flex: '0 0 auto', fontSize: 13, minHeight: 32, padding: '0 14px', borderRadius: 999, border: `1px solid ${on ? M.green : M.line}`, background: on ? M.green : M.card, color: on ? M.onGreen : M.ink, fontFamily: 'var(--font)', fontWeight: on ? 600 : 400 }
            : { fontSize: 13, fontWeight: on ? 700 : 600, padding: '6px 14px', borderRadius: 8, border: 'none', cursor: on ? 'default' : 'pointer', background: on ? C.card : 'transparent', color: on ? C.t1 : C.t2, boxShadow: on ? C.sh1 : 'none', fontFamily: 'var(--font)' }}>{l}</button>
      })}
    </div>
  )
}

function InhouseView({ onChannelPnl, onSub, phone }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
        <div style={{ padding: phone ? '12px 12px calc(80px + var(--safe-bottom))' : '18px 24px 40px', display: 'grid', gap: 16 }}>
          {!phone && <PnlSubPageSwitch active="product-cost" onChannel={onChannelPnl} />}
          <SubTabs active="inhouse" onSub={onSub} phone={phone} />
          <div style={{ background: C.card, borderRadius: C.r.lg, boxShadow: C.sh1, padding: 24, fontSize: 13.5, color: C.t2 }}>
            <b style={{ color: C.t1 }}>In-house: not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.
          </div>
        </div>
      </div>
    </div>
  )
}

// /pnl/product-cost → Overall; an unknown sub-tab also opens Overall.
export default function ProductCostPage({ onChannelPnl, sub, onSub = () => {} }) {
  const bp = useBreakpoint()
  const phone = bp.width <= 768 || bp.isPhoneLandscape
  const tab = PC_TABS.some(([id]) => id === sub) ? sub : 'overall'
  if (tab === 'import') return <ImportView key="import" onChannelPnl={onChannelPnl} tabs={<SubTabs active="import" onSub={onSub} phone={phone} />} />
  if (tab === 'inhouse') return <InhouseView onChannelPnl={onChannelPnl} onSub={onSub} phone={phone} />
  return <CostView key={tab} source={tab} onChannelPnl={onChannelPnl} tabs={<SubTabs active={tab} onSub={onSub} phone={phone} />} />
}

// Domestic and Overall share one layout; Overall adds the source column, import duty / freight, and import gaps.
function CostView({ source, onChannelPnl, tabs }) {
  const isAll = source === 'overall'
  const srcLabel = isAll ? 'Domestic + Import' : 'Domestic'
  const bp = useBreakpoint()
  const phone = bp.width <= 768 || bp.isPhoneLandscape
  const [range, setRange] = useState({ start: FIRST_MONTH, end: null })
  const [f, setF] = useState({ category: '', sub: '', vendor: '', basis: '', search: '' })
  const [monthPick, setTableMonth] = useState(null)
  const [sort, setSort] = useState({ k: 'spend60', dir: 'desc' })
  const [pick, setPick] = useState(null) // { k, m }
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [nRows, setNRows] = useState(100)
  const [exporting, setExporting] = useState(false)

  // Summary first (end month + the month before); other months and the Gaps lists load when needed.
  const { d, loading, error, loadedMonths, loadMonth, loadAll, loadGaps, gapsError } = useProductCost(source, range)
  const tableMonth = d ? (monthPick && d.range.includes(monthPick) ? monthPick : d.endMonth) : null
  useEffect(() => { if (tableMonth) loadMonth(tableMonth) }, [tableMonth, loadMonth])
  // The month before the end month, for the KPI comparisons (the summary carries the end month only).
  const prevEnd = d && d.range.includes(addMonths(d.endMonth, -1)) ? addMonths(d.endMonth, -1) : null
  useEffect(() => { if (prevEnd) loadMonth(prevEnd) }, [prevEnd, loadMonth])
  const monthLoading = !!tableMonth && !loadedMonths.has(tableMonth)
  const skus = useMemo(() => d?.skus || {}, [d])
  const allRows = useMemo(() => (d ? hydratePrev(d.rows) : []), [d])
  const rowsAll = useMemo(() => (d ? filterRows(allRows, skus, { ...f, month: null }) : []), [allRows, skus, f, d])
  const monthRows = useMemo(() => rowsAll.filter(r => r.m === tableMonth), [rowsAll, tableMonth])
  // Open gaps by type (the tile shows the split): unmapped names, sold with no cost, no BOM, packaging with no cost, two SKUs.
  const gc = d?.gapCounts || {}
  const gapSplit = d ? [
    ['Unmapped names', (gc.unmappedDomestic || 0) + (gc.unmappedPackaging || 0) + (gc.unmappedImport || 0)],
    ['Sold, no cost', gc.soldNoCost || 0],
    ['No BOM', gc.noBom || 0],
    ['Packaging, no cost', gc.pkgNoCost || 0],
    ['Two SKUs', gc.multiSku || 0],
    ...(isAll ? [['Import charges unlinked', gc.unallocated || 0], ['Import charges pending', gc.pending || 0]] : []),
  ] : []
  const gapsCount = gapSplit.reduce((a, [, n]) => a + n, 0)
  // No-BOM SKUs grouped by sub-category, ranked by last-60-day revenue (where to enter BOMs first).
  const noBomBySub = useMemo(() => {
    if (!d?.gaps) return []
    const by = new Map()
    for (const x of d.gaps.noBom) {
      const k = x.sub || '(no sub-category)'
      const e = by.get(k) || { sub: k, cat: x.cat, skus: [], revenue60: 0 }
      e.skus.push(x); e.revenue60 += x.revenue60 || 0
      by.set(k, e)
    }
    return [...by.values()].map(e => ({ ...e, skus: e.skus.sort((a, b) => b.revenue60 - a.revenue60) })).sort((a, b) => b.revenue60 - a.revenue60)
  }, [d])
  const k = useMemo(() => (d ? kpis(rowsAll, skus, isAll ? d.spendByMonth.map(x => ({ ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal })) : d.spendByMonth, d.endMonth, 0) : null), [d, rowsAll, skus, isAll]) // gap count is shown from gapSplit, not k
  const comp = useMemo(() => composition(monthRows, skus), [monthRows, skus])
  const mv = useMemo(() => movement(monthRows, skus), [monthRows, skus])
  const mg = useMemo(() => margin(monthRows, skus), [monthRows, skus])
  const nvc = useMemo(() => newVsCurrent(monthRows, skus), [monthRows, skus])
  const pkgSub = useMemo(() => packagingBySub(monthRows, skus), [monthRows, skus])

  // Filter choices from every SKU in the range (the server's facets), not just the months loaded so far.
  const cats = useMemo(() => d?.facets?.cats || [...new Set(Object.values(skus).map(s => s.cat).filter(Boolean))].sort(), [d, skus])
  const subs = useMemo(() => (d?.facets ? d.facets.subs.filter(s => !f.category || s.cat === f.category).map(s => s.sub) : [...new Set(Object.values(skus).filter(s => !f.category || s.cat === f.category).map(s => s.sub).filter(Boolean))].sort()), [d, skus, f.category])
  const vendorsList = useMemo(() => (d ? [...new Set(d.vendors.map(v => v.vendor))] : []), [d])

  const tableRows = useMemo(() => {
    const val = r => {
      const s = skus[r.k] || {}
      switch (sort.k) {
        case 'sku': return r.k
        case 'sub': return s.sub || ''
        case 'spend60': return s.rev60 || 0
        case 'dPct': return r.prev > 0 ? (r.cogs - r.prev) / r.prev : -Infinity
        case 'varPct': return r.cur > 0 ? (r.cogs - r.cur) / r.cur : -Infinity
        default: return r[sort.k] ?? -Infinity
      }
    }
    return [...monthRows].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) })
  }, [monthRows, sort, skus])

  const pickedRow = pick && d ? allRows.find(r => r.k === pick.k && r.m === pick.m) : null
  const openSku = r => setPick({ k: r.k, m: r.m })
  const setFilter = (key, v) => { setF(x => ({ ...x, [key]: v, ...(key === 'category' ? { sub: '' } : {}) })); setNRows(100) }

  const srcOf = r => (!isAll ? 'Domestic' : r.src === 'both' ? 'Both' : r.src === 'import' ? 'Import' : 'Domestic')
  const extrasOf = r => (r.duty || 0) + (r.fc || 0)
  const sheetRow = (r, sk = skus) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Name: s.name, Category: s.cat, 'Sub-category': s.sub, Source: srcOf(r), Month: r.m, 'Purchase qty': r.qty ?? 0, ...(isAll ? { 'Domestic qty': r.dq ?? 0, 'Import qty': r.iq ?? 0, 'Domestic rate': r.dRate ?? null, 'Import landed rate': r.iRate ?? null } : {}), 'Product rate': r.rate, 'Landed extras (import)': isAll ? extrasOf(r) : null, ...(isAll ? { Provisional: r.prov ? 'Yes: import charges pending' : '' } : {}), 'Packaging cost': r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null, Basis: basisOf(r).label, Packaging: packBasisLabel(r.pb), 'Main vendor': r.vendor, 'Sales 60d units': s.qty60, 'Sales 60d revenue ex-GST': s.rev60 }
  }
  // Excel, all months: fetch any month not loaded yet, one month per request.
  const exportAll = async () => {
    setExporting(true)
    try {
      const all = await loadAll()
      download(`product_cost_${source}_${d.startMonth}_${d.endMonth}`, filterRows(hydratePrev(all.rows), all.skus, { ...f, month: null }).map(r => sheetRow(r, all.skus)))
    } finally { setExporting(false) }
  }

  if (loading && !d) return <div style={{ padding: 24, color: C.t3, fontSize: 13 }}><div style={{ marginBottom: 12 }}>{tabs}</div>Calculating product costs from the purchase ledgers… (first load takes about 15 seconds)</div>
  if (error && !d) return <div style={{ padding: 24, color: C.red.tx, fontSize: 13 }}><div style={{ marginBottom: 12 }}>{tabs}</div>Couldn't load Product Cost Analysis: {error}</div>
  if (!d) return null

  const months = d.range
  // Partial months: the latest data month when its data stops before month-end, and any month after the data.
  const cov = m => d.coverage?.[m] || { partial: false }
  const partialTag = m => { const c = cov(m); if (!c.partial) return ''; if (c.noData) return 'no purchase data'; const [, mm, dd] = c.lastDate.split('-'); return `partial (to ${+dd} ${MONTHS[+mm - 1]})` }
  const mLabel = m => (cov(m).partial ? `${monthLabel(m)} · ${partialTag(m)}` : monthLabel(m))
  const endPartial = cov(d.endMonth).partial, tablePartial = cov(tableMonth).partial
  const noDelta = v => (endPartial ? null : v)
  const monthOpts = []
  for (let m = FIRST_MONTH; m <= addMonths(d.latestDataMonth || d.endMonth, 2); m = addMonths(m, 1)) monthOpts.push(m)

  const filters = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <label style={{ fontSize: 12, color: C.t3 }}>From <select style={sel} value={range.start} onChange={e => setRange(r => ({ ...r, start: e.target.value }))}>{monthOpts.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
      <label style={{ fontSize: 12, color: C.t3 }}>To <select style={sel} value={d.endMonth} onChange={e => setRange(r => ({ ...r, end: e.target.value }))}>{monthOpts.filter(m => m >= range.start).map(m => <option key={m} value={m}>{monthLabel(m)}{m === d.latestDataMonth && d.lastDataDate && m === d.lastDataDate.slice(0, 7) && d.latestCompleteMonth !== m ? ' (partial)' : m > d.latestDataMonth ? ' (no data)' : ''}</option>)}</select></label>
      <select style={sel} value={f.category} onChange={e => setFilter('category', e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map(c => <option key={c}>{c}</option>)}</select>
      <select style={{ ...sel, maxWidth: 220 }} value={f.sub} onChange={e => setFilter('sub', e.target.value)} aria-label="Sub-category"><option value="">All sub-categories</option>{subs.map(c => <option key={c}>{c}</option>)}</select>
      <select style={{ ...sel, maxWidth: 220 }} value={f.vendor} onChange={e => setFilter('vendor', e.target.value)} aria-label="Vendor"><option value="">All vendors</option>{vendorsList.map(c => <option key={c}>{c}</option>)}</select>
      <select style={sel} value={f.basis} onChange={e => setFilter('basis', e.target.value)} aria-label="Cost basis"><option value="">Any cost basis</option><option value="ledger">Bought this month</option><option value="carried">Carried forward</option><option value="master">Packaging: master fallback</option><option value="missing">Packaging: cost missing</option><option value="noBom">No packaging BOM</option></select>
      <input type="search" placeholder="Search SKU, name, sub-category" value={f.search} onChange={e => setFilter('search', e.target.value)} style={{ ...sel, minWidth: 200, fontSize: phone ? 16 : 12.5 }} />
    </div>
  )

  const tiles = k && (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(6, minmax(0,1fr))', gap: 10 }}>
      <Tile label={`Purchase spend · ${monthLabel(d.endMonth)}`} partial={partialTag(d.endMonth)} value={crore(k.spend.value)} delta={noDelta(k.spend.delta)} sub={endPartial ? 'Not compared: partial month' : isAll ? 'Domestic + import landed, mapped to a SKU' : 'Domestic'} />
      <Tile label="SKUs costed" partial={partialTag(d.endMonth)} value={k.skus.value.toLocaleString('en-IN')} delta={noDelta(k.skus.prev ? (k.skus.value - k.skus.prev) / k.skus.prev : null)} sub={endPartial ? 'Not compared: partial month' : `vs ${k.skus.prev.toLocaleString('en-IN')} in ${monthLabel(addMonths(d.endMonth, -1))}`} />
      <Tile label="Purchase value mapped to a SKU" partial={partialTag(d.endMonth)} value={pctTxt(k.mapped.value)} delta={noDelta(k.mapped.value != null && k.mapped.prev ? k.mapped.value - k.mapped.prev : null)} sub={`${srcLabel}, ${monthLabel(d.endMonth)}`} />
      <Tile label="Avg COGS change vs last month" partial={partialTag(d.endMonth)} value={endPartial ? '—' : pctTxt(k.avgCogs.delta)} delta={noDelta(k.avgCogs.delta)} invert sub={endPartial ? 'Not compared: partial month' : `${k.avgCogs.n} SKUs, sales-weighted`} />
      <Tile label="COGS % of selling price" partial={partialTag(d.endMonth)} value={pctTxt(k.cogsPct.value)} delta={noDelta(k.cogsPct.value != null && k.cogsPct.prev ? k.cogsPct.value - k.cogsPct.prev : null)} invert sub="Sales-weighted, last 60 days ASP" />
      <Tile label="Open gaps" value={gapsCount.toLocaleString('en-IN')} sub={<span style={{ display: 'grid', gap: 1 }}>{gapSplit.map(([l, n]) => <span key={l} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}><span>{l}</span><b style={{ fontWeight: 600, color: C.t2 }}>{n.toLocaleString('en-IN')}</b></span>)}</span>} onClick={() => document.getElementById('pc-gaps')?.scrollIntoView({ behavior: 'smooth' })} />
    </div>
  )

  const sortProps = { sort, setSort }

  // ── Phone: KPIs, SKU cards, gaps summary. Filters in a bottom sheet. ──
  if (phone) {
    return (
      // Own scroll container, like Channel-wise P&L: the app shell's content area does not scroll by itself.
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
      <div style={{ padding: '12px 12px calc(80px + var(--safe-bottom))', display: 'grid', gap: 12, background: M.bg }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, color: M.muted }}>{monthLabel(d.startMonth)} – {monthLabel(d.endMonth)} · {srcLabel}</span>
          <button type="button" onClick={() => setFiltersOpen(true)} style={{ fontSize: 13, minHeight: 36, padding: '0 12px', borderRadius: 999, border: `1px solid ${M.line}`, background: M.card, color: M.ink, fontFamily: 'var(--font)' }}>Filters{Object.values(f).filter(Boolean).length > 1 ? ` (${Object.values(f).filter(Boolean).length - 1})` : ''}</button>
        </div>
        {tabs}
        {tiles}
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
          {months.map(m => <button key={m} type="button" aria-pressed={m === tableMonth} onClick={() => setTableMonth(m)} style={{ flex: '0 0 auto', fontSize: 13, minHeight: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${m === tableMonth ? M.green : M.line}`, background: m === tableMonth ? M.green : M.card, color: m === tableMonth ? M.onGreen : M.ink, fontFamily: 'var(--font)' }}>{monthLabel(m)}{cov(m).partial ? ` · ${cov(m).noData ? 'no data' : 'partial'}` : ''}</button>)}
        </div>
        <div style={{ fontSize: 13, color: M.muted }}>{monthLoading ? `Loading ${monthLabel(tableMonth)}…` : `${tableRows.length.toLocaleString('en-IN')} SKUs`} · sorted by sales{tablePartial ? ` · ${monthLabel(tableMonth)} ${partialTag(tableMonth)}` : ''}</div>
        {tableRows.slice(0, nRows).map(r => {
          const s = skus[r.k] || {}
          return (
            <button key={r.k} type="button" onClick={() => openSku(r)} style={{ textAlign: 'left', background: M.card, borderRadius: 14, padding: 12, border: 'none', boxShadow: M.cardShadow, fontFamily: 'var(--font)', color: M.ink }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 14 }}>{r.k}</b><b style={{ fontSize: 14 }}>{inr(r.cogs)}</b></div>
              <div style={{ fontSize: 12.5, color: M.muted, marginTop: 2 }}>{s.name || s.sub || ''}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' }}>
                <Badge kind={r.rb}>{basisOf(r).label}</Badge><Badge kind={r.pb}>{packBasisLabel(r.pb)}</Badge>{isAll && <Badge kind={r.src === 'domestic' ? 'noBom' : 'carried'}>{srcOf(r)}</Badge>}{r.prov && <Badge kind='master'>Provisional</Badge>}
                {r.cur > 0 && <span style={{ fontSize: 12, color: M.muted }}>P&L now {inr(r.cur)} ({pctTxt((r.cogs - r.cur) / r.cur)})</span>}
              </div>
            </button>
          )
        })}
        {tableRows.length > nRows && <button type="button" onClick={() => setNRows(n => n + 100)} style={{ minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, background: M.card, color: M.green, fontSize: 13.5, fontWeight: 600, fontFamily: 'var(--font)' }}>Show more</button>}
        <div id="pc-gaps" style={{ background: M.card, borderRadius: 14, padding: 12, fontSize: 13, color: M.ink }}>
          <b>Gaps</b>: {gapSplit.map(([l, n]) => `${l} ${n.toLocaleString('en-IN')}`).join(' · ')}.{isAll && d.journals ? (d.journals.included ? ' Includes import forwarder Journals.' : ` Import CHA/Freight Journals excluded (${crore(d.journals.freight + d.journals.cha)}).`) : ''} Packaging BOM covers {d.bomSold.withBom.toLocaleString('en-IN')} of {d.bomSold.sold.toLocaleString('en-IN')} SKUs sold. {(gc.stockistExcluded || 0).toLocaleString('en-IN')} vouchers from excluded vendors left out; {(gc.rateOutliers || 0).toLocaleString('en-IN')} lines at an unusual rate. Full lists on laptop.
        </div>
        <BottomSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters">{filters}</BottomSheet>
        <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.k || ''} subtitle={pick ? `${skus[pick.k]?.name || ''} · ${monthLabel(pick.m)}` : ''}>
          {pick && <DetailBody source={source} sku={pick.k} month={pick.m} row={pickedRow} skuInfo={skus[pick.k]} />}
        </BottomSheet>
      </div>
      </div>
      </div>
    )
  }

  // ── Laptop ──
  return (
    // Own scroll container, like Channel-wise P&L (PnLPage's .page-scroll): the content area does not scroll by itself.
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
    <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
    <div style={{ padding: '18px 24px 40px', display: 'grid', gap: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><PnlSubPageSwitch active="product-cost" onChannel={onChannelPnl} />{tabs}</div>
        <span style={{ fontSize: 12, color: C.t3 }}>{isAll ? 'Domestic + import purchases' : 'Domestic purchases'} · Apr 2026 onward · calculated {new Date(d.loadedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{loading ? ' · refreshing…' : ''}</span>
      </div>
      <div style={{ fontSize: 12, color: C.t2, background: 'var(--A)', borderRadius: 8, padding: '8px 12px' }}>
        Preview only. The P&L still uses the current COGS ledger; nothing here changes it. Purchase dates are shifted +1 day to undo the uploader's one-day-early save. {isAll ? <>Blended COGS: (domestic ₹ + import landed ₹) ÷ total qty per SKU per month; a SKU bought from one source uses that source. Import CHA/Freight Journal vouchers excluded{d.journals ? ` (${crore(d.journals.freight + d.journals.cha)})` : ''}. In-house (Phase 3) not included yet.</> : 'Domestic purchases only: Import and the blended Overall are on their own tabs. In-house (Phase 3) not included yet.'}
      </div>
      {filters}
      {tiles}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,3fr) minmax(0,2fr)', gap: 16 }}>
        <Section title="Source mix" note="Purchase spend ₹ by month, mapped to a SKU">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={d.spendByMonth.map(x => ({ ...x, label: cov(x.m).partial ? `${monthLabel(x.m)} (partial)` : monthLabel(x.m) }))} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid vertical={false} stroke={C.border} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
              <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={60} tickFormatter={v => `${(v / 1e7).toFixed(1)} Cr`} />
              <Tooltip formatter={(v, n) => [crore(v), n]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="domestic" name="Domestic (mapped)" stackId="s" fill={C.acc} isAnimationActive={false} />
              {isAll && <Bar dataKey="import" name="Import landed (mapped)" stackId="s" fill={C.blue.bd} isAnimationActive={false} />}
              <Bar dataKey="unmappedDomestic" name="Domestic (unmapped)" stackId="s" fill={C.border2} isAnimationActive={false} />
              {isAll && <Bar dataKey="unmappedImport" name="Import (unmapped)" stackId="s" fill={C.blue.bg || C.border} isAnimationActive={false} />}
              <Bar dataKey="excludedDomestic" name="Stockist buy-backs (excluded)" stackId="s" fill={C.amber.bd} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          {months.some(m => cov(m).partial) && <div style={{ fontSize: 12, color: C.amber.tx, marginTop: 4 }}>{months.filter(m => cov(m).partial).map(m => `${monthLabel(m)}: ${partialTag(m)}`).join(' · ')}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>{!isAll && <div style={{ fontSize: 12.5, color: C.t3, padding: '10px 12px', border: `1px dashed ${C.border}`, borderRadius: 8 }}>Import: see the Import and Overall tabs.</div>}<NotYet what="In-house" /></div>
        </Section>
        <Section title={`COGS composition · ${mLabel(tableMonth)}`} note="Share of COGS, sales-weighted">
          {comp ? (<>
            <div style={{ display: 'flex', height: 26, borderRadius: 6, overflow: 'hidden', marginBottom: 10 }}>
              {[['product', 'Product', C.acc], ['duties', 'Import duties', C.blue.bd], ['freight', 'Freight & CHA', C.blue.tx], ['packaging', 'Packaging', C.acs], ['dexp', 'Direct expense', C.amber.bd]].map(([key, l, col]) => <div key={key} title={`${l} ${pctTxt(comp[key])}`} style={{ width: `${comp[key] * 100}%`, background: col }} />)}
            </div>
            {[['Product', comp.product], ['Import duties', isAll ? comp.duties : null], ['Freight & CHA', isAll ? comp.freight : null], ['Packaging', comp.packaging], ['Direct expense', comp.dexp]].map(([l, v]) => (
              <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '3px 0', color: v == null ? C.t3 : C.t1 }}><span>{l}</span><span>{v == null ? 'Import tab' : pctTxt(v)}</span></div>
            ))}
          </>) : <div style={{ fontSize: 12.5, color: C.t3 }}>No rows for this month.</div>}
          <div style={{ fontSize: 12.5, color: C.t2, marginTop: 10, paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
            Packaging BOM covers <b>{d.bomSold.withBom.toLocaleString('en-IN')}</b> of <b>{d.bomSold.sold.toLocaleString('en-IN')}</b> SKUs sold (last 60 days). The rest have packaging ₹0 here.
          </div>
        </Section>
      </div>

      <Section title="COGS build-up" note={pick ? `${pick.k} · ${skus[pick.k]?.name || ''} · ${monthLabel(pick.m)}` : 'Click a SKU in the table below'}>
        <CostWaterfall row={pickedRow} />
      </Section>

      <Section title={`SKU cost table · ${mLabel(tableMonth)}`} note={monthLoading ? `Loading ${monthLabel(tableMonth)}…` : `${monthRows.length.toLocaleString('en-IN')} SKUs · click a row for purchase lines, BOM and trend`}
        action={<div style={{ display: 'flex', gap: 8 }}>
          <select style={sel} value={tableMonth} onChange={e => { setTableMonth(e.target.value); setNRows(100) }} aria-label="Month">{months.map(m => <option key={m} value={m}>{mLabel(m)}</option>)}</select>
          <button type="button" style={{ ...sel, cursor: 'pointer' }} disabled={exporting} onClick={exportAll}>{exporting ? 'Preparing Excel…' : 'Download Excel (all months)'}</button>
        </div>}>
        <div style={{ overflow: 'auto', maxHeight: 560 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <SortTh {...sortProps} k="sku">SKU</SortTh><SortTh {...sortProps} k="sub">Sub-category</SortTh><th style={{ ...th, cursor: 'default' }}>Source</th>
              <SortTh {...sortProps} k="qty" right>Purchase qty</SortTh><SortTh {...sortProps} k="rate" right>Product rate</SortTh><th style={{ ...th, cursor: 'default', textAlign: 'right' }}>Landed extras</th>
              <SortTh {...sortProps} k="pack" right>Packaging</SortTh><SortTh {...sortProps} k="band" right>Band %</SortTh><SortTh {...sortProps} k="dexp" right>Direct exp</SortTh><SortTh {...sortProps} k="cogs" right>COGS</SortTh>
              <SortTh {...sortProps} k="prev" right>Prev month</SortTh><SortTh {...sortProps} k="dPct" right>Δ%</SortTh><SortTh {...sortProps} k="cur" right>Current P&L COGS</SortTh><SortTh {...sortProps} k="varPct" right>Variance</SortTh>
              <th style={{ ...th, cursor: 'default' }}>Basis</th><SortTh {...sortProps} k="spend60" right>Sales 60d</SortTh>
            </tr></thead>
            <tbody>
              {tableRows.slice(0, nRows).map(r => {
                const s = skus[r.k] || {}, on = pick && pick.k === r.k && pick.m === r.m
                const dp = r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, vp = r.cur > 0 ? (r.cogs - r.cur) / r.cur : null
                return (
                  <tr key={r.k} onClick={() => openSku(r)} style={{ cursor: 'pointer', background: on ? 'var(--acl)' : undefined }}>
                    <td style={td} title={s.name}><b>{r.k}</b></td><td style={{ ...td, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.sub}>{s.sub || '—'}</td><td style={td}>{srcOf(r)}{r.prov ? <span title="Import charges pending: provisional" style={{ color: C.amber.tx }}> · prov.</span> : ''}</td>
                    <td style={num}>{r.qty ? fmtQty(r.qty) : '—'}</td><td style={num}>{inr(r.rate)}</td><td style={{ ...num, color: isAll && extrasOf(r) ? C.t1 : C.t3 }}>{isAll && extrasOf(r) ? inr(extrasOf(r)) : '—'}</td>
                    <td style={num}>{inr(r.pack)}</td><td style={num}>{r.band != null ? `${+(r.band * 100).toFixed(1)}%` : '—'}</td><td style={num}>{inr(r.dexp)}</td><td style={{ ...num, fontWeight: 700 }}>{inr(r.cogs)}</td>
                    <td style={num}>{inr(r.prev)}</td><td style={{ ...num, color: tablePartial ? C.t3 : dp > 0.001 ? C.red.tx : dp < -0.001 ? C.green.tx : C.t3 }} title={tablePartial ? 'Not compared: partial month' : undefined}>{tablePartial ? '—' : pctTxt(dp)}</td>
                    <td style={num}>{inr(r.cur)}</td><td style={{ ...num, color: vp == null ? C.t3 : Math.abs(vp) > 0.05 ? C.amber.tx : C.t2 }}>{pctTxt(vp)}</td>
                    <td style={td}><div style={{ display: 'flex', gap: 4 }}><Badge kind={r.rb}>{basisOf(r).label}</Badge><Badge kind={r.pb}>{packBasisLabel(r.pb)}</Badge></div></td>
                    <td style={num}>{s.rev60 ? crore(s.rev60) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {tableRows.length > nRows && <button type="button" onClick={() => setNRows(n => n + 200)} style={{ ...sel, marginTop: 8, cursor: 'pointer' }}>Show more ({(tableRows.length - nRows).toLocaleString('en-IN')} left)</button>}
        {pick && <div style={{ marginTop: 16, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b style={{ fontSize: 13.5, color: C.t1 }}>{pick.k} · {skus[pick.k]?.name || ''}</b>
            <button type="button" onClick={() => setPick(null)} style={{ ...sel, cursor: 'pointer' }}>Close</button>
          </div>
          <DetailBody source={source} sku={pick.k} month={pick.m} row={pickedRow} skuInfo={skus[pick.k]} />
        </div>}
      </Section>

      <Section title={`Cost movement · ${mLabel(tableMonth)} vs ${monthLabel(addMonths(tableMonth, -1))}`} note="Top 10 COGS increases and decreases, with the main cause">
        {tablePartial ? <div style={{ fontSize: 12.5, color: C.t3 }}>Not compared: {monthLabel(tableMonth)} is {partialTag(tableMonth)}. Pick a complete month in the SKU table.</div> : <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {[['Increases', mv.up], ['Decreases', mv.down]].map(([t, list]) => (
            <div key={t}><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>{t}</div>
              <SimpleTable rows={list} max={10} onRow={openSku} cols={[
                { k: 'k', l: 'SKU', f: r => <span title={r.s.name}>{r.k}</span> }, { k: 'prev', l: 'Prev', num: true, f: r => inr(r.prev) }, { k: 'cogs', l: 'Now', num: true, f: r => inr(r.cogs) },
                { k: 'dPct', l: 'Δ%', num: true, f: r => <span style={{ color: r.d > 0 ? C.red.tx : C.green.tx }}>{pctTxt(r.dPct)}</span> }, { k: 'cause', l: 'Main cause' }]} />
            </div>
          ))}
        </div>}
      </Section>

      <Section title="Vendor analysis" note={`${isAll ? 'Domestic + import purchases (import at landed rate)' : 'Domestic purchases'} ${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}`}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Spend by vendor</div>
            <SimpleTable rows={d.vendors} cols={[{ k: 'vendor', l: 'Vendor', wrap: true, f: r => (isAll ? `${r.vendor} · ${r.source}` : r.vendor) }, { k: 'spend', l: 'Spend', num: true, f: r => crore(r.spend) }, { k: 'skus', l: 'SKUs', num: true }, { k: 'lastDate', l: 'Last purchase' }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>SKUs bought from more than one vendor · ₹ that the best rate would have saved</div>
            <SimpleTable rows={d.multiVendor} cols={[{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> },
              { k: 'vendors', l: 'Vendors (rate, gap vs cheapest)', wrap: true, f: r => r.vendors.map(v => `${v.vendor} ${inr(v.rate)}${v.gapPct ? ` (+${pctTxt(v.gapPct)})` : ' (best)'}`).join(' · ') },
              { k: 'saving', l: 'Saving', num: true, f: r => inr(r.saving, 0) }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Single-vendor SKUs by spend (concentration risk)</div>
            <SimpleTable rows={d.singleVendor} cols={[{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'vendor', l: 'Vendor', wrap: true }, { k: 'spend', l: 'Spend', num: true, f: r => crore(r.spend) }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Same SKU bought domestic and import{isAll ? ` · ${d.bothSources.length}` : ''}</div>
            {isAll ? <SimpleTable rows={d.bothSources} cols={[{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'dRate', l: 'Domestic rate', num: true, f: r => inr(r.dRate) }, { k: 'iRate', l: 'Import landed', num: true, f: r => inr(r.iRate) },
              { k: 'gap', l: 'Gap', num: true, f: r => <span style={{ color: r.gap > 0 ? C.red.tx : C.green.tx }}>{inr(r.gap)} ({pctTxt(r.gapPct)})</span> }, { k: 'q', l: 'Qty dom / imp', num: true, f: r => `${fmtQty(r.dq)} / ${fmtQty(r.iq)}` }]} />
              : <div style={{ fontSize: 12.5, color: C.t3, padding: '10px 12px', border: `1px dashed ${C.border}`, borderRadius: 8 }}>On the Overall tab.</div>}</div>
        </div>
      </Section>

      <Section title="Packaging" note="Packaging cost from the packaging ledger (master cost when never bought) via the BOM">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Packaging % of COGS by sub-category</div>
            <SimpleTable rows={pkgSub} cols={[{ k: 'sub', l: 'Sub-category', wrap: true }, { k: 'n', l: 'SKUs', num: true }, { k: 'pct', l: '% of COGS', num: true, f: r => pctTxt(r.pct) }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Top packaging items by spend</div>
            <SimpleTable rows={d.packagingTop} cols={[{ k: 'name', l: 'Item', wrap: true, f: r => <span title={r.pkgSku || 'not mapped'}>{r.name}{!r.pkgSku && <span style={{ color: C.amber.tx }}> · unmapped</span>}</span> }, { k: 'spend', l: 'Spend', num: true, f: r => crore(r.spend) }, { k: 'rate', l: 'Avg rate', num: true, f: r => inr(r.rate) }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>BOM coverage, ranked by sales · {d.bomCoverage.filter(x => x.hasBom).length} with BOM / {d.bomCoverage.length}</div>
            <SimpleTable rows={d.bomCoverage} cols={[{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'revenue60', l: 'Sales 60d', num: true, f: r => crore(r.revenue60) }, { k: 'hasBom', l: 'BOM', f: r => (r.hasBom ? <Badge kind="ledger">Yes</Badge> : <Badge kind="noBom">No</Badge>) }]} />
          </div>
        </div>
      </Section>

      <Section title={`Margin check · ${monthLabel(tableMonth)}`} note="COGS vs selling price (ex-GST, last 60 days). Flag: COGS above 50% of price. Ranked by revenue."
        action={<button type="button" style={{ ...sel, cursor: 'pointer' }} onClick={() => download(`product_cost_margin_${tableMonth}`, mg.map(r => ({ SKU: r.k, Name: r.s.name, 'Sub-category': r.s.sub, COGS: r.cogs, 'Selling price ex-GST': r.asp, 'COGS %': r.cogsPct, Flag: r.weak ? 'COGS > 50%' : '', 'Revenue 60d': r.s.rev60 })))}>Download</button>}>
        <div style={{ fontSize: 12.5, color: C.t2, marginBottom: 8 }}>{mg.filter(r => r.weak).length} of {mg.length} sold SKUs have COGS above 50% of selling price.</div>
        <SimpleTable rows={mg} onRow={openSku} cols={[{ k: 'k', l: 'SKU', f: r => <span title={r.s.name}>{r.k}</span> }, { k: 'sub', l: 'Sub-category', f: r => r.s.sub }, { k: 'cogs', l: 'COGS', num: true, f: r => inr(r.cogs) },
          { k: 'asp', l: 'Selling price', num: true, f: r => inr(r.asp) }, { k: 'cogsPct', l: 'COGS %', num: true, f: r => <span style={{ color: r.weak ? C.red.tx : C.t1, fontWeight: r.weak ? 700 : 400 }}>{pctTxt(r.cogsPct)}</span> }, { k: 'rev', l: 'Revenue 60d', num: true, f: r => crore(r.s.rev60) }]} />
      </Section>

      <Section title={`New vs current COGS · ${monthLabel(tableMonth)}`} note={`Compared with the P&L's COGS ledger (product_cogs_monthly) on ${nvc.compared.toLocaleString('en-IN')} of ${nvc.total.toLocaleString('en-IN')} SKUs`}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>By sub-category (sales-weighted)</div>
            <SimpleTable rows={nvc.subs} cols={[{ k: 'sub', l: 'Sub-category', wrap: true }, { k: 'n', l: 'SKUs', num: true }, { k: 'varPct', l: 'New vs current', num: true, f: r => <span style={{ color: Math.abs(r.varPct) > 0.05 ? C.amber.tx : C.t1 }}>{pctTxt(r.varPct)}</span> }]} />
          </div>
          <div><div style={{ fontSize: 12.5, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Biggest SKU variances</div>
            <SimpleTable rows={nvc.skuVar} onRow={openSku} cols={[{ k: 'k', l: 'SKU', f: r => <span title={r.s.name}>{r.k}</span> }, { k: 'cogs', l: 'New', num: true, f: r => inr(r.cogs) }, { k: 'cur', l: 'Current', num: true, f: r => inr(r.cur) }, { k: 'varPct', l: 'Variance', num: true, f: r => pctTxt(r.varPct) }]} />
          </div>
        </div>
      </Section>

      <Section id="pc-gaps" title={`Gaps (${gapsCount.toLocaleString('en-IN')})`} note="Admins only. Each list downloads to Excel. Loaded when opened." collapsible defaultOpen={false} onOpen={loadGaps}>
        {!d.gaps ? <div style={{ fontSize: 12.5, color: gapsError ? C.red.tx : C.t3 }}>{gapsError ? `Couldn't load the gaps: ${gapsError}` : 'Loading the gap lists…'}</div> : <div style={{ display: 'grid', gap: 18 }}>
          {[
            ['Unmapped Tally names: domestic (left out of COGS)', d.gaps.unmappedDomestic, r => ({ 'Tally name': r.name, Reason: r.reason, 'Value ₹': r.value, Qty: r.qty, Lines: r.lines, 'Last purchase': r.lastDate }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'value', l: 'Value', num: true, f: r => crore(r.value) }, { k: 'lastDate', l: 'Last purchase' }]],
            ['Unmapped Tally names: packaging', d.gaps.unmappedPackaging, r => ({ 'Tally name': r.name, Reason: r.reason, 'Value ₹': r.value, Qty: r.qty, 'Last purchase': r.lastDate }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'value', l: 'Value', num: true, f: r => crore(r.value) }, { k: 'lastDate', l: 'Last purchase' }]],
            ['SKUs sold in the last 60 days with no cost (not bought domestically)', d.gaps.soldNoCost, r => ({ SKU: r.sku, Name: r.name, Category: r.cat, 'Sub-category': r.sub, 'Revenue 60d ex-GST': r.revenue60, 'Units 60d': r.qty60, 'Current P&L COGS': r.current }), [{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'sub', l: 'Sub-category', wrap: true }, { k: 'revenue60', l: 'Revenue 60d', num: true, f: r => crore(r.revenue60) }]],
            [`Product SKUs with no packaging BOM (${d.gaps.noBom.length.toLocaleString('en-IN')} SKUs), by sub-category, ranked by last-60-day revenue: sub-categories`, noBomBySub, null,
              [{ k: 'sub', l: 'Sub-category', wrap: true }, { k: 'cat', l: 'Category' }, { k: 'n', l: 'SKUs without BOM', num: true, f: r => r.skus.length }, { k: 'revenue60', l: 'Revenue 60d', num: true, f: r => crore(r.revenue60) }, { k: 'top', l: 'Top SKUs', wrap: true, f: r => r.skus.slice(0, 3).map(x => x.sku).join(', ') }],
              noBomBySub.flatMap((g, i) => g.skus.map(x => ({ 'Sub-category rank': i + 1, 'Sub-category': g.sub, Category: g.cat, 'Sub-category revenue 60d ex-GST': g.revenue60, SKU: x.sku, Name: x.name, 'SKU revenue 60d ex-GST': x.revenue60 })))],
            ['Packaging SKUs bought but not in the packaging master', d.gaps.pkgNotInMaster, r => ({ 'Packaging SKU': r.pkgSku, 'Spend ₹': r.spend, 'Tally names': r.tallyNames }), [{ k: 'pkgSku', l: 'Packaging SKU' }, { k: 'spend', l: 'Spend', num: true, f: r => crore(r.spend) }, { k: 'tallyNames', l: 'Tally names', wrap: true }]],
            ['Packaging SKUs with no ledger and no master cost', d.gaps.pkgNoCost, r => ({ 'Packaging SKU': r.pkgSku, Name: r.name, Type: r.type, 'In a BOM': r.inBom ? 'Yes' : 'No' }), [{ k: 'pkgSku', l: 'Packaging SKU' }, { k: 'name', l: 'Name', wrap: true }, { k: 'inBom', l: 'In a BOM', f: r => (r.inBom ? 'Yes' : 'No') }]],
            ['Excluded vendors: ₹ left out of product cost per vendor (name contains "stockist", or on the list in src/config/productCostVendors.js)', d.gaps.excludedByVendor || [], r => ({ Vendor: r.vendor, Reason: r.reason, Vouchers: r.vouchers, Lines: r.lines, Qty: r.qty, 'Value ₹': r.value, 'Last purchase': r.lastDate }), [{ k: 'vendor', l: 'Vendor', wrap: true }, { k: 'reason', l: 'Why' }, { k: 'vouchers', l: 'Vouchers', num: true }, { k: 'value', l: '₹ excluded', num: true, f: r => inr(r.value, 0) }, { k: 'lastDate', l: 'Last purchase' }]],
            ['Excluded vouchers (vendor is a stockist or on the exclusion list)', d.gaps.stockistExcluded || [], r => ({ Date: r.date, Vendor: r.vendor, Voucher: r.voucher, Reason: r.reason, Lines: r.lines, Qty: r.qty, 'Value ₹': r.value }), [{ k: 'date', l: 'Date' }, { k: 'vendor', l: 'Vendor', wrap: true }, { k: 'voucher', l: 'Voucher' }, { k: 'lines', l: 'Lines', num: true }, { k: 'value', l: 'Value', num: true, f: r => crore(r.value) }, { k: 'reason', l: 'Why' }]],
            ['Purchase lines at an unusual rate (over 2× or under half the SKU’s usual rate): check for a typing error or a wrong mapping', d.gaps.rateOutliers || [], r => ({ Date: r.date, Vendor: r.vendor, Voucher: r.voucher, 'Tally name': r.name, SKU: r.sku, Qty: r.qty, Rate: r.rate, 'Usual rate': r.usualRate, 'Times usual': r.ratio }), [{ k: 'date', l: 'Date' }, { k: 'sku', l: 'SKU' }, { k: 'name', l: 'Tally name', wrap: true }, { k: 'vendor', l: 'Vendor', wrap: true }, { k: 'voucher', l: 'Voucher' }, { k: 'rate', l: 'Rate', num: true, f: r => inr(r.rate) }, { k: 'usualRate', l: 'Usual', num: true, f: r => inr(r.usualRate) }, { k: 'ratio', l: '× usual', num: true, f: r => `${r.ratio.toFixed(2)}×` }]],
            ...(isAll ? [
              ['Unmapped Tally names: import (left out of COGS; recliner parts etc.)', d.gaps.unmappedImport, r => ({ 'Tally name': r.name, 'Goods ₹': r.value, 'Charges linked ₹': r.charges, Qty: r.qty, Lines: r.lines, 'Last purchase': r.lastDate }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'value', l: 'Goods', num: true, f: r => crore(r.value) }, { k: 'lastDate', l: 'Last purchase' }]],
              ['Import charges not linked to a shipment', d.gaps.unallocated, r => ({ Ledger: r.ledger, Date: r.date, Voucher: r.voucher, Party: r.vendor, 'Tally name': r.name, SKU: r.sku, '₹': r.value, Reason: r.reason }), [{ k: 'date', l: 'Date' }, { k: 'ledger', l: 'Ledger' }, { k: 'voucher', l: 'Voucher' }, { k: 'value', l: '₹', num: true, f: r => inr(r.value, 0) }, { k: 'reason', l: 'Why', wrap: true }]],
              ['Import shipments with charges pending (no duty linked yet: cost provisional)', d.gaps.pending, r => ({ Date: r.date, Invoice: r.voucher, Vendor: r.vendor, 'Goods ₹': r.goods, 'Freight ₹': r.freight, 'CHA ₹': r.cha }), [{ k: 'date', l: 'Date' }, { k: 'voucher', l: 'Invoice' }, { k: 'vendor', l: 'Vendor', wrap: true }, { k: 'goods', l: 'Goods', num: true, f: r => crore(r.goods) }]],
            ] : []),
            ['Names mapped to two SKUs', d.gaps.multiSku, r => ({ 'Tally name': r.name, SKUs: r.skus.join(', '), 'Used for products': r.chosen.product || '', 'Used for packaging': r.chosen.packaging || '' }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'skus', l: 'SKUs', f: r => r.skus.join(', ') }, { k: 'chosen', l: 'Used', wrap: true, f: r => Object.entries(r.chosen).map(([a, b]) => `${a}: ${b}`).join(' · ') }]],
          ].map(([title, list, toRow, cols, dlRows]) => (
            <div key={title}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <b style={{ fontSize: 12.5, color: C.t2 }}>{title} · {list.length.toLocaleString('en-IN')}</b>
                <button type="button" style={{ ...sel, cursor: 'pointer' }} onClick={() => download(`gaps_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`, dlRows || list.map(toRow))}>Download</button>
              </div>
              <SimpleTable rows={list} cols={cols} max={8} />
            </div>
          ))}
          {!isAll && <div><b style={{ fontSize: 12.5, color: C.t2 }}>Unallocated import charges</b><div style={{ marginTop: 6, fontSize: 12.5, color: C.t3 }}>On the Import tab (Gaps).</div></div>}
        </div>}
      </Section>
    </div>
    </div>
    </div>
  )
}
