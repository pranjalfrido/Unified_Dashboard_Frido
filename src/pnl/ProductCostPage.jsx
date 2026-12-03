import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { kpis, movement, margin, newVsCurrent, monthLabel, addMonths, basisOf, packBasisLabel, composition, boughtByMonth, whereOf } from './productCostViews.js'
import { pctTxt, total, signedPct } from './productCostFmt.js'
import { usePcPage } from './usePcPage.js'
import { TK, aspOf, ptsTxt, toneOf } from './pcDefs.jsx'
import ImportView from './ProductCostImport.jsx'
import PhoneView from './pcPhone.jsx'
import MonthRangePicker from '../responsive/MonthRangePicker.jsx'
import { DeskFrame, DeskMessage, DeskSkeleton, DCard, DRow, Seg, DLegend, KpiTiles, StackBars, AttentionCard, SkuTable, MovementList, VendorSavings, DataHealth } from './pcDesk.jsx'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md; layout per docs/PRODUCT_COST_UI_PROMPT.md and the approved
// mockup docs/product-cost/mockup/product-cost-mockup.dc.html). Admin-only. Four sub-tabs (/pnl/product-cost/<sub>):
// Overall (domestic + import blended), Domestic, Import, In-house (not yet). Each sub-tab reads /api/product-cost for its
// own source only. The month range, breadcrumb and "Calculated" time sit in the top bar (App.jsx, via onCtrl).
// Display only: the P&L keeps product_cogs_monthly.
const FIRST_MONTH = '2026-04'
const lastFullMonth = () => { const d = new Date(); return addMonths(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, -1) }
const monthsFrom = (a, b) => { const out = []; for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m); return out }
const mon3 = m => monthLabel(m).split(' ')[0]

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
  // SKU counts next to the source tabs (tabs loaded in this session) and the "Calculated" time for the top bar.
  const [counts, setCounts] = useState({})
  const [calcAt, setCalcAt] = useState(null)
  const onInfo = useCallback((src, n, at) => { setCounts(c => (c[src] === n ? c : { ...c, [src]: n })); setCalcAt(at || null) }, [])
  // Top bar month picker (laptop) / phone header (sub-tabs, month pill, filter icon): handed to App.jsx.
  useEffect(() => { onCtrl?.({ months, value, onApply, sub: tab, onSub: go, openMonths, openFilters: tab === 'inhouse' ? null : openFilters, filterCount, calculatedAt: calcAt }) }, [onCtrl, months, value, onApply, tab, go, openMonths, openFilters, filterCount, calcAt])
  useEffect(() => () => onCtrl?.(null), [onCtrl])
  const view = { range, onEnd: setDataEnd, tab, onSub: go, counts, onInfo }
  if (tab === 'inhouse') return phone ? <InhousePhone /> : <DeskMessage tab={tab} onSub={go} counts={counts} text={<><b style={{ color: TK.ink }}>In-house: not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.</>} />
  if (phone) return (<>
    <PhoneView key={tab} source={tab} range={range} onEnd={setDataEnd} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} onFilterCount={setFilterCount} />
    <MonthRangePicker variant="sheet" open={monthsOpen} onClose={() => setMonthsOpen(false)} months={months} value={value} onApply={onApply} title="Purchase months" />
  </>)
  if (tab === 'import') return <ImportView key="import" {...view} />
  return <CostView key={tab} source={tab} {...view} />
}

// No-BOM top sellers by sub-category from a (filtered) gap list, as the server's noBomBySub.
function bySubOf(list) {
  const by = new Map()
  for (const x of list) { const k = x.sub || '(no sub-category)'; const e = by.get(k) || { sub: k, cat: x.cat || null, n: 0, revenue60: 0 }; e.n += 1; e.revenue60 += x.revenue60 || 0; by.set(k, e) }
  return [...by.values()].sort((a, b) => b.revenue60 - a.revenue60)
}

function InhousePhone() {
  return (
    <div className="page-scroll pc-scroll" style={{ padding: 16, background: TK.bg }}>
      <div style={{ background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: 20, fontSize: 13.5, color: TK.ink2 }}>
        <b style={{ color: TK.ink }}>In-house: not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.
      </div>
    </div>
  )
}

