// Overview "Top actions" without opening any page: builds public/actions-summary.json from the data files the hourly job already wrote
// to public/ (no SQL, no network, no credentials). It runs the SAME pure rule builders the pages use, on the same cache files, so the
// numbers on a card match the page it links to.
//
//   node scripts/generate-actions-summary.mjs [--public public] [--out public/actions-summary.json]
//
// Output: { asOf, generatedAt, actions: [...], coverage: { included: [page...], missing: { page: 'why' }, notes: { page: '...' } } }
//   - an action is the builder's own object (id, page, severity, problem, why, action, owner, impactInr, perm, nav) plus
//     `_from` (page key) and `_range` (what the card was computed on; carries the cache's own time when that file is old);
//     its button is reduced to a link to the page (an export button holds row functions that cannot be stored).
//   - the browser filters by `perm` on read (src/overview/desktop/useTopActions.js), so nobody sees a card for a page they cannot open.
//   - a page whose data is not in the cache (needs a request, or a browser-only transform) is listed in coverage.missing with the reason
//     and keeps its cards on its own page only.
// Each page runs in its own try/catch: one failure never blocks the file.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { rankActions } from '../src/actions/actionModel.js'
import { buildHealthActions, buildOosActions } from '../src/inventory/inventoryActionRules.js'
import { buildWebsiteActions } from '../src/inventory/websiteActionRules.js'
import { warehouseRows } from '../src/inventory/mobile/invMobileData.js'
import { buildPerfActions } from '../src/logistics/perfV2/perfActionRules.js'
import { rangeShort } from '../src/logistics/perfV2/perfFmt.js'
import { customerActionCtx, buildCustomerActions } from '../src/customer/customerActionRules.js'
import { buildReturnAnalysisActions } from '../src/sales/salesActionRules.js'
import { salesActionsFor } from '../src/sales/salesActionsFor.js'
import { buildAllocActions } from '../src/allocation/allocActionRules.js'
import { monYear } from '../src/allocation/allocData.js'

// every file this script may read (name relative to public/); a missing file just moves its page to coverage.missing
export const SOURCE_FILES = [
  'sales-data.json', 'inv-data-7d.json', 'oos-data.json', 'logistics-data-forward.json', 'logistics-data.json', 'customer-data.json',
  'return-analysis-data.json', 'alloc/overview.json', 'alloc/cost.json', 'alloc/meta.json', 'alloc/rules_fwd.json',
]

// Not computable in Node from the cache. Each keeps its cards on its own page.
export const MISSING = {
  'customer-support': 'Support tickets are read live from the support API; there is no cache file.',
  'ads': 'The Ads cards read a model the page builds in the browser (campaign status, break-even per product from the P&L snapshot); ads-data.json alone does not hold it.',
  'pnl': 'The P&L cards read margin rows the page builds in the browser from the P&L snapshot plus the COGS and S&D sheets (src/pnl financial rows); not reproduced here.',
  'pnl-product-cost': 'Product Cost facts are assembled in the browser from the cost sheet and the P&L snapshot.',
  'logistics-cost': 'The cost cards read aggregates (courier, lane, like-for-like) that the page computes in the browser from logistics-cost-data.json for the chosen months.',
  'inventory-inward': 'The Inward cards read the /api/inward answer for a chosen range; inward-data.json has a different layout.',
  'inventory-incoming': 'Late open POs come from the live purchase-order request; not in the cache.',
  'inventory-sales': 'The Sales allocation cards read flows the page derives in the browser from sales-alloc-data.json for the chosen range.',
}
const SALES_NOTE = 'Channel-drop and SKU-mover cards need the previous period\'s own sales response (a request); the Overview adds them live from its own data. This file carries the cards that need only the current period.'

