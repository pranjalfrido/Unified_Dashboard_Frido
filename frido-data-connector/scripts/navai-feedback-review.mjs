// Weekly NavAI review (analyst framework D5, 25 Dec 2026): wrong (👎), unanswered (navai_missed) and slow (WhatsApp answers
// over 20 s) questions of the last N days, grouped by theme (lib/feedback.js THEMES), repeats counted once, most frequent
// first. 👍 are counted per theme as the other side. Questions / answers in these logs are already scrubbed of PII.
//   node scripts/navai-feedback-review.mjs                 → Cloud Logging, last 7 days (read-only: gcloud logging read)
//   node scripts/navai-feedback-review.mjs --days 14 --local --out C:/temp/x.md
// Writes C:\temp\NAVAI_REVIEW_<date>.md by default.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { themeOf } from '../lib/feedback.js';

const here = dirname(fileURLToPath(import.meta.url));
export const SLOW_MS = 20000;
const TARGETS = ['navai_feedback', 'navai_missed', 'whatsapp'];

// rows (log lines) → markdown
export function buildReview(rows, { days = 7, today = new Date().toISOString().slice(0, 10), slowMs = SLOW_MS, source = 'logs' } = {}) {
  const norm = q => String(q || '').toLowerCase().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim();
  const items = [];
  for (const r of rows) {
    if (r.target === 'navai_feedback' && r.rating === 'down') items.push({ kind: 'wrong', q: r.q, channel: r.channel, path: r.path, ts: r.ts, answer: r.answer, note: r.note });
    else if (r.target === 'navai_missed') items.push({ kind: 'unanswered', q: r.q, channel: r.channel, path: r.path, ts: r.ts, reason: r.reason });
    else if (r.target === 'whatsapp' && r.status === 'answered' && Number(r.ms) > slowMs && r.question) items.push({ kind: 'slow', q: r.question, channel: 'whatsapp', path: r.lane, ts: r.ts, ms: Number(r.ms) });
  }
  const ups = rows.filter(r => r.target === 'navai_feedback' && r.rating === 'up');
  const themes = new Map();
  for (const it of items) {
    const th = themeOf(it.q);
    if (!themes.has(th)) themes.set(th, { wrong: new Map(), unanswered: new Map(), slow: new Map(), up: 0 });
    const g = themes.get(th)[it.kind], k = norm(it.q);
    const e = g.get(k) || { q: it.q, n: 0, channels: new Set(), paths: new Set(), last: it.ts, maxMs: 0, reasons: new Set(), notes: [] };
    e.n++; e.channels.add(it.channel || 'dashboard'); if (it.path) e.paths.add(it.path); if (String(it.ts) > String(e.last)) e.last = it.ts;
    if (it.ms > e.maxMs) e.maxMs = it.ms; if (it.reason) e.reasons.add(it.reason); if (it.note && e.notes.length < 2) e.notes.push(it.note);
    g.set(k, e);
  }
  for (const u of ups) { const th = themeOf(u.q); if (!themes.has(th)) themes.set(th, { wrong: new Map(), unanswered: new Map(), slow: new Map(), up: 0 }); themes.get(th).up++; }
  const total = k => [...themes.values()].reduce((s, t) => s + [...t[k].values()].reduce((a, e) => a + e.n, 0), 0);
  const md = [`# NavAI weekly review — last ${days} days (to ${today})`, '',
    `Source: ${source} · 👎 ${total('wrong')} · unanswered ${total('unanswered')} · slow (> ${slowMs / 1000} s, WhatsApp) ${total('slow')} · 👍 ${ups.length}.`,
    'Questions and answers are scrubbed: [email], [phone], [id] replace contact details and order / AWB / ticket numbers.', '',
    '| Theme | 👎 wrong | Unanswered | Slow | 👍 |', '| --- | ---: | ---: | ---: | ---: |'];
  const rank = [...themes.entries()].sort((a, b) => (b[1].wrong.size + b[1].unanswered.size + b[1].slow.size) - (a[1].wrong.size + a[1].unanswered.size + a[1].slow.size));
  for (const [th, t] of rank) md.push(`| ${th} | ${t.wrong.size} | ${t.unanswered.size} | ${t.slow.size} | ${t.up} |`);
  md.push('');
  const LABEL = { wrong: '👎 Marked wrong', unanswered: 'Unanswered / failed', slow: 'Slow' };
  for (const [th, t] of rank) {
    if (!t.wrong.size && !t.unanswered.size && !t.slow.size) continue;
    md.push(`## ${th}`, '');
    for (const kind of ['wrong', 'unanswered', 'slow']) {
      const g = t[kind]; if (!g.size) continue;
      md.push(`**${LABEL[kind]} (${g.size})**`, '', '| Question | Times | Channel | Path | Detail | Last |', '| --- | ---: | --- | --- | --- | --- |');
      for (const e of [...g.values()].sort((a, b) => b.n - a.n || String(b.last).localeCompare(String(a.last)))) {
        const detail = kind === 'slow' ? `${(e.maxMs / 1000).toFixed(1)} s` : kind === 'unanswered' ? [...e.reasons].join(', ') : e.notes.join(' / ') || '—';
        md.push(`| ${String(e.q).replace(/\|/g, '/')} | ${e.n} | ${[...e.channels].join(', ')} | ${[...e.paths].join(', ') || '—'} | ${String(detail).replace(/\|/g, '/')} | ${String(e.last).slice(0, 10)} |`);
      }
      md.push('');
    }
  }
  md.push('Next step per row: add it to docs/navai_question_bank.csv, then a general rule (parser / registry / lane / playbook) and a test — never a one-question patch.');
  return md.join('\n');
}

function fromLocal(since) {
  const dir = join(here, '..', 'logs');
  if (!existsSync(dir)) return [];
  const rows = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.ndjson'))) for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
    if (!TARGETS.some(t => line.includes(`"${t}"`))) continue;
    try { const r = JSON.parse(line); if (TARGETS.includes(r.target) && Date.parse(r.ts) >= since) rows.push(r); } catch { /* skip */ }
  }
  return rows;
}
function fromCloud(days) {
  const filter = `resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND (${TARGETS.map(t => `jsonPayload.target="${t}"`).join(' OR ')})`;
  const raw = execFileSync('gcloud', ['logging', 'read', filter, '--project=frido-429506', `--freshness=${days}d`, '--limit=20000', '--format=json'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, shell: process.platform === 'win32' });
  return JSON.parse(raw || '[]').map(e => ({ ts: e.timestamp, ...e.jsonPayload }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const days = Number(arg('--days', 7)) || 7, local = process.argv.includes('--local');
  const today = new Date().toISOString().slice(0, 10);
  const out = arg('--out', `C:/temp/NAVAI_REVIEW_${today}.md`);
  const rows = local ? fromLocal(Date.now() - days * 864e5) : fromCloud(days);
  writeFileSync(out, buildReview(rows, { days, today, source: local ? 'local logs/*.ndjson' : 'Cloud Logging, service frido-data-connector' }));
  console.log(`navai-feedback-review: ${rows.length} lines → ${out}`);
}
