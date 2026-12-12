import { useEffect, useState } from 'react'
import { fmt } from '../../utils.js'
import { loadDataFile } from '../../dataCache.js'
import { deltaView } from './delta.js'
import { monthPace, grossBreakdown, prevMonthOf, paceApplies } from './paceData.js'
import { todayIST } from './salesTrendData.js'

const CSS = `
.rc{display:flex;flex-direction:column;gap:16px;min-width:0}
.rc-c{flex:1 1 0;min-height:0;background:#fff;border:1px solid #e1e8e4;border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;font-variant-numeric:tabular-nums;overflow:hidden}
.rc-c>*{flex:none}
.rc-h{display:flex;align-items:baseline;gap:8px;margin-bottom:6px;white-space:nowrap}
.rc-h h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.rc-h .s{margin-left:auto;font-size:12px;color:#76807b}
.rc-h button.lk{margin-left:auto;font:inherit;font-size:12px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}
.rc-h button.lk:hover{text-decoration:underline}
.rc button:focus-visible{outline:2px solid #1f5a3d;outline-offset:2px;border-radius:4px}
.rc-big{font-size:25px;font-weight:700;color:#18221d;letter-spacing:-.02em}.rc-big span{display:block;font-size:12px;font-weight:500;color:#76807b;letter-spacing:0;margin-top:2px}
.rc-bar{position:relative;height:10px;border-radius:6px;background:#eef2f0;margin:10px 0 5px}
.rc-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#1f5a3d}
.rc-bar u{position:absolute;top:-4px;bottom:-4px;width:2px;background:#9aa39e;border-radius:2px}
.rc-pl{font-size:11.5px;color:#76807b;margin-bottom:6px;white-space:nowrap}
.rc-row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:#5d6762;padding:3px 0;border-top:1px solid #f0f3f1}
.rc-row b{color:#18221d;font-weight:700;display:flex;align-items:center;gap:6px}
.rc-d{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;line-height:17px}.rc-d.up{background:#e3f3ea;color:#1f8a4c}.rc-d.dn{background:#fbe5e2;color:#c0392b}.rc-d.zero{background:#eef1ef;color:#76807b;font-weight:600}
.rc-stack{display:flex;height:16px;border-radius:8px;overflow:hidden;background:#eef2f0;margin:8px 0 10px;gap:2px}
.rc-stack span{min-width:2px}
.rc-leg{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px 12px;align-items:center;font-size:12px;margin-top:auto}
.rc-leg .n{display:flex;align-items:center;gap:8px;color:#42504a;min-width:0}.rc-leg .n i{width:10px;height:10px;border-radius:3px;flex:none}
.rc-leg .v{font-weight:700;color:#18221d;text-align:right}.rc-leg .p{color:#76807b;text-align:right;min-width:42px}
.rc-info{position:relative;display:inline-flex;flex:none}
.rc-info>button{width:15px;height:15px;border-radius:50%;border:1px solid #b9c2bd;background:#fff;color:#76807b;font:inherit;font-size:10px;font-weight:700;line-height:1;cursor:help;padding:0;display:flex;align-items:center;justify-content:center}
.rc-info .tip{display:none;position:absolute;left:-8px;bottom:calc(100% + 8px);width:250px;background:#17211c;color:#fff;font-size:11.5px;font-weight:400;line-height:1.45;border-radius:10px;padding:9px 11px;z-index:20;box-shadow:0 8px 20px rgba(0,0,0,.2)}
.rc-info:hover .tip,.rc-info:focus-within .tip{display:block}
.rc-c.solo .rc-stack{height:44px;border-radius:12px;margin:18px 0 12px}.rc-c.solo .rc-leg{gap:14px 12px;font-size:13px;margin-top:0}.rc-c.solo .rc-cap{display:block}
.rc-cap{display:none;font-size:12.5px;color:#5d6762;line-height:1.5;margin:0 0 auto}
.rc-warn{font-size:11.5px;color:#b7791f;margin-top:8px}
`
const PART_COLOR = { net: '#1f5a3d', gst: '#8fb9a2', cancel: '#d9a441', rto: '#c0392b', cir: '#e29b91' }
const GST_TIP = 'Gross revenue includes GST. This part is what is left after net revenue, cancelled, RTO and returns: GST plus other adjustments. It is not the GST collected, because returned and cancelled revenue carry their own GST.'

