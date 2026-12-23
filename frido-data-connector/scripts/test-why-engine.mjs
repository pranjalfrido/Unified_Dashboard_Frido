// The "why did <metric> change" engine (lib/why, navai/why, NAVAI_WHY=1), offline on saved files (no BigQuery):
//   1. variance maths: every split adds up exactly to the change it explains
//   2. question → driver-tree node; every playbook check and engine exists; the flag
//   3. regression (live 00125, 23 Dec): "Why did D2C S&D % increase in Nov" → Oct 19.1 % vs Nov 19.5 %, never 5.0 %, premise
//      confirmed, P&L product mix and SnD per unit computed, courier / COD named only as "can't tell"
//   4. false premise said first (D2C CM2 "fell" in Nov: it rose)
//   5. logistics maturity: a period with many open shipments is flagged NOT COMPARABLE YET
//   6. no history (DOI, pendency) → "can't tell from the data", no causes
//   7. the sales path (lib/periodCompare.js planCompare) does not take non-sales why-questions
import './fixtures/pnl-offline.mjs'; // first: replaces fetch before lib/pnlHeadless.js captures it
import { ratioSplit, productSplit, sumSplit, mixSplit, premise } from '../lib/why/variance.js';
import { NODES, PLAYBOOKS, nodeFor, coverage } from '../lib/why/tree.js';
import { CHECKS } from '../lib/why/playbooks.js';
import { LOADERS } from '../lib/why/engines.js';
const { whyDeps } = await import('./fixtures/why-offline.mjs');
const { whyPrerun, whyEnabled } = await import('../lib/why/index.js');
const { parseIntent } = await import('../lib/intent.js');
const { planCompare } = await import('../lib/periodCompare.js');
const { resolveDateRange, previousPeriod } = await import('../lib/dateRange.js');

