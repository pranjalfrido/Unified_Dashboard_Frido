// Item E2 (24 Dec 2026): internal agent instructions never reach the person; Critical / Low SKUs with no product named are
// answered company-wide (fast lane, and the agent's stock tool when the model passes "critical low stock" as a product).
// Golden phone conversation: "Critical and low SKUs" (canary 00162 sent the tool instruction as the answer).
// Pinned dashboard files at rev 9e21a951; no network, no BigQuery.
process.env.PULSE_NOW = '2026-12-24T01:00:00Z';
process.env.NAVAI_FAST = '1';
const { stripInternal, NOTHING_LEFT, isInternalLine } = await import('../lib/internalText.js');
const { inventoryProductsTool, stockCodeAnswer, isStatusOnly, INSTRUCTION } = await import('../lib/inventoryProducts.js');
const { toWhatsApp } = await import('../lib/waFormat.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };
const LEAK = /Ask the person|do not answer with the company total|INSTRUCTION|never show this text|Copy these figures/i;

// 1. the exact leaked text
const leaked = '"critical low stock": no product named. Ask the person which product they mean (do not answer with the company total).';
check('exact 00162 leak → nothing internal left, a user-facing question instead', stripInternal(leaked) === NOTHING_LEFT && !LEAK.test(stripInternal(leaked)), stripInternal(leaked));
check('leak inside a longer answer: the internal line goes, the rest stays', (() => { const t = stripInternal(`**12 SKUs are Critical**\n\n${leaked}\n\nSource: Inventory > Health`); return !LEAK.test(t) && t.startsWith('**12 SKUs are Critical**') && t.includes('Source: Inventory > Health'); })());
check('tool instruction block is dropped', !LEAK.test(stripInternal(`Stock is fine.\n\n${INSTRUCTION} no stock match for "zz". Ask which product they mean in your own words; do not answer with the company total.`)));
check('WhatsApp formatter drops it too', !LEAK.test(toWhatsApp(leaked).text), toWhatsApp(leaked).text);
// normal answers untouched
for (const t of ['**₹1.86 Cr · Gross revenue (incl. GST) · all channels · 15 Dec 2026**\n\n4 more — ask for the full list.', 'Reply \'details\' for the full answer.', 'Ask for "SKU wise" to see every SKU.', 'Which product do you mean?', '_All channels · reply "D2C only" to change_'])
  check(`normal text unchanged: ${t.slice(0, 40)}`, stripInternal(t) === t);
check('isInternalLine false for "ask for the full list"', !isInternalLine('12 more — ask for the full list.'));

// 2. stock tool
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: '2026-12-24T01:00:00Z' });
const idx = snap.inventory;
check('status phrases are recognised as "no product named"', ['critical low stock', 'Critical and low SKUs', 'low stock items', 'out of stock', 'critical'].every(isStatusOnly));
check('a product + status is still a product', !isStatusOnly('posture corrector low stock') && !isStatusOnly('arch support slippers'));
const t1 = inventoryProductsTool(idx, { products: ['critical low stock'] });
check('tool, products ["critical low stock"] → company-wide Critical / Low list', /SKUs are Critical or Low\*\*.*company-wide/.test(t1) && /^\| 1 \| FR-/m.test(t1) && !t1.includes(INSTRUCTION), t1.slice(0, 200));
const t2 = inventoryProductsTool(idx, { status: 'low' });
check('tool, status "low", no products → Low list', /SKUs are Low\*\*/.test(t2), t2.slice(0, 120));
check('restored stock answer for the status call has the list, nothing internal', (() => { const c = stockCodeAnswer({ toolTexts: [t1], question: 'Critical and low SKUs' }); return c && /SKUs are Critical or Low/.test(c) && !LEAK.test(c); })());
const t3 = inventoryProductsTool(idx, { products: ['zzqx widget'] });
check('unknown product → instruction only (no "Copy these figures" block)', t3.startsWith(INSTRUCTION) && !t3.includes('Copy these figures'), t3);
check('unknown product → nothing is restored into the answer', stockCodeAnswer({ toolTexts: [t3], question: 'zzqx widget stock' }) === null);
const t4 = inventoryProductsTool(idx, { products: ['posture corrector pro', 'zzqx widget'] });
const c4 = stockCodeAnswer({ toolTexts: [t4], question: 'posture corrector pro and zzqx widget stock' });
check('mixed: restored answer keeps the found product, drops the instruction', c4 && /posture corrector pro/i.test(c4) && !LEAK.test(c4), c4?.slice(0, 160));

// 3. golden phone conversation through the fast lane
_setSnapshotForTest(snap);
const r = await tryFastLane({ text: 'Critical and low SKUs', messages: [{ role: 'user', content: 'Critical and low SKUs' }], user: { role: 'admin', email: 'x', pages: ['*'] }, now: new Date(process.env.PULSE_NOW) });
check('"Critical and low SKUs" → fast lane, company-wide, lists SKUs', r?.text && r.meta.metric === 'critical_low_skus' && /company-wide/.test(r.text) && (r.text.match(/^\| \d+ \| FR-/gm) || []).length >= 10, r?.declined || r?.text?.slice(0, 160));
const wa = toWhatsApp(r?.text || '', { question: 'Critical and low SKUs' }).text;
check('WhatsApp version lists SKUs and has nothing internal', /FR-/.test(wa) && !LEAK.test(wa), wa.slice(0, 200));

console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
