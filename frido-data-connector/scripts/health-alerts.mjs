// NavAI health alerts — BUILD + DRY-RUN ONLY (Track B item 27, 31 Dec 2026). Reads a log export (and an optional metrics JSON)
// passed in, evaluates six checks, and prints the WhatsApp utility-template message it WOULD send to the owner plus one JSON log
// line per alert. It never sends anything (there is no send code in this file) and never schedules itself: the template text and
// the proposed scheduler commands are in docs/NAVAI_HEALTH_ALERTS.md. Offline: no network, no BigQuery / Supabase / Cloud Logging.
//
//   node scripts/health-alerts.mjs --logs <export.jsonl|.json> [--metrics <metrics.json>] [--state <state.json>] [--now <ISO>] [--no-state]
//
// Checks (window ends at --now, default the current time):
//   error_rate    > 5 % of questions failed in the last 15 min (navai_audit lines, NAVAI_AUDIT=1; at least --min-questions, default 5)
//   latency_p90   p90 reply time > 20 s in the last 15 min (navai_audit ms; else chat_timing total_ms)
//   daily_cost    today's AI cost (IST day) > 2 × the average of the 7 days before (navai_audit inr; else chat_usage inr)
//   anthropic     Anthropic credit / balance low (metrics.anthropic.balance_usd < low_usd, default 20) or API auth / billing errors
//                 in the last 60 min (audit error_kind billing; "credit balance", billing_error, authentication_error … in any line)
//   stale_file    a dashboard file older than its limit (metrics.files[]: { name, asOf | ageHours, limitHours }; and the latest
//                 navai_snapshot_built line's "stale" list)
//   snapshot_part a snapshot part missing (the latest navai_snapshot_built "missing" list, navai_snapshot_part ERROR, metrics.snapshot.missing)
// Cooldown: 2 h per alert key (alert + subject) in the state file (default <os tmp>/navai-health-alerts-state.json); a dry run
// records what it would have sent, so a scheduled dry run would not repeat within 2 h. --no-state ignores and keeps no state.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { readEntries } from './audit-person.mjs';

export const OWNER = '+917052727936';
export const TEMPLATE = 'navai_health_alert';   // proposed Meta utility template (docs/NAVAI_HEALTH_ALERTS.md); params {{1}} {{2}} {{3}}
export const COOLDOWN_MS = 2 * 3600e3;
export const LIMITS = { errorRate: 0.05, windowMin: 15, p90Ms: 20000, costMultiple: 2, lowBalanceUsd: 20, authWindowMin: 60, minQuestions: 5 };

