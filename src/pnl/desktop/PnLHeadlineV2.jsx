import { useMemo, useState } from 'react'
import { fmt } from '../../overview/desktop/money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { groupHeroTrend } from '../../overview/overviewMetrics.js'
import { istTodayStr } from '../../shell/partialDay.js'
import { Chart } from '../../overview/desktop/SalesTrend.jsx'
import { EstimatedPill } from '../../shell/EstimatePieces.jsx'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { Delta, Seg } from '../../sales/desktop/ui.jsx'
import { useViewportWidth } from '../../responsive/useBreakpoint.js'

const CSS = `
.pv2 .hc{display:flex;flex-direction:column;gap:0}
.pv2 .hc .top{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;flex-wrap:wrap}
.pv2 .hc .lab{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#1f5a3d;display:flex;gap:6px;align-items:center}
.pv2 .hc .estd{font-size:11.5px;color:#76807b;background:#f1f4f2;border-radius:999px;padding:2px 9px;white-space:nowrap}.pv2 .hc .big{display:flex;align-items:center;gap:12px;margin-top:6px}.pv2 .hc .big b{font-size:clamp(34px,2.6vw,44px);font-weight:700;letter-spacing:-.03em;line-height:1.05;white-space:nowrap}
.pv2 .hc .ctx{margin-top:8px;font-size:13px;color:#76807b}
.pv2 .hc .room{background:#f6f8f7;border-radius:12px;padding:10px 14px;min-width:300px;flex:0 1 clamp(360px,41vw,570px)}
.pv2 .hc .room .h{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.pv2 .hc .room .h span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;display:inline-flex;gap:6px;align-items:center}
.pv2 .hc .room .h b{font-size:22px;letter-spacing:-.02em;white-space:nowrap}
.pv2 .hc .room.good .h b{color:#1f8a4c}.pv2 .hc .room.warn .h b{color:#b7791f}.pv2 .hc .room.bad .h b{color:#c0392b}
.pv2 .hc .rbar{height:10px;background:#e3e9e5;border-radius:6px;position:relative;margin:8px 0 6px}.pv2 .hc .rbar i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:#1f5a3d}.pv2 .hc .rbar u{position:absolute;top:-4px;bottom:-4px;width:2px;background:#18221d}
.pv2 .hc .room.warn .rbar i{background:#b7791f}.pv2 .hc .room.bad .rbar i{background:#c0392b}
.pv2 .hc .room .pl{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;color:#76807b;flex-wrap:wrap}
.pv2 .hc .room .sn{font-size:11px;color:#4d5953;margin-top:3px;line-height:1.3}
.pv2 .hc .room .rn{font-size:11px;color:#76807b;margin-top:3px;line-height:1.3}
.pv2 .hc .kpis{display:grid;margin-top:8px;overflow-x:auto;scrollbar-width:thin}
.pv2 .hc .kpi{font:inherit;text-align:left;background:none;border:0;border-left:1px solid #e6ebe8;padding:2px 10px 6px 16px;cursor:pointer;min-width:0;position:relative;color:inherit}
.pv2 .hc .kpi:first-child{border-left:0;padding-left:0}
.pv2 .hc .kpi.static{cursor:default}
.pv2 .hc .kpi .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;display:flex;gap:6px;align-items:flex-start;white-space:normal;line-height:1.2}
@media (max-width:1339px){.pv2 .hc .kpi .l{min-height:27px}}
.pv2 .hc .kpi .v{font-size:clamp(20px,1.6vw,24px);font-weight:700;letter-spacing:-.02em;margin-top:4px;white-space:nowrap;display:flex;gap:6px;align-items:baseline}
.pv2 .hc .kpi .v.na{font-size:14px;font-weight:600;color:#76807b;letter-spacing:0;min-height:29px;align-items:center}
.pv2 .hc .kpi .vr{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;margin-top:4px}.pv2 .hc .kpi .vr .v{margin-top:0}
.pv2 .hc .kpi .f{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;margin-top:4px;font-size:12px;color:#76807b}.pv2 .hc .kpi .f:empty{display:none}.pv2 .hc .kpi .f>span:not(.dl){white-space:normal;min-width:0}
.pv2 .hc .kpi[aria-pressed=true] .l{color:#1f5a3d}.pv2 .hc .kpi[aria-pressed=true]:after{content:'';position:absolute;left:18px;bottom:0;width:34px;height:3px;border-radius:3px;background:#1f5a3d}.pv2 .hc .kpi:first-child[aria-pressed=true]:after{left:0}
.pv2 .hc .cl{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:6px;font-size:12px;color:#76807b}.pv2 .hc .cl b{color:#1f5a3d}
.pv2 .hc .cl select{font:inherit;font-size:12.5px;font-weight:600;color:#18221d;border:0;background:none;cursor:pointer}
.pv2 .hc .leg{display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:11.5px;color:#76807b;margin-top:4px}
.pv2 .hc .leg i{display:inline-block;width:18px;height:0;border-top:2.5px solid #1f5a3d;vertical-align:middle;margin-right:6px}.pv2 .hc .leg i.p{border-top:2px dashed #9aa39e}
.pv2 .hc .leg .sp{flex:1}.pv2 .hc .leg .dot{width:8px;height:8px;border-radius:50%;display:inline-block;margin-right:6px}
.pv2 .hc .banner{font-size:11.5px;color:#9a6a12;background:none;padding:0;margin-bottom:8px}
.pv2 .br{overflow-x:auto}.pv2 .br .cols{display:flex;align-items:stretch;gap:6px;margin-top:34px;min-width:720px}
.pv2 .br .col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;text-align:center}
.pv2 .br .col.minor{flex:0 0 46px}
.pv2 .br .plot{position:relative;height:170px;width:100%}
.pv2 .br .bar{position:absolute;left:50%;width:min(72%,64px);transform:translateX(-50%);border-radius:4px;min-height:3px}
.pv2 .br .bar.total{background:#1f5a3d}.pv2 .br .bar.mid{background:#4f9a73}.pv2 .br .bar.cost{background:#c9826f;border:0}.pv2 .br .bar.cm2{background:#1f8a4c}.pv2 .br .bar.neg{background:#c0392b}
.pv2 .br .col.minor .bar{width:40%;background:#9bbfae}
.pv2 .br .val{position:absolute;left:-6px;right:-6px;text-align:center;font-size:12.5px;font-weight:700;white-space:nowrap;transform:translateY(-100%);padding-bottom:3px}
.pv2 .br .lb{width:100%;margin-top:8px;flex:1 1 auto;background:#eef1ef;border-radius:8px;padding:6px 4px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:3px;text-align:center;min-width:0}
.pv2 .br .nm{font-size:12px;font-weight:700;display:flex;gap:4px;align-items:center;justify-content:center;flex-wrap:nowrap;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.pv2 .br .sb{font-size:11px;color:#76807b;line-height:1.3;overflow-wrap:anywhere;text-align:center;min-height:14px}
.pv2 .br .ch{display:flex;justify-content:center;min-height:16px}
.pv2 .br .fn{font-size:11.5px;color:#76807b;margin-top:12px}
.pv2 .br .bar.has-tip{cursor:pointer}
.pv2 .br .bar-tip{display:none;position:absolute;left:50%;top:0;transform:translate(-50%,calc(-100% - 8px));background:#18221d;color:#fff;border-radius:10px;padding:8px 10px;font-size:12px;white-space:nowrap;z-index:40;box-shadow:0 8px 24px rgba(0,0,0,.25)}
.pv2 .br .bar.has-tip:hover .bar-tip{display:block}
.pv2 .br .bt-row{display:flex;gap:16px;justify-content:space-between;align-items:center;padding:2px 0;color:#d7ddd9}
.pv2 .br .bt-row.bold{color:#fff;font-weight:700;border-top:1px solid rgba(255,255,255,.2);margin-top:3px;padding-top:5px}
.pv2 .br .bt-pct{color:#9aa39d;font-weight:400}
`

