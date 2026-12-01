// Per-instance answer cache for the slow read-only routes, keyed on route + request body (POST) or query (GET), kept
// `ttlMs` (30-60 min; the source tables refresh about hourly). It sits INSIDE the handler, so middleware.js has already
// checked the caller's login and page permission before any cached answer is returned, and these routes build the same
// answer for everyone who may call them (no per-user filtering), so one entry serves all permitted users. Identical
// requests arriving together share one query (single flight). Only 200 answers without an error are kept. A request
// with `refresh: true` always runs. An answer is lost when the instance restarts: the hourly precompute files
// (public/*-data.json) cover the default views, so no shared cache (Redis/KV) is needed for those.
const stable = v => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))

export function respCached(name, ttlMs, handler, { max = 16 } = {}) {
  const store = new Map() // key -> { at, body }
  const flights = new Map() // key -> Promise<body | null>
  const wrapper = async function (req, res) {
    if ((req.method !== 'POST' && req.method !== 'GET') || req.body?.refresh) return handler(req, res)
    const key = stable(req.method === 'GET' ? req.query || {} : req.body || {})
    const hit = store.get(key)
    if (hit && Date.now() - hit.at < ttlMs) { res.setHeader('X-Cache', 'HIT'); return res.status(200).json(hit.body) }
    const inflight = flights.get(key)
    if (inflight) {
      const body = await inflight
      if (body) { res.setHeader('X-Cache', 'HIT'); return res.status(200).json(body) }
      return handler(req, res)
    }
    let settle
    flights.set(key, new Promise(r => { settle = r }))
    const origStatus = res.status.bind(res), origJson = res.json.bind(res)
    let code = 200
    res.status = c => { code = c; return origStatus(c) }
    res.json = b => {
      if (code === 200 && b && typeof b === 'object' && !b.error) {
        store.set(key, { at: Date.now(), body: b })
        while (store.size > max) store.delete(store.keys().next().value)
        settle(b)
      } else settle(null)
      return origJson(b)
    }
    try { await handler(req, res) } finally { settle(null); flights.delete(key) }
  }
  wrapper.cacheName = name
  wrapper._clear = () => { store.clear(); flights.clear() }
  return wrapper
}
