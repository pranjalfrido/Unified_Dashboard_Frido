// scripts/health-alerts.mjs (Track B item 27, dry run only) on synthetic exports: each of the six checks fires when it should and
// stays quiet when it should not; the 2 h cooldown; the WhatsApp template text; no send path exists.
//   node scripts/test-health-alerts.mjs
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { evaluate, run, applyCooldown, templateMessage, main, OWNER, TEMPLATE, COOLDOWN_MS } from './health-alerts.mjs';
import { auditEntry } from '../lib/auditLog.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const NOW = Date.parse('2026-12-31T06:30:00Z');   // 12:00 IST
const ago = min => new Date(NOW - min * 60e3).toISOString();
const q = (min, extra = {}) => ({ timestamp: ago(min), jsonPayload: { ...auditEntry({ email: 'u@myfrido.com', mode: 'agent', status: 200, ms: 4000, usd: 0.01, ...extra }), ts: ago(min) } });
const jsonl = list => list.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');
const keys = r => r.map(a => a.key).sort().join(',');
const ev = (list, metrics = {}) => run({ logsText: jsonl(list), metrics, now: NOW }).alerts;

// healthy: 20 good answers in 15 min, cost flat → nothing
const healthy = Array.from({ length: 20 }, (_, i) => q(i * 0.7));
for (let d = 1; d <= 7; d++) healthy.push(q(d * 1440, { usd: 0.2 }));
ok(ev(healthy).length === 0, `healthy export → no alert: ${keys(ev(healthy))}`);

// 1. error rate: 2 of 20 failed (10%) → fires; 1 of 20 (5%) → not (> 5% only); 2 of 4 → below the 5-question minimum
const errs = healthy.slice(0, 18).concat([q(1, { status: 500, error: 'Chat failed' }), q(2, { status: 502, error: 'x' })]);
ok(keys(ev(errs)).includes('error_rate'), 'error rate 10% → error_rate');
ok(!keys(ev(healthy.slice(0, 19).concat([q(1, { status: 500, error: 'x' })]))).includes('error_rate'), 'error rate exactly 5% → quiet');
ok(!keys(ev([q(1, { status: 500, error: 'x' }), q(2, { status: 500, error: 'x' }), q(3), q(4)])).includes('error_rate'), 'under 5 questions → quiet');
ok(!keys(ev(healthy.concat([q(30, { status: 500, error: 'x' }), q(40, { status: 500, error: 'x' }), q(50, { status: 500, error: 'x' })]))).includes('error_rate'), 'errors older than 15 min → quiet');
// 2. p90 latency
const slow = Array.from({ length: 10 }, (_, i) => q(i, { ms: i < 8 ? 5000 : 30000 }));   // p90 = 30 s
ok(keys(ev(slow)).includes('latency_p90'), 'p90 30 s → latency_p90');
ok(!keys(ev(Array.from({ length: 10 }, (_, i) => q(i, { ms: i < 9 ? 5000 : 60000 })))).includes('latency_p90'), 'one slow answer of 10 (p90 5 s) → quiet');
ok(keys(ev(Array.from({ length: 5 }, (_, i) => ({ timestamp: ago(i), jsonPayload: { target: 'chat_timing', total_ms: 25000, ts: ago(i) } })))).includes('latency_p90'), 'chat_timing fallback when no audit lines');
// 3. daily cost: 7-day average ₹17.60/day; today ₹40 → fires; today ₹30 → quiet
const week = []; for (let d = 1; d <= 7; d++) week.push(q(d * 1440, { usd: 0.2 }));
ok(keys(ev(week.concat([q(60, { usd: 40 / 88 })]))).includes('daily_cost'), 'today 2.3× the 7-day average → daily_cost');
ok(!keys(ev(week.concat([q(60, { usd: 30 / 88 })]))).includes('daily_cost'), 'today 1.7× → quiet');
ok(!keys(ev([q(60, { usd: 5 })])).includes('daily_cost'), 'no history (average 0) → quiet');
// 4. Anthropic
ok(keys(ev(healthy, { anthropic: { balance_usd: 12.5 } })).includes('anthropic_balance'), 'balance $12.50 < $20 → anthropic_balance');
ok(!keys(ev(healthy, { anthropic: { balance_usd: 120 } })).includes('anthropic_balance'), 'balance $120 → quiet');
ok(keys(ev(healthy.concat([{ timestamp: ago(10), textPayload: 'Chat error: BadRequestError: 400 Your credit balance is too low to access the Anthropic API.' }]))).includes('anthropic_errors'), 'uncaught credit-balance error text → anthropic_errors');
ok(keys(ev(healthy.concat([{ timestamp: ago(5), textPayload: 'Chat error: AuthenticationError: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}' }]))).includes('anthropic_errors'), 'authentication_error → anthropic_errors');
ok(keys(ev(healthy.concat([q(3, { status: 503, error: 'NavAI is temporarily unavailable — the team has been notified' })]))).includes('anthropic_errors'), 'audit error_kind billing → anthropic_errors');
ok(!keys(ev(healthy.concat([{ timestamp: ago(120), textPayload: 'Chat error: credit balance is too low' }]))).includes('anthropic_errors'), 'auth error 2 h ago → quiet');
// 5. stale files
const files = { files: [{ name: 'inv-data-7d.json', asOf: ago(5 * 60), limitHours: 2 }, { name: 'sales-alloc-data.json', ageHours: 1, limitHours: 26 }] };
ok(keys(ev(healthy, files)) === 'stale_file:inv-data-7d.json', `inv-data 5 h old (limit 2 h) → stale_file; allocation fresh → quiet: ${keys(ev(healthy, files))}`);
ok(keys(ev(healthy.concat([{ timestamp: ago(20), jsonPayload: { target: 'navai_snapshot_built', ts: ago(20), ok: true, missing: [], stale: ['logistics-data-forward'] } }]))).includes('stale_file:logistics-data-forward'), 'snapshot build stale list → stale_file');
// 6. snapshot parts
ok(keys(ev(healthy.concat([{ timestamp: ago(20), jsonPayload: { target: 'navai_snapshot_built', ts: ago(20), ok: false, severity: 'ERROR', missing: ['pnl-data'], stale: [] } }]))).includes('snapshot_part:pnl-data'), 'latest build missing pnl-data → snapshot_part');
ok(!keys(ev(healthy.concat([{ timestamp: ago(90), jsonPayload: { target: 'navai_snapshot_built', ts: ago(90), missing: ['pnl-data'] } }, { timestamp: ago(20), jsonPayload: { target: 'navai_snapshot_built', ts: ago(20), missing: [] } }]))).includes('snapshot_part'), 'an older build was missing a part, the latest is complete → quiet');
ok(keys(ev(healthy, { snapshot: { missing: ['bq'] } })).includes('snapshot_part:bq'), 'metrics snapshot.missing → snapshot_part');
ok(keys(ev(healthy.concat([{ timestamp: ago(30), jsonPayload: { target: 'navai_snapshot_part', ts: ago(30), part: 'customer', severity: 'ERROR' } }]))).includes('snapshot_part:customer'), 'navai_snapshot_part ERROR → snapshot_part');

