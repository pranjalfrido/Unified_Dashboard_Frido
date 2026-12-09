// Weekly review: pure assembly of public/weekly-review.json from the raw handler / WBR outputs, plus the
// null-reason filler and the schema validator. No I/O here (scripts/generate-weekly-review.mjs does that), so
// every rule below is unit-tested (src/weeklyReview/weeklyReviewData.test.js).
//
// Conventions: every *Pct is a number in percent (9.0 = 9.0%). Money is rupees. A number that cannot be
// computed is null and has a reason in sources.reasons (path with [] for array positions). Nothing is guessed.

// The app's channel keys, in review order. `pnl` = tab of the P&L page (scripts/alerts-phase2/pnl-headless.mjs).
export const CHANNELS = [
  { key: 'Shopify', label: 'D2C', pnl: 'shopify', complete: true },
  { key: 'Amazon', label: 'Amazon', pnl: 'amazon', complete: true },
  { key: 'Flipkart', label: 'Flipkart', pnl: 'flipkart', complete: true, pageGross: true },
  { key: 'Blinkit', label: 'Blinkit', pnl: 'blinkit', complete: true },
  { key: 'Instamart', label: 'Instamart', pnl: 'instamart', complete: true },
  { key: 'Zepto', label: 'Zepto', pnl: 'zepto', complete: true },
  { key: 'offline_sales', label: 'Offline Sales', pnl: 'offline', complete: true, cm1Only: true },
  { key: 'EBO', label: 'EBO', complete: false },
  { key: 'CRED', label: 'CRED', complete: false },
  { key: 'Firstcry', label: 'Firstcry', complete: false },
  { key: 'Myntra', label: 'Myntra', complete: false },
  { key: 'International', label: 'International', complete: false },
]
export const PNL_TABS = CHANNELS.filter(c => c.pnl).map(c => c.pnl)

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null }
const pct = (a, b) => (a != null && b > 0 ? (a / b) * 100 : null)
const frac = m => (m && m.value != null ? m.value * 100 : null) // WBR rate (fraction) -> percent
const val = m => (m && m.value != null ? m.value : null)

// Weighted % = total ₹ over total net revenue of the channels that have the ₹ figure. Never an average of channel %.
export function weightedPct(rows, field) {
  let sum = 0, net = 0
  for (const r of rows) { if (r && r[field] != null && r.net > 0) { sum += r[field]; net += r.net } }
  return { sum: net > 0 ? sum : null, net: net > 0 ? net : null, pct: net > 0 ? (sum / net) * 100 : null }
}

// The Overview's own ROAS (src/App.jsx OverviewPage `overallRoas`): ex-GST sales of D2C, Amazon, Blinkit,
// Zepto, Instamart, Myntra and Flipkart divided by total ad spend of every platform.
export const ROAS_CHANNELS = ['Shopify', 'Amazon', 'Blinkit', 'Zepto', 'Instamart', 'Myntra', 'Flipkart']
export function overallRoas(chMap, adsTotals) {
  const spend = (adsTotals || []).reduce((s, x) => s + (num(x.spend) || 0), 0)
  if (!(spend > 0)) return null
  return ROAS_CHANNELS.reduce((s, k) => s + (num(chMap?.[k]?.excRev) || 0), 0) / spend
}

// ROAS by platform on the same ex-GST basis; Quick-com + others = Blinkit, Zepto, Instamart; Myntra on its own.
export const PLATFORM_GROUPS = [
  { name: 'Meta + Google', spend: ['Meta', 'Google'], sales: ['Shopify'] },
  { name: 'Amazon', spend: ['Amazon'], sales: ['Amazon'] },
  { name: 'Flipkart', spend: ['Flipkart'], sales: ['Flipkart'] },
  { name: 'Quick-com + others', spend: ['Blinkit', 'Zepto', 'Instamart'], sales: ['Blinkit', 'Zepto', 'Instamart'] },
  { name: 'Myntra', spend: ['Myntra'], sales: ['Myntra'] },
]
export function platformRoas(chMap, adsTotals) {
  const by = Object.fromEntries((adsTotals || []).map(x => [x.platform, num(x.spend) || 0]))
  const out = {}
  for (const g of PLATFORM_GROUPS) {
    const spend = g.spend.reduce((s, p) => s + (by[p] || 0), 0)
    const sales = g.sales.reduce((s, k) => s + (num(chMap?.[k]?.excRev) || 0), 0)
    out[g.name] = { spend, roas: spend > 0 ? sales / spend : null }
  }
  return out
}

