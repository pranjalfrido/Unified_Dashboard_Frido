// Analyst mode, more series (item b, 31 Dec 2026; flag NAVAI_ANALYST_DATA=1, needs NAVAI_ANALYST=1; default OFF = these
// families decline as before and the agent answers). Every read still goes through lib/analyst/series.js getSeries() (tab check
// before any read, span / row caps, access-keyed cache). Same definitions as the pages, read from the pages' own sources:
//   pnl        P&L page code per channel tab and month (getSummary = lib/pnlHeadless.js, the why engine's read) → channelValues /
//              rowsFor (product / category rows) — CM1 %, CM2 %, gross margin %, S&D %, COGS %, net revenue. Only the P&L tabs the
//              person can open are read; a named tab they lack is refused.
//   returns    D2C Return Analysis (/api/return-analysis): monthlyTable (totalReturnPct, rtoPct, cirPct, cancelPct), returnReasons,
//              categoryTable. D2C only (the page is D2C only); other channels have no return reasons in the data.
//   logistics  Logistics → Performance (/api/logistics, forward): byCourierDay {courier_group, period_dt, total, delivered, rto, d1,
//              ofd_total, avg_intransit_days}. RTO % = rto ÷ total, Delivered % = delivered ÷ total, NDR % = (ofd_total − d1) ÷
//              ofd_total (PAGE METRICS ndr_pct), S2D = avg_intransit_days (shipment-weighted).
//   tickets    Customer Support (/api/customer-support, grain week): tickets rows ch 'All' (interactions), dispositions (topic).
// Tasks: trend (all four), growth_rank (pnl by channel, returns by category, logistics by courier). Pure apart from the providers.
import { formatRupees } from '../format.js';
import { channelLabel } from '../channels.js';
import { getSeries } from './series.js';
import { checkSalesChannel } from '../pageAccess.js';

