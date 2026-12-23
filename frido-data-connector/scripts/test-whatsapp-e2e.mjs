// NavAI on WhatsApp end to end through the REAL /chat pipeline (server.js handleChat, in-process), no network or model:
// a webhook POST with a valid signature → number lookup (fake) → handleChat with that person's access → the dashboard's own
// reply → WhatsApp layout → the fake Meta client. Uses a question the pipeline answers before any data or model call (the
// Inventory cost permission check), so it proves the person's page access is the one enforced.
//   node scripts/test-whatsapp-e2e.mjs
import { createHmac } from 'crypto';
process.env.PORT = '0';
process.env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || 'test-not-used';
process.env.LOG_STDOUT = '0';
process.env.NAVAI_API_SECRET = 'e2e-navai-secret-0123456789-0123456789';   // test value only
const { chatInProcess, httpServerForTests } = await import('../server.js');
const { createWhatsApp } = await import('../lib/whatsapp.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SECRET = 'e2e-secret';
const env = { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '5000', NAVIGATOR_URL: 'https://nav.example' };
const sent = [], asked = [];
const wa = createWhatsApp({
  env, log: () => {},
  meta: { text: async (to, body) => { sent.push(body); return { ok: true }; }, interactive: async () => ({ ok: true }) },
  lookup: async e164 => ({ '+919800000002': { email: 'b.user@myfrido.com', full_name: 'B', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'inventory'] } })[e164] || null,
  answer: async a => { asked.push(a); return chatInProcess(a); },
});
const post = async (from, body) => {
  const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from, id: `wamid.${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
  const listeners = {};
  const req = { method: 'POST', url: '/whatsapp/webhook', headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}` }, on(ev, f) { (listeners[ev] ||= []).push(f); return req; } };
  setImmediate(() => { listeners.data?.forEach(f => f(Buffer.from(raw))); listeners.end?.forEach(f => f()); });
  const res = { writeHead(s) { res.status = s; }, end() {}, setHeader() {} };
  const out = await wa.handle(req, res);
  if (out.work) await out.work;
  return res.status;
};
ok(await post('919800000002', 'What is our inventory value?') === 200, 'webhook accepted');
ok(asked.length === 1 && asked[0].access.tabs.join() === 'ask,inventory', 'the pipeline was asked as that person');
const reply = sent.at(-1) || '';
ok(/^\*You don't have access to Inventory Health → Inventory cost detail on the dashboard, so NavAI can't answer from it/.test(reply), `the real pipeline's own refusal reached WhatsApp, bold headline (${reply.slice(0, 120)})`);
// the same person and question through chatInProcess directly = the same text the dashboard would get
const direct = await chatInProcess({ user: { email: 'b.user@myfrido.com', role: 'analyst', name: 'B' }, access: { isAdmin: false, tabs: ['ask', 'inventory'] }, messages: [{ role: 'user', content: 'What is our inventory value?' }] });
ok(direct.text && reply.replace(/^\*|\*$/g, '') === direct.text.replace(/\.$/, '').replace(/\*\*/g, ''), 'WhatsApp text = the dashboard answer, only re-laid out');
// POST /whatsapp/preview over real HTTP: only with x-navai-secret; the Meta signature does not open it
{
  const srv = httpServerForTests();
  if (!srv.listening) await new Promise(r => srv.once('listening', r));
  const url = `http://127.0.0.1:${srv.address().port}/whatsapp/preview`;
  const { request } = await import('node:http');
  const call = headers => new Promise(resolve => {
    const body = JSON.stringify({ phone: 'abc', text: 'x' });
    const r = request(url, { method: 'POST', agent: false, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers } }, res => {
      let s = ''; res.on('data', c => { s += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch { /* */ } resolve({ status: res.statusCode, body: j }); });
    });
    r.on('error', () => resolve({ status: 0 })); r.end(body);
  });
  ok((await call({})).status === 401, 'preview without the secret → 401');
  ok((await call({ 'x-navai-secret': 'e2e-navai-secret-0123456789-0123456789x' })).status === 401, 'preview with a wrong secret → 401');
  ok((await call({ 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) })).status === 401, 'a Meta signature does not open preview');
  const good = await call({ 'x-navai-secret': process.env.NAVAI_API_SECRET });
  ok(good.status === 400 && good.body?.error === 'bad_phone', 'preview with the secret reaches the WhatsApp preview (bad phone → 400, no DB call)');
  srv.closeAllConnections?.(); await new Promise(r => srv.close(() => r()));
}
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-whatsapp-e2e: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-whatsapp-e2e: ${n} checks passed (real handleChat in-process)`);
process.exit(0);
