// List / channel hotfix (lib/hotfixLists.js, NAVAI_HOTFIX_LISTS=1; 2 Jan 2027 live 00207-xit WhatsApp chats). Offline: a local
// mock stands in for the model API and the dashboard; the P&L tabs are mock summaries put in the P&L cache (no BigQuery).
//   golden (exact chats):
//     (a) after the D2C loss list, "give me the channel wise net revenue we generated for the last month GIVE ME COMPLETE LIST AT
//         ONCE" → the verified channel table, not the loss list
//     (b) right after it, "gve me full list at once please" → the channel table in full, not the older loss list
//   + 20 variants (English / Hinglish, caps, typos) through /chat AND /whatsapp/preview; the switch off = today's behaviour;
//   unit checks: own-subject rule, follow-up root, channel lane (every tab, exact ₹, Total = sum, left-out tabs without numbers,
//   failed tab, Returns % left to the Sales definition), the answer checker's rounded / estimated figures.
//   node scripts/test-hotfix-lists.mjs
process.env.PULSE_NOW = process.env.PULSE_NOW || '2027-01-02T06:00:00Z';   // "last month" = Dec 2026 (the live chat's day)
import http from 'http';
import fs from 'node:fs';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/loss-d2c-dec-2026.json', import.meta.url), 'utf8'));

const { parseIntent } = await import('../lib/intent.js');
const H = await import('../lib/hotfixLists.js');
const { listFollowUp } = await import('../lib/listFollowUp.js');
const { wantsLossList } = await import('../lib/lossList.js');
const { wantsTopList } = await import('../lib/topList.js');
const { TABS } = await import('../lib/pnlTool.js');
const { PNL_CHANNELS } = await import('../lib/metricRegistry.js');

const LOSS_Q = 'Last months top 20 loss making products in d2c';
const CHAT_A = 'give me the channel wise net revenue we generated for the last month GIVE ME COMPLETE LIST AT ONCE';
const CHAT_B = 'gve me full list at once please';
// 10 own-subject questions after the loss list (→ channel table) and 10 list-only follow-ups after the channel table (→ it in full)
const A = [CHAT_A, 'NET REVENUE CHANNEL WISE LAST MONTH FULL LIST', 'channelwise net rev last month complete list pls', 'net revenue by channel for december, all of them',
  'har channel ka net revenue pichle mahine poori list', 'channel wise cm2 last month full list at once', 'give me channel-wise gross revenue last month everything',
  'sab channels ka net revenue december saari list', 'CM1 per channel dec complete list', 'give me the channel wise net revenue we generated for the last month'];
const B = [CHAT_B, 'GIVE ME FULL LIST', 'poori list bhejo', 'saari list dikhao', 'sab dikhao', 'complete list please', 'ful list at once', 'everything', 'send me all', 'more'];
const isList = q => { try { const i = parseIntent(q, {}); return !!(wantsLossList(i, q) || wantsTopList(i, q) || H.wantsChannelLane(i, q)); } catch { return false; } };

// ── 1. own-subject rule ──
for (const q of A) ok(H.hasOwnSubject(q), `own subject: "${q}"`);
for (const q of B) ok(!H.hasOwnSubject(q), `no own subject: "${q}"`);
for (const q of ['same list with asp', 'give me all 20 list.. asp, gm%, cm1%, cm2%', 'full list for november', 'give me list of those top 20 products with mentioned details']) ok(!H.hasOwnSubject(q) || /those|same/.test(q), `a list follow-up keeps working: "${q}"`);
for (const q of B) ok(H.ALLROWS.test(q) || /^more$/.test(q), `list words recognised: "${q}"`);

