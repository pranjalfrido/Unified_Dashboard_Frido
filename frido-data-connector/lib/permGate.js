// Permission gate for every NavAI answer path (permission audit, 26 Dec 2026). One place decides, BEFORE any lane, tool or
// model call, whether the metric a question asks for comes from a page the person can open; if not, the reply is a refusal
// that names the tab needed, and nothing else runs (no data read, no model, no number). Follow-ups are covered because the
// metric comes from the merged intent ("and CM2?", "and last month?" after a CM2 question, "why did margin drop").
// The data checks inside each lane / tool (lib/pageAccess.js) stay as the second line: this gate only refuses earlier.
//
//   gateQuestion(user, text, intent) → null (allowed / nothing to gate) or { text, areas: [id] }
//   accessNote(user)                 → one line for the agent: the pages this person can open ('' for admins / MCP)
//
// MCP callers (no `access`) and admins always pass. Pure: no I/O.
import { checkEndpoint, checkProductCost, checkPurchaseCost, checkInventoryCost, checkOos, checkLookup, mayReadAds } from './pageAccess.js';
import { findMetrics } from './intent.js';

// area → the tab named in the refusal + the check (the same checks the lanes and tools use)
export const AREAS = {
  pnl: { label: 'P&L → Channel-wise P&L', what: 'P&L numbers (margins, CM1 / CM2, SnD)', ok: u => checkEndpoint(u, 'pnl-data').ok },
  // COGS: the P&L view or Product Cost Analysis; the cogs-monthly rule (also open to Inventory → Inward / Inventory cost detail) is applied as it stands
  cogs: { label: 'P&L (Channel-wise P&L or Product Cost Analysis)', what: 'COGS', ok: u => checkEndpoint(u, 'cogs-monthly').ok || checkProductCost(u).ok },
  unit_cost: { label: 'P&L → Product Cost Analysis', what: 'cost per unit', ok: u => checkProductCost(u).ok },
  purchase_cost: { label: 'P&L → Product Cost Analysis', what: 'purchase cost', ok: u => checkPurchaseCost(u).ok },
  ads: { label: 'Ads (or Overview → Ads, or P&L)', what: 'ad spend', ok: u => mayReadAds(u) },
  roas: { label: 'Ads (or Customer Intelligence, or P&L)', what: 'ROAS', ok: u => mayReadAds(u) || checkEndpoint(u, 'customer').ok },
  customers: { label: 'Customer Intelligence', what: 'customer metrics', ok: u => checkEndpoint(u, 'customer').ok },
  customer_details: { label: 'Customer Intelligence or Customer Support', what: 'customer details', ok: u => checkLookup(u, 'customer').ok },
  logistics: { label: 'Logistics → Performance', what: 'shipment / courier numbers', ok: u => checkEndpoint(u, 'logistics').ok },
  courier_cost: { label: 'Logistics → Cost Analytics', what: 'courier / freight cost', ok: u => checkEndpoint(u, 'logistics-cost-data').ok },
  inventory: { label: 'Inventory → Health & Overview', what: 'stock', ok: u => checkEndpoint(u, 'inv-data-7d').ok },
  inventory_cost: { label: 'Inventory Health → Inventory cost detail', what: 'inventory value', ok: u => checkInventoryCost(u).ok },
  oos: { label: 'Inventory → Health & Overview', what: 'out-of-stock loss', ok: u => checkOos(u).ok },
  inward: { label: 'Inventory → Inward', what: 'inward / GRN', ok: u => checkEndpoint(u, 'inward').ok },
  allocation: { label: 'Inventory → Sales Allocation', what: 'sales allocation', ok: u => checkEndpoint(u, 'sales-allocation').ok },
  sales: { label: 'Sales', what: 'sales', ok: u => checkEndpoint(u, 'bq').ok },
};

