// Freshness of the hourly static data files (public/*.json), kept in ONE small file (public/data-status.json).
//
// Why: the hourly job used to rewrite and push every data file each run (about 273 MB, 23 files) although most of them
// differed only in noise: their `asOf` stamp, floating-point jitter in sums, row order. The job now commits a data file
// only when its content really changed (compare below). The timestamps of EVERY file, skipped or not, go into
// data-status.json on every run, and the app reads "updated / data till" from there (src/dataCache.js overlays them on a
// loaded file), so a skipped file still shows today's time and the "older than 2 hours" checks keep working.
//
// Pure module: used by the browser (dataCache.js) and by the job (scripts/commit-data-cache.mjs).

export const STATUS_FILE = 'data-status.json'
// Keys that hold a run time, not data. Looked for in the file's top-level object and in nested plain objects (not inside arrays).
export const STAMP_KEYS = ['asOf', 'generatedAt', 'd2cUnits365AsOf', 'bestWindowAsOf', 'lastSnapshotUpdated', 'heavyAsOf', 'targetsComputedAt']
const MAX_DEPTH = 3
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/
const isObj = v => v && typeof v === 'object' && !Array.isArray(v)

// { 'asOf': '...', 'cost.asOf': '...', 'views.stock.generatedAt': '...' }
export function extractStamps(json) {
  const out = {}
  const walk = (o, path, depth) => {
    if (!isObj(o) || depth > MAX_DEPTH) return
    for (const [k, v] of Object.entries(o)) {
      if (STAMP_KEYS.includes(k) && typeof v === 'string' && ISO.test(v)) out[path + k] = v
      else if (isObj(v)) walk(v, `${path}${k}.`, depth + 1)
    }
  }
  walk(json, '', 0)
  return out
}

// A copy of the object parts with the stamp fields removed; arrays are kept as they are (shared, not copied).
export function stripStamps(json) {
  const walk = (o, depth) => {
    if (!isObj(o)) return o
    const c = {}
    for (const [k, v] of Object.entries(o)) {
      if (STAMP_KEYS.includes(k) && typeof v === 'string' && ISO.test(v)) continue
      c[k] = isObj(v) && depth < MAX_DEPTH ? walk(v, depth + 1) : v
    }
    return c
  }
  return walk(json, 0)
}

// ── same content? ──
// Between two hourly builds most files differ only in noise: object key order, row order (SQL results without ORDER BY) and
// floating-point jitter in sums (2937509.873639675 vs 2937509.873639674). These are not data changes, so the compare ignores them:
// objects by key, arrays as unordered rows, numbers equal within 1e-9 (relative), whole numbers of 1,000+ within 1. Anything else (a text, a count, a rupee) is a change.
// A whole number that moved by 1 at 1,000 or more is a rounding flip of the SQL (10217 vs 10216 from 10216.5), not a change.
const numEq = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)) + 1e-9
  || (Number.isInteger(a) && Number.isInteger(b) && Math.abs(a - b) <= 1 && Math.max(Math.abs(a), Math.abs(b)) >= 1000)
// text skeleton of an element (numbers blanked, keys sorted) + its numbers rounded to 3 digits: a stable sort key for unordered arrays
function sortKey(v) {
  const nums = []
  const sk = x => {
    if (typeof x === 'number') { nums.push(Number(x.toPrecision(3))); return '#' }
    if (Array.isArray(x)) return `[${x.length}]`
    if (isObj(x)) return '{' + Object.keys(x).sort().map(k => `${k}:${sk(x[k])}`).join(',') + '}'
    return JSON.stringify(x)
  }
  return sk(v) + '|' + nums.join(',')
}
function sortedRows(arr) {
  if (arr.every(x => typeof x === 'number')) return [...arr].sort((a, b) => a - b)
  return arr.map(x => [sortKey(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(e => e[1])
}
export function equalWithin(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return numEq(a, b)
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    const x = sortedRows(a), y = sortedRows(b)
    for (let i = 0; i < x.length; i++) if (!equalWithin(x[i], y[i])) return false
    return true
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a)
    if (ka.length !== Object.keys(b).length) return false
    for (const k of ka) if (!(k in b) || !equalWithin(a[k], b[k])) return false
    return true
  }
  return a === b
}

// True when the two parsed files hold the same data apart from their stamp fields and that noise.
export const sameApartFromStamps = (a, b) => equalWithin(stripStamps(a), stripStamps(b))

// Writes the stamps of `entry` ({ path: value }) back onto a loaded file (existing paths only; nothing is created).
export function applyStamps(json, entry) {
  if (!isObj(json) || !isObj(entry)) return json
  for (const [path, v] of Object.entries(entry)) {
    const parts = path.split('.'), last = parts.pop()
    let o = json
    for (const p of parts) { o = o?.[p]; if (!isObj(o)) break }
    if (isObj(o) && last in o) o[last] = v
  }
  return json
}

// file name of a data URL: '/sales-data.json?x=1' -> 'sales-data.json'; alloc/ files keep their folder
export const statusKeyOf = url => String(url || '').split('?')[0].replace(/^\/+/, '')

// status = { generatedAt, files: { 'sales-data.json': { asOf: ... } } }
export function overlayStatus(status, url, json) {
  const entry = status?.files?.[statusKeyOf(url)]
  return entry ? applyStamps(json, entry) : json
}
