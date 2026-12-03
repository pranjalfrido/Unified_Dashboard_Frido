import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Dropdown } from '../components.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'
import Skeleton from '../responsive/Skeleton.jsx'
import { monthLabel, movement, aspInfo, groupTree, valueBought, units60, grossProfit60 } from './productCostViews.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { PC_TABS, QUICK, PREVIEW_INFO, GAP_COLS, TK, NUM, dPct, vPct, extras } from './pcDefs.jsx'
import { useProgressive } from './usePcPage.js'
import { SkuDetail } from './ProductCostDetail.jsx'
import { Drawer, GapList } from './pcParts.jsx'
import { unit, total, pctTxt, signedPct, fmtQty, download } from './productCostFmt.js'

// Product Cost Analysis, laptop / desktop (≥ 1024 px), built to the approved mockup
// (docs/PRODUCT_COST_UI_PROMPT.md, docs/product-cost/mockup/product-cost-mockup.dc.html). Display only: every number
// comes from /api/product-cost as before. Inner scroll areas use the app's global 3 px scrollbar (src/index.css); no
// component sets its own scrollbar style.
const F = (w, s, fam = TK.text) => ({ fontFamily: fam, fontWeight: w, fontSize: s })
const muted = { fontSize: 12, color: TK.muted }
const H2 = { margin: 0, ...F(700, 16, TK.display), color: TK.ink }
const btn = { ...F(500, 12.5), border: `1px solid ${TK.line2}`, background: TK.card, borderRadius: 8, padding: '6px 10px', color: TK.ink, cursor: 'pointer' }
const mon3 = m => monthLabel(m).split(' ')[0]

