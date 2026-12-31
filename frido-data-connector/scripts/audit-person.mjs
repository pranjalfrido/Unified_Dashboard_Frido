// One person's NavAI questions over the last N days (default 30), from the audit lines (target "navai_audit", NAVAI_AUDIT=1;
// lib/auditLog.js) in a log export. Offline: reads only the file you pass; never calls Cloud Logging, BigQuery or Supabase.
// The audit lines hold no question / answer text and no raw email: the person is found by uid = sha256(lower-case email)
// (first 16 hex), so pass --email (hashed here, never printed) or --uid.
//
//   node scripts/audit-person.mjs <export.jsonl|.json> --email someone@myfrido.com [--days 30] [--now 2026-12-31T12:00:00Z] [--json]
//   node scripts/audit-person.mjs <export> --uid 1e433637e7ec9c30
//
// The export: `gcloud logging read` output as JSON (an array) or JSON Lines, one Cloud Logging entry per line (jsonPayload, or a
// JSON textPayload), or the connector's own logs/*.ndjson lines. Proposed export command (not run by this script):
//   gcloud.cmd logging read "resource.type=cloud_run_revision AND resource.labels.service_name=frido-data-connector AND jsonPayload.target=navai_audit AND timestamp>=\"2026-12-01T00:00:00Z\"" --project frido-429506 --format json > audit.json
import { readFileSync } from 'fs';
import { createHash } from 'crypto';

export const uidOf = email => createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 16);

// every entry of the export → the connector's log object (with ts), or null
export function readEntries(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  let raw;
  if (s.startsWith('[')) { try { raw = JSON.parse(s); } catch { raw = null; } }
  if (!raw) raw = s.split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return raw.map(e => {
    let p = e?.jsonPayload || null;
    if (!p && typeof e?.textPayload === 'string') { try { p = JSON.parse(e.textPayload); } catch { p = null; } }
    if (!p && e?.target) p = e;
    if (!p) return null;
    return { ...p, ts: p.ts || e.timestamp || e.receiveTimestamp || null };
  }).filter(Boolean);
}

export function personAudit(entries, { uid, days = 30, now = Date.now() } = {}) {
  const from = now - days * 86400e3;
  const rows = entries.filter(e => e.target === 'navai_audit' && e.uid === uid && e.ts && Date.parse(e.ts) >= from && Date.parse(e.ts) <= now)
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const sum = { questions: rows.length, answered: 0, refused: 0, error: 0, dashboard: 0, whatsapp: 0, inr: 0, tabs: {}, modes: {} };
  for (const r of rows) {
    sum[r.outcome] = (sum[r.outcome] || 0) + 1;
    sum[r.channel === 'whatsapp' ? 'whatsapp' : 'dashboard']++;
    sum.inr += Number(r.inr) || 0;
    for (const t of r.tabs || []) sum.tabs[t] = (sum.tabs[t] || 0) + 1;
    sum.modes[r.mode || 'unknown'] = (sum.modes[r.mode || 'unknown'] || 0) + 1;
  }
  sum.inr = Math.round(sum.inr * 100) / 100;
  return { rows, sum, user: rows[0]?.user || null };
}

const ist = ts => new Date(Date.parse(ts) + 5.5 * 3600e3).toISOString().replace('T', ' ').slice(0, 16);
export function renderText({ rows, sum, user }, { days = 30 } = {}) {
  const out = [`NavAI audit — ${user || 'this person'} — last ${days} days: ${sum.questions} question(s): ${sum.answered} answered, ${sum.refused} refused, ${sum.error} failed · dashboard ${sum.dashboard}, WhatsApp ${sum.whatsapp} · AI cost ₹${sum.inr.toFixed(2)}`, ''];
  if (!rows.length) return out.concat('No questions in this export for this person and period.').join('\n');
  out.push('Time (IST)        | Channel   | Mode            | Outcome  | ₹      | Tabs');
  out.push('------------------|-----------|-----------------|----------|--------|-----');
  for (const r of rows) out.push(`${ist(r.ts)}  | ${(r.channel || '').padEnd(9)} | ${String(r.mode || '').padEnd(15)} | ${String(r.outcome || '').padEnd(8)} | ${(Number(r.inr) || 0).toFixed(2).padStart(6)} | ${(r.tabs || []).join(', ') || '—'}`);
  out.push('', `Tabs used: ${Object.entries(sum.tabs).sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t} ${c}`).join(' · ') || '—'}`);
  out.push(`Modes: ${Object.entries(sum.modes).sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t} ${c}`).join(' · ')}`);
  return out.join('\n');
}

export function main(argv) {
  const args = argv.slice(2);
  const file = args.find(a => !a.startsWith('--') && !/^--/.test(args[args.indexOf(a) - 1] || ''));
  const opt = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
  const email = opt('email'), uidArg = opt('uid');
  if (!file || (!email && !uidArg)) return { code: 2, text: 'usage: node scripts/audit-person.mjs <export.jsonl|.json> (--email <email> | --uid <uid>) [--days 30] [--now <ISO time>] [--json]' };
  const days = Number(opt('days')) || 30;
  const now = opt('now') ? Date.parse(opt('now')) : Date.now();
  const res = personAudit(readEntries(readFileSync(file, 'utf8')), { uid: uidArg || uidOf(email), days, now });
  return { code: 0, text: args.includes('--json') ? JSON.stringify(res, null, 2) : renderText(res, { days }) };
}

if (String(process.argv[1] || '').replace(/\\/g, '/').split('/').pop() === 'audit-person.mjs') {
  const r = main(process.argv);
  console.log(r.text);
  process.exit(r.code);
}
