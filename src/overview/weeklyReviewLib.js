// Weekly review: pure helpers (week maths, pace, status, and the model the page renders).
// No React, no network. Weeks are Mon-Sun, IST. Everything comes from public/weekly-review.json (scripts/generate-weekly-review.mjs);
// the only other number is the month-to-date gross from sales-data.json for the month target card.
//
// Rule for every item: a null (or missing) value is left out of the model, so the page hides it quietly. Reasons for
// missing values live in file.sources.reasons and are shown only in "Data status" (dataStatus() below).

const DAY = 86400000
const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
export const addDays = (s, n) => ymd(new Date(parse(s).getTime() + n * DAY))

// Today's calendar date in IST as YYYY-MM-DD. `now` is injectable for tests.
export function todayIST(now = new Date()) { return ymd(new Date(now.getTime() + 5.5 * 3600000)) }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = s => MONTH_FULL[parse(s).getUTCMonth()]
export const daysInMonth = s => { const d = parse(s); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() }
export function rangeLabel(a, b) {
  const x = parse(a), y = parse(b)
  const left = x.getUTCMonth() === y.getUTCMonth() ? `${x.getUTCDate()}` : `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`
  return `${left}–${y.getUTCDate()} ${MON[y.getUTCMonth()]} ${y.getUTCFullYear()}`
}
export function shortRange(a, b) {
  const x = parse(a), y = parse(b)
  const left = x.getUTCMonth() === y.getUTCMonth() ? `${x.getUTCDate()}` : `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`
  return `${left}–${y.getUTCDate()} ${MON[y.getUTCMonth()]}`
}

// ── formatting ──────────────────────────────────────────────────────────────────────────────────────
const inNum = (v, d = 0) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })
// Rupees the way the app writes them: Cr above 1 Cr, L above 1 L, K above 1 K.
export function inr(v, { cr = 2 } = {}) {
  if (v == null || isNaN(v)) return null
  const a = Math.abs(v), s = v < 0 ? '−' : ''
  if (a >= 1e7) return `${s}₹${inNum(a / 1e7, cr)} Cr`
  if (a >= 1e5) return `${s}₹${inNum(a / 1e5, 1)} L`
  if (a >= 1e3) return `${s}₹${inNum(a / 1e3, 1)} K`
  return `${s}₹${inNum(a, 0)}`
}
export const pctStr = (v, d = 1) => (v == null || isNaN(v) ? null : `${inNum(v, d)}%`)
export const numStr = (v, d = 0) => (v == null || isNaN(v) ? null : inNum(v, d))

// ── pace, status, growth ────────────────────────────────────────────────────────────────────────────
// Month target pace. mtd = revenue so far this month, daysPassed = days of the month covered.
export function paceCalc(mtd, daysPassed, daysInMo, target) {
  if (!(daysPassed > 0) || !(daysInMo > 0) || mtd == null) return null
  const pace = (mtd / daysPassed) * daysInMo
  const base = { mtd, daysPassed, daysInMo, pace, nowPerDay: mtd / daysPassed }
  if (!(target > 0)) return { ...base, target: null }
  const remaining = daysInMo - daysPassed
  return {
    ...base, target,
    expectedByToday: (target * daysPassed) / daysInMo,
    mtdPct: mtd / target,
    pacePct: pace / target,
    remainingDays: remaining,
    needPerDay: remaining > 0 ? Math.max(0, target - mtd) / remaining : null,
  }
}

// On track / Watch (within 5% of target) / Off track. null when there is no target or no value.
export function statusVs(value, target, higherBetter = true) {
  if (value == null || target == null || !(target > 0) || isNaN(value)) return null
  if (!higherBetter && !(value > 0)) return 'on' // nothing bad at all (0 cancellations, 0 blocked orders)
  const ratio = higherBetter ? value / target : target / value
  if (ratio >= 1) return 'on'
  if (ratio >= 0.95) return 'watch'
  return 'off'
}
// A lower-is-better target of exactly 0 ("0 SKUs low"): on when at 0, off above it.
export const statusVsZero = value => (value == null ? null : value <= 0 ? 'on' : 'off')

export const growth = (cur, prev) => (cur != null && prev != null && prev > 0 ? (cur - prev) / prev : null)
const diff = (cur, prev) => (cur != null && prev != null ? cur - prev : null)
const nn = v => (v == null || (typeof v === 'number' && isNaN(v)) ? null : v)

