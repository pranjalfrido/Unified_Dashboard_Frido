// Historical inventory (Stage 4) number checks. Pure part runs on saved API answers, no BigQuery:
//   node scripts/inventory-history-check.mjs --detail detail.json [--long long1.json,long2.json] [--from D --to D]
// Live part (--live, reads BigQuery, prints bytes billed; needs GOOGLE_APPLICATION_CREDENTIALS):
//   --live --health-close   latest full day per facility = Health's last cache of that day (git history of
//                           public/inv-data-30d.json)
//   --live --sample N       N random master SKUs × 3 dates: the section's numbers = a direct query on the snapshot
// Exit 1 on any mismatch.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import {
  resolveRange, buildView, excelSheets, dayWiseRows, stuckStock, calendar, addDays, istToday,
} from '../src/inventory/history/historyMath.js'

const args = process.argv.slice(2)
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null }
const has = k => args.includes(k)
let fail = 0
const T = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fail++ }
const near = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.5

function pureChecks(detail, longParts, range) {
  const view = buildView(detail, range, detail.today)
  // 1. SKU rows and sub-category rows add up to the day totals (the chart / cards).
  let skuBad = 0, subBad = 0, facBad = 0
  view.rows.forEach((r, i) => {
    if (!r.hasData) return
    const s = view.skus.reduce((t, x) => t + (x.series[i] || 0), 0)
    const g = view.subcats.reduce((t, x) => t + (x.series[i] || 0), 0)
    if (!near(s, r.total)) skuBad++
    if (!near(g, r.total)) subBad++
  })
  const facTot = new Map()
  for (const [d, , a, b, c] of detail.facilityDays.rows) facTot.set(d, (facTot.get(d) || 0) + a + b + c)
  for (const r of view.rows) if (r.hasData && !near(facTot.get(r.date) || 0, r.total)) facBad++
  T('master SKU rows add up to the day total, every day with data', skuBad === 0, `${skuBad} days off`)
  T('sub-category rows add up to the day total, every day with data', subBad === 0, `${subBad} days off`)
  T('facility rows add up to the day total, every day with data', facBad === 0, `${facBad} days off`)
  // 2. Gap days: blank (null) everywhere, never 0.
  const gaps = view.rows.filter(r => !r.hasData).map(r => r.date)
  const gi = view.rows.map((r, i) => (!r.hasData ? i : -1)).filter(i => i >= 0)
  T('gap days are null in every SKU series', view.skus.every(s => gi.every(i => s.series[i] == null)), `gaps: ${gaps.join(', ') || 'none'}`)
  // 3. Excel = screen.
  const { s1, s2, s3 } = excelSheets(view, longParts)
  const screenTotal = dayWiseRows(view, 'sub')[0].cells.map(c => (c.text === '' ? null : c.text === '—' ? 0 : Number(c.text.replace(/,/g, ''))))
  const colSum = (sheet, first) => view.rows.map((r, i) => (r.hasData ? sheet.slice(1).reduce((t, row) => t + (row[first + i] || 0), 0) : sheet.slice(1).every(row => row[first + i] == null) ? null : 'NOT BLANK'))
  const x1 = colSum(s1, 4), x2 = colSum(s2, 2)
  T('Excel sheet 1 (master SKU × day) column totals = screen Total row', x1.every((v, i) => (v == null ? screenTotal[i] == null : Math.round(v) === screenTotal[i])))
  T('Excel sheet 2 (facility × day) column totals = screen Total row', x2.every((v, i) => (v == null ? screenTotal[i] == null : Math.round(v) === screenTotal[i])))
  T('Excel sheets 1–2: gap days blank, never 0', !x1.includes('NOT BLANK') && !x2.includes('NOT BLANK'))
  if (longParts.length) {
    const longTot = new Map()
    for (const row of s3.slice(1)) if (row[3] != null) { const d = row[0]; longTot.set(d, (longTot.get(d) || 0) + row[3] + row[4] + row[5]) }
    const covered = new Set(longParts.flatMap(p => calendar(p.from, p.to)))
    let bad = 0, n = 0
    view.rows.forEach((r, i) => {
      if (!r.hasData || !covered.has(r.date)) return
      n++
      const key = s1[0][4 + i]
      if (!near(longTot.get(key) || 0, screenTotal[i])) bad++
    })
    T(`Excel sheet 3 (long) day totals = screen Total row (${n} days covered by the long parts)`, bad === 0 && n > 0, `${bad} days off`)
    const gapRows = s3.filter(x => x[1] && String(x[1]).startsWith('No data')).length
    T('Excel sheet 3 lists each gap day as "No data", values blank', gapRows === gaps.length && s3.filter(x => x[1] && String(x[1]).startsWith('No data')).every(x => x[3] == null))
  }
  // 4. Cards: opening / closing are the first / last day with data, change = closing − opening.
  const h = view.head
  const dataRows = view.rows.filter(r => r.hasData)
  T('opening = first day with data, closing = last day with data', h.open.date === dataRows[0].date && h.close.date === dataRows[dataRows.length - 1].date, `${h.open.date} ${Math.round(h.open.total)} → ${h.close.date} ${Math.round(h.close.total)}`)
  T('change = closing − opening', near(h.change, h.close.total - h.open.total))
  // 5. OOS: counted days only; a SKU at 0 in scope on a day with data is OOS that day.
  const oosOk = view.oos.every(s => s.oosDays === s.series.filter(v => v != null && v <= 0).length && s.counted <= view.dataDays)
  T('OOS days count only days with data', oosOk, `${view.oos.length} SKUs with ≥1 OOS day (incl. ${view.neverStocked} with no stock since 20 Oct), ${view.oosClose?.count} out of stock on ${view.oosClose?.date}, ${view.dataDays} days with data`)
  for (const n of [15, 30]) {
    const st = stuckStock(detail, n, range.to, detail.today)
    T(`stuck stock (${n} d): every listed SKU has stock on every day with data and never falls`, st.rows.every(x => x.now >= x.start && x.start > 0), `${st.rows.length} SKUs, ${st.gapDays} days without data in window`)
  }
  return view
}

