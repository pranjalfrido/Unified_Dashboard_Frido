// Day-wise closing stock: production.inventory_daily_snapshot (one partition per IST day).
//
// Closing stock of a day = production.shelfwise_inventory_corrected as the LAST hourly build of that IST
// day left it. "Last build" comes from BigQuery's job history (jobs.list / jobs.get: free, no bytes billed),
// never a hard-coded clock time. snapshot_cutoff = that build's start time (the CURRENT_TIMESTAMP() its
// query saw). A day whose last build is before 23:00 IST is kept as it is; the Historical view flags it.
//
// Modes
//   --hourly                       after the hourly cache commit (precompute-inventory.yml): copy the table
//                                  just built into its IST day's partition (delete + insert, one transaction).
//                                  A later run of the same day replaces it, so the day's last run = its close.
//   --backfill --from D --to D     rebuild past days from the V5 history. Runs the hourly job's own SELECT
//                                  (refresh_inventory_snapshot_hourly.mjs --print-select, so the rules can't
//                                  drift) once per day: every (Facility, SKU, Shelf, InventoryType) key takes its latest
//                                  V5 sync that had landed by the cutoff (SYNC_LANDING_MARGIN_MIN), carried
//                                  forward across days. Staleness is measured as in the hourly job: against
//                                  the feed's latest batch landed by that day (day_feed), not the clock, so
//                                  a feed outage keeps the last good stock instead of zeroing it. Known gaps (KNOWN_GAPS) are skipped; stops if any
//                                  OTHER day in the range has no build in the job history.
//     --cutoffs-file F             use the approved per-day builds from a dry-run log instead of listing jobs
//                                  again ("YYYY-MM-DD  last build HH:MM:SS IST  (job-id, ...)" lines). Each
//                                  job's exact start (ms) is read by job id (jobs.get, free) and must match.
//   --repair [--day Y]             in the workflow: at builds 00:00-02:59 IST, rebuild YESTERDAY if (a) its
//                                  partition is missing or closed before 23:00 IST and (b) V5 has syncs after
//                                  that close, at the usual close time T, from V5 FOR SYSTEM_TIME AS OF Y+T
//                                  (exactly what had landed then). --day Y = manual repair of any day; outside
//                                  V5's time-travel window it falls back to SYNC_LANDING_MARGIN_MIN.
//   --check [--from D]             rows + cutoff + source per day (from D, default 2026-10-20, to today IST),
//                                  days closed before 23:00 IST, known gaps, and any other missing date
//                                  (error). Read-only.
//   --dry-run                      with --hourly / --backfill / --repair: print cutoffs + bytes, write nothing.
//                                  --repair --dry-run --force also goes past (a), to validate the rebuild SQL.
//
// cutoff_source: 'build' = the close is a real hourly build (backfill, --hourly); 'rebuilt' = --repair.
// cutoff_note:   per-day text for the Historical view (V3-era days, syncs left out by the margin, repairs).
//
// Writes only production.inventory_daily_snapshot.

import { BigQuery } from '@google-cloud/bigquery'
import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { pathToFileURL } from 'url'

