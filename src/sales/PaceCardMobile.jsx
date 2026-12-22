import { C } from '../utils.js'
import { rsTotal as fmt } from '../responsive/phoneMoney.js'
import DeltaBadge from '../responsive/DeltaBadge.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'

// December pace (phone / tablet): the desktop pace box (paceData.js monthPace) as a card. Sales so far ÷ complete days × days in the month;
// the marker on the bar is the previous month at the same point. Not shown on sub-tabs, nor when today is the only day.
const M = C.m
const Row = ({ label, children }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${M.line}`, fontSize: M.type.body, color: M.ink }}>
    <span style={{ color: M.muted, minWidth: 0 }}>{label}</span><span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{children}</span>
  </div>
)
export default function PaceCardMobile({ pace, loadingLast = false, neutral = false, note = '' }) {
  if (!pace) return null
  const dash = <span style={{ color: M.muted, fontWeight: 500 }}>{loadingLast ? '…' : '—'}</span>
  return (
    <section aria-label={`${pace.monthLabel} pace`} style={{ background: M.card, borderRadius: M.radius.card, padding: 16, boxShadow: M.cardShadow, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink, display: 'inline-flex', alignItems: 'center', gap: 6 }}>{pace.monthLabel} pace
          <InfoPopover title={`${pace.monthLabel} pace`} text={`Sales so far ÷ ${pace.k} complete days × ${pace.dim} days in ${pace.monthLabel}. The marker shows ${pace.prevMonthLabel} at the same point. Today is left out.${note ? ` ${note}` : ''}`} /></h2>
      </div>
      <div style={{ fontSize: M.type.hero, fontWeight: 700, color: M.ink, letterSpacing: '-.02em', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{fmt(pace.projected)}</div>
      <div style={{ fontSize: 12, color: M.muted }}>projected for {pace.monthLabel}</div>
      <div role="img" aria-label={`${pace.fillPct.toFixed(0)}% of the projected month is done`} style={{ position: 'relative', height: 8, borderRadius: 6, background: M.line, margin: '12px 0 6px' }}>
        <i style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pace.fillPct}%`, borderRadius: 6, background: M.green }} />
        {pace.markPct != null && <u style={{ position: 'absolute', top: -3, bottom: -3, width: 2, left: `${pace.markPct}%`, background: M.ink, textDecoration: 'none' }} />}
      </div>
      <div style={{ fontSize: 12, color: M.muted, marginBottom: 6, fontVariantNumeric: 'tabular-nums' }}>{fmt(pace.sofar)} so far · {pace.k} of {pace.dim} days</div>
      <Row label={`vs ${pace.prevMonthShort} at this point`}>{pace.vsAtPoint != null ? <DeltaBadge delta={pace.vsAtPoint} neutral={neutral} size={13} /> : dash}</Row>
      <Row label={`vs ${pace.prevMonthShort} total`}>{pace.vsLast != null ? <DeltaBadge delta={pace.vsLast} neutral={neutral} size={13} /> : dash}</Row>
    </section>
  )
}
