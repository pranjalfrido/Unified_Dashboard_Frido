/* eslint-disable react-refresh/only-export-components */
// Pure helpers + small controls for the Marketing plan tab (tested in marketing.test.js).
import { useState } from 'react'
import { Pill, STATUS_COL, Info, dateShort } from './kit.jsx'
import { MK_INFO } from './marketingInfo.js'
import { rankRows, lastPushText, NO_LIFT_TEXT, PUSH_RUNNING_TEXT } from '../marketing.js'
import { matchSearch } from '../search.js'

export const TOP_N = 25
// Top-N of a (already filtered) list in its ranking order; all = true shows everything.
export function topOf(rows, list, all = false) {
  const ranked = rankRows(rows, list)
  return list === 'all' || all ? ranked : ranked.slice(0, TOP_N)
}


// ── access model ──
// access = { marketingEdit, marketingView, marketingOnly } (absent flags = full access, e.g. fixture mode)
export const ALL_TABS = ['summary', 'planner', 'critical', 'supply', 'trends', 'variants', 'slowdead', 'marketing']
export function marketingTabs(access = {}) {
  if (access.marketingOnly) return ['summary', 'marketing']
  return ALL_TABS.filter(t => t !== 'marketing' || access.marketingView !== false)
}
export const defaultTab = access => (access?.marketingOnly ? 'marketing' : 'summary')
// What the Marketing tab may show / do for a person.
export function marketingControls(access = {}) {
  const edit = access.marketingEdit !== false
  return { toggle: edit, adSpend: edit, uplift: edit, select: edit, upload: edit, bulk: edit, export: true, readOnlyNote: !edit }
}
// Column keys in order. No cost / margin columns for anybody. Read-only people see the push / ad spend / uplift choices as text.
export function marketingColumns() {
  return ['sku', 'base', 'push', 'revenue', 'stock', 'support', 'lastPush', 'uplift', 'pushToggle', 'adSpend', 'expUplift']
}

