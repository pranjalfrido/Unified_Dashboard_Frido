import { useEffect, useState } from 'react'
import { loadDataFile } from '../dataCache.js'

// Overview "Top actions" from the hourly cache: public/actions-summary.json is written by scripts/generate-actions-summary.mjs
// (docs/actions/TOP_ACTIONS_CACHE.md). It holds the cards of every page whose data is in the cache, whether or not anyone opened that page.
// The file is read here, access-filtered by the caller (topActions(..., can): each card carries `perm`), and merged with the Overview's own live cards.
export const SUMMARY_URL = '/actions-summary.json'
export const SUMMARY_MAX_LAG_MS = 6 * 3600000   // older than this behind the sales file (or behind now): not used, the live cards stand alone

// The cards of a loaded summary that may be used, or [] (missing file, wrong shape, too old). `refTime` = ms of the sales file's asOf, else now.
// `skipFrom` = page keys the caller computes live itself (the Overview's own sales cards, which carry its chosen range and the previous period).
// A page listed in coverage.missing shows nothing.
export function summaryActions(summary, { refTime = Date.now(), skipFrom = [] } = {}) {
  if (!summary || !Array.isArray(summary.actions)) return []
  const t = Date.parse(summary.asOf)
  if (!Number.isFinite(t) || refTime - t > SUMMARY_MAX_LAG_MS) return []
  const missing = summary.coverage?.missing || {}
  return summary.actions.filter(a => a && a.id && !(a._from in missing) && !skipFrom.includes(a._from))
}

// Loads the file once per mount (dataCache: saved copy at once, 304 check in the background). A failure leaves null: the Overview shows its live cards only.
export function useActionsSummary() {
  const [s, setS] = useState(null)
  useEffect(() => {
    let live = true
    loadDataFile(SUMMARY_URL, { accept: j => Array.isArray(j?.actions), onFresh: j => { if (live && Array.isArray(j?.actions)) setS(j) } })
      .then(j => { if (live && Array.isArray(j?.actions)) setS(j) }).catch(() => {})
    return () => { live = false }
  }, [])
  return s
}