const AUTH_RE = /credit balance|billing_error|insufficient_quota|insufficient (?:credit|funds)|plans & billing|payment required|authentication_error|invalid x-api-key|invalid api key|permission_error|\b401\b.*anthropic|anthropic.*\b401\b|\b402\b/i;
const ms = t => Date.parse(t);
const istDay = t => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const istTime = t => new Date(t + 5.5 * 3600e3).toISOString().slice(11, 16);
const p90 = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)]; };
const inr = x => `₹${(Math.round(x * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// raw export lines also count for the auth check (an uncaught "Chat error: … credit balance …" is a textPayload, not JSON)
export function rawLines(text) {
  const s = String(text || '').trim();
  let arr = null;
  if (s.startsWith('[')) { try { arr = JSON.parse(s); } catch { arr = null; } }
  const list = arr || s.split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return { textPayload: l }; } });
  return list.map(e => ({ ts: e?.timestamp || e?.jsonPayload?.ts || e?.ts || null, text: typeof e?.textPayload === 'string' ? e.textPayload : JSON.stringify(e?.jsonPayload || e) }));
}

export function evaluate({ entries = [], raw = [], metrics = {}, now = Date.now(), limits = LIMITS } = {}) {
  const L = { ...LIMITS, ...limits };
  const alerts = [];
  const inWin = (e, min) => e.ts && ms(e.ts) <= now && ms(e.ts) > now - min * 60e3;
  const audit = entries.filter(e => e.target === 'navai_audit');
  const recent = audit.filter(e => inWin(e, L.windowMin));
  // 1. error rate
  if (recent.length >= L.minQuestions) {
    const bad = recent.filter(e => e.outcome === 'error' || Number(e.status) >= 500).length;
    const rate = bad / recent.length;
    if (rate > L.errorRate) alerts.push({ key: 'error_rate', severity: 'high', value: rate, threshold: L.errorRate, title: 'NavAI error rate high', detail: `${bad} of ${recent.length} questions failed in the last ${L.windowMin} min (${(rate * 100).toFixed(1)}%, limit ${L.errorRate * 100}%)` });
  }
  // 2. p90 latency
  let times = recent.map(e => Number(e.ms)).filter(Number.isFinite);
  if (!times.length) times = entries.filter(e => e.target === 'chat_timing' && inWin(e, L.windowMin)).map(e => Number(e.total_ms ?? e.ms)).filter(Number.isFinite);
  const p = p90(times);
  if (p != null && times.length >= Math.min(L.minQuestions, 3) && p > L.p90Ms) alerts.push({ key: 'latency_p90', severity: 'medium', value: p, threshold: L.p90Ms, title: 'NavAI is slow', detail: `p90 reply time ${(p / 1000).toFixed(1)} s over ${times.length} answers in the last ${L.windowMin} min (limit ${L.p90Ms / 1000} s)` });
  // 3. daily AI cost vs the 7-day average (IST days)
  const costLines = audit.length ? audit : entries.filter(e => e.target === 'chat_usage');
  const byDay = {};
  for (const e of costLines) if (e.ts && ms(e.ts) <= now) byDay[istDay(ms(e.ts))] = (byDay[istDay(ms(e.ts))] || 0) + (Number(e.inr) || 0);
  const today = istDay(now);
  const prev = Array.from({ length: 7 }, (_, i) => istDay(now - (i + 1) * 86400e3));
  const avg = prev.reduce((a, d) => a + (byDay[d] || 0), 0) / 7;
  if (avg > 0 && (byDay[today] || 0) > L.costMultiple * avg) alerts.push({ key: 'daily_cost', severity: 'medium', value: byDay[today], threshold: L.costMultiple * avg, title: 'NavAI AI cost spike', detail: `today's AI cost ${inr(byDay[today])} is more than ${L.costMultiple}× the 7-day average ${inr(avg)}` });
  // 4. Anthropic balance / auth / billing
  const bal = metrics?.anthropic?.balance_usd;
  const low = metrics?.anthropic?.low_usd ?? L.lowBalanceUsd;
  if (Number.isFinite(bal) && bal < low) alerts.push({ key: 'anthropic_balance', severity: 'high', value: bal, threshold: low, title: 'Anthropic credit low', detail: `Anthropic balance $${bal.toFixed(2)} is below $${low}. Add credits in the Anthropic console (Plans & Billing)` });
  const authHits = audit.filter(e => inWin(e, L.authWindowMin) && e.error_kind === 'billing').length
    + raw.filter(r => r.ts && ms(r.ts) <= now && ms(r.ts) > now - L.authWindowMin * 60e3 && AUTH_RE.test(r.text) && !/navai_audit/.test(r.text)).length;
  if (authHits) alerts.push({ key: 'anthropic_errors', severity: 'high', value: authHits, threshold: 0, title: 'Anthropic API refusing NavAI', detail: `${authHits} Anthropic auth / billing error(s) in the last ${L.authWindowMin} min — check the API key and credits` });
  // 5. stale dashboard files
  for (const f of metrics?.files || []) {
    const age = Number.isFinite(f.ageHours) ? f.ageHours : f.asOf ? (now - ms(f.asOf)) / 3600e3 : null;
    if (age != null && Number.isFinite(f.limitHours) && age > f.limitHours) alerts.push({ key: `stale_file:${f.name}`, severity: 'medium', value: age, threshold: f.limitHours, title: 'Dashboard file stale', detail: `${f.name} is ${age.toFixed(1)} h old (limit ${f.limitHours} h)` });
  }
  const builds = entries.filter(e => e.target === 'navai_snapshot_built' && e.ts && ms(e.ts) <= now).sort((a, b) => ms(a.ts) - ms(b.ts));
  const last = builds.at(-1);
  for (const s of last?.stale || []) {
    const name = typeof s === 'string' ? s : s?.name || s?.part;
    if (name && !alerts.some(a => a.key === `stale_file:${name}`)) alerts.push({ key: `stale_file:${name}`, severity: 'medium', value: null, threshold: null, title: 'Dashboard file stale', detail: `snapshot part ${name} is older than its limit (latest snapshot build ${istTime(ms(last.ts))} IST)` });
  }
  // 6. snapshot part missing
  const missing = new Set([...(last?.missing || []), ...(metrics?.snapshot?.missing || [])].map(x => (typeof x === 'string' ? x : x?.name || x?.part)).filter(Boolean));
  for (const e of entries.filter(x => x.target === 'navai_snapshot_part' && x.severity === 'ERROR' && x.ts && ms(x.ts) <= now && ms(x.ts) > now - 2 * 3600e3)) if (e.part) missing.add(e.part);
  for (const name of missing) alerts.push({ key: `snapshot_part:${name}`, severity: 'high', value: null, threshold: null, title: 'Snapshot part missing', detail: `NavAI snapshot part ${name} is missing — answers from it fall back to the agent` });
  return alerts;
}

