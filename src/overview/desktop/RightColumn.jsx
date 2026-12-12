import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fmt } from '../../utils.js'
import { loadDataFile } from '../../dataCache.js'
import { deltaView } from './delta.js'
import { monthPace, grossBreakdown, shareChanges, prevMonthOf, paceApplies } from './paceData.js'
import { useSalesPrev } from './useSalesPrev.js'
import { todayIST } from './salesTrendData.js'

const CSS = `
.rc{display:flex;flex-direction:column;gap:16px;min-width:0}
.rc-c{flex:1 1 auto;min-height:0;background:#fff;border:1px solid #e1e8e4;border-radius:16px;padding:12px 16px;display:flex;flex-direction:column;font-variant-numeric:tabular-nums;overflow:hidden}
.rc-c>*{flex:none}
.rc-h{display:flex;align-items:baseline;gap:8px;margin-bottom:4px;white-space:nowrap}
.rc-h h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.rc-h .s{margin-left:auto;font-size:12px;color:#76807b}
.rc-h button.lk{margin-left:auto;font:inherit;font-size:12px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}
.rc-h button.lk:hover{text-decoration:underline}
.rc button:focus-visible{outline:2px solid #1f5a3d;outline-offset:2px;border-radius:4px}
.rc-big{font-size:22px;font-weight:700;color:#18221d;letter-spacing:-.02em}.rc-big span{display:block;font-size:12px;font-weight:500;color:#76807b;letter-spacing:0;margin-top:2px}
.rc-bar{position:relative;height:10px;border-radius:6px;background:#eef2f0;margin:8px 0 4px}
.rc-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#1f5a3d}
.rc-bar u{position:absolute;top:-4px;bottom:-4px;width:2px;background:#9aa39e;border-radius:2px}
.rc-pl{font-size:11.5px;color:#76807b;margin-bottom:4px;white-space:nowrap}
.rc-row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;color:#5d6762;padding:2px 0;border-top:1px solid #f0f3f1}
.rc-row b{color:#18221d;font-weight:700;display:flex;align-items:center;gap:6px}
.rc-d{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px;line-height:17px}.rc-d.up{background:#e3f3ea;color:#1f8a4c}.rc-d.dn{background:#fbe5e2;color:#c0392b}.rc-d.zero{background:#eef1ef;color:#76807b;font-weight:600}
.rc-stack{display:flex;height:16px;border-radius:8px;overflow:hidden;background:#eef2f0;margin:8px 0 10px;gap:2px}
.rc-stack span{min-width:2px}
.rc-leg{display:grid;grid-template-columns:minmax(max-content,1fr) auto auto;gap:6px 10px;align-items:center;font-size:12px;margin-top:auto}
.rc-leg.d4{grid-template-columns:minmax(max-content,1fr) auto auto auto}
.rc-leg .n{display:flex;align-items:center;gap:7px;color:#42504a;white-space:nowrap}.rc-leg .n .t{white-space:nowrap}
.rc-leg .c{text-align:right;min-width:50px}.rc-leg .c .rc-d{white-space:nowrap}.rc-d.neu{background:#eef1ef;color:#5d6762}.rc-leg .hd{font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#9aa39e;text-align:right}.rc-leg .n i{width:10px;height:10px;border-radius:3px;flex:none}
.rc-leg .v{font-weight:700;color:#18221d;text-align:right}.rc-leg .p{color:#76807b;text-align:right;min-width:42px}
.rc-info{display:inline-flex;flex:none}
.rc-info>button{width:15px;height:15px;border-radius:50%;border:1px solid #b9c2bd;background:#fff;color:#76807b;font:inherit;font-size:10px;font-weight:700;line-height:1;cursor:help;padding:0;display:flex;align-items:center;justify-content:center}
.rc-tip{position:fixed;width:250px;background:#17211c;color:#fff;font-size:11.5px;font-weight:400;line-height:1.45;border-radius:10px;padding:9px 11px;z-index:2000;box-shadow:0 8px 20px rgba(0,0,0,.2);pointer-events:none}
.rc-c.solo .rc-stack{height:44px;border-radius:12px;margin:18px 0 12px}.rc-c.solo .rc-leg{align-content:start;gap:8px 24px;font-size:13px;margin-top:14px}.rc-c.solo .rc-cap{display:block}
.rc-cap{display:none;font-size:12.5px;color:#5d6762;line-height:1.5;margin:0}
.rc-warn{font-size:11.5px;color:#b7791f;margin-top:8px}
`
const PART_COLOR = { net: '#1f5a3d', gst: '#8fb9a2', cancel: '#d9a441', rto: '#c0392b', cir: '#e29b91' }
const DEFS = {
  gst: null,
  rto: 'Return to origin: revenue of shipments that came back to the warehouse undelivered, plus revenue of returned orders (the RTO + returns figure used across the Overview).',
  cir: 'Customer-initiated returns: revenue of orders the customer asked to return. Counted separately from RTO.',
}
const GST_TIP = 'Gross revenue includes GST. This part is what is left after net revenue, cancelled, RTO and returns: GST plus other adjustments. It is not the GST collected, because returned and cancelled revenue carry their own GST.'

// ⓘ with a definition. The tip is position:fixed (placed from the icon), so the card's overflow cannot clip it.
function Info({ text, label }) {
  const [pos, setPos] = useState(null)
  const show = e => { const r = e.currentTarget.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 262)), bottom: window.innerHeight - r.top + 8 }) }
  return (
    <span className="rc-info">
      <button type="button" aria-label={label} onMouseEnter={show} onFocus={show} onMouseLeave={() => setPos(null)} onBlur={() => setPos(null)}>i</button>
      {pos && <span className="rc-tip" role="tooltip" style={{ left: pos.left, bottom: pos.bottom }}>{text}</span>}
    </span>
  )
}

