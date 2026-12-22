// Short in-memory answer cache for LIVE date ranges of /api/bq (end date today or later), used by the Blinkit / P&L / Sales loads
// that run several heavy phases (`fast`, `pnl_detail`, ...). No SQL change: it only remembers the finished answer.
//   key      = endpoint + mode(phase) + start + end + every filter field of the request body + the caller's visibility scope
//   scope    = 'ads' | 'noads' (what the ad-stripped answer / the full answer means for this caller, see api/_overviewSections.js),
//              so people with different visibility never share an entry, and an ad-stripped answer is never served as a full one
//   ttl      = 10 minutes. Per serverless instance (warm instances are separate; an instance recycle or a new deploy empties it).
//   safety   = only 200 answers without `error` are kept; entries capped by count (oldest evicted) and by size (an answer over
//              maxEntryBytes is passed through but not kept); identical requests arriving together share one run (single flight).
//   bypass   = admin only, `?nocache=1` / header `x-nocache: 1` / body.nocache (decided by the caller of this module).
export const LIVE_TTL_MS = 10 * 60 * 1000
export const LIVE_MAX_ENTRIES = 20
export const LIVE_MAX_ENTRY_BYTES = 12 * 1024 * 1024
export const LIVE_MAX_TOTAL_BYTES = 80 * 1024 * 1024

// Body fields that change the answer. Anything not listed (nocache, refresh ...) is ignored; unknown extra fields are
// included too so a new filter can never leak across entries (the list below is only the stable ordering).
const IGNORED = new Set(['nocache', 'refresh'])
export function rangeKey(endpoint, body, scope) {
  const b = body && typeof body === 'object' ? body : {}
  const parts = Object.keys(b).filter(k => !IGNORED.has(k) && b[k] !== undefined && b[k] !== null && b[k] !== '').sort().map(k => [k, b[k]])
  return JSON.stringify({ e: endpoint, scope, phase: b.phase || null, f: parts })
}

// A range is live while its end date is today (IST) or later: those answers change as the day's orders land.
export function isLiveRange(end, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(end || ''))) return false
  const today = new Date(now + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
  return String(end).slice(0, 10) >= today
}

export function createRangeCache({ ttlMs = LIVE_TTL_MS, maxEntries = LIVE_MAX_ENTRIES, maxEntryBytes = LIVE_MAX_ENTRY_BYTES, maxTotalBytes = LIVE_MAX_TOTAL_BYTES, now = () => Date.now() } = {}) {
  const store = new Map()   // key -> { at, body, bytes }
  const flights = new Map() // key -> Promise<{ status, body }>
  let total = 0
  const drop = k => { const e = store.get(k); if (e) { total -= e.bytes; store.delete(k) } }
  const evict = () => { while (store.size > maxEntries || total > maxTotalBytes) { const k = store.keys().next().value; if (k === undefined) break; drop(k) } }

  // run() performs the real work: async () => ({ status, body }). Returns { status, body, source: 'hit' | 'miss' | 'shared' | 'bypass' }.
  async function get(key, run, { bypass = false } = {}) {
    if (bypass) return { ...(await run()), source: 'bypass' }
    const hit = store.get(key)
    if (hit) {
      if (now() - hit.at < ttlMs) return { status: 200, body: hit.body, source: 'hit' }
      drop(key)
    }
    const flying = flights.get(key)
    if (flying) return { ...(await flying), source: 'shared' }
    const p = (async () => {
      const out = await run()
      if (out && out.status === 200 && out.body && typeof out.body === 'object' && !out.body.error) {
        let bytes = 0
        try { bytes = JSON.stringify(out.body).length } catch { bytes = Infinity }
        if (bytes <= maxEntryBytes) { drop(key); store.set(key, { at: now(), body: out.body, bytes }); total += bytes; evict() }
      }
      return out
    })()
    flights.set(key, p)
    try { return { ...(await p), source: 'miss' } } finally { flights.delete(key) }
  }
  return { get, clear() { store.clear(); flights.clear(); total = 0 }, size: () => store.size, bytes: () => total }
}
