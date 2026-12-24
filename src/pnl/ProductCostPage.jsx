import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { monthLabel, addMonths, basisOf, packBasisLabel, boughtByMonth } from './productCostViews.js'
import { usePcPage } from './usePcPage.js'
import { TK, PREVIEW_INFO } from './pcDefs.jsx'
import { useCostSummary } from './pcSummary.js'
import PcActions from './pcActions.jsx'
import { PcSourcesContext, ALL_PC_SOURCES } from './pcAccess.js'
import ImportView from './ProductCostImport.jsx'
import PackagingView from './ProductCostPackaging.jsx'
import PhoneView from './pcPhone.jsx'
import MonthRangePicker from '../responsive/MonthRangePicker.jsx'
import { DeskFrame, DeskMessage, DeskSkeleton, DCard, DRow, Seg, DLegend, KpiTiles, StackBars, AttentionCard, SkuTable, MovementList, VendorSavings, DataHealth } from './pcDesk.jsx'
import { sc } from '../shell/seriesPalette.js'
import { ReviewBar, ReviewDrawer } from './pcReviewDesk.jsx'
import { PcFrameV2, PcSkeletonV2, PcMessageV2, PcInhouseV2 } from './pcV2/PcTopV2.jsx'
import { CostHeadline } from './pcV2/PcHeadlines.jsx'
import { downloadGaps } from './pcV2/pcExports.js'
import PcStatusV2 from './pcV2/PcStatusV2.jsx'

// P&L → Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md; layout per docs/PRODUCT_COST_UI_PROMPT.md and the approved
// mockup docs/product-cost/mockup/product-cost-mockup.dc.html). Admin-only. Four sub-tabs (/pnl/product-cost/<sub>):
// Overall (domestic + import blended), Domestic, Import, In-house (not yet), Packaging (ProductCostPackaging.jsx). Each sub-tab reads /api/product-cost for its
// own source only. The month range, breadcrumb and "Calculated" time sit in the top bar (App.jsx, via onCtrl).
// Display only: the P&L keeps product_cogs_monthly.
const FIRST_MONTH = '2026-04'
const lastFullMonth = () => { const d = new Date(); return addMonths(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, -1) }
const monthsFrom = (a, b) => { const out = []; for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m); return out }

