// NavAI analyst scorecard (track C, item 23, 31 Dec 2026): the WEEKLY analyst run and the NIGHTLY code-lane run, against a
// connector URL through POST /whatsapp/preview (same /chat pipeline and WhatsApp layout as a real message; nothing is sent
// to Meta). It sits beside scripts/navai-scorecard.mjs (the question-bank scorecard, whose own --mode nightly|weekly is
// unchanged) and reuses its grading helpers.
//
//   weekly   the 30 open-ended analyst questions (docs/navai_analyst_questions.csv) + 100 understanding phrasings sampled
//            from docs/navai_understanding_sample.csv (columns id, question, language; skipped cleanly when the file is
//            absent). HARD cost cap ₹500: the run stops before a turn would take the estimated spend past the cap
//            (--max-inr can lower it, never raise it).
//   nightly  code lanes only (no model): every phrasing of the question-bank rows whose expected route is a code lane.
//            A reply that reports model usage fails its "no_model" check; a ₹25 safety cap stops a run that leaks to the model.
//
//   node --env-file=.env scripts/navai-analyst-scorecard.mjs <baseUrl> --mode weekly|nightly --phone <Navigator user's no.>
//        [--max-inr N] [--sample 100] [--out logs] [--slow-ms 60000] [--inr-per-usd 88] [--dry-run]
//
// Spend per turn, best source first: the reply's usage.usd (lib/costTracker.js) → the delta of monthlySpend between replies
// → tokens priced at Sonnet rates → a default per-turn figure (so the cap holds even against a connector that reports nothing).
// Auth as scripts/navai-scorecard.mjs: x-api-key = CONNECTOR_API_KEY as an admin, else x-navai-secret = NAVAI_API_SECRET.
// Never prints a key. Tests (scripts/test-analyst-scorecard.mjs) run offline with a mock fetch.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseCsv, gradeTurn, headlineNumber, isLaneRow, actualCost, OUTAGE_TEXT, INR_PER_USD } from './navai-scorecard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DOCS = path.join(HERE, '..', '..', 'docs');
export const WEEKLY_CAP_INR = 500;
export const NIGHTLY_CAP_INR = 25;
export const ANALYST_SLOW_MS = 60000;
export const DEFAULT_TURN_USD = { weekly: 0.15, nightly: 0.0003 };
export const SONNET_USD_PER_MTOK = { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 };
export const ANALYST_COLUMNS = ['id', 'area', 'question', 'language', 'expected_task', 'series_needed', 'tab_needed'];
export const UNDERSTANDING_COLUMNS = ['id', 'question', 'language'];
const FAILED_TEXT = /\b(?:couldn'?t|could not|unable to|failed|try again)\b/i;

// ── inputs ──
export function loadAnalystQuestions(text) {
  const rows = parseCsv(text);
  const head = String(text).split(/\r?\n/)[0].split(',').map(s => s.trim());
  if (ANALYST_COLUMNS.some(c => !head.includes(c))) throw new Error(`analyst questions: columns must be ${ANALYST_COLUMNS.join(', ')}`);
  return rows.filter(r => r.id && r.question);
}
// → rows | null when the file is absent (the weekly run then skips the understanding part)
export function loadUnderstandingSample(file) {
  if (!file || !existsSync(file)) return null;
  const text = readFileSync(file, 'utf8');
  const head = text.split(/\r?\n/)[0].split(',').map(s => s.trim());
  if (UNDERSTANDING_COLUMNS.some(c => !head.includes(c))) throw new Error(`understanding sample: columns must be ${UNDERSTANDING_COLUMNS.join(', ')}`);
  return parseCsv(text).filter(r => r.id && r.question);
}
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// ISO week key (YYYY-Www): the weekly sample is stable within a week and changes the next week
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y0) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}
export function sampleUnderstanding(rows, n = 100, seed = weekKey()) {
  if (!rows?.length) return [];
  return [...rows].sort((a, b) => hash(a.id + seed) - hash(b.id + seed) || String(a.id).localeCompare(String(b.id))).slice(0, n);
}

