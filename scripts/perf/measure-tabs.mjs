// Run: node scripts/perf/measure-tabs.mjs   (needs playwright + Edge; reads public/*.json, changes nothing)
// Time to first data per tab, first visit and repeat visit, desktop and phone, before (old loaders + old server behaviour)
// and after (saved copies, pre-built views, server answer cache). Static files are served like Vercel (brotli, ETag, 304).
// API routes are simulated with the query times measured in-process by scripts/perf/measure-api.mjs (QUERY below: cold = first
// request to a fresh instance, warm = same request again) and the real response size; the network and the browser parse
// are real (CDP throttling). Pages that read through the new code use src/dataCache.js and src/apiViews.js as built.
import http from 'http'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { brotliCompressSync, constants } from 'zlib'
import { createHash } from 'crypto'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = join(ROOT, '.perf-tmp'); mkdirSync(TMP, { recursive: true })
const posix = p => p.split(String.fromCharCode(92)).join('/')
writeFileSync(join(TMP, 'authFetch.js'), 'export const authFetch = (u, o) => fetch(u, o)\n')
writeFileSync(join(TMP, 'supabase.js'), "export const supabase = { auth: { getSession: async () => ({ data: { session: { user: { id: 'perf-user' } } } }) } }\n")
writeFileSync(join(TMP, 'entry2.js'), `import { loadDataFile } from '${posix(join(ROOT, 'src/dataCache.js'))}'
import { loadView } from '${posix(join(ROOT, 'src/apiViews.js'))}'
const now = () => performance.now()
const plain = async (u, o) => { const r = await fetch(u, o); return r.json() }
const post = (u, body) => plain(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
// step: { kind: 'file'|'api'|'view', url, route, body }
window.run = async (mode, steps) => { const t0 = now(); const out = []
  await Promise.all(steps.map(async (s, i) => {
    if (s.kind === 'file') { if (mode === 'after' && !s.same) await loadDataFile(s.url, {}); else await plain(s.url) }
    else if (s.kind === 'api') await post('/api/' + s.route, s.body || {})
    else if (s.kind === 'view') { const v = mode === 'after' ? await loadView(s.route, s.body) : null; if (!v) await post('/api/' + s.route, s.body || {}) }
    out[i] = now() - t0 })); return out }
window.settle = ms => new Promise(r => setTimeout(r, ms))
`)
const stub = { name: 'stub', setup(b) {
  b.onResolve({ filter: /authFetch\.js$/ }, () => ({ path: join(TMP, 'authFetch.js') }))
  b.onResolve({ filter: /supabase\.js$/ }, () => ({ path: join(TMP, 'supabase.js') })) } }
await build({ entryPoints: [join(TMP, 'entry2.js')], outfile: join(TMP, 'bundle2.js'), bundle: true, format: 'iife', logLevel: 'error', plugins: [stub] })
const bundle = readFileSync(join(TMP, 'bundle2.js'))

// Query times (ms) measured on 2026-12-01 with measure-api.mjs: [cold, warm] before this branch and after it.
const QUERY = {
  'inventory-oos':      { before: [7506, 0],    after: [7506, 0] },
  'customer':           { before: [9041, 1391], after: [9041, 3] },
  'return-analysis':    { before: [3716, 10],   after: [3716, 3] },
  'customer-support':   { before: [702, 4],     after: [702, 4] },
  'bq-ads-detail':      { before: [1724, 9],    after: [1724, 9] },
  'packaging-products': { before: [470, 361],   after: [470, 3] },
}
const pub = f => join(ROOT, 'public', f)
const body = f => (existsSync(pub(f)) ? readFileSync(pub(f)) : null)
const viewBody = f => { const b = body(f); return b ? Buffer.from(JSON.stringify(Object.values(JSON.parse(b).views)[0])) : Buffer.from('{}') }
const SIZE = { 'packaging-products': 780_000, 'customer-support': 660_000, 'bq-ads-detail': 3_750_000 }
const apiPayload = route => route === 'customer' ? viewBody('customer-data.json') : route === 'return-analysis' ? viewBody('return-analysis-data.json') : route === 'inventory-oos' ? viewBody('oos-data.json') : Buffer.from(JSON.stringify({ pad: 'x'.repeat(SIZE[route] || 1000) }))

const FILES = ['logistics-data.json', 'logistics-data-cod.json', 'logistics-data-prepaid.json', 'logistics-cost-data.json', 'sales-alloc-data.json', 'ads-data.json', 'customer-data.json', 'return-analysis-data.json', 'oos-data.json'].filter(f => existsSync(pub(f)))
const files = {}
for (const f of FILES) { const raw = readFileSync(pub(f)); files['/' + f] = { br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), etag: '"' + createHash('md5').update(raw).digest('hex') + '"' } }

