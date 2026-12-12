import { useMemo, useState } from 'react'
import FullScreenList from '../responsive/FullScreenList.jsx'
import SegmentToggle from '../responsive/SegmentToggle.jsx'
import { monthLabel } from './productCostViews.js'
import { unit, total, signedPct } from './productCostFmt.js'
import { Chip, ShowAll } from './pcPhoneKit.jsx'
import { M, AMBER, AMBER_BG, AMBER_INK, GOOD, GOOD_BG, BAD, BAD_BG, NUMS } from './pcPhoneData.js'
import { srcLabel, movesWithImpact, buGroup, BU_GROUPS, qtyShort, compText } from './packagingViews.js'
import { windowText, noBomText } from './pkgPage.js'

// P&L → Product Cost → Packaging on phones (≤ 600 px; 2026-12-12 redesign). Same row-card pattern as the other Product
// Cost phone tabs (docs/product-cost/mockup/mobile-1…3, MOBILE_DESIGN_SYSTEM.md): each section shows its top 8 rows and
// "View all (N)" opens the full list with search, sort chips and filter chips. No sideways-scrolling tables.
// Display only: every figure is one the laptop page shows (same response, same helpers).
export const TOP = 8
const SOFT = '#f4f3ef' // tiles (this tab)
const RADIUS = 16 // cards (this tab)
const mon3 = m => monthLabel(m).split(' ')[0]
const one = { display: 'block', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const btnReset = { border: 'none', background: 'none', fontFamily: 'var(--font)', color: M.ink, textAlign: 'left', cursor: 'pointer', padding: 0 }

export function PCard({ id, title, sub, right, children }) {
  return (
    <section id={id} style={{ background: M.card, borderRadius: RADIUS, padding: 16, boxShadow: M.cardShadow, minWidth: 0, scrollMarginTop: 12 }}>
      {(title || right) && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, minHeight: 24 }}>
        <h2 style={{ margin: 0, fontSize: M.type.cardTitle, fontWeight: 700, color: M.ink, minWidth: 0 }}>{title}</h2>{right}
      </div>}
      {sub && <div style={{ fontSize: 12, color: M.muted, marginTop: 2, lineHeight: 1.35 }}>{sub}</div>}
      <div style={{ marginTop: title || sub ? 10 : 0 }}>{children}</div>
    </section>
  )
}

export function PTile({ label, value, sub, color }) {
  return (
    <div style={{ minWidth: 0, background: SOFT, borderRadius: 12, padding: '10px 10px' }}>
      <span style={{ ...one, fontSize: 12, fontWeight: 600, color: M.muted }}>{label}</span>
      <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: color || M.ink, marginTop: 3, whiteSpace: 'nowrap', ...NUMS }}>{value}</span>
      {sub && <span style={{ ...one, fontSize: 12, color: M.muted, marginTop: 1 }}>{sub}</span>}
    </div>
  )
}

const TONES = { bad: [BAD, BAD_BG], good: [GOOD, GOOD_BG], amber: [AMBER_INK, AMBER_BG], muted: [M.muted, SOFT] }
export function Pill({ tone = 'muted', children }) {
  const [fg, bg] = TONES[tone] || TONES.muted
  return <span style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, lineHeight: '18px', whiteSpace: 'nowrap', color: fg, background: bg, ...NUMS }}>{children}</span>
}
// Thin bar: share 0–1 (capped), optional second segment (Bought vs used).
function Bar({ parts, label }) {
  return (
    <div role="img" aria-label={label} style={{ display: 'flex', height: 5, borderRadius: 3, overflow: 'hidden', background: M.line, marginTop: 7 }}>
      {parts.filter(p => p[0] > 0).map((p, i) => <div key={i} style={{ width: `${Math.min(1, p[0]) * 100}%`, background: p[1] }} />)}
    </div>
  )
}