// ── Top bar (rendered by App.jsx's top nav) ───────────────────────────────────
export function PcCrumb() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <span style={{ ...F(700, 15, TK.display), color: TK.ink }}>P&amp;L</span><span style={{ color: TK.slash }}>/</span>
      <span style={{ ...F(700, 15, TK.display), color: TK.ink, whiteSpace: 'nowrap' }}>Product Cost Analysis</span>
      <InfoPopover text={PREVIEW_INFO} title="Preview · not used in P&L" asChild label="About this page">
        <span style={{ fontSize: 11.5, fontWeight: 600, color: TK.amberInk, background: TK.amberBg, borderRadius: 999, padding: '3px 9px', whiteSpace: 'nowrap', cursor: 'pointer' }}>Preview · not used in P&amp;L</span>
      </InfoPopover>
    </div>
  )
}
export function PcCalculated({ at }) {
  if (!at) return null
  const d = new Date(at)
  const txt = `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return <span style={{ fontSize: 12, color: TK.muted, whiteSpace: 'nowrap' }}>Calculated {txt}</span>
}

// ── Second bar: source tabs + filters + search + Download Excel ───────────────
export function SecondBar({ tab, onSub, counts = {}, p, onExport }) {
  const dd = { fontSize: 12.5, padding: '6px 10px', borderRadius: 8, minWidth: 120, maxWidth: 220, minHeight: 32, border: `1px solid ${TK.line2}`, color: TK.ink }
  const f = p?.f
  const active = f ? ['category', 'sub', 'vendor', 'search'].filter(k => f[k]) : []
  return (
    <div className="pc-bar2" style={{ background: TK.card, borderBottom: `1px solid ${TK.line}`, padding: '0 24px', display: 'flex', gap: 28, alignItems: 'flex-end', flexWrap: 'wrap', fontFamily: TK.text }}>
      <div role="tablist" aria-label="Source" style={{ display: 'flex', gap: 28, alignItems: 'flex-end' }}>
        {PC_TABS.map(([id, l]) => {
          const on = tab === id
          const sub = id === 'inhouse' ? 'soon' : counts[id] != null ? `${counts[id].toLocaleString('en-IN')}${id === 'overall' ? ' SKUs' : ''}` : ''
          return (
            <button key={id} type="button" role="tab" aria-selected={on} onClick={() => !on && onSub(id)}
              style={{ padding: '14px 0 12px', ...F(on ? 700 : 600, 14), color: on ? TK.ink : TK.muted, background: 'none', border: 'none', borderBottom: `3px solid ${on ? TK.green : 'transparent'}`, cursor: on ? 'default' : 'pointer', whiteSpace: 'nowrap' }}>
              {l}{sub && <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 500, color: TK.faint, ...NUM }}>{sub}</span>}
            </button>
          )
        })}
      </div>
      {f && <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, padding: '8px 0', flexWrap: 'wrap', alignItems: 'center' }}>
        {active.length > 0 && <button type="button" onClick={() => active.forEach(k => p.setFilter(k, ''))} style={{ ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', textDecoration: 'underline' }}>Clear filters</button>}
        <Dropdown value={f.category} onChange={v => p.setFilter('category', v)} options={[{ id: '', label: 'All categories' }, ...p.cats.map(c => ({ id: c, label: c }))]} style={dd} />
        <Dropdown value={f.sub} onChange={v => p.setFilter('sub', v)} options={[{ id: '', label: 'All sub-categories' }, ...p.subs.map(c => ({ id: c, label: c }))]} style={dd} />
        <Dropdown value={f.vendor} onChange={v => p.setFilter('vendor', v)} options={[{ id: '', label: 'All vendors' }, ...p.vendors.map(c => ({ id: c, label: c }))]} style={dd} />
        <label style={{ display: 'flex', alignItems: 'center', border: `1px solid ${TK.line2}`, borderRadius: 8, padding: '0 10px', background: TK.card }}>
          <span style={{ position: 'absolute', left: -9999 }}>Search</span>
          <input type="search" placeholder="Search SKU or product" value={f.search} onChange={e => p.setFilter('search', e.target.value)} style={{ border: 'none', outline: 'none', ...F(400, 12.5), width: 180, padding: '7px 0', background: 'transparent', color: TK.ink }} />
        </label>
        {onExport && <button type="button" disabled={p.exporting} onClick={onExport} style={{ ...F(600, 12.5), border: 'none', background: TK.green, color: '#fff', borderRadius: 8, padding: '8px 14px', cursor: p.exporting ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>{p.exporting ? 'Preparing Excel…' : 'Download Excel'}</button>}
      </div>}
    </div>
  )
}

// ── Page frame: second bar, scrolling body, the SKU and gap drawers ───────────
export function DeskFrame({ tab, onSub, counts, p, onExport, children, extraDrawer }) {
  const { d, drawer, setDrawer, skus } = p || {}
  const close = useCallback(() => setDrawer?.(null), [setDrawer])
  const gap = drawer?.type === 'gap' ? drawer.card : null
  const def = gap && GAP_COLS[gap.key]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: TK.bg, color: TK.ink, fontFamily: TK.text, fontSize: 13 }}>
      <SecondBar tab={tab} onSub={onSub} counts={counts} p={p} onExport={onExport} />
      <div className="page-scroll pc-scroll" style={{ padding: 0, background: TK.bg }}>
        <div style={{ padding: '20px 24px 40px', display: 'flex', flexDirection: 'column', gap: 16, width: '100%', boxSizing: 'border-box', minWidth: 0 }}>{children}</div>
      </div>
      {p && <>
        <Drawer open={drawer?.type === 'sku'} onClose={close} title={drawer?.row ? drawer.row.k : ''} sub={drawer?.row ? `${skus[drawer.row.k]?.name || ''} · ${monthLabel(drawer.row.m)}` : ''}>
          {drawer?.type === 'sku' && <SkuDetail source={tab} sku={drawer.row.k} month={drawer.row.m} row={drawer.row} skuInfo={skus[drawer.row.k]} />}
        </Drawer>
        <Drawer open={!!gap} onClose={close} title={gap ? gap.title : ''} sub={gap ? `${gap.count.toLocaleString('en-IN')} items${gap.value ? ` · ${total(gap.value)}` : ''} · fix in ${gap.fix}` : ''}>
          {gap && (!d?.gaps ? <div style={{ fontSize: 12.5, color: p.gapsError ? TK.red : TK.muted }}>{p.gapsError ? `Couldn't load: ${p.gapsError}` : 'Loading the list…'}</div>
            : <GapList list={d.gaps[gap.key] || []} cols={def[0]} toRow={def[1]} name={gap.key} />)}
        </Drawer>
      </>}
      {extraDrawer}
    </div>
  )
}
// Loading state: the real layout with grey placeholders (the app's shared Skeleton / .m-skeleton shimmer), so nothing
// jumps when the numbers arrive. No placeholder number is shown.
const skCard = { background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: '18px 20px', boxSizing: 'border-box', minWidth: 0 }
export function DeskSkeleton({ tab, onSub, counts }) {
  return (
    <DeskFrame tab={tab} onSub={onSub} counts={counts}>
      <div role="status" aria-label="Loading product costs" className="pc-skeleton" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="pc-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} style={{ ...skCard, borderRadius: 14, padding: '14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width="62%" height={11} label="" /><Skeleton width="72%" height={24} label="" /><Skeleton width="80%" height={11} label="" /><Skeleton width="100%" height={20} label="" />
            </div>
          ))}
        </div>
        <div className="pc-row2" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 16 }}>
          <div style={{ ...skCard, height: 404, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton width="34%" height={16} label="" /><Skeleton width="58%" height={11} label="" />
            <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 14, padding: '0 4px', borderBottom: `1px solid ${TK.line2}` }}>
              {[38, 66, 78, 70, 82, 64, 90].map((h, i) => <div key={i} style={{ flex: 1, height: "100%", display: "flex", justifyContent: "center", alignItems: "flex-end" }}><Skeleton width="100%" height={`${h}%`} radius={4} label="" style={{ maxWidth: 64 }} /></div>)}
            </div>
          </div>
          <div style={{ ...skCard, height: 404, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <Skeleton width="48%" height={16} label="" />
            {Array.from({ length: 5 }, (_, i) => <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Skeleton width={8} height={8} round label="" /><div style={{ flex: 1, display: 'grid', gap: 6 }}><Skeleton width="85%" height={12} label="" /><Skeleton width="55%" height={10} label="" /></div><Skeleton width={52} height={14} label="" /></div>)}
          </div>
        </div>
        <div style={{ ...skCard, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width="22%" height={16} label="" /><Skeleton width="44%" height={11} label="" />
          <div style={{ display: 'flex', gap: 8 }}>{[56, 92, 92, 92, 70, 104, 110].map((w, i) => <Skeleton key={i} width={w} height={28} radius={999} label="" />)}</div>
          <div style={{ border: `1px solid ${TK.line}`, borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ height: 38, background: TK.head, borderBottom: `1px solid ${TK.line2}` }} />
            {Array.from({ length: 8 }, (_, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '2.6fr 0.6fr 0.8fr 1fr 0.8fr 0.7fr 0.8fr 0.9fr 0.7fr 0.8fr', gap: 12, alignItems: 'center', padding: '0 14px', height: 50, borderBottom: `1px solid ${TK.line}` }}>
              <div style={{ display: 'grid', gap: 6 }}><Skeleton width="70%" height={12} label="" /><Skeleton width="40%" height={10} label="" /></div>
              {Array.from({ length: 9 }, (_, j) => <Skeleton key={j} width={j === 2 ? '100%' : '70%'} height={j === 2 ? 8 : 12} label="" style={{ justifySelf: j === 2 ? 'stretch' : 'end' }} />)}
            </div>)}
          </div>
        </div>
      </div>
    </DeskFrame>
  )
}
export function DeskMessage({ tab, onSub, counts, text, error }) {
  return (
    <DeskFrame tab={tab} onSub={onSub} counts={counts}>
      <div style={{ background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: 24, fontSize: 13.5, color: error ? TK.red : TK.ink2 }}>{text}</div>
    </DeskFrame>
  )
}

// ── Card + layout ─────────────────────────────────────────────────────────────
export function DCard({ title, note, action, children, style, id, bodyStyle }) {
  return (
    <section id={id} style={{ background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: '18px 20px', display: 'flex', flexDirection: 'column', minWidth: 0, boxSizing: 'border-box', ...style }}>
      {(title || action) && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>{typeof title === 'string' ? <h2 style={H2}>{title}</h2> : title}</div>
        {action}
      </div>}
      {note && <div style={{ ...muted, marginTop: 2 }}>{note}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, ...bodyStyle }}>{children}</div>
    </section>
  )
}
// Cards in a row share the width (fr) and stretch to the same height. Stacks below 1280 px when `stack`.
export function DRow({ cols = 'repeat(2, minmax(0, 1fr))', children, className }) {
  return <div className={className} style={{ display: 'grid', gridTemplateColumns: cols, gap: 16, alignItems: 'stretch', minWidth: 0 }}>{children}</div>
}
export function Seg({ value, onChange, options }) {
  return (
    <div role="group" style={{ display: 'flex', background: TK.bg, borderRadius: 8, padding: 3 }}>
      {options.map(([id, l]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
        style={{ ...F(value === id ? 600 : 500, 12), border: 'none', background: value === id ? TK.card : 'none', borderRadius: 6, padding: '6px 10px', color: value === id ? TK.ink : TK.muted, boxShadow: value === id ? '0 1px 2px rgba(0,0,0,.08)' : 'none', cursor: 'pointer', whiteSpace: 'nowrap' }}>{l}</button>)}
    </div>
  )
}
export function DLegend({ items }) {
  return (
    <div style={{ display: 'flex', gap: 16, margin: '14px 0 8px', fontSize: 12, color: TK.ink2, flexWrap: 'wrap' }}>
      {items.map(([l, c]) => <span key={l} style={{ display: 'inline-flex', alignItems: 'center' }}><b style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: c, marginRight: 6 }} />{l}</span>)}
    </div>
  )
}

