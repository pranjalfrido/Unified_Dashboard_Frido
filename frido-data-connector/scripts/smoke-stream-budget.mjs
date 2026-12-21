// Local smoke test of Phase 2 step 1 (streaming status lines + 60 / 90 s budget + parallel tool calls), NO real keys and NO
// data access: a mock Anthropic API on a local port, the connector as a child process with dummy keys (as smoke-chat-local).
//   1. stream:true + NAVAI_STREAM=1 → NDJSON: status lines (start / done), then one answer event
//   2. stream:true without NAVAI_STREAM → the same single JSON body as before
//   3. two tool calls in one turn run at the same time (2 × 1.5 s tools ≈ 1.5 s, not 3 s)
//   4. soft limit passed → the next model call has tool_choice none and the time-limit note
//   5. hard limit passed while the model is still writing → 200 with a "Partial answer", never empty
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
    calls.push({ q: first.slice(0, 400), tool_choice: body.tool_choice?.type, sawTool, timeNote });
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
    if (!res.destroyed) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(msg)); }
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
mock.close();
console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
