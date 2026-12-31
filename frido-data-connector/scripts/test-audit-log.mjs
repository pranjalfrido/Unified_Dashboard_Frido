// Audit log (lib/auditLog.js + server.js, NAVAI_AUDIT=1; Track B item 26) and scripts/audit-person.mjs.
//   1. auditEntry: masked user + uid, channel, mode, tabs, outcome, ₹ — never question / answer text or a raw email
//   2. the REAL /chat and /whatsapp/preview (offline harness): one navai_audit line per question with the flag, none without;
//      answers byte-identical either way; cost counted (also nested inside chatInProcess's own usage)
//   3. audit-person.mjs on a synthetic Cloud Logging export (JSON Lines + JSON array): one person, last 30 days
//   node scripts/test-audit-log.mjs
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { auditOn, auditEntry, userId, tabsFor, AUDIT_TARGET } from '../lib/auditLog.js';
import { readEntries, personAudit, renderText, uidOf, main } from './audit-person.mjs';
import { startHarness } from './golden-harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ── 1. unit ──
ok(auditOn({}) === false && auditOn({ NAVAI_AUDIT: '1' }) === true, 'NAVAI_AUDIT: off by default, on only at 1');
ok(userId('Riya.S@MyFrido.com') === userId(' riya.s@myfrido.com ') && /^[0-9a-f]{16}$/.test(userId('a@b.c')) && userId('a@b.c') === uidOf('a@b.c'), 'uid: sha256 of the lower-case email (16 hex), same as audit-person.mjs');
const e = auditEntry({ email: 'riya.s@myfrido.com', role: 'analyst', channel: 'whatsapp', mode: 'gate', areas: ['pnl'], status: 200, denied: true, ms: 120, usd: 0, inrPerUsd: 88 });
ok(e.target === AUDIT_TARGET && e.user === 'r…@myfrido.com' && e.channel === 'whatsapp' && e.mode === 'gate' && e.outcome === 'refused' && e.tabs[0] === 'P&L → Channel-wise P&L' && e.inr === 0 && e.allowed === false, `gate refusal entry: ${JSON.stringify(e)}`);
ok(!JSON.stringify(e).includes('riya.s'), 'no raw email in the entry');
const a = auditEntry({ email: 'x@y.com', mode: 'agent', areas: [], status: 200, usd: 0.0123, inrPerUsd: 88, model: 'claude-sonnet-4-6', calls: 2 });
ok(a.outcome === 'answered' && a.inr === 1.08 && a.usd === 0.0123 && a.model_calls === 2 && a.channel === 'dashboard', `agent entry: ${JSON.stringify(a)}`);
ok(auditEntry({ email: 'x@y.com', status: 503, error: 'NavAI is temporarily unavailable — the team has been notified' }).error_kind === 'billing', 'billing error → error_kind billing');
ok(auditEntry({ email: 'x@y.com', status: 500, error: 'Chat failed' }).outcome === 'error', '500 → outcome error');
ok(tabsFor('allocation', []).join() === 'Inventory → Sales Allocation' && tabsFor('agent', ['sales', 'inventory']).join() === 'Sales,Inventory → Health & Overview' && tabsFor('agent', []).length === 0, 'tabsFor: areas first, else the lane page');

// ── 2. the real pipeline ──
for (const k of ['NAVAI_GUARD', 'NAVAI_GATE_PLUS', 'NAVAI_LABELS', 'NAVAI_AUDIT', 'NAVAI_ONBOARD']) delete process.env[k];
const EMAIL = `audit.${Date.now()}@myfrido.com`;
// the WhatsApp layer logs through the real logger here (as server.js wires it), so its own audit line lands in the log file
const { log } = await import('../lib/logger.js');
const h = await startHarness({ email: EMAIL, phone: '+919800000666', waLog: log });
const logFile = () => path.join(here, '..', 'logs', `${new Date().toISOString().slice(0, 10)}.ndjson`);
const auditLines = () => (existsSync(logFile()) ? readFileSync(logFile(), 'utf8').split('\n').filter(l => l.includes(AUDIT_TARGET) && l.includes(userId(EMAIL))).map(l => JSON.parse(l)) : []);
const QS = ['D2C sales last month', 'CM2 of D2C last month'];
const off = [];
for (const q of QS) off.push(await h.ask(q));
ok(auditLines().length === 0, 'flag off: no audit line');
process.env.NAVAI_AUDIT = '1';
const on = [];
for (const q of QS) on.push(await h.ask(q));
delete process.env.NAVAI_AUDIT;
for (let i = 0; i < QS.length; i++) ok(on[i].text === off[i].text && on[i].wText === off[i].wText, `flag on: "${QS[i]}" answer byte-identical`);
const lines = auditLines();
ok(lines.length === 4, `flag on: one line per question per channel (${lines.length})`);
const [agentDash, gateDash] = [lines.find(l => l.channel === 'dashboard' && l.mode === 'agent'), lines.find(l => l.channel === 'dashboard' && l.mode === 'gate')];
const [agentWa, gateWa] = [lines.find(l => l.channel === 'whatsapp' && l.mode === 'agent'), lines.find(l => l.channel === 'whatsapp' && /gate|wa_no_pnl/.test(l.mode))];
ok(agentDash && agentDash.outcome === 'answered' && agentDash.inr > 0 && agentDash.model_calls >= 1 && agentDash.tabs.includes('Sales'), `dashboard agent line: ${JSON.stringify(agentDash)}`);
ok(gateDash && gateDash.outcome === 'refused' && gateDash.inr === 0 && gateDash.tabs.includes('P&L → Channel-wise P&L'), `dashboard gate line: ${JSON.stringify(gateDash)}`);
ok(agentWa && agentWa.outcome === 'answered' && agentWa.inr > 0, `WhatsApp agent line: ${JSON.stringify(agentWa)}`);
ok(gateWa && gateWa.outcome === 'refused' && gateWa.tabs.includes('P&L → Channel-wise P&L'), `WhatsApp P&L refusal line (written by whatsapp.js, before /chat): ${JSON.stringify(gateWa)}`);
ok(lines.every(l => l.ts && Number.isFinite(l.ms) && l.user === 'a…@myfrido.com'), 'every line: time, ms, masked user');
ok(lines.every(l => !JSON.stringify(l).includes(EMAIL) && !QS.some(q => JSON.stringify(l).includes(q)) && !/Here is the answer/.test(JSON.stringify(l))), 'no raw email, no question text, no answer text');
// the nested usage still reaches chatInProcess's own count (WhatsApp preview shows it)
ok(on[0].w.usage?.calls >= 1 && on[0].w.usage.usd > 0 && on[0].r.usage?.calls >= 1, `chatInProcess usage still counted with the audit wrapper: ${JSON.stringify(on[0].r.usage)}`);
ok(off[0].r.usage?.calls === on[0].r.usage?.calls, `same model-call count with and without the audit wrapper (${off[0].r.usage?.calls} / ${on[0].r.usage?.calls})`);
h.close();

