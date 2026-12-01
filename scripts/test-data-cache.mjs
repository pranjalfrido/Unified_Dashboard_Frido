// Run: node scripts/test-data-cache.mjs  -- show-cached-then-refresh rules (src/dataCache.js), in-memory store, fake server.
import { loadDataFile, clearDataCache, trimDataCache, _useStore, _setIdle, DATA_CACHE_VERSION } from '../src/dataCache.js'
let fail = 0
const T = (n, ok) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', n) }
let idleRuns = 0, holdIdle = false, held = []
_setIdle(resolve => { idleRuns++; if (holdIdle) held.push(resolve); else resolve() })
const mem = new Map()
_useStore({ get: async k => mem.get(k), put: async r => { mem.set(r.key, r) }, del: async k => { mem.delete(k) }, clear: async () => mem.clear(), keys: async () => [...mem.keys()] })
globalThis.window = { sessionStorage: { getItem: () => null, setItem() {} }, location: { reload() { reloads++ } } }
let reloads = 0
const sleep = ms => new Promise(r => setTimeout(r, ms))
// fake server: files {url: {body, etag}}; status overrides
const server = { files: {}, status: {}, calls: [] }
const fetcher = async (url, opts = {}) => {
  const inm = opts.headers?.['If-None-Match']
  server.calls.push({ url, inm })
  const st = server.status[url]
  if (st) return { ok: false, status: st, headers: new Headers(), text: async () => '', json: async () => ({}) }
  const f = server.files[url]
  if (!f) return { ok: false, status: 404, headers: new Headers(), text: async () => '', json: async () => ({}) }
  if (inm && inm === f.etag) return { ok: false, status: 304, headers: new Headers({ etag: f.etag }), text: async () => '', json: async () => ({}) }
  const h = new Headers(f.etag ? { etag: f.etag } : {})
  return { ok: true, status: 200, headers: h, text: async () => JSON.stringify(f.body), json: async () => f.body }
}
const U = '/pnl-data.json'
server.files[U] = { body: { mtdStart: 'a', mtdEnd: 'b', v: 1 }, etag: '"1"' }

let r = await loadDataFile(U, { uid: 'u1', fetcher })
T('first visit: from the server', r.v === 1 && server.calls.length === 1 && !server.calls[0].inm)
await sleep(10)
T('saved after the first load', mem.has(`${DATA_CACHE_VERSION}|u1|${U}`))
// saving waits for idle
holdIdle = true; server.files['/z.json'] = { body: { z: 1 }, etag: '"z"' }
await loadDataFile('/z.json', { uid: 'u1', fetcher }); await sleep(10)
T('nothing is written until the page is idle', ![...mem.keys()].some(k => k.includes('/z.json')))
holdIdle = false; held.forEach(f => f()); held = []; await sleep(10)
T('written once idle', [...mem.keys()].some(k => k.includes('/z.json')))
// repeat visit, unchanged
server.calls = []; let fresh = null
r = await loadDataFile(U, { uid: 'u1', fetcher, onFresh: d => { fresh = d } })
await sleep(10)
T('repeat: saved copy returned, conditional request sent, 304 means no onFresh', r.v === 1 && server.calls[0].inm === '"1"' && fresh === null)
// changed
server.files[U] = { body: { mtdStart: 'a', mtdEnd: 'b', v: 2 }, etag: '"2"' }
r = await loadDataFile(U, { uid: 'u1', fetcher, onFresh: d => { fresh = d } })
await sleep(10)
T('changed file: shows saved v1, then onFresh gets v2', r.v === 1 && fresh?.v === 2)
r = await loadDataFile(U, { uid: 'u1', fetcher })
T('next visit starts from v2', r.v === 2)
// accept false: waits for server
server.files[U] = { body: { mtdStart: 'a', mtdEnd: 'c', v: 3 }, etag: '"3"' }
fresh = null
r = await loadDataFile(U, { uid: 'u1', fetcher, accept: d => d.mtdEnd === 'c', onFresh: d => { fresh = d } })
T('saved copy for the wrong window is not shown: waits for the server (v3)', r.v === 3 && fresh === null)
// accept false but server unchanged (304): returns the saved copy (the server's own copy)
r = await loadDataFile(U, { uid: 'u1', fetcher, accept: () => false })
T('rejected copy + 304: same data as the server', r.v === 3)
// per user
server.calls = []
r = await loadDataFile(U, { uid: 'u2', fetcher })
T('another user does not see user 1 copy (no If-None-Match) and user 1 copy is purged', !server.calls[0].inm && ![...mem.keys()].some(k => k.includes('|u1|')))
// no validator: never saved
server.files['/x.json'] = { body: { a: 1 } }
await loadDataFile('/x.json', { uid: 'u2', fetcher }); await sleep(10)
T('response without ETag/Last-Modified is not saved', ![...mem.keys()].some(k => k.includes('/x.json')))
// 403: cleared, null
server.status[U] = 403
r = await loadDataFile(U, { uid: 'u2', fetcher })
await sleep(10)
T('403 in the background: saved copy cleared, page reload requested once', mem.size === 0 && reloads === 1)
mem.clear(); T('403 with nothing saved: null', (await loadDataFile(U, { uid: 'u2', fetcher })) === null)
delete server.status[U]
// 401 background after a saved copy
mem.clear(); await loadDataFile(U, { uid: 'u3', fetcher }); await sleep(10)
server.status[U] = 401; reloads = 0
r = await loadDataFile(U, { uid: 'u3', fetcher }); await sleep(20)
T('background 401 clears the saved copy', mem.size === 0)
delete server.status[U]
// failed (500) never saved, null
server.status['/y.json'] = 500
T('500: null, not saved', (await loadDataFile('/y.json', { uid: 'u3', fetcher })) === null && mem.size === 0)
// cap
mem.clear()
for (let i = 0; i < 4; i++) { const u = `/f${i}.json`; server.files[u] = { body: { pad: 'x'.repeat(1000) }, etag: `"${i}"` }; await loadDataFile(u, { uid: 'u4', fetcher }); await sleep(5) }
await trimDataCache(`${DATA_CACHE_VERSION}|u4|/f3.json`, 2500)
const left = [...mem.keys()].filter(k => !k.endsWith('#meta')).map(k => k.split('|')[2])
T('cap drops the oldest files first, keeps the newest', left.includes('/f3.json') && !left.includes('/f0.json') && left.length <= 2)
await clearDataCache()
T('clear removes everything', mem.size === 0)
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0)
