// Hotfix 24 Dec 2026 (live 00158-his): context carry is topic-aware, and the "Assuming" line names only filters that were applied.
// The exact phone chat: "This month pnl of amazon" → "Posture corrector pro inventory" showed Amazon · 1–23 Dec on a stock answer.
// Offline: pinned snapshot (scripts/fixtures/pin.mjs), no model, no BigQuery.
//   node scripts/test-context-hotfix.mjs
import { readFileSync } from 'fs';
process.env.PULSE_NOW = '2026-12-24T06:00:00Z';
process.env.NAVAI_FAST = '1';
const { parseIntent, topicOf } = await import('../lib/intent.js');
const { assumptionLine, withAssumption } = await import('../lib/conversation.js');
const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { PIN } = await import('./fixtures/pin.mjs');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date(process.env.PULSE_NOW);
const names = { products: [['Orthotics Posture Corrector Pro', 'Orthotics'], ['Orthotics Posture Corrector', 'Orthotics'], ['Cloud Comfort Arch Support Slippers', 'Footwear'], ['Knee Cap', 'Orthotics']].map(([sub, category]) => ({ sub, category })) };
const P = turns => parseIntent(turns.at(-1), { now, names, history: turns.slice(0, -1) });

// 1. the phone chat: P&L → inventory resets channel + period; the product named in the stock question stays
{
  const r = P(['This month pnl of amazon', 'Posture corrector pro inventory']);
  ok(r.channel === null && !r.channels.length && r.period === null && r.comparison === null, `stock question carries no channel / period (got ${r.channel} · ${r.period?.label})`);
  ok(r.entity?.name === 'Orthotics Posture Corrector Pro' && r.metrics[0] === 'stock' && !r.followUp, 'stock of the named product, not a follow-up');
}
// 2. inventory never takes a carried channel / period, in any wording
for (const turns of [['amazon revenue last month', 'stock of PCP'], ['revenue yesterday on amazon', 'DOI of slippers'], ['d2c cm2 this month', 'inventory?'], ['flipkart units last week', 'and stock?'], ['amazon revenue last month', 'stock of PCP', 'and DOI?']]) {
  const r = P(turns);
  ok(r.channel === null && r.period === null, `${JSON.stringify(turns)} → no channel / period (got ${r.channel} · ${r.period?.label})`);
}
// … but a product named earlier still carries into a stock follow-up ("PCP revenue" → "and stock?")
{
  const r = P(['PCP revenue last month on amazon', 'and stock?']);
  ok(r.entity?.name === 'Orthotics Posture Corrector Pro' && r.metrics[0] === 'stock' && r.channel === null && r.period === null, 'product carries into stock; channel + period do not');
}
// 3. topic change resets: sales / P&L → logistics, logistics → P&L
{
  const a = P(['d2c cm2 this month', 'RTO % last month']);
  ok(a.channel === null && a.period?.label === 'Nov 2026 (1–30)' && a.metrics[0] === 'rto_pct' && !a.followUp, 'P&L → logistics: D2C not carried, own period kept');
  const b = P(['amazon revenue last month', 'rto %']);
  ok(b.channel === null && b.period === null, 'sales → logistics: Amazon + last month not carried');
  const c = P(['rto % last month on bluedart', 'cm2?']);
  ok(c.metrics[0] === 'cm2' && c.period === null && c.channel === null, 'logistics → P&L: nothing carried');
  ok(topicOf({ metrics: ['cm2'] }) === 'money' && topicOf({ metrics: ['gross_revenue'] }) === 'money' && topicOf({ metrics: ['rto_pct'] }) === 'logistics' && topicOf({ metrics: ['doi'] }) === 'inventory', 'topics: money / logistics / inventory');
}
// 4. same topic still carries (sales ↔ P&L are one topic: both have channel + period)
{
  ok(P(['revenue last month on d2c', 'same for Amazon']).period?.label === 'Nov 2026 (1–30)', 'same topic: period carries');
  const r = P(['revenue last month on d2c', 'and cm2?']);
  ok(r.channel === 'd2c' && r.period?.label === 'Nov 2026 (1–30)' && r.metrics[0] === 'cm2', 'sales → P&L keeps D2C + last month');
  ok(P(['rto last month', 'same for amazon']).channel === 'amazon', 'logistics follow-up still carries');
  ok(P(['cm1 for amazon last month', 'aur cm2?']).channel === 'amazon', 'Hinglish P&L follow-up still carries');
}
// 5. the Assuming line names only applied filters — the fast lane's stock answer applies none
{
  const used = { channel: null, period: null, metric: 'inventory_product' };   // what server.js sets after a fast-lane stock answer
  const r = P(['This month pnl of amazon', 'Posture corrector pro inventory']);
  ok(assumptionLine({ question: 'Posture corrector pro inventory', history: ['This month pnl of amazon'], intent: { ...r, channel: 'amazon', period: { label: '1–23 Dec 2026' } }, used }) === null, 'no Assuming line on a stock answer, even if the parse had carried Amazon');
  ok(assumptionLine({ question: 'revenue', history: [], intent: { channel: 'amazon', period: { label: 'x' }, metrics: ['gross_revenue'] }, used: {} }) === null, 'nothing applied → no line (intent alone never makes one)');
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/if \(!isEmptyAnswer\(text\) && conv\.used\) text = withAssumption/.test(src), 'server adds the line only when a lane recorded what it applied');
}
// 6. the real fast-lane stock answer for the phone chat, on the pinned snapshot: answered as stock, no channel / period in it
{
  _setSnapshotForTest(buildSnapshot(readFiles({ rev: PIN }), { builtAt: '2026-12-19T15:00:00Z' }));
  const messages = [{ role: 'user', content: 'This month pnl of amazon' }, { role: 'assistant', content: '**Amazon P&L · 1–23 Dec 2026**\n\nNet revenue ₹9.1 Cr · CM2 32.6%' }, { role: 'user', content: 'Posture corrector pro inventory' }];
  const a = await tryFastLane({ text: messages.at(-1).content, messages, user: { access: { isAdmin: true, tabs: [] } }, now: new Date('2026-12-19T15:00:00Z'), noRouter: true });
  ok(a?.text && /posture corrector pro/i.test(a.text.split('\n')[0]) && a.meta.metric.startsWith('inventory_'), `stock answer for the product (${(a?.text || a?.declined || '').split('\n')[0]})`);
  ok(a?.text && !/amazon|1–23 Dec/i.test(a.text), 'no Amazon / P&L period anywhere in the stock answer');
  const shown = withAssumption(a?.text || '', assumptionLine({ question: messages.at(-1).content, history: [messages[0].content], intent: P([messages[0].content, messages[2].content]), used: { channel: null, period: a?.meta?.range || null, metric: a?.meta?.metric } }));
  ok(!/ · reply ".+" to change_/.test(shown), 'final text has no assumption line');
}

console.log(fails.length ? `test-context-hotfix: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-context-hotfix: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