// Weighted CM2 %: total CM2 rupees / total net revenue over the channels that have both. Never an average of %.
export function weightedCm2(rows) {
  let cm2 = 0, net = 0
  for (const r of rows || []) { if (r && r.cm2 != null && r.net > 0) { cm2 += r.cm2; net += r.net } }
  return net > 0 ? { cm2, net, pct: (cm2 / net) * 100 } : null
}

// ── channels ────────────────────────────────────────────────────────────────────────────────────────
export const PNL_CHANNELS = ['D2C', 'Amazon', 'Flipkart', 'Blinkit', 'Instamart', 'Zepto', 'Offline Sales']
export const REVENUE_ONLY = ['EBO', 'Myntra', 'CRED', 'Firstcry', 'International']
export const WAREHOUSE_NAMES = { PNQ: 'Pune', GGN: 'Gurgaon', BLR: 'Bengaluru', MUM: 'Mumbai', KOL: 'Kolkata', HYD: 'Hyderabad', CHN: 'Chennai' }
export const warehouseLabel = code => (WAREHOUSE_NAMES[code] ? `${WAREHOUSE_NAMES[code]} (${code})` : code)

// Ad-platform groups, as the file gives them.
export const PLATFORM_GROUPS = ['Meta + Google', 'Amazon', 'Flipkart', 'Quick-com + others', 'Myntra']

// ── the model ───────────────────────────────────────────────────────────────────────────────────────
// file: weekly-review.json. weekStart: the Monday of the week to show (default: file.reviewWeek.start).
// targets: weeklyReviewTargets.json. mtd: { gross, days, start } from sales-data.json, or null.
export function weekList(file) { return (file?.weeks || []).map(w => ({ start: w.start, end: w.end, week: w.week, label: w.label })) }

// The matured entry that goes with the selected week: the same week when it has one, else the latest matured week.
export function pickMatured(file, week) {
  const list = file?.matured || []
  return list.find(m => m.week === week) || list.find(m => m.start === file?.maturedWeek?.start) || list[list.length - 1] || null
}


