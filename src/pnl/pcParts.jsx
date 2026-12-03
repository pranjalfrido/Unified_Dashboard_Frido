import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { C } from '../utils.js'
import { KPICard, Card, Dropdown, Delta } from '../components.jsx'
import InfoPopover from '../responsive/InfoPopover.jsx'
import { monthLabel, basisOf, packBasisLabel, movement } from './productCostViews.js'
import { PC_TABS, QUICK, PREVIEW_INFO, GAP_COLS, aspOf, dPct, vPct, extras } from './pcDefs.jsx'
import { SkuDetail } from './ProductCostDetail.jsx'
import { unit, total, pctTxt, signedPct, fmtQty, download } from './productCostFmt.js'

// Product Cost Analysis redesign (docs/PRODUCT_COST_REDESIGN_PROMPT.md): the laptop / desktop building blocks shared
// by the Overall, Domestic and Import sub-tabs. Display only: every number comes from /api/product-cost.
const G = 16 // gutter
const muted = { fontSize: 12, color: C.t3 }
const T15 = { fontSize: 15, fontWeight: 700, color: C.t1 }

// ── Layout ────────────────────────────────────────────────────────────────────
export function Row({ cols = '1fr 1fr', height, children, style }) {
  // height: a fixed row height (cards fill it and scroll inside), so the cards of a row are always equal.
  return <div style={{ display: 'grid', gridTemplateColumns: cols, gap: G, alignItems: 'stretch', minWidth: 0, ...(height ? { gridTemplateRows: `${height}px` } : {}), ...style }}>{children}</div>
}
export function PcCard({ title, note, action, children, style, id }) {
  return (
    <div id={id} style={{ minWidth: 0, height: '100%' }}>
      <Card fill style={{ display: 'flex', flexDirection: 'column', ...style }} title={title && <span style={T15}>{title}</span>} note={note} action={action}>{children}</Card>
    </div>
  )
}
export function Toggle({ value, onChange, options }) {
  return (
    <div role="group" style={{ display: 'inline-flex', padding: 2, borderRadius: 8, background: C.hov, border: `1px solid ${C.border}` }}>
      {options.map(([id, l]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
        style={{ fontSize: 12, fontWeight: value === id ? 700 : 500, padding: '4px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', background: value === id ? C.card : 'transparent', color: value === id ? C.t1 : C.t2, boxShadow: value === id ? C.sh1 : 'none', fontFamily: 'var(--font)' }}>{l}</button>)}
    </div>
  )
}
export function Chip({ on, onClick, children, count }) {
  return <button type="button" aria-pressed={on} onClick={onClick}
    style={{ fontSize: 12, fontWeight: on ? 700 : 500, padding: '4px 10px', borderRadius: 999, border: `1px solid ${on ? C.acc : C.border}`, background: on ? C.acl : C.card, color: on ? C.acd || C.t1 : C.t2, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'var(--font)' }}>
    {children}{count != null && <span style={{ marginLeft: 5, color: C.t3, fontWeight: 500 }}>{count.toLocaleString('en-IN')}</span>}
  </button>
}
export function Tag({ tone = 'grey', children, title }) {
  const t = { grey: ['var(--hov)', C.t2], green: ['var(--G)', 'var(--Gt)'], blue: ['var(--B)', 'var(--Bt)'], amber: ['var(--A)', 'var(--At)'], red: ['var(--R)', 'var(--Rt)'] }[tone]
  return <span title={title} style={{ display: 'inline-block', fontSize: 11, fontWeight: 600, background: t[0], color: t[1], borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap', lineHeight: 1.5 }}>{children}</span>
}

// Right-side drawer (about 40% wide). Esc or the backdrop closes it.
export function Drawer({ open, onClose, title, sub, children, width = '40%' }) {
  useEffect(() => {
    if (!open) return
    const k = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Detail'} style={{ position: 'fixed', inset: 0, zIndex: 600 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)' }} />
      <div className="pc-drawer" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width, minWidth: 520, maxWidth: '100vw', background: C.card, boxShadow: '-8px 0 32px rgba(0,0,0,.18)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '16px 20px', borderBottom: `1px solid ${C.border}` }}>
          <div style={{ minWidth: 0 }}><div style={{ ...T15, fontSize: 16 }}>{title}</div>{sub && <div style={{ ...muted, marginTop: 2 }}>{sub}</div>}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: `1px solid ${C.border}`, background: C.card, borderRadius: 8, padding: '4px 10px', cursor: 'pointer', color: C.t2, fontSize: 13 }}>✕</button>
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px 32px', minWidth: 0 }}>{children}</div>
      </div>
    </div>, document.body)
}

// ── Header ────────────────────────────────────────────────────────────────────
// The source tabs: the same full-width sub-tab bar as every other page (.sales-tabs / .stab, equal widths, underline).
export function PcHeader({ tab, onSub }) {
  return (
    <div className="sales-tabs" role="tablist" aria-label="Source">
      {PC_TABS.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} type="button" className={`stab${tab === id ? ' active' : ''}`} style={{ fontSize: 13 }} onClick={() => tab !== id && onSub(id)}>{l}</button>)}
    </div>
  )
}
// Page title + "Preview · not used in P&L ⓘ" (full text in the popover); starts the filter row.
export function PcTitle() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginRight: 6 }}>
      <span style={{ fontSize: 15, fontWeight: 700, color: C.t1, whiteSpace: 'nowrap' }}>Product Cost Analysis</span>
      <InfoPopover text={PREVIEW_INFO} title="Preview · not used in P&L" asChild label="About this page">
        <span style={{ fontSize: 11.5, fontWeight: 600, color: C.t2, background: C.hov, border: `1px solid ${C.border}`, borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap', cursor: 'pointer' }}>Preview · not used in P&L ⓘ</span>
      </InfoPopover>
    </span>
  )
}

