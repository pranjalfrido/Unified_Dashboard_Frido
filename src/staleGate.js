// One rule for every page that fetches by date range / comparison / server-side filter:
//
//   a payload carries the REQUEST KEY it was fetched for; the page renders it only while that key equals the key of what is
//   asked for NOW. The moment the range, comparison, filter or toggle changes the keys differ and the page shows its
//   skeleton (never old numbers under the new range) until the matching payload lands. A payload fetched earlier in this
//   session for the same key is shown at once (sessionCache).
//
//   requestKey(...parts)            stable string for "what is asked for" (range, comparison, server-side filters)
//   gate(value, loadedKey, reqKey)  the value when its key matches, else null
//   isStale(loadedKey, reqKey)      true when the payload on hand answers a different question
//   createSessionCache(max)         small LRU: get(key) / set(key, value) / has(key)
export const requestKey = (...parts) => JSON.stringify(parts)

export const isStale = (loadedKey, reqKey) => loadedKey == null || loadedKey !== reqKey

export const gate = (value, loadedKey, reqKey) => (value != null && !isStale(loadedKey, reqKey) ? value : null)

export function createSessionCache(max = 24) {
  const m = new Map()
  return {
    has: k => m.has(k),
    get(k) {
      if (!m.has(k)) return undefined
      const v = m.get(k); m.delete(k); m.set(k, v); return v
    },
    set(k, v) {
      if (m.has(k)) m.delete(k)
      m.set(k, v)
      while (m.size > max) m.delete(m.keys().next().value)
    },
    clear: () => m.clear(),
    get size() { return m.size },
  }
}
