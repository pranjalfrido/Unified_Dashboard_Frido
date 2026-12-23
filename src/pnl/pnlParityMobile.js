// Phone / tablet P&L parity with the desktop channel tabs (docs/responsive/MOBILE_PARITY.md M17-M21). Pure helpers: every figure comes
// from the desktop source-of-truth functions (pnl/desktop/pnlV2Data.js, config/metricTargets.js); this file only arranges them for the
// phone tiles. Nothing here calculates a new business figure.
import { returnPctByChannel } from '../config/metricTargets.js'
import { bridgeSteps, bridgeBars, roomForAds, overallRoom, comparisonTotals, pctChange } from './desktop/pnlV2Data.js'

export { roomForAds, pctChange }

// P&L tab id -> the key of config/metricTargets.js `returnPctByChannel` (same table as PnLChannelTabV2)
const PNL_RET_KEY = { shopify: 'Shopify', amazon: 'Amazon', flipkart: 'Flipkart', myntra: 'Myntra', ebo: 'EBO', cred: 'CRED', firstcry: 'Firstcry', blinkit: 'Blinkit', instamart: 'Instamart', zepto: 'Zepto', offline: 'offline_sales' }

// Return % of a channel tab, as PnLChannelTabV2: returned revenue (the "Expected returns" / "Credit notes" step) ÷ gross; the change is
// in points against the previous period's own returned revenue ÷ previous gross. Overall takes the Sales total return % (no change).
export function returnView({ tab, gross, returnRev, prevGross, prevReturnRev, returnsNotCaptured, overallReturnPct = null }) {
  if (tab === 'all') return { pct: overallReturnPct, prev: null, change: null, limit: null, na: overallReturnPct == null }
  const pct = !returnsNotCaptured && tab !== 'international' && gross > 0 ? returnRev / gross * 100 : null
  const prev = typeof prevReturnRev === 'number' && prevGross > 0 ? prevReturnRev / prevGross * 100 : null
  return { pct, prev, change: pct != null && prev != null ? pct - prev : null, limit: returnPctByChannel[PNL_RET_KEY[tab]]?.red ?? null, na: pct == null }
}

// Overall: totals over the channels that have each figure, ROAS / breakeven over the channels with real ad spend (PnLOverallV2).
export function overallSummary(entries = []) {
  const tot = comparisonTotals(entries)
  const room = overallRoom(entries.filter(e => !e.allocated))
  const spendEntries = entries.filter(e => !e.allocated && e.kpi?.spend != null && e.kpi.spend > 0)
  return { tot, room, adSpend: spendEntries.reduce((s, e) => s + e.kpi.spend, 0) }
}

// "Where each rupee goes" steps (desktop bridge): Gross, Expected returns / Credit notes, GST, Net, COGS, Gross margin, S&D, CM1, [Ad spend, CM2], [offline: CM2, CM3, EBITDA].
export function bridgeRows({ gross, returnRev, net, kpi, prevSummary, prevGross, flags, overall = null, estimatedDays = 0, offlinePnl = null }) {
  if (overall) {
    const { tot, adSpend } = overall
    return bridgeBars(bridgeSteps({ gross, returnRev: null, net, kpi: { gm: tot.gm.value, gmPct: tot.gm.pct, cm1: tot.cm1.value, cm1Pct: tot.cm1.pct, cm2: tot.cm2.value, cm2Pct: tot.cm2.pct, spend: adSpend || null, spendPct: net > 0 && adSpend ? adSpend / net * 100 : null }, prev: null, prevGross, flags: { returnsNotCaptured: true, showMarketing: false } }))
  }
  return bridgeBars(bridgeSteps({ gross, returnRev, net, kpi: estimatedDays > 0 ? kpi : { ...kpi, actualNet: null }, prev: prevSummary, prevGross, flags, offlinePnl }))
}

// Room for ads, as a short phone card: { tone, head, line, note } or null.
export function roomView(room) {
  if (!room || room.mode === 'none') return null
  if (room.mode === 'ads') {
    const hr = room.headroom
    return { tone: room.tone, head: hr < 0 ? `${Math.abs(Math.round(hr))}% below breakeven` : `${Math.round(hr)}% headroom`, left: `ROAS ${room.roas.toFixed(2)}x`, right: `breakeven ${room.breakeven.toFixed(2)}x`,
      fill: Math.max(0, Math.min(100, room.roas / (room.breakeven * 2) * 100)), note: `Ads use ${Math.round(room.adsUse)}% of CM1. If ROAS falls below ${room.breakeven.toFixed(2)}x, CM2 turns negative.` }
  }
  if (room.mode === 'nobe') return { tone: room.tone, head: `ROAS ${room.roas.toFixed(2)}x`, note: room.text }
  if (room.mode === 'cm1') {
    return { tone: room.tone, head: `${room.gap >= 0 ? '+' : '−'}${Math.abs(room.gap).toFixed(1)} pt`, left: `CM1 ${room.cm1Pct.toFixed(1)}%`, right: `bar ${room.bar}%`,
      fill: Math.max(0, Math.min(100, room.cm1Pct / (room.bar * 2 || 1) * 100)), note: `CM1 ${room.cm1Pct.toFixed(1)}% vs ${room.bar}% bar` }
  }
  return null
}