// CM2 as the P&L page defines it: CM2 = CM1 - marketing spend, CM2 % = CM2 / net revenue (the page divides by the net its
// margin lines are measured on; for a fully costed channel that is the net). Null when CM1 or spend is unknown.
export function cm2Of({ cm1, spend, net }) {
  const known = v => (v == null ? null : num(v)) // num(null) is 0: an unknown spend must stay unknown, not become Rs 0
  const c1 = known(cm1), sp = known(spend), n = known(net)
  const cm2 = c1 != null && sp != null ? c1 - sp : null
  return { cm2, cm2Pct: pct(cm2, n), cm1Pct: pct(c1, n), spendPct: pct(sp, n) }
}

const CR = v => (v == null ? '-' : (v / 1e7).toFixed(2))
const P1 = v => (v == null ? '-' : v.toFixed(1) + '%')
// The review week's per-channel P&L as a markdown table (GitHub Actions run summary), straight from the headless page's
// numbers, so it can be laid next to the P&L page for the same dates. Amounts in crore. Offline has no marketing spend.
export function pnlTableMarkdown({ label, pnl }) {
  const rows = [], cm1 = [], cm2 = []
  let net = 0, gross = 0, cogs = 0, spend = 0, cm1Sum = 0, cm2Sum = 0, net1 = 0, net2 = 0
  for (const c of CHANNELS.filter(x => x.complete)) {
    const p = pnl?.[c.pnl]
    if (!p || p.error) { rows.push(`| ${c.label} | - | - | - | - | - | - | - | - | ${p?.error ? p.error.replace(/\|/g, '/').slice(0, 80) : 'no P&L'} |`); continue }
    const m = cm2Of({ cm1: p.cm1, spend: c.cm1Only ? null : p.spend, net: p.net })
    rows.push(`| ${c.label} | ${CR(p.gross)} | ${CR(p.net)} | ${CR(p.cogs)} | ${CR(p.cm1)} | ${P1(m.cm1Pct)} | ${c.cm1Only ? 'n/a' : CR(p.spend)} | ${c.cm1Only ? 'n/a' : CR(m.cm2)} | ${c.cm1Only ? 'n/a' : P1(m.cm2Pct)} | |`)
    gross += num(p.gross) || 0; net += num(p.net) || 0; cogs += num(p.cogs) || 0
    if (p.cm1 != null && p.net > 0) { cm1Sum += p.cm1; net1 += p.net }
    if (!c.cm1Only && m.cm2 != null && p.net > 0) { cm2Sum += m.cm2; net2 += p.net; spend += num(p.spend) || 0 }
  }
  rows.push(`| **All (weighted)** | ${CR(gross)} | ${CR(net)} | ${CR(cogs)} | ${CR(cm1Sum)} | ${P1(pct(cm1Sum, net1))} | ${CR(spend)} | ${CR(cm2Sum)} | ${P1(pct(cm2Sum, net2))} | CM1 over 7 channels, CM2 over 6 (no Offline) |`)
  return [`### P&L by channel, ${label} (headless P&L page, amounts in Cr)`, '',
    '| Channel | Gross | Net | COGS | CM1 | CM1 % | Mktg spend | CM2 | CM2 % | Note |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---|', ...rows, ''].join('\n')
}

// A P&L column that cannot be right: D2C/Amazon SnD under 8% of net means the rate card did not reach the page.
export function pnlInputWarnings(pnl, label) {
  const out = []
  for (const t of ['shopify', 'amazon']) {
    const p = pnl?.[t]
    if (p && !p.error && p.sndPct != null && p.sndPct < 8) out.push(`${label}: ${t} SnD is only ${p.sndPct.toFixed(1)}% of net; logistics / fulfilment cost looks missing, so CM1 and CM2 are overstated`)
  }
  return out
}