// /pnl/product-cost → Overall; an unknown sub-tab also opens Overall. `sources`: the source tabs this person may open
// (App.jsx: admins all four, anyone else only the pnl:product-cost:<source> keys granted); a source outside it opens the
// first allowed one, and every tab bar / chip row shows only these.
export default function ProductCostPage(props) {
  const sources = props.sources?.length ? props.sources : ALL_PC_SOURCES
  return <PcSourcesContext.Provider value={sources}><ProductCostInner {...props} sources={sources} /></PcSourcesContext.Provider>
}
function ProductCostInner({ sub, onSub, onCtrl, sources, v2 = false }) {
  const bp = useBreakpoint()
  const phone = bp.width < 1024
  // Phone layout below 1024 px. Tablets (769–1023, not a phone on its side) keep the laptop top bar, so the phone view adds
  // its own source / filter bar; the trend card lays out per size.
  const tabletBar = phone && bp.width > 768 && !bp.isPhoneLandscape
  const layout = bp.isPhoneLandscape ? 'landscape' : tabletBar ? 'tablet' : 'phone'
  const tab = sources.includes(sub) ? sub : sources.includes('overall') ? 'overall' : sources[0]
  const sourcesKey = sources.join(',')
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
  const [hdr, setHdr] = useState(null) // phone view → green header: { count, strip }
  const openMonths = useCallback(() => setMonthsOpen(true), [])
  const openFilters = useCallback(() => setFiltersOpen(true), [])
  // SKU counts next to the source tabs (tabs loaded in this session) and the "Calculated" time for the top bar.
  const [counts, setCounts] = useState({})
  const [calcAt, setCalcAt] = useState(null)
  const reloadRef = useRef(null)
  const onInfo = useCallback((src, n, at, reload) => { setCounts(c => (c[src] === n ? c : { ...c, [src]: n })); setCalcAt(at || null); reloadRef.current = reload || null }, [])
  const doReload = useCallback(() => reloadRef.current?.(), [])
  // Top bar month picker (laptop) / phone header (sub-tabs, month pill, filter icon): handed to App.jsx.
  const filterCount = hdr?.count || 0, strip = hdr?.strip || null
  useEffect(() => { onCtrl?.({ months, value, onApply, sub: tab, onSub: go, openMonths, openFilters: tab === 'inhouse' ? null : openFilters, filterCount, strip, menu: [], menuNote: PREVIEW_INFO, calculatedAt: calcAt, narrow: bp.width < 375, sources: sourcesKey.split(','), reload: doReload }) }, [onCtrl, months, value, onApply, tab, go, openMonths, openFilters, filterCount, strip, calcAt, bp.width, sourcesKey, doReload])
  useEffect(() => () => onCtrl?.(null), [onCtrl])
  const view = { range, onEnd: setDataEnd, tab, onSub: go, counts, onInfo, v2 }
  if (tab === 'inhouse' && !phone && v2) return <PcInhouseV2 tab={tab} onSub={go} />
  if (tab === 'inhouse' && !phone) return <DeskMessage tab={tab} onSub={go} counts={counts} text={<><b style={{ color: TK.ink }}>In-house: not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.</>} />
  if (phone) return (<>
    <PhoneView key={tab} source={tab} range={range} onEnd={setDataEnd} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} onHeader={setHdr} onSub={go} tabletBar={tabletBar} layout={layout} />
    <MonthRangePicker variant="sheet" open={monthsOpen} onClose={() => setMonthsOpen(false)} months={months} value={value} onApply={onApply} title="Purchase months" />
  </>)
  if (tab === 'import') return <ImportView key="import" {...view} />
  if (tab === 'packaging') return <PackagingView key="packaging" {...view} />
  return <CostView key={tab} source={tab} {...view} />
}

