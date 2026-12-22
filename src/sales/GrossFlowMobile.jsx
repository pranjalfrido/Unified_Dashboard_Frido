import { C } from '../utils.js'
import { rsTotal as fmt } from '../responsive/phoneMoney.js'
import DeltaBadge from '../responsive/DeltaBadge.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'

// "Where gross revenue goes" (phone / tablet): the desktop card (paceData.js grossBreakdown, offlineBreakdown) with the Credit notes line.
// The parts add up to gross exactly. Credit notes are ex GST on the Offline tile and incl. GST here, as on the desktop.
const M = C.m
const COLOR = { net: '#1f5a3d', gst: '#8fb8a0', cancel: '#d9a441', rto: '#c0392b', cir: '#e29b91', cn: '#8a6d3b' }
const DEFS = {
  net: 'Ex-GST sales minus returns, cancellations and (Offline) credit notes. The same figure as the Net revenue tile.',
  gst: 'Gross revenue includes GST. This part is what is left after net revenue, cancelled, RTO and returns: GST plus other adjustments. It is not the GST collected, because returned and cancelled revenue carry their own GST.',
  rto: 'Return to origin: revenue of shipments that came back to the warehouse undelivered, plus revenue of returned orders (the RTO + returns figure used across the Overview).',
  cir: 'CIR = customer-initiated returns: revenue of orders the customer asked to return. Counted separately from RTO.',
  cn: 'Offline credit notes, including GST, booked on the credit-note date (they carry no link to the original invoice). Offline net revenue is ex-GST sales minus ex-GST credit notes.',
}
const LOWER = { cancel: true, rto: true, cir: true, cn: true }

export default function GrossFlowMobile({ flow, sub }) {
  if (!flow || !(flow.gross > 0)) return null
  const lost = flow.parts.filter(p => LOWER[p.key]).reduce((s, p) => s + p.pct, 0)
  const hasChange = flow.parts.some(p => p.change != null)
  return (
    <section aria-label="Where gross revenue goes" style={{ background: M.card, borderRadius: M.radius.card, padding: 16, boxShadow: M.cardShadow, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink }}>Where gross revenue goes</h2>
        <span style={{ fontSize: 12, color: M.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>of {fmt(flow.gross)}</span>
      </div>
      {sub && <div style={{ fontSize: 12, color: M.muted, marginTop: 2 }}>{sub}</div>}
      <div role="img" aria-label="Gross revenue split" style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: M.line, margin: '12px 0 8px', gap: 2 }}>
        {flow.parts.map(p => p.value > 0 && <span key={p.key} style={{ width: `${p.pct}%`, minWidth: 2, background: COLOR[p.key] }} title={`${p.label} ${fmt(p.value)}`} />)}
      </div>
      {!flow.offline && <div style={{ fontSize: 12, color: M.muted, lineHeight: '17px', marginBottom: 4 }}>{flow.parts[0].pct.toFixed(1)}% of gross revenue ends up as net revenue. Cancellations, RTO, customer-initiated returns and credit notes take {lost.toFixed(1)}%.</div>}
      <div>
        {flow.parts.map((p, i) => (
          <div key={p.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center', columnGap: 10, padding: '8px 0', borderTop: i ? `1px solid ${M.line}` : 'none' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: M.type.body, color: M.ink }}>
              <i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: COLOR[p.key], flexShrink: 0 }} />
              <span style={{ minWidth: 0 }}>{p.label}</span>
              {DEFS[p.key] && <InfoPopover title={p.label} text={DEFS[p.key]} />}
            </span>
            <span style={{ fontSize: M.type.listValue, fontWeight: 700, color: M.ink, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{fmt(p.value)}</span>
            <span style={{ gridColumn: '1 / -1', paddingLeft: 18, fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 8, minHeight: 16 }}>
              {p.pct.toFixed(1)}% of gross
              {hasChange && p.change != null && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><DeltaBadge delta={p.change} pts lowerIsBetter={!!LOWER[p.key]} neutral={p.key === 'gst'} size={12} /> vs prev</span>}
            </span>
          </div>
        ))}
      </div>
      {flow.negativeBalance && <div style={{ fontSize: 12, color: M.amber, marginTop: 8 }}>Cancelled, RTO and returns add up to more than gross minus net; check the source figures.</div>}
    </section>
  )
}
