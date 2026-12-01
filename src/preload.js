// After login, when the browser is idle: bring the saved copies (src/dataCache.js) of the lead data of the tabs this person
// may open up to date, so opening them is instant. Only files the server would let this person read (the same rule the
// middleware applies: api/_permissionMap.js), never more than PRELOAD_BUDGET characters in total, not on data-saver or slow
// connections, and one file at a time. The files themselves are only saved, not read into the page.
import { prefetchDataFile } from './dataCache.js'
import { requirementFor, isAllowed } from '../api/_permissionMap.js'

export const PRELOAD_BUDGET = 60 * 1024 * 1024
// Lead file of each tab, in priority order, with its approximate size (the 45 MB allocation file, the 50 MB P&L files and the
// 23 MB cost file are not here: they exceed the budget and are fetched when their tab opens, as before).
export const PRELOAD_FILES = [
  ['/logistics-data.json', 1_700_000],
  ['/customer-data.json', 400_000],
  ['/oos-data.json', 100_000],
  ['/return-analysis-data.json', 3_700_000],
  ['/inv-data-7d.json', 10_600_000],
  ['/ads-data.json', 10_400_000],
]

export function plannedPreload(allowedTabs) {
  const access = { admin: allowedTabs === null, tabs: allowedTabs || [] }
  let total = 0
  const out = []
  for (const [file, est] of PRELOAD_FILES) {
    if (!isAllowed(requirementFor(file, 'GET').specs, access)) continue
    if (total + est > PRELOAD_BUDGET) continue
    total += est; out.push(file)
  }
  return out
}

let started = false
export function startPreload(allowedTabs, deps = {}) {
  if (started) return
  const nav = deps.navigator ?? (typeof navigator !== 'undefined' ? navigator : {})
  const c = nav.connection
  if (c && (c.saveData || ['slow-2g', '2g', '3g'].includes(c.effectiveType))) return
  started = true
  const run = async () => {
    let spent = 0
    for (const file of plannedPreload(allowedTabs)) {
      if (spent >= PRELOAD_BUDGET) break
      spent += await (deps.prefetch || prefetchDataFile)(file)
      await new Promise(r => setTimeout(r, 200)) // one at a time, leave room for what the person is doing
    }
  }
  const idle = deps.idle || (typeof requestIdleCallback === 'function' ? cb => requestIdleCallback(cb, { timeout: 15000 }) : cb => setTimeout(cb, 6000))
  idle(run)
}
export function _resetPreload() { started = false } // tests
