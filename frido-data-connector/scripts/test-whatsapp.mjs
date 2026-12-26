// NavAI on WhatsApp (lib/whatsapp.js, waFormat.js, waAccess.js, waState.js): mocked Meta payloads, a fake Meta client and a
// fake chat pipeline. No network, no database.
//   node scripts/test-whatsapp.mjs
import { createHmac } from 'crypto';
import { readFileSync } from 'fs';
import { createWhatsApp, signatureOk, inboundMessages, captureRes, CHECKING, NON_TEXT, RESET_DONE } from '../lib/whatsapp.js';
import { toWhatsApp, deepLink, indianRupees, menuMessage, QUICK, MAX_CHARS } from '../lib/waFormat.js';
import { toE164, maskPhone, personFrom, asksPnl, hasPnl, lookupNumber, NOT_AUTHORISED, NO_PNL, NO_NAVAI } from '../lib/waAccess.js';
import { createStore } from '../lib/waState.js';
import { parseQuestion } from '../lib/fastLane.js';
import { parseIntent } from '../lib/intent.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

const SECRET = 'test-app-secret', VERIFY = 'test-verify-token', TOKEN = 'EAAG-test-token-should-never-be-logged';
const env = { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: VERIFY, WA_ACCESS_TOKEN: TOKEN, WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '40', NAVIGATOR_URL: 'https://nav.example' };
const ALLOWED = '919800000001', NOPNL = '919800000002', DISABLED = '919800000003', NONAVAI = '919800000004', UNKNOWN = '919899999999';
const ROWS = {
  '+919800000001': { email: 'a.user@myfrido.com', full_name: 'A User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'sales:shopify', 'pnl:shopify', 'pnl:amazon', 'inventory', 'logistics'] },
  '+919800000002': { email: 'b.user@myfrido.com', full_name: 'B User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'sales:shopify', 'inventory', 'pnl:product-cost:domestic'] },
  '+919800000003': { email: 'c.user@myfrido.com', full_name: 'C User', enabled: false, is_active: true, is_admin: false, tabs: ['ask', 'pnl:shopify'] },
  '+919800000004': { email: 'd.user@myfrido.com', full_name: 'D User', enabled: true, is_active: true, is_admin: false, tabs: ['sales:shopify'] },
};

const TABLE_ANSWER = [
  '**Critical and low SKUs: 14** · stock as of 22 Dec 17:14 IST.',
  '',
  '| SKU | Product | Units | DOI |',
  '| --- | --- | ---: | ---: |',
  ...Array.from({ length: 9 }, (_, i) => `| FR-X-${i} | Product ${i} | ${(i + 1) * 100} | ${i + 1} |`),
  '| **Total** | | **4,500** | |',
  '',
  'Most are in the Footwear category.',
  '',
  'Source: Inventory > Health (Regular warehouses, 7-day avg sale 15–21 Dec) · stock as of 22 Dec 17:14 IST.',
].join('\n');

function harness({ answerImpl, now } = {}) {
  const sent = [], logs = [], asked = [];
  const meta = {
    text: async (to, body) => { sent.push({ to, type: 'text', body }); return { ok: true, status: 200 }; },
    interactive: async (to, interactive) => { sent.push({ to, type: 'interactive', interactive }); return { ok: true, status: 200 }; },
  };
  const wa = createWhatsApp({
    env, meta, now, log: l => logs.push(l),
    lookup: async e164 => ROWS[e164] || null,
    answer: async (a) => { asked.push(a); return answerImpl ? answerImpl(a) : { text: `**Answer to: ${a.messages.at(-1).content}**\n\nOne line.\n\nSource: Sales page · D2C`, fast: true }; },
  });
  return { wa, sent, logs, asked };
}
let idSeq = 0;
const textMsg = (from, body, id = `wamid.${++idSeq}`) => ({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '1111' }, contacts: [{ wa_id: from }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
const listReply = (from, rid) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from, id: `wamid.${++idSeq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: rid, title: QUICK[rid]?.title } } }] } }] }] });
const statusCb = { entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, statuses: [{ id: 'wamid.x', status: 'delivered', recipient_id: ALLOWED }] } }] }] };

// fake HTTP req / res
function fakeReq(method, url, body, headers = {}) {
  const listeners = {};
  const req = { method, url, headers, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req; } };
  setImmediate(() => { if (body != null) (listeners.data || []).forEach(f => f(Buffer.from(body))); (listeners.end || []).forEach(f => f()); });
  return req;
}
function fakeRes() {
  const r = { status: null, body: '', writeHead(s) { r.status = s; return r; }, end(c) { if (c) r.body += c; r.ended = true; }, setHeader() {} };
  return r;
}
const sign = raw => `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}`;
async function post(wa, payload, { signature } = {}) {
  const raw = JSON.stringify(payload);
  const res = fakeRes();
  const out = await wa.handle(fakeReq('POST', '/whatsapp/webhook', raw, { 'x-hub-signature-256': signature === undefined ? sign(raw) : signature }), res);
  if (out.work) await out.work;
  return { res, out };
}

// ── 1. verify (GET) ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { wa } = harness();
  let res = fakeRes();
  await wa.handle(fakeReq('GET', `/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=1158201444`, null), res);
  ok(res.status === 200 && res.body === '1158201444', 'GET verify: right token echoes the challenge');
  res = fakeRes();
  await wa.handle(fakeReq('GET', '/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1158201444', null), res);
  ok(res.status === 403 && !res.body, 'GET verify: wrong token → 403');
}
// ── 2. signature ─────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const raw = Buffer.from('{"a":1}');
  ok(signatureOk(raw, sign(raw), SECRET), 'signature: valid');
  ok(!signatureOk(raw, sign(Buffer.from('{"a":2}')), SECRET) && !signatureOk(raw, 'sha256=00', SECRET) && !signatureOk(raw, undefined, SECRET) && !signatureOk(raw, sign(raw), ''), 'signature: wrong body / malformed / missing / no secret → invalid');
  const h = harness();
  const bad = await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'), { signature: 'sha256=' + '0'.repeat(64) });
  ok(bad.res.status === 401 && !bad.out.work && h.asked.length === 0 && h.sent.length === 0, 'POST bad signature → 401, nothing processed or sent');
  ok(h.logs.some(l => l.status === 'bad_signature'), 'bad signature logged');
  const good = await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  ok(good.res.status === 200 && good.res.body === 'EVENT_RECEIVED' && h.asked.length === 1, 'POST valid signature → 200 at once, then processed');
  // the 200 goes out BEFORE the answer is ready: handle() returns with the response ended while the answer is still pending
  // (Meta retries a webhook that is slow to answer; Cloud Run keeps CPU after the response: cpu-throttling=false)
  let release; const gate = new Promise(r => { release = r; });
  const slow = harness({ answerImpl: async () => { await gate; return { text: 'late answer', fast: false }; } });
  const sraw = JSON.stringify(textMsg(ALLOWED, 'Gross revenue yesterday')); const sres = fakeRes();
  const sout = await slow.wa.handle(fakeReq('POST', '/whatsapp/webhook', sraw, { 'x-hub-signature-256': sign(sraw) }), sres);
  ok(sres.status === 200 && sres.ended && sout.work && slow.sent.length === 0, 'POST → 200 sent while the answer is still being worked out');
  release(); await sout.work;
  ok(slow.sent.some(s => String(s.body || '').includes('late answer')), 'the held answer is sent afterwards in the background');
  const noSecret = createWhatsApp({ env: { ...env, WA_APP_SECRET: '' }, meta: {}, lookup: async () => null, answer: async () => ({}) });
  const r3 = fakeRes(); await noSecret.handle(fakeReq('POST', '/whatsapp/webhook', '{}', {}), r3);
  ok(r3.status === 503, 'POST without WA_APP_SECRET configured → 503');
}
// ── 3. access ────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const h = harness();
  await post(h.wa, textMsg(UNKNOWN, 'D2C P&L last month'));
  ok(h.sent.length === 1 && h.sent[0].body === NOT_AUTHORISED && h.asked.length === 0, 'unknown number → "Not authorised…" only, no answer');
  await post(h.wa, textMsg(DISABLED, 'Gross revenue yesterday'));
  ok(h.sent.at(-1).body === NOT_AUTHORISED && h.asked.length === 0, 'disabled number → same reply, no answer');
  await post(h.wa, textMsg(NONAVAI, 'Gross revenue yesterday'));
  ok(h.sent.at(-1).body === NO_NAVAI && h.asked.length === 0, 'number of a user without NavAI (no "ask" tab) → no answer');
  await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  const a = h.asked.at(-1);
  ok(a.user.email === 'a.user@myfrido.com' && a.user.role === 'analyst' && a.access.isAdmin === false && a.access.tabs.includes('pnl:shopify'), 'allowed number → pipeline gets that user and their dashboard access');
  ok(h.sent.at(-1).body.startsWith('*Answer to: Gross revenue yesterday*'), 'allowed number → answer sent, headline bold');
  // P&L blocked for a non-P&L user (Product Cost access is not P&L access), incl. a short follow-up
  await post(h.wa, textMsg(NOPNL, 'What is the D2C CM2 last month?'));
  ok(h.sent.at(-1).body === NO_PNL && h.asked.length === 1, 'non-P&L user: P&L question → "You don\'t have access to P&L.", no answer');
  for (const q of ['COGS % for Amazon', 'gross margin this month', 'Full D2C P&L']) { await post(h.wa, textMsg(NOPNL, q)); ok(h.sent.at(-1).body === NO_PNL, `non-P&L user blocked: ${q}`); }
  await post(h.wa, textMsg(NOPNL, 'Gross revenue yesterday'));
  ok(h.asked.length === 2 && h.asked.at(-1).user.email === 'b.user@myfrido.com', 'non-P&L user: a sales question is answered');
  ok(asksPnl('Amazon?', ['Footwear CM1 last month']) && !asksPnl('Amazon?', ['Gross revenue yesterday']) && !asksPnl('ROAS last month'), 'P&L follow-up detection (short follow-up carries the subject; ROAS is Ads)');
  ok(hasPnl({ isAdmin: true, tabs: [] }) && hasPnl({ isAdmin: false, tabs: ['pnl:amazon'] }) && !hasPnl({ isAdmin: false, tabs: ['pnl:product-cost:domestic'] }), 'hasPnl = the dashboard\'s Channel-wise P&L rule');
  ok(personFrom(null).reply === NOT_AUTHORISED && personFrom({ ...ROWS['+919800000001'], is_active: false }).reply === NOT_AUTHORISED, 'inactive Navigator user → not authorised');
  ok(personFrom({ email: 'suraj.s@myfrido.com', enabled: true, is_active: true, tabs: [] }).ok, 'NavAI owners need no "ask" tab (same as api/pulse.js)');
  let sql = '';
  await lookupNumber('+919800000001', async s => { sql = s; return []; });
  ok(sql === "SELECT * FROM public.navai_whatsapp_lookup('+919800000001')", 'lookup: one call of the lookup function');
  ok((await lookupNumber("+91'; drop table x;--", async () => { throw new Error('should not run'); })) === null, 'lookup: anything but +digits never reaches SQL');
  ok(toE164('919800000001') === '+919800000001' && toE164('abc') === null && maskPhone('+919800000001') === '+91******0001', 'E.164 + masking');
}
// ── 4. follow-up context, reset, duplicates, status callbacks ──────────────────────────────────────────────────────────────
{
  const h = harness();
  await post(h.wa, textMsg(ALLOWED, 'Posture corrector pro D2C ROAS last month'));
  await post(h.wa, textMsg(ALLOWED, 'and CM2?'));
  await post(h.wa, textMsg(ALLOWED, 'Amazon?'));
  const m3 = h.asked.at(-1).messages;
  ok(m3.length === 5 && m3[0].content === 'Posture corrector pro D2C ROAS last month' && m3[1].role === 'assistant' && m3[2].content === 'and CM2?' && m3[4].content === 'Amazon?', 'follow-ups carry the number\'s own chat (Q, A, Q, A, Q)');
  await post(h.wa, textMsg(NOPNL, 'insoles inventory'));
  ok(h.asked.at(-1).messages.length === 1, 'another number has its own (empty) context');
  await post(h.wa, textMsg(ALLOWED, 'reset'));
  ok(h.sent.at(-1).body === RESET_DONE, 'reset → new chat');
  await post(h.wa, textMsg(ALLOWED, 'in BLR'));
  ok(h.asked.at(-1).messages.length === 1, 'after reset the context is empty');
  const before = h.asked.length;
  const dup = textMsg(ALLOWED, 'Gross revenue yesterday', 'wamid.DUP');
  await post(h.wa, dup); await post(h.wa, dup);
  ok(h.asked.length === before + 1 && h.logs.some(l => l.status === 'duplicate'), 'duplicate message id → answered once');
  const s0 = h.sent.length;
  const st = await post(h.wa, statusCb);
  ok(st.res.status === 200 && h.sent.length === s0 && h.asked.length === before + 1, 'status callbacks → 200, ignored');
  const other = textMsg(ALLOWED, 'x'); other.entry[0].changes[0].value.metadata.phone_number_id = '9999';
  await post(h.wa, other);
  ok(h.sent.length === s0, 'messages for another phone number id are ignored');
  const old = textMsg(ALLOWED, 'Gross revenue yesterday'); old.entry[0].changes[0].value.messages[0].timestamp = String(Math.floor(Date.now() / 1000) - 3600);
  await post(h.wa, old);
  ok(h.sent.length === s0 && h.logs.some(l => l.status === 'stale'), 'a re-delivered message older than 15 min is not answered');
  const img = textMsg(ALLOWED, ''); img.entry[0].changes[0].value.messages[0] = { from: ALLOWED, id: 'wamid.img', timestamp: String(Math.floor(Date.now() / 1000)), type: 'image', image: { id: 'm1' } };
  await post(h.wa, img);
  ok(h.sent.at(-1).body === NON_TEXT, 'non-text message → "send your question as text"');
}
// ── 5. rate limit ────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const h = harness();
  for (let i = 0; i < 31; i++) await post(h.wa, textMsg(ALLOWED, `Gross revenue yesterday ${i}`));
  ok(h.asked.length === 30 && /reached 30 questions this hour\. Try again in \d+ min\./.test(h.sent.at(-1).body), 'rate limit: 30 per hour per number, then a clear message');
  await post(h.wa, textMsg(NOPNL, 'Gross revenue yesterday'));
  ok(h.asked.length === 31, 'rate limit is per number');
  let t = 0; const s = createStore({ now: () => t, perHour: 2 });
  s.take('a'); s.take('a'); const r = s.take('a'); t = 3600 * 1000 + 1; const r2 = s.take('a');
  ok(!r.ok && r2.ok, 'rate limit window rolls after an hour');
}
// ── 6. "⏳ Checking…" ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const fast = harness();
  await post(fast.wa, textMsg(ALLOWED, 'RTO % this month'));
  ok(!fast.sent.some(s => s.body === CHECKING) && fast.sent.length === 1, 'fast answer → replied directly, no "Checking…"');
  const slow = harness({ answerImpl: async a => { await new Promise(r => setTimeout(r, 120)); return { text: `**Slow answer**\n\nSource: Sales page`, fast: false }; } });
  await post(slow.wa, textMsg(ALLOWED, 'Why did D2C revenue drop last week?'));
  ok(slow.sent.length === 2 && slow.sent[0].body === CHECKING && slow.sent[1].body.startsWith('*Slow answer*'), 'slow answer → "⏳ Checking…" first, then the answer');
  ok(slow.logs.at(-1).lane === 'agent' && slow.logs.at(-1).checking === true && fast.logs.at(-1).lane === 'lane', 'log has lane + whether "Checking…" went out');
  const err = harness({ answerImpl: async () => ({ error: 'status 502' }) });
  await post(err.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  ok(/couldn't answer that right now/.test(err.sent.at(-1).body), 'pipeline error → short apology, no raw error');
}
// ── 7. format ────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const w = toWhatsApp(TABLE_ANSWER, { baseUrl: 'https://nav.example' });
  const L = w.text.split('\n');
  ok(L[0] === '*Critical and low SKUs: 14 · stock as of 22 Dec 17:14 IST*', `headline bold first (${L[0]})`);
  ok(!/\|/.test(w.text) && !/\*\*/.test(w.text), 'no markdown tables or ** left');
  ok(L.filter(l => /^\d\. FR-X-/.test(l)).length === 5 && w.text.includes('1. FR-X-0 — Product 0 · 100 · 1') && w.text.includes("+4 more — reply 'more'") && w.more.length === 4, 'ranked list → title + top 5 "1. Name — v · v" + "+N more — reply \'more\'" (rest kept for "more")');
  ok(w.text.includes('_SKU — Product · Units · DOI_') && !/Units \d/.test(w.text), 'list title before its lines; no "Header value" pairs in rows');
  ok(/\*Total — 4,500\*/.test(w.text), 'table Total row kept as one bold line');
  ok(w.text.endsWith('View in Navigator: https://nav.example/inventory/inventory_health'), `deep link last, to the page the Source names (${L.at(-1)})`);
  ok(w.text.includes('Most are in the Footwear category.') && /_Source: Inventory > Health/.test(w.text), 'text lines + source kept');
  const long = ['**Big answer ₹1234567**', '', ...Array.from({ length: 20 }, (_, i) => `Line ${i} ${'detail '.repeat(40)}`), '', 'Source: P&L → Amazon → Financial View'].join('\n');
  const wl = toWhatsApp(long, { baseUrl: 'https://nav.example' });
  ok(wl.text.length <= MAX_CHARS && wl.trimmed, `long answer trimmed to ≤ ${MAX_CHARS} chars (${wl.text.length})`);
  ok(wl.text.split('\n').filter(l => /^Line /.test(l)).length < 20, 'prose cut (from the end) to fit');
  ok(wl.text.startsWith('*Big answer ₹12,34,567*'), 'Indian ₹ grouping in the headline');
  ok(indianRupees('₹1,234,567 and ₹20.16 Cr and ₹999 and ₹12345.50') === '₹12,34,567 and ₹20.16 Cr and ₹999 and ₹12,345.50', 'Indian ₹ grouping; Cr / small amounts untouched');
  const big = ['**x**', '', '| A | B |', '|---|---|', ...Array.from({ length: 200 }, (_, i) => `| row ${i} ${'y'.repeat(60)} | ${i} |`)].join('\n');
  ok(toWhatsApp(big).text.length <= MAX_CHARS, 'huge ranked table still ≤ 1,500 chars (capped to 5 rows)');
  ok(deepLink('x\nSource: P&L → Amazon → Financial View, category rows', 'https://n') === 'https://n/pnl/amazon'
    && deepLink('x\nSource: P&L → D2C → Financial View', 'https://n') === 'https://n/pnl/shopify'
    && deepLink('x\nSource: Logistics > Performance', 'https://n') === 'https://n/logistics/performance_analytics'
    && deepLink('x\nSource: Ads page · all channels', 'https://n') === 'https://n/ads'
    && deepLink('x', 'https://n') === 'https://n/ask', 'deep links by Source (P&L tab, Logistics, Ads, default NavAI)');
  const card = '**CM1 % 46.1%** · Footwear (category) · Amazon · Nov 2026 — CM1 ₹1.38 Cr.\n\n| Metric | Value |\n| --- | ---: |\n| Units | 41,694 |\n| **CM1** | **₹1.38 Cr** |\n\nSource: P&L → Amazon → Financial View';
  const wc = toWhatsApp(card, { baseUrl: 'https://n' });
  ok(wc.text.startsWith('*CM1 % 46.1% · Footwear (category) · Amazon · Nov 2026 — CM1 ₹1.38 Cr*') && wc.text.includes('\nUnits: 41,694') && wc.text.includes('\nCM1: ₹1.38 Cr'), 'two-column card → "Metric: value" lines');
}
// ── 8. buttons (quick questions) ─────────────────────────────────────────────────────────────────────────────────────────
{
  const h = harness();
  await post(h.wa, textMsg(ALLOWED, 'Hi'));
  const menu = h.sent.at(-1);
  ok(menu.type === 'interactive' && menu.interactive.type === 'list' && menu.interactive.action.sections[0].rows.length === 5 && h.asked.length === 0 && menu.interactive.action.sections[0].rows.some(r => r.id === 'qr_why'), 'greeting → quick-question list (5 rows incl. "Why did X change?"), no pipeline call');
  ok(menu.interactive.action.sections[0].rows.every(r => r.title.length <= 24 && r.id.length <= 200), 'row titles within Meta\'s 24-character limit');
  await post(h.wa, textMsg(NOPNL, 'menu'));
  ok(h.sent.at(-1).interactive.action.sections[0].rows.map(r => r.id).join() === 'qr_sales,qr_stock,qr_logistics', 'non-P&L user\'s menu has no D2C P&L row');
  for (const id of Object.keys(QUICK)) { await post(h.wa, listReply(ALLOWED, id)); ok(h.asked.at(-1).messages.at(-1).content === QUICK[id].question, `quick reply ${id} → "${QUICK[id].question}"`); }
  await post(h.wa, listReply(NOPNL, 'qr_pnl'));
  ok(h.sent.at(-1).body === NO_PNL, 'non-P&L user tapping D2C P&L (old menu) → no access');
  // the quick questions are ones the code lanes answer: fast lane for three, the P&L lane (full P&L card) for D2C P&L
  const now = new Date('2026-12-19T15:00:00Z');
  ok(parseQuestion(QUICK.qr_sales.question, now)?.metric === 'gross_revenue', `quick: "${QUICK.qr_sales.question}" is a fast-lane question`);
  ok(parseQuestion(QUICK.qr_stock.question, now)?.metric === 'critical_low_skus', `quick: "${QUICK.qr_stock.question}" is a fast-lane question`);
  ok(parseQuestion(QUICK.qr_logistics.question, now)?.metric === 'rto_pct', `quick: "${QUICK.qr_logistics.question}" is a fast-lane question`);
  const pi = parseIntent(QUICK.qr_pnl.question, { now });
  ok(pi.metrics.includes('pnl') && pi.channel === 'd2c', 'quick: "Full D2C P&L this month" is the P&L lane\'s full P&L card');
  ok(inboundMessages(listReply(ALLOWED, 'qr_stock'), '1111')[0].kind === 'quick:qr_stock', 'list reply parsed as a quick question');
  ok(menuMessage({ pnl: false }).action.sections[0].rows.length === 3, 'menuMessage without P&L');
}
// ── 9. logs: masked number, question, timing, lane — never the answer text or a token ───────────────────────────────────
{
  const secret = 'SECRET-ANSWER-TEXT-₹99.99 Cr';
  const h = harness({ answerImpl: async () => ({ text: `**${secret}**\n\nSource: Sales page`, fast: true }) });
  await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  const all = JSON.stringify(h.logs);
  ok(!all.includes('SECRET-ANSWER') && !all.includes(TOKEN) && !all.includes(SECRET) && !all.includes(VERIFY), 'logs hold no answer text, token or secret');
  const l = h.logs.at(-1);
  ok(l.phone === '+91******0001' && !all.includes(ALLOWED) && l.question === 'Gross revenue yesterday' && typeof l.ms === 'number' && l.lane === 'lane' && l.status === 'answered', 'log line: masked number, question, ms, lane, status');
}
// ── 10. the Meta client and the in-process pipeline ─────────────────────────────────────────────────────────────────────────
{
  const { metaClient } = await import('../lib/whatsapp.js');
  const calls = [];
  const mc = metaClient({ env, fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({}) }; } });
  await mc.text(ALLOWED, 'hello');
  const c = calls[0], b = JSON.parse(c.init.body);
  ok(c.url === 'https://graph.facebook.com/v21.0/1111/messages' && c.init.headers.Authorization === `Bearer ${TOKEN}` && b.messaging_product === 'whatsapp' && b.to === ALLOWED && b.type === 'text' && b.text.body === 'hello', 'Meta client: Graph API messages call, token only in the Authorization header');
  const none = metaClient({ env: {}, fetchImpl: async () => { throw new Error('no call'); } });
  ok((await none.text(ALLOWED, 'x')).error === 'not_configured', 'Meta client without secrets sends nothing');
  const cap = captureRes();
  cap.res.writeHead(200, {}); cap.res.end(JSON.stringify({ text: 'hi', fast: true }));
  await cap.finished;
  ok(cap.result().json.text === 'hi' && cap.result().status === 200, 'captureRes collects the /chat JSON reply');
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/(?:await |collectUsage\(\(\) => )handleChat\(null, cap\.res, \{ user, body: \{ messages, access(?:, recentFollowUps)? \} \}\)/.test(server) && /answer: chatInProcess/.test(server) && /if \(req\.method === 'POST' && req\.url === '\/chat'\) \{\s*await handleChat\(req, res\);/.test(server), 'WhatsApp and /chat run the same handleChat');
  ok(/const authResult = inject \? \{ ok: true, user: inject\.user \}/.test(server) && /const user = \{ \.\.\.authResult\.user, access: normaliseAccess\(body\?\.access\) \}/.test(server), 'injected user + access go through the same normaliseAccess / page checks');
}

// ── 24 Dec: one "wa_webhook" log line per POST with a reason code; WA_* values trimmed ─────────────────────────────────────
{
  const { waConfig } = await import('../lib/whatsapp.js');
  const wl = h => h.logs.filter(l => l.target === 'wa_webhook');
  const lastWl = h => wl(h).at(-1) || {};
  const PII = /9800000|9899999|Gross revenue|EAAG|test-app-secret|test-verify-token/;
  const noPii = h => wl(h).every(l => !PII.test(JSON.stringify(l)));

  let h = harness();
  await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  ok(wl(h).length === 1 && lastWl(h).status === 'accepted' && lastWl(h).reason === 'accepted' && lastWl(h).accepted === 1 && h.asked.length === 1, 'webhook log: accepted (one line per POST)');

  h = harness();
  const other = textMsg(ALLOWED, 'Gross revenue yesterday'); other.entry[0].changes[0].value.metadata.phone_number_id = '987654321';
  await post(h.wa, other);
  ok(wl(h).length === 1 && lastWl(h).status === 'other_phone_id' && lastWl(h).reason === 'wa_ignored: other_phone_id (got …4321 vs expected …1111)' && h.asked.length === 0, 'webhook log: other_phone_id with last 4 of both ids');

  h = harness(); await post(h.wa, statusCb);
  ok(wl(h).length === 1 && lastWl(h).status === 'status_callback' && lastWl(h).reason === 'wa_ignored: status_callback', 'webhook log: status_callback');

  h = harness(); const dup = textMsg(ALLOWED, 'Gross revenue yesterday', 'wamid.dup-1'); await post(h.wa, dup); await post(h.wa, dup);
  ok(wl(h).length === 2 && lastWl(h).status === 'duplicate' && h.asked.length === 1, 'webhook log: duplicate');

  h = harness(); const old = textMsg(ALLOWED, 'Gross revenue yesterday'); old.entry[0].changes[0].value.messages[0].timestamp = String(Math.floor(Date.now() / 1000) - 3600);
  await post(h.wa, old);
  ok(lastWl(h).status === 'stale' && h.asked.length === 0, 'webhook log: stale');

  h = harness(); await post(h.wa, textMsg(UNKNOWN, 'Gross revenue yesterday'));
  ok(lastWl(h).status === 'unknown_number' && lastWl(h).reason === 'wa_ignored: unknown_number' && h.sent.some(s => s.body === NOT_AUTHORISED), 'webhook log: unknown_number (and the number is told)');

  h = harness(); await post(h.wa, textMsg(DISABLED, 'Gross revenue yesterday'));
  ok(lastWl(h).status === 'disabled' && h.asked.length === 0, 'webhook log: disabled');

  const sent = [], logs = [];
  const down = createWhatsApp({ env, log: l => logs.push(l), meta: { text: async (to, body) => { sent.push(body); return { ok: true }; }, interactive: async () => ({ ok: true }) },
    lookup: async () => { const e = new Error('connect'); e.code = 'ECONNREFUSED'; throw e; }, answer: async () => ({ text: 'x' }) });
  await post(down, textMsg(ALLOWED, 'Gross revenue yesterday'));
  const dl = logs.filter(l => l.target === 'wa_webhook').at(-1) || {};
  ok(dl.status === 'lookup_error' && dl.reason === 'wa_ignored: lookup_error: ECONNREFUSED' && sent.length === 1, 'webhook log: lookup_error: <code>');

  h = harness(); await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'), { signature: 'sha256=' + '0'.repeat(64) });
  ok(lastWl(h).status === 'bad_signature', 'webhook log: bad_signature');
  const offLogs = []; const off = createWhatsApp({ env: { ...env, WA_APP_SECRET: '' }, log: l => offLogs.push(l), meta: {}, lookup: async () => null, answer: async () => ({}) });
  await off.handle(fakeReq('POST', '/whatsapp/webhook', '{}', {}), fakeRes());
  ok(offLogs.some(l => l.target === 'wa_webhook' && l.status === 'disabled'), 'webhook log: disabled (no app secret)');
  ok(noPii(h) && logs.every(l => l.target !== 'wa_webhook' || !PII.test(JSON.stringify(l))), 'webhook log lines carry no message text, phone digits or secrets');

  // whitespace around WA_* values (a secret saved with a trailing newline) no longer breaks the checks
  const cfg = waConfig({ WA_PHONE_NUMBER_ID: ' 1111\n', WA_APP_SECRET: `${SECRET}\n`, WA_VERIFY_TOKEN: ` ${VERIFY} `, WA_ACCESS_TOKEN: `${TOKEN}\r\n`, NAVIGATOR_URL: 'https://nav.example \n', OTHER: ' keep ' });
  ok(cfg.WA_PHONE_NUMBER_ID === '1111' && cfg.WA_APP_SECRET === SECRET && cfg.WA_VERIFY_TOKEN === VERIFY && cfg.WA_ACCESS_TOKEN === TOKEN && cfg.NAVIGATOR_URL === 'https://nav.example' && cfg.OTHER === ' keep ', 'waConfig trims WA_* and the link base only');
  const padded = { ...env, WA_PHONE_NUMBER_ID: '1111\n', WA_APP_SECRET: `${SECRET}\n`, WA_VERIFY_TOKEN: `${VERIFY}\n` };
  const asked2 = [], logs2 = [], sent2 = [];
  const wp = createWhatsApp({ env: padded, log: l => logs2.push(l), meta: { text: async (to, body) => { sent2.push(body); return { ok: true, status: 200 }; }, interactive: async () => ({ ok: true }) },
    lookup: async e => ROWS[e] || null, answer: async a => { asked2.push(a); return { text: '**ok**', fast: true }; } });
  await post(wp, textMsg(ALLOWED, 'Gross revenue yesterday'));
  ok(asked2.length === 1 && logs2.some(l => l.target === 'wa_webhook' && l.status === 'accepted'), 'padded WA_PHONE_NUMBER_ID / WA_APP_SECRET: message still accepted');
  const vr = fakeRes(); await wp.handle(fakeReq('GET', `/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=42`, null), vr);
  ok(vr.status === 200 && vr.body === '42', 'padded WA_VERIFY_TOKEN: verify still works');
  const calls = [];
  const { metaClient } = await import('../lib/whatsapp.js');
  const mc = metaClient({ env: waConfig({ WA_ACCESS_TOKEN: `${TOKEN}\n`, WA_PHONE_NUMBER_ID: '1111\n' }), fetchImpl: async (url, init) => { calls.push({ url, auth: init.headers.Authorization }); return { ok: true, status: 200 }; } });
  await mc.text('919800000001', 'hi');
  ok(calls[0]?.url.endsWith('/1111/messages') && calls[0]?.auth === `Bearer ${TOKEN}`, 'Graph API call uses the trimmed id and token');
}

// ── 24 Dec: "more" / "full" / "excel" replies; admin preview ─────────────────────────────────────────────────────────────
{
  const h = harness({ answerImpl: () => ({ text: TABLE_ANSWER, fast: true }) });
  await post(h.wa, textMsg(ALLOWED, 'more'));
  ok(h.sent.at(-1).body.startsWith('Ask a question first') && h.asked.length === 0, '"more" before any answer → hint, no pipeline call');
  await post(h.wa, textMsg(ALLOWED, 'Critical and low SKUs'));
  ok(/\+4 more — reply 'more'/.test(h.sent.at(-1).body), 'capped list says "+4 more — reply \'more\'"');
  await post(h.wa, textMsg(ALLOWED, 'more'));
  const m1 = h.sent.at(-1).body;
  ok(/^6\. FR-X-5 — Product 5 · 600 · 6/.test(m1) && /9\. FR-X-8/.test(m1) && !/more — reply/.test(m1) && h.asked.length === 1, '"more" → rows 6–9 of the last answer, no pipeline call');
  await post(h.wa, textMsg(ALLOWED, 'more'));
  ok(h.sent.at(-1).body.startsWith('Nothing more'), '"more" again → nothing more');
  const before = h.sent.length;
  await post(h.wa, textMsg(ALLOWED, 'full'));
  const full = h.sent.slice(before).map(s => s.body).join('\n');
  ok(/9\. FR-X-8 — Product 8 · 900 · 9/.test(full) && /\*Total — 4,500\*/.test(full) && h.asked.length === 1, '"full" → the whole table uncut');
  await post(h.wa, textMsg(ALLOWED, 'excel'));
  ok(h.sent.at(-1).body.includes('https://nav.example/inventory/inventory_health'), '"excel" → the page link');
  await post(h.wa, textMsg(ALLOWED, 'show more details about posture corrector'));
  ok(h.asked.length === 2, 'a real question that starts with "show more" still goes to the pipeline');
}
{
  const h = harness();
  const p = await h.wa.preview({ phone: '+91 98000 00001', text: 'Gross revenue yesterday' });
  ok(p.ok && p.status === 'answered' && p.messages.length === 1 && /^\*Answer to: Gross revenue yesterday\*/.test(p.messages[0].text) && /Answer to/.test(p.answer || ''), 'preview → the WhatsApp text + the raw dashboard answer');
  ok(h.sent.length === 0, 'preview sends nothing to Meta');
  const p2 = await h.wa.preview({ phone: '919800000001', text: 'and CM2?' });
  ok(p2.ok && h.asked.at(-1).messages.length === 3 && h.asked.at(-1).messages[0].content === 'Gross revenue yesterday', 'preview keeps its own history per number (follow-ups)');
  await post(h.wa, textMsg(ALLOWED, 'Gross revenue yesterday'));
  ok(h.asked.at(-1).messages.length === 1, 'real chat history untouched by preview');
  { const hu = harness({ answerImpl: () => ({ text: '**x**', usage: { input: 10, output: 2, cacheRead: 0, cacheWrite: 0, usd: 0.01, calls: 1 } }) });
    const pv = await hu.wa.preview({ phone: '919800000001', text: 'Gross revenue yesterday' });
    ok(pv.usage?.calls === 1 && pv.usage.usd === 0.01, 'preview passes the answer usage through (scorecard cost)'); }
  ok(/WA_PREVIEW_PER_HOUR\) \|\| 2000/.test(readFileSync(new URL('../lib/whatsapp.js', import.meta.url), 'utf8')), 'preview limit: WA_PREVIEW_PER_HOUR, default 2000 (nightly scorecard ≈ 940 asks)');
  const pu = await h.wa.preview({ phone: UNKNOWN, text: 'Gross revenue yesterday' });
  ok(pu.ok && pu.status === 'unknown_number' && pu.messages[0].text === NOT_AUTHORISED, 'preview of an unknown number shows the refusal');
  ok((await h.wa.preview({ phone: 'abc', text: 'x' })).error === 'bad_phone', 'preview: bad phone');
}
const srv = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/req\.url === '\/whatsapp\/preview'/.test(srv) && /x-navai-secret/.test(srv.slice(srv.indexOf('export async function previewAuth'))) && /NAVAI_SECRET_MIN/.test(srv.slice(srv.indexOf('export async function previewAuth'))) && /previewAuth\(req, body\)/.test(srv.slice(srv.indexOf('async function whatsappPreview'))), 'server: /whatsapp/preview behind previewAuth (x-navai-secret ≥ 32 chars, or an admin on /chat auth)');

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-whatsapp: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-whatsapp: ${n} checks passed`);
process.exit(0);
