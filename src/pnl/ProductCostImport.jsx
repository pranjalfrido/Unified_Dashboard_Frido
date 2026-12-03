import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ScatterChart, Scatter, ZAxis } from 'recharts'
import { C } from '../utils.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import BottomSheet from '../responsive/BottomSheet.jsx'
import PnlSubPageSwitch from './PnlSubPageSwitch.jsx'
import { DetailBody, CostWaterfall } from './ProductCostDetail.jsx'
import { useProductCost } from './useProductCost.js'
import { MONTHS, inr, filterRows, monthLabel, basisOf, packBasisLabel, addMonths } from './productCostViews.js'
import { pctTxt, crore, fmtQty, download, sel, th, td, num } from './productCostFmt.js'
import { Section, Tile, Badge, SimpleTable, SortTh } from './productCostUi.jsx'

// P&L → Product Cost Analysis → Import (docs/PRODUCT_COST_PROMPT.md Phase 2). Landed cost per SKU from the import
// ledger: each Import of Goods invoice is a shipment, charge vouchers are linked to shipments (L1 same date, L2 nearest
// 0–7 days, L3 before April), COGS = landed + packaging + band % × (goods + packaging). Reads /api/product-cost with
// source 'import' only while this sub-tab is open.
const FIRST_MONTH = '2026-04'
const M = C.m
const STATUS = { complete: ['ledger', 'Complete'], pending: ['master', 'Charges pending'], flagged: ['missing', 'Flagged'] }
const RULE_COLORS = { L1: C.acc, L2: C.acs, L3: C.blue.bd, un: C.red.bd }

