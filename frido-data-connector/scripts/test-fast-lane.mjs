// Fast lane offline check (no model, no BigQuery, no network): rebuild the snapshot from the dashboard files as they were
// when the graded test-set rows were written (git: 1 Dec 17:36 IST month-end file for November logistics, 15 Dec 12:58 IST
// for the rest), then ask every test-set question at 15 Dec 13:10 IST.
//   node scripts/test-fast-lane.mjs            → parser checks + test-set report (exit 1 on a wrong answer or failed check)
//   node scripts/test-fast-lane.mjs --verbose  → also print every answer
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSnapshot } from '../lib/snapshot.js';
import { fastAnswer, parseQuestion, CANON } from '../lib/fastLane.js';
import { canonicalFromRoute } from '../lib/router.js';
import { tryFastLane, _setSnapshotForTest } from '../lib/fastPath.js';
import { readFiles } from './build-navai-snapshot.mjs';
import { parseGrade, grade, headline } from './grade-test-set.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const verbose = process.argv.includes('--verbose');
const NOW = new Date('2026-12-15T07:40:00Z');
let bad = 0;
const check = (name, ok, extra = '') => { if (!ok) { bad++; console.log(`FAIL ${name}${extra ? ' -> ' + extra : ''}`); } };

function readCsv(file) {
  const csv = fs.readFileSync(file, 'utf8'); const rows = []; let cur = '', q = false, row = [];
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (q) { if (c === '"' && csv[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.slice(1).filter(r => r.length > 4).map(r => ({ id: +r[0], question: r[2], expected: r[4], notes: r[5] || '' }));
}

// 1. Parser: things the fast lane must NOT answer (they go to the agent).
const MUST_DECLINE = [
  'Cushion sales last month', 'Why did RTO go up last month?', 'Compare Delhivery vs Bluedart FASR last month',
  'RTO % by courier last month', 'Top 5 SKUs by revenue last month', 'What were sales on Amazon?', 'Revenue today',
  'Amazon ROAS this month', 'MyFrido revenue last month', 'FASR and RASR last month', 'COD RTO % last month',
  'D2C CM1 last month', 'Nov vs Oct revenue', 'revenue this month vs last month', 'reverse RTO % last month',
  'inventory DOI last month', 'DOI of FR-OPC-M1', 'Posture corrector pro inventory', 'revenue in Q3',
  'How many D2C orders were cancelled last month, and what is the cancellation %?', 'Delete the test orders from sales',
];
for (const q of MUST_DECLINE) { const p = parseQuestion(q, NOW); check(`declines: "${q}"`, !!p.decline, p.decline ? '' : JSON.stringify(p)); }
const MUST_PARSE = [
  ['D2C revenue yesterday', 'gross_revenue', 'd2c'], ['RTO % this month', 'rto_pct', 'forward'], ["last month's FASR", 'fasr_pct', 'forward'],
  ['Bluedart FASR this month', 'fasr_pct', 'courier:bluedart'], ['What is our CAC last month?', 'cac_d2c', 'd2c'],
  ['Amazon orders last month', 'orders', 'amazon'], ['net revenue MTD', 'net_revenue', 'all'], ["What's our DOI right now?", 'doi', 'company'],
  ['zero-attempt RTO share of RTO last month', 'z_rto_share_of_rto', 'forward'], ['Z-RTO last month', 'z_rto_pct', 'forward'],
];
for (const [q, metric, scope] of MUST_PARSE) { const p = parseQuestion(q, NOW); check(`parses: "${q}"`, p.metric === metric && p.scope === scope, JSON.stringify(p)); }

// 1b. Every canonical phrase (used by the Haiku router) parses back to its own metric.
for (const [id, phrase] of Object.entries(CANON)) {
  const q = ['doi', 'critical_low_skus', 'dead_stock_units'].includes(id) ? phrase : `${phrase} last month`;
  const p = parseQuestion(q, NOW); check(`canonical "${q}" → ${id}`, p.metric === id, JSON.stringify(p));
}
// 1c. Router output → canonical question: anything extra, no period, or an unknown metric is refused.
check('router: plain mapping', canonicalFromRoute({ metric: 'fasr_pct', courier: 'bluedart', period: 'last month', extra: '' }).canonical === 'bluedart fasr last month');
check('router: extra words refuse', !canonicalFromRoute({ metric: 'gross_revenue', period: 'last month', extra: 'cushion' }).ok);
check('router: no period refuses', !canonicalFromRoute({ metric: 'gross_revenue', period: null, extra: '' }).ok);
check('router: unknown metric refuses', !canonicalFromRoute({ metric: 'cm1', period: 'last month' }).ok);

// 2. Test set.
const t0 = Date.now();
const prev = buildSnapshot(readFiles({ rev: '50e8623b' }));
const snap = buildSnapshot(readFiles({ rev: 'ed8304e6' }), { prev });
const buildMs = Date.now() - t0;
const rows = readCsv(path.join(here, '..', '..', 'docs', 'pulse_test_set.csv'));
const res = { graded: 0, gAnswered: 0, gPass: 0, gWrong: [], gDeclined: [], other: 0, oAnswered: [], oDeclined: 0 };
const times = [];
for (const r of rows) {
  const a0 = process.hrtime.bigint();
  const a = fastAnswer(snap, r.question, { now: NOW });
  times.push(Number(process.hrtime.bigint() - a0) / 1e6);
  const g = parseGrade(r.notes, r.expected);
  if (verbose && a.ok) console.log(`\n#${r.id} ${r.question}\n${a.text}`);
  if (g) {
    res.graded++;
    if (!a.ok) { res.gDeclined.push(`${r.id} (${a.reason})`); continue; }
    res.gAnswered++;
    if (grade(g, a.text)) res.gPass++; else res.gWrong.push(`${r.id}: got ${headline(g, a.text)?.n} want ${g.value}`);
  } else {
    res.other++;
    if (a.ok) res.oAnswered.push(`${r.id} "${r.question.slice(0, 50)}" → ${a.text.split('\n')[0].replace(/\*\*/g, '').slice(0, 90)} | expected: ${r.expected.slice(0, 40)}`);
    else res.oDeclined++;
  }
}
// 3. Server glue: off unless NAVAI_FAST=1; page access respected.
_setSnapshotForTest(snap);
delete process.env.NAVAI_FAST;
check('flag off: tryFastLane does nothing', (await tryFastLane({ text: "last month's total ad spend", user: { access: { isAdmin: true, tabs: [] } }, now: NOW })) === null);
process.env.NAVAI_FAST = '1';
const admin = { access: { isAdmin: true, tabs: [] } };
const ok1 = await tryFastLane({ text: "last month's total ad spend", user: admin, now: NOW });
check('flag on: admin gets the fast answer', !!ok1?.text && /9\.01 Cr/.test(ok1.text), JSON.stringify(ok1)?.slice(0, 200));
const noAds = await tryFastLane({ text: "last month's total ad spend", user: { access: { isAdmin: false, tabs: ['logistics'] } }, now: NOW });
check('flag on: a user without Ads access is not answered (agent refuses properly)', !noAds?.text && noAds?.declined === 'no page access', JSON.stringify(noAds));
const logi = await tryFastLane({ text: 'RTO % this month', user: { access: { isAdmin: false, tabs: ['logistics'] } }, now: NOW });
check('flag on: logistics user gets logistics answer', !!logi?.text, JSON.stringify(logi));
const att = await tryFastLane({ text: 'RTO % this month', user: admin, attachments: [{ name: 'x.xlsx' }], now: NOW });
check('flag on: questions with a file go to the agent', att === null);
const stale = await tryFastLane({ text: 'RTO % this month', user: admin, now: new Date('2026-12-15T15:00:00Z') });
check('flag on: a snapshot older than 6 h is not served for MTD', !stale?.text && /stale/.test(stale?.declined || ''), JSON.stringify(stale));
delete process.env.NAVAI_FAST;
_setSnapshotForTest(null);

times.sort((x, y) => x - y);
console.log(`snapshot: ${snap.count} entries (${snap.carried} carried), built in ${buildMs} ms`);
console.log(`graded rows (grade=): ${res.graded} · answered by the fast lane ${res.gAnswered} · correct ${res.gPass} · wrong ${res.gWrong.length} · declined ${res.gDeclined.length}`);
if (res.gWrong.length) console.log('  wrong: ' + res.gWrong.join('; '));
if (res.gDeclined.length) console.log('  declined: ' + res.gDeclined.join('; '));
console.log(`other rows: ${res.other} · answered ${res.oAnswered.length} (check each against "expected") · declined ${res.oDeclined}`);
for (const l of res.oAnswered) console.log('  ' + l);
console.log(`fast-lane time per question: p50 ${times[Math.floor(times.length / 2)].toFixed(2)} ms, max ${times[times.length - 1].toFixed(2)} ms`);
bad += res.gWrong.length;
console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