const PROJECT = 'frido-429506'
const SNAP = `${PROJECT}.production.shelfwise_inventory_corrected`
const DAILY = `${PROJECT}.production.inventory_daily_snapshot`
const V5 = `${PROJECT}.Frido_BigQuery.Unicommerce_V5_Inventory_Shelfwise_Inventory`
const HISTORY_START = '2026-10-20'
// Days with no snapshot at all: the hourly job was down 28 Nov 16:46 IST -> 1 Dec and V5 did not sync on
// 29-30 Nov, so there is nothing to rebuild them from. Permanent gaps (decided 2026-12-11): no rows.
const KNOWN_GAPS = { '2026-11-29': 'sync down 28 Nov evening -> 1 Dec', '2026-11-30': 'sync down 28 Nov evening -> 1 Dec' }
// A V5 sync's stamp (_daton_batch_runtime) is when Daton STARTED the batch; its rows reach BigQuery later.
// Evidence: on 10 Dec a sync stamped 23:45:20 IST was not in the 23:46:10 build (the 23:57 page cache's
// newest snapshot time is 23:14:53), and since V5 became the source every :46 build has the :14 sync and
// never the :44 one. So a replay counts a sync only if it is stamped at least this long before the cutoff.
// Of the 50 backfilled days, only 27 Oct (23:28:04, 3.7 min before) and 10 Dec have a sync inside it.
const SYNC_LANDING_MARGIN_MIN = 10
// First day whose close came from a V5 build (the hourly job switched from V3 to V5 on 10 Dec, PR #139).
const V5_LIVE_FROM = '2026-12-10'
const NOTE_V3 = 'Rebuilt from V5. The Health page read V3 on this day, so this is not comparable to what Health showed then.'
const IST_MS = 330 * 60 * 1000
const BUILD_RE = /CREATE\s+OR\s+REPLACE\s+TABLE\s+`frido-429506\.production\.shelfwise_inventory_corrected`/i
const COLS = ['inventory_date', 'snapshot_cutoff', 'ItemSkuCode', 'ItemTypeName', 'Facility', 'Shelf',
  'InventoryAllocation', 'InventorySync', 'Updated', 'Inventory', 'InventoryBlocked', 'RtdInvt', 'RawInvt',
  'RawBlockedInvt', 'QuantityNotFound', 'NetVariance', 'cutoff_source', 'cutoff_note']
const DATA_COLS = COLS.slice(2, -2)

const args = process.argv.slice(2)
const flag = f => args.includes(f)
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined }
const DRY = flag('--dry-run')

const bq = new BigQuery({ projectId: PROJECT, ...(existsSync('./sa_key.json') ? { keyFilename: './sa_key.json' } : {}) })

const istDate = ms => new Date(ms + IST_MS).toISOString().slice(0, 10)
const istTime = ms => new Date(ms + IST_MS).toISOString().slice(11, 19)
const istMidnightMs = d => Date.parse(`${d}T00:00:00Z`) - IST_MS
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const todayIst = () => istDate(Date.now())
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '')
const mb = b => `${(Number(b) / 1e6).toFixed(1)} MB`
const gb = b => `${(Number(b) / 1e9).toFixed(2)} GB`
const sqlStr = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

// Successful rebuilds of shelfwise_inventory_corrected created in [minMs, maxMs).
async function listBuilds(minMs, maxMs, allUsers) {
  // No maxResults: with autoPaginate the client treats it as a cap on the TOTAL, not the page size
  // (a 3 h window holds ~6,000 project jobs; capping at 1,000 silently dropped the evening builds).
  const [jobs] = await bq.getJobs({ allUsers, projection: 'full', stateFilter: 'done', autoPaginate: true,
    minCreationTime: String(minMs), maxCreationTime: String(maxMs) })
  return jobs.map(j => j.metadata)
    .filter(m => !m.status?.errorResult && BUILD_RE.test(m.configuration?.query?.query || ''))
    .map(m => ({ id: m.id, start: Number(m.statistics.startTime), end: Number(m.statistics.endTime),
      by: m.user_email || m.principal_subject || '' }))
}

// Last build of one IST day: search back from midnight (23:00-24:00, 21:00-23:00, then the rest of the
// day), so the usual case lists one hour of jobs. Builds are listed by creation time; the day is by start.
async function lastBuildOfDay(d) {
  const end = istMidnightMs(addDays(d, 1)), H = 3600000
  const pick = bs => bs.filter(b => istDate(b.start) === d).sort((a, b) => b.start - a.start)[0]
  for (const [a, b] of [[end - H, end], [end - 3 * H, end - H], [istMidnightMs(d), end - 3 * H]]) {
    const hit = pick(await listBuilds(a, b, true))
    if (hit) return hit
  }
  return null
}