export function buildModel({ file, weekStart, targets = {}, mtd = null }) {
  const weeks = file?.weeks || []
  if (!weeks.length) return null
  let idx = weeks.findIndex(w => w.start === (weekStart || file.reviewWeek?.start))
  if (idx < 0) idx = weeks.length - 1
  const w = weeks[idx], prev = idx > 0 ? weeks[idx - 1] : null
  const isLatest = w.start === file.reviewWeek?.start
  const ly = (file.lastYear || []).find(x => x.week === w.week) || null
  const mat = pickMatured(file, w.week)
  const matPrev = mat ? (file.matured || []).find(m => m.week === mat.week - 1) || null : null
  const wk = idx >= 0 ? weeks.slice(Math.max(0, idx - 7), idx + 1) : []
  const supply = isLatest ? file.supply || null : null
  const support = file.support && file.support.week === w.week ? file.support : null
  const T = targets || {}
  // The target card is about the current month (month-to-date from sales-data.json), whichever week is open.
  const month = (mtd?.start || w.end).slice(0, 7)
  const model = { week: w, prev, idx, isLatest, matured: mat, maturedPrev: matPrev, weeks, trendWeeks: wk, generated: file.asOf }

  // ── hero ──
  const last4 = weeks.slice(Math.max(0, idx - 4), idx)
  const avg4 = last4.length === 4 && last4.every(x => x.gross != null) ? last4.reduce((s, x) => s + x.gross, 0) / 4 : null
  model.hero = {
    gross: nn(w.gross), wow: growth(w.gross, prev?.gross),
    orders: nn(w.orders), ordersDelta: growth(w.orders, prev?.orders),
    aov: nn(w.aov), aovDelta: growth(w.aov, prev?.aov),
    yoy: growth(w.gross, ly?.gross), yoyWeek: ly ? { start: ly.start, end: ly.end } : null,
    vs4w: growth(w.gross, avg4), avg4,
    rto: nn(mat?.logistics?.rtoPct), rtoDelta: diff(mat?.logistics?.rtoPct, matPrev?.logistics?.rtoPct),
    returns: nn(mat?.returns?.returnsPct), returnsDelta: diff(mat?.returns?.returnsPct, matPrev?.returns?.returnsPct),
    maturedLabel: mat?.label || null, maturedShort: mat ? `W${mat.week}` : null,
  }
  model.hero.summary = summaryLines({ w, prev, mat, matPrev, supply })

  // ── month target ──
  const target = T.monthlyRevenue?.[month] ?? null
  let pace = null
  if (mtd && mtd.gross != null && mtd.days > 0) pace = paceCalc(mtd.gross, mtd.days, daysInMonth(`${month}-01`), target)
  model.target = pace && pace.target ? { ...pace, month: monthName(`${month}-01`) } : null
  model.pace = pace

  // ── channels ──
  const chOf = (wkObj, name) => wkObj?.channels?.[name] || null
  const grossTotal = nn(w.gross)
  const chRow = name => {
    const c = chOf(w, name), p = chOf(prev, name)
    if (!c || c.gross == null) return null
    return {
      name, gross: c.gross, net: nn(c.net), share: grossTotal > 0 ? (c.gross / grossTotal) * 100 : null,
      wow: growth(c.gross, p?.gross), cm1: nn(c.cm1), cm2: nn(c.cm2),
      cm1Pct: c.cm1 != null && c.net > 0 ? (c.cm1 / c.net) * 100 : null,
      cm2Pct: c.cm2 != null && c.net > 0 ? (c.cm2 / c.net) * 100 : null,
    }
  }
  const pnlRows = PNL_CHANNELS.map(chRow).filter(Boolean).sort((a, b) => b.gross - a.gross)
  const small = ['CRED', 'Firstcry', 'International']
  const smallRows = small.map(n => chRow(n)).filter(Boolean)
  const revenueOnly = [chRow('EBO'), chRow('Myntra')].filter(Boolean)
  if (smallRows.length) {
    const g = smallRows.reduce((s, r) => s + r.gross, 0)
    const pg = small.reduce((s, n) => s + (chOf(prev, n)?.gross || 0), 0)
    revenueOnly.push({ name: smallRows.map(r => (r.name === 'International' ? 'Intl' : r.name)).join(' · '), gross: g, share: grossTotal > 0 ? (g / grossTotal) * 100 : null, wow: growth(g, pg || null), cm2Pct: null })
  }
  revenueOnly.sort((a, b) => b.gross - a.gross)
  const pnlGross = pnlRows.reduce((s, r) => s + r.gross, 0)
  const t = w.totals || {}, tp = prev?.totals || {}
  model.channels = {
    pnl: pnlRows, revenueOnly, maxGross: Math.max(1, ...pnlRows.map(r => r.gross), ...revenueOnly.map(r => r.gross)),
    total: pnlRows.length ? {
      count: pnlRows.length, gross: pnlGross, shareOfRevenue: grossTotal > 0 ? (pnlGross / grossTotal) * 100 : null,
      cm1Pct: nn(t.cm1Pct), cm2: nn(t.cm2), cm2Pct: nn(t.cm2Pct), cm2Delta: diff(t.cm2Pct, tp.cm2Pct), cm2Channels: pnlRows.filter(r => r.cm2 != null).length,
    } : null,
  }

  // ── trend (8 weeks) ──
  model.trend = wk.map(x => ({ label: `W${x.week}`, gross: nn(x.gross), d2cCm2Pct: nn(x.d2cCm2Pct), current: x.start === w.start }))

  // ── KPI cards ──
  const spark = (get, arr = wk) => arr.map(get).map(nn)
  model.kpis = {
    net: w.net != null ? { kind: 'pct', higher: true, value: w.net, delta: growth(w.net, prev?.net), sub: w.gross > 0 ? `${inNum((w.net / w.gross) * 100, 1)}% of gross` : null, spark: spark(x => x.net) } : null,
    orders: w.orders != null ? { kind: 'pct', higher: true, value: w.orders, delta: growth(w.orders, prev?.orders), sub: w.aov != null ? `AOV ₹${Math.round(w.aov).toLocaleString('en-IN')}` : null, spark: spark(x => x.orders) } : null,
    discount: w.d2cDiscountPct != null ? { kind: 'pts', higher: false, value: w.d2cDiscountPct, delta: diff(w.d2cDiscountPct, prev?.d2cDiscountPct), sub: 'of list price', spark: spark(x => x.d2cDiscountPct) } : null,
    returns: mat?.returns?.returnsPct != null ? { kind: 'pts', higher: false, value: mat.returns.returnsPct, delta: diff(mat.returns.returnsPct, matPrev?.returns?.returnsPct), sub: `${mat.label ? 'W' + mat.week : ''} orders`.trim(), spark: (file.matured || []).map(m => nn(m.returns?.returnsPct)) } : null,
  }

  // ── marketing & customers ──
  const ads = w.ads || {}, adsPrev = prev?.ads || {}
  const groups = PLATFORM_GROUPS.map(name => ({ name, spend: nn(ads.spendByGroup?.[name]), roas: nn(ads.roasByPlatform?.[name]) })).filter(g => g.spend != null && g.spend > 0)
  model.marketing = {
    spend: ads.spend != null ? { kind: 'pct', higher: null, value: ads.spend, delta: growth(ads.spend, adsPrev.spend), spark: spark(x => x.ads?.spend) } : null,
    roas: ads.roas != null ? { kind: 'x', higher: true, value: ads.roas, delta: diff(ads.roas, adsPrev.roas), spark: spark(x => x.ads?.roas) } : null,
    cac: ads.cac != null ? { kind: 'rs', higher: false, value: ads.cac, delta: diff(ads.cac, adsPrev.cac), spark: spark(x => x.ads?.cac) } : null,
    groups, maxSpend: Math.max(1, ...groups.map(g => g.spend)),
  }
  const cu = w.customers || {}, cuPrev = prev?.customers || {}
  model.customers = {
    repeatRevenue: cu.repeatRevenuePct != null ? { kind: 'pts', higher: true, value: cu.repeatRevenuePct, delta: diff(cu.repeatRevenuePct, cuPrev.repeatRevenuePct), sub: cu.repeatCustomersPct != null ? `repeat customers ${inNum(cu.repeatCustomersPct, 1)}%` : null, spark: spark(x => x.customers?.repeatRevenuePct) } : null,
    newCustomers: cu.newCustomers != null ? { kind: 'pct', higher: true, value: cu.newCustomers, delta: growth(cu.newCustomers, cuPrev.newCustomers), spark: spark(x => x.customers?.newCustomers) } : null,
    cir: w.cirPct != null ? { kind: 'pts', higher: false, value: w.cirPct, delta: diff(w.cirPct, prev?.cirPct), sub: w.exchangePct != null ? `exchange ${inNum(w.exchangePct, 1)}%` : null, spark: spark(x => x.cirPct) } : null,
    contacts: nn(support?.contactsPer100Orders), whatsapp: nn(support?.whatsappFirstReplyMin), abandon: nn(support?.callAbandonmentPct),
  }

  // ── supply (latest week only: the file holds a snapshot of now) ──
  if (supply) {
    const low = (supply.topSellersLow || []).filter(r => r.daysLeft != null && r.daysLeft < 7)
    const skus = new Set(low.map(r => r.sku))
    const risk = low.reduce((s, r) => s + (r.revenueAtRiskPerWeek || 0), 0)
    model.supply = {
      lowSkus: skus.size, lowRows: low.length, atRisk: risk,
      rows: low.slice().sort((a, b) => (b.revenueAtRiskPerWeek || 0) - (a.revenueAtRiskPerWeek || 0)),
      stockValue: nn(supply.stockValue), doi: nn(supply.doi), inwardUnits: nn(supply.inwardUnits), inwardVendors: nn(supply.inwardVendors), oosLoss: nn(supply.oosLoss), excessValue: nn(supply.excessValue),
    }
  } else model.supply = null

  // ── fulfilment / logistics (matured) ──
  const f = mat?.fulfilment, fp = matPrev?.fulfilment, l = mat?.logistics, lp = matPrev?.logistics, r = mat?.reverse, rp = matPrev?.reverse
  const d2cGrossMat = (weeks.find(x => x.week === mat?.week)?.channels?.D2C?.gross) ?? null
  const item = (key, label, cur, prv, tgt, { higher = true, unit = '%', note } = {}) => (cur == null ? null : {
    key, label, value: cur, delta: diff(cur, prv), chip: chipOf(diff(cur, prv), unit === '#' ? 'n' : 'pts', higher), target: tgt ?? null, higher, unit, note: note || null,
    status: tgt != null ? (tgt > 0 ? statusVs(cur, tgt, higher) : statusVsZero(cur)) : null,
  })
  const cancelRs = f?.cancellationPct != null && d2cGrossMat > 0 ? (f.cancellationPct / 100) * d2cGrossMat : null
  model.fulfilment = f ? {
    orders: nn(f.orders),
    items: [
      item('proc', 'Processed within 24 h', f.processed24hPct, fp?.processed24hPct, T.fulfilment?.processed24hPctMin),
      item('stock', 'Stock available at order time', f.stockAvailablePct, fp?.stockAvailablePct, T.fulfilment?.stockAvailablePctMin),
      item('d5', 'Fulfilled within 5 days', f.fulfilled5dPct, fp?.fulfilled5dPct, T.fulfilment?.fulfilled5dPctMin),
      item('cancel', 'Cancellation %', f.cancellationPct, fp?.cancellationPct, T.fulfilment?.cancellationPctMax, { higher: false, note: cancelRs != null ? `≈ ${inr(cancelRs)}` : null }),
      item('split', 'Split shipments (multi-item)', f.splitShipmentPct, fp?.splitShipmentPct, T.fulfilment?.splitShipmentPctMax, { higher: false }),
      item('oos', 'OOS-blocked orders (no AWB in 72 h)', f.oosBlockedOrders, fp?.oosBlockedOrders, T.fulfilment?.oosBlockedMax, { higher: false, unit: '#' }),
    ].filter(Boolean),
  } : null
  const wh = (mat?.byWarehouse || []).filter(x => x.orders > 0)
  model.warehouses = wh.length ? wh.slice().sort((a, b) => (a.warehouse === 'No AWB') - (b.warehouse === 'No AWB') || b.orders - a.orders).map(x => ({
    code: x.warehouse, label: x.warehouse === 'No AWB' ? 'No AWB' : warehouseLabel(x.warehouse), orders: x.orders, share: nn(x.orderSharePct),
    processed: nn(x.processed24hPct), cancel: nn(x.cancelPct), grey: x.warehouse === 'No AWB',
    processedStatus: x.warehouse === 'No AWB' ? null : statusVs(x.processed24hPct, T.fulfilment?.processed24hPctMin, true),
    cancelStatus: x.warehouse === 'No AWB' ? null : statusVs(x.cancelPct, T.fulfilment?.cancellationPctMax, false),
  })) : null
  const TL = T.logistics || {}
  model.logistics = l ? {
    kpis: [
      item('del', 'Delivered %', l.deliveredPct, lp?.deliveredPct, TL.deliveredPctMin),
      item('edd', 'EDD breach', l.eddBreachPct, lp?.eddBreachPct, TL.eddBreachPctMax, { higher: false }),
      item('rto', 'RTO %', l.rtoPct, lp?.rtoPct, TL.rtoPctMax, { higher: false }),
      item('ndr', 'NDR (failed attempt)', l.ndrPct, lp?.ndrPct, TL.ndrPctMax, { higher: false }),
    ].filter(Boolean).map(k => ({ ...k, spark: (file.matured || []).map(m => nn(m.logistics?.[{ del: 'deliveredPct', edd: 'eddBreachPct', rto: 'rtoPct', ndr: 'ndrPct' }[k.key]])) })),
    forward: [
      item('pick', 'Picked up within 24 h', l.picked24hPct, lp?.picked24hPct, TL.picked24hPctMin),
      item('d3', 'Delivered within 3 days of pickup', l.delivered3dPct, lp?.delivered3dPct, TL.delivered3dPctMin),
      item('first', 'First-attempt success', l.firstAttemptPct, lp?.firstAttemptPct, TL.firstAttemptPctMin),
      item('ndr', 'NDR (failed attempt)', l.ndrPct, lp?.ndrPct, TL.ndrPctMax, { higher: false, note: l.ndrResolvedPct != null ? `${inNum(l.ndrResolvedPct, 0)}% resolved` : null }),
    ].filter(Boolean),
    reverse: r ? [
      item('rp2', 'Reverse pickup within 2 days', r.pickup2dPct, rp?.pickup2dPct, TL.reversePickup2dPctMin),
      item('rpc', 'Reverse pickup completed', r.pickupCompletedPct, rp?.pickupCompletedPct, TL.reversePickupCompletedPctMin),
      item('ref', 'Refund within 1 day of pickup', r.refund1dPct, rp?.refund1dPct, TL.refund1dPctMin),
      item('exd', 'Exchange forward delivered', r.exchangeDeliveredPct, rp?.exchangeDeliveredPct, TL.exchangeDeliveredPctMin),
    ].filter(Boolean) : [],
  } : null
  const cu2 = mat?.byCourier || []
  model.couriers = cu2.length ? cu2.filter(c => (c.sharePct ?? 0) >= 1).sort((a, b) => b.shipments - a.shipments).map(c => ({
    name: c.courier, shipments: c.shipments, share: nn(c.sharePct),
    cells: {
      picked: { v: nn(c.pickedWithin24hPct), s: statusVs(c.pickedWithin24hPct, TL.picked24hPctMin, true) },
      d3: { v: nn(c.delivered3dPct), s: statusVs(c.delivered3dPct, TL.delivered3dPctMin, true) },
      edd: { v: nn(c.eddBreachPct), s: statusVs(c.eddBreachPct, TL.eddBreachPctMax, false) },
      first: { v: nn(c.firstAttemptPct), s: statusVs(c.firstAttemptPct, TL.firstAttemptPctMin, true) },
      rto: { v: nn(c.rtoPct), s: statusVs(c.rtoPct, TL.rtoPctMax, false) },
    },
  })) : null

  // ── scorecard: 7 tiles ──
  const tiles = []
  const revVal = model.target ? model.target.pace : null
  tiles.push(model.target && isLatest ? {
    key: 'rev', label: 'Revenue', value: inr(revVal), unit: 'pace', ctx: `${inNum(model.target.pacePct * 100, 0)}% of ${inr(model.target.target, { cr: 0 })} target`,
    num: revVal, target: model.target.target, status: statusVs(revVal, model.target.target, true), tgtLabel: `Target ${inr(model.target.target, { cr: 0 })}`, chip: chipOf(model.hero.wow, 'pct', true), jump: 'sales',
  } : w.gross != null ? { key: 'rev', label: 'Revenue', value: inr(w.gross), unit: 'this week', ctx: model.hero.wow != null ? 'gross revenue' : null, num: null, target: null, status: null, chip: chipOf(model.hero.wow, 'pct', true), jump: 'sales' } : null)
  tiles.push(t.cm2Pct != null ? {
    key: 'profit', label: 'Profit', value: pctStr(t.cm2Pct), unit: 'CM2', ctx: `${t.cm2 != null ? inr(t.cm2, { cr: 2 }) + ' · ' : ''}${model.channels.total?.cm2Channels || 6} P&L channels`,
    num: t.cm2Pct, target: T.cm2PctMin ?? null, status: statusVs(t.cm2Pct, T.cm2PctMin, true), tgtLabel: T.cm2PctMin != null ? `Target ≥ ${T.cm2PctMin}%` : null, chip: chipOf(model.channels.total?.cm2Delta, 'pts', true), jump: 'sales',
  } : null)
  tiles.push(ads.roas != null ? {
    key: 'mkt', label: 'Marketing', value: `${inNum(ads.roas, 1)}x`, unit: 'ROAS', ctx: `All channels${ads.spend != null ? ' · ' + inr(ads.spend) : ''}`,
    num: ads.roas, target: T.roasMin ?? null, status: statusVs(ads.roas, T.roasMin, true), tgtLabel: T.roasMin != null ? `Target ≥ ${T.roasMin}x` : null, chip: chipOf(model.marketing.roas?.delta, 'x', true), jump: 'mkt',
  } : null)
  tiles.push(model.supply ? {
    key: 'supply', label: 'Supply', value: numStr(model.supply.lowSkus), unit: 'products low', ctx: 'Top sellers under 7 days',
    num: model.supply.lowSkus, target: T.supply?.lowSkusMax ?? null, status: T.supply?.lowSkusMax != null ? statusVsZero(Math.max(0, model.supply.lowSkus - T.supply.lowSkusMax)) : null,
    tgtLabel: T.supply?.lowSkusMax != null ? `Target ${T.supply.lowSkusMax}` : null, chip: null, higher: false, jump: 'supply',
  } : null)
  const fp1 = model.fulfilment?.items.find(i => i.key === 'proc')
  tiles.push(fp1 ? {
    key: 'ful', label: 'Fulfilment', value: pctStr(fp1.value), unit: 'in 24 h', ctx: `Matured ${model.hero.maturedShort} orders`, num: fp1.value, target: fp1.target, status: fp1.status,
    tgtLabel: fp1.target != null ? `Target ≥ ${fp1.target}%` : null, chip: chipOf(fp1.delta, 'pts', true), jump: 'ful',
  } : null)
  const dl = model.logistics?.kpis.find(i => i.key === 'del'), ed = model.logistics?.kpis.find(i => i.key === 'edd'), rt = model.logistics?.kpis.find(i => i.key === 'rto')
  tiles.push(dl ? {
    key: 'log', label: 'Logistics', value: pctStr(dl.value), unit: 'delivered', ctx: [ed && `EDD ${inNum(ed.value, 1)}%`, rt && `RTO ${inNum(rt.value, 1)}%`].filter(Boolean).join(' · ') || null,
    num: dl.value, target: dl.target, status: dl.status, tgtLabel: dl.target != null ? `Target ≥ ${dl.target}%` : null, chip: chipOf(dl.delta, 'pts', true), jump: 'log',
  } : null)
  tiles.push(cu.repeatRevenuePct != null ? {
    key: 'cust', label: 'Customers', value: pctStr(cu.repeatRevenuePct), unit: 'repeat', ctx: cu.repeatCustomersPct != null ? `Of revenue · cust. ${inNum(cu.repeatCustomersPct, 1)}%` : 'Of revenue',
    num: cu.repeatRevenuePct, target: T.repeatRevenuePctMin ?? null, status: statusVs(cu.repeatRevenuePct, T.repeatRevenuePctMin, true), tgtLabel: T.repeatRevenuePctMin != null ? `Target ≥ ${T.repeatRevenuePctMin}%` : null, chip: chipOf(model.customers.repeatRevenue?.delta, 'pts', true), jump: 'mkt',
  } : null)
  model.tiles = tiles.filter(x => x && x.value != null)

  // ── lost to operations (estimates) ──
  const parts = []
  if (model.supply && model.supply.oosLoss != null && model.supply.oosLoss > 0) parts.push({ key: 'oos', value: model.supply.oosLoss, label: 'orders waiting on stock (OOS loss, Inventory Health)' })
  if (cancelRs != null && isLatest) parts.push({ key: 'cancel', value: cancelRs, label: `cancelled orders (D2C, ${model.hero.maturedShort} cancellation % × gross)` })
  model.lost = parts.length >= 2 ? { total: parts.reduce((s, p) => s + p.value, 0), parts } : null

  // ── section status dots for "Jump to" ──
  const worst = (...ss) => (ss.includes('off') ? 'off' : ss.includes('watch') ? 'watch' : ss.includes('on') ? 'on' : null)
  const st = k => model.tiles.find(x => x.key === k)?.status || null
  model.sectionStatus = { sales: worst(st('rev'), st('profit')), mkt: worst(st('mkt'), st('cust')), supply: st('supply'), ful: st('ful'), log: st('log') }

  // ── tags next to section titles ──
  model.dataStatus = dataStatus(file)
  return model
}

