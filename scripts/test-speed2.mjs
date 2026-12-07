// Run: node scripts/test-speed2.mjs -- server answer cache, pre-built views, preload plan, prefetch.
import { respCached } from '../api/_respCache.js'
import { viewKey, loadView, VIEW_MAX_AGE_MS } from '../src/apiViews.js'
import { plannedPreload, startPreload, _resetPreload, PRELOAD_BUDGET, PRELOAD_FILES } from '../src/preload.js'
import { prefetchDataFile, _useStore, _setIdle, DATA_CACHE_VERSION } from '../src/dataCache.js'
let fail = 0
const T = (n, ok) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', n) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const mkRes = () => { const r = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }; return r }

// ── answer cache ──
let runs = 0, fail500 = false
const base = async (req, res) => { runs++; await sleep(20); if (fail500) return res.status(500).json({ error: 'boom' }); return res.status(200).json({ n: runs, echo: req.body || req.query }) }
const h = respCached('t', 60_000, base, { max: 2 })
let r = mkRes(); await h({ method: 'POST', body: { a: 1, b: 2 } }, r)
T('first call runs the handler', runs === 1 && r.body.n === 1 && !r.headers['X-Cache'])
r = mkRes(); await h({ method: 'POST', body: { b: 2, a: 1 } }, r)
T('same body (any key order): answer from the cache', runs === 1 && r.body.n === 1 && r.headers['X-Cache'] === 'HIT')
r = mkRes(); await h({ method: 'POST', body: { a: 1, b: 3 } }, r)
T('different body: runs again', runs === 2)
r = mkRes(); await h({ method: 'POST', body: { a: 1, b: 2, refresh: true } }, r)
T('refresh: true always runs', runs === 3)
await Promise.all([1, 2, 3].map(() => h({ method: 'POST', body: { z: 1 } }, mkRes())))
T('three identical requests at once: one query', runs === 4)
fail500 = true; r = mkRes(); await h({ method: 'POST', body: { e: 1 } }, r); fail500 = false
r = mkRes(); await h({ method: 'POST', body: { e: 1 } }, r)
T('an error answer is not cached', runs === 6 && r.code === 200)
await h({ method: 'POST', body: { x: 1 } }, mkRes()); await h({ method: 'POST', body: { y: 1 } }, mkRes()); await h({ method: 'POST', body: { w: 1 } }, mkRes())
const before = runs; await h({ method: 'POST', body: { x: 1 } }, mkRes())
T('oldest entries are evicted beyond max', runs === before + 1)
r = mkRes(); await h({ method: 'GET', query: { detail: '1' } }, r); r = mkRes(); await h({ method: 'GET', query: { detail: '1' } }, r)
T('GET is keyed on the query', r.headers['X-Cache'] === 'HIT')
const clock = Date.now; let now = clock(); Date.now = () => now
const h2 = respCached('t2', 1000, base); runs = 0
await h2({ method: 'POST', body: {} }, mkRes()); now += 1500; await h2({ method: 'POST', body: {} }, mkRes())
Date.now = clock
T('an entry older than its TTL is re-run', runs === 2)

// ── views ──
T('viewKey ignores key order and undefined', viewKey({ b: 1, a: undefined, s: '' }) === viewKey({ s: '', b: 1 }))
const files = { '/customer-data.json': { asOf: new Date().toISOString(), views: { [viewKey({ start: 'a', end: 'b' })]: { ok: 1 } } } }
const fetcher = async (url) => ({ ok: !!files[url], status: files[url] ? 200 : 404, headers: new Headers({ etag: '"1"' }), text: async () => JSON.stringify(files[url]), json: async () => files[url] })
const mem = new Map(); _useStore({ get: async k => mem.get(k), put: async r => { mem.set(r.key, r) }, del: async k => { mem.delete(k) }, clear: async () => mem.clear(), keys: async () => [...mem.keys()] }); _setIdle(r => r())
globalThis.window = { sessionStorage: { getItem: () => null, setItem() {} }, location: { reload() {} } }
const lv = (route, body) => import('../src/dataCache.js').then(m => m.loadDataFile).then(async load => { const j = await load(`/${route}`, { uid: 'u', fetcher, accept: () => false }); return j })
T('a request the file holds is answered from it', (await loadViewWith('customer', { start: 'a', end: 'b' }))?.ok === 1)
T('another range is not (null: the page calls the route)', (await loadViewWith('customer', { start: 'a', end: 'c' })) === null)
files['/customer-data.json'].asOf = new Date(Date.now() - VIEW_MAX_AGE_MS - 1000).toISOString()
T('a file older than 3 h is not used', (await loadViewWith('customer', { start: 'a', end: 'b' })) === null)
T('missing file: null', (await loadViewWith('return-analysis', {})) === null)
async function loadViewWith(route, body) { return loadView(route, body, async (u, o) => fetcher(u, o)).then(v => v) }

// ── preload plan: same permission rule as the server ──
const plan = t => plannedPreload(t)
T('admin: every lead file within the budget', plan(null).length === PRELOAD_FILES.length && !plan(null).includes('/sales-alloc-data.json'))
T('no permissions: nothing', plan([]).length === 0)
T('logistics only: only the logistics file', JSON.stringify(plan(['logistics'])) === JSON.stringify(['/logistics-data.json']))
T('inventory: oos + inventory snapshot, no ads/customer', JSON.stringify(plan(['inventory'])) === JSON.stringify(['/oos-data.json', '/inv-data-7d.json']))
T('ads:all reads ads-data but nothing of customer', plan(['ads:all']).includes('/ads-data.json') && !plan(['ads:all']).includes('/customer-data.json'))
T('total stays under the budget', PRELOAD_FILES.reduce((n, [, s]) => n + s, 0) <= PRELOAD_BUDGET)
_resetPreload(); let ran = []; startPreload(null, { navigator: { connection: { saveData: true } }, idle: cb => cb(), prefetch: async f => { ran.push(f); return 0 } }); await sleep(30)
T('data-saver: preload does not start', ran.length === 0)
_resetPreload(); startPreload(['logistics'], { navigator: { connection: { effectiveType: '4g' } }, idle: cb => cb(), prefetch: async f => { ran.push(f); return 0 } }); await sleep(400)
T('normal connection: preloads the permitted file', ran.join() === '/logistics-data.json')

// ── prefetch saves without reading, only a 200, and not a 403 ──
mem.clear(); files['/p.json'] = { v: 1 }
const n = await prefetchDataFile('/p.json', { uid: 'u', fetcher }); await sleep(10)
T('prefetch saved the file', n > 0 && mem.has(`${DATA_CACHE_VERSION}|u|/p.json`))
const f2 = async () => ({ ok: false, status: 403, headers: new Headers(), text: async () => '' })
mem.clear(); const n2 = await prefetchDataFile('/q.json', { uid: 'u', fetcher: f2 })
T('403: nothing saved', n2 === 0 && mem.size === 0)
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0)
