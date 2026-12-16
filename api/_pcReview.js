// Product Cost → Review & sign-off (approved by Suraj 2026-12-06; reviewers: admins + holders of REVIEW_KEY).
// Pure helpers (adjustments → calc input, review queue, sign-off snapshot / diff) plus the Supabase store the API uses
// (service role, after its own access check). Nothing here touches Tally data or the P&L: Product Cost stays a preview.
import { lineKey, correctedDate, monthsBetween, skuKey } from './_productCostCalc.js'
import { aspInfo } from '../src/pnl/productCostViews.js'

export const REVIEW_KEY = 'pnl:product-cost:review'
export const REVIEW_ACTIONS = ['review', 'approve', 'adjust', 'unadjust', 'signoff', 'reopen']
// Queue rules: a SKU-month is listed when any of these hold (or it is on a Data health list).
export const QUEUE_RULES = { moved: 0.1, asp: 0.5, pnl: 0.25, carriedMonths: 3 }
// Two levels (checked on live data 6 Dec: one flat list held 1,906 SKUs): 'check' reasons must be reviewed before a
// reviewer can sign off; 'info' reasons (COGS high vs price, no purchase for months) are listed as "Also flagged" only.
export const CHECK_CODES = ['health', 'changed', 'moved', 'pnl', 'prov']

const okMonth = m => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)
const r4 = x => (x == null ? null : Math.round(x * 10000) / 10000)
const pct0 = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))}%`
const mon = ym => { const [y, m] = String(ym).split('-'); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]} ${String(y).slice(2)}` }

// Active adjustment rows → the calculation's input (computeDomestic / computeImport / computeOverall `adj`).
export function adjFrom(rows) {
  const active = (rows || []).filter(r => !r.removed_at)
  const exclude = new Map(), product = new Map(), packaging = new Map()
  for (const a of active) {
    if (a.kind === 'exclude_line' && a.line_key) exclude.set(a.line_key, { id: a.id, reason: a.reason, by: a.created_by_email, at: a.created_at })
    if (a.kind === 'override_rate' && a.sku && Number(a.rate) > 0) {
      const m = a.sku_kind === 'packaging' ? packaging : product
      const k = skuKey(a.sku)
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(a)
    }
  }
  const stamp = (rows || []).reduce((s, r) => [s, r.created_at, r.removed_at].filter(Boolean).sort().at(-1), '')
  return { exclude, product, packaging, version: `${(rows || []).length}:${active.length}:${stamp}` }
}

// Every purchase line key in the ledgers as uploaded now: an exclusion whose key is gone was changed / removed in Tally.
export function liveLineKeys({ domesticRaw = [], packagingRaw = [], fixAt }) {
  const keys = new Set()
  for (const [ledger, raw] of [['domestic', domesticRaw], ['packaging', packagingRaw]]) {
    for (const r of raw) if (String(r.voucher_type || '').trim() === 'Purchase') keys.add(lineKey(ledger, correctedDate(r.date, r.inserted_at, fixAt), r))
  }
  return keys
}