// the turns of a run → [{ kind: 'analyst' | 'understanding' | 'lane', id, question, ... }]
export function planRun({ mode, analyst = [], understanding = null, bank = [], sample = 100, seed } = {}) {
  if (mode === 'weekly') {
    return [
      ...analyst.map(r => ({ kind: 'analyst', id: r.id, area: r.area, question: r.question, language: r.language, expected_task: r.expected_task, tab_needed: r.tab_needed })),
      ...sampleUnderstanding(understanding || [], sample, seed).map(r => ({ kind: 'understanding', id: r.id, question: r.question, language: r.language })),
    ];
  }
  if (mode === 'nightly') return bank.filter(isLaneRow).map(r => ({ kind: 'lane', id: `${r.qid}/${r.phrasing}`, qid: r.qid, area: r.area, phrasing: r.phrasing, question: r.question, prior: r.prior || null, expected_route: r.expected_route }));
  throw new Error(`unknown mode ${mode} (weekly | nightly)`);
}
// the cap is hard: --max-inr may lower it, never raise it
export function capFor(mode, maxInr = null) {
  const base = mode === 'weekly' ? WEEKLY_CAP_INR : NIGHTLY_CAP_INR;
  const m = Number(maxInr);
  return maxInr != null && maxInr !== '' && Number.isFinite(m) && m >= 0 ? Math.min(m, base) : base;
}

// ── cost of one reply ──
// state = { lastMonthly } carries monthlySpend between replies → { usd, how }
export function costOfReply(r, state = {}, { fallbackUsd = DEFAULT_TURN_USD.weekly } = {}) {
  const u = r?.usage;
  const monthly = Number(r?.monthlySpend);
  let out = null;
  if (u && Number.isFinite(Number(u.usd))) out = { usd: Number(u.usd), how: 'usage' };
  else if (Number.isFinite(monthly) && Number.isFinite(state.lastMonthly) && monthly >= state.lastMonthly) out = { usd: monthly - state.lastMonthly, how: 'monthlySpend' };
  else if (u && ['input', 'output', 'cacheRead', 'cacheWrite'].some(k => Number(u[k]) > 0)) out = { usd: ['input', 'output', 'cacheRead', 'cacheWrite'].reduce((s, k) => s + (Number(u[k]) || 0) * SONNET_USD_PER_MTOK[k] / 1e6, 0), how: 'tokens' };
  else if (r && r.status && ['reset', 'menu', 'rate_limited'].includes(r.status) && !u) out = { usd: 0, how: 'none' };
  else out = { usd: fallbackUsd, how: 'estimate' };
  if (Number.isFinite(monthly)) state.lastMonthly = monthly;
  return out;
}
// stop BEFORE a turn when the spend so far, or the spend plus the next turn's estimate, would pass the cap
export function capStop({ spentUsd, nextUsd, capInr, inrPerUsd = INR_PER_USD }) {
  const spent = spentUsd * inrPerUsd, next = (spentUsd + nextUsd) * inrPerUsd;
  if (spent >= capInr) return `spend ₹${Math.round(spent)} reached the cap ₹${capInr}`;
  if (next > capInr) return `the next turn (~₹${Math.round(nextUsd * inrPerUsd)}) would take the spend from ₹${Math.round(spent)} past the cap ₹${capInr}`;
  return null;
}

// ── grading ──
const textOf = r => r?.answer ?? (r?.messages || []).map(m => m.text).join('\n');
const REFUSED = /you don'?t have access|not authori[sz]ed|ask your admin/i;
export function gradeAnalyst(turn, r, { slowMs = ANALYST_SLOW_MS } = {}) {
  const text = String(textOf(r) || '');
  const answered = !!r && (r.status === 'answered' || /^layout_(?:more|details|full)$/.test(r.status || '')) && !!text.trim() && !(text.length < 160 && FAILED_TEXT.test(text));
  const allowed = answered ? !REFUSED.test(text.slice(0, 300)) : null;
  const grounded = answered ? (!!headlineNumber(text) || /\d/.test(text)) : false;
  const speed = Number.isFinite(r?.ms) ? r.ms <= slowMs : false;
  const checks = { answered, speed, grounded, ...(allowed == null ? {} : { allowed }) };
  return { checks, failed: Object.entries(checks).filter(([, v]) => v === false).map(([k]) => k) };
}
export function gradeLane(turn, r, { slowMs = 20000 } = {}) {
  const g = gradeTurn({ expected_route: turn.expected_route }, r, { slowMs });
  const modelUsed = !!r?.usage && (Number(r.usage.calls) > 0 || Number(r.usage.usd) > 0);
  const checks = { ...g.checks, no_model: !modelUsed };
  return { checks, head: g.head, failed: Object.entries(checks).filter(([, v]) => v === false).map(([k]) => k) };
}

