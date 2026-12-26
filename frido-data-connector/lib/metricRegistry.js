// Metric registry (22 Dec 2026): the ONE table of which dashboard source and formula answers each metric, per level and
// period type. Every path takes its source from here: the fast lane (lib/fastLane.js snapshot entries), the product /
// category P&L card (lib/pnlProduct.js), the tools the model calls (checkToolSource below), and the coverage tests
// (scripts/test-metric-registry.mjs generates one question per row and compares the answer with the page's own number).
// Pure: no I/O.
//
//   METRICS                      metric id -> { label, unit, family, words }  (words: the phrases lib/intent.js reads)
//   REGISTRY                     [{ metric, level, periods, source, page, formula, path }]
//   sourcesFor(metric, level, periodType)  -> registry rows that may answer it ([] = not covered: the agent says so)
//   periodType(intent)           'closed_month' | 'mtd' | 'range' | 'last_90_days' | 'compare' | 'now' | null
//   checkToolSource(intent, toolName, input, ctx) -> null | { block: text } | { input: rewritten, note }
//   coverage()                   metric × level × period cells for the coverage matrix
//
// Levels: company (all channels), channel, category, product (= SKU-master sub-category), sku, warehouse, courier.
// Period types: closed_month (a whole past month), mtd (1st → yesterday), range (any other set of complete days: last week,
// last N days, a custom range), last_90_days (the rolling 90-day ads file only), compare (two like-for-like periods),
// now (stock: point in time).

export const LEVELS = ['company', 'channel', 'sub_channel', 'category', 'product', 'sku', 'warehouse', 'courier'];
export const PERIOD_TYPES = ['closed_month', 'mtd', 'range', 'compare', 'now'];

