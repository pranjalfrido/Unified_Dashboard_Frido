// Product sales windows (lib/productWindows.js + lib/windowSpec.js, 31 Dec 2026) — golden test with the exact question
// "last 180 days best sales window of nasal strip atleast of 7 days" plus 10 paraphrases (English + Hinglish: "sabse accha
// hafta", "peak week", "worst 10 days", ...), drivers, permissions, partly posted days, trend direction and the server wiring.
// Offline: the real BigQuery rows of Nasal Strips 4 Jul – 30 Dec 2026, the daily grid rows, warehouse stock rows and the Ads
// file's rows for the same days (scripts/fixtures/product-windows-nasal-180d.json, built read-only on 31 Dec 2026 by
// scripts/build-window-fixture.mjs with the lane's own SQL) and synthetic series; no live query.
import fs from 'node:fs';
import { buildCatalog, matchProducts } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { resolveDateRange } from '../lib/dateRange.js';
import { windowSpec } from '../lib/windowSpec.js';
import { wantsProductWindows, lookbackFor, windowsSql, stockSql, seriesOf, analyseWindows, driversFor, flaggedDays, buildWindows, productWindowsAnswer, _clearProductWindowsMemo, STOCK_START } from '../lib/productWindows.js';
import { wantsProductSales, productSetFor } from '../lib/productSales.js';
import { buildGrid } from '../lib/salesGrid.js';
import { checkSalesChannel } from '../lib/pageAccess.js';
import { stripTechnical } from '../lib/techText.js';
import { toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 600)}` : ''}`); } };

const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15', 'FR-NSP-30'), ...R('Nasal Strips', 'Personal Care', 'FR-NS-15', 'FR-NS-30'),
  ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-M1'), ...R('Dual Gel Insoles', 'Insoles', 'FR-DGI-M'),
]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Orthotics', 'Insoles'] };
const TODAY = '2026-12-31';
const now = new Date('2026-12-31T00:23:00+05:30');
const P = q => parseIntent(q, { now, names });
const F = JSON.parse(fs.readFileSync(new URL('./fixtures/product-windows-nasal-180d.json', import.meta.url), 'utf8'));
const GRID = buildGrid(F.grid, { start: '2026-06-27', end: F.end });
const ADMIN = { access: { isAdmin: true, tabs: [] } };
const userWith = tabs => ({ access: { isAdmin: false, tabs } });
const mayAdsOf = u => u.access.isAdmin || u.access.tabs.some(t => t.startsWith('ads:') || t.startsWith('pnl:'));
const mayStockOf = u => u.access.isAdmin || u.access.tabs.includes('inventory');

async function ask(q, { user = ADMIN, rows = F.rows, grid = GRID, ads = F.ads, stock = F.stock } = {}) {
  _clearProductWindowsMemo();
  const intent = P(q);
  const calls = [];
  const r = await productWindowsAnswer(intent, q, {
    match: async () => productSetFor(t => matchProducts(catalog, t), q, [], false),
    access: s => checkSalesChannel(user, s),
    run: async sql => { calls.push(sql); if (/inventory_daily_page/.test(sql.query)) return stock; return rows.filter(x => (!sql.params.channels || sql.params.channels.includes(x.Channel)) && x.d >= sql.params.s && x.d <= sql.params.e); },
    grid: () => grid, today: TODAY, mayAds: mayAdsOf(user), mayStock: mayStockOf(user), ads: async () => ads,
  });
  return { r, calls, intent };
}

