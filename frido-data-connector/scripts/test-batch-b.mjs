// Batch B "understand like a human" (24 Dec 2026): golden multi-turn conversations (English + Hinglish) and WhatsApp reply
// buttons. Offline: no model, no BigQuery, no network (fake Meta client, fake answer pipeline).
//   1 memory across turns (lib/intent.js parseIntent with history)     2 "Assuming: …" + "no, Amazon" (lib/conversation.js)
//   3 clarify with numbered options; "2" / "pro" / "both" / "dono"     4 answer shape: assumption under the headline
//   5 suggested next questions → WhatsApp buttons (tap = typing it), 1/2/3 text fallback; Ask page chips: src/ask/followUps.test.js
//   6 glossary / synonyms (knowledge/glossary.json via lib/normalize.js) 7 honesty: empty answer → closest valid questions
//   node scripts/test-batch-b.mjs
import { createHmac } from 'crypto';
process.env.PULSE_NOW = '2026-12-22T06:00:00Z';
const { parseIntent } = await import('../lib/intent.js');
const { normalizeText, isCorrection, GLOSSARY } = await import('../lib/normalize.js');
const { assumptionLine, withAssumption, suggestFollowUps, clarifyBlock, resolveClarifyReply, CLARIFY_HEAD } = await import('../lib/conversation.js');
const { createWhatsApp, inboundMessages, followUpButtons, followUpText, buttonTitle, FU_PREFIX } = await import('../lib/whatsapp.js');
const { contextUserTexts } = await import('../lib/chatContext.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date(process.env.PULSE_NOW);
const names = { products: [['Orthotics Posture Corrector Pro', 'Orthotics'], ['Orthotics Posture Corrector', 'Orthotics'], ['Cloud Comfort Arch Support Slippers', 'Footwear'], ['Ultimate Car Neck Rest Pillow', 'Pillows'], ['Knee Cap', 'Orthotics']].map(([sub, category]) => ({ sub, category })) };
const P = (turns) => parseIntent(turns.at(-1), { now, names, history: turns.slice(0, -1) });

// ── 1. golden multi-turn conversations: what the last turn means, given the earlier ones ──────────────────────────────────
// want: ch (channel), per (period label), m (first metric), ent (entity), why, cmp ([current, previous]), bd (breakdown)
const NOV = 'Nov 2026 (1–30)', OCT = 'Oct 2026 (1–31)', MTD = '1–21 Dec 2026', YDAY = '21 Dec 2026';
const CONVS = [
  // English
  [['revenue last month on d2c', 'same for Amazon'], { ch: 'amazon', per: NOV, m: 'gross_revenue' }],
  [['orders yesterday on amazon', 'and last year?'], { ch: 'amazon', per: '1 Jan – 31 Dec 2025', m: 'orders' }],
  [['d2c revenue this month', 'no, Amazon'], { ch: 'amazon', per: MTD, m: 'gross_revenue' }],
  [['net revenue in Nov', 'why?'], { per: NOV, m: 'net_revenue', why: true, cmp: [NOV, OCT] }],
  [['gross revenue last month', 'compare with Oct'], { per: NOV, m: 'gross_revenue', cmp: [NOV, OCT] }],
  [['PCP sales on amz last month', 'what about flipkart'], { ch: 'flipkart', per: NOV, m: 'gross_revenue', ent: 'Orthotics Posture Corrector Pro' }],
  [['RTO % last month', 'same for this month'], { per: MTD, m: 'rto_pct' }],
  [['knee cap revenue last month', 'and units?'], { per: NOV, m: 'units', ent: 'Knee Cap' }],
  [['aov this month on d2c', 'last month?'], { ch: 'd2c', per: NOV, m: 'aov' }],
  [['ad spend last 7 days', 'same for amazon'], { ch: 'amazon', per: '16–22 Dec 2026', m: 'ad_spend' }],
  [['cm2 for d2c in Nov', 'same for amazon'], { ch: 'amazon', per: NOV, m: 'cm2' }],
  [['sales last week', 'product-wise'], { per: '14–20 Dec 2026', m: 'gross_revenue', bd: 'product' }],
  [['mtd orders', 'vs last month'], { per: MTD, m: 'orders', cmp: [MTD, NOV] }],
  [['returns last month amazon', 'why so'], { ch: 'amazon', per: NOV, why: true, cmp: [NOV, OCT] }],
  [['revenue last month on d2c', 'same for Amazon', 'and orders?'], { ch: 'amazon', per: NOV, m: 'orders' }],
  [['d2c revenue this month', 'no, Amazon', 'last month?'], { ch: 'amazon', per: NOV, m: 'gross_revenue' }],
  [['knee cap revenue last month', 'same for amazon'], { ch: 'amazon', per: NOV, ent: 'Knee Cap' }],
  [['revenue this month', 'by channel'], { per: MTD, m: 'gross_revenue', bd: 'channel' }],
  [['blinkit orders last month', 'zepto?'], { ch: 'zepto', per: NOV, m: 'orders' }],
  [['d2c units last week', 'why?'], { ch: 'd2c', per: '14–20 Dec 2026', m: 'units', why: true, cmp: ['14–20 Dec 2026', '7–13 Dec 2026'] }],
  [['net revenue d2c in Nov', 'vs Oct'], { ch: 'd2c', per: NOV, m: 'net_revenue', cmp: [NOV, OCT] }],
  [['footwear revenue last month', 'same for amazon'], { ch: 'amazon', per: NOV, ent: 'Footwear' }],
  [['flipkart revenue mtd', 'no, myntra'], { ch: 'myntra', per: MTD, m: 'gross_revenue' }],
  // Hinglish
  [['kal ki sales', 'aur amazon pe?'], { ch: 'amazon', per: YDAY, m: 'gross_revenue' }],
  [['pichle mahine ka revenue d2c', 'kyu?'], { ch: 'd2c', per: NOV, m: 'gross_revenue', why: true, cmp: [NOV, OCT] }],
  [['d2c revenue this month', 'nahi, last month'], { ch: 'd2c', per: NOV, m: 'gross_revenue' }],
  [['revenue this month', 'galat, d2c'], { ch: 'd2c', per: MTD, m: 'gross_revenue' }],
  [['units sold yesterday', 'aur pichle hafte?'], { per: '14–20 Dec 2026', m: 'units' }],
  [['kal ki sales', 'aur amazon pe?', 'pichle mahine?'], { ch: 'amazon', per: NOV, m: 'gross_revenue' }],
  [['PCP ka revenue pichle mahine', 'amazon pe kitna?'], { ch: 'amazon', per: NOV, ent: 'Orthotics Posture Corrector Pro' }],
  [['cm1 for amazon last month', 'aur cm2?'], { ch: 'amazon', per: NOV, m: 'cm2' }],
  [['revenue yesterday', 'aur aaj?'], { per: '22 Dec 2026', m: 'gross_revenue' }],
  [['amazon roas last month', 'is mahine?'], { ch: 'amazon', per: MTD, m: 'roas' }],
];
for (const [turns, want] of CONVS) {
  const r = P(turns);
  const got = { ch: r.channel ?? undefined, per: r.period?.label, m: r.metrics?.[0], ent: r.entity?.name, why: r.whyChange || undefined, cmp: r.comparison ? [r.comparison.current.label, r.comparison.previous.label] : undefined, bd: r.breakdown || undefined };
  const bad = Object.entries(want).filter(([k, v]) => JSON.stringify(got[k]) !== JSON.stringify(v));
  ok(!bad.length && r.followUp, `conv ${JSON.stringify(turns)} → ${bad.map(([k, v]) => `${k}: got ${JSON.stringify(got[k])} want ${JSON.stringify(v)}`).join('; ') || 'not marked follow-up'}`);
}
// a full new question is NOT glued to the earlier one
{
  const r = P(['revenue last month on d2c', 'orders yesterday on flipkart']);
  ok(r.channel === 'flipkart' && r.period?.label === YDAY && r.metrics[0] === 'orders', 'new full question starts fresh');
}
// context after an empty answer (Batch A item 4) still feeds the conversation
{
  const msgs = [{ role: 'user', content: 'revenue on zepto in 2019' }, { role: 'assistant', content: '**No sales recorded** for Zepto in 2019.' }, { role: 'user', content: 'd2c revenue last month' }, { role: 'assistant', content: '**D2C gross revenue: ₹28.1 Cr**' }, { role: 'user', content: 'compare with Oct' }];
  const hist = contextUserTexts(msgs.slice(0, -1));
  const r = parseIntent('compare with Oct', { now, names, history: hist });
  ok(r.channel === 'd2c' && r.comparison?.previous.label === OCT, 'compare after an earlier empty answer uses the last valid question');
}

// ── 2. corrections + "Assuming: …" ────────────────────────────────────────────────────────────────────────────────────
ok(isCorrection('no, Amazon') && isCorrection('nahi last month') && isCorrection('galat, d2c') && isCorrection('not that, flipkart'), 'corrections recognised');
ok(!isCorrection('no of orders yesterday') && !isCorrection('noise cancelling headphones'), '"no of orders" is not a correction');
ok(normalizeText('no, Amazon') === 'Amazon', 'correction prefix stripped before parsing');
{
  const turns = ['revenue last month on d2c', 'same for Amazon'];
  const intent = P(turns);
  const line = assumptionLine({ question: turns[1], history: turns.slice(0, 1), intent, used: { channel: 'amazon', period: intent.period, metric: 'gross_revenue' } });
  ok(line === `_Assuming: ${NOV} · gross revenue — reply "no, D2C" (or another period) to change._`, `assumption: carried period + metric, channel said → ${line}`);
  const full = assumptionLine({ question: 'd2c gross revenue last month', history: [], intent: parseIntent('d2c gross revenue last month', { now, names }), used: { channel: 'd2c', period: { label: NOV }, metric: 'gross_revenue' } });
  ok(full === null, 'nothing assumed when the question said channel, period and metric');
  const def = assumptionLine({ question: 'revenue yesterday', history: [], intent: parseIntent('revenue yesterday', { now, names }), used: { channel: 'all', period: { label: YDAY }, metric: 'gross_revenue' } });
  ok(def?.startsWith('_Assuming: all channels') && def.includes('"no, Amazon"'), `default channel shown → ${def}`);
  const hi = assumptionLine({ question: 'kal ka revenue', history: [], intent: parseIntent('kal ka revenue', { now, names }), used: { channel: 'all', period: { label: YDAY }, metric: 'gross_revenue' } });
  ok(hi && !hi.includes(YDAY), `Hinglish "kal" counts as a period the user said → ${hi}`);
  const t = withAssumption('**Amazon gross revenue: ₹13.4 Cr** · Nov 2026\n\nUp 4% vs Oct.', line);
  ok(t.split('\n')[1] === line && withAssumption(t, line) === t, 'assumption sits under the headline, once');
}

// ── 3. clarify only when the answer would differ ──────────────────────────────────────────────────────────────────────
{
  const q = 'posture corrector revenue last month';
  const block = clarifyBlock(q, ['Orthotics Posture Corrector Pro', 'Orthotics Posture Corrector']);
  ok(block.startsWith(CLARIFY_HEAD) && block.split('\n').length === 4 && block.endsWith('3. Both'), 'two options → numbered + Both');
  const five = clarifyBlock(q, ['A', 'B', 'C', 'D', 'E']);
  ok(five.split('\n').length === 5 && five.endsWith('4. All of them'), 'max 4 numbered lines (3 options + All of them)');
  const conv = reply => resolveClarifyReply([{ role: 'user', content: q }, { role: 'assistant', content: block }, { role: 'user', content: reply }]);
  ok(conv('2')?.question === 'Orthotics Posture Corrector revenue last month', `"2" → ${conv('2')?.question}`);
  ok(conv('pro')?.question === 'Orthotics Posture Corrector Pro revenue last month', `"pro" → ${conv('pro')?.question}`);
  ok(conv('Pro.')?.picked?.[0] === 'Orthotics Posture Corrector Pro', '"Pro." (case, punctuation) works');
  ok(conv('both')?.picked?.length === 2 && conv('dono')?.picked?.length === 2 && conv('3')?.picked?.length === 2, '"both" / "dono" / "3" (= Both) pick all');
  ok(conv('posture') === null, 'a word in every option is not a pick');
  ok(conv('7') === null && conv('what is the weather') === null, 'out-of-range number / unrelated reply → not a pick');
  const rq = conv('pro').question;
  ok(parseIntent(rq, { now, names }).entity?.name === 'Orthotics Posture Corrector Pro', 'rewritten question parses to the picked product');
  ok(resolveClarifyReply([{ role: 'user', content: 'revenue' }, { role: 'assistant', content: '**Revenue ₹1 Cr**\n1. a\n2. b' }, { role: 'user', content: '2' }]) === null, 'numbered list that is not a clarification → no rewrite');
}

// ── 4/5/7. suggested next questions ─────────────────────────────────────────────────────────────────────────────────────
{
  const range = { start: '2026-11-01', end: '2026-11-30', label: NOV, kind: 'last_month' };
  const s = suggestFollowUps({ question: 'revenue last month', text: '**Gross revenue: ₹45 Cr**', meta: { metric: 'gross_revenue', scope: 'all', range } });
  ok(s.length === 3 && s[0] === `Same for ${OCT}` && s[1] === 'gross revenue by channel' && /^Why did gross revenue change\?$/.test(s[2]), `sales follow-ups → ${JSON.stringify(s)}`);
  const d = suggestFollowUps({ question: 'd2c revenue', text: '**D2C: ₹28 Cr**', meta: { metric: 'gross_revenue', scope: 'd2c', range } });
  ok(d.includes('Same for all channels'), 'channel answer offers all channels');
  const pnl = suggestFollowUps({ question: 'cm2 for PCP', text: '**CM2 10.9%**', intent: { entity: { name: 'Orthotics Posture Corrector Pro' }, channel: 'd2c', metrics: ['cm2'] }, meta: { path: 'pnl', range } });
  ok(pnl[0] === 'Same for Amazon' && pnl[1] === `Compare with ${OCT}` && pnl[2] === 'Why did CM2 change?', `P&L follow-ups → ${JSON.stringify(pnl)}`);
  const inv = suggestFollowUps({ question: 'critical skus', text: '**Critical and low SKUs: 14**', meta: { metric: 'critical_low_skus' } });
  ok(inv[0] === 'Show the full list', 'critical list offers the full list');
  const lg = suggestFollowUps({ question: 'rto last month', text: '**RTO 8.1%**', meta: { metric: 'rto_pct', range } });
  ok(lg[0] === 'RTO % by courier', `logistics offers by courier → ${lg[0]}`);
  ok(suggestFollowUps({ question: 'awb 123', text: 'found', meta: { path: 'lookup' } }).length === 0, 'record lookups: no suggestions');
  ok(suggestFollowUps({ question: 'x', text: 'You do not have access', meta: { denied: true, metric: 'cm2' } }).length === 0, 'refusals: no suggestions');
  const empty = suggestFollowUps({ question: 'zepto revenue last month', text: '**No sales recorded** on Zepto in Nov 2026.', meta: { metric: 'gross_revenue', scope: 'zepto', range } });
  ok(empty[0] === 'Same for D2C' && empty[1] === 'Same for this month' && empty[2] === 'gross revenue by channel', `honesty: empty answer → closest valid questions ${JSON.stringify(empty)}`);
  ok(suggestFollowUps({ question: 'x', text: 'y', meta: {} }).length === 0, 'no metric known → no guesses');
  ok([s, d, pnl, inv, lg, empty].every(a => a.length <= 3 && a.every(q => q.length <= 80)), 'never more than 3, each short');
}

// ── 6. glossary ─────────────────────────────────────────────────────────────────────────────────────────────────────────
ok(GLOSSARY.length >= 10, `glossary loaded (${GLOSSARY.length} aliases)`);
ok(normalizeText('PCP sales on amz last month') === 'posture corrector pro sales on amazon last month', `glossary: product + channel nickname → ${normalizeText('PCP sales on amz last month')}`);
ok(normalizeText('no of orders') === 'no of orders', '"no of orders" untouched');
ok(parseIntent('PCP sales on amz last month', { now, names }).entity?.name === 'Orthotics Posture Corrector Pro', 'glossary nickname resolves to the product');
ok(normalizeText('FR-PCP-01 stock') .includes('FR-PCP-01'), 'SKU codes keep their case and text');

// ── 5. WhatsApp: buttons, tap = typing it, 1/2/3 text fallback ────────────────────────────────────────────────────────────
{
  const fus = ['Same for Oct 2026 (1–31)', 'gross revenue by channel', 'Why did gross revenue change?'];
  const b = followUpButtons('**Revenue** ₹45 Cr', fus);
  ok(b.type === 'button' && b.action.buttons.length === 3, '3 reply buttons');
  ok(b.action.buttons.every(x => x.type === 'reply' && x.reply.title.length <= 20 && x.reply.id.startsWith(FU_PREFIX) && x.reply.id.length <= 256), 'titles ≤ 20 chars, ids fu:…');
  ok(b.action.buttons[0].reply.id === `${FU_PREFIX}${fus[0]}`, 'button id carries the full question');
  ok(buttonTitle('Same for Oct 2026 (1–31)').endsWith('…') && buttonTitle('Same for D2C') === 'Same for D2C', 'long titles cut with …, short kept');
  const dup = followUpButtons('x', ['Why did gross revenue change in Nov?', 'Why did gross revenue change in Oct?']);
  ok(new Set(dup.action.buttons.map(x => x.reply.title)).size === 2, 'duplicate cut titles made unique');
  ok(followUpText(fus) === `Ask next — reply 1, 2 or 3:\n1. ${fus[0]}\n2. ${fus[1]}\n3. ${fus[2]}`, 'text fallback lists 1/2/3');
  const tap = inboundMessages({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from: '919800000001', id: 'w1', timestamp: '1766400000', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: `${FU_PREFIX}${fus[2]}`, title: 'Why did gross reve…' } } }] } }] }] }, '1111');
  ok(tap[0]?.text === fus[2] && tap[0]?.kind === 'followup', 'tap → the full question text (not the cut title)');
}
// end-to-end through the webhook handler with a fake Meta client
const SECRET = 'test-app-secret';
const env = { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 'EAAG-test', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '40', NAVIGATOR_URL: 'https://nav.example' };
const FROM = '919800000001';
const ROWS = { '+919800000001': { email: 'a.user@myfrido.com', full_name: 'A User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'sales:shopify', 'pnl:shopify', 'pnl:amazon', 'inventory', 'logistics'] } };
let seq = 0;
const wrap = m => ({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '1111' }, contacts: [{ wa_id: FROM }], messages: [{ from: FROM, id: `wamid.b${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), ...m }] } }] }] });
const textMsg = body => wrap({ type: 'text', text: { body } });
const tapMsg = q => wrap({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: `${FU_PREFIX}${q}`, title: buttonTitle(q) } } });
function fakeReq(body, headers) { const L = {}; const req = { method: 'POST', url: '/whatsapp/webhook', headers, on(ev, fn) { (L[ev] ||= []).push(fn); return req; } }; setImmediate(() => { (L.data || []).forEach(f => f(Buffer.from(body))); (L.end || []).forEach(f => f()); }); return req; }
const fakeRes = () => { const r = { status: null, body: '', writeHead(s) { r.status = s; return r; }, end(c) { if (c) r.body += c; }, setHeader() {} }; return r; };
async function post(wa, payload) { const raw = JSON.stringify(payload); const out = await wa.handle(fakeReq(raw, { 'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}` }), fakeRes()); if (out.work) await out.work; }
function harness({ interactiveOk = true, answerImpl } = {}) {
  const sent = [], asked = [], logs = [];
  const meta = {
    text: async (to, body) => { sent.push({ type: 'text', body }); return { ok: true, status: 200 }; },
    interactive: async (to, interactive) => { sent.push({ type: 'interactive', interactive }); return interactiveOk ? { ok: true, status: 200 } : { ok: false, status: 400 }; },
  };
  const wa = createWhatsApp({ env, meta, log: l => logs.push(l), lookup: async e => ROWS[e] || null, answer: async a => { asked.push(a.messages.at(-1).content); return answerImpl ? answerImpl(a) : { text: `**Answer to: ${a.messages.at(-1).content}**\n\nOne line.`, fast: true, followUps: ['Same for Amazon', 'Compare with Oct 2026 (1–31)', 'Why did gross revenue change?'] }; } });
  return { wa, sent, asked, logs };
}
{
  const h = harness();
  await post(h.wa, textMsg('revenue last month'));
  const m = h.sent.filter(x => x.type !== 'text' || x.body !== '⏳ Checking…').at(-1);
  ok(m.type === 'interactive' && m.interactive.type === 'button' && m.interactive.body.text.includes('Answer to: revenue last month') && m.interactive.action.buttons.length === 3, 'short answer + buttons in one message');
  ok(h.logs.at(-1).buttons === 'inline', 'log notes inline buttons');
  await post(h.wa, tapMsg('Compare with Oct 2026 (1–31)'));
  ok(h.asked.at(-1) === 'Compare with Oct 2026 (1–31)', 'tap = typing the question');
  await post(h.wa, textMsg('3'));
  ok(h.asked.at(-1) === 'Why did gross revenue change?', '"3" = the 3rd suggested question');
}
{
  const h = harness({ interactiveOk: false });
  await post(h.wa, textMsg('revenue last month'));
  const t = h.sent.filter(x => x.type === 'text').at(-1);
  ok(t.body.includes('Answer to: revenue last month') && t.body.includes('Ask next — reply 1, 2 or 3:') && t.body.includes('1. Same for Amazon'), 'buttons refused by Meta → answer + numbered text list');
  ok(h.logs.at(-1).buttons === 'fallback', 'log notes the fallback');
  await post(h.wa, textMsg('1'));
  ok(h.asked.at(-1) === 'Same for Amazon', '"1" after the text list = that question');
}
{
  const long = ['**Long answer**', '', ...Array.from({ length: 28 }, (_, i) => `Point ${i + 1}: a plain sentence about the numbers here.`)].join('\n');
  const h = harness({ answerImpl: () => ({ text: long, fast: true, followUps: ['Same for Amazon'] }) });
  await post(h.wa, textMsg('long one'));
  const tail = h.sent.filter(x => x.type !== 'text' || x.body !== '⏳ Checking…').slice(-2);
  ok(tail[0].type === 'text' && tail[1].type === 'interactive' && tail[1].interactive.body.text === 'Ask next:', 'long answer: text, then a separate "Ask next:" buttons message');
}
{
  const h = harness({ answerImpl: () => ({ text: `${CLARIFY_HEAD}\n1. Orthotics Posture Corrector Pro\n2. Orthotics Posture Corrector\n3. Both`, fast: true, followUps: ['a', 'b'] }) });
  await post(h.wa, textMsg('posture corrector revenue'));
  await post(h.wa, textMsg('2'));
  ok(h.asked.at(-1) === '2', 'after a clarification, "2" goes to the pipeline as the pick (not a suggestion)');
}
{
  const h = harness({ answerImpl: () => ({ text: '**AWB 123** delivered', fast: true }) });
  await post(h.wa, textMsg('awb 123'));
  ok(h.sent.filter(x => x.type === 'interactive').length === 0 && h.logs.at(-1).buttons === null, 'no follow-ups → plain text, no buttons');
}

console.log(fails.length ? `test-batch-b: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-batch-b: ${n} checks passed (${CONVS.length + 2} golden conversations)`);
process.exit(fails.length ? 1 : 0);