export const analystDataOn = (env = process.env) => env.NAVAI_ANALYST_DATA === '1';
export const MORE_SUPPORTED = { pnl: ['trend', 'growth_rank'], returns: ['trend', 'growth_rank'], logistics: ['trend', 'growth_rank'], tickets: ['trend'] };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 864e5;
const addDay = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10);
const monthName = k => `${MON[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
const monthEnd = k => addDay(`${nextMonth(k)}-01`, -1);
function nextMonth(k) { const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; }
function prevMonth(k) { const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; }
const pc = v => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`);
const pp = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pp`;
const rs = v => (v == null || !Number.isFinite(v) ? '—' : `${v < 0 ? '−' : ''}${formatRupees(Math.abs(v))}`);
const short = d => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const weekOf = d => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return addDay(d, -((w + 6) % 7)); };
const str = v => String(v?.value ?? v ?? '');
const num = v => Number(v?.value ?? v) || 0;

// ── providers (server builds them per request with the person's access) ──
// deps: getSummary(tab, start, end) → { summary }, pnlTabs(scopes) → [{ scope, tab, ok }], rowsFor, channelValues, fetch(endpoint, params)
export const PNL_BUDGET_MS = 20000;
const LATE = Symbol('late');
// one read per channel tab × month at a time, shared by every ask (and the background loader): key → promise
const loading = new Map();
export const _pnlLoading = () => [...loading.keys()];
function readMonth(getSummary, tab, k) {
  const key = `${tab}|${k}`;
  if (loading.has(key)) return loading.get(key);
  const pr = Promise.resolve().then(() => getSummary(tab, `${k}-01`, monthEnd(k))).finally(() => loading.delete(key));
  loading.set(key, pr);
  return pr;
}
// months that missed the budget: wait for the in-flight read, then read the rest one at a time (each fills the P&L cache);
// stops above the prefetch heap guard (NAVAI_PREFETCH_HEAP_MB, default 900) — the next ask reads what is still missing
const heapOk = () => process.memoryUsage().heapUsed / 1048576 <= (Number(process.env.NAVAI_PREFETCH_HEAP_MB) || 900);
function loadLater(late, getSummary) {
  (async () => { for (const p of late) { if (!loading.has(`${p.t.tab}|${p.k}`) && !heapOk()) break; try { await readMonth(getSummary, p.t.tab, p.k); } catch { /* read again on the next ask */ } } })();
}
export function makeMoreProviders({ getSummary, pnlTabs, rowsFor, channelValues, fetch, budgetMs = PNL_BUDGET_MS } = {}) {
  return {
    // P&L months: cached months (prefetched daily, or read in the last hour) come back at once; missing months are read newest
    // first inside a hard time budget (PNL_BUDGET_MS, 20 s). Months not ready by then keep loading in the background (one at a
    // time) and the answer says "based on N of M months loaded" instead of waiting — never a timeout.
    pnl: async ({ months = [], scopes = [], entity = null }) => {
      const tabs = pnlTabs(scopes);
      const rows = [], denied = tabs.filter(t => !t.ok).map(t => t.scope);
      const pairs = [];
      for (const t of tabs.filter(x => x.ok).slice(0, 6)) for (const k of months.slice(-13).slice().reverse()) pairs.push({ t, k });
      const deadline = Date.now() + budgetMs;
      const late = [];   // [{ t, k }] not ready inside the budget
      for (const p of pairs) {
        const left = deadline - Date.now();
        if (left <= Math.min(50, budgetMs / 4)) { late.push(p); continue; }   // timers can fire a little early: no 1 ms reads
        let timer;
        const work = readMonth(getSummary, p.t.tab, p.k);
        const s = await Promise.race([work.catch(() => null), new Promise(res => { timer = setTimeout(() => res(LATE), left); })]).finally(() => clearTimeout(timer));
        if (s === LATE) { late.push(p); continue; }
        const sum = s?.summary;
        if (!sum) continue;
        const v = entity ? channelValues({ ...sum, fvRows: rowsFor(sum, entity) }) : channelValues(sum);
        if (v) rows.push({ k: p.k, scope: p.t.scope, ...v });
      }
      if (late.length) loadLater(late, getSummary);
      return { rows, denied, source: 'P&L page', partial: { loaded: pairs.length - late.length, wanted: pairs.length } };
    },
    returns: async ({ start, end }) => {
      const r = await fetch('return-analysis', { start, end, subChannel: '' });
      if (!r?.kpis) throw new Error('Return Analysis data not available');
      return { rows: [{ monthly: r.monthlyTable || [], reasons: r.returnReasons || [], categories: r.categoryTable || [], kpis: r.kpis }], source: 'Sales → Return Analysis (D2C)' };
    },
    logistics: async ({ start, end }) => {
      const r = await fetch('logistics', { start, end, shipmentType: 'forward' });
      if (!Array.isArray(r?.byCourierDay)) throw new Error('Logistics data not available');
      return { rows: r.byCourierDay.map(x => ({ d: str(x.period_dt).slice(0, 10), courier: str(x.courier_group), total: num(x.total), delivered: num(x.delivered), rto: num(x.rto), cancelled: num(x.cancelled), d1: num(x.d1), ofd: num(x.ofd_total), s2d: x.avg_intransit_days == null ? null : num(x.avg_intransit_days) })), source: 'Logistics → Performance (forward)' };
    },
    tickets: async ({ start, end }) => {
      const r = await fetch('customer-support', { grain: 'week', start, end });
      if (!Array.isArray(r?.tickets)) throw new Error('Customer Support data not available');
      return { rows: [{ weeks: r.tickets.filter(x => x.ch === 'All').map(x => ({ k: str(x.bucket).slice(0, 10), n: num(x.interactions) })), topics: (r.dispositions || []).map(x => ({ k: str(x.bucket).slice(0, 10), topic: str(x.dispo), n: num(x.n) })) }], source: 'Customer Support' };
    },
  };
}

// ── metric choice per family ──
const PNL_METRIC = [['cm2', 'cm2Pct', 'CM2 %'], ['cm1', 'cm1Pct', 'CM1 %'], ['gross_margin', 'gmPct', 'Gross margin %'], ['snd', 'sndPct', 'S&D %'], ['cogs', 'cogsPct', 'COGS %'], ['net_revenue', 'net', 'Net revenue']];
const pnlMetric = (reading, q) => {
  const m = new Set(reading?.metrics || []);
  if (/\bgross margin\b/i.test(q)) return PNL_METRIC[2];
  return PNL_METRIC.find(([id]) => m.has(id)) || (/\bcm1\b/i.test(q) ? PNL_METRIC[1] : PNL_METRIC[0]);
};
const RET_METRIC = q => (/\bcir\b|customer.initiated/i.test(q) ? ['cirPct', 'CIR %'] : /\brto\b/i.test(q) ? ['rtoPct', 'RTO (returns) %'] : /\bcancel/i.test(q) ? ['cancelPct', 'Cancellation %'] : ['totalReturnPct', 'Return %']);
const LOG_METRIC = q => (/\bndr\b/i.test(q) ? ['ndr', 'NDR %'] : /\bdeliver(?:y|ed) ?%|\bdelivery rate\b/i.test(q) ? ['del', 'Delivered %'] : /\bs2d\b|\btat\b|delivery (?:time|days)/i.test(q) ? ['s2d', 'Delivery days (S2D)'] : ['rto', 'RTO %']);
const logVal = (a, id) => (id === 'rto' ? (a.total ? (a.rto / a.total) * 100 : null) : id === 'del' ? (a.total ? (a.delivered / a.total) * 100 : null) : id === 'ndr' ? (a.ofd ? ((a.ofd - a.d1) / a.ofd) * 100 : null) : (a.s2dn ? a.s2dw / a.s2dn : null));
const addLog = (a, r) => { a.total += r.total; a.delivered += r.delivered; a.rto += r.rto; a.cancelled += r.cancelled || 0; a.d1 += r.d1; a.ofd += r.ofd; if (r.s2d != null) { a.s2dw += r.s2d * r.delivered; a.s2dn += r.delivered; } return a; };
const zeroLog = () => ({ total: 0, delivered: 0, rto: 0, cancelled: 0, d1: 0, ofd: 0, s2dw: 0, s2dn: 0 });
// open = shipments not yet delivered / RTO / cancelled (in transit, pickup pending). A week or day with more than OPEN_MAX of its
// shipments open is "open, not final": its RTO / delivered % can still move, so headlines and rankings use closed ones only.
export const OPEN_MAX = 0.10;
const openShare = a => (a.total ? Math.max(0, a.total - a.delivered - a.rto - a.cancelled) / a.total : 0);
const fmtLog = (id, v) => (id === 's2d' ? (v == null ? '—' : `${v.toFixed(2)} days`) : pc(v));

// months named in the question ("from Oct to Nov") → [prev, cur]; else last full month vs the one before
function twoMonths(question, today) {
  const found = [...String(question).toLowerCase().matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g)].map(m => MON.findIndex(x => x.toLowerCase() === m[1]));
  const cur0 = prevMonth(today.slice(0, 7));
  const keyOf = i => { const y = Number(today.slice(0, 4)); const k = `${y}-${String(i + 1).padStart(2, '0')}`; return k > today.slice(0, 7) ? `${y - 1}-${String(i + 1).padStart(2, '0')}` : k; };
  if (found.length >= 2) return [keyOf(found[0]), keyOf(found[1])];
  if (found.length === 1) { const c = keyOf(found[0]); return [prevMonth(c), c]; }
  return [prevMonth(cur0), cur0];
}
const monthsBetween = (a, b) => { const out = []; for (let k = a; k <= b && out.length < 13; k = nextMonth(k)) out.push(k); return out; };

const NO_ACCESS = label => `You don't have access to ${label} on the dashboard, so NavAI can't answer that for you. Ask your admin for access to that tab.`;

// → { text, method, numbers, used } | { declined } | { refused }
export async function moreAnalysis({ fam, task, question, reading, user, today, providers, now }) {
  const y = addDay(today, -1);
  const fail = s => (s.refused ? { refused: { area: s.refused.area, text: NO_ACCESS(s.refused.label) } } : { declined: s.missing });
  const scopes = reading.channels || [];
  if (fam === 'pnl') {
    const [, key, label] = pnlMetric(reading, question);
    const entity = reading.intent?.entity && ['product', 'category'].includes(reading.intent.entity.level) && !reading.intent.entity.several ? reading.intent.entity : null;
    const f = key === 'net' ? rs : pc;
    if (task === 'trend') {
      const lastFull = prevMonth(today.slice(0, 7));
      const pe = reading.period?.end ? reading.period.end.slice(0, 7) : lastFull;
      const end = pe < lastFull ? pe : lastFull;   // whole months only (the current month is still open)
      const start = reading.period?.start && reading.period.start.slice(0, 7) < end ? reading.period.start.slice(0, 7) : monthsBack(end, 5);
      const months = monthsBetween(start, end);
      const sc = scopes.length ? scopes.slice(0, 1) : ['d2c'];
      const s = await getSeries('pnl', { months, scopes: sc, entity }, { user, providers, now }); if (!s.ok) return fail(s);
      if (s.denied?.length) return { refused: { area: 'pnl', text: NO_ACCESS(`P&L → ${channelLabel(sc[0])}`) } };
      const list = s.rows.filter(r => r[key] != null).sort((a, b) => a.k.localeCompare(b.k));
      const who0 = `${entity ? `${entity.name} on ` : ''}${channelLabel(sc[0])}`;
      if (s.partial && list.length < 2) return { text: `${who0} ${label}: the P&L months are still loading (${s.partial.loaded} of ${s.partial.wanted} ready${list.length ? `: ${monthName(list[0].k)} ${f(list[0][key])}` : ''}). Ask again in a minute for the trend.`, method: `monthly ${label} from the P&L page (${s.partial.loaded} of ${s.partial.wanted} months loaded)`, numbers: { list: list.map(r => ({ k: r.k, v: r[key] })), partial: s.partial }, used: ['pnl'], partial: true };
      if (list.length < 3 && !s.partial) return { declined: 'fewer than 3 months of P&L to see a trend' };
      const first = list[0], last = list[list.length - 1];
      const d = last[key] - first[key];
      const who = `${entity ? `${entity.name} on ` : ''}${channelLabel(sc[0])}`;
      const head = key === 'net' ? `${who} ${label}: ${f(first[key])} in ${monthName(first.k)} → ${f(last[key])} in ${monthName(last.k)}.` : `${who} ${label}: ${Math.abs(d) < 0.5 ? 'flat' : d > 0 ? 'up' : 'down'} ${pp(d)} — ${f(first[key])} in ${monthName(first.k)} → ${f(last[key])} in ${monthName(last.k)}.`;
      const part = s.partial ? ['', `Based on ${s.partial.loaded} of ${s.partial.wanted} months loaded — the older months are still loading; ask again in a minute for the full trend.`] : [];
      return { text: [head, '', ...list.map(r => `${monthName(r.k)}: ${f(r[key])}`), ...part].join('\n'), method: `monthly ${label} from the P&L page (same numbers as the page per month${s.partial ? `; ${s.partial.loaded} of ${s.partial.wanted} months loaded` : ''})`, numbers: { list: list.map(r => ({ k: r.k, v: r[key] })), ...(s.partial ? { partial: s.partial } : {}) }, used: ['pnl'], ...(s.partial ? { partial: true } : {}) };
    }
    // growth_rank: channels, prev month vs cur month
    const [pk, ck] = twoMonths(question, today);
    const s = await getSeries('pnl', { months: [pk, ck], scopes: [], entity }, { user, providers, now }); if (!s.ok) return fail(s);
    const by = new Map();
    for (const r of s.rows) { const x = by.get(r.scope) || {}; x[r.k] = r[key]; by.set(r.scope, x); }
    const list = [...by.entries()].filter(([, x]) => x[pk] != null && x[ck] != null).map(([sc, x]) => ({ sc, a: x[pk], b: x[ck], d: x[ck] - x[pk] }));
    if (list.length < 2) return s.partial ? { text: `${label} by channel: the P&L months are still loading (${s.partial.loaded} of ${s.partial.wanted} channel-months ready). Ask again in a minute for the ranking.`, method: `${label} per P&L channel tab (${s.partial.loaded} of ${s.partial.wanted} channel-months loaded)`, numbers: { list, partial: s.partial }, used: ['pnl'], partial: true } : { declined: 'fewer than 2 P&L channels you can open with both months' };
    const down = /\bworse|\bfell|\bdrop|\bdeclin|\bgir/i.test(question);
    list.sort((p, q) => (down ? p.d - q.d : q.d - p.d));
    const top = list[0];
    const head = `${channelLabel(top.sc)} ${down ? 'fell' : 'improved'} most: ${label} ${f(top.a)} in ${monthName(pk)} → ${f(top.b)} in ${monthName(ck)} (${key === 'net' ? rs(top.d) : pp(top.d)}).`;
    const skipped = s.denied?.length ? [`P&L tabs you can't open are not included (${s.denied.map(channelLabel).join(', ')}).`] : [];
    if (s.partial) skipped.push(`Based on ${s.partial.loaded} of ${s.partial.wanted} channel-months loaded — the rest are still loading; ask again in a minute for every channel.`);
    return { text: [head, '', ...list.map((x, i) => `${i + 1}. ${channelLabel(x.sc)}: ${f(x.a)} → ${f(x.b)} (${key === 'net' ? rs(x.d) : pp(x.d)})`), ...(skipped.length ? ['', ...skipped] : [])].join('\n'), method: `${label} per P&L channel tab, ${monthName(pk)} vs ${monthName(ck)}, ranked by the change`, numbers: { list, ...(s.partial ? { partial: s.partial } : {}) }, used: ['pnl'], ...(s.partial ? { partial: true } : {}) };
  }
  if (fam === 'returns') {
    if (scopes.length && !scopes.every(x => x === 'd2c' || x === 'myfrido' || x === 'mobility')) return { declined: 'return reasons and monthly return % by reason are D2C only (Return Analysis)' };
    // Return Analysis is D2C data: the analyst also needs D2C Sales access (stricter than the page's any-Sales rule, on purpose)
    if (user && user.access !== undefined && !user.access?.isAdmin && !checkSalesChannel(user, 'd2c').ok) return { refused: { area: 'sales', text: NO_ACCESS('Sales → D2C (Return Analysis is D2C data)') } };
    const [key, label] = RET_METRIC(question);
    if (task === 'trend') {
      const end = y, start = reading.period?.start || addDay(y, -364);
      const s = await getSeries('returns', { start, end }, { user, providers, now }); if (!s.ok) return fail(s);
      const r = s.rows[0];
      const list = (r.monthly || []).filter(x => x[key] != null).map(x => ({ k: String(x.month).slice(0, 7), v: x[key] })).sort((a, b) => a.k.localeCompare(b.k));
      if (list.length < 3) return { declined: 'fewer than 3 months of returns to see a trend' };
      // whole months only in the headline: the current month (to date, returns still maturing) and a first month the period
      // starts inside are listed but marked
      const partOf = x => (x.k === today.slice(0, 7) || x.k === y.slice(0, 7) && monthEnd(x.k) > y ? 'month to date, still maturing' : x.k === start.slice(0, 7) && start.slice(8) !== '01' ? `from ${short(start)} only` : null);
      const whole = list.filter(x => !partOf(x));
      if (whole.length < 2) return { declined: 'fewer than 2 whole months of returns to see a trend' };
      const first = whole[0], last = whole[whole.length - 1];
      const merged = new Map();
      for (const x of r.reasons || []) { const name = String(x.reason || '').trim().replace(/\.+$/, ''); if (!name) continue; const k = name.toLowerCase(); const o = merged.get(k) || { reason: name, count: 0 }; o.count += Number(x.count) || 0; merged.set(k, o); }
      const reasons = [...merged.values()].sort((a, b) => b.count - a.count).slice(0, 3);
      const tot = [...merged.values()].reduce((t, x) => t + x.count, 0);
      const lines = [`D2C ${label}: ${Math.abs(last.v - first.v) < 0.5 ? 'flat' : last.v > first.v ? 'up' : 'down'} ${pp(last.v - first.v)} — ${pc(first.v)} in ${monthName(first.k)} → ${pc(last.v)} in ${monthName(last.k)} (whole months).`, '', ...list.map(x => `${monthName(x.k)}: ${pc(x.v)}${partOf(x) ? ` (${partOf(x)})` : ''}`)];
      if (reasons.length && tot) lines.push('', `Top return reasons: ${reasons.map(x => `${x.reason} ${((x.count / tot) * 100).toFixed(0)}%`).join(' · ')}.`);
      lines.push('', 'The latest 15 days are still maturing (returns keep coming in); the headline compares whole months only.');
      return { text: lines.join('\n'), method: `monthly ${label} from Return Analysis (actual statuses, D2C); headline from whole months`, numbers: { list, whole: whole.map(x => x.k), reasons }, used: ['returns'] };
    }
    // growth_rank by category: cur vs prev period (same length)
    const cur = reading.period ? { start: reading.period.start, end: reading.period.end > y ? y : reading.period.end } : { start: addDay(y, -29), end: y };
    const n = Math.round((Date.parse(cur.end) - Date.parse(cur.start)) / DAY) + 1;
    const prev = { start: addDay(cur.start, -n), end: addDay(cur.start, -1) };
    const [a, b] = [await getSeries('returns', prev, { user, providers, now }), await getSeries('returns', cur, { user, providers, now })];
    if (!a.ok) return fail(a); if (!b.ok) return fail(b);
    const m0 = new Map((a.rows[0].categories || []).map(x => [x.category, x])), list = [];
    for (const x of b.rows[0].categories || []) { const o = m0.get(x.category); if (o && x[key] != null && o[key] != null && x.qty >= 50) list.push({ c: x.category, a: o[key], b: x[key], d: x[key] - o[key] }); }
    const merged = [...list.reduce((mp, x) => { const t = mp.get(x.c); if (!t) mp.set(x.c, x); return mp; }, new Map()).values()];
    if (merged.length < 2) return { declined: 'fewer than 2 categories with enough orders in both periods' };
    const worse = !/\bimprov|\bbetter|\bfell|\bdrop/i.test(question);
    merged.sort((p, q) => (worse ? q.d - p.d : p.d - q.d));
    return { text: [`${merged[0].c}: ${label} ${worse ? 'rose' : 'fell'} most — ${pc(merged[0].a)} → ${pc(merged[0].b)} (${pp(merged[0].d)}), ${short(prev.start)}–${short(prev.end)} vs ${short(cur.start)}–${short(cur.end)}.`, '', ...merged.slice(0, 8).map((x, i) => `${i + 1}. ${x.c}: ${pc(x.a)} → ${pc(x.b)} (${pp(x.d)})`)].join('\n'), method: `${label} per category from Return Analysis (D2C), two equal periods, categories with ≥ 50 units`, numbers: { list: merged }, used: ['returns'] };
  }
  if (fam === 'logistics') {
    const [id, label] = LOG_METRIC(question);
    const couriers = (reading.couriers || []).map(c => String(c).toLowerCase());
    const mine = r => !couriers.length || couriers.some(c => r.courier.toLowerCase().includes(c));
    if (task === 'trend') {
      const end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
      const start = reading.period?.start && reading.period.start < end ? reading.period.start : addDay(end, -55);
      const s = await getSeries('logistics', { start, end }, { user, providers, now }); if (!s.ok) return fail(s);
      const wk = new Map();
      for (const r of s.rows) if (r.d >= start && r.d <= end && mine(r)) addLog(wk.get(weekOf(r.d)) || wk.set(weekOf(r.d), zeroLog()).get(weekOf(r.d)), r);
      const list = [...wk.entries()].filter(([, a]) => a.total >= 30).map(([k, a]) => ({ k, v: logVal(a, id), n: a.total, open: openShare(a) })).filter(x => x.v != null).sort((a, b) => a.k.localeCompare(b.k));
      if (list.length < 3) return { declined: 'fewer than 3 weeks of shipments to see a trend' };
      const closed = list.filter(x => x.open <= OPEN_MAX);
      if (closed.length < 2) return { declined: 'fewer than 2 closed weeks (most shipments still in transit)' };
      const first = closed[0], last = closed[closed.length - 1];
      const who = couriers.length ? (reading.couriers || []).join(' + ') : 'All couriers';
      const dd = last.v - first.v;
      const openN = list.length - closed.length;
      const tag = x => (x.open > OPEN_MAX ? ` (open, not final: ${Math.round(x.open * 100)}% still in transit)` : '');
      return { text: [`${who} ${label}: ${Math.abs(dd) < (id === 's2d' ? 0.005 : 0.05) ? 'flat' : `${dd > 0 ? 'up' : 'down'} ${id === 's2d' ? `${dd >= 0 ? '+' : '−'}${Math.abs(dd).toFixed(2)} days` : pp(dd)}`} — ${fmtLog(id, first.v)} in the week of ${short(first.k)} → ${fmtLog(id, last.v)} in the week of ${short(last.k)} (closed weeks).`, '', ...list.map(x => `Week of ${short(x.k)}: ${fmtLog(id, x.v)} · ${x.n.toLocaleString('en-IN')} shipments${tag(x)}`), '', openN ? `${openN} recent week${openN > 1 ? 's are' : ' is'} still open (more than ${OPEN_MAX * 100}% of shipments in transit), so ${openN > 1 ? 'their' : 'its'} ${label} can still move; the headline compares closed weeks only.` : `Every week shown is closed (at most ${OPEN_MAX * 100}% of shipments still in transit).`].join('\n'), method: `weekly ${label} by shipment-created date, forward shipments (Logistics page definitions); headline from closed weeks (≤ ${OPEN_MAX * 100}% in transit)`, numbers: { list, closed: closed.map(x => x.k) }, used: ['logistics'] };
    }
    const cur = reading.period ? { start: reading.period.start, end: reading.period.end > y ? y : reading.period.end } : { start: addDay(y, -29), end: y };
    const n = Math.round((Date.parse(cur.end) - Date.parse(cur.start)) / DAY) + 1;
    const prev = { start: addDay(cur.start, -n), end: addDay(cur.start, -1) };
    const s = await getSeries('logistics', { start: prev.start, end: cur.end }, { user, providers, now }); if (!s.ok) return fail(s);
    // days still open across all couriers (more than OPEN_MAX of shipments in transit) are left out of both periods
    const dayAll = new Map();
    for (const r of s.rows) addLog(dayAll.get(r.d) || dayAll.set(r.d, zeroLog()).get(r.d), r);
    const openDays = new Set([...dayAll.entries()].filter(([, a]) => openShare(a) > OPEN_MAX).map(([d]) => d));
    const by = new Map();
    for (const r of s.rows) { if (openDays.has(r.d)) continue; const x = by.get(r.courier) || { a: zeroLog(), b: zeroLog() }; addLog(r.d < cur.start ? x.a : x.b, r); by.set(r.courier, x); }
    const openCur = [...openDays].filter(d => d >= cur.start && d <= cur.end).sort();
    const list = [...by.entries()].filter(([, x]) => x.a.total >= 100 && x.b.total >= 100).map(([c, x]) => ({ c, a: logVal(x.a, id), b: logVal(x.b, id), n: x.b.total })).filter(x => x.a != null && x.b != null).map(x => ({ ...x, d: x.b - x.a }));
    if (list.length < 2) return { declined: 'fewer than 2 couriers with 100+ shipments in both periods' };
    const worseIsUp = id !== 'del';
    const worse = !/\bimprov|\bbetter/i.test(question);
    list.sort((p, q) => ((worse === worseIsUp) ? q.d - p.d : p.d - q.d));
    const t = list[0];
    return { text: [`${t.c}: ${label} ${t.d >= 0 ? 'rose' : 'fell'} most — ${fmtLog(id, t.a)} → ${fmtLog(id, t.b)} (${id === 's2d' ? `${t.d >= 0 ? '+' : '−'}${Math.abs(t.d).toFixed(2)} days` : pp(t.d)}), ${short(prev.start)}–${short(prev.end)} vs ${short(cur.start)}–${short(cur.end)}.`, '', ...list.slice(0, 8).map((x, i) => `${i + 1}. ${x.c}: ${fmtLog(id, x.a)} → ${fmtLog(id, x.b)} · ${x.n.toLocaleString('en-IN')} shipments`), '', openCur.length ? `Left out ${openCur.length} recent day${openCur.length > 1 ? 's' : ''} still open (from ${short(openCur[0])}: more than ${OPEN_MAX * 100}% of shipments in transit), so the ranking uses closed days only.` : `Every day compared is closed (at most ${OPEN_MAX * 100}% of shipments still in transit).`].join('\n'), method: `${label} per courier, two equal periods by shipment-created date, closed days only (≤ ${OPEN_MAX * 100}% in transit), couriers with 100+ shipments in both`, numbers: { list, openDays: openCur }, used: ['logistics'] };
  }
  if (fam === 'tickets') {
    const end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
    const start = reading.period?.start && reading.period.start < end ? reading.period.start : addDay(end, -55);
    const s = await getSeries('tickets', { start, end }, { user, providers, now }); if (!s.ok) return fail(s);
    const r = s.rows[0];
    const list = (r.weeks || []).filter(x => x.k >= weekOf(start)).sort((a, b) => a.k.localeCompare(b.k));
    if (list.length < 3) return { declined: 'fewer than 3 weeks of tickets to see a trend' };
    // whole Mon–Sun weeks only in the headline: a first week the period starts inside and a last week not over yet are part weeks
    const daysIn = k => { const a = k < start ? start : k, b = addDay(k, 6) > end ? end : addDay(k, 6); return Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1; };
    const whole = list.filter(x => daysIn(x.k) === 7);
    if (whole.length < 2) return { declined: 'fewer than 2 whole weeks of tickets to see a trend' };
    const topic = new Map(); for (const x of r.topics || []) topic.set(x.topic, (topic.get(x.topic) || 0) + x.n);
    topic.delete('(blank)'); topic.delete('');   // no disposition: not a topic, not in the shares
    const tot = [...topic.values()].reduce((a, b) => a + b, 0);
    const tops = [...topic.entries()].filter(([t]) => t && t !== '(blank)').sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, v]) => [String(t).trim().replace(/\.+$/, ''), v]);
    const first = whole[0], last = whole[whole.length - 1];
    const lines = [`Support interactions: ${first.n.toLocaleString('en-IN')} in the week of ${short(first.k)} → ${last.n.toLocaleString('en-IN')} in the week of ${short(last.k)} (whole weeks).`, '', ...list.map(x => `Week of ${short(x.k)}: ${x.n.toLocaleString('en-IN')}${daysIn(x.k) < 7 ? ` (part week: ${daysIn(x.k)} days)` : ''}`)];
    if (tops.length && tot) lines.push('', `Top topics: ${tops.map(([t, v]) => `${t} ${((v / tot) * 100).toFixed(0)}%`).join(' · ')}.`);
    if ((reading.products || []).length || (reading.categories || []).length) lines.push('', 'Support tickets are not split by product on the Customer Support page, so these are all tickets.');
    if (whole.length < list.length) lines.push('', 'Part weeks are listed but not used in the headline (they hold fewer days).');
    return { text: lines.join('\n'), method: 'weekly interactions (all channels) and dispositions from the Customer Support page; headline from whole weeks', numbers: { list, whole: whole.map(x => x.k), topics: tops }, used: ['tickets'] };
  }
  return { declined: 'not built' };
}
function monthsBack(k, n) { let x = k; for (let i = 0; i < n; i++) x = prevMonth(x); return x; }
