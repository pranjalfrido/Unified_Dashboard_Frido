import { useEffect, useState } from 'react'
import { authFetch } from '../authFetch.js'

// Overview "Top actions" from the hourly cache: public/actions-summary.json is written by scripts/generate-actions-summary.mjs
// (docs/actions/TOP_ACTIONS_CACHE.md). The raw file is admin only (api/_permissionMap.js); the browser reads /api/actions-summary,
// which checks the session (no session: 401) and returns only the cards this person's access keys allow. It holds the cards of every page whose data is in the cache, whether or not anyone opened that page.
// The file is read here, access-filtered by the caller (topActions(..., can): each card carries `perm`), and merged with the Overview's own live cards.
export const SUMMARY_URL = `${import.meta.env?.VITE_API_URL || ''}/api/actions-summary`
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

// One request per page load, shared (like the alerts bell). A failure (401, 503, offline, route missing) leaves null: the Overview shows its live cards only.
let _req = null
export const loadActionsSummary = () => {
  if (!_req) _req = authFetch(SUMMARY_URL, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => (Array.isArray(j?.actions) ? j : null)).catch(() => null)
  return _req
}
export const resetActionsSummary = () => { _req = null }

export function useActionsSummary(enabled = true) {
  const [s, setS] = useState(null)
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    loadActionsSummary().then(j => { if (live && j) setS(j) })
    return () => { live = false }
  }, [enabled])
  return s
}
