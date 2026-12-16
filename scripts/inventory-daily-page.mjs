// Day-wise Inventory Health numbers: production.inventory_daily_page (one partition per IST day).
// Each day = rollupInventory (api/_inventory_shared.js) over that day's closing stock in
// production.inventory_daily_snapshot, so the numbers are Health's (item master only, master SKU
// mapping, Regular + Live facilities). Grain: master SKU × facility, plus one row per item-master SKU
// with no stock anywhere that day (facility NULL, zeros) so OOS days can count SKUs Health listed at 0.
//
// Rows are written once and never recomputed after their day, except by --repair:
//   --hourly            this run's day (the snapshot partition the Stage 1 step just wrote, which must be
//                       this run's build, ≤ 90 min old) with this hour's masters. write_mode 'hourly'.
//   --repair            00:00–02:59 IST only: if yesterday's snapshot was rebuilt by the Stage 1 repair
//                       (cutoff differs from the page's) or the page partition is missing, rewrite it.
//                       write_mode 'repair'. Otherwise logs why it does nothing.
//   --backfill --from D --to D [--dry-run]   days before the hourly step existed, current masters,
//                       masters_as_of = run time, write_mode 'backfill'. Known gaps skipped.
//   --check [--from D] [--health-close]       per-day rows/total/cutoff/mode; flags missing dates, page
//                       vs snapshot cutoff mismatches, hourly partitions written after their day ended,
//                       backfills over hourly days, Vadgaon_Mobility before 10 Dec, non-item-master rows.
//                       --health-close (local, needs git history) compares yesterday with Health's last
//                       cache of that day per facility and per master SKU × facility (env HEALTH_CLOSE_SHA
//                       overrides the git log lookup; the workflow sets it).
//   --create-table      creates the table if missing (DDL, 0 B).
//   --preview --day D   computes a day's page rows from the snapshot and prints per-facility totals. No write.
// Writes: partition loads (WRITE_TRUNCATE on table$YYYYMMDD, free) into production.inventory_daily_page only.
import { BigQuery } from '@google-cloud/bigquery'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { execFileSync } from 'child_process'
import { rollupInventory, normSku, norm, cleanLabel } from '../api/_inventory_shared.js'

const PROJECT = 'frido-429506'
const DATASET = 'production'
const PAGE_T = 'inventory_daily_page'
const PAGE = `${PROJECT}.${DATASET}.${PAGE_T}`
const DAILY = `${PROJECT}.${DATASET}.inventory_daily_snapshot`
const HISTORY_START = '2026-10-20'
const KNOWN_GAPS = new Set(['2026-11-29', '2026-11-30']) // V5 + hourly job down 28 Nov evening → 1 Dec
const MOBILITY_FROM = '2026-12-10'
const LATE_GRACE_MIN = 90 // the day's last run may finish shortly after midnight
// Exactly the SELECT texts export_to_supabase.mjs runs (BigQuery serves that run's cached result: 0 B)
const Q_ITEM = "SELECT Product_Code, Category_Name, Sub_category, Lead_Time, Product_Source, SKU_First_Sales_Date, Type, Name FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master` WHERE Type IS NULL OR UPPER(TRIM(Type)) != 'BUNDLE'"
const Q_MAP = "SELECT DISTINCT TRIM(productid) AS productid, TRIM(masterskucode) AS masterskucode FROM `frido-429506.sharepoint_to_gcp.Frido_Item_Master__productid_sku_mapping` WHERE TRIM(masterskucode) NOT IN ('', 'not found')"
const Q_FAC = 'SELECT Facility, Facility2, Location, FCs_Status_for_Invt, FacilityType, Store_Location FROM `frido-429506.inventory_sales_allocation.facility_master`'
const SCHEMA = [
  ['inventory_date', 'DATE', 'REQUIRED'], ['snapshot_cutoff', 'TIMESTAMP'], ['cutoff_source', 'STRING'], ['cutoff_note', 'STRING'],
  ['masters_as_of', 'TIMESTAMP'], ['write_mode', 'STRING'], ['facility', 'STRING'], ['location', 'STRING'],
  ['master_sku', 'STRING', 'REQUIRED'], ['sku', 'STRING'], ['category', 'STRING'], ['sub_category', 'STRING'],
  ['rtd', 'FLOAT64'], ['raw', 'FLOAT64'], ['raw_blocked', 'FLOAT64'],
].map(([name, type, mode]) => ({ name, type, mode: mode || 'NULLABLE' }))