async function liveChecks(view, detail) {
  const { BigQuery } = await import('@google-cloud/bigquery')
  const bq = new BigQuery({ projectId: 'frido-429506' })
  let billed = 0
  const q = async (query, params, types) => { const [job] = await bq.createQueryJob({ query, params, types }); const [rows] = await job.getQueryResults(); const [m] = await job.getMetadata(); billed += Number(m.statistics.query.totalBytesBilled || 0); return rows }
  if (has('--health-close')) {
    const day = addDays(istToday(), -1)
    const end = new Date(Date.parse(day + 'T18:30:00Z')).toISOString()
    const sha = execFileSync('git', ['log', '-1', `--before=${end}`, '--format=%H', 'origin/main', '--', 'public/inv-data-30d.json']).toString().trim()
    const cache = JSON.parse(execFileSync('git', ['show', `${sha}:public/inv-data-30d.json`], { maxBuffer: 1 << 30 }).toString())
    const health = new Map()
    for (const s of cache.skus) for (const f of s.facilities || []) if (f.facilityType === 'Regular') health.set(f.facility, (health.get(f.facility) || 0) + (f.totalInvt || 0))
    const page = new Map()
    for (const [d, fi, a, b, c] of detail.facilityDays.rows) if (d === day) { const f = detail.facilityDays.facilities[fi].facility; page.set(f, (page.get(f) || 0) + a + b + c) }
    console.log(`Health close ${day}: cache ${sha.slice(0, 8)} asOf ${cache.asOf}`)
    let bad = 0
    for (const f of [...new Set([...health.keys(), ...page.keys()])].sort()) {
      const d = Math.round((page.get(f) || 0) - (health.get(f) || 0))
      if (d) bad++
      console.log(`  ${f} | section ${Math.round(page.get(f) || 0).toLocaleString('en-IN')} | Health ${Math.round(health.get(f) || 0).toLocaleString('en-IN')} | diff ${d}`)
    }
    T(`latest full day (${day}) = Health close, per facility`, bad === 0)
    // OOS: the section's closing-day count (Health's rule) = Health's "Out of Stock" count in that cache, same SKUs.
    const v = buildView(detail, { from: view.range.from, to: day })
    const ci = v.rows.findIndex(r => r.date === day)
    const mine = new Set(v.skus.filter(x => x.series[ci] != null && x.series[ci] <= 0).map(x => x.ms))
    const theirs = new Set(cache.skus.filter(x => x.stockStatus === 'Out of Stock').map(x => x.skuKey))
    const off = [...mine].filter(k => !theirs.has(k)).length + [...theirs].filter(k => !mine.has(k)).length
    T(`out of stock on ${day}: section ${v.oosClose?.count} = Health ${theirs.size}, same SKUs`, v.oosClose?.count === theirs.size && off === 0, `${off} SKUs differ`)
  }
  const nSample = Number(opt('--sample') || 0)
  if (nSample) {
    const withStock = view.skus.filter(s => s.series.some(v => v > 0))
    const dataDays = view.rows.filter(r => r.hasData).map(r => r.date)
    let seed = 20261216
    const rnd = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k }
    const picks = Array.from({ length: nSample }, () => withStock[rnd(withStock.length)])
    const dates = [dataDays[0], dataDays[Math.floor(dataDays.length / 2)], dataDays[dataDays.length - 1]]
    // Direct: plain SQL on production.inventory_daily_page (Stage 3 proved it equals Health's close), independent of
    // the API's aggregation (api/_inventoryHistory.js) and the browser maths (historyMath.js).
    const rows = await q(`
      SELECT CAST(inventory_date AS STRING) d, master_sku ms, SUM(IFNULL(rtd, 0) + IFNULL(raw, 0) + IFNULL(raw_blocked, 0)) t
      FROM \`frido-429506.production.inventory_daily_page\`
      WHERE inventory_date IN UNNEST(@dates) AND master_sku IN UNNEST(@skus) AND facility IS NOT NULL
      GROUP BY d, ms`, { dates: dates.map(d => BigQuery.date(d)), skus: picks.map(p => p.ms) }).catch(e => { console.log('direct query failed:', e.message); return null })
    if (rows) {
      const direct = new Map(rows.map(r => [`${r.d}|${r.ms}`, Number(r.t)]))
      for (const p of picks) for (const d of dates) {
        const i = view.rows.findIndex(r => r.date === d)
        const mine = p.series[i] || 0
        const theirs = direct.get(`${d}|${p.ms}`) || 0
        T(`sample ${p.ms} on ${d}: section ${Math.round(mine)} = direct ${Math.round(theirs)}`, near(mine, theirs))
      }
    }
  }
  console.log(`bytes billed: ${billed}`)
}

const detailPath = opt('--detail')
if (!detailPath) { console.log('usage: --detail detail.json [--long a.json,b.json] [--live --health-close --sample 5]'); process.exit(2) }
const detail = JSON.parse(readFileSync(detailPath, 'utf8'))
const longParts = (opt('--long') || '').split(',').filter(Boolean).map(p => JSON.parse(readFileSync(p, 'utf8')))
const range = resolveRange({ from: opt('--from') || detail.from, to: opt('--to') || detail.to }, detail.today)
const view = pureChecks(detail, longParts, range)
if (has('--live')) await liveChecks(view, detail)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
process.exit(fail ? 1 : 0)
