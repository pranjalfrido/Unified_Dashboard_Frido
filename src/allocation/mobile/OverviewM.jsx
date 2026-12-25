// Courier allocation phone view: Overview (forward and return pickups).
import { useMemo, useState } from 'react'
import MasterTrendCard from '../../responsive/MasterTrendCard.jsx'
import { pct, pct0, days } from '../allocData.js'
import { overviewLines } from '../allocInsightRules.js'
import {
  overviewHead, weekRows, weekTotals, ruleTitle, ruleFromTo, ruleEffect, sureToneOf, fmtCount, fmtRsSigned, fmtSigned, phoneText, winLabel, accountRows, ALERT_LABEL, monthBars, alertRows,
} from '../allocMobileModel.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { Slot, Row, Pill, ChipsRow, MonthBars, SplitBar, Note, CardCount, Empty } from './Parts.jsx'
import { M, useAlloc } from './ctx.js'

const SEV_TONE = { r: 'bad', w: 'watch', n: 'neutral' }

export function OverviewFwd() {
  const { ov, meta, layout } = useAlloc()
  const h = useMemo(() => overviewHead(ov, meta), [ov, meta])
  const metrics = [
    { key: 'fwd', label: 'Forward parcels a month', value: h.value, sub: h.sub, def: 'AWBs created, deduplicated, forward B2C only' },
    ...h.tiles,
  ]
  const summary = (
    <div>
      <MonthBars bars={h.bars} label="Forward parcels a month, 12 months" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em', color: M.muted }}>Account mix · {winLabel(meta)}</span>
        <b style={{ fontSize: 12, color: M.ink }}>{h.active} active</b>
      </div>
      <SplitBar segs={h.segs} />
    </div>
  )
  return (
    <>
      <MasterTrendCard metrics={metrics} summary={summary} layout={layout} />
      <Stands />
      <WeekCard />
      <AlertsCard />
      <HealthCard />
    </>
  )
}

