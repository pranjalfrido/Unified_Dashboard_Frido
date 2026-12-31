import { Wrap } from './ui.jsx'
import { rs } from './format.js'
import { peakMonths } from './geometry.js'
import { MONTH_NAMES } from '../targetModel.js'

export default function YearPlan({ plan, compact, setYm, today }) {
  const year = plan?.year || []
  if (!year.length) return null
  const max = Math.max(...year.map(m => m.value)), total = year.reduce((s, m) => s + m.value, 0)
  const cur = (today || '').slice(0, 7)
  const done = year.filter(m => m.ym < cur).reduce((s, m) => s + m.value, 0) + (cur && year.find(m => m.ym === cur) && plan.ym === cur ? plan.proj.sofar : 0)
  const growth = year.length > 1 ? Math.pow(year[year.length - 1].value / year[0].value, 1 / (year.length - 1)) - 1 : 0
  return (
    <Wrap compact={compact}>
      <div className={`tp-card ${compact ? 'cp' : ''}`}>
        <div className="tp-h"><h3>{plan.yearLabels?.title || `The ${plan.ym.slice(0, 4)} plan`}</h3><span className="tp-muted">₹ Cr net</span></div>
        <div className="tp-year" style={compact ? { height: 130 } : { height: 120 }}>
          {year.map(m => {
            const h = Math.max(8, m.value / max * 100), isCur = m.ym === plan.ym
            const past = m.ym < cur, isNow = m.ym === cur
            return (
              <button type="button" key={m.ym} className={`tp-ym ${isCur ? 'cur' : ''}`} onClick={() => setYm && setYm(m.ym)} aria-label={`${MONTH_NAMES[Number(m.ym.slice(5)) - 1]} target ${rs(m.value)}`} aria-pressed={isCur}>
                {!compact && <span>{Math.round(m.value / 1e7)}</span>}
                <div className="tp-yb" style={{ height: `${h * 0.78}%` }}>
                  {isNow && plan.ym === m.ym ? <div className="tp-yp" style={{ height: '100%' }}><div className="tp-ya" style={{ height: `${Math.min(100, plan.proj.sofar / m.value * 100)}%` }} /></div> : past ? <div className="tp-ya" style={{ height: '100%', opacity: .35 }} /> : null}
                </div>
                <em>{m.label}</em>
              </button>
            )
          })}
        </div>
        <div className="tp-ys" style={compact ? { gridTemplateColumns: '1fr 1fr 1fr' } : null}>
          <div><em>{plan.yearLabels?.total || 'Full year'}</em><b>{rs(total)}</b></div>
          <div><em>Done so far</em><b>{rs(done)}</b></div>
          <div><em>Peak months</em><b>{peakMonths(year).join(' · ')}</b></div>
        </div>
        {!compact && <div className="tp-ml" role="table" aria-label="Target and result by month">
          <div className="tp-mr h" role="row"><span>Month</span><span>Target</span><span>Net</span><span>%</span></div>
          {year.map(m => {
            const pct = m.result > 0 ? m.result / m.value * 100 : null
            const col = pct == null ? undefined : pct >= 100 ? '#2f7a55' : pct >= 95 ? '#b7791f' : '#c0392b'
            return (
              <div key={m.ym} className={`tp-mr ${m.ym === plan.ym ? 'cur' : ''}`} role="row">
                <span>{MONTH_NAMES[Number(m.ym.slice(5)) - 1].slice(0, 3)} {m.ym.slice(2, 4)}</span>
                <span>{rs(m.value)}</span>
                <span>{m.result > 0 ? <>{rs(m.result)}{m.kind === 'projected' && <span className="k"> proj.</span>}</> : '–'}</span>
                <span style={{ color: col, fontWeight: 650 }}>{pct == null ? '' : `${Math.round(pct)}%`}</span>
              </div>
            )
          })}
        </div>}
        <div className="tp-muted" style={{ marginTop: 8 }}>Plan grows about {Math.round(growth * 100)}% a month. Click a month to open its plan or review.</div>
      </div>
    </Wrap>
  )
}