// ── 2. the follow-up root ──
{
  ok(H.hotfixFollowUp({ question: CHAT_A, prior: [LOSS_Q], isList }) === null, '(a) unit: its own subject → not a follow-up of the loss list');
  ok(listFollowUp({ question: CHAT_A, prior: [LOSS_Q], isList: q => { const i = parseIntent(q, {}); return !!(wantsLossList(i, q) || wantsTopList(i, q)); } })?.question === LOSS_Q, '(a) unit: today\'s rule (switch off) re-runs the loss list — the bug, kept when off');
  const f = H.hotfixFollowUp({ question: CHAT_B, prior: [LOSS_Q, CHAT_A], isList, prevAssistant: '| Channel | Net revenue |' });
  ok(f?.question === CHAT_A && f.n === 100 && f.explicit, `(b) unit: the most recent list = the channel question, every row (${JSON.stringify(f)})`);
  ok(H.hotfixFollowUp({ question: CHAT_B, prior: [LOSS_Q, 'stock of knee cap'], isList }) === null, 'latest subject question not a list → no follow-up (never an older list)');
  const g = H.hotfixFollowUp({ question: CHAT_B, prior: [LOSS_Q], isList, prevAssistant: '| 1 | X |' });
  ok(g?.question === LOSS_Q && g.n === 100 && g.explicit && g.offset === 0, `full list after the loss list → every loss row (${JSON.stringify(g)})`);
  const m = H.hotfixFollowUp({ question: 'more', prior: [LOSS_Q], isList, prevAssistant: '| 1 | X |\n| 2 | Y |' });
  ok(m?.question === LOSS_Q && m.offset === 2 && m.n === 2 && m.via === 'more', `"more" after a numbered list = the next page, as today (${JSON.stringify(m)})`);
  const s = H.hotfixFollowUp({ question: 'same list with asp', prior: [LOSS_Q], isList });
  ok(s?.question === LOSS_Q && s.detail && s.n === 20, `"same list with asp" still a follow-up (${JSON.stringify(s)})`);
  const c = H.hotfixFollowUp({ question: 'give me all 20 list.. asp, gm%, cm1%, cm2%', prior: [LOSS_Q], isList });
  ok(c?.question === LOSS_Q && c.n === 20 && c.detail, `"all 20 list.. asp, gm%" still a follow-up (${JSON.stringify(c)})`);
  const p = H.hotfixFollowUp({ question: 'full list for november', prior: [LOSS_Q], isList });
  ok(p?.question === LOSS_Q, 'a period alone modifies the recent list (as today)');
  ok(H.hotfixFollowUp({ question: 'why are these losing money', prior: [LOSS_Q], isList }) === null, 'a "why" is a new question');
}

