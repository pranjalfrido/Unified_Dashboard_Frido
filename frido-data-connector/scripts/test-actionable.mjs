// Items C14 + C15 (24 Dec 2026): the most actionable finding sits right under the headline, in plain words.
// Golden chat on the pinned stock file (9e21a951): "Posture corrector pro inventory" → "KOL (12 d) and GGN (15 d) are low;
// PNQ has 139 days — consider a transfer."; "1 SKU at 0 units — 1 with no sales: X" → "Out of stock: X (no recent sales)".
// Offline.
//   node scripts/test-actionable.mjs
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { inventoryAnswer, actionLine } = await import('../lib/inventoryProducts.js');
const { toWhatsApp } = await import('../lib/waFormat.js');
const { suggestFollowUps } = await import('../lib/conversation.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: '2026-12-24T01:00:00Z' });

{
  const a = inventoryAnswer(snap.inventory, 'Posture corrector pro inventory', {});
  const L = a.text.split('\n');
  ok(L[1] === 'Orthotics Posture Corrector Pro: KOL (12 d) and GGN (15 d) are low; PNQ has 139 days — consider a transfer.', `golden: transfer line right under the headline (${L[1]})`);
  ok(/\*\*Out of stock: 1 SKU\*\* — FR-OPPC-XL-XXL1 \(no recent sales\)\./.test(a.text), 'golden: plain out-of-stock line');
  ok(!/at 0 units|with no sales:|are Live|order allocation/.test(a.text), 'no old jargon lines');
  const wa = toWhatsApp(a.text, { question: 'Posture corrector pro inventory' });
  const w = Array.isArray(wa) ? wa.join('\n') : (wa.text || String(wa));
  ok(/consider a transfer/.test(w.split('\n').slice(0, 4).join('\n')), 'WhatsApp keeps the action in its first lines');
  const fu = suggestFollowUps({ question: 'Posture corrector pro inventory', text: a.text, intent: null, recent: [], history: [], channel: 'whatsapp' });
  ok(fu.some(f => /transfer/i.test(f.label)), 'the transfer line feeds the one useful next step');
}
{
  const a = inventoryAnswer(snap.inventory, 'stock of cloud comfort slippers', {});
  ok(a.text.split('\n')[1].startsWith('Out of stock but still selling: FR-CCS-05-NB1 (1/day) — restock first'), 'restock first when an out-of-stock SKU still sells');
  ok(/DOI uses the higher planned rate, 186\/day/.test(a.text), 'plain wording for the planned rate');
}
// pure rules
{
  const L = (u, a) => [u, a];
  const r = (s, u, a, d, st, locs) => ({ s, u, a, d, st, w: 'Live', L: locs, o: 0 });
  ok(actionLine([r('A', 100, 10, 10, 'Sufficient', { PNQ: L(100, 10) })]) === null || /reorder|Running low/.test(actionLine([r('A', 100, 10, 10, 'Sufficient', { PNQ: L(100, 10) })])), 'one warehouse low, none high: no transfer');
  ok(actionLine([r('A', 9000, 10, 900, 'Excess', { PNQ: L(9000, 10) })]) === null, 'nothing to do → no line');
}

console.log(`test-actionable: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
