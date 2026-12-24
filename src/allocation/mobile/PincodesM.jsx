// Courier allocation phone view: Pincodes (forward: check a pincode, better with another courier, why parcels come back, wrong warehouse;
// return pickups: the pincodes that fail most).
import { useEffect, useState } from 'react'
import SegmentToggle from '../../responsive/SegmentToggle.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import { int, pct, pct0, days, nameOf, shortName, loadPinShard } from '../allocData.js'
import { CAUSE, ruleStatus } from '../allocInsightRules.js'
import { KG_OPTS, pinResult, titleCase, fmtSigned, fmtCount, sureText } from '../allocMobileModel.js'
import { Card, ShowAllButton } from '../../responsive/CardKit.jsx'
import { Slot, Row, Pill, CardCount, Empty, Note } from './Parts.jsx'
import { M, useAlloc } from './ctx.js'

const TOP = 3

function PinCheck() {
  const { d, meta, F, warehouses, openRule } = useAlloc()
  const wh = F.wh || (warehouses.includes('Pune') ? 'Pune' : warehouses[0])
  const [pin, setPin] = useState('')
  const [pay, setPay] = useState('COD')
  const [kg, setKg] = useState('1')
  const [res, setRes] = useState(null)
  const rf = d.rf
  useEffect(() => {
    if (!/^\d{6}$/.test(pin)) return undefined
    let live = true
    ;(async () => {
      setRes({ busy: true })
      let shard
      try { shard = await loadPinShard(pin) } catch { shard = null }
      if (!live) return
      const grams = (KG_OPTS.find(o => o[0] === kg) || KG_OPTS[1])[1]
      setRes(pinResult({ shard, p: pin, pay, wh, grams, rf, meta }))
    })()
    return () => { live = false }
  }, [pin, pay, kg, wh, rf, meta])
  const ready = /^\d{6}$/.test(pin)
  const r = ready ? res : null
  const top = r?.x?.mix?.[0]
  const tile = (hi, k, v, s) => (
    <div style={{ minWidth: 0, height: 104, boxSizing: 'border-box', borderRadius: 12, padding: '9px 11px', overflow: 'hidden', background: hi ? '#e7f0ea' : M.soft, border: hi ? '1px solid rgba(31,90,61,.22)' : '1px solid transparent' }}>
      <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: M.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}</div>
      <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 3, lineHeight: '18px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{v}</div>
      <div style={{ fontSize: 12, color: M.muted, marginTop: 2, lineHeight: '15px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{s}</div>
    </div>
  )
  return (
    <Card title="Check a pincode">
      <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="e.g. 411014" aria-label="Pincode"
        style={{ width: '100%', boxSizing: 'border-box', height: 44, border: '1px solid #dcd8cf', borderRadius: 12, padding: '0 12px', fontSize: 16, background: '#fff', color: M.ink, fontFamily: 'var(--font)' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'nowrap' }}>
        <SegmentToggle label="Payment" value={pay} onChange={setPay} options={[{ id: 'COD', label: 'COD' }, { id: 'Prepaid', label: 'Prepaid' }]} />
        <SegmentToggle label="Weight in kg" value={kg} onChange={setKg} options={KG_OPTS.map(o => ({ id: o[0], label: o[0] === '5+' ? '5+' : o[0] }))} />
      </div>
      <div style={{ minHeight: 250, marginTop: 10 }} role="status">
        {!ready && <div style={{ fontSize: 13, color: M.muted }}>Type a 6-digit pincode to see which courier it goes with today and what we suggest. Weight in kg · from the {wh} warehouse.</div>}
        {ready && r?.busy && <div style={{ fontSize: 13, color: M.muted }} aria-busy="true">Looking up…</div>}
        {ready && r?.err && <div style={{ fontSize: 13, color: M.muted }}>{r.err}</div>}
        {ready && r?.x && <>
          <div style={{ fontSize: 12, color: M.muted }}>{titleCase(r.x.city)} · nearest {r.x.nearest} · from {wh} warehouse</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, margin: '8px 0' }}>
            {tile(false, 'Goes with today', top ? nameOf(meta, top[0]) : '—', top ? `${top[1]}% of ${r.usedPay} parcels${r.few ? ` · too few ${pay} to judge` : ''}` : '')}
            {tile(true, 'We suggest', r.rule ? shortName(r.rule.new_name) : 'No courier change',
              r.rule ? `${sureText(r.rule)} · ${ruleStatus(r.rule, meta).t}` : r.x.cause === 'far-warehouse' ? `ship from ${r.x.nearest} instead` : r.x.cause ? (CAUSE[r.x.cause]?.todo || 'keep watching') : 'no proposal covers it from this warehouse')}
          </div>
          <Row minH={50} title="Against normal returns" sub={`${r.x.oe != null ? `${r.x.oe.toFixed(1)}× normal · ` : ''}${int(r.x.n)} parcels · ${r.x.far != null ? `${Math.round(r.x.far)}%` : '—'} from far`}
            value={r.x.r != null ? `${r.x.r.toFixed(1)}%` : '—'} pill={<Pill tone={r.x.cause ? 'bad' : 'good'}>{r.x.cause ? 'Problem' : 'Normal'}</Pill>} last={!r.rule} />
          {r.x.nr != null && <Row minH={44} title={`From ${r.x.nearest}`} sub="same pincode, nearest warehouse" value={`${r.x.nr.toFixed(1)}%`} small="returns" last={!r.rule} />}
          {r.x.sp != null && <Row minH={44} title="Delivery time" sub="average, AWB to delivered" value={days(r.x.sp)} last={!r.rule} />}
          {r.rule && <Row minH={50} title={`Why: part of rule "${r.rule.id}"`} sub="Open the rule for the ClickPost text" right={<span style={{ color: M.green, fontWeight: 700, fontSize: 18 }}>›</span>} onClick={() => openRule(r.rule)} last />}
        </>}
      </div>
    </Card>
  )
}

