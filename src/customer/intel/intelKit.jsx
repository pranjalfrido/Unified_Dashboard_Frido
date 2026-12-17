/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList } from 'recharts'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import { chg } from './intelModel.js'
import { SERIES as PALETTE, BAR_MAX, kGap } from '../../shell/seriesPalette.js'

export const G = { g: '#1f5a3d', g2: '#2f7a55', g3: '#5e9a78', g4: '#a8c9b3', g5: '#c4dccd', bad: '#b5483b', watch: '#c9826f', l2: PALETTE[2] }   // l2 = second series (line over bars), palette order
export const SERIES = [G.g, G.g2, G.g3, G.g4, G.g5]

// `**x**` → <b>x</b>
export function Rich({ text }) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((s, i) => (s.startsWith('**') ? <b key={i}>{s.slice(2, -2)}</b> : <span key={i}>{s}</span>))
}

export function Info({ text, label }) { return text ? <InfoPopover text={text} label={label || 'Definition'} /> : null }

// ▲/▼ change chip. `low` = lower is better. pts = change in percentage points instead of %. Hidden when there is no previous value.
export function Delta({ cur, prev, low = false, pts = false }) {
  if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev)) return null
  const v = pts ? cur - prev : chg(cur, prev)
  if (v == null) return null
  if (!pts && Math.abs(v) >= 999) return null
  const flat = Math.abs(v).toFixed(1) === '0.0'
  const good = low ? v < 0 : v > 0
  return <span className={`xu-delta ${flat ? 'nu' : good ? 'good' : 'bad'}`}>{v >= 0 ? '▲' : '▼'} {Math.abs(v).toFixed(1)}{pts ? ' pts' : '%'}</span>
}

export function Card({ title, sub, ctl, children, className = '', info }) {
  return (
    <section className={`xu-card ${className}`}>
      {(title || ctl) && <div className="xu-ct"><div><h3>{title}</h3>{info && <Info text={info} label={`About ${title}`} />}{sub && <span className="s">{sub}</span>}</div>{ctl && <div className="xu-ctl">{ctl}</div>}</div>}
      {children}
    </section>
  )
}

export function Seg({ value, options, onChange, label }) {
  return (
    <span className="xu-seg" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  )
}

export const GranSeg = ({ value, onChange }) => <Seg value={value} onChange={onChange} label="Granularity" options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]} />

export function Spark({ vals, color = G.g }) {
  if (!vals || vals.length < 2) return <svg viewBox="0 0 300 50" />
  const W = 300, H = 50, mn = Math.min(...vals), mx = Math.max(...vals), rg = mx - mn || 1
  const x = i => (i / (vals.length - 1)) * W, y = v => H - 3 - ((v - mn) / rg) * (H - 8)
  const pts = vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  const id = `xus${Math.abs(vals.length * 31 + Math.round(vals[0] || 0)) % 9973}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".25" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`M ${pts.replace(/ /g, ' L ')} L ${W},${H} L 0,${H} Z`} fill={`url(#${id})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

// A KPI in a headline row: label + ⓘ, value, change chip, one-line sub. `onClick` makes it switch the headline chart.
export function Tile({ label, info, value, delta, sub, sel, onClick }) {
  // a div with button semantics: the ⓘ inside is itself a button, which cannot sit inside a <button>
  const act = onClick ? { role: 'button', tabIndex: 0, onClick, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }, 'aria-pressed': !!sel } : {}
  return (
    <div className={`xu-kpi${onClick ? ' clk' : ''}${sel ? ' sel' : ''}`} title={label} {...act}>
      <span className="xu-kl">{label}{info && <span onClick={e => e.stopPropagation()}><Info text={info} label={`About ${label}`} /></span>}</span>
      <span className="xu-kv">{value}</span>
      <span className="xu-kf">{delta}{sub && <span>{sub}</span>}</span>
    </div>
  )
}

export function Group({ title, children, n }) {
  return (<>{title ? <div className="xu-grp"><span>{title}</span></div> : <div className="xu-gdiv" />}<div className="xu-krow" style={{ '--n': n || (Array.isArray(children) ? children.filter(Boolean).length : 1) }}>{children}</div></>)
}

export function SplitBox({ title, total, rows }) {
  const sum = rows.reduce((s, r) => s + (r.value || 0), 0) || 1
  return (
    <div className="xu-split">
      <div className="t"><span>{title}</span><b>{total}</b></div>
      <div className="xu-sbar" aria-hidden="true">{rows.map((r, i) => <i key={i} style={{ width: `${(r.value || 0) / sum * 100}%`, background: r.color }} />)}</div>
      {rows.map((r, i) => <div className="r" key={i}><span><i style={{ background: r.color }} />{r.label}</span><b>{r.text ?? `${((r.value || 0) / sum * 100).toFixed(1)}%`}</b></div>)}
    </div>
  )
}

// In-card callout chips (mockup .xg-co): a bold label, then the number. Renders nothing when there is nothing to say.
export function Chips({ items }) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return null
  return <div className="xu-co">{list.map(c => <span key={c.label} className={`xu-cl ${c.tone || 'watch'}`}><em>{c.label}</em>{c.text}</span>)}</div>
}