// The build that produced the current shelfwise_inventory_corrected: its last-modified time (one free
// metadata call) pins it, then only 3 minutes of this account's jobs are listed (listing 3 h took ~80 s).
async function currentBuild() {
  const [tmeta] = await bq.dataset('production').table('shelfwise_inventory_corrected').getMetadata()
  const lm = Number(tmeta.lastModifiedTime)
  if (Date.now() - lm > 90 * 60000) throw new Error(`shelfwise_inventory_corrected last modified ${new Date(lm).toISOString()}, over 90 min ago`)
  const b = (await listBuilds(lm - 3 * 60000, lm + 5000, false))
    .filter(x => Math.abs(x.end - lm) <= 60000).sort((x, y) => y.start - x.start)[0]
  if (!b) throw new Error(`no build job of this account found for the table version modified at ${new Date(lm).toISOString()}`)
  return b
}

// Approved cutoffs from a dry-run log: day -> build, exact start re-read by job id (free) and checked.
async function buildsFromFile(file) {
  const out = new Map()
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^(\d{4}-\d{2}-\d{2})\s+last build (\d\d:\d\d:\d\d) IST.*?\(([0-9a-f-]{36}),/)
    if (!m) continue
    const [, d, hms, id] = m
    const [meta] = await bq.job(id, { location: 'asia-south1' }).getMetadata()
    const start = Number(meta.statistics.startTime)
    if (meta.status?.errorResult || !BUILD_RE.test(meta.configuration?.query?.query || ''))
      throw new Error(`${d}: job ${id} is not a successful build of shelfwise_inventory_corrected`)
    if (istDate(start) !== d || istTime(start) !== hms)
      throw new Error(`${d}: job ${id} started ${istDate(start)} ${istTime(start)} IST, file says ${hms}`)
    out.set(d, { id, start, end: Number(meta.statistics.endTime), by: meta.user_email || '' })
  }
  if (!out.size) throw new Error(`no "last build" lines in ${file}`)
  return out
}

async function dryBytes(query) {
  const [job] = await bq.createQueryJob({ query, dryRun: true })
  return job.metadata.statistics.totalBytesProcessed
}

async function runScript(script) {
  const [job] = await bq.createQueryJob({ query: script })
  await job.getQueryResults()
  const [meta] = await job.getMetadata()
  return { id: job.id, billed: meta.statistics.query?.totalBytesBilled ?? meta.statistics.totalBytesBilled ?? 0 }
}

