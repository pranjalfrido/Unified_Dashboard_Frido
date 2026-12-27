// NavAI metric snapshot ("fact store"): one compact JSON built from the dashboard's own pre-computed static files, with
// the pages' own formulas (pageMetrics.js / logisticsMetrics.js copies), so a simple metric question can be answered
// by a lookup instead of a model + tool loop. Pure functions: no I/O (scripts/build-navai-snapshot.mjs reads the files).
//
// Entry key: `${metric}|${scope}|${start}..${end}` (point-in-time inventory uses `now` as the range).
// Entry: { v, unit, start, end, source, asOf, page, note?, rows? }  rows = a small breakdown table.
// A range is present only when a file holds exactly that range (MTD files end yesterday; closed months come from the
// last-month files, or are carried forward from the previous snapshot). Anything else falls back to the full agent.
import { buildInventoryIndex } from './inventoryProducts.js';
import { headlineAov, aovNote } from './aov.js';
import { overviewSalesMetrics } from './pageMetrics.js';
import { channelReturns } from './channelReturns.js';
import { logisticsPageMetrics, courierRows } from './logisticsMetrics.js';

export const SNAPSHOT_VERSION = 1;

const r2 = v => (v == null || !Number.isFinite(Number(v)) ? null : +Number(v).toFixed(2));
const rk = (start, end) => `${start}..${end}`;
export const entryKey = (metric, scope, start, end) => `${metric}|${scope}|${end == null ? start : rk(start, end)}`;

// channels: lib/channels.js (one list); every channel in the files counts, a new one included (Nykaa / Scapia, Dec 2026)
import { CHANNEL_LABEL as CH_LABEL, scopeOfDataKey, channelLabel, dailyChannelKeys } from './channels.js';
export const CHANNEL_LABEL = CH_LABEL;