// ── plan state: { month, entries:{[sku]:{push,adSpend,uplift,note}} } ──
const numOrNull = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
export function cleanEntry(e) {
  const o = { push: e.push === true ? true : e.push === false ? false : null, adSpend: numOrNull(e.adSpend), uplift: numOrNull(e.uplift), note: e.note ? String(e.note) : '' }
  if (o.adSpend != null && o.adSpend < 0) o.adSpend = null
  if (o.uplift != null && (o.uplift < 1 || o.uplift > 10)) o.uplift = null
  return o
}
const isEmpty = e => e.push == null && e.adSpend == null && e.uplift == null && !e.note
function put(entries, sku, patch) {
  const cur = entries[sku] || { push: null, adSpend: null, uplift: null, note: '' }
  const next = cleanEntry({ ...cur, ...patch })
  if (isEmpty(next)) { if (!(sku in entries)) return false; delete entries[sku] } else entries[sku] = next
  return true
}
// Returns { state, changed:Set|null } (changed = null means "everything", e.g. a month switch).
export function applyMarketing(state, action) {
  const s = state || { month: null, entries: {} }
  switch (action.type) {
    case 'month': return s.month === action.month ? { state: s, changed: new Set() } : { state: { month: action.month, entries: {} }, changed: null }
    case 'entry': case 'many': {
      const skus = action.type === 'entry' ? [action.sku] : action.skus
      const entries = { ...s.entries }; const changed = new Set()
      for (const k of skus) if (put(entries, k, action.patch)) changed.add(k)
      return { state: { ...s, entries }, changed }
    }
    case 'csv': {
      const entries = { ...s.entries }; const changed = new Set()
      for (const [k, v] of Object.entries(action.entries || {})) if (put(entries, k, v)) changed.add(k)
      return { state: { ...s, entries }, changed }
    }
    case 'clear': return { state: { ...s, entries: {} }, changed: new Set(Object.keys(s.entries)) }
    default: return { state: s, changed: new Set() }
  }
}
export function nextMonthOf(todayStr) {
  const [y, m] = String(todayStr).slice(0, 7).split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthLabel = m => { const [y, mm] = String(m).split('-'); return `${MON[Number(mm) - 1] || mm} ${y}` }
// monthOptions() output (strings or objects) -> [[value,label]]
export function normMonths(list, fallback) {
  const out = (list || []).map(o => (typeof o === 'string' ? [o, monthLabel(o)] : [o.value ?? o.month ?? o.key, o.label ?? monthLabel(o.value ?? o.month ?? o.key)])).filter(([v]) => v)
  return out.length ? out : [[fallback, monthLabel(fallback)]]
}

// ── filtering ──
export const LISTS = [['suggest', 'Suggested to push'], ['dont', "Don't push"], ['all', 'All']]
// The Source filter is global (tab strip); the tab only filters category / sub-category / search.
export function filterMk(rows, f = {}, meta = new Map()) {
  const q = (f.search || '').trim().toLowerCase()
  return rows.filter(r => {
    const m = meta.get(r.sku) || {}
    if (f.category && (r.category ?? m.category) !== f.category) return false
    if (f.subCategory && r.subCategory !== f.subCategory) return false
    if (q && !`${r.sku} ${r.productName || ''} ${r.subCategory || ''} ${r.label || ''}`.toLowerCase().includes(q)) return false
    return true
  })
}
// Table search (product rows): every word matches the sub-category, category or any of its variants' SKU codes / colour / size.
export const productMatches = (p, q) => matchSearch(q, p.name, p.category, p.variants.map(r => [r.sku, r.label, r.productName]))
// Variant search inside one expanded product: SKU, colour / size (label), product and category.
export const variantMatches = (r, q, p) => matchSearch(q, r.sku, r.label, r.productName, p?.name, r.category ?? p?.category)
export const searchProducts = (products, q) => (String(q || '').trim() ? products.filter(p => productMatches(p, q)) : products)
export const searchVariants = (p, q) => (String(q || '').trim() ? p.variants.filter(r => variantMatches(r, q, p)) : p.variants)
export const inList = (rows, list) => (list === 'all' ? rows : rows.filter(r => r.list === list))
export function listCounts(rows) { return { suggest: rows.filter(r => r.list === 'suggest').length, dont: rows.filter(r => r.list === 'dont').length, all: rows.length } }

export function kpisOf(rows, entries = {}) {
  const pushed = rows.filter(r => entries[r.sku]?.push === true)
  const suggested = rows.filter(r => r.list === 'suggest')
  const scope = pushed.length ? pushed : suggested
  const sum = f => scope.reduce((a, r) => a + (Number(f(r)) || 0), 0)
  return {
    pushed: pushed.length, suggested: suggested.length, scopeIsPushed: pushed.length > 0,
    baseUnits: sum(r => r.baseUnits), pushUnits: sum(r => r.pushUnits), baseRev: sum(r => r.baseRev), pushRev: sum(r => r.pushRev),
    supportYes: pushed.filter(r => r.support?.status === 'yes').length,
    needMore: pushed.filter(r => r.support?.status === 'partly' || r.support?.status === 'no').length,
  }
}

// ── small views ──
const SUP = { yes: ['OK', 'Yes'], partly: ['Order soon', 'Partly'], no: ['Critical', 'No'] }
export function supportText(s) { if (!s) return '–'; return s.status === 'partly' ? `Partly (runs out ~${dateShort(s.runsOut)})` : s.status === 'yes' ? 'Yes' : 'No' }
export function SupportPill({ support }) {
  if (!support || !SUP[support.status]) return <span className="dp-mut">–</span>
  const [k] = SUP[support.status]; const [c, b] = STATUS_COL[k]
  return <Pill color={c} bg={b}>{supportText(support)}</Pill>
}
export const xText = x => (x == null || !Number.isFinite(Number(x)) ? '–' : `${(Math.round(Number(x) * 100) / 100).toLocaleString('en-IN')}×`)
export function UpliftCell({ row }) {
  const f = row.xFrom
  const est = f === 'subcategory' || f === 'default'
  const from = f === 'subcategory' ? 'from sub-category' : f === 'default' ? 'default' : ''
  return <span>{xText(row.x)}{est && <span className="dp-est" style={{ display: 'block', margin: 0, width: 'fit-content', marginLeft: 'auto' }} title={`Estimated uplift ${from}: no measured ad result of its own (needs 30+ days with and without ads). Sub-category estimates are capped at 2.5x; the default is 1.5x.`}>estimated uplift · {from}</span>}{f === 'entry' && <span className="dp-est" style={{ color: '#1f5a3d', background: '#e4f1e9' }}>your input</span>}{row.noResponse && <span className="dp-est" style={{ display: 'block', margin: 0, width: 'fit-content', marginLeft: 'auto', color: '#92400e', background: '#fef3c7' }} title={`Measured ${row.measuredX != null ? Number(row.measuredX).toFixed(2) : ''}× in the last 12 months: ads did not lift sales, so with-push = base`}>no ad response</span>}</span>
}
// r10: a push that ended less than 30 days ago is not measured yet (never a 0.0x lift)
export function PushRunningTag({ row, block = true }) {
  if (!row?.pushRunning) return null
  return <span className="dp-est" data-testid="push-running" style={{ display: block ? 'block' : 'inline-block', margin: 0, width: 'fit-content', color: '#1e4e79', background: '#e3eef8' }} title="The last ad push ended less than 30 days ago, so its result is not measured yet. The previous measured push is used if there is one, otherwise the estimate.">{PUSH_RUNNING_TEXT}</span>
}
// r9: shown on a row / product whose measured last push lifted sales by 1.1x or less (no push suggested, no extra revenue counted)
export function NoLiftTag({ text = NO_LIFT_TEXT, block = true }) {
  return <span className="dp-est" data-testid="no-lift" style={{ display: block ? 'block' : 'inline-block', margin: 0, width: 'fit-content', color: '#92400e', background: '#fef3c7' }} title="Sales in the last ad push window were no higher than in the in-stock days before it (1.1× or less), so ads are not expected to lift this item.">{text}</span>
}
export function EstUpliftTag({ row }) { return row?.estimatedUplift ? <span className="dp-est" data-testid="est-uplift" style={{ display: 'block', margin: 0, width: 'fit-content' }} title="Estimated uplift: no measured ad result of its own (30+ days with and without ads needed). Sub-category estimates are capped at 2.5x; default 1.5x.">estimated uplift</span> : null }
export function ListTag({ list }) { return list === 'suggest' ? <Pill color="#1f5a3d" bg="#e4f1e9">Suggested</Pill> : list === 'dont' ? <Pill color="#b5483b" bg="#fbeceb">Don't push</Pill> : null }

export function PushToggle({ value, onChange, disabled }) {
  const v = value === true ? 'push' : value === false ? 'no' : ''
  const set = x => { if (!disabled) onChange(v === x ? null : x === 'push') }
  return (
    <span className="dp-seg" role="group" aria-label="Push decision">
      <button type="button" className={v === 'push' ? 'on' : ''} aria-pressed={v === 'push'} disabled={disabled} onClick={() => set('push')}>Push</button>
      <button type="button" className={v === 'no' ? 'on' : ''} aria-pressed={v === 'no'} disabled={disabled} onClick={() => set('no')}>No push</button>
    </span>
  )
}
// Product-level push toggle: state 'push' | 'no' | 'mixed' | null (see productPushState). Clicking the active side clears all its variants.
export function ProductPush({ state, onChange, disabled, count }) {
  const set = x => { if (!disabled) onChange(state === x ? null : x === 'push') }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span className="dp-seg" role="group" aria-label="Push decision for all variants">
        <button type="button" className={state === 'push' ? 'on' : ''} aria-pressed={state === 'push'} disabled={disabled} onClick={() => set('push')}>Push</button>
        <button type="button" className={state === 'no' ? 'on' : ''} aria-pressed={state === 'no'} disabled={disabled} onClick={() => set('no')}>No push</button>
      </span>
      {state === 'mixed' && <span className="dp-est" style={{ margin: 0 }} data-testid="mk-mixed" title={`Some of the ${count} variants are set to Push, some to No push or not set. Open the product to change a variant.`}>mixed</span>}
    </span>
  )
}
export const lastPushLift = row => lastPushText(row?.lastPush)
export function NumIn({ value, onChange, label, w = 74, placeholder, disabled }) {
  const [txt, setTxt] = useState(null)
  return <input className={`dp-in${value != null ? ' ed' : ''}`} aria-label={label} inputMode="decimal" style={{ width: w }} placeholder={placeholder} disabled={disabled}
    value={txt ?? (value == null ? '' : String(value))} onChange={e => setTxt(e.target.value)}
    onBlur={() => { if (txt != null) { onChange(txt.trim() === '' ? null : Number(txt)); setTxt(null) } }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
export function PushReadOnly({ value }) { return value === true ? <Pill color="#1f5a3d" bg="#e4f1e9">Push</Pill> : value === false ? <Pill color="#52606a" bg="#e9edf0">No push</Pill> : <span className="dp-mut">–</span> }

export function ReportPanel({ report, onClose }) {
  if (!report) return null
  const errs = report.errors || [], warns = report.warnings || []
  return (
    <div className="dp-note" role="status" aria-label="CSV upload result" style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>CSV upload result</b><button type="button" className="dp-link" onClick={onClose} aria-label="Close report">Close</button></div>
      <div>{report.rows} rows read · <span className="dp-good"><b>{report.ok}</b> applied</span> · <span className={report.skipped ? 'dp-bad' : ''}><b>{report.skipped}</b> skipped</span></div>
      {errs.length > 0 && <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 140, overflow: 'auto' }}>{errs.slice(0, 50).map((e, i) => <li key={i} className="dp-bad">Line {e.line}{e.field ? ` (${e.field})` : ''}: {e.message}</li>)}{errs.length > 50 && <li>… and {errs.length - 50} more</li>}</ul>}
      {warns.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{warns.slice(0, 20).map((w, i) => <li key={i} style={{ color: '#8a6d0b' }}>{typeof w === 'string' ? w : `Line ${w.line}: ${w.message}`}</li>)}</ul>}
    </div>
  )
}
export const H = (label, k) => <span style={{ display: 'inline-flex', alignItems: 'center' }}>{label}{MK_INFO[k] && <Info text={MK_INFO[k]} label={`About ${label}`} />}</span>

// ── phone helpers (mockup screen 7) ──
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Units in K below 1 lakh, lakh (L) / crore (Cr) above: 27.8K, 1.2 L.
export function unitsShort(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return '–'
  const a = Math.abs(n)
  if (a >= 1e7) return `${(n / 1e7).toFixed(1)} Cr`
  if (a >= 1e5) return `${(n / 1e5).toFixed(1)} L`
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return String(Math.round(n))
}
// The most recent past push among a product's variants -> 'last push sold 1.8× normal (Oct 26)' or 'No push yet'.
export function productLastPush(p) {
  let best = null, running = ''
  for (const r of p?.variants || []) {
    if (r.notForSale) continue
    const l0 = r.lastPush
    if (l0?.running) { const st = String(l0.start || l0.end || ''); if (st && (!running || st < running)) running = st }   // r10: a running push is never shown as a measured lift
    const l = l0?.running ? l0.prev : l0
    if (!l || l.x == null || !Number.isFinite(Number(l.x))) continue
    const when = String(l.end || l.start || '')
    if (!best || when > best.when) best = { x: Number(l.x), when }
  }
  const runTxt = running ? `push running since ${dateShort(running)}` : ''
  if (!best) return runTxt || 'No push yet'
  const m = /^(\d{4})-(\d{2})/.exec(best.when)
  const x = `${(Math.round(best.x * 10) / 10).toLocaleString('en-IN', { minimumFractionDigits: 1 })}×`
  const prev = `${running ? 'previous push' : 'last push'} sold ${x} normal${m && +m[2] >= 1 && +m[2] <= 12 ? ` (${MON3[+m[2] - 1]} ${m[1].slice(2)})` : ''}`
  return runTxt ? `${runTxt} · ${prev}` : prev
}
export const supportWord = s => (!s ? '–' : s.status === 'yes' ? 'Yes' : s.status === 'partly' ? 'Partly' : 'No')
// Amber line when stock + inbound will not cover the pushed units. null when it does.
export function runOutWarning(support) {
  if (!support || support.status === 'yes') return null
  return support.runsOut ? `Would run out ~${dateShort(support.runsOut)} if pushed. Order before pushing.` : 'Stock will not cover a push. Order before pushing.'
}
// Variant two-line row label: 'FR-OPPC-L1 · L' (size when known).
export const variantRowLabel = r => (r?.size ? `${r.sku} · ${r.size}` : r?.sku ?? '')
