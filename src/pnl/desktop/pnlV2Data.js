// Pure helpers for the new P&L desktop layout. Nothing here calculates a new business figure: every ₹ and % comes from the
// numbers the old page already shows (kpiSummary, prevSummary, buildFinancialRows rows); this file only arranges them
// (bridge steps, the Room-for-ads box, the Overall channel comparison).
// Change direction: a delta is 'good' when it moves the right way; costs (returns, COGS, S&D, ad spend) are inverted.

export const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const has = v => typeof v === 'number' && Number.isFinite(v)
// same rule as the old badges: no comparison unless the previous value is > 0
export const pctChange = (cur, prev) => (has(cur) && has(prev) && prev > 0 ? (cur - prev) / prev * 100 : null)
export const pctOf = (n, d) => (has(n) && has(d) && d > 0 ? n / d * 100 : null)

// ── Bridge: Gross → Returns → GST → Net → COGS → GM → S&D → CM1 → Ad spend → CM2 → CM3 → EBITDA ──
// Steps with no source are dropped, never drawn as zero. GST is a residual (gross − returns − net), so the first four steps
// always add up to gross exactly; it is the GST in what was kept plus a small reconciliation to the Sales net.
// prev: prevSummary ({status:'ready', net, returnRev, cogs, gm, snd, cm1, spend, cm2}) or anything else (no change shown).
// offlinePnl: { cm2Costs, cm3Costs, ebitdaCosts, cm2, cm2Pct, cm3, cm3Pct, ebitda, ebitdaPct } — offline-only extra levels.
export function bridgeSteps({ gross, returnRev, net, kpi, prev, prevGross, flags = {}, offlinePnl = null }) {
  const k = kpi || {}
  const ready = prev?.status === 'ready'
  const pv = key => (ready && has(prev[key]) ? prev[key] : null)
  const steps = []
  const ofGross = v => pctOf(v, gross)
  steps.push({ key: 'gross', label: 'Gross', kind: 'total', value: gross, sub: 'incl. GST', change: pctChange(gross, prevGross), inverse: false })
  const retOn = !flags.returnsNotCaptured && has(returnRev)
  if (retOn) steps.push({ key: 'returns', label: flags.creditNotes ? 'Credit notes' : 'Expected returns', kind: 'cost', value: -returnRev, sub: `${ofGross(returnRev)?.toFixed(1) ?? '—'}% of gross`, change: ready ? pctChange(returnRev, pv('returnRev')) : null, inverse: true })
  const gstVal = gross - (retOn ? returnRev : 0) - net
  steps.push({ key: 'gst', label: 'GST', kind: 'cost', value: -gstVal, sub: `${ofGross(gstVal)?.toFixed(1) ?? '—'}% of gross`, change: null, inverse: true })
  steps.push({ key: 'net', label: 'Net revenue', kind: 'total', value: net, sub: `${ofGross(net)?.toFixed(1) ?? '—'}% of gross`, change: ready ? pctChange(net, pv('net')) : null, inverse: false })
  if (flags.inProgress) return steps
  if (has(k.actualNet) && k.actualNet < net - 0.5) steps.push({ key: 'actualNet', label: 'Net, actual', kind: 'total', value: k.actualNet, sub: 'product detail only', change: null, inverse: false, minor: true })
  const costStep = (key, label, v, pct, pkey, tip) => { if (has(v)) steps.push({ key, label, kind: 'cost', value: -v, sub: pct != null ? `${pct.toFixed(1)}% of net` : '', change: ready ? pctChange(v, pv(pkey)) : null, inverse: true, tip }) }
  const totalStep = (key, label, v, pct, pkey, tip) => { if (has(v)) steps.push({ key, label, kind: 'total', value: v, sub: pct != null ? `${pct.toFixed(1)}% of net` : '', change: ready ? pctChange(v, pv(pkey)) : null, inverse: false, tip }) }
  // Builds a "What's inside?" hover tooltip as a list of {label, value} rows, e.g. Brand Marketing
  // ₹1.1L, Expo ₹0 — same numbers as the Cost mapping card's columns, just rolled up to this one bar.
  const breakdownTip = level => {
    const m = offlinePnl?.costBreakdown?.[level]
    if (!m || !Object.keys(m).length) return null
    // Same denominator as each cost bar's own "X% of net" badge (k.cm1NetCovered, falling back to
    // net) — so a breakdown row's % matches the % the surrounding tiles already show.
    const base = k.cm1NetCovered || net
    const rows = Object.entries(m).filter(([, v]) => v !== 0).map(([label, value]) => ({ label, value, pct: base > 0 ? Math.abs(value) / base * 100 : null }))
    return rows.length ? rows : null
  }
  costStep('cogs', 'COGS', k.cogs, k.cogsPct, 'cogs')
  totalStep('gm', 'Gross margin', k.gm, k.gmPct, 'gm')
  costStep('snd', 'S&D', k.snd, k.sndPct, 'snd')
  totalStep('cm1', 'CM1', k.cm1, k.cm1Pct, 'cm1')
  if (flags.showMarketing) costStep('spend', flags.spendAllocated ? 'Marketing (allocated)' : 'Ad spend', k.spend, k.spendPct, 'spend')
  if (flags.showMarketing) totalStep('cm2', 'CM2', k.cm2, k.cm2Pct, 'cm2')
  // Offline extra levels: CM2 (Performance Mktg) → CM3 (Brand Mktg + Expo) → EBITDA (fixed costs)
  if (offlinePnl && has(offlinePnl.cm2)) {
    if (offlinePnl.cm2Costs > 0 || has(offlinePnl.cm2)) costStep('offCm2Costs', 'Performance Mktg', offlinePnl.cm2Costs, offlinePnl.cm2Costs > 0 && k.cm1 > 0 ? offlinePnl.cm2Costs / (k.cm1NetCovered || net) * 100 : null, null, breakdownTip('cm2'))
    // Same denominator as each level's own % badge (k.cm1NetCovered falling back to net) — cost
    // rows show the positive magnitude since the row's own '−'/'=' label already carries the sign.
    const totBase = k.cm1NetCovered || net
    const totPct = v => totBase > 0 ? Math.abs(v) / totBase * 100 : null
    totalStep('offCm2', 'CM2', offlinePnl.cm2, offlinePnl.cm2Pct, null, [{ label: 'CM1', value: k.cm1, pct: totPct(k.cm1) }, { label: '− Performance Mktg', value: -(offlinePnl.cm2Costs || 0), pct: totPct(offlinePnl.cm2Costs) }, { label: '= CM2', value: offlinePnl.cm2, pct: totPct(offlinePnl.cm2), bold: true }])
    if (offlinePnl.cm3Costs > 0 || has(offlinePnl.cm3)) costStep('offCm3Costs', 'Brand & Expo', offlinePnl.cm3Costs, offlinePnl.cm3Costs > 0 && k.cm1 > 0 ? offlinePnl.cm3Costs / (k.cm1NetCovered || net) * 100 : null, null, breakdownTip('cm3'))
    totalStep('offCm3', 'CM3', offlinePnl.cm3, offlinePnl.cm3Pct, null, [{ label: 'CM2', value: offlinePnl.cm2, pct: totPct(offlinePnl.cm2) }, { label: '− Brand & Expo', value: -(offlinePnl.cm3Costs || 0), pct: totPct(offlinePnl.cm3Costs) }, { label: '= CM3', value: offlinePnl.cm3, pct: totPct(offlinePnl.cm3), bold: true }])
    if (offlinePnl.ebitdaCosts > 0 || has(offlinePnl.ebitda)) costStep('offEbitdaCosts', 'Fixed costs', offlinePnl.ebitdaCosts, offlinePnl.ebitdaCosts > 0 && k.cm1 > 0 ? offlinePnl.ebitdaCosts / (k.cm1NetCovered || net) * 100 : null, null, breakdownTip('ebitda'))
    totalStep('offEbitda', 'EBITDA', offlinePnl.ebitda, offlinePnl.ebitdaPct, null, [{ label: 'CM3', value: offlinePnl.cm3, pct: totPct(offlinePnl.cm3) }, { label: '− Fixed costs', value: -(offlinePnl.ebitdaCosts || 0), pct: totPct(offlinePnl.ebitdaCosts) }, { label: '= EBITDA', value: offlinePnl.ebitda, pct: totPct(offlinePnl.ebitda), bold: true }])
  }
  return steps
}

