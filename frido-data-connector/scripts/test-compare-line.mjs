// Item C13 (24 Dec 2026): a single-period P&L card gets ONE comparison line vs the same days of the previous period, with a
// plain better / worse word: "vs 1–18 Nov 2026: CM2 % 15.0% → 17.8% (▲ 2.8 pp, better) · net revenue ▼ 30.9% (worse)".
// Pure checks + the lane on the P&L page bundle run offline (pinned files). The line is left out when the previous period
// is not ready within the budget — never a wait, never a guess.
//   node scripts/test-compare-line.mjs
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { compareLine } = await import('../lib/pnlProduct.js');
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlLaneAnswer } = await import('../lib/pnlLane.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// pure
{
  const cur = { cm2Pct: 32.6, net: 1.1e7, roas: 4.07, returnPct: 20.4, spend: 5.3e7, cm1Pct: 40 }, prev = { cm2Pct: 33.0, net: 1.0e7, roas: 3.8, returnPct: 21.3, spend: 5.1e7, cm1Pct: 41 };
  const l = compareLine({ cur, prev, metrics: ['pnl'], start: '2026-11-01', end: '2026-11-23' });
  ok(l === 'vs 1–23 Nov 2026: CM2 % 33.0% → 32.6% (▼ 0.4 pp, worse) · net revenue ▲ 10.0% (better)', `whole P&L line (${l})`);
  const r = compareLine({ cur, prev, metrics: ['returns_pct'], start: '2026-11-01', end: '2026-11-30' });
  ok(/^vs Nov 2026: Returns % 21\.3% → 20\.4% \(▼ 0\.9 pp, better\)/.test(r), `lower is better for returns (${r})`);
  const s = compareLine({ cur: { ...cur, spendPct: 31.0 }, prev: { ...prev, spendPct: 32.6 }, metrics: ['ad_spend'], start: '2026-11-01', end: '2026-11-30' });
  ok(/^vs Nov 2026: Ad spend % 32\.6% → 31\.0% \(▼ 1\.6 pp, better\)/.test(s), `ad spend compares as % of net revenue, lower = better (${s})`);
  ok(compareLine({ cur: { net: 1 }, prev: null, metrics: [] }) === null, 'no previous period → no line');
  const flat = compareLine({ cur: { cm2Pct: 10.04, net: 100 }, prev: { cm2Pct: 10.0, net: 100 }, metrics: ['cm2'], start: '2026-11-01', end: '2026-11-30' });
  ok(/▲ 0\.0 pp\)/.test(flat) && !/better|worse/.test(flat), `no word on a flat change (${flat})`);
}
// lane
{
  const summaries = new Map();
  const getSummary = async (tab, start, end) => { const k = `${tab}|${start}|${end}`; if (!summaries.has(k)) { const data = savedPayload(start, end); if (!data) throw new Error('no payload'); summaries.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' }))); } return summaries.get(k); };
  const now = new Date(process.env.PULSE_NOW);
  const q = 'Amazon CM2 last month';
  const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
  const a = await pnlLaneAnswer(parseIntent(q, { now }), q, deps);
  const L = a.text.split('\n');
  ok(/^\*\*CM2 % /.test(L[0]) && /^vs Oct 2026: CM2 % [\d.]+% → [\d.]+% \(▲ [\d.]+ pp, better\) · net revenue ▼ [\d.]+% \(worse\)$/.test(L[1]), `the line sits right under the headline (${L[1]})`);
  ok(a.compared?.start === '2026-10-01' && a.compared.end === '2026-10-31', 'closed month vs the whole previous month');
  const m = await pnlLaneAnswer(parseIntent('Flipkart gross margin this month', { now }), 'Flipkart gross margin this month', deps);
  ok(/^vs 1–18 Nov 2026: GM % /.test(m.text.split('\n')[1]), 'month to date vs the same days last month');
  const slow = { ...deps, prevBudgetMs: 50, getSummary: async (tab, s, e) => (s === '2026-10-01' ? new Promise(r => setTimeout(() => r(getSummary(tab, s, e)), 500)) : getSummary(tab, s, e)) };
  const b = await pnlLaneAnswer(parseIntent(q, { now }), q, slow);
  ok(b.text && !/^vs /m.test(b.text), 'previous period not ready in time → card without the line');
  const c = await pnlLaneAnswer(parseIntent('Amazon CM2 Nov vs Oct', { now }), 'Amazon CM2 Nov vs Oct', deps);
  ok(c.text.split('\n').filter(l => /^vs /.test(l)).length === 0, 'a compare card does not get a second comparison line');
}

console.log(`test-compare-line: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
