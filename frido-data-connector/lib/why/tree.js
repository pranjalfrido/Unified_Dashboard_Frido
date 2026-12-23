// Driver trees (navai/why, 23 Dec 2026): how each Navigator metric is built at Frido and what drives it, as data.
// The review document C:\temp\NAVAI_DRIVER_TREES.md (mirrored in docs/NAVAI_DRIVER_TREES.md) explains every node with the
// dashboard file:line it was read from; this file is what the code walks. Pure: no I/O.
//
//   NODES        id -> { page, label, unit, formula, drivers: [ids], dims: [granularity], status, missing, engine }
//                status: 'ok' (any two periods) | 'partial' (some periods / channels / a proxy) | 'missing' (not in data)
//                engine: which lib/why/engines.js explainer computes the variance ('pnl' | 'logistics' | 'ads' | 'customers' |
//                'returns' | 'sales' | null = not computed: the answer says what is missing)
//   PLAYBOOKS    node id -> [check ids] the analyst checklist run before answering (lib/why/playbooks.js runs them)
//   nodeFor(intent, question) -> node id for "why did <metric> change", or null
//   coverage()   one row per node: page, metric, covered | partial | not covered, what is missing

const N = (page, label, unit, formula, drivers, dims, status, engine, missing = '') => ({ page, label, unit, formula, drivers, dims, status, engine, missing });
const PNL_DIMS = ['channel', 'category', 'product', 'sku', 'day'];