// Waterfall geometry: each step becomes a bar between two levels (0..1 of the gross). A total starts at 0; a cost hangs from the
// previous level down by its size (so a cost step "floats" between the totals either side of it).
export function bridgeBars(steps) {
  const top = Math.max(1, ...steps.map(s => Math.abs(s.value)))
  let level = 0
  return steps.map(s => {
    if (s.kind === 'total') { level = s.value; return { ...s, from: 0, to: s.value, top } }
    const from = level, to = level + s.value // value is negative
    level = to
    return { ...s, from, to, top }
  })
}

// ── Room for ads ──
// breakeven ROAS = gross ex GST of the CM1-covered rows ÷ CM1 (the table's own BE ROAS formula, at tab level).
// headroom % = ROAS ÷ breakeven − 1 (= CM1 ÷ ad spend − 1): positive means CM2 is still above zero.
export function roomForAds({ roas, spend, cm1, cm1ExcRev, cm1Pct, cm1Bar, allocated = false }) {
  const breakeven = has(cm1) && cm1 > 0 && has(cm1ExcRev) && cm1ExcRev > 0 ? cm1ExcRev / cm1 : null
  const hasAds = !allocated && has(roas) && has(spend) && spend > 0
  if (hasAds && breakeven != null) {
    const headroom = (roas / breakeven - 1) * 100
    return { mode: 'ads', roas, breakeven, headroom, adsUse: spend / cm1 * 100, tone: headroom < 0 ? 'bad' : headroom < 10 ? 'warn' : 'good' }
  }
  if (hasAds) return { mode: 'nobe', roas, tone: 'bad', text: 'No breakeven: CM1 is not positive' }
  if (has(cm1Pct) && has(cm1Bar)) return { mode: 'cm1', cm1Pct, bar: cm1Bar, gap: cm1Pct - cm1Bar, tone: cm1Pct < cm1Bar ? 'bad' : 'good' }
  return { mode: 'none' }
}