// ── 3. audit-person.mjs ──
const NOW = Date.parse('2026-12-31T12:00:00Z');
const day = d => new Date(NOW - d * 86400e3).toISOString();
const riya = 'riya.s@myfrido.com', other = 'amit.k@myfrido.com';
const line = (email, d, extra) => ({ ...auditEntry({ email, ...extra }), ts: day(d) });
const entries = [
  line(riya, 0.1, { mode: 'fast_lane', areas: ['sales'], usd: 0 }),
  line(riya, 2, { mode: 'agent', areas: ['sales'], usd: 0.05, channel: 'whatsapp' }),
  line(riya, 10, { mode: 'gate', areas: ['pnl'], denied: true }),
  line(riya, 29, { mode: 'agent', status: 500, error: 'Chat failed' }),
  line(riya, 31, { mode: 'agent', areas: ['sales'], usd: 1 }),            // outside 30 days
  line(other, 1, { mode: 'agent', areas: ['sales'], usd: 0.2 }),          // another person
  { ts: day(1), target: 'chat_usage', user: riya, inr: 99 },               // not an audit line
];
const dir = mkdtempSync(path.join(os.tmpdir(), 'navai-audit-'));
const jsonl = path.join(dir, 'export.jsonl'), arr = path.join(dir, 'export.json');
// Cloud Logging shapes: jsonPayload, a JSON textPayload, and a bare connector line
writeFileSync(jsonl, entries.map((x, i) => JSON.stringify(i % 3 === 0 ? { timestamp: x.ts, jsonPayload: x } : i % 3 === 1 ? { timestamp: x.ts, textPayload: JSON.stringify(x) } : x)).join('\n') + '\nnot json\n');
writeFileSync(arr, JSON.stringify(entries.map(x => ({ timestamp: x.ts, jsonPayload: x }))));
for (const f of [jsonl, arr]) {
  const res = personAudit(readEntries(readFileSync(f, 'utf8')), { uid: uidOf(riya), days: 30, now: NOW });
  ok(res.rows.length === 4 && res.sum.answered === 2 && res.sum.refused === 1 && res.sum.error === 1 && res.sum.whatsapp === 1 && res.sum.dashboard === 3, `${path.basename(f)}: Riya's last 30 days = 4 questions: ${JSON.stringify(res.sum)}`);
  ok(Math.abs(res.sum.inr - 4.4) < 0.001, `${path.basename(f)}: ₹ total 4.40 (${res.sum.inr})`);
  ok(res.rows.every(r => r.uid === uidOf(riya)), `${path.basename(f)}: only Riya's lines`);
}
const txt = renderText(personAudit(readEntries(readFileSync(jsonl, 'utf8')), { uid: uidOf(riya), now: NOW }));
ok(/4 question\(s\): 2 answered, 1 refused, 1 failed/.test(txt) && /P&L → Channel-wise P&L/.test(txt) && !txt.includes(riya), `text report:\n${txt}`);
const cli = main(['node', 'audit-person.mjs', jsonl, '--email', riya, '--now', '2026-12-31T12:00:00Z']);
ok(cli.code === 0 && cli.text === txt, 'CLI --email gives the same report');
ok(main(['node', 'audit-person.mjs', jsonl, '--uid', uidOf(riya), '--now', '2026-12-31T12:00:00Z', '--days', '7']).text.includes('2 question(s)'), 'CLI --uid --days 7 → 2 questions');
ok(main(['node', 'audit-person.mjs']).code === 2, 'CLI without arguments → usage, code 2');

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-audit-log: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-audit-log: ${n} checks passed`);
process.exit(0);