// Metric catalogue: label, unit, page. The fast lane's parser maps words to these ids.
export const METRICS = {
  gross_revenue: { label: 'Gross revenue (incl. GST)', unit: 'inr', page: 'Overview / Sales' },
  gross_revenue_ex_gst: { label: 'Gross revenue ex GST', unit: 'inr', page: 'Overview / Sales' },
  net_revenue: { label: 'Net revenue (ex GST, after cancellations, RTO, returns)', unit: 'inr', page: 'Overview / Sales' },
  orders: { label: 'Orders', unit: 'count', page: 'Overview / Sales' },
  units: { label: 'Units', unit: 'count', page: 'Overview / Sales' },
  aov: { label: 'AOV', unit: 'inr', perUnit: true, page: 'Overview / Sales' },
  asp: { label: 'ASP', unit: 'inr', perUnit: true, page: 'Overview / Sales' },
  cir_value: { label: 'Customer-initiated return value', unit: 'inr', page: 'Overview / Sales' },
  cancel_value: { label: 'Cancellation value', unit: 'inr', page: 'Overview / Sales' },
  sales_cancel_pct: { label: 'Cancellation % of gross', unit: 'pct', page: 'Overview / Sales' },
  sales_rto_pct: { label: 'RTO + return % of gross', unit: 'pct', page: 'Overview / Sales' },
  sales_cir_pct: { label: 'CIR % of gross', unit: 'pct', page: 'Overview / Sales' },
  sales_total_return_pct: { label: 'Total return % of gross (cancel + RTO + CIR)', unit: 'pct', page: 'Overview / Sales' },
  // per channel (27 Dec 2026): the Overview channel table's / the Sales channel tab's Returns % (lib/channelReturns.js); 'all' = the Overview headline
  returns_pct: { label: 'Returns % (cancelled + RTO + returns + CIR ÷ gross)', unit: 'pct', page: 'Overview channel table / Sales → channel tab (Returns %)' },
  repeat_customer_rate_sales: { label: 'Repeat customer rate (Sales Overall tile)', unit: 'pct', page: 'Sales > Overall' },
  total_ad_spend: { label: 'Total ad spend (all platforms + CRED marketing)', unit: 'inr', page: 'Ads > Overall' },
  // logistics (Logistics > Performance, forward shipments, all couriers unless a courier scope)
  shipments: { label: 'Shipments', unit: 'count', page: 'Logistics > Performance' },
  delivered_pct: { label: 'Delivered %', unit: 'pct', page: 'Logistics > Performance' },
  rto_pct: { label: 'RTO %', unit: 'pct', page: 'Logistics > Performance' },
  fasr_pct: { label: 'FASR (first-attempt success rate, of attempted)', unit: 'pct', page: 'Logistics > Performance' },
  rasr_pct: { label: 'RASR (re-attempt success rate, of attempted)', unit: 'pct', page: 'Logistics > Performance' },
  z_rto_pct: { label: 'Z-RTO (% of shipments)', unit: 'pct', page: 'Logistics > Performance' },
  z_rto_share_of_rto: { label: 'Zero-attempt RTO share of RTO', unit: 'pct', page: 'Logistics > Performance' },
  ndr_pct: { label: 'NDR % (first attempt failed ÷ attempted)', unit: 'pct', page: 'Logistics > Performance' },
  ndr_resolved_pct: { label: 'NDR resolved %', unit: 'pct', page: 'Logistics > Performance' },
  cancel_pct: { label: 'Cancelled shipments %', unit: 'pct', page: 'Logistics > Performance' },
  edd_breach_pct: { label: 'EDD breach % (of delivered with a promise date)', unit: 'pct', page: 'Logistics > Performance' },
  multi_att_del_pct: { label: 'Multi-attempt delivered (% of shipments)', unit: 'pct', page: 'Logistics > Performance' },
  s2d_days: { label: 'Avg shipped-to-delivered (S2D)', unit: 'days', page: 'Logistics > Performance' },
  o2d_days: { label: 'Avg order-to-delivered (O2D)', unit: 'days', page: 'Logistics > Performance' },
  processing_days: { label: 'Avg processing TAT (order → AWB)', unit: 'days', page: 'Logistics > Performance' },
  pickup_days: { label: 'Avg pickup TAT (AWB → pickup)', unit: 'days', page: 'Logistics > Performance' },
  rto_tat_days: { label: 'Avg RTO TAT (RTO mark → RTO delivered)', unit: 'days', page: 'Logistics > Performance' },
  intransit_buckets: { label: 'In-transit TAT buckets (S2D)', unit: 'table', page: 'Logistics > TAT buckets' },
  // customers (D2C)
  roas_d2c: { label: 'D2C ROAS (gross ex GST ÷ Meta + Google + additional)', unit: 'x', page: 'Customers' },
  cac_d2c: { label: 'D2C CAC', unit: 'inr', perUnit: true, page: 'Customers' },
  repeat_rate_d2c: { label: 'D2C repeat rate (returning ÷ all customers)', unit: 'pct', page: 'Customers' },
  repeat_revenue_pct_d2c: { label: 'D2C repeat revenue %', unit: 'pct', page: 'Customers' },
  ltv_cac_d2c: { label: 'D2C LTV:CAC (12-month LTV)', unit: 'x', page: 'Customers' },
  new_customers_d2c: { label: 'D2C new customers', unit: 'count', page: 'Customers' },
  // returns (Sales > Return Analysis, D2C, actual statuses)
  return_pct_d2c: { label: 'D2C overall return % (RTO + CIR + cancellations)', unit: 'pct', page: 'Sales > Return Analysis' },
  rto_value_pct_d2c: { label: 'D2C RTO % (by value)', unit: 'pct', page: 'Sales > Return Analysis' },
  cir_pct_d2c: { label: 'D2C CIR %', unit: 'pct', page: 'Sales > Return Analysis' },
  cancel_pct_d2c: { label: 'D2C cancellation % (by value)', unit: 'pct', page: 'Sales > Return Analysis' },
  exchange_pct_d2c: { label: 'D2C exchange %', unit: 'pct', page: 'Sales > Return Analysis' },
  // inventory (Inventory Health, 7-day avg sale, point in time)
  doi: { label: 'Days of inventory (DOI, company-wide)', unit: 'days', page: 'Inventory > Health' },
  critical_low_skus: { label: 'Critical + low SKUs', unit: 'count', page: 'Inventory > Health' },
  // computed, not stored: gross + units of the range ÷ calendar days (lib/fastLane.js drrAnswer, lib/salesTotals.js)
  drr: { label: 'Daily run rate (DRR)', unit: 'inr', page: 'Sales', computed: true },
  dead_stock_units: { label: 'Dead stock', unit: 'count', page: 'Inventory > Health' },
};

