// Inventory history number checks (src/inventory/history/model.js over api/_inventoryHistory.js answers).
// Pure part, no BigQuery: the trend answer (default: api/data/inv-history-trend.json) adds up everywhere.
//   node scripts/inventory-history-check.mjs [--trend file.json] [--long a.json,b.json]
// Live part (--live, read-only BigQuery, prints bytes billed; needs GOOGLE_APPLICATION_CREDENTIALS):
//   --health-close  latest full day per facility = Health's last cache of that day (git history of
//                   public/inv-data-30d.json), and its Out of Stock count = Health's, same SKUs (Stock on a date)
//   --sample N      N random SKUs × 3 dates: the section's numbers = a direct query on the table
//   --slice         7d / 15d sliced in the browser from the 30-day answer = a 7d / 15d answer from BigQuery
//   --product       Product history of a SKU and a sub-category = the trend's series for them
// Exit 1 on any mismatch.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { buildTrend, rangeOf, trendCards, movers, productHistory, stockOn, trendSheets, addDays, istToday } from '../src/inventory/history/model.js'

const args = process.argv.slice(2)
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null }
const has = k => args.includes(k)
let fail = 0
const T = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) fail++ }
const near = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.5

function pureChecks(resp, longParts) {
  const m = buildTrend(resp)
  const r = rangeOf(m, 'custom')
  let skuBad = 0, subBad = 0, facBad = 0
  m.days.forEach((d, i) => {
    if (!d.hasData) return
    if (!near(m.skus.reduce((t, s) => t + (s.v[i] || 0), 0), d.total)) skuBad++
    if (!near(m.subcats.reduce((t, s) => t + (s.v[i] || 0), 0), d.total)) subBad++
    const f = m.facDays.get(d.date)
    if (!near(f ? [...f.values()].reduce((t, x) => t + x.rtd + x.raw + x.rb, 0) : 0, d.total)) facBad++
  })
  T('master SKU rows add up to the day total, every day with data', skuBad === 0, `${skuBad} days off`)
  T('sub-category rows add up to the day total, every day with data', subBad === 0, `${subBad} days off`)
  T('facility rows add up to the day total, every day with data', facBad === 0, `${facBad} days off`)
  const gi = m.days.map((d, i) => (d.hasData ? -1 : i)).filter(i => i >= 0)
  T('gap days are blank (null) in every SKU and sub-category series, never 0', [...m.skus, ...m.subcats].every(s => gi.every(i => s.v[i] == null)), `gaps: ${gi.map(i => m.days[i].date).join(', ') || 'none'}`)
  const c = trendCards(m, r)
  const data = m.days.filter(d => d.hasData)
  T('opening = first day with data, closing = last day with data', c.open.date === data[0].date && c.close.date === data[data.length - 1].date, `${c.open.date} ${Math.round(c.open.total)} → ${c.close.date} ${Math.round(c.close.total)}`)
  T('change = closing − opening', near(c.change, c.close.total - c.open.total))
  const sub = movers(m, r, 'sub')
  T('sub-category "SKUs went OOS" add up to the Went OOS card', sub.reduce((t, x) => t + x.wentOos, 0) === c.wentOos, `${c.wentOos} went OOS · ${c.outAll} out of stock all period · ${c.neverStocked} never stocked · ${m.counts.master} item-master SKUs`)
  T('SKU OOS days count only days with data', movers(m, r, 'sku').every(x => x.oosDays <= c.dataDays))
  const { s1, s2, s3 } = trendSheets(m, r, longParts)
  const dd = r.days.filter(d => d.hasData)
  T('Excel sheet 1 (master SKU × day) column totals = day totals', dd.every((d, j) => near(s1.slice(1).reduce((t, row) => t + (Number(row[3 + j]) || 0), 0), d.total)))
  T('Excel sheet 2 (facility × day) column totals = day totals', dd.every((d, j) => near(s2.slice(1, -1).reduce((t, row) => t + (Number(row[3 + j]) || 0), 0), d.total)))
  if (longParts.length) {
    const tot = new Map()
    for (const row of s3.slice(1)) tot.set(row[0], (tot.get(row[0]) || 0) + row[6])
    const covered = dd.filter(d => longParts.some(p => d.date >= p.from && d.date <= p.to))
    T(`Excel sheet 3 (long) day totals = day totals (${covered.length} days)`, covered.length > 0 && covered.every(d => near(tot.get(d.date), d.total)))
  }
  return m
}