const signedNum = v => (v == null ? null : v)

function RoomBox({ room, note }) {
  if (!room || room.mode === 'none') return null
  const tone = room.tone || 'good'
  let head = null, body = null
  if (room.mode === 'ads') {
    const hr = room.headroom
    const fill = Math.max(0, Math.min(100, (room.roas / (room.breakeven * 2)) * 100))
    head = <b>{hr < 0 ? `${Math.abs(Math.round(hr))}% below breakeven` : `${Math.round(hr)}% headroom`}</b>
    body = <>
      <div className="rbar" role="img" aria-label={`ROAS ${room.roas.toFixed(2)}x against breakeven ${room.breakeven.toFixed(2)}x`}><i style={{ width: `${fill}%` }} /><u style={{ left: '50%' }} /></div>
      <div className="pl"><span>{`ROAS ${room.roas.toFixed(2)}x`}</span><span>{`breakeven ${room.breakeven.toFixed(2)}x`}</span></div>
      <div className="sn">{`Ads use ${Math.round(room.adsUse)}% of CM1. If ROAS falls below ${room.breakeven.toFixed(2)}x, CM2 turns negative.`}</div>
    </>
  } else if (room.mode === 'nobe') {
    head = <b>No breakeven</b>
    body = <div className="sn">{room.text}</div>
  } else if (room.mode === 'cm1') {
    head = <b>{`${room.gap >= 0 ? '+' : '−'}${Math.abs(room.gap).toFixed(1)} pt`}</b>
    const fill = Math.max(0, Math.min(100, (room.cm1Pct / (room.bar * 2 || 1)) * 100))
    body = <>
      <div className="rbar"><i style={{ width: `${fill}%` }} /><u style={{ left: '50%' }} /></div>
      <div className="sn">{`CM1 ${room.cm1Pct.toFixed(1)}% vs ${room.bar}% bar`}</div>
    </>
  }
  return (
    <div className={`room ${tone}`}>
      <div className="h"><span>Room for ads <Info label="What is Room for ads?" text="How far ROAS can fall before CM2 (profit after ads) turns negative. Breakeven ROAS = gross ex GST of the products with a cost ÷ their CM1." /></span>{head}</div>
      {body}
      {note && <div className="rn">{note}</div>}
    </div>
  )
}

