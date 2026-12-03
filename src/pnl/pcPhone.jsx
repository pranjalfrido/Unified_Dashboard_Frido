import { useEffect, useMemo, useState } from 'react'
import MasterTrendCard from '../responsive/MasterTrendCard.jsx'
import CompactRankRow from '../responsive/CompactRankRow.jsx'
import MobileRankedList from '../responsive/MobileRankedList.jsx'
import FullScreenList from '../responsive/FullScreenList.jsx'
import FilterSheet from '../responsive/FilterSheet.jsx'
import Skeleton from '../responsive/Skeleton.jsx'
import { groupSumTrend } from '../responsive/trend.js'
import { kpis, movement, margin, monthLabel, whereOf, asList } from './productCostViews.js'
import { unit, total, pctTxt, signedPct, fmtDate } from './productCostFmt.js'
import { usePcPage } from './usePcPage.js'
import { SkuDetail } from './ProductCostDetail.jsx'
import { QUICK, TK, NUM, aspOf, dPct } from './pcDefs.jsx'

// Product Cost Analysis on phones and tablets (< 1024 px), per docs/responsive/MOBILE_DESIGN_SYSTEM.md: the green
// header (App.jsx) carries the 4 source tabs, the month pill and the filter icon; here: MasterTrendCard for the KPIs,
// Needs attention as CompactRankRows, the SKU table as MobileRankedList → bottom sheet, Gaps as cards → FullScreenList.
// Same colour and type tokens as the laptop build (pcDefs TK; MOBILE_DESIGN_SYSTEM.md §1): white cards, radius 16, a
// hairline green border, no heavy shadow; titles and big numbers in Plus Jakarta Sans; tabular figures.
const card = { background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: 12 }
const H2 = { fontFamily: TK.display, fontSize: 16, fontWeight: 700, color: TK.ink, margin: '0 0 6px' }

// Gap list → full-screen list rows: name, a grey line, the ₹ (or count) that ranks it.
const GAP_VAL = {
  unmappedDomestic: x => x.value, unmappedPackaging: x => x.value, unmappedImport: x => x.value, soldNoCost: x => x.revenue60, noBom: x => x.revenue60,
  pkgNotInMaster: x => x.spend, rateOutliers: x => x.rate * x.qty, stockistExcluded: x => x.value, unallocated: x => x.value, flagged: x => x.value,
  partial: x => x.value - x.linked, zeroDuty: x => x.goods, pending: x => x.goods, pkgNoCost: () => 0, multiSku: () => 0,
}
const gapName = x => x.sku || x.pkgSku || x.name || x.voucher || '—'
const gapSub = x => [x.vendor, x.ledger, x.date && fmtDate(x.date), [x.sub, x.cat].filter(Boolean).join(' · '), x.reason].filter(Boolean).join(' · ')

// Loading: the real phone layout as grey placeholders (shared Skeleton), no placeholder numbers.
function PhoneSkeleton() {
  return (
    <div className="page-scroll pc-scroll" style={{ padding: 0, background: TK.bg }}>
      <div role="status" aria-label="Loading product costs" style={{ padding: '12px 12px 80px', display: 'grid', gap: 12 }}>
        <Skeleton width="70%" height={12} label="" />
        <div style={{ ...card, display: 'grid', gap: 10 }}>
          <Skeleton width="45%" height={11} label="" /><Skeleton width="55%" height={26} label="" /><Skeleton width="100%" height={150} radius={10} label="" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width="100%" height={56} radius={12} label="" />)}</div>
        </div>
        <div style={{ ...card, display: 'grid', gap: 12 }}>
          <Skeleton width="40%" height={16} label="" />
          {Array.from({ length: 4 }, (_, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><Skeleton width="62%" height={12} label="" /><Skeleton width={56} height={12} label="" /></div>)}
        </div>
      </div>
    </div>
  )
}

