// Returns % per channel, exactly as the Overview's channel table and each Sales channel tab show it (27 Dec 2026). A Sales user
// asked "Myntra return %" and was told the P&L → Myntra tab was needed (live check, canary 00175-yoq): the number IS on the Sales
// pages (Overview "Myntra 33.8%", Sales → Myntra "Returns %"), built from the same /api/bq payload the Sales page reads.
//
// The block between the copy markers is src/App.jsx (OverviewPage, "chReturnPctMap") unchanged apart from `data` / `chMap` being
// parameters; scripts/test-channel-returns.mjs checks it against App.jsx so a page change cannot drift silently.
//   channelReturns(data) → { <scope id>: { pct, returnRev, gross } } for every channel the payload has rows for
import { scopeOfDataKey } from './channels.js';

// MIRROR_MARKETS (src/config/mirrorMarkets.js): channels that reuse the Firstcry queries under their own prefix
const MIRROR_MARKETS = [{ id: 'nykaa', channel: 'Nykaa' }, { id: 'scapia', channel: 'Scapia' }];

function chReturnPctMapOf(data) {
  const sh = data?.shopify || {};
  const chMap = data?.chMap || {};
  // ── copy of src/App.jsx (chReturnPctMap) ──
  const resolvedReturnPct = (rows, subChFilterFn) => {
    const filtered = subChFilterFn ? (rows || []).filter(subChFilterFn) : (rows || [])
    if (!filtered.length) return null
    const gross = filtered.reduce((s, x) => s + (x.gross || 0), 0)
    if (gross <= 0) return null
    const returnRev = filtered.reduce((s, x) => s + (x.totalReturnRev || 0), 0)
    return returnRev / gross * 100
  }
  const aggReturnPct = a => (!a || !a.n || a.gross <= 0) ? null : a.totalReturnRev / a.gross * 100
  const shopifyReturnPct = sh.resolvedDailySKU?.length ? resolvedReturnPct(sh.resolvedDailySKU, x => x.subChannel !== 'shopify international') : aggReturnPct(sh.resolvedAgg?.notIntl)
  const amzReturnPct = (data.amzSC?.resolvedDailySKU?.length || data.amzVC?.resolvedDailySKU?.length) ? resolvedReturnPct((data.amzSC?.resolvedDailySKU || []).concat(data.amzVC?.resolvedDailySKU || [])) : aggReturnPct(data.amzSC?.resolvedAgg?.plusVC)
  const fkReturnPct = data.flipkart?.resolvedDailySKU?.length ? resolvedReturnPct(data.flipkart.resolvedDailySKU) : aggReturnPct(data.flipkart?.resolvedAgg)
  const myntraReturnPct = data.myntra?.resolvedDailySKU?.length ? resolvedReturnPct(data.myntra.resolvedDailySKU) : aggReturnPct(data.myntra?.resolvedAgg)
  const eboReturnPct = data.ebo?.resolvedDailySKU?.length ? resolvedReturnPct(data.ebo.resolvedDailySKU) : aggReturnPct(data.ebo?.resolvedAgg)
  const credReturnPct = data.cred?.resolvedDailySKU?.length ? resolvedReturnPct(data.cred.resolvedDailySKU) : aggReturnPct(data.cred?.resolvedAgg)
  const firstcryReturnPct = data.firstcry?.resolvedDailySKU?.length ? resolvedReturnPct(data.firstcry.resolvedDailySKU) : aggReturnPct(data.firstcry?.resolvedAgg)
  const offlineCh = chMap['offline_sales'] || {}
  const offlineReturnPct = offlineCh.rev > 0 ? (offlineCh.returnRev || 0) / offlineCh.rev * 100 : null
  const chReturnPctMap = { Shopify: shopifyReturnPct, Amazon: amzReturnPct, Flipkart: fkReturnPct, Myntra: myntraReturnPct, EBO: eboReturnPct, CRED: credReturnPct, Firstcry: firstcryReturnPct, ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.channel, data[m.id]?.resolvedDailySKU?.length ? resolvedReturnPct(data[m.id].resolvedDailySKU) : aggReturnPct(data[m.id]?.resolvedAgg)])), offline_sales: offlineReturnPct }
  // ── end of copy ──
  return chReturnPctMap;
}

// the ₹ behind each % (an answer never gives only a %): the same rows / sums the % is built from
function amountsOf(data) {
  const sum = (rows, f) => { const r = f ? (rows || []).filter(f) : (rows || []); return r.length ? { gross: r.reduce((s, x) => s + (x.gross || 0), 0), returnRev: r.reduce((s, x) => s + (x.totalReturnRev || 0), 0) } : null; };
  const agg = a => (a && a.n ? { gross: a.gross, returnRev: a.totalReturnRev } : null);
  const one = k => (data[k]?.resolvedDailySKU?.length ? sum(data[k].resolvedDailySKU) : agg(data[k]?.resolvedAgg));
  const sh = data.shopify || {};
  const off = data.chMap?.offline_sales;
  return {
    Shopify: sh.resolvedDailySKU?.length ? sum(sh.resolvedDailySKU, x => x.subChannel !== 'shopify international') : agg(sh.resolvedAgg?.notIntl),
    Amazon: (data.amzSC?.resolvedDailySKU?.length || data.amzVC?.resolvedDailySKU?.length) ? sum((data.amzSC?.resolvedDailySKU || []).concat(data.amzVC?.resolvedDailySKU || [])) : agg(data.amzSC?.resolvedAgg?.plusVC),
    Flipkart: one('flipkart'), Myntra: one('myntra'), EBO: one('ebo'), CRED: one('cred'), Firstcry: one('firstcry'),
    ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.channel, one(m.id)])),
    offline_sales: off?.rev > 0 ? { gross: off.rev, returnRev: off.returnRev || 0 } : null,
  };
}

export function channelReturns(data) {
  if (!data || typeof data !== 'object') return {};
  const pct = chReturnPctMapOf(data), amt = amountsOf(data), out = {};
  for (const [k, v] of Object.entries(pct)) {
    if (v == null || !Number.isFinite(v)) continue;
    out[scopeOfDataKey(k)] = { pct: v, returnRev: amt[k]?.returnRev ?? null, gross: amt[k]?.gross ?? null };
  }
  return out;
}