// D2C discount %: the Customer tab's own measure. Per order it is total Discount / total Listing_Price on the Shopify
// order (api/customer.js discountDist, 'actual Listing_Price & Discount columns'); this is the average of that per-order
// % over the week's D2C orders that have price data (orders with no listing price are left out), i.e. the discount
// distribution's own avgDiscPct weighted by orders. Returns null when there are no such orders.
export function d2cDiscountPct(customer) {
  let orders = 0, sum = 0
  for (const b of customer?.discountDist || []) {
    if (b.bucket === 'No Price Data') continue
    const n = num(b.totalOrders); const d = num(b.avgDiscPct)
    if (n > 0 && d != null) { orders += n; sum += n * d }
  }
  return orders > 0 ? sum / orders : null
}

// One week of the sales / profit / marketing / customers block.
//   bq = /api/bq payload for the week; pnl = { tab: { net, cm1, cm2, spend } } from the P&L page headless;
//   customer = /api/customer payload; errors = { bq, pnl, customer } messages when a source failed.
export function buildWeek({ week, label, bq, pnl, customer, errors = {} }) {
  const w = { week: week.week, start: week.start, end: week.end, label }
  const ch = bq?.chMap || {}
  w.gross = bq ? num(bq.totalRev) : null
  w.net = bq ? num(bq.netRevenueCalc) : null
  w.orders = bq ? num(bq.nOrders) : null
  w.aov = bq ? num(bq.blendedAOV) : null
  w.d2cDiscountPct = d2cDiscountPct(customer)
  w.channels = {}
  for (const c of CHANNELS) {
    const m = ch[c.key]
    const p = c.pnl && pnl && pnl[c.pnl] && !pnl[c.pnl].error ? pnl[c.pnl] : null
    const cm1 = c.complete && p ? num(p.cm1) : null
    const cm2 = c.complete && !c.cm1Only && p ? num(p.cm2) : null
    w.channels[c.label] = {
      // Flipkart gross is the P&L page's own figure for the window (see the PR): the sales payload adds estimated days for
      // Flipkart's late reports to its channel totals, and the page is the reference. Other channels tie to the page already.
      gross: c.pageGross && p && p.gross != null ? num(p.gross) : (m ? num(m.rev) : null),
      net: p && p.net != null ? num(p.net) : (m ? num(m.netRev) : null),
      orders: m ? num(m.orders) : null,
      cm1, cm2,
    }
  }
  const pnl7 = CHANNELS.filter(c => c.complete).map(c => w.channels[c.label])
  const pnl6 = CHANNELS.filter(c => c.complete && !c.cm1Only).map(c => w.channels[c.label])
  const cm1 = weightedPct(pnl7, 'cm1'), cm2 = weightedPct(pnl6, 'cm2')
  w.totals = { cm1Net: cm1.net, cm1: cm1.sum, cm1Pct: cm1.pct, cm2Net: cm2.net, cm2: cm2.sum, cm2Pct: cm2.pct }
  const d2c = w.channels['D2C']
  w.d2cCm2Pct = pct(d2c.cm2, d2c.net)
  const totals = bq?.ads?.totals
  const spendBy = {}
  for (const x of totals || []) spendBy[x.platform] = num(x.spend)
  const spend = totals ? Object.values(spendBy).reduce((s, v) => s + (v || 0), 0) : null
  const pr = bq ? platformRoas(ch, totals) : null
  w.ads = {
    spend, spendByPlatform: totals ? spendBy : null,
    roas: bq ? overallRoas(ch, totals) : null,
    roasByPlatform: pr ? Object.fromEntries(Object.entries(pr).map(([k, v]) => [k, v.roas])) : null,
    spendByGroup: pr ? Object.fromEntries(Object.entries(pr).map(([k, v]) => [k, v.spend])) : null,
    cac: customer?.kpis?.cac > 0 ? num(customer.kpis.cac) : null,
  }
  const k = customer?.kpis
  w.customers = {
    newCustomers: k ? num(k.newCustomers) : null,
    repeatRevenuePct: k && k.repeatRevenueRate != null ? num(k.repeatRevenueRate) * 100 : null,
    repeatCustomersPct: k && k.repeatRate != null ? num(k.repeatRate) * 100 : null,
  }
  const g = bq ? num(bq.totalRev) : null
  w.cirPct = bq ? pct(num(bq.cirRev) || 0, g) : null
  w.exchangePct = bq ? pct(num(bq.exchangeRev) || 0, g) : null
  const err = [errors.bq && `sales: ${errors.bq}`, errors.pnl && `P&L: ${errors.pnl}`, errors.customer && `customer: ${errors.customer}`].filter(Boolean)
  if (err.length) w.error = err.join('; ')
  return w
}