// ── the run (fetchImpl injected: tests pass a mock) ──
export async function runScorecard({ base, mode, turns, phone, auth = { headers: {}, body: {} }, fetchImpl = globalThis.fetch, capInr = capFor(mode), inrPerUsd = INR_PER_USD, slowMs, onTurn = () => {} }) {
  const url = `${String(base).replace(/\/$/, '')}/whatsapp/preview`;
  const fallbackUsd = DEFAULT_TURN_USD[mode] ?? DEFAULT_TURN_USD.weekly;
  const state = {};
  const usages = [];
  let spentUsd = 0, outageStreak = 0, stopped = null, maxTurnUsd = 0;
  const ask = async text => {
    const t0 = Date.now();
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth.headers }, body: JSON.stringify({ phone, text, ...auth.body }) });
      const j = await res.json().catch(() => ({}));
      return { http: res.status, ...j, ms: Number.isFinite(j.ms) ? j.ms : Date.now() - t0 };
    } catch (e) { return { http: 0, status: 'error', error: String(e?.message || e).slice(0, 80), ms: Date.now() - t0 }; }
  };
  const spend = (r, fb) => { const c = costOfReply(r, state, { fallbackUsd: fb }); spentUsd += c.usd; usages.push(r?.usage || null); return c; };
  const results = [];
  const first = await ask('reset');
  if (first.http === 401 || first.http === 403) return { results, spentUsd, stopped: `preview refused: HTTP ${first.http}`, usages, capInr };
  spend(first, 0);
  for (const t of turns) {
    // the next turn is costed at the dearest turn so far (never below the default), so one expensive answer tightens the cap
    const perTurn = Math.max(fallbackUsd, maxTurnUsd) * (t.prior ? 2 : 1);
    stopped = capStop({ spentUsd, nextUsd: perTurn, capInr, inrPerUsd });
    if (stopped) break;
    spend(await ask('reset'), 0);
    let cost = 0, how = [];
    // nightly: a reply that names no cost is free when a code lane answered it, else costed as a model answer
    const fb = x => (mode === 'nightly' ? (x?.lane === 'lane' ? 0 : DEFAULT_TURN_USD.weekly) : fallbackUsd);
    if (t.prior) { const pr = await ask(t.prior); const c = spend(pr, fb(pr)); cost += c.usd; how.push(c.how); }
    const r = await ask(t.question);
    const c = spend(r, fb(r)); cost += c.usd; how.push(c.how);
    maxTurnUsd = Math.max(maxTurnUsd, t.prior ? cost / 2 : cost);
    outageStreak = (r.messages || []).some(m => OUTAGE_TEXT.test(m.text || '')) ? outageStreak + 1 : 0;
    const g = t.kind === 'lane' ? gradeLane(t, r, { slowMs: slowMs ?? 20000 }) : gradeAnalyst(t, r, { slowMs: slowMs ?? ANALYST_SLOW_MS });
    const row = { kind: t.kind, id: t.id, area: t.area || null, q: t.question, status: r.status || null, lane: r.lane || null, ms: r.ms, checks: g.checks, failed: g.failed, usd: Math.round(cost * 1e4) / 1e4, costFrom: how.join('+'), messages: (r.messages || []).map(m => String(m.text || '').slice(0, 2000)) };
    results.push(row); onTurn(row, spentUsd);
    if (outageStreak >= 5) { stopped = `${outageStreak} "couldn't answer right now" replies in a row (provider outage or no API credit)`; break; }
  }
  return { results, spentUsd, stopped, usages, capInr };
}

export function summarizeRun(results, { mode, capInr, spentUsd, inrPerUsd = INR_PER_USD, turnsPlanned, understandingNote = null } = {}) {
  const by = {};
  for (const r of results) { const k = r.kind; by[k] = by[k] || { turns: 0, pass: 0 }; by[k].turns++; if (!r.failed.length) by[k].pass++; }
  const failures = {};
  for (const r of results) for (const f of r.failed) failures[f] = (failures[f] || 0) + 1;
  const pass = results.filter(r => !r.failed.length).length;
  return { mode, turnsPlanned, turns: results.length, pass, passPct: results.length ? Math.round(1000 * pass / results.length) / 10 : 0, byKind: by, failuresByCheck: failures, capInr, spentInr: Math.round(spentUsd * inrPerUsd * 100) / 100, spentUsd: Math.round(spentUsd * 1e4) / 1e4, understandingNote, failed: results.filter(r => r.failed.length).map(r => `${r.id}:${r.failed.join(',')}`) };
}
export const summaryText = (s, when, host) => `${when} ${host} ${s.mode} · ${s.pass}/${s.turns} turns pass (${s.passPct}%)${s.turns < s.turnsPlanned ? ` of ${s.turnsPlanned} planned` : ''} · ${Object.entries(s.byKind).map(([k, v]) => `${k} ${v.pass}/${v.turns}`).join(' · ')} · spend ₹${s.spentInr} (cap ₹${s.capInr}) · by check ${JSON.stringify(s.failuresByCheck)}${s.understandingNote ? ` · ${s.understandingNote}` : ''}`;

