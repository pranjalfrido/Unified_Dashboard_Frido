import { useEffect, useRef, useState } from 'react'
import ScrollTabs from '../../sales/desktop/ScrollTabs.jsx'
import FilterDrawer from '../../shell/FilterDrawer.jsx'
import { chipsFor } from '../../shell/filterKit.js'
import { PNL_V2_CSS } from '../desktop/PnLFrameV2.jsx'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import { SearchableMultiSelect } from '../../inventory/theme.jsx'
import { total } from '../productCostFmt.js'
import { PC_TABS, TK } from '../pcDefs.jsx'
import { usePcSources } from '../pcAccess.js'
import { StackBars, DLegend, PcDrawers } from '../pcDesk.jsx'
import { asList } from '../productCostViews.js'
import { PC_V2_CSS } from './pcV2Css.js'
import { useWidth } from '../../ads/desktop/adsFmt.js'

// Product Cost Analysis, new desktop layout: the strip (source pills, search, Filters, Export), the headline + KPI row + trend chart,
// and the loading / error / In-house states. Display only: every number comes from useCostSummary / useImportSummary as before.
const NICE = [1, 2, 2.5, 5, 10]
function niceTicks(lo, hi, n = 4) {
  const span = (hi - lo) || Math.abs(hi) || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw))
  const step = (NICE.find(x => x * mag >= raw) || 10) * mag
  const a = Math.floor(lo / step) * step, out = []
  for (let v = a; v <= hi + step * 0.999; v += step) out.push(+v.toFixed(10))
  return out
}

// One point per month. points: [{ m, label, v, partial }]; fmt formats the value. The last point is bold, a partial month is hollow.
// Drawn at the card's real pixel width (no viewBox scaling), so the plot fills the card: y labels on the left, then the line, nothing
// empty on the right. The first point is inset so its value label clears the y-axis labels, the last has room for its own label.
function LineChart({ points, fmt, tickFmt = fmt }) {
  const [wrap, cw] = useWidth()
  const W = Math.max(320, cw || 1000), H = 175, L = 52, R = 26, T = 26, B = 34, IN_L = 26
  const vals = points.map(p => p.v).filter(v => v != null && Number.isFinite(v))
  if (vals.length < 1) return <div className="xc-ctx" style={{ padding: '30px 0' }}>No months to chart yet.</div>
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals))
  const lo = ticks[0], hi = ticks.at(-1), span = hi - lo || 1
  const x = i => L + IN_L + (points.length === 1 ? (W - L - IN_L - R) / 2 : (i / (points.length - 1)) * (W - L - IN_L - R))
  const y = v => T + (1 - (v - lo) / span) * (H - T - B)
  const pts = points.map((p, i) => (p.v == null ? null : [x(i), y(p.v), p])).filter(Boolean)
  const path = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')
  const area = pts.length > 1 ? `${path} L${pts.at(-1)[0].toFixed(1)},${H - B} L${pts[0][0].toFixed(1)},${H - B} Z` : ''
  return (
    <div ref={wrap} style={{ width: '100%' }}>
    <svg className="xc-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trend by month">
      {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eef2f0" /><text x={L - 10} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#76807b">{tickFmt(t)}</text></g>)}
      {area && <path d={area} fill="#e9f1ed" opacity=".75" />}
      <path d={path} fill="none" stroke="#1f5a3d" strokeWidth="2.2" />
      {pts.map((q, i) => { const last = i === pts.length - 1, p = q[2]; return (
        <g key={p.m}>
          <circle cx={q[0]} cy={q[1]} r={last ? 5.5 : 4} fill={p.partial ? '#fff' : last ? '#1f5a3d' : '#fff'} stroke="#1f5a3d" strokeWidth="2" strokeDasharray={p.partial ? '3 2' : undefined}><title>{`${p.label}: ${fmt(p.v)}${p.partial ? ' (month not complete)' : ''}`}</title></circle>
          <text x={q[0]} y={q[1] - 12} textAnchor="middle" fontSize="12" fontWeight={last ? 700 : 500} fill={last ? '#18221d' : '#5d6762'}>{fmt(p.v)}</text>
        </g>) })}
      {points.map((p, i) => <text key={p.m} x={x(i)} y={H - 10} textAnchor="middle" fontSize="12.5" fontWeight={i === points.length - 1 ? 700 : 400} fill={i === points.length - 1 ? '#18221d' : '#76807b'}>{p.label}</text>)}
    </svg>
    </div>
  )
}

