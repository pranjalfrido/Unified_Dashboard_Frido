// ONE sticky-first-column rule for every wide table in the app.
// markStickyTables() tags each <table> that sits inside a horizontally scrolling wrapper (overflow-x auto/scroll) with
// data-stk and the solid colour behind it (--stk-bg, taken from the wrapper so dark tables stay dark). The CSS in index.css
// (".stk" block) then pins the first column with that solid background and a thin right-edge shadow, and the header row on top
// when the wrapper also scrolls vertically. The rule has zero specificity (:where), so a table that already styles its own first
// column (own background, own sticky, own position) keeps its look. Opt out with data-no-stk on the table. Look only: numbers are
// never touched. Installed once from main.jsx; a MutationObserver tags tables that appear later (tabs, modals, portals).
const SCROLLS = /^(auto|scroll)$/

function opaque(c) {
  if (!c || c === 'transparent') return false
  const m = c.match(/rgba?\(([^)]+)\)/)
  if (!m) return true
  const p = m[1].split(',').map(s => parseFloat(s))
  return p.length < 4 || p[3] >= 0.95
}

export function stickyInfo(table) {
  if (table.hasAttribute('data-no-stk')) return null
  let scroller = null
  for (let el = table.parentElement; el && el !== document.body; el = el.parentElement) {
    const cs = getComputedStyle(el)
    if (SCROLLS.test(cs.overflowX)) { scroller = el; break }
  }
  if (!scroller) return null
  let bg = 'rgb(255, 255, 255)'
  for (let el = table; el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor
    if (opaque(c)) { bg = c; break }
    if (el === scroller && el.parentElement == null) break
  }
  return { scroller, bg }
}

export function markStickyTables(root = document) {
  let n = 0
  const tables = root.nodeType === 1 && root.tagName === 'TABLE' ? [root] : root.querySelectorAll ? root.querySelectorAll('table:not([data-stk]):not([data-no-stk])') : []
  for (const t of tables) {
    const info = stickyInfo(t)
    if (!info) continue
    t.setAttribute('data-stk', '1')
    t.style.setProperty('--stk-bg', info.bg)
    n++
  }
  return n
}

let installed = false
export function installStickyTables() {
  if (installed || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
  installed = true
  let queued = false
  const run = () => { queued = false; markStickyTables(document) }
  const queue = () => { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(run) } }
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true })
  queue()
}
