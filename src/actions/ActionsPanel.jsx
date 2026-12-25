import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import BottomSheet from '../responsive/BottomSheet.jsx'
import { runButton, canRun } from './actionRun.js'
import { useActionsList } from './useActionsList.js'
import { groupActions, impactParts, isSerious } from './panelModel.js'
import { useActionsUi, setActionsUi, closeActions, toggleActions, openActions } from './actionsUi.js'
import { inrShort } from './actionModel.js'

// The Actions panel: "⚡ N actions" in the top bar next to the bell (laptop) or under the page header (phone) opens it.
// Laptop: a 420 px panel on the right. Phone: the shared BottomSheet. Nothing on any page changes; the panel only reads what the pages publish.
const CSS = `
.apn-btn{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 14px;border:1px solid #d6e3db;border-radius:12px;background:#fff;color:#1f5a3d;font:600 13px/1 Inter,sans-serif;cursor:pointer;position:relative;white-space:nowrap;flex:none}
.apn-btn:hover{background:#e6f0ea}.apn-btn.on{background:#1f5a3d;color:#fff;border-color:#1f5a3d}
.apn-dot{position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:#c0392b;border:2px solid #fff}
.apn-strip{display:flex;align-items:center;padding:8px 14px;background:#f4f2ed;border-bottom:1px solid #eeebe4}
.apn-chip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:999px;background:#fff;border:1px solid #dbe8df;color:#1f5a3d;font:600 13px/1 Inter,sans-serif;cursor:pointer}
.apn-chip i{width:8px;height:8px;border-radius:50%;background:#c0392b}
.apn-scrim{position:fixed;inset:0;background:rgba(15,42,29,.18);z-index:1190}
.apn-panel{position:fixed;top:0;right:0;bottom:0;width:420px;max-width:100vw;background:#fff;z-index:1200;box-shadow:-8px 0 28px rgba(15,42,29,.16);border-left:1px solid #eeebe4;display:flex;flex-direction:column;font-family:Inter,sans-serif;color:#1c2420}
.apn-hd{padding:14px 16px 10px;border-bottom:1px solid #eeebe4;display:flex;align-items:flex-start;gap:8px}
.apn-hd h2{margin:0;font-size:17px;font-weight:700}.apn-hd p{margin:2px 0 0;font-size:12px;color:#7b847f;line-height:1.4}
.apn-x{margin-left:auto;border:0;background:#f4f2ed;width:30px;height:30px;border-radius:50%;font-size:16px;color:#1c2420;cursor:pointer;flex:none}
.apn-body{overflow:auto;flex:1;padding:0 0 24px;font-family:Inter,sans-serif;color:#1c2420}
.apn-grp{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 6px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:#7b847f}
.apn-grp b{color:#1c2420;font-size:12px;letter-spacing:0;text-transform:none;font-variant-numeric:tabular-nums}
.apn-row{padding:9px 16px;border-top:1px solid #eeebe4;cursor:pointer}
.apn-row.open{background:#f6faf7}.apn-row.hit{box-shadow:inset 3px 0 0 #1f5a3d}
.apn-l1{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}
.apn-lc{flex:1;min-width:0}.apn-rc{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:5px;max-width:40%}
.apn-pr{font-size:13px;font-weight:700;line-height:1.3}
.apn-inr{text-align:right}.apn-inr b{display:block;font-size:13.5px;font-weight:700;line-height:1.2;color:#c0392b;font-variant-numeric:tabular-nums}
.apn-inr.at b{color:#9a6b12}.apn-inr.ok b{color:#1f5a3d}.apn-inr span{font-size:11px;color:#7b847f}
.apn-do{margin-top:3px;font-size:12.5px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.apn-row.open .apn-do{display:block;-webkit-line-clamp:unset}
.apn-do i{font-style:normal;font-weight:600;color:#1f5a3d}
.apn-tag{font-size:11px;font-weight:600;padding:1px 7px;margin-right:2px;border-radius:999px;background:#e9f3ed;color:#1f5a3d}
.apn-b{border:1px solid rgba(31,90,61,.22);background:#fff;color:#1f5a3d;font:600 12px Inter,sans-serif;border-radius:999px;padding:5px 11px;cursor:pointer;white-space:nowrap}
.apn-why{margin-top:6px;font-size:12px;color:#5b655f;line-height:1.4;background:#fff;border:1px solid #eeebe4;border-radius:10px;padding:8px 10px}
.apn-chk .apn-pr{font-weight:600}
.apn-more{display:block;width:100%;border:0;border-top:1px solid #eeebe4;background:#fff;color:#1f5a3d;font:600 12.5px Inter,sans-serif;padding:9px 16px;text-align:left;cursor:pointer}.apn-more:hover{background:#f6faf7}
.apn-empty{padding:28px 16px;font-size:13px;color:#7b847f;text-align:center}
`
// One ₹ per card: the monthly figure on the right. A bracketed ₹ in the title or the Do line (a per-SKU or per-day figure) is left out here; the Why line keeps its numbers.
const plain = t => String(t || '').replace(/\s*\([^()]*₹[^()]*\)/g, '')
// Long problems ("Bluedart: 8,539 late parcels. Bluedart zone C 34.2% ...") are cut to their first sentence for the title; the rest opens with Why.
const splitProblem = t => { const m = /^(.+?[a-z0-9%)])\.\s+(?=[A-Z0-9])/.exec(t); return m ? [m[1] + '.', t.slice(m[0].length)] : [t, ''] }
const KIND = a => (/risk/.test(impactParts(a)?.label || '') ? 'at' : a.severity === 'good' ? 'ok' : '')

