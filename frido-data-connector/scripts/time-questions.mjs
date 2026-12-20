// Time ~30 representative NavAI questions against a connector (the canary) and save timings + answers.
//   node --env-file=.env scripts/time-questions.mjs <baseUrl> [out.json] [--only simple|breakdown|complex] [--repeat N] [--gap S]
// Defaults: out = C:\temp\navai-timing.json, every question once, 2 s between questions, one at a time (clean latencies).
// The API key comes from CONNECTOR_API_KEY in your .env and is never printed or saved.
// The request asks for debugTiming:true. A connector with NAVAI_TIMING=1 returns a per-step breakdown (model calls, tools,
// phases); the current live revision ignores it and only the wall clock is recorded.
// Rows with a test-set grade (docs/pulse_test_set.csv "grade=") are graded on the headline number (same grader as
// scripts/grade-test-set.mjs). Only "last month" rows are graded by default: their expected values are for Nov 2026, which stays
// "last month" until 31 Dec 2026; "this month" rows need PULSE_NOW=2026-12-15 on the connector.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { parseGrade, grade, headline } from './grade-test-set.mjs';
import { auditAnswer, lengthLimit } from '../lib/answerGuard.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const csv = readFileSync(path.join(here, '..', '..', 'docs', 'pulse_test_set.csv'), 'utf8');

// 10 simple metric questions (one number, one range), 10 breakdowns (a table by courier / channel / SKU / warehouse / reason),
// 10 complex (comparisons, "why", full P&L, multi-step planning). Ids refer to docs/pulse_test_set.csv; id null = new question.
export const QUESTIONS = [
  ['simple', 121, "last month's FASR"],
  ['simple', 129, "last month's RTO %"],
  ['simple', 131, "last month's delivery %"],
  ['simple', 151, "last month's gross revenue"],
  ['simple', 153, "last month's net revenue"],
  ['simple', 155, "last month's AOV"],
  ['simple', 161, "last month's total ad spend"],
  ['simple', 165, "last month's CAC"],
  ['simple', 173, "last month's D2C return %"],
  ['simple', 179, "What's our DOI right now?"],
  ['breakdown', 24, 'Delivery rate and RTO % by courier, last month'],
  ['breakdown', 3, 'Net revenue by channel for last month'],
  ['breakdown', 6, 'Top 5 D2C categories by gross revenue last month'],
  ['breakdown', 7, 'Top 10 SKUs by revenue in Flipkart last 30 days'],
  ['breakdown', 17, 'Inventory by warehouse'],
  ['breakdown', 19, 'Which SKUs are critical in Inventory Health?'],
  ['breakdown', 43, 'D2C returns breakdown last month'],
  ['breakdown', 97, 'CN received by reason for last month'],
  ['breakdown', 106, 'Top 5 products by inventory value at cost'],
  ['breakdown', 149, 'in-transit TAT buckets last month'],
  ['complex', 8, 'How did MyFrido revenue change vs previous period this month?'],
  ['complex', 25, 'Compare Delhivery vs Bluedart delivery rate, last month'],
  ['complex', 62, 'Compare D2C vs Amazon CM1 % and CM2 %, last month'],
  ['complex', 57, 'Full D2C P&L for last month'],
  ['complex', 64, 'Which D2C products have negative CM2 last month?'],
  ['complex', null, 'Why did RTO % change this month compared with last month?'],
  ['complex', null, 'Why did D2C revenue drop last week compared with the week before?'],
  ['complex', 26, 'What is the average in-transit TAT and EDD breach % for last month, and which courier is worst?'],
  ['complex', 70, 'Why is Avg Sale of a SKU different from the D2C DRR on the Sales tab?'],
  ['complex', 53, 'How much FR-OPC-M1 should we send to BLR to cover 40 days?'],
];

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
const byId = Object.fromEntries(parseCsv(csv).map(r => [r.id, r]));

const pct = (v, p) => { const s = [...v].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) : null; };

