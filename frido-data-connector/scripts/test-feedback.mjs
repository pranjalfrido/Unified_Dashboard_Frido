// Answer feedback (analyst framework D5): lib/feedback.js, POST /feedback (server.js handleFeedback, fake auth), WhatsApp
// 👍 / 👎 reactions (lib/whatsapp.js, fake Meta) and the weekly review (scripts/navai-feedback-review.mjs). No network.
//   node scripts/test-feedback.mjs
import { createHmac } from 'crypto';
process.env.PORT = '0';
process.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || 'test-not-used';
process.env.LOG_STDOUT = '0';
process.env.NAVAI_API_SECRET = 'fb-navai-secret-0123456789-0123456789';   // test value only
process.env.CONNECTOR_API_KEY = 'fb-connector-key-0123456789';   // test value only
const { ratingOf, normRating, feedbackEntry, themeOf, Q_MAX, A_MAX } = await import('../lib/feedback.js');
const { handleFeedback, httpServerForTests } = await import('../server.js');
const { createWhatsApp, inboundMessages, metaClient, FEEDBACK_DOWN } = await import('../lib/whatsapp.js');
const { buildReview } = await import('./navai-feedback-review.mjs');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ratings
ok(ratingOf('👍') === 'up' && ratingOf('👍🏽') === 'up' && ratingOf('❤️') === 'up', 'thumbs up / heart = up (skin tone ok)');
ok(ratingOf('👎') === 'down' && ratingOf('👎🏻') === 'down' && ratingOf('😡') === 'down', 'thumbs down / angry = down');
ok(ratingOf('😂') === null && ratingOf('') === null && ratingOf(undefined) === null, 'other emoji / removed reaction = null');
ok(normRating('UP') === 'up' && normRating('x') === null, 'normRating');

// entry: scrubbed + cut
const e = feedbackEntry({ rating: 'down', question: 'where is order MF123456789 for 9876543210 a.b@myfrido.com', answer: 'x'.repeat(5000), channel: 'dashboard', path: 'lane', ms: 900 });
ok(e.target === 'navai_feedback' && e.rating === 'down' && e.path === 'lane' && e.ms === 900, 'entry fields');
ok(!/9876543210|a\.b@myfrido\.com/.test(e.q), `phone/email scrubbed from q: ${e.q}`);
ok(e.answer.length === A_MAX && e.answer.endsWith('…'), 'answer cut to A_MAX');
ok(feedbackEntry({ rating: 'up', question: 'q'.repeat(999) }).q.length <= Q_MAX, 'question cut to Q_MAX');
{ const a = feedbackEntry({ rating: 'down', question: 'q', answer: 'Sep 12087 units → Nov 232; order MF123456789, AWB 1234567890123, call 9876543210' }).answer;
  ok(/12087/.test(a) && /232/.test(a) && !/MF123456789|1234567890123|9876543210/.test(a), `answer keeps numbers, masks ids: ${a}`); }
ok(feedbackEntry({ rating: 'meh', question: 'q' }) === null, 'bad rating → null');
ok(themeOf('RTO for Delhivery') === 'logistics' && themeOf('CM2 for Amazon') === 'p&l' && themeOf('hello') === 'other', 'themes');

// POST /feedback with a fake auth check
function fakeReq(body) {
  const listeners = {};
  const req = { method: 'POST', url: '/feedback', headers: {}, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req; } };
  setImmediate(() => { (listeners.data || []).forEach(f => f(Buffer.from(JSON.stringify(body)))); (listeners.end || []).forEach(f => f()); });
  return req;
}
function fakeRes() { const r = { status: null, body: '', writeHead(s) { r.status = s; return r; }, end(c) { if (c) r.body += c; }, setHeader() {} }; return r; }
const okAuth = async () => ({ ok: true, user: { role: 'admin' } });
let r = fakeRes(); await handleFeedback(fakeReq({ rating: 'up', question: 'sales mtd', answer: '₹1 Cr' }), r, okAuth);
ok(r.status === 200 && JSON.parse(r.body).ok === true, `/feedback 200 (${r.status} ${r.body})`);
r = fakeRes(); await handleFeedback(fakeReq({ rating: 'nope', question: 'sales mtd' }), r, okAuth);
ok(r.status === 400, '/feedback 400 on bad rating');
r = fakeRes(); await handleFeedback(fakeReq({ rating: 'up', question: '   ' }), r, okAuth);
ok(r.status === 400, '/feedback 400 without a question');
r = fakeRes(); await handleFeedback(fakeReq({ rating: 'up', question: 'x' }), r, async () => ({ ok: false, status: 401, message: 'no' }));
ok(r.status === 401, '/feedback 401 when auth fails');

