// Run: node scripts/perf/measure-data-load.mjs   (needs playwright + Edge; reads public/*.json, changes nothing)
// Time from "page asks for its data files" to "parsed objects in hand", before (plain fetch + json, browser HTTP cache
// revalidating) and after (src/dataCache.js: IndexedDB copy + background 304 check), first visit and repeat visit.
// Local server mimics Vercel: brotli, ETag, 304, Cache-Control private, max-age=0, must-revalidate. Desktop and phone
// profiles use CDP network + CPU throttling. This measures the data stage; chart rendering sits on top, equal in both.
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
writeFileSync(join(TMP, 'authFetch.js'), 'export const authFetch = (u, o) => fetch(u, o)\n')
writeFileSync(join(TMP, 'entry.js'), `import { loadDataFile } from '${join(ROOT, 'src/dataCache.js').split(String.fromCharCode(92)).join('/')}'
window.before = async urls => { const t0 = performance.now(); const out = {}
  await Promise.all(urls.map(async u => { const r = await fetch(u); const j = await r.json(); out[u] = performance.now() - t0; return j })); return out }
window.after = async urls => { const t0 = performance.now(); const out = {}
  const one = async u => { const j = await loadDataFile(u, { uid: 'perf-user' }); out[u] = performance.now() - t0; return j }
  await one(urls[0]) // lead file first and shown; the other tiles are read once it is on screen (idle)
  await new Promise(r => requestIdleCallback(r, { timeout: 3000 }))
  await Promise.all(urls.slice(1).map(one)); return out }
window.settle = ms => new Promise(r => setTimeout(r, ms))
window.clearAll = () => new Promise(r => { const q = indexedDB.deleteDatabase('frido-data-cache'); q.onsuccess = q.onerror = q.onblocked = () => r() })
`)
await build({ entryPoints: [join(TMP, 'entry.js')], outfile: join(TMP, 'bundle.js'), bundle: true, format: 'iife', logLevel: 'error',
  plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /authFetch\.js$/ }, () => ({ path: join(TMP, 'authFetch.js') })) } }] })
const bundle = readFileSync(join(TMP, 'bundle.js'))

const files = {}
const FILES = ['sales-data', 'pnl-data', 'sales-alloc-data', 'inv-data-7d', 'logistics-data']
for (const f of FILES) { const raw = readFileSync(join(ROOT, 'public', f + '.json')); files['/' + f + '.json'] = { br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), etag: '"' + createHash('md5').update(raw).digest('hex') + '"', raw: raw.length } }
const srv = http.createServer((q, s) => {
  if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><title>m</title><script src="/bundle.js"></script>') }
  if (q.url === '/bundle.js') { s.writeHead(200, { 'content-type': 'text/javascript' }); return s.end(bundle) }
  const f = files[q.url]; if (!f) { s.writeHead(404); return s.end() }
  const h = { etag: f.etag, 'cache-control': 'private, max-age=0, must-revalidate', 'content-type': 'application/json' }
  if (q.headers['if-none-match'] === f.etag) { s.writeHead(304, h); return s.end() }
  s.writeHead(200, { ...h, 'content-encoding': 'br', 'content-length': f.br.length }); s.end(f.br)
}).listen(0)
const port = srv.address().port

const PAGES = { Overview: ['/sales-data.json', '/sales-alloc-data.json', '/inv-data-7d.json', '/logistics-data.json'], Sales: ['/sales-data.json'], 'P&L': ['/pnl-data.json'], Inventory: ['/inv-data-7d.json'] }
const PROFILES = {
  desktop: { cpu: 1, net: { offline: false, latency: 20, downloadThroughput: 100e6 / 8, uploadThroughput: 20e6 / 8 } },
  phone: { cpu: 4, net: { offline: false, latency: 100, downloadThroughput: 12e6 / 8, uploadThroughput: 4e6 / 8 } },
}
const browser = await chromium.launch({ channel: 'msedge' })
const rows = []
for (const [pname, prof] of Object.entries(PROFILES)) for (const [page, urls] of Object.entries(PAGES)) for (const mode of ['before', 'after']) {
  const ctx = await browser.newContext(); const pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg)
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', prof.net); await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu })
  const visit = async () => { await pg.goto(`http://localhost:${port}/`); return pg.evaluate(([m, u]) => window[m](u), [mode, urls]) }
  const first = await visit(); await pg.evaluate(() => window.settle(5000)) // let the first visit finish saving
  const repeat = await visit(); await pg.evaluate(() => window.settle(5000))
  const first_ms = Math.max(...Object.values(first)), repeat_ms = Math.max(...Object.values(repeat))
  const lead = urls[0]
  rows.push({ profile: pname, page, mode, first_lead: first[lead], first_all: first_ms, repeat_lead: repeat[lead], repeat_all: repeat_ms })
  await ctx.close()
}
await browser.close(); srv.close()
console.log('profile page mode  first(lead file/all files ms)  repeat(lead/all ms)')
for (const r of rows) console.log(`${r.profile.padEnd(7)} ${r.page.padEnd(9)} ${r.mode.padEnd(6)} first ${r.first_lead.toFixed(0).padStart(6)}/${r.first_all.toFixed(0).padStart(6)}   repeat ${r.repeat_lead.toFixed(0).padStart(6)}/${r.repeat_all.toFixed(0).padStart(6)}`)
writeFileSync(join(TMP, 'results.json'), JSON.stringify(rows, null, 1))
