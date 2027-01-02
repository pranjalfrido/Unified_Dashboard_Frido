import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

// Page permissions for NavAI answers. api/pulse.js sends the asking user's own access ({ isAdmin, tabs }, read from the
// database there, keys from src/permissionTree.js). Every data tool checks it here, so NavAI never answers from a page the
// person cannot open on the dashboard. Fail closed: a /chat call without `access` gets no pages.
// MCP callers (no `access` on the user) are authorised by their connector role alone, as before.

// Pages still being built (knowledge/hidden-pages.json): NavAI answers admins only. Everyone else gets a plain "I don't have
// access to that" that does not say the page exists. An endpoint or tool listed there (key = endpoint name or permission key) is refused for non-admins.
const HIDDEN_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'knowledge', 'hidden-pages.json');
let hiddenKeys = new Set();
try { hiddenKeys = new Set((JSON.parse(readFileSync(HIDDEN_FILE, 'utf8')).hidden || []).map(h => String(h.key))); } catch { hiddenKeys = new Set(); }
export const hiddenPageKeys = () => [...hiddenKeys];
const HIDDEN_REFUSAL = { ok: false, denied: true, text: "I don't have access to that." };
// Used by the checks below; exported for tests. Admins always pass.
export function checkHidden(user, ...keys) {
  if (!user || user.access === undefined || user.access.isAdmin) return { ok: true };
  return keys.some(k => hiddenKeys.has(k)) ? { ...HIDDEN_REFUSAL } : { ok: true };
}

export function normaliseAccess(a) {
  return { isAdmin: a?.isAdmin === true, tabs: Array.isArray(a?.tabs) ? a.tabs.filter(t => typeof t === 'string').slice(0, 300) : [] };
}

// 'sales:*' = any tab of that group (sales:shopify, sales:amazon …); anything else is an exact tab key.
// 'pnl:*' = Channel-wise P&L only: the Product Cost keys ('pnl:product-cost:<source>', and the older single
// 'pnl:product-cost') open P&L → Product Cost Analysis, never the channel P&L data (same rule as the dashboard's
// 'pnl-channel' in api/_permissionMap.js). They open the per-unit cost answers only (checkProductCost, lib/unitCost.js).
// Overview sections (dashboard: api/_overviewSections.js, 21 Dec 2026). Five keys; Sales and Logistics come with the bare
// 'overview' key, the other three need their own key: overview:ads (ad spend), overview:customers, overview:inventory
// (Inventory snapshot; also open to anyone with an Inventory page key). They only ever ADD access to the Overview section's
// data files (ads-data, customer, inv-data-7d, sales-alloc-data) and to the ad-spend fields of bq; they never open a page.
export const OVERVIEW_SECTION_KEYS = {
  sales: 'overview:sales', ads: 'overview:ads', customers: 'overview:customers', inventory: 'overview:inventory', logistics: 'overview:logistics',
};
const OV = OVERVIEW_SECTION_KEYS;
// Ad-spend fields of the bq payload: ads.*, pnlAdSpendMap, pnlRawAdSpend (the dashboard drops them for callers without ad rights;
// a call with NavAI's secret is not trimmed there, so the check is here). `cred` is left (it also carries CRED sales).
const ADS_BQ_PATH = /^(ads|pnlAdSpendMap|pnlRawAdSpend)/;
const ENDPOINT_TABS = {
  'bq': ['overview', 'sales:*', 'ads:*', 'pnl:*'],
  'pnl-data': ['pnl:*'], 'pnl-data-lastmonth': ['pnl:*'],
  'ads-data': ['ads:*', OV.ads],
  'return-analysis': ['sales:*'], 'returns': ['sales:*'], 'cat-daily': ['sales:*'],
  // COGS per SKU per month: P&L and the Inventory cost detail card; not Inventory → Inward (Suraj, 26 Dec 2026). Product Cost keys get
  // COGS through the unit-cost answer (checkProductCost), not this file (test-page-access).
  'cogs-monthly': ['pnl:*', 'inventory:cost'],
  'logistics': ['logistics'], 'logistics-data': ['logistics'], 'logistics-data-forward': ['logistics'],
  'logistics-data-forward-cod': ['logistics'], 'logistics-data-forward-prepaid': ['logistics'], 'logistics-data-forward-lastmonth': ['logistics'], 'logistics-data-reverse': ['logistics'],
  'logistics-cost-data': ['logistics:cost:*'], 'courier-allocation': ['logistics:cost:*'],
  'inventory': ['inventory', 'inventory:detail'], 'inventory-oos': ['inventory'],
  'inv-data-7d': ['inventory', 'inventory:detail', OV.inventory], 'inv-data-15d': ['inventory', 'inventory:detail'], 'inv-data-30d': ['inventory', 'inventory:detail'],
  'sales-allocation': ['inventory:sales'], 'sales-alloc-data': ['inventory:sales', OV.inventory],
  'inward': ['inventory:inward'], 'inward-data': ['inventory:inward'],
  'customer': ['customer', OV.customers], 'customer-support': ['customer:support'],
};