const STALE_MS = 3 * 3600000 // a source older than this when the summary is built is named on its cards
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const istParts = d => { const t = new Date(d.getTime() + 330 * 60000); return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes() } }
const istDay = d => { const p = istParts(d); return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` }
const istStamp = d => { const p = istParts(d); return `${p.d} ${MON[p.m]} ${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}` }

const PAGE_LABEL = {
  'sales': 'Sales', 'inventory-health': 'Inventory Health', 'inventory-oos': 'Out-of-stock loss', 'website': 'Inventory Health', 'logistics': 'Logistics',
  'customer': 'Customer', 'sales-returns': 'Return analysis', 'courier-allocation': 'Courier allocation',
}

// An action as stored: serialisable, its button a link to the page.
export function serialiseAction(a, from, range) {
  const b = a.button
  let button = null
  if (b?.kind === 'link') button = { kind: 'link', label: b.label, nav: b.nav || a.nav || null, filters: b.filters || null }
  else if (b && (b.nav || a.nav)) button = { kind: 'link', label: `Open ${PAGE_LABEL[from] || 'the page'}`, nav: b.nav || a.nav, filters: null }
  return JSON.parse(JSON.stringify({ ...a, button, _from: from, _range: range || '' }))
}

// one file's age as a label suffix: nothing when fresh, "cache of 22 Dec 13:52" when older than STALE_MS at build time
const staleTag = (asOf, now) => {
  const t = asOf ? new Date(asOf) : null
  return t && Number.isFinite(t.getTime()) && now - t > STALE_MS ? ` · cache of ${istStamp(t)} IST` : ''
}

// the view of a { asOf, views: { key: answer } } file that ends last (the month so far), with its range
function latestView(file) {
  const best = Object.entries(file?.views || {}).map(([k, v]) => { let q = null; try { q = JSON.parse(k) } catch { /* key is not JSON */ } return { v, start: q?.start || null, end: q?.end || null } })
    .sort((a, b) => String(b.end || '').localeCompare(String(a.end || '')))[0]
  return best || null
}

// Regular-facility stock per SKU (no sidebar filters): what the Health page calls regularSkus.
const regularSkusOf = skus => (skus || []).map(s => {
  if (Array.isArray(s.facilities) && s.facilities.length) {
    const reg = s.facilities.filter(f => f.facilityType === 'Regular'), sum = k => reg.reduce((t, f) => t + (f[k] || 0), 0)
    return { ...s, totalInvt: sum('totalInvt'), rtdInvt: sum('rtdInvt'), rawInvt: sum('rawInvt'), rawBlockedInvt: sum('rawBlockedInvt') }
  }
  return s
})
const stockedOos = v => (v?.skus || []).filter(r => !r.neverInStock) // = stockedSkus() of src/inventory/oosData.js

// files = { 'sales-data.json': parsed | null, ... }. Pure: no disk, no clock except `now`.
export function buildSummary(files, { now = new Date() } = {}) {
  const f = n => files?.[n] || null
  const seen = new Set(), actions = [], included = [], missing = { ...MISSING }, notes = {}
  const today = istDay(now)
  const page = (key, run) => {
    try {
      const r = run()
      if (!r) return
      const list = rankActions(r.list || [])
      included.push(key)
      if (r.note) notes[key] = r.note
      for (const a of list) if (!seen.has(a.id)) { seen.add(a.id); actions.push(serialiseAction(a, key, r.range)) } // the Health and OOS pages share some ids: first page wins
    } catch (e) { missing[key] = `could not be computed: ${String(e?.message || e).slice(0, 120)}` }
  }
  const need = (key, why) => { if (!(key in missing)) missing[key] = why }

  const inv = f('inv-data-7d.json'), oosFile = f('oos-data.json')
  const oos = latestView(oosFile)
  const oosRows = oos?.v ? stockedOos(oos.v) : null
  const invTag = staleTag(inv?.asOf, now)

  if (!inv?.skus) { need('inventory-health', 'inv-data-7d.json is not in the cache.'); need('website', 'inv-data-7d.json is not in the cache.') } else {
    page('inventory-health', () => ({
      list: buildHealthActions({ skus: inv.skus, locations: warehouseRows(inv.locations), dead: (inv.deadStock || []).filter(r => r.category !== 'Spare Parts'), oosRows }),
      range: `snapshot ${istStamp(new Date(inv.lastSnapshotUpdated || inv.asOf))}${invTag}`,
    }))
    page('website', () => ({ list: buildWebsiteActions({ skus: regularSkusOf(inv.skus) }), range: `snapshot ${istStamp(new Date(inv.lastSnapshotUpdated || inv.asOf))}${invTag}` }))
  }
  if (!oosRows) need('inventory-oos', 'oos-data.json is not in the cache.')
  else page('inventory-oos', () => ({ list: buildOosActions({ rows: oosRows }), range: `last ${oos.v.windowDays || 180} days${staleTag(oosFile.asOf, now)}` }))

  const lg = f('logistics-data-forward.json') || f('logistics-data.json')
  if (!lg?.current) need('logistics', 'logistics-data*.json is not in the cache.')
  else page('logistics', () => ({ list: buildPerfActions(lg.current), range: `${rangeShort(lg.dateRange?.start, lg.dateRange?.end)}${staleTag(lg.asOf, now)}` }))

  const cu = latestView(f('customer-data.json'))
  if (!cu?.v) need('customer', 'customer-data.json is not in the cache.')
  else page('customer', () => ({ list: buildCustomerActions(customerActionCtx(cu.v, cu.start, cu.end, today)), range: `${cu.start} to ${cu.end}${staleTag(f('customer-data.json').asOf, now)}` }))

  const ra = latestView(f('return-analysis-data.json'))
  if (!ra?.v) need('sales-returns', 'return-analysis-data.json is not in the cache.')
  else page('sales-returns', () => ({ list: buildReturnAnalysisActions({ data: ra.v, range: ra.start && ra.end ? { start: ra.start, end: ra.end } : null }), range: `${rangeShort(ra.start, ra.end)}${staleTag(f('return-analysis-data.json').asOf, now)}` }))

  const sd = f('sales-data.json')
  if (!sd?.mtdStart) need('sales', 'sales-data.json is not in the cache.')
  else page('sales', () => ({
    list: salesActionsFor({ data: sd, filters: { start: sd.mtdStart, end: sd.mtdEnd }, prevState: null, id: 'all', inv, allowedTabs: null, today }),
    range: `${rangeShort(sd.mtdStart, sd.mtdEnd)}${staleTag(sd.asOf, now)}`, note: SALES_NOTE,
  }))

  const ov = f('alloc/overview.json'), meta = f('alloc/meta.json'), rf = f('alloc/rules_fwd.json'), cost = f('alloc/cost.json')
  if (!ov || !meta) need('courier-allocation', 'public/alloc/overview.json or meta.json is not in the cache.')
  else page('courier-allocation', () => ({
    list: buildAllocActions(cost ? { ...ov, _tiers: cost.tiers?.contract_tiers } : ov, meta, rf?.rules),
    range: `12 months to ${monYear(meta.window?.last_month)}${staleTag(meta.generated_at, now)}`,
  }))

  // the file's own time: the sales file's (the Overview compares it with this), else the oldest source used
  const stamps = [sd?.asOf, inv?.asOf, oosFile?.asOf, lg?.asOf].filter(Boolean).sort()
  return {
    asOf: sd?.asOf || stamps[0] || now.toISOString(), generatedAt: now.toISOString(),
    actions: rankActions(actions), coverage: { included, missing, notes },
  }
}

export function readFiles(publicDir) {
  const out = {}
  for (const n of SOURCE_FILES) {
    try { out[n] = JSON.parse(fs.readFileSync(path.join(publicDir, n), 'utf8')) } catch { out[n] = null }
  }
  return out
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
  const publicDir = arg('public', 'public'), out = arg('out', path.join(publicDir, 'actions-summary.json'))
  const s = buildSummary(readFiles(publicDir))
  fs.writeFileSync(out, JSON.stringify(s))
  const per = {}
  for (const a of s.actions) per[a._from] = (per[a._from] || 0) + 1
  console.log(`actions-summary: ${s.actions.length} actions (${Object.entries(per).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}), ${(fs.statSync(out).size / 1024).toFixed(1)} KB`)
  console.log(`  included: ${s.coverage.included.join(', ')}`)
  console.log(`  missing: ${Object.keys(s.coverage.missing).join(', ')}`)
}