async function liveChecks(m) {
  const { BigQuery } = await import('@google-cloud/bigquery')
  const { buildHistory, parseHistoryRequest } = await import('../api/_inventoryHistory.js')
  const bq = new BigQuery({ projectId: 'frido-429506' })
  let billed = 0
  const api = async q => {
    const t0 = Date.now()
    const out = await buildHistory(parseHistoryRequest(q), { bq })
    billed += out.bytesBilled
    console.log(`  · ${JSON.stringify(q)}: ${(out.bytesBilled / 1048576).toFixed(1)} MB billed, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`)
    return out
  }
  if (has('--health-close')) {
    const day = addDays(istToday(), -1)
    const end = new Date(Date.parse(day + 'T18:30:00Z')).toISOString()
    const sha = execFileSync('git', ['log', '-1', `--before=${end}`, '--format=%H', 'origin/main', '--', 'public/inv-data-30d.json']).toString().trim()
    const cache = JSON.parse(execFileSync('git', ['show', `${sha}:public/inv-data-30d.json`], { maxBuffer: 1 << 30 }).toString())
    const health = new Map()
    for (const s of cache.skus) for (const f of s.facilities || []) if (f.facilityType === 'Regular') health.set(f.facility, (health.get(f.facility) || 0) + (f.totalInvt || 0))
    const page = m.facDays.get(day) || new Map()
    console.log(`Health close ${day}: cache ${sha.slice(0, 8)} asOf ${cache.asOf}`)
    let bad = 0
    for (const f of [...new Set([...health.keys(), ...page.keys()])].sort()) {
      const p = page.get(f), pt = p ? p.rtd + p.raw + p.rb : 0
      const d = Math.round(pt - (health.get(f) || 0))
      if (d) bad++
      console.log(`  ${f} | section ${Math.round(pt).toLocaleString('en-IN')} | Health ${Math.round(health.get(f) || 0).toLocaleString('en-IN')} | diff ${d}`)
    }
    T(`latest full day (${day}) = Health close, per facility`, bad === 0)
    const dr = await api({ kind: 'date', date: day })
    const mine = new Set(stockOn(dr, day).filter(x => x.total === 0).map(x => x.ms))
    const theirs = new Set(cache.skus.filter(x => x.stockStatus === 'Out of Stock').map(x => x.skuKey))
    const off = [...mine].filter(k => !theirs.has(k)).length + [...theirs].filter(k => !mine.has(k)).length
    T(`Stock on a date ${day}: Out of Stock ${mine.size} = Health ${theirs.size}, same SKUs`, mine.size === theirs.size && off === 0, `${off} SKUs differ`)
  }
  const nSample = Number(opt('--sample') || 0)
  if (nSample) {
    const withStock = m.skus.filter(s => s.v.some(v => v > 0))
    const dataDays = m.days.filter(d => d.hasData).map(d => d.date)
    let seed = 20261216
    const rnd = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k }
    const picks = Array.from({ length: nSample }, () => withStock[rnd(withStock.length)])
    const dates = [dataDays[0], dataDays[Math.floor(dataDays.length / 2)], dataDays[dataDays.length - 1]]
    // Direct: plain SQL on the table, independent of the API's aggregation and the browser maths.
    const [job] = await bq.createQueryJob({ query: `
      SELECT CAST(inventory_date AS STRING) d, master_sku ms, SUM(IFNULL(rtd, 0) + IFNULL(raw, 0) + IFNULL(raw_blocked, 0)) t
      FROM \`frido-429506.production.inventory_daily_page\`
      WHERE inventory_date IN UNNEST(@dates) AND master_sku IN UNNEST(@skus) AND facility IS NOT NULL
      GROUP BY d, ms`, params: { dates: dates.map(d => BigQuery.date(d)), skus: picks.map(p => p.ms) } })
    const [rows] = await job.getQueryResults()
    const [meta] = await job.getMetadata()
    billed += Number(meta.statistics.query.totalBytesBilled || 0)
    const direct = new Map(rows.map(x => [`${x.d}|${x.ms}`, Number(x.t)]))
    for (const p of picks) for (const d of dates) {
      const i = m.days.findIndex(x => x.date === d)
      T(`sample ${p.ms} on ${d}: section ${Math.round(p.v[i] || 0)} = direct ${Math.round(direct.get(`${d}|${p.ms}`) || 0)}`, near(p.v[i], direct.get(`${d}|${p.ms}`)))
    }
  }
  if (has('--slice')) for (const n of [7, 15]) {
    const sl = rangeOf(m, n)
    const fresh = buildTrend(await api({ kind: 'trend', from: sl.from, to: sl.to }))
    const fr = rangeOf(fresh, 'custom')
    const a = trendCards(m, sl), b = trendCards(fresh, fr)
    T(`${n}d sliced from the 30-day answer = a ${n}d answer from BigQuery (cards)`, near(a.open.total, b.open.total) && near(a.close.total, b.close.total) && a.wentOos === b.wentOos && a.outAll === b.outAll && a.neverStocked === b.neverStocked, `went ${a.wentOos}/${b.wentOos} · out all ${a.outAll}/${b.outAll} · never ${a.neverStocked}/${b.neverStocked}`)
    const key = x => `${x.key}|${x.open}|${x.close}|${x.wentOos}`
    T(`${n}d sub-category movers: slice = BigQuery`, movers(m, sl, 'sub').map(key).sort().join() === movers(fresh, fr, 'sub').map(key).sort().join())
  }
  if (has('--product')) {
    const r = rangeOf(m, 'custom')
    const sku = [...m.skus].sort((a, b) => (b.v[b.v.length - 1] || 0) - (a.v[a.v.length - 1] || 0))[0]
    const h = productHistory(await api({ kind: 'product', ms: sku.ms, from: r.from, to: r.to }), r, { allList: m.facilities })
    T(`Product history ${sku.ms}: day totals = trend series`, h.days.every((d, i) => (d.cells ? near(d.total, sku.v[r.idx[i]] ?? 0) : sku.v[r.idx[i]] == null)))
    const sc = m.subcats.find(s => s.n > 3) || m.subcats[0]
    const hs = productHistory(await api({ kind: 'product', cat: sc.cat, sub: sc.sub, from: r.from, to: r.to }), r, { allList: m.facilities })
    T(`Product history sub-category ${sc.sub}: day totals = trend series`, hs.days.every((d, i) => (d.cells ? near(d.total, sc.v[r.idx[i]] ?? 0) : sc.v[r.idx[i]] == null)), `${hs.skuCount} SKUs in the item master, ${sc.n} with stock`)
  }
  console.log(`bytes billed (live checks): ${billed} (${(billed / 1048576).toFixed(1)} MB)`)
}

const trendPath = opt('--trend') || 'api/data/inv-history-trend.json'
const raw = JSON.parse(readFileSync(trendPath, 'utf8'))
const resp = raw.data || raw
const longParts = (opt('--long') || '').split(',').filter(Boolean).map(p => JSON.parse(readFileSync(p, 'utf8')))
console.log(`trend ${resp.from}..${resp.to} (${raw.generatedAt ? 'file generated ' + raw.generatedAt : resp.source || ''})`)
const m = pureChecks(resp, longParts)
if (has('--live')) await liveChecks(m)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
process.exit(fail ? 1 : 0)
