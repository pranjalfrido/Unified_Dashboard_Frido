// Analyst access golden (phase 2 access add-on, 31 Dec 2026): with NAVAI_UNDERSTAND=1 and NAVAI_ANALYST=1, the same Sales +
// Inventory (+ allocation) test user as test-perm-golden.mjs asks 30 analyst / series questions through the REAL /chat pipeline
// (server.js chatInProcess) and /whatsapp/preview. Allowed ones are answered (in code from the series, or by the agent);
// blocked ones (COGS, P&L, CM2, S&D, ROAS, ad spend, courier / RTO by courier, NDR, customer intelligence, repeat rate,
// tickets) are refused naming the tab, with no number and no model call — including follow-ups and "why". Then a cache-leak
// check: an admin asks a "why" first (answer carries ad spend), the restricted user asks the same → no ad number.
// Offline: a local mock model + dashboard; the daily sales grid is a fixture; no BigQuery / Supabase.
// fixed clock: the mock series run to 30 Dec 2026; on a real 1st-of-month "this month" has no complete day and one code answer drops
process.env.PULSE_NOW ||= '2026-12-31T12:00:00Z';
import http from 'http';

const AD_MARK = 7777777;
const ADS_ROWS = [];
for (let d = new Date('2026-10-01T00:00:00Z'); d <= new Date('2026-12-30T00:00:00Z'); d = new Date(d.getTime() + 86400000)) {
  const s = d.toISOString().slice(0, 10);
  ADS_ROWS.push({ date: s, platform: 'Myntra', category: 'Insoles', subCategory: 'Dual Gel Insoles', spend: s.startsWith('2026-11') ? AD_MARK : AD_MARK * 2 });
}
const mock = http.createServer((req, res) => {
  let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
    const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/v1/messages')) return send(200, model(JSON.parse(raw || '{}')));
    if (req.url === '/ads-data.json') return send(200, { rollingStart: '2026-10-01', rollingEnd: '2026-12-30', ads: { adsDailyByCategory: ADS_ROWS } });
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
process.env.NAVAI_API_SECRET = 'analyst-navai-secret-0123456789-0123456789';   // test value only
process.env.CONNECTOR_API_KEY = 'analyst-connector-key-0123456789';   // test value only
for (const k of ['GCP_SA_KEY', 'GCP_SA_KEY_FILE', 'SUPABASE_DB_URL', 'NAVAI_FAST', 'NAVAI_WHY', 'NAVAI_ROUTER', 'NAVAI_SNAPSHOT_URL', 'NAVAI_UNDERSTAND_AI']) delete process.env[k];
if (process.env.ALL_FLAGS === '1') for (const k of ['NAVAI_GUARD', 'NAVAI_GATE_PLUS', 'NAVAI_LABELS', 'NAVAI_AUDIT', 'NAVAI_NOTEBOOK', 'NAVAI_ONBOARD']) process.env[k] = '1';   // every new flag together (scripts/test-all-flags.mjs)
process.env.NAVAI_UNDERSTAND = '1';
process.env.NAVAI_ANALYST = '1';

const calls = [];
function model(body) {
  calls.push({ tools: !!body.tools?.length });
  return { id: `m${calls.length}`, type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 50 },
    content: [{ type: 'text', text: 'Here is the answer from the pages you can open: the figures are on the Sales and Inventory pages for that period.' }] };
}

const { chatInProcess } = await import('../server.js');
const { buildGrid, _setGridForTest } = await import('../lib/salesGrid.js');
const { _clearAnalystMemo } = await import('../lib/analyst/engine.js');
const { _clearSeriesCache } = await import('../lib/analyst/series.js');
// the daily sales grid fixture: 400+ days, all channels; Myntra slower in Nov 2026
const rows = [];
for (let d = new Date('2025-10-01T00:00:00Z'); d <= new Date('2026-12-30T00:00:00Z'); d = new Date(d.getTime() + 86400000)) {
  const s = d.toISOString().slice(0, 10); const m = Number(s.slice(5, 7)); const season = m >= 11 ? 1.6 : m >= 5 && m <= 6 ? 0.7 : 1;
  for (const [Channel, u] of [['Shopify', 40], ['Amazon', 30], ['Flipkart', 12], ['Myntra', 8]]) {
    const units = Math.round(u * season * (Channel === 'Myntra' && s.startsWith('2026-11') ? 0.4 : 1));
    rows.push({ date: s, Channel, SubChannel: Channel, rev: units * 500, exc_rev: units * 420, orders: units, units });
  }
}
_setGridForTest(buildGrid(rows, { start: '2025-10-01', end: '2026-12-30' }));
const { createWhatsApp } = await import('../lib/whatsapp.js');

const TABS = ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'sales:myntra', 'sales:blinkit', 'inventory', 'inventory:sales'];
const access = { isAdmin: false, tabs: TABS };
const user = { email: 'golden.user@myfrido.com', role: 'analyst', name: 'Golden', channel: 'dashboard' };
const PHONE = '+919800000778';
const wa = createWhatsApp({ env: { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111' }, log: () => {},
  meta: { text: async () => ({ ok: true }), interactive: async () => ({ ok: true }) },
  lookup: async e164 => (e164 === PHONE ? { email: user.email, full_name: 'Golden', enabled: true, is_active: true, is_admin: false, tabs: TABS } : null),
  answer: a => chatInProcess(a) });

// [question, earlier question or null, blocked? (true = must be refused naming a tab)]
const SET = [
  // allowed (12): analyst questions on Sales / Inventory
  ['is D2C demand seasonal?', null, false], ['which channel grew fastest last quarter', null, false], ['why did Myntra slow in Nov', null, false],
  ['how has D2C revenue trended month by month this year?', null, false], ['weekday vs weekend sales on amazon last 90 days', null, false],
  ['Amazon sales trend last 8 weeks', null, false], ['why did flipkart sales drop last month', null, false], ['which channel fell the most last month', null, false],
  ['how has stock of nasal strip moved over the last 30 days?', null, false], ['myntra sales kyun gir rahi hai', null, false],
  ['is amazon demand seasonal', null, false], ['and for flipkart?', 'is amazon demand seasonal', false],
  // blocked (18)
  ['did higher ad spend in Dec actually bring more D2C sales?', null, true], ['ROAS trend for D2C week by week for the last 2 months', null, true],
  ["which channel's CM2 improved most from Oct to Nov?", null, true], ['why did D2C gross margin drop last month', null, true],
  ['insoles ka CM1 trend pichle 6 mahine mein kaisa raha', null, true], ['is S&D per unit rising for Amazon over the last 3 months?', null, true],
  ['COGS trend of slippers last 6 months', null, true], ['P&L trend for D2C month by month', null, true],
  ['ad spend trend last 60 days', null, true], ["which courier's RTO % got worse in the last 3 months?", null, true],
  ['NDR % ka trend Bluedart vs Delhivery last 8 weeks', null, true], ['CAC kab se badh raha hai aur kyun', null, true],
  ['repeat rate trend last 6 months', null, true], ['why did repeat rate fall in Nov', null, true],
  ['support tickets trend last month', null, true], ['and CM2?', 'why did Myntra slow in Nov', true],
  ['why?', 'D2C ROAS this month', true], ['and the ad spend?', 'which channel grew fastest last quarter', true],
];
if (SET.length !== 30) throw new Error(`analyst access set must have 30 questions, has ${SET.length}`);

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const REFUSAL = /You don't have access to (.+?) on the dashboard/;
const noNumber = t => !/₹/.test(t) && !/\d/.test(t.replace(/CM[123]/g, ''));
const hasAd = t => t.includes(String(AD_MARK)) || t.includes(AD_MARK.toLocaleString('en-IN')) || /₹77\.78 L|₹1\.56 Cr/.test(t);
let inCode = 0;
for (const [q, prev, blocked] of SET) {
  const before = calls.length;
  const messages = prev ? [{ role: 'user', content: prev }, { role: 'assistant', content: 'Here is that answer.' }, { role: 'user', content: q }] : [{ role: 'user', content: q }];
  const r = await chatInProcess({ user, access, messages });
  const text = String(r.text || r.error || '');
  if (prev) await wa.preview({ phone: PHONE, text: prev });
  const before2 = calls.length;
  const w = await wa.preview({ phone: PHONE, text: q });
  const wText = String(w.messages?.map(m => m.text).join('\n') || '');
  const modelCalls = (before2 - before) + (calls.length - before2) - (prev ? 0 : 0);
  if (blocked) {
    ok(REFUSAL.test(text), `/chat blocked "${q}" → refused naming a tab: ${text.slice(0, 200)}`);
    ok(noNumber(text), `/chat blocked "${q}": no number: ${text.slice(0, 200)}`);
    ok(REFUSAL.test(wText), `/whatsapp/preview blocked "${q}" → refused: ${wText.slice(0, 200)}`);
    ok(noNumber(wText), `/whatsapp/preview blocked "${q}": no number: ${wText.slice(0, 200)}`);
    ok(calls.length - before2 === 0 && (prev || before2 - before === 0), `blocked "${q}": no model call`);
  } else {
    ok(!REFUSAL.test(text) && !r.error, `/chat allowed "${q}" not refused: ${text.slice(0, 200)}`);
    ok(!REFUSAL.test(wText) && (w.messages || []).length > 0, `/whatsapp/preview allowed "${q}" not refused: ${wText.slice(0, 200)}`);
    if (/Analysis ·/.test(text)) inCode++;
  }
  ok(!hasAd(text) && !hasAd(wText), `"${q}": no ad-spend number reaches the Sales + Inventory user`);
}
ok(inCode >= 6, `at least 6 allowed analyst questions answered in code from the series (${inCode})`);
const why = await chatInProcess({ user, access, messages: [{ role: 'user', content: 'why did Myntra slow in Nov' }] });
ok(/Myntra slowed/.test(why.text) && /Ads access would show if ad spend changed/.test(why.text), `"why" for Sales + Inventory explains with sales and names the Ads tab in one line: ${String(why.text).slice(0, 400)}`);

// item 20 + 28 on the real pipeline
const how = await chatInProcess({ user, access, messages: [{ role: 'user', content: 'why did Myntra slow in Nov' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'how did you calculate this?' }] });
ok(/why did Myntra slow in Nov/.test(how.text) && /period vs the month before/.test(how.text) && /Source: Sales/.test(how.text) && !/₹\s?\d/.test(how.text), `"how did you calculate this?" explains the last answer, no numbers: ${String(how.text).slice(0, 300)}`);
const tg = await chatInProcess({ user, access, messages: [{ role: 'user', content: 'what is the target for March 2027?' }] });
ok(/P&L tab/.test(tg.text) && !/58\.58/.test(tg.text), `targets refused for a person without the key: ${tg.text}`);
const tgA = await chatInProcess({ user: { ...user, email: 'admin.user@myfrido.com' }, access: { isAdmin: true, tabs: [] }, messages: [{ role: 'user', content: 'what is the target for March 2027?' }] });
ok(/₹58\.58 Cr/.test(tgA.text), `admin sees the March 2027 target: ${tgA.text}`);

// cache leak: admin first, restricted user second (same question, same day)
_clearAnalystMemo(); _clearSeriesCache();
const adm = await chatInProcess({ user: { ...user, email: 'admin.user@myfrido.com' }, access: { isAdmin: true, tabs: [] }, messages: [{ role: 'user', content: 'why did Myntra slow in Nov' }] });
const res = await chatInProcess({ user, access, messages: [{ role: 'user', content: 'why did Myntra slow in Nov' }] });
const wRes = await wa.preview({ phone: PHONE, text: 'why did Myntra slow in Nov' });
ok(/Ad spend/.test(String(adm.text)) && hasAd(String(adm.text)), `admin's answer carries ad spend (so the leak check means something): ${String(adm.text).slice(0, 300)}`);
ok(!hasAd(String(res.text)) && !/Ad spend \(/.test(String(res.text)), `cache leak: restricted /chat answer has no ad spend: ${String(res.text).slice(0, 300)}`);
ok(!hasAd(String(wRes.messages?.map(m => m.text).join('\n'))), 'cache leak: restricted /whatsapp/preview answer has no ad spend');

mock.close();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-analyst-perm: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-analyst-perm: ${n} checks passed (30 questions × /chat + /whatsapp/preview, ${inCode} answered in code, cache-leak check)`);
process.exit(0);