// words: regex sources matched on the lower-cased question (most specific first in lib/intent.js). unit: inr | pct | x | count | days.
export const METRICS = {
  // P&L family (P&L page: channel tab KPIs and the Financial View rows = the product drawer)
  pnl: { label: 'P&L', unit: 'table', family: 'pnl', words: String.raw`p\s?&\s?l|pnl|profit (?:and|&) loss|financial view` },
  breakeven_roas: { label: 'Breakeven ROAS', unit: 'x', family: 'pnl', words: String.raw`break[- ]?even roas|be roas|breakeven` },
  roas: { label: 'ROAS', unit: 'x', family: 'pnl', words: String.raw`roas|return on ad spend` },
  ad_spend: { label: 'Ad spend', unit: 'inr', family: 'pnl', words: String.raw`(?:total )?(?:ad|ads|advertising|marketing) spends?|marketing cost|spend on ads|mktg spend` },
  cm2: { label: 'CM2', unit: 'inr', family: 'pnl', words: String.raw`cm ?2|cm-2|contribution margin 2|profit after ads` },
  cm1: { label: 'CM1', unit: 'inr', family: 'pnl', words: String.raw`cm ?1|cm-1|contribution margin(?! 2)` },
  gross_margin: { label: 'Gross margin', unit: 'inr', family: 'pnl', words: String.raw`gross margin|gm ?%|\bgm\b` },
  cogs: { label: 'COGS', unit: 'inr', family: 'pnl', words: String.raw`cogs|cost of goods(?: sold)?` },
  // per-unit purchase cost of a product / SKU (23 Dec 2026: "actual cogs of slipper" answered the same COGS % as "cogs of slipper").
  // The COGS rate card the P&L uses (product_cogs_monthly via /api/cogs-monthly), per SKU and month, actual or carried forward.
  // 25 Dec 2026: purchase / buying / landed / vendor words moved to purchase_cost (what we paid each vendor, Cost Analysis).
  unit_cost: { label: 'Cost per unit', unit: 'inr', family: 'cost', words: String.raw`(?:actual|exact|real|true|unit|per[- ]unit|product|sku|item) (?:cost|cogs)s?|cost price|(?:cost|cogs)(?: us)? per (?:unit|piece|pc)|per (?:unit|piece) (?:cost|cogs)|unit[- ]wise cost|cogs rate(?: card)?` },
  // purchase cost by vendor and month (25 Dec 2026, live miss "Purchase cost of travel neck pillow through different vendors"):
  // P&L → Product Cost Analysis's Tally purchase register (lib/purchaseCost.js). Longest match wins over unit_cost / inward.
  purchase_cost: { label: 'Purchase cost', unit: 'inr', family: 'cost', words: String.raw`(?:purchase|purchasing|buying|procurement|landed|import) (?:cost|rate|price|value)s?(?: per (?:unit|piece|pc))?|purchased? (?:at|from|for)|bought (?:at|from|for)|(?:vendor|supplier)s?(?! central)(?:[- ]?wise)?(?: (?:rate|price|cost|purchase)s?)?|suppl(?:y|ies|ied) by|who suppl(?:y|ies)|(?:po|grn) (?:rate|price|cost|value)s?|purchase (?:register|ledger|history)|landed` },
  snd: { label: 'SnD', unit: 'inr', family: 'pnl', words: String.raw`snd|s ?& ?d|selling (?:and|&) distribution|logistics cost` },
  returns_pct: { label: 'Returns %', unit: 'pct', family: 'sales', words: String.raw`returns? ?%|returns? rate|return percentage|returns?(?! on ad)` },
  // sales
  net_revenue: { label: 'Net revenue', unit: 'inr', family: 'sales', words: String.raw`net revenue|net sales|\bnet\b` },
  gross_revenue_ex_gst: { label: 'Gross revenue ex GST', unit: 'inr', family: 'sales', words: String.raw`(?:gross )?(?:revenue|sales) ex gst|gross ex gst` },
  gross_revenue: { label: 'Gross revenue', unit: 'inr', family: 'sales', words: String.raw`gross revenue|gross sales|revenue|sales|gmv|how much (?:did |have )?we (?:sell|sold)` },
  units: { label: 'Units', unit: 'count', family: 'sales', words: String.raw`units?(?: sold)?|quantity sold|qty sold` },
  orders: { label: 'Orders', unit: 'count', family: 'sales', words: String.raw`orders|order count|number of orders` },
  asp: { label: 'ASP', unit: 'inr', family: 'sales', words: String.raw`asp|average selling price` },
  // DRR = ₹ and units per calendar day over the range (fast lane drrAnswer, lib/salesTotals.js). In the registry so a
  // follow-up "and DRR?" switches the metric instead of keeping the previous one (26 Dec 2026, wrong-number fix).
  drr: { label: 'DRR', unit: 'inr', family: 'sales', words: String.raw`drr|daily run[- ]?rate|run[- ]?rate|(?:average|avg) daily (?:sales|revenue|units)|(?:sales|revenue) per day` },
  aov: { label: 'AOV', unit: 'inr', family: 'sales', words: String.raw`aov|average order value` },
  // customers (D2C, Customers page)
  cac: { label: 'CAC', unit: 'inr', family: 'customers', words: String.raw`cac|customer acquisition cost` },
  new_customers: { label: 'New customers', unit: 'count', family: 'customers', words: String.raw`new customers?` },
  repeat_rate: { label: 'Repeat rate', unit: 'pct', family: 'customers', words: String.raw`repeat(?: customer)? rate|repeat customers?` },
  ltv_cac: { label: 'LTV:CAC', unit: 'x', family: 'customers', words: String.raw`ltv ?: ?cac|ltv to cac` },
  // returns (Return Analysis, D2C actual statuses)
  cir_pct: { label: 'CIR %', unit: 'pct', family: 'returns', words: String.raw`cir ?%|customer[- ]initiated return` },
  // logistics (Logistics > Performance, forward shipments)
  rto_pct: { label: 'RTO %', unit: 'pct', family: 'logistics', words: String.raw`rto ?%|rto rate|\brto\b|return to origin` },
  delivered_pct: { label: 'Delivered %', unit: 'pct', family: 'logistics', words: String.raw`delivery ?%|delivery rate|delivered ?%` },
  ndr_pct: { label: 'NDR %', unit: 'pct', family: 'logistics', words: String.raw`ndr ?%|ndr rate|\bndr\b` },
  fasr_pct: { label: 'FASR', unit: 'pct', family: 'logistics', words: String.raw`fasr|first[- ]attempt success` },
  s2d_days: { label: 'S2D (shipped → delivered)', unit: 'days', family: 'logistics', words: String.raw`s2d|ship(?:ped)? to deliver(?:y|ed)(?: days| time)?|transit time` },
  shipments: { label: 'Shipments', unit: 'count', family: 'logistics', words: String.raw`shipments?` },
  // inventory (Inventory > Health, Regular warehouses)
  doi: { label: 'DOI', unit: 'days', family: 'inventory', words: String.raw`doi|days of (?:inventory|stock|cover)` },
  stock: { label: 'Stock', unit: 'count', family: 'inventory', words: String.raw`stock|inventory|units in hand|on hand` },
  inward: { label: 'Inward', unit: 'count', family: 'inventory', words: String.raw`inward(?:ed|s)?|grns?` },
};

