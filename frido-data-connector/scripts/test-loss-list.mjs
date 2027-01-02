// Loss / negative-margin lists (lib/lossList.js, 23 Dec 2026). Golden case: canary 00154 "Top 10 loss products d2c" was titled
// "most negative CM2" but listed CM1 values, some positive, not ranked by CM2. Synthetic Financial View rows, no live data.
// fixed clock (1 Jan 2027: "this month" checks failed on the 1st, when the month has no completed day) — a mid-month IST day;
// PULSE_NOW from the caller still wins, as in test-paraphrase
process.env.PULSE_NOW = process.env.PULSE_NOW || '2026-12-16T05:30:00Z';
import { wantsLossList, lossListText, lossListAnswer } from '../lib/lossList.js';
import { parseIntent } from '../lib/intent.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-23T12:00:00+05:30');
const intent = q => parseIntent(q, { now, history: [] });

// rows: CM1 and CM2 deliberately ordered differently, some CM1 positive where CM2 is negative
const fv = [
  { sc: 'Prod A', cat: 'Posture', net: 500000, cm1: 120000, cm1Pct: 24, cm2: -30000, cm2Pct: -6, gm: 200000, gmPct: 40 },
  { sc: 'Prod B', cat: 'Posture', net: 300000, cm1: -20000, cm1Pct: -6.7, cm2: -90000, cm2Pct: -30, gm: 50000, gmPct: 16.7 },
  { sc: 'Prod C', cat: 'Insoles', net: 800000, cm1: 300000, cm1Pct: 37.5, cm2: 150000, cm2Pct: 18.8, gm: 400000, gmPct: 50 },
  { sc: 'Prod D', cat: 'Insoles', net: 100000, cm1: -50000, cm1Pct: -50, cm2: -55000, cm2Pct: -55, gm: -10000, gmPct: -10 },
  { sc: 'Prod E', cat: 'Cushions', net: 200000, cm1: 10000, cm1Pct: 5, cm2: -1000, cm2Pct: -0.5, gm: 60000, gmPct: 30 },
];
for (let i = 0; i < 14; i++) fv.push({ sc: `Tail ${i}`, cat: 'Cushions', net: 10000, cm1: 500, cm1Pct: 5, cm2: -100 - i, cm2Pct: -1 - i / 10, gm: 2000, gmPct: 20 });
// the fields the page's category Total-row formula reads (lib/pnlProduct.js valuesOf)
for (const r of fv) Object.assign(r, { gross: r.net * 1.3, excRev: r.net * 1.1, units: 10, totalReturnRev: 0, anyCosted: true, netCovered: r.net, cogs: r.net - r.gm, cm1Covered: true, spend: r.cm1 - r.cm2 });
const summary = { fvRows: fv };
const rowsOf = t => t.split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').map(x => x.trim()).filter(Boolean));
const rupees = s => { const m = /^(−?)₹([\d.,]+)\s*(Cr|L|K)?$/.exec(s); if (!m) return NaN; const v = Number(m[2].replace(/,/g, '')) * ({ Cr: 1e7, L: 1e5, K: 1e3 }[m[3]] || 1); return m[1] ? -v : v; };