// Category / Sub-category / Vendor dropdowns + search, and the "Filtered: … ✕ Clear" strip.
export function FilterRow({ f, setFilter, cats, subs, vendors, right }) {
  const ddStyle = { fontSize: 12.5, padding: '6px 10px', borderRadius: 8, minWidth: 140, maxWidth: 200, minHeight: 32 }
  const active = [['category', 'Category'], ['sub', 'Sub-category'], ['vendor', 'Vendor'], ['search', 'Search']].filter(([k]) => f[k])
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <PcTitle />
      <Dropdown value={f.category} onChange={v => setFilter('category', v)} options={[{ id: '', label: 'All categories' }, ...cats.map(c => ({ id: c, label: c }))]} style={ddStyle} />
      <Dropdown value={f.sub} onChange={v => setFilter('sub', v)} options={[{ id: '', label: 'All sub-categories' }, ...subs.map(c => ({ id: c, label: c }))]} style={ddStyle} />
      <Dropdown value={f.vendor} onChange={v => setFilter('vendor', v)} options={[{ id: '', label: 'All vendors' }, ...vendors.map(c => ({ id: c, label: c }))]} style={{ ...ddStyle, maxWidth: 260 }} />
      <input type="search" placeholder="Search SKU, name, sub-category" value={f.search} onChange={e => setFilter('search', e.target.value)}
        style={{ fontSize: 12.5, padding: '6px 10px', border: `1px solid ${C.border2}`, borderRadius: 8, background: C.card, color: C.t1, minWidth: 190, minHeight: 32, fontFamily: 'var(--font)' }} />
      {active.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.t3 }}>
          <span>Filtered:</span>
          {active.map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k, '')} style={{ fontSize: 12, border: `1px solid ${C.border}`, background: C.card, borderRadius: 999, padding: '2px 8px', cursor: 'pointer', color: C.t1 }}>{l}: {f[k]} ✕</button>)}
          <button type="button" onClick={() => active.forEach(([k]) => setFilter(k, ''))} style={{ fontSize: 12, border: 'none', background: 'none', textDecoration: 'underline', cursor: 'pointer', color: C.acc }}>Clear</button>
        </div>
      )}
      <div style={{ marginLeft: 'auto' }}>{right}</div>
    </div>
  )
}

// ── KPI strip ─────────────────────────────────────────────────────────────────
// tiles: [{ label, value, delta (fraction), invert (cost: up = red), neutral (spend / volume: grey, no good / bad), deltaPts,
//          sub, spark: [numbers], onClick, partial }]
const deltaText = t => (t.deltaPts ? `${t.delta > 0 ? '+' : ''}${(t.delta * 100).toFixed(1)} pts` : signedPct(t.delta))
export function KpiStrip({ tiles }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: G, height: 104 }}>
      {tiles.map(t => (
        <KPICard key={t.label} label={t.label} value={<span style={{ whiteSpace: 'nowrap' }}>{t.value}</span>} valueSize={20} gap={2} onClick={t.onClick}
          badge={t.delta != null && Number.isFinite(t.delta)
            ? (t.neutral
              ? <span className="kpi-delta" style={{ background: 'var(--hov)', color: C.t2 }} title="Spend / volume: neither good nor bad"><span className="dot" />{deltaText(t)}</span>
              : <Delta value={t.delta} invert={t.invert}>{deltaText(t)}</Delta>)
            : null}
          sub={t.partial ? <span style={{ color: C.amber.tx }}>{t.partial}</span> : t.sub}
          spark={t.spark && t.spark.filter(v => v != null).length > 1 ? t.spark.map(v => ({ v: v ?? 0 })) : null} sparkKey={t.label}
          style={{ justifyContent: 'center', height: '100%', boxSizing: 'border-box', padding: '10px 14px' }} />
      ))}
    </div>
  )
}