// Families NavAI is asked about that the static files cannot answer yet: these stay on the agent (BigQuery / live API).
export const NEEDS_LIVE = [
  { family: 'P&L: COGS, CM1, CM2, marketing %, gross margin, SnD', why: 'browser-computed by the P&L page; the pnl tool runs it (18 s p50)', source: 'pnl tool' },
  { family: 'Any range that is not MTD, last month, or one day of this/last month', why: 'the static files hold only these ranges', source: '/api/bq, /api/logistics, /api/customer, /api/return-analysis' },
  { family: 'Logistics for a closed month before last', why: 'carried forward only from earlier snapshots', source: '/api/logistics' },
  { family: 'Product / sub-category / SKU sales and returns', why: 'large tables, product matching needed', source: 'pnl-data skuRows, BigQuery' },
  { family: 'Out-of-stock loss', why: 'runs the OOS page SQL', source: 'oos_loss tool (BigQuery)' },
  { family: 'Inward, CN received, logistics cost, sales allocation', why: 'separate files / tools, not in snapshot v1', source: 'inward-data, cn_received, logistics-cost-data, sales-alloc-data' },
  { family: 'Ads by platform / category / product, ROAS per channel', why: 'not in snapshot v1 (ads block is in pnl-data)', source: 'pnl-data ads block, ads-data' },
  { family: 'Support tickets, live users, anything per order', why: 'live only', source: '/api/customer-support, BigQuery' },
];

function add(out, metric, scope, start, end, v, src, extra = {}) {
  if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return;
  const m = METRICS[metric];
  out[entryKey(metric, scope, start, end)] = { v: typeof v === 'number' ? r2(v) : v, unit: m?.unit, start, end, source: src.file, asOf: src.asOf, page: m?.page, ...extra };
}

