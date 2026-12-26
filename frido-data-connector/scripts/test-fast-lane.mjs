// Fast lane offline check (no model, no BigQuery, no network): rebuild the snapshot from the dashboard files as they were
// when the graded test-set rows were written (git: 1 Dec 17:36 IST month-end file for November logistics, 15 Dec 12:58 IST
// for the rest), then ask every test-set question at 15 Dec 13:10 IST.
//   node scripts/test-fast-lane.mjs            → parser checks + test-set report (exit 1 on a wrong answer or failed check)
//   node scripts/test-fast-lane.mjs --verbose  → also print every answer
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSnapshot, doiWorking, maxAgeHours, SOURCES, SNAPSHOT_FILES } from '../lib/snapshot.js';
import { istTime } from '../lib/dates.js';
import { buildLiveSnapshot, _resetForTest, _setRetryWaitForTest, PART_CONCURRENCY } from '../lib/snapshotLive.js';
_setRetryWaitForTest(0);
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join as joinPath } from 'path';
const SNAP_DIR = mkdtempSync(joinPath(tmpdir(), 'navai-snap-test-'));
process.env.NAVAI_SNAPSHOT_DIR = SNAP_DIR;
import { fastAnswer, parseQuestion, CANON, formatAnswer, LIST_TOP } from '../lib/fastLane.js';
import { canonicalFromRoute } from '../lib/router.js';
import { tryFastLane, _setSnapshotForTest } from '../lib/fastPath.js';
import { readFiles } from './build-navai-snapshot.mjs';
import { parseGrade, grade, headline, setLiveSource, setLiveValues, liveValuesFromPayload, setLiveInventoryValues, inventoryLiveValues } from './grade-test-set.mjs';
setLiveSource(false);   // frozen expected values: this test reads fixed 15 Dec files, not today's endpoint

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
  'Top 5 SKUs by revenue last month', 'What were sales on Amazon?', 'Revenue today',
  'Amazon ROAS this month', 'MyFrido revenue last month', 'FASR and RASR last month', 'COD RTO % last month',
  'D2C CM1 last month', 'Nov vs Oct revenue', 'revenue this month vs last month', 'reverse RTO % last month',
  'inventory DOI last month', 'DOI of FR-OPC-M1', 'Posture corrector pro inventory',
  'How many D2C orders were cancelled last month, and what is the cancellation %?', 'Delete the test orders from sales',
];
// Batch A item 6 (24 Dec 2026): "revenue in Q3" is parsed now (the sales grid answers quarters, scripts/test-batch-a.mjs)
check('parses: "revenue in Q3" (quarter → sales grid)', parseQuestion('revenue in Q3', NOW).range?.kind === 'qtd');
for (const q of MUST_DECLINE) { const p = parseQuestion(q, NOW); check(`declines: "${q}"`, !!p.decline, p.decline ? '' : JSON.stringify(p)); }
// "RTO % by courier last month" parses as a courier breakdown since item 6; with the 15 Dec files November logistics is a
// month-end copy, so the answer still declines (statuses still moving).
{ const p = parseQuestion('RTO % by courier last month', NOW); check('courier breakdown parses (item 6)', p.breakdown === 'courier' && p.metric === 'rto_pct'); }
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
const dec01 = readFiles({ rev: '50e8623b' });
const dec15 = readFiles({ rev: 'ed8304e6' });
const prev = buildSnapshot(dec01);
const snap = buildSnapshot(dec15, { prev });
// DOI rows are graded live ("live=doi"): here "live" = the 15 Dec Inventory Health file this snapshot was built from.
setLiveInventoryValues(inventoryLiveValues(dec15['inv-data-7d']), '15 Dec inv-data-7d');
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

// 4. D2: with a last-month logistics file. Simulated with the 1 Dec month-end file (Nov 1-30) stamped as rewritten on
// 15 Dec 07:30 IST; the real file (dashboard branch feature/logistics-lastmonth-file) is re-queried daily from the live
// endpoint, so its November values will have moved on from these.
const lm = { ...dec01['logistics-data-forward'], asOf: '2026-12-15T02:00:00.000Z' };
const snapD2 = buildSnapshot({ ...dec15, 'logistics-data-forward-lastmonth': lm });
let d2Ans = 0, d2Pass = 0, d2Graded = 0;
// Closed-month logistics rows are graded live ("live=" in notes): here "live" = the values in the simulated file itself.
setLiveValues(liveValuesFromPayload(lm), 'simulated D2 file');
for (const r of rows) { const g = parseGrade(r.notes, r.expected); if (!g) continue; d2Graded++; const a = fastAnswer(snapD2, r.question, { now: NOW }); if (a.ok) { d2Ans++; if (grade(g, a.text)) d2Pass++; } }
console.log(`with a last-month logistics file (D2, simulated): ${d2Graded} graded rows · answered ${d2Ans} · correct ${d2Pass}`);
setLiveSource(false);
check('D2: every graded row answered and correct', d2Ans === d2Graded && d2Pass === d2Graded, `${d2Ans}/${d2Pass}`);