// The P&L channels (lib/pnlTool.js TABS). 'company' P&L ("overall") is not available: one channel at a time.
export const PNL_CHANNELS = ['d2c', 'amazon', 'flipkart', 'ebo', 'offline', 'blinkit', 'zepto', 'instamart', 'cred', 'firstcry', 'myntra'];
// Metrics a product / category P&L row holds (the drawer): every one of them comes from that row, never from another file.
export const PNL_ROW_METRICS = ['units', 'asp', 'gross_revenue', 'gross_revenue_ex_gst', 'net_revenue', 'returns_pct', 'cogs', 'gross_margin', 'snd', 'cm1', 'ad_spend', 'roas', 'breakeven_roas', 'cm2', 'pnl'];

const ALL_P = ['closed_month', 'mtd', 'range', 'compare'];
const SNAP_P = ['closed_month', 'mtd'];
const R = (metric, level, periods, source, page, formula, path) => ({ metric, level, periods, source, page, formula, path });

// Sources (what each id means):
//   snapshot:<file>   the hourly fast-lane snapshot built from that dashboard file with the page's own formula (lib/snapshot.js)
//   pnl.summary       the P&L page's channel KPIs (pnl tool / warm cache, lib/pnlTool.js)
//   pnl.row           the P&L Financial View row of the product = the product drawer (lib/pnlProduct.js)
//   pnl.rows.category the Financial View filtered to the category: its Total row (same formula as the page's Total row)
//   bq.ads            /api/bq {start,end} block ads.* (the Ads page for that period)
//   ads-data.90d      the rolling 90-day ads file: ONLY for "last 90 days"
//   period_compare    the Sales page's daily data, same complete days (lib/periodCompare.js)
//   sales.category    the Sales page's category / sub-category query (lib/productMetric.js computeSales)
//   inventory.products the Inventory Health files per SKU / warehouse (lib/inventoryProducts.js)
//   inward            the Inward page data (lib/productMetric.js computeInward)
//   logistics.api     /api/logistics {start,end} (Logistics > Performance), for ranges the snapshot does not hold
export const REGISTRY = [
  // ── sales, company + channel ──
  ...['gross_revenue', 'gross_revenue_ex_gst', 'net_revenue', 'orders', 'units', 'aov', 'asp', 'drr'].flatMap(m => [
    R(m, 'company', SNAP_P, 'snapshot:pnl-data', 'Overview / Sales', 'the Sales page KPI for all channels', 'fast'),
    // the snapshot holds ASP for all channels and D2C only: another channel's ASP is read live (bq.sales)
    R(m, 'channel', SNAP_P, 'snapshot:pnl-data', 'Sales → channel tab', m === 'asp' ? 'the Sales page KPI (D2C; other channels live)' : 'the Sales page KPI for the channel', 'fast'),
    ...(m === 'asp' ? [R(m, 'channel', SNAP_P, 'bq.sales', 'Sales → channel tab', '/api/bq {start,end} channel totals (channels other than D2C)', 'tool:dashboard_api')] : []),
    R(m, 'company', ['range'], 'bq.sales', 'Overview / Sales', '/api/bq {start,end} totals', 'tool:dashboard_api'),
    R(m, 'channel', ['range'], 'bq.sales', 'Sales → channel tab', '/api/bq {start,end} channel totals', 'tool:dashboard_api'),
  ]),
  ...['gross_revenue', 'orders', 'units'].flatMap(m => [
    R(m, 'company', ['compare'], 'period_compare', 'Sales (daily data)', 'same complete days, % change', 'prerun:period_compare'),
    R(m, 'channel', ['compare'], 'period_compare', 'Sales (daily data)', 'same complete days, % change', 'prerun:period_compare'),
  ]),
  // ── sub-channel (22 Dec 2026 canary: MyFrido was answered for D2C). MyFrido / Mobility: period_compare holds the D2C daily
  //    data split by sub-channel (scope myfrido | mobility); one period, or Amazon SC / VC and quick commerce: /api/bq with the
  //    sub-channel filter. No sub-channel P&L (the P&L tabs are whole channels): those questions say the P&L is for the channel.
  ...['gross_revenue', 'orders', 'units'].flatMap(m => [
    R(m, 'sub_channel', ['compare'], 'period_compare', 'Sales → D2C → MyFrido / Mobility (daily data)', 'same complete days, scope myfrido | mobility', 'prerun:period_compare'),
    R(m, 'sub_channel', ['closed_month', 'mtd', 'range'], 'bq.sales', 'Sales → channel → sub-channel', '/api/bq {start,end} with the sub-channel filter', 'tool:dashboard_api'),
  ]),
  ...['net_revenue', 'aov', 'asp'].map(m => R(m, 'sub_channel', ['closed_month', 'mtd', 'range'], 'bq.sales', 'Sales → channel → sub-channel', '/api/bq {start,end} with the sub-channel filter', 'tool:dashboard_api')),
  // ── P&L, channel level (one channel tab) ──
  ...['pnl', 'net_revenue', 'cogs', 'gross_margin', 'snd', 'cm1', 'cm2', 'ad_spend', 'roas', 'returns_pct'].map(m =>
    R(m, 'channel', ALL_P, 'pnl.summary', 'P&L → channel tab KPIs', 'the P&L page kpiSummary (CM1 = GM − SnD, CM2 = CM1 − ad spend; % of net)', m === 'pnl' || m === 'cm1' || m === 'cm2' || m === 'cogs' || m === 'gross_margin' || m === 'snd' || m === 'ad_spend' ? 'code:pnl_channel' : 'tool:pnl')),
  // ── P&L, product (= the drawer) and category (= the Financial View Total row for that category) ──
  ...PNL_ROW_METRICS.flatMap(m => [
    R(m, 'product', ALL_P, 'pnl.row', 'P&L → channel → Financial View (product drawer)', 'the product row: ROAS = gross ex GST ÷ ad spend; breakeven ROAS = gross ex GST ÷ CM1; CM2 = CM1 − ad spend; % of covered net', 'code:pnl_card'),
    R(m, 'category', ALL_P, 'pnl.rows.category', 'P&L → channel → Financial View, category rows', 'the page\'s Total-row formula over the category\'s rows', 'code:pnl_card'),
  ]),
  // ── sales by product / category without a channel (all channels) ──
  ...['gross_revenue', 'units', 'orders'].flatMap(m => [
    R(m, 'product', ['closed_month', 'mtd', 'range'], 'sales.category', 'Sales → category / sub-category table', 'sum of the sub-category rows', 'code:product_metric'),
    R(m, 'category', ['closed_month', 'mtd', 'range'], 'period_compare', 'Sales → category table', 'category totals from the daily data', 'prerun:category_totals'),
  ]),
  // ── ads ──
  R('ad_spend', 'company', SNAP_P, 'snapshot:pnl-data', 'Ads → Overall', 'all platforms + CRED marketing', 'fast'),
  R('ad_spend', 'company', ['range'], 'bq.ads', 'Ads → Overall', '/api/bq {start,end} ads.totals', 'tool:dashboard_api'),
  R('ad_spend', 'company', ['last_90_days'], 'ads-data.90d', 'Ads (rolling 90 days)', 'the rolling 90-day file', 'tool:dashboard_api'),
  // channel ad spend (D2C, Amazon … = a P&L channel): the P&L channel tab, in code with ₹ + per unit + per order + % (23 Dec 2026;
  // was bq.ads through the agent). Platform spend (Meta, Google …) and the company total stay on the Ads page rows above.
  R('roas', 'channel', SNAP_P, 'snapshot:customer-data', 'Customers (D2C)', 'gross ex GST ÷ Meta + Google + additional', 'fast'),
  // ── customers (D2C) ──
  ...['cac', 'new_customers', 'repeat_rate', 'ltv_cac'].map(m => R(m, 'channel', SNAP_P, 'snapshot:customer-data', 'Customers (D2C)', 'the Customers page tile', 'fast')),
  // ── returns ──
  R('returns_pct', 'channel', SNAP_P, 'snapshot:return-analysis-data', 'Sales → Return Analysis (D2C)', 'RTO + CIR + cancellations, actual statuses', 'fast'),
  R('cir_pct', 'channel', SNAP_P, 'snapshot:return-analysis-data', 'Sales → Return Analysis (D2C)', 'CIR value ÷ gross', 'fast'),
  // ── logistics (forward) ──
  ...['rto_pct', 'delivered_pct', 'ndr_pct', 'fasr_pct', 's2d_days', 'shipments'].flatMap(m => [
    R(m, 'company', ['mtd'], 'snapshot:logistics-data-forward', 'Logistics → Performance', 'the page formula, forward shipments, all couriers', 'fast'),
    // the snapshot's courier rows: shipments, delivered %, RTO %, FASR (+ cancel, EDD); NDR % and S2D per courier are read live
    ...(['ndr_pct', 's2d_days'].includes(m) ? [R(m, 'courier', ['mtd'], 'logistics.api', 'Logistics → Performance (courier)', '/api/logistics {start,end} byCourier', 'tool:dashboard_api')]
      : [R(m, 'courier', ['mtd'], 'snapshot:logistics-data-forward', 'Logistics → Performance (courier)', 'the page formula for that courier', 'fast')]),
    R(m, 'company', ['closed_month', 'range', 'compare'], 'logistics.api', 'Logistics → Performance', '/api/logistics {start,end} (statuses still moving for ~15 days)', 'tool:dashboard_api'),
    R(m, 'courier', ['closed_month', 'range', 'compare'], 'logistics.api', 'Logistics → Performance (courier)', '/api/logistics {start,end} byCourier', 'tool:dashboard_api'),
  ]),
  // ── inventory (point in time) ──
  R('doi', 'company', ['now'], 'snapshot:inv-data-7d', 'Inventory → Health', 'stock ÷ 7-day avg sale', 'fast'),
  ...['stock', 'doi'].flatMap(m => [
    R(m, 'product', ['now'], 'inventory.products', 'Inventory → Health (product)', 'Regular warehouses, 7-day avg sale', 'fast'),
    R(m, 'sku', ['now'], 'inventory.products', 'Inventory → Health (SKU)', 'Regular warehouses, 7-day avg sale', 'fast'),
    R(m, 'warehouse', ['now'], 'inventory.products', 'Inventory → Health (location)', 'one warehouse', 'fast'),
  ]),
  R('inward', 'product', ['closed_month', 'mtd', 'range'], 'inward', 'Inventory → Inward', 'GRN units, finished goods', 'code:product_metric'),
  // ── product cost per unit (P&L → Product Cost; the COGS rate card, permission pnl:product-cost:*) ──
  // ── purchase cost by vendor × month (P&L → Product Cost Analysis: Tally purchase register, the page's own calc; pnl:product-cost:<source>) ──
  ...['product', 'category', 'sku', 'company'].map(l => R('purchase_cost', l, ['closed_month', 'mtd', 'range'], 'pc.purchase', 'P&L → Product Cost Analysis (purchase register)', 'Σ purchase value excl. GST (import: landed = goods + duty + freight + CHA) ÷ Σ qty, per product × vendor × month; Purchase vouchers only, debit-note re-bookings / stockist buy-backs / samples excluded (the page\'s computeDomestic / computeImport)', 'code:purchase_cost')),
  ...['product', 'category', 'sku'].map(l => R('unit_cost', l, ['closed_month', 'mtd'], 'cogs.rates', 'P&L → Product Cost (COGS rate card)', 'product_cogs_monthly per SKU for the month (actual, else carried forward); product = simple average of its SKUs', 'code:unit_cost')),
];