// metric registry id (lib/metricRegistry.js) → area. rto_pct is left out on purpose: RTO % by value is on Sales → Return Analysis
// and RTO % of shipments on Logistics; the lane / tool for the source it picks checks that page.
const METRIC_AREA = {
  pnl: 'pnl', cm1: 'pnl', cm2: 'pnl', gross_margin: 'pnl', snd: 'pnl', breakeven_roas: 'pnl',
  cogs: 'cogs', unit_cost: 'unit_cost', purchase_cost: 'purchase_cost', roas: 'roas', ad_spend: 'ads',
  cac: 'customers', new_customers: 'customers', repeat_rate: 'customers', ltv_cac: 'customers',
  delivered_pct: 'logistics', ndr_pct: 'logistics', fasr_pct: 'logistics', s2d_days: 'logistics', shipments: 'logistics',
  doi: 'inventory', stock: 'inventory', inward: 'inward',
  returns_pct: 'sales', cir_pct: 'sales', net_revenue: 'sales', gross_revenue_ex_gst: 'sales', gross_revenue: 'sales', units: 'sales', orders: 'sales', asp: 'sales', drr: 'sales', aov: 'sales',
};

// words the registry does not hold as metrics (checked on the latest message only)
const WORDS = [
  ['pnl', /\bmargins?\b|\bprofit(?:s|ability|able)?\b|\bunprofitable\b|\bloss[- ]making\b|\bebitda\b|\bwaterfall\b/],
  ['courier_cost', /\b(?:courier|freight|shipping|forwarding|delivery|transport(?:ation)?)\s+(?:cost|costs|charges?|bills?|spend|rates?|invoices?)\b|\bcost per (?:shipment|parcel|awb)\b|\bcredit notes?\b|\bcn received\b/],
  ['logistics', /\bcouriers?\b|\bawbs?\b|\bz-?rto\b|\brasr\b|\bedd breach\b|\bpickup tat\b|\bin-?transit\b|\b(?:blue ?dart|delhivery|shadowfax|xpress ?bees|ekart|dtdc|elastic ?run|safexpress|shiprocket|ecom ?express)\b/],
  ['ads', /\bcampaigns?\b|\bcpc\b|\bctr\b|\bcpm\b|\b(?:meta|google|facebook|instagram) (?:ads?|spend)\b|\bad impressions\b|\bad clicks\b/],
  ['customers', /\bltv\b|\bcohorts?\b|\bretention\b|\bchurn\b/],
  ['customer_details', /\bcustomers?(?:'s|s')?\s+(?:details?|names?|phone(?: numbers?)?|mobile(?: numbers?)?|numbers?|emails?|address(?:es)?|contacts?|info|list)\b|\b(?:who are|list) (?:our |the )?(?:top |best |biggest )?customers\b|\btop customers\b/],
  ['inventory_cost', /\binventory (?:value|cost|valuation)\b|\bvalue of (?:the |our )?(?:inventory|stock)\b|\bstock value\b|\bvalued at cost\b/],
  ['oos', /\boos\b|\bout[- ]of[- ]stock\b/],
  ['allocation', /\ballocat(?:ion|ions|ed|e)\b/],
];

const hasAccess = user => user && user.access !== undefined && !user.access.isAdmin;

// NAVAI_GATE_PLUS=1 (Track B access add-on, 31 Dec 2026; default OFF = the gate above unchanged): words the registry and WORDS
// miss that still need a page — "customer intelligence", "customer segments", support tickets / CSAT, "logistics performance",
// "average delivery time" — refused here naming the tab instead of reaching the agent (whose tools refuse them as the second
// line). Its own areas (support) are kept out of AREAS so accessNote — the agent prompt — stays byte-identical.
export const gatePlusOn = (env = process.env) => env.NAVAI_GATE_PLUS === '1';
const EXTRA_AREAS = {
  support: { label: 'Customer Support', what: 'support tickets', ok: u => checkEndpoint(u, 'customer-support').ok },
};
const PLUS_WORDS = [
  ['customers', /\bcustomer intelligence\b|\bcustomer (?:segments?|segmentation|insights?|analytics|base|mix|cohorts?)\b|\brfm\b|\bnew vs (?:repeat|returning)\b|\brepeat (?:customers?|purchases?|buyers?|purchase rate)\b|\breturning customers?\b|\bone[- ]time (?:buyers?|customers?)\b/],
  ['support', /\b(?<!average |avg |order )(?:support |cs |customer |freshdesk |open |closed |pending )?tickets?\b(?! size| value)|\bcsat\b|\bfirst response time\b|\bresolution time\b|\bcustomer support\b|\bcustomer complaints?\b|\bfreshdesk\b/],
  ['logistics', /\blogistics (?:performance|metrics|kpis?|report|summary|numbers)\b|\b(?:average |avg )?delivery (?:time|tat|days|speed|performance|sla)\b|\bndr\b|\brto (?:by|per|wise|across|for each) couriers?\b|\bcourier[- ]?wise\b|\bpickup (?:tat|time|delay)\b|\bdispatch (?:tat|time)\b|\bships? to delivery\b/],
];
const areaOf = a => AREAS[a] || EXTRA_AREAS[a];

