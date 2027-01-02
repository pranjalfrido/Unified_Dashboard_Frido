// r15: ONE shared rate choice + rate resolver for the whole Demand planning page (single source of truth for Now / Normal / Best 7-15-30 / Forecast / Custom).
// choice = { method: 'forecast'|'now'|'normal'|'best'|'custom', window: 7|15|30, excludeSale: bool, custom: { product: {[productKey]: unitsPerDay}, sku: {[sku]: unitsPerDay} } }
// Stored inside plan controls (controls.method, controls.bw, controls.xs, productOverrides[key].customTotal, overrides[sku].customRate) so every planSku() call follows it;
// choiceOf(controls) / withChoice(controls, choice) convert both ways. The generator payload carries per SKU bestW / bestWx {d7,d15,d30:{rate,start,end,days}}, bestEst.
export const BEST_WINDOWS = [7, 15, 30]
export const RATE_METHODS = ['forecast', 'now', 'normal', 'best', 'custom']
export const DEFAULT_METHOD = 'forecast'
export const DEFAULT_WINDOW = 30
export const BEST_INFO = 'Best = highest average daily sale in any 7/15/30-day window in the last 12 months (in-stock days only). Pick the window size; you can also type your own rate.'

export const defaultChoice = () => ({ method: DEFAULT_METHOD, window: DEFAULT_WINDOW, excludeSale: false, custom: { product: {}, sku: {} } })
const okWin = w => (BEST_WINDOWS.includes(Number(w)) ? Number(w) : DEFAULT_WINDOW)
const okNum = v => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : null)

