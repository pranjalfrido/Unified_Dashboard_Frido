#!/usr/bin/env node
// scripts/generate-ads-cache.mjs builds its own copies of the ads queries (public/ads-data.json).
// Runs origin/main's and this branch's copies of the 4 split-affected queries for the cache's own
// 90-day window and checks spend is conserved per platform (and per date x platform for the daily
// one), no comma lists survive, and reports bytes billed old vs new.
//   SA_KEY_PATH=... node scripts/ads-split/cache-check.mjs
import { readFileSync } from 'fs'
import { execSync } from 'child_process'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { createRequire } from 'module'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const { BigQuery } = require('@google-cloud/bigquery')
const { withAdsSplit } = await import(pathToFileURL(join(ROOT, 'api', '_adsSplit.js')).href)
const bq = new BigQuery({ keyFilename: process.env.SA_KEY_PATH, projectId: 'frido-429506' })

const endD = new Date(); endD.setDate(endD.getDate() - 1)
const startD = new Date(endD); startD.setDate(startD.getDate() - 89)
const start = startD.toISOString().slice(0, 10), end = endD.toISOString().slice(0, 10)
const KEYS = ['adsByCategory', 'adsBySku', 'adsCategoryBreakdown', 'adsDailyByCategory']

function queriesOf(src) {
  const body = src.slice(src.indexOf('const queries = {'), src.indexOf('\n}\n', src.indexOf('const queries = {')) + 2)
  return new Function('start', 'end', 'ps', 'pe', 'fkStart', 'fkEnd', 'withAdsSplit', `${body}; return queries`)(start, end, start, end, start, end, withAdsSplit)
}
const oldQ = queriesOf(execSync('git show origin/main:scripts/generate-ads-cache.mjs', { cwd: ROOT }).toString())
const newQ = queriesOf(readFileSync(join(ROOT, 'scripts', 'generate-ads-cache.mjs'), 'utf8'))
// adsBySku is a top-200 list; conservation is checked on the same query without its LIMIT.
const run = async q => (await bq.query({ query: q.replace(/ LIMIT 200$/, '') }))[0]
const bytes = async q => Number((await bq.createQueryJob({ query: q, dryRun: true }))[0].metadata.statistics.totalBytesProcessed)
const grp = (rows, kf) => rows.reduce((m, x) => { const k = kf(x); m[k] = (m[k] || 0) + (Number(x.spend) || 0); return m }, {})

let ok = true
console.log(`cache window ${start} -> ${end}`)
for (const k of KEYS) {
  const [o, n] = await Promise.all([run(oldQ[k]), run(newQ[k])])
  const kf = k === 'adsDailyByCategory' ? x => `${x.date?.value || x.date}|${x.platform}` : x => x.platform
  const a = grp(o, kf), b = grp(n, kf)
  const tol = k === 'adsDailyByCategory' || k === 'adsByCategory' || k === 'adsBySku' ? 5 : 1
  const bad = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(x => Math.abs((a[x] || 0) - (b[x] || 0)) > tol)
  const comma = n.filter(x => String(x.product_name || '').includes(',') || String(x.category || '').includes(',') || String(x.sub_category || '').includes(',')).length
  const sum = m => Object.values(m).reduce((s, v) => s + v, 0)
  const [bo, bn] = await Promise.all([bytes(oldQ[k]), bytes(newQ[k])])
  console.log(`${bad.length || comma ? 'FAIL' : 'OK  '} ${k}: total ${sum(a).toFixed(0)} -> ${sum(b).toFixed(0)}, ${bad.length} keys off (tol ${tol}), comma rows ${comma}, bytes ${(bo / 1e9).toFixed(2)} GB -> ${(bn / 1e9).toFixed(2)} GB`)
  bad.slice(0, 5).forEach(x => console.log(`     ${x}: ${a[x]} -> ${b[x]}`))
  ok = ok && !bad.length && !comma
}
console.log(ok ? 'RESULT: CACHE QUERIES OK' : 'RESULT: FAILURES ABOVE')