// ── Sales / Overview (pnl-data, pnl-data-lastmonth: same shape as /api/bq) ──
function salesEntries(out, data, file) {
  if (!data || data.totalRev == null || !data.mtdStart) return;
  const src = { file, asOf: data.asOf };
  const { mtdStart: s, mtdEnd: e } = data;
  const m = overviewSalesMetrics(data);
  add(out, 'gross_revenue', 'all', s, e, m.totalRev, src);
  add(out, 'gross_revenue_ex_gst', 'all', s, e, m.totalExcRev, src);
  add(out, 'net_revenue', 'all', s, e, m.netRevenueCalc, src, { note: 'provisional for the latest 15 days (rolling return rate)' });
  add(out, 'orders', 'all', s, e, m.nOrders, src);
  add(out, 'units', 'all', s, e, m.totalQty, src);
  const hA = headlineAov(data);   // the one headline AOV: D2C + Amazon SC (lib/aov.js)
  if (hA) add(out, 'aov', 'all', s, e, hA.value, src, { note: aovNote(hA) });
  add(out, 'asp', 'all', s, e, data.scopedASP, src, { note: 'gross ÷ units, COUP/DFA units removed, six-channel scope (PULSE_METRICS #6)' });
  add(out, 'cir_value', 'all', s, e, data.cirRev, src);
  add(out, 'cancel_value', 'all', s, e, m.cancelRev, src);
  add(out, 'sales_cancel_pct', 'all', s, e, m.cancelPct, src);
  add(out, 'sales_rto_pct', 'all', s, e, m.rtoPct, src);
  add(out, 'sales_cir_pct', 'all', s, e, m.cirPct, src);
  add(out, 'sales_total_return_pct', 'all', s, e, m.totalReturnPct, src);
  if (data.nCusts) add(out, 'repeat_customer_rate_sales', 'all', s, e, data.repeatCusts / data.nCusts * 100, src);
  const platform = (data.ads?.totals || []).reduce((t, r) => t + (Number(r.spend) || 0), 0);
  const cred = Number(data.cred?.additionalSpend) || 0;
  if (data.ads?.totals?.length) {
    add(out, 'total_ad_spend', 'all', s, e, platform + cred, src, {
      rows: [...data.ads.totals].sort((a, b) => b.spend - a.spend).map(r => [r.platform, r.spend]).concat(cred ? [['CRED marketing', cred]] : []),
      rowHead: ['Platform', 'Spend'],
    });
  }
  // per channel + by-channel breakdowns
  const ch = Object.entries(data.chMap || {}).filter(([, c]) => c && typeof c === 'object');
  for (const [k, c] of ch) {
    const sc = scopeOfDataKey(k);
    add(out, 'gross_revenue', sc, s, e, c.rev, src);
    add(out, 'gross_revenue_ex_gst', sc, s, e, c.excRev, src);
    add(out, 'net_revenue', sc, s, e, c.netRev, src, { note: 'provisional for the latest 15 days' });
    add(out, 'orders', sc, s, e, c.orders, src);
    add(out, 'units', sc, s, e, c.qty, src);
    if (k === 'Amazon') { if (hA?.scAov) add(out, 'aov', sc, s, e, hA.scAov, src, { note: 'Seller Central gross ÷ FBA + MFN orders (VC has no customer orders)' }); }
    else if (c.orders) add(out, 'aov', sc, s, e, c.rev / c.orders, src);
  }
  if (data.shopify?.totals?.aspQty) add(out, 'asp', 'd2c', s, e, data.shopify.totals.rev / data.shopify.totals.aspQty, src);
  // Returns % per channel, the Sales page's own number (a Sales user needs no P&L tab for it); ₹ returned next to every %
  const cr = channelReturns(data);
  const crRows = Object.entries(cr).filter(([, x]) => x.gross > 0).sort((a, b) => b[1].pct - a[1].pct).map(([sc, x]) => [channelLabel(sc), r2(x.pct), r2(x.returnRev)]);
  const young = data.asOf && Date.parse(data.asOf) - Date.parse(`${e}T23:59:59+05:30`) < 15 * 864e5;
  for (const [sc, x] of Object.entries(cr)) add(out, 'returns_pct', sc, s, e, x.pct, src, { ...(x.returnRev != null ? { amount: r2(x.returnRev) } : {}), ...(young ? { note: 'the latest days use each SKU\'s settled return rate (RTO / returns still arriving)' } : {}) });
  if (crRows.length) add(out, 'returns_pct', 'all', s, e, m.totalReturnPct, src, { rows: crRows, rowHead: ['Channel', 'Returns %', 'Amount'], note: 'all channels = the Overview headline Return % (cancel + RTO + CIR ÷ gross)' });
  const byCh = metric => ch.map(([k, c]) => [channelLabel(scopeOfDataKey(k)), r2(c[metric])]).filter(r => r[1]).sort((a, b) => b[1] - a[1]);
  for (const [metric, field] of [['gross_revenue', 'rev'], ['net_revenue', 'netRev'], ['orders', 'orders'], ['units', 'qty']]) {
    const k = entryKey(metric, 'all', s, e);
    if (out[k]) { out[k].rows = byCh(field); out[k].rowHead = ['Channel', METRICS[metric].label]; }
  }
  // single days (gross, orders, units per channel and all channels) from dailyArr
  for (const d of data.dailyArr || []) {
    if (!d?.date) continue;
    let g = 0, o = 0, u = 0; const rows = [];
    for (const k of dailyChannelKeys(d)) {
      const sc = scopeOfDataKey(k);
      const rev = Number(d[k]) || 0; if (!rev && !d[`${k}_o`]) continue;
      g += rev; o += Number(d[`${k}_o`]) || 0; u += Number(d[`${k}_u`]) || 0;
      add(out, 'gross_revenue', sc, d.date, d.date, rev, src);
      add(out, 'orders', sc, d.date, d.date, d[`${k}_o`], src);
      add(out, 'units', sc, d.date, d.date, d[`${k}_u`], src);
      rows.push([channelLabel(sc), r2(rev)]);
    }
    add(out, 'gross_revenue', 'all', d.date, d.date, g, src, { rows: rows.sort((a, b) => b[1] - a[1]), rowHead: ['Channel', 'Gross revenue'] });
    add(out, 'orders', 'all', d.date, d.date, o, src);
    add(out, 'units', 'all', d.date, d.date, u, src);
  }
}

