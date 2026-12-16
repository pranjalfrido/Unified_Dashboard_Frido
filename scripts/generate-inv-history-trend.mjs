// Hourly: the default Trend view of Inventory history (last 30 days, no filters) as api/data/inv-history-trend.json,
// so the section's first view needs no BigQuery call (api/_inventoryHistory.js serves it to admins while it is fresh).
// Read-only on BigQuery (3 queries on production.inventory_daily_page, date partitions of the 30 days + the day
// calendar since 20 Oct). Run by .github/workflows/precompute-inventory.yml after the daily page step.
//   node scripts/generate-inv-history-trend.mjs            write the file
//   node scripts/generate-inv-history-trend.mjs --dry-run  dry-run the 3 queries, print bytes, write nothing
//   --adc                                                   local run with gcloud application-default credentials
//                                                           (CI uses GCP_SA_KEY through getBQ)
//   node scripts/generate-inv-history-trend.mjs --check    no BigQuery (0 B): the file is fresh (written ≤ 150 min ago,
//        last day = today IST) and yesterday (IST) got a trend-file commit for every hourly cache commit. Commit counts
//        come from the GitHub API when GITHUB_TOKEN + GITHUB_REPOSITORY are set (CI checkout is shallow), else git log.
//        Exit 1 on failure. Run once a day by the workflow, in the first run after 00:00 IST. --day D checks day D instead.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { BigQuery } from '@google-cloud/bigquery'
import { getBQ } from '../api/_bq.js'
import { parseHistoryRequest, buildHistory, historyFilters, historySql, TREND_FILE } from '../api/_inventoryHistory.js'

const dry = process.argv.includes('--dry-run')
const r = parseHistoryRequest({ kind: 'trend' })
// The hourly trend step's first commit on main (PR #150): cache commits before it never had a trend commit.
const TREND_STEP_FROM = '2026-12-16T17:58:00+05:30'
if (process.argv.includes('--check')) {
  let fail = 0
  const T = (name, ok, extra) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${extra}`); if (!ok) fail++ }
  const today = r.today
  const di = process.argv.indexOf('--day')
  const y = di > 0 ? process.argv[di + 1] : new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
  let file = null
  try { file = JSON.parse(readFileSync(TREND_FILE, 'utf8')) } catch (e) { T('trend file readable', false, e.message) }
  if (file) {
    const age = (Date.now() - Date.parse(file.generatedAt)) / 60000
    T('trend file fresh (≤ 150 min)', age <= 150, `generatedAt ${file.generatedAt}, ${age.toFixed(0)} min old`)
    T('trend file reaches today (IST)', file.data?.to === today, `range ${file.data?.from}..${file.data?.to}, today ${today}`)
  }
  const since = new Date(Math.max(Date.parse(y + 'T00:00:00+05:30'), Date.parse(TREND_STEP_FROM))).toISOString()
  const until = new Date(Math.min(Date.parse(y + 'T00:00:00+05:30') + 86400000 - 1000, Date.now())).toISOString()
  const count = async path => {
    const { GITHUB_TOKEN: tok, GITHUB_REPOSITORY: repo } = process.env
    if (tok && repo) {
      const res = await fetch(`https://api.github.com/repos/${repo}/commits?sha=main&path=${path}&since=${since}&until=${until}&per_page=100`, { headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json' } })
      if (!res.ok) throw new Error(`GitHub API ${res.status} for ${path}`)
      return (await res.json()).length
    }
    return execFileSync('git', ['log', 'origin/main', `--since=${since}`, `--until=${until}`, '--format=%H', '--', path]).toString().split('\n').filter(Boolean).length
  }
  const [cache, trend] = await Promise.all([count('public/inv-data-30d.json'), count('api/data/inv-history-trend.json')])
  T(`${y}: trend file refreshed after every hourly cache commit`, cache > 0 && trend >= cache, `${trend} trend commits / ${cache} cache commits (${since} → ${until})`)
  console.log('bytes billed: 0 (no BigQuery)')
  process.exit(fail ? 1 : 0)
}
const bq = process.argv.includes('--adc') ? new BigQuery({ projectId: 'frido-429506' }) : getBQ()
if (dry) {
  const f = historyFilters(r), sql = historySql(r, f)
  let sum = 0
  for (const k of ['days', 'fac', 'sku']) {
    const [job] = await bq.createQueryJob({ query: sql[k], params: { from: r.from, to: r.to, today: r.today }, types: { from: 'STRING', to: 'STRING', today: 'STRING' }, dryRun: true })
    const b = Number(job.metadata.statistics.totalBytesProcessed)
    sum += b
    console.log(`${k}: ${(b / 1048576).toFixed(1)} MB processed (dry run)`)
  }
  console.log(`total ${(sum / 1048576).toFixed(1)} MB for ${r.from}..${r.to}`)
  process.exit(0)
}
const t0 = Date.now()
const data = await buildHistory(r, { bq })
const out = JSON.stringify({ generatedAt: new Date().toISOString(), data })
mkdirSync(dirname(TREND_FILE), { recursive: true })
writeFileSync(TREND_FILE, out)
console.log(`inv-history-trend.json: ${r.from}..${r.to}, ${data.days.length} days with data, ${data.skus.length} SKUs, ${(out.length / 1024).toFixed(0)} KB, ${(data.bytesBilled / 1048576).toFixed(1)} MB billed, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