export const sourcesFor = (metric, level, pt) => REGISTRY.filter(r => r.metric === metric && r.level === level && (!pt || r.periods.includes(pt)));

const DAY = 864e5;
const days = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / DAY) + 1;
export function periodType(intent) {
  const p = intent?.period;
  if (!p) return intent?.metrics?.some(m => METRICS[m]?.family === 'inventory') ? 'now' : null;
  if (intent.comparison) return 'compare';
  if (p.kind === 'last_n_days' && p.days === 90) return 'last_90_days';
  if (p.kind === 'mtd') return 'mtd';
  if (p.kind === 'month' || p.kind === 'last_month') return 'closed_month';
  return 'range';
}

// ── tool calls the model makes: the registry decides which sources a question may use ──
const MONTH_START = s => `${s.slice(0, 7)}-01`;
const monthEndOf = s => { const d = new Date(`${s.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const isWholeMonth = (s, e) => s === MONTH_START(s) && e === monthEndOf(s);
const WANTS_FULL_MONTH = /\b(?:full|whole|entire|complete)\s+(?:month|nov(?:ember)?|oct(?:ober)?|sep(?:tember)?|dec(?:ember)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?)\b|\bprojection|projected|run[- ]?rate\b/i;

// ctx: { question, adsRange: {start,end} of the 90-day file when known }
// → null (fine) | { block: text for the model } | { input: the rewritten input, note }
export function checkToolSource(intent, name, input = {}, ctx = {}) {
  if (!intent) return null;
  const pt = periodType(intent);
  // 1. The rolling 90-day ads file answers "last 90 days" only. Any other period (a month, MTD, a week …) reads the
  //    period's own source: product / category ROAS and ad spend = the P&L product rows; channel / company = /api/bq ads.*
  if (name === 'dashboard_api' && String(input.endpoint || '') === 'ads-data' && pt !== 'last_90_days') {
    const lvl = intent.entity?.level;
    const per = intent.period ? `${intent.period.label} (${intent.period.start}..${intent.period.end})` : 'the asked period';
    const use = lvl === 'product' || lvl === 'category'
      ? `the pnl tool with channel "${intent.channel || 'd2c'}", the period's start/end and product ${JSON.stringify(intent.entity.names?.[0] || intent.entity.name)} (the P&L Financial View row = the product drawer: ad spend, ROAS, breakeven ROAS, CM1, CM2)`
      : 'dashboard_api endpoint "bq" with params {start,end} of the asked period and paths ads.* (the Ads page for that period)';
    return { block: `NOT ALLOWED (metric registry): ads-data is a rolling 90-day file${ctx.adsRange ? ` (${ctx.adsRange.start}..${ctx.adsRange.end})` : ''}; it answers only "last 90 days". The question asks for ${per}. Use ${use}.` };
  }
  // 2. Product / category P&L metrics come from the P&L product rows: a pnl call for this question carries the product.
  if (name === 'pnl' && (intent.entity?.level === 'product' || intent.entity?.level === 'category') && !input.product && intent.metrics?.some(m => PNL_ROW_METRICS.includes(m))) {
    return { input: { ...input, product: intent.entity.level === 'category' ? `category:${intent.entity.name}` : intent.entity.names?.join('|') || intent.entity.name }, note: 'pnl_product_added' };
  }
  // 3. Like-for-like: a comparison whose current period is partial compares the SAME days of the previous period. A call for
  //    the whole previous calendar month is moved to the like-for-like range (unless a full month / projection was asked).
  const prev = intent.comparison?.previous;
  if (prev && !isWholeMonth(prev.start, prev.end) && !WANTS_FULL_MONTH.test(ctx.question || '')) {
    const s = input.start || input.params?.start || input.previous_start, e = input.end || input.params?.end || input.previous_end;
    if (s && e && isWholeMonth(s, e) && MONTH_START(s) === MONTH_START(prev.start)) {
      const fix = { ...input };
      if (input.start) { fix.start = prev.start; fix.end = prev.end; }
      if (input.params?.start) fix.params = { ...input.params, start: prev.start, end: prev.end };
      if (input.previous_start) { fix.previous_start = prev.start; fix.previous_end = prev.end; }
      if (input.month) delete fix.month;
      return { input: fix, note: 'like_for_like_range' };
    }
    if (name === 'pnl' && input.month && `${input.month}-01` === MONTH_START(prev.start)) {
      const { month, ...rest } = input;
      return { input: { ...rest, start: prev.start, end: prev.end }, note: 'like_for_like_range' };
    }
  }
  return null;
}

// Coverage cells: metric × level × period type → the registry rows (for the matrix and the generated tests).
export function coverage() {
  const cells = [];
  for (const m of Object.keys(METRICS)) for (const lvl of LEVELS) for (const pt of [...PERIOD_TYPES, 'last_90_days']) {
    const rows = sourcesFor(m, lvl, pt);
    if (rows.length) cells.push({ metric: m, level: lvl, period: pt, sources: rows.map(r => r.source), path: rows[0].path });
  }
  return cells;
}

export const daysIn = days;
