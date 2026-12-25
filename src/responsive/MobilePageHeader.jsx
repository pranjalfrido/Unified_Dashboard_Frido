import { useActionsUi, openActions } from '../actions/actionsUi.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import FilteredStrip from './FilteredStrip.jsx'
import ActionMenu from './ActionMenu.jsx'
import { useFeedback } from '../feedback/feedbackCtx.js'

// Phone page header, deep green (docs/responsive/HEADER_GREEN_PROMPT.md, mockups/header_green_mockup.html;
// MOBILE_DESIGN_SYSTEM.md §2). One header for every phone screen: the top bar (Topnav) and full-screen
// views (‹ back + title). Styles live in index.css (.mph*). It has one fixed height per page, the same
// before and after scrolling (no collapse). Every row below the first is optional and thin:
//   row 1  48px: [‹ back] title 17px white + context 13px mint-grey (`sub`), then always date · filter · ⋯.
//          date / filter: nodes (the page's date pill, its filter icon); a control the page doesn't
//          have is absent, the others never move. ⋯ = ActionMenu(menu) with "Notifications (n)" first
//          when `notifications` = { count, onOpen } is given; a red dot on ⋯ while count > 0.
//          onBack: ‹ before the title (backLabel names where it goes, for screen readers).
//          right: anything else a full-screen view needs at the end (e.g. "+ Add").
//          stacked: the context sits under the title in small white (a drill-down's data caption).
//          lead: an icon button before the title instead of ‹ back (Pulse: history); tag: a small chip
//          after the title (Pulse: the conversation's category).
//          switcher: { label, items: [{ id, label, desc, icon, current, onSelect }] } makes the title (and its context)
//          one button with a small ▾ that opens an anchored "Switch to" menu under it (P&L: Channel-wise P&L ·
//          Product Cost). With fewer than 2 items the title stays plain text, exactly as without it.
//   row 2  chips: 36px row of 26px channel chips, selected = white fill + green text, scrolled into view.
//          A chip with dim: true is shown faded but stays tappable (e.g. a view not available yet).
//   row 3  subTabs: 32px underline tabs (spread when ≤ 4, scroll when more).
//   row 3b subTabs2: 30px second level on a darker band (Logistics Cost, Customers Intelligence).
//   strip  the "Filtered:" strip (FilteredStrip props), only when a non-default filter is active; it sits
//          under the green bar (.mph-bar) on the light page background.
// Totals 48 / 84 / 116px (+30 for a second sub-tab row); dividers are inset shadows, so they add no height.
const BackIcon = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>