// The dashboard tab each endpoint belongs to, named in every refusal (permission audit, 26 Dec 2026: "the page for \"bq\"" told
// the person nothing). Ad-spend fields of bq are named separately (checkEndpoint).
export const ENDPOINT_LABEL = {
  'bq': 'Sales', 'pnl-data': 'P&L → Channel-wise P&L', 'pnl-data-lastmonth': 'P&L → Channel-wise P&L', 'ads-data': 'Ads',
  'return-analysis': 'Sales → Return Analysis', 'returns': 'Sales → Return Analysis', 'cat-daily': 'Sales',
  'cogs-monthly': 'P&L (COGS)', 'logistics': 'Logistics → Performance', 'logistics-data': 'Logistics → Performance',
  'logistics-data-forward': 'Logistics → Performance', 'logistics-data-forward-cod': 'Logistics → Performance', 'logistics-data-forward-prepaid': 'Logistics → Performance',
  'logistics-data-forward-lastmonth': 'Logistics → Performance', 'logistics-data-reverse': 'Logistics → Performance',
  'logistics-cost-data': 'Logistics → Cost Analytics', 'courier-allocation': 'Logistics → Cost Analytics',
  'inventory': 'Inventory → Health & Overview', 'inventory-oos': 'Inventory → Health & Overview', 'inv-data-7d': 'Inventory → Health & Overview',
  'inv-data-15d': 'Inventory → Health & Overview', 'inv-data-30d': 'Inventory → Health & Overview',
  'sales-allocation': 'Inventory → Sales Allocation', 'sales-alloc-data': 'Inventory → Sales Allocation',
  'inward': 'Inventory → Inward', 'inward-data': 'Inventory → Inward', 'customer': 'Customer Intelligence', 'customer-support': 'Customer Support',
};
export const ADS_LABEL = 'Ads (or Overview → Ads, or P&L)';

const PRODUCT_COST = 'pnl:product-cost';
const isProductCostKey = t => t === PRODUCT_COST || t.startsWith(PRODUCT_COST + ':');
const has = (acc, key) => (key.endsWith(':*')
  ? acc.tabs.some(t => (t === key.slice(0, -2) || t.startsWith(key.slice(0, -1))) && !(key === 'pnl:*' && isProductCostKey(t)))
  : acc.tabs.includes(key));
const anyOf = (acc, keys) => acc.isAdmin || keys.some(k => has(acc, k));
const refuse = what => ({ ok: false, denied: true, text: `You don't have access to ${what} on the dashboard, so NavAI can't answer from it. Ask your admin for access.` });
const hasAccess = user => user && user.access !== undefined;