// ── 3. the channel lane, unit level with mock deps ──
const money = i => ({ gross: 1234567.89 * (i + 1) + 11, net: 987654.32 * (i + 1) ** 1.37 + 7 * i, cm1: 123456.78 * (i + 1) - 3, cm2: (i % 3 === 0 ? -1 : 1) * 45678.91 * (i + 1), units: 100 * (i + 1), returnRev: 11111 * (i + 1), cogs: 300000 * (i + 1), gm: 400000 * (i + 1), snd: 50000, spend: 80000 * (i + 1), fvRows: [] });
const SUMS = Object.fromEntries(PNL_CHANNELS.map((ch, i) => [TABS[ch], money(i)]));
const deps = (allowedTabs = null, fail = []) => ({
  getSummary: async tab => { if (fail.includes(tab)) throw new Error('page error'); return { summary: SUMS[tab], asOf: '2027-01-02T05:00:00Z', source: 'warm' }; },
  access: tab => (!allowedTabs || allowedTabs.includes(tab) ? { ok: true } : { ok: false, text: 'no access' }),
});
const intentOf = q => parseIntent(q, {});
const tableRows = t => t.split('\n').filter(l => /^\| /.test(l) && !/^\| Channel/.test(l));
{
  const r = await H.channelPnlAnswer(intentOf(CHAT_A), CHAT_A, deps());
  ok(r?.text && /Verified · matches P&L/.test(r.text), 'lane: label "Verified · matches P&L"');
  const rows = tableRows(r.text);
  ok(rows.length === PNL_CHANNELS.length + 1 && /\*\*Total\*\*/.test(rows.at(-1)), `lane: every P&L channel + Total (${rows.length})`);
  ok(!/\bmore\b/i.test(r.text.replace(/Ask "last month"/, '')) && !/\d+ more/.test(r.text), 'lane: never "N more"');
  ok(H.tableTotalOk(r.text), 'lane: Total = sum of the rows (checker)');
  ok(!/₹\d+\.00 (?:L|Cr)/.test(r.text), 'lane: no ".00" placeholders (exact values)');
  ok(r.text.includes('₹') && r.text.includes(`| D2C |`) && r.text.includes('| Myntra |'), 'lane: channel names + ₹');
  ok(/Dec 2026/.test(r.text.split('\n')[0]), `lane: period = last month (${r.text.split('\n')[0]})`);
  ok(r.waAll === true, 'lane: WhatsApp sends every row');
  ok(H.roundedFigures(r.text).length === 0, 'lane: its own answer passes the rounded-figure check');
  const sum = Object.values(SUMS).reduce((a, s) => a + s.net, 0);
  const { formatRupees } = await import('../lib/format.js');
  ok(rows.at(-1).includes(formatRupees(sum)), `lane: Total net = ${formatRupees(sum)}`);
  // CM2: value + % columns, Total % = total CM2 ÷ total net
  const c = await H.channelPnlAnswer(intentOf('channel wise cm2 last month'), 'channel wise cm2 last month', deps());
  ok(/\| Channel \| CM2 \| CM2 % \|/.test(c.text) && H.tableTotalOk(c.text) && /-₹/.test(c.text), 'lane CM2: CM2 ₹ + % columns, negatives shown, Total = sum');
  // permissions: two tabs → two rows; the rest named as left out, with no numbers
  const p = await H.channelPnlAnswer(intentOf(CHAT_A), CHAT_A, deps(['shopify', 'amazon']));
  const prow = tableRows(p.text);
  ok(prow.length === 3 && /\| D2C \|/.test(p.text) && /\| Amazon \|/.test(p.text), 'perm: only the two tabs the person can open');
  const leftLine = p.text.split('\n').find(l => /^Left out/.test(l)) || '';
  ok(/Flipkart/.test(leftLine) && /Myntra/.test(leftLine) && !/\d/.test(leftLine), `perm: left-out tabs named, no numbers (${leftLine})`);
  ok(!p.text.includes(formatRupees(SUMS.flipkart.net)), 'perm: no Flipkart number anywhere');
  ok(H.tableTotalOk(p.text) && prow.at(-1).includes(formatRupees(SUMS.shopify.net + SUMS.amazon.net)), 'perm: Total = sum of the rows shown');
  ok(await H.channelPnlAnswer(intentOf(CHAT_A), CHAT_A, deps([])) === null, 'perm: no P&L tab → the lane steps aside (agent answers from Sales, as today)');
  const f = await H.channelPnlAnswer(intentOf(CHAT_A), CHAT_A, deps(null, ['zepto']));
  ok(/Not available for this period.*Zepto/.test(f.text) && !/\| Zepto \|/.test(f.text) && H.tableTotalOk(f.text), 'failed tab: named, not in the table or total');
  // Returns %: alone → the fast lane (Sales / Overview definition); with money → a pointer, never a P&L-tab return %
  ok(H.wantsChannelLane(intentOf('channel wise return % last month'), 'channel wise return % last month') === null, 'returns alone: not this lane (fast lane = Sales definition)');
  const rr = await H.channelPnlAnswer(intentOf('channel wise net revenue and return % last month'), 'channel wise net revenue and return % last month', deps());
  ok(rr && !/\| Return/.test(rr.text) && /Sales \/ Overview channel Return %/.test(rr.text), 'returns + money: no P&L return % column, one definition named');
  // not this lane
  for (const q of ['why did net revenue drop by channel last month', 'D2C net revenue last month', 'amazon net revenue channel wise', 'net revenue last month', 'stock by channel'])
    ok(H.wantsChannelLane(intentOf(q), q) === null, `not the channel lane: "${q}"`);
  for (const q of A) ok(!!H.wantsChannelLane(intentOf(q), q), `channel lane takes: "${q}"`);
}