// ---- replay SELECT: the hourly SELECT, one output row set per day ----
// days: [{ d, cutoffUs, extra? }] in date order (may skip known gaps).
// marginMin: syncs stamped within this many minutes of a cutoff are treated as not landed yet.
// asOfUs: read V5 FOR SYSTEM_TIME AS OF this instant (exactly what had landed; use marginMin 0 with it).
export function dailySelect(days, { source, marginMin, asOfUs = null }) {
  let s = execFileSync(process.execPath, ['scripts/refresh_inventory_snapshot_hourly.mjs', '--print-select'], { encoding: 'utf8' })
  s = s.replace(/\r\n/g, '\n')
  const must = (re, what) => { if (!re.test(s)) throw new Error(`hourly SELECT changed shape: ${what} not found`) }
  const marginUs = marginMin * 60 * 1e6
  if (asOfUs) {
    must(new RegExp('FROM `' + V5.replace(/\./g, '\\.') + '`\\n'), 'V5 FROM line')
    s = s.replace('FROM `' + V5 + '`\n', 'FROM `' + V5 + '` FOR SYSTEM_TIME AS OF TIMESTAMP_MICROS(' + asOfUs + ')\n')
  }
  // A sync counts for a day if it landed by that day's cutoff: stamped <= cutoff - margin.
  const landed = x => x.cutoffUs - marginUs
  const lastLanded = `TIMESTAMP_MICROS(${landed(days[days.length - 1])})`
  // Bucket = the first listed day whose landed-by time is at or after the sync (RANGE_BUCKET over +1 us).
  // Bucket 0 = the first day, including every earlier sync, so keys last seen before it carry in. The day
  // list can skip known gaps, so the bucket indexes the list rather than counting calendar days.
  const bounds = days.map(x => `${landed(x) + 1}`).join(', ')
  const daysCte = `days AS (SELECT * FROM UNNEST([${days.map(x =>
    `STRUCT(DATE '${x.d}' AS d, TIMESTAMP_MICROS(${x.cutoffUs}) AS cutoff, ${x.extra ? sqlStr(x.extra) : 'CAST(NULL AS STRING)'} AS extra)`).join(',\n  ')}])),`
  // the hourly feed CTE (one latest batch for the whole run) becomes day_feed (the latest batch landed by each day)
  const feedCte = /-- the feed's own latest batch[^\n]*\nfeed AS \(SELECT MAX\(batch_ts\) AS feed_ts FROM base\),\n/
  must(feedCte, 'feed CTE')
  s = s.replace(feedCte, '')
  const latest = /latest_ts_per_key AS \([\s\S]*?\n\),\n/
  must(latest, 'latest_ts_per_key')
  s = s.replace(latest, `${daysCte}
key_day AS (   -- each key's last landed sync per day bucket
  SELECT Facility, ItemTypeSKUCode, Shelf, InventoryType,
    [${days.map(x => `DATE '${x.d}'`).join(', ')}][OFFSET(RANGE_BUCKET(UNIX_MICROS(batch_ts), [${bounds}]))] AS bd,
    MAX(batch_ts) AS day_ts
  FROM base WHERE batch_ts <= ${lastLanded} GROUP BY 1,2,3,4,5
),
keys AS (SELECT Facility, ItemTypeSKUCode, Shelf, InventoryType, MIN(bd) AS born FROM key_day GROUP BY 1,2,3,4),
grid AS (      -- every key x every day from the day it first appears
  SELECT k.Facility, k.ItemTypeSKUCode, k.Shelf, k.InventoryType, d.d, d.cutoff
  FROM keys k CROSS JOIN days d WHERE k.born <= d.d
),
latest_ts_per_key AS (
  SELECT g.Facility, g.ItemTypeSKUCode, g.Shelf, g.InventoryType, g.d, g.cutoff,
    LAST_VALUE(kd.day_ts IGNORE NULLS) OVER (PARTITION BY g.Facility, g.ItemTypeSKUCode, g.Shelf, g.InventoryType ORDER BY g.d
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS max_ts
  FROM grid g LEFT JOIN key_day kd
    ON kd.Facility = g.Facility AND kd.ItemTypeSKUCode = g.ItemTypeSKUCode AND kd.Shelf = g.Shelf
    AND kd.InventoryType = g.InventoryType AND kd.bd = g.d
),
day_feed AS (  -- the feed's latest batch landed by each day: staleness is measured against this, not the cutoff clock
  SELECT d, MAX(max_ts) AS feed_ts FROM latest_ts_per_key GROUP BY d
),
bts AS (SELECT DISTINCT batch_ts FROM base WHERE batch_ts <= TIMESTAMP_MICROS(${days[days.length - 1].cutoffUs})),
left_out AS (  -- syncs stamped inside the landing margin of a day's cutoff (not counted for that day)
  SELECT dd.d, STRING_AGG(CONCAT(FORMAT_TIMESTAMP('%H:%M:%S', b.batch_ts, 'Asia/Kolkata'), ' IST (',
      FORMAT('%.1f', TIMESTAMP_DIFF(dd.cutoff, b.batch_ts, MILLISECOND) / 60000), ' min before the build)'), ', ' ORDER BY b.batch_ts) AS syncs
  FROM days dd CROSS JOIN bts b
  WHERE b.batch_ts > TIMESTAMP_SUB(dd.cutoff, INTERVAL ${marginMin * 60} SECOND) AND b.batch_ts <= dd.cutoff
  GROUP BY dd.d
),
notes AS (
  SELECT dd.d, NULLIF(ARRAY_TO_STRING(ARRAY_CONCAT(
      IF(dd.d < DATE '${V5_LIVE_FROM}', [${sqlStr(NOTE_V3)}], ARRAY<STRING>[]),
      IF(dd.extra IS NULL, ARRAY<STRING>[], [dd.extra]),
      IF(lo.syncs IS NULL, ARRAY<STRING>[], [CONCAT('Excludes V5 sync(s) stamped ', lo.syncs,
        ': within the ${marginMin}-min landing margin, so treated as not yet in BigQuery when the build ran.')])
    ), ' '), '') AS note
  FROM days dd LEFT JOIN left_out lo USING (d)
),
`)
  const rl = 'b.InventoryAllocation, b.InventorySync,\n    SUM(b.Quantity)'
  must(new RegExp(rl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'raw_latest select')
  s = s.replace(rl, 'b.InventoryAllocation, b.InventorySync, t.d, t.cutoff,\n    SUM(b.Quantity)')
  s = s.replace(/GROUP BY b\.Facility, b\.ItemTypeSKUCode, b\.ItemTypeName, b\.Shelf, b\.InventoryType,\n\s*b\.InventoryAllocation, b\.InventorySync, t\.max_ts/, m => m + ', t.d, t.cutoff')
  must(/t\.max_ts, t\.d, t\.cutoff/, 'raw_latest group by')
  s = s.replace('InventoryAllocation, InventorySync, last_seen_ts,\n    CASE', 'InventoryAllocation, InventorySync, last_seen_ts, d,\n    CASE')
  must(/last_seen_ts, d,\n/, 'corrected select')
  const stale = 'TIMESTAMP_DIFF(feed_ts, last_seen_ts, HOUR)'
  const n = s.split(stale).length - 1
  if (n !== 3) throw new Error(`expected 3 staleness checks (against feed_ts) in the hourly SELECT, found ${n}`)
  if (s.includes('CURRENT_TIMESTAMP()')) throw new Error('hourly SELECT has a CURRENT_TIMESTAMP()')
  s = s.replace('END AS pack_qty\n  FROM raw_latest CROSS JOIN feed\n', 'END AS pack_qty, cutoff\n  FROM raw_latest JOIN day_feed USING (d)\n')
  must(/pack_qty, cutoff\n  FROM raw_latest JOIN day_feed USING \(d\)\n/, 'cutoff + day_feed into corrected')
  s = s.replace('SELECT\n  ItemTypeSKUCode AS ItemSkuCode,', 'SELECT\n  d AS inventory_date,\n  MAX(cutoff) AS snapshot_cutoff,\n  ANY_VALUE(note) AS cutoff_note,\n  ItemTypeSKUCode AS ItemSkuCode,')
  must(/d AS inventory_date/, 'final select')
  s = s.replace('FROM corrected\nGROUP BY ItemTypeSKUCode, ItemTypeName, Facility, Shelf, InventoryAllocation, InventorySync',
    'FROM corrected LEFT JOIN notes USING (d)\nGROUP BY d, ItemTypeSKUCode, ItemTypeName, Facility, Shelf, InventoryAllocation, InventorySync')
  must(/GROUP BY d, ItemTypeSKUCode/, 'final group by')
  return `SELECT inventory_date, snapshot_cutoff, ${DATA_COLS.join(', ')}, ${sqlStr(source)} AS cutoff_source, cutoff_note FROM (\n${s.trim()}\n)`
}

const writeDays = (from, to, sel) => `BEGIN TRANSACTION;
DELETE FROM \`${DAILY}\` WHERE inventory_date BETWEEN DATE '${from}' AND DATE '${to}';
INSERT INTO \`${DAILY}\` (${COLS.join(', ')})
${sel};
COMMIT TRANSACTION;`

async function backfill() {
  const from = opt('--from'), to = opt('--to')
  if (!isDate(from) || !isDate(to) || from > to) throw new Error('--backfill needs --from YYYY-MM-DD --to YYYY-MM-DD')
  if (from < HISTORY_START) throw new Error(`history starts ${HISTORY_START}`)
  if (to >= todayIst()) throw new Error(`--to must be before today (${todayIst()} IST); the hourly step writes today`)

  const fileBuilds = opt('--cutoffs-file') ? await buildsFromFile(opt('--cutoffs-file')) : null
  const days = [], missing = [], gaps = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (KNOWN_GAPS[d]) { gaps.push(d); console.log(`${d}  known gap (${KNOWN_GAPS[d]}) -- skipped`); continue }
    const b = fileBuilds ? fileBuilds.get(d) : await lastBuildOfDay(d)
    if (!b) { missing.push(d); console.log(`${d}  NO BUILD FOUND`); continue }
    days.push({ d, cutoffUs: b.start * 1000, ...b })
    console.log(`${d}  last build ${istTime(b.start)} IST${istTime(b.start) < '23:00:00' ? '  << closed before 23:00' : ''}  (${b.id.split('.').pop()}, ${b.by})`)
  }
  console.log(`\n${days.length} days with a build, ${gaps.length} known gaps skipped, ${missing.length} missing.`)
  const early = days.filter(x => istTime(x.start) < '23:00:00')
  console.log(`Closed before 23:00 IST: ${early.length ? early.map(x => `${x.d} ${istTime(x.start)}`).join(', ') : 'none'}`)
  if (missing.length) throw new Error(`no build found for: ${missing.join(', ')} -- stopping, nothing written`)

  const sel = dailySelect(days, { source: 'build', marginMin: SYNC_LANDING_MARGIN_MIN })
  const bytes = await dryBytes(sel)
  console.log(`SELECT dry run: ${gb(bytes)} (${bytes} bytes), landing margin ${SYNC_LANDING_MARGIN_MIN} min. DELETE of whole partitions: metadata only.`)
  if (DRY) { console.log('--dry-run: nothing written.'); return }
  const r = await runScript(writeDays(from, to, sel))
  console.log(`Written ${from} -> ${to}. Job ${r.id}, billed ${gb(r.billed)} (${r.billed} bytes)`)
}