// dashboard_api: endpoint (+ the Ads / P&L part of bq, which is narrower than "any Sales tab").
export function checkEndpoint(user, endpoint, args = {}) {
  if (!hasAccess(user)) return { ok: true };
  const hid = checkHidden(user, endpoint);
  if (!hid.ok) return hid;
  const acc = user.access;
  let keys = ENDPOINT_TABS[endpoint];
  if (!keys) return acc.isAdmin ? { ok: true } : refuse(`the "${endpoint}" data`);
  let label = ENDPOINT_LABEL[endpoint] || `the page for "${endpoint}"`;
  if (endpoint === 'bq') {
    const paths = args.paths || [];
    // Same rule as the dashboard (api/_overviewSections.js mayReadAdsData): an Ads page, a P&L channel key or overview:ads.
    if (args.params?.adsMonthly || paths.some(p => ADS_BQ_PATH.test(p))) { keys = ['ads:*', 'pnl:*', OV.ads]; label = ADS_LABEL; }
    else if (paths.some(p => /^(pnl|flipkart|myntra|ebo|blinkit|zepto|instamart|cred|firstcry|offline|international)/.test(p))) keys = ['pnl:*', 'sales:*'];
  }
  return anyOf(acc, keys) ? { ok: true } : refuse(label);
}

// Ad spend (ads.*, pnlAdSpendMap, pnlRawAdSpend of bq; the Ads daily rows inside the Sales data files): an Ads page, a P&L channel
// key or overview:ads — the dashboard's rule (api/_overviewSections.js mayReadAdsData). MCP callers (no access) pass.
export function mayReadAds(user) {
  return !hasAccess(user) || anyOf(user.access, ['ads:*', 'pnl:*', OV.ads]);
}
// A payload with the parts the person cannot open removed, before any of it is read (fail closed even for paths like "*" or
// describe:true, which the path check above cannot see). Same fields the dashboard strips (api/_overviewSections.js stripAdsPayload).
export const ADS_PAYLOAD_FIELDS = ['ads', 'pnlAdSpendMap', 'pnlRawAdSpend'];
export function redactPayload(user, endpoint, data) {
  if (!data || typeof data !== 'object' || mayReadAds(user)) return data;
  if (!['bq', 'pnl-data', 'pnl-data-lastmonth'].includes(endpoint)) return data;
  if (!ADS_PAYLOAD_FIELDS.some(k => k in data)) return data;
  const out = { ...data };
  for (const k of ADS_PAYLOAD_FIELDS) delete out[k];
  return out;
}

// Cost per unit answers (lib/unitCost.js): P&L → Product Cost Analysis, the dashboard's rule (api/_permissionMap.js pcSpecsFor):
// admins, or any Product Cost key ('pnl:product-cost:<source>' or the older single 'pnl:product-cost'). A Channel-wise P&L key
// alone does not open it (the P&L COGS ₹ / per unit / % stays available to those users through the P&L card).
export function checkProductCost(user) {
  if (!hasAccess(user)) return { ok: true };
  const hid = checkHidden(user, 'pnl:product-cost', 'product-cost');
  if (!hid.ok) return hid;
  const acc = user.access;
  if (acc.isAdmin || acc.tabs.some(isProductCostKey)) return { ok: true };
  const pnl = has(acc, 'pnl:*');
  return { ...refuse('P&L → Product Cost Analysis (per-unit cost)'), text: `You don't have access to P&L → Product Cost Analysis on the dashboard, so NavAI can't show per-unit cost. Ask your admin for access.${pnl ? ' You can still ask for COGS by product and month, e.g. "COGS of slippers last month" (the P&L view: COGS amount, per unit and % of net revenue).' : ''}` };
}

// Purchase cost by vendor (lib/purchaseCost.js, 25 Dec 2026): P&L → Product Cost Analysis, the dashboard's rule per source
// (src/permissionTree.js productCostSources): admins every source; anyone else only the sources granted —
// 'pnl:product-cost:<source>', the old single 'pnl:product-cost' = overall + domestic + import + inhouse. Domestic purchase
// lines need Domestic or Overall, import lines Import or Overall (Overall blends both). → { ok, domestic, import, text }
export function checkPurchaseCost(user) {
  if (!hasAccess(user)) return { ok: true, domestic: true, import: true };
  const hid = checkHidden(user, 'pnl:product-cost', 'product-cost');
  if (!hid.ok) return hid;
  const acc = user.access;
  if (acc.isAdmin) return { ok: true, domestic: true, import: true };
  const t = new Set(acc.tabs.includes(PRODUCT_COST) ? [...acc.tabs, ...['overall', 'domestic', 'import', 'inhouse'].map(s => `${PRODUCT_COST}:${s}`)] : acc.tabs);
  const src = s => t.has(`${PRODUCT_COST}:${s}`);
  const domestic = src('domestic') || src('overall'), imp = src('import') || src('overall');
  if (domestic || imp) return { ok: true, domestic, import: imp };
  return { ...refuse('P&L → Product Cost Analysis (purchase cost)'), text: "You don't have access to P&L → Product Cost Analysis (Domestic, Import or Overall) on the dashboard, so NavAI can't show purchase costs by vendor. Ask your admin for access." };
}