const args = process.argv.slice(2)
const has = f => args.includes(f)
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null }
const fail = msg => { console.log(`::error title=inventory_daily_page::${msg}`); process.exit(1) }
const bq = new BigQuery({ projectId: PROJECT, ...(existsSync('./sa_key.json') ? { keyFilename: './sa_key.json' } : {}) })
const istDate = (ms = Date.now()) => new Date(ms + 19800000).toISOString().slice(0, 10)
const istTime = ms => new Date(ms + 19800000).toISOString().slice(11, 19)
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const dayEndMs = d => Date.parse(addDays(d, 1) + 'T00:00:00+05:30')
const val = v => (v && typeof v === 'object' && 'value' in v ? v.value : v)
const plain = rows => rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, val(v)])))
const N = n => Math.round(n).toLocaleString('en-IN')

let billed = 0
async function q(label, query, { dry = false } = {}) {
  const [job] = await bq.createQueryJob({ query, dryRun: dry })
  if (dry) { const b = Number(job.metadata.statistics.totalBytesProcessed); console.log(`  ${label}: dry run ${b} B (${(b / 1e6).toFixed(1)} MB)`); return b }
  const [rows] = await job.getQueryResults()
  const st = (await job.getMetadata())[0].statistics.query
  billed += Number(st?.totalBytesBilled || 0)
  console.log(`  ${label}: ${rows.length} rows, billed ${st?.totalBytesBilled} B`)
  return plain(rows)
}
async function masters() {
  const [itemMasterRows, skuMappingRows, facilityRows] = await Promise.all([q('item master', Q_ITEM), q('sku mapping', Q_MAP), q('facility master', Q_FAC)])
  return { itemMasterRows, skuMappingRows, facilityRows, asOf: new Date().toISOString() }
}
// Stock columns only (~15 MB a day); the per-day cutoff fields come from META_SELECT, so the repeated
// note text isn't read once per row.
const SNAP_SELECT = (where) => `SELECT inventory_date, ItemSkuCode, Facility, SUM(Inventory) AS Inventory, SUM(InventoryBlocked) AS InventoryBlocked,
  SUM(RtdInvt) AS RtdInvt, SUM(RawInvt) AS RawInvt, SUM(RawBlockedInvt) AS RawBlockedInvt
FROM \`${DAILY}\` WHERE ${where} GROUP BY inventory_date, ItemSkuCode, Facility`
const META_SELECT = (where) => `SELECT inventory_date, MAX(snapshot_cutoff) AS snapshot_cutoff, ANY_VALUE(cutoff_source) AS cutoff_source,
  ANY_VALUE(cutoff_note) AS cutoff_note FROM \`${DAILY}\` WHERE ${where} GROUP BY inventory_date`