// ── KPI strip: 6 tiles, auto-fit 190 px ───────────────────────────────────────
// tile: { label, value, delta: text | null, tone: 'neutral'|'bad'|'good', sub, spark: [numbers], partial, onClick }
const PILL = { neutral: [TK.ink2, TK.chip], bad: [TK.red, TK.redBg], good: [TK.good, TK.goodBg] }
function Spark({ values }) {
  const v = values.filter(x => x != null && Number.isFinite(x))
  if (v.length < 2) return <div style={{ height: 24 }} />
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1
  const pts = values.map((x, i) => (x == null || !Number.isFinite(x) ? null : `${(i / (values.length - 1)) * 100},${(22 - ((x - lo) / span) * 20).toFixed(1)}`)).filter(Boolean).join(' ')
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true" style={{ width: '100%', height: 24, display: 'block' }}><polyline points={pts} fill="none" stroke={TK.green3} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
}
export function KpiTiles({ tiles }) {
  return (
    <section aria-label="Key numbers" className="pc-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
      {tiles.map(t => {
        const pill = PILL[t.tone || 'neutral']
        const El = t.onClick ? 'button' : 'div'
        return (
          <El key={t.label} type={t.onClick ? 'button' : undefined} onClick={t.onClick} className="pc-kpi" title={t.title}
            style={{ background: TK.card, border: `1px solid ${TK.border}`, borderRadius: 14, padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', cursor: t.onClick ? 'pointer' : 'default', fontFamily: TK.text, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '.03em', textTransform: 'uppercase', color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.label}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', columnGap: 6, rowGap: 4, flexWrap: 'wrap', minWidth: 0 }}>
              <span style={{ ...F(700, 26, TK.display), fontSize: 'clamp(19px, 1.6vw, 26px)', ...NUM, letterSpacing: '-.02em', color: TK.ink, whiteSpace: 'nowrap' }}>{t.value}</span>
              {t.delta && <span className="pc-kpi-delta" style={{ fontSize: 11.5, fontWeight: 600, color: pill[0], background: pill[1], borderRadius: 999, padding: '1px 5px', whiteSpace: 'nowrap', ...NUM }}>{t.delta}</span>}
            </div>
            <div style={{ fontSize: 12, color: t.partial ? TK.amber : TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.partial || t.sub}</div>
            <Spark values={t.spark || []} />
          </El>
        )
      })}
    </section>
  )
}

// ── Stacked bars (CSS, green shades + beige) ──────────────────────────────────
// rows: [{ key, label, totalText?, parts: [[name, value, colour]] bottom → top }]. The plot fills the card's height
// (at least minHeight), so the two cards of row 2 end level without an empty band.
export function StackBars({ rows, minHeight = 210, totalFmt = v => `₹${(v / 1e7).toFixed(1)}`, pct = false }) {
  const max = Math.max(1e-9, ...rows.map(r => r.parts.reduce((a, x) => a + (x[1] || 0), 0)))
  return (
    <div className="pc-bars" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: minHeight + 24 }}>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 14, flex: 1, minHeight, borderBottom: `1px solid ${TK.line2}`, padding: '0 4px' }}>
        {rows.map(r => {
          const sum = r.parts.reduce((a, x) => a + (x[1] || 0), 0)
          return (
            <div key={r.key} title={r.parts.filter(x => x[1] > 0).map(x => `${x[0]}: ${pct ? pctTxt(x[1]) : total(x[1])}`).join('\n')} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 4, minWidth: 0 }}>
              <span style={{ ...NUM, fontSize: 11.5, fontWeight: 600, color: TK.ink2, whiteSpace: 'nowrap' }}>{r.totalText ?? (sum ? totalFmt(sum) : '')}</span>
              <div style={{ width: '100%', maxWidth: 64, height: `calc((100% - 22px) * ${(sum / max).toFixed(4)})`, display: 'flex', flexDirection: 'column-reverse', borderRadius: '4px 4px 0 0', overflow: 'hidden' }}>
                {r.parts.map(x => (x[1] > 0 ? <div key={x[0]} style={{ flex: `${x[1]} 0 0`, minHeight: 1, background: x[2] }} /> : null))}
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 14, padding: '6px 4px 0' }}>
        {rows.map(r => <div key={r.key} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: TK.muted, minWidth: 0, whiteSpace: 'nowrap' }}>{r.label}</div>)}
      </div>
    </div>
  )
}

// ── Needs attention ───────────────────────────────────────────────────────────
// items: [{ key, text, sub, value, tone: 'red'|'green'|'amber'|undefined, onClick }]
const DOT = { red: TK.red, green: TK.good, amber: TK.amber }
function AttLine({ it, onPick }) {
  return (
    <button type="button" onClick={it.onClick ? () => { onPick?.(); it.onClick() } : undefined} disabled={!it.onClick}
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', border: 'none', borderTop: `1px solid ${TK.line}`, background: 'none', width: '100%', textAlign: 'left', cursor: it.onClick ? 'pointer' : 'default', color: TK.ink, fontFamily: TK.text }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 5, flex: 'none', background: DOT[it.tone] || TK.green3 }} />
      <span style={{ flex: 1, fontSize: 13, lineHeight: 1.35, minWidth: 0 }} title={typeof it.text === 'string' ? `${it.text}${it.sub ? `\n${it.sub}` : ''}` : undefined}>
        <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{it.text}</span>
        {it.sub && <span style={{ display: 'block', fontSize: 11.5, color: TK.muted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.sub}</span>}
      </span>
      {it.value && <span style={{ ...F(700, 14, TK.display), ...NUM, whiteSpace: 'nowrap', color: it.tone === 'red' ? TK.red : TK.ink }}>{it.value}</span>}
    </button>
  )
}
export function AttentionCard({ items, note }) {
  const [all, setAll] = useState(false)
  return (
    <>
      <DCard title={<div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}><h2 style={H2}>Needs attention</h2></div>} note={note}
        action={items.length > 5 ? <button type="button" onClick={() => setAll(true)} style={{ ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0 }}>All {items.length}</button> : null}
        bodyStyle={{ marginTop: 8 }}>
        <div className="pc-attention" style={{ display: 'flex', flexDirection: 'column' }}>
          {items.slice(0, 5).map(it => <AttLine key={it.key} it={it} />)}
          {!items.length && <div style={{ ...muted, paddingTop: 10 }}>Nothing stands out this month.</div>}
        </div>
      </DCard>
      <Drawer open={all} onClose={() => setAll(false)} title="Needs attention" sub={`${items.length} items`}>
        {items.map(it => <AttLine key={it.key} it={it} onPick={() => setAll(false)} />)}
      </Drawer>
    </>
  )
}

