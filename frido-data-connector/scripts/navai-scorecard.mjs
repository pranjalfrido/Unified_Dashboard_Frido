// NavAI nightly scorecard (analyst framework D4, 25 Dec 2026). Runs the question bank (docs/navai_question_bank.csv) against
// a connector URL through POST /whatsapp/preview — the same /chat pipeline and WhatsApp layout as a real message, with
// NOTHING sent to Meta — and grades every phrasing:
//   answered   a real answer came back (not empty / failed / "couldn't")
//   route      a question the bank expects in a code lane came back from a code lane (preview `lane` = lane), not the agent
//   speed      under SLOW_MS (default 20 s)
//   consistent every phrasing of the question gives the same headline number
//   files      for questions the snapshot answers (fast lane / entity cards): the headline equals the number computed here from
//              the dashboard's own files (public/*.json → lib/snapshot.js → lib/fastLane.js), within 1%
// Writes <out>/navai-scorecard-<date>.json (every turn) and appends one summary line to <out>/navai-scorecard.log
// (pass %, new failures vs the previous JSON in <out>, slow answers). Never prints or saves a key, token or full number.
//
//   node --env-file=.env scripts/navai-scorecard.mjs <baseUrl> --phone <Navigator user's WhatsApp no.>
//        [--out logs] [--files ../public | --rev origin/main] [--limit 50] [--area sales] [--qid Q001,Q002]
//        [--phrasings all|en|lanes]   lanes (default): all 5 phrasings for code-lane questions, en + short for agent ones
//        [--slow-ms 20000] [--dry-run] (list what would be asked, no calls)
// Auth: as scripts/navai-wa-preview: x-api-key = CONNECTOR_API_KEY as an admin (body access.isAdmin), else
// x-navai-secret = NAVAI_API_SECRET. The phone's own Navigator access applies to the answers.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SLOW_MS = 20000;
const FAILED_TEXT = /\b(?:couldn'?t|could not|unable to|failed|try again|not available|no data)\b/i;

// ── pure helpers (scripts/test-scorecard.mjs) ──
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = String(text).replace(/\r\n/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// the headline number of an answer: the first bold number, else the first number on the first line → { v, kind, text }
const UNIT = { cr: 1e7, crore: 1e7, l: 1e5, lakh: 1e5, lac: 1e5, k: 1e3 };
export function headlineNumber(answer) {
  const t = String(answer || '').replace(/^\s*_[^_\n]*_\s*\n/, '');
  const bold = [...t.matchAll(/\*{1,2}([^*\n]+)\*{1,2}/g)].map(m => m[1]);
  const first = t.split('\n').find(l => l.trim()) || '';
  for (const s of [...bold, first]) {
    const m = /(−|-)?\s*(₹)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(cr|crore|l|lakh|lac|k)(?![a-z]))?\s*(%|x(?![a-z])|days?(?![a-z]))?/i.exec(s.replace(/\b20\d\d-\d\d-\d\d\b/g, ''));
    if (!m) continue;
    let v = parseFloat(m[3].replace(/,/g, '')); if (m[1]) v = -v;
    const kind = m[5] === '%' ? 'pct' : /^x$/i.test(m[5] || '') ? 'x' : /^day/i.test(m[5] || '') ? 'days' : m[2] || m[4] ? 'inr' : 'count';
    if (m[4]) v *= UNIT[m[4].toLowerCase()];
    return { v, kind, text: m[0].trim() };
  }
  return null;
}
export const sameNumber = (a, b, tolPct = 1) => !!a && !!b && a.kind === b.kind && (a.v === b.v || Math.abs(a.v - b.v) <= Math.abs(b.v) * tolPct / 100 + (a.kind === 'pct' || a.kind === 'x' ? 0.011 : 0));

const LANE_ROUTES = new Set(['fast', 'pnl_lane', 'lookup', 'journey', 'purchase_cost', 'unit_cost', 'top_list', 'loss_list', 'inventory', 'entity_card']);
// one turn → checks + failed list. expected = the bank row; r = preview result; fileNum = the number from the files (or null)
export function gradeTurn(row, r, { fileNum = null, slowMs = SLOW_MS } = {}) {
  const text = r?.answer ?? (r?.messages || []).map(m => m.text).join('\n');
  const answered = !!r && r.status === 'answered' && !!String(text || '').trim() && !(String(text).length < 160 && FAILED_TEXT.test(text));
  const codeExpected = LANE_ROUTES.has(row.expected_route);
  const route = !answered ? false : codeExpected ? r.lane === 'lane' : true;
  const speed = Number.isFinite(r?.ms) ? r.ms <= slowMs : false;
  const head = answered ? headlineNumber(text) : null;
  const files = fileNum ? sameNumber(head, fileNum) : null;
  const checks = { answered, route, speed, ...(files == null ? {} : { files }) };
  return { checks, head, failed: Object.entries(checks).filter(([, v]) => v === false).map(([k]) => k) };
}
// consistency per question: every answered phrasing's headline equals the en one (or the first answered one)
export function consistency(turns) {
  const heads = turns.filter(t => t.head).map(t => t.head);
  if (heads.length < 2) return true;
  return heads.every(h => sameNumber(h, heads[0]));
}
export function summarize(results, prev = null, slowMs = SLOW_MS) {
  const byQ = new Map();
  for (const t of results) { if (!byQ.has(t.qid)) byQ.set(t.qid, []); byQ.get(t.qid).push(t); }
  let qPass = 0;
  const failedQ = [];
  for (const [qid, ts] of byQ) {
    const cons = consistency(ts);
    for (const t of ts) if (!cons && !t.failed.includes('consistent')) t.failed.push('consistent');
    const pass = ts.every(t => !t.failed.length);
    if (pass) qPass++; else failedQ.push(qid);
  }
  const turnPass = results.filter(t => !t.failed.length).length;
  const prevFailed = new Set(prev?.failedQuestions || []);
  const newFailures = prev ? failedQ.filter(q => !prevFailed.has(q)) : [];
  const fixed = prev ? [...prevFailed].filter(q => byQ.has(q) && !failedQ.includes(q)) : [];
  const slow = results.filter(t => Number.isFinite(t.ms) && t.ms > slowMs).sort((a, b) => b.ms - a.ms).slice(0, 15).map(t => ({ qid: t.qid, phrasing: t.phrasing, q: t.q, s: +(t.ms / 1000).toFixed(1) }));
  const byArea = {};
  for (const [qid, ts] of byQ) { const a = ts[0].area; byArea[a] = byArea[a] || { questions: 0, pass: 0 }; byArea[a].questions++; if (!failedQ.includes(qid)) byArea[a].pass++; }
  const why = {};
  for (const t of results) for (const f of t.failed) why[f] = (why[f] || 0) + 1;
  return { questions: byQ.size, questionPass: qPass, questionPassPct: byQ.size ? Math.round(1000 * qPass / byQ.size) / 10 : 0, turns: results.length, turnPass, turnPassPct: results.length ? Math.round(1000 * turnPass / results.length) / 10 : 0, failedQuestions: failedQ, newFailures, fixed, slow, byArea, failuresByCheck: why };
}
export function pickTurns(bank, { phrasings = 'lanes', limit = 0, area = null, qids = null } = {}) {
  let rows = bank.filter(r => (!area || r.area === area) && (!qids || qids.includes(r.qid)));
  rows = rows.filter(r => phrasings === 'all' || (phrasings === 'en' ? r.phrasing === 'en' : (LANE_ROUTES.has(r.expected_route) || ['en', 'short'].includes(r.phrasing))));
  if (limit) { const keep = new Set([...new Set(rows.map(r => r.qid))].slice(0, limit)); rows = rows.filter(r => keep.has(r.qid)); }
  return rows;
}
export const summaryLine = (s, when, host) => `${when} ${host} questions ${s.questionPass}/${s.questions} (${s.questionPassPct}%) · turns ${s.turnPassPct}% · new failures ${s.newFailures.length ? s.newFailures.join(',') : 'none'} · fixed ${s.fixed.length} · slow ${s.slow.length} · by check ${JSON.stringify(s.failuresByCheck)}`;

// ── CLI ──
function arg(name, def = null) { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; }
async function main() {
  const base = process.argv[2];
  const phone = arg('phone') || process.env.NAVAI_SCORECARD_PHONE;
  const dry = process.argv.includes('--dry-run');
  const key = process.env.CONNECTOR_API_KEY, secret = process.env.NAVAI_API_SECRET;
  if (!base || /^--/.test(base) || (!dry && (!phone || (!key && !secret)))) { console.error('usage: node --env-file=.env scripts/navai-scorecard.mjs <baseUrl> --phone <no.> [--out logs] [--limit N] [--area A] [--qid Q001,..] [--phrasings all|en|lanes] [--dry-run]'); process.exit(1); }
  const AUTH = key ? { headers: { 'x-api-key': key }, body: { access: { isAdmin: true, tabs: [] } } } : { headers: { 'x-navai-secret': secret }, body: {} };
  const outDir = path.resolve(arg('out', path.join(HERE, '..', 'logs')));
  const slowMs = Number(arg('slow-ms', SLOW_MS));
  const bank = parseCsv(readFileSync(path.join(HERE, '..', '..', 'docs', 'navai_question_bank.csv'), 'utf8'));
  const turns = pickTurns(bank, { phrasings: arg('phrasings', 'lanes'), limit: Number(arg('limit', 0)), area: arg('area'), qids: arg('qid') ? arg('qid').split(',') : null });
  console.log(`scorecard: ${new Set(turns.map(t => t.qid)).size} questions, ${turns.length} turns → ${new URL(base).host}${dry ? ' (dry run)' : ''}`);
  if (dry) { for (const t of turns) console.log(`  ${t.qid} ${t.phrasing.padEnd(9)} ${t.prior ? `[after "${t.prior}"] ` : ''}${t.question}`); return; }

  // the numbers the dashboard files give (snapshot-answerable questions only)
  const { buildSnapshot } = await import('../lib/snapshot.js');
  const { readFiles } = await import('./build-navai-snapshot.mjs');
  const { fastAnswer } = await import('../lib/fastLane.js');
  const { entityCardAnswer } = await import('../lib/entityCard.js');
  const { routeOf } = await import('./navai-bank/route.mjs');
  const snap = buildSnapshot(readFiles({ dir: arg('files'), rev: arg('rev') }));
  const now = new Date();
  const fileNumFor = row => {
    if (row.phrasing !== 'en') return null;
    const r = routeOf(row.question, { now });
    const a = /^fast:/.test(r.route) ? fastAnswer(snap, row.question, { now }) : /^entity_card/.test(r.route) ? entityCardAnswer(snap, row.question, { now }) : null;
    return a?.ok ? headlineNumber(a.text) : null;
  };

  const ask = async text => {
    const t0 = Date.now();
    try {
      const res = await fetch(`${base.replace(/\/$/, '')}/whatsapp/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...AUTH.headers }, body: JSON.stringify({ phone, text, ...AUTH.body }), signal: AbortSignal.timeout(120000) });
      const j = await res.json().catch(() => ({}));
      return { http: res.status, ...j, ms: Number.isFinite(j.ms) ? j.ms : Date.now() - t0 };
    } catch (e) { return { http: 0, status: 'error', error: String(e.message).slice(0, 80), ms: Date.now() - t0 }; }
  };
  { const r = await ask('reset'); if (r.http === 401 || r.http === 403) { console.error(`preview refused: HTTP ${r.http}`); process.exit(1); } }
  const results = [];
  const fileNums = new Map();
  for (const row of turns) {
    if (!fileNums.has(row.qid)) fileNums.set(row.qid, fileNumFor(bank.find(b => b.qid === row.qid && b.phrasing === 'en')));
    await ask('reset');
    if (row.prior) await ask(row.prior);
    const r = await ask(row.question);
    const g = gradeTurn(row, r, { fileNum: fileNums.get(row.qid), slowMs });
    results.push({ qid: row.qid, area: row.area, phrasing: row.phrasing, q: row.question, prior: row.prior || null, expected_route: row.expected_route, status: r.status || null, lane: r.lane || null, ms: r.ms, head: g.head, fileNum: fileNums.get(row.qid) || null, checks: g.checks, failed: g.failed, messages: (r.messages || []).map(m => m.text) });
    console.log(`  ${row.qid} ${row.phrasing.padEnd(9)} ${(r.ms / 1000).toFixed(1).padStart(5)} s ${String(r.lane || r.status).padEnd(6)} ${g.failed.length ? `FAIL ${g.failed.join(',')}` : 'ok'}`);
  }
  mkdirSync(outDir, { recursive: true });
  const prevFile = existsSync(outDir) ? readdirSync(outDir).filter(f => /^navai-scorecard-\d{4}-\d\d-\d\dT[\d-]+\.json$/.test(f)).sort().pop() : null;
  const prev = prevFile ? JSON.parse(readFileSync(path.join(outDir, prevFile), 'utf8')).summary : null;
  const summary = summarize(results, prev, slowMs);
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const host = new URL(base).host;
  writeFileSync(path.join(outDir, `navai-scorecard-${stamp}.json`), JSON.stringify({ startedAt: now.toISOString(), host, summary, results }, null, 1));
  const line = summaryLine(summary, stamp, host);
  appendFileSync(path.join(outDir, 'navai-scorecard.log'), line + '\n');
  console.log(`\n${line}`);
  if (summary.slow.length) console.log(`slowest: ${summary.slow.slice(0, 5).map(s => `${s.qid}/${s.phrasing} ${s.s}s`).join(', ')}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(String(e.message)); process.exit(1); });