// Overall: ROAS and breakeven over the channels that have real ad spend (the same set for both, or the ratio means nothing).
export function overallRoom(entries) {
  const set = entries.filter(e => e.kpi && has(e.kpi.roas) && has(e.kpi.spend) && e.kpi.spend > 0 && has(e.kpi.cm1) && e.kpi.cm1 > 0 && has(e.kpi.cm1ExcRev))
  if (!set.length) return { mode: 'none', channels: [] }
  const exc = set.reduce((s, e) => s + e.kpi.roas * e.kpi.spend, 0) // Σ gross ex GST (roas = grossExc ÷ spend)
  const spend = set.reduce((s, e) => s + e.kpi.spend, 0), cm1 = set.reduce((s, e) => s + e.kpi.cm1, 0), cm1Exc = set.reduce((s, e) => s + e.kpi.cm1ExcRev, 0)
  const roas = exc / spend, breakeven = cm1Exc / cm1, headroom = (roas / breakeven - 1) * 100
  return { mode: 'ads', roas, breakeven, headroom, adsUse: spend / cm1 * 100, tone: headroom < 0 ? 'bad' : headroom < 10 ? 'warn' : 'good', channels: set.map(e => e.label) }
}

// ── Overall channel comparison ──
// entries: [{ id, label, gross, net, kpi (that channel's own kpiSummary), why: {gm?, cm1?, spend?, cm2?} (reason a cost is missing) }]
// Totals add only the channels that have the figure ("Totals are over those channels, never filled in").
export function comparisonTotals(entries) {
  const sum = f => entries.reduce((s, e) => s + num(f(e)), 0)
  const having = f => entries.filter(e => has(f(e)))
  const gm = having(e => e.kpi?.gm), cm1 = having(e => e.kpi?.cm1), cm2 = having(e => e.kpi?.cm2), spend = having(e => (e.allocated ? null : e.kpi?.spend)) // EBO's flat 1.5% allocation is not ad spend
  const cm1Net = cm1.reduce((s, e) => s + num(e.kpi.cm1NetCovered), 0), cm2Net = cm2.reduce((s, e) => s + num(e.kpi.cm2NetCovered), 0), gmNet = gm.reduce((s, e) => s + num(e.kpi.actualNet), 0)
  const cm1Sum = cm1.reduce((s, e) => s + e.kpi.cm1, 0), cm2Sum = cm2.reduce((s, e) => s + e.kpi.cm2, 0), gmSum = gm.reduce((s, e) => s + e.kpi.gm, 0)
  return {
    gross: sum(e => e.gross), net: sum(e => e.net),
    gm: { value: gm.length ? gmSum : null, pct: gmNet > 0 ? gmSum / gmNet * 100 : null, n: gm.length },
    cm1: { value: cm1.length ? cm1Sum : null, pct: cm1Net > 0 ? cm1Sum / cm1Net * 100 : null, n: cm1.length },
    cm2: { value: cm2.length ? cm2Sum : null, pct: cm2Net > 0 ? cm2Sum / cm2Net * 100 : null, n: cm2.length },
    spend: { value: spend.length ? spend.reduce((s, e) => s + e.kpi.spend, 0) : null, n: spend.length },
    channels: entries.length,
  }
}

// one row per calendar date (several channels carry more than one row per date)
function dedupeDaily(daily) {
  const by = {}
  ;(daily || []).forEach(d => { const r = by[d.date] || (by[d.date] = { date: d.date, rev: 0, excRev: 0 }); r.rev += d.rev || 0; r.excRev += d.excRev || 0 })
  return Object.values(by).sort((a, b) => a.date.localeCompare(b.date))
}

export function chartRowsOf({ daily, prevDaily, net }) {
  const cur = dedupeDaily(daily), prv = dedupeDaily(prevDaily)
  const sumExc = cur.reduce((s, d) => s + d.excRev, 0)
  // Net revenue per day = that day's ex-GST revenue scaled so the days add up to the tab's Net revenue (the same
  // proportional split the old page uses for its small trend lines).
  const scale = sumExc > 0 ? net / sumExc : 0
  return cur.map((d, i) => ({ date: d.date, gross: d.rev, net: d.excRev * scale, prevGross: prv[i] ? prv[i].rev : null, prevExc: prv[i] ? prv[i].excRev : null }))
}