// Record lookups (lib/lookup, 24 Dec 2026): a lookup is allowed only where the person's dashboard pages cover that area.
//   order / invoice  admins, Customer Support, Logistics, or the Sales tab of the order's channel (sales:all = every channel)
//   awb              admins, Logistics, Customer Support        · freight on it: Logistics → Cost      · CN: Logistics CN / Cost
//   customer         admins, Customer Intelligence, Customer Support
//   ticket           admins, Customer Support (also the tickets section of an order / customer answer)
//   grn / po         admins, Inventory → Inward
//   sku_orders       admins, any Sales tab
const SALES_TAB = { Shopify: 'sales:shopify', Amazon: 'sales:amazon', Flipkart: 'sales:flipkart', Myntra: 'sales:myntra', Blinkit: 'sales:blinkit', Instamart: 'sales:instamart', Zepto: 'sales:zepto', International: 'sales:international', Retail: 'sales:ebo', offline_sales: 'sales:offline', CRED: 'sales:cred', Firstcry: 'sales:firstcry' };
const LOOKUP_KEYS = {
  order: ['customer:support', 'logistics', 'sales:*'], invoice: ['customer:support', 'logistics', 'sales:*'],
  awb: ['logistics', 'customer:support'], freight: ['logistics:cost:*'], cn: ['documents:logistics-cn', 'logistics:cost:*'],
  customer: ['customer', 'customer:support'], ticket: ['customer:support'], grn: ['inventory:inward'], po: ['inventory:inward'], sku_orders: ['sales:*'],
};
const LOOKUP_AREA = { order: 'orders (Sales, Logistics or Customer Support)', invoice: 'orders (Sales, Logistics or Customer Support)', awb: 'Logistics or Customer Support', freight: 'Logistics → Cost Analytics', cn: 'Logistics credit notes', customer: 'Customer Intelligence or Customer Support', ticket: 'Customer Support', grn: 'Inventory → Inward', po: 'Inventory → Inward', sku_orders: 'Sales' };
// channel: the order's channel once known (an order of a channel whose Sales tab the person lacks is refused unless CS / Logistics)
export function checkLookup(user, type, channel = null) {
  if (!hasAccess(user)) return { ok: true };
  const acc = user.access;
  const keys = LOOKUP_KEYS[type];
  if (!keys) return acc.isAdmin ? { ok: true } : { ok: false, denied: true, text: "I can't look that up." };
  if (acc.isAdmin) return { ok: true };
  const area = LOOKUP_AREA[type];
  const deny = { ok: false, denied: true, text: `You don't have access to ${area} on the dashboard, so NavAI can't look this up. Ask your admin for access.` };
  if ((type === 'order' || type === 'invoice') && channel) {
    if (anyOf(acc, ['customer:support', 'logistics', 'sales:all'])) return { ok: true };
    return acc.tabs.includes(SALES_TAB[channel]) ? { ok: true } : { ...deny, text: `You don't have access to Sales → ${channel === 'Retail' ? 'EBO' : channel} (or Logistics / Customer Support) on the dashboard, so NavAI can't show this order. Ask your admin for access.` };
  }
  return anyOf(acc, keys) ? { ok: true } : deny;
}

