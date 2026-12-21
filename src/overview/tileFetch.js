// Overview Customers and Inventory-snapshot tiles: one small runner for both fetches. The old code swallowed every failure
// (`.catch(() => {})`), so a failed fetch left the tile on its skeleton for ever. The runner passes the error on so the desktop card can show
// "Couldn't load this card" + Try again. Data handling is unchanged: a good answer goes to setData, an empty answer stays "not loaded".

// `fetcher` resolves to the data (or null when there is nothing) and rejects on a failure.
export function runTileFetch(fetcher, { setData, setError }) {
  setError(null)
  return Promise.resolve().then(fetcher).then(
    j => { if (j) setData(j) },
    e => { setError(e instanceof Error ? e : new Error(String(e || 'Request failed'))) },
  )
}

// /api/customer: pre-built view first, then the live route. A non-200 is an error now (it used to become null and be ignored).
export function customerTileFetcher({ loadView, authFetch, API, start, end }) {
  return () => loadView('customer', { start, end }).then(v => v || authFetch(`${API}/api/customer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ start, end }) }).then(r => { if (!r.ok) throw new Error(`customer ${r.status}`); return r.json() }))
}

// Show the error card only when there is nothing to show: a failed re-fetch keeps the numbers already on screen.
export const tileError = (data, error) => (data ? null : error || null)

// inv-data-7d.json: loadDataFile answers null for a failed or non-200 response (it never throws for those), which used to look like "still loading".
export function fileTileFetcher(loadDataFile, url, onFresh) {
  return () => loadDataFile(url, { onFresh }).then(j => { if (!j) throw new Error(`${url} could not be loaded`); return j })
}