// One row card line set: top (bold left / bold right), mid (grey left / right node), low (small grey, wraps — numbers
// are never cut), optional bar. Whole row taps (≥ 56 px).
export function PRow({ name, right, mid, midRight, low, bar, onClick, last = false, label }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-label={label} className="pkgm-row"
      style={{ ...btnReset, display: 'block', width: '100%', minHeight: 56, padding: '11px 0', borderBottom: last ? 'none' : `1px solid ${M.line}`, cursor: onClick ? 'pointer' : 'default' }}>
      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <b style={{ display: 'block', minWidth: 0, overflowWrap: 'anywhere', fontSize: M.type.listValue, fontWeight: 700, lineHeight: '17px' }}>{name}</b>
        {right != null && <span style={{ flex: 'none', fontSize: M.type.listValue, fontWeight: 700, whiteSpace: 'nowrap', ...NUMS }}>{right}</span>}
      </span>
      {(mid || midRight) && <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 3 }}>
        <span style={{ ...one, fontSize: 12.5, color: M.muted }}>{mid}</span>
        {midRight != null && <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, whiteSpace: 'nowrap', ...NUMS }}>{midRight}</span>}
      </span>}
      {low && <span style={{ display: 'block', fontSize: 12, color: M.muted, marginTop: 3, lineHeight: 1.35, ...NUMS }}>{low}</span>}
      {bar}
    </Tag>
  )
}

const Empty = ({ children }) => <div style={{ padding: '14px 0', fontSize: 13, color: M.muted }}>{children}</div>
const Chips = ({ children, label }) => <div role="group" aria-label={label} style={{ display: 'flex', alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -3px' }}>{children}</div>
const chg = v => (v == null ? '—' : `${v > 0 ? '▲' : '▼'}${signedPct(Math.abs(v)).replace('+', '')}`)
const chgTone = v => (v > 0 ? 'bad' : 'good')
const viewAll = (n, noun) => `View all (${n.toLocaleString('en-IN')})${noun ? ` ${noun}` : ''}`

// ── Header strip: KPIs (2 × 3) and the compact Review row ──
export function PkgKpis({ tiles }) {
  return <div className="pkg-tiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>{tiles.map(t => <PTile key={t.key} label={t.label} value={t.value} sub={t.sub} />)}</div>
}
export function PkgReviewRow({ rs, onOpen }) {
  const c = rs.counts || { open: 0, approved: 0, info: 0 }
  const all = c.approved + c.open
  const pct = all ? Math.round((c.approved / all) * 100) : 100
  return (
    <button id="pc-review" type="button" onClick={onOpen} aria-label={`Packaging review ${monthLabel(rs.month)}: ${c.approved} of ${all} approved. Open the review list`}
      style={{ ...btnReset, display: 'block', width: '100%', minHeight: 56, background: M.card, borderRadius: RADIUS, padding: '12px 16px', boxShadow: M.cardShadow, boxSizing: 'border-box' }}>
      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 14, ...NUMS }}>Review · {monthLabel(rs.month)} · {c.approved}/{all}</b>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: rs.signoff ? GOOD : c.open ? AMBER : GOOD, whiteSpace: 'nowrap', ...NUMS }}>
          {rs.signoff ? '✓ Signed off' : c.open ? `${c.open} to review` : 'All reviewed'}<span aria-hidden="true" style={{ color: M.muted, fontSize: 16 }}>▸</span></span>
      </span>
      <span style={{ display: 'block', height: 4, borderRadius: 2, background: M.line, overflow: 'hidden', marginTop: 8 }}><span style={{ display: 'block', width: `${pct}%`, height: '100%', background: M.green }} /></span>
    </button>
  )
}

