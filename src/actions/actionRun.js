import { exportCSV } from '../utils.js'
import { navigateAction } from './actionNav.js'

// Runs a button. The page passes the handlers it has: onNav(nav, filters) for links, onSimulate(arg), onAlloc(arg). Export needs nothing.
export function runButton(b, h = {}) {
  if (!b) return
  if (b.kind === 'export') { const rows = typeof b.rows === 'function' ? b.rows() : b.rows; exportCSV(rows || [], b.filename || 'frido_actions.csv'); return }
  if (b.kind === 'simulate') { h.onSimulate?.(b.arg); return }
  if (b.kind === 'alloc') { (h.onAlloc || h.onNav || navigateAction)(b.nav, { rule: b.arg }); return }
  if (b.kind === 'link') (h.onNav || navigateAction)(b.nav, b.filters)
}
// A button is only drawn when something can run it (export always can).
export const canRun = (b, h = {}) => !!b && (b.kind === 'export' ? !!((typeof b.rows === 'function') || b.rows?.length) : b.kind === 'simulate' ? !!h.onSimulate : !!b.nav)

