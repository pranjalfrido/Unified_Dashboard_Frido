// Item G1 (25 Dec 2026; item 5 of the 24 Dec batch): a logistics answer leads with the single most useful action in plain
// language, right under the headline, then the details. Golden: pinned page files of 24 Dec 00:33 UTC (9e21a951), MTD 1-23 Dec.
// Offline, no BigQuery.   node scripts/test-logistics-action.mjs
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { logisticsAction } = await import('../lib/logisticsAction.js');
const { toWhatsApp } = await import('../lib/waFormat.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-24T01:00:00Z');
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: now.toISOString() });
const R = '2026-12-01..2026-12-23';
const lines = t => (t || '').split('\n');

// 1. golden: RTO % this month (all couriers)
{
  const a = fastAnswer(snap, 'RTO % this month', { now });
  ok(a.ok && lines(a.text)[2] === '**Fix first: Bluedart** — RTO 6.86% vs 6.22% for all couriers on 1,06,248 shipments, about 680 more RTOs than at the all-courier rate. Best large courier: Shadowfax at 4.61%.', `RTO: action line right under the headline (${lines(a.text)[2]})`);
  ok(/^\*\*6\.22%\*\* · RTO %/.test(lines(a.text)[0]), 'headline (the number asked for) stays first');
  ok(lines(a.text).findIndex(l => l.startsWith('| Courier')) > 2, 'details (courier table) after the action');
  ok(a.action === 'Bluedart', 'the biggest impact (gap × shipments: Bluedart ≈ 680) beats the highest rate (Delhivery 8.97% ≈ 346)');
  ok(!/Delhivery NDD/.test(lines(a.text)[2]), 'NDD is not offered as the alternative to a standard courier');
  const w = toWhatsApp(a.text);
  const wt = Array.isArray(w) ? w.join('\n') : (w?.text || String(w));
  ok(/\*Fix first: Bluedart\* — RTO 6\.86%/.test(wt), 'WhatsApp keeps the action line (bold)');
}
// 2. one courier, worse than all couriers
{
  const a = fastAnswer(snap, 'Delhivery RTO this month', { now });
  ok(a.ok && lines(a.text)[2] === 'Worse than all couriers: RTO 8.97% vs 6.22%, about 346 more RTOs than at the all-courier rate — raise it with the courier or move volume.', `Delhivery: (${lines(a.text)[2]})`);
  const b = fastAnswer(snap, 'Shadowfax RTO this month', { now });
  ok(b.ok && !/Worse than|Fix first/.test(b.text), 'a courier better than all couriers: no action line');
}
// 3. EDD breach: no count (its base is delivered with a promise date, not shipments); a 0.00% courier (no data) is never "best"
{
  const a = fastAnswer(snap, 'EDD breach this month', { now });
  ok(a.ok && /^\*\*Fix first: Bluedart\*\* — late against the promised date 26\.28% vs 19\.91% for all couriers on 1,06,248 shipments\. Best large courier: ElasticRun at 3\.35%\.$/.test(lines(a.text)[2]), `EDD: (${lines(a.text)[2]})`);
}
// 4. no line when it would mislead or there is nothing to fix
{
  const d = fastAnswer(snap, 'delivered % this month', { now });
  ok(d.ok && !/Fix first/.test(d.text), 'delivered % MTD: no action (parcels still in transit make a courier look low)');
  const ndr = fastAnswer(snap, 'NDR % this month', { now });
  ok(ndr.ok && !/Fix first/.test(ndr.text), 'NDR: no courier data in the file → no line');
  const e = snap.entries[`rto_pct|forward|${R}`];
  const flat = { ...e, rows: e.rows.map(r => [r[0], e.v + 0.1, r[2]]) };
  ok(logisticsAction({ snap, metric: 'rto_pct', scope: 'forward', entry: flat }) === null, 'every courier within 0.3 pp of all couriers → no line');
  const small = { ...e, v: 5, rows: [['Big A', 5, 9800], ['Tiny', 40, 200]] };
  ok(logisticsAction({ snap, metric: 'rto_pct', scope: 'forward', entry: small }) === null, 'a courier under 3% of shipments is not the first fix, however high its rate');
  const s = fastAnswer(snap, 'gross revenue this month', { now });
  ok(s.ok && !/Fix first/.test(s.text), 'not on sales answers');
}

console.log(`logistics action (item G1): ${n} checks passed${fails.length ? `, ${fails.length} FAILED:\n  FAIL ${fails.join('\n  FAIL ')}` : ''}`);
process.exit(fails.length ? 1 : 0);