// ── Needs attention ───────────────────────────────────────────────────────────
// items: [{ key, text, scope, value, tone, onClick }]. The card shows the first 5 in full (they fit the row); the
// rest open in the drawer from "+N more". scope: what the line counts over (e.g. "Oct 26", "all uploaded months").
const SHOWN = 5
function AttentionRow({ it, first, onPick }) {
  return (
    <button type="button" onClick={it.onClick ? () => { onPick?.(); it.onClick() } : undefined} disabled={!it.onClick}
      style={{ display: 'flex', alignItems: 'baseline', gap: 10, textAlign: 'left', padding: '6px 2px', border: 'none', borderTop: first ? 'none' : `1px solid ${C.border}`, background: 'none', cursor: it.onClick ? 'pointer' : 'default', fontFamily: 'var(--font)', width: '100%' }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: it.tone === 'red' ? C.red.bd : it.tone === 'amber' ? C.amber.bd : C.acm, flexShrink: 0, transform: 'translateY(-2px)' }} />
      <span style={{ flex: 1, fontSize: 12.5, color: C.t1, lineHeight: 1.35 }}>{it.text}{it.scope && <span style={{ color: C.t3 }}> · {it.scope}</span>}</span>
      {it.value && <span style={{ fontSize: 12.5, fontWeight: 700, color: it.tone === 'red' ? C.red.tx : C.t1, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{it.value}</span>}
      {it.onClick && <span style={{ color: C.t3, fontSize: 12 }}>›</span>}
    </button>
  )
}
export function Attention({ items }) {
  const [all, setAll] = useState(false)
  // Show only the rows that fit the card completely (at most 5); measured, because a long line can wrap to 3 lines.
  const boxRef = useRef(null)
  const [fit, setFit] = useState(SHOWN)
  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      let n = 0
      for (const el of box.children) { if (el.offsetTop + el.offsetHeight <= box.clientHeight + 1) n += 1; else break }
      setFit(Math.max(1, Math.min(SHOWN, n)))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [items])
  const shown = Math.min(fit, items.length)
  const more = items.length - shown
  return (
    <>
      <PcCard title="Needs attention" note={items.length ? `${items.length} item${items.length > 1 ? 's' : ''}` : ''}
        action={more > 0 ? <button type="button" onClick={() => setAll(true)} style={{ fontSize: 12.5, border: 'none', background: 'none', color: C.acc, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'var(--font)' }}>+{more} more</button> : null}>
        {!items.length && <div style={muted}>Nothing stands out this month.</div>}
        <div ref={boxRef} className="pc-attention" style={{ display: 'flex', flexDirection: 'column', position: 'relative', height: '100%', overflow: 'hidden' }}>
          {items.slice(0, SHOWN).map((it, i) => <div key={it.key} style={{ visibility: i < shown ? 'visible' : 'hidden' }}><AttentionRow it={it} first={!i} /></div>)}
        </div>
      </PcCard>
      <Drawer open={all} onClose={() => setAll(false)} title="Needs attention" sub={`${items.length} items`}>
        {items.map((it, i) => <AttentionRow key={it.key} it={it} first={!i} onPick={() => setAll(false)} />)}
      </Drawer>
    </>
  )
}

// ── SKU cost explorer ─────────────────────────────────────────────────────────
function SplitBar({ r }) {
  const parts = [['Product', r.rate || 0, C.acc], ['Import extras', extras(r), C.blue.bd], ['Packaging', r.pack || 0, C.acs], ['Direct exp', r.dexp || 0, C.amber.bd]]
  const sum = parts.reduce((a, p) => a + p[1], 0)
  if (!sum) return <span style={muted}>—</span>
  return (
    <div title={parts.filter(p => p[1] > 0).map(p => `${p[0]} ${unit(p[1])}`).join(' · ')} style={{ display: 'flex', width: 96, height: 8, borderRadius: 4, overflow: 'hidden', background: C.hov }}>
      {parts.map(p => p[1] > 0 && <div key={p[0]} style={{ width: `${(p[1] / sum) * 100}%`, background: p[2] }} />)}
    </div>
  )
}
function BasisIcon({ r }) {
  const carried = r.rb === 'carried'
  const tip = `${basisOf(r).label} · ${packBasisLabel(r.pb)}${r.prov ? ' · provisional: import charges pending' : ''}`
  return <span title={tip} aria-label={tip} style={{ fontSize: 13, color: r.prov ? C.amber.tx : carried ? C.blue.tx : C.green.tx }}>{r.prov ? '◐' : carried ? '↻' : '●'}{r.pb === 'noBom' ? <span style={{ color: C.t3, marginLeft: 3, fontSize: 11 }}>no BOM</span> : ''}</span>
}
const SRC = { domestic: ['Dom', 'grey'], import: ['Imp', 'blue'], both: ['Dom + Imp', 'green'] }

