// Weekly review of NavAI's missed questions (lib/missed.js logs one "navai_missed" line per failed / can't-find / hedged answer;
// questions are already scrubbed of emails, phones and ids, and the log has no user email and no answer text).
//   node scripts/missed-questions.mjs                 → Cloud Logging, last 7 days (read-only: gcloud logging read)
//   node scripts/missed-questions.mjs --days 14
//   node scripts/missed-questions.mjs --local         → this machine's logs/*.ndjson instead
//   node scripts/missed-questions.mjs --out C:/temp/x.md
// Writes C:\temp\NAVAI_MISSED_<date>.md: counts by reason / channel / path, then each distinct question (repeats counted once,
// most frequent first) so new coverage can be added as general rules.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const days = Number(arg('--days', 7)) || 7;
const local = process.argv.includes('--local');
const today = new Date().toISOString().slice(0, 10);
const out = arg('--out', `C:/temp/NAVAI_MISSED_${today}.md`);
const since = Date.now() - days * 86400e3;

function fromLocal() {
  const dir = join(here, '..', 'logs');
  if (!existsSync(dir)) return [];
  const rows = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.ndjson'))) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.includes('navai_missed')) continue;
      try { const r = JSON.parse(line); if (r.target === 'navai_missed' && Date.parse(r.ts) >= since) rows.push(r); } catch {}
    }
  }
  return rows;
}
function fromCloud() {
  const filter = 'resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND jsonPayload.target="navai_missed"';
  const raw = execFileSync('gcloud', ['logging', 'read', filter, '--project=frido-429506', `--freshness=${days}d`, '--limit=5000', '--format=json'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' });
  return JSON.parse(raw || '[]').map(e => ({ ts: e.timestamp, revision: e.resource?.labels?.revision_name, ...e.jsonPayload }));
}

const rows = local ? fromLocal() : fromCloud();
const count = (key) => Object.entries(rows.reduce((m, r) => ((m[r[key] || '—'] = (m[r[key] || '—'] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
const norm = q => String(q || '').toLowerCase().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim();
const byReason = {};
for (const r of rows) {
  const g = (byReason[r.reason] ||= new Map());
  const k = norm(r.q);
  const e = g.get(k) || { q: r.q, n: 0, channels: new Set(), paths: new Set(), last: r.ts };
  e.n++; e.channels.add(r.channel || 'dashboard'); if (r.path) e.paths.add(r.path); if (r.ts > e.last) e.last = r.ts;
  g.set(k, e);
}
const ORDER = ['error', 'timeout', 'not_found', 'cant_answer', 'low_confidence'];
const LABEL = { error: 'Errors (the answer failed)', timeout: 'Timed out', not_found: 'Record not found (lookups)', cant_answer: "Said it can't find / doesn't have the data", low_confidence: 'Hedged / low confidence' };
const md = [`# NavAI missed questions — last ${days} days (to ${today})`, '',
  `Source: ${local ? 'local logs/*.ndjson' : 'Cloud Logging, service frido-data-connector'} · ${rows.length} missed answers · ${Object.values(byReason).reduce((s, g) => s + g.size, 0)} distinct questions.`,
  'Questions are scrubbed: [email], [phone], [id] replace contact details and order / AWB / ticket numbers.', '',
  '| By reason | n |', '| --- | ---: |', ...count('reason').map(([k, v]) => `| ${LABEL[k] || k} | ${v} |`), '',
  '| By channel | n |', '| --- | ---: |', ...count('channel').map(([k, v]) => `| ${k} | ${v} |`), '',
  '| By path | n |', '| --- | ---: |', ...count('path').map(([k, v]) => `| ${k} | ${v} |`), ''];
for (const reason of [...ORDER, ...Object.keys(byReason).filter(k => !ORDER.includes(k))]) {
  const g = byReason[reason]; if (!g) continue;
  md.push(`## ${LABEL[reason] || reason} (${g.size})`, '', '| Question | Times | Channel | Path | Last |', '| --- | ---: | --- | --- | --- |');
  for (const e of [...g.values()].sort((a, b) => b.n - a.n || String(b.last).localeCompare(String(a.last))))
    md.push(`| ${String(e.q).replace(/\|/g, '/')} | ${e.n} | ${[...e.channels].join(', ')} | ${[...e.paths].join(', ') || '—'} | ${String(e.last).slice(0, 10)} |`);
  md.push('');
}
md.push('Next step per row: add a general rule (parser / registry / playbook) and a test, never a one-question patch.');
writeFileSync(out, md.join('\n'));
console.log(`missed-questions: ${rows.length} lines → ${out}`);