export function Stands({ lines, sub, title = 'What stands out' }) {
  if (!lines?.length) return null
  // even 2-column grid: with an odd count (3, 5) the lowest-priority line is dropped (lines arrive in rule priority order); one line stays full width
  if (lines.length > 1 && lines.length % 2) lines = lines.slice(0, -1)
  return (
    <section className="xu-card xu-stands" aria-label={title}>
      <div className="xu-ct"><div><h3>{title}</h3>{sub && <span className="s">{sub}</span>}</div></div>
      <div className="xu-ins-g">{lines.map(l => <div key={l.id} className={`xu-ins ${l.tone === 'good' ? 'good' : l.tone === 'watch' ? 'watch' : 'bad'}`}><i /><span><Rich text={l.text} /></span></div>)}</div>
    </section>
  )
}

export function Legend({ items }) {
  return <div className="xu-leg">{items.map(it => <span key={it.name} style={{ '--c': it.color }}><i className={it.type === 'line' ? 'l' : it.type === 'dash' ? 'd' : 'b'} />{it.name}</span>)}</div>
}

// Bars + lines on one chart (rounded tops, green only, values on the bars when there are 8 bars or fewer). A bucket flagged `partial` is faded.
export function XChart({ data, bars = [], lines = [], xKey = 'label', height = 260, leftFmt, rightFmt, tipFmt, stacked = false, values = true, dots = true, rightDomain, leftDomain }) {
  const showVals = values && data.length <= 8 && bars.length === 1
  const hasRight = lines.some(l => l.axis === 'r')
  const [cw, setCw] = useState(0)
  const fm = (v, name) => (tipFmt ? tipFmt(v, name) : [v, name])
  return (
    <div className="xu-chart" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" onResize={w => setCw(Math.round(w))}>
        <ComposedChart data={data} margin={{ top: showVals ? 18 : 6, right: 4, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length, cw)}>
          <CartesianGrid stroke="#eef2f0" vertical={false} />
          <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} interval={data.length > 16 ? 'preserveStartEnd' : 0} minTickGap={12} />
          <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={54} tickFormatter={leftFmt} domain={leftDomain} />
          {hasRight && <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={56} tickFormatter={rightFmt} domain={rightDomain} />}
          <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} formatter={fm} />
          {bars.map(b => (
            <Bar key={b.key} yAxisId="l" dataKey={b.key} name={b.name} fill={b.color} stackId={stacked ? 's' : undefined} radius={stacked ? [0, 0, 0, 0] : [4, 4, 0, 0]} maxBarSize={Math.min(b.max || BAR_MAX, BAR_MAX)} isAnimationActive={false}>
              {data.map((d, i) => <Cell key={i} fill={b.color} fillOpacity={d.partial ? 0.35 : 1} />)}
              {showVals && <LabelList dataKey={b.key} position="top" formatter={b.valFmt || leftFmt} style={{ fontSize: 10.5, fill: '#4a5550', fontWeight: 600 }} />}
            </Bar>
          ))}
          {lines.map(l => <Line key={l.key} yAxisId={l.axis === 'r' ? 'r' : 'l'} type="monotone" dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2.2} strokeDasharray={l.dash ? '5 4' : undefined} dot={dots && data.length <= 31 ? { r: 3, fill: l.color, stroke: '#fff', strokeWidth: 1 } : false} connectNulls isAnimationActive={false} />)}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// Horizontal bar list: label, bar, value, optional small text. `hot` rows are drawn in the watch colour.