async function hourly() {
  const now = Date.now()
  const lap = label => console.log(`  [${((Date.now() - now) / 1000).toFixed(1)} s] ${label}`)
  const b = await currentBuild()
  lap('build found + table checked')
  const day = istDate(b.start)
  console.log(`Build ${b.id} started ${new Date(b.start).toISOString()} (${istTime(b.start)} IST) -> partition ${day}`)

  const [cur] = await bq.query({ query: `SELECT MAX(snapshot_cutoff) AS c FROM \`${DAILY}\` WHERE inventory_date = DATE '${day}'` })
  const have = cur[0]?.c ? Date.parse(cur[0].c.value) : null
  lap('partition cutoff read')
  if (have && have >= b.start) { console.log(`Partition ${day} already has cutoff ${new Date(have).toISOString()} -- nothing to do`); return }

  const sel = `SELECT DATE '${day}', TIMESTAMP_MILLIS(${b.start}), ${DATA_COLS.join(', ')}, 'build', CAST(NULL AS STRING) FROM \`${SNAP}\``
  console.log(`INSERT dry run: ${mb(await dryBytes(sel))}`)
  lap('insert dry run')
  if (DRY) { console.log('--dry-run: nothing written.'); return }
  await runScript(writeDays(day, day, sel))
  const [n] = await bq.query({ query: `SELECT COUNT(*) AS n, SUM(Inventory) AS inv FROM \`${DAILY}\` WHERE inventory_date = DATE '${day}'` })
  console.log(`Written partition ${day}: ${n[0].n} rows, Inventory ${n[0].inv}`)
  lap('written + counted')
}