// 1. the golden question
{
  const q = 'Top 10 loss products d2c';
  const w = wantsLossList(intent(q), q);
  ok(w && w.metric === 'cm2' && w.level === 'product' && w.n === 10 && w.channel === 'd2c', `golden: parsed as CM2 product loss list, top 10, D2C (${JSON.stringify(w)})`);
  const r = lossListText({ summary, want: w, start: '2026-12-01', end: '2026-12-22', asOf: '2026-12-23T06:00:00Z' });
  const rows = rowsOf(r.text);
  const head = r.text.split('\n')[0];
  ok(/negative CM2/.test(head) && !/CM1/.test(head), `golden: headline names CM2 only (${head})`);
  ok(/\| # \| Product \| Category \| CM2 \(₹\) \| CM2 % \| Net revenue \|/.test(r.text) && !/\| CM1/.test(r.text), 'golden: the column shown is CM2 (₹ and %), no CM1 column');
  ok(rows.length === 10, `golden: 10 lines (${rows.length})`);
  const vals = rows.map(x => rupees(x[3]));
  ok(vals.every(v => v < 0), `golden: every line is negative CM2 (${rows.map(x => x[3]).join(', ')})`);
  ok(vals.every((v, i) => i === 0 || v >= vals[i - 1]), 'golden: ranked by CM2 ascending (most negative first)');
  ok(rows[0][1] === 'Prod B' && rows[1][1] === 'Prod D' && rows[2][1] === 'Prod A', `golden: order is by CM2, not CM1 (${rows.slice(0, 3).map(x => x[1])})`);
  ok(rows.every(x => /%$/.test(x[4])), 'golden: every line shows CM2 %');
  ok(!rows.some(x => x[1] === 'Prod C'), 'golden: a positive-CM2 product is never listed');
  ok(/^\*\*18 D2C products with negative CM2/.test(head) && (process.env.NAVAI_HOTFIX_LISTS === '1' ? /Reply excel for all 18/i.test(r.waText || r.text) : /8 more with negative CM2 — ask for the full list\./.test(r.text)), 'golden: count of all negatives + "N more"');
  ok(/Loss = negative CM2/.test(r.text), 'golden: says loss means negative CM2 when no margin was named');
}
// 2. CM1 named: ranked by CM1, CM1 column, negatives only
{
  const q = 'Which D2C products have negative CM1 last month';
  const w = wantsLossList(intent(q), q);
  ok(w?.metric === 'cm1', 'cm1: metric from the question');
  const r = lossListText({ summary, want: w, start: '2026-11-01', end: '2026-11-30', asOf: '2026-12-01T00:00:00Z' });
  const rows = rowsOf(r.text);
  ok(rows.map(x => x[1]).join(',') === 'Prod D,Prod B' && /negative CM1/.test(r.text.split('\n')[0]) && /CM1 \(₹\) \| CM1 %/.test(r.text) && !/CM2/.test(r.text), `cm1: only the two negative-CM1 products, by CM1, CM1 columns only (${rows.map(x => x[1])})`);
}
// 3. gross margin, categories
{
  const q = 'loss making categories by gross margin on D2C';
  const w = wantsLossList(intent(q), q);
  ok(w?.metric === 'gm' && w.level === 'category', `gm categories parsed (${JSON.stringify(w)})`);
  const r = lossListText({ summary, want: w, start: '2026-12-01', end: '2026-12-22', asOf: '2026-12-23T00:00:00Z' });
  ok(/^\*\*No D2C categories with negative Gross margin/.test(r.text) && /Lowest Gross margin:/.test(r.text), 'gm categories: none negative → says so, gives the lowest');
  const w2 = { ...wantsLossList(intent('categories with negative CM2 d2c'), 'categories with negative CM2 d2c') };
  const r2 = lossListText({ summary, want: w2, start: '2026-12-01', end: '2026-12-22', asOf: '2026-12-23T00:00:00Z' });
  const rows2 = rowsOf(r2.text);
  ok(rows2.length >= 1 && rows2.every(x => rupees(x[2]) < 0) && /\| # \| Category \| CM2 \(₹\)/.test(r2.text), `cm2 categories: category totals, negatives only (${rows2.map(x => x[1] + ' ' + x[2])})`);
}
// 4. CM3 / EBITDA: not per product on the page → says so, shows no other metric
for (const q of ['top 10 products with negative EBITDA', 'Amazon products with negative CM3']) {
  const w = wantsLossList(intent(q), q);
  const r = lossListText({ summary, want: w, start: '2026-12-01', end: '2026-12-22', asOf: '2026-12-23T00:00:00Z' });
  ok(w && /not computed per product on the P&L page/.test(r.text) && !/\| \d+ \|/.test(r.text), `${q}: not available, no table of another metric`);
}
// 5. channel + category scope, any channel
{
  const q = 'loss products in posture on amazon';
  const w = wantsLossList({ ...intent(q), entity: { level: 'category', name: 'Posture', names: ['Posture'] } }, q);
  ok(w?.channel === 'amazon' && w.inCategory === 'Posture', 'channel + category scope');
  const r = lossListText({ summary, want: w, start: '2026-12-01', end: '2026-12-22', asOf: '2026-12-23T00:00:00Z' });
  ok(rowsOf(r.text).map(x => x[1]).join(',') === 'Prod B,Prod A' && /Amazon · Posture/.test(r.text), 'category scope lists only that category');
}
// 6. not a loss list
for (const q of ['Top 10 OOS loss products', 'D2C CM2 last month', 'PCP CM2 on D2C', 'top 10 products by revenue', 'revenue loss from stock outs']) {
  ok(!wantsLossList(intent(q), q), `not a loss list: ${q}`);
}
// 7. end to end with deps: access, default period
{
  const deps = { access: () => ({ ok: true }), getSummary: async () => ({ summary, asOf: '2026-12-23T06:00:00Z', source: 'warm' }) };
  const r = await lossListAnswer(intent('Top 10 loss products d2c'), 'Top 10 loss products d2c', deps);
  ok(r?.meta?.kind === 'pnl_loss_product' && r.meta.metric === 'cm2' && /No period named: showing this month/.test(r.text), 'lossListAnswer: answered in code, default period stated');
  const d = await lossListAnswer(intent('Top 10 loss products d2c'), 'Top 10 loss products d2c', { ...deps, access: () => ({ ok: false, text: 'No P&L access.' }) });
  ok(d?.denied && d.text === 'No P&L access.', 'lossListAnswer: no P&L access → refusal');
}

if (fails.length) { console.error(`test-loss-list: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-loss-list: ${n} checks passed`);
