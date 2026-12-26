// Regression (23 Dec 2026, live 00125): "Why did D2C S&D % increase in Nov" went to the agent with no comparison, ran the P&L
// for Nov and Oct, read the Dec pnl-data file, and the number fixer swapped in the LAST tool table: the answer quoted an
// impossible Oct S&D % of 5.0% and textbook causes. Checks the general fixes, offline (saved payloads, no BigQuery):
//   1. a "why did X rise / fall / change in <period>" question is a like-for-like comparison with the previous period
//   2. the compare card for it (lib/pnlLane.js pnlComparePrerun) comes from the page code on both months: Oct ≈ 19.1%, never 5.0%
//   3. a % that its own ₹ amounts contradict is recomputed (or dropped), never quoted
//   4. an older payload the page code misreads (20 Oct saved Sep file: D2C net ₹1.77 Cr vs Sales ₹22.7 Cr) is refused
//   5. the agent's table rebuild only uses a tool table when exactly one came back
//   6. answer shape: heading counts, no empty label columns, no raw decimals
import './fixtures/pnl-offline.mjs';
import { readFileSync } from 'fs';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlComparePrerun } = await import('../lib/pnlLane.js');
const { plausibleRatios } = await import('../lib/pnlProduct.js');
const { finishAnswer } = await import('../lib/answerFix.js');

let bad = 0, n = 0;
const ok = (c, name) => { n++; if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${name}`); };
const NOW = new Date('2026-12-23T06:00:00Z');
const Q = 'Why did D2C S&D % increase in Nov';

// 1
const it = parseIntent(Q, { now: NOW });
ok(it.channel === 'd2c' && it.metrics.includes('snd'), '1 D2C + S&D parsed');
ok(it.comparison?.current.start === '2026-11-01' && it.comparison?.current.end === '2026-11-30' && it.comparison?.previous.start === '2026-10-01' && it.comparison?.previous.end === '2026-10-31' && it.comparison.likeForLike, '1 implied comparison Nov 2026 vs Oct 2026, like for like');
for (const [q, cur, prev] of [['why did RTO % go up last month', '2026-11-01', '2026-10-01'], ['What drove the drop in Amazon CM1 this month?', '2026-12-01', '2026-11-01'], ['Why is CM2 lower in Oct 2026?', '2026-10-01', '2026-09-01']]) {
  const i = parseIntent(q, { now: NOW });
  ok(i.comparison?.current.start === cur && i.comparison?.previous.start === prev, `1 "${q}" → ${cur} vs ${prev}`);
}
ok(!parseIntent('D2C S&D % in Nov', { now: NOW }).comparison, '1 a plain "S&D % in Nov" stays one period');

// 2
const summaries = {};
const getSummary = async (tab, start, end) => {
  const key = `${tab}|${start}|${end}`;
  if (!summaries[key]) { const data = savedPayload(start, end); if (!data) throw new Error(`no saved payload ${start}..${end}`); summaries[key] = await runPnl({ tab, start, end, data: structuredClone(data) }); }
  return { summary: summaries[key], asOf: null, source: 'saved' };
};
if (savedPayload('2026-10-01', '2026-10-31')) {
  const card = await pnlComparePrerun(it, Q, { getSummary, access: () => ({ ok: true }) });
  const text = card?.text || '';
  const pcts = [...text.matchAll(/(\d+(?:\.\d)?)%/g)].map(m => +m[1]);
  ok(!!card && /S&?D|SnD/i.test(text), '2 compare card computed for S&D');
  ok(/19\.5%/.test(text) && /19\.1%/.test(text), '2 Nov 19.5% and Oct 19.1% (the page code on both saved months)');
  ok(!/\b5\.0%/.test(text), '2 no 5.0% anywhere in the card');
  ok(!/\d\.\d{3,}/.test(text), '2 no raw decimals in the card');
  console.log('     ' + text.split('\n').filter(l => /S&?D|SnD|Net/i.test(l)).slice(0, 4).join('\n     '));
  void pcts;
} else console.log('SKIP 2: saved Oct payload not in this clone');

// 3
const fixed = plausibleRatios({ net: 2445.42e5, snd: 467.52e5, sndPct: 5.0, cogs: 980e5, cogsPct: 40.1 });
ok(Math.abs(fixed.sndPct - 19.12) < 0.05 && fixed.ratioFixed?.includes('sndPct') && fixed.cogsPct === 40.1, '3 S&D % 5.0 with ₹4.68 Cr on ₹24.45 Cr net → 19.1% recomputed; a matching % is left alone');
ok(plausibleRatios({ net: 1e7, snd: null, sndPct: 140 }).sndPct === null, '3 an impossible % with no amount behind it is dropped');
ok(plausibleRatios({ net: 1e7, snd: 2.1e6, sndPct: 22.4 }).sndPct === 22.4, '3 covered-net gap (22.4% vs 21.0%) is normal and kept');

// 4
const sep = savedPayload('2026-09-01', '2026-09-30');
if (sep) {
  let err = null;
  try { await runPnl({ tab: 'shopify', start: '2026-09-01', end: '2026-09-30', data: structuredClone(sep) }); } catch (e) { err = e; }
  ok(err?.code === 'PNL_MISREAD' && /could not be read as the P&L page shows it/.test(err.message), '4 older Sep payload refused (page net vs Sales net), not quoted');
  let amz = null; try { amz = await runPnl({ tab: 'amazon', start: '2026-09-01', end: '2026-09-30', data: structuredClone(sep) }); } catch { amz = null; }
  ok(!!amz, '4 the same payload still reads for a tab it agrees on (Amazon)');
} else console.log('SKIP 4: saved Sep payload not in this clone');

// 5
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/else if \(lastTsv && tsvCount === 1\)/.test(server) && /tsvCount\+\+/.test(server), '5 table rebuild only from a single tool table');

// 6
const ans = finishAnswer('**D2C S&D % rose 0.4 pts in Nov 2026**\n\n**Top 5 drivers:**\n1. Shipping ₹ per order up\n2. RTO share up\n3. COD share up\n\n| Driver | Nov | Oct | Note |\n|---|---|---|---|\n| — | 1602.98 | 1500.1 | — |\n| Shipping | 19.502375% | 19.1178% | — |', { question: Q }).text;
ok(/\*\*Top 3 drivers:\*\*/.test(ans), '6 heading promising 5 with 3 items says 3');
ok(!/\|\s*—\s*\|/.test(ans) && !/\| Note \|/.test(ans), '6 no empty label rows / all-empty columns');
ok(/19\.5%/.test(ans) && /19\.1%/.test(ans) && !/1602\.98|19\.502375/.test(ans), '6 raw decimals formatted');

console.log(`\ntest-snd-why: ${bad ? `${bad} failed, ` : ''}${n - bad} passed`);
process.exit(bad ? 1 : 0);
