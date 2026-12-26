// Shared understanding (lib/intent.js + lib/normalize.js + lib/productMatch.js), 24 Dec 2026: loose phrasing — Hinglish,
// short forms, typos — and follow-ups ("why?", "compare with Oct", "and CM2?", "Amazon?", "last month?", "in BLR") parse to
// the same intent as the plain question. Used by the dashboard chat and WhatsApp alike. Product names come from the saved
// Nov P&L payload (fixtures/pnl-offline.mjs), as in test-pnl-lane.
//   node scripts/test-intent-loose.mjs
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { normalizeText } = await import('../lib/normalize.js');

const now = new Date(process.env.PULSE_NOW);
const nov = await runPnl({ tab: 'shopify', start: '2026-11-01', end: '2026-11-30', data: savedPayload('2026-11-01', '2026-11-30') });
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const P = (q, history = []) => parseIntent(q, { now, history, names });

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const same = (a, b, keys = ['metrics', 'channel', 'subChannel', 'level']) => keys.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])) && a.period?.start === b.period?.start && a.period?.end === b.period?.end && a.entity?.name === b.entity?.name;
const eqIntent = (loose, plain, hist = []) => { const a = P(loose, hist), b = P(plain, hist); ok(same(a, b), `"${loose}" ≈ "${plain}": got ${JSON.stringify({ m: a.metrics, c: a.channel, e: a.entity?.name, p: a.period?.label })} want ${JSON.stringify({ m: b.metrics, c: b.channel, e: b.entity?.name, p: b.period?.label })}`); };

// Hinglish
eqIntent('pichle mahine ka D2C P&L', 'D2C P&L last month');
eqIntent('is mahine ki D2C sales', 'D2C sales this month');
eqIntent('kal ki D2C sales', 'D2C sales yesterday');
eqIntent('pichle hafte ka RTO %', 'RTO % last week');
eqIntent('Amazon CM2 pichle mahine', 'Amazon CM2 last month');
eqIntent('aaj ki D2C sales', 'D2C sales today');
ok(P('RTO kyu badha').whyChange === true && P('RTO kyu badha').metrics.includes('rto_pct'), '"RTO kyu badha" = why did RTO increase');
ok(P('D2C CM2 kyun gira last month').whyChange === true && P('D2C CM2 kyun gira last month').comparison?.previous?.start === '2026-10-01', '"D2C CM2 kyun gira last month" = why did D2C CM2 fall in Nov (vs Oct)');
ok(/how much stock posture corrector pro BLR/.test(normalizeText('kitna stock hai PCP ka BLR mein')), 'Hinglish stock question normalised (SKU / warehouse case kept)');
// short forms
eqIntent('PCP D2C CM2 last month', 'Orthotics Posture Corrector Pro D2C CM2 last month');
eqIntent('pcp roas d2c last month', 'Posture corrector pro D2C ROAS last month');
ok(/daily run rate/.test(normalizeText('D2C DRR this month')), 'DRR = daily run rate');
// typos
eqIntent('D2C revnue yesterdy', 'D2C revenue yesterday');
eqIntent('D2C sles last month', 'D2C sales last month');
eqIntent('Amazon retuns % last month', 'Amazon returns % last month');
eqIntent('D2C gross magin last month', 'D2C gross margin last month');
// follow-ups
{
  const h = ['Posture corrector pro D2C ROAS last month'];
  const a = P('and CM2?', h);
  ok(a.followUp && a.metrics.includes('cm2') && a.channel === 'd2c' && a.period?.start === '2026-11-01', '"and CM2?" keeps product, channel, period');
  const b = P('Amazon?', [...h, 'and CM2?']);
  ok(b.followUp && b.channel === 'amazon' && b.metrics.includes('cm2'), '"Amazon?" switches channel, keeps metric');
  const c = P('last month?', ['D2C CM2 this month']);
  ok(c.followUp && c.metrics.includes('cm2') && c.period?.start === '2026-11-01', '"last month?" switches period, keeps metric');
  const w = P('why?', ['D2C CM2 last month']);
  ok(w.followUp && w.whyChange && w.metrics.includes('cm2') && w.comparison?.current?.start === '2026-11-01' && w.comparison?.previous?.start === '2026-10-01', '"why?" = why did D2C CM2 change in Nov vs Oct');
  const wk = P('kyu?', ['RTO % last week']);
  ok(wk.whyChange && wk.metrics.includes('rto_pct') && wk.comparison?.current?.start === '2026-12-07' && wk.comparison?.previous?.start === '2026-11-30', '"kyu?" after last week\'s RTO = why vs the week before');
  const wc = P('why?', ['D2C CM2 this month vs last month']);
  ok(wc.whyChange && wc.comparison?.previous?.start === '2026-11-01' && wc.comparison?.current?.start === '2026-12-01', '"why?" after a comparison keeps that comparison');
  const cw = P('compare with Oct', ['D2C CM2 last month']);
  ok(cw.followUp && cw.metrics.includes('cm2') && cw.comparison?.current?.start === '2026-11-01' && cw.comparison?.previous?.start === '2026-10-01' && cw.period?.start === '2026-11-01', '"compare with Oct" = Nov vs Oct, Nov stays current');
  const cl = P('vs last month', ['D2C CM2 this month']);
  ok(cl.comparison?.current?.start === '2026-12-01' && cl.comparison?.previous?.start === '2026-11-01', '"vs last month" after MTD = this month vs last month');
  const blr = P('in BLR', ['posture corrector pro inventory']);
  // 25 Dec 2026: the product stays the entity and BLR is the location (was entity = BLR, which lost the product)
  ok(blr.followUp && blr.entity?.name === 'Orthotics Posture Corrector Pro' && blr.location === 'BLR', '"in BLR" = the same stock question at BLR');
  const why2 = P('why did it go up?', ['Amazon returns % last month']);
  ok(why2.whyChange && why2.channel === 'amazon' && why2.comparison?.previous?.start === '2026-10-01', '"why did it go up?" keeps the earlier question');
  ok(!P('why?').whyChange || !P('why?').comparison, 'a "why?" with nothing before it has no comparison to invent');
  const notFollow = P('Why did Amazon CM1 change in Nov vs Oct', ['D2C CM2 last month']);
  ok(notFollow.channel === 'amazon' && notFollow.metrics.includes('cm1'), 'a full new question is not merged into the old one');
}
// plain questions unchanged by the normaliser
for (const q of ['FR-OPC-M1 stock in BLR', 'Top 10 D2C products by CM2 last month', 'D2C P&L this month vs last month', 'Which D2C products have negative CM2 last month?']) ok(normalizeText(q) === q, `plain question unchanged: ${q}`);

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-intent-loose: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-intent-loose: ${n} checks passed`);
process.exit(0);