// the WhatsApp utility template's parameters and the text it renders to (template body in docs/NAVAI_HEALTH_ALERTS.md)
export function templateMessage(alert, now) {
  const params = [alert.title, alert.detail, `${istDay(now)} ${istTime(now)}`];
  return { to: OWNER, template: TEMPLATE, language: 'en', params,
    text: `NavAI alert: ${params[0]}.\n${params[1]}.\nTime: ${params[2]} IST.\nThis alert repeats at most every 2 hours while the problem lasts.` };
}

export function applyCooldown(alerts, state = {}, now = Date.now()) {
  const send = [], quiet = [];
  for (const a of alerts) {
    const last = state[a.key];
    if (last && now - last < COOLDOWN_MS) quiet.push({ ...a, cooldown_until: new Date(last + COOLDOWN_MS).toISOString() });
    else { send.push(a); state[a.key] = now; }
  }
  return { send, quiet, state };
}

export function run({ logsText = '', metrics = {}, state = {}, now = Date.now(), limits } = {}) {
  const alerts = evaluate({ entries: readEntries(logsText), raw: rawLines(logsText), metrics, now, limits });
  const { send, quiet, state: next } = applyCooldown(alerts, { ...state }, now);
  const messages = send.map(a => templateMessage(a, now));
  const logLines = [
    ...send.map(a => ({ target: 'navai_health_alert', severity: a.severity === 'high' ? 'ERROR' : 'WARNING', alert: a.key, value: a.value, threshold: a.threshold, dry_run: true, would_send_to: '…' + OWNER.slice(-4), template: TEMPLATE })),
    ...quiet.map(a => ({ target: 'navai_health_alert', severity: 'INFO', alert: a.key, dry_run: true, suppressed: 'cooldown', cooldown_until: a.cooldown_until })),
  ];
  return { alerts, send, quiet, messages, logLines, state: next };
}

function main(argv) {
  const args = argv.slice(2);
  const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
  if (args.includes('--send')) return { code: 2, text: 'Sending is not built: this script is dry-run only (see docs/NAVAI_HEALTH_ALERTS.md).' };
  const logs = opt('logs');
  if (!logs) return { code: 2, text: 'usage: node scripts/health-alerts.mjs --logs <export.jsonl|.json> [--metrics <metrics.json>] [--state <state.json>] [--now <ISO>] [--no-state]' };
  const now = opt('now') ? Date.parse(opt('now')) : Date.now();
  const metrics = opt('metrics') ? JSON.parse(readFileSync(opt('metrics'), 'utf8')) : {};
  const noState = args.includes('--no-state');
  const stateFile = opt('state') || path.join(os.tmpdir(), 'navai-health-alerts-state.json');
  let state = {};
  if (!noState && existsSync(stateFile)) { try { state = JSON.parse(readFileSync(stateFile, 'utf8')); } catch { state = {}; } }
  const r = run({ logsText: readFileSync(logs, 'utf8'), metrics, state, now, limits: opt('min-questions') ? { minQuestions: Number(opt('min-questions')) } : undefined });
  if (!noState) writeFileSync(stateFile, JSON.stringify(r.state, null, 2));
  const out = [`DRY RUN — nothing is sent. ${r.alerts.length} alert(s) firing, ${r.send.length} would be sent, ${r.quiet.length} in cooldown.`];
  for (const m of r.messages) out.push('', `Would send WhatsApp template "${m.template}" to ${m.to}:`, m.text);
  out.push('');
  for (const l of r.logLines) out.push(JSON.stringify({ ts: new Date(now).toISOString(), ...l }));
  return { code: 0, text: out.join('\n') };
}

if (String(process.argv[1] || '').replace(/\\/g, '/').split('/').pop() === 'health-alerts.mjs') {
  const r = main(process.argv);
  console.log(r.text);
  process.exit(r.code);
}
export { main };