function Pill({ value, lowerIsBetter, unit, neutral }) {
  const v = deltaView(value, { lowerIsBetter, unit })
  if (!v) return null
  return <span className={`rc-d ${v.zero ? 'zero' : neutral ? 'neu' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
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
      <div className="rc-row"><span>{pace.prevMonthLabel} total</span><b>{pace.lastTotal != null ? fmt(pace.lastTotal) : <span style={{ color: '#9aa39e', fontWeight: 500 }}>{loadingLast ? '…' : '—'}</span>}</b></div>
      <div className="rc-row"><span>Projected vs {pace.prevMonthShort}</span><b>{pace.vsLast != null ? <Pill value={pace.vsLast} /> : <span style={{ color: '#9aa39e', fontWeight: 500 }}>{loadingLast ? '…' : '—'}</span>}</b></div>
      <div className="rc-row"><span title={pace.atPoint != null ? `${pace.prevMonthShort} at this point: ${fmt(pace.atPoint)}` : undefined}>vs {pace.prevMonthShort} at this point</span><b>{pace.vsAtPoint != null ? <Pill value={pace.vsAtPoint} /> : <span style={{ color: '#9aa39e', fontWeight: 500 }}>—</span>}</b></div>
      <div className="rc-row"><span>Daily run-rate</span><b>{fmt(pace.runRate)} / day</b></div>
    </div>
  )
}

const LOWER_BETTER = { cancel: true, rto: true, cir: true }

function BreakdownCard({ b, solo, changes }) {
  const ref = useRef(null)
  const legRef = useRef(null)
  const [cw, setCw] = useState(400)
  const [failW, setFailW] = useState(null) // card width at which the 4-column legend did not fit in full; retried once the card is wider
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setCw(Math.round(e.contentRect.width))); ro.observe(el); return () => ro.disconnect() }, [])
  const lost = b.parts.filter(p => ['cancel', 'rto', 'cir'].includes(p.key)).reduce((s, p) => s + p.pct, 0)
  const showD = !!changes && cw >= 300 && (failW == null || cw > failW)
  // Labels are never cut: the share-change column is shown only when every label fits in full.
  useLayoutEffect(() => { const el = legRef.current; if (showD && el && el.scrollWidth > el.clientWidth + 1) setFailW(cw) }, [showD, cw, changes, b])
  return (
    <div className={`rc-c${solo ? ' solo' : ''}`} ref={ref}>
      <div className="rc-h"><h3>Where gross revenue goes</h3><span className="s">of {fmt(b.gross)}</span></div>
      <div className="rc-stack" role="img" aria-label="Gross revenue split">
        {b.parts.map(p => p.value > 0 && <span key={p.key} style={{ width: `${p.pct}%`, background: PART_COLOR[p.key] }} title={`${p.label} ${fmt(p.value)}`} />)}
      </div>
      <div className="rc-cap">{b.parts[0].pct.toFixed(1)}% of gross revenue ends up as net revenue. Cancellations, RTO and customer-initiated returns take {lost.toFixed(1)}%.</div>
      <div className={`rc-leg${showD ? ' d4' : ''}`} ref={legRef}>
        {showD && <><span /><span /><span className="hd">share</span><span className="hd" title="Change in share of gross vs the previous period, in percentage points">vs prev</span></>}
        {b.parts.map(p => (
          <div key={p.key} style={{ display: 'contents' }}>
            <span className="n" title={p.label}><i style={{ background: PART_COLOR[p.key] }} /><span className="t">{p.label}</span>
              {p.key === 'gst' && <Info label="What is GST and adjustments?" text={GST_TIP} />}
              {DEFS[p.key] && <Info label={`What is ${p.label}?`} text={DEFS[p.key]} />}
            </span>
            <span className="v">{fmt(p.value)}</span><span className="p">{p.pct.toFixed(1)}%</span>
            {showD && <span className="c">{changes[p.key] != null ? <Pill value={changes[p.key]} unit="pts" lowerIsBetter={!!LOWER_BETTER[p.key]} neutral={p.key === 'gst'} /> : null}</span>}
          </div>
        ))}
      </div>
      {b.negativeBalance && <div className="rc-warn">Cancelled, RTO and returns add up to more than gross minus net; check the source figures.</div>}
    </div>
  )
}

export default function RightColumn({ data, rows, filters, prevLoaders }) {
  const today = todayIST()
  const applies = paceApplies(filters?.start, filters?.end, today)
  const pm = applies ? prevMonthOf(filters.start) : null
  const last = useLastMonth(applies, pm?.start, pm?.end)
  const pace = applies ? monthPace({ start: filters.start, end: filters.end, rows, today, totalRev: data.totalRev, momRev: data.momRev, lastTotal: last?.total, lastDaily: last?.daily }) : null
  const b = grossBreakdown(data)
  const { prev } = useSalesPrev(data, filters, prevLoaders) // same request as the Sales trend; all-or-none: nothing here if it fails
  const changes = shareChanges(b.parts, prev?.parts)
  return (
    <div className="rc">
      <style>{CSS}</style>
      {pace && <MonthPaceCard pace={pace} loadingLast={!last} />}
      <BreakdownCard b={b} solo={!pace} changes={changes} />
    </div>
  )
}