let version = 'before', apiCalls = {}
const srv = http.createServer((q, s) => {
  if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><title>m</title><script src="/bundle2.js"></script>') }
  if (q.url === '/bundle2.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(bundle) }
  if (q.url.startsWith('/api/')) {
    const route = q.url.slice(5); const n = (apiCalls[route] = (apiCalls[route] || 0) + 1)
    const [cold, warm] = (QUERY[route] || QUERY['bq-ads-detail'])[version]
    q.resume(); return setTimeout(() => { const p = apiPayload(route); s.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'br' }); s.end(brotliCompressSync(p)) }, n === 1 ? cold : warm)
  }
  const f = files[q.url]; if (!f) { s.writeHead(404); return s.end() }
  const h = { etag: f.etag, 'cache-control': 'private, max-age=0, must-revalidate', 'content-type': 'application/json' }
  if (q.headers['if-none-match'] === f.etag) { s.writeHead(304, h); return s.end() }
  s.writeHead(200, { ...h, 'content-encoding': 'br', 'content-length': f.br.length }); s.end(f.br)
}).listen(0)
const port = srv.address().port

// the real request key of each pre-built view is read from the generated file
function realBody(route) {
  const f = { customer: 'customer-data.json', 'return-analysis': 'return-analysis-data.json', 'inventory-oos': 'oos-data.json' }[route]
  const b = f ? body(f) : null; if (!b) return {}
  return JSON.parse(Object.keys(JSON.parse(b).views)[0])
}
const A = route => ({ kind: 'api', route, body: realBody(route) })
const V = route => ({ kind: 'view', route, body: realBody(route) })
const file = u => ({ kind: 'file', url: '/' + u })
const logi = ['logistics-data.json', 'logistics-data-cod.json', 'logistics-data-prepaid.json'].map(file)
const TABS = [
  { tab: 'Logistics Performance', before: logi, after: logi },
  { tab: 'Logistics Cost (all sub-tabs)', before: [file('logistics-cost-data.json')], after: [{ ...file('logistics-cost-data.json'), same: true }], note: 'unchanged' },
  { tab: 'Inventory: OOS loss', before: [A('inventory-oos')], after: [V('inventory-oos')] },
  { tab: 'Inventory: Sales & Allocation', before: [file('sales-alloc-data.json')], after: [file('sales-alloc-data.json')] },
  { tab: 'Customer Intelligence', before: [A('customer')], after: [V('customer')] },
  { tab: 'Returns / return analysis', before: [A('return-analysis')], after: [V('return-analysis')] },
  { tab: 'Customer Support', before: [A('customer-support')], after: [A('customer-support')], note: 'unchanged' },
  { tab: 'Ads detail (live phase)', before: [A('bq-ads-detail')], after: [A('bq-ads-detail')], note: 'unchanged' },
  { tab: 'Documents: Packaging BOM', before: [A('packaging-products')], after: [A('packaging-products')] },
]
const PROFILES = {
  desktop: { cpu: 1, net: { offline: false, latency: 20, downloadThroughput: 100e6 / 8, uploadThroughput: 20e6 / 8 } },
  phone: { cpu: 4, net: { offline: false, latency: 100, downloadThroughput: 12e6 / 8, uploadThroughput: 4e6 / 8 } },
}
const browser = await chromium.launch({ channel: 'msedge' })
const rows = []
for (const t of TABS) for (const [pname, prof] of Object.entries(PROFILES)) {
  const res = { tab: t.tab, profile: pname, note: t.note || '' }
  for (const mode of ['before', 'after']) {
    version = mode; apiCalls = {}
    const ctx = await browser.newContext(); const pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg)
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', prof.net); await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu })
    const steps = t[mode]
    const visit = async () => { await pg.goto(`http://localhost:${port}/`); return pg.evaluate(([m, st]) => window.run(m, st), [mode, steps]) }
    const first = await visit(); await pg.evaluate(() => window.settle(5000))
    const repeat = await visit(); await pg.evaluate(() => window.settle(1000))
    res[mode] = { first: first[0], repeat: repeat[0] }
    await ctx.close()
  }
  rows.push(res)
  console.log(`${t.tab.padEnd(32)} ${pname.padEnd(8)} first ${res.before.first.toFixed(0).padStart(6)} -> ${res.after.first.toFixed(0).padStart(6)}   repeat ${res.before.repeat.toFixed(0).padStart(6)} -> ${res.after.repeat.toFixed(0).padStart(6)} ${res.note}`)
}
await browser.close(); srv.close()
writeFileSync(join(TMP, 'tabs-results.json'), JSON.stringify(rows, null, 1))
process.exit(0)
