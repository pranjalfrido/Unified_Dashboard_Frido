// Who may open Inventory > Demand planning and which money columns they see. One source for the page and /api/demand-plan.
// Pure JS, no imports from the app. `tabs` = stored permission keys.
export const DEMAND_KEY = 'inventory:demand'
export const MARKETING_KEY = 'inventory:demand:marketing'
import { RULES } from './rules.js'
const has = (t, k) => Array.isArray(t) && t.includes(k)
const PNL_ANY = t => Array.isArray(t) && t.some(k => k === 'pnl' || (String(k).startsWith('pnl:') && !String(k).startsWith('pnl:product-cost')))

export function demandAccess({ isAdmin = false, tabs = null } = {}) {
  const admin = !!isAdmin
  const t = Array.isArray(tabs) ? tabs : []
  const page = admin || has(t, DEMAND_KEY)
  const mkEdit = admin || has(t, MARKETING_KEY)
  const mkView = page || mkEdit
  return {
    page,
    // Marketing plan tab: demand planners see it read-only; the marketing key (and admins) can edit. A marketing-only person sees only this tab
    // (+ the read-only summary); /api/demand-plan serves them with the same cost/CM stripping.
    marketing: { view: mkView, edit: mkEdit },
    marketingOnly: mkView && !page,
    // Privacy (r7): NOBODY gets COGS, S&D, CM2, per-unit margin Rs, unit cost, Rs-at-cost or cost estimates (the API removes them).
    // cost is therefore always false. margin = may see CM1 % on Variant balance price suggestions (P&L access, inventory:cost, admin);
    // everyone else sees only the "Margin after" badge.
    cost: false,
    margin: admin || has(t, 'inventory:cost') || PNL_ANY(t),
    admin,   // r13: blocked stock is shown to admins only (trimSummary removes it for everyone else)
  }
}

// Every payload key that holds or reveals cost / margin Rs. Removed at any depth, for EVERYONE, in the summary and in history.
export const COST_KEYS = ['unitCost', 'costFrom', 'costEstimate', 'costNote', 'orderCost', 'unitCostAfter', 'costKnown', 'noCostSkus', 'noCost', 'cogs', 'cost_price', 'costPrice', 'snd', 'sndPct']
export const MARGIN_KEYS = ['cm1PerUnit', 'cm2PerUnit', 'cm1', 'cm2', 'cm1After', 'cm2After', 'cm1Before', 'cm2Before', 'cm2Gain30', 'margin', 'marginPct', 'cm1PctAfter', 'cm1PctBefore']
const COST_TEXT = /\b(cost|cm1|cm2|margin|cogs)|S&D/i

function strip(v, drop) {
  if (Array.isArray(v)) return v.map(x => strip(x, drop))
  if (v && typeof v === 'object') {
    const o = {}
    for (const k of Object.keys(v)) if (!drop.has(k)) o[k] = strip(v[k], drop)
    return o
  }
  return v
}
const DROP = new Set([...COST_KEYS, ...MARGIN_KEYS])
export const ADMIN_ONLY_KEYS = ['blockedStock', 'blockedOnlyDays90']
const DROP_NONADMIN = new Set([...DROP, ...ADMIN_ONLY_KEYS])

// What the UI may show: cost is always false now; margin = CM1 % allowed. Reads summary.access (set by the server) or a demandAccess result.
export function moneyAllowed(source) {
  const a = source?.access ?? source ?? {}
  return { cost: false, margin: !!a.margin, any: !!a.margin }
}

const isNum = x => typeof x === 'number' && Number.isFinite(x)
export const LADDER_STEP = 0.05, LADDER_N = 13      // badge at the current price and at -5%, -10% ... -60%
const LOW_BAND = 0.05      // "Low" = CM1 within 5 points above the floor
// Server side, from the raw SKU (before stripping): the only margin-derived values the page may carry.
//   ml:     a 13-letter string of badges 'O' (OK) / 'L' (Low) / 'B' (Below floor) at the current price and at 5 % steps below it (no rupee figure, no threshold price)
//   cm1Pct: CM1 as a share of the current price (P&L users only)
export function marginView(sku, { floor = RULES.cm1Floor, cm2Min = RULES.cm2Min ?? 0, withPct = false } = {}) {
  const p0 = isNum(sku.priceNow) ? sku.priceNow : isNum(sku.asp) ? sku.asp : null
  const out = { ml: null }
  if (withPct) out.cm1Pct = null
  if (p0 == null || p0 <= 0 || !isNum(sku.cm1PerUnit) || !isNum(sku.cm2PerUnit)) return out
  let ml = ''
  for (let i = 0; i < LADDER_N; i++) {
    const p = p0 * (1 - LADDER_STEP * i), d = p - p0
    const cm1 = sku.cm1PerUnit + d, cm2 = sku.cm2PerUnit + d
    ml += cm2 < cm2Min - 1e-9 || cm1 / p < floor - 1e-9 ? 'B' : cm1 / p < floor + LOW_BAND ? 'L' : 'O'
  }
  out.ml = ml
  if (withPct) out.cm1Pct = Math.round((sku.cm1PerUnit / p0) * 1000) / 1000
  return out
}
const WORST = { O: 0, L: 1, B: 2 }, NAME = ['OK', 'Low', 'Below floor']
// 'OK' | 'Low' | 'Below floor' | null (unknown) for a price, from the server-provided badge ladder (the worse of the two steps around the price).
export function marginBadge(sku, price) {
  const ml = sku?.ml, p0 = isNum(sku?.priceNow) ? sku.priceNow : isNum(sku?.asp) ? sku.asp : null
  if (typeof ml !== 'string' || !ml || p0 == null || !isNum(price)) return null
  if (price >= p0) return NAME[WORST[ml[0]]]
  const x = (1 - price / p0) / LADDER_STEP
  if (x > ml.length - 1 + 1e-9) return 'Below floor'
  const lo = Math.floor(x + 1e-9), hi = Math.min(ml.length - 1, Math.ceil(x - 1e-9))
  return NAME[Math.max(WORST[ml[lo]], WORST[ml[hi]])]
}
// Lowest price (whole rupee, rounded up) that is still not 'Below floor' on the ladder. null = unknown; p0+1 style "none" -> returns p0 when even a 5 % cut is below the floor.
export function ladderMinPrice(sku) {
  const ml = sku?.ml, p0 = isNum(sku?.priceNow) ? sku.priceNow : isNum(sku?.asp) ? sku.asp : null
  if (typeof ml !== 'string' || !ml || p0 == null) return null
  if (ml[0] === 'B') return Math.ceil(p0)            // already below the floor: no discount
  let i = 0
  while (i + 1 < ml.length && ml[i + 1] !== 'B') i++
  return Math.ceil(p0 * (1 - LADDER_STEP * i) - 1e-9)
}

// Removes every cost / margin field from a summary (server side; the browser never gets them) and adds the allowed margin view.
export function trimSummary(summary, acc) {
  const margin = !!acc.margin
  // r13: blocked (unsellable) stock is for admins only: removed for everyone else, the browser never gets it.
  const out = strip(summary, acc.admin === true ? DROP : DROP_NONADMIN)
  if (Array.isArray(summary.skus)) out.skus = out.skus.map((s, i) => ({ ...s, ...marginView(summary.skus[i], { withPct: margin }) }))
  if (Array.isArray(out.warnings)) out.warnings = out.warnings.filter(w => !COST_TEXT.test(String(w)))
  return { ...out, access: { cost: false, margin } }
}

// Same for a product history payload (no margin view there).
export function trimHistory(history) {
  return strip(history, DROP)
}