export default function PnLHeadlineV2({ h }) {
  const [sel, setSel] = useState('gross')
  const [grp, setGrp] = useState('daily')
  const vw = useViewportWidth()
  const crows = h.chart?.rows
  const series = useMemo(() => groupHeroTrend((crows || []).map(r => ({
    date: r.date, revenue: r.gross ?? 0, netRevenue: r.net ?? 0, units: 0, orders: 0,
    prevRevenue: r.prevGross ?? null, prevNetRevenue: r.prevNet ?? null,
  })), grp), [crows, grp])
  const metric = sel === 'net'
    ? { key: 'net', label: 'Net revenue', cur: r => r.netRevenue, prev: r => r.prevNetRevenue ?? null, fmt, axis: fmt }
    : { key: 'gross', label: 'Gross revenue', cur: r => r.revenue, prev: r => r.prevRevenue, fmt, axis: fmt }
  const curVals = series.map(metric.cur)
  // Round 5 item 6: today (IST) is a partial day: drawn with the estimated-days pattern, left out of best / lowest / average.
  const partialLast = grp === 'daily' && series.length > 1 && series.at(-1)?.date === istTodayStr()
  const valid = (partialLast ? curVals.slice(0, -1) : curVals).map((v, i) => [v, i]).filter(([v]) => v != null)
  const avg = valid.length ? valid.reduce((s, [v]) => s + v, 0) / valid.length : 0
  const best = grp === 'daily' && valid.length > 2 ? valid.reduce((a, b) => (b[0] > a[0] ? b : a)) : null
  const low = grp === 'daily' && valid.length > 2 ? valid.reduce((a, b) => (b[0] < a[0] ? b : a)) : null
  const dayName = i => fmtDateRangeHuman(series[i].date, series[i].date, { withYear: false })
  const marks = {
    best: best && avg > 0 && best[0] > avg * 1.25 ? { i: best[1], pct: (best[0] / avg - 1) * 100, title: `${dayName(best[1])} best day` } : null,
    low: low && avg > 0 && low[0] < avg * 0.75 ? { i: low[1], pct: (low[0] / avg - 1) * 100, title: `${dayName(low[1])} lowest day` } : null,
  }
  const signed = p => `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p))}%`
  const kpis = h.kpis || []
  return (
    <section className="card hc" aria-label="P&L headline">
      <style>{`${INFO_CSS}${CSS}`}</style>
      {h.banner && <div className="banner" role="status">{h.banner}</div>}
      <div className="top">
        <div style={{ minWidth: 0 }}>
          <div className="lab">{h.label} {h.tip && <Info label={`What is ${h.label}?`} text={h.tip} />}</div>
          <div className="big"><b>{fmt(h.gross)}</b><Delta value={signedNum(h.grossChange)} neutral={!!h.grossNeutral || h.estDays > 0} />{h.estDays > 0 && <><EstimatedPill days={h.estDays} note={h.estTip} /></>}</div>
          {h.ctx && <div className="ctx">{h.ctx}</div>}
        </div>
        <RoomBox room={h.room} note={h.roomNote} />
      </div>
      <div className="kpis" role="group" aria-label="Click Net revenue to chart it" style={{ gridTemplateColumns: `repeat(${Math.max(1, kpis.length)},minmax(0,1fr))` }}>
        {kpis.map(q => {
          const body = <>
            <span className="l">{q.label}{q.tip && <Info label={`What is ${q.label}?`} text={q.tip} />}</span>
            {q.na ? <span className="v na">{q.naText || 'Not available'}</span> : <span className="vr"><span className="v">{q.value}</span>{q.change != null && <Delta value={q.change} lowerIsBetter={!!q.inverse} unit={q.unit === 'pt' ? 'pts' : undefined} neutral={!!q.neutral} />}</span>}
            <span className="f">{q.subNode || (q.sub ? <span>{q.sub}</span> : null)}</span>
          </>
          return q.key === 'net' && q.chartable !== false
            ? <div key={q.key} role="button" tabIndex={0} className="kpi" aria-pressed={sel === 'net'} onClick={() => setSel(sel === 'net' ? 'gross' : 'net')} onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSel(sel === 'net' ? 'gross' : 'net') } }}>{body}</div>
            : <div key={q.key} className="kpi static" title="Shown for the whole range">{body}</div>
        })}
      </div>
      <div className="cl">
        <span>Charting <b>{sel === 'net' ? 'net revenue' : 'gross revenue incl. GST'}</b> · click Net revenue above to chart it</span>
        <select aria-label="Group the chart by" value={grp} onChange={e => setGrp(e.target.value)}>
          <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select>
      </div>
      <Chart rows={series} metric={metric} groupBy={grp} partialLast={partialLast} height={vw >= 1440 ? 230 : 156} shade={false} marks={marks} estFrom={h.estDays > 0 ? series.length - h.estDays : null} />
      <div className="leg">
        <span><i />{h.chart?.curLabel}</span><span><i className="p" />{h.chart?.prevLabel}</span><span className="sp" />
        {marks.best && <span><span className="dot" style={{ background: '#1f8a4c' }} />{dayName(marks.best.i)} best day · {signed(marks.best.pct)} vs average</span>}
        {marks.low && <span><span className="dot" style={{ background: '#c0392b' }} />{dayName(marks.low.i)} lowest · {signed(marks.low.pct)} vs average</span>}
      </div>
    </section>
  )
}

