// A courier with 0 shipments in the asked period (26 Dec 2026 scorecard, Q092 / Q100: "Xpressbees RTO % / FASR"): the agent
// headlined "4.0% — ElasticRun, the largest of 8", "86.9% — Safexpress …" or the all-courier FASR, a different line per
// phrasing. Now: the fast lane says "0 forward shipments" in code when the courier table for that range is loaded and fresh,
// and the headline rule never puts another row's number above a "no data" first line. Synthetic snapshot; offline.
import { fastAnswer, zeroCourierAnswer } from '../lib/fastLane.js';
import { entryKey } from '../lib/snapshot.js';
import { headlineFirst, NO_DATA_HEAD } from '../lib/answerFix.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const NOW = new Date('2026-12-25T06:00:00Z');
const asOf = '2026-12-25T05:30:00Z';
const S = '2026-12-01', E = '2026-12-24';
const src = 'logistics-data-forward';
const entries = {};
const put = (metric, scope, v, extra = {}) => { entries[entryKey(metric, scope, S, E)] = { v, source: src, asOf, start: S, end: E, page: 'Logistics > Performance', ...extra }; };
put('shipments', 'forward', 165872); put('fasr_pct', 'forward', 80.2, { note: '1,32,993 first-attempt deliveries ÷ 1,65,872 attempted' }); put('rto_pct', 'forward', 2.4);
for (const [id, name, ships, fasr, rto] of [['bluedart', 'Bluedart', 37990, 82.1, 1.9], ['elasticrun', 'ElasticRun', 9703, 75.0, 4.0], ['delhivery', 'Delhivery', 30000, 79.0, 2.6], ['safexpress', 'Safexpress', 1200, 86.9, 1.0]]) {
  put('shipments', `courier:${id}`, ships, { courier: name });
  put('fasr_pct', `courier:${id}`, fasr, { courier: name }); put('rto_pct', `courier:${id}`, rto, { courier: name });
}
const snap = { entries, sources: { [src]: { asOf } } };

// 1. every phrasing of the MTD question gets the same code answer
const qs = ['What is Xpressbees first attempt success rate this month?', 'xpressbees fasr mtd', 'Xpressbees FASR this month', 'xpressbees rto % this month'];
const answers = qs.map(q => fastAnswer(snap, q, { now: NOW }));
for (const [i, a] of answers.entries()) ok(a.ok && a.zeroCourier && /^\*\*Xpressbees: 0 forward shipments\*\* · /.test(a.text), `1 "${qs[i]}" → 0-shipment code answer (${a.ok ? a.text.split('\n')[0] : a.reason})`);
const fasr = answers[0].text;
ok(/so its FASR[^\n]* can't be calculated/.test(fasr) && /All couriers: FASR[^\n]*80\.20%/.test(fasr), `1 says why, gives the all-courier value: ${fasr}`);
ok(/Couriers with shipments \(4\): Bluedart 37,990 · Delhivery 30,000 · ElasticRun 9,703 · Safexpress 1,200\./.test(fasr), '1 lists the couriers that shipped, most first');
ok(!/ElasticRun, the largest|86\.9%/.test(fasr), '1 never another courier\'s number as the headline');
ok(answers[0].text.split(', so its')[0] === answers[3].text.split(', so its')[0], '1 same headline for FASR and RTO (only the metric name after it differs)');

// 2. a courier that shipped is answered from its row as before; no courier table / stale / month-end copy → not claimed as 0
const bd = fastAnswer(snap, 'Bluedart FASR this month', { now: NOW });
ok(bd.ok && !bd.zeroCourier && /\*\*82\.10%\*\*/.test(bd.text), `2 Bluedart from its row: ${bd.text?.split('\n')[0] || bd.reason}`);
const only1 = { entries: Object.fromEntries(Object.entries(entries).filter(([k]) => !/courier:(?:elasticrun|delhivery|safexpress)/.test(k))), sources: snap.sources };
ok(!zeroCourierAnswer(only1, 'fasr_pct', 'courier:xpressbees', { start: S, end: E }, NOW), '2 fewer than 2 couriers in the table → not claimed as 0 (table may not be loaded)');
const stale = { entries, sources: { [src]: { asOf: '2026-12-20T05:30:00Z' } } };
ok(!zeroCourierAnswer(stale, 'fasr_pct', 'courier:xpressbees', { start: S, end: E }, NOW), '2 stale file → agent');
const carried = { entries: { ...entries, [entryKey('fasr_pct', 'forward', S, E)]: { ...entries[entryKey('fasr_pct', 'forward', S, E)], carried: true } }, sources: snap.sources };
ok(!zeroCourierAnswer(carried, 'fasr_pct', 'courier:xpressbees', { start: S, end: E }, NOW), '2 month-end copy → agent');
ok(!fastAnswer(snap, 'Xpressbees FASR last month', { now: NOW }).zeroCourier, '2 a range the snapshot has no courier table for → not claimed as 0');

// 3. headline rule: a "no data" first line stays the headline (the agent's answers for ranges the lane does not hold)
const agentText = '*Xpressbees had no shipments in the last 7 days (19–25 Dec 2026)* — it does not appear in Logistics → Performance.\n\n| Courier | Shipments | RTO % |\n| --- | ---: | ---: |\n| Bluedart | 37,990 | 1.9% |\n| ElasticRun | 9,703 | 4.0% |';
ok(headlineFirst(agentText) === agentText, `3 no headline invented above a no-data line: ${headlineFirst(agentText).split('\n')[0]}`);
for (const l of ['Xpressbees: 0 shipments in this period', 'Xpressbees does not appear in the courier table', "so an RTO % can't be calculated", 'Xpressbees ka koi bhi shipment is range mein nahi hai'])
  ok(NO_DATA_HEAD.test(l), `3 no-data line recognised: ${l}`);
for (const l of ['D2C revenue fell 4.6% to ₹1.2 Cr', 'Top couriers by shipments'])
  ok(!NO_DATA_HEAD.test(l), `3 ordinary line not taken as no-data: ${l}`);
const tableOnly = 'Couriers this month:\n\n| Courier | Shipments | RTO % |\n| --- | ---: | ---: |\n| Bluedart | 37,990 | 1.9% |\n| ElasticRun | 9,703 | 4.0% |';
ok(/the largest of 2/.test(headlineFirst(tableOnly)), '3 the table headline still works when the first line is a plain title');

if (fails.length) { console.error(`zero courier: ${fails.length} FAIL\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`zero courier: ${n} checks pass`);