// Columns: [key, label, default?, right?, sortValue(r, s), render(r, s)]
function columnsFor(source, partial) {
  const isImp = source === 'import', isAll = source === 'overall'
  const delta = r => { const d = dPct(r); return partial || d == null ? <span style={muted}>—</span> : <span style={{ color: d > 0.001 ? C.red.tx : d < -0.001 ? C.green.tx : C.t3 }}>{signedPct(d)}</span> }
  return [
    ['sku', 'SKU · product', true, false, r => r.k, (r, s) => <div style={{ minWidth: 180, maxWidth: 280, whiteSpace: 'normal' }}><b style={{ fontSize: 12.5 }}>{r.k}</b><div style={{ ...muted, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical' }}>{s?.name || s?.sub || ''}</div></div>],
    ...(isAll ? [['src', 'Source', true, false, r => r.src, r => { const x = SRC[r.src] || SRC.domestic; return <Tag tone={x[1]}>{x[0]}</Tag> }]] : []),
    ['qty', 'Qty', true, true, r => r.qty || 0, r => (r.qty ? fmtQty(r.qty) : <span style={muted}>—</span>)],
    ...(isImp ? [
      ['rate', 'Goods rate', true, true, r => r.rate, r => unit(r.rate)],
      ['duty', 'Duty', true, true, r => r.duty || 0, r => unit(r.duty)],
      ['fc', 'Freight + CHA', true, true, r => (r.frt || 0) + (r.cha || 0), r => unit((r.frt || 0) + (r.cha || 0))],
      ['landed', 'Landed', true, true, r => r.landed, r => <b style={{ fontWeight: 600 }}>{unit(r.landed)}</b>],
    ] : [['split', 'Unit cost split', true, false, r => r.cogs, r => <SplitBar r={r} />]]),
    ['cogs', 'COGS', true, true, r => r.cogs, r => <b>{unit(r.cogs)}</b>],
    ['dPct', 'Δ vs prev', true, true, r => dPct(r) ?? -Infinity, delta],
    ['pctPrice', 'COGS % of price', true, true, (r, s) => { const a = aspOf(s); return a ? r.cogs / a : -Infinity }, (r, s) => { const a = aspOf(s); if (!a) return <span style={muted}>—</span>; const p = r.cogs / a; return <span style={{ color: p > 0.5 ? C.red.tx : C.t1, fontWeight: p > 0.5 ? 700 : 400 }}>{pctTxt(p)}</span> }],
    ['cur', 'Current P&L COGS', true, true, r => r.cur ?? -Infinity, r => unit(r.cur)],
    ['varPct', 'Variance', true, true, r => vPct(r) ?? -Infinity, r => { const v = vPct(r); return v == null ? <span style={muted}>—</span> : <span style={{ color: Math.abs(v) > 0.25 ? C.amber.tx : C.t2 }}>{signedPct(v)}{Math.abs(v) > 2 ? ' ⚠' : ''}</span> }],
    ['sales60', 'Sales 60d', true, true, (r, s) => s?.rev60 || 0, (r, s) => (s?.rev60 ? total(s.rev60) : <span style={muted}>—</span>)],
    ['basis', 'Basis', true, false, r => r.rb, r => <BasisIcon r={r} />],
    // Columns chooser (hidden by default)
    ...(isImp ? [['split', 'Unit cost split', false, false, r => r.cogs, r => <SplitBar r={r} />]] : [['rate', 'Product rate', false, true, r => r.rate, r => unit(r.rate)]]),
    ...(isAll ? [['extras', 'Landed extras', false, true, r => extras(r), r => unit(extras(r))]] : []),
    ['pack', 'Packaging ₹', false, true, r => r.pack, r => unit(r.pack)],
    ['band', 'Band %', false, true, r => r.band ?? -1, r => (r.band != null ? `${+(r.band * 100).toFixed(1)}%` : '—')],
    ['dexp', 'Direct exp ₹', false, true, r => r.dexp, r => unit(r.dexp)],
    ['prev', 'Prev month COGS', false, true, r => r.prev ?? -Infinity, r => unit(r.prev)],
    ...(isAll ? [['dq', 'Domestic qty', false, true, r => r.dq || 0, r => fmtQty(r.dq || 0)], ['iq', 'Import qty', false, true, r => r.iq || 0, r => fmtQty(r.iq || 0)]] : []),
  ]
}

const PAGE = 25
export function SkuExplorer({ id, source, rows, skus, month, monthOptions, setMonth, monthLoading, partial, chip, setChip, onRow, onExport, exporting, pickedKey }) {
  const cols = useMemo(() => columnsFor(source, partial), [source, partial])
  const storeKey = `pc.cols.${source}`
  const [shown, setShown] = useState(() => { try { const v = JSON.parse(localStorage.getItem(storeKey) || 'null'); if (Array.isArray(v)) return v } catch { /* */ } return null })
  const visible = cols.filter(c => (shown ? shown.includes(c[0]) : c[2]))
  const [sort, setSort] = useState({ k: 'sales60', dir: 'desc' })
  const [page, setPage] = useState(0)
  const [colsOpen, setColsOpen] = useState(false)
  const counts = useMemo(() => Object.fromEntries(QUICK.map(([k, , f]) => [k, rows.filter(r => f(r, skus[r.k])).length])), [rows, skus])
  const quick = QUICK.filter(([k]) => k === 'all' || k === chip || counts[k] > 0)
  const list = useMemo(() => {
    const f = (QUICK.find(q => q[0] === chip) || QUICK[0])[2]
    const col = cols.find(c => c[0] === sort.k) || cols.find(c => c[0] === 'sales60')
    return rows.filter(r => f(r, skus[r.k])).sort((a, b) => { const x = col[4](a, skus[a.k]), y = col[4](b, skus[b.k]); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) })
  }, [rows, skus, chip, sort, cols])
  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const pg = Math.min(page, pages - 1)
  const toggleCol = k => {
    const cur = shown || cols.filter(c => c[2]).map(c => c[0])
    const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k]
    setShown(next); try { localStorage.setItem(storeKey, JSON.stringify(next)) } catch { /* */ }
  }
  const th = { position: 'sticky', top: 0, zIndex: 1, background: C.card, fontSize: 11.5, fontWeight: 700, color: C.t3, padding: '8px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap', cursor: 'pointer', userSelect: 'none' }
  const td = { fontSize: 12.5, color: C.t1, padding: '7px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap', verticalAlign: 'middle', fontVariantNumeric: 'tabular-nums' }
  const pageNums = [...new Set([0, pg - 1, pg, pg + 1, pages - 1].filter(p => p >= 0 && p < pages))].sort((a, b) => a - b)
  return (
    <PcCard id={id} title="SKU cost explorer" note={monthLoading ? `Loading ${monthLabel(month)}…` : `${list.length.toLocaleString('en-IN')} of ${rows.length.toLocaleString('en-IN')} SKUs · ${monthLabel(month)}${partial ? ' · partial month' : ''}`}
      action={<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Dropdown value={month} onChange={v => { setMonth(v); setPage(0) }} options={monthOptions} style={{ fontSize: 12.5, padding: '5px 10px', borderRadius: 8, minHeight: 30 }} />
        <div style={{ position: 'relative' }}>
          <button type="button" onClick={() => setColsOpen(o => !o)} style={{ fontSize: 12.5, padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.border2}`, background: C.card, cursor: 'pointer', color: C.t1, minHeight: 30 }}>Columns ▾</button>
          {colsOpen && <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 50, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,.12)', padding: 8, minWidth: 200 }} onMouseLeave={() => setColsOpen(false)}>
            {cols.filter(c => c[0] !== 'sku').map(c => <label key={c[0]} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, padding: '4px 4px', cursor: 'pointer', color: C.t1 }}><input type="checkbox" checked={visible.some(v => v[0] === c[0])} onChange={() => toggleCol(c[0])} />{c[1]}</label>)}
          </div>}
        </div>
        <button type="button" disabled={exporting} onClick={onExport} style={{ fontSize: 12.5, padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.border2}`, background: C.card, cursor: 'pointer', color: C.t1, minHeight: 30 }}>{exporting ? 'Preparing Excel…' : 'Download Excel (all months)'}</button>
      </div>}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {quick.map(([k, l]) => <Chip key={k} on={chip === k} onClick={() => { setChip(k); setPage(0) }} count={k === 'all' ? null : counts[k]}>{l}</Chip>)}
      </div>
      <div style={{ overflow: 'auto', maxHeight: 25 * 47 + 40 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>{visible.map(c => <th key={c[0]} style={{ ...th, textAlign: c[3] ? 'right' : 'left' }} onClick={() => setSort(s => ({ k: c[0], dir: s.k === c[0] && s.dir === 'desc' ? 'asc' : 'desc' }))}>{c[1]}{sort.k === c[0] ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</th>)}</tr></thead>
          <tbody>
            {list.slice(pg * PAGE, pg * PAGE + PAGE).map(r => (
              <tr key={r.k} onClick={() => onRow(r)} style={{ cursor: 'pointer', background: pickedKey === r.k ? 'var(--acl)' : undefined }}
                onMouseEnter={e => { if (pickedKey !== r.k) e.currentTarget.style.background = C.hov }} onMouseLeave={e => { e.currentTarget.style.background = pickedKey === r.k ? 'var(--acl)' : '' }}>
                {visible.map(c => <td key={c[0]} style={{ ...td, textAlign: c[3] ? 'right' : 'left' }}>{c[5](r, skus[r.k])}</td>)}
              </tr>
            ))}
            {!list.length && <tr><td style={{ ...td, color: C.t3 }} colSpan={visible.length}>{monthLoading ? 'Loading…' : 'No SKUs match.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 10, justifyContent: 'flex-end', fontSize: 12.5 }}>
        <span style={{ ...muted, marginRight: 'auto' }}>{pg * PAGE + 1}–{Math.min(list.length, pg * PAGE + PAGE)} of {list.length.toLocaleString('en-IN')}</span>
        <PageBtn disabled={pg === 0} onClick={() => setPage(pg - 1)}>‹</PageBtn>
        {pageNums.map((p, i) => <span key={p} style={{ display: 'contents' }}>{i > 0 && p - pageNums[i - 1] > 1 && <span style={muted}>…</span>}<PageBtn on={p === pg} onClick={() => setPage(p)}>{p + 1}</PageBtn></span>)}
        <PageBtn disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>›</PageBtn>
      </div>}
    </PcCard>
  )
}
function PageBtn({ on, disabled, onClick, children }) {
  return <button type="button" disabled={disabled} onClick={onClick} style={{ minWidth: 28, height: 28, borderRadius: 6, border: `1px solid ${on ? C.acc : C.border}`, background: on ? C.acl : C.card, color: disabled ? C.t3 : C.t1, fontWeight: on ? 700 : 500, cursor: disabled ? 'default' : 'pointer', fontSize: 12.5 }}>{children}</button>
}

// ── Cost movement ─────────────────────────────────────────────────────────────
export function MovementCard({ rows, skus, onRow, partial, month }) {
  const [dir, setDir] = useState('up')
  const mv = useMemo(() => movement(rows, skus), [rows, skus])
  const list = dir === 'up' ? mv.up : mv.down
  const td = { fontSize: 12.5, padding: '6px 6px', borderBottom: `1px solid ${C.border}`, fontVariantNumeric: 'tabular-nums' }
  return (
    <PcCard title="Cost movement" note={`${monthLabel(month)} vs ${monthLabel(month && month.slice(0, 7))} before`.replace(/ vs .*/, ' vs previous month')} action={<Toggle value={dir} onChange={setDir} options={[['up', 'Increases'], ['down', 'Decreases']]} />}>
      {partial ? <div style={muted}>Not compared: {monthLabel(month)} is a partial month.</div> : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>{['SKU · product', 'Prev', 'Now', 'Δ%', 'Cause'].map((h, i) => <th key={h} style={{ ...td, fontSize: 11.5, fontWeight: 700, color: C.t3, textAlign: i && i < 4 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>
            {list.map(r => <tr key={r.k} onClick={() => onRow(r)} style={{ cursor: 'pointer' }}>
              <td style={{ ...td, maxWidth: 220 }}><b>{r.k}</b><div style={{ ...muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.s?.name || ''}</div></td>
              <td style={{ ...td, textAlign: 'right' }}>{unit(r.prev)}</td><td style={{ ...td, textAlign: 'right' }}>{unit(r.cogs)}</td>
              <td style={{ ...td, textAlign: 'right', color: r.d > 0 ? C.red.tx : C.green.tx, fontWeight: 600 }}>{signedPct(r.dPct)}</td>
              <td style={td}><Tag tone={r.cause === 'Vendor' ? 'blue' : r.cause === 'Duty' ? 'amber' : 'grey'}>{r.cause}</Tag></td>
            </tr>)}
            {!list.length && <tr><td style={{ ...td, color: C.t3 }} colSpan={5}>No {dir === 'up' ? 'increases' : 'decreases'} this month.</td></tr>}
          </tbody>
        </table>
      )}
    </PcCard>
  )
}

// ── Vendor opportunities ──────────────────────────────────────────────────────
export function VendorOppsCard({ list }) {
  const [open, setOpen] = useState(null)
  const [n, setN] = useState(10)
  const td = { fontSize: 12.5, padding: '6px 6px', borderBottom: `1px solid ${C.border}`, fontVariantNumeric: 'tabular-nums', verticalAlign: 'top' }
  const total$ = list.reduce((a, x) => a + (x.saving || 0), 0)
  return (
    <PcCard title="Vendor opportunities" note={`${list.length} SKUs bought from 2+ vendors · ${total(total$)} saving at best rate`}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{['SKU · product', 'Vendors', 'Best rate', 'Highest', 'Gap', 'Saving'].map((h, i) => <th key={h} style={{ ...td, fontSize: 11.5, fontWeight: 700, color: C.t3, textAlign: i > 1 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
        <tbody>
          {list.slice(0, n).map(x => {
            const best = x.vendors[0], hi = x.vendors.at(-1), both = new Set(x.vendors.map(v => v.source).filter(Boolean)).size > 1
            return [
              <tr key={x.key} onClick={() => setOpen(o => (o === x.key ? null : x.key))} style={{ cursor: 'pointer' }}>
                <td style={{ ...td, maxWidth: 220 }}><b>{x.sku}</b> {both && <Tag tone="green">Dom + Imp</Tag>}<div style={{ ...muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name || ''}</div></td>
                <td style={td}>{x.vendors.length} {open === x.key ? '▾' : '▸'}</td>
                <td style={{ ...td, textAlign: 'right' }}>{unit(best.rate)}<div style={{ ...muted, maxWidth: 140, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginLeft: 'auto' }}>{best.vendor}</div></td>
                <td style={{ ...td, textAlign: 'right' }}>{unit(hi.rate)}</td>
                <td style={{ ...td, textAlign: 'right' }}>{pctTxt(hi.gapPct)}</td>
                <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>{total(x.saving)}</td>
              </tr>,
              open === x.key && <tr key={`${x.key}-v`}><td colSpan={6} style={{ ...td, background: C.hov }}>
                {x.vendors.map(v => <div key={v.vendor} style={{ display: 'flex', gap: 10, fontSize: 12.5, padding: '2px 0' }}><span style={{ flex: 1 }}>{v.vendor}{v.source ? <span style={muted}> · {v.source === 'import' ? 'Import' : 'Domestic'}</span> : ''}</span><span style={muted}>{fmtQty(v.qty)} units</span><b>{unit(v.rate)}</b><span style={{ width: 60, textAlign: 'right', color: v.gapPct ? C.red.tx : C.green.tx }}>{v.gapPct ? `+${pctTxt(v.gapPct)}` : 'best'}</span></div>)}
              </td></tr>,
            ]
          })}
          {!list.length && <tr><td style={{ ...td, color: C.t3 }} colSpan={6}>No SKU was bought from more than one vendor.</td></tr>}
        </tbody>
      </table>
      {list.length > n && <button type="button" onClick={() => setN(v => v + 20)} style={{ marginTop: 8, fontSize: 12.5, border: 'none', background: 'none', color: C.acc, cursor: 'pointer', textDecoration: 'underline', alignSelf: 'flex-start' }}>Show {Math.min(20, list.length - n)} more</button>}
    </PcCard>
  )
}

// ── Vendors (top 10 by spend) + single-vendor risk ────────────────────────────
export function VendorsCard({ vendors, single, singleTop }) {
  const top = vendors.slice(0, 10).map(v => ({ ...v, label: v.vendor.length > 26 ? `${v.vendor.slice(0, 25)}…` : v.vendor }))
  return (
    <PcCard title="Vendors" note="Top 10 by spend">
      <div style={{ height: 230 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={top} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="label" width={170} tick={{ fontSize: 11.5, fill: C.t2 }} interval={0} />
            <Tooltip formatter={v => total(v)} labelFormatter={(l, p) => { const v = p?.[0]?.payload; return v ? `${v.vendor}${v.source ? ` · ${v.source}` : ''}` : l }} />
            <Bar dataKey="spend" isAnimationActive={false} radius={[0, 4, 4, 0]} label={{ position: 'right', fontSize: 11, fill: C.t2, formatter: v => total(v) }}>
              {top.map(v => <Cell key={v.vendor + v.source} fill={v.source === 'Import' ? C.blue.bd : C.acc} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 8, paddingTop: 8 }}>
        <div style={{ fontSize: 12.5, color: C.t1, marginBottom: 4 }}>Single-vendor SKUs: <b>{(single?.n || 0).toLocaleString('en-IN')}</b>, <b>{total(single?.spend)}</b> at risk</div>
        {singleTop.slice(0, 5).map(x => <div key={x.key} style={{ display: 'flex', gap: 8, fontSize: 12, padding: '2px 0', color: C.t2 }}><b style={{ color: C.t1 }}>{x.sku}</b><span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.vendor}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{total(x.spend)}</span></div>)}
      </div>
    </PcCard>
  )
}

// ── Packaging ─────────────────────────────────────────────────────────────────
export function PackagingCard({ bomSold, noBomBySub, packagingTop }) {
  const share = bomSold?.revenue ? bomSold.revenueWithBom / bomSold.revenue : null
  const line = { display: 'flex', gap: 8, fontSize: 12, padding: '3px 0', color: C.t2, borderBottom: `1px solid ${C.border}` }
  return (
    <PcCard title="Packaging" note="Cost via the packaging BOM">
      <div style={{ fontSize: 13, color: C.t1, marginBottom: 10 }}>BOM for <b>{(bomSold?.withBom || 0).toLocaleString('en-IN')}</b> of <b>{(bomSold?.sold || 0).toLocaleString('en-IN')}</b> SKUs sold = <b>{pctTxt(share)}</b> of revenue (last 60 days).</div>
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.t2, marginBottom: 4 }}>Missing a BOM, by revenue (SKUs · revenue 60d)</div>
          {(noBomBySub || []).slice(0, 8).map(x => <div key={x.sub} style={line} title={x.top.join(', ')}><span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.sub}</span><span style={muted}>{x.n}</span><b style={{ color: C.t1 }}>{total(x.revenue60)}</b></div>)}
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.t2, marginBottom: 4 }}>Top packaging items by spend</div>
          {(packagingTop || []).slice(0, 8).map(x => <div key={x.name} style={line} title={x.pkgSku || 'not mapped'}><span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}{!x.pkgSku && <span style={{ color: C.amber.tx }}> · unmapped</span>}</span><span style={muted}>{unit(x.rate)}</span><b style={{ color: C.t1 }}>{total(x.spend)}</b></div>)}
        </div>
      </div>
    </PcCard>
  )
}

// ── New vs current COGS (collapsed by default) ────────────────────────────────
export function NewVsCurrentCard({ nvc, month, onRow }) {
  const [open, setOpen] = useState(false)
  const w = nvc.subs.reduce((a, x) => ({ n: a.n + x.newSum, c: a.c + x.curSum }), { n: 0, c: 0 })
  const overall = w.c ? (w.n - w.c) / w.c : null
  const big = nvc.skuVarAll ? nvc.skuVarAll : nvc.skuVar.filter(x => Math.abs(x.varPct) > 0.25).length
  const max = Math.max(0.01, ...nvc.subs.map(x => Math.min(2, Math.abs(x.varPct || 0))))
  return (
    <div style={{ background: C.card, borderRadius: C.r.lg, boxShadow: C.sh1, padding: 'var(--card-pad, 18px 20px)' }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font)', textAlign: 'left' }}>
        <span style={T15}>{open ? '▾' : '▸'} New vs current COGS · {monthLabel(month)}</span>
        <span style={{ fontSize: 12.5, color: C.t2 }}>{overall == null ? 'No SKU has a current P&L COGS to compare.' : <>New COGS is <b>{pctTxt(Math.abs(overall))} {overall < 0 ? 'below' : 'above'}</b> current on a sales-weighted basis; <b>{big}</b> SKUs differ by more than 25% ({nvc.compared.toLocaleString('en-IN')} of {nvc.total.toLocaleString('en-IN')} compared).</>}</span>
      </button>
      {open && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.t2, marginBottom: 6 }}>By sub-category (sales-weighted)</div>
          {nvc.subs.slice(0, 15).map(x => { const v = x.varPct || 0, wd = (Math.min(2, Math.abs(v)) / max) * 50; return (
            <div key={x.sub} style={{ display: 'grid', gridTemplateColumns: '170px 1fr 70px', alignItems: 'center', gap: 8, fontSize: 12, padding: '3px 0' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.t1 }} title={x.sub}>{x.sub}</span>
              <div style={{ position: 'relative', height: 10, background: C.hov, borderRadius: 3 }}><div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: C.border2 }} />
                <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 3, background: v > 0 ? C.red.bd : C.green.bd, ...(v > 0 ? { left: '50%', width: `${wd}%` } : { right: '50%', width: `${wd}%` }) }} /></div>
              <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: C.t1 }}>{signedPct(v)}</span>
            </div>) })}
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.t2, marginBottom: 6 }}>Biggest SKU gaps</div>
          {nvc.skuVar.slice(0, 15).map(x => <div key={x.k} onClick={() => onRow(x)} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '3px 0', borderBottom: `1px solid ${C.border}`, cursor: 'pointer' }}>
            <b style={{ color: C.t1 }}>{x.k}</b><span style={{ flex: 1, color: C.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.s?.name || ''}</span>
            <span>{unit(x.cogs)} vs {unit(x.cur)}</span><b style={{ color: x.varPct > 0 ? C.red.tx : C.green.tx, minWidth: 64, textAlign: 'right' }}>{signedPct(x.varPct)}</b>{Math.abs(x.varPct) > 2 && <Tag tone="amber">check mapping</Tag>}
          </div>)}
        </div>
      </div>}
    </div>
  )
}