// cooldown 2 h per alert key
{
  const a = [{ key: 'error_rate' }, { key: 'snapshot_part:bq' }];
  const r1 = applyCooldown(a, {}, NOW);
  ok(r1.send.length === 2 && r1.state.error_rate === NOW, 'first run: both would be sent, state recorded');
  const r2 = applyCooldown(a, { ...r1.state }, NOW + 60 * 60e3);
  ok(r2.send.length === 0 && r2.quiet.length === 2, '1 h later: both in cooldown');
  const r3 = applyCooldown([{ key: 'error_rate' }, { key: 'latency_p90' }], { ...r1.state }, NOW + COOLDOWN_MS + 1);
  ok(r3.send.length === 2, 'after 2 h: sent again; a new alert key is never held back');
}
// template message + log lines
{
  const r = run({ logsText: jsonl(errs), now: NOW });
  const m = r.messages[0];
  ok(m.to === OWNER && OWNER === '+917052727936' && m.template === TEMPLATE && m.params.length === 3, `template message to the owner: ${JSON.stringify(m)}`);
  ok(/^NavAI alert: NavAI error rate high\.\n2 of 20 questions failed in the last 15 min \(10\.0%, limit 5%\)\.\nTime: 2026-12-31 12:00 IST\./.test(m.text), `message text:\n${m.text}`);
  ok(r.logLines.length === 1 && r.logLines[0].target === 'navai_health_alert' && r.logLines[0].dry_run === true && r.logLines[0].would_send_to === '…7936' && r.logLines[0].severity === 'ERROR', `log line: ${JSON.stringify(r.logLines[0])}`);
  ok(templateMessage({ title: 'T', detail: 'D' }, NOW).text.includes('Time: 2026-12-31 12:00 IST'), 'time in IST');
}
// CLI: dry run, state file, cooldown across runs, --send refused
{
  const dir = mkdtempSync(path.join(os.tmpdir(), 'navai-health-'));
  const logs = path.join(dir, 'logs.jsonl'), metrics = path.join(dir, 'metrics.json'), state = path.join(dir, 'state.json');
  writeFileSync(logs, jsonl(errs)); writeFileSync(metrics, JSON.stringify({ anthropic: { balance_usd: 5 } }));
  const r1 = main(['node', 'health-alerts.mjs', '--logs', logs, '--metrics', metrics, '--state', state, '--now', new Date(NOW).toISOString()]);
  ok(r1.code === 0 && /^DRY RUN — nothing is sent\. 2 alert\(s\) firing, 2 would be sent/.test(r1.text) && r1.text.includes('Would send WhatsApp template "navai_health_alert" to +917052727936'), `CLI first run:\n${r1.text.slice(0, 300)}`);
  ok(existsSync(state) && JSON.parse(readFileSync(state, 'utf8')).error_rate === NOW, 'CLI wrote the cooldown state');
  const r2 = main(['node', 'health-alerts.mjs', '--logs', logs, '--metrics', metrics, '--state', state, '--now', new Date(NOW + 30 * 60e3).toISOString()]);
  ok(/0 would be sent, 1 in cooldown|0 would be sent, 2 in cooldown/.test(r2.text) && /"suppressed":"cooldown"/.test(r2.text), `CLI 30 min later: in cooldown:\n${r2.text.slice(0, 200)}`);
  ok(main(['node', 'health-alerts.mjs', '--logs', logs, '--send']).code === 2, '--send is refused: dry run only');
  ok(main(['node', 'health-alerts.mjs']).code === 2, 'no --logs → usage');
}
// no send path: the script has no network call
{
  const src = readFileSync(path.join(here, 'health-alerts.mjs'), 'utf8');
  ok(!/\bfetch\(|https?\.request|graph\.facebook|metaClient|sendAlertEmail|from '\.\.\/lib\/whatsapp\.js'/.test(src), 'health-alerts.mjs has no network / send code');
}
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-health-alerts: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-health-alerts: ${n} checks passed`);