async function repair() {
  let Y = opt('--day')
  if (Y) {
    if (!isDate(Y)) throw new Error('--day needs YYYY-MM-DD')
  } else {
    const b = await currentBuild()
    const h = istTime(b.start).slice(0, 2)
    if (!['00', '01', '02'].includes(h)) { console.log(`Repair: this run's build is ${istTime(b.start)} IST; the check runs only at builds 00:00-02:59 IST -- nothing to do`); return }
    Y = addDays(istDate(b.start), -1)
  }
  if (Y < HISTORY_START || Y >= todayIst()) throw new Error(`repair day ${Y} must be between ${HISTORY_START} and yesterday`)
  if (KNOWN_GAPS[Y]) { console.log(`Repair: ${Y} is a known gap (${KNOWN_GAPS[Y]}) -- nothing to do`); return }

  // (a) missing, or closed before 23:00 IST? (one partition, a few KB)
  const [cur] = await bq.query({ query: `SELECT MAX(snapshot_cutoff) AS c, STRING_AGG(DISTINCT cutoff_source) AS src FROM \`${DAILY}\` WHERE inventory_date = DATE '${Y}'` })
  const L = cur[0]?.c ? Date.parse(cur[0].c.value) : null
  if (L && istTime(L) >= '23:00:00') {
    if (DRY && flag('--force')) console.log(`Repair (a) false (${Y} closed ${istTime(L)} IST) -- continuing only because of --dry-run --force`)
    else { console.log(`Repair (a) false: ${Y} closed at ${istTime(L)} IST (source ${cur[0].src}) -- nothing to do`); return }
  } else console.log(`Repair (a) true: ${Y} ${L ? `closed at ${istTime(L)} IST (source ${cur[0].src})` : 'has no partition'}`)

  // usual close T = median close time of the last 7 full closes (>= 23:00 IST) before Y (a few KB)
  const [recent] = await bq.query({ query: `SELECT inventory_date AS d, MAX(snapshot_cutoff) AS c FROM \`${DAILY}\`
    WHERE inventory_date BETWEEN DATE '${addDays(Y, -14)}' AND DATE '${addDays(Y, -1)}' GROUP BY 1 ORDER BY 1 DESC` })
  const secs = recent.map(r => Date.parse(r.c.value)).filter(c => istTime(c) >= '23:00:00').slice(0, 7)
    .map(c => (c - istMidnightMs(istDate(c))) / 1000).sort((a, b) => a - b)
  if (!secs.length) throw new Error(`no full close (>= 23:00 IST) in the 14 days before ${Y} to take the usual close time from`)
  const T = secs[Math.floor(secs.length / 2)]
  const target = istMidnightMs(Y) + Math.round(T * 1000)
  const [ds] = await bq.dataset('Frido_BigQuery').getMetadata()
  const ttHours = Number(ds.maxTimeTravelHours || 168)
  const asOf = Date.now() - target < (ttHours - 1) * 3600000      // 1 h safety inside the window
  console.log(`Usual close T = ${istTime(target)} IST (median of ${secs.length} recent closes). Target ${Y} ${istTime(target)} IST; ` +
    (asOf ? `inside V5's ${ttHours} h time-travel window: FOR SYSTEM_TIME AS OF the target.` : `outside the ${ttHours} h window: ${SYNC_LANDING_MARGIN_MIN}-min landing margin.`))

  // (b) any V5 sync after the day's close (or since midnight if missing), up to the target? (~2 GB)
  const lower = L ?? istMidnightMs(Y)
  const upper = asOf ? target : target - SYNC_LANDING_MARGIN_MIN * 60000
  const qb = `SELECT COUNT(DISTINCT _daton_batch_runtime) AS n, CAST(MAX(_daton_batch_runtime) AS INT64) AS last
    FROM \`${V5}\`${asOf ? ` FOR SYSTEM_TIME AS OF TIMESTAMP_MILLIS(${target})` : ''}
    WHERE _daton_batch_runtime > ${lower} AND _daton_batch_runtime <= ${upper}`
  console.log(`Repair (b) query: ${gb(await dryBytes(qb))}`)
  if (DRY) console.log('--dry-run: (b) not run; assuming true to show the rebuild cost.')
  else {
    const [rb] = await bq.query({ query: qb })
    if (!Number(rb[0].n)) { console.log(`Repair (b) false: no V5 sync between ${istTime(lower)} and ${istTime(upper)} IST on ${Y} -- nothing to rebuild`); return }
    console.log(`Repair (b) true: ${rb[0].n} V5 sync(s), last stamped ${istTime(Number(rb[0].last))} IST`)
  }

  const note = `Repaired the next day: rebuilt from V5 as it stood at ${istTime(target).slice(0, 5)} IST (the usual close), because the day's last hourly build ${L ? `was at ${istTime(L).slice(0, 5)} IST` : 'was missing'}.`
  const sel = dailySelect([{ d: Y, cutoffUs: target * 1000, extra: note }],
    asOf ? { source: 'rebuilt', marginMin: 0, asOfUs: target * 1000 } : { source: 'rebuilt', marginMin: SYNC_LANDING_MARGIN_MIN })
  console.log(`Rebuild SELECT dry run: ${gb(await dryBytes(sel))}`)
  if (DRY) { console.log('--dry-run: nothing written.'); return }
  const r = await runScript(writeDays(Y, Y, sel))
  console.log(`Repaired ${Y} (cutoff ${istTime(target)} IST, source rebuilt). Job ${r.id}, billed ${gb(r.billed)} (${r.billed} bytes)`)
}

