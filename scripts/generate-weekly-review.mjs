// Weekly review data file: writes public/weekly-review.json. No UI reads it yet (PR B).
// Runs daily in GitHub Actions (.github/workflows/weekly-review.yml), read-only.
//
// Every number comes from code the app already has, called in-process (same pattern as
// scripts/generate-alerts-phase2.mjs):
//   weeks[]     last 9 complete Mon-Sun weeks: /api/bq (full payload) per week, the P&L page's own component
//               headless for CM1 / CM2 (scripts/alerts-phase2/pnl-headless.mjs), /api/customer per week
//   lastYear[]  /api/bq phase 'fast' for the weekday-aligned week 364 days earlier
//   matured[]   last 4 matured weeks (Sunday >= 15 days before today) with the WBR modules, copied unchanged to
//               scripts/weekly-review/wbr/ (hour-exact timing, matured denominators)
//   supply      inv-data-7d.json + /api/cogs-monthly + inward-data.json + buildOos() + /api/sales-allocation
//   support     WBR support.mjs for the review week
// Each section is independent: a failure writes nulls with the error as the reason, never a guess. If a section
// fails and the previous file had a good value for the same week, it is NOT carried over (a stale number must not
// look current); the next daily run fills it in.
//
// Env: GCP_SA_KEY (or sa_key.json locally) and SUPABASE_URL (the COGS route). WEEKLY_NOW=ISO date to pin "now".
import { writeFileSync, readFileSync, appendFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import bqHandler from '../api/bq.js'
import cogsHandler from '../api/cogs-monthly.js'
import customerHandler from '../api/customer.js'
import salesAllocation from '../api/sales-allocation.js'
import { buildOos } from '../api/inventory-oos.js'
import { pnlSummaries } from './alerts-phase2/pnl-headless.mjs'
import * as ops from './weekly-review/wbr/ops.mjs'
import * as logistics from './weekly-review/wbr/logistics.mjs'
import * as returns from './weekly-review/wbr/returns.mjs'
import * as support from './weekly-review/wbr/support.mjs'
import { todayIST, nowIST, reviewWeek, maturedWeek, weeksEndingAt, lastYearWeek, label } from './weekly-review/weeks.mjs'
import { buildWeek, buildLastYear, buildMatured, buildSupport, buildSupply, fillReasons, validateFile, PNL_TABS, pnlTableMarkdown, pnlInputWarnings } from './weekly-review/assemble.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'weekly-review.json')
const NOW = process.env.WEEKLY_NOW ? new Date(process.env.WEEKLY_NOW) : new Date()
const TODAY = todayIST(NOW)
const CUTOFF = nowIST(NOW)
const N_WEEKS = 9, N_MATURED = 4

async function callHandler(handler, body) {
  return new Promise((resolve, reject) => {
    const req = { method: 'POST', body, headers: {}, query: {} }
    const res = {
      _status: 200, setHeader() { return this }, getHeader() { return undefined },
      status(c) { this._status = c; return this },
      json(p) { if (this._status >= 400) reject(new Error(JSON.stringify(p).slice(0, 300))); else resolve(p) },
      send(p) { this.json(p) }, end() { resolve(null) },
    }
    Promise.resolve(handler(req, res)).catch(reject)
  })
}
const msg = e => String(e?.message || e).slice(0, 240)
const run = async (name, fn) => {
  const t = Date.now()
  try { const r = await fn(); console.log(`weekly-review: ${name} ok (${((Date.now() - t) / 1000).toFixed(1)}s)`); return { ok: r } } catch (e) { console.error(`weekly-review: ${name} FAILED: ${msg(e)}`); return { err: msg(e) } }
}
const readJson = f => JSON.parse(readFileSync(join(ROOT, 'public', f), 'utf8'))

const review = reviewWeek(TODAY), matured = maturedWeek(TODAY)
const weeks = weeksEndingAt(review, N_WEEKS)
const maturedWeeks = weeksEndingAt(matured, N_MATURED)
console.log(`weekly-review: today ${TODAY}, review ${label(review)}, matured ${label(matured)}`)

const sources = { generatedAt: NOW.toISOString(), blocks: {}, warnings: [] }
const stamp = (block, extra = {}) => { sources.blocks[block] = { ...(sources.blocks[block] || {}), ...extra } }

// ── weeks[] ───────────────────────────────────────────────────────────────────────────────────────
const weekRecords = []
const pnlByWeek = {}
for (const w of weeks) {
  const errors = {}
  const bq = await run(`bq ${w.start}`, () => callHandler(bqHandler, { start: w.start, end: w.end }))
  if (bq.err) errors.bq = bq.err
  let pnl = null
  if (bq.ok) {
    const r = await run(`pnl ${w.start}`, () => pnlSummaries({ data: bq.ok, start: w.start, end: w.end, tabs: PNL_TABS, callHandler, cogsHandler }))
    if (r.err) errors.pnl = r.err; else { pnl = r.ok; pnlByWeek[w.start] = pnl; sources.warnings.push(...pnlInputWarnings(pnl, label(w))) }
  }
  const cu = await run(`customer ${w.start}`, () => callHandler(customerHandler, { start: w.start, end: w.end }))
  if (cu.err) errors.customer = cu.err
  weekRecords.push(buildWeek({ week: w, label: label(w), bq: bq.ok || null, pnl, customer: cu.ok || null, errors }))
  if (bq.ok) bq.ok = null // free the large payload
}
stamp('weeks', {
  start: weeks[0].start, end: review.end, computedAt: NOW.toISOString(),
  definitions: {
    d2cDiscountPct: "D2C only. The Customer tab's per-order discount % (total Discount / total Listing_Price on the Shopify order, api/customer.js discountDist), averaged over the week's D2C orders that have price data",
    flipkartGross: "Flipkart channel gross is the P&L page's own gross for the week (headless P&L); the sales payload channel total also includes estimated days for Flipkart's late reports. Falls back to the payload total only if the P&L step failed. Other channels use the payload total, which equals the page's",
  },
})

// Per-channel P&L of the review week in the Actions run summary, to lay next to the P&L page for the same dates.
{
  const table = pnlByWeek[review.start] ? pnlTableMarkdown({ label: label(review), pnl: pnlByWeek[review.start] }) : `### P&L by channel, ${label(review)}\n\nNo P&L for this week: ${weekRecords.find(x => x.start === review.start)?.error || 'source failed'}\n`
  console.log(table)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + '\n')
}

