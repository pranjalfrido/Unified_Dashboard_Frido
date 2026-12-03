import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { C } from '../utils.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { kpis, movement, margin, newVsCurrent, monthLabel, addMonths, basisOf, packBasisLabel } from './productCostViews.js'
import { pctTxt, total, signedPct } from './productCostFmt.js'
import { usePcPage } from './usePcPage.js'
import { PREVIEW_INFO } from './pcDefs.jsx'
import ImportView from './ProductCostImport.jsx'
import PhoneView from './pcPhone.jsx'
import MonthRangePicker from '../responsive/MonthRangePicker.jsx'
import { Row, PcCard, Toggle, PcHeader, FilterRow, KpiStrip, Attention, SkuExplorer, MovementCard, VendorOppsCard, VendorsCard, PackagingCard, NewVsCurrentCard, GapsGrid, PcFrame, Waiting, Legend } from './pcParts.jsx'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md; layout per docs/PRODUCT_COST_REDESIGN_PROMPT.md).
// Admin-only. Four sub-tabs (/pnl/product-cost/<sub>): Overall (domestic + import blended), Domestic, Import,
// In-house (not yet). Each sub-tab reads /api/product-cost for its own source only. The month range sits in the top
// bar (App.jsx, via onCtrl); the sub-page switch is the P&L flyout in the sidebar. Display only: the P&L keeps
// product_cogs_monthly.
const FIRST_MONTH = '2026-04'
const lastFullMonth = () => { const d = new Date(); return addMonths(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, -1) }
const monthsFrom = (a, b) => { const out = []; for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m); return out }


// /pnl/product-cost → Overall; an unknown sub-tab also opens Overall.
export default function ProductCostPage({ sub, onSub, onCtrl }) {
  const bp = useBreakpoint()
  const phone = bp.width < 1024
  const tab = ['overall', 'domestic', 'import', 'inhouse'].includes(sub) ? sub : 'overall'
  const [range, setRange] = useState({ start: FIRST_MONTH, end: null })
  const [dataEnd, setDataEnd] = useState(null) // the end month the server picked (latest complete month)
  const months = useMemo(() => monthsFrom(FIRST_MONTH, lastFullMonth()), [])
  const value = useMemo(() => monthsFrom(range.start, range.end || dataEnd || months.at(-1)), [range, dataEnd, months])
  const onApply = useCallback(sel => {
    const s = [...(sel?.length ? sel : months)].sort()
    setRange({ start: s[0], end: s.at(-1) })
  }, [months])
  // App passes a new onSub on every render; keep the latest in a ref so the handle given back to App stays stable.
  const subRef = useRef(onSub)
  useEffect(() => { subRef.current = onSub }, [onSub])
  const go = useCallback(id => subRef.current?.(id), [])
  // Phone: month sheet and filter sheet are opened from the green header (App.jsx).
  const [monthsOpen, setMonthsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterCount, setFilterCount] = useState(0)
  const openMonths = useCallback(() => setMonthsOpen(true), [])
  const openFilters = useCallback(() => setFiltersOpen(true), [])
  // Top bar month picker (laptop) / phone header (sub-tabs, month pill, filter icon): handed to App.jsx.
  useEffect(() => { onCtrl?.({ months, value, onApply, sub: tab, onSub: go, openMonths, openFilters: tab === 'inhouse' ? null : openFilters, filterCount }) }, [onCtrl, months, value, onApply, tab, go, openMonths, openFilters, filterCount])
  useEffect(() => () => onCtrl?.(null), [onCtrl])
  const view = { range, onEnd: setDataEnd, tab, onSub: go }
  if (tab === 'inhouse') return <InhouseView phone={phone} tab={tab} onSub={go} />
  if (phone) return (<>
    <PhoneView key={tab} source={tab} range={range} onEnd={setDataEnd} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} onFilterCount={setFilterCount} />
    <MonthRangePicker variant="sheet" open={monthsOpen} onClose={() => setMonthsOpen(false)} months={months} value={value} onApply={onApply} title="Purchase months" />
  </>)
  if (tab === 'import') return <ImportView key="import" {...view} />
  return <CostView key={tab} source={tab} {...view} />
}

