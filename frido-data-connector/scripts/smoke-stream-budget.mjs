// Local smoke test of Phase 2 step 1 (streaming status lines + 60 / 90 s budget + parallel tool calls), NO real keys and NO
// data access: a mock Anthropic API on a local port, the connector as a child process with dummy keys (as smoke-chat-local).
//   1. stream:true + NAVAI_STREAM=1 → NDJSON: status lines (start / done), then one answer event
//   2. stream:true without NAVAI_STREAM → the same single JSON body as before
//   3. two tool calls in one turn run at the same time (2 × 1.5 s tools ≈ 1.5 s, not 3 s)
//   4. soft limit passed → the next model call has tool_choice none and the time-limit note
//   5. hard limit passed while the model is still writing → 200 with a "Partial answer", never empty
//   6. streamed reply: the mock answers streamed calls with SSE; "Writing the answer" starts as soon as the model writes
//      answer text (before "Checking the numbers"), a one-line text before a tool call does not count, and a streamed call
//      that runs past the hard limit is aborted (partial answer at the limit)
//   7. step 0 shadow (lib/draftShadow.js): a streamed answer gets draft_shadow in chat_timing (counts only); plain JSON does not
// Usage: node scripts/smoke-stream-budget.mjs
import http from 'http';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
let bad = 0; const check = (n, c, extra = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${c ? '' : ` ${extra}`}`); if (!c) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const calls = [];
const mock = http.createServer((req, res) => {
  if (req.method === 'GET') { res.writeHead(404); res.end('{}'); return; }
  let raw = ''; req.on('data', c => { raw += c; }); req.on('end', async () => {
    const body = JSON.parse(raw || '{}');
    const c0 = body.messages?.[0]?.content;
    const first = typeof c0 === 'string' ? c0 : JSON.stringify(c0 || '');
    const last = body.messages?.at(-1);
    const sawTool = Array.isArray(last?.content) && last.content.some(b => b.type === 'tool_result');
    const timeNote = Array.isArray(last?.content) && last.content.some(b => b.type === 'text' && /Time limit/.test(b.text || ''));
    calls.push({ q: first.slice(0, 3000), tool_choice: body.tool_choice?.type, sawTool, timeNote, stream: !!body.stream });   // 3000: the parsed-question block (lib/intent.js) now comes first
    const usage = { input_tokens: 12, output_tokens: 30, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 };
    const delay = /SLOWWRITE/.test(first) && sawTool ? 9000 : /SLOW/.test(first) && !sawTool ? 1500 : 50;
    await sleep(delay);
    let msg;
    if (body.tools?.length && !sawTool && body.tool_choice?.type !== 'none') {
      msg = { id: 'm1', type: 'message', role: 'assistant', model: body.model, stop_reason: 'tool_use', usage, content: [
        { type: 'tool_use', id: 'tu1', name: 'load_knowledge', input: { topics: ['logistics'] } },
        { type: 'tool_use', id: 'tu2', name: 'load_knowledge', input: { topics: ['sales'] } }] };
    } else {
      msg = { id: 'm2', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', usage, content: [{ type: 'text', text: 'MOCK ANSWER' }] };
    }
    if (/LONGWRITE/.test(first) && msg.stop_reason === 'end_turn') msg.content[0].text = `MOCK ANSWER ${'and the words keep coming '.repeat(12)}`;
    if (/PREAMBLE/.test(first) && msg.stop_reason === 'tool_use') msg.content.unshift({ type: 'text', text: 'Let me check.' });
    if (res.destroyed) return;
    if (!body.stream) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(msg)); return; }
    // the SDK's messages.stream(): server-sent events, text in small pieces
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const ev = (type, data) => { if (!res.destroyed) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`); };
    ev('message_start', { message: { ...msg, content: [], stop_reason: null, usage: { ...usage, output_tokens: 1 } } });
    for (const [i, b] of msg.content.entries()) {
      if (b.type === 'text') {
        ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } });
        for (const piece of b.text.match(/.{1,20}/gs)) { ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: piece } }); await sleep(/LONGWRITE/.test(first) ? 60 : 5); }
      } else {
        ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
        ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      }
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
  const port = 19000 + Math.floor(Math.random() * 1000);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: String(port), CONNECTOR_API_KEY: 'smoke-key', ANTHROPIC_API_KEY: 'sk-dummy', ANTHROPIC_BASE_URL: mockUrl, DASHBOARD_URL: 'http://127.0.0.1:9', ...extraEnv };
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(here, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  for (let i = 0; i < 100 && !/listening/.test(out); i++) await sleep(100);
  const ask = async (q, extraBody = {}) => {
    const t0 = Date.now();
    const r = await fetch(`http://127.0.0.1:${port}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': 'smoke-key' }, body: JSON.stringify({ messages: [{ role: 'user', content: q }], access: { isAdmin: true, tabs: [] }, ...extraBody }) });
    const type = r.headers.get('content-type') || '';
    const text = await r.text();
    return { status: r.status, type, text, ms: Date.now() - t0, events: /ndjson/.test(type) ? text.trim().split('\n').map(l => JSON.parse(l)) : null, body: /json/.test(type) && !/ndjson/.test(type) ? JSON.parse(text) : null };
  };
  return { ask, stop: () => new Promise(r => { child.once('exit', r); child.kill(); }), log: () => out };
}

const Q = 'What is the category wise gross revenue this month?';
{
  const s = await runServer({ NAVAI_STREAM: '1', NAVAI_TIMING: '1' });
  const r = await s.ask(Q, { stream: true });
  check('stream: 200 + application/x-ndjson', r.status === 200 && /application\/x-ndjson/.test(r.type), r.type);
  const ev = r.events || [];
  const st = ev.filter(e => e.type === 'status');
  check('stream: first event is a status line', ev[0]?.type === 'status' && ev[0].text === 'Understanding the question', JSON.stringify(ev[0]));
  check('stream: tool status lines start and finish', st.some(e => e.text === 'Reading the metric definitions' && e.state === 'start') && st.some(e => e.text === 'Reading the metric definitions' && e.state === 'done' && Number.isFinite(e.ms)), JSON.stringify(st));
  check('stream: "Checking the numbers" shown', st.some(e => e.text === 'Checking the numbers'));
  check('stream: exactly one answer event, last', ev.filter(e => e.type === 'answer').length === 1 && ev.at(-1).type === 'answer' && /MOCK ANSWER/.test(ev.at(-1).text), JSON.stringify(ev.at(-1)));
  const r2 = await s.ask(Q);
  check('no stream flag in the body → plain JSON as before', r2.status === 200 && /application\/json/.test(r2.type) && /MOCK ANSWER/.test(r2.body?.text || ''), r2.type);
  await s.stop();
}
{
  const s = await runServer({});
  const r = await s.ask(Q, { stream: true });
  check('NAVAI_STREAM off → plain JSON even when the client asks to stream', r.status === 200 && /application\/json/.test(r.type) && !/ndjson/.test(r.type) && /MOCK ANSWER/.test(r.body?.text || ''), r.type);
  await s.stop();
}
{
  const s = await runServer({ NAVAI_BUDGET_SOFT_S: '1', NAVAI_BUDGET_HARD_S: '6', NAVAI_TIMING: '1' });
  calls.length = 0;
  const r = await s.ask(`SLOW ${Q}`, { debugTiming: true });
  const second = calls.filter(c => /SLOW/.test(c.q))[1];
  check('soft limit: the next model call writes the answer (tool_choice none)', second?.tool_choice === 'none', JSON.stringify(calls));
  check('soft limit: the time-limit note is sent', second?.timeNote === true, JSON.stringify(second));
  check('soft limit: an answer, not partial', r.status === 200 && /MOCK ANSWER/.test(r.body?.text || '') && !/Partial answer/.test(r.body?.text || ''), r.text.slice(0, 200));
  check('two tools in one turn ran together', (r.body?.timing?.counters?.tools_parallel || 0) === 1, JSON.stringify(r.body?.timing?.counters));
  const r2 = await s.ask(`SLOWWRITE ${Q}`, { debugTiming: true });
  check('hard limit: 200 with a partial answer, never empty', r2.status === 200 && /^\*\*Partial answer\*\* — the 6 s time limit/.test(r2.body?.text || ''), r2.text.slice(0, 300));
  check('hard limit: returned at the limit, not after the slow call', r2.ms < 8500, String(r2.ms));
  check('hard limit: counted in timing', r2.body?.timing?.partial === true, JSON.stringify(r2.body?.timing || {}).slice(0, 200));
  await s.stop();
}
{
  const s = await runServer({ NAVAI_STREAM: '1', NAVAI_TIMING: '1', LOG_STDOUT: 'true' });
  calls.length = 0;
  const r = await s.ask(`LONGWRITE ${Q}`, { stream: true, debugTiming: true });
  const ev = r.events || [];
  const at = (text, state) => ev.findIndex(e => e.type === 'status' && e.text === text && e.state === state);
  const w = at('Writing the answer', 'start'), rr = at('Reading the results', 'done'), ck = at('Checking the numbers', 'start');
  check('stream: "Writing the answer" starts while the model writes', w > 0, JSON.stringify(ev.filter(e => e.type === 'status')));
  check('stream: "Reading the results" closes first, "Checking the numbers" comes after', rr >= 0 && rr < w && w < ck, `${rr} ${w} ${ck}`);
  check('stream: "Writing the answer" also finishes', at('Writing the answer', 'done') > w && at('Writing the answer', 'done') < ck);
  check('stream: the answer is still one event, last, whole', ev.filter(e => e.type === 'answer').length === 1 && /^MOCK ANSWER and the words keep coming/.test(ev.at(-1).text || ''), JSON.stringify(ev.at(-1)).slice(0, 200));
  check('stream: the loop calls were streamed (SDK stream)', calls.length >= 2 && calls.every(c => c.stream), JSON.stringify(calls.map(c => c.stream)));
  const tm = ev.at(-1)?.timing?.models || [];
  check('stream: streamed calls still in chat_timing (tokens, stop)', tm.length >= 2 && tm.every(m => m.streamed && m.out === 30 && m.stop) && (ev.at(-1)?.timing?.counters?.status_writing || 0) === 1, JSON.stringify(tm));
  const ds = ev.at(-1)?.timing?.draft_shadow;
  // the mock's tools (load_knowledge) give no numbers, so the answer has no number check: measured as not eligible, with the reason
  check('stream: draft_shadow recorded for a streamed answer (counts only)', ds && ds.eligible === false && ds.why === 'no_number_check' && !/MOCK|words/.test(JSON.stringify(ds)), JSON.stringify(ds));
  check('stream: chat_timing log line has draft_shadow, no answer text in it', /"draft_shadow":\{"eligible":false,"why":"no_number_check"\}/.test(s.log()) && !/"draft_shadow":[^}]*MOCK/.test(s.log()), s.log().slice(-400));
  const r2 = await s.ask(`PREAMBLE ${Q}`, { stream: true });
  const st2 = (r2.events || []).filter(e => e.type === 'status');
  check('stream: a short text before a tool call is not "Writing the answer"', st2.findIndex(e => e.text === 'Writing the answer') === -1 || st2.findIndex(e => e.text === 'Writing the answer') > st2.findIndex(e => e.text === 'Reading the metric definitions'), JSON.stringify(st2.map(e => `${e.text}:${e.state}`)));
  check('stream: PREAMBLE answer arrives', (r2.events || []).at(-1)?.type === 'answer');
  const r3 = await s.ask(Q);
  check('no stream flag → plain JSON (create, not stream)', /application\/json/.test(r3.type) && /MOCK ANSWER/.test(r3.body?.text || '') && calls.slice(-2).every(c => !c.stream), JSON.stringify(calls.slice(-2)));
  const r4 = await s.ask(Q, { debugTiming: true });
  check('no stream flag → no draft_shadow', r4.body?.timing && !('draft_shadow' in r4.body.timing), JSON.stringify(r4.body?.timing || {}).slice(0, 200));
  await s.stop();
}
{
  const s = await runServer({ NAVAI_STREAM: '1', NAVAI_BUDGET_SOFT_S: '1', NAVAI_BUDGET_HARD_S: '6' });
  const r = await s.ask(`SLOWWRITE ${Q}`, { stream: true });
  const last = (r.events || []).at(-1);
  check('stream: hard limit while a streamed call runs → partial answer at the limit', last?.type === 'answer' && /^\*\*Partial answer\*\*/.test(last.text || '') && r.ms < 8500, `${r.ms} ${JSON.stringify(last).slice(0, 200)}`);
  await s.stop();
}
mock.close();
console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
