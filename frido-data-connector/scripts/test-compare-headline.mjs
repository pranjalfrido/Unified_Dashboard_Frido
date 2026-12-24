// Item B10 (24 Dec 2026): a comparison headline always carries the change. The canary's Bluedart answer "Not comparable yet —
// Bluedart RTO % is 6.9% for 1–23 Dec 2026, vs 12.3% in 1–23 Nov 2026, but …" had no −5.4 pp. lib/intent.js headlineGuard →
// compareChangeFix adds it from the headline's own two numbers (rates in pp, ₹ in %); a headline that has a change is untouched.
//   node scripts/test-compare-headline.mjs
process.env.PULSE_NOW = '2026-12-24T06:00:00Z';
const { parseIntent, headlineGuard, compareChangeFix } = await import('../lib/intent.js');
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date(process.env.PULSE_NOW);
const first = t => t.split('\n').find(l => l.trim());

const bd = parseIntent('Bluedart RTO % this month vs last month', { now });
ok(!!bd.comparison, 'the phone question parses as a comparison');
const BD = '**Not comparable yet — Bluedart RTO % is 6.9% for 1–23 Dec 2026, vs 12.3% in 1–23 Nov 2026, but this comparison is not meaningful yet**\n\nDecember shipments are still open.';
const g = headlineGuard(BD, bd);
ok(first(g.text).includes('vs 12.3% in 1–23 Nov 2026 (▼5.4 pp), but'), `Bluedart: pp change kept (${first(g.text)})`);
ok(/compare_change/.test(g.fixed || ''), 'logged as a fix');
ok(g.text.includes('December shipments are still open.'), 'the rest of the answer is unchanged');
const wow = parseIntent('D2C revenue last week vs the week before', { now });
ok(first(headlineGuard('**D2C gross revenue ₹6.36 Cr (14–20 Dec) vs ₹5.67 Cr (7–13 Dec)**', wow).text).includes('(▲12.2%)'), '₹ compare: % change added');
for (const t of ['**CM2 % 10.9% (Nov 2026) vs 18.3% (Oct 2026), ▼ 7.4 pp**', '**D2C gross revenue ₹6.36 Cr, up +12.1% vs ₹5.67 Cr**', '**RTO % fell from 11.1% to 6.2%, −4.86 pp**', '**NDR % 9.0% vs 8.1% (+0.9 pp)**'])
  ok(compareChangeFix(t, bd).text === t, `already has a change → untouched: ${t}`);
ok(compareChangeFix('**RTO % 6.9%**', bd).text === '**RTO % 6.9%**', 'one value → untouched');
ok(compareChangeFix('**RTO 6.9% vs 12.3%**', parseIntent('rto this month', { now })).text === '**RTO 6.9% vs 12.3%**', 'not a comparison question → untouched');
ok(first(compareChangeFix('**Delivered % 82.0% vs 82.0%**', bd).text).includes('(0.0 pp)'), 'no change → 0.0 pp, no arrow');

console.log(fails.length ? `test-compare-headline: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-compare-headline: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