// A change chip: ▲/▼ with the size, and good / bad / neu depending on whether up is the better direction (null = neutral).
export function chipOf(v, kind, higher = true) {
  if (v == null || isNaN(v)) return null
  const up = v >= 0
  const mag = Math.abs(v)
  if ((kind === 'pct' && mag < 0.0005) || (kind !== 'pct' && mag < 0.05)) return { up, cls: 'neu', text: '■ flat' }
  const txt = kind === 'pct' ? `${(mag * 100).toFixed(1)}%` : kind === 'pts' ? `${mag.toFixed(1)} pts` : kind === 'x' ? `${mag.toFixed(1)}x` : kind === 'rs' ? `₹${Math.round(mag).toLocaleString('en-IN')}` : kind === 'min' ? `${Math.round(mag)} min` : `${Math.round(mag).toLocaleString('en-IN')}`
  return { up, cls: higher == null ? 'neu' : up === higher ? 'good' : 'bad', text: `${up ? '▲' : '▼'} ${txt}` }
}

// One short plain-text line from the numbers (simple rules, no AI): revenue move, the channel that explains it, D2C CM2.
export function summaryLines({ w, prev, mat, matPrev, supply }) {
  const out = []
  const wow = growth(w.gross, prev?.gross)
  const names = ['D2C', 'Amazon', 'Flipkart', 'Blinkit', 'Instamart', 'Zepto', 'Offline Sales', 'EBO', 'Myntra']
  if (prev && wow != null) {
    let best = null
    for (const n of names) {
      const c = w.channels?.[n]?.gross, p = prev.channels?.[n]?.gross
      if (c == null || p == null || !(p > 0)) continue
      const d = c - p
      if (!best || (wow >= 0 ? d > best.d : d < best.d)) best = { n, d, g: (c - p) / p }
    }
    if (best && Math.abs(wow) >= 0.005 && ((wow >= 0 && best.d > 0) || (wow < 0 && best.d < 0))) {
      out.push(`${wow >= 0 ? 'Growth' : 'The drop'} came from **${best.n} (${best.g >= 0 ? '+' : '−'}${Math.abs(best.g * 100).toFixed(0)}%)**`)
    }
  }
  const c2 = w.d2cCm2Pct, c2p = prev?.d2cCm2Pct
  if (c2 != null && c2p != null && Math.abs(c2 - c2p) >= 1) out.push(`**D2C CM2 ${c2 < c2p ? 'fell' : 'rose'} to ${c2.toFixed(1)}%**`)
  const rto = mat?.logistics?.rtoPct, rtop = matPrev?.logistics?.rtoPct
  if (rto != null && rtop != null && Math.abs(rto - rtop) >= 1) out.push(`**RTO ${rto > rtop ? 'rose' : 'fell'} to ${rto.toFixed(1)}%** on matured orders`)
  if (supply) {
    const n = new Set((supply.topSellersLow || []).filter(r => r.daysLeft != null && r.daysLeft < 7).map(r => r.sku)).size
    if (n > 0) out.push(`**${n} top sellers** run low within a week`)
  }
  if (!out.length) return null
  const picked = out.slice(0, 3)
  const text = picked.length === 1 ? picked[0] : `${picked.slice(0, -1).join(', ')} and ${picked[picked.length - 1]}`
  return `${text}.`
}

