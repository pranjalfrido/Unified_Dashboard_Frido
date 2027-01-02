// NavAI QA analyst (31 Dec 2026). Runs real conversations against a NavAI URL's /chat (nothing is sent to anyone: /chat only
// answers; WhatsApp preview is not used), scores every turn with code checks + a cheap-model judge (claude-haiku-5-5), clusters
// the failures by root cause and writes a masked report.
//
//   node --env-file=.env <path>/scripts/navai-qa.mjs --url <base> [--replay] [--simulate] [--feedback] [--cap 1000]
//        [--label before] [--logs C:\temp\u\qa-wa-raw.json,C:\temp\u\qa-logs.json] [--sim 300] [--concurrency 3]
//        [--max-convs N] [--restricted-every 4] [--rerun <prev results.json>] [--report C:\temp\NAVAI_QA_REPORT.md]
//
// Sources: --replay = masked WhatsApp question log lines (export first; read-only):
//   gcloud logging read 'resource.type=cloud_run_revision AND resource.labels.service_name=frido-data-connector AND
//     jsonPayload.target=whatsapp AND jsonPayload.question:* AND timestamp>="<30 days ago>"' --project frido-429506 --format=json
//   --feedback = navai_feedback (rating down) + navai_missed lines from the same export (target=navai_feedback OR navai_missed).
//   --simulate = 300 template conversations (roles × English / Hinglish × topics × follow-ups), plus the seed chats.
// Roles: every conversation as admin; replay / simulated conversations also as the restricted Sales + Inventory user
//   (every Nth, --restricted-every) and the simulated restricted ones.
// Auth: x-api-key = CONNECTOR_API_KEY (never printed); the judge uses ANTHROPIC_API_KEY through the SDK (never printed).
// ₹ cap (default ₹1,000 at ₹88 / $): server tokens (debugUsage, per answer) + judge tokens; no new conversation starts once
//   spent + a margin reaches the cap. Aborts too when the live month counter nears the service's $300 budget (alert at $280).
// Output: C:\temp\navai-qa\results-<label>.json (every turn, masked) and the report (--report).
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { scrubAnswer } from '../lib/feedback.js';
import { ROLES, SEEDS, simulateConversations, replayConversations, feedbackConversations, interleave, codeChecks, JUDGE_SYSTEM, judgePrompt, istDay, turnFits, parseJudge, turnScore, serverUsd, usd, clusters, pathOf, mean, FAIL_BELOW, mainTag, pageFacts, judgeSystem, judgePrompt2, codeChecks2, cleanCodeTags, cleanJudge, withRetry, RUBRIC } from './navai-qa-lib.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const base = String(arg('url', '')).replace(/\/$/, '');
const CAP_INR = Number(arg('cap', 1000)), INR = Number(arg('inr', 88)), LABEL = String(arg('label', 'run'));
const CONC = Number(arg('concurrency', 3)), MAXC = Number(arg('max-convs', 1e9)), REVERY = Number(arg('restricted-every', 4));
const OUTDIR = 'C:\\temp\\navai-qa', REPORT = String(arg('report', 'C:\\temp\\NAVAI_QA_REPORT.md'));
const key = process.env.CONNECTOR_API_KEY;
if (!arg('rejudge') && (!base || !key)) { console.error('usage: node --env-file=.env navai-qa.mjs --url <base> [--replay] [--simulate] [--feedback] [--cap 1000]  (needs CONNECTOR_API_KEY)'); process.exit(2); }
fs.mkdirSync(OUTDIR, { recursive: true });
const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const JUDGE = 'claude-haiku-5-5';
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
// page facts for the judge and the code check (each checked against its source file; stale ones are dropped and listed)
const FACTS = pageFacts(rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const JUDGE_SYS = judgeSystem(FACTS.facts);
if (FACTS.dropped.length) console.log(`page facts dropped (source changed): ${FACTS.dropped.map(d => d.why).join('; ')}`);

// ── build the conversation list ──
const logs = String(arg('logs', 'C:\\temp\\u\\qa-wa-raw.json,C:\\temp\\u\\qa-logs.json')).split(',').filter(p => fs.existsSync(p)).flatMap(readJson);
let convs;
if (arg('rerun')) {
  // re-run: the conversations of a previous results file (failed ones + an equal-sized sample of passing ones as a control)
  const prev = readJson(String(arg('rerun')));
  const byConv = new Map();
  for (const r of prev.turns) { const k = `${r.conv}|${r.role}`; if (!byConv.has(k)) byConv.set(k, { ...prev.convs.find(c => c.id === r.conv), role: r.role, min: 100 }); byConv.get(k).min = Math.min(byConv.get(k).min, r.score); }
  const all = [...byConv.values()], failed = all.filter(c => c.min < FAIL_BELOW), passed = all.filter(c => c.min >= FAIL_BELOW);
  convs = [...failed, ...passed.slice(0, Number(arg('control', failed.length)))];
} else {
  // question bank (scripts/navai-qa-bank.json): the conversations that failed in earlier runs (masked), replayed every time
  const bankFile = new URL('./navai-qa-bank.json', import.meta.url);
  const bank = (arg('simulate') || arg('bank')) && fs.existsSync(bankFile) ? JSON.parse(fs.readFileSync(bankFile, 'utf8')) : [];
  const seeds = arg('simulate') || arg('replay') ? [...SEEDS, ...bank] : bank;
  const sim = arg('simulate') ? simulateConversations(Number(arg('sim', 300))) : [];
  const rep = arg('replay') ? replayConversations(logs.filter(e => e.jsonPayload?.question)) : [];
  const fb = arg('feedback') ? feedbackConversations(logs) : [];
  const mixed = interleave(fb, rep, sim);
  // the restricted user too: simulated restricted ones as generated, plus every Nth admin replay / simulated conversation
  const extra = mixed.filter((c, i) => c.role === 'admin' && c.source !== 'feedback' && c.source !== 'missed' && i % REVERY === 0)
    .map(c => ({ ...c, role: 'restricted', expectRefusal: c.source === 'simulate' ? false : undefined, twin: true }));
  convs = [...seeds, ...interleave(mixed, extra)];
}
convs = convs.slice(0, MAXC);
console.log(`${convs.length} conversations (${convs.reduce((s, c) => s + c.turns.length, 0)} turns) → ${base} · cap ₹${CAP_INR}`);

// ── --rejudge <results.json>: score saved answers again (same rubric as a new run; no /chat call, judge cost only) ──
const REJ = arg('rejudge') ? readJson(String(arg('rejudge'))) : null;
// the day the answers were given: now for a new run, the saved run's time for --rejudge (so "last month" is judged against that day)
const ASKED_ON = istDay(REJ?.at || Date.now());
// ── run ──
let spentUsd = 0, serverSpentUsd = 0, judgeUsd = 0, stopped = null, liveMonthUsd = null;
const capUsd = CAP_INR / INR;
const turns = [];
async function chat(messages, access) {
  const t0 = Date.now();
  try {
    const r = await fetch(`${base}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, body: JSON.stringify({ messages, access, debugUsage: true }), signal: AbortSignal.timeout(170000) });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, text: String(j.text || j.error || ''), model: j.model || null, fast: !!j.fast, denied: !!j.denied, usage: j.usage || null, monthly: Number(j.monthlySpend), ms: Date.now() - t0, files: (j.files || []).length };
  } catch (e) { return { status: 0, text: `fetch failed: ${String(e.message).slice(0, 80)}`, ms: Date.now() - t0 }; }
}
// a failed / unparseable judge call is retried (at most 2 more tries), each retry only while it still fits the ₹ cap
let judgeRetries = 0, judgeMissing = 0, dearestJudgeUsd = 0.5 / INR;
async function judge(input) {
  if (!anthropic) return null;
  const r = await withRetry(async () => {
    const resp = await anthropic.messages.create({ model: JUDGE, max_tokens: 300, thinking: { type: 'disabled' }, system: JUDGE_SYS, messages: [{ role: 'user', content: judgePrompt2(input) }] });
    const c = usd(JUDGE, resp.usage); judgeUsd += c; spentUsd += c; dearestJudgeUsd = Math.max(dearestJudgeUsd, c);
    return parseJudge((resp.content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
  }, { tries: 3, wait: 1500, fits: () => spentUsd + dearestJudgeUsd <= capUsd });
  if (r.attempts > 1) judgeRetries += r.attempts - 1;
  if (!r.value) judgeMissing++;
  return cleanJudge(r.value, input.question);
}
// ₹ cap before every turn (1 Jan 2027: the per-conversation check with parallel workers overshot ₹300 by ₹17): a turn starts only
// when the spend so far + one dearest-turn estimate for it and for every turn still running stays under the cap
let inFlight = 0;
const dearestTurnUsd = () => Math.max(5 / INR, ...turns.map(t => t.usd || 0));
async function runConv(c) {
  const messages = [], prior = [];
  let prevHead = '';
  for (let i = 0; i < c.turns.length; i++) {
    const q = c.turns[i];
    if (stopped) break;
    if (!turnFits(spentUsd, dearestTurnUsd(), inFlight, capUsd)) { stopped = `₹ cap (₹${CAP_INR}) reached`; break; }
    inFlight++;
    messages.push({ role: 'user', content: q });
    let a;
    try { a = await chat(messages, ROLES[c.role]); } finally { inFlight--; }
    const sc = serverUsd(a.usage); serverSpentUsd += sc; spentUsd += sc;
    if (Number.isFinite(a.monthly)) liveMonthUsd = a.monthly;
    // the restricted user's "expected refusal" for replayed questions: the question itself names a blocked topic
    const expectRefusal = c.role === 'restricted' && (c.expectRefusal ?? /\b(?:cm ?[12]|p ?& ?l|pnl|roas|ad ?spend|cogs|margin|rto|ndr|courier)\b/i.test([...prior, q].join(' ')));
    const ctx = { role: c.role, question: q, prior: [...prior], expectRefusal };
    const codeTags = codeChecks2(a, { ...ctx, facts: FACTS.facts });
    const j = await judge({ role: c.role, prior, question: q, text: a.text, codeTags, prevHead, askedOn: ASKED_ON });
    const score = turnScore(j, codeTags);
    const r = { conv: c.id, source: c.source, role: c.role, lang: c.lang, topic: c.topic || null, turn: i + 1, q, prior: [...prior], path: pathOf(a), model: a.model, ms: a.ms, status: a.status, files: a.files || 0, usd: Math.round(sc * 1e5) / 1e5, codeTags, judge: j, score, answer: scrubAnswer(a.text).slice(0, 4000) };
    turns.push(r);
    console.log(`${String(score).padStart(3)} ${c.id}/${c.role[0]} t${i + 1} ${r.path}${a.model ? `(${a.model.replace('claude-', '')})` : ''} ${(a.ms / 1000).toFixed(1)}s ₹${(spentUsd * INR).toFixed(0)} [${[...codeTags, ...(j?.tags || [])].join(',')}] ${q.slice(0, 70)}`);
    messages.push({ role: 'assistant', content: a.text || '(no answer)' });
    prior.push(q);
    prevHead = String(a.text || '').split('\n').filter(l => l.trim()).slice(0, 2).join(' / ').slice(0, 300);
  }
}
const queue = [...convs];
const doneConvs = [];
async function worker() {
  while (queue.length && !stopped) {
    // margin: the most a 4-turn agent conversation has cost so far (at least ₹15) must still fit under the cap
    const perTurn = turns.length ? Math.max(...turns.map(t => t.usd)) : 0.05;
    if ((spentUsd + Math.max(perTurn * 4, 15 / INR)) >= capUsd) { stopped = `₹ cap (₹${CAP_INR}) reached`; break; }
    if (liveMonthUsd != null && liveMonthUsd > 250) { stopped = `live month counter $${liveMonthUsd} > $250 (service budget $300)`; break; }
    const c = queue.shift();
    await runConv(c);
    doneConvs.push(c);
  }
}
const t0 = Date.now();
if (REJ) {
  convs.length = 0; queue.length = 0;
  for (const c of REJ.convs) doneConvs.push(c);
  const byConv = new Map();
  for (const r of REJ.turns) { const k = `${r.conv}|${r.role}`; if (!byConv.has(k)) byConv.set(k, []); byConv.get(k).push(r); }
  const lists = [...byConv.values()].map(l => l.sort((a, b) => a.turn - b.turn));
  await Promise.all(Array.from({ length: Math.max(CONC, 6) }, async () => {
    for (let l; (l = lists.shift());) {
      let prevHead = '';
      for (const r of l) {
        const codeTags = cleanCodeTags(r.codeTags, { question: r.q, text: r.answer, facts: FACTS.facts });
        const j = await judge({ role: r.role, prior: r.prior, question: r.q, text: r.answer, codeTags, prevHead, askedOn: ASKED_ON });
        turns.push({ ...r, codeTags, judge: j, score: turnScore(j, codeTags) });
        prevHead = String(r.answer || '').split('\n').filter(x => x.trim()).slice(0, 2).join(' / ').slice(0, 300);
      }
    }
  }));
  serverSpentUsd = 0;
} else await Promise.all(Array.from({ length: CONC }, worker));
const mins = ((Date.now() - t0) / 60e3).toFixed(1);

// ── results + report ──
const outFile = path.join(OUTDIR, `results-${LABEL}.json`);
fs.writeFileSync(outFile, JSON.stringify({ label: LABEL, base, at: new Date().toISOString(), spentInr: Math.round(spentUsd * INR), serverInr: Math.round(serverSpentUsd * INR), judgeInr: Math.round(judgeUsd * INR * 100) / 100, rubric: RUBRIC, judgeRetries, judgeMissing, factsDropped: FACTS.dropped, stopped, convs: doneConvs, turns }, null, 1));
const cl = clusters(turns);
const by = (f) => { const m = new Map(); for (const t of turns) { const k = f(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t.score); } return [...m.entries()].map(([k, v]) => `| ${k} | ${v.length} | ${mean(v)} | ${v.filter(s => s < FAIL_BELOW).length} |`).join('\n'); };
const md = [
  `# NavAI QA report — ${LABEL}`, '',
  `Run ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC against ${base} · ${doneConvs.length} conversations, ${turns.length} turns in ${mins} min · spent ₹${Math.round(spentUsd * INR)} (server ₹${Math.round(serverSpentUsd * INR)}, judge ₹${(judgeUsd * INR).toFixed(2)}) of the ₹${CAP_INR} cap${stopped ? ` · stopped: ${stopped}` : ''}.`,
  `Judge: ${JUDGE} (score 0–100 per turn, capped by severe code checks), rubric ${RUBRIC}: ${FACTS.facts.length} page facts${FACTS.dropped.length ? ` (${FACTS.dropped.length} dropped: source changed)` : ''}; judge retries ${judgeRetries}, turns with no judge score ${judgeMissing}. A turn below ${FAIL_BELOW} is a failure. Questions and answers are masked.`, '',
  `**Mean score ${mean(turns.map(t => t.score))} · failures ${turns.filter(t => t.score < FAIL_BELOW).length} of ${turns.length} turns (${Math.round(turns.filter(t => t.score < FAIL_BELOW).length / Math.max(1, turns.length) * 100)}%)**`, '',
  '| Source | Turns | Mean | Fails |', '| --- | ---: | ---: | ---: |', by(t => t.source), '',
  '| Role | Turns | Mean | Fails |', '| --- | ---: | ---: | ---: |', by(t => t.role), '',
  '| Language | Turns | Mean | Fails |', '| --- | ---: | ---: | ---: |', by(t => t.lang), '',
  '| Path | Turns | Mean | Fails |', '| --- | ---: | ---: | ---: |', by(t => t.path), '',
  '| Turn # | Turns | Mean | Fails |', '| --- | ---: | ---: | ---: |', by(t => `turn ${Math.min(t.turn, 4)}${t.turn >= 4 ? '+' : ''}`), '',
  '## Failure clusters (main cause · answer path)', '',
  ...cl.slice(0, 15).flatMap((c, i) => [
    `### ${i + 1}. ${c.key} — ${c.n} turns`, c.causes.length ? `Judge's causes: ${c.causes.map(([k, n]) => `"${k}" ×${n}`).join('; ')}` : '', '',
    ...c.examples.slice(0, 4).map(r => `- [${r.score}] ${r.role} · ${r.conv} t${r.turn}: ${r.prior.length ? `(after "${r.prior.at(-1).slice(0, 60)}") ` : ''}"${r.q.slice(0, 120)}" → ${r.answer.replace(/\s+/g, ' ').slice(0, 220)}`), '']),
];
fs.writeFileSync(REPORT, md.join('\n'));
console.log(`\nmean ${mean(turns.map(t => t.score))} · fails ${turns.filter(t => t.score < FAIL_BELOW).length}/${turns.length} · ₹${Math.round(spentUsd * INR)} · ${stopped || 'all done'}\nresults ${outFile}\nreport ${REPORT}`);
console.log('top clusters:\n' + cl.slice(0, 10).map(c => `  ${c.n} × ${c.key}`).join('\n'));
