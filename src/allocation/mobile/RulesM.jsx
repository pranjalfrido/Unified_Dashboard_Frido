// Courier allocation phone view: Rules (forward: proposed rules, needs a courier OK, recommended changes; return pickups: the reverse list).
import { useMemo, useState } from 'react'
import BottomSheet from '../../responsive/BottomSheet.jsx'
import {
  ruleOk, ruleTitle, ruleFromTo, ruleEffect, chipCounts, chipFilter, fmtRsSigned, fmtRs, fmtCount, listTiles, revBetter, revWorse, revTitle, sureToneOf,
} from '../allocMobileModel.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { Slot, Row, Pill, ChipsRow, CardCount, Empty, Note } from './Parts.jsx'
import { M, useAlloc } from './ctx.js'

const TOP = 4
export function RuleRow({ r, last, onClick }) {
  const { meta } = useAlloc()
  const e = ruleEffect(r)
  return <Row title={ruleTitle(r, meta)} sub={`${ruleFromTo(r, meta)} · ${fmtCount(r.moved_pm)} parcels/mo`} value={e.text} valueColor={e.good ? M.up : M.ink} small={fmtRsSigned(r.cost_pm)} smallColor={r.cost_pm < 0 ? M.up : M.muted} onClick={onClick} last={last} minH={64} />
}

export function RulesFwd() {
  return (
    <Slot keys={['rf']} shape="list" rows={4} label="Loading rule proposals" height={300}>
      <RulesBody />
    </Slot>
  )
}
function RulesBody() {
  const { rf, meta, F, ov, openRule, openList } = useAlloc()
  const [chip, setChip] = useState('all')
  const ok = ruleOk(F)
  const ready = useMemo(() => rf.rules.filter(r => r.list === 'a' && ok(r)), [rf, F]) // eslint-disable-line react-hooks/exhaustive-deps
  const held = useMemo(() => rf.rules.filter(r => r.list === 'c' && ok(r)), [rf, F]) // eslint-disable-line react-hooks/exhaustive-deps
  const cnt = chipCounts(ready)
  const rows = chipFilter(ready, chip)
  return (
    <>
      <Card title="Proposed rules" right={<CardCount>{ready.length} rules</CardCount>}>
        <ChipsRow label="Filter rules" value={chip} onChange={setChip} options={[{ id: 'all', label: 'All' }, { id: 'High', label: 'High', n: cnt.High }, { id: 'Medium', label: 'Medium', n: cnt.Medium }, { id: 'Low', label: 'Low', n: cnt.Low }, { id: 'COD', label: 'COD' }, { id: 'Prepaid', label: 'Prepaid' }]} />
        {rows.slice(0, TOP).map((r, i, a) => <RuleRow key={r.id} r={r} last={i === a.length - 1} onClick={() => openRule(r)} />)}
        {!rows.length && <Empty>No rule matches with these filters.</Empty>}
        {rows.length > TOP && <ShowAllButton onClick={() => openList('rules', { src: 'a', chip })}>Show all {rows.length} rules →</ShowAllButton>}
      </Card>
      <Card title="Needs a courier OK first" right={<CardCount>{held.length}</CardCount>}>
        {held.slice(0, 3).map((r, i, a) => (
          <Row key={r.id} title={ruleTitle(r, meta)} sub={`${ruleFromTo(r, meta)} · ${fmtCount(r.moved_pm)} parcels/mo`} value={ruleEffect(r).text} valueColor={ruleEffect(r).good ? M.up : M.ink} minH={64}
            pill={<Pill tone="watch">Waiting</Pill>} onClick={() => openRule(r)} last={i === a.length - 1} />
        ))}
        {!held.length && <Empty>Nothing waiting for a courier OK with these filters.</Empty>}
        {held.length > 3 && <ShowAllButton onClick={() => openList('rules', { src: 'c', chip: 'all' })}>Show all {held.length} →</ShowAllButton>}
        <Note>Good results, but the courier must commit to pickups at that warehouse first.</Note>
      </Card>
      <Card title="Recommended courier changes" right={<CardCount>per month</CardCount>}>
        {listTiles(ov).map((t, i, a) => (
          <Row key={t.name} title={t.name} sub={`${t.n} changes · ≈${fmtCount(t.perDay)} parcels a day move`} value={`−${fmtCount(t.fewer)} returns`} valueColor={M.up} small={`${fmtRs(t.saves)} saved`} last={i === a.length - 1} minH={58} />
        ))}
      </Card>
    </>
  )
}

export function RulesRev() {
  return (
    <Slot keys={['rr']} shape="list" rows={4} label="Loading return pickups" height={300}>
      <RevRules />
    </Slot>
  )
}
function RevRules() {
  const { d, openRevRule, openList } = useAlloc()
  const rev = d.rr.rules || []
  return (
    <Card title="Return pickups (reverse)" right={<CardCount>{rev.length} proposals</CardCount>}>
      {rev.slice(0, TOP).map((r, i, a) => <RevRuleRow key={r.id} r={r} last={i === a.length - 1} onClick={() => openRevRule(r)} />)}
      {!rev.length && <Empty>No return pickup proposals.</Empty>}
      {rev.length > TOP && <ShowAllButton onClick={() => openList('revRules')}>Show all {rev.length} proposals →</ShowAllButton>}
      <Note>A separate rule set in ClickPost, judged on pickup success and time back to the warehouse.{rev.some(r => r.worse_metrics) ? ' A rule marked "but …" picks up more returns but brings them back more slowly: pilot it only if pickup failures are the bigger problem.' : ''}</Note>
    </Card>
  )
}
export function RevRuleRow({ r, last, onClick }) {
  const { meta } = useAlloc()
  const worse = revWorse(r.worse_metrics)
  return <Row title={revTitle(r, meta)} sub={`${r.today_name} → ${r.new_name} · ${revBetter(r.reason)}${worse ? `, but ${worse}` : ''}`}
    right={<Pill tone={sureToneOf(r.sure)}>{r.sure}</Pill>} onClick={onClick} last={last} minH={72} />
}
export function RevRuleSheet({ r, meta, onClose }) {
  const worse = revWorse(r.worse_metrics)
  return (
    <BottomSheet open onClose={onClose} title={revTitle(r, meta)} subtitle={`${r.today_name} → ${r.new_name} · ${r.warehouse} warehouse · ${r.sure}`}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
        <div style={{ background: M.soft, borderRadius: 12, padding: '9px 11px', height: 78, boxSizing: 'border-box' }}><div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted }}>Today</div><div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 3 }}>{r.today_name}</div></div>
        <div style={{ background: '#e7f0ea', border: '1px solid rgba(31,90,61,.22)', borderRadius: 12, padding: '9px 11px', height: 78, boxSizing: 'border-box' }}><div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted }}>Suggested</div><div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 3 }}>{r.new_name}</div></div>
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.5, margin: '12px 0 0' }}><b>Why:</b> {revBetter(r.reason)}.{worse ? ` But ${worse}.` : ''} {r.sure === 'High' ? 'It held all year.' : 'Fewer parcels behind it, so try it as a pilot.'}</p>
      <Note>Read-only on phone. Return pickup rules are set in ClickPost; this page only proposes them.</Note>
    </BottomSheet>
  )
}