function BetterCard() {
  const { d, F, openList } = useAlloc()
  const ps = d.ps
  const sets = (ps.courier_sets || []).filter(s => (!F.wh || s.pickup_facility === F.wh) && (!F.pay || s.pay === F.pay) && (!F.acct || s.to_account_code === F.acct || s.from_account_code === F.acct))
  return (
    <Card title="Better with another courier" right={<CardCount>{sets.length} groups</CardCount>} sub="held all year · same warehouse, so the courier is the difference">
      {sets.slice(0, TOP).map((s, i, a) => <SetRow key={i} s={s} last={i === a.length - 1} />)}
      {!sets.length && <Empty>Nothing matches the filters.</Empty>}
      {sets.length > TOP && <ShowAllButton onClick={() => openList('sets')}>Show all {sets.length} →</ShowAllButton>}
    </Card>
  )
}
export function SetRow({ s, last }) {
  const fewer = s.expected_rto_change_per_month
  return <Row title={`${s.pickup_facility} · ${int(s.pincode_count)} pincodes`} sub={`${shortName(s.from)} → ${shortName(s.to)} · ${s.pay} · ${s.problem === 'RTO' ? 'returns' : 'slow delivery'}`}
    value={s.problem === 'RTO' || fewer ? `${fmtSigned(fewer)} returns/mo` : `${fmtSigned(s.expected_speed_change_days)} d`} valueColor={M.up}
    small={`${pct(s.from_rto_pct)} → ${pct(s.to_rto_pct)}`} last={last} minH={64} />
}