export function HBars({ rows, max, lw = 150, fmtVal }) {
  const mx = max || Math.max(1, ...rows.map(r => r.value || 0))
  return (
    <div style={{ '--lw': `${lw}px` }}>
      {rows.map((r, i) => (
        <div key={r.key || i} className={`xu-hr${r.hot ? ' hot' : ''}`}>
          <span className="xu-hn" title={r.label}>{r.label}</span>
          <span className="xu-hbar"><i style={{ width: `${Math.max(0, (r.value || 0) / mx * 100)}%`, background: r.color }} /></span>
          <b>{fmtVal ? fmtVal(r.value, r) : r.value}</b>
          <em>{r.note || ''}</em>
        </div>
      ))}
    </div>
  )
}

export function Tiles({ items, n }) {
  return <div className="xu-tl" style={{ '--n': n || items.length }}>{items.map(t => <div key={t.label}><em>{t.label}</em><b>{t.value}</b>{t.sub && <span className="xu-note">{t.sub}</span>}</div>)}</div>
}

// Export dropdown: items = [{ label, onClick, disabled }]
export function ExportMenu({ title, items }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open])
  if (!items?.length) return null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="xu-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>Export
      </button>
      {open && <div className="xu-menu" role="menu"><b>{title}</b>{items.map(it => <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setOpen(false); it.onClick() }}>↓ {it.label}</button>)}</div>}
    </div>
  )
}

export function Pills({ tabs, value, onChange, right }) {
  return (
    <div className="xu-pillbar">
      <div className="xu-pills" role="tablist" aria-label="Customer intelligence sections">
        {tabs.map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={value === id} className={`xu-pill${value === id ? ' on' : ''}`} onClick={() => onChange(id)}>{l}</button>)}
      </div>
      {right}
    </div>
  )
}

// "2026-10 cohort" reads "Oct 2026 cohort" in the new layout (the shared rule text keeps the code for the phone view).
const niceMonths = s => String(s || '').replace(/\b(20\d\d)-(0[1-9]|1[0-2])\b/g, (_, y, m) => `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m - 1]} ${y}`)

// Watchlist tile (the same six rules as today, from computeCustomerRules). Clickable tiles say so ("Open ›").
export function WatchTile({ rule, onGo }) {
  const tone = rule.count > 0 ? (rule.red ? 'bad' : 'watch') : 'ok'
  const go = rule.target && rule.target !== 'overview' && onGo
  const act = go ? { role: 'button', tabIndex: 0, onClick: () => onGo(rule.target), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onGo(rule.target) } } } : {}
  return (
    <div className={`xu-w ${tone}${go ? ' clk' : ''}`} {...act}>
      <span className="xu-wn"><i className="d" />{rule.name}{rule.info && <span onClick={e => e.stopPropagation()}><Info text={rule.info} label={`About ${rule.name}`} /></span>}</span>
      <b className="v">{rule.valueText}</b>
      <em>{niceMonths(rule.line)}</em>
      {go && <span className="xu-wgo">Open ›</span>}
    </div>
  )
}
