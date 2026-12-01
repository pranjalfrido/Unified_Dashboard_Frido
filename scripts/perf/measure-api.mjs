// Run: node scripts/perf/measure-api.mjs [route,route...]   READ-ONLY: calls the API handlers in-process, with the same default
// request each page sends, against the real BigQuery / Supabase (credentials from the environment or the main folder's
// sa_key.json / .env, never printed). Prints wall time for call 1 (cold: runs the query) and call 2 (same request: server
// cache), response size raw and brotli. The timing comes from this machine, so network to BigQuery/Supabase differs from a
// Vercel function in bom1; the query time itself is the same.
import { readFileSync, existsSync } from 'fs'
import { brotliCompressSync } from 'zlib'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MAIN = 'C:/Users/SurajSingh/OneDrive - Arcatron Mobility Pvt Ltd/Desktop/mis02/Unified_Dashboard_Frido'
if (!process.env.GCP_SA_KEY && existsSync(join(MAIN, 'sa_key.json'))) process.env.GCP_SA_KEY = readFileSync(join(MAIN, 'sa_key.json'), 'utf8')
if (!process.env.SUPABASE_URL) for (const l of readFileSync(join(MAIN, '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const mt = readFileSync(join(ROOT, 'public/pnl-data.json'), 'utf8').slice(0, 200000).match(/"mtdStart":"([^"]+)"[^]*?"mtdEnd":"([^"]+)"/)
const start = mt?.[1] || '2026-11-01', end = mt?.[2] || '2026-11-27'

const REQ = {
  'logistics': { start, end },
  'logistics-cost': { scope: 'all' },
  'courier-allocation': { lookbackDays: 90 },
  'inventory-oos': {},
  'sales-allocation': { start, end },
  'inward': { start, end },
  'customer': { start, end },
  'customer-support': { grain: 'day', start, end },
  'returns': { start, end },
  'return-analysis': { start, end },
  'bq(pnl_detail)': { start, end, phase: 'pnl_detail' },
  'bq(ads_detail)': { start, end, phase: 'ads_detail' },
  'packaging-products': null,
}
const only = (process.argv[2] || '').split(',').filter(Boolean)
const call = async (name, body) => {
  const file = name.startsWith('bq') ? 'bq' : name
  const mod = await import(pathToFileURL(join(ROOT, 'api', file + '.js')).href)
  const t0 = performance.now()
  return new Promise(resolve => {
    let status = 200, payload = null, done = false
    const fin = () => { if (done) return; done = true; const s = payload == null ? '' : typeof payload === 'string' ? payload : JSON.stringify(payload); resolve({ ms: performance.now() - t0, status, raw: s.length, br: s.length ? brotliCompressSync(Buffer.from(s)).length : 0 }) }
    const res = { setHeader() { return this }, getHeader() {}, status(c) { status = c; return this }, json(p) { payload = p; fin(); return this }, send(p) { payload = p; fin(); return this }, end(p) { if (p) payload = p; fin(); return this }, writeHead(c) { status = c; return this }, write(p) { payload = (payload || '') + p }, on() {}, headersSent: false }
    const req = { method: name === 'packaging-products' ? 'GET' : 'POST', body: body || {}, query: name === 'packaging-products' ? { detail: '1' } : {}, headers: { authorization: '', 'content-type': 'application/json' }, url: '/api/' + file }
    Promise.resolve(mod.default(req, res)).then(() => setTimeout(fin, 50)).catch(e => { payload = { error: String(e.message).slice(0, 120) }; status = 500; fin() })
  })
}
for (const [name, body] of Object.entries(REQ)) {
  if (only.length ? !only.some(o => name.startsWith(o)) : name === 'logistics-cost') continue // logistics-cost scans the live ledger on Supabase: only on request, off hours
  try {
    const a = await call(name, body), b = await call(name, body)
    console.log(`${name.padEnd(20)} call1 ${a.ms.toFixed(0).padStart(6)} ms  st ${a.status}  ${(a.raw / 1e6).toFixed(2)} MB raw / ${(a.br / 1e6).toFixed(2)} MB br   call2 ${b.ms.toFixed(0).padStart(6)} ms`)
  } catch (e) { console.log(name.padEnd(20), 'ERR', String(e.message).slice(0, 100)) }
}
process.exit(0)
