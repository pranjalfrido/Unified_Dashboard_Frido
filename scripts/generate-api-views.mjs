// Hourly precompute step: runs the three slowest read handlers for their default requests and writes public/customer-data.json,
// return-analysis-data.json and oos-data.json (see src/apiViews.js). Uses the real handlers in-process, so a prebuilt answer
// is exactly what the live route would return. A route that fails keeps its previous file (the page then uses the live route).
// Needs sa_key.json at the repo root (BigQuery), like the other generate-*.mjs scripts.
// Loud on failure (25 Dec 2026): any failed route exits 1 with a GitHub ::error line, and so does a failed import of the app
// module (22 Dec 08:39 UTC a .jsx import reached through src/dataCache.js broke this script for 3 days with green runs: the
// workflow step is non-fatal, and the old exit code was 1 only when all three routes failed). The workflow's last step turns
// the run red when this step failed (.github/workflows/precompute-inventory.yml).
import { writeFileSync } from 'fs'
import { pathToFileURL } from 'url'
import { join } from 'path'

let viewKey
try { ({ viewKey } = await import('../src/apiViews.js')) } catch (e) {
  console.error(`::error title=Pre-built API views: app module failed to load::src/apiViews.js could not be imported in Node: ${String(e?.message || e).split('\n')[0]}`)
  process.exit(1)
}

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1)
const mtd = { start: ymd(new Date(yesterday.getFullYear(), yesterday.getMonth(), 1)), end: ymd(yesterday) }
const lmEnd = new Date(yesterday.getFullYear(), yesterday.getMonth(), 0)
const lm = { start: ymd(new Date(lmEnd.getFullYear(), lmEnd.getMonth(), 1)), end: ymd(lmEnd) }

async function callRoute(route, body) {
  const mod = await import(pathToFileURL(join(process.cwd(), 'api', route + '.js')).href)
  return new Promise((resolve, reject) => {
    let code = 200, done = false
    const fin = (v, err) => { if (done) return; done = true; err ? reject(err) : resolve(v) }
    const res = { setHeader() { return this }, status(c) { code = c; return this }, json(p) { code === 200 && p && !p.error ? fin(p) : fin(null, new Error(`${route}: ${code} ${p?.error || ''}`)); return this }, end() { fin(null, new Error(`${route}: empty`)) } }
    Promise.resolve(mod.default({ method: 'POST', body: { ...body }, headers: {}, query: {} }, res)).catch(e => fin(null, e))
  })
}

// Request bodies exactly as the pages send them (src/App.jsx customer, src/sales/returnAnalysisData.js, src/inventory/oosData.js).
const JOBS = [
  { route: 'customer', file: 'public/customer-data.json', bodies: [mtd, lm].map(r => ({ start: r.start, end: r.end })) },
  { route: 'return-analysis', file: 'public/return-analysis-data.json', bodies: [mtd, lm].map(r => ({ start: r.start, end: r.end, subChannel: '' })) },
  { route: 'inventory-oos', file: 'public/oos-data.json', bodies: [{}] },
]
let failed = 0
for (const job of JOBS) {
  try {
    const views = {}
    for (const body of job.bodies) views[viewKey(body)] = await callRoute(job.route, body)
    writeFileSync(job.file, JSON.stringify({ asOf: new Date().toISOString(), views }))
    console.log(`wrote ${job.file} (${Object.keys(views).length} view(s))`)
  } catch (e) { failed++; console.error(`::error title=Pre-built API view failed (${job.file})::${job.route}: ${String(e?.message || e).split('\n')[0]} — the previous file is kept and the page falls back to the live route`) }
}
process.exit(failed ? 1 : 0)