// ── Logistics > Performance (logistics-data-forward: current = dateRange, previous = prevDateRange) ──
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function logisticsBlock(out, cur, range, src) {
  if (!cur?.kpis || !range?.start) return;
  const { start: s, end: e } = range;
  const m = logisticsPageMetrics(cur);
  const p = m.pct, t = m.tat_days;
  add(out, 'shipments', 'forward', s, e, m.counts.total_shipments, src);
  add(out, 'delivered_pct', 'forward', s, e, p.delivered_pct, src);
  add(out, 'rto_pct', 'forward', s, e, p.rto_pct, src);
  add(out, 'fasr_pct', 'forward', s, e, p.fasr_pct, src);
  add(out, 'rasr_pct', 'forward', s, e, p.rasr_pct, src);
  add(out, 'z_rto_pct', 'forward', s, e, p.z_rto_pct_of_shipments, src, { note: `${m.counts.z_rto.toLocaleString('en-IN')} of ${m.counts.total_shipments.toLocaleString('en-IN')} shipments` });
  add(out, 'z_rto_share_of_rto', 'forward', s, e, p.z_rto_pct_of_rto, src);
  add(out, 'ndr_pct', 'forward', s, e, p.ndr_pct, src, { note: `${m.counts.ndr_shipments.toLocaleString('en-IN')} of ${m.counts.shipments_with_1plus_attempt.toLocaleString('en-IN')} attempted shipments` });
  add(out, 'ndr_resolved_pct', 'forward', s, e, p.ndr_resolved_pct, src);
  add(out, 'cancel_pct', 'forward', s, e, p.cancel_pct, src);
  add(out, 'edd_breach_pct', 'forward', s, e, p.edd_breach_pct, src);
  add(out, 'multi_att_del_pct', 'forward', s, e, p.multi_att_del_pct_of_shipments, src);
  add(out, 's2d_days', 'forward', s, e, t.avg_intransit_s2d, src);
  add(out, 'o2d_days', 'forward', s, e, t.avg_fulfilment_o2d, src);
  add(out, 'processing_days', 'forward', s, e, t.avg_processing, src);
  add(out, 'pickup_days', 'forward', s, e, t.avg_pickup, src);
  add(out, 'rto_tat_days', 'forward', s, e, t.avg_rto_tat, src);
  const b = m.tat_buckets_pct?.intransit_0_2d_2_4d_4_5d_over5d;
  if (b?.some(x => x != null)) add(out, 'intransit_buckets', 'forward', s, e, b[1], src, { rows: [['0–2 d', b[0]], ['2–4 d', b[1]], ['4–5 d', b[2]], ['> 5 d', b[3]]], rowHead: ['S2D bucket', '% of delivered'], note: 'headline = the 2–4 d bucket (largest band on the page)' });
  const rows = courierRows(cur);
  const per = { delivered_pct: 'delivered_pct', rto_pct: 'rto_pct', fasr_pct: 'fasr_pct', rasr_pct: 'rasr_pct', z_rto_pct: 'z_rto_pct', cancel_pct: 'cancel_pct', edd_breach_pct: 'edd_breach_pct' };
  for (const r of rows) {
    const sc = `courier:${slug(r.courier)}`;
    add(out, 'shipments', sc, s, e, r.shipments, src, { courier: r.courier });
    for (const [metric, f] of Object.entries(per)) add(out, metric, sc, s, e, r[f], src, { courier: r.courier, note: `on ${r.shipments.toLocaleString('en-IN')} shipments` });
  }
  // by-courier breakdown on the all-courier entries
  for (const [metric, f] of Object.entries(per)) {
    const k = entryKey(metric, 'forward', s, e);
    if (out[k]) { out[k].rows = rows.slice(0, 20).map(r => [r.courier, r[f], r.shipments]); out[k].rowHead = ['Courier', METRICS[metric].label, 'Shipments']; }
  }
}
function logisticsEntries(out, data, file) {
  if (!data?.current) return;
  const src = { file, asOf: data.asOf };
  logisticsBlock(out, data.current, data.dateRange, src);
  if (data.previous && data.prevDateRange) logisticsBlock(out, data.previous, data.prevDateRange, src);
}