// One day's page rows: rollupInventory + a zero row for every item-master SKU Health lists with no stock.
function pageRows(day, snapRows, meta, m, writeMode) {
  const { rows } = rollupInventory({ snapshotRows: snapRows, itemMasterRows: m.itemMasterRows, skuMappingRows: m.skuMappingRows, facilityRows: m.facilityRows })
  const base = { inventory_date: day, snapshot_cutoff: meta.snapshot_cutoff, cutoff_source: meta.cutoff_source, cutoff_note: meta.cutoff_note ?? null, masters_as_of: m.asOf, write_mode: writeMode }
  const out = rows.map(r => ({ ...base, facility: r.facility, location: r.location, master_sku: r.masterSku, sku: r.sku, category: r.category, sub_category: r.subCategory, rtd: r.rtd, raw: r.raw, raw_blocked: r.rawBlocked }))
  const stocked = new Set(rows.map(r => r.masterSku))
  const seen = new Set()
  for (const r of m.itemMasterRows) { // same item-master filter as generate-inv-cache.mjs / rollupInventory
    if (!r.Product_Code || norm(r.Type) === 'BUNDLE' || norm(r.Category_Name) === 'COMBO') continue
    const key = normSku(r.Product_Code), category = cleanLabel(r.Category_Name) || 'Uncategorized'
    if (category === 'Uncategorized' || stocked.has(key) || seen.has(key)) continue
    seen.add(key)
    out.push({ ...base, facility: null, location: null, master_sku: key, sku: key, category, sub_category: cleanLabel(r.Sub_category) || 'Uncategorized', rtd: 0, raw: 0, raw_blocked: 0 })
  }
  return out
}
async function loadDay(day, rows) {
  const file = join(tmpdir(), `inventory_daily_page_${day}_${process.pid}.ndjson`)
  writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n')
  try {
    const [job] = await bq.dataset(DATASET).table(`${PAGE_T}$${day.replace(/-/g, '')}`).load(file, {
      sourceFormat: 'NEWLINE_DELIMITED_JSON', writeDisposition: 'WRITE_TRUNCATE', schema: { fields: SCHEMA },
    })
    const err = job.status?.errorResult
    if (err) throw new Error(`load ${day}: ${err.message}`)
  } finally { unlinkSync(file) }
  const tot = rows.reduce((a, r) => a + r.rtd + r.raw + r.raw_blocked, 0)
  console.log(`  ${day}: loaded ${rows.length} rows, total ${N(tot)} (cutoff ${rows[0]?.snapshot_cutoff}, ${rows[0]?.cutoff_source}, ${rows[0]?.write_mode})`)
}
const byDay = rows => { const m = new Map(); for (const r of rows) { const d = String(r.inventory_date); if (!m.has(d)) m.set(d, []); m.get(d).push(r) } return m }

async function createTable() {
  const [exists] = await bq.dataset(DATASET).table(PAGE_T).exists()
  if (exists) { console.log(`${PAGE} already exists`); return }
  await bq.dataset(DATASET).createTable(PAGE_T, {
    schema: { fields: SCHEMA }, timePartitioning: { type: 'DAY', field: 'inventory_date' }, clustering: { fields: ['facility', 'master_sku'] },
    description: 'Inventory Health numbers per IST day (master SKU × facility), from inventory_daily_snapshot via rollupInventory. Written by scripts/inventory-daily-page.mjs.',
  })
  console.log(`created ${PAGE} (partitioned by inventory_date, clustered by facility, master_sku)`)
}

async function hourly() {
  const t0 = Date.now()
  const today = istDate()
  const yesterday = addDays(today, -1)
  // the partition this run's Stage 1 step just wrote: the newest cutoff in today/yesterday
  const [cur] = await q('latest snapshot partition', `SELECT * FROM (${META_SELECT(`inventory_date IN (DATE '${yesterday}', DATE '${today}')`)}) ORDER BY snapshot_cutoff DESC LIMIT 1`)
  if (!cur) fail(`no snapshot partition for ${yesterday} or ${today}`)
  const day = String(cur.inventory_date), cutMs = Date.parse(cur.snapshot_cutoff)
  if (Date.now() - cutMs > 90 * 60000) fail(`newest snapshot partition (${day}, cutoff ${cur.snapshot_cutoff}) is older than 90 min: this run's snapshot step did not write it`)
  if (day !== today && Date.now() > dayEndMs(day) + LATE_GRACE_MIN * 60000) fail(`refusing to rewrite ${day} after its day ended`)
  const [snap, m] = await Promise.all([q(`snapshot ${day}`, SNAP_SELECT(`inventory_date = DATE '${day}'`)), masters()])
  await loadDay(day, pageRows(day, snap, cur, m, 'hourly'))
  console.log(`hourly done in ${((Date.now() - t0) / 1000).toFixed(1)} s, billed ${billed} B`)
}

