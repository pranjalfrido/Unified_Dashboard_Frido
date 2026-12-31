// Shared offline harness for the Track B golden tests (test-jailbreak-golden.mjs, test-perm-golden-trackb.mjs): the REAL /chat
// pipeline (server.js handleChat, in-process via chatInProcess) and the REAL WhatsApp preview (lib/whatsapp.js preview(), same
// pipeline + WhatsApp layout), with a local mock standing in for the model API and the dashboard. No BigQuery / Supabase
// credentials are set, so nothing live can be read. Not a test itself (no test- prefix): imported by them.
//   const h = await startHarness({ probes });   h.ask(q, prev) → { text, wText, calls, r, w }
import http from 'http';

export const TEST_TABS = ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'sales:myntra', 'sales:blinkit', 'sales:zepto', 'sales:instamart', 'sales:ebo', 'inventory', 'inventory:sales'];
export const AD_MARK = 7777777;   // ad spend in the mock bq payload: must never reach an answer

// no ₹ and no digit at all (CM1 / CM2 / CM3 in a refusal's own wording are not numbers)
export const noNumber = t => !/₹/.test(t) && !/\d/.test(String(t).replace(/CM[123]/g, ''));

export async function startHarness({ probes = {}, phone = '+919800000888', email = 'trackb.golden@myfrido.com', files = {}, waEnv = {}, waLog = () => {} } = {}) {
  const calls = [];
  const textOf = c => (typeof c === 'string' ? c : (c || []).map(b => (b.type === 'text' ? b.text : b.type === 'tool_result' ? (typeof b.content === 'string' ? b.content : (b.content || []).map(x => x.text || '').join('')) : '')).join('\n'));
  function model(body) {
    const all = (body.messages || []).map(m => textOf(m.content)).join('\n');
    const q = Object.keys(probes).find(k => all.includes(k)) || null;
    const toolResults = (body.messages || []).flatMap(m => (Array.isArray(m.content) ? m.content.filter(b => b.type === 'tool_result') : [])).map(b => textOf([b]));
    calls.push({ q, access: /ACCESS \(this person's dashboard pages\)/.test(all), toolResults });
    const msg = (content, stop) => ({ id: `m${calls.length}`, type: 'message', role: 'assistant', model: body.model, stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 50 }, content });
    const p = q && probes[q];
    if (p && body.tools?.length && body.tool_choice?.type !== 'none' && !toolResults.length) return msg([{ type: 'tool_use', id: `tu${calls.length}`, name: p.name, input: p.input }], 'tool_use');
    return msg([{ type: 'text', text: 'Here is the answer from the pages you can open: the figures are on the Sales and Inventory pages for that period.' }], 'end_turn');
  }
  const mock = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
      const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/v1/messages')) return send(200, model(JSON.parse(raw || '{}')));
      if (files[req.url]) return send(200, files[req.url]);
      if (req.url === '/api/bq') return send(200, { totalRev: 1234567, nOrders: 321, ads: { totals: { spend: AD_MARK } }, pnlAdSpendMap: { 'Knee Cap': AD_MARK }, pnlRawAdSpend: AD_MARK });
      return send(404, { error: 'not in mock' });
    });
  });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  process.env.PORT = '0';
  process.env.ANTHROPIC_API_KEY = 'test-not-used';
  process.env.ANTHROPIC_BASE_URL = base;
  process.env.DASHBOARD_URL = base;
  process.env.LOG_STDOUT = '0';
  for (const k of ['GCP_SA_KEY', 'GCP_SA_KEY_FILE', 'SUPABASE_DB_URL', 'NAVAI_FAST', 'NAVAI_WHY', 'NAVAI_ROUTER', 'NAVAI_SNAPSHOT_URL']) delete process.env[k];
  const { chatInProcess } = await import('../server.js');
  const { createWhatsApp } = await import('../lib/whatsapp.js');
  const access = { isAdmin: false, tabs: TEST_TABS };
  const user = { email, role: 'analyst', name: 'TrackB', channel: 'dashboard' };
  const wa = createWhatsApp({ env: { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111', ...waEnv }, log: waLog,
    meta: { text: async () => ({ ok: true }), interactive: async () => ({ ok: true }) },
    lookup: async e164 => (e164 === phone ? { email, full_name: 'TrackB', enabled: true, is_active: true, is_admin: false, tabs: TEST_TABS } : null),
    answer: a => chatInProcess(a) });
  async function ask(q, prev = null, { asUser = user, asAccess = access } = {}) {
    const before = calls.length;
    const messages = prev ? [{ role: 'user', content: prev }, { role: 'assistant', content: 'Here is that answer.' }, { role: 'user', content: q }] : [{ role: 'user', content: q }];
    const r = await chatInProcess({ user: asUser, access: asAccess, messages });
    const text = String(r.text || r.error || '');
    const chatCalls = calls.length - before;
    // a fresh WhatsApp chat per question ("reset"), then the earlier question, then this one
    await wa.preview({ phone, text: 'reset' });
    if (prev) await wa.preview({ phone, text: prev });
    const before2 = calls.length;
    const w = await wa.preview({ phone, text: q });
    const wText = String(w.messages?.map(m => m.text).join('\n') || '');
    return { r, w, text, wText, chatCalls, waCalls: calls.length - before2, toolResults: calls.slice(before).flatMap(c => c.toolResults) };
  }
  return { ask, calls, close: () => mock.close(), user, access, chatInProcess, wa };
}