// ── Customers (customer-data views keyed by {"start","end"}) ──
function customerEntries(out, data, file) {
  const src = { file, asOf: data?.asOf };
  for (const [key, v] of Object.entries(data?.views || {})) {
    let r; try { r = JSON.parse(key); } catch { continue; }
    const k = v?.kpis; if (!k || !r.start) continue;
    add(out, 'roas_d2c', 'd2c', r.start, r.end, k.roas, src);
    add(out, 'cac_d2c', 'd2c', r.start, r.end, k.cac, src, { note: '(Meta + Google + additional spend) ÷ new customers' });
    if (k.repeatRate != null) add(out, 'repeat_rate_d2c', 'd2c', r.start, r.end, k.repeatRate * 100, src);
    if (k.repeatRevenueRate != null) add(out, 'repeat_revenue_pct_d2c', 'd2c', r.start, r.end, k.repeatRevenueRate * 100, src);
    add(out, 'ltv_cac_d2c', 'd2c', r.start, r.end, k.ltvCac, src);
    add(out, 'new_customers_d2c', 'd2c', r.start, r.end, k.newCustomers, src);
  }
}

// ── Return Analysis (D2C, return-analysis-data views; only the all-sub-channel view) ──
function returnEntries(out, data, file) {
  const src = { file, asOf: data?.asOf };
  for (const [key, v] of Object.entries(data?.views || {})) {
    let r; try { r = JSON.parse(key); } catch { continue; }
    const k = v?.kpis; if (!k || !r.start || r.subChannel) continue;
    // ₹ next to every % (23 Dec 2026: a cost / returns answer never gives only a %): the page's own value columns
    const amt = [k.rtoRev, k.cirRev, k.cancelRev].every(x => Number.isFinite(Number(x))) ? r2(Number(k.rtoRev) + Number(k.cirRev) + Number(k.cancelRev)) : null;
    const parts = amt != null
      ? { rows: [['RTO', r2(k.rtoPct), r2(k.rtoRev)], ['CIR', r2(k.cirPct), r2(k.cirRev)], ['Cancellations', r2(k.cancelPct), r2(k.cancelRev)]], rowHead: ['Component', '% of revenue', 'Amount'], amount: amt }
      : { rows: [['RTO', r2(k.rtoPct)], ['CIR', r2(k.cirPct)], ['Cancellations', r2(k.cancelPct)]], rowHead: ['Component', '% of revenue'] };
    // "Still low" only while the period reaches into the page's latest-15-day window (statuses still arriving), not for a
    // closed month whose last day is more than 15 days before the file.
    const young = data?.asOf && Date.parse(data.asOf) - Date.parse(`${r.end}T23:59:59+05:30`) < 15 * 864e5;
    add(out, 'return_pct_d2c', 'd2c', r.start, r.end, k.returnPct, src, { ...parts, note: young ? 'actual statuses; a young period is still low (RTO / CIR still arriving)' : 'actual statuses' });
    add(out, 'rto_value_pct_d2c', 'd2c', r.start, r.end, k.rtoPct, src);
    add(out, 'cir_pct_d2c', 'd2c', r.start, r.end, k.cirPct, src);
    add(out, 'cancel_pct_d2c', 'd2c', r.start, r.end, k.cancelPct, src);
    add(out, 'exchange_pct_d2c', 'd2c', r.start, r.end, k.exchangePct, src);
  }
}

