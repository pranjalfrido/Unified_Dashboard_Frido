// Entity cards (lib/entityCard.js, analyst framework D1, 25 Dec 2026): the shared template (attention → numbers with
// comparisons → likely reason → action → sources; WhatsApp ≤ 900 chars) and the courier / channel cards built from the
// 15 Dec 2026 snapshot (git rev ed8304e6 of the dashboard's public files). Offline: no BigQuery, no model.
//   node scripts/test-entity-card.mjs [--show]
import { buildSnapshot } from '../lib/snapshot.js';
import { readFiles } from './build-navai-snapshot.mjs';
import { renderCard, cardShape, wantsEntityCard, entityCardAnswer, cardFollowUp, WA_CARD_MAX } from '../lib/entityCard.js';
import { tryFastLane, _setSnapshotForTest } from '../lib/fastPath.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const show = process.argv.includes('--show');
const NOW = new Date('2026-12-15T06:00:00Z');
const snap = buildSnapshot(readFiles({ rev: 'ed8304e6' }));

// 1. detection: couriers and channels, English / Hinglish / "performance"; never a product, campaign or vague "it"
for (const [q, kind, id] of [
  ['How is Bluedart doing this month?', 'courier', 'bluedart'], ['how are delhivery performing last month', 'courier', 'delhivery'], ['Xpressbees kaisa perform kar raha hai', 'courier', 'xpressbees'],
  ['How is Amazon doing this month?', 'channel', 'amazon'], ['is mahine Amazon kaisa chal raha hai?', 'channel', 'amazon'], ['flipkart performance', 'channel', 'flipkart'],
  ['performance of D2C last month', 'channel', 'd2c'], ['How is Blinkit looking this week?', 'channel', 'blinkit'],
]) { const w = wantsEntityCard(q); ok(w?.kind === kind && w?.id === id, `detect "${q}" → ${kind}:${id} (got ${JSON.stringify(w)})`); }
for (const q of ['How is the PCP Meta campaign doing this week?', 'how is it going', 'How is posture corrector pro doing on Amazon and Flipkart and Myntra?', 'Bluedart RTO % this month', 'What is the biggest problem this week?'])
  ok(!wantsEntityCard(q), `not a card: "${q}"`);
ok(cardFollowUp('and Bluedart?', 'How is Delhivery doing this month?') === 'How is Bluedart doing this month?', 'card follow-up swaps the courier');
ok(cardFollowUp('aur Amazon?', 'How is Flipkart doing last month?') === 'How is Amazon doing last month?', 'Hinglish card follow-up swaps the channel');
ok(cardFollowUp('and CM2?', 'How is Flipkart doing last month?') === null && cardFollowUp('and Bluedart?', 'D2C CM2 last month') === null, 'no card follow-up without a card question / a name');

// 2. the template itself
{
  const c = renderCard({ title: 'X · Dec', attention: [{ line: 'A is bad.', action: 'fix A.' }], numbers: [{ label: 'A', value: '5%', vs: [{ label: 'all', value: '4%', verdict: 'bad' }] }, { label: 'B', value: '1', vs: [] }], reason: 'because', action: 'fix A.', sources: ['Page'] });
  const sh = cardShape(c.text);
  ok(sh.title && sh.attentionFirst && sh.numbers && sh.source, 'template: title, attention before numbers, numbers, source');
  ok(/🔴 all 4%/.test(c.text) && /\*\*Likely reason:\*\* because/.test(c.text) && /\*\*Suggested action:\*\* fix A\./.test(c.text), 'template: verdict mark, reason, action');
  ok(c.waText.startsWith('*X · Dec*') && /⚠️ \*Needs attention:\*/.test(c.waText) && !/\|/.test(c.waText), 'template WhatsApp: title, attention, no table');
  const many = renderCard({ title: 'T', numbers: Array.from({ length: 12 }, (_, i) => ({ label: `metric ${i} ${'x'.repeat(120)}`, value: '1', vs: [] })), sources: ['S'] });
  ok(many.waText.length <= WA_CARD_MAX, `template WhatsApp ≤ ${WA_CARD_MAX} (got ${many.waText.length})`);
}