// ── Overall and Domestic ──────────────────────────────────────────────────────
function CostView({ source, range, onEnd, tab, onSub, counts, onInfo }) {
  const isAll = source === 'overall'
  const p = usePcPage(source, range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [money, setMoney] = useState('source')
  const exportRef = useRef(null) // the SKU table's current view → Excel (second bar's Download Excel)
  const spendBy = useMemo(() => (d ? (isAll ? d.spendByMonth.map(x => ({ ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal })) : d.spendByMonth) : []), [d, isAll])
  const k = useMemo(() => (d ? kpis(p.rowsAll, skus, spendBy, d.endMonth, 0) : null), [d, p.rowsAll, skus, spendBy])
  // With a filter on: KPI sparklines and both charts from every month's filtered rows (p.everyRows; until they arrive,
  // the months already here). Purchases not mapped to a SKU have no category or vendor, so they drop out.
  const fRows = p.filtered ? p.everyRows || p.rowsAll : null
  const fSeries = useMemo(() => (fRows && d ? d.range.map(m => {
    const kk = kpis(fRows, skus, spendBy, m, 0), at = fRows.filter(r => r.m === m)
    return { m, spend: at.length ? kk.spend.value : null, avgCogs: kk.avgCogs.delta, cogsPct: kk.cogsPct.value, skus: at.length ? kk.skus.value : null, mapped: null, comp: composition(at, skus) }
  }) : null), [fRows, d, skus, spendBy])
  // KPIs and Needs attention use the end month of the picked range; table-month sections follow the SKU table's month.
  const endRows = useMemo(() => (d ? p.rowsAll.filter(r => r.m === d.endMonth) : []), [d, p.rowsAll])
  const mvEnd = useMemo(() => movement(endRows, skus), [endRows, skus])
  const mgEnd = useMemo(() => margin(endRows, skus), [endRows, skus])
  const nvcEnd = useMemo(() => newVsCurrent(endRows, skus), [endRows, skus])
  const nEnd = useMemo(() => (d ? new Set(d.rows.filter(r => r.m === d.endMonth).map(r => r.k)).size : null), [d])
  useEffect(() => { if (d) onInfo?.(source, nEnd, d.loadedAt) }, [d, nEnd, source, onInfo])

  if (loading && !d) return <DeskSkeleton tab={tab} onSub={onSub} counts={counts} />
  if (error && !d) return <DeskMessage tab={tab} onSub={onSub} counts={counts} text={`Couldn't load Product Cost Analysis: ${error}`} error />
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const series = fSeries || d.kpiSeries || []
  const last7 = key => series.filter(x => x.m <= d.endMonth).slice(-7).map(x => x[key] ?? null)
  const partialTag = endPartial ? (cov(d.endMonth).noData ? 'No purchase data yet' : 'Partial month') : null
  const cards = p.gapCardsOf(d.gapCards || [])
  const atStake = cards.filter(c => ['unmappedDomestic', 'unmappedPackaging', 'unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)
  const endM = monthLabel(d.endMonth), prevM = monthLabel(addMonths(d.endMonth, -1)), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const spendD = endPartial ? null : k.spend.delta, skusD = endPartial || !k.skus.prev ? null : k.skus.value - k.skus.prev
  const pctD = endPartial || k.cogsPct.value == null || k.cogsPct.prev == null ? null : k.cogsPct.value - k.cogsPct.prev
  const mapD = endPartial || k.mapped.value == null || k.mapped.prev == null ? null : k.mapped.value - k.mapped.prev
  const tiles = [
    { label: `Purchase spend · ${mon3(d.endMonth)}`, value: total(k.spend.value), delta: spendD == null ? null : signedPct(spendD), tone: 'neutral', spark: last7('spend'), sub: isAll ? 'Domestic + import landed' : 'Domestic, mapped', partial: partialTag, title: 'Value bought in the month, as the SKU table: domestic at purchase value ex-GST, import at landed value with the charges linked to each SKU. Equals the table total for this month with no filters.' },
    { label: `COGS / unit vs ${mon3(addMonths(d.endMonth, -1))}`, value: endPartial || k.avgCogs.delta == null ? '—' : signedPct(k.avgCogs.delta), spark: last7('avgCogs'), sub: `${k.avgCogs.n.toLocaleString('en-IN')} SKUs, by sales`, partial: partialTag },
    { label: 'COGS % of price', value: pctTxt(k.cogsPct.value), delta: pctD == null ? null : ptsTxt(pctD), tone: toneOf(pctD, { invert: true }), spark: last7('cogsPct'), sub: 'Sales-weighted, 60 days' },
    { label: 'SKUs costed', value: k.skus.value.toLocaleString('en-IN'), delta: skusD == null ? null : `${skusD >= 0 ? '+' : '−'}${Math.abs(skusD).toLocaleString('en-IN')}`, tone: 'neutral', spark: last7('skus'), sub: p.filtered ? 'In the filter' : `of ${(d.bomSold?.sold || 0).toLocaleString('en-IN')} SKUs sold` },
    { label: 'Value mapped', value: pctTxt(k.mapped.value), delta: mapD == null ? null : ptsTxt(mapD), tone: toneOf(mapD), spark: last7('mapped'), sub: p.filtered ? 'All purchases' : 'Purchase ₹ matched', notFiltered: p.filtered },
    { label: 'Not in COGS', value: total(atStake), delta: `${cards.length} gaps`, tone: cards.length ? 'bad' : 'neutral', sub: p.filtered ? 'All purchases' : 'See Data health below', notFiltered: p.filtered, onClick: () => p.scrollTo('pc-gaps') },
  ]

  // Needs attention: headline + grey sub-line + value; same end month as the KPI tiles, other scopes say so.
  const tableTo = chip => { p.setMonth(d.endMonth); p.setChip(chip); p.scrollTo('pc-skus') }
  const att = []
  const weak = mgEnd.filter(r => r.weak)
  if (weak.length) {
    const top = [...weak].map(r => ({ r, x: aspOf(r.s) ? r.cogs / aspOf(r.s) : 0 })).sort((a, b) => b.x - a.x)[0]
    att.push({ key: 'over50', tone: 'red', text: `${weak.length.toLocaleString('en-IN')} SKUs have COGS above 50% of price`, sub: `${total(weak.reduce((a, r) => a + (r.s.rev60 || 0), 0))} revenue (60 days)${top ? ` · top: ${top.r.k} at ${pctTxt(top.x)}` : ''} · ${endM}`, value: weak.length.toLocaleString('en-IN'), onClick: () => tableTo('over50') })
  }
  if (!endPartial && mvEnd.up[0]) { const u = mvEnd.up[0]; att.push({ key: 'up', tone: 'red', text: `Biggest cost increase: ${u.k}`, sub: `${whereOf(u.s) || '—'} · ${u.cause.toLowerCase()} change · ${endM} vs ${prevM}`, value: signedPct(u.dPct), onClick: () => p.setDrawer({ type: 'sku', row: u }) }) }
  const mvList = p.filtered ? d.multiVendor.filter(x => p.keepSku(x.sku, () => x.vendors.map(v => v.vendor))) : d.multiVendor
  const saving = mvList.reduce((a, x) => a + (x.saving || 0), 0)
  if (saving > 0) { const v = mvList[0]; att.push({ key: 'vend', tone: 'green', text: 'Vendor savings at best rate', sub: `Top: ${v?.sku}, ${v?.vendors.length} vendors · ${rangeL}`, value: total(saving), onClick: () => p.scrollTo('pc-vendors') }) }
  if (isAll) {
    const un = cards.find(c => c.key === 'unallocated'), pend = cards.find(c => c.key === 'pending')
    if (pend) att.push({ key: 'pend', tone: 'amber', text: `${pend.count} import shipments waiting for duty bills`, sub: `Cost provisional until linked · ${rangeL}`, value: total(pend.value), onClick: () => p.openGap(pend) })
    if (un) att.push({ key: 'un', tone: 'amber', text: 'Import charges not linked to a shipment', sub: 'All uploaded months', value: total(un.value), onClick: () => p.openGap(un) })
  }
  const nb = !p.filtered ? d.noBomBySub || [] : d.gaps?.noBom ? bySubOf(p.gapList('noBom', d.gaps.noBom)) : []
  if (nb.length) att.push({ key: 'bom', tone: 'amber', text: 'Top sellers without a packaging BOM', sub: `${nb[0].sub} first · sales 60 days`, value: total(nb[0].revenue60), onClick: () => tableTo('nobom') })
  if (nvcEnd.skuVar[0]) { const g = nvcEnd.skuVar[0]; att.push({ key: 'gap', text: `Largest gap vs P&L COGS: ${g.k}`, sub: `${whereOf(g.s) || '—'} · ${endM}`, value: signedPct(g.varPct), onClick: () => p.setDrawer({ type: 'sku', row: g }) }) }

  const srcOf = r => (!isAll ? 'Domestic' : r.src === 'both' ? 'Both' : r.src === 'import' ? 'Import' : 'Domestic')
  const extrasOf = r => (r.duty || 0) + (r.fc || 0)
  const sheetRow = (r, sk) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Category: s.cat, 'Sub-category': s.sub, Source: srcOf(r), Month: r.m, 'Purchase qty': r.qty ?? 0, ...(isAll ? { 'Domestic qty': r.dq ?? 0, 'Import qty': r.iq ?? 0, 'Domestic rate': r.dRate ?? null, 'Import landed rate': r.iRate ?? null } : {}), 'Product rate': r.rate, 'Landed extras (import)': isAll ? extrasOf(r) : null, ...(isAll ? { Provisional: r.prov ? 'Yes: import charges pending' : '' } : {}), 'Packaging cost': r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null, Basis: basisOf(r).label, Packaging: packBasisLabel(r.pb), 'Main vendor': r.vendor, 'Sales 60d units': s.qty60, 'Sales 60d revenue ex-GST': s.rev60 }
  }

  const label = m => `${monthLabel(m)}${cov(m).partial ? '*' : ''}`
  // Mapped part of each bar on the SKU table's basis (Value bought: charges as linked to each SKU), so the end month's
  // Domestic + Import equals the Purchase spend tile and the table total. Unfiltered: the server's boughtByMonth over every
  // row, plus "Not in COGS" (unmapped, buy-backs) from spendByMonth. Filtered: the filtered rows, mapped only.
  const bbm = fRows ? boughtByMonth(fRows, d.range, source) : d.boughtByMonth || boughtByMonth(p.rowsAll, d.range, source)
  const spendRows = bbm.map(x => {
    const sp = d.spendByMonth.find(y => y.m === x.m) || {}
    return { key: x.m, label: label(x.m), parts: [
      ['Domestic', x.domestic || 0, TK.green],
      ...(isAll ? [['Import (landed)', x.import || 0, TK.green3]] : []),
      ...(fRows ? [] : [['Not in COGS', (sp.unmappedDomestic || 0) + (isAll ? sp.unmappedImport || 0 : 0) + (sp.excludedDomestic || 0), TK.beige]]),
    ] }
  })
  const compParts = [['product', 'Product', TK.green], ...(isAll ? [['duties', 'Import duty', TK.green2], ['freight', 'Freight + CHA', TK.green3]] : []), ['packaging', 'Packaging', TK.green4], ['dexp', 'Direct expense', TK.gold]]
  const compRows = series.filter(x => x.comp).map(x => ({ key: x.m, label: label(x.m), totalText: '', parts: compParts.map(c => [c[1], x.comp[c[0]] || 0, c[2]]) }))

  return (
    <DeskFrame tab={tab} onSub={onSub} counts={counts} p={p} onExport={() => exportRef.current?.()}>
      <KpiTiles tiles={tiles} />
      <DRow cols="minmax(0, 2fr) minmax(0, 1fr)" className="pc-row2">
        <DCard title="Where the money goes"
          note={`${money === 'source' ? `Purchase spend by month, ₹ Cr · ${isAll ? 'domestic at purchase rate, import landed with charges linked to each SKU (as the SKU table)' : 'domestic at purchase rate (as the SKU table)'}` : 'Share of COGS by part, sales-weighted'}${fRows ? ` · filtered, SKU-mapped purchases only${p.everyRows ? '' : ' · loading every month…'}` : ''}${loading ? ' · refreshing…' : ''}`}
          action={<Seg value={money} onChange={setMoney} options={[['source', 'Spend by source'], ['comp', 'Cost build-up']]} />}>
          {money === 'source' ? <>
            <DLegend items={[['Domestic', TK.green], ...(isAll ? [['Import (landed)', TK.green3]] : []), ...(fRows ? [] : [['Not in COGS (unmapped, buy-backs)', TK.beige]])]} />
            <StackBars rows={spendRows} />
          </> : <>
            <DLegend items={compParts.filter(c => compRows.some(r => r.parts.some(x => x[0] === c[1] && x[1] > 0))).map(c => [c[1], c[2]])} />
            <StackBars rows={compRows} pct />
          </>}
        </DCard>
        <AttentionCard items={att} note={`${endM} · click to filter the SKU table`} />
      </DRow>
      <SkuTable id="pc-skus" source={source} rows={monthRows} skus={skus} srcRange={d.srcRange} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: r })} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        exportRef={exportRef} exportName={`product_cost_${source}`} exporting={p.exporting} onExportAll={() => p.exportAll(sheetRow, `product_cost_${source}_${d.startMonth}_${d.endMonth}`)} />
      <DRow>
        <MovementList rows={monthRows} skus={skus} month={month} partial={cov(month).partial} onRow={r => p.setDrawer({ type: 'sku', row: r })} />
        <VendorSavings id="pc-vendors" list={mvList} skus={skus} vendors={d.vendors} single={d.singleVendorTotal} singleTop={d.singleVendor} rangeLabel={rangeL} />
      </DRow>
      <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} />
    </DeskFrame>
  )
}