function WhyCard() {
  const { d } = useAlloc()
  const ps = d.ps
  const [prob, setProb] = useState('RTO')
  const causes = (ps.causes || []).filter(c => c.problem === prob)
  const val = c => (prob === 'RTO' ? c.excess_rto : c.extra_days)
  const tot = causes.reduce((t, c) => t + val(c), 0) || 1
  const max = Math.max(1, ...causes.map(val))
  return (
    <Card title="Why parcels come back" right={<CardCount>{int(ps.problem_total?.by_problem?.[prob])} problem pincodes</CardCount>}>
      <SegmentToggle full label="Problem" value={prob} onChange={setProb} options={[{ id: 'RTO', label: 'More returns' }, { id: 'delay', label: 'Slower delivery' }]} style={{ marginBottom: 6 }} />
      {causes.map((c, i) => (
        <CompactRankRow key={c.primary_cause} name={CAUSE[c.primary_cause]?.label || c.primary_cause} value={fmtCount(val(c))} pct={pct0(val(c) / tot)} barPct={(val(c) / max) * 100}
          sub={`${int(c.pins)} pincodes · ${prob === 'RTO' ? 'extra returns' : 'extra customer-days'} a year`} last={i === causes.length - 1} />
      ))}
    </Card>
  )
}

function FarCard() {
  const { d, F, openList } = useAlloc()
  const ps = d.ps
  const far = (ps.far_sets || []).filter(f => (!F.wh || f.from === F.wh || f.nearest === F.wh) && (!F.pay || f.pay === F.pay)).sort((a, b) => b.excess_rto_vs_near_12m - a.excess_rto_vs_near_12m)
  return (
    <Card title="Shipped from the wrong warehouse" right={<CardCount>{far.length} groups</CardCount>}>
      {far.slice(0, 2).map((f, i, a) => <FarRow key={i} f={f} last={i === a.length - 1} />)}
      {!far.length && <Empty>Nothing matches the filters.</Empty>}
      {far.length > 2 && <ShowAllButton onClick={() => openList('far')}>Show all {far.length} groups →</ShowAllButton>}
      <Note>What to do: keep stock at the nearest warehouse for these pincodes. This is a stock problem, not a courier problem.</Note>
    </Card>
  )
}
export function FarRow({ f, last }) {
  return <Row title={`${int(f.pincodes)} pincode${f.pincodes === 1 ? '' : 's'} near ${f.nearest}`} sub={`sent from ${f.from} · ${f.pay} · ${f.problem === 'RTO' ? 'more returns' : 'slower'}`}
    value={`${fmtCount(f.far_shipments_per_month_SepNov)}/mo`} small={`+${fmtCount(f.excess_rto_vs_near_12m)} returns/yr`} smallColor={M.down} last={last} minH={64} />
}

export function PincodesFwd() {
  return (
    <>
      <PinCheck />
      <Slot keys={['ps']} shape="list" rows={3} label="Loading pincodes" height={260}><BetterCard /></Slot>
      <Slot keys={['ps']} shape="list" rows={4} label="Loading pincodes" height={260}><WhyCard /></Slot>
      <Slot keys={['ps']} shape="list" rows={3} label="Loading pincodes" height={260}><FarCard /></Slot>
    </>
  )
}

export function PincodesRev() {
  return <Slot keys={['rr']} shape="list" rows={4} label="Loading return pickups" height={300}><RevPins /></Slot>
}
function RevPins() {
  const { d, openList } = useAlloc()
  const rows = d.rr.customer_pincodes_top || []
  return (
    <Card title="Return pickups that fail most" right={<CardCount>{rows.length} pincodes</CardCount>} sub="customer pincodes with the most failed pickups above normal · 12 months">
      {rows.slice(0, 4).map((p, i, a) => <RevPinRow key={p.customer_pincode} p={p} last={i === a.length - 1} />)}
      {rows.length > 4 && <ShowAllButton onClick={() => openList('revPins')}>Show all {rows.length} →</ShowAllButton>}
    </Card>
  )
}
export function RevPinRow({ p, last }) {
  return <Row title={`${p.customer_pincode}`} sub={`${titleCase(p.customer_city)} · ${int(p.shipments)} pickups · ${pct0(p.pickup_success_pct)} picked up`} value={`${fmtCount(p.excess_failed_pickups)}`} valueColor={M.down} small="extra failed" last={last} minH={58} />
}