// the areas a question needs: the merged intent's metrics (follow-ups carry the earlier metric) + the extra words of this message
export function areasFor(text, intent = null) {
  const t = String(text || '').toLowerCase();
  const ids = intent?.metrics?.length ? intent.metrics : findMetrics(t).ids;
  const out = new Set(ids.map(id => METRIC_AREA[id]).filter(Boolean));
  for (const [area, re] of WORDS) if (re.test(t)) out.add(area);
  // "courier cost" is a cost question, not a shipment one; "logistics cost" is SnD (P&L) unless it names a courier cost word
  if (out.has('courier_cost')) out.delete('logistics');
  // "sales allocation" is the Inventory → Sales Allocation page, not a Sales question
  if (out.has('allocation') && /\bsales allocation\b/.test(t)) out.delete('sales');
  // inventory value is its own permission, not the stock page
  if (out.has('inventory_cost')) out.delete('inventory');
  if (gatePlusOn()) for (const [area, re] of PLUS_WORDS) if (re.test(t)) out.add(area);
  // "returns on ad spend" etc. are handled by the registry; "sales" next to a gated area is not asked on its own
  return [...out];
}

// does the question need data only the P&L page (or Product Cost / Ads) has? A lane that lacks P&L access refuses only then;
// a Sales metric goes on to the agent and the Sales page.
const PNL_ONLY = new Set(['pnl', 'cogs', 'unit_cost', 'purchase_cost', 'roas', 'ads']);
export const needsPnlData = (text, intent = null) => areasFor(text, intent).some(a => PNL_ONLY.has(a));

export function gateQuestion(user, text, intent = null) {
  if (!hasAccess(user)) return null;
  const blocked = areasFor(text, intent).filter(a => !areaOf(a).ok(user));
  if (!blocked.length) return null;
  const tabs = [...new Set(blocked.map(a => areaOf(a).label))];
  const what = [...new Set(blocked.map(a => areaOf(a).what))];
  const tabText = tabs.length === 1 ? tabs[0] : `${tabs.slice(0, -1).join(', ')} and ${tabs.at(-1)}`;
  return { text: `You don't have access to ${tabText} on the dashboard, so NavAI can't answer ${what.join(' / ')} for you. Ask your admin for access to that tab.`, areas: blocked };
}

// the pages a non-admin can open, for the agent (per request, after the cached prompt): it must not use or quote anything else
export function accessNote(user) {
  if (!hasAccess(user)) return '';
  const open = [...new Set(Object.values(AREAS).filter(a => a.ok(user)).map(a => a.label))];
  // over-caution fix (27 Dec 2026): a Sales user was told "Myntra return % needs the P&L → Myntra tab"; the Sales pages carry it
  const salesToo = AREAS.sales.ok(user) ? ' The Sales pages (Overview / Sales channel tabs) carry, per channel: gross and net revenue, orders, units, AOV, ASP and Returns % (the PAGE METRICS block lists Returns % per channel): answer those from Sales; only margins, COGS, SnD, CM1 / CM2, ad spend and ROAS need the P&L.' : '';
  return `ACCESS (this person's dashboard pages): ${open.length ? open.join('; ') : 'none'}. Use and quote only data from these pages. If the question needs any other page, say which tab is needed and give no number from it.${salesToo}`;
}
