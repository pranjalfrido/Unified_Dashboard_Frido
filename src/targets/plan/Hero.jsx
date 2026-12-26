import { Wrap } from './ui.jsx'
import { rs } from './format.js'
import { STATUS, closedStatus, verdict } from './geometry.js'
import { monthBounds } from '../targetModel.js'

export default function HeroSummary({ plan, compact, extra }) {
  const p = plan.proj, st = STATUS[plan.status] || STATUS.behind
  const tag = plan.closed ? closedStatus[plan.status] : st.t
  const short = p.gap > 0
  const slow = p.needPerDay > 0 ? Math.round((1 - p.runRate / p.needPerDay) * 100) : null
  const planRatio = p.projectedGross > 0 ? p.target / p.projectedGross * 100 : null
  const nextDim = plan.nextTarget ? monthBounds(plan.next).dim : null
  return (
    <Wrap compact={compact}>
      <span className="tp-status" style={{ background: st.bg, color: st.c }}>{tag}</span>
      <div className="tp-hbig">{rs(p.projected)} <span>of {rs(p.target)}</span></div>
      <div className="tp-hsub" style={compact ? { marginBottom: 8 } : null}>{plan.closed ? verdict(plan) : <>At today's pace {plan.label} lands <b className={short ? 'tp-neg' : 'tp-pos'}>{short ? `${rs(p.gap)} short` : `${rs(-p.gap)} ahead`}</b> ({Math.round(p.pct)}% of target).</>}</div>
      {!compact && <div className="tp-kpis">
        <div className="tp-kp"><em>{plan.closed ? 'Net revenue' : 'So far'}</em><b>{rs(p.sofar)}</b><span>{plan.closed ? `${p.dim} days` : `${p.k} of ${p.dim} days`}</span></div>
        {plan.closed
          ? <div className="tp-kp"><em>Next month needs / day</em><b>{nextDim ? rs(plan.nextTarget / nextDim) : '–'}</b><span>{nextDim ? `target ${rs(plan.nextTarget)}` : 'no target set'}</span></div>
          : <div className="tp-kp"><em>Needed per day</em><b>{p.needPerDay != null ? rs(p.needPerDay) : '–'}</b><span>{p.daysLeft} days left</span></div>}
        <div className="tp-kp"><em>{plan.closed ? 'Average per day' : 'Doing per day'}</em><b>{rs(p.runRate || p.sofar / p.dim)}</b>{!plan.closed && slow != null && <span className={slow > 0 ? 'tp-neg' : 'tp-pos'}>{slow > 0 ? `${slow}% too slow` : 'on the needed pace'}</span>}</div>
        <div className="tp-kp"><em>Net / gross</em><b>{p.netGross != null ? `${p.netGross.toFixed(1)}%` : '–'}</b><span>{planRatio != null && !plan.closed ? `needs ${planRatio.toFixed(0)}% at this gross` : ''}</span></div>
      </div>}
      {extra}
    </Wrap>
  )
}
export const ChartLegend = ({ closed }) => (
  <Wrap><div className="tp-legend"><i style={{ borderColor: '#1f5a3d' }} />Actual{!closed && <><i style={{ borderColor: '#5e9a78', borderTopStyle: 'dashed' }} />At today's pace<i style={{ borderColor: '#b7791f', borderTopStyle: 'dashed' }} />Needed path</>}<i style={{ borderColor: '#1d2520', borderTopStyle: 'dotted' }} />Target line</div></Wrap>
)