// ── Packaging materials ──
const MAT_SORTS = [
  { key: 'value', label: 'Value bought', value: m => m.value || 0, format: m => total(m.value) },
  { key: 'chg', label: 'Rate change', value: m => Math.abs(m.chg || 0), format: m => chg(m.chg) },
  { key: 'used', label: 'Products', value: m => m.usedIn || 0, format: m => String(m.usedIn) },
  { key: 'rate', label: 'Rate', value: m => m.rate || 0, format: m => unit(m.rate) },
]
function matRow(d, m, onPick, last) {
  const low = <>{mon3(d.endMonth)} {unit(m.rate)}{m.chg != null && Math.abs(m.chg) > 0.0005 && <> · <b style={{ color: m.chg > 0 ? BAD : GOOD }}>{chg(m.chg)}</b></>} · {m.usedIn ? `${m.usedIn.toLocaleString('en-IN')} product${m.usedIn === 1 ? '' : 's'}` : 'in no BOM'} · {srcLabel(m.src)}</>
  return <PRow key={m.k} name={m.sku} right={m.value ? total(m.value) : <span style={{ color: M.muted, fontWeight: 600 }}>not bought</span>} mid={[m.name, m.type].filter(Boolean).join(' · ') || '—'} low={low} onClick={() => onPick(m.k)} last={last} />
}
export function MaterialsSection({ d, x, onPick }) {
  const [full, setFull] = useState(false)
  const rows = x.materials
  return (
    <PCard id="pkg-materials" title="Packaging materials" sub={`${rows.length.toLocaleString('en-IN')} packaging SKUs · bought ${mon3(d.startMonth)}–${mon3(d.endMonth)} · tap for lines, trend, products`}>
      {!rows.length ? <Empty>No packaging SKU matches the filters.</Empty> : rows.slice(0, TOP).map((m, i) => matRow(d, m, onPick, i === Math.min(rows.length, TOP) - 1))}
      {rows.length > TOP && <ShowAll onClick={() => setFull(true)}>{viewAll(rows.length)}</ShowAll>}
      <FullScreenList open={full} onClose={() => setFull(false)} title="Materials" noun="SKUs" items={rows} sorts={MAT_SORTS} initialSort="value" tallChips
        name={m => m.sku} searchText={m => `${m.sku} ${m.name || ''} ${m.type || ''} ${(m.vendors || []).join(' ')}`} groupOf={m => m.type || 'No type'}
        renderRow={m => matRow(d, m, onPick, false)} />
    </PCard>
  )
}

// ── Rate movement (sorted by ₹ impact / month) ──
const MOVE_SORTS = [
  { key: 'impact', label: '₹ impact / month', value: m => Math.abs(m.impact), format: m => total(m.impact) },
  { key: 'chg', label: '% change', value: m => Math.abs(m.chg), format: m => chg(m.chg) },
  { key: 'rate', label: 'Rate', value: m => m.rate || 0, format: m => unit(m.rate) },
]
function moveRow(m, onPick, last) {
  return <PRow key={m.k} name={m.sku} right={<><span style={{ color: M.muted, fontWeight: 600 }}>{unit(m.prevRate)} → </span>{unit(m.rate)}</>}
    mid={m.name || m.type || '—'} midRight={<><Pill tone={chgTone(m.chg)}>{chg(m.chg)}</Pill><b style={{ color: m.impact > 0 ? BAD : m.impact < 0 ? GOOD : M.muted }}>{m.impact ? `${m.impact > 0 ? '+' : '−'}${total(Math.abs(m.impact))}/mo` : 'not used'}</b></>}
    onClick={() => onPick(m.k)} last={last} />
}
export function MovementSection({ d, x, onPick }) {
  const all = useMemo(() => movesWithImpact(x.materials), [x.materials])
  const [dir, setDir] = useState('up')
  const [full, setFull] = useState(false)
  const rows = all.filter(m => (dir === 'up' ? m.chg > 0 : m.chg < 0))
  const nUp = all.filter(m => m.chg > 0).length
  return (
    <PCard id="pkg-movement" title="Rate movement" sub={`${mon3(d.endMonth)} vs ${mon3(d.range.at(-2) || d.endMonth)} · ${all.length} SKUs moved · ₹ impact / month = rate change × units used a month (BOM × sold, 60 days ÷ 2)`}>
      <SegmentToggle label="Direction" options={[{ id: 'up', label: `Increases (${nUp})` }, { id: 'down', label: `Decreases (${all.length - nUp})` }]} value={dir} onChange={setDir} full tall />
      <div style={{ marginTop: 4 }}>
        {!rows.length ? <Empty>No {dir === 'up' ? 'increases' : 'decreases'} this month.</Empty> : rows.slice(0, TOP).map((m, i) => moveRow(m, onPick, i === Math.min(rows.length, TOP) - 1))}
      </div>
      {all.length > TOP && <ShowAll onClick={() => setFull(true)}>{viewAll(all.length)}</ShowAll>}
      <FullScreenList open={full} onClose={() => setFull(false)} title="Rate movement" noun="SKUs" items={all} sorts={MOVE_SORTS} initialSort="impact" tallChips
        name={m => m.sku} searchText={m => `${m.sku} ${m.name || ''} ${m.type || ''}`} groupOf={m => (m.chg > 0 ? 'Increases' : 'Decreases')}
        renderRow={m => moveRow(m, onPick, false)} />
    </PCard>
  )
}

