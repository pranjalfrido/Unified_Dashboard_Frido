#!/usr/bin/env node
// Before/after check for the multi-product ads split (api/_adsSplit.js).
// Runs origin/main's api/bq.js (exported to .parity-old/ by `git archive origin/main api`) and this
// branch's api/bq.js on the SAME BigQuery rows (every query is recorded once and replayed, so both
// versions see identical data), then reports every response path that differs plus the spend
// invariants. Usage (key is read in place, never copied):
//   SA_KEY_PATH=... node --max-old-space-size=16384 scripts/ads-split/parity.mjs 2026-11-01:2026-11-30 [...]
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { loadKeyIntoEnv, importBQClient, importInstrumentedHandler, recordReplay, callHandler, quiet } from '../staged-loading/_harness.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ranges = process.argv.slice(2).map(a => a.split(':'))
loadKeyIntoEnv()
const { getBQ } = await importBQClient()
globalThis.__NO_CACHE = true
const rr = recordReplay(getBQ())
const oldH = await importInstrumentedHandler(join(ROOT, '.parity-old', 'api', 'bq.js'))
const newH = await importInstrumentedHandler(join(ROOT, 'api', 'bq.js'))
const rt = x => JSON.parse(JSON.stringify(x))

function diffPaths(a, b, path, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffPaths(a[k], b[k], path ? `${path}.${k}` : k, out)
  } else out.push(path)
}
const sum = (rows, f = 'spend') => (rows || []).reduce((s, x) => s + (parseFloat(x[f]) || 0), 0)
const byKey = (rows, kf, f = 'spend') => { const m = {}; (rows || []).forEach(x => { const k = kf(x); m[k] = (m[k] || 0) + (parseFloat(x[f]) || 0) }); return m }
const maxAbsDiff = (a, b) => Math.max(0, ...[...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => Math.abs((a[k] || 0) - (b[k] || 0))))

const report = []
for (const [start, end] of ranges) {
  rr.store.clear()
  const t0 = Date.now()
  const o = await quiet(() => callHandler(oldH, { start, end }))
  const n = await quiet(() => callHandler(newH, { start, end }))
  if (o.status !== 200 || n.status !== 200) throw new Error(`status ${o.status}/${n.status}`)
  const O = rt(o.body), N = rt(n.body)
  const paths = []; diffPaths(O, N, '', paths)
  const top = {}; paths.forEach(p => { const k = p.split('.').slice(0, 3).join('.'); top[k] = (top[k] || 0) + 1 })
  report.push({ start, end, secs: Math.round((Date.now() - t0) / 1000), differingPaths: top, O, N })
  writeFileSync(join(ROOT, '.parity-old', `resp_${start}_${end}.json`), JSON.stringify({ O, N }))
  console.log(`\n=== ${start} -> ${end} (${Math.round((Date.now() - t0) / 1000)}s): ${paths.length} differing leaf paths`)
  Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([k, v]) => console.log(`  ${v.toString().padStart(6)}  ${k}`))
}