async function main() {
  const args = process.argv.slice(2);
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  const [base, out = 'C:\\temp\\navai-timing.json'] = pos;
  const key = process.env.CONNECTOR_API_KEY;
  if (!base || !key) { console.error('usage: node --env-file=.env scripts/time-questions.mjs <baseUrl> [out.json] [--only simple|breakdown|complex] [--repeat N] [--gap S]'); process.exit(1); }
  const only = flag('--only'); const repeat = +(flag('--repeat') || 1); const gap = +(flag('--gap') || 2);
  const access = process.env.PULSE_ASK_ACCESS ? JSON.parse(process.env.PULSE_ASK_ACCESS) : { isAdmin: true, tabs: [] };
  mkdirSync(path.dirname(out), { recursive: true });

  // Warm-up check (also shows a cold start: the first /health after idle includes the instance start).
  const h0 = Date.now(); const health = await fetch(`${base}/health`).then(r => r.status).catch(() => 0);
  const result = { base, started: new Date().toISOString(), health: { status: health, ms: Date.now() - h0 }, runs: [] };
  const list = QUESTIONS.filter(q => !only || q[0] === only);
  for (let rep = 0; rep < repeat; rep++) {
    for (const [type, id, question] of list) {
      const t0 = Date.now(); let status = 0, body = {}, headersMs = null;
      try {
        const res = await fetch(`${base}/chat`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key },
          body: JSON.stringify({ messages: [{ role: 'user', content: question }], access, debugTiming: true }),
          signal: AbortSignal.timeout(295000),
        });
        headersMs = Date.now() - t0;
        status = res.status; body = await res.json().catch(() => ({}));
      } catch (e) { body = { error: String(e.message) }; }
      const seconds = (Date.now() - t0) / 1000;
      const row = byId[String(id)];
      const g = row ? parseGrade(row.notes, row.expected_answer) : null;
      const gradable = g && /last month|right now|^What's our DOI/i.test(question);
      const text = body.text || body.error || '';
      const r = {
        rep, type, id, question, status, seconds: +seconds.toFixed(1), first_byte_s: headersMs != null ? +(headersMs / 1000).toFixed(1) : null,
        model: body.model || null, text, timing: body.timing || null,
        quality: status === 200 ? { chars: text.length, limit: lengthLimit(question), rulesBroken: Object.keys(auditAnswer(question, text)).map(Number) } : null,   // answer-quality rules 1-8, docs/NAVAI_ANSWER_FORMAT.md
        grade: gradable ? { expected: g.value, tol: g.tol, relative: g.relative, headline: headline(g, text)?.n ?? null, pass: status === 200 && grade(g, text) } : null,
      };
      result.runs.push(r);
      console.log(`${type.padEnd(9)} ${String(r.seconds).padStart(6)} s [${status}]${r.quality?.rulesBroken.length ? ` rules ${r.quality.rulesBroken.join(',')}` : ''}${r.grade ? (r.grade.pass ? ' PASS' : ' FAIL') : '     '} ${question}`);
      writeFileSync(out, JSON.stringify(result, null, 2));
      await new Promise(res => setTimeout(res, gap * 1000));
    }
  }
  const summary = {};
  for (const type of ['simple', 'breakdown', 'complex']) {
    const rs = result.runs.filter(r => r.type === type && r.status === 200);
    if (!rs.length) continue;
    const t = rs.map(r => r.timing).filter(Boolean);
    summary[type] = {
      n: rs.length, p50_s: pct(rs.map(r => r.seconds), 0.5), p90_s: pct(rs.map(r => r.seconds), 0.9),
      graded: rs.filter(r => r.grade).length, passed: rs.filter(r => r.grade?.pass).length,
      ...(t.length ? {
        avg_model_calls: +(t.reduce((a, x) => a + x.model_calls, 0) / t.length).toFixed(2),
        avg_tool_calls: +(t.reduce((a, x) => a + x.tool_calls, 0) / t.length).toFixed(2),
        avg_model_s: +(t.reduce((a, x) => a + x.model_ms, 0) / t.length / 1000).toFixed(1),
        avg_tool_s: +(t.reduce((a, x) => a + x.tool_ms, 0) / t.length / 1000).toFixed(1),
        avg_prompt_tokens: Math.round(t.reduce((a, x) => a + x.prompt_tokens, 0) / t.length),
        cache_hit: +(t.reduce((a, x) => a + (x.cache_hit || 0), 0) / t.length).toFixed(3),
      } : {}),
    };
  }
  result.summary = summary;
  result.errors = result.runs.filter(r => r.status !== 200).map(r => ({ question: r.question, status: r.status, text: String(r.text).slice(0, 160) }));
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log('\n' + JSON.stringify(summary, null, 1));
  console.log(`\nSaved ${result.runs.length} runs to ${out}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