export default function MobilePageHeader({ onBack, backLabel, lead, tag, title, sub, caption, stacked = false, switcher, date, filter, menu, notifications, right, chips, activeChip, onChip, subTabs, activeSub, onSub, subTabs2, activeSub2, onSub2, subTabs2Scroll = false, strip, chipsClear = false }) {
  const chipRow = useRef(null)
  // Keep the active chip in view (e.g. after opening a channel from a link). chipsClear (opt-in, Product Cost): the row
  // gets room after the last chip and the active chip is scrolled clear of the right-hand fade, so it shows in full.
  useEffect(() => {
    const row = chipRow.current, el = row?.querySelector('[aria-pressed="true"]')
    if (!el) return
    if (!chipsClear) { el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); return }
    const fade = row.clientWidth * 0.14 + 8
    const left = el.offsetLeft - row.offsetLeft, right = left + el.offsetWidth
    if (right > row.scrollLeft + row.clientWidth - fade) row.scrollLeft = right - row.clientWidth + fade
    else if (left < row.scrollLeft + 12) row.scrollLeft = Math.max(0, left - 12)
  }, [activeChip, chipsClear])

  // Second-level scrolling tabs (Customers): keep the selected tab centred so it is never cut at either edge.
  const sub2Row = useRef(null)
  useEffect(() => {
    const row = sub2Row.current, el = row?.querySelector('[aria-selected="true"]')
    if (!row || !el || row.scrollWidth <= row.clientWidth + 2) return
    row.scrollLeft = Math.max(0, el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2)
  }, [activeSub2])

  const hasStrip = !!strip?.items?.length
  const n = notifications?.count || 0
  const act = useActionsUi() // the Actions panel's count for this page (0 = no item)
  const fbk = useFeedback()
  const items = [
    ...(act.n > 0 ? [{ id: 'actions', label: `⚡ Actions (${act.n})`, dot: act.serious, onSelect: () => setTimeout(() => openActions(), 350) }] : []),
    ...(notifications ? [{ id: 'notifications', label: `Notifications (${n})`, onSelect: notifications.onOpen }] : []),
    ...(menu?.items || []),
    { id: 'send-feedback', label: 'Send feedback', onSelect: () => setTimeout(() => fbk.open(), 350), group: menu?.items?.length ? 'Help' : '' },
  ]
  const more = (items.length || menu?.note)
    ? <ActionMenu items={items} title={menu?.title || 'More'} note={menu?.note} dot={n > 0 || (act.n > 0 && act.serious)} label={n > 0 ? `More, ${n} notifications` : act.n > 0 && act.serious ? 'More, serious actions' : 'More actions'} />
    : null
  const context = sub || caption
  return (
    <div className="mph">
      <div className="mph-bar">
        <div className={`mph-r1${onBack || lead ? ' mph-has-back' : ''}`}>
          {onBack && <button type="button" className="mph-ib mph-back" onClick={onBack} aria-label={backLabel ? `Back to ${backLabel}` : 'Back'}>{BackIcon}</button>}
          {lead}
          {switcher?.items?.length > 1
            ? <TitleSwitcher title={title} context={context} switcher={switcher} />
            : <div className={`mph-title${stacked ? ' mph-stack' : ''}`}><b>{title}</b>{tag && <i className="mph-tag">{tag}</i>}{context && <span>{context}</span>}</div>}
          <div className="mph-ctl">
            {date && <span className="mph-date">{date}</span>}
            {filter && <span className="mph-filter" data-ctl="filter">{filter}</span>}
            {right}
            {more}
          </div>
        </div>
        {chips?.length > 0 && (
          <div ref={chipRow} role="group" aria-label="Choose" className={`mph-r2${chipsClear ? ' mph-r2-end' : ''}`}>
            {chips.map(c => (
              <button key={c.id} type="button" className={`mph-chip${c.dim ? ' mph-dim' : ''}`} aria-pressed={c.id === activeChip} disabled={c.disabled} onClick={() => onChip(c.id)}>{c.label}</button>
            ))}
          </div>
        )}
        {subTabs?.length > 0 && (
          <div role="tablist" aria-label="View" className={`mph-r3${subTabs.length <= 4 ? ' mph-even' : ''}`}>
            {subTabs.map(t => (
              <button key={t.id} type="button" role="tab" className="mph-tab" aria-selected={t.id === activeSub} onClick={() => onSub(t.id)}>{t.label}</button>
            ))}
          </div>
        )}
        {subTabs2?.length > 0 && (
          <div ref={sub2Row} role="tablist" aria-label="Section" className={`mph-r3 mph-r3b${subTabs2Scroll ? '' : ' mph-even'}`}>
            {subTabs2.map(t => (
              <button key={t.id} type="button" role="tab" className="mph-tab" aria-selected={t.id === activeSub2} onClick={() => onSub2(t.id)}>{t.label}</button>
            ))}
          </div>
        )}
      </div>
      {hasStrip && <FilteredStrip {...strip} tone="light" />}
    </div>
  )
}

// Title + context as one button; the ▾ sits right after the title. The menu is anchored under the title (fixed, in a
// portal so the header's clipping does not cut it), closes on a tap outside, Esc or a pick; focus moves into it and
// back to the title. The button is 44px tall inside the 48px row, so the text sits exactly where the plain title does.
function TitleSwitcher({ title, context, switcher }) {
  const btn = useRef(null), menu = useRef(null)
  const [at, setAt] = useState(null) // { top, left } while open
  const open = !!at
  const close = () => { setAt(null); btn.current?.focus() }
  const toggle = () => {
    if (open) { close(); return }
    const r = btn.current.getBoundingClientRect()
    setAt({ top: Math.round(r.bottom + 2), left: Math.max(8, Math.round(r.left - 4)) })
  }
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    menu.current?.querySelector('[role=menuitem]')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const pick = it => { setAt(null); if (!it.current) it.onSelect?.() }
  return (
    <div className="mph-title mph-title-sw">
      <button ref={btn} type="button" className="mph-switch" aria-haspopup="menu" aria-expanded={open} aria-label={`${switcher.label || 'Switch page'}: ${title}${context ? `, ${context}` : ''}`} onClick={toggle}>
        <span className="mph-swin"><b>{title}</b><svg className="mph-caret" width="9" height="6" viewBox="0 0 9 6" aria-hidden="true"><path d="M0.5 0.5h8L4.5 5.5z" fill="currentColor" /></svg>{context && <span>{context}</span>}</span>
      </button>
      {open && createPortal(
        <div className="mph-swmenu-wrap">
          <div className="mph-swmenu-back" onClick={close} />
          <div ref={menu} role="menu" aria-label={switcher.label || 'Switch to'} className="mph-swmenu" style={{ top: at.top, left: at.left }}>
            <div className="mph-swmenu-h">Switch to</div>
            {switcher.items.map(it => (
              <button key={it.id} type="button" role="menuitem" aria-current={it.current ? 'page' : undefined} className={`mph-switem${it.current ? ' mph-swcur' : ''}`} onClick={() => pick(it)}>
                <span className="mph-swicon" aria-hidden="true">{it.icon}</span>
                <span className="mph-swtext"><b>{it.label}</b>{it.desc && <span>{it.desc}</span>}</span>
                <span className="mph-swmark" aria-hidden="true">{it.current ? '✓' : ''}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
