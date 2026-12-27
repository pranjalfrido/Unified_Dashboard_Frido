// Page percentages built from counts for the Sales / Overview and Customers payloads, computed here with the pages' own
// formulas so NavAI quotes them and never divides itself. Logistics lives in logisticsMetrics.js.

import { headlineAov } from './aov.js';
import { channelReturns } from './channelReturns.js';
import { channelLabel } from './channels.js';

// ── copy of src/overview/overviewMetrics.js salesMetrics(), unchanged (test-logistics-metrics.mjs checks the copy) ──
export function overviewSalesMetrics(data) {
  const { totalRev = 0, totalExcRev = 0, nOrders = 0, totalQty = 0, aspQty, blendedAOV = 0, rtoRevDirect, returnRev, cirRev, exchangeRev, netRevenueCalc = 0 } = data || {}
  const blendedASP = (aspQty || totalQty) > 0 ? totalRev / (aspQty || totalQty) : 0
  const cancelRev = data?.cancellRev || 0
  const cancelPct = totalRev > 0 ? cancelRev / totalRev * 100 : 0
  const rtoPct = totalRev > 0 ? ((rtoRevDirect || 0) + (returnRev || 0)) / totalRev * 100 : 0
  const cirPct = totalRev > 0 ? (cirRev || 0) / totalRev * 100 : 0
  const exchPct = totalRev > 0 ? (exchangeRev || 0) / totalRev * 100 : 0
  const totalReturnPct = cancelPct + rtoPct + cirPct
  return { totalRev, totalExcRev, nOrders, totalQty, blendedAOV, blendedASP, netRevenueCalc, cancelRev, cancelPct, rtoPct, cirPct, exchPct, totalReturnPct }
}
// ── end of copy ──

const r2 = v => (v == null || !Number.isFinite(Number(v)) ? null : +Number(v).toFixed(2));
const lines = (obj, unit, seen) => Object.entries(obj).map(([k, v]) => { if (v != null && seen) seen.add(String(v)); return `${k}\t${v == null ? 'n/a' : v + unit}`; });

// bq / pnl-data / pnl-data-lastmonth: the Overview (all-channel) headline percentages and the Sales Overall
// "Repeat Customer Rate" tile (repeatCusts ÷ nCusts, App.jsx Overall tab).
export function salesMetricsText(data, seen) {
  if (!data || typeof data !== 'object' || data.totalRev == null) return '';
  const m = overviewSalesMetrics(data);
  const pct = {
    cancel_pct_of_gross: r2(m.cancelPct), rto_plus_return_pct_of_gross: r2(m.rtoPct), cir_pct_of_gross: r2(m.cirPct),
    exchange_pct_of_gross: r2(m.exchPct), total_return_pct_of_gross: r2(m.totalReturnPct),
    repeat_customer_rate: data.nCusts ? r2(data.repeatCusts / data.nCusts * 100) : null,
  };
  // aov_rs = THE headline AOV (D2C + Amazon SC, lib/aov.js); the all-channel blended AOV is listed only so it is never
  // mistaken for it.
  const hA = headlineAov(data);
  const per = { aov_rs: hA ? r2(hA.value) : null, blended_asp_rs: r2(m.blendedASP), all_channel_blended_aov_rs_not_the_headline: r2(m.blendedAOV) };
  // Returns % per channel (27 Dec 2026): the Overview channel table's number = each Sales channel tab's Return % tile, from this
  // same payload (lib/channelReturns.js). A Sales user gets it from Sales; it never needs the P&L.
  const cr = Object.entries(channelReturns(data)).sort((a, b) => b[1].pct - a[1].pct);
  const crLines = cr.map(([sc, x]) => { const v = r2(x.pct), amt = x.returnRev == null ? null : Math.round(x.returnRev); if (seen) { seen.add(String(v)); if (amt != null) seen.add(String(amt)); } return `returns_pct ${channelLabel(sc)}\t${v}%${amt != null ? `\treturned_rs ${amt}` : ''}`; });
  return ['PAGE METRICS (Overview / Sales Overall headline, all channels, computed by the connector with the page\'s own formulas; quote them, never divide yourself).',
    ...(data.mtdStart ? [`range ${data.mtdStart} to ${data.mtdEnd}`] : []),
    '-- percentages (%)', ...lines(pct, '%', seen), '-- per unit / order (₹)', ...lines(per, '', seen),
    ...(crLines.length ? ['-- Returns % per channel (Sales page: the Overview channel table = each Sales channel tab\'s Return % tile; cancelled + RTO + returns + CIR ÷ gross; Offline = credit notes ÷ gross; Blinkit / Zepto / Instamart / International have none). A Sales question, no P&L tab needed:', ...crLines] : [])].join('\n');
}

// customer: the server sends rates as fractions (0.306); the page shows them × 100 with 1 decimal.
const CUSTOMER_FRACTIONS = ['repeatRate', 'acquisitionRate', 'repeatRevenueRate', 'netRevenueRate'];
export function customerMetricsText(data, seen) {
  const k = data?.kpis;
  if (!k) return '';
  const pct = Object.fromEntries(CUSTOMER_FRACTIONS.filter(f => k[f] != null).map(f => [f.replace(/Rate$/, '_rate_pct'), r2(k[f] * 100)]));
  const ratio = { roas_x: r2(k.roas), ltv_to_cac_x: r2(k.ltvCac), cac_rs: r2(k.cac), aov_rs: r2(k.aov) };
  return ['PAGE METRICS (Customers page, D2C; rates are already × 100 as the page shows them, quote them as they are)',
    '-- percentages (%)', ...lines(pct, '%', seen), '-- ratios and ₹', ...lines(ratio, '', seen)].join('\n');
}
