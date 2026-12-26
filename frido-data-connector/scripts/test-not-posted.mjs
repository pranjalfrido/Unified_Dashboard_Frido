// Item B9 (24 Dec 2026): yesterday / today totals name the channels whose data has not posted yet instead of a silently
// low total. Pinned page files of 24 Dec 00:33 UTC (scripts/fixtures: 9e21a951), where 23 Dec had no Amazon, Offline,
// Blinkit, Zepto or Instamart rows yet ("kal ki sales" said ₹1.15 Cr with no warning). Offline, no BigQuery.
//   node scripts/test-not-posted.mjs
const { notPostedChannels, notPostedNote, isRecentDay } = await import('../lib/salesTotals.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { buildGrid } = await import('../lib/salesGrid.js');
import { readFileSync } from 'fs';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-24T01:00:00Z');
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: now.toISOString() });
const head = t => (t || '').split('\n').slice(0, 3).join(' | ');

{
  const a = fastAnswer(snap, 'kal ki sales', { now });
  ok(a.ok && /Not posted yet for 23 Dec 2026: Amazon \(usually ~₹[\d.]+ L a day\)/.test(a.text), `kal ki sales names Amazon first (${head(a.text)})`);
  ok(['amazon', 'offline', 'blinkit', 'zepto', 'instamart'].every(c => a.notPosted?.includes(c)), `all 5 missing channels named (${a.notPosted})`);
  ok(!a.notPosted?.includes('d2c') && !a.notPosted?.includes('flipkart'), 'channels that posted are not named');
  ok(a.text.split('\n')[2].startsWith('Not posted yet'), 'the note sits right under the headline');
  const y = fastAnswer(snap, 'gross revenue yesterday', { now });
  ok(y.ok && /Not posted yet/.test(y.text), 'English wording too');
  const amz = fastAnswer(snap, 'amazon sales yesterday', { now });
  ok(!amz.ok || /Amazon's data for 23 Dec 2026 has not fully posted yet/.test(amz.text), `one channel: says it is not a real drop (${head(amz.text || amz.reason)})`);
  const fk = fastAnswer(snap, 'flipkart sales yesterday', { now });
  ok(fk.ok && !/posted/.test(fk.text), 'a channel that posted: no note');
  const old = fastAnswer(snap, '15th dec sales', { now });
  ok(old.ok && !/posted/.test(old.text), 'an older day: no note (only the latest 2 days can be missing)');
  const units = fastAnswer(snap, 'units sold yesterday', { now });
  ok(!units.ok || /Not posted yet/.test(units.text), 'units yesterday: same note');
}
// grid path (a day the snapshot does not hold): same rule from the grid's own days
{
  const fx = JSON.parse(readFileSync(new URL('./fixtures/sales-grid-nov-dec-2026.json', import.meta.url), 'utf8'));
  const rows = fx.rows.filter(r => !(r.date === '2026-12-23' && r.Channel === 'Amazon'));
  const grid = buildGrid(rows, { end: fx.end });
  const { sumRange } = await import('../lib/salesGrid.js');
  const list = notPostedChannels({ day: '2026-12-23', valueOf: (sc, d) => sumRange(grid, sc, d, d).rev });
  ok(list.some(x => x.scope === 'amazon'), 'grid: a missing Amazon day is found');
}
// rule details
{
  const vals = { a: [0, 50000, 50000, 50000, 50000, 50000, 50000, 50000], b: [40000, 50000, 50000, 50000, 50000, 50000, 50000, 50000], c: [0, 5000, 5000, 5000, 5000, 5000, 5000, 5000], d: [0, 0, 0, 90000, 0, 0, 90000, 0] };
  const days = ['2026-12-23', '2026-12-22', '2026-12-21', '2026-12-20', '2026-12-19', '2026-12-18', '2026-12-17', '2026-12-16'];
  const valueOf = (sc, d) => vals[sc][days.indexOf(d)] ?? 0;
  const l = notPostedChannels({ day: '2026-12-23', valueOf, scopes: ['a', 'b', 'c', 'd'] });
  ok(l.map(x => x.scope).join() === 'a', `only a usual seller with nothing today (b posted, c too small, d sells rarely): ${l.map(x => x.scope)}`);
  ok(notPostedNote([], { day: '2026-12-23' }) === null, 'nothing missing → no note');
  ok(isRecentDay('2026-12-23', now) && isRecentDay('2026-12-22', now) && !isRecentDay('2026-12-15', now), 'latest 2 days only');
}

// item E3: partly posted (15–60% of the usual day) on a completed day. Golden: canary 00162 "kal ki sales" on 24 Dec — Amazon
// ₹16.99 L against a usual ~₹35 L was not flagged; Offline ₹1.65 L (under 15%) was.
{
  const { entryKey } = await import('../lib/snapshot.js');
  const { PARTLY_SHARE } = await import('../lib/salesTotals.js');
  const s2 = { ...snap, entries: { ...snap.entries } };
  const put = (sc, v) => { const k = entryKey('gross_revenue', sc, '2026-12-23', '2026-12-23'); s2.entries[k] = { ...(s2.entries[k] || { metric: 'gross_revenue', scope: sc, start: '2026-12-23', end: '2026-12-23', source: 'pnl-data', asOf: snap.entries[entryKey('gross_revenue', 'd2c', '2026-12-23', '2026-12-23')]?.asOf }), v }; };
  put('amazon', 1699000); put('offline', 165000);
  const usualOf = sc => { const vs = []; for (let i = 16; i <= 22; i++) { const e = s2.entries[entryKey('gross_revenue', sc, `2026-12-${i}`, `2026-12-${i}`)]; if (e?.v > 0) vs.push(e.v); } return vs.reduce((a, v) => a + v, 0) / vs.length; };
  ok(1699000 / usualOf('amazon') < PARTLY_SHARE && 1699000 / usualOf('amazon') > 0.15, `fixture: Amazon is between 15% and 60% of usual (${(1699000 / usualOf('amazon')).toFixed(2)})`);
  const k = fastAnswer(s2, 'kal ki sales', { now });
  ok(k.ok && /Not posted yet for 23 Dec 2026: [^\n]*Offline \(usually ~₹[\d.]+ L a day\)/.test(k.text), `golden kal ki sales: Offline still "not posted" (${head(k.text)})`);
  ok(/Partly posted: [^\n]*Amazon \(₹16\.99 L so far, usually ~₹[\d.]+ L a day\)/.test(k.text), `golden kal ki sales: Amazon flagged partly posted with so-far and usual (${head(k.text)})`);
  ok(k.notPosted?.includes('amazon') && k.notPosted?.includes('offline'), 'both named in notPosted');
  ok(/the total will rise when they post\.$/m.test(k.text), 'one sentence ending, plural');
  const a1 = fastAnswer(s2, 'amazon sales yesterday', { now });
  ok(a1.ok && /Amazon's data for 23 Dec 2026 looks partly posted \(₹16\.99 L so far, usually ~₹[\d.]+ L a day\)/.test(a1.text), `one channel partly: says so (${head(a1.text || a1.reason)})`);
  // rule details: 59% flagged, 61% not; a day in progress (today) never "partly"
  const days = ['2026-12-23', '2026-12-22', '2026-12-21', '2026-12-20', '2026-12-19', '2026-12-18', '2026-12-17', '2026-12-16'];
  const vals = { p59: [29500, ...Array(7).fill(50000)], p61: [30500, ...Array(7).fill(50000)], z: [0, ...Array(7).fill(50000)] };
  const valueOf = (sc, d) => vals[sc][days.indexOf(d)] ?? 0;
  const l = notPostedChannels({ day: '2026-12-23', valueOf, scopes: ['p59', 'p61', 'z'] });
  ok(l.map(x => `${x.scope}:${x.partly}`).join() === 'z:false,p59:true', `59% partly, 61% fine, 0 not posted, not-posted listed first: ${l.map(x => `${x.scope}:${x.partly}`)}`);
  ok(notPostedChannels({ day: '2026-12-23', valueOf, scopes: ['p59', 'z'], partly: false }).map(x => x.scope).join() === 'z', 'partly:false (today) → only the not-posted rule');
  const only = notPostedNote([{ scope: 'amazon', value: 1699000, usual: 3500000, partly: true }], { day: '2026-12-23' });
  ok(/^Partly posted for 23 Dec 2026: Amazon \(₹16\.99 L so far, usually ~₹35(\.00)? L a day\) — the total will rise when it posts\.$/.test(only), `only partly: own date, singular (${only})`);
  const todayNow = new Date('2026-12-23T08:00:00Z');
  const t2 = fastAnswer(s2, 'aaj ki sales', { now: todayNow });
  ok(!t2.ok || !/Partly posted/.test(t2.text), `today (day in progress): never "partly posted" (${head(t2.text || t2.reason)})`);
}

console.log(fails.length ? `test-not-posted: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-not-posted: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