// Product sales lane (lib/productSales.js, 31 Dec 2026): product sales by channel need that channel's Sales tab ('sales:amazon' …)
// or Sales → Overall ('sales:all'), as on the dashboard. Overview / Ads / P&L keys do not open product sales by channel.
// scope = a channel id of lib/channels.js; an id with no Sales tab (a channel the data has but the page has no tab for) needs
// Sales → Overall.
const SALES_SCOPE_TAB = { d2c: 'sales:shopify', amazon: 'sales:amazon', flipkart: 'sales:flipkart', myntra: 'sales:myntra', blinkit: 'sales:blinkit', zepto: 'sales:zepto', instamart: 'sales:instamart', ebo: 'sales:ebo', cred: 'sales:cred', firstcry: 'sales:firstcry', nykaa: 'sales:nykaa', scapia: 'sales:scapia', offline: 'sales:offline', international: 'sales:international' };
const SALES_SCOPE_LABEL = { d2c: 'D2C', ebo: 'EBO', offline: 'Offline Sales', cred: 'CRED' };
export function checkSalesChannel(user, scope) {
  if (!hasAccess(user)) return { ok: true };
  const hid = checkHidden(user, 'bq');
  if (!hid.ok) return hid;
  const acc = user.access;
  if (acc.isAdmin || acc.tabs.includes('sales:all')) return { ok: true };
  const tab = SALES_SCOPE_TAB[scope];
  if (tab && acc.tabs.includes(tab)) return { ok: true };
  const name = scope === 'all' || !tab ? 'Overall' : SALES_SCOPE_LABEL[scope] || scope.charAt(0).toUpperCase() + scope.slice(1);
  return refuse(`Sales → ${name}`);
}

// inventory_cost tool: Inventory Health → "Inventory cost detail" card (permission inventory:cost).
export function checkInventoryCost(user) {
  if (!hasAccess(user)) return { ok: true };
  const hid = checkHidden(user, 'inventory:cost', 'inventory_cost');
  if (!hid.ok) return hid;
  return anyOf(user.access, ['inventory:cost']) ? { ok: true } : refuse('Inventory Health → Inventory cost detail');
}

// pnl tool: one channel's P&L tab (or Overall P&L). The tab id → the name the P&L page shows, for the refusal.
const PNL_TAB_LABEL = { shopify: 'D2C', amazon: 'Amazon', flipkart: 'Flipkart', ebo: 'EBO', offline: 'Offline Sales', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart', cred: 'CRED', firstcry: 'Firstcry', myntra: 'Myntra', international: 'International', all: 'Overall' };
export function checkPnl(user, tab) {
  if (!hasAccess(user)) return { ok: true };
  const hid = checkHidden(user, `pnl:${tab}`);
  if (!hid.ok) return hid;
  return anyOf(user.access, ['pnl:all', `pnl:${tab}`]) ? { ok: true } : refuse(`P&L → Channel-wise P&L → ${PNL_TAB_LABEL[tab] || tab}`);
}

// OOS-loss tool: Inventory → Health & Overview.
export function checkOos(user) {
  if (!hasAccess(user)) return { ok: true };
  return anyOf(user.access, ['inventory']) ? { ok: true } : refuse('Inventory → Health & Overview');
}

// CN Received tool: Logistics -> Cost Analytics -> Overview -> "CN Received" (route cn-received). The page opens for anyone with a
// Cost Analytics permission (App.jsx hasCostAccess: 'logistics:cost' or any 'logistics:cost:*'), and for admins.
export function checkCn(user) {
  if (!hasAccess(user)) return { ok: true };
  return anyOf(user.access, ['logistics:cost:*']) ? { ok: true } : refuse('Logistics → Cost Analytics → CN Received');
}

// Free SQL (BigQuery / Supabase) can read any table, so it can't be tied to one page: admins only, by role (one NavAI permission,
// 1 Jan 2027). The old 'ask:sql' key ("NavAI: custom analysis") grants nothing any more; everyone else gets the verified lanes,
// analyst mode and the series tools (lib/onePerm.js: behind NAVAI_ONE_PERM the agent is not even offered run_command).
export function checkRawSql(user) {
  if (!hasAccess(user) || user.access.isAdmin) return { ok: true };
  return { ok: false, denied: true, text: "Free SQL is for admins only. Answer from the verified tools (dashboard_api for this person's pages, period_compare, pnl, inventory_products, find_product, oos_loss); if a figure is on none of them, say which dashboard page shows it and give the closest figure you have, labelled. Do not mention SQL, tools or this message." };
}
