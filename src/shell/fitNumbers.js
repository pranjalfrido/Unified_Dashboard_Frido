// Preview round 2 A3: a KPI number and its delta pill always share one line. The rows are nowrap; when a row is still too narrow
// the number steps down 2 px at a time (down to 4 steps) until it fits, instead of letting the pill wrap below. Desktop new layout only.
export const FIT_ROWS = ['.hc .kpi .vr', '.mc2 .t .v']
const STEP = 2, MAX_STEPS = 4

const numOf = row => row.querySelector(':scope > .v') || row
const groupOf = row => row.closest('.kpis, .tl') || row.parentElement

// Steps one row needs (0 = fits). The number's own font-size is cleared first so this always starts from the designed size.
export function stepsFor(row) {
  const num = numOf(row)
  num.style.removeProperty('font-size')
  if (row.scrollWidth <= row.clientWidth + 0.5) return 0
  const base = parseFloat(getComputedStyle(num).fontSize) || 20
  let n = 0
  while (n < MAX_STEPS && row.scrollWidth > row.clientWidth + 0.5) { n++; num.style.fontSize = `${base - STEP * n}px` }
  num.style.removeProperty('font-size')
  return n
}

// All tiles of one strip take the same step (the strip's narrowest tile decides), so the numbers in a row stay one size.
export function fitAll(root = document) {
  const groups = new Map()
  for (const row of root.querySelectorAll(FIT_ROWS.join(','))) {
    const g = groupOf(row); const e = groups.get(g) || { rows: [], n: 0 }
    e.n = Math.max(e.n, stepsFor(row)); e.rows.push(row); groups.set(g, e)
  }
  for (const { rows, n } of groups.values()) {
    if (!n) continue
    for (const row of rows) { const num = numOf(row); const base = parseFloat(getComputedStyle(num).fontSize) || 20; num.style.fontSize = `${base - STEP * n}px` }
  }
}

let mo = null, ro = null, raf = 0
export function startFitNumbers() {
  if (mo || typeof MutationObserver === 'undefined') return
  const run = () => { raf = 0; try { fitAll() } catch { /* ignore */ } }
  const sched = () => { if (!raf) raf = requestAnimationFrame(run) }
  mo = new MutationObserver(sched)
  mo.observe(document.body, { childList: true, subtree: true, characterData: true })
  window.addEventListener('resize', sched)
  ro = sched
  sched()
}
export function stopFitNumbers() {
  if (mo) { mo.disconnect(); mo = null }
  if (ro) { window.removeEventListener('resize', ro); ro = null }
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
  for (const row of document.querySelectorAll(FIT_ROWS.join(','))) numOf(row).style.removeProperty('font-size')
}