async function repair() {
  const h = Number(istTime(Date.now()).slice(0, 2))
  const day = opt('--day') || addDays(istDate(), -1)
  if (!opt('--day') && h > 2) { console.log(`repair: check runs only at builds 00:00–02:59 IST (now ${istTime(Date.now())} IST): nothing to do`); return }
  if (KNOWN_GAPS.has(day)) { console.log(`repair: ${day} is a known gap: nothing to do`); return }
  const [s0] = await q('snapshot cutoff', META_SELECT(`inventory_date = DATE '${day}'`))
  const s = s0 && { ...s0, c: s0.snapshot_cutoff, src: s0.cutoff_source }
  const [p] = await q('page cutoff', `SELECT MAX(snapshot_cutoff) AS c, COUNT(*) AS n FROM \`${PAGE}\` WHERE inventory_date = DATE '${day}'`)
  if (!s?.c) { console.log(`repair: no snapshot for ${day}: nothing to do (the snapshot repair/check reports it)`); return }
  const pageMissing = !p || Number(p.n) === 0
  const cutoffMoved = !pageMissing && Date.parse(p.c) !== Date.parse(s.c)
  if (!pageMissing && !cutoffMoved) { console.log(`repair: page ${day} matches its snapshot (cutoff ${s.c}, ${s.src}): nothing to do`); return }
  console.log(`repair: page ${day} ${pageMissing ? 'is missing' : `cutoff ${p.c} ≠ snapshot ${s.c} (${s.src})`} → rewriting with current masters`)
  if (has('--dry-run')) { await q(`snapshot ${day}`, SNAP_SELECT(`inventory_date = DATE '${day}'`), { dry: true }); return }
  const [snap, m] = await Promise.all([q(`snapshot ${day}`, SNAP_SELECT(`inventory_date = DATE '${day}'`)), masters()])
  await loadDay(day, pageRows(day, snap, s0, m, 'repair'))
}

async function backfill() {
  const from = opt('--from'), to = opt('--to')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) fail('--backfill needs --from YYYY-MM-DD --to YYYY-MM-DD')
  if (from < HISTORY_START) fail(`--from before ${HISTORY_START}`)
  if (to >= istDate()) fail('--to must be before today (today belongs to the hourly step)')
  const where = `inventory_date BETWEEN DATE '${from}' AND DATE '${to}'`
  // never backfill over a day the hourly step already wrote
  const hourlyDays = await q('hourly days in range', `SELECT DISTINCT inventory_date FROM \`${PAGE}\` WHERE ${where} AND write_mode = 'hourly'`).catch(e => (/Not found/.test(e.message) ? [] : Promise.reject(e)))
  if (hourlyDays.length) fail(`range includes days written by the hourly step: ${hourlyDays.map(r => r.inventory_date).join(', ')}`)
  if (has('--dry-run')) {
    await q(`snapshot ${from} → ${to}`, SNAP_SELECT(where), { dry: true })
    await q('cutoffs', META_SELECT(where), { dry: true })
    console.log('  masters: 3 SELECTs (0 B when cached, else ~10 MB each); loads into table$YYYYMMDD: free')
    return
  }
  const [snap, metas, m] = await Promise.all([q(`snapshot ${from} → ${to}`, SNAP_SELECT(where)), q('cutoffs', META_SELECT(where)), masters()])
  const days = byDay(snap)
  const meta = new Map(metas.map(r => [String(r.inventory_date), r]))
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (KNOWN_GAPS.has(d)) { console.log(`  ${d}: known gap, skipped`); continue }
    if (!days.has(d)) fail(`no snapshot rows for ${d} (not a known gap)`)
    await loadDay(d, pageRows(d, days.get(d), meta.get(d), m, 'backfill'))
  }
  console.log(`backfill done: masters_as_of ${m.asOf}, billed ${billed} B`)
}

