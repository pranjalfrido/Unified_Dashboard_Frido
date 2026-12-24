// Show-cached-then-refresh for the big data files (public/*-data*.json).
//
// loadDataFile(url, { accept, onFresh }) gives the page the copy this browser saved last time at once, then asks the
// server (If-None-Match) whether the file changed; an unchanged file costs a 304 with no body. A changed file is
// downloaded, saved, and handed to onFresh() so the page can swap it in quietly. The numbers a page ends up showing are
// always the server's current ones; the saved copy only fills the gap until the answer arrives.
//
// Rules (see docs/SPEED_REPORT.md):
//  - Per user: key = version | user id | file name. Other users' copies are deleted on sight.
//  - Only a 200 response is ever stored, so a file the user may not read is never saved.
//  - Cleared completely on sign-out, on a 401 or 403 for any file ("Access revoked", permission removed).
//  - Capped at MAX_BYTES; the least recently used files go first.
//  - accept(data) decides if a saved copy may be shown right now (right date window, not too old). A copy that fails it
//    is not shown: the page waits for the server, exactly as it did before this cache existed.
//  - No IndexedDB (private window, blocked storage) or any storage error: plain network load, as before.
import { authFetch } from './authFetch.js'
import { splitLegacyIntl } from './intlSplit.js' // B1: old cache files still carry International inside chMap.Shopify
import { logError } from './errorLogger.js'
import { overlayStatus, STATUS_FILE } from './dataStatus.js' // freshness stamps of every data file live in ONE small file

// Bump when the shape of a data file changes in a way old code cannot read, to drop every saved copy.
export const DATA_CACHE_VERSION = 'v2' // v2: inv-data-*.json gained per-SKU d2cUnits365 + d2cUnits365AsOf (21 Dec 2026)
export const MAX_BYTES = 300 * 1024 * 1024

const DB_NAME = 'frido-data-cache'
const FILES = 'files' // key -> { key, uid, url, etag, lastModified, text, size, at }