// ── Packaging cost by product (sub-category / SKU) ──
const PROD_SORTS = [
  { key: 'u60', label: 'Units sold 60d', value: r => r.u60 || 0, format: r => qtyShort(r.u60) },
  { key: 'share', label: '% of goods', value: r => r.share ?? -1, format: r => pctOf(r.share) },
  { key: 'pack', label: '₹ / unit', value: r => r.pack ?? -1, format: r => unit(r.pack) },
]
const pctOf = v => (v == null ? '—' : `${(v * 100).toFixed(1)}%`)
function prodRow(view, r, onOpen, last) {
  const over = r.share != null && r.share > 0.3
  const mid = view === 'sub' ? `${r.cat || '—'} · ${r.n} SKU${r.n === 1 ? '' : 's'}` : [r.sub, r.cat].filter(Boolean).join(' · ') || '—'
  return <PRow key={view === 'sub' ? r.sub : r.k} name={view === 'sub' ? r.sub : r.k} right={<>{unit(r.pack)}<span style={{ color: M.muted, fontWeight: 500, fontSize: 12 }}>/unit</span></>}
    mid={mid} midRight={r.share == null ? <Pill>no goods rate</Pill> : <Pill tone={over ? 'bad' : 'muted'}>{pctOf(r.share)} of goods{over ? ' ⚑' : ''}</Pill>}
    low={view === 'sub' && r.flagged ? <span style={{ color: BAD, fontWeight: 600 }}>⚑ {r.flagged} of {r.n} SKUs over 30%</span> : null}
    bar={r.share != null && <Bar parts={[[r.share, over ? BAD : M.green]]} label={`Packaging ${pctOf(r.share)} of goods`} />}
    onClick={() => onOpen(r)} last={last} />
}
export function ProductsSection({ d, x, view, setView, onOpen }) {
  const [full, setFull] = useState(false)
  const rows = useMemo(() => [...(view === 'sub' ? x.subRows : x.products)].sort((a, b) => (b.u60 || 0) - (a.u60 || 0)), [view, x.subRows, x.products])
  const over = x.products.filter(r => r.share != null && r.share > 0.3).length
  const noun = view === 'sub' ? 'sub-categories' : 'SKUs'
  const toggle = <SegmentToggle label="Level" options={[{ id: 'sub', label: 'Sub-category' }, { id: 'sku', label: 'SKU' }]} value={view} onChange={setView} full tall />
  return (
    <PCard id="pkg-products" title="Packaging cost by product" sub={`${monthLabel(d.endMonth)} · ₹ / unit and % of goods · by units sold 60d · ${over} SKUs over 30% (${mon3(d.endMonth)}, Overall goods rate)`}>
      {toggle}
      <div style={{ marginTop: 4 }}>{!rows.length ? <Empty>No products match.</Empty> : rows.slice(0, TOP).map((r, i) => prodRow(view, r, onOpen, i === Math.min(rows.length, TOP) - 1))}</div>
      {rows.length > TOP && <ShowAll onClick={() => setFull(true)}>{viewAll(rows.length, noun)}</ShowAll>}
      <FullScreenList open={full} onClose={() => setFull(false)} title="By product" noun={noun} items={rows} sorts={PROD_SORTS} initialSort="u60" tallChips
        name={r => (view === 'sub' ? r.sub : r.k)} searchText={r => `${r.k || ''} ${r.sub || ''} ${r.cat || ''}`} groupOf={r => (r.share > 0.3 || r.flagged ? 'Over 30% ⚑' : 'Up to 30%')}
        extraControls={<div style={{ marginTop: 8 }}>{toggle}</div>} renderRow={r => prodRow(view, r, onOpen, false)} />
    </PCard>
  )
}
// Sheet body for one product row: its BOM lines (tap one for the packaging SKU).
export function ComponentsBody({ row, d, matBy, onPick }) {
  const set = row.set != null ? d.bomSets[row.set] : null
  if (!set) return <div style={{ fontSize: 13, color: M.muted }}>The SKUs in this sub-category use {row.sets} different packaging BOMs: switch to SKU to see each one.</div>
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8, marginBottom: 6 }}>
        <PTile label="Packaging / unit" value={unit(row.pack)} sub={compText(row, d.bomSets)} />
        <PTile label="% of goods" value={pctOf(row.share)} sub={row.goods != null ? `goods ${unit(row.goods)}` : 'Overall goods rate'} color={row.share > 0.3 ? BAD : undefined} />
      </div>
      {set.map(([k, q], i) => { const m = matBy.get(k)
        return <PRow key={k} name={m?.sku || k} right={unit(m?.rate != null ? m.rate * q : null)} mid={m?.name || m?.type || '—'} midRight={<span style={{ color: M.muted }}>×{q} @ {unit(m?.rate)}</span>} onClick={() => onPick(k)} last={i === set.length - 1} /> })}
    </>
  )
}

