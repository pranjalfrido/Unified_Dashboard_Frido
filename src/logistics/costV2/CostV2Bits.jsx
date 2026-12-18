import ScrollTabs from '../../sales/desktop/ScrollTabs.jsx'
import { useEffect, useRef, useState } from 'react'
import { BAR_MAX, BAR_GAP } from '../../shell/seriesPalette.js'
import { COST_RULES } from './costInsightRules.js'
import { niceTicks } from './costTicks.js'


// Spend-by-month chart: stacked bars, plain bars or a line, drawn as SVG so it scales with its card.
// Round axis steps (1, 2, 2.5, 5 × 10ⁿ) from 0 up to the first step at or above the largest value.


// Drawn at its real pixel size (not a scaled viewBox) so a bar is never wider than 34 px and there are at least 12 px between bars.
// Height: 192 px below 1440 px, 240 px from 1440 px.
export function CostChart({ rows, series, mode = 'bar', fmtVal, hi = null }) {
  const boxRef = useRef(null)
  const [tip, setTip] = useState(null) // floating hover detail (never in the page flow)
  const [dim, setDim] = useState({ w: 1000, vw: typeof window === 'undefined' ? 1440 : window.innerWidth })
  useEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const read = () => setDim(d => { const w = Math.round(el.getBoundingClientRect().width) || 1000, vw = window.innerWidth; return d.w === w && d.vw === vw ? d : { w, vw } })
    read()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null
    ro?.observe(el); window.addEventListener('resize', read)
    return () => { ro?.disconnect(); window.removeEventListener('resize', read) }
  }, [rows.length])
  const W = dim.w, H = dim.vw >= 1440 ? 240 : 176, L = 64, R = 8, T = 22, B = 26
  if (!rows.length) return <div className="xgc-note">No months to draw.</div>
  const tot = r => (mode === 'stack' ? series.reduce((s, k) => s + (r[k.key] || 0), 0) : (r[series[0].key] || 0))
  const ticks = niceTicks(Math.max(...rows.map(tot), 1))
  const max = ticks[ticks.length - 1]
  const iw = W - L - R, ih = H - T - B, slot = iw / rows.length
  const y = v => T + ih - (v / max) * ih
  const showTip = (e, head, val) => { const r = e.currentTarget.ownerSVGElement.parentElement.getBoundingClientRect(); setTip({ x: Math.min(Math.max(e.clientX - r.left + 12, 4), Math.max(4, W - 190)), y: Math.max(e.clientY - r.top - 44, 2), head, val }) }
  return (
    <div ref={boxRef} className="xgc-chartbox" style={{ width: '100%', height: H, position: 'relative' }} onMouseLeave={() => setTip(null)}>
    <svg className="xgc-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="monthly chart">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eef1ef" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#76807b">{fmtVal(t)}</text>
        </g>
      ))}
      {mode === 'line' && (() => {
        const k = series[0]
        const pts = rows.map((r, i) => [L + slot * i + slot / 2, y(r[k.key] || 0)])
        return (
          <g>
            <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke={k.color} strokeWidth="2.5" strokeLinejoin="round" />
            {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill={k.color} onMouseMove={e => showTip(e, rows[i].label, fmtVal(rows[i][k.key] || 0))} />)}
          </g>
        )
      })()}
      {mode !== 'line' && rows.map((r, i) => {
        const bw = Math.max(4, Math.min(BAR_MAX, slot - BAR_GAP)), x = L + slot * i + (slot - bw) / 2
        let acc = 0
        const parts = mode === 'stack' ? series : [series[0]]
        return (
          <g key={r.raw || r.label}>
            {parts.map(k => {
              const v = r[k.key] || 0, y0 = y(acc), y1 = y(acc + v)
              acc += v
              const dim = hi && hi !== k.key && mode === 'stack'
              return <rect key={k.key} x={x} y={y1} width={bw} height={Math.max(y0 - y1, 0)} fill={k.color} opacity={dim ? 0.35 : 1} rx={mode === 'bar' ? 3 : 0} onMouseMove={e => showTip(e, `${r.label} · ${k.label}`, fmtVal(v))} />
            })}
          </g>
        )
      })}
      {mode !== 'line' && rows.map((r, i) => <text key={`v${i}`} x={L + slot * i + slot / 2} y={y(tot(r)) - 5} textAnchor="middle" fontSize="11" fontWeight="600" fill="#18221d">{fmtVal(tot(r))}</text>)}
      {mode === 'line' && rows.map((r, i) => <text key={`v${i}`} x={L + slot * i + slot / 2} y={y(r[series[0].key] || 0) - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill="#18221d">{fmtVal(r[series[0].key] || 0)}</text>)}
      {rows.map((r, i) => <text key={i} x={L + slot * i + slot / 2} y={H - 9} textAnchor="middle" fontSize="11.5" fill="#76807b">{r.label}</text>)}
    </svg>
    {tip && <div className="xgc-tip" style={{ left: tip.x, top: tip.y }}><span>{tip.head}</span><b>{tip.val}</b></div>}
    </div>
  )
}