let bad = 0, n = 0;
const ok = (c, name) => { n++; if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${name}`); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const NOW = new Date('2026-12-23T06:00:00Z');
const run = async (q, pin) => { const it = parseIntent(q, { now: NOW }); if (pin) it.comparison = { current: { start: pin[0], end: pin[1] }, previous: { start: pin[2], end: pin[3] }, implied: true }; return whyPrerun(it, q, whyDeps()); };

// 1. maths
const r = ratioSplit(40, 200, 45, 230);
ok(near(r.numeratorEffect + r.denominatorEffect, r.delta), '1 ratio split adds up');
const p = productSplit(100, 5, 120, 4.5);
ok(near(p.volumeEffect + p.rateEffect, p.delta), '1 volume × rate adds up');
const s = sumSplit({ a: 1, b: 5 }, { a: 3, c: 2 });
ok(near(s.effects.reduce((t, e) => t + e.effect, 0), s.delta) && s.delta === -1, '1 sum split adds up (parts in one period only)');
const m = mixSplit([{ key: 'x', n: 10, d: 100 }, { key: 'y', n: 30, d: 100 }, { key: 'z', n: 5, d: 20 }], [{ key: 'x', n: 18, d: 150 }, { key: 'y', n: 20, d: 60 }, { key: 'w', n: 4, d: 10 }]);
ok(near(m.effects.reduce((t, e) => t + e.effect, 0), m.delta, 1e-9) && near(m.rateTotal + m.mixTotal, m.delta, 1e-9), '1 mix split adds up (segments entering / leaving)');
ok(premise('up', 0.4, 0.05).ok && premise('down', 0.4, 0.05).ok === false && premise('up', 0.01, 0.05).moved === 'flat', '1 premise check');

// 2. tree
const cases = [
  ['Why did D2C S&D % increase in Nov', 'pnl.snd_pct'], ['why did D2C SnD go up last month', 'pnl.snd'], ['why did Amazon CM2 % fall', 'pnl.cm2_pct'],
  ['why did RTO % go up last month', 'log.rto_pct'], ['why did NDR rise', 'log.ndr_pct'], ['why did CAC go up', 'cust.cac'],
  ['why did ad spend on Meta increase', 'ads.spend'], ['why did CPC go up', 'ads.cpc'], ['why did CIR % drop', 'ret.cir_pct'],
  ['why did DOI fall this week', 'inv.doi'], ['why did pending tickets go up', 'ops.ticket_pendency'], ['why did D2C revenue fall last week', 'sales.gross'],
];
for (const [q, want] of cases) { const got = nodeFor(parseIntent(q, { now: NOW }), q); ok(got === want, `2 "${q}" → ${want} (got ${got})`); }
ok(Object.values(PLAYBOOKS).flat().every(c => CHECKS[c]), '2 every playbook check exists');
ok(Object.keys(PLAYBOOKS).every(id => NODES[id]), '2 every playbook belongs to a node');
ok(Object.values(NODES).every(x => !x.engine || x.engine === 'sales' || LOADERS[x.engine]), '2 every engine has a loader');
ok(!whyEnabled({}) && whyEnabled({ NAVAI_WHY: '1' }), '2 off unless NAVAI_WHY=1');
ok(coverage().length === Object.keys(NODES).length, '2 coverage has one row per node');

// 3. S&D regression
const snd = await run('Why did D2C S&D % increase in Nov');
const t = snd?.text || '';
ok(/SnD % 19\.1% \(Oct 2026\) → 19\.5% \(Nov 2026\)/.test(t), '3 S&D % Oct 19.1% → Nov 19.5% from the page code');
ok(!/\b5\.0%/.test(t), '3 never the impossible 5.0%');
ok(/PREMISE: confirmed — it rose/.test(t), '3 premise confirmed');
ok(/SnD ₹4\.68 Cr → ₹4\.39 Cr/.test(t) && /net revenue ₹24\.45 Cr → ₹22\.52 Cr/.test(t), '3 numerator vs denominator: SnD ₹ fell less than net');
ok(/product mix \+0\.\d\d pp/.test(t) && /SnD per unit ₹185 → ₹177/.test(t), '3 product mix and SnD per unit computed');
ok(/CAN'T TELL FROM THE DATA:.*courier mix, zone, COD fees/.test(t), '3 courier / zone / COD only as "can\'t tell" (not P&L SnD inputs)');
ok(/Name no cause that is not in these findings/.test(t), '3 answer rules: no causes outside the findings');
// the numerator and denominator effects add up to the change shown
const effs = [...t.matchAll(/moved it ([+−])(\d+\.\d\d) pp/g)].slice(0, 2).map(x => (x[1] === '−' ? -1 : 1) * Number(x[2]));
ok(effs.length === 2 && Math.abs(effs[0] + effs[1] - 0.38) <= 0.011, `3 effects ${effs.join(' + ')} = +0.38 pp`);

// 4. false premise
const cm2 = await run('Why did D2C CM2 fall in Nov?');
ok(/PREMISE WRONG: the question says it fell, but it ROSE/.test(cm2?.text || ''), '4 false premise said first (CM2 rose in Nov)');
ok(/net revenue −₹1\.94 Cr; COGS \+₹1\.31 Cr; SnD \+₹28\.38 L; ad spend \+₹50\.77 L/.test(cm2?.text || ''), '4 margin bridge in ₹ adds up to +₹16.13 L');

// 5. logistics maturity
const rto = await run('Why did RTO % go up in Nov?');
ok(/PREMISE WRONG/.test(rto?.text || '') && /NOT COMPARABLE YET/.test(rto?.text || '') && /24\.6% of shipments open/.test(rto?.text || ''), '5 RTO % Nov vs Oct: premise wrong, Nov not final (24.6% open)');
const rtoDec = await run('Why did RTO % rise this month?', ['2026-12-01', '2026-12-18', '2026-11-12', '2026-11-30']);
ok(/courier's own rate moved it −4\.46 pp, the shift in courier mix −0\.22 pp/.test(rtoDec?.text || '') && /COD −4\.00 pp \(27\.5% → 16\.2%/.test(rtoDec?.text || ''), '5 courier and COD mix vs rate computed');

// 6. no history
const doi = await run('why did DOI fall this week');
ok(doi?.meta.kind === 'why_cant_tell' && /no stored history of stock or DOI/.test(doi.text) && /Do not list possible causes/.test(doi.text), '6 DOI: can\'t tell, says what is missing');
const miss = await run('Why did CAC go up this month?');
ok(miss?.meta.kind === 'why_cant_tell' && /Customers page data/.test(miss.text), '6 a period with no data: can\'t tell (no error)');

// 7. sales path does not take non-sales whys
for (const q of ['Why did D2C S&D % increase in Nov', 'why did RTO % go up last month', 'why did CAC go up this month', 'why did NDR rise this month']) {
  ok(!planCompare(q, x => resolveDateRange(x), previousPeriod), `7 period_compare leaves "${q}" to the why engine`);
}

console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