// Weekday-aligned same week last year: gross and orders only.
export function buildLastYear({ week, bq, error }) {
  const o = { week: week.week, start: week.start, end: week.end, gross: bq ? num(bq.totalRev) : null, orders: bq ? num(bq.nOrders) : null }
  if (error) o.error = error
  return o
}

// One matured week from the WBR modules (hour-exact, matured denominators). ops / logi / ret = module results.
export function buildMatured({ week, label, cutoff, ops, logi, ret, errors = {} }) {
  const o = ops || {}, l = logi || {}, r = ret || {}
  const m = {
    week: week.week, start: week.start, end: week.end, label, cutoff,
    fulfilment: {
      orders: val(o.OP01),
      processed24hPct: frac(o.OP05), stockAvailablePct: frac(o.OP04), fulfilled5dPct: frac(o.OP06),
      cancellationPct: frac(o.CN02), splitShipmentPct: frac(o.OP03S), oosBlockedOrders: val(o['OP04.2']),
    },
    logistics: {
      rtoPct: frac(l.LG05L), deliveredPct: frac(l.LG12), eddBreachPct: frac(l.LG06), picked24hPct: frac(l.LG01),
      delivered3dPct: frac(l.LG02), firstAttemptPct: frac(l.LG08), ndrPct: frac(l.LG10), ndrResolvedPct: frac(l.LG11),
    },
    returns: { returnsPct: frac(r.RE02), exchangePct: frac(r.EX02) },
    reverse: { pickup2dPct: frac(r.RV04), pickupCompletedPct: frac(r.RV02), refund1dPct: frac(r.RF01), exchangeDeliveredPct: frac(r.EF02) },
    byWarehouse: warehouseRows(o._byWarehouse),
    byCourier: courierRows(l._byCourier),
    cost: { b2cCostPerOrder: null, rtoFreight: null },
  }
  const err = Object.entries(errors).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)
  if (err.length) m.error = err.join('; ')
  return m
}

// By courier, from the WBR logistics module's own counts (same definitions and matured denominators as the totals).
// Cost per order stays null: freight is invoiced monthly.
export function courierRows(cuts) {
  if (!cuts || !cuts.length) return null
  const total = cuts.reduce((s, c) => s + (c.shipments.value || 0), 0)
  return cuts.map(c => ({
    courier: c.courier, shipments: c.shipments.value, sharePct: total > 0 ? (c.shipments.value / total) * 100 : null,
    pickedWithin24hPct: frac(c.LG01), delivered3dPct: frac(c.LG02), eddBreachPct: frac(c.LG06), firstAttemptPct: frac(c.LG08),
    rtoPct: frac(c.LG05L), costPerOrder: null,
  }))
}

// By warehouse, from the WBR ops module's own groups (same definitions and matured denominators as the totals).
export function warehouseRows(cuts) {
  if (!cuts || !cuts.length) return null
  const total = cuts.reduce((s, c) => s + (c.orders.value || 0), 0)
  return cuts.map(c => ({
    warehouse: c.warehouse, orders: c.orders.value, orderSharePct: total > 0 ? (c.orders.value / total) * 100 : null,
    processed24hPct: frac(c.OP05), oosBlockedOrders: val(c['OP04.2']), cancelPct: frac(c.CN02),
  }))
}