// ── Overall and Domestic ──────────────────────────────────────────────────────
function CostView({ source, range, onEnd, tab, onSub, counts, onInfo, v2 = false }) {
  const isAll = source === 'overall'
  const p = usePcPage(source, range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [money, setMoney] = useState('source')
  const exportRef = useRef(null) // the SKU table's current view → Excel (second bar's Download Excel)
  // Tiles, Needs attention, gap cards: one computation shared with the phone view (pcSummary.js).
  const act = { tableTo: chip => { p.setMonth(d.endMonth); p.setChip(chip); p.scrollTo('pc-skus') }, openSku: row => p.setDrawer({ type: 'sku', row }), scrollTo: p.scrollTo, openGap: p.openGap }
  const sm = useCostSummary(p, source, act)
  const nEnd = useMemo(() => (d ? new Set(d.rows.filter(r => r.m === d.endMonth).map(r => r.k)).size : null), [d])
  useEffect(() => { if (d) onInfo?.(source, nEnd, d.loadedAt, p.reload) }, [d, nEnd, source, onInfo, p.reload])

  if (loading && !d) return v2 ? <PcSkeletonV2 tab={tab} onSub={onSub} /> : <DeskSkeleton tab={tab} onSub={onSub} counts={counts} />
  if (error && !d) return v2 ? <PcMessageV2 tab={tab} onSub={onSub} error title="Couldn’t load Product Cost Analysis" text={error} onRetry={p.reload} /> : <DeskMessage tab={tab} onSub={onSub} counts={counts} text={`Couldn't load Product Cost Analysis: ${error}`} error />
  if (!d) return null

  const { fRows, series, cards, atStake, endM, rangeL, tiles, att, mvList } = sm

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
      ['Domestic', x.domestic || 0, sc(0, TK.green)],
      ...(isAll ? [['Import (landed)', x.import || 0, sc(1, TK.green3)]] : []),
      ...(fRows ? [] : [['Not in COGS', (sp.unmappedDomestic || 0) + (isAll ? sp.unmappedImport || 0 : 0) + (sp.excludedDomestic || 0), TK.beige]]),
    ] }
  })
  const compParts = [['product', 'Product', sc(0, TK.green)], ...(isAll ? [['duties', 'Import duty', sc(1, TK.green2)], ['freight', 'Freight + CHA', sc(2, TK.green3)]] : []), ['packaging', 'Packaging', sc(3, TK.green4)], ['dexp', 'Direct expense', sc(4, TK.gold)]]
  const compRows = series.filter(x => x.comp).map(x => ({ key: x.m, label: label(x.m), totalText: '', parts: compParts.map(c => [c[1], x.comp[c[0]] || 0, c[2]]) }))

  const exportItems = [
    { label: 'SKU table (Excel)', onClick: () => exportRef.current?.() },
    { label: 'All months (Excel)', onClick: () => p.exportAll(sheetRow, `product_cost_${source}_${d.startMonth}_${d.endMonth}`), disabled: p.exporting },
    ...(d.gapsHidden ? [] : [{ label: 'Data health lists (Excel)', onClick: () => p.fetchGaps().then(g => g && downloadGaps(d.gapCards || [], g)).catch(() => {}) }]),
  ]
  const Frame = v2 ? PcFrameV2 : DeskFrame
  const frameProps = v2 ? { tab, onSub, p, exportItems } : { tab, onSub, counts, p, onExport: () => exportRef.current?.() }
  const legend = [['Domestic', sc(0, TK.green)], ...(isAll ? [['Import (landed)', sc(1, TK.green3)]] : []), ...(fRows ? [] : [['Not in COGS (unmapped, buy-backs)', TK.beige]])]
  return (
    <Frame {...frameProps} extraDrawer={p.rv.can ? <ReviewDrawer rv={p.rv} p={p} source={source} /> : null}>
      {v2 ? <CostHeadline sm={sm} p={p} source={source} spendRows={spendRows} legend={legend} /> : <KpiTiles tiles={tiles} />}
      <ReviewBar rv={p.rv} />
      <DRow cols="minmax(0, 2fr) minmax(0, 1fr)" className="pc-row2">
        <DCard title="Where the money goes"
          note={`${money === 'source' ? `Purchase spend by month, ₹ Cr · ${isAll ? 'domestic at purchase rate, import landed with charges linked to each SKU (as the SKU table)' : 'domestic at purchase rate (as the SKU table)'}` : 'Share of COGS by part, sales-weighted'}${fRows ? ` · filtered, SKU-mapped purchases only${p.everyRows ? '' : ' · loading every month…'}` : ''}${loading ? ' · refreshing…' : ''}`}
          action={<Seg value={money} onChange={setMoney} options={[['source', 'Spend by source'], ['comp', 'Cost build-up']]} />}>
          {money === 'source' ? <>
            <DLegend items={legend} />
            <StackBars rows={spendRows} />
          </> : <>
            <DLegend items={compParts.filter(c => compRows.some(r => r.parts.some(x => x[0] === c[1] && x[1] > 0))).map(c => [c[1], c[2]])} />
            <StackBars rows={compRows} pct />
          </>}
        </DCard>
        <PcActions facts={sm.facts} att={att} fallback={() => <AttentionCard items={att} note={`${endM} · click to filter the SKU table`} />} />
      </DRow>
      <SkuTable id="pc-skus" source={source} rows={monthRows} skus={skus} srcRange={d.srcRange} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: r })} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        exportRef={exportRef} exportName={`product_cost_${source}`} exporting={p.exporting} onExportAll={() => p.exportAll(sheetRow, `product_cost_${source}_${d.startMonth}_${d.endMonth}`)} hideMonth={v2} />
      <DRow>
        <MovementList rows={monthRows} skus={skus} month={month} partial={cov(month).partial} onRow={r => p.setDrawer({ type: 'sku', row: r })} />
        <VendorSavings id="pc-vendors" list={mvList} skus={skus} vendors={d.vendors} single={d.singleVendorTotal} singleTop={d.singleVendor} rangeLabel={rangeL} />
      </DRow>
      {!d.gapsHidden && <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} />}
      {v2 && <PcStatusV2 d={d} />}
    </Frame>
  )
}