export default function ImportView({ onChannelPnl, tabs }) {
  const bp = useBreakpoint()
  const phone = bp.width <= 768 || bp.isPhoneLandscape
  const [range, setRange] = useState({ start: FIRST_MONTH, end: null })
  const [f, setF] = useState({ category: '', sub: '', vendor: '', basis: '', search: '', prov: '' })
  const [monthPick, setTableMonth] = useState(null)
  const [sort, setSort] = useState({ k: 'spend', dir: 'desc' })
  const [pick, setPick] = useState(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [nRows, setNRows] = useState(100)
  const [exporting, setExporting] = useState(false)

  // Summary first (end month + the month before); other months and the Gaps lists load when needed.
  const { d, loading, error, loadedMonths, loadMonth, loadAll, loadGaps, gapsError } = useProductCost('import', range)
  const tableMonth = d ? (monthPick && d.range.includes(monthPick) ? monthPick : d.endMonth) : null
  useEffect(() => { if (tableMonth) loadMonth(tableMonth) }, [tableMonth, loadMonth])
  const monthLoading = !!tableMonth && !loadedMonths.has(tableMonth)
  const skus = useMemo(() => d?.skus || {}, [d])

  const rowsAll = useMemo(() => (d ? filterRows(d.rows, skus, { ...f, month: null }).filter(r => !f.prov || (f.prov === 'prov' ? r.prov : !r.prov)) : []), [d, skus, f])
  const monthRows = useMemo(() => rowsAll.filter(r => r.m === tableMonth), [rowsAll, tableMonth])
  const tableRows = useMemo(() => {
    const val = r => {
      const s = skus[r.k] || {}
      switch (sort.k) {
        case 'sku': return r.k
        case 'sub': return s.sub || ''
        case 'dPct': return r.prev > 0 ? (r.cogs - r.prev) / r.prev : -Infinity
        case 'varPct': return r.cur > 0 ? (r.cogs - r.cur) / r.cur : -Infinity
        default: return r[sort.k] ?? -Infinity
      }
    }
    return [...monthRows].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) })
  }, [monthRows, sort, skus])
  const cats = useMemo(() => d?.facets?.cats || [...new Set(Object.values(skus).map(s => s.cat).filter(Boolean))].sort(), [d, skus])
  const subs = useMemo(() => (d?.facets ? d.facets.subs.filter(s => !f.category || s.cat === f.category).map(s => s.sub) : [...new Set(Object.values(skus).filter(s => !f.category || s.cat === f.category).map(s => s.sub).filter(Boolean))].sort()), [d, skus, f.category])

  if (loading && !d) return <div style={{ padding: 24, color: C.t3, fontSize: 13 }}><div style={{ marginBottom: 12 }}>{tabs}</div>Calculating import landed costs… (first load takes about 15 seconds)</div>
  if (error && !d) return <div style={{ padding: 24, color: C.red.tx, fontSize: 13 }}><div style={{ marginBottom: 12 }}>{tabs}</div>Couldn't load the Import view: {error}</div>
  if (!d) return null

  const months = d.range
  const cov = m => d.coverage?.[m] || { partial: false }
  const partialTag = m => { const c = cov(m); if (!c.partial) return ''; if (c.noData) return 'no import data'; const [, mm, dd] = c.lastDate.split('-'); return `partial (to ${+dd} ${MONTHS[+mm - 1]})` }
  const mLabel = m => (cov(m).partial ? `${monthLabel(m)} · ${partialTag(m)}` : monthLabel(m))
  const endPartial = cov(d.endMonth).partial
  const monthOpts = []
  for (let m = FIRST_MONTH; m <= addMonths(d.latestDataMonth || d.endMonth, 1); m = addMonths(m, 1)) monthOpts.push(m)
  const lbm = new Map(d.landedByMonth.map(x => [x.m, x]))
  const cur = lbm.get(d.endMonth) || {}, prv = lbm.get(addMonths(d.endMonth, -1))
  const charges = x => (x ? x.duty + x.freight + x.cha : null)
  const ratio = (a, b) => (a != null && b ? a / b : null)
  const delta = (a, b) => (endPartial || a == null || b == null || !b ? null : (a - b) / b)
  const j = d.journals || {}
  const g = d.gaps // null until Gaps is opened
  const gc = d.gapCounts || {}
  const gapSplit = [['Unmapped names', gc.unmappedImport || 0], ['Unlinked charges', gc.unallocated || 0], ['Flagged links', gc.flagged || 0], ['Zero-duty SKUs', gc.zeroDuty || 0], ['Charges pending', gc.pending || 0]]
  const gapsCount = gapSplit.reduce((a, [, n]) => a + n, 0)
  const setFilter = (key, v) => { setF(x => ({ ...x, [key]: v, ...(key === 'category' ? { sub: '' } : {}) })); setNRows(100) }
  const pickedRow = pick ? d.rows.find(r => r.k === pick.k && r.m === pick.m) : null
  const openSku = r => setPick({ k: r.k, m: r.m })
  const sortProps = { sort, setSort }

  // Journals: included → one line of small text; excluded (setting false) → the ₹ left out, as a banner.
  const journalBanner = j.included
    ? <div style={{ fontSize: 12, color: C.t3 }}>Includes forwarder Journals (CHA / Freight booked as Journal vouchers).</div>
    : (
      <div style={{ fontSize: 12.5, color: C.t1, background: 'var(--A)', borderRadius: 8, padding: '8px 12px' }}>
        <b>Journals excluded</b>: CHA / Freight booked as Journal vouchers are left out (IMPORT_INCLUDE_JOURNALS = false). Freight {crore(j.freight)} · CHA {crore(j.cha)} ({(j.vouchers || 0).toLocaleString('en-IN')} vouchers, all uploaded months).
      </div>
    )
  const exportAll = async () => {
    setExporting(true)
    try {
      const all = await loadAll()
      download(`import_cost_${d.startMonth}_${d.endMonth}`, filterRows(all.rows, all.skus, { ...f, month: null }).filter(r => !f.prov || (f.prov === 'prov' ? r.prov : !r.prov)).map(r => skuSheet(r, all.skus)))
    } finally { setExporting(false) }
  }

  const filters = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <label style={{ fontSize: 12, color: C.t3 }}>From <select style={sel} value={range.start} onChange={e => setRange(r => ({ ...r, start: e.target.value }))}>{monthOpts.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
      <label style={{ fontSize: 12, color: C.t3 }}>To <select style={sel} value={d.endMonth} onChange={e => setRange(r => ({ ...r, end: e.target.value }))}>{monthOpts.filter(m => m >= range.start).map(m => <option key={m} value={m}>{monthLabel(m)}{m === d.latestDataMonth && d.latestCompleteMonth !== m ? ' (partial)' : m > d.latestDataMonth ? ' (no data)' : ''}</option>)}</select></label>
      <select style={sel} value={f.category} onChange={e => setFilter('category', e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map(c => <option key={c}>{c}</option>)}</select>
      <select style={{ ...sel, maxWidth: 220 }} value={f.sub} onChange={e => setFilter('sub', e.target.value)} aria-label="Sub-category"><option value="">All sub-categories</option>{subs.map(c => <option key={c}>{c}</option>)}</select>
      <select style={{ ...sel, maxWidth: 220 }} value={f.vendor} onChange={e => setFilter('vendor', e.target.value)} aria-label="Vendor"><option value="">All vendors</option>{d.vendors.map(v => <option key={v.vendor}>{v.vendor}</option>)}</select>
      <select style={sel} value={f.prov} onChange={e => setFilter('prov', e.target.value)} aria-label="Status"><option value="">Final + provisional</option><option value="final">Final only</option><option value="prov">Provisional (charges pending)</option></select>
      <input type="search" placeholder="Search SKU, name, sub-category" value={f.search} onChange={e => setFilter('search', e.target.value)} style={{ ...sel, minWidth: 200, fontSize: phone ? 16 : 12.5 }} />
    </div>
  )

  const tiles = (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr 1fr' : 'repeat(7, minmax(0,1fr))', gap: 10 }}>
      <Tile label={`Goods spend · ${monthLabel(d.endMonth)}`} partial={partialTag(d.endMonth)} value={crore(cur.goods)} delta={delta(cur.goods, prv?.goods)} sub={`${cur.shipments || 0} shipments · $ × invoice rate`} />
      <Tile label="Total charges" partial={partialTag(d.endMonth)} value={crore(charges(cur))} delta={delta(charges(cur), charges(prv))} invert sub="Duty + freight + CHA linked" />
      <Tile label="Landed ÷ goods" value={ratio(cur.landed, cur.goods) ? `${ratio(cur.landed, cur.goods).toFixed(3)}×` : '—'} sub={prv && !endPartial ? `${ratio(prv.landed, prv.goods)?.toFixed(3) || '—'}× in ${monthLabel(prv.m)}` : ''} />
      <Tile label="Duty % of goods" value={pctTxt(ratio(cur.duty, cur.goods))} sub="CD + SWS + CAIDC + Cess" />
      <Tile label="Freight + CHA % of goods" value={pctTxt(ratio(cur.freight + cur.cha, cur.goods))} sub={j.included ? 'Journals included' : 'Journals excluded'} />
      <Tile label="SKUs costed" value={(cur.skus || 0).toLocaleString('en-IN')} sub={`bought in ${monthLabel(d.endMonth)}`} />
      <Tile label="Shipments, charges pending" value={(cur.pending || 0).toLocaleString('en-IN')} sub={`of ${cur.shipments || 0} · cost provisional`} onClick={() => document.getElementById('pc-imp-ship')?.scrollIntoView({ behavior: 'smooth' })} />
    </div>
  )

  const skuSheet = (r, sk = skus) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Name: s.name, Category: s.cat, 'Sub-category': s.sub, Month: r.m, Qty: r.qty, 'Goods rate': r.rate, 'Duty / unit': r.duty, 'Freight / unit': r.frt, 'CHA / unit': r.cha, 'Landed rate': r.landed,
      Packaging: r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null,
      Basis: basisOf(r).label, 'Packaging basis': packBasisLabel(r.pb), Status: r.prov ? 'Provisional: charges pending' : 'Final', Shipments: r.nsh, 'Main vendor': r.vendor }
  }

  // ── Phone ──
  if (phone) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
        <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
          <div style={{ padding: '12px 12px calc(80px + var(--safe-bottom))', display: 'grid', gap: 12, background: M.bg }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: M.muted }}>{monthLabel(d.startMonth)} – {monthLabel(d.endMonth)} · Import</span>
              <button type="button" onClick={() => setFiltersOpen(true)} style={{ fontSize: 13, minHeight: 36, padding: '0 12px', borderRadius: 999, border: `1px solid ${M.line}`, background: M.card, color: M.ink, fontFamily: 'var(--font)' }}>Filters</button>
            </div>
            {tabs}
            {journalBanner}
            {tiles}
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
              {months.map(m => <button key={m} type="button" aria-pressed={m === tableMonth} onClick={() => setTableMonth(m)} style={{ flex: '0 0 auto', fontSize: 13, minHeight: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${m === tableMonth ? M.green : M.line}`, background: m === tableMonth ? M.green : M.card, color: m === tableMonth ? M.onGreen : M.ink, fontFamily: 'var(--font)' }}>{monthLabel(m)}{cov(m).partial ? ` · ${cov(m).noData ? 'no data' : 'partial'}` : ''}</button>)}
            </div>
            <div style={{ fontSize: 13, color: M.muted }}>{monthLoading ? `Loading ${monthLabel(tableMonth)}…` : `${tableRows.length.toLocaleString('en-IN')} SKUs`}</div>
            {tableRows.slice(0, nRows).map(r => {
              const s = skus[r.k] || {}
              return (
                <button key={r.k} type="button" onClick={() => openSku(r)} style={{ textAlign: 'left', background: M.card, borderRadius: 14, padding: 12, border: 'none', boxShadow: M.cardShadow, fontFamily: 'var(--font)', color: M.ink }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 14 }}>{r.k}</b><b style={{ fontSize: 14 }}>{inr(r.cogs)}</b></div>
                  <div style={{ fontSize: 12.5, color: M.muted, marginTop: 2 }}>{s.name || s.sub || ''}</div>
                  <div style={{ fontSize: 12.5, color: M.muted, marginTop: 4 }}>Goods {inr(r.rate)} + duty {inr(r.duty)} + freight/CHA {inr((r.frt || 0) + (r.cha || 0))} = landed {inr(r.landed)}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}><Badge kind={r.rb}>{basisOf(r).label}</Badge>{r.prov && <Badge kind="master">Provisional</Badge>}</div>
                </button>
              )
            })}
            {tableRows.length > nRows && <button type="button" onClick={() => setNRows(n => n + 100)} style={{ minHeight: 44, borderRadius: 12, border: `1px solid ${M.line}`, background: M.card, color: M.green, fontSize: 13.5, fontWeight: 600, fontFamily: 'var(--font)' }}>Show more</button>}
            <div style={{ background: M.card, borderRadius: 14, padding: 12, fontSize: 13, color: M.ink }}>
              <b>Linking</b>: {d.linking.filter(l => l.part !== 'goods').map(l => `${l.ledger.split(' ')[0]} ${pctTxt(l.uploaded ? (l.uploaded - l.unallocated) / l.uploaded : null, 0)}`).join(' · ')} linked.
            </div>
            <div id="pc-gaps" style={{ background: M.card, borderRadius: 14, padding: 12, fontSize: 13, color: M.ink }}>
              <b>Gaps</b>: {gapSplit.map(([l, n]) => `${l} ${n.toLocaleString('en-IN')}`).join(' · ')}. Full lists on laptop.
            </div>
            <BottomSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters">{filters}</BottomSheet>
            <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.k || ''} subtitle={pick ? `${skus[pick.k]?.name || ''} · ${monthLabel(pick.m)}` : ''}>
              {pick && <DetailBody source="import" sku={pick.k} month={pick.m} row={pickedRow} skuInfo={skus[pick.k]} />}
            </BottomSheet>
          </div>
        </div>
      </div>
    )
  }

  // ── Laptop ──
  const linkChart = d.linking.filter(l => l.part !== 'goods').map(l => ({ name: l.ledger.replace(' Charges', '').replace('( Import of Goods)', '').replace('(Import)', '').replace('- Social Welfare Service', '').trim(), L1: l.L1, L2: l.L2, L3: l.L3, un: l.unallocated }))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
        <div style={{ padding: '18px 24px 40px', display: 'grid', gap: 16, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><PnlSubPageSwitch active="product-cost" onChannel={onChannelPnl} />{tabs}</div>
            <span style={{ fontSize: 12, color: C.t3 }}>Import purchases · Apr 2026 onward · calculated {new Date(d.loadedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{loading ? ' · refreshing…' : ''}</span>
          </div>
          <div style={{ fontSize: 12, color: C.t2, background: 'var(--hov)', borderRadius: 8, padding: '8px 12px' }}>
            Preview only: the P&L still uses the current COGS ledger. Each Import of Goods invoice is a shipment; duty, freight and CHA vouchers are linked to it (L1 same date · L2 nearest, 0–{d.settings.maxDays} days after the goods · L3 shipment before April). Landed = goods + duty + freight + CHA; COGS = landed + packaging + band % × (goods + packaging). Dates +1 day (uploader fix).
          </div>
          {journalBanner}
          {filters}
          {tiles}

          <Section title="Landed cost by month" note="By goods date · every shipment line (mapped or not) · charges sit in the month of the goods they belong to">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={d.landedByMonth.map(x => ({ ...x, label: cov(x.m).partial ? `${monthLabel(x.m)} (partial)` : monthLabel(x.m) }))} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                <CartesianGrid vertical={false} stroke={C.border} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
                <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={60} tickFormatter={v => `${(v / 1e7).toFixed(1)} Cr`} />
                <Tooltip formatter={(v, n) => [crore(v), n]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="goods" name="Goods" stackId="s" fill={C.acc} isAnimationActive={false} />
                <Bar dataKey="duty" name="Duty" stackId="s" fill={C.blue.bd} isAnimationActive={false} />
                <Bar dataKey="freight" name="Freight" stackId="s" fill={C.amber.bd} isAnimationActive={false} />
                <Bar dataKey="cha" name="CHA" stackId="s" fill={C.acs} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </Section>

          <Section title="COGS build-up" note={pick ? `${pick.k} · ${skus[pick.k]?.name || ''} · ${monthLabel(pick.m)}` : 'Click a SKU in the table below'}>
            <CostWaterfall row={pickedRow ? { ...pickedRow, fc: (pickedRow.frt || 0) + (pickedRow.cha || 0) } : null} />
          </Section>

          <Section title={`SKU cost table · ${mLabel(tableMonth)}`} note={monthLoading ? `Loading ${monthLabel(tableMonth)}…` : `${monthRows.length.toLocaleString('en-IN')} SKUs · click a row for shipments, linked charge vouchers, BOM and trend`}
            action={<div style={{ display: 'flex', gap: 8 }}>
              <select style={sel} value={tableMonth} onChange={e => { setTableMonth(e.target.value); setNRows(100) }} aria-label="Month">{months.map(m => <option key={m} value={m}>{mLabel(m)}</option>)}</select>
              <button type="button" style={{ ...sel, cursor: 'pointer' }} disabled={exporting} onClick={exportAll}>{exporting ? 'Preparing Excel…' : 'Download Excel (all months)'}</button>
            </div>}>
            <div style={{ overflow: 'auto', maxHeight: 560 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr>
                  <SortTh {...sortProps} k="sku">SKU</SortTh><SortTh {...sortProps} k="sub">Sub-category</SortTh><SortTh {...sortProps} k="qty" right>Qty</SortTh>
                  <SortTh {...sortProps} k="rate" right>Goods rate</SortTh><SortTh {...sortProps} k="duty" right>Duty</SortTh><SortTh {...sortProps} k="frt" right>Freight</SortTh><SortTh {...sortProps} k="cha" right>CHA</SortTh><SortTh {...sortProps} k="landed" right>Landed</SortTh>
                  <SortTh {...sortProps} k="pack" right>Packaging</SortTh><SortTh {...sortProps} k="band" right>Band %</SortTh><SortTh {...sortProps} k="dexp" right>Direct exp</SortTh><SortTh {...sortProps} k="cogs" right>COGS</SortTh>
                  <SortTh {...sortProps} k="prev" right>Prev month</SortTh><SortTh {...sortProps} k="dPct" right>Δ%</SortTh><SortTh {...sortProps} k="cur" right>Current P&L COGS</SortTh><SortTh {...sortProps} k="varPct" right>Variance</SortTh>
                  <th style={{ ...th, cursor: 'default' }}>Basis</th><SortTh {...sortProps} k="spend" right>Goods ₹</SortTh>
                </tr></thead>
                <tbody>
                  {tableRows.slice(0, nRows).map(r => {
                    const s = skus[r.k] || {}, on = pick && pick.k === r.k && pick.m === r.m
                    const dp = r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, vp = r.cur > 0 ? (r.cogs - r.cur) / r.cur : null
                    const tp = cov(tableMonth).partial
                    return (
                      <tr key={r.k} onClick={() => openSku(r)} style={{ cursor: 'pointer', background: on ? 'var(--acl)' : undefined }}>
                        <td style={td} title={s.name}><b>{r.k}</b></td><td style={{ ...td, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.sub}>{s.sub || '—'}</td>
                        <td style={num}>{r.qty ? fmtQty(r.qty) : '—'}</td><td style={num}>{inr(r.rate)}</td><td style={num}>{inr(r.duty)}</td><td style={num}>{inr(r.frt)}</td><td style={num}>{inr(r.cha)}</td><td style={{ ...num, fontWeight: 600 }}>{inr(r.landed)}</td>
                        <td style={num}>{inr(r.pack)}</td><td style={num}>{r.band != null ? `${+(r.band * 100).toFixed(1)}%` : '—'}</td><td style={num}>{inr(r.dexp)}</td><td style={{ ...num, fontWeight: 700 }}>{inr(r.cogs)}</td>
                        <td style={num}>{inr(r.prev)}</td><td style={{ ...num, color: tp ? C.t3 : dp > 0.001 ? C.red.tx : dp < -0.001 ? C.green.tx : C.t3 }}>{tp ? '—' : pctTxt(dp)}</td>
                        <td style={num}>{inr(r.cur)}</td><td style={{ ...num, color: vp == null ? C.t3 : Math.abs(vp) > 0.05 ? C.amber.tx : C.t2 }}>{pctTxt(vp)}</td>
                        <td style={td}><div style={{ display: 'flex', gap: 4 }}><Badge kind={r.rb}>{basisOf(r).label}</Badge>{r.prov && <Badge kind="master">Provisional</Badge>}<Badge kind={r.pb}>{packBasisLabel(r.pb)}</Badge></div></td>
                        <td style={num}>{r.spend ? crore(r.spend) : '—'}</td>
                      </tr>
                    )
                  })}
                  {!tableRows.length && <tr><td style={{ ...td, color: C.t3 }} colSpan={18}>No imported SKUs for this month.</td></tr>}
                </tbody>
              </table>
            </div>
            {tableRows.length > nRows && <button type="button" onClick={() => setNRows(n => n + 200)} style={{ ...sel, marginTop: 8, cursor: 'pointer' }}>Show more ({(tableRows.length - nRows).toLocaleString('en-IN')} left)</button>}
            {pick && <div style={{ marginTop: 16, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5, color: C.t1 }}>{pick.k} · {skus[pick.k]?.name || ''}</b>
                <button type="button" onClick={() => setPick(null)} style={{ ...sel, cursor: 'pointer' }}>Close</button>
              </div>
              <DetailBody source="import" sku={pick.k} month={pick.m} row={pickedRow ? { ...pickedRow, fc: (pickedRow.frt || 0) + (pickedRow.cha || 0) } : null} skuInfo={skus[pick.k]} />
            </div>}
          </Section>

          <Section id="pc-imp-ship" title={`Shipments · ${d.shipments.length.toLocaleString('en-IN')}`} note={`One row per Import of Goods invoice, ${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}`}
            action={<button type="button" style={{ ...sel, cursor: 'pointer' }} onClick={() => download('import_shipments', d.shipments.map(s => ({ Date: s.date, Invoice: s.voucher, Vendor: s.vendor, '$ value': s.usd, 'Exchange rate': s.roe, 'Goods ₹': s.goods, 'Duty ₹': s.duty, 'Freight ₹': s.freight, 'CHA ₹': s.cha, 'Landed ₹': s.landed, 'Landed ÷ goods': s.mult, Status: s.status, Lines: s.lines, 'Unmapped goods ₹': s.unmappedGoods })))}>Download</button>}>
            <SimpleTable rows={d.shipments} max={25} cols={[
              { k: 'date', l: 'Date' }, { k: 'voucher', l: 'Invoice' }, { k: 'vendor', l: 'Vendor', wrap: true },
              { k: 'usd', l: '$ value', num: true, f: r => `$${Math.round(r.usd).toLocaleString('en-IN')}` }, { k: 'roe', l: 'Rate', num: true, f: r => r.roe?.toFixed(2) ?? '—' },
              { k: 'goods', l: 'Goods ₹', num: true, f: r => crore(r.goods) }, { k: 'duty', l: 'Duty', num: true, f: r => inr(r.duty, 0) }, { k: 'freight', l: 'Freight', num: true, f: r => inr(r.freight, 0) }, { k: 'cha', l: 'CHA', num: true, f: r => inr(r.cha, 0) },
              { k: 'mult', l: 'Landed ÷ goods', num: true, f: r => (r.mult ? `${r.mult.toFixed(3)}×` : '—') },
              { k: 'status', l: 'Status', f: r => <Badge kind={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge> }]} />
          </Section>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 16 }}>
            <Section title="Duty and charges by sub-category" note={`${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}, by goods value`}>
              <SimpleTable rows={d.bySub} max={15} cols={[{ k: 'sub', l: 'Sub-category', wrap: true }, { k: 'goods', l: 'Goods', num: true, f: r => crore(r.goods) }, { k: 'dutyPct', l: 'Duty %', num: true, f: r => pctTxt(r.dutyPct) }, { k: 'fcPct', l: 'Freight + CHA %', num: true, f: r => pctTxt(r.fcPct) }, { k: 'mult', l: 'Landed ÷ goods', num: true, f: r => (r.mult ? `${r.mult.toFixed(3)}×` : '—') }]} />
            </Section>
            <Section title="Exchange rate" note="₹ per $ on each invoice (goods ₹ ÷ $ value); impact = this month's $ × (this month's rate − last month's)">
              <ResponsiveContainer width="100%" height={180}>
                <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke={C.border} />
                  <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 12, fill: C.t3 }} tickFormatter={t => { const x = new Date(t); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}` }} />
                  <YAxis dataKey="roe" type="number" domain={['auto', 'auto']} tick={{ fontSize: 12, fill: C.t3 }} width={48} />
                  <ZAxis dataKey="usd" range={[20, 160]} />
                  <Tooltip formatter={(v, n) => (n === 't' ? new Date(v).toISOString().slice(0, 10) : n === 'usd' ? `$${Math.round(v).toLocaleString('en-IN')}` : v)} />
                  <Scatter data={d.fxInvoices.map(x => ({ ...x, t: Date.parse(x.date) }))} fill={C.acc} isAnimationActive={false} />
                </ScatterChart>
              </ResponsiveContainer>
              <SimpleTable rows={d.fxMonthly} max={12} cols={[{ k: 'm', l: 'Month', f: r => monthLabel(r.m) }, { k: 'usd', l: '$ bought', num: true, f: r => `$${Math.round(r.usd).toLocaleString('en-IN')}` }, { k: 'roe', l: 'Avg rate', num: true, f: r => r.roe?.toFixed(2) ?? '—' },
                { k: 'impact', l: 'vs last month', num: true, f: r => (r.impact == null ? '—' : <span style={{ color: r.impact > 0 ? C.red.tx : C.green.tx }}>{r.impact > 0 ? '+' : ''}{crore(Math.abs(r.impact)).replace('₹', r.impact < 0 ? '−₹' : '₹')} ({pctTxt(r.impactPct)})</span>) }]} />
            </Section>
          </div>

          <Section title="Linking quality and reconciliation" note="Every uploaded row: ₹ linked by rule + unallocated = uploaded, to the paisa (Journals per the setting)">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={linkChart} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 8 }}>
                <CartesianGrid horizontal={false} stroke={C.border} />
                <XAxis type="number" tick={{ fontSize: 12, fill: C.t3 }} tickFormatter={v => `${(v / 1e5).toFixed(0)} L`} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: C.t3 }} width={90} />
                <Tooltip formatter={(v, n) => [crore(v), n]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {[['L1', 'L1 same date'], ['L2', 'L2 nearest ≤7d'], ['L3', 'L3 before Apr'], ['un', 'Unallocated']].map(([k, l]) => <Bar key={k} dataKey={k} name={l} stackId="l" fill={RULE_COLORS[k]} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
            <SimpleTable rows={d.linking} max={10} cols={[{ k: 'ledger', l: 'Ledger', wrap: true }, { k: 'uploaded', l: 'Uploaded ₹', num: true, f: r => inr(r.uploaded) },
              { k: 'L1', l: 'L1', num: true, f: r => (r.L1 == null ? '—' : inr(r.L1, 0)) }, { k: 'L2', l: 'L2', num: true, f: r => (r.L2 == null ? '—' : inr(r.L2, 0)) }, { k: 'L3', l: 'L3', num: true, f: r => (r.L3 == null ? '—' : inr(r.L3, 0)) },
              { k: 'unallocated', l: 'Unallocated', num: true, f: r => inr(r.unallocated, 0) }, { k: 'check', l: 'Check', num: true, f: r => <span style={{ color: Math.abs(r.check) < 0.01 ? C.green.tx : C.red.tx }}>{Math.abs(r.check) < 0.01 ? '✓ 0.00' : inr(r.check)}</span> },
              { k: 'vouchers', l: 'Vouchers (L1/L2/L3/none)', num: true, f: r => (r.part === 'goods' ? `${r.vouchers} shipments` : `${r.nL1}/${r.nL2}/${r.nL3}/${r.nNone}`) },
              ...(j.included ? [] : [{ k: 'journalExcluded', l: 'Journal ₹ left out', num: true, f: r => (r.journalExcluded ? inr(r.journalExcluded, 0) : '—') }])]} />
          </Section>

          <Section id="pc-gaps" title={`Gaps (${gapsCount.toLocaleString('en-IN')})`} note="Admins only. Each list downloads to Excel. Loaded when opened." collapsible defaultOpen={false} onOpen={loadGaps}>
            {!g ? <div style={{ fontSize: 12.5, color: gapsError ? C.red.tx : C.t3 }}>{gapsError ? `Couldn't load the gaps: ${gapsError}` : 'Loading the gap lists…'}</div> : <div style={{ display: 'grid', gap: 18 }}>
              {[
                ['Unmapped import names (left out of COGS: recliner parts, samples, equipment). Map single products in the mapping sheet.', g.unmappedImport, r => ({ 'Tally name': r.name, 'Goods ₹': r.value, 'Charges linked ₹': r.charges, Qty: r.qty, Lines: r.lines, 'Last purchase': r.lastDate }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'value', l: 'Goods', num: true, f: r => crore(r.value) }, { k: 'charges', l: 'Charges', num: true, f: r => crore(r.charges) }, { k: 'lastDate', l: 'Last purchase' }]],
                ['Charges not linked to a shipment (with the reason)', g.unallocated, r => ({ Ledger: r.ledger, Date: r.date, Voucher: r.voucher, Type: r.type, Party: r.vendor, 'Tally name': r.name, SKU: r.sku, '₹': r.value, Reason: r.reason }), [{ k: 'date', l: 'Date' }, { k: 'ledger', l: 'Ledger', wrap: true }, { k: 'voucher', l: 'Voucher' }, { k: 'name', l: 'Product', wrap: true }, { k: 'value', l: '₹', num: true, f: r => inr(r.value, 0) }, { k: 'reason', l: 'Why', wrap: true }]],
                [`Flagged links: charge over ${Math.round(d.settings.flagPct * 100)}% of the goods it covers (kept, please check)`, g.flagged, r => ({ Ledger: r.ledger, Date: r.date, Voucher: r.voucher, Party: r.vendor, '₹': r.value, Rule: r.rule, 'Days after goods': r.days, Shipments: r.shipments.join(' + '), 'Charge ÷ goods': r.ratio }), [{ k: 'date', l: 'Date' }, { k: 'ledger', l: 'Ledger', wrap: true }, { k: 'voucher', l: 'Voucher' }, { k: 'value', l: '₹', num: true, f: r => inr(r.value, 0) }, { k: 'ratio', l: '÷ goods', num: true, f: r => pctTxt(r.ratio, 0) }, { k: 'shipments', l: 'Shipment', wrap: true, f: r => r.shipments.join(' + ') }]],
                ['Zero-duty SKUs: "Exempt (confirmed)" comes from DUTY_EXEMPT_SKUS in src/config/importCost.js; a shipment of confirmed-exempt SKUs only is final, not "charges pending"', g.zeroDuty, r => ({ SKU: r.sku, Name: r.name, 'Sub-category': r.sub, 'Goods ₹': r.goods, Qty: r.qty, Shipments: r.shipments, 'Shipments with charges pending': r.pendingShipments, 'Exempt (confirmed)': r.exempt ? 'Yes' : 'No' }), [{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'sub', l: 'Sub-category', wrap: true }, { k: 'goods', l: 'Goods', num: true, f: r => crore(r.goods) }, { k: 'shipments', l: 'Shipments', num: true }, { k: 'pendingShipments', l: 'Pending', num: true }, { k: 'exempt', l: 'Exempt (confirmed)', f: r => (r.exempt ? <Badge kind="ledger">Yes</Badge> : <Badge kind="noBom">No</Badge>) }]],
                ['Shipments with charges pending (no duty linked yet: cost shown as provisional)', g.pending, r => ({ Date: r.date, Invoice: r.voucher, Vendor: r.vendor, 'Goods ₹': r.goods, 'Freight ₹': r.freight, 'CHA ₹': r.cha, SKUs: r.skus.join(', ') }), [{ k: 'date', l: 'Date' }, { k: 'voucher', l: 'Invoice' }, { k: 'vendor', l: 'Vendor', wrap: true }, { k: 'goods', l: 'Goods', num: true, f: r => crore(r.goods) }, { k: 'skus', l: 'SKUs', wrap: true, f: r => r.skus.join(', ') }]],
                ['Vouchers only partly linked (a product not on the linked shipment)', g.partial, r => ({ Ledger: r.ledger, Date: r.date, Voucher: r.voucher, '₹': r.value, 'Linked ₹': r.linked }), [{ k: 'date', l: 'Date' }, { k: 'ledger', l: 'Ledger', wrap: true }, { k: 'voucher', l: 'Voucher' }, { k: 'value', l: '₹', num: true, f: r => inr(r.value, 0) }, { k: 'linked', l: 'Linked', num: true, f: r => inr(r.linked, 0) }]],
                ['Imported SKUs with no packaging BOM (packaging ₹0)', g.noBom, r => ({ SKU: r.sku, Name: r.name, 'Sub-category': r.sub, 'Revenue 60d': r.revenue60 }), [{ k: 'sku', l: 'SKU', f: r => <span title={r.name}>{r.sku}</span> }, { k: 'sub', l: 'Sub-category', wrap: true }, { k: 'revenue60', l: 'Revenue 60d', num: true, f: r => crore(r.revenue60) }]],
                ['Names mapped to two SKUs', g.multiSku, r => ({ 'Tally name': r.name, SKUs: r.skus.join(', ') }), [{ k: 'name', l: 'Tally name', wrap: true }, { k: 'skus', l: 'SKUs', f: r => r.skus.join(', ') }]],
              ].map(([title, list, toRow, cols]) => (
                <div key={title}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                    <b style={{ fontSize: 12.5, color: C.t2 }}>{title} · {list.length.toLocaleString('en-IN')}</b>
                    <button type="button" style={{ ...sel, cursor: 'pointer' }} onClick={() => download(`import_gaps_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`, list.map(toRow))}>Download</button>
                  </div>
                  <SimpleTable rows={list} cols={cols} max={8} />
                </div>
              ))}
            </div>}
          </Section>
        </div>
      </div>
    </div>
  )
}
