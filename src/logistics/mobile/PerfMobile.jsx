import { publishNavStat } from '../../responsive/navStats.js'
import ActionList from '../../actions/ActionCard.jsx'
import { ACTION_LOGISTICS } from '../../config/metricTargets.js'
import { useCallback, useMemo, useState } from 'react'
import { C, fmtBig, COURIER_LOGOS } from '../../utils.js'
import { rsTotal } from '../../responsive/phoneMoney.js'
import { SERIES, BAR_ONE } from '../../shell/seriesPalette.js'
import { useBreakpoint } from '../../responsive/useBreakpoint.js'
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import SegmentedToolbar from '../../responsive/SegmentedToolbar.jsx'
import StackedBucketRow from '../../responsive/StackedBucketRow.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import ActionMenu from '../../responsive/ActionMenu.jsx'
import { expandable } from '../courierGroup.js'
import { Card, ShowAllButton, KV } from '../../responsive/CardKit.jsx'
import {
  kpiDelta, rateDelta, rtoPctDelta, failedPickupDelta, isReverseDir, visibleCols, SCORE_VIEWS, scoreCols, fmtCol, scoreRows, drillRows, monthTone,
  TAT_VIEWS, tatTable, weightRows, fmtSlabValue, GEO_VIEWS, geoRows, rtoAgeingRows, rtoReasonRows, ndrTable, ndrPct,
} from './perfMobileData.js'

// Logistics → Performance below 1024px (LOGISTICS_MOBILE_REDESIGN_PROMPT.md §2, mockup
// logistics_mobile_mockup.html). Display only: every number comes from LogisticsPage's own data and
// the desktop formulas in perfMobileData.js. Page state that also drives desktop (scorecard views,
// tier / payment, RTO ageing basis, NDR payment) is passed in, so both widths stay in step.
const M = C.m
const n = v => (v || 0).toLocaleString('en-IN')
const pct2 = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : '—')
const d1 = v => (v != null ? (+v).toFixed(1) + 'd' : '—')