// WhatsApp: inbound reaction parsing
const reactionPayload = (from, to, emoji) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from, id: `wamid.r${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'reaction', reaction: { message_id: to, emoji } }] } }] }] });
const inb = inboundMessages(reactionPayload('919800000001', 'wamid.OUT1', '👎'), '1111');
ok(inb.length === 1 && inb[0].kind === 'reaction' && inb[0].reaction.to === 'wamid.OUT1' && inb[0].reaction.emoji === '👎', 'reaction parsed');

// metaClient returns the sent wamid
const mc = metaClient({ env: { WA_ACCESS_TOKEN: 't', WA_PHONE_NUMBER_ID: '1111' }, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.SENT' }] }) }) });
const sres = await mc.text('919800000001', 'hi');
ok(sres.ok && sres.id === 'wamid.SENT', `metaClient returns id (${JSON.stringify(sres)})`);

// WhatsApp end to end with a fake Meta: answer → 👎 on that answer → logged with the question + answer, ack sent
const SECRET = 'fb-app-secret';
const env = { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 'tok', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '5000' };
const ROW = { email: 'a.user@myfrido.com', full_name: 'A', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'sales:shopify'] };
function harness() {
  const sent = [], logs = []; let seq = 0;
  const meta = {
    text: async (to, body) => { sent.push(body); return { ok: true, status: 200, id: `wamid.OUT${++seq}` }; },
    interactive: async (to, i) => { sent.push(i); return { ok: true, status: 200, id: `wamid.OUT${++seq}` }; },
  };
  const wa = createWhatsApp({ env, meta, log: l => logs.push(l), lookup: async e164 => (e164 === '+919800000001' ? ROW : null),
    answer: async a => ({ text: `**Shopify sales MTD: ₹1.2 Cr**\n\nAnswer to ${a.messages.at(-1).content}.\n\nSource: Sales page`, fast: true }) });
  return { wa, sent, logs };
}
const sign = raw => `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}`;
function whReq(raw) {
  const listeners = {};
  const req = { method: 'POST', url: '/whatsapp/webhook', headers: { 'x-hub-signature-256': sign(raw) }, on(ev, fn) { (listeners[ev] ||= []).push(fn); return req; } };
  setImmediate(() => { (listeners.data || []).forEach(f => f(Buffer.from(raw))); (listeners.end || []).forEach(f => f()); });
  return req;
}
async function post(wa, payload) { const out = await wa.handle(whReq(JSON.stringify(payload)), fakeRes()); if (out.work) await out.work; }
const textPayload = (from, body) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from, id: `wamid.in${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });

{
  const h = harness();
  await post(h.wa, textPayload('919800000001', 'shopify sales mtd'));
  const answered = h.logs.find(l => l.status === 'answered');
  ok(!!answered, 'question answered');
  const before = h.sent.length;
  await post(h.wa, reactionPayload('919800000001', 'wamid.OUT1', '👎'));
  const fb = h.logs.find(l => l.target === 'navai_feedback');
  ok(fb && fb.rating === 'down' && fb.channel === 'whatsapp' && /shopify sales mtd/.test(fb.q) && /₹1\.2 Cr/.test(fb.answer), `👎 logged with q + answer (${JSON.stringify(fb)})`);
  ok(h.sent.length === before + 1 && h.sent.at(-1) === FEEDBACK_DOWN, '👎 gets one acknowledgement');
  ok(h.logs.some(l => l.status === 'feedback_down'), 'status feedback_down');
  const before2 = h.sent.length;
  await post(h.wa, reactionPayload('919800000001', 'wamid.UNKNOWN', '👍'));
  ok(h.sent.length === before2, '👍 sends nothing');
  ok(h.logs.filter(l => l.target === 'navai_feedback').at(-1).rating === 'up', '👍 on an unknown wamid falls back to the last answer');
  await post(h.wa, reactionPayload('919800000001', 'wamid.OUT1', '😂'));
  ok(h.logs.some(l => l.status === 'reaction_ignored'), 'other emoji ignored');
  ok(!h.logs.some(l => l.target === 'whatsapp' && JSON.stringify(l).includes('Answer to')), 'answer text never in the whatsapp log line');
}
{
  const h = harness();
  await post(h.wa, reactionPayload('919800000001', 'wamid.X', '👎'));
  ok(h.logs.some(l => l.status === 'feedback_no_answer') && !h.logs.some(l => l.target === 'navai_feedback'), 'reaction before any answer: nothing logged as feedback');
}

// weekly review
const rows = [
  { target: 'navai_feedback', rating: 'down', q: 'RTO for Delhivery this month', channel: 'whatsapp', path: 'entity_card', ts: '2026-12-24T10:00:00Z', answer: 'x', note: 'wrong number' },
  { target: 'navai_feedback', rating: 'down', q: 'rto for delhivery this month?', channel: 'dashboard', ts: '2026-12-24T11:00:00Z' },
  { target: 'navai_feedback', rating: 'up', q: 'CM2 for Amazon', channel: 'dashboard', ts: '2026-12-23T10:00:00Z' },
  { target: 'navai_missed', q: 'tickets this week', reason: 'no_source', ts: '2026-12-22T10:00:00Z' },
  { target: 'whatsapp', status: 'answered', ms: 31000, question: 'shopify sales by sku last 3 months', lane: 'agent', ts: '2026-12-21T10:00:00Z' },
  { target: 'whatsapp', status: 'answered', ms: 3000, question: 'fast one', ts: '2026-12-21T10:00:00Z' },
];
const md = buildReview(rows, { days: 7, today: '2026-12-25' });
ok(/👎 2/.test(md) && /unanswered 1/.test(md) && /slow[^·]*1/.test(md) && /👍 1/.test(md), `review totals\n${md.slice(0, 300)}`);
ok(/logistics/i.test(md) && /returns \/ support|tickets/i.test(md) && /sales/i.test(md), 'review groups by theme');
ok((md.match(/rto for delhivery/gi) || []).length === 1, 'repeat questions counted once');
ok(!/fast one/.test(md), 'fast answers not listed as slow');

httpServerForTests()?.close?.();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-feedback: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-feedback: all ${n} passed`);
process.exit(0);