export default function PhoneView({ source, range, onEnd, filtersOpen, setFiltersOpen, onFilterCount }) {
  const isImp = source === 'import', isAll = source === 'overall'
  const p = usePcPage(source, range, onEnd)
  const { d, loading, error, monthRows, skus, cov, month } = p
  const [gapOpen, setGapOpen] = useState(null)
  const nFilters = ['category', 'sub', 'vendor'].filter(k => asList(p.f[k]).length).length + ((p.f.search || '').trim() ? 1 : 0) + (p.chip !== 'all' ? 1 : 0)
  useEffect(() => { onFilterCount?.(nFilters) }, [nFilters, onFilterCount])
  const k = useMemo(() => (d && !isImp ? kpis(p.rowsAll, skus, isAll ? d.spendByMonth.map(x => ({ ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal })) : d.spendByMonth, d.endMonth, 0) : null), [d, p.rowsAll, skus, isAll, isImp])
  const mv = useMemo(() => movement(monthRows, skus), [monthRows, skus])
  const mg = useMemo(() => margin(monthRows, skus), [monthRows, skus])
  const quick = useMemo(() => (QUICK.find(q => q[0] === p.chip) || QUICK[0])[2], [p.chip])
  const items = useMemo(() => monthRows.filter(r => quick(r, skus[r.k])).map(r => ({ ...r, s: skus[r.k] || {} })), [monthRows, skus, quick])

  if (loading && !d) return <PhoneSkeleton />
  if (error && !d) return <div style={{ padding: 16, color: TK.red, fontSize: 13 }}>Couldn't load Product Cost Analysis: {error}</div>
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const cards = d.gapCards || []
  // KPI metrics with a monthly series (MasterTrendCard plots one point per month).
  let metrics, rows
  if (isImp) {
    const lb = d.landedByMonth
    rows = lb.map(x => ({ date: `${x.m}-01`, goods: x.goods, landed: x.landed, duty: x.duty, fc: x.freight + x.cha, pending: x.pending, flagged: x.flagged }))
    const cur = lb.find(x => x.m === d.endMonth) || {}, prv = lb[lb.findIndex(x => x.m === d.endMonth) - 1]
    const r = (a, b) => (a != null && b ? a / b : null)
    const dl = (a, b) => (endPartial || a == null || !b ? null : (a - b) / b)
    metrics = [
      { key: 'goods', label: `Goods spend · ${monthLabel(d.endMonth)}`, tileLabel: 'Goods', value: total(cur.goods), delta: dl(cur.goods, prv?.goods), deltaNeutral: true, sub: `${cur.shipments || 0} shipments`, point: x => x.goods, fmtPoint: total },
      { key: 'mult', label: 'Landed ÷ goods', tileLabel: 'Landed ÷ goods', value: r(cur.landed, cur.goods) ? `${r(cur.landed, cur.goods).toFixed(3)}×` : '—', delta: dl(r(cur.landed, cur.goods), r(prv?.landed, prv?.goods)), lowerIsBetter: true, point: x => r(x.landed, x.goods), fmtPoint: v => `${v.toFixed(3)}×` },
      { key: 'duty', label: 'Duty % of goods', tileLabel: 'Duty %', value: pctTxt(r(cur.duty, cur.goods)), delta: endPartial || !prv ? null : r(cur.duty, cur.goods) - r(prv.duty, prv.goods), deltaPts: true, lowerIsBetter: true, point: x => r(x.duty, x.goods), fmtPoint: v => pctTxt(v) },
      { key: 'fc', label: 'Freight + CHA % of goods', tileLabel: 'Frt + CHA %', value: pctTxt(r(cur.freight + cur.cha, cur.goods)), delta: endPartial || !prv ? null : r(cur.freight + cur.cha, cur.goods) - r(prv.freight + prv.cha, prv.goods), deltaPts: true, lowerIsBetter: true, point: x => r(x.fc, x.goods), fmtPoint: v => pctTxt(v) },
      { key: 'pending', label: `Shipments pending charges · ${monthLabel(d.endMonth)}`, tileLabel: 'Pending', value: String(cur.pending || 0), deltasHidden: true, point: x => x.pending, fmtPoint: v => String(v) },
      { key: 'flagged', label: `Shipments with flagged links · ${monthLabel(d.endMonth)}`, tileLabel: 'Flagged', value: String(cur.flagged || 0), deltasHidden: true, point: x => x.flagged, fmtPoint: v => String(v) },
    ]
  } else {
    rows = (d.kpiSeries || []).map(x => ({ date: `${x.m}-01`, spend: x.spend, cogsPct: x.cogsPct, skus: x.skus, mapped: x.mapped, avgCogs: x.avgCogs }))
    const atStake = cards.filter(c => ['unmappedDomestic', 'unmappedPackaging', 'unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)
    metrics = [
      { key: 'spend', label: `Purchase spend · ${monthLabel(d.endMonth)}`, tileLabel: 'Spend', value: total(k.spend.value), delta: endPartial ? null : k.spend.delta, deltaNeutral: true, sub: isAll ? 'Domestic + import landed' : 'Domestic', point: x => x.spend, fmtPoint: total },
      { key: 'avgCogs', label: 'COGS / unit vs last month', tileLabel: 'COGS/unit Δ', value: endPartial || k.avgCogs.delta == null ? '—' : signedPct(k.avgCogs.delta), deltasHidden: true, point: x => x.avgCogs, fmtPoint: v => signedPct(v) },
      { key: 'cogsPct', label: 'COGS % of selling price', tileLabel: 'COGS % price', value: pctTxt(k.cogsPct.value), delta: endPartial || k.cogsPct.value == null || k.cogsPct.prev == null ? null : k.cogsPct.value - k.cogsPct.prev, deltaPts: true, lowerIsBetter: true, point: x => x.cogsPct, fmtPoint: v => pctTxt(v) },
      { key: 'skus', label: 'SKUs costed', tileLabel: 'SKUs', value: k.skus.value.toLocaleString('en-IN'), delta: endPartial || !k.skus.prev ? null : (k.skus.value - k.skus.prev) / k.skus.prev, deltaNeutral: true, point: x => x.skus, fmtPoint: v => Math.round(v).toLocaleString('en-IN') },
      { key: 'mapped', label: 'Purchase value mapped', tileLabel: 'Mapped', value: pctTxt(k.mapped.value), delta: endPartial || k.mapped.value == null || k.mapped.prev == null ? null : k.mapped.value - k.mapped.prev, deltaPts: true, point: x => x.mapped, fmtPoint: v => pctTxt(v) },
      { key: 'health', label: 'Data health', tileLabel: 'Data health', value: total(atStake), sub: 'purchase ₹ not in COGS', deltasHidden: true },
    ]
  }
  // DeltaBadge takes a % number (12.3), not a fraction.
  metrics = metrics.map(m => ({ ...m, delta: m.delta == null ? m.delta : m.delta * 100 }))

  // Needs attention (same rules as laptop, shorter text).
  const att = []
  const openGap = c => { p.openGap(c); setGapOpen(c) }
  if (isImp) {
    // Same end month as the tiles; other periods are named.
    const lb = d.landedByMonth, cur = lb.find(x => x.m === d.endMonth) || {}, endM = monthLabel(d.endMonth)
    const c = key => cards.find(x => x.key === key)
    if (cur.pending) att.push({ key: 'pending', name: `${cur.pending} shipments: charges pending · ${endM}`, value: total(d.shipments.filter(x => x.date.slice(0, 7) === d.endMonth && x.status === 'pending').reduce((a, x) => a + x.goods, 0)), onClick: c('pending') ? () => openGap(c('pending')) : undefined })
    if (cur.flagged) att.push({ key: 'flagged', name: `${cur.flagged} shipments with a flagged link · ${endM}`, value: '', onClick: c('flagged') ? () => openGap(c('flagged')) : undefined })
    if (c('unallocated')) att.push({ key: 'un', name: `${c('unallocated').count} charge lines not linked · all months`, value: total(c('unallocated').value), onClick: () => openGap(c('unallocated')) })
    if (c('zeroDuty')) att.push({ key: 'zd', name: `${c('zeroDuty').count} SKUs with no duty · picked months`, value: total(c('zeroDuty').value), onClick: () => openGap(c('zeroDuty')) })
  } else {
    const weak = mg.filter(r => r.weak)
    if (weak.length) att.push({ key: 'over50', name: `${weak.length} SKUs: COGS > 50% of price · ${monthLabel(month)}`, value: total(weak.reduce((a, r) => a + (r.s.rev60 || 0), 0)), onClick: () => p.setChip('over50') })
    if (!cov(month).partial && mv.up[0]) att.push({ key: 'up', name: `Biggest increase: ${mv.up[0].k}`, value: signedPct(mv.up[0].dPct), valueColor: TK.red })
    const saving = d.multiVendor.reduce((a, x) => a + (x.saving || 0), 0)
    if (saving > 0) att.push({ key: 'vend', name: 'Saving at best vendor rates · picked months', value: total(saving) })
    const nb = (d.noBomBySub || [])[0]; if (nb) att.push({ key: 'bom', name: `No packaging BOM: ${nb.sub}`, value: total(nb.revenue60), onClick: () => p.setChip('nobom') })
    if (isAll) { const un = cards.find(x => x.key === 'unallocated'); if (un) att.push({ key: 'un', name: 'Import charges not linked · all months', value: total(un.value), onClick: () => openGap(un) }) }
  }

  const sorts = [
    { key: 'sales', label: 'Sales 60d', value: r => r.s.rev60 || 0, format: r => total(r.s.rev60 || 0) },
    { key: 'cogs', label: 'COGS', value: r => r.cogs, format: r => unit(r.cogs) },
    { key: 'pct', label: 'COGS % price', value: r => { const a = aspOf(r.s); return a ? r.cogs / a : null }, format: r => { const a = aspOf(r.s); return a ? pctTxt(r.cogs / a) : '—' }, bar: 'bad' },
    { key: 'd', label: 'Δ vs prev', value: r => dPct(r), format: r => signedPct(dPct(r)) },
  ]
  const filterRows = [
    { key: 'category', label: 'Category', noun: 'categories', options: p.cats.map(v => ({ value: v })) },
    { key: 'sub', label: 'Sub-category', noun: 'sub-categories', options: p.subs.map(v => ({ value: v })) },
    { key: 'vendor', label: 'Vendor', noun: 'vendors', options: p.vendors.map(v => ({ value: v })) },
  ].map(r => { const sel = asList(p.f[r.key]); return { ...r, multi: true, selected: sel, set: sel.length > 0, summary: !sel.length ? 'All' : sel.length === 1 ? sel[0] : `${sel.length} selected`, onApply: v => p.setFilter(r.key, v || []) } })
  const gapList = gapOpen && d.gaps ? d.gaps[gapOpen.key] || [] : []
  const gv = gapOpen ? GAP_VAL[gapOpen.key] || (() => 0) : () => 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <div className="page-scroll pc-scroll" style={{ padding: 0, background: TK.bg }}>
        <div style={{ padding: '12px 12px calc(80px + var(--safe-bottom))', display: 'grid', gap: 12, background: TK.bg, gridTemplateColumns: 'minmax(0, 1fr)', fontFamily: TK.text, color: TK.ink }}>
          <div style={{ fontSize: 12.5, color: TK.muted }}>{isAll ? 'Domestic + import' : isImp ? 'Import' : 'Domestic'} · {monthLabel(d.startMonth)} – {monthLabel(d.endMonth)}{endPartial ? ' · latest month partial' : ''} · Preview, not used in P&L</div>
          <MasterTrendCard metrics={metrics} rawRows={rows} groupTrend={groupSumTrend} start={`${d.startMonth}-01`} end={`${d.endMonth}-28`} granularity="monthly" layout="phone" />
          <div style={card}>
            <div style={H2}>Needs attention</div>
            {att.length ? att.slice(0, 6).map((a, i) => <CompactRankRow key={a.key} name={a.name} value={a.value} valueColor={a.valueColor} onClick={a.onClick} last={i === Math.min(att.length, 6) - 1} />) : <div style={{ fontSize: 13, color: TK.muted }}>Nothing stands out this month.</div>}
          </div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
            {QUICK.map(([key, l]) => <button key={key} type="button" aria-pressed={p.chip === key} onClick={() => p.setChip(key)}
              style={{ flex: '0 0 auto', minHeight: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, fontFamily: TK.text, border: `1px solid ${p.chip === key ? TK.green : TK.line2}`, background: p.chip === key ? TK.green : TK.card, color: p.chip === key ? '#fff' : TK.ink }}>{l}</button>)}
          </div>
          <MobileRankedList title={`SKU costs · ${monthLabel(month)}`} noun="SKUs" items={items} itemKey={r => r.k} sorts={sorts} defaultSort="sales"
            name={r => r.k} sub={r => whereOf(r.s)} secondary={r => `${isImp ? `landed ${unit(r.landed)}` : isAll && r.src ? r.src : ''}${r.prov ? ' · provisional' : ''}`}
            searchText={r => `${r.k} ${r.s.sub || ''} ${r.s.cat || ''}`} groupOf={r => r.s.sub || '(no sub-category)'} topN={10}
            emptyText={p.monthLoading ? 'Loading…' : 'No SKUs match'}
            renderSheet={r => <SkuDetail source={source} sku={r.k} month={r.m} row={isImp ? { ...r, fc: (r.frt || 0) + (r.cha || 0) } : r} skuInfo={r.s} />} />
          <div id="pc-gaps" style={card}>
            <div style={H2}>Data health</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {cards.map(c => <button key={c.key} type="button" onClick={() => openGap(c)} style={{ textAlign: 'left', border: `1px solid ${TK.line}`, borderRadius: 12, background: TK.card, padding: 10, fontFamily: TK.text, minHeight: 84, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: TK.ink, lineHeight: 1.3 }}>{c.title}</span>
                <span style={{ fontFamily: TK.display, fontSize: 18, fontWeight: 700, color: TK.ink, ...NUM }}>{c.value ? total(c.value) : c.count.toLocaleString('en-IN')}</span>
                <span style={{ fontSize: 11.5, color: TK.muted, ...NUM }}>{c.count.toLocaleString('en-IN')} · Fix in <b style={{ color: TK.green, fontWeight: 600 }}>{c.fix}</b></span>
              </button>)}
            </div>
          </div>
        </div>
      </div>
      <FilterSheet open={!!filtersOpen} onClose={() => setFiltersOpen?.(false)} title="Product cost filters" rows={filterRows} resetLabel="Reset all" doneLabel="Show results"
        onReset={() => { p.clearFilters(); p.setChip('all') }} />
      <FullScreenList open={!!gapOpen} onClose={() => setGapOpen(null)} title={gapOpen?.title || ''} noun="items" items={gapList}
        sorts={[{ key: 'v', label: gapOpen?.kind === 'revenue' ? 'Revenue 60d' : '₹', value: gv, format: x => total(gv(x)) }]} initialSort="v"
        name={gapName} sub={gapSub} searchText={x => `${gapName(x)} ${gapSub(x)}`}
        footer={() => (!d.gaps ? <div style={{ padding: 12, fontSize: 13, color: TK.muted }}>Loading the list…</div> : null)} />
    </div>
  )
}