export function isDefault(choice) {
  const c = choice || defaultChoice()
  return c.method === DEFAULT_METHOD && !Object.keys(c.custom?.product || {}).length && !Object.keys(c.custom?.sku || {}).length && (c.method !== 'best' || (c.window === DEFAULT_WINDOW && !c.excludeSale))
}
// window and exclude-sale are only "a choice" while Best is in play; keep them visible in the label when they differ from the default anyway
export function planningLabel(choice) {
  const c = choice || defaultChoice()
  const nProd = Object.keys(c.custom?.product || {}).length, nSku = Object.keys(c.custom?.sku || {}).length
  const base = c.method === 'best' ? `Best ${c.window}-day${c.excludeSale ? ' (sale days excluded)' : ''}` : c.method === 'custom' ? '× Forecast' : c.method.charAt(0).toUpperCase() + c.method.slice(1)
  const extra = c.method !== 'custom' && (nProd || nSku) ? ` + custom rate on ${[nProd ? `${nProd} product${nProd > 1 ? 's' : ''}` : '', nSku ? `${nSku} SKU${nSku > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}` : ''
  return `Planning at: ${base} (your choice)${extra} · Reset to Forecast`
}
// r18 laptop chip: 'Forecast · 1 custom rate' (shown only when something differs from the default; null otherwise). rateEdits = per-row rate overrides edited in the Order planner.
export function planningChipText(choice, rateEdits = 0) {
  const c = choice || defaultChoice()
  const nCustom = Object.keys(c.custom?.product || {}).length + Object.keys(c.custom?.sku || {}).length + (rateEdits || 0)
  if (isDefault(c) && !rateEdits) return null
  const base = c.method === 'best' ? `Best ${c.window}d${c.excludeSale ? ' · no sale days' : ''}` : c.method === 'custom' ? '× Forecast' : c.method.charAt(0).toUpperCase() + c.method.slice(1)
  return `${[base, ...(nCustom ? [`${nCustom} custom rate${nCustom > 1 ? 's' : ''}`] : [])].join(' · ')} · `
}
export const showPlanningLabel = choice => !isDefault(choice)

// ── Best window of one SKU / product entry (payload bestW / bestWx) ──
export function bestWindowOf(entry, window = DEFAULT_WINDOW, excludeSale = false) {
  const src = excludeSale ? entry?.bestWx : entry?.bestW
  const w = src?.[`d${okWin(window)}`]
  if (w && Number.isFinite(Number(w.rate))) return { rate: Number(w.rate), start: w.start ?? null, end: w.end ?? null, days: w.days ?? null, window: okWin(window) }
  return null
}
// all three for the small line under the Best card: [{window:7, rate}, ...]
export const bestAll = (entry, excludeSale = false) => BEST_WINDOWS.map(w => ({ window: w, ...(bestWindowOf(entry, w, excludeSale) || { rate: null, start: null, end: null, days: null }) }))

// share of a product's rate that one SKU takes when the product total is typed: Normal-rate share (fallback Forecast, then equal), over the SKUs on sale
const shareCache = new WeakMap()
export function skuShare(summary, sku) {
  if (!summary) return 1
  let m = shareCache.get(summary)
  if (!m) {
    m = new Map()
    const by = new Map()
    for (const s of summary.skus || []) { if (s.notForSale) continue; if (!by.has(s.product)) by.set(s.product, []); by.get(s.product).push(s) }
    for (const list of by.values()) {
      const w = list.map(s => Math.max(0, s.rates?.normal || 0))
      let tot = w.reduce((a, b) => a + b, 0), ws = w
      if (tot <= 0) { ws = list.map(s => Math.max(0, s.rates?.forecast || 0)); tot = ws.reduce((a, b) => a + b, 0) }
      if (tot <= 0) { ws = list.map(() => 1); tot = list.length }
      list.forEach((s, i) => m.set(s.sku, ws[i] / tot))
    }
    shareCache.set(summary, m)
  }
  return m.get(sku.sku) ?? 0
}

// per-window estimate flag (payload bestEstW) with the SKU-level bestEst as fallback
export const estW = (sku, win) => !!(sku?.bestEstW?.[`d${win}`] ?? sku?.bestEst)

// ── THE resolver ── -> { rate, type, window:{start,end,days,size}|null, custom:bool, estFromProduct:bool }
// `ctx.share` (or ctx.summary) is needed only for a product-level custom rate. `override` = { method?, customRate?, customTotal? } from controls (SKU / product overrides) and beats the global choice.
export function resolveSkuRate(sku, choice, ctx = {}, override = {}) {
  const c = choice || defaultChoice()
  const r = sku?.rates || {}
  const fb = r.forecast ?? r.normal ?? 0
  const ownCustom = okNum(override.customRate ?? c.custom?.sku?.[sku?.sku])
  const prodCustom = okNum(override.customTotal ?? c.custom?.product?.[sku?.product])
  // r17: an unknown saved / URL method (old build, typo) falls back to Forecast instead of reading a rate that does not exist
  let method = override.method || (ownCustom != null || prodCustom != null ? 'custom' : c.method) || DEFAULT_METHOD
  if (!RATE_METHODS.includes(method)) method = DEFAULT_METHOD
  if (method === 'custom') {
    if (ownCustom != null) return { rate: ownCustom, type: 'custom', window: null, custom: true, estFromProduct: false }
    if (prodCustom != null) { const share = ctx.share ?? skuShare(ctx.summary, sku); return { rate: prodCustom * share, type: 'custom', window: null, custom: true, estFromProduct: false } }
    // r30: the global "Custom" is now "× Forecast": every SKU without its own typed rate plans at Forecast x the multiplier (default 1.0)
    const mult = okNum(ctx.mult) ?? 1
    return { rate: fb * mult, type: 'mult', mult, window: null, custom: false, estFromProduct: false }
  }
  if (method === 'best') {
    const win = okWin(override.window ?? c.window), xs = override.excludeSale ?? c.excludeSale
    const w = bestWindowOf(sku, win, !!xs)
    if (w) return { rate: w.rate, type: 'best', window: { start: w.start, end: w.end, days: w.days, size: win }, custom: false, estFromProduct: estW(sku, win) }
    return { rate: r.best ?? fb, type: 'best', window: null, custom: false, estFromProduct: !!sku.bestEst }
  }
  const v = r[method]
  return { rate: v == null ? fb : v, type: method, window: null, custom: false, estFromProduct: false }
}
export const resolveRate = (sku, choice, ctx, override) => resolveSkuRate(sku, choice, ctx, override).rate

// Product-level Best for display (the product's own best window), or null when the payload has none.
export const productBest = (product, choice) => bestWindowOf(product, choice?.window, choice?.excludeSale)

// ── controls <-> choice ──
export function choiceOf(controls) {
  const c = controls || {}
  const sku = {}, product = {}
  for (const [k, o] of Object.entries(c.overrides || {})) if (o?.method === 'custom' && okNum(o.customRate) != null) sku[k] = okNum(o.customRate)
  for (const [k, o] of Object.entries(c.productOverrides || {})) if (o?.method === 'custom' && okNum(o.customTotal) != null) product[k] = okNum(o.customTotal)
  return { method: c.method || DEFAULT_METHOD, window: okWin(c.bw), excludeSale: !!c.xs, custom: { product, sku } }
}
export function withChoice(controls, choice) {
  const ch = choice || defaultChoice()
  const next = { ...controls, method: ch.method, bw: okWin(ch.window), xs: !!ch.excludeSale, customRate: controls.customRate ?? null }
  const po = { ...(controls.productOverrides || {}) }, ov = { ...(controls.overrides || {}) }
  for (const k of Object.keys(po)) if (po[k]?.method === 'custom' && !(k in (ch.custom?.product || {}))) { const { method, customTotal, ...rest } = po[k]; void method; void customTotal; po[k] = rest }
  for (const [k, v] of Object.entries(ch.custom?.product || {})) po[k] = { ...(po[k] || {}), method: 'custom', customTotal: okNum(v) }
  for (const k of Object.keys(ov)) if (ov[k]?.method === 'custom' && !(k in (ch.custom?.sku || {}))) { const { method, customRate, ...rest } = ov[k]; void method; void customRate; ov[k] = rest }
  for (const [k, v] of Object.entries(ch.custom?.sku || {})) ov[k] = { ...(ov[k] || {}), method: 'custom', customRate: okNum(v) }
  return { ...next, productOverrides: po, overrides: ov }
}
// r17: anything unknown in a saved choice (old session, other build) becomes the default: method -> Forecast, window -> 30, exclude-sale -> off, custom rates -> numbers only.
export function cleanChoice(c) {
  const d = defaultChoice()
  if (!c || typeof c !== 'object') return d
  const nums = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, okNum(v)]).filter(([, v]) => v != null))
  return { method: RATE_METHODS.includes(c.method) ? c.method : d.method, window: okWin(c.window), excludeSale: c.excludeSale === true, custom: { product: nums(c.custom?.product), sku: nums(c.custom?.sku) } }
}
export const resetChoice = controls => withChoice(controls, defaultChoice())

// ── URL (?rm=best&bw=15&xs=1; default values are left out) and same-day session storage ──
export function serializeChoice(choice) {
  const c = choice || defaultChoice()
  const q = new URLSearchParams()
  if (c.method !== DEFAULT_METHOD && c.method !== 'custom') q.set('rm', c.method)
  if (c.window !== DEFAULT_WINDOW) q.set('bw', String(c.window))
  if (c.excludeSale) q.set('xs', '1')
  return q
}
export function parseChoiceFromUrl(search = typeof window !== 'undefined' ? window.location.search : '') {
  const q = new URLSearchParams(search)
  const rm = q.get('rm')
  return { method: RATE_METHODS.includes(rm) && rm !== 'custom' ? rm : DEFAULT_METHOD, window: okWin(q.get('bw')), excludeSale: q.get('xs') === '1', custom: { product: {}, sku: {} } }
}
export function writeChoiceToUrl(choice) {
  if (typeof window === 'undefined') return
  try {
    const u = new URL(window.location.href)
    for (const k of ['rm', 'bw', 'xs']) u.searchParams.delete(k)
    for (const [k, v] of serializeChoice(choice)) u.searchParams.set(k, v)
    window.history.replaceState(window.history.state, '', u)
  } catch { /* no history API */ }
}
const SKEY = 'dp-rate-choice'
export function saveChoice(choice, today, storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  try { storage?.setItem(SKEY, JSON.stringify({ date: today, choice })) } catch { /* private mode */ }
}
// Kept for the session; ignored (and cleared) when saved on another day. URL values (rm/bw/xs) win over the stored method/window.
export function loadChoice(today, search, storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null) {
  let saved = null
  try { const j = JSON.parse(storage?.getItem(SKEY) || 'null'); if (j && j.date === today && j.choice) saved = j.choice; else if (j) storage?.removeItem(SKEY) } catch { /* ignore */ }
  if (saved) saved = cleanChoice(saved)
  const base = { ...defaultChoice(), ...(saved || {}), custom: { product: { ...(saved?.custom?.product || {}) }, sku: { ...(saved?.custom?.sku || {}) } } }
  const q = new URLSearchParams(search ?? (typeof window !== 'undefined' ? window.location.search : ''))
  if (q.has('rm') || q.has('bw') || q.has('xs')) { const u = parseChoiceFromUrl('?' + q.toString()); return { ...base, method: q.has('rm') ? u.method : base.method, window: q.has('bw') ? u.window : base.window, excludeSale: q.has('xs') ? u.excludeSale : base.excludeSale } }
  return base
}