// ── Bought vs used ──
const BU_SORTS = [
  { key: 'diff', label: 'Difference', value: r => Math.abs(r.diff), format: r => qtyShort(r.diff) },
  { key: 'pct', label: 'Difference %', value: r => (r.pct == null ? Infinity : Math.abs(r.pct)), format: r => (r.pct == null ? '—' : signedPct(r.pct, 0)) },
  { key: 'used', label: 'Used', value: r => r.used || 0, format: r => qtyShort(r.used) },
]
function buPill(r) {
  const g = buGroup(r)
  if (g === 'Not bought') return <Pill tone="bad">not bought</Pill>
  if (g === 'Not used') return <Pill tone="amber">not used</Pill>
  return <Pill tone={r.diff < 0 ? 'bad' : r.pct > 0.1 ? 'amber' : 'good'}>{signedPct(r.pct, 0)}</Pill>
}
function buRow(r, onPick, last) {
  const max = Math.max(r.used || 0, r.bought || 0) || 1
  const base = Math.min(r.used || 0, r.bought || 0) / max, extra = Math.abs((r.bought || 0) - (r.used || 0)) / max
  return <PRow key={r.k} name={r.sku} right={buPill(r)} mid={<>Used {qtyShort(r.used)} · Bought {qtyShort(r.bought)}{r.name ? ` · ${r.name}` : ''}</>}
    bar={<Bar parts={[[base, M.green], [extra, r.bought >= r.used ? AMBER : BAD]]} label={`Used ${qtyShort(r.used)}, bought ${qtyShort(r.bought)}`} />}
    onClick={() => onPick(r.k)} last={last} />
}
export function BoughtUsedSection({ d, x, onPick }) {
  const [chip, setChip] = useState('All')
  const [full, setFull] = useState(false)
  const loaded = d.window?.salesLoaded !== false
  const all = x.boughtUsed
  const counts = useMemo(() => Object.fromEntries(BU_GROUPS.map(g => [g, all.filter(r => buGroup(r) === g).length])), [all])
  const rows = chip === 'All' ? all : all.filter(r => buGroup(r) === chip)
  return (
    <PCard id="pkg-bought-used" title="Bought vs used" sub={windowText(d)}>
      <div style={{ fontSize: 12.5, color: AMBER_INK, background: AMBER_BG, borderRadius: 12, padding: '8px 10px', lineHeight: 1.4 }}>{noBomText(d)}</div>
      {loaded && <>
        <Chips label="Bought vs used filter">{['All', ...BU_GROUPS].map(g => <Chip key={g} on={chip === g} onClick={() => setChip(g)}>{g}{g !== 'All' ? ` · ${counts[g]}` : ''}</Chip>)}</Chips>
        {!rows.length ? <Empty>Nothing here.</Empty> : rows.slice(0, TOP).map((r, i) => buRow(r, onPick, i === Math.min(rows.length, TOP) - 1))}
        {rows.length > TOP && <ShowAll onClick={() => setFull(true)}>{viewAll(rows.length)}</ShowAll>}
        <FullScreenList open={full} onClose={() => setFull(false)} title="Bought vs used" noun="SKUs" items={all} sorts={BU_SORTS} initialSort="diff" tallChips initialGroup={chip}
          name={r => r.sku} searchText={r => `${r.sku} ${r.name || ''} ${r.type || ''}`} groupOf={buGroup} renderRow={r => buRow(r, onPick, false)} />
      </>}
    </PCard>
  )
}