// ── Gaps: cards sorted by ₹, list in the drawer ───────────────────────────────
// defs: { [key]: { cols: [[key, label, render?, right?]], row: item => download row } }
export function GapsGrid({ cards, extra, onOpen, loading }) {
  return (
    <div id="pc-gaps" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span style={T15}>Gaps</span><span style={muted}>Sorted by ₹ at stake · click a card for its list{loading ? ' · loading lists…' : ''}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
        {extra}
        {cards.map(c => (
          <button key={c.key} type="button" onClick={() => onOpen(c)} style={{ textAlign: 'left', background: C.card, border: `1px solid ${C.border}`, borderRadius: C.r.md, boxShadow: C.sh1, padding: '12px 14px', cursor: 'pointer', fontFamily: 'var(--font)', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 104 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: C.t1 }}>{c.title}</span>
            <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 20, fontWeight: 600, color: C.t1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{c.value ? total(c.value) : c.count.toLocaleString('en-IN')}</span><span style={muted}>{c.value ? `${c.count.toLocaleString('en-IN')} ${c.kind === 'revenue' ? 'SKUs · revenue 60d' : 'items'}` : 'items'}</span></span>
            {c.scope && <span style={muted}>{c.scope}</span>}
            <span style={{ ...muted, marginTop: 'auto' }}>Fix in: <b style={{ color: C.t2, fontWeight: 600 }}>{c.fix}</b></span>
          </button>
        ))}
      </div>
    </div>
  )
}