const CN_TIP = 'Offline credit notes, including GST, booked on the credit-note date (they carry no link to the original invoice). Net revenue is ex-GST sales minus ex-GST credit notes, the same figure as Sales and Overview.'
const TIPS = {
  gst: 'Gross minus returns minus net revenue: the GST in what was kept, plus a small reconciliation to the Sales net.',
  returns: "Cancellations + RTO + customer returns, incl. COD cancellations, as ₹ and % of gross. The last 15 days use each SKU's own 30-day rate, because returns take about 2 weeks to post. Same basis as Expected return % on Sales.",
}
const tipFor = s => (typeof s.tip === 'string' ? s.tip : s.key === 'returns' && s.label === 'Credit notes' ? CN_TIP : TIPS[s.key])
// Array tips (per-cost-type breakdown rows, see pnlV2Data.js breakdownTip) render as a hover tooltip
// on the bar itself instead of the (i) click-popover, same dark style as the trend chart's tooltip.
const fmtRs = v => { const a = Math.abs(v); const s = v < 0 ? '−' : ''; if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)}Cr`; if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)}L`; return `${s}₹${Math.round(a).toLocaleString('en-IN')}` }
function BarHoverTip({ rows }) {
  if (!Array.isArray(rows) || !rows.length) return null
  return (
    <div className="bar-tip" role="tooltip">
      {rows.map((r, i) => (
        <div key={i} className={`bt-row${r.bold ? ' bold' : ''}`}>
          <span>{r.label}</span>
          <span>{fmtRs(r.value)}{typeof r.pct === 'number' ? <span className="bt-pct"> · {r.pct.toFixed(1)}% of net</span> : null}</span>
        </div>
      ))}
    </div>
  )
}

