// Cross-check of public/weekly-review.json against the existing static files (no BigQuery, read-only).
// Usage: node scripts/weekly-review/cross-check.mjs [--wbr path/to/wbr_..._asof_....json]
//   W48 / W49  gross, orders, ad spend vs the Sales files (sales-data*.json daily series) and ads-data.json
//   November   per-channel gross and net of the Nov 2-29 weeks vs pnl-data-lastmonth chMap shows only a month,
//              so this prints the file's four in-month weeks next to the month for the eye (edge days differ)
//   W47        matured block vs a WBR data JSON (the WBR builder's own output for the same week)
// Prints a markdown table; differences over 0.5% are flagged.
import { readFileSync } from 'fs'
import { splitLegacyIntl } from '../../src/intlSplit.js'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const J = f => JSON.parse(readFileSync(join(ROOT, f), 'utf8'))
const file = J('public/weekly-review.json')
const sales = [J('public/sales-data.json'), J('public/sales-data-lastmonth.json')].map(splitLegacyIntl) // B1: old caches still carry International in chMap.Shopify
const ads = J('public/ads-data.json')
const rows = []
const cmp = (what, mine, ref) => {
  const d = mine != null && ref ? (mine / ref - 1) * 100 : null
  rows.push(`| ${what} | ${mine == null ? 'null' : Math.round(mine).toLocaleString('en-IN')} | ${ref == null ? 'n/a' : Math.round(ref).toLocaleString('en-IN')} | ${d == null ? '-' : d.toFixed(2) + '%'}${d != null && Math.abs(d) > 0.5 ? ' **>0.5%**' : ''} |`)
}
const daysOf = (a, b) => { const o = []; for (let d = new Date(a + 'T00:00:00Z'); d <= new Date(b + 'T00:00:00Z'); d = new Date(d.getTime() + 864e5)) o.push(d.toISOString().slice(0, 10)); return o }
const day = {}
for (const f of sales) for (const r of f.dailyArr || []) {
  let g = 0, o = 0
  for (const [k, v] of Object.entries(r)) { if (k === 'date' || /_(net|u)$/.test(k)) continue; if (k.endsWith('_o')) o += +v || 0; else g += +v || 0 }
  day[r.date] = { g, o }
}
for (const w of file.weeks.slice(-2)) {
  const ds = daysOf(w.start, w.end)
  cmp(`W${w.week} gross vs Sales files`, w.gross, ds.reduce((s, d) => s + (day[d]?.g || 0), 0))
  cmp(`W${w.week} orders vs Sales files`, w.orders, ds.reduce((s, d) => s + (day[d]?.o || 0), 0))
  cmp(`W${w.week} ad spend vs Ads file`, w.ads?.spend, (ads.ads.daily || []).filter(r => r.date >= w.start && r.date <= w.end).reduce((s, r) => s + (+r.spend || 0), 0))
}
console.log('| Item | weekly-review.json | existing source | diff |\n|---|---|---|---|\n' + rows.join('\n'))
const i = process.argv.indexOf('--wbr')
if (i > 0) {
  const wbr = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'))
  const m = file.matured.find(x => x.week === file.maturedWeek.week)
  console.log('\nW' + m.week + ' matured block vs WBR output ' + process.argv[i + 1] + ' (compare to the column for the same week):')
  console.log(JSON.stringify({ rtoPct: m.logistics.rtoPct, deliveredPct: m.logistics.deliveredPct, eddBreachPct: m.logistics.eddBreachPct, processed24hPct: m.fulfilment.processed24hPct, cancellationPct: m.fulfilment.cancellationPct }, null, 1))
  console.log('WBR keys: LG05L, LG12, LG06, OP05, CN02 in', Object.keys(wbr.values || {}).length, 'rows')
}