// ── 4. answer checker: rounded / estimated figures ──
{
  const live = 'Net revenue by channel:\n| Myntra | ₹88.00 L |\n| Flipkart | ₹73.00 L |\n| Zepto | ₹21.00 L |\n| Instamart | ₹14.00 L |\n| Nykaa | ₹11.00 L |\n…and 4 more';
  const r = H.roundedFigures(live);
  ok(r.length === 5 && r.includes('₹88.00 L'), `checker: the live answer's five ".00 L" values flagged (${r})`);
  ok(H.roundedFigures('D2C ₹88.00 L, Amazon ₹73.12 L').length === 0, 'checker: one .00 value alone is not flagged (can be exact)');
  ok(H.roundedFigures('Flipkart made around ₹73 L last month').length === 1, 'checker: "around ₹73 L" flagged');
  ok(H.roundedFigures('~₹21.5 L on Zepto').length === 1, 'checker: "~₹21.5 L" flagged');
  ok(H.roundedFigures('target ₹50.00 L and ₹20.00 L', { userText: 'target ₹50.00 L and ₹20.00 L' }).length === 0, 'checker: figures the person wrote are not flagged');
  ok(H.roundedFigures('₹0.00 L and ₹0.00 Cr').length === 0, 'checker: zeros are not flagged');
}