// ── lastYear[] (gross + orders only, phase 'fast') ──────────────────────────────────────────────────────
const lastYear = []
for (const w of weeks) {
  const ly = lastYearWeek(w)
  const r = await run(`lastYear ${ly.start}`, () => callHandler(bqHandler, { start: ly.start, end: ly.end, phase: 'fast' }))
  lastYear.push(buildLastYear({ week: ly, bq: r.ok || null, error: r.err }))
}
stamp('lastYear', { alignedBy: 'weekday, 364 days back', computedAt: NOW.toISOString() })

// ── matured[] (WBR modules) ────────────────────────────────────────────────────────────────────────────
const maturedRecords = []
for (const w of maturedWeeks) {
  const period = { start: w.start, end: w.end, cutoff: CUTOFF }
  const opts = { fixes: true }
  const o = await run(`wbr ops ${w.start}`, () => ops.compute(period, opts))
  const l = await run(`wbr logistics ${w.start}`, () => logistics.compute(period, opts))
  let r = { err: 'skipped: ops / logistics failed' }
  if (o.ok && l.ok) {
    const orders = { all: o.ok.OP01.value, cod: o.ok['OP01.1'].value, prepaid: o.ok['OP01.2'].value }
    r = await run(`wbr returns ${w.start}`, () => returns.compute(period, { ...opts, orders, shipments: l.ok.LG00.value }))
  }
  maturedRecords.push(buildMatured({
    week: w, label: label(w), cutoff: CUTOFF, ops: o.ok, logi: l.ok, ret: r.ok,
    errors: { ops: o.err, logistics: l.err, returns: r.err },
  }))
}
stamp('matured', { definitions: 'WBR modules (scripts/weekly-review/wbr), fixes=true, cut-off ' + CUTOFF + ' IST. byCourier: courier_partner grouped as api/logistics.js (Delhivery NDD not split), same counts and denominators as the totals. byWarehouse: pickup city of the order\'s first AWB mapped to location codes; orders with no AWB are the "No AWB" group', computedAt: NOW.toISOString() })

