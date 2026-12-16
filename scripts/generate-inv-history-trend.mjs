// Hourly: the default Trend view of Inventory history (last 30 days, no filters) as api/data/inv-history-trend.json,
// so the section's first view needs no BigQuery call (api/_inventoryHistory.js serves it to admins while it is fresh).
// Read-only on BigQuery (3 queries on production.inventory_daily_page, date partitions of the 30 days + the day
// calendar since 20 Oct). Run by .github/workflows/precompute-inventory.yml after the daily page step.
//   node scripts/generate-inv-history-trend.mjs            write the file
//   node scripts/generate-inv-history-trend.mjs --dry-run  dry-run the 3 queries, print bytes, write nothing
//   --adc                                                   local run with gcloud application-default credentials
//                                                           (CI uses GCP_SA_KEY through getBQ)
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { BigQuery } from '@google-cloud/bigquery'
import { getBQ } from '../api/_bq.js'
import { parseHistoryRequest, buildHistory, historyFilters, historySql, TREND_FILE } from '../api/_inventoryHistory.js'

const dry = process.argv.includes('--dry-run')
const r = parseHistoryRequest({ kind: 'trend' })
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