// The page's company DOI (scripts/generate-inv-cache.mjs compDOI): floor(total inventory ÷ ceil(max(Σ B2C avg sale,
// Σ order allocation))) per day. NOT ÷ "Total Avg Sale" (another tile). The working is shown only when it reproduces the
// page's figure exactly, so the headline always equals the working.
export function doiWorking(data) {
  const s = data?.summary, skus = Array.isArray(data?.skus) ? data.skus : null;
  if (!s || !skus?.length) return {};
  const b2c = skus.reduce((t, r) => t + (Number(r.avgSale) || 0), 0);
  const alloc = skus.reduce((t, r) => t + (Number(r.orderAllocation) || 0), 0);
  const denom = Math.ceil(Math.max(b2c, alloc));
  if (!denom || Math.floor(Number(s.totalInvt) / denom) !== Number(s.doi)) return {};
  const f = v => Math.round(v).toLocaleString('en-IN');
  const which = alloc >= b2c ? `order allocation (larger than B2C avg sale ${f(b2c)})` : `B2C avg sale (larger than order allocation ${f(alloc)})`;
  return { note: `${f(s.totalInvt)} units ÷ ${f(denom)} units / day ${which}, 7-day = ${(Number(s.totalInvt) / denom).toFixed(1)}, rounded down` };
}

// ── Inventory Health (inv-data-7d summary, point in time) ──
function inventoryEntries(out, data, file) {
  const s = data?.summary; if (!s) return;
  const src = { file, asOf: data.lastSnapshotUpdated || data.asOf };
  const now = 'now';
  add(out, 'doi', 'company', now, null, s.doi, src, doiWorking(data));
  add(out, 'critical_low_skus', 'company', now, null, s.criticalLowCount, src, {
    rows: (data.statusBreakdown || []).filter(r => /critical|low/i.test(r.status)).map(r => [r.status, r.count]), rowHead: ['Status', 'SKUs'],
  });
  add(out, 'dead_stock_units', 'company', now, null, s.deadStockUnits, src, { note: `across ${Number(s.deadStockCount).toLocaleString('en-IN')} SKUs` });
  for (const k of ['doi', 'critical_low_skus', 'dead_stock_units']) { const e = out[entryKey(k, 'company', now)]; if (e) { e.start = null; e.end = null; } }
  // per-product / per-SKU stock for the product inventory lane (item 15); moved out of the entries by finishSnapshot
  const idx = buildInventoryIndex(data);
  if (idx) out[INV_INDEX] = { ...idx, source: file };
}
export const INV_INDEX = '_inventory_index';
export const ADS_INDEX = '_ads_daily_index';
// Ads daily index (item B11): [date, platform, spend] rows for the file's whole window. CRED marketing spend is not in this
// file, so a range answered from it is platform spend only — exactly what the Ads page shows for a range it reads from here.
function adsEntries(out, data) {
  const daily = data?.ads?.daily;
  if (!Array.isArray(daily) || !data.rollingStart || !data.rollingEnd) return;
  out[ADS_INDEX] = {
    asOf: data.asOf || null, start: data.rollingStart, end: data.rollingEnd,
    rows: daily.filter(r => r && r.date && r.platform).map(r => [r.date, r.platform, Number(r.spend) || 0]),
  };
}

