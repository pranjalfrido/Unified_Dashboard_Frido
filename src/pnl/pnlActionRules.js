// P&L action cards (ACTIONABLE_INSIGHTS_PLAN + audit B). Pure functions: read only what the channel tab already loaded
// (the margin watchlist engine's result, the Financial View rows, the tab KPIs). No SQL, no new numbers.
//
// ₹ impact unit for every P&L card: PER MONTH, the selected period's figure scaled to 30 days (ACTION_PNL.perMonthDays).
// One card per product group, and a product is named in one card only (a "claimed" set, in the order the cards are built).
// When the cost sheet is not loaded every COGS is an ASP estimate: ONE grey "cost sheet not loaded" Data check, and every
// COGS-based card (CM1, CM2 / loss, COGS, GM, scale-ads, channel past the bar) is left out. Price given up, S&D, returns work without COGS.
import { ACTION_PNL, ACTION_RULES } from '../config/metricTargets.js'
import { makeAction, dataCheck, exportButton, linkButton, simulateButton, inrShort, nameList } from '../actions/actionModel.js'

const P = ACTION_PNL
const pc = v => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`)
const x1 = v => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(2)}x`)

export function periodDays(startDate, endDate) {
  const a = Date.parse(`${String(startDate).slice(0, 10)}T00:00:00Z`), b = Date.parse(`${String(endDate).slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 864e5) + 1 : null
}

// Which cost line drags CM1 most: the same rule as the Biggest fixes orange tag (S&D when it is over half of COGS %).
export const dragOf = r => ((r.sndPct || 0) > (r.cogsPct || 0) * 0.5 ? 'S&D' : 'COGS')

// Price rise (as a fraction of today's price, units and costs unchanged) that lifts CM1 % to the bar.
export const priceRiseFor = (cm1Pct, bar) => {
  const c = cm1Pct / 100, b = bar / 100
  return b < 1 ? Math.max(0, (b - c) / (1 - b)) : null
}

export function buildPnlActions({ tab, title, margin, fvRows = [], kpi = null, cogsFailed = false, startDate, endDate, inProgress = false,
  returnsNotCaptured = false, canSimulate = false, simulateLabel = 'Simulate', mobNotListed = 0, spendAllocated = false } = {}) {
  if (!margin || inProgress) return []
  const out = []
  const days = periodDays(startDate, endDate)
  const scale = days ? P.perMonthDays / days : 1
  const perm = `pnl:${tab}`, nav = { page: 'pnl', sub: tab }
  const bars = margin.bars
  const rule = id => margin.rules.find(r => r.id === id)
  const claimed = new Set()
  const fresh = items => items.filter(it => !claimed.has(it.key))
  const claim = items => items.forEach(it => claimed.add(it.key))
  const est = it => !!it.row.cogsEstimated
  const month = v => Math.abs(v || 0) * scale
  const total = items => items.reduce((s, it) => s + month(it.impact), 0)
  const sorted = items => [...items].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
  const names = items => nameList(items.map(it => it.row.sc), P.maxNames)
  const exp = (label, items, extra, file) => exportButton(label, () => items.slice(0, P.maxExportRows).map(it => ({
    Tab: title, Product: it.row.sc, Category: it.row.cat, 'Gross (Rs)': Math.round(it.row.gross || 0), 'CM1 %': it.row.cm1Pct != null ? +it.row.cm1Pct.toFixed(1) : '', 'CM2 %': it.row.cm2Pct != null ? +it.row.cm2Pct.toFixed(1) : '',
    'S&D %': it.row.sndPct != null ? +it.row.sndPct.toFixed(1) : '', 'COGS %': it.row.cogsPct != null ? +it.row.cogsPct.toFixed(1) : '', 'Return %': it.row.returnPct != null ? +it.row.returnPct.toFixed(1) : '', ...(extra ? extra(it) : {}), 'Impact per month (Rs)': Math.round(month(it.impact)),
  })), file)
  const push = a => { const m = makeAction({ page: 'pnl', perm, nav, impactKind: 'loss', impactPer: 'month', ...a }); if (m && (m.severity === 'data' || m.impactInr == null || m.impactInr >= ACTION_RULES.minImpactInr)) out.push(m) }
  const simBtn = items => (canSimulate && items[0] ? simulateButton(simulateLabel, items[0].key) : null)

  // ── Data checks (grey) ───────────────────────────────────────────────────────────────────────────────────────
  if (cogsFailed) {
    out.push(dataCheck({ id: `pnl-${tab}-cost-sheet`, page: 'pnl', perm, nav, problem: `${title}: the cost sheet did not load, so every COGS is an estimate from ASP`,
      why: 'Margin cards that depend on COGS (CM1, CM2, COGS, GM) are paused until it loads.', action: 'Refresh the page; if it stays like this, ask Data to check the cost sheet feed.' }))
  }
  const over = fvRows.filter(r => r.net > 0 && r.cogsPct != null && r.cogsPct > P.cogsOverNetPct && !PNL_SKIP(r) && margin.derived[`${r.cat}::${r.sc}`]?.material)
  if (over.length && !cogsFailed) {
    out.push(dataCheck({ id: `pnl-${tab}-cogs-over-net`, page: 'pnl', perm, nav, problem: `${title}: ${over.length} product${over.length > 1 ? 's' : ''} with COGS above ${P.cogsOverNetPct}% of net revenue`,
      why: 'A cost that is higher than the whole sale is almost always a wrong cost or unit, not a business problem.', action: `Check the cost entry for ${nameList(over.map(r => r.sc), P.maxNames)}.`,
      button: exportButton('Export these products', () => over.map(r => ({ Tab: title, Product: r.sc, 'COGS %': +r.cogsPct.toFixed(1), 'Net (Rs)': Math.round(r.net) })), `pnl_${tab}_cogs_over_net.csv`) }))
  }
  if (returnsNotCaptured) {
    out.push(dataCheck({ id: `pnl-${tab}-returns-missing`, page: 'pnl', perm, nav, problem: `${title}: returns are not captured for this channel`, why: 'Net revenue and the return rules (returns above bar, returns up) cannot be judged here.', action: 'Ask Data whether the return feed for this channel can be added.' }))
  }
  if (mobNotListed > 0) {
    out.push(dataCheck({ id: `pnl-${tab}-mobility-list`, page: 'pnl', perm, nav, problem: `${title}: ${mobNotListed} Mobility product${mobNotListed > 1 ? 's are' : ' is'} not on the Mobility list`, why: 'Their net revenue is left out of the Mobility override.', action: 'Add the missing products to the Mobility list.' }))
  }

  // ── 1. Channel past the CM1 bar: top 3 products (COGS based) ──────────────────────────────────────────────────
  const cm1 = rule('cm1')
  const cm1Items = cm1 && !cogsFailed ? sorted(cm1.items).filter(it => !est(it)) : []
  if (cm1Items.length && kpi?.cm1Pct != null && bars.cm1 != null && kpi.cm1Pct < bars.cm1) {
    const top = cm1Items.slice(0, P.maxNames)
    claim(top)
    const lines = top.map(it => `${it.row.sc} (${dragOf(it.row) === 'S&D' ? 'check weight slab and courier' : `raise price ~${((priceRiseFor(it.row.cm1Pct, bars.cm1) || 0) * 100).toFixed(0)}% or cut cost`})`)
    push({ id: `pnl-${tab}-channel-cm1`, severity: 'bad', problem: `${title} CM1 is ${pc(kpi.cm1Pct)} against the ${bars.cm1}% bar`,
      why: `${top.length === 1 ? 'One product carries' : `${top.length} products carry`} the biggest ₹ gap: ${names(top)}.`, action: `Fix first: ${lines.join('; ')}.`, owner: 'Category', impactInr: total(top),
      button: simBtn(top) || exp('Export these products', top, null, `pnl_${tab}_cm1_top.csv`) })
  }

  // ── 2. Loss after ads (CM2 < 0, real ad spend): pause / cap ads or raise price; "thin" folded in as a warn card ─
  const loss = rule('loss')
  const lossItems = loss && !cogsFailed ? sorted(fresh(loss.items)).filter(it => !est(it) && it.row.spend > 0) : []
  if (lossItems.length) {
    claim(lossItems)
    const top = lossItems.slice(0, P.maxNames)
    const d = margin.derived
    const roasTxt = top.map(it => `${it.row.sc} ${x1(it.row.roas)} vs breakeven ${x1(d[it.key]?.beRoas)}`).join('; ')
    push({ id: `pnl-${tab}-loss-after-ads`, severity: 'bad', problem: `${lossItems.length} product${lossItems.length > 1 ? 's lose' : ' loses'} money after ads on ${title}`,
      why: `ROAS is below breakeven: ${roasTxt}.`, action: `Pause or cap ads on ${names(lossItems)}, or raise their price.`, owner: 'Marketing', impactInr: total(lossItems),
      button: exp('Export these products', lossItems, it => ({ ROAS: it.row.roas != null ? +it.row.roas.toFixed(2) : '', 'Breakeven ROAS': d[it.key]?.beRoas != null ? +d[it.key].beRoas.toFixed(2) : '' }), `pnl_${tab}_loss_after_ads.csv`) })
  }
  const thin = rule('thin')
  const thinItems = thin && !cogsFailed ? sorted(fresh(thin.items)).filter(it => !est(it) && it.row.spend > 0) : []
  if (thinItems.length) {
    claim(thinItems)
    push({ id: `pnl-${tab}-thin-roas`, severity: 'warn', problem: `${thinItems.length} product${thinItems.length > 1 ? 's' : ''} below the ${bars.cm2Target}% CM2 target on ${title}`,
      why: 'ROAS is under the level that gives the target margin.', action: `Lower bids on ${names(thinItems)} until ROAS reaches the "CM2 at ${bars.cm2Target}%" level of the Breakeven ROAS calculator.`, owner: 'Marketing', impactInr: total(thinItems),
      button: exp('Export these products', thinItems, it => ({ ROAS: it.row.roas != null ? +it.row.roas.toFixed(2) : '', 'ROAS needed': margin.derived[it.key]?.roasNeeded != null ? +margin.derived[it.key].roasNeeded.toFixed(2) : '' }), `pnl_${tab}_thin_roas.csv`) })
  }

  // ── 3. Below the CM1 bar, by cost driver (S&D works without COGS: it joins the S&D card; COGS needs the cost sheet) ──
  const cmAll = cm1 ? sorted(fresh(cm1.items)) : []
  const cogsLed = cogsFailed ? [] : cmAll.filter(it => !est(it) && dragOf(it.row) === 'COGS')
  const sndFromCm1 = cogsFailed ? [] : cmAll.filter(it => !est(it) && dragOf(it.row) === 'S&D')
  if (cogsLed.length) {
    claim(cogsLed)
    const t = cogsLed[0], rise = priceRiseFor(t.row.cm1Pct, bars.cm1)
    const targetCogs = t.row.net > 0 ? Math.max(0, t.row.cogsPct - (bars.cm1 - t.row.cm1Pct)) : null
    push({ id: `pnl-${tab}-cm1-cogs`, severity: 'bad', problem: `${cogsLed.length} product${cogsLed.length > 1 ? 's' : ''} below the ${bars.cm1}% CM1 bar because of COGS on ${title}`,
      why: `${t.row.sc}: CM1 ${pc(t.row.cm1Pct)}, COGS ${pc(t.row.cogsPct)} of net.`,
      action: `Raise the price of ${t.row.sc} by about ${rise != null ? (rise * 100).toFixed(0) : '—'}% to reach ${bars.cm1}%, or renegotiate its cost to about ${pc(targetCogs)} of net${cogsLed.length > 1 ? `; same check for ${nameList(cogsLed.slice(1).map(it => it.row.sc), 2)}` : ''}.`,
      owner: 'Category', impactInr: total(cogsLed), button: simBtn(cogsLed) || exp('Export these products', cogsLed, null, `pnl_${tab}_cm1_cogs.csv`) })
  }
  // S&D: (a) below the CM1 bar and S&D-led, (b) S&D above the S&D limit (any product, does not need COGS)
  const sndAbove = sorted(fresh(fvRows.filter(r => r.sndPct != null && r.sndPct > P.sndPctMax && margin.derived[`${r.cat}::${r.sc}`]?.material && !PNL_SKIP(r))
    .map(r => ({ row: r, key: `${r.cat}::${r.sc}`, impact: -((r.sndPct - P.sndPctMax) / 100) * (r.net || 0) }))))
  const sndKeys = new Set()
  const sndItems = [...sndFromCm1, ...sndAbove].filter(it => (sndKeys.has(it.key) ? false : (sndKeys.add(it.key), true)))
  if (sndItems.length) {
    claim(sndItems)
    const t = sndItems[0]
    push({ id: `pnl-${tab}-snd`, severity: 'warn', problem: `${sndItems.length} product${sndItems.length > 1 ? 's' : ''} ship at a high S&D cost on ${title}`,
      why: `${t.row.sc}: S&D is ${pc(t.row.sndPct)} of net (limit ${P.sndPctMax}%).`,
      action: `Check the weight slab, pack size and courier mix for ${names(sndItems)}.`, owner: 'Logistics', impactInr: total(sndItems),
      button: linkButton('Open logistics cost', { page: 'logistics-cost' }, { category: t.row.cat, product: t.row.sc }) })
  }
  // COGS / GM above bar, not already handled
  const cogsBar = [...(rule('cogs')?.items || []), ...(rule('gm')?.items || [])]
  const cogsBarItems = cogsFailed ? [] : sorted(fresh(cogsBar).filter(it => !est(it)))
  const cbKeys = new Set(), cbList = cogsBarItems.filter(it => (cbKeys.has(it.key) ? false : (cbKeys.add(it.key), true)))
  if (cbList.length) {
    claim(cbList)
    const t = cbList[0]
    push({ id: `pnl-${tab}-cogs-bar`, severity: 'warn', problem: `${cbList.length} product${cbList.length > 1 ? 's' : ''} with COGS above ${bars.cogs}% of net on ${title}`,
      why: `${t.row.sc}: COGS ${pc(t.row.cogsPct)}${t.row.gmPct != null ? `, gross margin ${pc(t.row.gmPct)}` : ''}.`, action: `Renegotiate the cost or re-price ${names(cbList)}.`, owner: 'Category', impactInr: total(cbList),
      button: simBtn(cbList) || exp('Export these products', cbList, null, `pnl_${tab}_cogs_bar.csv`) })
  }

  // ── 4. COGS estimated on individual products (sheet loaded) -> Finance confirm cost ────────────────────────────
  if (!cogsFailed) {
    const estRows = fvRows.filter(r => r.cogsEstimated && margin.derived[`${r.cat}::${r.sc}`]?.material && !PNL_SKIP(r))
    if (estRows.length) {
      const by = [...estRows].sort((a, b) => (b.gross || 0) - (a.gross || 0))
      push({ id: `pnl-${tab}-cogs-estimated`, severity: 'warn', problem: `${estRows.length} product${estRows.length > 1 ? 's' : ''} on ${title} use an estimated COGS (no cost in the sheet)`,
        why: 'Their margins, and any margin card about them, are not reliable until a real cost is entered.', action: `Finance: confirm the cost of ${nameList(by.map(r => r.sc), P.maxNames)}.`, owner: 'Finance', impactInr: null,
        button: exportButton('Export these products', () => by.slice(0, P.maxExportRows).map(r => ({ Tab: title, Product: r.sc, Category: r.cat, 'Gross (Rs)': Math.round(r.gross || 0), 'COGS %': r.cogsPct != null ? +r.cogsPct.toFixed(1) : '' })), `pnl_${tab}_cogs_estimated.csv`) })
    }
  }

  // ── 5. Price given up (ASP down > bar vs last period): works without COGS ─────────────────────────────────────
  const asp = rule('asp')
  const aspItems = asp ? sorted(asp.items) : []
  if (aspItems.length) {
    const d = margin.derived, t = aspItems[0]
    const drop = it => (d[it.key]?.prevAsp > 0 ? (d[it.key].prevAsp - d[it.key].asp) / d[it.key].prevAsp * 100 : null)
    push({ id: `pnl-${tab}-price-given-up`, severity: 'warn', problem: `${aspItems.length} product${aspItems.length > 1 ? 's' : ''} sold at a lower price on ${title} (ASP down more than ${bars.aspDrop}%)`,
      why: `${t.row.sc}: ASP fell ${pc(drop(t))} to ₹${Math.round(d[t.key].asp).toLocaleString('en-IN')}.`, action: `Check the discount, coupon or price override on ${names(aspItems)}.`, owner: 'Category', impactInr: total(aspItems),
      button: exp('Export these products', aspItems, it => ({ 'ASP now (Rs)': Math.round(d[it.key].asp), 'ASP before (Rs)': Math.round(d[it.key].prevAsp), 'ASP change %': drop(it) != null ? -+drop(it).toFixed(1) : '' }), `pnl_${tab}_price_given_up.csv`) })
  }

  // ── 6. Returns above bar, and returns jumping vs last period (different products in each card) ────────────────
  const ret = rule('ret')
  const retItems = ret ? sorted(ret.items) : []
  const retKeys = new Set(retItems.map(it => it.key))
  if (retItems.length) {
    const t = retItems[0]
    push({ id: `pnl-${tab}-returns`, severity: 'warn', problem: `${retItems.length} product${retItems.length > 1 ? 's' : ''} return more than ${bars.ret}% on ${title}`,
      why: `${t.row.sc} returns ${pc(t.row.returnPct)} of its sales (₹${inrShort(month(t.impact)).replace('₹', '')} a month).`, action: `Open Return analysis for ${names(retItems)} and fix the main reason (size, quality, listing).`, owner: 'Category', impactInr: total(retItems),
      button: tab === 'shopify' ? linkButton('Open Return analysis', { page: 'sales', sub: 'shopify' }, { product: t.row.sc }) : exp('Export these products', retItems, null, `pnl_${tab}_returns.csv`) })
  }
  const retup = rule('retup')
  const retupItems = retup ? sorted(retup.items).filter(it => !retKeys.has(it.key)) : []
  if (retupItems.length) {
    const d = margin.derived, t = retupItems[0]
    push({ id: `pnl-${tab}-returns-up`, severity: 'warn', problem: `${retupItems.length} product${retupItems.length > 1 ? 's' : ''} saw returns jump on ${title} (up more than ${bars.retUp} pts vs last period)`,
      why: `${t.row.sc}: ${pc(d[t.key]?.prevRetPct)} to ${pc(t.row.returnPct)}.`, action: `Check the latest batch, listing change or courier for ${names(retupItems)}.`, owner: 'Ops', impactInr: total(retupItems),
      button: exp('Export these products', retupItems, it => ({ 'Return % before': d[it.key]?.prevRetPct != null ? +d[it.key].prevRetPct.toFixed(1) : '' }), `pnl_${tab}_returns_up.csv`) })
  }

  // ── 7. Scale ads where ROAS is strong (good card; needs real COGS and real ad spend) ────────────────────────
  if (!cogsFailed && !spendAllocated && bars.cm2Target != null) {
    const strong = fvRows.filter(r => r.spend > 0 && r.roas >= P.scaleMinRoas && r.cm2Pct != null && r.cm2Pct >= bars.cm2Target * P.scaleCm2Mult && !r.cogsEstimated
      && margin.derived[`${r.cat}::${r.sc}`]?.material && !claimed.has(`${r.cat}::${r.sc}`) && !PNL_SKIP(r)).sort((a, b) => b.cm2 - a.cm2)
    if (strong.length) {
      push({ id: `pnl-${tab}-scale-ads`, severity: 'good', problem: `${strong.length} product${strong.length > 1 ? 's' : ''} earn well after ads on ${title} (CM2 at least ${P.scaleCm2Mult}x the ${bars.cm2Target}% target)`,
        why: `${strong[0].sc}: ROAS ${x1(strong[0].roas)}, CM2 ${pc(strong[0].cm2Pct)}.`, action: `Raise the ad budget on ${nameList(strong.map(r => r.sc), P.maxNames)} and watch ROAS.`, owner: 'Marketing', impactInr: null,
        button: exportButton('Export these products', () => strong.map(r => ({ Tab: title, Product: r.sc, ROAS: +r.roas.toFixed(2), 'CM2 %': +r.cm2Pct.toFixed(1), 'Spend (Rs)': Math.round(r.spend) })), `pnl_${tab}_scale_ads.csv`) })
    }
  }
  return out
}

function PNL_SKIP(r) { return r.sc === 'Others' }