const CHIP = { bad: 'bad', good: 'good', neutral: 'nu' }
function Kpi({ t, sel, onClick, extra }) {
  const El = 'div'
  const key = e => { if (onClick && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onClick() } }
  return (
    <El role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={key} className={`xc-kpi${sel ? ' sel' : ''}`} onClick={onClick} aria-pressed={onClick && t.chartKey ? !!sel : undefined}>
      <div className="xc-eye" title={t.title}>{t.label}{t.info && <InfoPopover text={t.info} label={`About ${t.label}`} />}</div>
      <div className="xc-kvr"><div className="xc-kv" style={t.notFiltered ? { color: TK.faint } : undefined}>{t.value}</div>{t.delta && <span className={`xc-chip ${CHIP[t.tone || 'neutral']}`}>{t.delta}</span>}</div>
      <div className="xc-kf"><span title={extra || t.sub}>{extra || t.partial || t.sub}</span></div>
    </El>
  )
}

// ── Headline: COGS % of price (or Landed ÷ goods for Import), the month's purchases, the KPI row and the chart ──
// h: { big: { eyebrow, info, value, delta, tone }, ctx, box: { title, info, parts: [[label, value, colour]] }, tiles: [...], chart: { default, modes: { key: { caption, render } } } }
export function PcHeadlineV2({ h }) {
  const [mode, setMode] = useState(h.chart.default)
  const cur = h.chart.modes[mode] ? mode : h.chart.default
  const m = h.chart.modes[cur]
  const boxTotal = h.box.parts.reduce((a, x) => a + (x[1] || 0), 0)
  return (
    <section className="xc-card" aria-label="Headline">
      <div className="xc-hero">
        <div>
          <div className="xc-eye">{h.big.eyebrow}{h.big.info && <InfoPopover text={h.big.info} label={`About ${h.big.eyebrow}`} />}</div>
          <div className="xc-big">{h.big.value}{h.big.delta && <span className={`xc-chip ${CHIP[h.big.tone || 'neutral']}`} style={{ fontSize: 13 }}>{h.big.delta}</span>}</div>
          <div className="xc-ctx">{h.ctx}</div>
        </div>
        <div className="xc-box">
          <div className="xc-bt"><div className="xc-eye">{h.box.title}{h.box.info && <InfoPopover text={h.box.info} label="About purchases booked" />}</div><div className="xc-tot">{total(boxTotal)}</div></div>
          <div className="xc-sbar" role="img" aria-label={h.box.parts.map(x => `${x[0]} ${total(x[1])}`).join(', ')}>{h.box.parts.filter(x => x[1] > 0).map(x => <i key={x[0]} style={{ flex: `${x[1]} 0 0`, background: x[2] }} />)}</div>
          <div className="xc-sleg">{h.box.parts.map(x => <span key={x[0]}><i className="xc-sw" style={{ background: x[2] }} />{x[0]}<b>{total(x[1])}</b></span>)}</div>
        </div>
      </div>
      <div className="xc-kpis">
        {h.tiles.map(t => <Kpi key={t.key} t={t} sel={t.chartKey && t.chartKey === cur} onClick={t.chartKey ? () => setMode(t.chartKey === cur ? h.chart.default : t.chartKey) : t.onClick} />)}
      </div>
      <div className="xc-chcap">Charting <b>{m.caption}</b> · {h.chart.range} · one point per month{h.tiles.some(t => t.chartKey) ? ' · click a tile above to switch' : ''}</div>
      {m.render()}
    </section>
  )
}
export { LineChart as PcLineChart }

// Spend stacked by source (re-uses today's bars) for the headline chart.
export function PcSpendChart({ rows, legend }) {
  return <><DLegend items={legend} /><StackBars rows={rows} minHeight={200} /></>
}

// ── The strip: source pills on the left; search, Filters and Export on the right ──
export function PcStripV2({ tab, onSub, p, exportItems, noFilters }) {
  const allowed = usePcSources()
  const [eo, setEo] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!eo) return
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setEo(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [eo])
  const f = p?.f
  const active = f ? asList(f.category).length + asList(f.sub).length + asList(f.vendor).length : 0
  const right = (
    <div className="pv2-ctl xc-strip-r" ref={ref}>
      {f && !noFilters && <label className="xc-search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input type="search" placeholder="SKU or category" aria-label="Search SKU, sub-category or category" value={f.search} onChange={e => p.setFilter('search', e.target.value)} /></label>}
      {f && !noFilters && (
        <FilterDrawer count={active} onClear={() => p.clearFilters()}
          chips={[...chipsFor('Category', asList(f.category), v => p.setFilter('category', v), 'cat'), ...chipsFor('Sub-category', asList(f.sub), v => p.setFilter('sub', v), 'sub'), ...chipsFor('Vendor', asList(f.vendor), v => p.setFilter('vendor', v), 'ven')]}
          hint={<div className="xc-mu">Applies to the whole page. “Not in COGS” and purchases not mapped to a SKU stay unfiltered.</div>}>
          <SearchableMultiSelect label="Category" options={p.cats} selected={asList(f.category)} onChange={v => p.setFilter('category', v)} width={272} height={32} />
          <SearchableMultiSelect label="Sub-category" options={p.subs} selected={asList(f.sub)} onChange={v => p.setFilter('sub', v)} selectedText={n => `Sub-cat · ${n}`} width={272} height={32} />
          <SearchableMultiSelect label="Vendor" options={p.vendors} selected={asList(f.vendor)} onChange={v => p.setFilter('vendor', v)} width={272} height={32} />
        </FilterDrawer>
      )}
      {exportItems?.length > 0 && (
        <div style={{ position: 'relative' }}>
          <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={eo} onClick={() => setEo(o => !o)}>Export ▾</button>
          {eo && <div className="pv2-menu" role="menu">{exportItems.map(it => <button key={it.label} type="button" role="menuitem" disabled={it.disabled} onClick={() => { setEo(false); it.onClick() }}>{it.label}</button>)}</div>}
        </div>
      )}
    </div>
  )
  return (
    <ScrollTabs activeKey={tab} right={right}>
      {PC_TABS.filter(([id]) => allowed.includes(id)).map(([id, l]) => {
        const on = tab === id, soon = id === 'inhouse'
        return <button key={id} type="button" role="tab" aria-selected={on} className={`stab${on ? ' active' : ''}`} onClick={() => !on && onSub(id)} style={soon && !on ? { color: '#76807b', background: '#f4f7f5' } : undefined}>{l}{soon && <span style={{ fontSize: 10.5, fontWeight: 600, marginLeft: 4, opacity: 0.8 }}>soon</span>}</button>
      })}
    </ScrollTabs>
  )
}

