import CapView from '../shell/CapView.jsx'
import { rsTotalCol } from '../shell/rupees.js'
import { useState, useMemo, useEffect } from 'react'
import { IC, fmtDays, GlassCard, StatusChip, ExportButton, exportCsv, SearchableMultiSelect } from './theme.jsx'
import { authFetch } from '../authFetch.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import InventoryCostMobile from './mobile/InventoryCostMobile.jsx'
import { COST_EXPORT_COLS } from './costExport.js'
import { cogsRateLabel } from './costGroup.js'
import { Card, QuickPills, ExportMenu } from './desktop/shared/ivKit.jsx'
import { CardState } from '../shell/Skeleton.jsx'
import { statusColor } from './desktop/shared/ivFormat.js'

const API = import.meta.env.VITE_API_URL || ''

// Inventory valued at cost. Same rows, slicers and search as the Inventory Detail table above
// (the caller passes that table's already-filtered SKU list); the units columns are replaced by
// units plus ₹ at COGS; the RTD / RAW / blocked columns are left out on purpose.
//
// COGS per unit comes from public.product_cogs_monthly (api/cogs-monthly.js), the same
// month-aware source the P&L tab uses. For each SKU we take its LATEST month with a cost:
//   Mapped        the SKU has its own COGS
//   Sub-cat avg   no COGS for the SKU, so the mean COGS of its sub-category's SKUs is used
//   Missing       neither exists, so the stock is NOT valued (shown as — and counted separately)