export function PnLBridgeV2({ steps, prevLabel, estDays = 0 }) {
  const EST_KEYS = ['gross', 'returns', 'gst', 'net', 'actualNet']
  const [mode, setMode] = useState('rupees')
  const list = steps || []
  const net = list.find(s => s.key === 'net')?.value
  const levels = list.flatMap(s => [s.from ?? 0, s.to ?? s.value ?? 0])
  const mx = Math.max(1, ...levels), mn = Math.min(0, ...levels), span = mx - mn
  const pos = v => ((mx - v) / span) * 100 // % from top of plot
  const label = s => (mode === 'pct' ? (net > 0 ? `${s.value < 0 ? '−' : ''}${Math.abs(s.value / net * 100).toFixed(1)}%` : '—') : (s.value < 0 ? `−${fmt(Math.abs(s.value))}` : fmt(s.value)))
  const PROFIT_KEYS = new Set(['cm2', 'offCm2', 'offCm3', 'offEbitda'])
  const cls = s => (s.kind === 'cost' ? 'cost' : PROFIT_KEYS.has(s.key) ? (s.value < 0 ? 'neg' : 'cm2') : s.key === 'gm' || s.key === 'cm1' ? 'mid' : 'total')
  return (
    <section className="card br" aria-label="Where each rupee goes">
      <style>{`${INFO_CSS}${CSS}`}</style>
      <div className="ct">
        <div><h3>Where each rupee goes</h3><span className="s">gross to profit after ads · ▲/▼ vs {prevLabel || 'previous period'}{estDays > 0 ? ` · revenue changes in grey include ${estDays} estimated day${estDays === 1 ? '' : 's'}` : ''}</span></div>
        <Seg value={mode} onChange={setMode} label="Show as" options={[['rupees', '₹'], ['pct', '% of net']]} />
      </div>
      <div className="cols">
        {list.map(s => {
          const a = Math.max(s.from ?? 0, s.to ?? s.value ?? 0), b = Math.min(s.from ?? 0, s.to ?? s.value ?? 0)
          const topPct = pos(a), hPct = Math.max(0.8, pos(b) - pos(a))
          const hasBarTip = Array.isArray(s.tip) && s.tip.length > 0
          return (
            <div key={s.key} className={`col${s.minor ? ' minor' : ''}`}>
              <div className="plot">
                <div className={`bar ${cls(s)}${hasBarTip ? ' has-tip' : ''}`} style={{ top: `${topPct}%`, height: `${hPct}%` }}>
                  {hasBarTip && <BarHoverTip rows={s.tip} />}
                </div>
                <div className="val" style={{ top: `${topPct}%` }}>{label(s)}</div>
              </div>
              <div className="lb">
                <div className="nm">{s.label}{tipFor(s) && <Info label={`What is ${s.label}?`} text={tipFor(s)} />}</div>
                <div className="sb">{s.sub}</div>
                <div className="ch">{s.change != null && <Delta value={s.change} lowerIsBetter={!!s.inverse} neutral={estDays > 0 && EST_KEYS.includes(s.key)} />}</div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="fn">Returns, COGS, S&amp;D and ad spend: ▼ is good. S&amp;D = shipping, fulfilment, payment gateway and software per unit (rate-card model).</div>
    </section>
  )
}