// Support for the review week (WBR support.mjs, fixes definitions). CS05.c0 = WhatsApp FRT in business hours.
export function buildSupport({ week, supp, error }) {
  const s = supp || {}
  const o = {
    week: week.week, start: week.start, end: week.end,
    contactsPer100Orders: val(s.CS03),
    whatsappFirstReplyMin: val(s['CS05.c0']) != null ? val(s['CS05.c0']) * 60 : null,
    callAbandonmentPct: frac(s.CS08),
  }
  if (error) o.error = error
  return o
}

// Supply snapshot. inv = public/inv-data-7d.json, cogs = rows of /api/cogs-monthly, inward = public/inward-data.json,
// oos = buildOos() result, products = salesAllocation productSales of the review week (top by revenue), week = review week.
export const DOI_EXCESS = 45
export function latestCogs(rows) {
  const latest = {}
  for (const r of rows || []) { if (!(r.cogs > 0)) continue; if (!latest[r.sku] || r.month > latest[r.sku].month) latest[r.sku] = { month: r.month, cogs: r.cogs, subCategory: r.subCategory } }
  const sums = {}
  for (const v of Object.values(latest)) { if (!v.subCategory) continue; const s = (sums[v.subCategory] ||= { sum: 0, n: 0 }); s.sum += v.cogs; s.n += 1 }
  return { latest, subAvg: Object.fromEntries(Object.entries(sums).map(([k, s]) => [k, s.sum / s.n])) }
}
export function buildSupply({ week, inv, cogsRows, inward, oos, products, errors = {} }) {
  const o = { asOf: inv?.asOf || null, avgSaleWindow: inv?.avgSaleWindow || null, stockValue: null, stockValueCoveragePct: null, doi: inv?.summary?.doi ?? null, excessValue: null, inwardUnits: null, inwardVendors: null, oosLoss: null, topSellersLow: null }
  if (inv && cogsRows) {
    const { latest, subAvg } = latestCogs(cogsRows)
    let value = 0, units = 0, valued = 0, excess = 0
    for (const s of inv.skus || []) {
      const t = s.totalInvt || 0; if (t <= 0) continue
      units += t
      const rate = latest[s.sku]?.cogs ?? latest[s.skuKey]?.cogs ?? subAvg[s.subCategory] ?? null
      if (rate == null) continue
      value += t * rate; valued += t
      if (s.doi != null && s.doi > DOI_EXCESS) {
        const denom = Math.ceil(Math.max(s.avgSale || 0, s.orderAllocation || 0))
        excess += Math.max(0, t - DOI_EXCESS * denom) * rate
      }
    }
    o.stockValue = Math.round(value)
    o.stockValueCoveragePct = units > 0 ? (valued / units) * 100 : null
    o.excessValue = Math.round(excess)
  }
  const wk = (inward?.weekly || []).find(x => x.date === week.start)
  o.inwardUnits = wk ? num(wk.qtyReceived) : null
  if (oos) {
    // Weekly proxy: every SKU out of stock now, daily loss for the days of the week it was out (max 7).
    o.oosLoss = Math.round((oos.skus || []).filter(r => !r.neverInStock && r.dailyLoss != null).reduce((s, r) => s + r.dailyLoss * Math.min(7, r.daysOos || 0), 0))
  }
  if (inv && products) {
    const bySku = new Map((inv.skus || []).map(s => [String(s.sku).toLowerCase(), s]))
    const top = [...products].sort((a, b) => (b.rev || 0) - (a.rev || 0)).slice(0, 50)
    const rows = []
    for (const p of top) {
      const s = bySku.get(String(p.sku).toLowerCase()); if (!s) continue
      for (const l of s.locations || []) {
        const perDay = l.avgSale || 0
        if (!(perDay > 0) || l.doi == null || l.doi >= 7) continue
        const asp = p.asp || (p.qty > 0 ? p.rev / p.qty : 0)
        rows.push({ sku: s.sku, product: s.subCategory || p.subCategory || null, warehouse: l.location, stock: l.totalInvt || 0, salesPerDay: perDay, daysLeft: l.doi, revenueAtRiskPerWeek: Math.round(Math.max(0, 7 - l.doi) * perDay * asp) })
      }
    }
    o.topSellersLow = rows.sort((a, b) => b.revenueAtRiskPerWeek - a.revenueAtRiskPerWeek)
  }
  const err = Object.entries(errors).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)
  if (err.length) o.error = err.join('; ')
  return o
}