export function ActionRow({ a, open, hit, onToggle, onClose }) {
  const imp = impactParts(a)
  const [title, more] = splitProblem(plain(a.problem))
  const run = e => { e.stopPropagation(); runButton(a.button); if (a.button?.kind !== 'export') onClose?.() }
  return (
    <div className={`apn-row ${open ? 'open' : ''} ${hit ? 'hit' : ''} ${a.severity === 'data' ? 'apn-chk' : ''}`} data-testid="action-row" data-action-id={a.id}
      role="button" tabIndex={0} aria-expanded={open} onClick={onToggle} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } }}>
      <div className="apn-l1">
        <div className="apn-lc">
          <div className="apn-pr">{title}</div>
          {a.action && <div className="apn-do"><span className="apn-tag">{a.owner}</span> <i>Do:</i> {plain(a.action)}</div>}
        </div>
        <div className="apn-rc">
          {imp && <div className={`apn-inr ${KIND(a)}`}><b>{imp.amount}</b><span>{imp.label}</span></div>}
          {canRun(a.button) && <button type="button" className="apn-b" onClick={run}>{a.button.label}</button>}
        </div>
      </div>
      {open && (a.why || more) && <div className="apn-why"><b>Why: </b>{[more, a.why].filter(Boolean).join(' ')}</div>}
    </div>
  )
}

// Overview: the list is the longest one (every page), so each team shows its top rows and the rest sit behind "Show N more".
const TEAM_TOP = 5
function List({ list, focus, onClose, limit = 0 }) {
  const g = useMemo(() => groupActions(list), [list])
  const [more, setMore] = useState(() => new Set(limit ? g.teams.filter(t => focus && t.rows.slice(limit).some(r => r.id === focus)).map(t => t.owner) : [])) // the matched card is never hidden
  const [open, setOpen] = useState(focus) // the card the Needs attention click asked for starts open (List is keyed by it)
  const hitRef = useRef(null)
  useEffect(() => { if (focus && hitRef.current) hitRef.current.scrollIntoView({ block: 'center' }) }, [focus, list.length])
  const row = a => <div key={a.id} ref={a.id === focus ? hitRef : null}><ActionRow a={a} open={open === a.id} hit={a.id === focus} onToggle={() => setOpen(o => (o === a.id ? null : a.id))} onClose={onClose} /></div>
  if (!list.length) return <div className="apn-empty">No actions right now.</div>
  return (
    <>
      {g.teams.map(t => (
        <div key={t.owner}>
          <div className="apn-grp"><span>{t.owner} · {t.rows.length}</span>{t.total > 0 && <b>{inrShort(t.total)} a month</b>}</div>
          {(limit && !more.has(t.owner) ? t.rows.slice(0, limit) : t.rows).map(row)}
          {limit > 0 && t.rows.length > limit && !more.has(t.owner) && <button type="button" className="apn-more" data-testid="apn-more" onClick={() => setMore(m => new Set(m).add(t.owner))}>Show {t.rows.length - limit} more</button>}
        </div>
      ))}
      {g.checks.length > 0 && <div><div className="apn-grp"><span>Data checks · {g.checks.length}</span></div>{g.checks.map(row)}</div>}
    </>
  )
}