// ── CLI ──
function arg(name, def = null) { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; }
async function main() {
  const base = process.argv[2];
  const mode = arg('mode');
  const dry = process.argv.includes('--dry-run');
  const phone = arg('phone') || process.env.NAVAI_SCORECARD_PHONE;
  const key = process.env.CONNECTOR_API_KEY, secret = process.env.NAVAI_API_SECRET;
  if (!base || /^--/.test(base) || !['weekly', 'nightly'].includes(mode) || (!dry && (!phone || (!key && !secret)))) {
    console.error('usage: node --env-file=.env scripts/navai-analyst-scorecard.mjs <baseUrl> --mode weekly|nightly --phone <no.> [--max-inr N] [--sample 100] [--out logs] [--dry-run]');
    process.exit(1);
  }
  const auth = key ? { headers: { 'x-api-key': key }, body: { access: { isAdmin: true, tabs: [] } } } : { headers: { 'x-navai-secret': secret }, body: {} };
  const inrPerUsd = Number(arg('inr-per-usd', INR_PER_USD)) || INR_PER_USD;
  const capInr = capFor(mode, arg('max-inr'));
  let understanding = null, understandingNote = null, analyst = [], bank = [];
  if (mode === 'weekly') {
    analyst = loadAnalystQuestions(readFileSync(path.join(DOCS, 'navai_analyst_questions.csv'), 'utf8'));
    understanding = loadUnderstandingSample(path.join(DOCS, 'navai_understanding_sample.csv'));
    understandingNote = understanding ? `understanding sample: ${Math.min(understanding.length, Number(arg('sample', 100)) || 100)} of ${understanding.length}` : 'understanding sample absent (docs/navai_understanding_sample.csv): skipped';
  } else bank = parseCsv(readFileSync(path.join(DOCS, 'navai_question_bank.csv'), 'utf8'));
  const turns = planRun({ mode, analyst, understanding, bank, sample: Number(arg('sample', 100)) || 100 });
  const estUsd = turns.reduce((s, t) => s + (DEFAULT_TURN_USD[mode]) * (t.prior ? 2 : 1), 0);
  console.log(`analyst scorecard (${mode}): ${turns.length} turns → ${new URL(base).host}${dry ? ' (dry run)' : ''} · cap ₹${capInr} · default estimate ₹${Math.round(estUsd * inrPerUsd)}${understandingNote ? ` · ${understandingNote}` : ''}`);
  if (dry) { for (const t of turns) console.log(`  ${t.kind.padEnd(13)} ${t.id.padEnd(12)} ${t.prior ? `[after "${t.prior}"] ` : ''}${t.question}`); return; }
  const startedAt = new Date();
  const run = await runScorecard({ base, mode, turns, phone, auth, capInr, inrPerUsd, slowMs: arg('slow-ms') ? Number(arg('slow-ms')) : undefined,
    onTurn: (r, spent) => console.log(`  ${r.id.padEnd(12)} ${(r.ms / 1000).toFixed(1).padStart(5)} s ${String(r.lane || r.status).padEnd(8)} ₹${(spent * inrPerUsd).toFixed(0).padStart(4)} ${r.failed.length ? `FAIL ${r.failed.join(',')}` : 'ok'}`) });
  if (run.stopped) console.error(`stopped: ${run.stopped} (after ${run.results.length}/${turns.length} turns)`);
  const summary = summarizeRun(run.results, { mode, capInr, spentUsd: run.spentUsd, inrPerUsd, turnsPlanned: turns.length, understandingNote });
  summary.stopped = run.stopped; summary.cost = actualCost(run.usages, inrPerUsd);
  const outDir = path.resolve(arg('out', path.join(HERE, '..', 'logs')));
  mkdirSync(outDir, { recursive: true });
  const stamp = startedAt.toISOString().slice(0, 19).replace(/:/g, '-');
  const host = new URL(base).host;
  writeFileSync(path.join(outDir, `navai-analyst-scorecard-${mode}-${stamp}.json`), JSON.stringify({ startedAt: startedAt.toISOString(), host, summary, results: run.results }, null, 1));
  const line = summaryText(summary, stamp, host) + (run.stopped ? ` · stopped: ${run.stopped}` : '');
  appendFileSync(path.join(outDir, 'navai-analyst-scorecard.log'), line + '\n');
  console.log(`\n${line}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(String(e.message)); process.exit(1); });