// ── Frame: strip + scrolling body + drawers ──
export function PcFrameV2({ tab, onSub, p, exportItems, noFilters, children, extraDrawer }) {
  return (
    <div className="xc-root">
      <style>{PNL_V2_CSS}{PC_V2_CSS}</style>
      <PcStripV2 tab={tab} onSub={onSub} p={p} exportItems={exportItems} noFilters={noFilters} />
      <div className="xc-body pc-scroll" id="pc-v2-body">{children}</div>
      <PcDrawers tab={tab} p={p} extraDrawer={extraDrawer} />
    </div>
  )
}

export function PcSkeletonV2({ tab, onSub }) {
  return (
    <PcFrameV2 tab={tab} onSub={onSub} p={null}>
      <div role="status" aria-label="Loading product costs" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="xc-card" style={{ display: 'grid', gap: 18 }}>
          <div className="xc-hero"><div style={{ display: 'grid', gap: 12 }}><div className="xc-skel" style={{ height: 12, width: 140 }} /><div className="xc-skel" style={{ height: 48, width: 220 }} /><div className="xc-skel" style={{ height: 12, width: '70%' }} /></div><div className="xc-skel" style={{ height: 104 }} /></div>
          <div className="xc-kpis">{[0, 1, 2, 3, 4].map(i => <div key={i} className="xc-kpi" style={{ display: 'grid', gap: 8 }}><div className="xc-skel" style={{ height: 11, width: '60%' }} /><div className="xc-skel" style={{ height: 26, width: '70%' }} /><div className="xc-skel" style={{ height: 11, width: '80%' }} /></div>)}</div>
          <div className="xc-skel" style={{ height: 230 }} />
        </div>
        <div className="xc-card"><div className="xc-skel" style={{ height: 14, width: 200 }} /><div style={{ display: 'grid', gap: 10, marginTop: 14 }}>{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="xc-skel" style={{ height: 34 }} />)}</div></div>
      </div>
    </PcFrameV2>
  )
}

export function PcMessageV2({ tab, onSub, title, text, error, onRetry }) {
  return (
    <PcFrameV2 tab={tab} onSub={onSub} p={null}>
      <section className="xc-card xc-err" role={error ? 'alert' : 'status'}>
        <b style={{ fontSize: 15.5 }}>{title}</b>
        <span style={{ color: '#5d6762', fontSize: 13 }}>{text}</span>
        {onRetry && <button type="button" onClick={onRetry}>Try again</button>}
      </section>
    </PcFrameV2>
  )
}

export function PcInhouseV2({ tab, onSub }) {
  return (
    <PcFrameV2 tab={tab} onSub={onSub} p={null} noFilters>
      <section className="xc-card xc-inh">
        <h2>In-house products come in Phase 3</h2>
        <div style={{ color: '#5d6762', fontSize: 13 }}>Products made in-house (raw material + conversion cost) are costed here once the building blocks below exist.</div>
        <div className="xc-blocks">
          <div>Raw material<span>Rate per input, per month</span></div><div>BOM<span>What goes into one unit</span></div>
          <div>Conversion cost<span>Labour and overhead per unit</span></div><div>Packaging + band<span>As on Domestic and Import</span></div>
        </div>
        <div style={{ color: '#76807b', fontSize: 12, marginTop: 14 }}>Depends on the validated raw-material / spare-parts SKU master.</div>
      </section>
    </PcFrameV2>
  )
}

