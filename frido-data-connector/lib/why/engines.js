// Data side of the "why" engine (navai/why): reads BOTH periods from the page's own source and builds the context the
// playbook checks (lib/why/playbooks.js) compute on. One loader per engine id of lib/why/tree.js.
//
// deps (server.js builds them with the user's page access; tests build them on saved files):
//   getSummary(tab, start, end)   the P&L page code on that range (lib/pnlHeadless.js; misread guard included)
//   fetch(endpoint, params)       a dashboard endpoint / static file, the page's read path (lib/dashboardApi.js fetchEndpoint)
//   today                         'YYYY-MM-DD' IST (maturity rules)
// A loader returns { ok: true, ctx } or { ok: false, missing: 'what is not in the data' }.
import { TABS } from '../pnlTool.js';
import { rowsFor, channelValues } from '../pnlProduct.js';

const DAY = 864e5;
const ageDays = (end, today) => (today ? Math.round((Date.parse(today) - Date.parse(end)) / DAY) : 99);

// ── P&L ──
// rows = the Financial View product rows (they sum to the channel KPIs exactly); kv = the channel KPI values the page shows.
export async function loadPnl({ intent, current, previous }, deps) {
  const channel = intent.channel || (intent.entity && ['product', 'category'].includes(intent.entity.level) ? 'd2c' : 'd2c');
  const tab = TABS[channel];
  if (!tab) return { ok: false, missing: `the P&L has no tab for ${channel}` };
  const acc = deps.access ? deps.access(tab) : { ok: true };
  if (!acc.ok) return { ok: false, missing: `your access does not include the P&L ${channel} tab` };
  let a, b;
  try { [a, b] = await Promise.all([deps.getSummary(tab, current.start, current.end), deps.getSummary(tab, previous.start, previous.end)]); }
  catch (e) {
    if (e?.code === 'PNL_MISREAD') return { ok: false, missing: `one of the two periods can't be read the way the P&L page shows it (older saved data): ${e.message}` };
    throw e;
  }
  const entity = intent.entity && ['product', 'category'].includes(intent.entity.level) && !intent.entity.several ? intent.entity : null;
  const rows = s => (entity ? rowsFor(s, entity) : (s.fvRows || []));
  const rows1 = rows(a.summary), rows0 = rows(b.summary);
  if (entity && (!rows1.length || !rows0.length)) return { ok: false, missing: `no P&L row for ${entity.name} in ${!rows1.length ? 'the current' : 'the previous'} period` };
  return {
    ok: true,
    ctx: {
      family: 'pnl', channel, tab, entity, current, previous, rows1, rows0,
      kv1: channelValues(a.summary), kv0: channelValues(b.summary),
      s1: a.summary, s0: b.summary, daily1: a.summary.daily || [], daily0: b.summary.daily || [],
      asOf: a.asOf, immature: ageDays(current.end, deps.today) < 15,
    },
  };
}

// ── Logistics → Performance (forward) ──
export async function loadLogistics({ current, previous }, deps) {
  const get = p => deps.fetch('logistics', { start: p.start, end: p.end, shipmentType: 'forward' });
  const [d1, d0] = await Promise.all([get(current), get(previous)]);
  if (!d1?.kpis || !d0?.kpis) return { ok: false, missing: 'the Logistics page data for one of the two periods' };
  return { ok: true, ctx: { family: 'logistics', current, previous, d1, d0, age1: ageDays(current.end, deps.today), age0: ageDays(previous.end, deps.today) } };
}

// ── Ads: the rolling 90-day daily file (spend / clicks / impressions by platform; ex-GST sales by channel) ──
const D2C_PLATFORMS = new Set(['Meta', 'Google']);
export const ADS_GROUP = p => (D2C_PLATFORMS.has(p) ? 'D2C (Meta + Google)' : p);
const SALES_GROUP = p => (p === 'Shopify' ? 'D2C (Meta + Google)' : p);
// a question naming one platform ("Meta spend", "Google CPC") is scoped to it; ROAS stays on all platforms
export const PLATFORM_WORDS = [[/\b(?:meta|facebook|fb|instagram)\b/i, 'Meta'], [/\bgoogle\b/i, 'Google'], [/\bamazon\b/i, 'Amazon'], [/\bflipkart\b/i, 'Flipkart'], [/\bblinkit\b/i, 'Blinkit'], [/\bzepto\b/i, 'Zepto'], [/\binstamart\b/i, 'Instamart'], [/\bmyntra\b/i, 'Myntra']];
export async function loadAds({ current, previous, question = '', nodeId = '' }, deps) {
  const file = await deps.fetch('ads-data', {});
  const ads = file?.ads;
  if (!ads?.daily) return { ok: false, missing: 'the Ads page data' };
  const rs = file.rollingStart, re = file.rollingEnd;
  for (const p of [current, previous]) if (p.start < rs || p.end > re) return { ok: false, missing: `ad data by day for ${p.start}..${p.end} (the Ads daily file covers ${rs}..${re})` };
  const platform = nodeId === 'ads.roas' ? null : PLATFORM_WORDS.find(([re]) => re.test(question))?.[1] || null;
  const agg = p => {
    const by = {};
    for (const r of ads.daily) if (r.date >= p.start && r.date <= p.end && (!platform || r.platform === platform)) {
      const g = (by[r.platform] ||= { platform: r.platform, spend: 0, clicks: 0, impressions: 0 });
      g.spend += r.spend || 0; g.clicks += r.clicks || 0; g.impressions += r.impressions || 0;
    }
    const sales = {};
    for (const r of ads.salesDailyByCategory || []) if (r.date >= p.start && r.date <= p.end) sales[SALES_GROUP(r.platform)] = (sales[SALES_GROUP(r.platform)] || 0) + (r.revenue || 0);
    const cat = {};
    for (const r of ads.adsDailyByCategory || []) if (r.date >= p.start && r.date <= p.end && (!platform || r.platform === platform)) { const k = `${r.subCategory || r.category}`; cat[k] = (cat[k] || 0) + (r.spend || 0); }
    return { platforms: Object.values(by), sales, cat };
  };
  return { ok: true, ctx: { family: 'ads', current, previous, platform, a1: agg(current), a0: agg(previous) } };
}

// ── Customers (D2C) ──
export async function loadCustomers({ current, previous }, deps) {
  const get = p => deps.fetch('customer', { start: p.start, end: p.end });
  const [c1, c0] = await Promise.all([get(current), get(previous)]);
  if (!c1?.kpis || !c0?.kpis) return { ok: false, missing: 'the Customers page data for one of the two periods' };
  return { ok: true, ctx: { family: 'customers', current, previous, k1: c1.kpis, k0: c0.kpis } };
}

// ── Returns (D2C Return Analysis) ──
export async function loadReturns({ current, previous }, deps) {
  const get = p => deps.fetch('return-analysis', { start: p.start, end: p.end, subChannel: '' });
  const [r1, r0] = await Promise.all([get(current), get(previous)]);
  if (!r1?.kpis || !r0?.kpis) return { ok: false, missing: 'the Return Analysis data for one of the two periods' };
  return { ok: true, ctx: { family: 'returns', current, previous, r1, r0, age1: ageDays(current.end, deps.today) } };
}

export const LOADERS = { pnl: loadPnl, logistics: loadLogistics, ads: loadAds, customers: loadCustomers, returns: loadReturns };