export const NODES = {
  // ── P&L (one channel tab) ──
  'pnl.net': N('P&L', 'Net revenue', 'inr', '(gross − cancel − RTO − CIR − return ₹) × (1 − GST ratio) × netScale', ['pnl.gross', 'pnl.returns_pct', 'pnl.units', 'pnl.asp'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.gross': N('P&L', 'Gross revenue', 'inr', 'units × ASP', ['pnl.units', 'pnl.asp'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.units': N('P&L', 'Units', 'count', 'Σ SKU units', [], PNL_DIMS, 'ok', 'pnl'),
  'pnl.asp': N('P&L', 'ASP', 'inr', 'gross ÷ units', ['pnl.units', 'pnl.gross'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.returns_pct': N('P&L', 'Returns %', 'pct', '(cancel + RTO + CIR + return ₹) ÷ gross (recent 15 days = rolling-rate estimate)', ['pnl.gross'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.cogs': N('P&L', 'COGS', 'inr', 'Σ cost/unit(month) × net units', ['pnl.units', 'pnl.unit_cost'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.cogs_pct': N('P&L', 'COGS %', 'pct', 'COGS ÷ net (covered)', ['pnl.cogs', 'pnl.net'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.unit_cost': N('P&L', 'Cost per unit', 'inr', 'product_cogs_monthly → sub-category average → 40 / 50 % of ASP', [], ['sku', 'month'], 'ok', 'pnl'),
  'pnl.gm': N('P&L', 'Gross margin', 'inr', 'net (covered) − COGS', ['pnl.net', 'pnl.cogs'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.gm_pct': N('P&L', 'GM %', 'pct', 'GM ÷ net (covered)', ['pnl.gm', 'pnl.net'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.snd': N('P&L', 'SnD', 'inr', 'D2C: units × outcome mix (delivered / RTO / CIR / exchange legs) × weight-slab rate + fulfilment + ₹4/kg stock movement + 1.1 % gateway + ₹15/unit; Amazon SC: settlement rate × net + MFN + stock movement; VC: margin % by ASP band; Flipkart: rate card % × net; quick-com: platform margin + ₹10/kg; Offline: ₹8/kg + fulfilment + 1.1 %', ['pnl.units', 'pnl.returns_pct', 'pnl.snd_per_unit'], PNL_DIMS, 'ok', 'pnl',
    'courier, zone, COD fee and packaging are not part of the P&L SnD; Amazon SC fee lines (commission / storage / logistics) and Flipkart fee lines are not in the payload; rate-card history is not in the payload'),
  'pnl.snd_per_unit': N('P&L', 'SnD per unit', 'inr', 'SnD ÷ units', ['pnl.returns_pct', 'pnl.asp'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.snd_pct': N('P&L', 'SnD %', 'pct', 'SnD ÷ net (SnD-covered)', ['pnl.snd', 'pnl.net'], PNL_DIMS, 'ok', 'pnl',
    'courier, zone, COD fee and packaging are not part of the P&L SnD; Amazon SC fee lines (commission / storage / logistics) and Flipkart fee lines are not in the payload; rate-card history is not in the payload'),
  'pnl.cm1': N('P&L', 'CM1', 'inr', 'GM − SnD (rows with both)', ['pnl.gm', 'pnl.snd'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.cm1_pct': N('P&L', 'CM1 %', 'pct', 'CM1 ÷ net (covered)', ['pnl.cm1', 'pnl.net'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.spend': N('P&L', 'Marketing (ad spend)', 'inr', 'D2C: Meta + Google by sub-category + additional; Amazon / Flipkart / quick-com: platform product rows; EBO: 1.5 % of net (assumption)', [], PNL_DIMS, 'partial', 'pnl', 'no ad spend on the P&L for CRED, Firstcry, Myntra, Offline, International, Amazon SC / VC views; EBO is a flat 1.5 %'),
  'pnl.spend_pct': N('P&L', 'Spend %', 'pct', 'spend ÷ net', ['pnl.spend', 'pnl.net'], PNL_DIMS, 'partial', 'pnl'),
  'pnl.cm2': N('P&L', 'CM2', 'inr', 'CM1 − ad spend', ['pnl.cm1', 'pnl.spend'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.cm2_pct': N('P&L', 'CM2 %', 'pct', 'CM2 ÷ net (covered)', ['pnl.cm2', 'pnl.net'], PNL_DIMS, 'ok', 'pnl'),
  'pnl.roas': N('P&L', 'ROAS', 'x', 'gross ex GST ÷ ad spend', ['pnl.gross', 'pnl.spend'], PNL_DIMS, 'partial', 'pnl'),
  'pnl.be_roas': N('P&L', 'Breakeven ROAS', 'x', 'gross ex GST ÷ CM1 (CM1 > 0)', ['pnl.gross', 'pnl.cm1'], PNL_DIMS, 'ok', 'pnl'),
  // ── Sales (lib/periodCompare.js: the Sales page's daily data, last month → yesterday) ──
  'sales.gross': N('Sales', 'Gross revenue', 'inr', 'Σ channel gross = orders × AOV = units × ASP', ['sales.orders', 'sales.units', 'sales.asp'], ['channel', 'sub_channel', 'category', 'product', 'sku', 'day'], 'ok', 'sales', 'state / city / payment mix only per period, not per day'),
  'sales.net': N('Sales', 'Net revenue', 'inr', '(gross − returns) × ex-GST ratio per channel (resolved engine)', ['sales.gross', 'pnl.returns_pct'], ['channel', 'sub_channel', 'sku', 'day'], 'ok', 'pnl', 'answered from the P&L channel tab (same net since the 23 Dec re-vendor)'),
  'sales.orders': N('Sales', 'Orders', 'count', 'distinct order ids', [], ['channel', 'day'], 'ok', 'sales'),
  'sales.units': N('Sales', 'Units', 'count', 'Σ item qty', [], ['channel', 'sku', 'day'], 'ok', 'sales'),
  'sales.aov': N('Sales', 'AOV', 'inr', 'gross ÷ orders', ['sales.gross', 'sales.orders'], ['channel', 'day'], 'ok', 'sales'),
  'sales.asp': N('Sales', 'ASP', 'inr', 'gross ÷ units (excl COUP / DFA)', ['sales.gross', 'sales.units'], ['channel', 'sku', 'day'], 'ok', 'sales'),
  // ── Ads ──
  'ads.spend': N('Ads', 'Ad spend', 'inr', 'Σ platforms spend = clicks × CPC = impressions × CTR × CPC', ['ads.cpc', 'ads.ctr'], ['platform', 'category', 'day'], 'ok', 'ads'),
  'ads.roas': N('Ads', 'ROAS (total sales)', 'x', 'channel gross ex GST ÷ spend (not platform-attributed)', ['ads.spend'], ['platform', 'day'], 'ok', 'ads', 'platform-attributed revenue / orders are not usable (Meta revenue = 0 in the data)'),
  'ads.cpc': N('Ads', 'CPC', 'inr', 'spend ÷ clicks', [], ['platform', 'day'], 'ok', 'ads'),
  'ads.ctr': N('Ads', 'CTR', 'pct', 'clicks ÷ impressions', [], ['platform', 'day'], 'ok', 'ads'),
  'ads.cvr': N('Ads', 'CVR / ACoS / TACoS', 'pct', 'not computed by any page', [], [], 'missing', null, 'no sessions / attributed-orders data; CVR, ACoS and TACoS are not on any page'),
  // ── Customers (D2C) ──
  'cust.cac': N('Customers', 'CAC', 'inr', 'Meta + Google + additional spend ÷ new customers', ['ads.spend', 'cust.new'], ['period'], 'ok', 'customers', 'no per-platform attribution of new customers'),
  'cust.new': N('Customers', 'New customers', 'count', 'customers whose first order is inside the period', [], ['period', 'day'], 'ok', 'customers'),
  'cust.repeat_rate': N('Customers', 'Repeat rate', 'pct', 'returning ÷ total customers', ['cust.new'], ['period'], 'ok', 'customers'),
  'cust.ltv_cac': N('Customers', 'LTV : CAC', 'x', 'LTV12 ÷ CAC', ['cust.cac'], ['period'], 'ok', 'customers'),
  // ── Returns (D2C Return Analysis) ──
  'ret.total_pct': N('Returns', 'Return % (D2C)', 'pct', '(RTO + CIR + return + cancel ₹) ÷ gross incl GST', ['ret.rto_pct', 'ret.cir_pct', 'ret.cancel_pct'], ['category', 'sub_category', 'payment', 'day'], 'ok', 'returns', 'courier / state split and per-day reasons not available; recent 15 days are actual statuses (still moving)'),
  'ret.rto_pct': N('Returns', 'RTO % (₹)', 'pct', 'RTO ₹ ÷ gross', [], ['category', 'day'], 'ok', 'returns'),
  'ret.cir_pct': N('Returns', 'CIR %', 'pct', 'customer-initiated return ₹ ÷ gross', [], ['category', 'day'], 'ok', 'returns'),
  'ret.cancel_pct': N('Returns', 'Cancellation %', 'pct', 'cancelled ₹ (incl COD) ÷ gross', [], ['category', 'day'], 'ok', 'returns'),
  // ── Logistics (forward shipments, by AWB creation date with today's status) ──
  'log.rto_pct': N('Logistics', 'RTO %', 'pct', 'RTO ÷ shipments (count) = Σ courier share × courier RTO % = COD share × COD RTO % + prepaid share × prepaid RTO %', ['log.courier_mix', 'log.cod_share', 'log.zone_mix', 'log.ndr_pct'], ['courier', 'zone', 'payment', 'day'], 'ok', 'logistics', 'RTO % by state / city and by product are not in the data'),
  'log.delivered_pct': N('Logistics', 'Delivered %', 'pct', 'delivered ÷ shipments', ['log.courier_mix', 'log.rto_pct'], ['courier', 'zone', 'payment', 'day'], 'ok', 'logistics'),
  'log.ndr_pct': N('Logistics', 'NDR %', 'pct', '(attempted − delivered on 1st attempt) ÷ attempted', ['log.courier_mix'], ['courier', 'zone', 'day'], 'ok', 'logistics'),
  'log.fasr_pct': N('Logistics', 'FASR', 'pct', 'delivered on 1st attempt ÷ attempted', ['log.courier_mix'], ['courier', 'zone', 'day'], 'ok', 'logistics'),
  'log.s2d': N('Logistics', 'S2D (in transit days)', 'days', 'mean(delivered − picked up)', ['log.courier_mix'], ['courier', 'zone', 'day'], 'ok', 'logistics'),
  'log.shipments': N('Logistics', 'Shipments', 'count', 'distinct AWBs created', [], ['courier', 'zone', 'payment', 'day'], 'ok', 'logistics'),
  'log.courier_mix': N('Logistics', 'Courier mix', 'pct', 'courier shipments ÷ all', [], ['courier'], 'ok', 'logistics'),
  'log.cod_share': N('Logistics', 'COD share', 'pct', 'COD shipments ÷ all', [], ['payment'], 'ok', 'logistics'),
  'log.zone_mix': N('Logistics', 'Zone mix', 'pct', 'zone A–E shipments ÷ all (zone_by_frido)', [], ['zone'], 'ok', 'logistics'),
  'log.edd_breach': N('Logistics', 'EDD breach %', 'pct', 'breached ÷ (on time + breached)', ['log.courier_mix', 'log.s2d'], ['courier', 'zone'], 'partial', null, 'period totals only; not computed by the why engine yet'),
  'log.cost': N('Logistics Cost', 'Freight cost', 'inr', 'shipments × cost per kg × charged kg (courier × zone × mode × payment × slab cube)', [], ['month', 'courier', 'zone', 'mode', 'slab'], 'partial', null, 'billing-month grain only; no COD-fee line; not computed by the why engine yet'),
  // ── Inventory ──
  'inv.doi': N('Inventory', 'DOI', 'days', 'floor(stock ÷ ceil(max(avg sale, allocation)))', ['inv.stock', 'inv.avg_sale'], ['sku', 'warehouse', 'company'], 'partial', null, 'NavAI has no stored history of stock or DOI (the page is a point-in-time snapshot; daily stock history is admin-only)'),
  'inv.stock': N('Inventory', 'Stock', 'count', 'Σ Regular Live facilities RTD + RAW + blocked', ['inv.inward'], ['sku', 'warehouse'], 'partial', null, 'no stored stock history in NavAI sources'),
  'inv.avg_sale': N('Inventory', 'Avg sale', 'count', 'ceil(B2C qty last W days ÷ W)', [], ['sku', 'warehouse'], 'ok', null, 'not computed by the why engine yet'),
  'inv.inward': N('Inventory', 'Inward', 'count', 'GRN units (excl internal transfers)', [], ['sku', 'vendor', 'day'], 'ok', null, 'not computed by the why engine yet'),
  'inv.oos_loss': N('Inventory', 'OOS loss', 'inr', 'avg daily sale × ASP × days OOS (cumulative)', [], ['sku', 'category'], 'partial', null, 'cumulative to date, not per period'),
  // ── Ops ──
  'ops.ticket_pendency': N('Ops', 'Ticket pendency', 'count', 'open tickets by group × age (as of today)', [], ['group', 'age'], 'missing', null, 'no history: pendency is always as of today'),
  'ops.shipment_pendency': N('Ops', 'Shipment pendency', 'count', 'pickup pending + in transit (status as of today)', [], ['courier'], 'partial', null, 'a past period\'s pending count shrinks as shipments move: no snapshot history'),
};

// The checklist an analyst runs per metric (lib/why/playbooks.js has each check). Every check runs; the 3–5 that matter are shown.
export const PLAYBOOKS = {
  'pnl.snd_pct': ['ratio_split', 'product_mix', 'snd_per_unit', 'returns_outcomes', 'asp_shift', 'fixed_rate_parts', 'top_products', 'daily_swing', 'snd_not_in_pnl'],
  'pnl.snd': ['volume_rate', 'product_mix', 'snd_per_unit', 'returns_outcomes', 'fixed_rate_parts', 'top_products', 'snd_not_in_pnl'],
  'pnl.cogs_pct': ['ratio_split', 'product_mix', 'unit_cost', 'asp_shift', 'estimated_cost', 'top_products'],
  'pnl.cogs': ['volume_rate', 'unit_cost', 'top_products', 'estimated_cost'],
  'pnl.gm_pct': ['ratio_split', 'product_mix', 'unit_cost', 'asp_shift', 'top_products'],
  'pnl.cm1_pct': ['cm_bridge', 'product_mix', 'top_products', 'returns_outcomes'],
  'pnl.cm2_pct': ['cm_bridge', 'product_mix', 'spend_split', 'top_products', 'returns_outcomes'],
  'pnl.cm1': ['cm_bridge', 'top_products', 'returns_outcomes'],
  'pnl.cm2': ['cm_bridge', 'spend_split', 'top_products', 'returns_outcomes'],
  'pnl.gm': ['cm_bridge', 'top_products'],
  'pnl.net': ['net_bridge', 'returns_outcomes', 'asp_shift', 'top_products', 'daily_swing'],
  'pnl.returns_pct': ['ratio_split', 'product_mix', 'top_products', 'daily_swing'],
  'pnl.spend': ['spend_split', 'top_products'],
  'pnl.spend_pct': ['ratio_split', 'spend_split', 'top_products'],
  'pnl.roas': ['roas_split', 'spend_split', 'top_products'],
  'pnl.be_roas': ['cm_bridge', 'top_products'],
  'log.rto_pct': ['maturity', 'courier_mix_rate', 'payment_mix_rate', 'zone_mix_rate', 'zero_attempt', 'ndr_link', 'rto_reasons'],
  'log.delivered_pct': ['maturity', 'courier_mix_rate', 'payment_mix_rate', 'zone_mix_rate', 'in_transit_share'],
  'log.ndr_pct': ['maturity', 'courier_mix_rate', 'zone_mix_rate'],
  'log.fasr_pct': ['maturity', 'courier_mix_rate', 'zone_mix_rate'],
  'log.s2d': ['courier_mix_rate', 'zone_mix_rate'],
  'log.shipments': ['courier_volume', 'payment_volume'],
  'ads.spend': ['platform_split', 'clicks_cpc', 'category_spend'],
  'ads.roas': ['roas_split', 'platform_split', 'clicks_cpc'],
  'ads.cpc': ['platform_mix_rate'],
  'ads.ctr': ['platform_mix_rate'],
  'cust.cac': ['cac_split', 'spend_platforms', 'new_vs_repeat'],
  'cust.new': ['new_vs_repeat', 'orders_aov'],
  'cust.repeat_rate': ['new_vs_repeat'],
  'cust.ltv_cac': ['cac_split', 'ltv_change'],
  'ret.total_pct': ['maturity', 'component_split', 'category_mix_rate', 'payment_mix_rate', 'reasons'],
  'ret.rto_pct': ['maturity', 'component_split', 'category_mix_rate', 'payment_mix_rate'],
  'ret.cir_pct': ['maturity', 'component_split', 'category_mix_rate', 'reasons'],
  'ret.cancel_pct': ['component_split', 'category_mix_rate', 'payment_mix_rate'],
};

// ── question → node ──
const WANTS_PCT = /%|\bpercent|\bpct\b|\bratio\b|\bas a share\b|\bof (?:net|revenue|sales)\b/i;
const PNL_MAP = { snd: ['pnl.snd', 'pnl.snd_pct'], cogs: ['pnl.cogs', 'pnl.cogs_pct'], gross_margin: ['pnl.gm', 'pnl.gm_pct'], cm1: ['pnl.cm1', 'pnl.cm1_pct'], cm2: ['pnl.cm2', 'pnl.cm2_pct'], ad_spend: ['pnl.spend', 'pnl.spend_pct'] };
const SIMPLE = {
  roas: 'pnl.roas', breakeven_roas: 'pnl.be_roas', returns_pct: 'pnl.returns_pct', net_revenue: 'pnl.net',
  gross_revenue: 'sales.gross', gross_revenue_ex_gst: 'sales.gross', units: 'sales.units', orders: 'sales.orders', asp: 'sales.asp', aov: 'sales.aov',
  cac: 'cust.cac', new_customers: 'cust.new', repeat_rate: 'cust.repeat_rate', ltv_cac: 'cust.ltv_cac',
  cir_pct: 'ret.cir_pct', rto_pct: 'log.rto_pct', delivered_pct: 'log.delivered_pct', ndr_pct: 'log.ndr_pct', fasr_pct: 'log.fasr_pct',
  s2d_days: 'log.s2d', shipments: 'log.shipments', doi: 'inv.doi', stock: 'inv.stock', inward: 'inv.inward',
};
// words the metric registry does not hold (yet): checked before the intent's metrics
const EXTRA = [
  [/\b(?:cvr|conversion rate|acos|tacos)\b/i, 'ads.cvr'],
  [/\bcpc\b|cost per click/i, 'ads.cpc'],
  [/\bctr\b|click[- ]through/i, 'ads.ctr'],
  [/\bedd\b|edd breach|sla breach|late deliver/i, 'log.edd_breach'],
  [/freight cost|courier cost|logistics cost per|cost per (?:kg|shipment)/i, 'log.cost'],
  [/oos loss|out[- ]of[- ]stock loss|lost sales/i, 'inv.oos_loss'],
  [/ticket pendency|pending tickets|open tickets/i, 'ops.ticket_pendency'],
  [/shipment pendency|pending shipments|pickup pending/i, 'ops.shipment_pendency'],
  [/\bcancel(?:lation)?s? ?(?:%|rate)/i, 'ret.cancel_pct'],
  [/\bcir\b|customer[- ]initiated/i, 'ret.cir_pct'],
  [/\b(?:overall |d2c |total )?returns? ?(?:%|rate)\b/i, null], // resolved below (P&L tab vs Return Analysis)
];
const ADS_WORDS = /\b(?:meta|google|facebook|platforms?|campaigns?|ads? page|cpc|ctr|impressions?|clicks?)\b/i;
const RA_WORDS = /return analysis|\bcir\b|customer[- ]initiated/i;

export function nodeFor(intent, question = '') {
  const q = String(question);
  for (const [re, id] of EXTRA) if (re.test(q) && id) return id;
  const metrics = intent?.metrics || [];
  const m = metrics.find(x => PNL_MAP[x]) || metrics[0];
  if (!m) return null;
  if (m === 'ad_spend' && ADS_WORDS.test(q)) return 'ads.spend';
  if (PNL_MAP[m]) return PNL_MAP[m][WANTS_PCT.test(q) || m === 'snd' && /\bs ?& ?d ?%|snd ?%/i.test(q) ? 1 : 0];
  if (m === 'roas' && (ADS_WORDS.test(q) || !intent?.channel && !intent?.entity)) return 'ads.roas';
  if (m === 'returns_pct' && (RA_WORDS.test(q) || /\brto\b/i.test(q) && /₹|value|revenue/i.test(q))) return 'ret.total_pct';
  return SIMPLE[m] || null;
}

export const DIRECTION = q => {
  const s = String(q).toLowerCase();
  if (/\b(?:increase[ds]?|rise|rose|risen|rising|up|jump(?:ed)?|higher|grow(?:n|th)?|grew|spike[ds]?|improve[ds]?|better|surge[ds]?)\b/.test(s)) return 'up';
  if (/\b(?:decrease[ds]?|fall|fell|fallen|falling|down|drop(?:ped|s)?|lower|decline[ds]?|dip(?:ped)?|worse|shr[iu]nk|reduc(?:e|ed|tion))\b/.test(s)) return 'down';
  return 'change';
};

export function coverage() {
  return Object.entries(NODES).map(([id, n]) => ({
    id, page: n.page, metric: n.label,
    status: n.engine && n.status === 'ok' ? 'covered' : n.engine ? 'partial' : n.status === 'missing' ? 'not covered' : 'partial',
    engine: n.engine || '—', checks: (PLAYBOOKS[id] || []).length, missing: n.missing || '',
  }));
}