// ── 2a Master card ─────────────────────────────────────────────────────────
function PerfMaster({ data, prevData, start, end, layout, rev, svc }) {
  const k = data?.kpis || {}, pk = prevData?.kpis || {}
  // Phone launcher's live number for Logistics (navStats): the RTO % tile's own value (not in the Reverse view, which has no RTO)
  if (k.total_shipments && !rev) publishNavStat('logistics', { value: pct2(k.rto, k.total_shipments), label: 'RTO' })
  // Daily / weekly / monthly rows are the page's own byDay / byWeek / byMonth (TATs are weighted
  // averages, so they are not re-summed here); the previous period is matched by position.
  const groupTrend = useCallback((d, gran) => {
    const pick = x => (gran === 'daily' ? x?.byDay : gran === 'weekly' ? x?.byWeek : x?.byMonth) || []
    const prev = pick(prevData)
    return pick(d).map((r, i) => ({ ...r, date: r.dt, _prev: prev[i] || null }))
  }, [prevData])
  const rtoShare = r => (r?.total ? (r.rto / r.total) * 100 : null)
  const failShare = r => (r?.total ? ((r.cancelled || 0) / r.total) * 100 : null)
  const tat = key => ({ point: r => r[key] ?? null, prevPoint: r => r._prev?.[key] ?? null, fmtPoint: v => `${(+v).toFixed(1)}d` })
  const tot = k.total_shipments
  // Same tiles, order, sub-lines and definitions as the desktop Delivery row (PerfHeadV2): RTO % (Failed pickup % in Reverse),
  // FASR %, RASR %, Multi-attempt, Total attempted. FASR / RASR changes are the change of the RATE, not of the count.
  const first = rev
    ? { key: 'rto', label: 'Failed pickup %', value: pct2(k.cancelled, tot), delta: failedPickupDelta(k, pk), lowerIsBetter: true, sub: `${n(k.cancelled)} of ${n(tot)} pickups`,
        def: 'Reverse pickups that were cancelled (the customer return never got collected) ÷ all reverse shipments created in the period. Reverse shipments are not returned to origin, so this is the Reverse equivalent of RTO %. A rise is bad (red).',
        point: failShare, prevPoint: r => failShare(r._prev), fmtPoint: v => `${(+v).toFixed(1)}%` }
    : { key: 'rto', label: 'RTO %', value: pct2(k.rto, tot), delta: rtoPctDelta(k, pk), lowerIsBetter: true, sub: `${n(k.rto)} of ${n(tot)} shipments`,
        def: 'Shipments returned to origin (RTO) ÷ all shipments created in the period. A rise is bad (red).', point: rtoShare, prevPoint: r => rtoShare(r._prev), fmtPoint: v => `${(+v).toFixed(1)}%` }
  const metrics = [
    { key: 'ship', label: 'Total shipments', tileLabel: 'Shipments', value: n(tot), delta: kpiDelta(tot, pk.total_shipments),
      sub: `GMV ${rsTotal(k.total_value)} · ${pct2(k.delivered, tot)} delivered · ${rev ? `${pct2(k.cancelled, tot)} failed pickup` : `${pct2(k.rto, tot)} RTO`}`,
      def: `Every ${rev ? 'reverse ' : ''}shipment created in the selected period, after the page filters. Total attempted: ${n(k.total_ofd_attempts)} (${pct2(k.total_ofd_attempts, tot)} of shipments).`,
      point: r => r.total, prevPoint: r => r._prev?.total ?? null, fmtPoint: n },
    first,
    { key: 'fasr', label: 'FASR % (of attempted)', tileLabel: 'FASR', value: pct2(k.delivered_1attempt, k.total_ofd_attempts), delta: rateDelta(k.delivered_1attempt, k.total_ofd_attempts, pk.delivered_1attempt, pk.total_ofd_attempts),
      sub: `${pct2(k.delivered_1attempt, tot)} of total`, def: rev ? 'First-attempt success rate: reverse pickups completed on the first attempt ÷ reverse pickups attempted. ▲/▼ is the change of this rate.' : 'First-attempt success rate: delivered on the first attempt ÷ shipments attempted. ▲/▼ is the change of this rate.' },
    { key: 'rasr', label: 'RASR % (of attempted)', tileLabel: 'RASR', value: pct2(k.delivered_multi, k.total_ofd_attempts), delta: rateDelta(k.delivered_multi, k.total_ofd_attempts, pk.delivered_multi, pk.total_ofd_attempts),
      sub: `${pct2(k.delivered_multi, tot)} of total`, def: rev ? 'Re-attempt success rate: reverse pickups completed after more than one attempt ÷ reverse pickups attempted. ▲/▼ is the change of this rate.' : 'Re-attempt success rate: delivered after more than one attempt ÷ shipments attempted. ▲/▼ is the change of this rate.' },
    { key: 'multi', label: 'Multi-attempt deliveries', tileLabel: 'Multi-att del', value: fmtBig(k.delivered_multi), delta: kpiDelta(k.delivered_multi, pk.delivered_multi),
      sub: `${pct2(k.delivered_multi, tot)} of total`, def: rev ? 'Reverse pickups completed on the second attempt or later.' : 'Delivered on the second attempt or later.' },
    { key: 'att', label: 'Total attempted', value: fmtBig(k.total_ofd_attempts), delta: kpiDelta(k.total_ofd_attempts, pk.total_ofd_attempts),
      sub: `${pct2(k.total_ofd_attempts, tot)} of total`, def: rev ? 'Reverse pickups the courier attempted at least once.' : 'Shipments that went out for delivery at least once.' },
    ...(svc === 'SDD/NDD' && !rev ? [
      { key: 'sameday', label: 'Delivered same day %', tileLabel: 'Same day', value: pct2(k.delivered_same_day, k.delivered), delta: rateDelta(k.delivered_same_day, k.delivered, pk.delivered_same_day, pk.delivered),
        sub: `${n(k.delivered_same_day)} of ${n(k.delivered)} delivered`, def: 'SDD/NDD shipments delivered on the order date ÷ delivered shipments. Same order and delivery date fields as Avg fulfilment. ▲/▼ is the change of this rate.' },
      { key: 'nextday', label: 'Delivered next day %', tileLabel: 'Next day', value: pct2(k.delivered_next_day, k.delivered), delta: rateDelta(k.delivered_next_day, k.delivered, pk.delivered_next_day, pk.delivered),
        sub: `${n(k.delivered_next_day)} of ${n(k.delivered)} delivered`, def: 'SDD/NDD shipments delivered the calendar day after the order date (not same day, not later) ÷ delivered shipments. ▲/▼ is the change of this rate.' },
    ] : []),
    { key: 'proc', label: 'Avg processing', tileLabel: 'Order→AWB', value: d1(k.avg_processing), delta: kpiDelta(k.avg_processing, pk.avg_processing), lowerIsBetter: true, sub: 'Order → AWB', def: 'Average days from order date to AWB (shipment) creation.', ...tat('avg_processing_days') },
    { key: 'pick', label: 'Avg pickup TAT', tileLabel: 'AWB→Pickup', value: d1(k.avg_pickup), delta: kpiDelta(k.avg_pickup, pk.avg_pickup), lowerIsBetter: true, sub: 'AWB → pickup', def: 'Average days from AWB (shipment) creation to pickup.', ...tat('avg_pickup_days') },
    { key: 'transit', label: 'Avg in-transit', tileLabel: 'Pickup→Del', value: d1(k.avg_intransit), delta: kpiDelta(k.avg_intransit, pk.avg_intransit), lowerIsBetter: true, sub: 'Pickup → delivery', def: 'Average days from pickup to delivery.', ...tat('avg_intransit_days') },
    { key: 'fulfil', label: 'Avg fulfilment', tileLabel: 'Order→Del', value: d1(k.avg_fulfilment), delta: kpiDelta(k.avg_fulfilment, pk.avg_fulfilment), lowerIsBetter: true, sub: 'Order → delivery', def: 'Average days from order date to delivery.', ...tat('avg_fulfilment_days') },
  ]
  return <MasterTrendCard metrics={metrics} rawRows={data} groupTrend={groupTrend} start={start} end={end} layout={layout} />
}

