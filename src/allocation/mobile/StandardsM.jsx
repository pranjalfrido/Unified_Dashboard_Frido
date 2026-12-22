// Courier allocation phone view: Standards (forward: how each courier measures up, rate card vs invoices, volume discounts, contracts;
// return pickups: the reverse standards by zone).
import { useState } from 'react'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import { int, pct0, days, dayMonYear, monYear } from '../allocData.js'
import { ALLOC_RULES, contractTerms } from '../allocInsightRules.js'
import { accountRows, stdRow, rateRows, gapRed, tierRows, contractEnds, fmtCount, fmtUnit, sortedContracts, contractTodo } from '../allocMobileModel.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { Slot, Row, Pill, StdBar, StdLegend, CardCount, Empty, Note } from './Parts.jsx'
import { M, useAlloc } from './ctx.js'

const METRICS = [{ id: 'cod', label: 'COD returns' }, { id: 'speed', label: 'Delivery time' }, { id: 'pickup', label: 'Pickup' }]

export function MeasureRow({ r, metric, last }) {
  const s = stdRow(r.a, metric)
  return (
    <div style={{ padding: '8px 0', borderBottom: last ? 'none' : `1px solid ${M.line}`, minHeight: 64, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: M.type.listValue, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.a.display}</span>
        {s.flags?.replace != null && <Pill tone="bad">{pct0(s.flags.replace)} replace</Pill>}
      </div>
      <div style={{ fontSize: 12, color: M.muted, lineHeight: '16px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.sub}</div>
      {metric === 'pickup'
        ? <div style={{ height: 8, borderRadius: 4, background: M.line, marginTop: 5, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${Math.round((s.pickup || 0) * 100)}%`, background: s.flags?.pickupRed ? M.down : M.green }} /></div>
        : <StdBar s={s.std} />}
    </div>
  )
}

function MeasureCard() {
  const { ov, F, openList } = useAlloc()
  const [metric, setMetric] = useState('cod')
  const rows = accountRows(ov, F).sort((a, b) => (b.a.last_month || 0) - (a.a.last_month || 0))
  return (
    <Card title="How each courier measures up">
      <SegmentToggle full label="Measure" value={metric} onChange={setMetric} options={METRICS} style={{ marginBottom: 6 }} />
      <div style={{ fontSize: 12, color: M.muted, margin: '4px 0 2px' }}>{metric === 'pickup' ? 'Same-day pickup, orders before 12:00' : 'Share of its volume rated good / acceptable / replace'}</div>
      {rows.slice(0, 3).map((r, i, a) => <MeasureRow key={r.a.account_code} r={r} metric={metric} last={i === a.length - 1} />)}
      {!rows.length && <Empty>No account matches the filters.</Empty>}
      {metric !== 'pickup' && <StdLegend />}
      {rows.length > 3 && <ShowAllButton onClick={() => openList('measure', metric)}>Show all {rows.length} accounts →</ShowAllButton>}
    </Card>
  )
}

export function RateRow({ o, last }) {
  const red = gapRed(o), good = o.gap_pct < -0.02
  return <Row title={o.display} sub={`rate card ${fmtUnit(o.contract_avg)} · invoiced ${fmtUnit(o.ledger_avg)}`} value={`${o.gap_pct >= 0 ? '+' : '−'}${Math.abs(o.gap_pct * 100).toFixed(1)}%`} valueColor={red ? M.down : good ? M.up : M.ink} small="per parcel" last={last} minH={58} />
}
function RateCard() {
  const { d, ov, F, openList } = useAlloc()
  const rows = rateRows(d.cost, ov, F)
  return (
    <Card title="Rate card vs courier invoices" right={<CardCount>last 3 months</CardCount>}>
      {rows.slice(0, 3).map((o, i, a) => <RateRow key={o.account_code} o={o} last={i === a.length - 1} />)}
      {!rows.length && <Empty>No account matches the filters.</Empty>}
      {rows.length > 3 && <ShowAllButton onClick={() => openList('rate')}>Show all {rows.length} accounts →</ShowAllButton>}
      <Note>Average cost per parcel, all charges. Red = invoice more than 5% above the rate card.</Note>
    </Card>
  )
}

function TierCard() {
  const { d, meta } = useAlloc()
  const rows = tierRows(d.cost)
  return (
    <Card title="Volume discounts" right={<CardCount>{monYear(meta.window.last_month)}</CardCount>}>
      {rows.map((x, i) => (
        <div key={x.name} style={{ padding: '8px 0', borderBottom: i === rows.length - 1 ? 'none' : `1px solid ${M.line}`, minHeight: 66, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: M.type.listValue, fontWeight: 600 }}>{x.name}</span>
            <b style={{ fontSize: M.type.listValue }}>{fmtCount(x.now)}</b>
          </div>
          <div style={{ fontSize: 12, color: M.muted, lineHeight: '16px' }}>{x.nxt ? `next step at ${fmtCount(x.nxt[0])} parcels · ${x.nxt[1]}% off` : `top step reached${x.cur ? ` · ${x.cur[1]}% off` : ''}`}</div>
          <div role="img" aria-label={`${fmtCount(x.now)} parcels`} style={{ position: 'relative', height: 8, borderRadius: 4, background: M.line, margin: '8px 0 2px' }}>
            <i style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${x.nowPct}%`, borderRadius: 4, background: M.green }} />
            {x.nxtPct != null && <b style={{ position: 'absolute', top: -3, left: `${x.nxtPct}%`, width: 2, height: 14, background: M.ink }} />}
          </div>
        </div>
      ))}
      {!rows.length && <Empty>No volume discount steps to show.</Empty>}
    </Card>
  )
}

export function ContractRow({ c, last, onClick }) {
  const t = contractTerms(c.terms).split(';')[0]
  const red = c.days_left != null && c.days_left <= ALLOC_RULES.contractWarnDays
  return <Row title={c.courier} sub={`${contractEnds(c)}${t ? ` · ${t}` : ''}`} right={<span style={{ color: red ? M.down : M.muted, fontWeight: 700, fontSize: 18 }}>›</span>} onClick={onClick} last={last} minH={58} />
}
function ContractsCard() {
  const { d, meta, openContract, openList } = useAlloc()
  const rows = sortedContracts(d.cost, meta)
  return (
    <Card title="Contracts" right={<CardCount>{rows.length} couriers</CardCount>}>
      {rows.slice(0, 3).map((c, i, a) => <ContractRow key={c.courier} c={c} last={i === a.length - 1} onClick={() => openContract(c)} />)}
      {rows.length > 3 && <ShowAllButton onClick={() => openList('contracts')}>Show all {rows.length} →</ShowAllButton>}
    </Card>
  )
}
export function ContractSheet({ c, ov, meta, onClose }) {
  const todo = contractTodo(c, ov)
  const kv = (k, v, red) => <div style={{ background: M.soft, borderRadius: 12, padding: '9px 11px', minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted }}>{k}</div><div style={{ fontSize: 15, fontWeight: 700, marginTop: 3, color: red ? M.down : M.ink }}>{v}</div></div>
  return (
    <BottomSheet open onClose={onClose} title={`${c.courier} contract`} subtitle={`from the signed agreement · as of ${dayMonYear(meta.as_of)}`}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
        {kv('Valid till', c.end ? (/^\d{4}-\d{2}$/.test(c.end) ? contractEnds(c).replace('ends ', '') : dayMonYear(c.end)) : 'open-ended')}
        {kv('Days left', c.days_left != null ? `${int(c.days_left)} days` : '—', c.days_left != null && c.days_left <= ALLOC_RULES.contractWarnDays)}
      </div>
      {c.end && !c.end_exact && <Note>Exact date not in the contract.</Note>}
      <p style={{ fontSize: 13, lineHeight: 1.5, margin: '12px 0 0' }}><b>Key terms:</b> {contractTerms(c.terms) || 'none recorded'}.</p>
      {todo && <Note style={{ background: '#fff3d6', color: '#7a5a0c' }}>To do: {todo}</Note>}
    </BottomSheet>
  )
}

export function StandardsFwd() {
  return (
    <>
      <MeasureCard />
      <Slot keys={['cost']} shape="list" rows={3} label="Loading cost" height={240}><RateCard /></Slot>
      <Slot keys={['cost']} shape="list" rows={2} label="Loading cost" height={200}><TierCard /></Slot>
      <Slot keys={['cost']} shape="list" rows={3} label="Loading cost" height={220}><ContractsCard /></Slot>
    </>
  )
}

export function StandardsRev() {
  return <Slot keys={['rr']} shape="list" rows={4} label="Loading return pickups" height={300}><RevStd /></Slot>
}
function RevStd() {
  const { d } = useAlloc()
  const rows = d.rr.standards || []
  return (
    <Card title="Return pickup standards" right={<CardCount>by zone</CardCount>} sub="good / replace lines from our own reverse couriers · 12 months">
      {rows.map((s, i, a) => (
        <Row key={s.zone} title={`Zone ${s.zone}`} sub={`picked up: good from ${pct0(s.pickup_success_pct_good_min)}, replace below ${pct0(s.pickup_success_pct_replace_below)}`}
          value={`≤ ${days(s.speed_mean_good_max)}`} small={`replace above ${days(s.speed_mean_replace_above)}`} last={i === a.length - 1} minH={64} />
      ))}
      <Note>Time back: good up to the first number. In 2 days and back in 5 days: good from {rows[0] ? `${pct0(rows[0].pickup_within_2d_pct_good_min)} / ${pct0(rows[0].delivered_within_5d_of_pickup_pct_good_min)} (zone ${rows[0].zone})` : '—'}.</Note>
    </Card>
  )
}