// Flat green fill in place of the theme's bar gradient (same props as BarGradient).
export function FlatBar({ id, horizontal = false }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2={horizontal ? '1' : '0'} y2={horizontal ? '0' : '1'}>
        <stop offset="0%" stopColor="#1f5a3d" /><stop offset="100%" stopColor="#1f5a3d" />
      </linearGradient>
    </defs>
  )
}

const WINDOWS = [[3, '3M'], [6, '6M'], [12, '12M'], [999, 'All']]

// Headline: big number + change, context, split box on the right, KPI row (some switch the chart), chart.
// kpis[i].chart = { rows, series, mode, fmtVal, caption } makes that KPI a button that switches the chart to it.
export function CostHeadline({ eyebrow, value, delta, context, boxTitle, boxTotal, parts, kpis, chart }) {
  const [sel, setSel] = useState(null)
  const [win, setWin] = useState(6)
  const k = kpis.find(x => x.id === sel)
  const c = k?.chart || chart
  const rows = win >= 999 ? c.rows : c.rows.slice(-win)
  const sum = parts.reduce((s, p) => s + p.value, 0)
  return (
    <section className="xgc-card xgc-sec" data-testid="cost-headline">
      <div className="xgc-hero">
        <div>
          <div className="xgc-eye">{eyebrow}</div>
          <div className="xgc-big">
            <span>{value}</span>
            {delta && <span className={`xgc-chip ${delta.good ? 'good' : 'bad'}`}>{delta.up ? '▲' : '▼'} {Math.abs(delta.pct).toFixed(1)}% {delta.note}</span>}
          </div>
          <div className="xgc-ctx">{context}</div>
        </div>
        <div className="xgc-box">
          <div className="xgc-bt"><span className="xgc-eye">{boxTitle}</span><span className="xgc-tot">{boxTotal}</span></div>
          <div className="xgc-sbar">{parts.map(p => <span key={p.label} style={{ width: `${sum ? (p.value / sum) * 100 : 0}%`, background: p.color }} />)}</div>
          <div className="xgc-sleg">{parts.map(p => <span key={p.label}><i className="xgc-sw" style={{ background: p.color }} />{p.label}<b>{p.text}</b></span>)}</div>
        </div>
      </div>
      <div className="xgc-kpis" style={{ gridTemplateColumns: `repeat(${kpis.length},minmax(0,1fr))` }}>
        {kpis.map(x => {
          const click = !!x.chart
          const on = click && sel === x.id
          const toggle = () => setSel(on ? null : x.id)
          return (
            <div key={x.id} className={`xgc-kpi${on ? ' sel' : ''}`} {...(click ? { role: 'button', tabIndex: 0, 'aria-pressed': on, onClick: toggle, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } } } : {})}>
              <div className="xgc-eye" title={x.label}>{x.label}{x.info && <span className="xgc-info" title={x.info}>i</span>}</div>
              <div className="xgc-kv">{x.value}</div>
              <div className="xgc-kf" title={x.sub}>{x.sub}</div>
            </div>
          )
        })}
      </div>
      <div className="xgc-chcap">
        <span><b>{c.caption}</b></span>
        <span className="xgc-tg" role="group" aria-label="chart range">
          {WINDOWS.map(([n, l]) => <button key={n} className={win === n ? 'on' : ''} onClick={() => setWin(n)}>{l}</button>)}
        </span>
      </div>
      <CostChart rows={rows} series={c.series} mode={c.mode} fmtVal={c.fmtVal} hi={k?.hi || null} />
      {c.legend && <div className="xgc-sleg" style={{ marginTop: 2 }}>{c.series.map(s => <span key={s.key}><i className="xgc-sw" style={{ background: s.color }} />{s.label}</span>)}</div>}
    </section>
  )
}

// One quiet line of labelled chips (red / green label only). In-card use reserves two lines so side-by-side cards line up.
// In-card "What this says" box, the same look as Performance's insight box. `pair` reserves the same height in side-by-side cards.
export function CostCallout({ lines, max = COST_RULES.calloutLines, title = 'What this says', pair = false }) {
  const L = lines || []
  if (!L.length) return null
  return (
    <div className={`xgc-ins${pair ? ' pair' : ''}`} role="note" aria-label={title} data-testid="cost-callout">
      <div className="xgc-it">{title}</div>
      {L.slice(0, max).map((l, i) => <div key={i} className="xgc-il"><i className={`xgc-dot ${l.kind}`} /><span>{l.text}</span></div>)}
    </div>
  )
}

