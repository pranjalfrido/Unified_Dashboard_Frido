// D5: compare two connector revisions on the same questions, e.g. the current model (Sonnet 4.6) vs Sonnet 5.5.
//   node --env-file=.env scripts/eval-sonnet55.mjs <baseA> <baseB> [out.json] [--labels current,s55] [--only timing|graded]
//        [--repeat N] [--gap S]
// Default out: C:\temp\navai-eval-s55.json. Nothing is switched: B is a separate tagged revision with no traffic, deployed with
// NAVAI_SONNET_MODEL=claude-sonnet-5-5 (commands in docs/NAVAI_SPEED_PLAN.md, D5). Deploy BOTH revisions with NAVAI_TIMING=1
// and WITHOUT NAVAI_FAST, so every question goes to the model. A fast-lane answer (fast:true) is counted apart and left out
// of the model numbers.
// Questions: the 30 timing questions (scripts/time-questions.mjs) + every graded "last month" row of docs/pulse_test_set.csv
// that is not already among them (expected values are for Nov 2026 = "last month" until 31 Dec 2026; no PULSE_NOW needed).
// Each question goes to A then B back to back (order flips every question) so load and data changes hit both alike.
// Per revision and question type: p50/p90 seconds, graded passes, model calls, tool calls, tokens and cost (lib/costTracker.js
// prices; 1-hour cache writes at 2x). The API key comes from CONNECTOR_API_KEY in your .env and is never printed or saved.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { QUESTIONS } from './time-questions.mjs';
import { parseGrade, grade, headline } from './grade-test-set.mjs';
import { calcCost } from '../lib/costTracker.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// Question list: [type, id, question, gradeSpec|null]. Graded = "last month" wording only.
export function buildQuestionList(csvText) {
  const rows = parseCsv(csvText);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const lastMonth = q => /last month/i.test(q);
  const list = QUESTIONS.map(([type, id, question]) => {
    const r = byId[String(id)]; const g = r ? parseGrade(r.notes, r.expected_answer) : null;
    return [type, id, question, g && lastMonth(question) ? g : null];
  });
  const have = new Set(QUESTIONS.map(q => String(q[1])));
  for (const r of rows) {
    const g = parseGrade(r.notes, r.expected_answer);
    if (g && lastMonth(r.question) && !have.has(r.id)) list.push(['graded', +r.id, r.question, g]);
  }
  return list;
}

// Cost of one answer from the connector's debugUsage block ({ model: {input, output, cache_read, cache_write, cache_write_1h} }).
export function answerCost(usage) {
  let usd = 0, input = 0, output = 0, cacheRead = 0, cacheWrite = 0;
  for (const [model, u] of Object.entries(usage || {})) {
    const w1h = u.cache_write_1h || 0;
    usd += calcCost(model, u.input || 0, u.output || 0, u.cache_read || 0, u.cache_write || 0, w1h);   // calcCost: cacheWrite = all writes, w1h = the 1-hour part
    input += u.input || 0; output += u.output || 0; cacheRead += u.cache_read || 0; cacheWrite += u.cache_write || 0;
  }
  return { usd: +usd.toFixed(5), input, output, cache_read: cacheRead, cache_write: cacheWrite };
}

const pct = (v, p) => { const s = [...v].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) : null; };
const avg = (v, d = 2) => v.length ? +(v.reduce((a, x) => a + x, 0) / v.length).toFixed(d) : null;

export function summarize(runs, labels) {
  const out = {};
  for (const label of labels) {
    out[label] = {};
    for (const type of ['all', 'simple', 'breakdown', 'complex', 'graded']) {
      const mine = runs.filter(r => r.label === label && (type === 'all' || r.type === type));
      const ok = mine.filter(r => r.status === 200 && !r.fast);
      if (!mine.length) continue;
      const gradedRows = ok.filter(r => r.grade);
      out[label][type] = {
        n: mine.length, ok: ok.length, errors: mine.filter(r => r.status !== 200).length, fast_lane: mine.filter(r => r.fast).length,
        p50_s: pct(ok.map(r => r.seconds), 0.5), p90_s: pct(ok.map(r => r.seconds), 0.9),
        graded: gradedRows.length, passed: gradedRows.filter(r => r.grade.pass).length,
        avg_model_calls: avg(ok.map(r => r.timing?.model_calls).filter(x => x != null)),
        avg_tool_calls: avg(ok.map(r => r.timing?.tool_calls).filter(x => x != null)),
        avg_input_tokens: avg(ok.map(r => r.cost?.input).filter(x => x != null), 0),
        avg_output_tokens: avg(ok.map(r => r.cost?.output).filter(x => x != null), 0),
        avg_cost_usd: avg(ok.map(r => r.cost?.usd).filter(x => x != null), 4),
        models: [...new Set(ok.map(r => r.model).filter(Boolean))],
      };
    }
  }
  return out;
}