// 4b. Canary fixes, 20 Dec (00103-cuy simple run).
// (1) DOI working reproduces the page's DOI (÷ the larger of Σ B2C avg sale and Σ order allocation, not "Total Avg Sale").
const inv15 = dec15['inv-data-7d'];
const w15 = doiWorking(inv15);
const denom15 = Number((/÷ ([\d,]+) units/.exec(w15.note || '') || [])[1]?.replace(/,/g, ''));
check('DOI working shown and it reproduces the page DOI (15 Dec file)', !!w15.note && Math.floor(inv15.summary.totalInvt / denom15) === inv15.summary.doi, w15.note);
check('DOI working is not the "Total Avg Sale" tile', !w15.note?.includes(Number(inv15.summary.totalAvgSale).toLocaleString('en-IN') + ' units'), w15.note);
check('DOI working is dropped when it cannot reproduce the page figure', !doiWorking({ ...inv15, summary: { ...inv15.summary, doi: inv15.summary.doi + 5 } }).note);
const doiAns = fastAnswer(snap, "What's our DOI right now?", { now: NOW });
const doiHead = Number((/\*\*(\d+) days\*\*/.exec(doiAns.text || '') || [])[1]);
check('DOI answer: headline = the page DOI and the working line is shown', doiAns.ok && doiHead === inv15.summary.doi && /rounded down/.test(doiAns.text), doiAns.text);
// (2) AOV is labelled D2C + Amazon SC and money goes through the one formatter (Cr / L / K).
const aovAns = fastAnswer(snap, "last month's AOV", { now: NOW });
check('AOV label says D2C + Amazon SC, never "all channels"', aovAns.ok && /· D2C \+ Amazon SC ·/.test(aovAns.text) && !/all channels/.test(aovAns.text), aovAns.text);
// Rule 2 exemption (Suraj, 20 Dec): per-order / per-customer values in whole rupees like the dashboard tiles; totals in Cr / L.
for (const [q, re, what] of [
  ["last month's AOV", /^\*\*₹\d,\d{3}\*\*/, 'AOV whole rupees (₹1,6xx)'],
  ["last month's CAC", /^\*\*₹\d{3,}\*\*/, 'CAC whole rupees'],
  ["last month's ASP", /^\*\*₹\d,\d{3}\*\*/, 'ASP whole rupees'],
  ["last month's gross revenue", /^\*\*₹\d+\.\d{2} (?:Cr|L)\*\*/, 'gross revenue in Cr/L'],
  ["last month's net revenue", /^\*\*₹\d+\.\d{2} (?:Cr|L)\*\*/, 'net revenue in Cr/L'],
  ["last month's total ad spend", /^\*\*₹\d+\.\d{2} (?:Cr|L)\*\*/, 'ad spend in Cr/L'],
]) { const a = fastAnswer(snap, q, { now: NOW }); check(`rule 2: ${what}`, a.ok && re.test(a.text), a.text?.split('\n')[0] || a.reason); }
// (3) "young period" note only while the period reaches into the last 15 days of the file.
const ra = (asOf, end) => buildSnapshot({ 'return-analysis-data': { asOf, views: { [JSON.stringify({ start: '2026-11-01', end })]: { kpis: { returnPct: 21.31, rtoPct: 9.88, cirPct: 6.33, cancelPct: 5.1 } } } } });
const noteOf = sn => { const e = Object.entries(sn.entries).find(([k]) => k.startsWith('return_pct_d2c|')); if (!e) throw new Error('no return_pct_d2c entry'); return e[1].note || ''; };
check('closed month 20 days back: note is "actual statuses" only', noteOf(ra('2026-12-20T04:00:00Z', '2026-11-30')) === 'actual statuses' && !/young|still low/.test(noteOf(ra('2026-12-20T04:00:00Z', '2026-11-30'))), noteOf(ra('2026-12-20T04:00:00Z', '2026-11-30')));
check('period ending 5 days back: "still low" note shown', /still low/.test(noteOf(ra('2026-12-05T04:00:00Z', '2026-11-30'))));