function InhouseView({ phone, tab, onSub }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      {!phone && <PcHeader tab={tab} onSub={onSub} info={PREVIEW_INFO} />}
      <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
        <div style={{ padding: 16 }}>
          <div style={{ background: C.card, borderRadius: C.r.lg, boxShadow: C.sh1, padding: 24, fontSize: 13.5, color: C.t2 }}>
            <b style={{ color: C.t1 }}>In-house: not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Overall and Domestic ──────────────────────────────────────────────────────
function CostView({ source, range, onEnd, tab, onSub }) {
  const isAll = source === 'overall'
  const p = usePcPage(source, range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [money, setMoney] = useState('source')
  const k = useMemo(() => (d ? kpis(p.rowsAll, skus, isAll ? d.spendByMonth.map(x => ({ ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal })) : d.spendByMonth, d.endMonth, 0) : null), [d, p.rowsAll, skus, isAll])
  // Table-month sections (movement, new vs current) follow the SKU table's month; KPIs and Needs attention use the
  // end month of the picked range, so the two always agree.
  const nvc = useMemo(() => newVsCurrent(monthRows, skus), [monthRows, skus])
  const endRows = useMemo(() => (d ? p.rowsAll.filter(r => r.m === d.endMonth) : []), [d, p.rowsAll])
  const mvEnd = useMemo(() => movement(endRows, skus), [endRows, skus])
  const mgEnd = useMemo(() => margin(endRows, skus), [endRows, skus])
  const nvcEnd = useMemo(() => newVsCurrent(endRows, skus), [endRows, skus])

  if (loading && !d) return <Waiting tab={tab} onSub={onSub} text="Calculating product costs from the purchase ledgers… (first load takes about 15 seconds)" />
  if (error && !d) return <Waiting tab={tab} onSub={onSub} text={`Couldn't load Product Cost Analysis: ${error}`} error />
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const series = d.kpiSeries || []
  const last6 = key => series.filter(x => x.m <= d.endMonth).slice(-6).map(x => x[key] ?? null)
  const partialTag = endPartial ? (cov(d.endMonth).noData ? 'no purchase data' : 'partial month') : null
  const cards = d.gapCards || []
  const atStake = cards.filter(c => ['unmappedDomestic', 'unmappedPackaging', 'unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)
  const tiles = [
    { label: `Purchase spend · ${monthLabel(d.endMonth)}`, value: total(k.spend.value), delta: endPartial ? null : k.spend.delta, neutral: true, spark: last6('spend'), sub: isAll ? 'Domestic + import landed' : 'Domestic, mapped to a SKU', partial: partialTag },
    { label: 'COGS / unit vs last month', value: endPartial || k.avgCogs.delta == null ? '—' : signedPct(k.avgCogs.delta), spark: last6('avgCogs'), sub: `${k.avgCogs.n.toLocaleString('en-IN')} SKUs, sales-weighted`, partial: partialTag },
    { label: 'COGS % of selling price', value: pctTxt(k.cogsPct.value), delta: endPartial || k.cogsPct.value == null || k.cogsPct.prev == null ? null : k.cogsPct.value - k.cogsPct.prev, deltaPts: true, invert: true, spark: last6('cogsPct'), sub: 'Sales-weighted, last 60 days ASP' },
    { label: 'SKUs costed', value: k.skus.value.toLocaleString('en-IN'), delta: endPartial || !k.skus.prev ? null : (k.skus.value - k.skus.prev) / k.skus.prev, neutral: true, spark: last6('skus'), sub: `of ${(d.bomSold?.sold || 0).toLocaleString('en-IN')} SKUs sold (60 days)` },
    { label: 'Purchase value mapped', value: pctTxt(k.mapped.value), delta: endPartial || k.mapped.value == null || k.mapped.prev == null ? null : k.mapped.value - k.mapped.prev, deltaPts: true, spark: last6('mapped'), sub: `${isAll ? 'Domestic + import' : 'Domestic'} to a SKU` },
    { label: 'Data health', value: total(atStake), sub: `purchase ₹ not in COGS · ${cards.length} gap types ›`, onClick: () => p.scrollTo('pc-gaps') },
  ]

  // Needs attention: one sentence each, click → a quick filter, a card or the drawer. Scope shown on every line:
  // the end month (same as the KPI tiles), the picked range, or all uploaded months.
  const endM = monthLabel(d.endMonth), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const tableTo = chip => { p.setMonth(d.endMonth); p.setChip(chip); p.scrollTo('pc-skus') }
  const att = []
  const weak = mgEnd.filter(r => r.weak)
  if (weak.length) att.push({ key: 'over50', tone: 'red', text: <>{weak.length} SKUs have COGS above 50% of selling price</>, scope: endM, value: `${total(weak.reduce((a, r) => a + (r.s.rev60 || 0), 0))} rev`, onClick: () => tableTo('over50') })
  if (!endPartial && mvEnd.up[0]) att.push({ key: 'up', tone: 'red', text: <>Biggest cost increase: <b>{mvEnd.up[0].k}</b> ({mvEnd.up[0].cause.toLowerCase()})</>, scope: `${endM} vs prev`, value: signedPct(mvEnd.up[0].dPct), onClick: () => p.setDrawer({ type: 'sku', row: mvEnd.up[0] }) })
  const saving = d.multiVendor.reduce((a, x) => a + (x.saving || 0), 0)
  if (saving > 0) att.push({ key: 'vend', text: <>Saving at best vendor rates (top <b>{d.multiVendor[0]?.sku}</b>)</>, scope: rangeL, value: total(saving), onClick: () => p.scrollTo('pc-vendors') })
  if (isAll) {
    const un = cards.find(c => c.key === 'unallocated'), pend = cards.find(c => c.key === 'pending')
    if (pend) att.push({ key: 'pend', tone: 'amber', text: <>Import: {pend.count} shipments with charges pending</>, scope: rangeL, value: total(pend.value), onClick: () => p.openGap(pend) })
    if (un) att.push({ key: 'un', tone: 'amber', text: <>Import charges not linked to a shipment</>, scope: 'all uploaded months', value: total(un.value), onClick: () => p.openGap(un) })
  }
  const nb = d.noBomBySub || []
  if (nb.length) att.push({ key: 'bom', tone: 'amber', text: <>No packaging BOM, top: <b>{nb[0].sub}</b></>, scope: 'sales 60 days', value: `${total(nb[0].revenue60)} rev`, onClick: () => tableTo('nobom') })
  if (nvcEnd.skuVar[0]) att.push({ key: 'gap', text: <>Largest gap vs current P&L COGS: <b>{nvcEnd.skuVar[0].k}</b></>, scope: endM, value: signedPct(nvcEnd.skuVar[0].varPct), onClick: () => p.setDrawer({ type: 'sku', row: nvcEnd.skuVar[0] }) })

  const srcOf = r => (!isAll ? 'Domestic' : r.src === 'both' ? 'Both' : r.src === 'import' ? 'Import' : 'Domestic')
  const extrasOf = r => (r.duty || 0) + (r.fc || 0)
  const sheetRow = (r, sk) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Name: s.name, Category: s.cat, 'Sub-category': s.sub, Source: srcOf(r), Month: r.m, 'Purchase qty': r.qty ?? 0, ...(isAll ? { 'Domestic qty': r.dq ?? 0, 'Import qty': r.iq ?? 0, 'Domestic rate': r.dRate ?? null, 'Import landed rate': r.iRate ?? null } : {}), 'Product rate': r.rate, 'Landed extras (import)': isAll ? extrasOf(r) : null, ...(isAll ? { Provisional: r.prov ? 'Yes: import charges pending' : '' } : {}), 'Packaging cost': r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null, Basis: basisOf(r).label, Packaging: packBasisLabel(r.pb), 'Main vendor': r.vendor, 'Sales 60d units': s.qty60, 'Sales 60d revenue ex-GST': s.rev60 }
  }

  return (
    <PcFrame tab={tab} onSub={onSub} p={p}>
      <FilterRow f={p.f} setFilter={p.setFilter} cats={p.cats} subs={p.subs} vendors={p.vendors} right={loading ? <span style={{ fontSize: 12, color: C.t3 }}>refreshing…</span> : null} />
      <KpiStrip tiles={tiles} />
      <Row cols="minmax(0,2fr) minmax(0,1fr)" height={330}>
        <PcCard title="Where the money goes" note={money === 'source' ? 'Purchase spend by month' : 'Share of COGS, sales-weighted'} action={<Toggle value={money} onChange={setMoney} options={[['source', 'Spend by source'], ['comp', 'COGS composition by month']]} />}>
          {money === 'source' ? <SpendChart data={d.spendByMonth} isAll={isAll} cov={cov} /> : <CompChart series={series} isAll={isAll} />}
        </PcCard>
        <Attention items={att} />
      </Row>
      <SkuExplorer id="pc-skus" source={source} rows={monthRows} skus={skus} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: r })} exporting={p.exporting} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        onExport={() => p.exportAll(sheetRow, `product_cost_${source}_${d.startMonth}_${d.endMonth}`)} />
      <Row>
        <MovementCard rows={monthRows} skus={skus} month={month} partial={cov(month).partial} onRow={r => p.setDrawer({ type: 'sku', row: r })} />
        <div id="pc-vendors" style={{ minWidth: 0 }}><VendorOppsCard list={d.multiVendor} /></div>
      </Row>
      <Row>
        <VendorsCard vendors={d.vendors} single={d.singleVendorTotal} singleTop={d.singleVendor} />
        <PackagingCard bomSold={d.bomSold} noBomBySub={d.noBomBySub} packagingTop={d.packagingTop} />
      </Row>
      <NewVsCurrentCard nvc={nvc} month={month} onRow={r => p.setDrawer({ type: 'sku', row: r })} />
      <GapsGrid cards={cards} onOpen={p.openGap} />
    </PcFrame>
  )
}