// A gap list in the drawer: search, sort by any column, 25 per page, download.
export function GapList({ list, cols, toRow, name }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ k: null, dir: 'desc' })
  const [page, setPage] = useState(0)
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    let r = s ? list.filter(x => Object.values(x).some(v => String(v ?? '').toLowerCase().includes(s))) : list
    if (sort.k) { const c = cols.find(x => x[0] === sort.k); const val = x => (c[4] ? c[4](x) : x[c[0]]); r = [...r].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1) }) }
    return r
  }, [list, q, sort, cols])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), pg = Math.min(page, pages - 1)
  const th = { position: 'sticky', top: 0, background: C.card, fontSize: 11.5, fontWeight: 700, color: C.t3, padding: '7px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'normal', cursor: 'pointer' }
  const td = { fontSize: 12.5, color: C.t1, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, verticalAlign: 'top', fontVariantNumeric: 'tabular-nums', whiteSpace: 'normal', overflowWrap: 'anywhere' }
  return (
    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="search" value={q} onChange={e => { setQ(e.target.value); setPage(0) }} placeholder="Search this list" style={{ flex: 1, fontSize: 12.5, padding: '6px 10px', border: `1px solid ${C.border2}`, borderRadius: 8, background: C.card, color: C.t1 }} />
        <button type="button" onClick={() => download(`gaps_${name}`, rows.map(toRow))} style={{ fontSize: 12.5, padding: '5px 10px', borderRadius: 8, border: `1px solid ${C.border2}`, background: C.card, cursor: 'pointer', color: C.t1 }}>Download</button>
      </div>
      <div style={muted}>{rows.length.toLocaleString('en-IN')} rows</div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{cols.map(c => <th key={c[0]} style={{ ...th, textAlign: c[3] ? 'right' : 'left' }} onClick={() => setSort(s => ({ k: c[0], dir: s.k === c[0] && s.dir === 'desc' ? 'asc' : 'desc' }))}>{c[1]}{sort.k === c[0] ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</th>)}</tr></thead>
        <tbody>{rows.slice(pg * PAGE, pg * PAGE + PAGE).map((x, i) => <tr key={i}>{cols.map(c => <td key={c[0]} style={{ ...td, textAlign: c[3] ? 'right' : 'left', ...(c[3] ? { whiteSpace: 'nowrap', overflowWrap: 'normal' } : {}) }}>{c[2] ? c[2](x) : x[c[0]] ?? '—'}</td>)}</tr>)}</tbody>
      </table>
      {pages > 1 && <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
        <PageBtn disabled={pg === 0} onClick={() => setPage(pg - 1)}>‹</PageBtn><span style={{ ...muted, alignSelf: 'center' }}>{pg + 1} / {pages}</span><PageBtn disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>›</PageBtn>
      </div>}
    </div>
  )
}

// The page frame: header (title, preview pill, source tabs), scrolling body, SKU and gap drawers.
export function PcFrame({ tab, onSub, p, children, extraDrawer }) {
  const { d, drawer, setDrawer, skus } = p
  const close = useCallback(() => setDrawer(null), [setDrawer])
  const gap = drawer?.type === 'gap' ? drawer.card : null
  const def = gap && GAP_COLS[gap.key]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      <PcHeader tab={tab} onSub={onSub} info={PREVIEW_INFO} />
      <div className="page-scroll pc-scroll" style={{ padding: 0 }}>
        <div style={{ padding: '14px 18px 40px', display: 'grid', gap: 16, minWidth: 0 }}>{children}</div>
      </div>
      <Drawer open={drawer?.type === 'sku'} onClose={close} title={drawer?.row ? drawer.row.k : ''} sub={drawer?.row ? `${skus[drawer.row.k]?.name || ''} · ${monthLabel(drawer.row.m)}` : ''}>
        {drawer?.type === 'sku' && <SkuDetail source={tab} sku={drawer.row.k} month={drawer.row.m} row={drawer.row} skuInfo={skus[drawer.row.k]} />}
      </Drawer>
      <Drawer open={!!gap} onClose={close} title={gap ? gap.title : ''} sub={gap ? `${gap.count.toLocaleString('en-IN')} items${gap.value ? ` · ${total(gap.value)}` : ''} · fix in ${gap.fix}` : ''}>
        {gap && (!d?.gaps ? <div style={{ fontSize: 12.5, color: p.gapsError ? C.red.tx : C.t3 }}>{p.gapsError ? `Couldn't load: ${p.gapsError}` : 'Loading the list…'}</div>
          : <GapList list={d.gaps[gap.key] || []} cols={def[0]} toRow={def[1]} name={gap.key} />)}
      </Drawer>
      {extraDrawer}
    </div>
  )
}

export function Waiting({ tab, onSub, text, error }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <PcHeader tab={tab} onSub={onSub} info={PREVIEW_INFO} />
      <div style={{ padding: 24, color: error ? C.red.tx : C.t3, fontSize: 13 }}>{text}</div>
    </div>
  )
}

export function Legend({ items }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 14px', fontSize: 12, color: C.t2, marginBottom: 6 }}>{items.map(s => <span key={s[0]} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: s[2], border: `1px solid ${C.border}` }} />{s[1]}</span>)}</div>
}
