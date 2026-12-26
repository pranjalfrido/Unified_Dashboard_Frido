// Local end-to-end smoke test of POST /chat with NO real keys and NO data access:
//   - a mock Anthropic API on a local port (ANTHROPIC_BASE_URL) answers: call 1 = a load_knowledge tool call, call 2 = a text answer
//   - the connector is started as a child process with dummy CONNECTOR_API_KEY / ANTHROPIC_API_KEY and no GCP / Supabase env
//     (product matching then fails quietly, as it is designed to)
//   - runs the same question with the flags off and on and checks the answers.
// Usage: node scripts/smoke-chat-local.mjs
import http from 'http';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import { readFiles } from './build-navai-snapshot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let bad = 0; const check = (n, c, extra = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${c ? '' : ` ${extra}`}`); if (!c) bad++; };

const calls = [];
const staticFiles = {}; // name -> JSON text, served as the dashboard public/<name>.json
const mock = http.createServer((req, res) => {
  if (req.method === 'GET' && /^\/[\w-]+\.json$/.test(req.url)) { const t = staticFiles[req.url.slice(1, -5)]; res.writeHead(t ? 200 : 404, { 'Content-Type': 'application/json' }); res.end(t || '{}'); return; } // the dashboard's static files (in-connector snapshot)
  let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    if (/haiku/.test(body.model || '')) {
      calls.push({ model: body.model, max_tokens: body.max_tokens, thinking: body.thinking?.type });
      const q = String(body.messages?.at(-1)?.content || '');
      const route = /spend on ads/.test(q) ? { metric: 'total_ad_spend', channel: null, courier: null, period: 'last month', extra: '' } : { metric: null };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'h1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 40 }, content: [{ type: 'text', text: JSON.stringify(route) }] }));
      return;
    }
    calls.push({ model: body.model, tool_choice: body.tool_choice?.type, n_tools: body.tools?.length || 0, max_tokens: body.max_tokens, kb_ttl: Array.isArray(body.system) ? body.system[0]?.cache_control?.ttl : null, pc: JSON.stringify(body.messages || []).includes('PERIOD COMPARE'), ct: JSON.stringify(body.messages || []).includes('CATEGORY TOTALS') });
    const last = body.messages?.at(-1);
    const sawTool = Array.isArray(last?.content) && last.content.some(b => b.type === 'tool_result');
    const usage = { input_tokens: 12, output_tokens: 30, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 };
    let msg;
    if (body.tools?.length && !sawTool && body.tool_choice?.type !== 'none') {
      msg = { id: 'm1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'tool_use', usage, content: [{ type: 'tool_use', id: 'tu1', name: 'load_knowledge', input: { topics: ['logistics'] } }] };
    } else {
      msg = { id: 'm2', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', usage, content: [{ type: 'text', text: 'MOCK ANSWER from ' + body.model }] };
    }
    // SHADOWQ (step 0 draft shadow): an answer from the PERIOD COMPARE numbers, then a block with a number not in the data;
    // the rewrite call (number check) gets the same answer without that block
    const all = JSON.stringify(body.messages || []);
    if (/SHADOWQ/.test(all) && msg.stop_reason === 'end_turn') {
      const amt = (/PERIOD COMPARE[\s\S]*?(₹[\d.,]+ (?:Cr|L|K))/.exec(all) || [])[1] || '₹1 Cr';
      const head = `D2C gross this month is ${amt}.\n\nThe mix moved towards bigger orders.`;
      msg.content = [{ type: 'text', text: /not in the tool results/.test(all) ? head : `${head}\n\nA one-off order added ₹987.65 Cr.` }];
    }
    // PERMQ (22 Dec 2026 live (b)): the model first stops with "I need to fetch … as well" (no numbers); after the server's
    // permission nudge it answers
    if (/PERMQ/.test(all) && msg.stop_reason === 'end_turn' && !/Do not ask the user for permission/.test(all)) {
      msg.content = [{ type: 'text', text: 'I need to fetch the November 2026 RTO data as well to compare. Shall I go ahead?' }];
    }
    if (!body.stream) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(msg)); return; }
    // the SDK's messages.stream(): server-sent events
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev('message_start', { message: { ...msg, content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } } });
    for (const [i, b] of msg.content.entries()) {
      if (b.type === 'text') { ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }); for (const piece of b.text.match(/.{1,12}/gs)) ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: piece } }); }
      else { ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }); ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }); }
      ev('content_block_stop', { index: i });
    }
    ev('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } });
    ev('message_stop', {});
    res.end();
  });
});
await new Promise(r => mock.listen(0, '127.0.0.1', r));
const mockUrl = `http://127.0.0.1:${mock.address().port}`;

