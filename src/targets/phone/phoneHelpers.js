// Pure helpers for the phone Target plan page.
import { MONTH_NAMES } from '../targetModel.js'

export const TOP_N = 5
// Top N rows shown on the card; the rest only behind "All … ›". `more` = how many are hidden.
export function topSplit(rows, n = TOP_N) {
  const a = rows || []
  return { top: a.slice(0, n), all: a, more: Math.max(0, a.length - n) }
}
export const monthShort = ym => MONTH_NAMES[Number(String(ym).slice(5)) - 1]?.slice(0, 3) || ym
export const monthLong = ym => `${MONTH_NAMES[Number(String(ym).slice(5)) - 1] || ym} ${String(ym).slice(0, 4)}`

// Where the lever button goes: [page, sub, sub2] for onOpenPage.
export const LEVER_TARGET = {
  push: { label: 'Open Ads', args: ['ads'] },
  unblock: { label: 'Open Inventory health', args: ['inventory', 'health'] },
  returns: { label: 'Open Sales', args: ['sales'] },
  recovery: { label: 'Open Sales', args: ['sales'] },
}

// One line per specific item for the lever sheet (max `limit`), plain words.
const n0p = v => Math.round(v || 0).toLocaleString('en-IN')
export function leverLines(lever, rs, limit = 8) {
  const items = lever?.items || []
  if (!items.length && lever?.id === 'push') return { lines: ['No product has enough extra stock to push.'], more: 0 }
  const lines = items.slice(0, limit).map(i => {
    if (lever.id === 'push') return `${i.subCategory || i.sku}: ${n0p(i.extra)} extra units, push ${n0p(i.units)} (${Math.round(i.doi)} days of stock)  ${rs(i.value)}`
    if (lever.id === 'unblock') return `${i.subCategory || i.sku}: free ${i.units} units (${i.transfer} transfer, ${i.raw} raw)  ${rs(i.value)}`
    if (lever.id === 'returns') return `${i.channel}: returns ${i.rate.toFixed(1)}% vs ${i.limit}% limit  ${rs(i.value)}`
    if (lever.id === 'recovery') return `${i.label}: at ${Math.round(i.pct)}% of target, ${rs(i.gap)} short`
    return String(i.label || i.sku || '')
  })
  return { lines, more: Math.max(0, items.length - limit) }
}
export const toneColor = (t, M) => (t === 'bad' ? M.down : t === 'warn' ? M.amber : M.muted)
export const barColor = (pct, M) => (pct == null ? M.g4 : pct >= 100 ? M.up : pct >= 95 ? M.amber : M.down)
export const num = { fontVariantNumeric: 'tabular-nums' }
