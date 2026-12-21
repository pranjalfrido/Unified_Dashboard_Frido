import { useMemo } from 'react'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { fmt } from '../../overview/desktop/money.js'
import { offlineBreakdown } from './channelView.js'
import { Delta } from './ui.jsx'

const COLOR = { net: '#1f5a3d', cn: '#8a6d3b', gst: '#8fb8a0' }
const DEF = {
  net: 'Ex-GST sales minus ex-GST credit notes. The same figure as the Net revenue tile above and the Offline row on the Overview.',
  cn: 'Credit notes issued in this period, including GST, booked on the credit-note date. They carry no link to the original invoice, so a credit note for an earlier sale lowers this period.',
  gst: 'GST on the sales kept, after the GST on credit notes. The three parts add up to gross revenue exactly.',
}
const CSS = `
.sv2 .ob2-stack{display:flex;height:16px;border-radius:8px;overflow:hidden;background:#eef2f0;margin:4px 0 12px;gap:2px}.sv2 .ob2-stack span{min-width:2px}
.sv2 .ob2-leg{display:grid;grid-template-columns:minmax(max-content,1fr) auto auto auto;gap:6px 16px;align-items:center;font-size:13px}
.sv2 .ob2-leg .n{display:flex;align-items:center;gap:7px}.sv2 .ob2-leg .n i{width:9px;height:9px;border-radius:50%;flex:none}
.sv2 .ob2-leg .v,.sv2 .ob2-leg .p{text-align:right;font-variant-numeric:tabular-nums}.sv2 .ob2-leg .p{color:#76807b}
`

// Sales > Offline: gross revenue split into net revenue, credit notes and GST (credit notes as their own line).
export default function OfflineBreakdownCard({ data, sub }) {
  const b = useMemo(() => offlineBreakdown(data, sub), [data, sub])
  if (!(b.gross > 0)) return null
  return (
    <section className="card" aria-label="Where gross revenue goes">
      <style>{CSS}{INFO_CSS}</style>
      <div className="ct"><div><h3>Where gross revenue goes</h3><span className="s">of {fmt(b.gross)} incl. GST · ▲/▼ share vs previous period</span></div></div>
      <div className="ob2-stack" role="img" aria-label="Gross revenue split">
        {b.parts.map(p => p.value > 0 && <span key={p.key} style={{ width: `${p.pct}%`, background: COLOR[p.key] }} title={`${p.label} ${fmt(p.value)}`} />)}
      </div>
      <div className="ob2-leg">
        {b.parts.map(p => (
          <div key={p.key} style={{ display: 'contents' }}>
            <span className="n"><i style={{ background: COLOR[p.key] }} />{p.label}<Info label={`What is ${p.label}?`} text={DEF[p.key]} /></span>
            <span className="v">{fmt(p.value)}</span><span className="p">{p.pct.toFixed(1)}%</span>
            <span>{p.prevPct != null ? <Delta value={p.pct - p.prevPct} unit="pts" lowerIsBetter={p.key === 'cn'} neutral={p.key === 'gst'} /> : null}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
