import { useState } from 'react'
import { isPhoneShell } from '../shell/seriesPalette.js'
import { runButton, canRun } from './actionRun.js'
import { ACTION_CSS } from './actionCss.js'
import { impactText, isDataCheck, rankActions } from './actionModel.js'
import { ACTION_RULES } from '../config/metricTargets.js'

export function ActionCard({ action: a, handlers = {}, phone, showFrom }) {
  const ph = phone ?? isPhoneShell()
  const [open, setOpen] = useState(false)
  const data = isDataCheck(a)
  const btn = canRun(a.button, handlers) ? <button type="button" className="ac-btn" onClick={() => runButton(a.button, handlers)}>{a.button.label}</button> : null
  const impTxt = impactText(a, showFrom)  // Top actions (showFrom) shows the normalised month figure; a page shows the card's own period
  const impact = impTxt ? <span className="ac-imp" title="₹ at stake">{impTxt}</span> : null
  const owner = a.owner ? <span className="ac-own">{data ? 'Data check · ' : ''}{a.owner}</span> : null
  const from = showFrom && a._range ? <span className="ac-from">{a._range}</span> : null
  if (ph) {
    return (
      <div className={`ac ph ${a.severity}`} data-testid="action-card" data-action-id={a.id}>
        <button type="button" className="ac-ph" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {data && <span className="ac-tag">Data check</span>}
          {a.why && <span className="ac-chev" aria-hidden="true">{open ? '▴' : '▾'}</span>}
          <span className="ac-p" style={{ display: 'block' }}>{a.problem}</span>
          {a.action && <span className="ac-a" style={{ display: 'block' }}><b>Do: </b>{a.action}</span>}
          <span className="ac-m">{owner}{impact}{from}</span>
        </button>
        {open && a.why && <div className="ac-rest"><span className="ac-w"><b>Why: </b>{a.why}</span></div>}
        {btn}
      </div>
    )
  }
  return (
    <div className={`ac ${a.severity}`} data-testid="action-card" data-action-id={a.id}>
      <div className="ac-p">{data && <span className="ac-tag">Data check · </span>}{a.problem}</div>
      {a.why && <div className="ac-w">{a.why}</div>}
      {a.action && <div className="ac-a"><b>Do: </b>{a.action}</div>}
      <div className="ac-m">{owner}{impact}{from}</div>
      {btn}
    </div>
  )
}

// A page's list: business actions first (severity, then ₹), the top `max` shown, "Show all N" for the rest; data checks sit at the end, grey.
export default function ActionList({ actions, handlers, max = ACTION_RULES.maxPerPage, title = 'What to do', sub, phone, showFrom, className = '' }) {
  const [all, setAll] = useState(false)
  const ranked = rankActions(actions)
  if (!ranked.length) return null
  max = Math.min(max, ACTION_RULES.maxPerPage) // page cap: never more than maxPerPage cards before "Show all N"
  const biz = ranked.filter(a => !isDataCheck(a)), chk = ranked.filter(isDataCheck)
  const shown = all ? ranked : [...biz.slice(0, max), ...(biz.length >= max ? [] : chk.slice(0, max - biz.length))]
  return (
    <section className={`ac-list ${className}`} aria-label={title} data-testid="action-list">
      <style>{ACTION_CSS}</style>
      <div className="ac-head"><h3>{title}</h3><span>{sub || `${biz.length} action${biz.length === 1 ? '' : 's'}${chk.length ? ` · ${chk.length} data check${chk.length === 1 ? '' : 's'}` : ''}`}</span></div>
      {shown.map(a => <ActionCard key={a.id} action={a} handlers={handlers} phone={phone} showFrom={showFrom} />)}
      {ranked.length > shown.length && <button type="button" className="ac-more" onClick={() => setAll(true)}>Show all {ranked.length}</button>}
    </section>
  )
}