const TITLES = { overview: 'Everything you can see', sales: 'Sales', inventory: 'Inventory', logistics: 'Logistics', pnl: 'P&L', ads: 'Ads', customer: 'Customer', 'customer-support': 'Customer support', 'courier-allocation': 'Courier allocation', 'logistics-cost': 'Logistics cost' }

// Rendered once in the app shell. Owns the list, tells the button/chip how many actions there are, draws the panel / sheet.
export function ActionsPanelHost({ page, can, phone }) {
  const list = useActionsList({ page, can })
  const ui = useActionsUi()
  useEffect(() => { setActionsUi({ n: list.length, serious: isSerious(list) }) }, [list])
  useEffect(() => { closeActions() }, [page]) // a new page starts closed
  useEffect(() => {
    if (!ui.open || phone) return undefined
    const k = e => { if (e.key === 'Escape') closeActions() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [ui.open, phone])
  if (!ui.open) return null
  const sub = `${TITLES[page] || 'This page'} · by owner team, biggest ₹ a month first`
  const body = <List key={ui.focus || 'none'} list={list} focus={ui.focus} onClose={closeActions} limit={page === 'overview' ? TEAM_TOP : 0} />
  if (phone) return <BottomSheet open onClose={closeActions} title={`⚡ Actions · ${list.length}`} subtitle={sub}><style>{CSS}</style><div className="apn-body" style={{ margin: '0 -18px', overflow: 'visible' }}>{body}</div></BottomSheet>
  return createPortal(
    <>
      <style>{CSS}</style>
      <div className="apn-scrim" onClick={closeActions} />
      <aside className="apn-panel" role="dialog" aria-label="Actions" data-testid="actions-panel">
        <div className="apn-hd"><div><h2>⚡ Actions · {list.length}</h2><p>{sub}</p></div><button type="button" className="apn-x" onClick={closeActions} aria-label="Close">×</button></div>
        <div className="apn-body">{body}</div>
      </aside>
    </>, document.body)
}

const Bolt = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></svg>

// Laptop: sits next to the bell. Hidden while the page has no actions.
export function ActionsButton() {
  const ui = useActionsUi()
  if (!ui.n) return <style>{CSS}</style>
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className={`apn-btn${ui.open ? ' on' : ''}`} onClick={toggleActions} aria-label={`${ui.n} actions`} aria-expanded={ui.open} data-testid="actions-button">
        <Bolt /> {ui.n} action{ui.n === 1 ? '' : 's'}{ui.serious && <span className="apn-dot" />}
      </button>
    </>
  )
}

// Phone: a strip under the page header with one chip.
export function ActionsChip() {
  const ui = useActionsUi()
  if (!ui.n) return null
  return (
    <div className="apn-strip" data-testid="actions-strip">
      <style>{CSS}</style>
      <button type="button" className="apn-chip" onClick={() => openActions()} aria-label={`${ui.n} actions`} data-testid="actions-chip">
        <Bolt /> {ui.n} action{ui.n === 1 ? '' : 's'}{ui.serious && <i />}
      </button>
    </div>
  )
}
