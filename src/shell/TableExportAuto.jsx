import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import ExportButton from './ExportButton.jsx'
import { exportFileName, readDomTable } from './exportTable.js'

// Round 4 universal rule: every detail / matrix table on the desktop layout has the same small Export button in its card header.
// Tables that already render an <ExportButton> (class .xpb inside the card) are left alone; every other card that holds a table with
// at least MIN_ROWS rows and MIN_COLS columns gets one here, placed at the right end of the card's header row. The file holds exactly
// what the table shows at click time (readDomTable: filters, toggles, sort, expanded rows). Overview is skipped (signed off as is).
const MIN_ROWS = 6, MIN_COLS = 3
const CARD = 'section.card, .card, [class*="-card"], [class$="card"], .iv-card, .xgc-card, .xg-card, .pv2 section, .ca-card'
const HEAD = '.ct, .xu-ct, .iv-h, .xg-h, .xgc-h, .pv2-h, [class*="-head"], [class$="head"]'

const bigTables = card => [...card.querySelectorAll('table')].filter(t => !t.parentElement.closest('table') && t.tBodies[0] && t.tBodies[0].rows.length >= MIN_ROWS && (t.rows[0]?.cells.length || 0) >= MIN_COLS)
const ownText = el => [...(el?.childNodes || [])].filter(n => n.nodeType === 3).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim()
const nameOf = card => { const h = card.querySelector('h3,h2,h4,.ct b,[class*="title"]'); const own = ownText(h); return (own.length >= 3 ? own : (h?.textContent || card.getAttribute('aria-label') || 'table')).replace(/\s+/g, ' ').trim().slice(0, 60) }

function headerRow(card, table) {
  const h = card.querySelector(`:scope > ${HEAD.split(',').map(s => s.trim()).join(', :scope > ')}`) || card.querySelector(HEAD)
  const cands = []
  if (h && !h.contains(table)) cands.push(h)
  const hd = card.querySelector('h3,h2,h4')
  if (hd && !hd.contains(table)) cands.push(hd.parentElement && hd.parentElement !== card ? hd.parentElement : hd)
  for (const row of cands) {
    if (!row || row === card || row.contains(table)) continue
    return row
  }
  return null
}

export default function TableExportAuto({ root = '.nl-main', skip = [] }) {
  const [hosts, setHosts] = useState([])
  useEffect(() => {
    let raf = 0, alive = true
    if (typeof window === 'undefined' || !window.matchMedia('(min-width:1024px)').matches) return undefined
    const scan = () => {
      raf = 0; if (!alive) return
      const main = document.querySelector(root) || document.body
      const found = []
      main.querySelectorAll(CARD).forEach(card => {
        if (card.querySelector('.xpb') && !card.querySelector('[data-xauto]')) return
        if (card.closest('[data-xauto-skip]')) return
        if ([...card.querySelectorAll('button,a')].some(b => /^\s*(export|download)/i.test(b.textContent || '') && !b.closest('.xp'))) return   // the card already has its own export (to be moved to ExportButton by its page)
        const ts = bigTables(card); if (!ts.length) return
        if (card.parentElement?.closest(CARD) && bigTables(card.parentElement.closest(CARD)).length === ts.length && !card.matches('section')) return
        const row = headerRow(card, ts[0]); if (!row) return
        let host = row.querySelector(':scope > [data-xauto]') || row.querySelector('[data-xauto]')
        if (!host) {
          host = document.createElement('span'); host.setAttribute('data-xauto', '1'); host.style.cssText = 'display:inline-flex;margin-left:auto;flex:none;align-self:center'
          // the right-most control group of the header row, else the row itself
          const last = row.lastElementChild
          if (last && last !== row.firstElementChild && getComputedStyle(row).display === 'flex') row.appendChild(host); else { row.style.display = row.style.display || 'flex'; row.style.alignItems = row.style.alignItems || 'center'; row.style.gap = row.style.gap || '10px'; row.appendChild(host) }
        }
        found.push({ host, card })
      })
      setHosts(prev => (prev.length === found.length && prev.every((p, i) => p.host === found[i].host) ? prev : found))
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(scan) }
    const mo = new MutationObserver(kick)
    mo.observe(document.querySelector(root) || document.body, { childList: true, subtree: true })
    kick()
    return () => { alive = false; mo.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [root])
  if (skip.some(p => window.location.pathname.startsWith(p))) return null
  return hosts.filter(h => h.host.isConnected).map((h, i) => createPortal(<AutoBtn key={i} card={h.card} />, h.host))
}

function AutoBtn({ card }) {
  const pick = () => { const vis = [...card.querySelectorAll('table')].filter(t => !t.parentElement.closest('table') && t.tBodies[0] && t.offsetParent !== null && !t.closest('[aria-hidden="true"]')); return (vis.length ? vis : bigTables(card)).sort((a, b) => (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight))[0] }
  // A table cut to "top N" with a "Show all N" link exports all N. The link opens the shared ViewAllModal (Round 5): its table is read, then the
  // modal is closed with Esc. (Older "Show all" toggles that still expand a card are pressed, read and put back, as before.)
  const get = async () => {
    const more = [...card.querySelectorAll('button')].find(b => /^\s*(Show|View) all \d/i.test(b.textContent || ''))
    if (!more) return readDomTable(pick())
    more.click(); await new Promise(r => setTimeout(r, 120))
    const dlg = document.querySelector('.vam table')
    if (dlg) {
      const out = readDomTable(dlg)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return out
    }
    const out = readDomTable(pick())
    const less = [...card.querySelectorAll('button')].find(b => /^\s*Show (top|less|fewer)/i.test(b.textContent || ''))
    if (less) less.click()
    return out
  }
  const fileName = () => {
    const page = document.querySelector('.dh2 h1')?.textContent || 'page'
    const range = (document.querySelector('.dh2 .dctl .l')?.textContent || '').replace(/\s+/g, ' ').trim()
    return exportFileName(page, [nameOf(card), range])
  }
  return <ExportButton get={get} fileName={fileName} sheet={nameOf(card)} />
}
