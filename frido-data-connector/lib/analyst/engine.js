// Analyst mode (phase 2, 31 Dec 2026; flag NAVAI_ANALYST=1, default off). Open-ended questions that no verified lane answers
// ("is slipper demand seasonal?", "which channel grew fastest for insoles last quarter", "why did Myntra slow in Nov",
// "did higher ad spend in Dec bring more D2C sales?", "how many days was nasal strip pro out of stock") are answered in code:
// restate → plan → pull series (lib/analyst/series.js: per-tab access, row caps, access-keyed cache) → compute → headline
// first with a fair baseline, the likely driver, one action, and the method + source. No model call, no free SQL.
// Anything it cannot answer from a connected series returns { declined } and the agent answers as today.
// Access: the primary series must be open to the person (else refused naming the tab, no number); driver series the person
// cannot open are skipped and ONE line names the tab that would add more.
import { getSeries, maySeries, MORE, SERIES, accessKey } from './series.js';
import { channelLabel } from '../channels.js';
import { formatRupees, indianInt } from '../format.js';
import { calendar } from '../understand/time.js';
import { LATE_POSTING } from '../salesGrid.js';
import { analystDataOn, MORE_SUPPORTED, moreAnalysis } from './moreSeries.js';

export const analystOn = (env = process.env) => env.NAVAI_ANALYST === '1';

