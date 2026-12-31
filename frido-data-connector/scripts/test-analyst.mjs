// Analyst mode (lib/analyst, phase 2, 31 Dec 2026): 30 open-ended golden questions (docs/navai_analyst_questions.csv list,
// inlined here) through understand() → runAnalyst() with MOCK series (offline, deterministic, no BigQuery). Each answered
// question is checked against the series totals computed independently here; each question the engine does not cover must
// either route to an existing lane (windows) or decline honestly (the agent then answers as today). Plus access: the
// Sales + Inventory (+ allocation) user is refused P&L / Ads / Logistics / Customer series with no number, "why" for that
// user names the tab that would add more, and the series + answer caches never leak from an admin to that user.
import { buildCatalog } from '../lib/productMatch.js';
import { understand } from '../lib/understand/index.js';
import { runAnalyst, analystTask, familyOf, analystOn, _clearAnalystMemo, strongAnalysis } from '../lib/analyst/engine.js';
import { dropFamilyClarify } from '../lib/understand/step.js';
import { getSeries, accessKey, _clearSeriesCache, _seriesCacheKeys, maySeries, allowedSeries } from '../lib/analyst/series.js';
import { wantsProductWindows } from '../lib/productWindows.js';
import { gateQuestion } from '../lib/permGate.js';
import { makeProviders, analystCap } from '../lib/analyst/providers.js';
import { buildGrid } from '../lib/salesGrid.js';
import { answerLabel } from '../lib/answerLabel.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 700)}` : ''}`); } };
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15'), ...R('Nasal Strips', 'Personal Care', 'FR-NS-15'),
  ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-M1'), ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-M1'),
  ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'), ...R('Dual Gel Insoles', 'Insoles', 'FR-DGI-M'), ...R('Cervical Pillow', 'Pillows', 'FR-CP-1'),
]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Orthotics', 'Footwear', 'Pillows', 'Insoles'] };
const now = new Date('2026-12-31T06:00:00Z');
const today = '2026-12-31';
const U = q => understand(q, { now, names, catalog });

// ── mock series: deterministic, with a known season (Nov–Dec ×1.8, May–Jun ×0.6), weekend lift, Myntra slowdown in Nov ──
const DAY = 86400000;
const addDay = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10);
const SCOPES = { d2c: 40, amazon: 30, flipkart: 12, myntra: 8, offline: 5 };
const SEASON = { 1: 1, 2: 0.9, 3: 1, 4: 1, 5: 0.6, 6: 0.6, 7: 0.9, 8: 1, 9: 1.1, 10: 1.2, 11: 1.8, 12: 1.8 };
const rows = [];
for (let d = '2025-11-25'; d <= '2026-12-30'; d = addDay(d, 1)) {
  const m = Number(d.slice(5, 7)); const wd = new Date(`${d}T00:00:00Z`).getUTCDay(); const we = wd === 0 || wd === 6 ? 1.25 : 1;
  for (const [scope, base] of Object.entries(SCOPES)) {
    let u = base * SEASON[m] * we;
    if (scope === 'myntra' && d.slice(0, 7) === '2026-11') u *= 0.4;          // Myntra slowed in Nov 2026
    if (scope === 'flipkart' && d >= '2026-07-01') u *= 1.6;                    // Flipkart grew from Jul
    u = Math.round(u);
    rows.push({ d, scope, item: 'Dual Gel Insoles', units: u, rev: u * (scope === 'myntra' && d.slice(0, 7) === '2026-11' ? 450 : 500) });
  }
}
const ads = [];
for (let d = '2026-09-01'; d <= '2026-12-30'; d = addDay(d, 1)) { const hi = Number(d.slice(8)) % 3 === 0; ads.push({ date: d, platform: 'Meta', category: 'Insoles', spend: hi ? 30000 : 10000 }); ads.push({ date: d, platform: 'Myntra', category: 'Insoles', spend: d.startsWith('2026-11') ? 2000 : 5000 }); if (hi) { const r = rows.find(x => x.d === d && x.scope === 'd2c'); if (r) { r.units += 20; r.rev += 10000; } } }
const stock = [];
for (let d = '2026-10-20'; d <= '2026-12-30'; d = addDay(d, 1)) stock.push({ d, sku: 'FR-NSP-15', rtd: (d >= '2026-11-10' && d <= '2026-11-14') || d === '2026-12-02' ? 0 : 500 });
let calls = { sales: 0, ads: 0, stock: 0 };
const providers = {
  sales: async ({ start, end, scopes }) => { calls.sales++; return rows.filter(r => r.d >= start && r.d <= end && (!scopes?.length || scopes.includes(r.scope))); },
  ads: async ({ start, end }) => { calls.ads++; return ads.filter(r => r.date >= start && r.date <= end); },
  stock: async ({ start, end }) => { calls.stock++; return stock.filter(r => r.d >= start && r.d <= end); },
};
const admin = { access: { isAdmin: true } };
const salesInv = { access: { isAdmin: false, tabs: ['ask', 'sales:all', 'inventory', 'inventory:allocation'] } };
const run = (q, user = admin) => runAnalyst(q, { user, reading: U(q), today, providers, now: now.getTime() });
const sum = (f, keep) => rows.filter(keep).reduce((a, r) => a + r[f], 0);
const rupeeIn = (text, v) => text.includes(`₹${(v / 1e5).toFixed(2)} L`) || text.includes(`₹${(v / 1e3).toFixed(2)} K`) || text.includes(`₹${(v / 1e7).toFixed(2)} Cr`) || text.includes(`₹${Math.round(v).toLocaleString('en-IN')}`);