// The review queue for one month of one source's calculation. approvals: Map(SKU key → approval row).
// prevApprovals: last month's approvals. A SKU approved last month whose COGS is unchanged (±0.5%) counts as approved
// ("carried from <month>"), so only new problems and changed numbers come back each month.
export function buildQueue({ calc, month, approvals = new Map(), prevApprovals = new Map() }) {
  const gaps = calc.gaps || {}
  const health = new Map(), pkgHealth = new Map()
  const add = (m, k, text, bulk = false) => { if (!k) return; const key = skuKey(k); if (!m.has(key)) m.set(key, []); if (!m.get(key).some(x => x.text === text)) m.get(key).push({ text, bulk }) }
  for (const x of gaps.productAsPackaging || []) add(health, x.mapsTo, `Bought in the packaging ledger: ${x.name}`)
  for (const x of gaps.pkgHighShare || []) add(health, x.sku, `Packaging ${Math.round(x.share * 100)}% of goods`)
  for (const x of gaps.rateOutliers || []) add(health, x.sku, `A purchase at ${x.ratio.toFixed(1)}× the usual rate (${x.date})`)
  for (const x of gaps.zeroDuty || []) add(health, x.sku, 'No import duty linked')
  // A packaging item bought per Kg / Roll / Box only matters for a product whose BOM uses 1+ of it (pack size not allowed
  // for); a BOM qty below 1 (e.g. label roll of 500 → 0.002) has already turned the pack rate into a per-unit cost.
  for (const x of gaps.pkgOddRate || []) add(pkgHealth, x.pkgSku, x.reason, x.ratio == null)
  for (const x of gaps.pkgMixedItems || []) add(pkgHealth, x.pkgSku, 'Two different items on one packaging SKU')
  for (const x of gaps.pkgMasterOnly || []) if (x.samePriceAs) add(pkgHealth, x.pkgSku, 'Master cost equals a product price')
  const excluded = calc._detail?.reviewExcluded || []
  const packagingFor = calc._detail?.packagingFor
  const items = []
  for (const r of calc.rows || []) {
    if (r.m !== month) continue
    const s = (calc.skus || {})[r.k] || {}
    const reasons = []
    for (const t of health.get(r.k) || []) reasons.push({ code: 'health', text: t.text })
    const bom = packagingFor ? packagingFor(r.k, month).lines : []
    for (const b of bom) for (const t of pkgHealth.get(skuKey(b.pkgSku)) || []) if (!(t.bulk && b.qty < 1)) reasons.push({ code: 'health', text: `${b.pkgSku}: ${t.text}` })
    if (r.prov) reasons.push({ code: 'prov', text: 'Import charges pending (cost provisional)' })
    if (r.prev > 0 && Math.abs(r.cogs / r.prev - 1) > QUEUE_RULES.moved) reasons.push({ code: 'moved', text: `COGS ${pct0(r.cogs / r.prev - 1)} vs ${mon(prevMonth(month))}` })
    const a = aspInfo(s)
    if (a?.asp && r.cogs / a.asp > QUEUE_RULES.asp) reasons.push({ code: 'asp', text: `COGS ${Math.round(r.cogs / a.asp * 100)}% of selling price` })
    if (r.cur > 0 && Math.abs(r.cogs / r.cur - 1) > QUEUE_RULES.pnl) reasons.push({ code: 'pnl', text: `${pct0(r.cogs / r.cur - 1)} vs P&L COGS` })
    if (r.rb === 'carried' && r.rf && monthsBetween(r.rf, month).length - 1 >= QUEUE_RULES.carriedMonths) reasons.push({ code: 'carried', text: `No purchase since ${mon(r.rf)}` })
    const adjusted = r.rb === 'override' || bom.some(b => b.basis === 'override') || excluded.some(l => l.key === r.k || bom.some(b => skuKey(b.pkgSku) === l.key))
    const same = (a, b) => a != null && Math.abs(Number(a) - b) <= Math.max(0.01, Math.abs(b) * 0.005)
    const pa = !approvals.get(r.k) && prevApprovals.get(r.k) && same(prevApprovals.get(r.k).cogs, r.cogs) ? prevApprovals.get(r.k) : null
    const ap = approvals.get(r.k) || pa
    // An approval stands while the COGS it approved is unchanged (±0.5%); a later change sends the SKU back to review.
    const changed = ap && ap.cogs != null && !same(ap.cogs, r.cogs)
    if (changed) reasons.unshift({ code: 'changed', text: `COGS changed after approval (₹${Number(ap.cogs).toFixed(2)} → ₹${r.cogs.toFixed(2)})` })
    if (!reasons.length && !ap && !adjusted) continue
    const tier = reasons.some(x => CHECK_CODES.includes(x.code)) || adjusted ? 'check' : 'info'
    items.push({ k: r.k, sub: s.sub || null, cat: s.cat || null, cogs: r.cogs, prev: r.prev ?? null, cur: r.cur ?? null, asp: a?.asp ?? null,
      rev60: s.rev60 || 0, qty60: s.qty60 || 0, rb: r.rb, lr: r.lr ?? null, reasons, adjusted, tier,
      status: ap && !changed ? 'approved' : 'open', ...(ap ? { approvedBy: ap.reviewed_by_email, approvedAt: ap.reviewed_at, note: ap.note || null, ...(pa ? { carriedFrom: pa.month } : {}) } : {}) })
  }
  const rank = x => (x.status === 'open' ? 0 : 100) + (x.tier === 'check' ? 0 : 10) + (x.reasons.some(y => y.code === 'health' || y.code === 'changed') ? 0 : 1)
  items.sort((a, b) => rank(a) - rank(b) || b.rev60 - a.rev60)
  // open = "To review" (check level, not approved): what sign-off waits for. info = "Also flagged", not approved.
  const counts = { total: items.length, open: items.filter(x => x.status === 'open' && x.tier === 'check').length, info: items.filter(x => x.status === 'open' && x.tier === 'info').length,
    approved: items.filter(x => x.status === 'approved').length, adjusted: items.filter(x => x.adjusted).length }
  return { month, items, counts }
}
// ── Packaging tab (2026-12-11): the same review at packaging-SKU level ─────────────────────────────────────────────
// Approvals are stored in the same table with sku 'PKG:<packaging SKU key>' and cogs = the packaging rate approved, so
// they can never match a product SKU (the product queue, its counts and the month sign-off are unchanged).
export const PKG_PREFIX = 'PKG:'
export const PKG_RULES = { moved: 0.1, carriedMonths: 3, masterMin: 40, highShare: 0.3 }
// tab: computePackagingTab's result (materials + _detail); gaps: the packaging Data health lists (pkgGapsOf).
export function buildPkgQueue({ tab, gaps = {}, month, approvals = new Map(), prevApprovals = new Map() }) {
  const reasonsBy = new Map()
  const add = (k, code, text) => { if (!k) return; const key = skuKey(k); if (!reasonsBy.has(key)) reasonsBy.set(key, []); if (!reasonsBy.get(key).some(x => x.text === text)) reasonsBy.get(key).push({ code, text }) }
  const minQty = new Map() // smallest BOM qty of each packaging SKU (bulk unit only matters when a product uses 1+ of it)
  for (const ls of tab._detail.bomByKey.values()) for (const l of ls) minQty.set(l.pkgKey, Math.min(minQty.get(l.pkgKey) ?? Infinity, l.qty))
  for (const x of gaps.pkgOddRate || []) add(x.pkgSku, x.ratio == null && (minQty.get(skuKey(x.pkgSku)) ?? 1) < 1 ? 'bulk' : 'health', x.reason)
  for (const x of gaps.pkgMixedItems || []) add(x.pkgSku, 'health', 'Two different items on one packaging SKU')
  for (const x of gaps.pkgNotInMaster || []) add(x.pkgSku, 'health', 'Bought, but not in the packaging master')
  for (const x of gaps.pkgMasterOnly || []) add(x.pkgSku, x.samePriceAs ? 'health' : 'master', x.samePriceAs ? `Master cost ₹${x.cost} equals a product price (${x.samePriceAs})` : `Priced from the master only (₹${x.cost}, no Tally purchase)`)
  // Used by a product whose packaging is over 30% of its goods rate: each packaging SKU on such a product's BOM.
  const high = new Map()
  for (const p of tab.products) if (p.share != null && p.share > PKG_RULES.highShare) for (const [pk] of tab.bomSets[p.set]) { if (!high.has(pk)) high.set(pk, []); high.get(pk).push(p.k) }
  for (const [pk, codes] of high) add(pk, 'share', `Used by ${codes.length} product${codes.length === 1 ? '' : 's'} with packaging > 30% of goods (${codes.slice(0, 2).join(', ')}${codes.length > 2 ? '…' : ''})`)
  const excluded = tab._detail.reviewExcluded || []
  const items = []
  for (const m of tab.materials) {
    const reasons = [...(reasonsBy.get(m.k) || [])]
    if (m.chg != null && Math.abs(m.chg) > PKG_RULES.moved) reasons.push({ code: 'moved', text: `Rate ${pct0(m.chg)} vs ${mon(prevMonth(month))} (₹${Number(m.prevRate).toFixed(2)} → ₹${Number(m.rate).toFixed(2)})` })
    if (m.src === 'ledger' && m.from && m.from < month && monthsBetween(m.from, month).length - 1 >= PKG_RULES.carriedMonths) reasons.push({ code: 'carried', text: `No purchase since ${mon(m.from)}` })
    const adjusted = m.src === 'override' || excluded.some(l => l.key === m.k)
    const same = (a, b) => a != null && b != null && Math.abs(Number(a) - b) <= Math.max(0.01, Math.abs(b) * 0.005)
    const key = PKG_PREFIX + m.k
    const pa = !approvals.get(key) && prevApprovals.get(key) && same(prevApprovals.get(key).cogs, m.rate) ? prevApprovals.get(key) : null
    const ap = approvals.get(key) || pa
    const changed = ap && ap.cogs != null && !same(ap.cogs, m.rate)
    if (changed) reasons.unshift({ code: 'changed', text: `Rate changed after approval (₹${Number(ap.cogs).toFixed(2)} → ₹${m.rate?.toFixed(2)})` })
    if (!reasons.length && !ap && !adjusted) continue
    // To review: health problems, rate moved > 10%, changed after approval, adjusted. Also flagged: no purchase for 3+ months,
    // master-only price, used by a product with packaging > 30%, a bulk unit only used below 1 per product.
    const tier = reasons.some(x => ['health', 'moved', 'changed'].includes(x.code)) || adjusted ? 'check' : 'info'
    items.push({ k: m.k, sku: m.sku, name: m.name, type: m.type, rate: m.rate, prevRate: m.prevRate, chg: m.chg, src: m.src, usedIn: m.usedIn, value: m.rangeValue ?? m.value, reasons, adjusted, tier,
      status: ap && !changed ? 'approved' : 'open', ...(ap ? { approvedBy: ap.reviewed_by_email, approvedAt: ap.reviewed_at, note: ap.note || null, ...(pa ? { carriedFrom: pa.month } : {}) } : {}) })
  }
  const rank = x => (x.status === 'open' ? 0 : 100) + (x.tier === 'check' ? 0 : 10) + (x.reasons.some(y => y.code === 'health' || y.code === 'changed') ? 0 : 1)
  items.sort((a, b) => rank(a) - rank(b) || (b.value || 0) - (a.value || 0) || String(a.sku).localeCompare(String(b.sku)))
  const counts = { total: items.length, open: items.filter(x => x.status === 'open' && x.tier === 'check').length, info: items.filter(x => x.status === 'open' && x.tier === 'info').length,
    approved: items.filter(x => x.status === 'approved').length, adjusted: items.filter(x => x.adjusted).length }
  return { month, items, counts }
}

