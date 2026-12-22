// Run: node scripts/derive-sales-cut.mjs
// Writes public/sales-data.json and public/sales-data-lastmonth.json from the existing public/pnl-data*.json (no BigQuery).
// The hourly precompute (scripts/generate-pnl-cache.mjs) writes them itself; this is for the first deploy and for tests.
import { readFileSync, writeFileSync } from 'node:fs'
import { salesCut, salesCutNoAds, noAdsFileName } from './_salesCut.mjs'

for (const [src, dst] of [['public/pnl-data.json', 'public/sales-data.json'], ['public/pnl-data-lastmonth.json', 'public/sales-data-lastmonth.json']]) {
  const full = JSON.parse(readFileSync(src, 'utf8'))
  for (const [file, make] of [[dst, salesCut], [noAdsFileName(dst), salesCutNoAds]]) {
    const out = JSON.stringify(make(full))
    writeFileSync(file, out)
    console.log(`wrote ${file} (${(out.length / 1048576).toFixed(1)} MB)`)
  }
}