// ── data status ─────────────────────────────────────────────────────────────────────────────────────
const IST_MON = MON
export function istStamp(iso) {
  if (!iso) return null
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600000)
  if (isNaN(d)) return null
  return `${d.getUTCDate()} ${IST_MON[d.getUTCMonth()]}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

// A date-only stamp (no time in the file) in the same style: "9 Dec".
const dayStamp = s => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${Number(s.slice(8, 10))} ${IST_MON[Number(s.slice(5, 7)) - 1]}` : null)

// Reasons, collapsed by wording: one row per distinct reason with the fields it explains.
export function hiddenItems(file) {
  const by = new Map()
  for (const [path, reason] of Object.entries(file?.sources?.reasons || {})) {
    const e = by.get(reason) || { reason, paths: [] }
    e.paths.push(path)
    by.set(reason, e)
  }
  return [...by.values()].map(e => ({ reason: e.reason, what: summarisePaths(e.paths) }))
}
function summarisePaths(paths) {
  const names = [...new Set(paths.map(p => p.replace(/^weeks\[\]\.channels\./, '').replace(/^weeks\[\]\./, '').replace(/^matured\[\]\./, '').replace(/^supply\./, '')))]
  return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ')
}

export function dataStatus(file, now = Date.now()) {
  const s = file?.sources || {}, b = s.blocks || {}
  const ageH = file?.asOf ? (now - new Date(file.asOf).getTime()) / 3600000 : null
  const rows = [
    { name: 'Sales · P&L · Ads', at: istStamp(b.weeks?.computedAt || file?.asOf), note: file?.reviewWeek ? `to ${Number(file.reviewWeek.end.slice(8))} ${IST_MON[Number(file.reviewWeek.end.slice(5, 7)) - 1]}` : null },
    { name: 'Inventory', at: istStamp(b.supply?.inventoryAsOf), note: null },
    { name: 'Inward', at: istStamp(b.supply?.inwardAsOf), note: null },
    { name: 'OOS loss', at: dayStamp(b.supply?.oosAsOf), note: null },
    { name: 'Fulfilment · Logistics', at: null, note: file?.maturedWeek ? `matured ${file.maturedWeek.label}` : null },
    { name: 'Support', at: null, note: file?.support ? `W${file.support.week}` : null },
  ].filter(r => r.at || r.note)
  return {
    ageHours: ageH, fresh: ageH != null && ageH <= 36 && !(s.warnings || []).length,
    asOfLabel: istStamp(file?.asOf), rows, warnings: s.warnings || [], hidden: hiddenItems(file),
    maturedNote: file?.maturedWeek ? `Fulfilment, logistics, RTO and returns use the latest matured week: orders and shipments at least 15 days old (${file.maturedWeek.label}).` : null,
    reviewNote: file?.reviewWeek ? `Sales, profit, marketing and supply use the review week (${file.reviewWeek.label}).` : null,
  }
}