// ── storage back end (IndexedDB; replaced in tests) ─────────────────────────────────────────────────────────────────
function idbStore() {
  let dbp = null
  const open = () => dbp ||= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'))
    const rq = indexedDB.open(DB_NAME, 1)
    rq.onupgradeneeded = () => { rq.result.createObjectStore(FILES, { keyPath: 'key' }) }
    rq.onsuccess = () => resolve(rq.result)
    rq.onerror = () => reject(rq.error)
    rq.onblocked = () => reject(new Error('blocked'))
  })
  const tx = async (mode, fn) => {
    const db = await open()
    return new Promise((resolve, reject) => {
      const t = db.transaction(FILES, mode)
      const st = t.objectStore(FILES)
      let out
      Promise.resolve(fn(st)).then(v => { out = v }, reject)
      t.oncomplete = () => resolve(out)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  return {
    get: key => tx('readonly', st => req(st.get(key))),
    put: rec => tx('readwrite', st => req(st.put(rec))),
    del: key => tx('readwrite', st => req(st.delete(key))),
    clear: () => tx('readwrite', st => req(st.clear())),
    // Size listing without loading the big text of every file: a cursor still materialises records, so each record
    // keeps its metadata in a small sibling key (key + '#meta').
    keys: () => tx('readonly', st => req(st.getAllKeys())),
  }
}

let store = null
const backend = () => store ||= idbStore()
export function _useStore(s) { store = s } // tests

const META = '#meta'
const keyOf = (uid, url) => `${DATA_CACHE_VERSION}|${uid}|${url}`


// Drop every saved file, for every user.
export async function clearDataCache() {
  try { await backend().clear() } catch { /* nothing saved, or storage blocked */ }
}

async function dropKey(key) { try { await backend().del(key); await backend().del(key + META) } catch { /* ignore */ } }

// Keep the total under MAX_BYTES by deleting the least recently used files. The file `keep` is never deleted.
export async function trimDataCache(keep, max = MAX_BYTES) {
  try {
    const keys = (await backend().keys()).filter(k => k.endsWith(META))
    const metas = (await Promise.all(keys.map(k => backend().get(k)))).filter(Boolean)
    let total = metas.reduce((n, m) => n + (m.size || 0), 0)
    for (const m of metas.sort((a, b) => (a.at || 0) - (b.at || 0))) {
      if (total <= max) break
      if (m.key0 === keep) continue
      await dropKey(m.key0)
      total -= m.size || 0
    }
  } catch { /* ignore */ }
}

// Other users' copies (a shared browser) are removed as soon as a different user loads anything.
let purgedFor = null
async function purgeOthers(uid) {
  if (purgedFor === uid) return
  purgedFor = uid
  try {
    for (const k of await backend().keys()) {
      const base = k.endsWith(META) ? k.slice(0, -META.length) : k
      if (base.split('|')[1] !== uid || base.split('|')[0] !== DATA_CACHE_VERSION) await backend().del(k)
    }
  } catch { /* ignore */ }
}

async function currentUid() {
  try {
    const { supabase } = await import('./supabase.js')
    const { data } = await supabase.auth.getSession()
    return data?.session?.user?.id || null
  } catch { return null }
}

let reloadGuard = false
function accessDenied() {
  purgedFor = null
  clearDataCache()
  // A saved copy may already be on screen when the server says no: reload once so the page shows what the server allows.
  try {
    if (typeof window === 'undefined' || reloadGuard || window.sessionStorage.getItem('dataCacheDeniedReload')) return
    window.sessionStorage.setItem('dataCacheDeniedReload', '1')
    reloadGuard = true
    window.location.reload()
  } catch { /* ignore */ }
}

const inflight = new Map()

// public/data-status.json: the as-of time of every hourly data file, written on every run (the job commits a big data file only when
// its content changed, so a file's own asOf can be hours old although the data is current). Overlaid on each loaded file here, before
// any page or accept() reads asOf. Missing / unreadable status (old deploy, offline) = the file's own stamps, as before.
let statusP = null, statusAt = 0
export function _resetStatus() { statusP = null; statusAt = 0 } // tests
function loadStatus(fetcher) {
  if (statusP && Date.now() - statusAt < 60_000) return statusP
  statusAt = Date.now()
  statusP = Promise.resolve().then(() => fetcher(`/${STATUS_FILE}`, { cache: 'no-cache' }))
    .then(r => (r && r.ok ? r.json() : null)).then(j => (j && typeof j.files === 'object' ? j : null)).catch(() => null)
  return statusP
}
const withStatus = (status, url, data) => (status ? overlayStatus(status, url, data) : data)

async function conditionalFetch(url, saved, fetcher) {
  const headers = {}
  if (saved?.etag) headers['If-None-Match'] = saved.etag
  else if (saved?.lastModified) headers['If-Modified-Since'] = saved.lastModified
  return fetcher(url, { headers })
}

// Runs fn when the browser is idle (after the first paint and the parse that follows), at the latest after 4 s.
let idleHook = null
export function _setIdle(fn) { idleHook = fn } // tests
const whenIdle = () => new Promise(resolve => {
  if (idleHook) return idleHook(resolve)
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 4000 })
  else setTimeout(resolve, 1500)
})

async function save(key, uid, url, res, text) {
  const etag = res.headers.get('etag') || null
  const lastModified = res.headers.get('last-modified') || null
  if (!etag && !lastModified) return // nothing to validate against later: a saved copy could never be proved current
  await whenIdle() // after the page has what it needs: saving must never slow the first paint
  const at = Date.now()
  try {
    await backend().put({ key, uid, url, etag, lastModified, text, size: text.length, at })
    await backend().put({ key: key + META, key0: key, size: text.length, at })
    await trimDataCache(key)
  } catch { await dropKey(key) /* quota or blocked: carry on without a saved copy */ }
}

