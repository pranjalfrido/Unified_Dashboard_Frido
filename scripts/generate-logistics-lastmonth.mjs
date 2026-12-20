// Daily: last full month of Logistics → Performance (forward shipments, all couriers) as the live route returns it today,
// written to public/logistics-data-forward-lastmonth.json for NavAI's fast lane ("last month's FASR / RTO % / delivery %").
// The month-to-date file (logistics-data-forward.json) holds last month only on the 1st, and closed-month figures keep
// moving for weeks while shipment statuses update, so this file is re-queried once a day.
// Runs the real api/logistics.js handler in-process (same pattern as generate-api-views.mjs), with the body NavAI and the
// page send: { start, end, shipmentType: 'forward' }. Needs sa_key.json at the repo root (BigQuery), like the other
// generate-*.mjs scripts. Skips (keeps the file) when it already covers last month and is under 20 h old; --force re-runs.
// A failure keeps the previous file and exits 0: the hourly job never fails because of it (NavAI then sees an old file
// and declines those questions to its live path).
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { pathToFileURL } from 'url'
import { join } from 'path'

const FILE = 'public/logistics-data-forward-lastmonth.json'
const MAX_AGE_H = 20
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Last full month in IST (the runner's clock is UTC; at 00:30 IST on the 1st it is still the previous day in UTC).
const istNow = new Date(Date.now() + 5.5 * 3600e3)
const today = new Date(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate())
const lmEnd = new Date(today.getFullYear(), today.getMonth(), 0)
const lm = { start: ymd(new Date(lmEnd.getFullYear(), lmEnd.getMonth(), 1)), end: ymd(lmEnd) }
const days = lmEnd.getDate()

if (!process.argv.includes('--force') && existsSync(FILE)) {
  try {
    const old = JSON.parse(readFileSync(FILE, 'utf8'))
    const ageH = (Date.now() - Date.parse(old.asOf)) / 3600e3
    if (old.dateRange?.start === lm.start && old.dateRange?.end === lm.end && ageH < MAX_AGE_H) {
      console.log(`keep ${FILE}: ${lm.start}..${lm.end}, ${ageH.toFixed(1)} h old (refresh after ${MAX_AGE_H} h)`)
      process.exit(0)
    }
  } catch { /* unreadable file: rebuild */ }
}

async function callRoute(route, body) {
  const mod = await import(pathToFileURL(join(process.cwd(), 'api', route + '.js')).href)
  return new Promise((resolve, reject) => {
    let code = 200, done = false
    const fin = (v, err) => { if (done) return; done = true; err ? reject(err) : resolve(v) }
    const res = { setHeader() { return this }, status(c) { code = c; return this }, json(p) { code === 200 && p && !p.error && p.kpis ? fin(p) : fin(null, new Error(`${route}: ${code} ${p?.error || 'no kpis'}`)); return this }, end() { fin(null, new Error(`${route}: empty`)) } }
    Promise.resolve(mod.default({ method: 'POST', body: { ...body }, headers: {}, query: {} }, res)).catch(e => fin(null, e))
  })
}

try {
  const t0 = Date.now()
  const current = await callRoute('logistics', { start: lm.start, end: lm.end, shipmentType: 'forward' })
  const out = JSON.stringify({ asOf: new Date().toISOString(), source: 'api/logistics {start,end,shipmentType:forward}', dateRange: { start: lm.start, end: lm.end, days }, prevDateRange: null, current, previous: null })
  writeFileSync(FILE, out)
  console.log(`wrote ${FILE}: ${lm.start}..${lm.end}, ${(out.length / 1024).toFixed(0)} KB, ${Date.now() - t0} ms`)
} catch (e) {
  console.error(`SKIP ${FILE}: ${e.message} (previous file kept)`)
}
process.exit(0)