// ── Vendor spend + same item from 2+ vendors ──
const V_SORTS = [{ key: 'value', label: 'Value', value: v => v.value || 0, format: v => total(v.value) }, { key: 'skus', label: 'SKUs', value: v => v.skus || 0, format: v => String(v.skus) }]
const MV_SORTS = [{ key: 'extra', label: '₹ above lowest', value: m => m.extra || 0, format: m => total(m.extra) }, { key: 'gap', label: 'Rate gap', value: m => m.gap || 0, format: m => pctOf(m.gap) }]
function vendorRow(v, onOpen, last) {
  return <PRow key={v.vendor} name={v.vendor} right={total(v.value)} mid={`${v.skus.toLocaleString('en-IN')} packaging SKU${v.skus === 1 ? '' : 's'} · ${v.lines.toLocaleString('en-IN')} lines${v.names?.length > 1 ? ` · ${v.names.length} spellings` : ''}`}
    midRight={<b>{pctOf(v.share)}</b>} bar={<Bar parts={[[v.share || 0, M.green]]} label={`${pctOf(v.share)} of spend`} />} onClick={() => onOpen(v)} last={last} />
}
function multiRow(m, onPick, last) {
  return <PRow key={m.k} name={m.sku} right={<Pill tone="bad">+{(m.gap * 100).toFixed(0)}%</Pill>} mid={`${total(m.extra)} paid above the lowest rate`}
    low={m.vendors.map(v => `${v.vendor}${v.names?.length > 1 ? '*' : ''} ${unit(v.rate)}`).join(' · ')} onClick={() => onPick(m.k)} last={last} />
}
export function VendorsSection({ d, x, onPick, onVendor }) {
  const [mode, setMode] = useState('spend')
  const [full, setFull] = useState(false)
  const flagged = x.multiVendor.filter(m => m.flag)
  const rows = mode === 'spend' ? x.vendors : flagged
  const row = (r, last) => (mode === 'spend' ? vendorRow(r, onVendor, last) : multiRow(r, onPick, last))
  return (
    <PCard id="pkg-vendors" title="Vendor spend" sub={mode === 'spend' ? `${mon3(d.startMonth)}–${mon3(d.endMonth)} · every packaging purchase · names differing only by suffix or spacing shown as one (tap for the spellings)` : 'Same packaging SKU from 2+ vendors at rates more than 5% apart · * booked under 2+ spellings'}>
      <Chips label="Vendor view">
        <Chip on={mode === 'spend'} onClick={() => setMode('spend')}>By vendor · {x.vendors.length}</Chip>
        <Chip on={mode === 'multi'} onClick={() => setMode('multi')}>Same item, 2+ vendors · {flagged.length}</Chip>
      </Chips>
      {!rows.length ? <Empty>{mode === 'spend' ? 'No packaging purchases in the period.' : 'No packaging SKU bought from 2+ vendors at different rates in the period.'}</Empty> : rows.slice(0, TOP).map((r, i) => row(r, i === Math.min(rows.length, TOP) - 1))}
      {rows.length > TOP && <ShowAll onClick={() => setFull(true)}>{viewAll(rows.length)}</ShowAll>}
      <FullScreenList open={full} onClose={() => setFull(false)} title={mode === 'spend' ? 'Vendor spend' : '2+ vendors'} noun={mode === 'spend' ? 'vendors' : 'SKUs'} items={rows}
        sorts={mode === 'spend' ? V_SORTS : MV_SORTS} initialSort={mode === 'spend' ? 'value' : 'extra'} tallChips
        name={r => (mode === 'spend' ? r.vendor : r.sku)} searchText={r => (mode === 'spend' ? `${r.vendor} ${(r.names || []).join(' ')}` : `${r.sku} ${r.name || ''} ${r.vendors.map(v => v.vendor).join(' ')}`)}
        renderRow={r => row(r, false)} />
    </PCard>
  )
}
export function VendorBody({ v }) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
        <PTile label="Value" value={total(v.value)} /><PTile label="Share" value={pctOf(v.share)} /><PTile label="SKUs" value={v.skus.toLocaleString('en-IN')} sub={`${v.lines} lines`} />
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: M.muted, textTransform: 'uppercase', letterSpacing: '.03em', margin: '14px 0 4px' }}>Booked in Tally as</div>
      {(v.names || [v.vendor]).map((n, i, l) => <div key={n} style={{ fontSize: 14, padding: '10px 0', borderBottom: i === l.length - 1 ? 'none' : `1px solid ${M.line}` }}>{n}</div>)}
      {v.names?.length > 1 && <div style={{ fontSize: 12.5, color: M.muted, marginTop: 8 }}>Shown as one vendor on this tab (display only). The ledger lines keep the name as booked.</div>}
    </>
  )
}
