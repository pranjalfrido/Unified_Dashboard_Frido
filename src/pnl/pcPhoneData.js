import { C } from '../utils.js'
import { aspInfo, valueBought, units60, grossProfit60, sourceOf, groupSourceOf, whereOf } from './productCostViews.js'
import { unit, total, signedPct } from './productCostFmt.js'
import { dPct } from './pcDefs.jsx'

// Product Cost phone view: tokens and row data helpers (no components; see pcPhoneKit.jsx / pcPhone.jsx).
export const M = C.m
export const AMBER = '#b7791f', AMBER_BG = '#fdf3e1', AMBER_INK = '#6b4a12'
export const GOOD = '#2e7d4f', GOOD_BG = '#e4f3ea', BAD = '#c0392b', BAD_BG = '#fbe9e7'
export const NUMS = { fontVariantNumeric: 'tabular-nums' }
export const nSkus = n => `${(n || 0).toLocaleString('en-IN')} SKU${n === 1 ? '' : 's'}`
// Signed ₹ (gross profit can be negative): −₹1.2 L.
export const signedTotal = v => (v == null ? '—' : `${v < 0 ? '−' : ''}${total(Math.abs(v))}`)

export const pctColor = pct => (pct == null ? M.ink : pct > 0.5 ? BAD : pct >= 0.4 ? AMBER : GOOD)

// ── SKU cost items: one shape for a sub-category group and for a SKU ──────────
// Group figures come from groupStats (the laptop table's group row); SKU figures from the row (the laptop SKU row).
export const srcText = x => (x?.text ? `${x.text}${x.carried ? ' carried' : ''}` : '')
export function itemOfGroup(n, srcRange, isAll) {
  const st = n.stats
  return { id: n.key, kind: 'sub', name: n.name, cat: n.cat, n: st.n, src: isAll ? srcText(groupSourceOf(n.items, srcRange)) : '', cogs: st.avgCogs, asp: st.avgAsp, d: st.dPct, pct: st.cogsPct,
    sales: st.rev60, value: st.value, gp: st.gp60, units: st.units60, over50: st.over50, node: n }
}
export function itemOfSku(r, skus, srcRange, isAll) {
  const s = skus[r.k] || {}, a = aspInfo(s)
  return { id: r.k, kind: 'sku', name: r.k, cat: s.cat, sub: s.sub, src: isAll ? srcText(sourceOf(r, srcRange)) : '', cogs: r.cogs, asp: a?.asp ?? null, d: dPct(r), pct: a ? r.cogs / a.asp : null,
    sales: s.rev60 || 0, value: valueBought(r), gp: grossProfit60(r, s), units: units60(s), over50: a && r.cogs / a.asp > 0.5 ? 1 : 0, row: r, s }
}
// Grey lines of a SKU cost row: "N SKUs · Category · Source" (SKU: "Sub-category · Category · Source"), then
// "COGS ₹x · ASP ₹y · Δ vs prev" (no Δ when the month is partial or there is no previous cost).
export function costLines(it, { partial }) {
  const l1 = it.kind === 'sub'
    ? [nSkus(it.n), it.cat, it.src, it.over50 ? `${it.over50} > 50%` : null].filter(Boolean).join(' · ')
    : [whereOf({ sub: it.sub, cat: it.cat }), it.src].filter(Boolean).join(' · ')
  const l2 = [`COGS ${unit(it.cogs)}`, `ASP ${it.asp == null ? '—' : unit(it.asp)}`, !partial && it.d != null ? signedPct(it.d) : null].filter(Boolean).join(' · ')
  return [l1, l2]
}

export const BUILD_COLORS = { goods: M.green, duty: '#5f8f75', fc: '#9cc4ad', pack: '#c9dccf', dexp: '#d9b45a' }
// Per-unit parts of a list of SKU rows, weighted as the laptop group figures (units sold in the ASP window; equal weights
// when none of them sold), so they add up to the group's COGS / unit.
export function buildUpOf(rows, skus) {
  const anySold = rows.some(r => (aspInfo(skus[r.k])?.units || 0) > 0)
  let W = 0
  const t = { goods: 0, duty: 0, fc: 0, pack: 0, dexp: 0 }
  for (const r of rows) {
    const w = anySold ? aspInfo(skus[r.k])?.units || 0 : 1
    W += w
    t.goods += (r.rate || 0) * w; t.duty += (r.duty || 0) * w; t.fc += (r.fc ?? ((r.frt || 0) + (r.cha || 0))) * w; t.pack += (r.pack || 0) * w; t.dexp += (r.dexp || 0) * w
  }
  const bands = [...new Set(rows.map(r => r.band).filter(b => b != null))]
  const per = k => (W ? t[k] / W : 0)
  return [
    ['Goods', per('goods'), BUILD_COLORS.goods], ['Duty', per('duty'), BUILD_COLORS.duty], ['Freight + CHA', per('fc'), BUILD_COLORS.fc],
    ['Packaging', per('pack'), BUILD_COLORS.pack], [`Direct exp${bands.length === 1 ? ` ${+(bands[0] * 100).toFixed(1)}%` : ''}`, per('dexp'), BUILD_COLORS.dexp],
  ]
}
