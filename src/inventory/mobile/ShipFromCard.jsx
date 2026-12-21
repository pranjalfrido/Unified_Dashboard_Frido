import { useMemo, useState } from 'react'
import { C } from '../../utils.js'
import { Card, Chips } from '../../responsive/CardKit.jsx'
import MixBar from '../../responsive/MixBar.jsx'
import CompactRankRow from '../../responsive/CompactRankRow.jsx'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import { SERIES } from '../../shell/seriesPalette.js'
import { fmtInt, fmtRupee } from '../desktop/shared/ivFormat.js'
import { healthIndex, buildFlow, flowSummary, flowLists } from '../desktop/sales/salesModel.js'

// Where orders ship from (M34): the desktop card's numbers (customer region vs the warehouse that shipped, checked against the Health
// stock snapshot), phone-sized: three numbers, one outcome bar, the top rows of the two fix lists. Same functions as desktop (salesModel.js).
const M = C.m
const pct1 = x => (x == null ? '–' : `${(x * 100).toFixed(1)}%`)

export default function ShipFromCard({ fd, invData, rangeText, revenueAvailable }) {
  const [metric, setMetric] = useState('qty')
  const idx = useMemo(() => healthIndex(invData), [invData])
  const rows = fd?.filteredRows || fd?.rawRows || null
  const flow = useMemo(() => (rows?.length ? buildFlow(rows, idx) : null), [rows, idx])
  const m = metric === 'rev' && revenueAvailable ? 'rev' : 'qty'
  const fv = v => (m === 'rev' ? fmtRupee(v) : fmtInt(v))
  const model = useMemo(() => (flow ? { s: flowSummary(flow, m), ls: flowLists(flow, m) } : null), [flow, m])
  if (!flow || !model) return null
  const { s, ls } = model
  const parts = [
    { key: 'local', label: 'Local', value: s.local, color: SERIES[0] },
    ...(s.hasStock ? [
      { key: 'ready', label: 'Far, ready stock nearby', value: s.ready, color: M.down },
      { key: 'raw', label: 'Far, only raw nearby', value: s.raw, color: M.amber },
      { key: 'none', label: 'Far, no stock nearby', value: s.none, color: SERIES[3] },
    ] : [{ key: 'far', label: 'Another warehouse', value: s.far, color: M.down }]),
    ...(s.unk > 0 ? [{ key: 'unk', label: 'Unknown', value: s.unk, color: SERIES[4] }] : []),
  ]
  const tile = (label, value, sub, def, color) => (
    <div style={{ background: M.soft, borderRadius: M.radius.tile, padding: '10px 12px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.03em', color: M.muted }}><span style={{ minWidth: 0 }}>{label}</span>{def && <InfoPopover title={label} text={def} />}</div>
      <div style={{ fontSize: M.type.tileValue + 4, fontWeight: 700, color: color || M.ink, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: M.muted, marginTop: 2 }}>{sub}</div>
    </div>
  )
  const list = (title, rowsIn, who) => {
    const top = rowsIn.slice(0, 5), mx = Math.max(1, rowsIn[0]?.[m] || 1)
    return (
      <div style={{ marginTop: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: M.muted, marginBottom: 2 }}>{title}</div>
        {top.length === 0 && <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>None in this range.</div>}
        {top.map((r, i) => <CompactRankRow key={`${r.subCategory}|${r.nearest}|${r.loc}`} name={r.subCategory} value={fv(r[m])} pct={who(r)} barPct={(r[m] / mx) * 100} last={i === top.length - 1} />)}
      </div>
    )
  }
  return (
    <Card title="Where orders ship from" sub={`region vs shipping warehouse · ${rangeText || ''}`}>
      <Chips label="Measure" options={[{ id: 'qty', label: 'Units' }, ...(revenueAvailable ? [{ id: 'rev', label: 'Revenue' }] : [])]} value={metric} onChange={setMetric} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8, marginBottom: 12 }}>
        <div style={{ gridColumn: s.hasStock ? '1 / -1' : undefined }}>{tile('Shipped from the nearest warehouse', pct1(s.localPct), `${fv(s.local)} of ${fv(s.total)}`, 'Orders shipped from the warehouse nearest to the customer (Mumbai and Pune count as one), as in the Fill rate.')}</div>
        {s.hasStock && <>
          {tile('Avoidable long hauls', fv(s.ready), 'far, nearest had ready stock', 'Far shipments while the nearest warehouse had ready stock.', M.down)}
          {tile('Stock-placement gap', fv(s.none), 'far, nearest had none', 'Far shipments because the nearest warehouse had none of the SKU.')}
        </>}
      </div>
      <MixBar parts={parts} height={8} legend fmt={fv} label="Shipments by outcome" />
      {!s.hasStock && <div style={{ marginTop: 10, fontSize: 12.5, color: M.muted, lineHeight: 1.45 }}>The stock check (avoidable long hauls, stock-placement gap) needs the Health snapshot, which has not loaded.</div>}
      {s.hasStock && list('Avoidable long hauls', ls.avoid, r => `${r.nearest} ← ${r.loc}`)}
      {s.hasStock && list('Stock to place', ls.place, r => `${r.nearest} ← ${r.loc}`)}
    </Card>
  )
}