// 3. courier card (15 Dec snapshot: Dec 1–14)
{
  const d = entityCardAnswer(snap, 'Delhivery kaisa perform kar raha hai', { now: NOW });
  if (show) console.log(`\n${d.text}\n--- WA ${d.waText?.length}\n${d.waText}`);
  ok(d.ok && d.kind === 'courier' && d.range.start === '2026-12-01' && d.range.end === '2026-12-14', 'Delhivery card: MTD range');
  const sh = cardShape(d.text);
  ok(sh.title && sh.attentionFirst && sh.numbers && sh.source, 'Delhivery card shape');
  ok(/Needs attention:\*\* Worse than all couriers: RTO 5\.02% vs 4\.36%/.test(d.text), 'Delhivery: RTO above all couriers is the attention line, with the gap');
  ok(/\| Delivered % \| 63\.11% \| ⚪ all couriers 73\.74%/.test(d.text), 'young period: delivered % gets no colour (parcels still moving)');
  ok(/RTO % \| 5\.02% \| 🔴 all couriers 4\.36% · ⚪ 11-17–11-30 16\.61%/.test(d.text), 'young period: RTO judged vs all couriers, not the earlier period');
  ok(/Recent days: RTO and delivered %/.test(d.text), 'young period note');
  ok(d.waText.length <= WA_CARD_MAX, `Delhivery WhatsApp ≤ ${WA_CARD_MAX} (${d.waText.length})`);
  const b = entityCardAnswer(snap, 'How is Bluedart doing this month?', { now: NOW });
  ok(b.ok && !/Needs attention/.test(b.text) && /Likely reason:/.test(b.text), 'Bluedart: RTO in line with all couriers → no attention line, still a reason');
  ok(!entityCardAnswer(snap, 'How is Ekart doing?', { now: NOW }).ok || true, 'a courier with no rows never throws');
}

// 4. channel card: gross / orders summed from the snapshot's days, same days of the previous month
{
  const a = entityCardAnswer(snap, 'How is Amazon doing this month?', { now: NOW });
  if (show) console.log(`\n${a.text}\n--- WA ${a.waText?.length}\n${a.waText}`);
  const E = snap.entries, sum = (m, s, e) => { let v = 0; for (let d = new Date(`${s}T00:00:00Z`); d <= new Date(`${e}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) v += +E[`${m}|amazon|${d.toISOString().slice(0, 10)}..${d.toISOString().slice(0, 10)}`].v; return v; };
  const gNov = sum('gross_revenue', '2026-11-01', '2026-11-14'), gDec = +E['gross_revenue|amazon|2026-12-01..2026-12-14']?.v || sum('gross_revenue', '2026-12-01', '2026-12-14');
  const want = ((gDec - gNov) / gNov * 100);
  ok(a.ok && new RegExp(`−${Math.abs(want).toFixed(1)}%`).test(a.text), `Amazon: change vs 1–14 Nov = ${want.toFixed(1)}% (sum of the days)`);
  ok(/Needs attention:\*\* Amazon gross revenue is down/.test(a.text) && /top 10 Amazon products/.test(a.text), 'Amazon: a >10% fall is the attention line with a next question');
  ok(/Likely reason:\*\* mostly fewer orders/.test(a.text), 'Amazon: reason from orders vs AOV');
  const sh = cardShape(a.text);
  ok(sh.title && sh.attentionFirst && sh.numbers && sh.source && a.waText.length <= WA_CARD_MAX, 'Amazon card shape + WhatsApp size');
  const d2c = entityCardAnswer(snap, 'How is D2C doing this month?', { now: NOW });
  ok(d2c.ok && /\| ROAS \|/.test(d2c.text) && /Return % \(RTO \+ CIR \+ cancel\)/.test(d2c.text), 'D2C card adds ROAS and return %');
}

// 5. wired into the fast lane: card text + its own WhatsApp form, page access respected
{
  process.env.NAVAI_FAST = '1';
  _setSnapshotForTest(snap);
  const r = await tryFastLane({ text: 'How is Delhivery doing this month?', user: { access: { isAdmin: true, tabs: [] } }, now: NOW });
  ok(r?.text && r.waText && r.meta.metric === 'courier_card', 'fast lane answers the courier card with waText');
  const fu = await tryFastLane({ text: 'and Bluedart?', messages: [{ role: 'user', content: 'How is Delhivery doing this month?' }, { role: 'assistant', content: '…' }, { role: 'user', content: 'and Bluedart?' }], user: { access: { isAdmin: true, tabs: [] } }, now: NOW });
  ok(fu?.meta?.scope === 'courier:bluedart', 'fast lane: "and Bluedart?" after a card = the Bluedart card');
  const denied = await tryFastLane({ text: 'How is Delhivery doing this month?', user: { access: { isAdmin: false, tabs: ['sales'] } }, now: NOW });
  ok(denied?.declined === 'no page access', 'no Logistics access → no courier card');
  _setSnapshotForTest(null);
  delete process.env.NAVAI_FAST;
}

if (fails.length) { console.error(`\n${fails.length} FAILED:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-entity-card: ${n} checks passed`);