const isFullMonth = (s, e) => {
  if (!s || !e || s.slice(8) !== '01' || s.slice(0, 7) !== e.slice(0, 7)) return false;
  const [y, m] = s.split('-').map(Number);
  return Number(e.slice(8)) === new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// Each source file, how often the dashboard job rewrites it (hours), and the entry builder for it. A file older than its
// refresh + 1 h (the connector rebuilds the snapshot hourly) + 15 min (job runtime) is stale: the fast lane declines every
// metric that comes from it (lib/fastLane.js), and the agent answers from the live path instead.
export const SOURCES = {
  // The two P&L files are ~40-55 MB: their own 300 s download timeout (lib/snapshotLive.js; 120 s for the rest).
  'pnl-data-lastmonth': { refreshH: 1, build: salesEntries, timeoutMs: 300000 },
  'pnl-data': { refreshH: 1, build: salesEntries, timeoutMs: 300000 },
  'logistics-data-forward': { refreshH: 1, build: logisticsEntries },
  // D2 (dashboard branch feature/logistics-lastmonth-file): last full month from the live endpoint, rewritten daily.
  'logistics-data-forward-lastmonth': { refreshH: 24, maxAgeH: 30, build: logisticsEntries, optional: true },
  // item F2 (25 Dec 2026): the customer and return-analysis views change slowly and the job's view step is non-fatal (a failed
  // run keeps the previous file), so they are treated as daily files: 30 h, not 3 h.
  'customer-data': { refreshH: 24, maxAgeH: 30, build: customerEntries },
  'return-analysis-data': { refreshH: 24, maxAgeH: 30, build: returnEntries },
  'inv-data-7d': { refreshH: 1, build: inventoryEntries },
  // item B11 (24 Dec 2026): the Ads page's rolling 90-day file (ads.daily = spend per platform per day). Any range inside its
  // window is answered from it, the same way the Ads page slices it. Rewritten a few times a day, so a 12 h refresh.
  'ads-data': { refreshH: 12, build: adsEntries, optional: true },
};
export const SNAPSHOT_FILES = Object.keys(SOURCES);
// Per-file limit: SOURCES[name].maxAgeH when set (daily files: 30 h), else refresh + 1.25 h with a 3 h floor (hourly files: 3 h;
// a kept copy from a failed download is still served for up to 3 h, with its own data time). The as-of time is the file's real
// run time from data-status.json when the dashboard has it (lib/snapshotLive.js), not the time stamped inside the file.
export const maxAgeHours = name => SOURCES[name]?.maxAgeH ?? Math.max(3, (SOURCES[name]?.refreshH ?? 1) + 1.25);

export function sourceMeta(d) {
  if (!d) return { missing: true };
  const m = { asOf: d.lastSnapshotUpdated || d.asOf || null };
  if (d.mtdStart) m.range = rk(d.mtdStart, d.mtdEnd);
  if (d.dateRange) m.range = rk(d.dateRange.start, d.dateRange.end);
  if (d.views) m.ranges = Object.keys(d.views).map(k => { try { const r = JSON.parse(k); return rk(r.start, r.end); } catch { return k; } });
  return m;
}
// Adds one file's entries. The connector calls this file by file and drops each payload straight after (pnl-data-lastmonth
// is ~50 MB), so only one large file is in memory at a time.
export function addFileEntries(entries, name, data) {
  if (data && SOURCES[name]) SOURCES[name].build(entries, data, name);
  return sourceMeta(data);
}
export function finishSnapshot(entries, sources, { builtAt = new Date().toISOString(), prev = null, buildMs = null } = {}) {
  const inventory = entries[INV_INDEX] || null;
  delete entries[INV_INDEX];
  const adsDaily = entries[ADS_INDEX] || null;
  delete entries[ADS_INDEX];
  let carried = 0;
  for (const [k, e] of Object.entries(prev?.entries || {})) {
    if (entries[k] || !isFullMonth(e.start, e.end)) continue;
    entries[k] = { ...e, carried: true }; carried++;
  }
  return { version: SNAPSHOT_VERSION, builtAt, buildMs, sources, carried, count: Object.keys(entries).length, needsLive: NEEDS_LIVE, entries, inventory, adsDaily };
}

// files: { '<source name>': json }. prev: an earlier snapshot (closed months are kept, marked carried; never served).
export function buildSnapshot(files, opts = {}) {
  const entries = {}, sources = {};
  for (const name of SNAPSHOT_FILES) {
    if (!(name in files)) continue;
    sources[name] = addFileEntries(entries, name, files[name]);
  }
  return finishSnapshot(entries, sources, opts);
}

export function lookup(snap, metric, scope, start, end) {
  return snap?.entries?.[entryKey(metric, scope, start, end)] || null;
}