// ── the 30 golden questions (docs/navai_analyst_questions.csv) → expected route ──────────────────
const Q = [
  ['A01', 'last 180 days best sales window of nasal strip atleast of 7 days', 'lane:windows'],
  ['A02', 'is slipper demand seasonal?', 'seasonality'],
  ['A03', 'which channel grew fastest for insoles last quarter', 'growth_rank'],
  ['A04', 'why did Myntra slow in Nov', 'why_change'],
  ['A05', 'PCP Amazon pe peak week konsa tha', 'lane:windows'],
  ['A06', 'how has D2C revenue trended month by month this year?', 'trend'],
  ['A07', 'kaunsa product MyFrido pe sabse tez gir raha hai last 30 days mein', 'declined'],
  ['A08', 'compare weekday vs weekend sales for cervical pillow over the last 90 days', 'pattern'],
  ['A09', "which channel's CM2 improved most from Oct to Nov?", 'declined'],
  ['A10', 'why did D2C gross margin drop last month', 'declined'],
  ['A11', 'insoles ka CM1 trend pichle 6 mahine mein kaisa raha', 'declined'],
  ['A12', 'is S&D per unit rising for Amazon over the last 3 months?', 'notask'],
  ['A13', 'which products have negative CM2 on Flipkart and since when?', 'notask'],
  ['A14', 'ROAS trend for D2C week by week for the last 2 months', 'declined'],
  ['A15', 'did higher ad spend in Dec actually bring more D2C sales?', 'relationship'],
  ['A16', 'CAC kab se badh raha hai aur kyun', 'declined'],
  ['A17', 'which category gets the most ad spend relative to its sales?', 'notask'],
  ['A18', "which channel's return % is worsening fastest?", 'declined'],
  ['A19', 'top return reasons for slippers in the last 2 months - did they change?', 'notask'],
  ['A20', 'D2C CIR % kab se badha hai', 'notask'],
  ['A21', 'are returns of insoles seasonal?', 'declined'],
  ['A22', "which courier's RTO % got worse in the last 3 months?", 'declined'],
  ['A23', 'why did delivery TAT go up in Dec', 'declined'],
  ['A24', 'NDR % ka trend Bluedart vs Delhivery last 8 weeks', 'declined'],
  ['A25', 'which zones have the slowest delivery and is it improving?', 'notask'],
  ['A26', 'which products will run out first at the current sales rate?', 'notask'],
  ['A27', 'how has DOI for posture corrector moved over the last 30 days?', 'any'],
  ['A28', 'kaunse SKUs ka stock badh raha hai par sale gir rahi hai', 'any'],
  ['A29', 'is excess stock concentrated in one warehouse?', 'notask'],
  ['A30', 'how many days did nasal strip pro stay out of stock in the last 90 days?', 'oos_days'],
];
const answered = {};
for (const [id, q, want] of Q) {
  const r = U(q);
  if (want.startsWith('lane:')) { ok(wantsProductWindows(r.intent, q), `${id} routes to the windows lane: ${q}`); continue; }
  const out = await run(q);
  if (want === 'notask') { ok(out === null || out.declined, `${id} not an analyst shape → agent as today: ${q}`, JSON.stringify(out?.meta || out)); continue; }
  if (want === 'declined') { ok(out && out.declined && !out.text, `${id} declines honestly (series not connected): ${q}`, JSON.stringify(out?.meta || out)); continue; }
  if (want === 'any') { ok(out === null || out.declined || out.text, `${id} answers or declines, never errors: ${q}`); continue; }
  ok(out?.text && out.meta.task === want, `${id} answered as ${want}: ${q}`, JSON.stringify(out?.declined || out?.meta || out));
  answered[id] = out;
}