// Stacked spend by month; the legend lists only series with data; unmapped / excluded in a muted shade.
function SpendChart({ data, isAll, cov }) {
  const S = [
    ['domestic', 'Domestic (mapped)', C.acc],
    ...(isAll ? [['import', 'Import landed (mapped)', C.blue.bd]] : []),
    ['unmappedDomestic', 'Domestic (unmapped)', C.border2],
    ...(isAll ? [['unmappedImport', 'Import (unmapped)', C.border]] : []),
    ['excludedDomestic', 'Stockist buy-backs (excluded)', 'var(--hov)'],
  ].filter(s => data.some(x => x[s[0]] > 0))
  const rows = data.map(x => ({ ...x, label: `${monthLabel(x.m)}${cov(x.m).partial ? '*' : ''}` }))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Legend items={S} />
      <div style={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke={C.border} />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
            <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={54} tickFormatter={v => `${(v / 1e7).toFixed(1)} Cr`} />
            <Tooltip formatter={(v, n) => [total(v), n]} labelFormatter={l => `${String(l).replace('*', '')}${String(l).endsWith('*') ? ' (partial month)' : ''} · In-house: not available yet`} />
            {S.map(s => <Bar key={s[0]} dataKey={s[0]} name={s[1]} stackId="s" fill={s[2]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
function CompChart({ series, isAll }) {
  const S = [['product', 'Product', C.acc], ...(isAll ? [['duties', 'Import duty', C.blue.bd], ['freight', 'Freight + CHA', C.blue.tx]] : []), ['packaging', 'Packaging', C.acs], ['dexp', 'Direct expense', C.amber.bd]]
    .filter(s => series.some(x => x.comp?.[s[0]] > 0))
  const rows = series.filter(x => x.comp).map(x => ({ label: monthLabel(x.m), ...Object.fromEntries(S.map(s => [s[0], x.comp[s[0]] || 0])) }))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Legend items={S} />
      <div style={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke={C.border} />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
            <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={40} domain={[0, 1]} tickFormatter={v => `${Math.round(v * 100)}%`} />
            <Tooltip formatter={(v, n) => [pctTxt(v), n]} />
            {S.map(s => <Bar key={s[0]} dataKey={s[0]} name={s[1]} stackId="c" fill={s[2]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