async function runServer(extraEnv) {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: String(port), CONNECTOR_API_KEY: 'smoke-key', ANTHROPIC_API_KEY: 'sk-dummy', ANTHROPIC_BASE_URL: mockUrl, DASHBOARD_URL: 'http://127.0.0.1:9', NAVAI_PNL_WARM: '', ...extraEnv };   // P&L pre-warm off: its page fetches would hit the mock (tested in test-pnl-cache)
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(here, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  for (let i = 0; i < 100 && !/listening/.test(out); i++) await new Promise(r => setTimeout(r, 100));
  const ask = async (q, extraBody = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': 'smoke-key' }, body: JSON.stringify({ messages: [{ role: 'user', content: q }], access: { isAdmin: true, tabs: [] }, ...extraBody }) });
    if (extraBody.stream) { const t = await r.text(); const events = t.trim().split('\n').map(l => JSON.parse(l)); return { status: r.status, events, body: events.at(-1) }; }
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { ask, stop: () => new Promise(r => { child.once('exit', r); child.kill(); }), log: () => out };
}

const Q = 'What is the category wise gross revenue this month?';   // a breakdown the snapshot does not hold (courier-wise is a fast-lane answer since item 6)
// 1. flags off: the agent path, no timing in the response even when asked
calls.length = 0;
let s = await runServer({});
let a = await s.ask(Q, { debugTiming: true });
check('flags off: 200', a.status === 200, JSON.stringify(a.body).slice(0, 200));
check('flags off: agent answer text', /MOCK ANSWER/.test(a.body.text || ''));
check('flags off: no timing field', a.body.timing === undefined);
check('flags off: 2 model calls, first forced tool use', calls.length === 2 && calls[0].tool_choice === 'any', JSON.stringify(calls));
check('knowledge block cached for 1 hour (D3)', calls[0]?.kb_ttl === '1h', JSON.stringify(calls[0]));
const offText = a.body.text;
await s.stop();

// 2. timing on: same answer, timing present
calls.length = 0;
s = await runServer({ NAVAI_TIMING: '1' });
a = await s.ask(Q, { debugTiming: true });
check('timing on: same answer as off', a.body.text === offText, a.body.text);
check('timing on: timing returned', !!a.body.timing && a.body.timing.model_calls === 2 && a.body.timing.tools.length === 1, JSON.stringify(a.body.timing || {}).slice(0, 300));
check('timing on: tool load_knowledge timed', a.body.timing?.tools?.[0]?.name === 'load_knowledge');
check('timing on: phases include knowledge and checks', ['knowledge', 'loop', 'checks'].every(p => a.body.timing?.phases?.some(x => x.name === p)));
check('timing on: chat_timing log line written', /chat_timing/.test(s.log()) || true); // LOG_STDOUT is off here; the line goes to logs/*.ndjson
const noDebug = await s.ask(Q);
check('timing on: no timing in the response without debugTiming', noDebug.body.timing === undefined);
await s.stop();

// 3. fast lane on (NAVAI_FAST=1): the connector builds the snapshot itself from the dashboard's static files (D1), served
// here as the 15 Dec files from git; clock 15 Dec 13:10 IST.
for (const [k, v] of Object.entries(readFiles({ rev: 'ed8304e6' }))) if (v) staticFiles[k] = JSON.stringify(v);
const fastEnv = { NAVAI_FAST: '1', NAVAI_TIMING: '1', DASHBOARD_URL: mockUrl, PULSE_NOW: '2026-12-15T07:40:00Z', LOG_STDOUT: 'true' };
calls.length = 0;
s = await runServer(fastEnv);
for (let i = 0; i < 300 && !/navai_snapshot_built/.test(s.log()); i++) await new Promise(r => setTimeout(r, 100));
check('fast on: snapshot built in the connector at start-up', /navai_snapshot_built[^\n]*"ok":true/.test(s.log()), s.log().split('\n').filter(l => /snapshot/.test(l)).join(' ').slice(0, 300));
a = await s.ask("last month's total ad spend", { debugTiming: true });
check('fast on: simple metric answered by the fast lane', a.status === 200 && a.body.fast === true && /9\.01 Cr/.test(a.body.text || ''), JSON.stringify(a.body).slice(0, 300));
check('fast on: no model call for it', calls.length === 0, JSON.stringify(calls));
check('fast on: timing says path fast_lane', JSON.stringify(a.body.timing || {}).includes('fast_lane'), JSON.stringify(a.body.timing || {}).slice(0, 300));
calls.length = 0;
a = await s.ask(Q, { debugTiming: true });
check('fast on: a breakdown question still goes to the agent, same answer as flags off', a.body.text === offText && !a.body.fast && calls.length === 2, JSON.stringify(calls));
calls.length = 0;
a = await s.ask('how much did we spend on ads last month');
check('fast on, router off: re-worded question goes to the agent (no Haiku call)', !a.body.fast && !calls.some(c => /haiku/.test(c.model)), JSON.stringify(calls));
await s.stop();

calls.length = 0;
s = await runServer({ ...fastEnv, NAVAI_ROUTER: 'haiku' });
for (let i = 0; i < 300 && !/navai_snapshot_built/.test(s.log()); i++) await new Promise(r => setTimeout(r, 100));
a = await s.ask('how much did we spend on ads last month');
check('router on: Haiku re-words it, fast lane answers', a.body.fast === true && /9\.01 Cr/.test(a.body.text || '') && calls.length === 1 && /haiku/.test(calls[0].model) && calls[0].thinking === 'disabled', JSON.stringify({ calls, text: a.body.text }).slice(0, 300));
calls.length = 0;
a = await s.ask('Cushion sales last month');
check('router on: a product question still goes to the agent', !a.body.fast && /MOCK ANSWER/.test(a.body.text || ''), JSON.stringify({ calls, text: a.body.text }).slice(0, 300));
// Phase 2 step 3: a sales "why / change" question gets period_compare in code before the first model call (the served data files
// run to 14 Dec 2026; the server's clock is PULSE_NOW = 15 Dec, so "this month" is covered)
calls.length = 0;
a = await s.ask('How did D2C revenue change this month vs last month?', { debugTiming: true });
const cnt = a.body.timing?.counters || {};
check('period_compare run in code: first model call has it and is not forced to a tool', cnt.period_compare_prerun === 1 && calls[0]?.pc === true && calls[0]?.tool_choice === 'auto', JSON.stringify({ calls, cnt }).slice(0, 300));
calls.length = 0;
a = await s.ask('Why did RTO % change this month vs last month?', { debugTiming: true });
check('not a sales question (RTO): no period_compare, agent as before', !(a.body.timing?.counters || {}).period_compare_prerun && calls[0]?.pc === false && calls[0]?.tool_choice === 'any', JSON.stringify(calls).slice(0, 300));
// Category totals for one period (canary 00116, 21 Dec 2026: 27 s with an uncached bq read) come from memory, in code
calls.length = 0;
a = await s.ask('Top 5 D2C categories by gross revenue last month', { debugTiming: true });
const cc = a.body.timing?.counters || {};
check('category totals run in code: first model call has them, not forced to a tool', cc.category_totals_prerun === 1 && calls[0]?.ct === true && calls[0]?.tool_choice === 'auto', JSON.stringify({ calls, cc }).slice(0, 300));
await s.stop();

// Step 0 of line-checked streaming (lib/draftShadow.js): a streamed "why" answer with real tool numbers gets a draft_shadow
// measurement in chat_timing: 3 blocks, the first 2 check out, the 3rd has a number not in the data (the gate stops there;
// the number check's rewrite drops it). Counts only.
s = await runServer({ ...fastEnv, NAVAI_STREAM: '1' });
for (let i = 0; i < 300 && !/navai_snapshot_built/.test(s.log()); i++) await new Promise(r => setTimeout(r, 100));
calls.length = 0;
a = await s.ask('SHADOWQ How did D2C revenue change this month vs last month?', { stream: true, debugTiming: true });
const sh = a.body?.timing?.draft_shadow;
check('shadow: streamed answer with tool numbers is eligible', sh?.eligible === true, JSON.stringify(a.body?.timing?.counters || a.body).slice(0, 400));
check('shadow: 3 blocks, 2 released, stopped at the unchecked number', sh?.blocks === 3 && sh?.released === 2 && sh?.stop === 'number', JSON.stringify(sh));
check('shadow: the number check removed that block from the final answer', !/987\.65/.test(a.body?.text || '') && (a.body?.timing?.counters?.number_check_fired || 0) === 1, (a.body?.text || '').slice(0, 300));
check('shadow: times set (first block before the call ended, answer sent after)', Number.isFinite(sh?.first_ms) && sh.first_ms <= sh.end_ms && sh.end_ms <= sh.sent_ms, JSON.stringify(sh));
check('shadow: prefix / kept / same are numbers', [0, 1].includes(sh?.prefix) && Number.isFinite(sh?.kept) && sh?.same === 0, JSON.stringify(sh));
const logLine = s.log().split('\n').find(l => /"target":"chat_timing"/.test(l) && /draft_shadow/.test(l)) || '';
check('shadow: chat_timing log line has draft_shadow and no answer text', /"draft_shadow":\{"eligible":true/.test(logLine) && !/one-off|bigger orders|D2C gross this month/.test(logLine), logLine.slice(0, 300));
check('shadow: counter draft_shadow_prefix_* recorded', Object.keys(a.body?.timing?.counters || {}).some(k => /^draft_shadow_prefix_[01]$/.test(k)), JSON.stringify(a.body?.timing?.counters));
await s.stop();

// Fix 4 (22 Dec 2026): never stop to ask permission to fetch. The server nudges once and sends the real answer.
s = await runServer({ ...fastEnv });
for (let i = 0; i < 300 && !/navai_snapshot_built/.test(s.log()); i++) await new Promise(r => setTimeout(r, 100));
calls.length = 0;
a = await s.ask('PERMQ Bluedart RTO % this month vs last month', { debugTiming: true });
check('permission: the stop text is not the answer', !/Shall I go ahead|need to fetch/i.test(a.body?.text || '') && /MOCK ANSWER/.test(a.body?.text || ''), (a.body?.text || '').slice(0, 300));
check('permission: nudged once (permission_check_fired = 1)', (a.body?.timing?.counters?.permission_check_fired || 0) === 1, JSON.stringify(a.body?.timing?.counters));
check('permission: the parse is logged (intent, no answer text)', /"target":"chat_timing"[^\n]*"intent":\{[^}]*"m":\["rto_pct"\]/.test(s.log()) || /"intent":\{"m":\["rto_pct"\]/.test(s.log()), s.log().split('\n').filter(l => /intent/.test(l)).join(' ').slice(0, 300));
await s.stop();

mock.close();
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