// ── null reasons + schema ───────────────────────────────────────────────────────────────────────────
const RULES = [
  [/^weeks\[\]\.channels\.Offline Sales\.cm2$/, 'Offline Sales gets CM1 only: it has no marketing-spend source in the P&L'],
  [/^weeks\[\]\.channels\.(EBO|CRED|Firstcry|Myntra|International)\.(cm1|cm2)$/, 'P&L is not complete for this channel: revenue only'],
  [/^weeks\[\]\.channels\.International\.(gross|net|orders)$/, 'International is not in the sales payload channel map for this window'],
  [/^weeks\[\]\.d2cDiscountPct$/, 'No D2C orders with price data in the customer discount distribution for this week'],
  [/^matured\[\]\.cost\./, 'Invoiced freight is monthly and lags; there is no weekly B2C cost or RTO freight source'],
  [/^matured\[\]\.byCourier\[\]\.costPerOrder$/, 'Freight is invoiced monthly and lags; there is no weekly cost per order'],
  [/^matured\[\]\.byCourier$/, 'No courier rows returned by the WBR logistics module'],
  [/^matured\[\]\.byWarehouse$/, 'No warehouse rows returned by the WBR ops module'],
  [/^supply\.inwardVendors$/, 'inward-data.json has vendor counts for a rolling 30 days only, not per week'],
]
const norm = p => p.replace(/\[\d+\]/g, '[]')

// Walk the file; every null leaf gets a reason: a rule, else the nearest ancestor's `error`, else (matured/support/
// lastYear) "no value returned: empty base", else a marker the schema test fails on.
export function fillReasons(file) {
  const reasons = {}
  const walk = (node, path, anc) => {
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`, anc)); return }
    if (node && typeof node === 'object') {
      const here = node.error ? [...anc, node.error] : anc
      for (const [k, v] of Object.entries(node)) {
        if (k === 'error' || k === 'reasons' || (path === '' && k === 'sources')) continue
        const p = path ? `${path}.${k}` : k
        if (v === null) {
          const np = norm(p)
          if (reasons[np]) continue
          const rule = RULES.find(([re]) => re.test(np))
          if (rule) reasons[np] = rule[1]
          else if (here.length) reasons[np] = `source failed: ${here[here.length - 1]}`
          else if (/^(matured|support|lastYear|weeks)\[\]/.test(np) || /^supply\./.test(np)) reasons[np] = 'Source returned no value for this base (empty or zero denominator)'
          else reasons[np] = 'MISSING REASON'
        } else walk(v, p, here)
      }
    }
  }
  walk(file, '', [])
  delete reasons['asOf'] // never null
  return reasons
}

// Schema: every leaf is a finite number, a string label, boolean, or null-with-reason.
export function validateFile(file) {
  const problems = []
  const reasons = file?.sources?.reasons || {}
  const walk = (node, path) => {
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`)); return }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const p = path ? `${path}.${k}` : k
        if (path === '' && k === 'sources') continue
        if (v === null) { if (!reasons[norm(p)] || reasons[norm(p)] === 'MISSING REASON') problems.push(`null without reason: ${norm(p)}`) }
        else if (typeof v === 'number') { if (!Number.isFinite(v)) problems.push(`non-finite number: ${p}`) }
        else if (typeof v === 'object') walk(v, p)
        else if (typeof v !== 'string' && typeof v !== 'boolean') problems.push(`unexpected type at ${p}: ${typeof v}`)
      }
    }
  }
  walk(file, '')
  for (const k of ['asOf', 'reviewWeek', 'maturedWeek', 'weeks', 'lastYear', 'matured', 'supply', 'support', 'sources']) if (!(k in (file || {}))) problems.push(`missing top-level field: ${k}`)
  return problems
}