// ── 2b Courier scorecard ───────────────────────────────────────────────────
const TIERS = [{ id: 'Tier 1', label: 'Tier I' }, { id: 'Tier 2', label: 'Tier II' }, { id: 'Tier 3', label: 'Tier III' }]
const DEFAULT_SORT = { courier: { col: 'total', dir: 'desc' }, zone: { col: '_name', dir: 'asc' }, facility: { col: 'total', dir: 'desc' }, month: { col: '_name', dir: 'asc' } }
const toneColor = t => (t === 'bad' ? M.down : t === 'watch' ? M.amber : t === 'good' ? M.up : undefined)

function Scorecard({ data, breakdownSrc, lFilters, sc, rev }) {
  const { cSelected, setCSelected, setCPrimary, cView, cDrill, cTier, setCTier, cPayment, setCPayment } = sc
  const [sheet, setSheet] = useState(null) // 'view' | 'filter' | 'sort' | { row }
  const [sorts, setSorts] = useState(DEFAULT_SORT)
  const [open, setOpen] = useState({})
  const [draft, setDraft] = useState({ tier: null, pay: null })
  const sort = sorts[cView] || DEFAULT_SORT.courier
  const grouped = cView === 'courier'   // brand rows -> tap to open the accounts; with a View-by drill the brand opens into its zones / facilities / months (all its courier groups added up)
  const isExp = r => cDrill || expandable(r._accounts || [], r._name)
  const svc = lFilters.sddNdd || 'all'
  const { rows, avgRtoPct } = useMemo(() => scoreRows(cView, data, breakdownSrc, grouped ? { svc } : null), [cView, data, breakdownSrc, grouped, svc])
  const sddCols = grouped && svc === 'SDD/NDD' && !rev
  const cols = useMemo(() => visibleCols(scoreCols(cView, sddCols), rows), [cView, rows, sddCols])
  const sorted = useMemo(() => {
    const c = sort.col
    return [...rows].sort((a, b) => {
      const av = a[c], bv = b[c]
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'string') return sort.dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      return sort.dir === 'asc' ? av - bv : bv - av
    })
  }, [rows, sort])
  const sortCol = cols.find(c => c.key === sort.col) || cols.find(c => c.key === 'total')
  const maxVal = Math.max(...sorted.map(r => +r[sortCol.key] || 0), 0) || 1
  const hasActiveFilter = lFilters.couriers?.length > 0 || lFilters.category?.length > 0 || lFilters.subCategory?.length > 0
  const sidebarHasPayment = lFilters.paymentMode?.length > 0
  const viewLabel = id => SCORE_VIEWS.find(v => v.id === id)?.label
  const showing = [cTier && TIERS.find(t => t.id === cTier)?.label, cPayment].filter(Boolean).join(' · ')
  const rtoTone = (r, isDrill) => (cView === 'courier' ? (r._rtoPct > avgRtoPct ? 'bad' : null) : cView === 'month' && !isDrill ? monthTone('_rtoPct', r._rtoPct) : null)

  // Same selection rule as the desktop view toggles: max 2 in order; the first stays primary.
  const toggleView = vl => {
    const isDisabled = hasActiveFilter && vl !== 'courier'
    const active = cSelected.has(vl)
    if (isDisabled || (active && cSelected.size === 1)) return
    setCSelected(prev => {
      const next = new Set(prev)
      if (next.has(vl)) { next.delete(vl); setCPrimary(p => (p === vl ? (['courier', 'zone', 'facility', 'month'].find(x => next.has(x)) || vl) : p)) }
      else { if (next.size >= 2) next.forEach(x => { if (x !== cView) next.delete(x) }); next.add(vl) }
      return next
    })
    setOpen({})
  }
  const rowSub = (r, isDrill) => {
    if (rev) return <>{n(r.total)} · del {r._delPct.toFixed(2)}% · failed pickup {r._cancPct.toFixed(2)}%</>
    const tone = rtoTone(r, isDrill)
    return <>{n(r.total)} · del {r._delPct.toFixed(2)}% · RTO <span style={{ color: toneColor(tone) }}>{r._rtoPct.toFixed(2)}%</span></>
  }
  const leaf = (r, isDrill, onClick) => (
    <button type="button" onClick={onClick} className="score-row"
      style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: isDrill ? '8px 0 8px 18px' : '10px 0', borderTop: `1px solid ${M.line}`, fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
      <span style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, alignItems: 'baseline' }}>
        <span style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 7 }}>
          {!isDrill && isExp(r) && <span aria-hidden="true" style={{ fontSize: 10, color: M.muted, transform: open[r._key] ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>▶</span>}
          {!isDrill && cView === 'courier' && COURIER_LOGOS[r.courier_group] && <img src={COURIER_LOGOS[r.courier_group]} alt="" style={{ width: 18, height: 18, objectFit: 'contain', borderRadius: 4, flexShrink: 0 }} />}
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: isDrill ? 13 : M.type.listValue, fontWeight: isDrill ? 500 : 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r._name}</span>
            <span style={{ display: 'block', fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums' }}>{rowSub(r, isDrill)}</span>
          </span>
        </span>
        <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
          <b style={{ display: 'block', fontSize: M.type.listValue, color: cView === 'month' && !isDrill ? toneColor(monthTone(sortCol.key, r[sortCol.key])) : undefined }}>{fmtCol(sortCol, r[sortCol.key])}</b>
          <span style={{ fontSize: 12, color: M.muted }}>{sortCol.label}</span>
        </span>
      </span>
      {!isDrill && <span aria-hidden="true" style={{ display: 'block', height: 3, marginTop: 6, borderRadius: 2, background: M.line }}><i style={{ display: 'block', height: '100%', width: `${Math.max(1, ((+r[sortCol.key] || 0) / maxVal) * 100)}%`, background: BAR_ONE, borderRadius: 2 }} /></span>}
    </button>
  )
  const detail = sheet && typeof sheet === 'object' ? sheet.row : null
  return (
    <Card title="Courier scorecard" id="log-scorecard">
      <SegmentedToolbar segments={[
        { id: 'view', icon: 'layers', label: 'View by', value: `${viewLabel(cView)}${cDrill ? ` › ${viewLabel(cDrill)}` : ''}`, active: cView !== 'courier' || !!cDrill, onClick: () => setSheet('view') },
        { id: 'filter', icon: 'funnel', label: 'Filter', value: 'All', badge: (cTier ? 1 : 0) + (cPayment ? 1 : 0) || null, active: !!(cTier || cPayment), onClick: () => { setDraft({ tier: cTier, pay: cPayment }); setSheet('filter') } },
        { id: 'sort', icon: 'sort', label: 'Sort by', value: sort.col === '_name' ? 'Name' : sortCol.label, active: JSON.stringify(sort) !== JSON.stringify(DEFAULT_SORT[cView]), onClick: () => setSheet('sort') },
      ]} />
      {showing && <div style={{ fontSize: 12, color: M.muted, marginTop: 6 }}>Showing {showing}</div>}
      <div style={{ marginTop: 6 }}>
        {!sorted.length && <div style={{ padding: '12px 0', fontSize: 13, color: M.muted }}>No data for this view.</div>}
        {grouped && sorted.some(isExp) && (() => {
          const multi = sorted.filter(isExp), all = multi.every(r => open[r._key])
          return <button type="button" onClick={() => setOpen(all ? {} : Object.fromEntries(multi.map(r => [r._key, true])))} style={{ display: 'block', marginLeft: 'auto', border: 'none', background: 'none', color: M.green, fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', padding: '4px 0 8px' }}>{all ? 'Collapse all' : 'Expand all'}</button>
        })()}
        {sorted.map(r => (
          <div key={r._key}>
            {leaf(r, false, () => (isExp(r) ? setOpen(o => ({ ...o, [r._key]: !o[r._key] })) : setSheet({ row: r })))}
            {grouped && !cDrill && expandable(r._accounts || [], r._name) && open[r._key] && (
              <>
                {[...r._accounts].sort((a, b) => (+b[sortCol.key] || 0) - (+a[sortCol.key] || 0)).map(z => <div key={z._key}>{leaf(z, true, () => setSheet({ row: z, drill: true }))}</div>)}
                <button type="button" onClick={() => setSheet({ row: r })} style={{ display: 'block', margin: '4px 0 8px 18px', border: 'none', background: 'none', color: M.green, fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', padding: '6px 0' }}>All columns for {r._name} →</button>
              </>
            )}
            {cDrill && open[r._key] && (
              <>
                {drillRows(cView, cDrill, r, breakdownSrc).map(z => <div key={z._name}>{leaf(z, true, () => setSheet({ row: z, drill: true }))}</div>)}
                <button type="button" onClick={() => setSheet({ row: r })} style={{ display: 'block', margin: '4px 0 8px 18px', border: 'none', background: 'none', color: M.green, fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', padding: '6px 0' }}>All columns for {r._name} →</button>
              </>
            )}
          </div>
        ))}
      </div>

      <BottomSheet open={sheet === 'view'} onClose={() => setSheet(null)} title="View by" subtitle="Pick up to 2, in order: the 2nd nests under the 1st">
        {SCORE_VIEWS.map(v => {
          const on = cSelected.has(v.id), order = v.id === cView ? 1 : v.id === cDrill ? 2 : null
          const disabled = hasActiveFilter && v.id !== 'courier'
          return (
            <button key={v.id} type="button" disabled={disabled} onClick={() => toggleView(v.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, border: 'none', borderTop: `1px solid ${M.line}`, background: 'transparent', fontFamily: 'var(--font)', fontSize: 14, color: disabled ? '#b9bfbb' : M.ink, cursor: disabled ? 'not-allowed' : 'pointer', textAlign: 'left' }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, background: on ? M.green : 'transparent', color: '#fff', border: on ? 'none' : `1.5px solid ${M.g4}` }}>{order || ''}</span>
              <span style={{ fontWeight: on ? 700 : 500 }}>{v.label}</span>
              {disabled && <span style={{ marginLeft: 'auto', fontSize: 12, color: M.muted }}>clear courier / category filters</span>}
            </button>
          )
        })}
      </BottomSheet>

      <BottomSheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Show">
        {[{ title: 'City tier', key: 'tier', opts: TIERS }, ...(sidebarHasPayment ? [] : [{ title: 'Payment mode', key: 'pay', opts: [{ id: 'COD', label: 'COD' }, { id: 'Prepaid', label: 'Prepaid' }] }])].map(g => (
          <div key={g.key} style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', color: M.muted, margin: '4px 0 6px' }}>{g.title}</div>
            {g.opts.map(o => (
              <label key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, borderTop: `1px solid ${M.line}`, fontSize: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={draft[g.key] === o.id} onChange={() => setDraft(d => ({ ...d, [g.key]: d[g.key] === o.id ? null : o.id }))} style={{ width: 18, height: 18, accentColor: M.green }} />
                {o.label}
              </label>
            ))}
          </div>
        ))}
        <div style={{ fontSize: 12, color: M.muted, margin: '2px 0 10px' }}>One choice per group, as on desktop.</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={() => setDraft({ tier: null, pay: null })} style={{ flex: 1, minHeight: 46, borderRadius: 12, border: `1px solid ${M.line}`, background: '#fff', color: M.ink, fontSize: 14, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>Clear</button>
          <button type="button" onClick={() => { setCTier(draft.tier); if (!sidebarHasPayment) setCPayment(draft.pay); setSheet(null) }}
            style={{ flex: 2, minHeight: 46, borderRadius: 12, border: 'none', background: M.green, color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'var(--font)', cursor: 'pointer' }}>Apply{(draft.tier ? 1 : 0) + (draft.pay ? 1 : 0) ? ` (${(draft.tier ? 1 : 0) + (draft.pay ? 1 : 0)})` : ''}</button>
        </div>
      </BottomSheet>

      <BottomSheet open={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        {[{ key: '_name', label: cView === 'month' ? 'Month' : viewLabel(cView) }, ...cols].map(c => {
          const on = sort.col === c.key
          return (
            <button key={c.key} type="button" onClick={() => { setSorts(s => ({ ...s, [cView]: { col: c.key, dir: on ? (sort.dir === 'desc' ? 'asc' : 'desc') : c.key === '_name' ? 'asc' : 'desc' } })); setSheet(null) }}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 46, border: 'none', borderTop: `1px solid ${M.line}`, background: 'transparent', fontFamily: 'var(--font)', fontSize: 14, color: M.ink, cursor: 'pointer' }}>
              <span style={{ fontWeight: on ? 700 : 500 }}>{c.label}</span>{on && <span style={{ color: M.green, fontWeight: 700 }}>{sort.dir === 'desc' ? '↓ high first' : '↑ low first'}</span>}
            </button>
          )
        })}
      </BottomSheet>

      <BottomSheet open={!!detail} onClose={() => setSheet(null)} title={detail?._name || ''} subtitle={sheet?.drill ? `${viewLabel(cDrill)} under ${viewLabel(cView)} · Vol % of the parent row` : viewLabel(cView)}>
        {detail && <KV items={cols.map(c => ({ label: c.label, value: fmtCol(c, detail[c.key]), color: c.key === '_rtoPct' ? toneColor(rtoTone(detail, !!sheet.drill)) : cView === 'month' && !sheet.drill ? toneColor(monthTone(c.key, detail[c.key])) : undefined }))} />}
      </BottomSheet>
    </Card>
  )
}

// ── 2c Speed (TAT buckets) ─────────────────────────────────────────────────
function SpeedCard({ data }) {
  const [view, setView] = useState('processing')
  const [pick, setPick] = useState(null)
  const [open, setOpen] = useState({})
  const v = TAT_VIEWS.find(x => x.id === view)
  const t = useMemo(() => tatTable(view, data), [view, data])
  const grp = t.rows.some(r => r.kids)
  const row = (r, soft, lvl) => <StackedBucketRow key={`${lvl || ''}${r.name}`} name={r.name} soft={soft} right={r.pcts[0] == null ? '—' : `${r.pcts[0]}%`} rightSub={`within ${v.buckets[0]}`} pcts={r.pcts} labels={v.buckets} flags={r.flags}
    chev={lvl === 'brand' && r.many ? (open[r.name] ? 'open' : 'closed') : undefined} indent={lvl === 'acc'} onClick={lvl === 'brand' && r.many ? () => setOpen(o => ({ ...o, [r.name]: !o[r.name] })) : () => setPick(r)} />
  return (
    <Card title="Speed (TAT buckets)">
      <SegmentToggle full label="Stage" options={TAT_VIEWS.map(x => ({ id: x.id, label: x.label }))} value={view} onChange={x => { setView(x); setOpen({}) }} />
      <div style={{ fontSize: 12, color: M.muted, margin: '8px 0' }}>{v.def}</div>
      {row(t.total, true)}
      {grp && <ExpandAllM brands={t.rows} open={open} setOpen={setOpen} />}
      {grp ? t.rows.map(r => <div key={r.name}>{row(r, false, 'brand')}{r.many && open[r.name] && r.kids.map(k => row(k, false, 'acc'))}</div>) : t.rows.map(r => row(r, false))}
      <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.name || ''} subtitle={`${v.label} · ${v.def}`}>
        {pick && <KV items={v.buckets.map((b, i) => ({ label: b, value: pick.pcts[i] == null ? '—' : `${pick.pcts[i]}%`, color: pick.flags[i] ? M.down : undefined }))} />}
      </BottomSheet>
    </Card>
  )
}

// ── 2d By weight ───────────────────────────────────────────────────────────
function WeightCard({ data }) {
  const [metric, setMetric] = useState('qty')
  const [pick, setPick] = useState(null)
  const rows = useMemo(() => weightRows(data, metric), [data, metric])
  const max = rows[0]?.value || 1
  return (
    <Card title="By weight" right={<SegmentToggle label="Measure" options={[{ id: 'qty', label: 'Qty' }, { id: 'value', label: 'Value' }]} value={metric} onChange={setMetric} />}>
      {rows.map((r, i) => <CompactRankRow key={r.slab} name={r.slab} value={metric === 'qty' ? n(r.value) : fmtSlabValue(r.value)} pct={`${r.pct}%`} barPct={(r.value / max) * 100} last={i === rows.length - 1} onClick={() => setPick(r)} />)}
      <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.slab || ''} subtitle="Delivery performance by weight slab">
        {pick && <KV items={[{ label: 'Shipments', value: n(pick.total) }, { label: 'Value', value: fmtSlabValue(pick.total_value || 0) }, { label: 'In-transit TAT', value: pick.avg_tat != null ? `${pick.avg_tat}d` : '—' }, { label: 'RTO %', value: pick.rto_pct != null ? `${pick.rto_pct}%` : '—' }]} />}
      </BottomSheet>
    </Card>
  )
}

// ── 2e Geography ───────────────────────────────────────────────────────────
function GeoCard({ data }) {
  const [view, setView] = useState('dropCity')
  const [all, setAll] = useState(false)
  const rows = useMemo(() => geoRows(data, view), [data, view])
  const shown = all ? rows : rows.slice(0, 7)
  const max = rows[0]?.total || 1
  return (
    <Card title="Geography">
      <SegmentToggle full label="Geography" options={GEO_VIEWS.map(g => ({ id: g.id, label: g.label }))} value={view} onChange={v => { setView(v); setAll(false) }} />
      <div style={{ marginTop: 6 }}>
        {shown.map((r, i) => <CompactRankRow key={r.name} name={r.name} value={n(r.total)} pct={`${r.pct}%`} barPct={(r.total / max) * 100} last={i === shown.length - 1} />)}
      </div>
      {rows.length > 7 && <ShowAllButton onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</ShowAllButton>}
    </Card>
  )
}

// ── 2f RTO shipment analysis ───────────────────────────────────────────────
const RTO_MODES = [{ id: 'ageing', label: 'RTO ageing' }, { id: 'delivery', label: 'Delivery ageing' }, { id: 'reasons', label: 'Reasons' }]
const BASES = [{ id: 'order', label: 'Order creation' }, { id: 'shipment', label: 'Shipment creation' }, { id: 'pickup', label: 'Pickup date' }]
// Expand all / Collapse all for the brand-grouped lists (same text button the courier scorecard uses)
function ExpandAllM({ brands, open, setOpen }) {
  const multi = brands.filter(b => b.many)
  if (!multi.length) return null
  const all = multi.every(b => open[b.name])
  return <button type="button" onClick={() => setOpen(all ? {} : Object.fromEntries(multi.map(b => [b.name, true])))} style={{ display: 'block', marginLeft: 'auto', border: 'none', background: 'none', color: M.green, fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', padding: '4px 0 4px' }}>{all ? 'Collapse all' : 'Expand all'}</button>
}
const BUCKET_LABELS = ['0–1d', '2–4d', '5–7d', '8–10d', '10+d']
function RtoCard({ data, kpis, base, setBase }) {
  const [mode, setMode] = useState('ageing')
  const [pick, setPick] = useState(null)
  const [allReasons, setAllReasons] = useState(false)
  const [open, setOpen] = useState({})
  const baseLabel = BASES.find(b => b.id === base)?.label.toLowerCase()
  const desc = mode === 'ageing' ? `RTO ageing · ${baseLabel} → RTO mark date` : mode === 'delivery' ? 'RTO delivery ageing · RTO mark date → delivered back' : 'RTO reasons · shipment count & % of total RTO'
  const ageing = useMemo(() => (mode === 'reasons' ? null : rtoAgeingRows(data, mode, base)), [data, mode, base])
  const reasons = useMemo(() => (mode === 'reasons' ? rtoReasonRows(data) : []), [data, mode])
  const share8 = r => (r.total ? `${(((r.counts[3] + r.counts[4]) / r.total) * 100).toFixed(1)}%` : '—')
  const menu = mode === 'ageing' ? BASES.map(b => ({ id: b.id, label: `${b.id === base ? '✓ ' : ''}${b.label}`, group: 'Ageing from', onSelect: () => setBase(b.id) })) : []
  const shownReasons = allReasons ? reasons : reasons.slice(0, 8)
  const maxReason = reasons[0]?.total || 1
  return (
    <Card title="RTO shipment analysis" right={<ActionMenu items={menu} tone="light" title="RTO ageing basis" label="Ageing basis" />}>
      <SegmentToggle full label="RTO view" options={RTO_MODES} value={mode} onChange={setMode} />
      <div style={{ fontSize: 12, color: M.muted, margin: '8px 0 4px' }}><b style={{ color: M.ink, fontWeight: 600 }}>{desc.split(' · ')[0]}</b> · {desc.split(' · ')[1]}</div>
      {ageing && (
        <>
          <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', fontSize: 12, color: M.muted, margin: '2px 0 8px' }}>
            {BUCKET_LABELS.map((l, i) => <span key={l}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, marginRight: 4, background: SERIES[i] }} />{l}</span>)}
          </div>
          <StackedBucketRow soft name="Total" sub={`${n(ageing.total.total)} RTO${mode === 'ageing' ? ` · avg RTO TAT ${d1(kpis.avg_rto_tat)}` : ''}`} right={share8(ageing.total)} rightSub="8d+" pcts={ageing.total.pcts} onClick={() => setPick(ageing.total)} />
          <ExpandAllM brands={ageing.rows} open={open} setOpen={setOpen} />
          {ageing.rows.map(r => (
            <div key={r.name}>
              <StackedBucketRow name={r.name} sub={`${n(r.total)} RTO`} right={share8(r)} rightSub="8d+" pcts={r.pcts} chev={r.many ? (open[r.name] ? 'open' : 'closed') : undefined} onClick={r.many ? () => setOpen(o => ({ ...o, [r.name]: !o[r.name] })) : () => setPick(r)} />
              {r.many && open[r.name] && r.kids.map(k => <StackedBucketRow key={k.name} indent name={k.name} sub={`${n(k.total)} RTO`} right={share8(k)} rightSub="8d+" pcts={k.pcts} onClick={() => setPick(k)} />)}
            </div>
          ))}
        </>
      )}
      {mode === 'reasons' && (
        <>
          {shownReasons.map((r, i) => <CompactRankRow key={r.name} name={r.name} value={`${r.pct}%`} barPct={(r.total / maxReason) * 100} last={i === shownReasons.length - 1} onClick={() => setPick({ reason: r })} />)}
          {reasons.length > 8 && <ShowAllButton onClick={() => setAllReasons(a => !a)}>{allReasons ? 'Show fewer' : `Show all ${reasons.length}`}</ShowAllButton>}
        </>
      )}
      <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.reason ? pick.reason.name : pick?.name || ''} subtitle={pick?.reason ? 'RTO reason' : desc}>
        {pick?.reason && <KV items={[{ label: 'Shipments', value: n(pick.reason.total) }, { label: '% of total RTO', value: `${pick.reason.pct}%` }]} />}
        {pick && !pick.reason && <KV items={[{ label: mode === 'delivery' ? 'Delivered back' : 'Total RTO', value: n(pick.total) }, ...BUCKET_LABELS.map((l, i) => ({ label: l, value: pick.pcts[i] == null ? '—' : `${pick.pcts[i]}%` }))]} />}
      </BottomSheet>
    </Card>
  )
}

// ── 2g NDR ─────────────────────────────────────────────────────────────────
function NdrCard({ data, pay, setPay }) {
  const [pick, setPick] = useState(null)
  const [open, setOpen] = useState({})
  const { rows, total } = useMemo(() => ndrTable(data, pay), [data, pay])
  if (!(data?.ndrByCourier || []).length) return null
  const cell = (label, value, color) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.03em', color: M.muted }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, color: color || M.ink, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  )
  return (
    <Card title="NDR" right={<SegmentToggle label="Payment" options={[{ id: 'All', label: 'All' }, { id: 'COD', label: 'COD' }, { id: 'PREPAID', label: 'Prepaid' }]} value={pay} onChange={setPay} />}>
      <div style={{ background: M.soft, borderRadius: 12, padding: '10px 12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
          {cell('NDR %', ndrPct(total.ndr_count, total.total_shipments))}
          {cell('→ Delivered', ndrPct(total.ndr_del, total.ndr_count), M.up)}
          {cell('→ RTO', ndrPct(total.ndr_rto, total.ndr_count), M.down)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: `1px solid ${M.line}`, marginTop: 8, paddingTop: 7, fontSize: 12, color: M.muted }}>
          <span>All couriers · {n(total.ndr_count)} NDR</span><span>avg {total.avg_att ?? '—'} attempts</span>
        </div>
      </div>
      <div style={{ marginTop: 4 }}>
        <ExpandAllM brands={rows.map(r => ({ name: r.courier, many: r.many }))} open={open} setOpen={setOpen} />
        {rows.flatMap(r => [{ r, lvl: 'brand' }, ...(r.many && open[r.courier] ? r.kids.map(k => ({ r: k, lvl: 'acc' })) : [])]).map(({ r, lvl }) => (
          <button key={`${lvl}${r.courier}`} type="button" onClick={lvl === 'brand' && r.many ? () => setOpen(o => ({ ...o, [r.courier]: !o[r.courier] })) : () => setPick(r)} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, width: '100%', textAlign: 'left', border: 'none', borderTop: `1px solid ${M.line}`, background: 'transparent', padding: lvl === 'acc' ? '8px 0 8px 18px' : '10px 0', fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: lvl === 'acc' ? 13 : M.type.listValue, fontWeight: lvl === 'acc' ? 500 : 700 }}>
                {lvl === 'brand' && r.many && <span aria-hidden="true" style={{ fontSize: 10, color: M.muted, transform: open[r.courier] ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>▶</span>}{r.courier}
              </span>
              <span style={{ display: 'block', fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums', paddingLeft: lvl === 'brand' && r.many ? 17 : 0 }}>{n(r.ndr_count)} NDR · → del {ndrPct(r.ndr_del, r.ndr_count)} · → RTO {ndrPct(r.ndr_rto, r.ndr_count)}</span>
            </span>
            <span style={{ textAlign: 'right' }}><b style={{ display: 'block', fontSize: lvl === 'acc' ? 13 : M.type.listValue, fontWeight: lvl === 'acc' ? 500 : 700 }}>{ndrPct(r.ndr_count, r.total_shipments)}</b><span style={{ fontSize: 12, color: M.muted }}>NDR</span></span>
          </button>
        ))}
      </div>
      <BottomSheet open={!!pick} onClose={() => setPick(null)} title={pick?.courier || ''} subtitle={`NDR · ${pay === 'PREPAID' ? 'Prepaid' : pay}`}>
        {pick && <KV items={[
          { label: 'Total shipments', value: n(pick.total_shipments) }, { label: 'NDR count', value: n(pick.ndr_count) },
          { label: 'NDR %', value: ndrPct(pick.ndr_count, pick.total_shipments) }, { label: '→ Delivered %', value: ndrPct(pick.ndr_del, pick.ndr_count) },
          { label: '→ RTO %', value: ndrPct(pick.ndr_rto, pick.ndr_count) }, { label: 'Del 2nd att', value: n(pick.del_att2) },
          { label: 'Del 3rd att', value: n(pick.del_att3) }, { label: 'Del 3+ att', value: n(pick.del_att3plus) },
          { label: 'Avg att', value: pick.avg_att ?? '—' }, { label: 'Avg S2D', value: pick.avg_intransit_days != null ? `${pick.avg_intransit_days}d` : '—' },
          { label: 'Avg O2D', value: pick.avg_o2d != null ? `${pick.avg_o2d}d` : '—' },
        ]} />}
      </BottomSheet>
    </Card>
  )
}

export default function PerfMobile({ actions, data, prevData, breakdownSrc, filters, lFilters, sc, rtoAgeingBase, setRtoAgeingBase, ndrPayFilter, setNdrPayFilter }) {
  const bp = useBreakpoint()
  const layout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  return (
    <div className="log-mobile ov-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, flex: 1, background: M.bg, color: M.ink, padding: '12px max(12px, var(--safe-right)) 24px max(12px, var(--safe-left))' }}>
      <PerfMaster data={data} prevData={prevData} start={filters.start} end={filters.end} layout={layout} rev={isReverseDir(lFilters)} svc={lFilters?.sddNdd || 'all'} />
      {actions?.length > 0 && <ActionList actions={actions} max={ACTION_LOGISTICS.maxActions} title="What to do" phone />}
      <Scorecard data={data} breakdownSrc={breakdownSrc} lFilters={lFilters} sc={sc} rev={isReverseDir(lFilters)} />
      <SpeedCard data={data} />
      <WeightCard data={data} />
      <GeoCard data={data} />
      {!(isReverseDir(lFilters) && !(data?.kpis?.rto > 0)) && <RtoCard data={data} kpis={data?.kpis || {}} base={rtoAgeingBase} setBase={setRtoAgeingBase} />}
      <NdrCard data={data} pay={ndrPayFilter} setPay={setNdrPayFilter} />
    </div>
  )
}