check('RTO % by courier last month: declined while Nov logistics is a month-end copy', !fastAnswer(snap, 'RTO % by courier last month', { now: NOW }).ok);
// Item 6: breakdowns the snapshot holds as a table are answered; others decline to the agent.
for (const [q, head] of [['Net revenue by channel for last month', 'Channel'], ['gross revenue by channel last month', 'Channel'], ['ad spend by platform last month', 'Platform'],
  ['last month ad spend platform-wise', 'Platform'], ['D2C returns breakdown last month', 'Component'], ['RTO % by courier this month', 'Courier'], ['orders by channel this month', 'Channel']]) {
  const a = fastAnswer(snap, q, { now: NOW });
  check(`breakdown answered: ${q}`, a.ok && new RegExp(`^\\| ${head} \\|`, 'm').test(a.text) && /^\*\*/.test(a.text), a.reason || a.text?.split('\n')[0]);
}
for (const q of ['net revenue by category last month', 'Top 5 D2C categories by gross revenue last month', 'gross revenue by courier last month', 'Delivery rate and RTO % by courier, last month', 'D2C CAC by channel last month']) {
  const a = fastAnswer(snap, q, { now: NOW });
  check(`breakdown declined (agent answers): ${q}`, !a.ok, a.text?.split('\n')[0]);
}
// Item 8: lists show the top 10, then "N more — ask for the full list".
const longEntry = { v: 100, unit: 'count', start: '2026-11-01', end: '2026-11-30', asOf: '2026-12-15T02:00:00Z', rows: Array.from({ length: 15 }, (_, i) => [`Row ${i + 1}`, 15 - i]), rowHead: ['Channel', 'Orders'] };
const longText = formatAnswer('orders', 'all', longEntry);
check('list capped at 10 rows + "5 more — ask for the full list"', LIST_TOP === 10 && (longText.match(/^\| Row /gm) || []).length === 10 && /5 more — ask for the full list/.test(longText), longText);

// 5. Freshness per source file (D1): 3 h after the 15 Dec files, hourly sources are stale, the daily last-month file is not.
const late = new Date(NOW.getTime() + 3 * 3600e3);
const f1 = fastAnswer(snapD2, 'RTO % this month', { now: late });
check('stale hourly source declines (MTD logistics, 3 h old)', !f1.ok && /stale: logistics-data-forward is/.test(f1.reason), JSON.stringify(f1).slice(0, 160));
const f2 = fastAnswer(snapD2, "last month's gross revenue", { now: late });
check('stale hourly source declines closed months too (pnl-data-lastmonth)', !f2.ok && /stale: pnl-data-lastmonth/.test(f2.reason), f2.reason);
const f3 = fastAnswer(snapD2, "last month's RTO %", { now: late });
check('daily last-month logistics file still fresh at 4.7 h', f3.ok, f3.reason);
const f4 = fastAnswer(snapD2, "last month's RTO %", { now: new Date('2026-12-16T09:00:00Z') });
check('daily file stale after its 30 h limit (~31 h)', !f4.ok && /stale: logistics-data-forward-lastmonth/.test(f4.reason), f4.reason);
const noLm = buildSnapshot({ ...dec15, 'logistics-data-forward-lastmonth': null });
check('missing last-month file is listed as missing, nothing breaks', noLm.sources['logistics-data-forward-lastmonth']?.missing === true && fastAnswer(noLm, 'RTO % this month', { now: NOW }).ok);