export function CostSay({ title = 'What this says', sub, lines }) {
  if (!lines?.length) return null
  return (
    <section className="xgc-card xgc-say" data-testid="cost-say">
      <h3>{title}{sub && <span>{sub}</span>}</h3>
      <div className="xgc-ins">
        <div className="xgc-it">Highlights</div>
        {lines.map((l, i) => <div key={i} className="xgc-il"><i className={`xgc-dot ${l.kind}`} /><span>{l.text}</span></div>)}
      </div>
    </section>
  )
}

// Partner table with a Total row. cols: [{key,label,render(row)}]; the first column is the name.
export function CostPartnerTable({ title, sub, cols, rows, total, onRow, shareKey = 'share', name, callout, nameLabel = 'Partner', shareLabel = 'Share', totalLabel = 'Total' }) {
  if (!rows?.length) return null
  const maxShare = Math.max(...rows.map(r => r[shareKey] || 0), 1)
  return (
    <section className="xgc-card xgc-sec">
      <div className="xgc-pth"><h3>{title}</h3><span>{sub}</span></div>
      {callout && <CostCallout lines={callout} />}
      <div className="xgc-tw">
        <table className="xgc-pt">
          <thead>
            {cols.some(c => c.group) && (
              <tr className="xgc-gh"><th /><th />{cols.reduce((a, c) => { const g = c.group || ''; if (a.length && a[a.length - 1].g === g) a[a.length - 1].n++; else a.push({ g, n: 1 }); return a }, []).map((g, i) => <th key={i} colSpan={g.n}>{g.g}</th>)}</tr>
            )}
            <tr><th>{nameLabel}</th><th title="Share of the total spend">{shareLabel}</th>{cols.map(c => <th key={c.key} title={c.title || c.label}>{c.label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} {...(onRow ? { role: 'button', tabIndex: 0, onClick: () => onRow(r), onKeyDown: e => { if (e.key === 'Enter') onRow(r) } } : {})}>
                <td><span className="xgc-nm">{name ? name(r) : r.key}</span></td>
                <td><span className="xgc-sh"><span style={{ width: Math.max(2, ((r[shareKey] || 0) / maxShare) * 70) }} />{(r[shareKey] || 0).toFixed(1)}%</span></td>
                {cols.map(c => <td key={c.key}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
          {total && <tfoot><tr><td>{totalLabel}</td><td>100%</td>{cols.map(c => <td key={c.key}>{total[c.key] ?? ''}</td>)}</tr></tfoot>}
        </table>
      </div>
    </section>
  )
}

export function CostSkeleton() {
  return (
    <div className="xgc-body" aria-busy="true" data-testid="cost-skeleton">
      <section className="xgc-card"><div className="xgc-skel" style={{ height: 150 }} /><div className="xgc-skel" style={{ height: 60, marginTop: 20 }} /><div className="xgc-skel" style={{ height: 240, marginTop: 20 }} /></section>
      <section className="xgc-card"><div className="xgc-skel" style={{ height: 220 }} /></section>
    </div>
  )
}

export function CostError({ message, onRetry }) {
  return (
    <div className="xgc-body"><section className="xgc-card xgc-err" role="alert">
      <b>Cost analytics could not load</b>
      <span className="xgc-ctx" style={{ margin: 0 }}>{message}</span>
      {onRetry && <button onClick={onRetry}>Try again</button>}
    </section></div>
  )
}

export function CostStrip({ scopes, scope, onScope, filterCount, loading, onAlloc, onCn, left, right }) {
  // same pill tabs + strip as every other page (Sales, Ads, Performance)
  const ctl = (
    <>
      {left}
      {loading && <span className="xgc-load"><i />Reloading…</span>}
      {scope !== 'all' && filterCount > 0 && <span className="xgc-fchip">{filterCount} filter{filterCount === 1 ? '' : 's'}</span>}
      {scope === 'all' && onCn && <button className="xgc-btn" onClick={onCn}>₹ CN received</button>}
      {scope === 'b2c' && onAlloc && <button className="xgc-btn" onClick={onAlloc}>Allocation ›</button>}
      {right}
    </>
  )
  return (
    <ScrollTabs activeKey={scope} right={ctl}>
      {scopes.map(s => <button key={s.id} type="button" role="tab" aria-selected={scope === s.id} className={`stab${scope === s.id ? ' active' : ''}`} onClick={() => onScope(s.id)} title={s.hint}>{s.label}</button>)}
    </ScrollTabs>
  )
}