function Stands() {
  const { ov, meta } = useAlloc()
  const lines = useMemo(() => overviewLines(ov, meta), [ov, meta])
  if (!lines.length) return null
  return (
    <Card title="What stands out" right={<CardCount>{winLabel(meta)} {meta.window.end.slice(0, 4)}</CardCount>}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {lines.map(l => (
          <li key={l.id} style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: '18px', padding: '5px 0' }}>
            <i style={{ width: 7, height: 7, borderRadius: '50%', background: l.tone === 'bad' ? M.down : M.green, marginTop: 6, flex: '0 0 auto' }} />
            <span style={{ minWidth: 0 }}>{plainRich(phoneText(l.text))}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
const plainRich = s => String(s).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((t, i) => (t.startsWith('**') ? <b key={i}>{t.slice(2, -2)}</b> : <span key={i}>{t}</span>))

function WeekCard() {
  const { ov, meta, F, rf, openRule, goTab } = useAlloc()
  const wk = weekRows(ov, F), tot = weekTotals(ov, F)
  return (
    <Card title="What to change this week" right={<CardCount>{tot.n ?? wk.length} changes</CardCount>}>
      {wk.length === 0 ? <Empty>No change this week matches the filters.</Empty> : <>
        <div style={{ background: M.soft, borderRadius: 10, padding: '8px 10px', marginBottom: 4 }}>
          <Row minH={44} title="Per month if all go live" sub={`${fmtCount(tot.perDay)} parcels a day move`} value={`${fmtSigned(tot.rto)} returns`} valueColor={tot.rto < 0 ? M.up : M.ink} small={`${fmtRsSigned(tot.cost)} cost`} last />
        </div>
        {wk.slice(0, 3).map((r, i, a) => {
          const e = ruleEffect(r), full = rf?.rules?.find(x => x.id === r.id) || r
          return <Row key={r.id} title={ruleTitle(r, meta)} sub={ruleFromTo(r, meta)} value={e.text} valueColor={e.good ? M.up : M.ink} pill={<Pill tone={sureToneOf(r.sure)}>{r.sure}</Pill>} onClick={() => openRule(full)} last={i === a.length - 1} minH={64} />
        })}
        <ShowAllButton onClick={() => goTab('rules')}>See all {tot.n ?? wk.length} in Rules →</ShowAllButton>
      </>}
    </Card>
  )
}

function AlertsCard() {
  const { ov, meta, rf, errs, retry, openList } = useAlloc()
  const alerts = useMemo(() => alertRows(ov, meta, rf), [ov, meta, rf])
  const [sev, setSev] = useState('all')
  const cnt = s => alerts.filter(a => a.sev === s).length
  const shown = alerts.filter(a => sev === 'all' || a.sev === sev)
  return (
    <Card title="Alerts" right={<CardCount>{alerts.length} open</CardCount>}>
      <ChipsRow label="Severity" value={sev} onChange={setSev} options={[{ id: 'all', label: 'All', n: alerts.length }, { id: 'r', label: ALERT_LABEL.r, n: cnt('r') }, { id: 'w', label: ALERT_LABEL.w, n: cnt('w') }, { id: 'n', label: ALERT_LABEL.n, n: cnt('n') }]} />
      {errs.rf && !rf && <Note style={{ marginTop: 0, marginBottom: 6 }}>Alerts based on the rule proposals could not load. <button type="button" onClick={() => retry(['rf'])} style={{ border: 'none', background: 'none', padding: 0, color: M.green, fontWeight: 700, fontSize: 12, textDecoration: 'underline', fontFamily: 'var(--font)', cursor: 'pointer' }}>Try again</button></Note>}
      {shown.slice(0, 3).map((a, i, arr) => <AlertRow key={a.key} a={a} last={i === arr.length - 1} />)}
      {!shown.length && <Empty>No alerts in this group.</Empty>}
      {shown.length > 3 && <ShowAllButton onClick={() => openList('alerts', sev)}>Show all {shown.length} →</ShowAllButton>}
    </Card>
  )
}
export function AlertRow({ a, last }) {
  return <Row title={a.text} sub={`Next: ${a.act}`} titleLines={3} last={last} minH={64} right={<Pill tone={SEV_TONE[a.sev]}>{ALERT_LABEL[a.sev]}</Pill>} />
}

function HealthCard() {
  const { ov, F, openAcct, openList } = useAlloc()
  const rows = accountRows(ov, F)
  const maxShare = Math.max(0.0001, ...rows.map(r => r.share))
  return (
    <Card title="Account health" right={<CardCount>{rows.length} active · tap for its view</CardCount>}>
      {rows.slice(0, 3).map((r, i, a) => <HealthRow key={r.a.account_code} r={r} max={maxShare} onOpen={ov.account_files?.[r.a.account_code] ? () => openAcct(r.a.account_code) : undefined} last={i === a.length - 1} />)}
      {!rows.length && <Empty>No account matches the filters.</Empty>}
      {rows.length > 3 && <ShowAllButton onClick={() => openList('accounts')}>Show all {rows.length} accounts →</ShowAllButton>}
    </Card>
  )
}
export function HealthRow({ r, max, onOpen, last }) {
  const a = r.a
  return <Row title={a.display} sub={<>{pct0(r.share)} of parcels · COD returns <span style={r.flags.codRed ? { color: M.down, fontWeight: 600 } : undefined}>{a.COD_resolved > 300 ? pct(a.COD_rto_pct) : '—'}</span></>} value={fmtCount(a.last_month)} pill={r.flags.replace != null ? <Pill tone="bad">{pct0(r.flags.replace)} replace</Pill> : null} bar={(r.share / max) * 100} onClick={onOpen} last={last} minH={64} />
}

// ── return pickups ───────────────────────────────────────────────────────────
export function OverviewRev() {
  const { d, meta, layout } = useAlloc()
  return (
    <Slot keys={['rr']} shape="hero" rows={4} label="Loading return pickups" height={420}>
      <RevBody rr={d.rr} meta={meta} layout={layout} />
    </Slot>
  )
}
function RevBody({ rr, meta, layout }) {
  const k = rr.kpi
  const metrics = [
    { key: 'rev', label: 'Return pickups a month', value: fmtCount(k.reverse_pm), sub: `${winLabel(meta)} average · reverse pickups in ClickPost, judged on pickup success and time back`, def: `Reverse pickups (RVP) created in ClickPost, ${winLabel(meta)} average` },
    { key: 'pu', label: 'Picked up', value: pct0(k.pickup_success), def: 'Picked up ÷ created (not cancelled)' },
    { key: 'p2', label: 'Picked up in 2 days', tileLabel: 'In 2 days', value: pct0(k.pickup_2d), def: 'Picked up within 2 days, of picked up' },
    { key: 'b5', label: 'Back at the warehouse', tileLabel: 'Back in 5 days', value: pct0(k.del5), def: 'Delivered to the warehouse within 5 days of pickup' },
    { key: 'tb', label: 'Time back', value: days(k.speed_mean), def: 'Created → at the warehouse, average' },
  ]
  const bars = monthBars(k.months, meta)
  const accs = (rr.account_health || []).filter(a => a.active)
  const { openList } = useAlloc()
  return (
    <>
      <MasterTrendCard metrics={metrics} layout={layout} summary={<MonthBars bars={bars} label="Return pickups a month, 12 months" />} />
      <Card title="Return pickup accounts" right={<CardCount>{accs.length} active · 12 months</CardCount>}>
        {accs.slice(0, 3).map((a, i, arr) => <RevAcctRow key={a.account_code} a={a} last={i === arr.length - 1} />)}
        {accs.length > 3 && <ShowAllButton onClick={() => openList('revAccounts')}>Show all {accs.length} accounts →</ShowAllButton>}
      </Card>
    </>
  )
}
export function RevAcctRow({ a, last }) {
  return <Row title={a.display} sub={`${a.zone_mix}`} minH={64}
    right={<>
      <span style={{ fontSize: M.type.listValue, fontWeight: 700, whiteSpace: 'nowrap' }}>{pct0(a.pickup_success_pct)}</span>
      <span style={{ fontSize: 12, color: M.muted, whiteSpace: 'nowrap' }}>picked up · {days(a.speed_mean)} back</span>
      <span style={{ fontSize: 12, color: M.muted, whiteSpace: 'nowrap' }}>{fmtCount(a.shipments)} pickups</span>
    </>} last={last} />
}