// ── support (review week, WBR) ─────────────────────────────────────────────────────────────────────────
let supportBlock
{
  const period = { start: review.start, end: review.end, cutoff: CUTOFF }
  const o = await run('wbr ops (review week orders)', () => ops.compute(period, { fixes: true }))
  const s = o.ok ? await run('wbr support', () => support.compute(period, { fixes: true, orders: o.ok.OP01.value })) : { err: o.err }
  supportBlock = buildSupport({ week: review, supp: s.ok || null, error: s.err })
}
stamp('support', { definitions: 'WBR support.mjs, fixes=true; WhatsApp first reply in business hours (minutes)', computedAt: NOW.toISOString() })

// ── supply ────────────────────────────────────────────────────────────────────────────────────────────
let supply
{
  const errors = {}
  let inv = null, inward = null, cogsRows = null, oos = null, products = null
  try { inv = readJson('inv-data-7d.json') } catch (e) { errors.inventory = msg(e) }
  try { inward = readJson('inward-data.json') } catch (e) { errors.inward = msg(e) }
  const now = new Date(NOW), ms = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
  const cg = await run('cogs-monthly', () => callHandler(cogsHandler, { startMonth: ms(new Date(now.getFullYear(), now.getMonth() - 6, 1)), endMonth: ms(now) }))
  if (cg.err) errors.cogs = cg.err; else cogsRows = cg.ok?.rows || null
  const oo = await run('oos', () => buildOos())
  if (oo.err) errors.oos = oo.err; else oos = oo.ok
  const pr = await run('top sellers', () => callHandler(salesAllocation, { start: review.start, end: review.end }))
  if (pr.err) errors.topSellers = pr.err; else products = pr.ok?.productSales || null
  // The inventory / inward / allocation files are written by the hourly precompute: say so when they are stale.
  for (const [name, at] of [['inv-data-7d.json', inv?.asOf], ['inward-data.json', inward?.asOf]]) {
    if (at && NOW - new Date(at) > 36 * 3600000) sources.warnings.push(`${name} is older than 36 hours (asOf ${at}); the hourly precompute may not be running`)
  }
  supply = buildSupply({ week: review, inv, cogsRows, inward, oos, products, errors })
  stamp('supply', {
    inventoryAsOf: inv?.asOf || null, avgSaleWindow: inv?.avgSaleWindow || null, inwardAsOf: inward?.asOf || null, oosAsOf: oos?.asOf || null,
    definitions: {
      stockValue: 'sum of units x latest COGS per SKU (sub-category average when the SKU has none; SKUs with neither are not valued, see stockValueCoveragePct)',
      excessValue: 'units beyond 45 days of cover (SKU DOI > 45) x COGS',
      oosLoss: 'SKUs out of stock at asOf: daily loss x min(7, days out of stock). A proxy: SKUs that were restocked during the week are not seen',
      topSellersLow: 'top 50 SKUs by revenue in the review week; per warehouse rows with DOI < 7; revenueAtRiskPerWeek = (7 - days left) x sales per day x ASP',
    },
  })
}

// ── assemble ─────────────────────────────────────────────────────────────────────────────────────────
const file = {
  asOf: NOW.toISOString(), today: TODAY,
  reviewWeek: { ...review, label: label(review) }, maturedWeek: { ...matured, label: label(matured) },
  weeks: weekRecords, lastYear, matured: maturedRecords, supply, support: supportBlock,
  sources,
}
sources.reasons = fillReasons(file)
const problems = validateFile(file)
if (problems.length) { sources.warnings.push(...problems); console.error('weekly-review: schema problems:', problems.slice(0, 10)) }
const failed = [...weekRecords, ...maturedRecords].filter(x => x.error).length
console.log(`weekly-review: ${weekRecords.length} weeks, ${maturedRecords.length} matured, ${failed} with source errors, ${Object.keys(sources.reasons).length} null fields explained`)
writeFileSync(OUT, JSON.stringify(file, null, 1))
console.log('weekly-review: wrote public/weekly-review.json')
// A schema problem is a bug in this script: fail the run so the workflow does not commit a half-formed file.
process.exit(problems.length ? 1 : 0)
