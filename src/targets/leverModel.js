// The four levers that close the gap. Each lever's ₹ = realistic NET revenue for the rest of the month, never the full upside. Pure.
// Method strings are shown in the lever's tooltip. Spare covers and raw materials are never pushed (isNonPushable).
import { isNonPushable, PUSH_LEVER_RULES } from '../config/metricTargets.js'
import { TARGET_GROUPS, groupOfChannel } from './targetAccess.js'

export const LEVER_RULES = {
  pushUplift: PUSH_LEVER_RULES.uplift,       // push: +15% on a SKU's current daily sales (PROPOSED, metricTargets.js)
  pushMinDoi: PUSH_LEVER_RULES.minDoi,       // push only SKUs with at least this many days of stock
  pushMinSpare: PUSH_LEVER_RULES.minSpareUnits, // ...and at least this many spare units above the kept cover
  keepCoverDays: PUSH_LEVER_RULES.keepCoverDays, // ...and never sell below this cover
  roasMin: 1,              // with an ads view: only SKUs whose ROAS is above break-even (ratio, 1 = break-even)
  unblockRealise: 0.8,     // unblock: share of the blocked sales that comes back once stock is moved / released
  unblockTop: 20,          // top sellers of the month considered
  unblockMaxDoi: 7,        // a top seller is "blocked" below this cover
  returnsCut: 0.25,        // returns: cut a quarter of the return rate above the channel's amber limit
  recoverShare: 0.3,       // recovery: win back 30% of the weakest channel's remaining shortfall
}
const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)
const netOfRow = r => num(r.exc_rev) - num(r.cancel_rev) - num(r.rto_rev) - num(r.cir_rev) - num(r.return_rev)

// net ₹ and units per SKU from the month's rows (all channels, or only those in `chKeys`).
export function skuNet(skuRows, chKeys = null) {
  const out = {}
  for (const r of skuRows || []) {
    if (chKeys && !chKeys.has(r.channel)) continue
    const k = r.sku || 'Unknown', e = out[k] || (out[k] = { sku: k, category: r.category, subCategory: r.subCategory, units: 0, net: 0 })
    e.units += num(r.units); e.net += netOfRow(r)
  }
  for (const e of Object.values(out)) e.netPerUnit = e.units > 0 ? e.net / e.units : 0
  return out
}

// One row per PRODUCT (sub-category within its category), SKUs grouped under it: a product with several colours / sizes is listed once, and
// "and N more" counts products. `skus` keeps the SKU detail for drill-down.
export function groupByProduct(items) {
  const m = new Map()
  for (const i of items) {
    const k = `${i.category || ''}::${i.subCategory || i.sku}`, e = m.get(k) || { ...i, skus: [], units: 0, value: 0, transfer: 0, raw: 0 }
    e.skus.push({ sku: i.sku, units: i.units, value: i.value, doi: i.doi }); e.units += i.units; e.value += i.value; e.transfer += i.transfer || 0; e.raw += i.raw || 0
    if (i.value > (e.topValue || 0)) { e.topValue = i.value; e.sku = i.sku; e.doi = i.doi }
    m.set(k, e)
  }
  return [...m.values()].sort((a, b) => b.value - a.value)
}

// 1) Push spare-stock, high-margin products (Marketing; ads access).
// The rule is applied per PRODUCT (category + sub-category, all its SKUs together): ready stock ÷ daily sales >= minDoi days AND spare units
// (ready stock above daysLeft + keep-cover days of sales, summed over the SKUs) >= minSpare. A product under either is not listed.
export function pushLever({ invSkus, skuRows, daysLeft, roasBySku = null, rules = LEVER_RULES }) {
  const net = skuNet(skuRows), prods = new Map()
  for (const s of invSkus || []) {
    if (isNonPushable(s)) continue
    const avg = num(s.avgSale), rtd = num(s.rtdInvt); if (avg <= 0) continue
    const k = `${s.category || ''}::${s.subCategory || s.sku}`, e = prods.get(k) || { category: s.category, subCategory: s.subCategory, sku: s.sku, avg: 0, rtd: 0, spare: 0, units: 0, value: 0, skus: [], topValue: 0 }
    e.avg += avg; e.rtd += rtd
    const spare = Math.max(0, rtd - avg * (daysLeft + rules.keepCoverDays)), n = net[s.sku]
    e.spare += spare
    if (spare > 0 && n && n.netPerUnit > 0 && (!roasBySku || num(roasBySku[s.sku]) > rules.roasMin)) {
      const units = Math.min(avg * rules.pushUplift * daysLeft, spare), value = units * n.netPerUnit
      e.units += units; e.value += value; e.skus.push({ sku: s.sku, units: Math.round(units), value, doi: s.doi })
      if (value > e.topValue) { e.topValue = value; e.sku = s.sku }
    }
    prods.set(k, e)
  }
  const items = [...prods.values()]
    .filter(e => e.value > 0 && e.rtd / e.avg >= rules.pushMinDoi && e.spare >= rules.pushMinSpare)
    .map(e => ({ ...e, doi: e.rtd / e.avg, spare: Math.round(e.spare), units: Math.round(e.units) }))
    .sort((a, b) => b.value - a.value)
  return { id: 'push', owner: 'Marketing', needs: 'ads', groups: [], label: 'Push spare-stock, high-margin products', value: items.reduce((s, i) => s + i.value, 0), items,
    method: `Products with ${rules.pushMinDoi}+ days of stock and at least ${rules.pushMinSpare} spare units (stock above ${daysLeft + rules.keepCoverDays} days of cover), checked for the whole product: +${rules.pushUplift * 100}% on today's daily sales for the ${daysLeft} days left, limited to the spare stock, × the product's own net per unit this month.${roasBySku ? ' Only products with ROAS above break-even.' : ''} Spare covers and raw materials are never pushed.` }
}