const inr = n => '₹' + Math.round(n || 0).toLocaleString('en-IN')
const monthStart = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`

// One fetch per page load; the COGS sheet changes monthly.
let cogsPromise = null
function loadLatestCogs() {
  if (!cogsPromise) {
    const now = new Date()
    const body = JSON.stringify({ startMonth: monthStart(new Date(now.getFullYear(), now.getMonth() - 6, 1)), endMonth: monthStart(now) })
    cogsPromise = authFetch(`${API}/api/cogs-monthly`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      .then(r => { if (!r.ok) throw new Error(`cogs-monthly ${r.status}`); return r.json() })
      .then(({ rows }) => {
        // latest month with a positive cost, per SKU and per sub-category
        const latest = {}
        for (const r of rows || []) {
          if (!(r.cogs > 0)) continue
          if (!latest[r.sku] || r.month > latest[r.sku].month) latest[r.sku] = { month: r.month, cogs: r.cogs, subCategory: r.subCategory, src: r.carriedFromMonth || r.month }
        }
        const sums = {}
        for (const v of Object.values(latest)) {
          if (!v.subCategory) continue
          const s = (sums[v.subCategory] ||= { sum: 0, n: 0 })
          s.sum += v.cogs; s.n += 1
        }
        const subAvg = {}
        for (const [k, s] of Object.entries(sums)) subAvg[k] = s.sum / s.n
        const month = Object.values(latest).reduce((m, v) => (v.month > m ? v.month : m), '')
        // The month the rates were actually uploaded for (most SKUs agree): differs from `month` when the newest month is carried forward.
        const bySrc = {}
        for (const v of Object.values(latest)) bySrc[v.src] = (bySrc[v.src] || 0) + 1
        const srcMonth = Object.entries(bySrc).sort((a, b) => b[1] - a[1])[0]?.[0] || month
        return { latest, subAvg, month, srcMonth }
      })
      .catch(e => { cogsPromise = null; throw e })
  }
  return cogsPromise
}

const MAP_STYLE = {
  Mapped: { c: IC.positive, tip: 'COGS found for this SKU' },
  'Sub-cat avg': { c: IC.status.Low.c, tip: 'No COGS for this SKU: using the average of its sub-category' },
  Missing: { c: IC.status.Critical.c, tip: 'No COGS for this SKU or its sub-category: stock is not valued' },
}
function MapChip({ kind }) {
  const s = MAP_STYLE[kind]
  return (
    <span title={s.tip} style={{ display: 'inline-flex', padding: '3px 9px', borderRadius: 999, background: `${s.c}22`, border: `1px solid ${s.c}55`, fontSize: 11, fontWeight: 600, color: s.c, whiteSpace: 'nowrap' }}>{kind}</span>
  )
}

const COLS = [
  { key: 'category', label: 'Category', align: 'left' },
  { key: 'subCategory', label: 'Sub-category', align: 'left' },
  { key: 'sku', label: 'Product ID', align: 'left' },
  { key: 'cogs', label: 'COGS / unit', align: 'right' },
  { key: 'totalInvt', label: 'Total Invt', align: 'right' },
  { key: 'avgSale', label: 'Avg Sale (B2C)', align: 'right' },
  { key: 'totalCost', label: 'Total Inv Value', align: 'right' },
  { key: 'doi', label: 'DOI', align: 'right' },
  { key: 'stockStatus', label: 'Status', align: 'right' },
  { key: 'cogsMap', label: 'COGS', align: 'right' },
]
const SHOW_STEP = 300

// One SKU valued at cost: own COGS, else the sub-category average, else not valued.
function valueRow(s, cogs) {
  const own = cogs.latest[s.sku]
  const avg = cogs.subAvg[s.subCategory]
  const unit = own ? own.cogs : avg != null ? avg : null
  return {
    ...s,
    cogs: unit,
    cogsMap: own ? 'Mapped' : avg != null ? 'Sub-cat avg' : 'Missing',
    totalCost: unit != null ? unit * (s.totalInvt || 0) : null,
  }
}

const STATUS_ORDER = ['Excess', 'Sufficient', 'Low', 'Critical', 'Out of Stock', 'No Demand', 'Dead / No Sale']

// slowSkus / deadSkus: Sets of SKU codes from the page's own Slow Moving / Dead Stock sub-category
// lists, so this filter agrees with those two cards.
export default function InventoryCostTable({ skus, maxHeight = 520, isAdmin = false, slowSkus, deadSkus, phoneLayout = false, v2 = false }) {
  const bp = useBreakpoint()
  const [search, setSearch] = useState('')
  const [view, setView] = useState([])   // selected categories; empty = all SKUs
  const [cogs, setCogs] = useState(null)
  const [err, setErr] = useState(null)
  const [sort, setSort] = useState({ key: 'totalCost', dir: 'desc' })
  const [shown, setShown] = useState(SHOW_STEP)

  const [tick, setTick] = useState(0)
  useEffect(() => { let on = true; loadLatestCogs().then(c => on && setCogs(c)).catch(e => on && setErr(e.message)); return () => { on = false } }, [tick])
  // Phone / tablet "Try again" (only that card): forget the failed request and ask once more.
  const retryCogs = () => { cogsPromise = null; setErr(null); setCogs(null); setTick(t => t + 1) }

  const viewOptions = useMemo(() => {
    const present = new Set((skus || []).map(s => s.stockStatus))
    const statuses = [...STATUS_ORDER.filter(x => present.has(x)), ...[...present].filter(x => x && !STATUS_ORDER.includes(x))]
    return [...(slowSkus ? ['Slow Moving'] : []), ...(deadSkus ? ['Dead Stock'] : []), ...statuses]
  }, [skus, slowSkus, deadSkus])

  const rows = useMemo(() => {
    if (!cogs) return []
    // A SKU is kept when it matches ANY selected category.
    const keep = s => !view.length || view.some(v =>
      v === 'Slow Moving' ? slowSkus?.has(s.sku)
      : v === 'Dead Stock' ? deadSkus?.has(s.sku)
      : s.stockStatus === v)
    const q = search.trim().toLowerCase()
    const match = s => !q || s.sku.toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q) || (s.subCategory || '').toLowerCase().includes(q)
    return (skus || []).filter(s => keep(s) && match(s)).map(s => valueRow(s, cogs))
  }, [skus, cogs, view, search, slowSkus, deadSkus])

  // Every SKU valued, no status / search filter: the phone card does its own filtering (by product or SKU).
  const allRows = useMemo(() => (cogs ? (skus || []).map(s => valueRow(s, cogs)) : []), [skus, cogs])

  const sorted = useMemo(() => {
    const { key, dir } = sort, m = dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = a[key], y = b[key]
      if (x == null && y == null) return 0
      if (x == null) return 1            // unvalued rows always sink
      if (y == null) return -1
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * m
    })
  }, [rows, sort])

  // SKUs with no COGS row of their own (valued at the sub-category average, or not valued at all).
  const unmapped = useMemo(() => rows.filter(r => r.cogsMap !== 'Mapped').sort((a, b) => (b.totalInvt || 0) - (a.totalInvt || 0)), [rows])
  const exportUnmapped = () => exportCsv('unmapped_cogs_skus.csv', [
    { label: 'Product ID', key: 'sku' }, { label: 'Category', key: 'category' }, { label: 'Sub-category', key: 'subCategory' },
    { label: 'Total Inventory', key: 'totalInvt' }, { label: 'Avg Sale (B2C)', key: 'avgSale' }, { label: 'Stock Status', key: 'stockStatus' },
    { label: 'Fallback used', key: 'fallback' }, { label: 'COGS used per unit', key: 'cogs' },
  ], unmapped.map(r => ({ ...r, fallback: r.cogsMap === 'Missing' ? 'None (not valued)' : 'Sub-category average' })))

  const totals = useMemo(() => {
    const t = { totalInvt: 0, avgSale: 0, totalCost: 0, missing: 0, avgMapped: 0, n: rows.length, missingUnits: 0 }
    for (const r of rows) {
      t.totalInvt += r.totalInvt || 0
      t.avgSale += r.avgSale || 0
      t.totalCost += r.totalCost || 0
      if (r.cogsMap === 'Missing') { t.missing += 1; t.missingUnits += r.totalInvt || 0 }
      if (r.cogsMap === 'Sub-cat avg') t.avgMapped += 1
    }
    return t
  }, [rows])

  const onSort = key => setSort(s => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'category' || key === 'subCategory' || key === 'sku' ? 'asc' : 'desc' })
  const th = { padding: '10px 10px', fontSize: 11, fontWeight: 700, color: IC.t2, textTransform: 'uppercase', letterSpacing: '.04em', background: IC.surface, cursor: 'pointer', whiteSpace: 'nowrap', borderBottom: `1px solid ${IC.border}` }
  const td = { padding: '10px 10px', fontSize: 12.5, whiteSpace: 'nowrap', borderBottom: `1px solid ${IC.border}`, fontVariantNumeric: 'tabular-nums' }

  const rate = cogs ? cogsRateLabel(cogs) : null
  const note = cogs
    ? <span>{rows.length.toLocaleString('en-IN')} SKUs · <span title={rate.why || undefined} style={rate.carried ? { color: '#b7791f', fontWeight: 600, cursor: 'help' } : undefined}>{rate.carried ? 'ⓘ ' : ''}{rate.text}</span>{totals.missing ? ` · ${totals.missing} not valued` : ''}</span>
    : 'Loading COGS…'

  // Mobile columns: sticky Product ID + 4 key scrollable columns
  const MOB_COLS = [
    { key: 'sku', label: 'Product ID', align: 'left' },
    { key: 'cogs', label: 'COGS/u', align: 'right' },
    { key: 'totalInvt', label: 'Invt', align: 'right' },
    { key: 'totalCost', label: 'Inv Value', align: 'right' },
    { key: 'stockStatus', label: 'Status', align: 'right' },
  ]

  // Phone (<= 767 px, or a phone turned sideways) on the mobile Inventory Health page: card layout. Same rows and totals as below.
  if (phoneLayout && (bp.width <= 767 || bp.isPhoneLandscape)) {
    return <InventoryCostMobile onRetry={retryCogs} cogs={cogs} err={err} skus={skus} allRows={allRows} viewOptions={viewOptions} slowSkus={slowSkus} deadSkus={deadSkus} isAdmin={isAdmin} />
  }

  // New desktop layout: same rows, columns, totals and gating (the caller only renders this for inventory:cost); v6 card look.
  if (v2) {
    const catSel = view.length === 1 ? view[0] : '__all'
    const chips = [['__all', 'All'], ...(slowSkus ? [['Slow Moving', 'Slow moving']] : []), ...(deadSkus ? [['Dead Stock', 'Dead stock']] : [])]
    return (
      <Card title="Inventory cost detail" sub={note}
        ctl={<>
          <input className="iv-input" placeholder="Search SKU…" aria-label="Search inventory cost" value={search} onChange={e => { setSearch(e.target.value); setShown(SHOW_STEP) }} />
          {isAdmin && cogs && <button type="button" className="iv-btn" onClick={exportUnmapped} disabled={!unmapped.length} title="SKUs in this table with no COGS of their own (admin only)">Unmapped COGS ({unmapped.length.toLocaleString('en-IN')})</button>}
          <ExportMenu title="Export CSV" items={[{ label: 'Inventory cost detail', onClick: () => exportCsv('inventory_cost_detail.csv', COST_EXPORT_COLS, sorted), disabled: !cogs }]} />
        </>}>
        <div style={{ margin: '0 0 12px' }}><QuickPills label="Cost detail view" value={catSel} options={chips} onChange={v => { setView(v === '__all' ? [] : [v]); setShown(SHOW_STEP) }} /></div>
        {err && <div className="iv-note" style={{ padding: 16, color: '#b5483b' }}>Could not load COGS ({err}). Cost values need the COGS table.</div>}
        {!err && !cogs && <div className="iv-note" style={{ padding: 16 }}>Loading COGS…</div>}
        {cogs && (<>
          {(() => {
            const fInv = rsTotalCol([...sorted.map(r => r.totalCost), totals.totalCost]) // Inv value: Cr / L / K, one unit for the column
            const tbl = limited => (
              <div>
              <table className="iv-tbl iv-dtl">
                <colgroup>{[9, 15, 14, 8, 8, 7, 11, 6, 11, 11].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead><tr>{COLS.map(c => <th key={c.key} className={c.align === 'right' ? 'r' : ''} title={c.label} onClick={() => onSort(c.key)} style={{ cursor: 'pointer' }}>{c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
                <tbody>
                  {(limited ? sorted.slice(0, 10) : sorted).map(r => (
                    <tr key={r.skuKey || r.sku} className="row">
                      <td>{r.category}</td><td>{r.subCategory}</td><td><b>{r.sku}</b></td>
                      <td className="r">{r.cogs != null ? inr(r.cogs) : '—'}</td>
                      <td className="r">{Math.round(r.totalInvt || 0).toLocaleString('en-IN')}</td>
                      <td className="r">{Math.round(r.avgSale || 0).toLocaleString('en-IN')}</td>
                      <td className="r"><b>{r.totalCost != null ? fInv(r.totalCost) : '—'}</b></td>
                      <td className="r"><b>{fmtDays(r.doi)}d</b></td>
                      <td className="r"><span className="iv-st"><i className="iv-dot" style={{ background: statusColor(r.stockStatus) }} />{r.stockStatus}</span></td>
                      <td className="r"><MapChip kind={r.cogsMap} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="tot">
                  <td>Total</td><td className="iv-note">{totals.n.toLocaleString('en-IN')} SKUs</td><td /><td />
                  <td className="r">{Math.round(totals.totalInvt).toLocaleString('en-IN')}</td>
                  <td className="r">{Math.round(totals.avgSale).toLocaleString('en-IN')}</td>
                  <td className="r">{fInv(totals.totalCost)}</td><td /><td />
                  <td className="r iv-note">{totals.avgMapped ? `${totals.avgMapped} avg · ` : ''}{totals.missing ? `${totals.missing} missing` : 'all mapped'}</td>
                </tr></tfoot>
              </table>
              </div>
            )
            // New desktop layout: first 10 SKUs in the card, every SKU in the View all window; Total row covers all of them
            return <CapView total={sorted.length} topN={10} noun="SKUs" title="Inventory cost detail" sub={note} width={1250} render={tbl} />
          })()}
        </>)}
      </Card>
    )
  }

  return (
    <GlassCard
      title="Inventory Cost Detail"
      note={note}
      action={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input placeholder="Search SKU…" value={search} onChange={e => { setSearch(e.target.value); setShown(SHOW_STEP) }}
            className="inv-detail-search"
            style={{ background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', color: IC.t1, fontSize: 12, width: 160, maxWidth: '100%', boxSizing: 'border-box' }} />
          <SearchableMultiSelect label="Category" options={viewOptions} selected={view}
            onChange={v => { setView(v); setShown(SHOW_STEP) }} width={122} height={30} />
          <span className="inv-detail-desktop-only" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
            {isAdmin && cogs && (
              <button onClick={exportUnmapped} disabled={!unmapped.length}
                title="SKUs in this table with no COGS of their own (admin only)"
                style={{ fontSize: 11, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 7, padding: '5px 10px', cursor: unmapped.length ? 'pointer' : 'default', opacity: unmapped.length ? 1 : 0.5 }}>
                ⭳ Unmapped COGS ({unmapped.length.toLocaleString('en-IN')})
              </button>
            )}
            <ExportButton filename="inventory_cost_detail.csv" rows={sorted}
              columns={COST_EXPORT_COLS} />
          </span>
        </div>
      }
    >
      {err && (phoneLayout ? <CardState m error={err} retry={retryCogs} /> : <div style={{ padding: 16, color: IC.status.Critical.c, fontSize: 13 }}>Could not load COGS ({err}). Cost values need the COGS table.</div>)}
      {!err && !cogs && (phoneLayout ? <CardState m loading shape="list" rows={4} label="Loading inventory cost" /> : <div style={{ padding: 16, color: IC.t3, fontSize: 13 }}>Loading COGS…</div>)}
      {cogs && (<>
        {/* Desktop table */}
        <div className="inv-detail-desktop-only" style={{ maxHeight, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 3, background: IC.surface }}>
              <tr>
                {COLS.map(c => (
                  <th key={c.key} onClick={() => onSort(c.key)} style={{ ...th, textAlign: c.align }}>
                    {c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, shown).map(r => (
                <tr key={r.skuKey || r.sku}>
                  <td style={{ ...td, color: IC.t1 }}>{r.category}</td>
                  <td style={{ ...td, color: IC.t2 }}>{r.subCategory}</td>
                  <td style={{ ...td, color: IC.t1, fontWeight: 700 }}>{r.sku}</td>
                  <td style={{ ...td, textAlign: 'right', color: IC.t2 }}>{r.cogs != null ? inr(r.cogs) : '—'}</td>
                  <td style={{ ...td, textAlign: 'right', color: IC.t1 }}>{Math.round(r.totalInvt || 0).toLocaleString('en-IN')}</td>
                  <td style={{ ...td, textAlign: 'right', color: IC.t2 }}>{Math.round(r.avgSale || 0).toLocaleString('en-IN')}</td>
                  <td style={{ ...td, textAlign: 'right', color: IC.t1, fontWeight: 700 }}>{r.totalCost != null ? inr(r.totalCost) : '—'}</td>
                  <td style={{ ...td, textAlign: 'right', color: IC.t1, fontWeight: 700 }}>{fmtDays(r.doi)}d</td>
                  <td style={{ ...td, textAlign: 'right' }}><StatusChip status={r.stockStatus} /></td>
                  <td style={{ ...td, textAlign: 'right' }}><MapChip kind={r.cogsMap} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 3, background: IC.surface }}>
              <tr>
                <td style={{ ...td, fontWeight: 700, color: IC.t1 }}>Total</td>
                <td style={{ ...td, color: IC.t3 }}>{totals.n.toLocaleString('en-IN')} SKUs</td>
                <td style={{ ...td }} />
                <td style={{ ...td }} />
                <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: IC.t1 }}>{Math.round(totals.totalInvt).toLocaleString('en-IN')}</td>
                <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: IC.t1 }}>{Math.round(totals.avgSale).toLocaleString('en-IN')}</td>
                <td style={{ ...td, textAlign: 'right', fontWeight: 700, color: IC.t1 }}>{inr(totals.totalCost)}</td>
                <td style={{ ...td }} />
                <td style={{ ...td }} />
                <td style={{ ...td, textAlign: 'right', color: IC.t3, fontSize: 11 }}>
                  {totals.avgMapped ? `${totals.avgMapped} avg · ` : ''}{totals.missing ? `${totals.missing} missing` : 'all mapped'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {/* Mobile table: sticky Product ID + scrollable columns */}
        <div className="inv-detail-mobile-only" style={{ maxHeight, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontSize: 11 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 3, background: IC.surface }}>
              <tr>
                {MOB_COLS.map((c, i) => (
                  <th key={c.key} onClick={() => onSort(c.key)}
                    style={{ ...th, fontSize: 10, padding: '8px 7px', textAlign: c.align,
                      ...(i === 0 ? { position: 'sticky', left: 0, zIndex: 4, background: IC.surface, minWidth: 110 } : { minWidth: 72 }) }}>
                    {c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, shown).map(r => (
                <tr key={r.skuKey || r.sku}>
                  <td style={{ ...td, fontSize: 11, padding: '8px 7px', fontWeight: 700, color: IC.t1, position: 'sticky', left: 0, background: IC.surface, zIndex: 1, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sku}</td>
                  <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right', color: IC.t2 }}>{r.cogs != null ? inr(r.cogs) : '—'}</td>
                  <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right', color: IC.t1 }}>{Math.round(r.totalInvt || 0).toLocaleString('en-IN')}</td>
                  <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right', color: IC.t1, fontWeight: 700 }}>{r.totalCost != null ? inr(r.totalCost) : '—'}</td>
                  <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right' }}><StatusChip status={r.stockStatus} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot style={{ position: 'sticky', bottom: 0, zIndex: 3, background: IC.surface }}>
              <tr>
                <td style={{ ...td, fontSize: 11, padding: '8px 7px', fontWeight: 700, color: IC.t1, position: 'sticky', left: 0, background: IC.surface }}>Total</td>
                <td style={{ ...td, fontSize: 11, padding: '8px 7px' }} />
                <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right', fontWeight: 700, color: IC.t1 }}>{Math.round(totals.totalInvt).toLocaleString('en-IN')}</td>
                <td style={{ ...td, fontSize: 11, padding: '8px 7px', textAlign: 'right', fontWeight: 700, color: IC.t1 }}>{inr(totals.totalCost)}</td>
                <td style={{ ...td, fontSize: 11, padding: '8px 7px' }} />
              </tr>
            </tfoot>
          </table>
        </div>
        {shown < sorted.length && (
          <div style={{ padding: 12, textAlign: 'center' }}>
            <button onClick={() => setShown(n => n + SHOW_STEP)}
              style={{ fontSize: 12, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 14px', cursor: 'pointer' }}>
              Show {Math.min(SHOW_STEP, sorted.length - shown)} more ({(sorted.length - shown).toLocaleString('en-IN')} left)
            </button>
          </div>
        )}
      </>)}
    </GlassCard>
  )
}