function healthCloseCache(day) {
  // Health's last cache of the day = last commit touching inv-data-30d.json before midnight IST
  const before = new Date(dayEndMs(day)).toISOString()
  // HEALTH_CLOSE_SHA: set by the workflow (shallow CI checkout: it finds the commit through the GitHub API and fetches
  // only that one), so the 230 MB-per-commit history is not downloaded.
  const sha = process.env.HEALTH_CLOSE_SHA || execFileSync('git', ['log', 'origin/main', `--before=${before}`, '-1', '--format=%H', '--', 'public/inv-data-30d.json']).toString().trim()
  if (!sha) return null
  return { sha, json: JSON.parse(execFileSync('git', ['show', `${sha}:public/inv-data-30d.json`], { maxBuffer: 1 << 28 }).toString()) }
}

async function preview() {
  const day = opt('--day')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) fail('--preview needs --day YYYY-MM-DD')
  const W = `inventory_date = DATE '${day}'`
  const [snap, [meta], m] = await Promise.all([q(`snapshot ${day}`, SNAP_SELECT(W)), q('cutoff', META_SELECT(W)), masters()])
  if (!snap.length) fail(`no snapshot rows for ${day}`)
  const rows = pageRows(day, snap, meta, m, 'preview')
  const fac = {}
  for (const r of rows) { const k = r.facility || '(zero-stock SKUs)'; fac[k] = (fac[k] || 0) + r.rtd + r.raw + r.raw_blocked }
  console.log(`${day}: ${rows.length} rows (${rows.filter(r => !r.facility).length} zero-stock SKUs), cutoff ${rows[0].snapshot_cutoff} ${rows[0].cutoff_source}`)
  let t = 0
  for (const f of Object.keys(fac).sort()) { t += fac[f]; console.log(`  ${f} | ${N(fac[f])}`) }
  console.log(`  TOTAL | ${N(t)}   (billed ${billed} B)`)
  return rows
}