const DAY = 86400000;
const addDay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY) + 1;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = d => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const range = (a, b) => (a === b ? short(a) : `${short(a)} – ${short(b)}${a.slice(0, 4) !== b.slice(0, 4) ? ` ${b.slice(0, 4)}` : ''}`);
const monthName = ym => `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const pct = x => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 1000) / 10)}%`;
const rupees = v => formatRupees(v);
const units = v => indianInt(Math.round(v));
const perDay = v => (v >= 100 ? indianInt(Math.round(v)) : (Math.round(v * 10) / 10).toString());
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dow = d => new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
function theilSen(ys) { const s = []; for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) s.push((ys[j] - ys[i]) / (j - i)); return median(s); }
function pearson(x, y) {
  const n = x.length; if (n < 3) return 0;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

// ── which analyst task (null = not an analyst question) ─────────────────────────────────────
export const TASK_RES = [
  ['oos_days', /\b(?:days?\b[^?]*\bout of stock|stay(?:ed)? out of stock|out of stock (?:for )?how many days|kitne din[^?]*(?:stock|oos))/],
  ['seasonality', /\bseasonal(?:ity)?\b|\bseason ke hisaab\b|\bmausam\b/],
  ['relationship', /\b(?:did|does|do) (?:the )?(?:higher|more|extra|increased) (?:ad|ads|marketing) spend\b[^?]*\b(?:bring|drive|give|get|lead)\b|\bad spend\b[^?]*\b(?:correlat|relationship|link)\w*/],
  ['pattern', /\bweekdays? vs\.? weekends?\b|\bweekend vs\.? weekdays?\b|\bweekends? (?:sales|demand)\b/],
  ['growth_rank', /\b(?:grew|grow(?:n|ing)?|growing|risen|rose|rising|improved|declin\w*|fell|falling|dropp\w*|gir(?:a|i|e)?(?: raha| rahi)?|badh(?:a|i|e)?(?: raha| rahi)?)\s+(?:the\s+)?(?:fastest|most|sabse (?:tez|zyada))\b|\bfastest[- ](?:growing|declining|falling)\b|\bsabse tez (?:badh|gir)\w*|\b(?:worsening|improving|getting worse|got worse|got better)(?: the)? (?:fastest|most)\b|\bgot worse\b/],
  ['why_change', /^(?:why|kyun|kyon)\b|\bwhy (?:did|has|have|is|are|was)\b[^?]*\b(?:slow|drop|fall|fell|dip|down|decline|up|rise|rose|jump|grow|grew|increase|spike)\w*|\b(?:kyun|kyon) (?:gir|badh|kam|slow)\w*|\b(?:gir|badh|kam|slow)\w* (?:kyun|kyon)\b|\b(?:kyun|kyon)\??$/],
  ['trend', /\btrend(?:ed|ing|s)?\b|\bmonth[- ]by[- ]month\b|\bweek[- ]by[- ]week\b|\bhow (?:has|have|did) [^?]* (?:moved|move|trended|changed|gone)\b|\bkaisa raha\b/],
];
// "clearly analysis" (fix 31 Dec 2026): these run ahead of the stock / P&L / product-sales / fast lanes, right after the
// windows lane — out-of-stock days, seasonality, ad spend vs sales, trends ("why" keeps the why engine). Single-number questions
// ("PCP stock", "D2C ad spend last month") never match and keep their lanes.
export const STRONG_TASKS = new Set(['oos_days', 'seasonality', 'relationship', 'trend']);
export const strongAnalysis = q => STRONG_TASKS.has(analystTask(q));
export function analystTask(question) {
  const t = String(question || '').toLowerCase();
  for (const [task, re] of TASK_RES) if (re.test(t)) return task;
  return null;
}

// series family from the reading: the metric decides, not the task
export function familyOf(reading, question) {
  const m = new Set(reading?.metrics || []);
  const t = String(question || '').toLowerCase();
  if (/\bout of stock\b|\boos\b|\bstock\b|\bdoi\b|\binventory\b/.test(t) || m.has('doi') || m.has('stock')) return 'stock';
  if (['cm1', 'cm2', 'gross_margin', 'snd', 'pnl', 'cogs', 'breakeven_roas'].some(x => m.has(x)) || /\bmargin|\bprofit/.test(t)) return 'pnl';
  if (/\bad spend|\bads?\b.*\bspend|\bmarketing spend/.test(t) && !/\b(?:sales|revenue)\b/.test(t)) return 'ads';
  if (m.has('roas') || m.has('ad_spend') || m.has('cac')) return m.has('cac') ? 'customers' : 'ads';
  if (['returns_pct', 'cir_pct'].some(x => m.has(x)) || /\breturn/.test(t)) return 'returns';
  if (['rto_pct', 'ndr_pct', 'delivered_pct', 'fasr_pct', 's2d_days', 'shipments'].some(x => m.has(x)) || /\bcourier|\btat\b|\bdelivery (?:time|days|tat)|\bzones?\b/.test(t)) return 'logistics';
  if (/\btickets?\b|\bcomplaints?\b/.test(t)) return 'tickets';
  if (['repeat_rate', 'new_customers', 'ltv_cac'].some(x => m.has(x))) return 'customers';
  return 'sales';
}

const SUPPORTED = { sales: ['seasonality', 'growth_rank', 'why_change', 'trend', 'pattern', 'relationship'], ads: ['relationship', 'trend'], stock: ['oos_days', 'trend'] };

// ── helpers over sales rows {d, scope, item?, units, rev} ────────────────────────────────────
function totals(rows, a, b, keep = () => true) {
  const o = { units: 0, rev: 0, n: days(a, b) };
  for (const r of rows) if (r.d >= a && r.d <= b && keep(r)) { o.units += +r.units || 0; o.rev += +r.rev || 0; }
  return o;
}
function daily(rows, a, b, keep = () => true, f = 'units') {
  const m = new Map(); for (let d = a; d <= b; d = addDay(d, 1)) m.set(d, 0);
  for (const r of rows) if (m.has(r.d) && keep(r)) m.set(r.d, m.get(r.d) + (+r[f] || 0));
  return m;
}
function previousPeriod(p) {
  const n = days(p.start, p.end);
  // a whole calendar month → the month before
  if (p.start.endsWith('-01') && addDay(p.end, 1).endsWith('-01') && n >= 28) {
    const e = addDay(p.start, -1); return { start: `${e.slice(0, 7)}-01`, end: e };
  }
  return { start: addDay(p.start, -n), end: addDay(p.start, -1) };
}
const whatOf = (reading, scopes) => {
  const fam = (reading.products || []).length > 2 && reading.families?.[0]?.text;
  const w = fam ? `${fam.replace(/\b\w/g, ch => ch.toUpperCase())} (all ${reading.products.length})` : [...(reading.products || []), ...(reading.categories || [])].join(' + ');
  const c = scopes.length ? scopes.map(channelLabel).join(' + ') : '';
  return [w, c && `on ${c}`].filter(Boolean).join(' ') || 'all products, all channels';
};
const itemsOf = reading => [...(reading.products || []).map(label => ({ kind: 'sub', label })), ...(reading.categories || []).map(label => ({ kind: 'cat', label })), ...(reading.skus || []).map(label => ({ kind: 'sku', label }))];
const eventsIn = (a, b) => calendar().filter(e => e.start <= b && e.end >= a).map(e => e.name);

// ── the tasks ──────────────────────────────────────────────────────────────────────────────
function seasonality(rows, { start, end, what, by }) {
  const months = new Map();
  for (let d = start; d <= end; d = addDay(d, 1)) { const k = d.slice(0, 7); const x = months.get(k) || { units: 0, rev: 0, n: 0 }; x.n++; months.set(k, x); }
  for (const r of rows) { const x = months.get(String(r.d).slice(0, 7)); if (x && r.d >= start && r.d <= end) { x.units += +r.units || 0; x.rev += +r.rev || 0; } }
  const full = [...months.entries()].filter(([, x]) => x.n >= 20);
  if (full.length < 12) return { declined: `needs 12 months of sales, have ${full.length}` };
  // per calendar month (Jan…Dec): average per-day value over the years seen
  const cal = new Map();
  for (const [k, x] of full) { const mo = Number(k.slice(5, 7)); const c = cal.get(mo) || []; c.push(x[by] / x.n); cal.set(mo, c); }
  const avg = [...cal.entries()].map(([mo, v]) => [mo, v.reduce((a, b) => a + b, 0) / v.length]);
  const mean = avg.reduce((a, [, v]) => a + v, 0) / avg.length;
  if (!mean) return { declined: 'no sales in the period' };
  const idx = avg.map(([mo, v]) => [mo, v / mean]).sort((a, b) => b[1] - a[1]);
  const hi = idx.filter(([, i]) => i >= 1.25), lo = idx.filter(([, i]) => i <= 0.8);
  const top = idx[0], bottom = idx[idx.length - 1];
  const strong = top[1] >= 1.3 && bottom[1] <= 0.8, mild = !strong && top[1] >= 1.15;
  const first3 = full.slice(0, 3).reduce((a, [, x]) => a + x[by] / x.n, 0) / 3, last3 = full.slice(-3).reduce((a, [, x]) => a + x[by] / x.n, 0) / 3;
  const growth = first3 ? last3 / first3 - 1 : 0;
  const head = strong ? `Yes — ${what} is seasonal: it peaks in ${hi.map(([m]) => MON[m - 1]).join(', ') || MON[top[0] - 1]} (${top[1].toFixed(1)}× a normal month) and is weakest in ${lo.map(([m]) => MON[m - 1]).join(', ') || MON[bottom[0] - 1]} (${bottom[1].toFixed(1)}×).`
    : mild ? `Mildly — ${what} is a little higher in ${MON[top[0] - 1]} (${top[1].toFixed(1)}× a normal month), but no strong season.` : `No clear season for ${what}: every month is within ${Math.round((Math.max(top[1] - 1, 1 - bottom[1])) * 100)}% of normal.`;
  const lines = [head, '', `Month index (1.0 = average month, ${by === 'rev' ? '₹ per day' : 'units per day'}): ${idx.slice().sort((a, b) => a[0] - b[0]).map(([m, i]) => `${MON[m - 1]} ${i.toFixed(2)}`).join(' · ')}`];
  if (Math.abs(growth) >= 0.3) lines.push(`Note: sales ${growth > 0 ? 'grew' : 'fell'} ${pct(growth).replace(/^[+−]/, '')} from the first 3 months to the last 3, so part of the gap between months is growth, not season.`);
  lines.push(`Only ${full.length} months of data: a one-off push in one year can look like a season. Plan stock ${strong ? `ahead of ${MON[(hi[0] || top)[0] - 1]}` : 'on the recent run rate'}.`);
  return { text: lines.join('\n'), method: `month-of-year index of ${by === 'rev' ? '₹' : 'units'} per day over ${full.length} full months (${monthName(full[0][0])} – ${monthName(full[full.length - 1][0])})`, numbers: { index: Object.fromEntries(idx.map(([m, i]) => [MON[m - 1], Math.round(i * 100) / 100])) } };
}

function growthRank(rows, { cur, prev, by, dir, keyName }) {
  const keyOf = r => (keyName === 'item' ? r.item : r.scope);
  const acc = new Map();
  for (const r of rows) {
    const k = keyOf(r); if (!k) continue;
    const x = acc.get(k) || { cur: 0, prev: 0 };
    if (r.d >= cur.start && r.d <= cur.end) x.cur += +r[by] || 0; else if (r.d >= prev.start && r.d <= prev.end) x.prev += +r[by] || 0;
    acc.set(k, x);
  }
  const prevTotal = [...acc.values()].reduce((a, x) => a + x.prev, 0);
  const minBase = Math.max(prevTotal * 0.03, by === 'rev' ? 50000 : 30);
  const list = [...acc.entries()].filter(([, x]) => x.prev >= minBase).map(([k, x]) => ({ k, ...x, g: x.cur / x.prev - 1 }));
  if (list.length < 2) return { declined: 'fewer than 2 channels with enough sales to compare' };
  list.sort((a, b) => (dir === 'down' ? a.g - b.g : b.g - a.g));
  const f = by === 'rev' ? rupees : units;
  const name = k => (keyName === 'item' ? k : channelLabel(k));
  const w = list[0];
  const head = `${name(w.k)} ${dir === 'down' ? 'fell the most' : w.g >= 0 ? 'grew fastest' : 'held up best'}: ${pct(w.g)} (${f(w.prev)} → ${f(w.cur)}), ${range(cur.start, cur.end)} vs ${range(prev.start, prev.end)}.`;
  const total = list.reduce((a, x) => ({ cur: a.cur + x.cur, prev: a.prev + x.prev }), { cur: 0, prev: 0 });
  const lines = [head, '', ...list.slice(0, 6).map((x, i) => `${i + 1}. ${name(x.k)}: ${pct(x.g)} (${f(x.prev)} → ${f(x.cur)})`), '', `All of these together: ${pct(total.cur / total.prev - 1)}. Channels with less than 3% of the earlier period's sales are left out (small bases swing).`];
  return { text: lines.join('\n'), method: `${by === 'rev' ? '₹ incl. GST' : 'units'} per ${keyName === 'item' ? 'product' : 'channel'}, period vs the same-length period before`, numbers: { list: list.map(x => ({ k: x.k, cur: x.cur, prev: x.prev, g: x.g })) } };
}

function whyChange(rows, { cur, prev, what, scopes, keep, drivers }) {
  const a = totals(rows, cur.start, cur.end, keep), b = totals(rows, prev.start, prev.end, keep);
  if (!b.rev && !b.units) return { declined: 'no sales in the earlier period to compare with' };
  const ra = a.rev / a.n, rb = b.rev / b.n, ua = a.units / a.n, ub = b.units / b.n;
  const g = rb ? ra / rb - 1 : 0, gu = ub ? ua / ub - 1 : 0;
  const aspA = a.units ? a.rev / a.units : 0, aspB = b.units ? b.rev / b.units : 0;
  const unitEff = (ua - ub) * aspB, priceEff = (aspA - aspB) * ua;
  const flat = Math.abs(g) < 0.03;
  const verb = flat ? 'was flat' : g < 0 ? 'slowed' : 'grew';
  const lines = [`${what} ${verb}: ${rupees(ra)} a day in ${range(cur.start, cur.end)} vs ${rupees(rb)} in ${range(prev.start, prev.end)} (${pct(g)}).`, ''];
  const main = Math.abs(unitEff) >= Math.abs(priceEff) ? 'units' : 'price';
  lines.push(`Units: ${perDay(ua)} a day vs ${perDay(ub)} (${pct(gu)}); average selling price ${rupees(aspA)} vs ${rupees(aspB)} (${pct(aspB ? aspA / aspB - 1 : 0)}).`);
  lines.push(`Likely driver: ${main === 'units' ? `fewer/more units sold (${pct(gu)}), not price` : `price per unit (${pct(aspB ? aspA / aspB - 1 : 0)}), not volume`}.`);
  // the rest of the business over the same days: channel-specific or company-wide?
  if (scopes.length) {
    const oa = totals(rows, cur.start, cur.end, r => !scopes.includes(r.scope)), ob = totals(rows, prev.start, prev.end, r => !scopes.includes(r.scope));
    if (ob.rev) { const og = (oa.rev / oa.n) / (ob.rev / ob.n) - 1; lines.push(`Other channels over the same days: ${pct(og)} — so this is ${Math.sign(og) === Math.sign(g) && Math.abs(og) > Math.abs(g) / 2 ? 'mostly company-wide' : `specific to ${scopes.map(channelLabel).join(' + ')}`}.`); }
  }
  for (const d of drivers) lines.push(d);
  const evA = eventsIn(cur.start, cur.end), evB = eventsIn(prev.start, prev.end);
  if (evB.length && !evA.length) lines.push(`The earlier period had ${evB.join(', ')}; this one had none — a sale in the base makes any month after it look slower.`);
  else if (evA.length && !evB.length) lines.push(`This period had ${evA.join(', ')}; the earlier one had none.`);
  if (scopes.some(s => LATE_POSTING.has(s))) lines.push(`${scopes.filter(s => LATE_POSTING.has(s)).map(channelLabel).join(' / ')} posts orders late: the last few days may still go up.`);
  lines.push('', `Next step: ${main === 'units' ? 'check stock and listings of the top products on this channel, then ad spend' : 'check discounts and price changes against the earlier period'}.`);
  return { text: lines.join('\n'), method: `₹ and units per day, period vs ${prev.start.endsWith('-01') && cur.start.endsWith('-01') ? 'the month before' : 'the same-length period before'}; change split into volume and price`, numbers: { ra, rb, g, ua, ub, gu, aspA, aspB } };
}

function trendOf(rows, { start, end, by, keep, what }) {
  const n = days(start, end);
  const monthly = n >= 60;
  const buckets = new Map();
  for (let d = start; d <= end; d = addDay(d, 1)) { const k = monthly ? d.slice(0, 7) : addDay(d, -((dow(d) + 6) % 7)); const x = buckets.get(k) || { v: 0, n: 0, s: d, e: d }; x.n++; x.e = d; buckets.set(k, x); }
  for (const r of rows) { if (r.d < start || r.d > end || !keep(r)) continue; const k = monthly ? r.d.slice(0, 7) : addDay(r.d, -((dow(r.d) + 6) % 7)); const x = buckets.get(k); if (x) x.v += +r[by] || 0; }
  const list = [...buckets.entries()].filter(([, x]) => x.n >= (monthly ? 10 : 4)).map(([k, x]) => ({ k, per: x.v / x.n, ...x }));
  if (list.length < 3) return { declined: 'fewer than 3 periods to see a trend' };
  const ys = list.map(x => x.per), slope = theilSen(ys), mid = median(ys);
  const change = mid ? (slope * (ys.length - 1)) / mid : 0;
  const dirW = Math.abs(change) < 0.1 ? 'flat' : change > 0 ? 'rising' : 'falling';
  const f = by === 'rev' ? rupees : perDay;
  const peak = list.reduce((a, x) => (x.per > a.per ? x : a)), low = list.reduce((a, x) => (x.per < a.per ? x : a));
  const lab = x => (monthly ? monthName(x.k) : `week of ${short(x.s)}`);
  const lines = [`${what}: ${dirW}${dirW === 'flat' ? '' : ` (about ${pct(change)} across the period)`} — ${f(list[0].per)} a day in ${lab(list[0])} → ${f(list[list.length - 1].per)} in ${lab(list[list.length - 1])}.`, '',
    ...list.map(x => `${lab(x)}: ${f(x.per)} a day`), '', `Best: ${lab(peak)} · weakest: ${lab(low)}.`];
  return { text: lines.join('\n'), method: `${monthly ? 'monthly' : 'weekly'} ${by === 'rev' ? '₹' : 'units'} per day, direction from the median slope (one-off spikes don't decide it)`, numbers: { list: list.map(x => ({ k: x.k, per: x.per })), change } };
}

function pattern(rows, { start, end, by, keep, what }) {
  const m = daily(rows, start, end, keep, by);
  const wk = [], we = [];
  for (const [d, v] of m) ((dow(d) === 0 || dow(d) === 6) ? we : wk).push(v);
  const a = wk.reduce((x, y) => x + y, 0) / (wk.length || 1), b = we.reduce((x, y) => x + y, 0) / (we.length || 1);
  if (!a && !b) return { declined: 'no sales in the period' };
  const f = by === 'rev' ? rupees : perDay;
  const r = a ? b / a - 1 : 0;
  return { text: [`${what}: weekends ${Math.abs(r) < 0.05 ? 'sell about the same as weekdays' : r > 0 ? `sell ${pct(r).slice(1)} more than weekdays` : `sell ${pct(r).slice(1)} less than weekdays`} — ${f(b)} a day on Sat/Sun vs ${f(a)} on Mon–Fri (${range(start, end)}).`, '', `${we.length} weekend days, ${wk.length} weekdays.`].join('\n'), method: 'average per day, Sat–Sun vs Mon–Fri', numbers: { weekday: a, weekend: b } };
}

const NO_ACCESS = label => `You don't have access to ${label} on the dashboard, so NavAI can't answer that for you. Ask your admin for access to that tab.`;
const PLATFORMS = { d2c: /meta|facebook|instagram|google/i, amazon: /amazon/i, flipkart: /flipkart/i, myntra: /myntra/i };
function relationship(sales, ads, { start, end, scope, what }) {
  const plat = PLATFORMS[scope] || /./;
  const s = daily(sales, start, end, r => !scope || r.scope === scope, 'rev');
  const sp = new Map([...s.keys()].map(d => [d, 0]));
  for (const r of ads) if (sp.has(r.date) && plat.test(r.platform || '')) sp.set(r.date, sp.get(r.date) + (+r.spend || 0));
  const ds = [...s.keys()].filter(d => sp.get(d) > 0);
  if (ds.length < 10) return { declined: 'fewer than 10 days with ad spend in the period' };
  const x = ds.map(d => sp.get(d)), y = ds.map(d => s.get(d));
  const r = pearson(x, y);
  const sorted = ds.slice().sort((a, b) => sp.get(a) - sp.get(b));
  const half = Math.floor(sorted.length / 2);
  const lo = sorted.slice(0, half), hi = sorted.slice(-half);
  const avg = (arr, m) => arr.reduce((a, d) => a + m.get(d), 0) / arr.length;
  const dSpend = avg(hi, sp) - avg(lo, sp), dRev = avg(hi, s) - avg(lo, s);
  const word = r >= 0.5 ? 'Yes, mostly' : r >= 0.25 ? 'Somewhat' : 'Not clearly';
  const head = r >= 0.25 ? `${word} — on higher-spend days ${what} sold more` : `${word} — ${what} did not reliably sell more on higher-spend days`;
  // by week (Mon–Sun): spend vs sales, so one sale day does not decide it
  const wk = new Map();
  for (const d of s.keys()) { const k = addDay(d, -((dow(d) + 6) % 7)); const w = wk.get(k) || { sp: 0, rev: 0, n: 0 }; w.sp += sp.get(d); w.rev += s.get(d); w.n++; wk.set(k, w); }
  const weeks = [...wk.entries()].filter(([, w]) => w.n >= 5);
  const rw = weeks.length >= 3 ? pearson(weeks.map(([, w]) => w.sp), weeks.map(([, w]) => w.rev)) : null;
  const wLines = weeks.slice(-6).map(([k, w]) => `Week of ${short(k)}: spend ${rupees(w.sp)} · sales ${rupees(w.rev)}`);
  return { text: [`${head}: ${rupees(avg(hi, s))} a day on the ${half} highest-spend days vs ${rupees(avg(lo, s))} on the ${half} lowest (spend ${rupees(avg(hi, sp))} vs ${rupees(avg(lo, sp))}).`, '',
    `Each extra ₹1 of spend went with about ₹${dSpend > 0 ? (dRev / dSpend).toFixed(1) : '0'} more sales on those days; daily correlation ${r.toFixed(2)}${rw != null ? `, weekly ${rw.toFixed(2)}` : ''}.`,
    ...(wLines.length ? ['', ...wLines] : []), '', 'This shows the two moved together, not proof that ads caused it (sale days raise both).'].join('\n'),
  method: `ad spend (${scope ? channelLabel(scope) + ' platforms' : 'all platforms'}) vs ₹ sales by day and by week, ${range(start, end)}; top half vs bottom half of spend days + Pearson r`, numbers: { r, rw, dSpend, dRev, weeks: weeks.length } };
}

function oosDays(stock, { start, end, skus, what }) {
  const s = start < '2026-10-20' ? '2026-10-20' : start;
  const m = new Map(); for (let d = s; d <= end; d = addDay(d, 1)) m.set(d, null);
  for (const r of stock) if (m.has(r.d) && (!skus?.length || skus.includes(r.sku))) m.set(r.d, (m.get(r.d) || 0) + (+r.rtd || 0));
  const known = [...m.entries()].filter(([, v]) => v !== null);
  if (!known.length) return { declined: 'no stock history for these SKUs' };
  const out = known.filter(([, v]) => v <= 0).map(([d]) => d);
  const runs = []; for (const d of out) { const l = runs[runs.length - 1]; if (l && addDay(l[1], 1) === d) l[1] = d; else runs.push([d, d]); }
  const lines = [`${what} was out of stock (0 ready units in our warehouses) on ${out.length} of ${known.length} days (${range(known[0][0], known[known.length - 1][0])}).`];
  if (runs.length) lines.push('', `Stretches: ${runs.slice(0, 6).map(([a, b]) => range(a, b)).join(' · ')}${runs.length > 6 ? ` and ${runs.length - 6} more` : ''}.`);
  if (start < '2026-10-20') lines.push(`Stock history starts 20 Oct 2026; earlier days are not counted.`);
  return { text: lines.join('\n'), method: 'daily ready stock (RTD) summed over the product\'s SKUs, all our warehouses', numbers: { out: out.length, of: known.length } };
}

// ── the run ────────────────────────────────────────────────────────────────────────────────
const memo = new Map();
export function _clearAnalystMemo() { memo.clear(); }

// → { text, waText, meta } | { refused: { text, area } } | { declined: reason } | null (not an analyst question)
export async function runAnalyst(question, { user, reading, today, providers = {}, now = Date.now() } = {}) {
  const task = analystTask(question);
  if (!task || !reading) return null;
  const fam = familyOf(reading, question);
  const label = SERIES[fam]?.label || fam;
  const scopes = reading.channels || [];
  if (!maySeries(user, fam, { scopes })) return { refused: { area: SERIES[fam]?.area, text: NO_ACCESS(label) } };
  // P&L / returns / logistics / tickets series (NAVAI_ANALYST_DATA=1 only; lib/analyst/moreSeries.js)
  const more = analystDataOn() && (MORE_SUPPORTED[fam] || []).includes(task) && !(SUPPORTED[fam] || []).includes(task);
  if (!more && !(SUPPORTED[fam] || []).includes(task)) return { declined: `${task} on ${fam} series is not built yet` };
  const key = `${accessKey(user)}::${today}::${question.toLowerCase().trim()}`;
  const hit = memo.get(key); if (hit && now - hit.at < 30 * 60000) return hit.out;
  const y = addDay(today, -1);
  const items = itemsOf(reading);
  const what = whatOf(reading, scopes);
  const by = reading.metrics?.includes('units') || /\bunits?\b|\bdemand\b|kitna bika|\bbika\b/i.test(question) ? 'units' : 'rev';
  const keep = r => !scopes.length || scopes.includes(r.scope);
  const sales = async (start, end, extra = {}) => getSeries('sales', { start, end, items, scopes: extra.allScopes ? [] : scopes }, { user, providers, now });
  const used = new Set([fam]);
  let res;
  const fail = s => (s.refused ? { refused: { area: s.refused.area, text: NO_ACCESS(s.refused.label) } } : { declined: s.missing });
  if (fam === 'sales') {
    if (task === 'seasonality') {
      const start = addDay(y, -399);
      const s = await sales(start, y); if (!s.ok) return fail(s);
      res = seasonality(s.rows.filter(keep), { start, end: y, what, by: reading.metrics?.includes('gross_revenue') && !/demand/i.test(question) ? 'rev' : 'units' });
    } else if (task === 'growth_rank' || task === 'why_change') {
      const cur = reading.period ? { start: reading.period.start, end: reading.period.end > y ? y : reading.period.end } : { start: addDay(y, task === 'why_change' ? -29 : -89), end: y };
      const prev = reading.comparison && /\b(?:vs\.?|versus|compared?|than|se compare)\b/i.test(question) ? { start: reading.comparison.start, end: reading.comparison.end } : previousPeriod(cur);
      if (days(prev.start, cur.end) > 400) return { declined: 'longer than 400 days' };
      const s = await getSeries('sales', { start: prev.start, end: cur.end, items, scopes: [] }, { user, providers, now });
      if (!s.ok) return fail(s);
      if (task === 'growth_rank') {
        const dir = /\bdeclin|\bfell|\bfalling|\bdrop|\bgir|\bworse/i.test(question) ? 'down' : 'up';
        const keyName = /\b(?:which|kaunsa|konsa|kaun sa) (?:product|item|sku)/i.test(question) ? 'item' : 'scope';
        if (keyName === 'item' && !items.length) return { declined: 'product ranking across all products is not connected yet' };
        res = growthRank(keyName === 'item' ? s.rows.filter(keep) : s.rows, { cur, prev, by, dir, keyName });
      } else {
        const drivers = [];
        if (maySeries(user, 'ads')) {
          const ad = await getSeries('ads', { start: prev.start, end: cur.end }, { user, providers, now });
          if (ad.ok && ad.rows.length) {
            used.add('ads');
            const plat = PLATFORMS[scopes[0]] || /./;
            const sum = (a, b) => ad.rows.filter(r => r.date >= a && r.date <= b && plat.test(r.platform || '')).reduce((t, r) => t + (+r.spend || 0), 0);
            const sa = sum(cur.start, cur.end) / days(cur.start, cur.end), sb = sum(prev.start, prev.end) / days(prev.start, prev.end);
            if (sb) drivers.push(`Ad spend${scopes[0] && PLATFORMS[scopes[0]] ? ` (${channelLabel(scopes[0])} platforms)` : ''}: ${rupees(sa)} a day vs ${rupees(sb)} (${pct(sa / sb - 1)}).`);
          }
        } else drivers.push(`${MORE.ads}.`);
        if (!maySeries(user, 'stock')) drivers.push(`${MORE.stock}.`);
        res = whyChange(s.rows, { cur, prev, what, scopes, keep, drivers });
      }
    } else if (task === 'trend') {
      const start = reading.period?.start || addDay(y, -179), end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
      const s = await sales(start, end); if (!s.ok) return fail(s);
      res = trendOf(s.rows, { start, end, by, keep, what });
    } else if (task === 'pattern') {
      const start = reading.period?.start || addDay(y, -89), end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
      const s = await sales(start, end); if (!s.ok) return fail(s);
      res = pattern(s.rows, { start, end, by, keep, what });
    } else if (task === 'relationship') {
      if (!maySeries(user, 'ads')) return { refused: { area: 'ads', text: NO_ACCESS(SERIES.ads.label) } };
      const start = reading.period?.start || addDay(y, -29), end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
      const s = await sales(start, end); if (!s.ok) return fail(s);
      const ad = await getSeries('ads', { start, end }, { user, providers, now }); if (!ad.ok) return fail(ad);
      used.add('ads');
      res = relationship(s.rows, ad.rows, { start, end, scope: scopes[0] || 'd2c', what: scopes.length ? what : `D2C${items.length ? ` ${what}` : ''}` });
    }
  } else if (fam === 'ads' && task === 'relationship') {
    return runAnalyst(question, { user, reading: { ...reading, metrics: ['gross_revenue'] }, today, providers, now });
  } else if (fam === 'ads' && task === 'trend') {
    const start = reading.period?.start || addDay(y, -59), end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
    const ad = await getSeries('ads', { start, end }, { user, providers, now }); if (!ad.ok) return fail(ad);
    if (/\broas\b/i.test(question)) return { declined: 'ROAS by week needs revenue by ad platform (not connected yet)' };
    res = trendOf(ad.rows.map(r => ({ d: r.date, scope: null, rev: +r.spend || 0 })), { start, end, by: 'rev', keep: () => true, what: 'Ad spend' });
  } else if (fam === 'stock') {
    if (!reading.skus?.length && !items.length) return { declined: 'which product? (stock history is per product)' };
    const start = reading.period?.start || addDay(y, -89), end = reading.period?.end && reading.period.end < y ? reading.period.end : y;
    const st = await getSeries('stock', { start: start < '2026-10-20' ? '2026-10-20' : start, end, items }, { user, providers, now }); if (!st.ok) return fail(st);
    if (task === 'oos_days') res = oosDays(st.rows, { start, end, what });
    else res = trendOf(st.rows.map(r => ({ d: r.d, scope: null, units: +r.rtd || 0 })).reduce((acc, r) => { acc.push(r); return acc; }, []), { start: start < '2026-10-20' ? '2026-10-20' : start, end, by: 'units', keep: () => true, what: `Ready stock of ${what}` });
  }
  if (more && !res) {
    const m = await moreAnalysis({ fam, task, question, reading, user, today, providers, now });
    if (m.refused || m.declined) return m;
    res = m; for (const u of m.used || []) used.add(u);
  }
  if (!res) return { declined: 'not built' };
  if (res.declined) return res;
  const source = [...used].map(id => SERIES[id].label).join(' + ');
  const tail = `Analysis · ${res.method} · Source: ${source}`;
  // product-level series only (sales / stock): a tickets / logistics / returns / P&L channel answer is not per product
  const covers = ['sales', 'stock'].includes(fam) && (reading.products || []).length > 1 ? `Covers ${reading.products.length} products: ${reading.products.slice(0, 8).join(', ')}${reading.products.length > 8 ? ` and ${reading.products.length - 8} more` : ''}.` : '';
  if (covers) res.text = res.text.replace(/\n/, `\n${covers}\n`);
  const text = `${res.text}\n\n_${tail}_`;
  const waLines = res.text.split('\n').filter(Boolean);
  let wa = ''; for (const l of waLines) { if ((wa + l).length > 760) break; wa += (wa ? '\n' : '') + l; }
  const waText = `${wa}\n\n_${tail.length > 120 ? `${tail.slice(0, 117)}…` : tail}_${wa.length < res.text.replace(/\n+/g, '\n').length ? '\nReply "details" for the full breakdown.' : ''}`;
  const out = { text, waText, meta: { mode: 'analyst', task, family: fam, series: [...used], numbers: res.numbers, method: res.method, source } };
  if (!res.partial) memo.set(key, { at: now, out });   // a partial answer (P&L months still loading) is never reused
  return out;
}