async function ask(base, key, access, question) {
  const t0 = Date.now(); let status = 0, body = {};
  try {
    const res = await fetch(`${base}/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ messages: [{ role: 'user', content: question }], access, debugTiming: true, debugUsage: true }),
      signal: AbortSignal.timeout(295000),
    });
    status = res.status; body = await res.json().catch(() => ({}));
  } catch (e) { body = { error: String(e.message) }; }
  return { status, body, seconds: +((Date.now() - t0) / 1000).toFixed(1) };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  const [baseA, baseB, out = 'C:\\temp\\navai-eval-s55.json'] = pos;
  const key = process.env.CONNECTOR_API_KEY;
  if (!baseA || !baseB || !key) {
    console.error('usage: node --env-file=.env scripts/eval-sonnet55.mjs <baseA> <baseB> [out.json] [--labels current,s55] [--only timing|graded] [--repeat N] [--gap S]');
    process.exit(1);
  }
  const labels = (flag('--labels') || 'current,s55').split(',');
  const only = flag('--only'); const repeat = +(flag('--repeat') || 1); const gap = +(flag('--gap') || 2);
  const access = process.env.PULSE_ASK_ACCESS ? JSON.parse(process.env.PULSE_ASK_ACCESS) : { isAdmin: true, tabs: [] };
  const csv = readFileSync(path.join(here, '..', '..', 'docs', 'pulse_test_set.csv'), 'utf8');
  const list = buildQuestionList(csv).filter(q => !only || (only === 'graded' ? q[3] : q[0] !== 'graded'));
  mkdirSync(path.dirname(out), { recursive: true });

  const bases = { [labels[0]]: baseA, [labels[1]]: baseB };
  const result = { started: new Date().toISOString(), bases, health: {}, runs: [] };
  for (const [label, base] of Object.entries(bases)) {   // wake both (a cold start would otherwise land on question 1)
    const h0 = Date.now(); const s = await fetch(`${base}/health`).then(r => r.status).catch(() => 0);
    result.health[label] = { status: s, ms: Date.now() - h0 };
  }
  let i = 0;
  for (let rep = 0; rep < repeat; rep++) {
    for (const [type, id, question, g] of list) {
      const order = i++ % 2 ? [labels[1], labels[0]] : [labels[0], labels[1]];
      for (const label of order) {
        const { status, body, seconds } = await ask(bases[label], key, access, question);
        const text = body.text || body.error || '';
        const r = {
          rep, label, type, id, question, status, seconds, fast: !!body.fast, model: body.model || null, text,
          timing: body.timing || null, cost: body.usage ? answerCost(body.usage) : null, per_request: body.per_request || null,
          grade: g ? { expected: g.value, tol: g.tol, relative: g.relative, headline: headline(g, text)?.n ?? null, pass: status === 200 && grade(g, text) } : null,
        };
        result.runs.push(r);
        console.log(`${label.padEnd(8)} ${type.padEnd(9)} ${String(seconds).padStart(6)} s [${status}]${r.fast ? ' fast' : ''}${r.grade ? (r.grade.pass ? ' PASS' : ' FAIL') : '     '}${r.cost ? ` $${r.cost.usd}` : ''} ${question}`);
        writeFileSync(out, JSON.stringify(result, null, 2));
        await new Promise(res => setTimeout(res, gap * 1000));
      }
    }
  }
  result.summary = summarize(result.runs, labels);
  // Paired view: same question, both revisions, so a regression on one question is visible.
  result.pairs = list.map(([type, id, question]) => {
    const pick = l => result.runs.filter(r => r.label === l && r.question === question);
    return { type, id, question, ...Object.fromEntries(labels.map(l => [l, pick(l).map(r => ({ s: r.seconds, status: r.status, pass: r.grade?.pass ?? null, usd: r.cost?.usd ?? null }))])) };
  });
  result.errors = result.runs.filter(r => r.status !== 200).map(r => ({ label: r.label, question: r.question, status: r.status, text: String(r.text).slice(0, 200) }));
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log('\n' + JSON.stringify(result.summary, null, 1));
  if (result.errors.length) console.log(`\n${result.errors.length} errors (see "errors" in the file)`);
  console.log(`\nSaved ${result.runs.length} runs to ${out}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