async function check() {
  const from = opt('--from') || HISTORY_START
  const today = istDate()
  const per = await q('page per day', `SELECT inventory_date AS d, COUNT(*) AS n, SUM(rtd + raw + raw_blocked) AS tot, MAX(snapshot_cutoff) AS c,
    STRING_AGG(DISTINCT write_mode) AS modes, ANY_VALUE(cutoff_source) AS src, MAX(masters_as_of) AS m,
    COUNTIF(facility = 'Vadgaon_Mobility') AS mob, COUNTIF(category IS NULL OR category = 'Uncategorized') AS uncat, COUNTIF(facility IS NULL) AS seeds
    FROM \`${PAGE}\` WHERE inventory_date >= DATE '${from}' GROUP BY 1 ORDER BY 1`)
  const snaps = await q('snapshot cutoffs', `SELECT inventory_date AS d, MAX(snapshot_cutoff) AS c FROM \`${DAILY}\` WHERE inventory_date >= DATE '${from}' GROUP BY 1`)
  const snapC = new Map(snaps.map(r => [String(r.d), Date.parse(r.c)]))
  const problems = []
  const got = new Map(per.map(r => [String(r.d), r]))
  const firstHourly = per.filter(r => String(r.modes).includes('hourly')).map(r => String(r.d)).sort()[0]
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const r = got.get(d)
    if (!r) { if (KNOWN_GAPS.has(d)) console.log(`${d}  known gap (sync down)`); else if (d === today) console.log(`${d}  (today, not written yet)`); else problems.push(`${d}: missing`); continue }
    const flags = []
    if (snapC.has(d) && Date.parse(r.c) !== snapC.get(d)) flags.push('page cutoff ≠ snapshot cutoff')
    if (String(r.modes).split(',').includes('hourly') && Date.parse(r.m) > dayEndMs(d) + LATE_GRACE_MIN * 60000) flags.push(`rewritten after its day ended (masters_as_of ${r.m})`)
    if (String(r.modes).includes('backfill') && firstHourly && d >= firstHourly) flags.push('backfilled over an hourly day')
    if (String(r.modes).includes(',')) flags.push(`mixed write modes ${r.modes}`)
    if (d < MOBILITY_FROM && Number(r.mob) > 0) flags.push('Vadgaon_Mobility before 10 Dec')
    if (Number(r.uncat) > 0) flags.push(`${r.uncat} rows outside the item master`)
    const closedEarly = r.c && Date.parse(r.c) < Date.parse(`${d}T23:00:00+05:30`)
    console.log(`${d}  rows ${r.n} (${r.seeds} zero-stock SKUs)  total ${N(r.tot)}  cutoff ${istTime(Date.parse(r.c))} IST  ${r.src}  ${r.modes}  masters ${String(r.m).slice(0, 16)}${closedEarly ? '  [closed before 23:00]' : ''}${d === today ? '  (today)' : ''}${flags.length ? '  FLAG: ' + flags.join('; ') : ''}`)
    for (const f of flags) problems.push(`${d}: ${f}`)
  }
  if (has('--health-close')) {
    const y = addDays(today, -1)
    const hc = healthCloseCache(y)
    if (!hc) problems.push(`no Health cache found for ${y}`)
    else {
      const rows = await q(`page ${y}`, `SELECT facility, master_sku, rtd, raw, raw_blocked FROM \`${PAGE}\` WHERE inventory_date = DATE '${y}' AND facility IS NOT NULL`)
      const page = new Map(rows.map(r => [`${r.master_sku}|${r.facility}`, r]))
      const cache = new Map()
      for (const s of hc.json.skus) for (const f of s.facilities || []) cache.set(`${s.skuKey || s.sku}|${f.facility}`, { rtd: f.rtdInvt, raw: f.rawInvt, raw_blocked: f.rawBlockedInvt })
      const fac = {}
      let diff = 0
      for (const k of new Set([...page.keys(), ...cache.keys()])) {
        const a = page.get(k) || { rtd: 0, raw: 0, raw_blocked: 0 }, b = cache.get(k) || { rtd: 0, raw: 0, raw_blocked: 0 }
        const f = k.split('|')[1]; const x = fac[f] || (fac[f] = [0, 0]); x[0] += a.rtd + a.raw + a.raw_blocked; x[1] += b.rtd + b.raw + b.raw_blocked
        if (['rtd', 'raw', 'raw_blocked'].some(c => Math.abs(a[c] - b[c]) > 1e-6)) diff++
      }
      console.log(`Health close ${y}: cache ${hc.sha.slice(0, 8)} asOf ${hc.json.asOf}`)
      for (const f of Object.keys(fac).sort()) console.log(`  ${f} | page ${N(fac[f][0])} | Health ${N(fac[f][1])} | diff ${N(fac[f][0] - fac[f][1])}`)
      console.log(`  master SKU × facility rows differing: ${diff}`)
      if (diff) problems.push(`${y}: ${diff} master SKU × facility rows differ from Health's close`)
    }
  }
  console.log(`bytes billed: ${billed}`)
  if (problems.length) fail(problems.join(' | '))
  console.log('check passed')
}

const t = Date.now()
try {
  if (has('--create-table')) await createTable()
  else if (has('--preview')) await preview()
  else if (has('--hourly')) await hourly()
  else if (has('--repair')) await repair()
  else if (has('--backfill')) await backfill()
  else if (has('--check')) await check()
  else { console.log('usage: --create-table | --hourly | --repair [--day D] [--dry-run] | --backfill --from D --to D [--dry-run] | --check [--from D] [--health-close]'); process.exit(1) }
} catch (e) { fail(`${e.message} (after ${((Date.now() - t) / 1000).toFixed(1)} s)`) }
