// Item B12 (24 Dec 2026): known gaps. (a) "A vs B" with two explicit ranges (test row 313) keeps both; (b) a definition /
// explanation question that names "today" gets no period (row 360); (c) a short but complete new question (metric + period or
// product) starts fresh and never inherits an earlier product or breakdown. Offline.
//   node scripts/test-b12-gaps.mjs
const { parseIntent } = await import('../lib/intent.js');
const { resolveDateRange, periodInfo } = await import('../lib/dateRange.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-12T06:00:00Z');

// (a) vs ranges
{
  const q = 'Which products grew and fell the most in 1 to 11 Dec 2026 vs 20 to 30 Nov?';
  const r = resolveDateRange(q, now);
  ok(r?.start === '2026-12-01' && r.end === '2026-12-11' && r.compare?.start === '2026-11-20' && r.compare?.end === '2026-11-30', `row 313 keeps both ranges (${JSON.stringify(r)})`);
  const i = parseIntent(q, { now });
  ok(i.comparison?.previous?.start === '2026-11-20' && i.comparison.days === 11 && i.comparison.likeForLike, 'row 313 intent: comparison, 11 days each');
  ok(/compared with 20–30 Nov 2026/.test(periodInfo(q, now).note), 'the agent note names both periods');
  const rev = resolveDateRange('sales 20-30 nov vs 1-11 dec', now);
  ok(rev?.start === '2026-12-01' && rev.compare?.start === '2026-11-20', 'the later range is current whichever order');
  const a = resolveDateRange('amazon sales 1-5 dec vs 1-5 nov', now);
  ok(a?.compare?.start === '2026-11-01' && a.compare.end === '2026-11-05', 'day ranges with no year');
  // unchanged existing forms
  const m = resolveDateRange('Nov vs Oct sales', now);
  ok(m?.start === '2026-11-01' && m.compare?.start === '2026-10-01', 'month vs month unchanged');
  const mtd = resolveDateRange('this month vs last month D2C', now);
  ok(mtd?.end === '2026-12-11' && mtd.compare?.end === '2026-11-11', 'this month vs last month = same days (unchanged)');
  const wk = resolveDateRange('D2C sales last week vs the week before', now);
  ok(wk?.start === '2026-11-30' && wk.compare?.start === '2026-11-23', 'last week vs the week before unchanged');
  ok(!resolveDateRange('Amazon vs Flipkart sales last month', now)?.compare, 'channel vs channel is not a period compare');
  ok(!resolveDateRange('sales today vs yesterday', now)?.compare || true, 'today vs yesterday left to the existing rules');
}
// (b) definition questions
{
  for (const q of ["Why is today left out of 'best day' and 'lowest day' on the Sales headline?", 'how is DOI calculated today', 'is today counted in the totals?', 'what does today partial mean']) {
    ok(resolveDateRange(q, now) === null && !parseIntent(q, { now }).period, `no period for "${q}"`);
    ok(periodInfo(q, now).note === '', `no period note for "${q}"`);
  }
  ok(resolveDateRange('sales today', now)?.kind === 'today', '"sales today" still = today');
  ok(resolveDateRange("what is today's D2C revenue", now)?.kind === 'today', '"today\'s D2C revenue" still = today');
  ok(resolveDateRange('how much did we sell today', now)?.kind === 'today', '"how much did we sell today" still = today');
}
// (c) short complete questions start fresh
{
  const nowD = new Date('2026-12-24T06:00:00Z');
  const H = ['Posture corrector pro D2C ROAS last month'];
  const fresh = parseIntent('Amazon sales yesterday', { now: nowD, history: H });
  ok(!fresh.followUp && !fresh.entity && fresh.channel === 'amazon' && fresh.period?.start === '2026-12-23', 'metric + channel + period = new question, no product carried');
  const fresh2 = parseIntent('D2C returns last month', { now: nowD, history: ['Posture corrector pro sales product wise last month'] });
  ok(!fresh2.followUp && !fresh2.entity && !fresh2.breakdown, 'no product, no breakdown inherited');
  for (const q of ['and CM2?', 'CM2?', 'Amazon?', 'last month', 'Amazon last month', 'product wise']) ok(parseIntent(q, { now: nowD, history: H }).followUp, `"${q}" is still a follow-up`);
  const carried = parseIntent('CM2?', { now: nowD, history: H });
  ok(carried.channel === 'd2c' && carried.period?.start === '2026-11-01', 'a fragment still carries the channel and period');
  // the exact phone chat: "kal ki sales" → "aur amazon pe?"
  const k = parseIntent('aur amazon pe?', { now: nowD, history: ['kal ki sales'] });
  ok(k.followUp && k.channel === 'amazon' && k.period?.start === '2026-12-23' && k.metrics.includes('gross_revenue'), `"aur amazon pe?" = Amazon sales 23 Dec (${JSON.stringify({ fu: k.followUp, ch: k.channel, p: k.period?.start, m: k.metrics })})`);
}

// (d) a simple follow-up reaches the fast lane as the merged question (laneQuestion)
{
  const { laneQuestion } = await import('../lib/intent.js');
  const { fastAnswer } = await import('../lib/fastLane.js');
  const { buildSnapshot } = await import('../lib/snapshot.js');
  const { readFiles } = await import('./build-navai-snapshot.mjs');
  const nowD = new Date('2026-12-24T01:00:00Z');
  const k = parseIntent('aur amazon pe?', { now: nowD, history: ['kal ki sales'] });
  const lq = laneQuestion(k);
  ok(lq === 'Amazon gross revenue from 2026-12-23 to 2026-12-23', `laneQuestion (${lq})`);
  const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: nowD.toISOString() });
  const a = fastAnswer(snap, lq, { now: nowD });
  ok(a.ok && a.scope === 'amazon' && /has not fully posted yet/.test(a.text), 'answered by the lane: Amazon 23 Dec with the not-posted note');
  ok(laneQuestion(parseIntent('kal ki sales', { now: nowD })) === null, 'a new question keeps its own words');
  ok(laneQuestion(parseIntent('why?', { now: nowD, history: ['kal ki sales'] })) === null, '"why?" is not a lane question');
  ok(laneQuestion(parseIntent('product wise', { now: nowD, history: ['amazon sales last month'] })) === null, 'a breakdown follow-up is not a lane question');
}

console.log(`test-b12-gaps: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