async function check() {
  const from = opt('--from') || HISTORY_START, to = todayIst()
  const [tmeta] = await bq.dataset('production').table('inventory_daily_snapshot').getMetadata()
  const has = name => tmeta.schema.fields.some(f => f.name === name)
  const [rows] = await bq.query({ query: `SELECT inventory_date AS d, COUNT(*) AS n, MAX(snapshot_cutoff) AS c,
    COUNT(DISTINCT snapshot_cutoff) AS nc${has('cutoff_source') ? ', STRING_AGG(DISTINCT cutoff_source) AS src' : ''}${has('cutoff_note') ? ', ANY_VALUE(cutoff_note) AS note' : ''}
    FROM \`${DAILY}\` WHERE inventory_date >= DATE '${from}' GROUP BY 1 ORDER BY 1` })
  const have = new Map(rows.map(r => [r.d.value, r]))
  const missing = [], gaps = [], early = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = have.get(d)
    if (!r) {
      if (KNOWN_GAPS[d]) { gaps.push(d); console.log(`${d}  known gap: ${KNOWN_GAPS[d]}`) }
      else if (d === to) console.log(`${d}  today: not written yet (the hourly step writes it after its first run of the day)`)
      else { missing.push(d); console.log(`${d}  MISSING`) }
      continue
    }
    const t = istTime(Date.parse(r.c.value))
    if (d < to && t < '23:00:00') early.push(`${d} ${t}`)
    const note = r.note ? `  note: ${r.note === NOTE_V3 ? '[V3-era]' : r.note.replace(NOTE_V3, '[V3-era]')}` : ''
    console.log(`${d}  rows ${String(r.n).padStart(7)}  cutoff ${t} IST${r.src ? `  source ${r.src}` : ''}${r.nc > 1 ? `  (${r.nc} cutoffs!)` : ''}${d < to && t < '23:00:00' ? '  << closed before 23:00' : ''}${d === to ? '  (today, not closed yet)' : ''}${KNOWN_GAPS[d] ? '  (listed as a known gap but HAS rows)' : ''}${note}`)
  }
  console.log(`\nClosed before 23:00 IST: ${early.join(', ') || 'none'}`)
  console.log(`Known gaps (not errors): ${gaps.map(d => `${d} (${KNOWN_GAPS[d]})`).join(', ') || 'none'}`)
  if (missing.length) { console.error(`::error title=inventory_daily_snapshot::MISSING DATES (${missing.length}): ${missing.join(', ')}`); process.exitCode = 1 }
  else console.log(`No unexpected missing dates ${from} -> ${to}.`)
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) try {
  if (flag('--hourly')) await hourly()
  else if (flag('--backfill')) await backfill()
  else if (flag('--repair')) await repair()
  else if (flag('--check')) await check()
  else throw new Error('use --hourly, --backfill --from D --to D [--cutoffs-file F], --repair [--day Y], or --check [--from D]  (add --dry-run to write nothing)')
} catch (e) {
  console.error(`::error title=inventory_daily_snapshot::${e.message}`)
  process.exit(1)
}