// ── 1. the exact question (golden, real rows) ────────────────────────────────────────────────────────────────────────────
const GOLDEN = 'last 180 days best sales window of nasal strip atleast of 7 days';
{
  const sp = windowSpec(GOLDEN);
  ok(sp && sp.mode === 'window' && sp.n === 7 && sp.atLeast && sp.dir === 'best' && sp.by === 'units', '1a "at least of 7 days" = best 7-day window (+ context), ranked by units', JSON.stringify(sp));
  const { r, calls, intent } = await ask(GOLDEN);
  ok(intent.period?.start === '2026-07-04' && intent.period?.end === '2026-12-30', '1b lookback = last 180 complete days (4 Jul – 30 Dec)', JSON.stringify(intent.period));
  ok(wantsProductSales(intent, GOLDEN) === null, '1c the plain product sales lane steps aside');
  const t = r?.text || '';
  ok(/^\*\*Best 7-day window: 26 Nov – 2 Dec · 450 units \/ day · ₹33\.42 K \/ day \(4\.6× the period's average\)\*\* · Nasal Strips · all channels · last 180 days \(4 Jul – 30 Dec 2026\)/.test(t), '1d headline: dates, units/day, ₹/day, × avg', t.split('\n')[0]);
  ok(t.includes('Period average: 98.2 units / day · ₹22.56 K / day (17,670 units, ₹40.60 L gross over 180 days).'), '1e period average from the real rows');
  ok(t.includes('| 1 | 26 Nov – 2 Dec | 3,153 | ₹2.34 L | 450 | ₹33.42 K | 4.6× |') && t.includes('| 2 | 24–30 Dec ⚠️ | 2,036 | ₹3.79 L | 291 | ₹54.13 K | 3.0× |') && t.includes('| 3 | 9–15 Sep | 1,509 | ₹2.06 L | 216 | ₹29.39 K | 2.2× |'), '1f top 3 non-overlapping windows (the partly posted one marked)');
  ok(t.includes('| Weakest | 25 Sep – 1 Oct | 131 | ₹76.18 K | 18.7 | ₹10.88 K | 0.2× |'), '1g the weakest window');
  ok(t.includes('Longer stretches: best 14 days 18 Nov – 1 Dec: 280 units / day · ₹27.66 K / day (2.9×); best 30 days 30 Nov – 29 Dec: 196 units / day · ₹34.19 K / day (2.0×).'), '1h best 2N (14) and 30-day windows for context');
  ok(t.includes('By ₹ the best 7-day window is 24–30 Dec ⚠️: ₹54.13 K / day (2.4× avg), 291 units / day.'), '1i the ₹ ranking named when it differs');
  ok(/Likely driver \(best\): Offline peak: Offline's total sales \(all products\) were 1\.5× or more a normal day on 5 of these 7 days \(large stockist \/ bulk orders\)/.test(t), '1j driver: channel-wide peak from the daily grid (Offline = bulk wording)');
  ok(t.includes('Likely driver (weakest): No Offline units in these days (Offline gave 61% of the units over the whole period).'), '1k driver of the weakest window: channel mix');
  ok(/⚠️ Amazon: 30 Dec is not fully posted yet/.test(t) && /⚠️ Flipkart: 28 Dec, 29 Dec, 30 Dec/.test(t), '1l partly posted days flagged with the grid rule + Flipkart late posting');
  ok(/Source: Sales \(all channels\) · same rows as the Sales page · data to 30 Dec 2026/.test(t), '1m source line');
  ok(calls.length === 1 && calls[0].params.s === '2026-07-04' && calls[0].params.e === '2026-12-30' && calls[0].params.subs[0] === 'Nasal Strips', '1n one sales query over the lookback (the weakest window is before stock history: no stock read)', JSON.stringify(calls.map(c => c.params.s)));
  ok(stripTechnical(t) === t, '1o no technical text');
  const wa = toWhatsApp(r.waText).text;
  ok(wa.length <= 900 && /^\*Nasal Strips · all channels · best 7-day windows · 4 Jul – 30 Dec\*/.test(r.waText) && r.waText.includes('1. 26 Nov – 2 Dec: *450 units/day · ₹33.42 K/day* (4.6×)') && r.waText.includes('Weakest: 25 Sep – 1 Oct: 18.7 units/day · ₹10.88 K/day (0.2×)'), '1p WhatsApp short form ≤ 900', `${wa.length}\n${r.waText}`);
  ok(r.waText.split('\n').filter(l => l.startsWith('⚠️')).length <= 2, '1q WhatsApp keeps at most 2 posting warning lines');
}

// ── 2. the 10 paraphrases (question bank rows 450–459; the exact question is row 449) ──────────────────────────────────────────────────────────────────
// [question, mode, n, dir, by, channels, lookback start, lookback end, headline regex]
const PARA = [
  ['nasal strip ka sabse accha hafta pichhle 3 mahine', 'week', 7, 'best', 'units', [], '2026-09-01', '2026-11-30', /^\*\*Best week \(Mon–Sun\): 7–13 Sep · 214 units \/ day/],
  ['peak week for nasal strips on amazon', 'week', 7, 'best', 'units', ['amazon'], '2026-10-02', '2026-12-30', /^\*\*Best week \(Mon–Sun\): 12–18 Oct · 42\.6 units \/ day · ₹22\.83 K \/ day \(1\.4×/],
  ['worst 10 days of nasal strips in last 90 days', 'window', 10, 'worst', 'units', [], '2026-10-02', '2026-12-30', /^\*\*Weakest 10-day window: 31 Oct – 9 Nov · 29 units \/ day · ₹11\.67 K \/ day \(0\.3×/],
  ['nasal strip pichhle 3 mahine mein sabse kharab 10 din', 'window', 10, 'worst', 'units', [], '2026-09-01', '2026-11-30', /^\*\*Weakest 10-day window: /],
  ['peak day of nasal strip last 60 days', 'day', 1, 'best', 'units', [], '2026-11-01', '2026-12-30', /^\*\*Peak day: 30 Nov · 2,791 units · ₹75\.44 K \(21\.9× the period's average day\)/],
  ['nasal strips ka best month last 150 days by revenue', 'month', 30, 'best', 'rev', [], '2026-08-03', '2026-12-30', /^\*\*Best month: Dec 2026 \(1–30 Dec\) · 108 units \/ day · ₹34\.38 K \/ day/],
  ['nasal strip sales trend last 12 weeks', 'trend', 7, 'best', 'units', [], '2026-10-08', '2026-12-30', /^\*\*↕️ Mixed: Nasal Strips · all channels · weekly DRR, last 84 days/],
  ['best 14 day window for nasal strips on amazon last 120 days', 'window', 14, 'best', 'units', ['amazon'], '2026-09-02', '2026-12-30', /^\*\*Best 14-day window: .* · Nasal Strips · Amazon · last 120 days/],
  ['nasal strip ki sabse zyada bikri wala din pichhle 30 din', 'day', 1, 'best', 'units', [], '2026-12-01', '2026-12-30', /^\*\*Peak day: 29 Dec ⚠️|^\*\*Peak day: /],
  ['kam se kam 10 din ka best window nasal strip last 180 days', 'window', 10, 'best', 'units', [], '2026-07-04', '2026-12-30', /^\*\*Best 10-day window: .*Longer|^\*\*Best 10-day window: /],
];
ok(PARA.length === 10, '2a ten paraphrases');
for (const [q, mode, nn, dir, by, chs, s, e, head] of PARA) {
  const intent = P(q);
  const w = wantsProductWindows(intent, q);
  ok(w && w.mode === mode && w.n === nn && (mode === 'trend' || w.dir === dir) && w.by === by && JSON.stringify(w.channels) === JSON.stringify(chs), `2b spec: "${q}"`, JSON.stringify(w));
  ok(!wantsProductSales(intent, q), `2c not the plain product sales lane: "${q}"`);
  const lb = lookbackFor(intent, TODAY);
  ok(lb.start === s && lb.end === e, `2d lookback ${s}..${e}: "${q}"`, JSON.stringify(lb));
  const { r } = await ask(q);
  ok(head.test(r?.text || ''), `2e headline: "${q}"`, (r?.text || 'NULL').split('\n')[0]);
  ok(r?.text && stripTechnical(r.text) === r.text && toWhatsApp(r.waText).text.length <= 900, `2f clean, WhatsApp ≤ 900: "${q}"`, r?.waText?.length);
}
{
  const { r } = await ask('kam se kam 10 din ka best window nasal strip last 180 days');
  ok(/Longer stretches: best 20 days .*; best 30 days /.test(r.text), '2g "kam se kam 10 din" adds the best 20 and 30 days');
  const { r: rt } = await ask('nasal strip sales trend last 12 weeks');
  ok(rt.text.includes('Median week, first 4 weeks vs last 4: 88.8 → 73.1 units / day (▼ 17.7%)') && rt.text.includes('₹ / day: rising (₹23.20 K → ₹31.23 K, ▲ 34.6%).') && rt.text.includes('30 Nov – 6 Dec was a one-off week'), '2h trend: medians, ₹ direction, the one-off bulk week named', rt.text.slice(0, 600));
  ok(/\| 28–30 Dec \(partial, 3 days\) \|/.test(rt.text), '2i trend: the partial last week shown, not used for the direction');
  const { r: ra } = await ask('peak week for nasal strips on amazon');
  ok(ra.text.includes('Likely driver (best): Amazon-wide sale days: Amazon\'s total sales (all products) were 1.5× or more a normal day on 6 of these 7 days') && ra.text.includes('Likely driver (weakest): Ad spend down: ₹1.58 K / day on Amazon ads for it in these days vs ₹2.82 K / day on average (0.6×).') && /ad spend: Ads page/.test(ra.text), '2j drivers: Amazon-wide sale days + Amazon ad spend cut (source named)', ra.text);
  ok(ra.text.includes('No period named, so this looks at the last 90 complete days.'), '2k no period → last 90 complete days, said');
}

// ── 3. window wording (spec) ────────────────────────────────────────────────────────────────────────────────────────────
for (const [q, want] of [
  ['best 7 days of nasal strip last 90 days', 'window:7:best'], ['nasal strip ka sabse kharab hafta', 'week:7:worst'], ['lowest day of PCP sales on d2c last month', 'day:1:worst'],
  ['highest selling month for nasal strip this year', 'month:30:best'], ['nasal strip best sales window', 'window:7:best'], ['nasal strip week on week sales', 'trend:7:best'],
  ['minimum 14 days best stretch nasal strip', 'window:14:best'], ['best 1 day of nasal strip', 'day:1:best'], ['weekly drr of nasal strip pro last 8 weeks', 'trend:7:best'],
]) { const s = windowSpec(q); ok(s && `${s.mode}:${s.n}:${s.dir}` === want, `3a "${q}" → ${want}`, JSON.stringify(s)); }
for (const q of ['top 10 products on amazon last 15 days', 'best selling nasal strip sku', 'nasal strip sales last 7 days', 'which product sold most last week', 'at least 100 units of nasal strip', 'nasal strip DRR last 15 days amazon', 'top selling products this month']) {
  ok(windowSpec(q) === null, `3b not a window question: "${q}"`);
}
for (const q of ['nasal strip stock trend last 12 weeks', 'nasal strip ad spend trend last 12 weeks', 'best week for d2c sales last 90 days', 'nasal strip return % trend last 3 months']) {
  ok(!wantsProductWindows(P(q), q), `3c not this lane: "${q}"`);
}
ok(windowSpec('show revenue trend of nasal strip')?.by === 'rev' && windowSpec('nasal strip sales trend').by === 'units', '3d "revenue" ranks by ₹; "sales" by units');

// ── 4. dates ────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const d12 = resolveDateRange('trend last 12 weeks', now), d8 = resolveDateRange('pichhle 8 hafte ka trend', now);
  ok(d12?.start === '2026-10-08' && d12.end === '2026-12-30' && d8?.start === '2026-11-05', '4a "last 12 weeks" / "pichhle 8 hafte" = the last N×7 complete days');
  ok(resolveDateRange('worst 10 days of nasal strips', now) === null && resolveDateRange('nasal strip ka sabse accha hafta', now) === null, '4b a window size is not a period');
  const ytd = lookbackFor(P('best month for nasal strip this year'), TODAY);
  ok(ytd.start === '2026-04-01' && ytd.end === '2026-12-30' && /today is still posting/.test(ytd.notes.join(' ')), '4c a period reaching today is cut to yesterday');
  const long = lookbackFor({ period: { start: '2024-01-01', end: '2026-12-30', kind: 'range' } }, TODAY);
  ok(long.start === '2025-12-30' && /latest 366 days/.test(long.notes[0]), '4d at most 366 days');
  ok(lookbackFor({ period: { start: '2026-12-31', end: '2026-12-31', kind: 'today' } }, TODAY).error, '4e today only → no complete day');
}

// ── 5. analysis on synthetic series ──────────────────────────────────────────────────────────────────────────────────────
const synth = (start, units, rev = u => u * 100, scope = { Channel: 'Shopify', SubChannel: 'MyFrido' }) => units.map((u, i) => ({ d: new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10), ...scope, item: 'sub:X', MasterSKU: 'FR-X-1', units: u, rev: rev(u) }));
{
  const units = Array.from({ length: 60 }, (_, i) => (i >= 10 && i < 17 ? 100 : i >= 30 && i < 37 ? 80 : i >= 45 && i < 52 ? 60 : 10));
  const s = seriesOf(synth('2026-10-01', units), { start: '2026-10-01', end: '2026-11-29' });
  const an = analyseWindows(s, { mode: 'window', n: 7, dir: 'best', by: 'units' });
  ok(an.windows.map(w => `${w.start}:${w.du}`).join(' ') === '2026-10-11:100 2026-10-31:80 2026-11-15:60', '5a top 3 never overlap', JSON.stringify(an.windows.map(w => [w.start, w.du])));
  ok(an.other && an.other.du === 10 && !an.windows.some(w => w.s <= an.other.e && an.other.s <= w.e), '5b weakest window (outside the top 3)');
  ok(Math.abs(an.windows[0].x - 100 / an.avg.du) < 1e-9, '5c × avg = window per day ÷ period per day');
  // a window with ≥ 10% not-posted days is never the weakest
  const flags = new Map([['2026-11-29', [{ scope: 'd2c' }]]]);
  const units2 = [...units.slice(0, 59), 0];
  const an2 = analyseWindows(seriesOf(synth('2026-10-01', units2), { start: '2026-10-01', end: '2026-11-29' }), { mode: 'window', n: 7, dir: 'best', by: 'units' }, { flags });
  ok(an2.other && an2.other.end < '2026-11-29', '5d the not-posted last day cannot make the weakest window', JSON.stringify(an2.other));
  // first sale after the lookback began → counted from then
  const late = analyseWindows(seriesOf(synth('2026-10-01', [...Array(20).fill(0), ...Array(40).fill(5)]), { start: '2026-10-01', end: '2026-11-29' }), { mode: 'window', n: 7, dir: 'worst', by: 'units' });
  ok(late.firstSale === '2026-10-21' && late.avg.len === 40 && late.windows[0].du === 5, '5e counted from the first sale day (no fake zero windows)');
  ok(analyseWindows(seriesOf(synth('2026-12-20', Array(5).fill(3)), { start: '2026-12-20', end: '2026-12-24' }), { mode: 'window', n: 7, dir: 'best', by: 'units' }).tooShort, '5f a period shorter than the window → said');
  ok(analyseWindows(seriesOf([], { start: '2026-12-01', end: '2026-12-10' }), { mode: 'day', n: 1, dir: 'best', by: 'units' }).empty, '5g no sales → empty');
  // months: ≥ 20 days inside; weeks: full Mon–Sun only
  const m = analyseWindows(seriesOf(synth('2026-09-15', Array(77).fill(4)), { start: '2026-09-15', end: '2026-11-30' }), { mode: 'month', n: 30, dir: 'best', by: 'units' });
  ok(m.windows.map(w => w.start.slice(0, 7)).sort().join(',') === '2026-10,2026-11' || m.windows.length === 2 && !m.windows.some(w => w.start.startsWith('2026-09')), '5h a month with < 20 days inside is left out', JSON.stringify(m.windows.map(w => w.start)));
  const wk = analyseWindows(seriesOf(synth('2026-12-02', Array(20).fill(4)), { start: '2026-12-02', end: '2026-12-21' }), { mode: 'week', n: 7, dir: 'best', by: 'units' });
  ok([...wk.windows, wk.other].filter(Boolean).every(w => w.len === 7 && new Date(`${w.start}T00:00:00Z`).getUTCDay() === 1), '5i weeks are full Mon–Sun');
  // ranked by ₹ when asked by revenue
  const byRev = analyseWindows(seriesOf(synth('2026-10-01', units, u => (u === 60 ? 60 * 1000 : u * 100)), { start: '2026-10-01', end: '2026-11-29' }), { mode: 'window', n: 7, dir: 'best', by: 'rev' });
  ok(byRev.windows[0].start === '2026-11-15' && byRev.altTop?.start === '2026-10-11', '5j by revenue: ₹ ranks first, the units leader named');
}
{
  // trend directions
  const tr = (vals, by = 'units') => analyseWindows(seriesOf(synth('2026-09-07', vals.flatMap(v => Array(7).fill(v))), { start: '2026-09-07', end: new Date(Date.parse('2026-09-07T00:00:00Z') + (vals.length * 7 - 1) * 864e5).toISOString().slice(0, 10) }), { mode: 'trend', n: 7, dir: 'best', by }).trend;
  ok(tr([10, 11, 12, 13, 15, 16, 18, 20]).direction === 'rising', '5k rising');
  ok(tr([20, 19, 17, 16, 14, 12, 11, 10]).direction === 'falling', '5l falling');
  ok(tr([10, 11, 10, 9, 10, 11, 10, 10]).direction === 'flat', '5m flat');
  const one = tr([10, 10, 11, 10, 60, 10, 10, 11]);
  ok(one.direction === 'flat' && one.outliers.length === 1, '5n one bulk week does not make it "rising"', JSON.stringify(one));
  ok(tr([10, 12]).few === true, '5o fewer than 3 full weeks → said');
}

// ── 6. drivers (synthetic, each only when the data shows it) ─────────────────────────────────────────────────────────────
{
  const start = '2026-11-01', end = '2026-11-30';
  const units = Array.from({ length: 30 }, (_, i) => (i >= 10 && i < 17 ? 40 : 10));
  const amz = { Channel: 'Amazon', SubChannel: 'Amazon Seller Central' };
  const s = seriesOf(synth(start, units, u => u * 100, amz), { start, end });
  const an = analyseWindows(s, { mode: 'window', n: 7, dir: 'best', by: 'units' });
  const days = new Map();
  for (let i = -10; i < 30; i++) { const d = new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10); days.set(d, new Map([['amazon', [i >= 10 && i < 17 ? 300000 : 100000, 0, 0, 0]]])); }
  const grid = { days, end };
  const env = { series: s, avg: an.avg, grid, ads: null, stock: null };
  ok(driversFor(an.windows[0], 'high', env).some(d => d.k === 'sale' && /Amazon-wide sale days/.test(d.t)), '6a channel-wide sale days from the grid');
  ok(!driversFor(an.windows[0], 'high', { ...env, grid: { days: new Map([...days].map(([d]) => [d, new Map([['amazon', [100000, 0, 0, 0]]])])), end } }).some(d => d.k === 'sale'), '6b no sale line when the channel was normal');
  const ads = { start, end, rows: Array.from({ length: 30 }, (_, i) => ({ date: new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10), platform: 'Amazon', category: 'C', subCategory: 'X', spend: i >= 10 && i < 17 ? 3000 : 1000 })) };
  const withAds = driversFor(an.windows[0], 'high', { ...env, grid: null, ads, adSubs: new Set(['X']), adCats: new Set(), adScopes: new Set(['amazon']) });
  ok(withAds.some(d => d.k === 'ads' && /Ad spend up: ₹3\.00 K \/ day on Amazon ads/.test(d.t)), '6c ad spend up (≥ 1.3×)', JSON.stringify(withAds));
  ok(!driversFor(an.windows[0], 'high', { ...env, grid: null, ads, adSubs: new Set(['Other']), adCats: new Set(), adScopes: null }).some(d => d.k === 'ads'), '6d ads of another sub-category ignored');
  const stock = new Map();
  for (let i = 0; i < 30; i++) { const d = new Date(Date.parse(`${start}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10); stock.set(d, new Map([['FR-X-1', i >= 20 && i < 27 ? 0 : 50]])); }
  const low = { s: 20, e: 26, len: 7, u: 70, r: 7000, start: '2026-11-21', end: '2026-11-27' };
  ok(driversFor(low, 'low', { ...env, grid: null, stock, skuShare: new Map([['FR-X-1', 1]]) }).some(d => d.k === 'stock' && /no ready stock of any of its SKUs in our warehouses on 7 of these 7 days/.test(d.t)), '6e stock-out days in the weakest window');
  const spikeU = Array.from({ length: 30 }, (_, i) => (i === 12 ? 200 : 10));
  const s2 = seriesOf(synth(start, spikeU), { start, end });
  const an2 = analyseWindows(s2, { mode: 'window', n: 7, dir: 'best', by: 'units' });
  ok(driversFor(an2.windows[0], 'high', { series: s2, avg: an2.avg }).some(d => d.k === 'spike' && /13 Nov alone sold 200 units, 20\.0× a normal day/.test(d.t)), '6f one-day spike');
  ok(driversFor({ ...an.windows[0] }, 'high', { series: s, avg: an.avg }).every(d => d.k !== 'ads' && d.k !== 'stock'), '6g no ad / stock line without that data');
}
{
  // gating: no Ads access → no ad line, ads never read; no Inventory access → stock never queried
  const u = userWith(['sales:all']);
  let adsRead = false;
  _clearProductWindowsMemo();
  const q = 'peak week for nasal strips on amazon';
  const calls = [];
  const r = await productWindowsAnswer(P(q), q, { match: async () => matchProducts(catalog, q), access: s => checkSalesChannel(u, s), run: async sql => { calls.push(sql); return /inventory_daily_page/.test(sql.query) ? F.stock : F.rows.filter(x => sql.params.channels.includes(x.Channel) && x.d >= sql.params.s); }, grid: () => GRID, today: TODAY, mayAds: false, mayStock: false, ads: async () => { adsRead = true; return F.ads; } });
  ok(!adsRead && !/Ad spend/.test(r.text) && !calls.some(c => /inventory_daily_page/.test(c.query)), '6h ad spend only with Ads access; stock only with Inventory access');
}

// ── 7. permissions (Sales per channel) ───────────────────────────────────────────────────────────────────────────────────
{
  const amazonOnly = userWith(['sales:amazon']);
  const { r: d } = await ask('best week of nasal strips on flipkart last 90 days', { user: amazonOnly });
  ok(d?.denied && /Sales → Flipkart/.test(d.text), '7a a named channel without its Sales tab is refused', d?.text);
  const { r: a, calls } = await ask('peak week for nasal strips on amazon', { user: amazonOnly });
  ok(a?.text && !a.denied && calls[0].params.channels?.join() === 'Amazon', '7b own channel answered');
  const { r: all, calls: c2 } = await ask('nasal strip ka sabse accha hafta pichhle 3 mahine', { user: amazonOnly });
  ok(c2[0].params.channels?.join() === 'Amazon' && /Not counted: .*you don't have access/.test(all.text), '7c no channel named → only the person\'s channels, the rest named', all.text.slice(-400));
  const { r: none } = await ask('peak week for nasal strips on amazon', { user: userWith(['inventory']) });
  ok(none?.denied, '7d no Sales access → refused');
}

// ── 8. SQL ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const sq = windowsSql({ start: '2026-07-04', end: '2026-12-30', items: [{ kind: 'sub', label: 'Nasal Strips' }], dataChannels: ['Amazon'] });
  ok(/BETWEEN '2026-07-04' AND '2026-12-30'|'2026-07-04'/.test(sq.query) && /OrderDate BETWEEN @s AND @e/.test(sq.query) && /Channel IN UNNEST\(@channels\)/.test(sq.query) && /Amazon Vendor Central' AND Order_Status = 'Return'/.test(sq.query), '8a partition-pruned, channel filter, VC returns out');
  ok(sq.params.subs[0] === 'Nasal Strips' && sq.types.s === 'DATE', '8b parameterised');
  let threw = false; try { windowsSql({ start: "2026-01-01' OR 1=1 --", end: '2026-02-01', items: [{ kind: 'sub', label: 'X' }] }); } catch { threw = true; }
  ok(threw, '8c dates validated');
  const st = stockSql({ start: STOCK_START, end: '2026-12-30', skus: ['FR-NS-15'] });
  ok(/inventory_daily_page/.test(st.query) && /inventory_date BETWEEN @s AND @e/.test(st.query) && st.params.skus[0] === 'FR-NS-15', '8d stock read: partition filter, parameterised');
}

// ── 9. flags + server wiring ────────────────────────────────────────────────────────────────────────────────────────────
{
  const f = flaggedDays({ grid: GRID, today: TODAY, end: '2026-12-30', scopes: ['amazon', 'flipkart'] });
  ok(f.get('2026-12-30')?.some(x => x.scope === 'amazon') && f.get('2026-12-28')?.some(x => x.scope === 'flipkart'), '9a not-posted (grid rule) + late-posting days');
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const iW = server.indexOf('wantsProductWindows(intent, lastUserMsg)'), iS = server.indexOf('wantsProductSales(intent, lastUserMsg)'), iGate = server.indexOf('const gate = gateQuestion(user, lastUserMsg, intent);');
  ok(iW > iGate && iW < iS, '9b the windows lane runs after the permission gate, before the product sales lane');
  ok(/mayAds: mayReadAds\(user\)/.test(server) && /mayStock: checkOos\(user\)\.ok/.test(server) && /maximumBytesBilled: PW_MAX_BYTES/.test(server), '9c Ads / Inventory gating + byte cap');
  ok(/text: pw\.text, \.\.\.\(pw\.waText \? \{ waText: pw\.waText \} : \{\}\), sql: null, model: null/.test(server), '9d sends the WhatsApp short form, no SQL, no model');
  ok(buildWindows({ spec: { mode: 'window', n: 7, dir: 'best', by: 'units' }, items: [{ label: 'X' }], where: 'D2C', lookback: { start: '2026-12-01', end: '2026-12-30', kind: 'range', notes: [] }, an: { empty: true }, flags: new Map() }).empty, '9e empty answer');
}

console.log(`test-product-windows: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