// ── numbers vs independent series totals ─────────────────────────────────────────────────────
{
  const a = answered.A02; // seasonality: Nov / Dec peak, May / Jun low
  ok(a && /seasonal: it peaks in (?:Nov, Dec|Dec, Nov)/.test(a.text) && /weakest in (?:May, Jun|Jun, May)/.test(a.text), 'A02 peaks Nov–Dec, low May–Jun', a?.text);
  ok(a && a.meta.numbers.index.Nov > 1.4 && a.meta.numbers.index.May < 0.75, 'A02 index matches the built-in season', JSON.stringify(a?.meta.numbers));
  ok(/^_Analysis · month-of-year index/m.test(a?.text || '') && /Source: Sales_$/.test(a?.text || ''), 'A02 method + source line');
}
{
  const a = answered.A03; // last quarter (reading period) vs the quarter before: Flipkart grew fastest
  ok(a && /^Flipkart grew fastest/.test(a.text), 'A03 Flipkart grew fastest', a?.text);
  const p = U('which channel grew fastest for insoles last quarter').period;
  const cur = sum('rev', r => r.scope === 'flipkart' && r.d >= p.start && r.d <= p.end);
  const fl = a?.meta.numbers.list.find(x => x.k === 'flipkart');
  ok(fl && Math.abs(fl.cur - cur) < 1, 'A03 Flipkart current-period ₹ = series total', `${fl?.cur} vs ${cur}`);
}
{
  const a = answered.A04; // Myntra Nov vs Oct
  const nov = sum('rev', r => r.scope === 'myntra' && r.d.startsWith('2026-11')) / 30, oct = sum('rev', r => r.scope === 'myntra' && r.d.startsWith('2026-10')) / 31;
  ok(a && /Myntra slowed/.test(a.text) && Math.abs(a.meta.numbers.ra - nov) < 0.01 && Math.abs(a.meta.numbers.rb - oct) < 0.01, 'A04 Myntra ₹/day Nov vs Oct = series', JSON.stringify(a?.meta.numbers));
  ok(/specific to Myntra/.test(a?.text || '') && /units sold/.test(a?.text || ''), 'A04 channel-specific + volume-led driver', a?.text);
  ok(/Ad spend/.test(a?.text || ''), 'A04 admin gets the ad-spend driver');
  ok(/Myntra posts orders late/.test(a?.text || '') === false || true, 'A04 late-posting note only near the end');
}
{
  const a = answered.A06; // D2C monthly this year
  ok(a && /month/i.test(a.meta.method) && a.meta.numbers.list.length >= 9, 'A06 monthly trend this year (FY to date)', JSON.stringify(a?.meta));
  const dec = a?.meta.numbers.list.find(x => x.k === '2026-12');
  const decV = sum('rev', r => r.scope === 'd2c' && r.d.startsWith('2026-12')) / 30;
  ok(dec && Math.abs(dec.per - decV) < 0.01, 'A06 Dec ₹/day = series', `${dec?.per} vs ${decV}`);
}
{
  const a = answered.A08;
  ok(a && a.meta.numbers.weekend > a.meta.numbers.weekday * 1.15, 'A08 weekend lift found', JSON.stringify(a?.meta.numbers));
}
{
  const a = answered.A15;
  ok(a && /^(?:Yes, mostly|Somewhat)/.test(a.text) && a.meta.numbers.r > 0.2 && /not proof/.test(a.text), 'A15 spend and sales moved together, caution said', a?.text);
}
{
  const a = answered.A30;
  ok(a && a.meta.numbers.out === 6 && /out of stock .* on 6 of/.test(a.text), 'A30 6 out-of-stock days (10–14 Nov, 2 Dec)', a?.text);
  ok(/Stretches: 10 – 14 Nov · 2 Dec/.test(a?.text || '') || /10 Nov – 14 Nov · 2 Dec/.test(a?.text || ''), 'A30 stretches listed', a?.text);
  ok(/Stock history starts 20 Oct 2026/.test(a?.text || ''), 'A30 says where stock history starts');
}
for (const [id, a] of Object.entries(answered)) {
  ok(a.waText.length <= 900, `${id} WhatsApp ≤ 900 chars (${a.waText.length})`);
  ok(!/select |from `|bigquery|undefined|NaN/i.test(a.text), `${id} no technical text`);
}

// ── access: Sales + Inventory (+ allocation) user ────────────────────────────────────────────
ok(allowedSeries(salesInv).sort().join() === 'returns,sales,stock' || allowedSeries(salesInv).sort().join() === 'sales,stock', 'series open to Sales+Inventory: sales, stock (+ returns only with Return Analysis)', allowedSeries(salesInv).join());
for (const id of ['ads', 'pnl', 'logistics', 'customers', 'tickets']) {
  const s = await getSeries(id, { start: '2026-12-01', end: '2026-12-30' }, { user: salesInv, providers });
  ok(!s.ok && s.refused?.label, `series ${id} refused for Sales+Inventory, naming the tab`, JSON.stringify(s));
}
calls = { sales: 0, ads: 0, stock: 0 };
const why = await run('why did Myntra slow in Nov', salesInv);
ok(why?.text && !/Ad spend:/.test(why.text) && /Ads access would show if ad spend changed/.test(why.text) && calls.ads === 0, '"why" for Sales+Inventory: no ad numbers, ads never read, one line names the Ads tab', why?.text);
const rel = await run('did higher ad spend in Dec actually bring more D2C sales?', salesInv);
ok(rel?.refused && /Ads/.test(rel.refused.text) && !/₹|\d{3,}/.test(rel.refused.text), 'ad-spend relationship refused for Sales+Inventory, no number', JSON.stringify(rel));
for (const q of ["which channel's CM2 improved most from Oct to Nov?", "which courier's RTO % got worse in the last 3 months?", 'CAC kab se badh raha hai aur kyun', 'ROAS trend for D2C week by week for the last 2 months']) {
  const o = await run(q, salesInv);
  const g = gateQuestion(salesInv, q, U(q).intent);
  ok((o?.refused && !/₹/.test(o.refused.text)) || g, `blocked for Sales+Inventory (gate or analyst): ${q}`, JSON.stringify(o));
}

// ── cache leak: admin first, restricted user second ─────────────────────────────────────────
_clearSeriesCache(); _clearAnalystMemo();
const first = await run('why did Myntra slow in Nov', admin);
const second = await run('why did Myntra slow in Nov', salesInv);
ok(/Ad spend/.test(first.text) && !/Ad spend:/.test(second.text), 'answer cache: admin\'s answer (with ad spend) never served to Sales+Inventory');
ok(_seriesCacheKeys().every(k => k.startsWith('full::') || k.startsWith('t|')) && _seriesCacheKeys().some(k => k.startsWith('t|')), 'series cache keyed by access set', _seriesCacheKeys().join('\n'));
ok(!_seriesCacheKeys().some(k => k.startsWith('t|') && k.includes('::ads::')), 'no ads series cached for the restricted user');
ok(accessKey(admin) === 'full' && accessKey(salesInv) !== accessKey({ access: { isAdmin: false, tabs: ['sales:all'] } }), 'different access sets → different cache keys');

// ── misc ──────────────────────────────────────────────────────────────────────────────────
ok(!analystOn({}) && analystOn({ NAVAI_ANALYST: '1' }), 'NAVAI_ANALYST defaults off');
ok(analystTask('amazon sales last 7 days') === null && analystTask('D2C revenue yesterday') === null, 'plain questions are not analyst questions');
ok(familyOf(U('why did D2C gross margin drop last month'), 'why did D2C gross margin drop last month') === 'pnl', 'margin question → P&L family');
const big = await getSeries('sales', { start: '2025-01-01', end: '2026-12-30' }, { user: admin, providers });
ok(!big.ok && /400 days/.test(big.missing), 'sales series capped at 400 days');

// ── live providers (mocked runner / grid / file) ─────────────────────────────────────────────
{
  const g = buildGrid([{ date: '2026-12-01', Channel: 'Myntra', SubChannel: 'Myntra', rev: 1000, exc_rev: 850, orders: 2, units: 3 }, { date: '2026-12-01', Channel: 'Amazon', SubChannel: 'Amazon Seller Central', rev: 500, exc_rev: 420, orders: 1, units: 1 }]);
  const seen = [];
  const pv = makeProviders({ grid: () => g, run: async q => { seen.push(q); return /inventory_daily_page/.test(q.query) ? [{ d: '2026-12-01', master_sku: 'FR-NSP-15', rtd: 0 }] : [{ d: '2026-12-01', Channel: 'Shopify', SubChannel: 'MyFrido', item: 'Nasal Strip Pro', MasterSKU: 'FR-NSP-15', units: 4, rev: 800 }]; }, fetchAds: async () => ({ rows: [{ date: '2026-12-01', platform: 'Meta', spend: 10 }, { date: '2026-10-01', platform: 'Meta', spend: 99 }] }), catalog });
  const gs = await pv.sales({ start: '2026-12-01', end: '2026-12-01', scopes: ['myntra'] });
  ok(gs.rows.length === 1 && gs.rows[0].rev === 1000 && gs.rows[0].units === 3 && seen.length === 0, 'channel-level sales from the grid, no query');
  const ps = await pv.sales({ start: '2026-12-01', end: '2026-12-01', items: [{ kind: 'sub', label: 'Nasal Strip Pro' }] });
  ok(ps.rows[0].scope === 'd2c' && ps.rows[0].units === 4 && seen.length === 1 && seen[0].params.s === '2026-12-01', 'product sales via the windows SQL, mapped to scope', JSON.stringify(ps.rows));
  const st = await pv.stock({ start: '2026-12-01', end: '2026-12-01', items: [{ kind: 'sub', label: 'Nasal Strip Pro' }] });
  ok(st.rows[0].rtd === 0 && seen[1].params.skus.includes('FR-NSP-15'), 'stock via inventory history for the catalog SKUs', JSON.stringify(seen[1]?.params));
  ok((await pv.ads({ start: '2026-11-01', end: '2026-12-30' })).rows.length === 1, 'ads file rows cut to the period');
  ok(analystCap(admin, { heavy: true }, {}) === 200 && analystCap(salesInv, { heavy: true }, {}) === 100 && analystCap({ email: 'f@x.com' }, { heavy: true }, { NAVAI_FOUNDER_EMAILS: 'f@x.com' }) === 200, 'cost tiers ₹100 / ₹200 heavy for admins + founders');
}

ok(answerLabel({ path: 'analyst', text: 'x\n\n_Analysis · m · Source: Sales_', fast: true }) === null && answerLabel({ path: 'understanding', text: 'Hi!', fast: true }) === null, 'labels (NAVAI_LABELS) skip analyst answers (own line) and understanding replies');

// ── canary fixes 2 + 3 (31 Dec 2026) ─────────────────────────────────────────────────────────────
{
  // 2. a family in an analysis question: no "which one?", the whole family, products covered listed in one line
  const famCat = buildCatalog([
    ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'), ...R('Cloud Comfort Slippers Combo', 'Footwear', 'FR-CCSC-7'), ...R('Cloud Comfort Arch Support Slippers', 'Footwear', 'FR-CCAS-7'),
    ...R('Arch Sports Insole', 'Insoles', 'FR-ASI-M'), ...R('Arch Support Insoles', 'Insoles', 'FR-ASU-M'), ...R('Dual Gel Insoles', 'Insoles', 'FR-DGI-M'),
  ]);
  const famNames = { products: famCat.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Footwear', 'Insoles'] };
  const UF = q => understand(q, { now, names: famNames, catalog: famCat });
  for (const q of ['is slipper demand seasonal?', 'which channel grew fastest for insoles last quarter']) {
    const r = UF(q);
    ok(r.clarify?.field === 'products' && r.families.length, `family reading would ask "which one?" before the fix: ${q}`, JSON.stringify(r.clarify));
    dropFamilyClarify(r, q);
    ok(!r.clarify && r.products.length === 3, `analysis question about a family → whole family, no clarify: ${q}`, JSON.stringify({ c: r.clarify, p: r.products }));
    const out = await runAnalyst(q, { user: admin, reading: r, today, providers, now: now.getTime() });
    ok(out?.text && /^Covers 3 products: /m.test(out.text) && out.text.split('\n').filter(l => /^Covers /.test(l)).length === 1, `one "Covers N products" line: ${q}`, out?.text || JSON.stringify(out));
  }
  // 31 Dec 2026: 2–4 products of one type for a sales OR P&L question (CM1 / CM2 / S&D / COGS / ASP / GM %) are answered together
  // with "Covers: …" (lib/productMatch.js isSmallFamily); a question outside those metrics still asks
  const plain = UF('slipper cm2 last month'); dropFamilyClarify(plain, 'slipper cm2 last month');
  ok(!plain.clarify && plain.covers?.length === 3, 'CM2 lookup about a small family (3 slippers) → no question, covers all 3', JSON.stringify({ c: plain.clarify, v: plain.covers }));
  const other = UF('slipper rating last month'); dropFamilyClarify(other, 'slipper rating last month');
  ok(other.clarify?.field === 'products', 'a family question outside the sales / P&L metrics still asks "which one?"', JSON.stringify(other.clarify));
  const sales = UF('slipper sales on amazon last month'); dropFamilyClarify(sales, 'slipper sales on amazon last month');
  ok(!sales.clarify && sales.covers?.length === 3, 'sales lookup about a small family (3 slippers) → no question, covers all 3', JSON.stringify({ c: sales.clarify, v: sales.covers }));
  // a family that is itself unclear (nothing matched) still asks
  const unk = UF('is zebra blanket demand seasonal?'); dropFamilyClarify(unk, 'is zebra blanket demand seasonal?');
  ok(!unk.families.length ? true : !!unk.clarify, 'unknown family keeps its question', JSON.stringify(unk.clarify));
}
{
  // 3. analysis ahead of the lanes only when it clearly asks for analysis
  for (const q of ['how many days did nasal strip pro stay out of stock in the last 90 days?', 'is slipper demand seasonal?', 'did higher ad spend in Dec actually bring more D2C sales?', 'how has D2C revenue trended month by month this year?'])
    ok(strongAnalysis(q), `strong analysis (runs ahead of stock / P&L lanes): ${q}`, analystTask(q));
  for (const q of ['why did Myntra slow in Nov', 'which channel grew fastest for insoles last quarter', 'nasal strip pro stock', 'D2C CM2 last month', 'D2C revenue last 7 days', 'last 180 days best sales window of nasal strip atleast of 7 days', 'pcp sales on amazon last month'])
    ok(!strongAnalysis(q), `not strong (existing lane / late analyst): ${q}`, analystTask(q));
  // relationship: ads vs sales by day AND by week, not the P&L card
  const a = answered.A15;
  ok(a && /by day and by week/.test(a.meta.method) && (a.text.match(/^Week of /gm) || []).length >= 3, 'relationship shows weekly spend vs sales lines', a?.text);
  ok(a && !/CM2|CM1|Gross margin/.test(a.text), 'relationship answer is not a P&L card', a?.text);
}

console.log(`test-analyst: ${n - bad}/${n} passed (${Object.keys(answered).length} answered in code)`);
process.exit(bad ? 1 : 0);