// ── 5. end to end: /chat and /whatsapp/preview (the real pipeline, in process) ──
const calls = [];
const textOf = c => (typeof c === 'string' ? c : (c || []).map(b => (b.type === 'text' ? b.text : '')).join('\n'));
const mock = http.createServer((req, res) => {
  let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
    const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/v1/messages')) {
      const body = JSON.parse(raw || '{}'); calls.push(body);
      return send(200, { id: `m${calls.length}`, type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: 'text', text: 'AGENT ANSWER: see the Sales page.' }] });
    }
    return send(404, { error: 'not in mock' });
  });
});
await new Promise(r => mock.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${mock.address().port}`;
Object.assign(process.env, { PORT: '0', ANTHROPIC_API_KEY: 'test-not-used', ANTHROPIC_BASE_URL: base, DASHBOARD_URL: base, LOG_STDOUT: '0',
  NAVAI_API_SECRET: 'hotfix-navai-secret-0123456789-0123456789', CONNECTOR_API_KEY: 'hotfix-connector-key-0123456789', NAVAI_LISTS: '1', NAVAI_HOTFIX_LISTS: '1' });   // test values only
for (const k of ['GCP_SA_KEY', 'GCP_SA_KEY_FILE', 'SUPABASE_DB_URL', 'NAVAI_FAST', 'NAVAI_WHY', 'NAVAI_ROUTER', 'NAVAI_SNAPSHOT_URL']) delete process.env[k];
const { pnlCachePut } = await import('../lib/pnlCache.js');
const S = '2026-12-01', E = '2026-12-31';
for (const [tab, s] of Object.entries(SUMS)) pnlCachePut(tab, S, E, { summary: tab === 'shopify' ? { ...s, fvRows: fixture.summary.fvRows } : s, asOf: '2027-01-02T05:00:00Z', source: 'warm' });
const { chatInProcess } = await import('../server.js');
const { createWhatsApp } = await import('../lib/whatsapp.js');
const ALL_PNL = PNL_CHANNELS.map(ch => `pnl:${TABS[ch]}`);
const admin = { user: { email: 'hotfix.admin@myfrido.com', role: 'analyst', name: 'Admin', channel: 'dashboard' }, access: { isAdmin: true, tabs: ['ask'] } };
const people = { '+919800000901': admin };
let phoneN = 902;
const wa = createWhatsApp({ env: { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111' }, log: () => {},
  meta: { text: async () => ({ ok: true }), interactive: async () => ({ ok: true }), document: async () => ({ ok: true }) },
  lookup: async e164 => { const p = people[e164]; return p ? { email: p.user.email, full_name: p.user.name, enabled: true, is_active: true, is_admin: !!p.access.isAdmin, tabs: p.access.tabs } : null; },
  answer: a => chatInProcess(a) });
const newPhone = who => { const ph = `+9198000${String(phoneN++).padStart(5, '0')}`; people[ph] = who; return ph; };

const isLoss = t => /negative CM2/.test(t);
const isChannel = t => /Verified · matches P&L/.test(t) && /\*\*Total\*\*|Total/.test(t);
async function chat(who, turns) {
  const messages = [], out = [];
  for (const q of turns) {
    messages.push({ role: 'user', content: q });
    const r = await chatInProcess({ user: who.user, access: who.access, messages: messages.map(m => ({ ...m })) });
    const t = String(r.text || r.error || '');
    out.push(t); messages.push({ role: 'assistant', content: t });
  }
  return out;
}
async function whatsapp(who, turns) {
  const ph = newPhone(who), out = [];
  for (const q of turns) { const w = await wa.preview({ phone: ph, text: q }); out.push(String((w.messages || []).map(m => m.text).join('\n'))); }
  return out;
}

// golden: the exact chats
for (const [surface, run] of [['/chat', chat], ['/whatsapp/preview', whatsapp]]) {
  const [t0, ta, tb] = await run(admin, [LOSS_Q, CHAT_A, CHAT_B]);
  ok(isLoss(t0), `${surface} golden: turn 1 = the D2C loss list: ${t0.slice(0, 160)}`);
  ok(isChannel(ta) && !isLoss(ta), `${surface} golden (a): the channel table, not the loss list: ${ta.slice(0, 200)}`);
  ok(isChannel(tb) && !isLoss(tb), `${surface} golden (b): the channel table again in full, not the older loss list: ${tb.slice(0, 200)}`);
  for (const t of [ta, tb]) ok(/D2C/.test(t) && /Myntra/.test(t) && /Flipkart/.test(t) && /Instamart/.test(t) && !/\d+ more/.test(t) && !/₹\d+\.00 L/.test(t), `${surface} golden: every channel, exact values, no "N more": ${t.slice(0, 300)}`);
  if (surface === '/chat') ok(H.tableTotalOk(ta) && H.tableTotalOk(tb), '/chat golden: Total = sum of the rows');
}
// 20 variants: A[i] after the loss list, then B[i]
for (let i = 0; i < A.length; i++) {
  for (const [surface, run] of [['/chat', chat], ['/whatsapp/preview', whatsapp]]) {
    const [, ta, tb] = await run(admin, [LOSS_Q, A[i], B[i]]);
    ok(isChannel(ta) && !isLoss(ta), `${surface} variant A${i + 1} "${A[i]}" → channel table: ${ta.slice(0, 160)}`);
    ok(isChannel(tb) && !isLoss(tb), `${surface} variant B${i + 1} "${B[i]}" → channel table again: ${tb.slice(0, 160)}`);
  }
}
// permissions end to end: two P&L tabs; none (Sales only)
{
  const two = { user: { email: 'hotfix.two@myfrido.com', role: 'analyst', name: 'Two', channel: 'dashboard' }, access: { isAdmin: false, tabs: ['ask', 'sales:all', 'pnl:shopify', 'pnl:amazon'] } };
  const [t] = await chat(two, [CHAT_A]);
  ok(isChannel(t) && /\| D2C \|/.test(t) && /\| Amazon \|/.test(t) && !/\| Flipkart \|/.test(t) && /Left out.*Flipkart/.test(t), `perm e2e: two tabs shown, the rest left out: ${t.slice(0, 300)}`);
  const none = { user: { email: 'hotfix.none@myfrido.com', role: 'analyst', name: 'None', channel: 'dashboard' }, access: { isAdmin: false, tabs: ['ask', 'sales:all'] } };
  const [u] = await chat(none, [CHAT_A]);
  ok(!isChannel(u) && !u.includes(SUMS.flipkart.net.toFixed(0)), `perm e2e: no P&L tab → not the P&L table (as today): ${u.slice(0, 160)}`);
}
// the switch off = today's behaviour: (a) re-runs the loss list (the live bug), no channel lane
{
  delete process.env.NAVAI_HOTFIX_LISTS;
  const [, ta] = await chat(admin, [LOSS_Q, CHAT_A]);
  ok(!isChannel(ta), `switch off: no channel lane (today's behaviour): ${ta.slice(0, 160)}`);
  process.env.NAVAI_HOTFIX_LISTS = '1';
}
mock.close();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-hotfix-lists: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-hotfix-lists: ${n} checks passed (golden (a)+(b) + 20 variants × /chat + /whatsapp/preview, lane, checker)`);
process.exit(0);