function Pill({ value, lowerIsBetter }) {
  const v = deltaView(value, { lowerIsBetter })
  if (!v) return null
  return <span className={`rc-d ${v.zero ? 'zero' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}

// Last month's own file gives its full-month total. It is the file the Sales tab already reads for "Last month";
// loaded lazily (idle, only when the pace card is on screen) through the shared saved-copy cache, and only the two
// numbers needed are kept.
const lastMonthMemo = new Map()
function useLastMonth(enabled, start, end) {
  const [state, setState] = useState(() => lastMonthMemo.get(start) || null)
  useEffect(() => {
    if (!enabled || !start || lastMonthMemo.has(start)) return
    let off = false
    const run = () => loadDataFile('/sales-data-lastmonth.json', { accept: j => j?.mtdStart === start && j?.mtdEnd === end }).then(j => {
      if (off || !j || j.mtdStart !== start || j.mtdEnd !== end) return
      const daily = (j.dailyArr || []).map(d => Object.entries(d).reduce((s, [k, v]) => (k !== 'date' && !k.endsWith('_o') && !k.endsWith('_u') && !k.endsWith('_net') && typeof v === 'number' ? s + v : s), 0))
      const v = { total: j.totalRev || 0, daily }
      lastMonthMemo.set(start, v); setState(v)
    }).catch(() => {})
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 300))
    const h = idle(run)
    return () => { off = true; ;(window.cancelIdleCallback || clearTimeout)(h) }
  }, [enabled, start, end])
  return enabled ? (state || lastMonthMemo.get(start) || null) : null
}

function MonthPaceCard({ pace, loadingLast }) {
  const n = pace.k
  return (
    <div className="rc-c">
      <div className="rc-h"><h3>{pace.monthLabel} pace</h3><button type="button" className="lk" title="Targets are not set up yet" onClick={() => {}}>Set target →</button></div>
      <div className="rc-big">{fmt(pace.projected)}<span>projected for {pace.monthLabel}</span></div>
      <div className="rc-bar" role="img" aria-label={`${pace.fillPct.toFixed(0)}% of the projected month is done`}>
        <i style={{ width: `${pace.fillPct}%` }} />{pace.markPct != null && <u style={{ left: `${pace.markPct}%` }} title={`${pace.prevMonthShort} at this point ${fmt(pace.atPoint)}`} />}
      </div>
      <div className="rc-pl" title="Complete days only: today is left out of the projection">{fmt(pace.sofar)} so far · {n} of {pace.dim} days</div>
      {pace.atPoint != null && <div className="rc-row"><span>│ {pace.prevMonthShort} at this point</span><b>{fmt(pace.atPoint)}</b></div>}
      <div className="rc-row"><span>{pace.prevMonthLabel} total</span><b>{pace.lastTotal != null ? <>{fmt(pace.lastTotal)} <Pill value={pace.vsLast} /></> : <span style={{ color: '#9aa39e', fontWeight: 500 }}>{loadingLast ? '…' : '—'}</span>}</b></div>
      <div className="rc-row"><span>Daily run-rate</span><b>{fmt(pace.runRate)} / day</b></div>
    </div>
  )
}

function BreakdownCard({ b, solo }) {
  const lost = b.parts.filter(p => ['cancel', 'rto', 'cir'].includes(p.key)).reduce((s, p) => s + p.pct, 0)
  return (
    <div className={`rc-c${solo ? ' solo' : ''}`}>
      <div className="rc-h"><h3>Where gross revenue goes</h3><span className="s">of {fmt(b.gross)}</span></div>
      <div className="rc-stack" role="img" aria-label="Gross revenue split">
        {b.parts.map(p => p.value > 0 && <span key={p.key} style={{ width: `${p.pct}%`, background: PART_COLOR[p.key] }} title={`${p.label} ${fmt(p.value)}`} />)}
      </div>
      <div className="rc-cap">{b.parts[0].pct.toFixed(1)}% of gross revenue ends up as net revenue. Cancellations, RTO and customer returns take {lost.toFixed(1)}%.</div>
      <div className="rc-leg">
        {b.parts.map(p => (
          <div key={p.key} style={{ display: 'contents' }}>
            <span className="n"><i style={{ background: PART_COLOR[p.key] }} />{p.label}{p.key === 'gst' && <span className="rc-info"><button type="button" aria-label="What is GST and adjustments?">i</button><span className="tip" role="tooltip">{GST_TIP}</span></span>}</span>
            <span className="v">{fmt(p.value)}</span><span className="p">{p.pct.toFixed(1)}%</span>
          </div>
        ))}
      </div>
      {b.negativeBalance && <div className="rc-warn">Cancelled, RTO and returns add up to more than gross minus net; check the source figures.</div>}
    </div>
  )
}

export default function RightColumn({ data, rows, filters }) {
  const today = todayIST()
  const applies = paceApplies(filters?.start, filters?.end, today)
  const pm = applies ? prevMonthOf(filters.start) : null
  const last = useLastMonth(applies, pm?.start, pm?.end)
  const pace = applies ? monthPace({ start: filters.start, end: filters.end, rows, today, momRev: data.momRev, lastTotal: last?.total, lastDaily: last?.daily }) : null
  const b = grossBreakdown(data)
  return (
    <div className="rc">
      <style>{CSS}</style>
      {pace && <MonthPaceCard pace={pace} loadingLast={!last} />}
      <BreakdownCard b={b} solo={!pace} />
    </div>
  )
}