// 6. In-connector build (lib/snapshotLive.js) through a fake fetch that serves the 15 Dec files: same entries as offline.
const served = { ...dec15 };
const fakeFetch = async url => { const name = String(url).split('/').pop().replace(/\.json$/, ''); const d = served[name]; return d ? { ok: true, status: 200, json: async () => d } : { ok: false, status: 404, json: async () => null }; };
_resetForTest(null);
const live = await buildLiveSnapshot({ fetchImpl: fakeFetch });
check('live build: same entry count as the offline build (no prev)', live.snap.count === buildSnapshot(dec15).count, `${live.snap.count} vs ${buildSnapshot(dec15).count}`);
check('live build: absent last-month file = missing, no error', live.snap.sources['logistics-data-forward-lastmonth']?.missing === true && !live.errors['logistics-data-forward-lastmonth']);
const boom = async url => (String(url).includes('customer-data') ? { ok: false, status: 500, json: async () => null } : fakeFetch(url));
check('live build: answers from the live-built snapshot', fastAnswer(live.snap, "last month's total ad spend", { now: NOW }).ok);
check('live build: per-source report (status, KB, ms, as-of)', live.report['customer-data']?.status === 'ok' && typeof live.report['customer-data'].ms === 'number' && 'kb' in live.report['customer-data'] && !!live.report['customer-data'].asOf && live.report['logistics-data-forward-lastmonth']?.status === 'not_found', JSON.stringify(live.report['customer-data']));
// Last good copy (20 Dec): a failed download keeps the previous copy of that source; it is served with ITS data time until 3 h.
const live2 = await buildLiveSnapshot({ fetchImpl: boom });
const cac2 = fastAnswer(live2.snap, "last month's CAC", { now: NOW });
check('kept copy: failing source → status kept_previous, error logged', live2.report['customer-data']?.status === 'kept_previous' && !!live2.errors['customer-data'] && live2.snap.sources['customer-data']?.kept === true, JSON.stringify(live2.report['customer-data']));
check('kept copy: fast lane still answers, with the copy\'s own data time', cac2.ok && cac2.text.includes(`data as of ${istTime(dec15['customer-data'].asOf)}`), cac2.reason || cac2.text?.slice(-120));
check('kept copy: same entry count as the good build', live2.snap.count === live.snap.count, `${live2.snap.count} vs ${live.snap.count}`);
const cacOld = fastAnswer(live2.snap, "last month's CAC", { now: new Date(Date.parse(dec15['customer-data'].asOf) + 30.2 * 3600e3) });
check('kept copy older than its limit (customer-data: 30 h) → declined (agent answers live)', !cacOld.ok && /stale: customer-data/.test(cacOld.reason), cacOld.reason);
check('hourly sources: 3 h limit; daily files (customer, returns, last-month logistics): 30 h', maxAgeHours('pnl-data') === 3 && maxAgeHours('inv-data-7d') === 3 && maxAgeHours('customer-data') === 30 && maxAgeHours('return-analysis-data') === 30 && maxAgeHours('logistics-data-forward-lastmonth') === 30);
check('P&L files get a 300 s download timeout, others the 120 s default', SOURCES['pnl-data'].timeoutMs === 300000 && SOURCES['pnl-data-lastmonth'].timeoutMs === 300000 && !SOURCES['customer-data'].timeoutMs);
_resetForTest(null);
rmSync(SNAP_DIR, { recursive: true, force: true }); // no memory copy and no disk copy
const live3 = await buildLiveSnapshot({ fetchImpl: boom });
check('no earlier copy: failing source is missing and its metrics decline', live3.snap.sources['customer-data']?.missing === true && live3.report['customer-data']?.status === 'error' && !fastAnswer(live3.snap, "last month's CAC", { now: NOW }).ok);
// Parallel downloads (item E1): parts load independently, PART_CONCURRENCY at a time.
let inFlight = 0, maxInFlight = 0;
const slow = async url => { inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); await new Promise(r => setTimeout(r, 30)); inFlight--; return fakeFetch(url); };
_resetForTest(null);
await buildLiveSnapshot({ fetchImpl: slow });
check('downloads run in parallel, at most PART_CONCURRENCY at once', maxInFlight === Math.min(PART_CONCURRENCY, SNAPSHOT_FILES.length), `max in flight ${maxInFlight}`);
// /tmp copy: a new process (copies forgotten) whose downloads all fail starts from the disk copies.
_resetForTest(null);
const down = async () => ({ ok: false, status: 503, json: async () => null });
const live4 = await buildLiveSnapshot({ fetchImpl: down });
check('restart + all downloads fail → disk copies used, fast lane not empty', live4.snap.count === live.snap.count && live4.report['pnl-data']?.copy === 'disk' && fastAnswer(live4.snap, "last month's total ad spend", { now: NOW }).ok, `${live4.snap.count} ${JSON.stringify(live4.report['pnl-data'])}`);
rmSync(SNAP_DIR, { recursive: true, force: true });
console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
