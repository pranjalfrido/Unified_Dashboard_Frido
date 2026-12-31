// Stale-chunk safety. After a deploy an open tab / installed app can still hold the OLD index that points at chunk files that no longer exist
// (or a service worker hands back nothing): React.lazy then fails with "Cannot read properties of undefined (reading 'default')" or "Failed to fetch dynamically imported module".
// Fix: on such a failure reload the page ONCE (a flag in sessionStorage stops a reload loop); if it still fails the normal error shows.
import { lazy } from 'react'

const FLAG = 'chunk-reload-at'
const WINDOW_MS = 60 * 1000
const isChunkError = e => /dynamically imported module|Importing a module script failed|Loading chunk|Loading CSS chunk|reading 'default'|undefined is not an object \(evaluating '.*default'\)|error loading dynamically imported/i.test(String(e?.message || e || ''))

// true when a reload was started (caller should stop); false when one already happened in the last minute
export function reloadOnceForChunk(storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null, reload = () => window.location.reload(), now = Date.now()) {
  try {
    const last = Number(storage?.getItem(FLAG) || 0)
    if (last && now - last < WINDOW_MS) return false
    storage?.setItem(FLAG, String(now))
  } catch { /* private mode: reload anyway once, the page itself will not loop because the error is thrown on the second try */ }
  reload()
  return true
}

// React.lazy with the reload-once rule. A module that resolves to nothing (stale cache) counts as a chunk failure too.
export function lazyRetry(factory) {
  return lazy(() => factory().then(m => {
    if (!m || typeof m !== 'object' || !('default' in m) || m.default == null) throw new Error("Cannot read properties of undefined (reading 'default')")
    return m
  }).catch(err => {
    if (isChunkError(err) && reloadOnceForChunk()) return new Promise(() => {})   // page is reloading: keep the fallback spinner up
    throw err
  }))
}

// Vite fires this when a preloaded chunk 404s: reload once instead of leaving a broken page.
export function installChunkReload() {
  if (typeof window === 'undefined') return
  window.addEventListener('vite:preloadError', e => { if (reloadOnceForChunk()) e.preventDefault() })
}
export { isChunkError }