// ── SKU cost explorer ─────────────────────────────────────────────────────────
// View: Sub-category · SKU (default Sub-category). Sub-category rows expand to their SKUs; the category is shown on
// each row and filtered with the second bar's Category dropdown. Quick-filter chips and search filter the SKUs first, so every group shows only its
// matching SKUs and its counts follow. Sorting sorts within each level. Group figures: groupStats (productCostViews).
function SplitBar({ parts: pp }) {
  const parts = [['Product', pp.product, TK.green], ['Import duty + freight', pp.extras, TK.green3], ['Packaging', pp.pack, TK.green2], ['Direct expense', pp.dexp, TK.gold]]
  const sum = parts.reduce((a, p) => a + (p[1] || 0), 0)
  if (!sum) return <span style={muted}>—</span>
  return (
    <div title={parts.filter(p => p[1] > 0).map(p => `${p[0]} ${pctTxt(p[1] / sum)}`).join(' · ')} style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: TK.line }}>
      {parts.map(p => (p[1] > 0 ? <div key={p[0]} style={{ width: `${(p[1] / sum) * 100}%`, background: p[2] }} /> : null))}
    </div>
  )
}
const rowSplit = r => ({ product: r.rate || 0, extras: extras(r), pack: r.pack || 0, dexp: r.dexp || 0 })
const SRC = { domestic: ['Dom', TK.chip, TK.ink2], import: ['Imp', TK.greenBg, TK.green], both: ['Dom + Imp', TK.greenBg, TK.green] }
const r0 = { textAlign: 'right', ...NUM }
const dash = <span style={{ color: TK.muted }}>—</span>
const signed = (v, colour = true) => (v == null ? dash : <span style={{ color: !colour ? TK.ink2 : v > 0.0005 ? TK.red : v < -0.0005 ? TK.good : TK.muted }}>{signedPct(v)}</span>)
const pctCell = p => (p == null ? dash : <span style={{ fontWeight: p > 0.5 ? 700 : 500, color: p > 0.5 ? TK.red : TK.ink }}>{pctTxt(p)}</span>)
// Column: { k, label, w, right, def (shown by default), sv(r, s) SKU sort value, cell(r, s), gv(st) group sort value, gcell(g) }
// wide: ≥ 1536 px. Below that, Cost split, P&L COGS and Gap vs P&L start hidden (Columns chooser) so the table fits at
// 1366 without sideways scroll; the user's own choice is remembered.
function colsFor(source, partial, prevLabel, wide) {
  const isImp = source === 'import', isAll = source === 'overall'
  const pctOf = (r, s) => { const a = aspInfo(s); return a ? r.cogs / a.asp : null }
  return [
    { k: 'product', label: 'Product', w: wide ? 'minmax(200px, 2.6fr)' : 'minmax(168px, 2.6fr)', def: true, sv: (r, s) => (s?.name || r.k).toLowerCase(), gv: () => 0 },
    ...(isAll ? [{ k: 'src', label: 'Source', w: '64px', def: true, sv: r => r.src, cell: r => { const x = SRC[r.src] || SRC.domestic; return <span style={{ fontSize: 11.5, fontWeight: 600, borderRadius: 6, padding: '2px 7px', background: x[1], color: x[2], whiteSpace: 'nowrap' }}>{x[0]}</span> }, gv: () => 0, gcell: () => null }] : []),
    { k: 'qty', label: 'Qty bought', w: '88px', right: true, def: true, sv: r => r.qty || 0, cell: r => (r.qty ? fmtQty(r.qty) : '—'), gv: st => st.qty, gcell: g => (g.stats.qty ? fmtQty(g.stats.qty) : '—') },
    { k: 'value', label: 'Value bought', w: '100px', right: true, def: true, sv: r => valueBought(r), cell: r => { const v = valueBought(r); return v > 0 ? <span title="Bought this month: domestic at purchase value ex-GST, import at landed value">{total(v)}</span> : '—' }, gv: st => st.value, gcell: g => (g.stats.value > 0 ? total(g.stats.value) : '—') },
    { k: 'split', label: 'Cost split', w: 'minmax(78px, 0.7fr)', def: wide, sv: r => r.cogs, cell: r => <SplitBar parts={rowSplit(r)} />, gv: st => st.avgCogs ?? -Infinity, gcell: g => <SplitBar parts={g.stats.split} /> },
    ...(isImp ? [{ k: 'landed', label: 'Landed / unit', w: '96px', right: true, def: true, sv: r => r.landed ?? -Infinity, cell: r => unit(r.landed), gv: () => 0, gcell: () => null }] : []),
    { k: 'cogs', label: 'COGS / unit', w: '88px', right: true, def: true, sv: r => r.cogs, cell: r => <span style={{ fontWeight: 700 }}>{unit(r.cogs)}</span>, gv: st => st.avgCogs ?? -Infinity, gcell: g => <span style={{ fontWeight: 700 }} title="Average, weighted by units sold">{unit(g.stats.avgCogs)}</span> },
    { k: 'asp', label: 'ASP', w: '80px', right: true, def: true, sv: (r, s) => aspInfo(s)?.asp ?? -Infinity,
      cell: (r, s) => { const a = aspInfo(s); return a ? <span title={`Selling price ex-GST, last ${a.days} days (${Math.round(a.units).toLocaleString('en-IN')} units)`}>{unit(a.asp)}{a.days === 60 && <span style={{ marginLeft: 4, fontSize: 10.5, fontWeight: 600, color: TK.muted, background: TK.chip, borderRadius: 4, padding: '0 4px' }}>60d</span>}</span> : dash },
      gv: st => st.avgAsp ?? -Infinity, gcell: g => (g.stats.avgAsp == null ? dash : <span title="Average, weighted by units sold">{unit(g.stats.avgAsp)}</span>) },
    { k: 'dPct', label: `vs ${prevLabel}`, w: '64px', right: true, def: true, sv: r => dPct(r) ?? -Infinity, cell: r => (partial ? dash : signed(dPct(r))), gv: st => st.dPct ?? -Infinity, gcell: g => (partial ? dash : signed(g.stats.dPct)) },
    { k: 'pct', label: 'COGS % price', w: '96px', right: true, def: true, sv: (r, s) => pctOf(r, s) ?? -Infinity, cell: (r, s) => pctCell(pctOf(r, s)), gv: st => st.cogsPct ?? -Infinity, gcell: g => pctCell(g.stats.cogsPct) },
    { k: 'cur', label: 'P&L COGS', w: '84px', right: true, def: wide, sv: r => r.cur ?? -Infinity, cell: r => <span style={{ color: TK.ink2 }}>{unit(r.cur)}</span>, gv: st => st.avgCur ?? -Infinity, gcell: g => <span style={{ color: TK.ink2 }} title="Average, weighted by units sold">{unit(g.stats.avgCur)}</span> },
    { k: 'units', label: 'Units sold', w: '88px', right: true, def: true, sv: (r, s) => units60(s), cell: (r, s) => (units60(s) ? <span title="Units sold in the last 60 days">{fmtQty(units60(s))}</span> : '—'), gv: st => st.units60, gcell: g => (g.stats.units60 ? fmtQty(g.stats.units60) : '—') },
    { k: 'sales', label: 'Sales 60d', w: '84px', right: true, def: true, sv: (r, s) => s?.rev60 || 0, cell: (r, s) => <span style={{ fontWeight: 600 }}>{s?.rev60 ? total(s.rev60) : '—'}</span>, gv: st => st.rev60, gcell: g => <span style={{ fontWeight: 600 }}>{g.stats.rev60 ? total(g.stats.rev60) : '—'}</span> },
    { k: 'gp', label: 'Gross profit', w: '96px', right: true, def: true, sv: (r, s) => grossProfit60(r, s) ?? -Infinity, cell: (r, s) => { const v = grossProfit60(r, s); return v == null ? '—' : <span title="Last 60 days: sales − COGS / unit × units sold" style={{ color: v < 0 ? TK.red : TK.ink, fontWeight: 600 }}>{v < 0 ? '−' : ''}{total(Math.abs(v))}</span> }, gv: st => st.gp60 ?? -Infinity, gcell: g => { const v = g.stats.gp60; return v == null ? '—' : <span style={{ color: v < 0 ? TK.red : TK.ink, fontWeight: 600 }}>{v < 0 ? '−' : ''}{total(Math.abs(v))}</span> } },
    // Columns chooser (hidden by default)
    { k: 'gap', label: 'Gap vs P&L', w: '84px', right: true, def: wide, sv: r => vPct(r) ?? -Infinity, cell: r => signed(vPct(r), false), gv: st => st.gap ?? -Infinity, gcell: g => signed(g.stats.gap, false) },
    { k: 'rate', label: isImp ? 'Goods rate' : 'Product rate', w: '100px', right: true, sv: r => r.rate ?? -Infinity, cell: r => unit(r.rate) },
    ...(isImp ? [{ k: 'duty', label: 'Duty / unit', w: '90px', right: true, sv: r => r.duty || 0, cell: r => unit(r.duty) }, { k: 'fc', label: 'Freight + CHA', w: '100px', right: true, sv: r => (r.frt || 0) + (r.cha || 0), cell: r => unit((r.frt || 0) + (r.cha || 0)) }] : []),
    ...(isAll ? [{ k: 'extras', label: 'Landed extras', w: '100px', right: true, sv: r => extras(r), cell: r => unit(extras(r)) }, { k: 'dq', label: 'Domestic qty', w: '96px', right: true, sv: r => r.dq || 0, cell: r => fmtQty(r.dq || 0) }, { k: 'iq', label: 'Import qty', w: '90px', right: true, sv: r => r.iq || 0, cell: r => fmtQty(r.iq || 0) }] : []),
    { k: 'pack', label: 'Packaging ₹', w: '96px', right: true, sv: r => r.pack || 0, cell: r => unit(r.pack) },
    { k: 'band', label: 'Band %', w: '70px', right: true, sv: r => r.band ?? -1, cell: r => (r.band != null ? `${+(r.band * 100).toFixed(1)}%` : '—') },
    { k: 'dexp', label: 'Direct exp ₹', w: '96px', right: true, sv: r => r.dexp || 0, cell: r => unit(r.dexp) },
    { k: 'prev', label: `COGS ${prevLabel}`, w: '96px', right: true, sv: r => r.prev ?? -Infinity, cell: r => unit(r.prev) },
    { k: 'vendor', label: 'Main vendor', w: 'minmax(140px, 1fr)', sv: r => r.vendor || '', cell: r => <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }} title={r.vendor}>{r.vendor || '—'}</span> },
  ]
}
// Excel rows for the current view: group rows and SKU rows, in the order shown (expanded or not, every SKU is included).
function exportRowsOf(tree, skus, isAll) {
  const out = []
  const skuRow = (r, depth) => {
    const s = skus[r.k] || {}, a = aspInfo(s)
    out.push({ Level: 'SKU', Depth: depth, Category: s.cat || '', 'Sub-category': s.sub || '', SKU: r.k, Name: s.name || '', ...(isAll ? { Source: r.src || '' } : {}), 'Qty bought': r.qty ?? 0, 'Value bought ₹': valueBought(r),
      'COGS / unit': r.cogs, 'ASP ex-GST': a?.asp ?? null, 'ASP window (days)': a?.days ?? null, 'COGS % of price': a ? r.cogs / a.asp : null, 'Δ% vs prev month': dPct(r), 'P&L COGS today': r.cur ?? null, 'Gap vs P&L': vPct(r), 'Units sold 60d': units60(s), 'Sales 60d ₹': s.rev60 || 0, 'Gross profit 60d ₹': grossProfit60(r, s),
      'SKUs': 1, 'SKUs with COGS > 50%': a && r.cogs / a.asp > 0.5 ? 1 : 0 })
  }
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      if (n.type === 'sku') { skuRow(n.r, depth); continue }
      const st = n.stats
      out.push({ Level: n.level === 'cat' ? 'Category' : 'Sub-category', Depth: depth, Category: n.cat || '', 'Sub-category': n.level === 'sub' ? n.name : '', SKU: '', Name: n.name, ...(isAll ? { Source: '' } : {}), 'Qty bought': st.qty, 'Value bought ₹': st.value,
        'COGS / unit': st.avgCogs, 'ASP ex-GST': st.avgAsp, 'ASP window (days)': null, 'COGS % of price': st.cogsPct, 'Δ% vs prev month': st.dPct, 'P&L COGS today': st.avgCur, 'Gap vs P&L': st.gap, 'Units sold 60d': st.units60, 'Sales 60d ₹': st.rev60, 'Gross profit 60d ₹': st.gp60,
        'SKUs': st.n, 'SKUs with COGS > 50%': st.over50 })
      walk(n.children, depth + 1)
    }
  }
  walk(tree, 0)
  return out
}
// One SKU row / one group row of the SKU explorer (memoised; see SkuTable).
const flagsOf = (r, s) => { const a = aspInfo(s), p = a ? r.cogs / a.asp : null, v = vPct(r); return [r.rb === 'carried' && r.rf ? `carried from ${mon3(r.rf)}` : null, (p != null && p > 1) || (v != null && Math.abs(v) > 2) ? 'check mapping' : null, r.prov ? 'provisional' : null].filter(Boolean) }
const SkuRowView = memo(function SkuRowView({ r, depth, visible, grid, s, picked, onRow }) {
  const where = [s?.cat, s?.sub].filter(Boolean).join(' › ')
  const line = [r.k, where, ...flagsOf(r, s)].filter(Boolean).join(' · ')
  return (
    <div role="row" tabIndex={0} onClick={() => onRow(r)} onKeyDown={e => { if (e.key === 'Enter') onRow(r) }} className="pc-skurow"
      style={{ ...grid, paddingLeft: 14 + depth * 22 + (depth ? 22 : 0), minHeight: 50, borderBottom: `1px solid ${TK.line}`, fontSize: 13, cursor: 'pointer', background: picked ? TK.navBg : undefined }}>
      {visible.map(c => (c.k === 'product'
        ? <div key="product" style={{ minWidth: 0 }}><div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={s?.name || r.k}>{s?.name || r.k}</div>
          <div style={{ fontSize: 11.5, color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={line}>{line}</div></div>
        : <div key={c.k} style={{ ...(c.right ? r0 : {}), minWidth: 0 }}>{c.cell ? c.cell(r, s) : null}</div>))}
    </div>
  )
})
const GroupRowView = memo(function GroupRowView({ n, depth, visible, grid, isOpen, view, onToggle }) {
  const st = n.stats
  return (
    <div role="row" tabIndex={0} aria-expanded={isOpen} onClick={() => onToggle(n.key)} onKeyDown={e => { if (e.key === 'Enter') onToggle(n.key) }} className={`pc-grouprow pc-group-${n.level}`}
      style={{ ...grid, paddingLeft: 14 + depth * 22, minHeight: 50, borderBottom: `1px solid ${TK.line}`, fontSize: 13, cursor: 'pointer', background: n.level === 'cat' ? '#fbfaf7' : undefined }}>
      {visible.map(c => (c.k === 'product'
        ? <div key="product" style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden="true" style={{ width: 14, flex: 'none', color: TK.muted, fontSize: 11, transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>▶</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><span style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={n.name}>{n.name}</span>
              {st.over50 > 0 && <span className="pc-over50" title="SKUs with COGS above 50% of the selling price" style={{ fontSize: 11, fontWeight: 600, color: TK.red, background: TK.redBg, borderRadius: 999, padding: '1px 6px', whiteSpace: 'nowrap', flex: 'none' }}>{st.over50} &gt; 50%</span>}</div>
            <div style={{ fontSize: 11.5, color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...NUM }}>{st.n.toLocaleString('en-IN')} SKU{st.n === 1 ? '' : 's'}{view === 'sub' && n.cat ? ` · ${n.cat}` : ''}{n.level === 'cat' ? ` · ${n.children.length} sub-categor${n.children.length === 1 ? 'y' : 'ies'}` : ''}</div>
          </div></div>
        : <div key={c.k} style={{ ...(c.right ? r0 : {}), minWidth: 0 }}>{c.gcell ? c.gcell(n) : null}</div>))}
    </div>
  )
})
export function SkuTable({ id, source, rows, skus, month, monthOptions, setMonth, monthLoading, partial, chip, setChip, onRow, pickedKey, exportRef, exportName, onExportAll, exporting }) {
  const prevLabel = month ? mon3(prevMonth(month)) : 'prev'
  const wide = useBreakpoint().width >= 1536
  const cols = useMemo(() => colsFor(source, partial, prevLabel, wide), [source, partial, prevLabel, wide])
  const storeKey = `pc.cols4.${source}`
  const [shown, setShown] = useState(() => { try { const v = JSON.parse(localStorage.getItem(storeKey) || 'null'); if (Array.isArray(v)) return v } catch { /* */ } return null })
  const visible = useMemo(() => cols.filter(c => c.k === 'product' || (shown ? shown.includes(c.k) : c.def)), [cols, shown])
  const [view, setView] = useState('sub')
  const [open, setOpen] = useState(() => new Set())
  const [sort, setSort] = useState({ k: 'sales', dir: 'desc' })
  const [colsOpen, setColsOpen] = useState(false)
  const counts = useMemo(() => Object.fromEntries(QUICK.map(([k, , f]) => [k, rows.filter(r => f(r, skus[r.k])).length])), [rows, skus])
  const quick = QUICK.filter(([k]) => k === 'all' || k === chip || counts[k] > 0)
  const filtered = useMemo(() => { const f = (QUICK.find(q => q[0] === chip) || QUICK[0])[2]; return rows.filter(r => f(r, skus[r.k])) }, [rows, skus, chip])
  // Tree for the view, sorted within each level by the chosen column.
  const tree = useMemo(() => {
    const col = cols.find(c => c.k === sort.k) || cols.find(c => c.k === 'sales')
    const val = n => (n.type === 'sku' ? col.sv(n.r, skus[n.r.k]) : col.k === 'product' ? n.name.toLowerCase() : (col.gv ? col.gv(n.stats) : 0))
    const cmp = (a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) }
    const sortDeep = nodes => [...nodes].sort(cmp).map(n => (n.children ? { ...n, children: sortDeep(n.children) } : n))
    return sortDeep(groupTree(filtered, skus, view))
  }, [filtered, skus, view, sort, cols])
  useEffect(() => { if (exportRef) exportRef.current = () => download(`${exportName || 'product_cost'}_${view === 'cat' ? 'by_category' : view === 'sub' ? 'by_subcategory' : 'by_sku'}_${month}`, exportRowsOf(tree, skus, source === 'overall')) }, [exportRef, exportName, tree, skus, view, month, source])
  const allKeys = useMemo(() => { const ks = []; const walk = ns => ns.forEach(n => { if (n.type === 'group') { ks.push(n.key); walk(n.children) } }); walk(tree); return ks }, [tree])
  const anyOpen = allKeys.some(k => open.has(k))
  const toggle = useCallback(key => setOpen(o => { const x = new Set(o); if (x.has(key)) x.delete(key); else x.add(key); return x }), [])
  const onRowRef = useRef(onRow)
  useEffect(() => { onRowRef.current = onRow }, [onRow])
  const onRowStable = useCallback(r => onRowRef.current(r), [])
  const toggleCol = k => {
    const cur = shown || cols.filter(c => c.def).map(c => c.k)
    const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k]
    setShown(next); try { localStorage.setItem(storeKey, JSON.stringify(next)) } catch { /* */ }
  }
  const grid = useMemo(() => ({ display: 'grid', gridTemplateColumns: visible.map(c => c.w).join(' '), columnGap: 12, alignItems: 'center', padding: '0 14px' }), [visible])
  const minW = visible.reduce((a, c) => a + (parseInt(c.w.replace(/^minmax\(/, ''), 10) || 0), 0) + 12 * (visible.length - 1) + 28
  const sortLabel = { sales: 'sales (60 days)', cogs: 'COGS / unit', asp: 'ASP', pct: 'COGS % of price', dPct: 'change vs last month', gap: 'gap vs P&L', qty: 'quantity', product: 'name' }[sort.k] || 'the chosen column'
  const nGroups = view === 'sku' ? null : tree.length
  // Totals of the SKUs shown (filters, chips and search applied): the sticky row under the header.
  const totals = useMemo(() => filtered.reduce((a, r) => { const sk = skus[r.k]; return { qty: a.qty + (r.qty || 0), value: a.value + valueBought(r), units: a.units + units60(sk), gp: a.gp + (grossProfit60(r, sk) ?? 0) } }, { qty: 0, value: 0, units: 0, gp: 0 }), [filtered, skus])
  const flat = useMemo(() => { const out = []; const walk = (ns, depth) => ns.forEach(n => { out.push([n, depth]); if (n.type === 'group' && open.has(n.key)) walk(n.children, depth + 1) }); walk(tree, 0); return out }, [tree, open])
  const [shownN, onBoxScroll] = useProgressive(flat.length, `${view}|${chip}|${sort.k}|${sort.dir}|${month}|${rows.length}`)
  // Rows are memoised: loading the next batch of rows while scrolling renders only the new rows.
  return (
    <DCard id={id}
      title={<div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}><h2 style={H2}>SKU cost explorer</h2><span className="pc-sku-count" style={{ ...NUM, fontSize: 13, fontWeight: 600, color: TK.muted }}>{filtered.length.toLocaleString('en-IN')} SKUs{nGroups != null ? ` · ${nGroups.toLocaleString('en-IN')} ${view === 'cat' ? 'categories' : 'sub-categories'}` : ''}</span></div>}
      note={monthLoading ? `Loading ${monthLabel(month)}…` : `Costed in ${monthLabel(month)}${partial ? ' (partial month)' : ''} · sorted by ${sortLabel} · click a ${view === 'sku' ? 'row for the full build-up' : 'group to open it, a SKU for its build-up'}`}
      action={<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Seg value={view} onChange={v => { setView(v); setOpen(new Set()) }} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} />
        {view !== 'sku' && <button type="button" onClick={() => setOpen(anyOpen ? new Set() : new Set(allKeys))} style={{ ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: '0 4px', whiteSpace: 'nowrap' }}>{anyOpen ? 'Collapse all' : 'Expand all'}</button>}
        <Dropdown value={month} onChange={v => setMonth(v)} options={monthOptions} style={{ fontSize: 12.5, padding: '6px 10px', borderRadius: 8, minHeight: 32, border: `1px solid ${TK.line2}`, color: TK.ink }} />
        <div style={{ position: 'relative' }}>
          <button type="button" onClick={() => setColsOpen(o => !o)} style={btn}>Columns ▾</button>
          {colsOpen && <div onMouseLeave={() => setColsOpen(false)} style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 50, background: TK.card, border: `1px solid ${TK.line}`, borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.10)', padding: 8, minWidth: 210 }}>
            {cols.filter(c => c.k !== 'product').map(c => <label key={c.k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, padding: '4px', cursor: 'pointer', color: TK.ink }}><input type="checkbox" checked={visible.some(v => v.k === c.k)} onChange={() => toggleCol(c.k)} />{c.label}</label>)}
          </div>}
        </div>
      </div>}>
      <div style={{ display: 'flex', gap: 8, margin: '14px 0', flexWrap: 'wrap' }}>
        {quick.map(([k, l]) => {
          const on = chip === k
          return <button key={k} type="button" aria-pressed={on} onClick={() => setChip(k)}
            style={{ ...F(600, 12.5), borderRadius: 999, padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap', background: on ? TK.green : TK.card, color: on ? '#fff' : TK.ink, border: `1px solid ${on ? TK.green : TK.line2}` }}>
            {l} <span style={{ ...NUM, opacity: 0.7, marginLeft: 3 }}>{(k === 'all' ? rows.length : counts[k]).toLocaleString('en-IN')}</span></button>
        })}
      </div>
      <div className="pc-skus-box" onScroll={onBoxScroll} style={{ overflow: 'auto', maxHeight: 560, border: `1px solid ${TK.line}`, borderRadius: 10 }}>
        <div style={{ minWidth: minW }}>
          <div role="row" style={{ ...grid, position: 'sticky', top: 0, zIndex: 1, background: TK.head, height: 38, borderBottom: `1px solid ${TK.line2}`, fontSize: 11.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.03em', color: TK.muted }}>
            {visible.map(c => <button key={c.k} type="button" onClick={() => setSort(s => ({ k: c.k, dir: s.k === c.k && s.dir === 'desc' ? 'asc' : 'desc' }))}
              style={{ all: 'unset', display: 'block', minWidth: 0, cursor: 'pointer', textAlign: c.right ? 'right' : 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11.5, fontWeight: 600, letterSpacing: '.03em', textTransform: 'uppercase', color: sort.k === c.k ? TK.ink : TK.muted }}>
              {c.label}{sort.k === c.k ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</button>)}
          </div>
          <div role="row" className="pc-total-row" style={{ ...grid, position: 'sticky', top: 38, zIndex: 1, background: TK.card, minHeight: 36, borderBottom: `1px solid ${TK.line2}`, fontSize: 13, fontWeight: 700 }}>
            {visible.map(c => <div key={c.k} style={{ ...(c.right ? r0 : {}), minWidth: 0, whiteSpace: 'nowrap' }}>{c.k === 'product' ? <>Total <span style={{ fontWeight: 500, color: TK.muted }}>· {filtered.length.toLocaleString('en-IN')} SKUs shown</span></> : c.k === 'qty' ? (totals.qty ? fmtQty(totals.qty) : '—') : c.k === 'value' ? (totals.value > 0 ? total(totals.value) : '—') : c.k === 'units' ? (totals.units ? fmtQty(totals.units) : '—') : c.k === 'gp' ? (totals.units ? <span style={{ color: totals.gp < 0 ? TK.red : TK.ink }}>{totals.gp < 0 ? '−' : ''}{total(Math.abs(totals.gp))}</span> : '—') : null}</div>)}
          </div>
          {flat.slice(0, shownN).map(([n, depth]) => (n.type === 'sku'
            ? <SkuRowView key={`${n.key}-${depth}`} r={n.r} depth={depth} visible={visible} grid={grid} s={skus[n.r.k]} picked={pickedKey === n.r.k} onRow={onRowStable} />
            : <GroupRowView key={`${n.key}-${depth}`} n={n} depth={depth} visible={visible} grid={grid} isOpen={open.has(n.key)} view={view} onToggle={toggle} />))}
          {!tree.length && <div style={{ padding: 16, color: TK.muted }}>{monthLoading ? 'Loading…' : 'No SKUs match.'}</div>}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 12, color: TK.muted, flexWrap: 'wrap', gap: 8 }}>
        <span>Cost split: <b style={{ color: TK.green }}>■</b> product <b style={{ color: TK.green3 }}>■</b> import duty + freight <b style={{ color: TK.green2 }}>■</b> packaging <b style={{ color: TK.gold }}>■</b> direct expense · ASP: last 30 days ex-GST (<b style={{ fontWeight: 600 }}>60d</b> = fewer than 10 units, so 60 days) · group figures weighted by units sold</span>
        {onExportAll && <button type="button" disabled={exporting} onClick={onExportAll} style={{ ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: exporting ? 'wait' : 'pointer', padding: 0, whiteSpace: 'nowrap' }} title="Every SKU and month of the picked range, one row per SKU-month">{exporting ? 'Preparing Excel…' : 'All months (Excel)'}</button>}
      </div>
    </DCard>
  )
}
const prevMonth = m => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// ── Two-line scrolling list (Cost movement, Vendor savings, Shipments, Duty) ──
export function ListRow({ title, sub, mid, value, valueColor, onClick, titleAttr }) {
  return (
    <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={onClick ? e => { if (e.key === 'Enter') onClick() } : undefined}
      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: `1px solid ${TK.line}`, cursor: onClick ? 'pointer' : 'default' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={titleAttr}>{title}</div>
        <div style={{ fontSize: 11.5, color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...NUM }}>{sub}</div>
      </div>
      {mid}
      <span style={{ ...F(700, 14, TK.display), ...NUM, color: valueColor || TK.ink, minWidth: 64, textAlign: 'right', whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  )
}
export function ScrollList({ children, className = 'pc-list' }) {
  return <div className={className} style={{ maxHeight: 340, overflowY: 'auto', paddingRight: 4, marginTop: 8 }}>{children}</div>
}
const chipTxt = { fontSize: 11.5, fontWeight: 600, color: TK.ink2, background: TK.chip, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }
const allLink = { ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0, alignSelf: 'flex-start', marginTop: 8 }

// Cost movement: top 10 in the card (scrolls), all in the drawer.
export function MovementList({ rows, skus, month, partial, onRow }) {
  const [dir, setDir] = useState('up')
  const [all, setAll] = useState(false)
  const mv = useMemo(() => movement(rows, skus), [rows, skus])
  const list = dir === 'up' ? mv.up : mv.down
  const line = r => <ListRow key={r.k} title={r.s?.name || r.k} titleAttr={r.s?.name} sub={`${r.k} · ${unit(r.prev)} → ${unit(r.cogs)}`} onClick={() => { setAll(false); onRow(r) }}
    mid={<span style={chipTxt}>{r.cause}</span>} value={signedPct(r.dPct)} valueColor={r.dPct > 0 ? TK.red : TK.good} />
  return (
    <>
      <DCard title="Cost movement" note={month ? `${monthLabel(month)} vs ${monthLabel(prevMonth(month))} · COGS per unit` : ''} action={<Seg value={dir} onChange={setDir} options={[['up', 'Increases'], ['down', 'Decreases']]} />}>
        {partial ? <div style={{ ...muted, marginTop: 10 }}>Not compared: {monthLabel(month)} is a partial month.</div> : <>
          <ScrollList className="pc-list pc-moves">{list.slice(0, 10).map(line)}{!list.length && <div style={{ ...muted, paddingTop: 10 }}>No {dir === 'up' ? 'increases' : 'decreases'} this month.</div>}</ScrollList>
          {list.length > 10 && <button type="button" onClick={() => setAll(true)} style={allLink}>Show all {list.length}</button>}
        </>}
      </DCard>
      <Drawer open={all} onClose={() => setAll(false)} title={`Cost ${dir === 'up' ? 'increases' : 'decreases'}`} sub={`${monthLabel(month)} vs ${month ? monthLabel(prevMonth(month)) : ''} · ${list.length} SKUs`}>
        <div className="pc-list">{list.map(line)}</div>
      </Drawer>
    </>
  )
}

// Vendor savings: ₹ total as the headline, top 10 in the card; the drawer has all of them and a Vendor spend tab.
export function VendorSavings({ id, list = [], vendors = [], single, singleTop = [], rangeLabel, title = 'Vendor savings' }) {
  const [open, setOpen] = useState(null) // null | 'save' | 'spend'
  const [exp, setExp] = useState(null)
  const sum = list.reduce((a, x) => a + (x.saving || 0), 0)
  const line = (x, inDrawer) => {
    const best = x.vendors[0], hi = x.vendors.at(-1), both = new Set(x.vendors.map(v => v.source).filter(Boolean)).size > 1
    return (
      <div key={x.key}>
        <ListRow title={`${x.name || x.sku}${both ? '  (Dom + Imp)' : ''}`} titleAttr={`${x.sku} · ${x.name || ''}`} sub={`Best ${best.vendor} · ${x.vendors.length} vendors`}
          onClick={inDrawer ? () => setExp(e => (e === x.key ? null : x.key)) : () => { setOpen('save'); setExp(x.key) }}
          mid={<span style={{ ...NUM, fontSize: 12.5, color: TK.ink2, width: 120, textAlign: 'right', whiteSpace: 'nowrap' }}>{unit(best.rate)} – {unit(hi.rate)}</span>} value={total(x.saving)} />
        {inDrawer && exp === x.key && <div style={{ background: TK.bg, borderRadius: 8, padding: '6px 10px', margin: '0 0 8px' }}>
          {x.vendors.map(v => <div key={v.vendor + v.source} style={{ display: 'flex', gap: 10, fontSize: 12.5, padding: '3px 0', ...NUM }}><span style={{ flex: 1, minWidth: 0 }}>{v.vendor}{v.source ? <span style={{ color: TK.muted }}> · {v.source === 'import' ? 'Import' : 'Domestic'}</span> : ''}</span><span style={{ color: TK.muted }}>{fmtQty(v.qty)} units</span><b>{unit(v.rate)}</b><span style={{ width: 56, textAlign: 'right', color: v.gapPct ? TK.red : TK.good }}>{v.gapPct ? `+${pctTxt(v.gapPct)}` : 'best'}</span></div>)}
        </div>}
      </div>
    )
  }
  return (
    <>
      <DCard id={id} title={title}
        note={`${list.length.toLocaleString('en-IN')} SKUs bought from 2+ vendors · saving if every unit had been bought at the best rate, ${rangeLabel}`}
        action={<span style={{ ...F(700, 18, TK.display), ...NUM, color: TK.good }}>{total(sum)}</span>}>
        <ScrollList className="pc-list pc-vendors">{list.slice(0, 10).map(x => line(x, false))}{!list.length && <div style={{ ...muted, paddingTop: 10 }}>No SKU was bought from more than one vendor.</div>}</ScrollList>
        <div style={{ display: 'flex', gap: 16 }}>
          {list.length > 10 && <button type="button" onClick={() => setOpen('save')} style={allLink}>Show all {list.length}</button>}
          <button type="button" onClick={() => setOpen('spend')} style={allLink}>Vendor spend</button>
        </div>
      </DCard>
      <Drawer open={!!open} onClose={() => setOpen(null)} title="Vendors" sub={rangeLabel}>
        <div style={{ marginBottom: 12 }}><Seg value={open || 'save'} onChange={setOpen} options={[['save', `Savings at best rate · ${total(sum)}`], ['spend', 'Vendor spend']]} /></div>
        {open === 'save' && <div className="pc-list">{list.map(x => line(x, true))}</div>}
        {open === 'spend' && <VendorSpend vendors={vendors} single={single} singleTop={singleTop} />}
      </Drawer>
    </>
  )
}
function VendorSpend({ vendors, single, singleTop }) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div>
        {vendors.map(v => <ListRow key={v.vendor + (v.source || '')} title={v.vendor} sub={`${v.source ? `${v.source} · ` : ''}${v.skus} SKUs${v.lastDate ? ` · last ${v.lastDate}` : ''}`} value={total(v.spend)} />)}
      </div>
      {single && <div>
        <div style={{ ...F(700, 14, TK.display), margin: '4px 0' }}>Single-vendor SKUs: {(single.n || 0).toLocaleString('en-IN')} · {total(single.spend)}</div>
        {singleTop.slice(0, 20).map(x => <ListRow key={x.key} title={x.name || x.sku} sub={`${x.sku} · ${x.vendor}`} value={total(x.spend)} />)}
      </div>}
    </div>
  )
}

// ── Data health ───────────────────────────────────────────────────────────────
// cards: gap cards sorted by ₹ (server); extra: cards shown first (e.g. Import reconciliation). Up to 8; the 8th is
// "N more" when there are more, opening the rest in the drawer.
function HealthCard({ c, onOpen }) {
  // c.big / c.small / c.bigColor override the value line (e.g. the Import reconciliation card).
  const n = c.value ?`${c.count.toLocaleString('en-IN')} ${c.kind === 'revenue' ? 'SKUs' : 'items'}` : 'items'
  return (
    <button type="button" onClick={() => onOpen(c)} title={c.scope ? `Counts over: ${c.scope}` : undefined}
      style={{ display: 'block', textAlign: 'left', border: `1px solid ${TK.line}`, borderRadius: 12, padding: '12px 14px', background: TK.card, cursor: 'pointer', fontFamily: TK.text, color: TK.ink, minWidth: 0 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={c.title}>{c.title}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, margin: '4px 0', minWidth: 0 }}>
        <span style={{ ...F(700, 18, TK.display), ...NUM, whiteSpace: 'nowrap', color: c.bigColor || TK.ink }}>{c.big ?? (c.value ? total(c.value) : c.count.toLocaleString('en-IN'))}</span>
        <span style={{ ...NUM, fontSize: 12, color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.small ?? n}</span>
      </div>
      {c.scope && <div style={{ fontSize: 11.5, color: TK.muted, marginBottom: 2 }}>{c.scope[0].toUpperCase() + c.scope.slice(1)}</div>}
      <div style={{ fontSize: 11.5, color: TK.muted }}>Fix in <b style={{ color: TK.green, fontWeight: 600 }}>{c.fix}</b></div>
    </button>
  )
}
export function DataHealth({ cards, atStake, onOpen, extra = [] }) {
  const [more, setMore] = useState(false)
  const all = [...extra, ...cards]
  const showN = all.length > 8 ? 7 : all.length
  const rest = all.slice(showN)
  const open = c => (c.onOpen ? c.onOpen() : onOpen(c))
  return (
    <>
      <section id="pc-gaps" style={{ background: TK.card, borderRadius: 16, border: `1px solid ${TK.border}`, padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={H2}>Data health {atStake > 0 && <span style={{ ...NUM, fontSize: 14, color: TK.red, marginLeft: 6 }}>{total(atStake)} of purchases not in COGS</span>}</h2>
          <span style={muted}>Sorted by ₹ at stake · click for the list · each says where to fix it</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(max(230px, calc(25% - 8px)), 1fr))', gap: 10, marginTop: 12 }}>
          {all.slice(0, showN).map(c => <HealthCard key={c.key} c={c} onOpen={open} />)}
          {rest.length > 0 && <button type="button" onClick={() => setMore(true)} style={{ display: 'block', textAlign: 'left', border: `1px solid ${TK.line}`, borderRadius: 12, padding: '12px 14px', background: TK.card, cursor: 'pointer', fontFamily: TK.text, color: TK.ink }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{rest.length} more gap type{rest.length > 1 ? 's' : ''}</div><div style={{ fontSize: 11.5, color: TK.muted, marginTop: 2 }} title={rest.map(c => c.title).join(', ')}>Smaller amounts · open for the list</div>
            <div style={{ margin: '4px 0' }}><span style={{ ...F(700, 18, TK.display), ...NUM }}>{total(rest.reduce((a, c) => a + (c.value || 0), 0))}</span></div>
            <div style={{ fontSize: 11.5, color: TK.muted }}>Fix in <b style={{ color: TK.green, fontWeight: 600 }}>see all</b></div>
          </button>}
        </div>
      </section>
      <Drawer open={more} onClose={() => setMore(false)} title="Data health: the rest" sub={`${rest.length} more gap types`}>
        <div style={{ display: 'grid', gap: 10 }}>{rest.map(c => <HealthCard key={c.key} c={c} onOpen={x => { setMore(false); open(x) }} />)}</div>
      </Drawer>
    </>
  )
}