// 2) Unblock stock on top sellers (Supply; inventory access): transfers / raw stock not ready.
export function unblockLever({ invSkus, skuRows, daysLeft, rules = LEVER_RULES }) {
  const net = skuNet(skuRows), top = Object.values(net).sort((a, b) => b.net - a.net).slice(0, rules.unblockTop)
  const by = Object.fromEntries((invSkus || []).map(s => [s.sku, s])); let items = []
  for (const t of top) {
    const s = by[t.sku]; if (!s || t.netPerUnit <= 0) continue
    const avg = num(s.avgSale), rtd = num(s.rtdInvt)
    if (avg <= 0 || (rtd / avg) >= rules.unblockMaxDoi) continue
    const short = Math.max(0, avg * daysLeft - rtd)
    // stock that exists but cannot be sold: surplus at other locations (transfer) + raw stock not yet finished
    const transfer = (s.locations || []).filter(l => num(l.doi) > 60).reduce((a, l) => a + Math.max(0, num(l.rtdInvt) - num(l.avgSale) * 45), 0)
    const raw = Math.max(0, num(s.rawInvt) - num(s.rawBlockedInvt))
    const fixable = Math.min(short, transfer + raw)
    if (fixable <= 0) continue
    items.push({ sku: s.sku, category: s.category, subCategory: s.subCategory, units: Math.round(fixable), transfer: Math.round(Math.min(fixable, transfer)), raw: Math.round(Math.max(0, fixable - transfer)), value: fixable * t.netPerUnit * rules.unblockRealise })
  }
  items = groupByProduct(items)
  return { id: 'unblock', owner: 'Supply', needs: 'inventory', groups: [], label: 'Unblock stock on top sellers', value: items.reduce((s, i) => s + i.value, 0), items,
    method: `Top ${rules.unblockTop} sellers of the month with under ${rules.unblockMaxDoi} days of ready stock: units short for the ${daysLeft} days left that exist as surplus at other locations (transfer) or as raw stock not yet finished, × net per unit × ${rules.unblockRealise * 100}% (not every blocked sale comes back).` }
}

// 3) Cut returns & cancels (Ops; the lever's channels need their Sales access). Net-only: gross is unchanged.
export function returnsLever({ chMap, retPct, limits, daysLeft, dim, rules = LEVER_RULES }) {
  const items = []
  for (const [k, v] of Object.entries(chMap || {})) {
    const rate = retPct?.[k]; const lim = limits?.[k]?.amber
    if (rate == null || lim == null || rate <= lim || !(num(v?.rev) > 0)) continue
    const gd = num(v.rev) / Math.max(1, dim - daysLeft) // gross per day so far
    const value = (rate - lim) / 100 * rules.returnsCut * gd * daysLeft
    if (value > 0) items.push({ channel: k, group: groupOfChannel(k), rate, limit: lim, value })
  }
  items.sort((a, b) => b.value - a.value)
  const groups = [...new Set(items.map(i => i.group))]
  return { id: 'returns', owner: 'Ops', needs: null, groups, label: 'Cut returns & cancels', value: items.reduce((s, i) => s + i.value, 0), items,
    method: `For each channel above its amber return limit: ${rules.returnsCut * 100}% of the excess return rate × the gross still to come. Net only: gross revenue does not change.` }
}

// 4) Weakest-channel recovery (Category; that channel's Sales access).
export function recoveryLever({ plan, rules = LEVER_RULES }) {
  const worst = (plan || []).filter(r => r.gap > 0 && r.pct != null).sort((a, b) => a.pct - b.pct)[0]
  const g = worst && TARGET_GROUPS.find(x => x.id === worst.id)
  return { id: 'recovery', owner: 'Category', needs: null, groups: worst ? [worst.id] : [], label: worst ? `${g.label} recovery` : 'Weakest-channel recovery', value: worst ? worst.gap * rules.recoverShare : 0, items: worst ? [{ group: worst.id, label: g.label, pct: worst.pct, gap: worst.gap }] : [],
    method: `The weakest channel against its target (${worst ? worst.label : 'none behind'}): win back ${rules.recoverShare * 100}% of its remaining shortfall with listing / ads fixes.` }
}

// All four, ₹ never negative. `plan` = full channelPlan (all groups: the lever maths does not depend on who is looking; visibility is applied after).
export function buildLevers(ctx) {
  const safe = f => { try { return f() } catch { return null } }
  return [safe(() => pushLever(ctx)), safe(() => unblockLever(ctx)), safe(() => returnsLever(ctx)), safe(() => recoveryLever(ctx))].filter(Boolean).map(l => ({ ...l, value: Math.max(0, l.value) }))
}