export function prevMonth(ym) { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` }

// Sign-off snapshot: SKU key → COGS for the month. diffSnapshot: SKUs whose COGS changed since (added / removed too).
export const snapshotOf = (calc, month) => Object.fromEntries((calc.rows || []).filter(r => r.m === month).map(r => [r.k, r4(r.cogs)]))
export function diffSnapshot(snap, now) {
  const out = []
  for (const k of new Set([...Object.keys(snap || {}), ...Object.keys(now || {})])) {
    const a = snap?.[k], b = now?.[k]
    if (a == null && b == null) continue
    if (a == null || b == null || Math.abs(a - b) > Math.max(0.01, Math.abs(a) * 0.005)) out.push({ k, was: a ?? null, now: b ?? null })
  }
  return out.sort((x, y) => Math.abs((y.now || 0) - (y.was || 0)) - Math.abs((x.now || 0) - (x.was || 0)))
}

// Validation of an adjustment sent by the page. Returns { row } or { error }.
export function validateAdjustment(b) {
  const reason = String(b?.reason || '').trim()
  if (reason.length < 3) return { error: 'A reason is required' }
  if (b?.kind === 'exclude_line') {
    if (!['domestic', 'packaging'].includes(b.ledger)) return { error: 'ledger must be domestic or packaging' }
    if (typeof b.lineKey !== 'string' || b.lineKey.split('|').length !== 6 || !b.lineKey.startsWith(`${b.ledger}|`)) return { error: 'bad line key' }
    const i = b.lineInfo || {}
    return { row: { kind: 'exclude_line', ledger: b.ledger, line_key: b.lineKey, sku: b.sku ? String(b.sku) : null, sku_kind: b.ledger === 'packaging' ? 'packaging' : 'product',
      line_info: { date: i.date, voucher: i.voucher, name: i.name, vendor: i.vendor, qty: Number(i.qty) || null, value: Number(i.value) || null }, reason } }
  }
  if (b?.kind === 'override_rate') {
    const rate = Number(b.rate)
    if (!(rate > 0) || rate > 1e7) return { error: 'Rate must be a number above 0' }
    if (!['product', 'packaging'].includes(b.skuKind)) return { error: 'skuKind must be product or packaging' }
    if (!b.sku) return { error: 'sku required' }
    if (!okMonth(b.fromMonth)) return { error: 'fromMonth must be YYYY-MM' }
    if (b.toMonth != null && (!okMonth(b.toMonth) || b.toMonth < b.fromMonth)) return { error: 'toMonth must be YYYY-MM, not before fromMonth' }
    return { row: { kind: 'override_rate', sku: String(b.sku).trim(), sku_kind: b.skuKind, rate: Math.round(rate * 10000) / 10000, from_month: b.fromMonth, to_month: b.toMonth || null, reason } }
  }
  return { error: 'kind must be exclude_line or override_rate' }
}

// ── Store (Supabase, service role) ───────────────────────────────────────────────────────────────────────────────
// Tables: docs/product-cost/review-signoff.sql. RLS is on with no policies, so only the API (service role) reads / writes.
export function reviewStore(sb) {
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
  return {
    adjustments: async () => must(await sb.from('pc_review_adjustments').select('*').order('created_at', { ascending: true })),
    addAdjustment: async row => must(await sb.from('pc_review_adjustments').insert(row).select().single()),
    removeAdjustment: async (id, by) => must(await sb.from('pc_review_adjustments').update({ removed_at: new Date().toISOString(), removed_by: by.id, removed_by_email: by.email, removed_reason: by.reason }).eq('id', id).is('removed_at', null).select()),
    approvals: async month => must(await sb.from('pc_review_approvals').select('*').eq('month', month)),
    approve: async rows => must(await sb.from('pc_review_approvals').upsert(rows, { onConflict: 'month,sku' }).select()),
    unapprove: async (month, skus) => must(await sb.from('pc_review_approvals').delete().eq('month', month).in('sku', skus).select()),
    signoffs: async month => must(await sb.from('pc_review_signoffs').select('*').eq('month', month).order('signed_at', { ascending: false })),
    addSignoff: async row => must(await sb.from('pc_review_signoffs').insert(row).select().single()),
    reopen: async (id, by) => must(await sb.from('pc_review_signoffs').update({ status: 'reopened', reopened_at: new Date().toISOString(), reopened_by: by.id, reopened_by_email: by.email, reopen_reason: by.reason }).eq('id', id).eq('status', 'signed').select()),
  }
}