// Returns the parsed file, or null when the server refuses / has no such file (like `r.ok ? r.json() : null` did).
// accept(data): true when a saved copy may be shown immediately. onFresh(data): called later, only if the server's
// file differs from the saved copy that was shown. fetcher is authFetch; tests pass their own.
export async function loadDataFile(url, { accept = () => true, onFresh, fetcher = authFetch, uid: uidIn } = {}) {
  const uid = uidIn ?? await currentUid()
  if (!uid) return plain(url, fetcher)
  const key = keyOf(uid, url)
  const flightKey = key + (onFresh ? '#f' : '')
  if (inflight.has(flightKey) && !onFresh) return inflight.get(flightKey)
  const p = run(url, key, uid, accept, onFresh, fetcher)
  inflight.set(flightKey, p)
  p.finally(() => { if (inflight.get(flightKey) === p) inflight.delete(flightKey) })
  return p
}

async function plain(url, fetcher) {
  const [res, status] = await Promise.all([fetcher(url), loadStatus(fetcher)])
  if (res.status === 401 || res.status === 403) { accessDenied(); return null }
  return res.ok ? withStatus(status, url, splitLegacyIntl(await res.json())) : null
}

async function run(url, key, uid, accept, onFresh, fetcher) {
  const statusP0 = loadStatus(fetcher)   // asked at once, in parallel with the saved copy and the file
  await purgeOthers(uid)
  let saved = null
  try { saved = await backend().get(key) } catch { saved = null }
  let parsed = null
  if (saved?.text) { try { parsed = splitLegacyIntl(JSON.parse(saved.text)) } catch { saved = null; dropKey(key) } }
  if (saved && !parsed) saved = null
  if (parsed) parsed = withStatus(await statusP0, url, parsed)

  const network = async () => {
    const res = await conditionalFetch(url, saved, fetcher)
    if (res.status === 304 && saved) { backend().put({ key: key + META, key0: key, size: saved.size, at: Date.now() }).catch(() => {}); return { same: true } }
    if (res.status === 401 || res.status === 403) { accessDenied(); return { denied: true } }
    if (!res.ok) return { failed: true }
    const text = await res.text()
    if (saved && text === saved.text) { return { same: true } }
    let data
    try { data = splitLegacyIntl(JSON.parse(text)) } catch (e) { logError('dataCache.network JSON.parse', e, { url }); return { failed: true } }
    save(key, uid, url, res, text)
    return { data: withStatus(await loadStatus(fetcher), url, data) }
  }

  if (saved && accept(parsed)) {
    // Show the saved copy now; the check runs in the background.
    network().then(r => { if (r.data && onFresh) onFresh(r.data) }).catch(() => {})
    return parsed
  }
  // Nothing saved, or the saved copy may not be shown (old date window / too old): wait for the server as before.
  const r = await network()
  if (r.same) return parsed
  return r.data || null
}

// Background preload: bring the saved copy of a file up to date without reading it into the page (no JSON.parse), so the
// first time its tab opens the file is already saved. Same rules as loadDataFile (per user, only a 200 is saved, 401/403
// clear everything). Returns the number of characters downloaded (0 when the saved copy was already current).
export async function prefetchDataFile(url, { fetcher = authFetch, uid: uidIn } = {}) {
  const uid = uidIn ?? await currentUid()
  if (!uid) return 0
  const key = keyOf(uid, url)
  await purgeOthers(uid)
  let saved = null
  try { saved = await backend().get(key) } catch { /* no saved copy */ }
  try {
    const res = await conditionalFetch(url, saved, (u, o) => fetcher(u, { ...o, priority: 'low' }))
    if (res.status === 304) return 0
    if (res.status === 401 || res.status === 403) { accessDenied(); return 0 }
    if (!res.ok) return 0
    const text = await res.text()
    if (saved && text === saved.text) return 0
    await save(key, uid, url, res, text)
    return text.length
  } catch { return 0 }
}
