// NavAI weekly review report (track C, item 21, 31 Dec 2026). ADMIN-ONLY: reads an export of the connector's Cloud Logging
// lines and writes a markdown review for the owner. Read-only; never sends anything, never edits a glossary or a lane.
//
//   node scripts/navai-weekly-review.mjs <export.jsonl> [--out C:/temp/NAVAI_WEEKLY_REVIEW_<date>.md] [--days 7]
//        [--slow-ms 20000] [--min-agent 5] [--top 15] [--inr-per-usd 88]
//
// The export: one Cloud Logging entry per line (gcloud logging read ... --format=json gives a JSON array: that works too),
// e.g. gcloud logging read 'resource.labels.service_name="frido-data-connector" AND jsonPayload.target:*' --freshness=7d
//      --format=json > C:/temp/navai-logs.json. Plain connector lines ({ts, target, ...}, logs/*.ndjson) are read as well.
// --days keeps the last N days ending at the newest line in the file (so a saved export gives the same report later).
//
// What it reads (log targets) and what it reports:
//   navai_missed                 unanswered / can't-find / hedged answers (question already scrubbed)          → "Missed"
//   navai_feedback (rating down) 👎 answers                                                                    → "Marked wrong"
//   whatsapp (answered)          question, lane, ms → slow answers; lane "agent" → the agent-path counts
//   chat_timing (total_ms, path) slow answers; paired with a WhatsApp question of the same user when there is one
//   chat_usage (inr / usd)       costly answers, same pairing; dashboard answers have no question text in the logs
//   navai_audit (if present)     one line per question (q / question, mode, inr, ms): used like the WhatsApp line
//   understanding lines          any target containing "understand": low confidence (< 0.7, or level "low") and
//                                corrected readings ({from,to} corrections, or corrected + reading)            → proposed aliases / phrasings
//   chat_fast_lane_declined      decline reasons; the router's canonical rewrites                              → proposed phrasings
//   chat_product_windows etc.    lane usage counts (code lanes that answered)
// Proposals are a LIST for a person to review — nothing is added automatically.
// Privacy: emails are masked (first letter + domain), questions are scrubbed again (emails, phones, order / AWB ids),
// answer text is never copied into the report.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { themeOf } from '../lib/feedback.js';
import { scrub, maskEmail } from '../lib/lookup/mask.js';

export const SLOW_MS = 20000, MIN_AGENT = 5, LOW_CONF = 0.7, INR_PER_USD = 88;
const PAIR_WINDOW_MS = 5 * 60 * 1000;

// ── parsing ──
// a Cloud Logging entry ({timestamp, jsonPayload}) or a connector line ({ts, target}) → { ts, ...payload } | null
export function normalizeEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const p = e.jsonPayload && typeof e.jsonPayload === 'object' ? e.jsonPayload : e.target ? e : null;
  if (!p || !p.target) return null;
  const ts = p.ts || e.timestamp || e.receiveTimestamp || null;
  return { ...p, ts };
}
export function parseLogExport(text) {
  const t = String(text || '').trim();
  if (!t) return [];
  let raw = [];
  if (t.startsWith('[')) { try { raw = JSON.parse(t); } catch { raw = []; } }
  else for (const line of t.split(/\r?\n/)) { const l = line.trim(); if (!l) continue; try { raw.push(JSON.parse(l)); } catch { /* skip a broken line */ } }
  return raw.map(normalizeEntry).filter(Boolean).sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}
export function lastDays(rows, days) {
  if (!days || !rows.length) return rows;
  const end = Math.max(...rows.map(r => Date.parse(r.ts) || 0));
  return rows.filter(r => (Date.parse(r.ts) || 0) > end - days * 864e5);
}

// ── helpers ──
export const maskUser = u => (String(u || '').includes('@') ? maskEmail(u) : String(u || '—'));
// every question goes through scrub again (a WhatsApp line keeps the raw text) and loses stray emails
export const cleanQ = q => scrub(String(q || '').replace(/\s+/g, ' ').trim());
const norm = q => String(q || '').toLowerCase().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').trim();
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const CHANNELS = 'd2c|myfrido|mobility|amazon|amz|flipkart|fk|myntra|blinkit|zepto|instamart|ebo|cred|firstcry|nykaa|offline|international|website|shopify';
// the question's shape: periods, channels and numbers collapsed, so "D2C sales last week" and "amazon sales yesterday" are one lane idea
export function shapeKey(q) {
  return norm(cleanQ(q))
    .replace(new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s*)?(?:${MONTHS})\\b(?:\\s*'?\\d{2,4})?`, 'g'), '<period>')
    .replace(/\b(?:last|this|pichle|pichhle|is|previous|next)\s+(?:\d+\s+)?(?:days?|weeks?|months?|quarters?|years?|hafte|mahine|saal)\b|\b(?:yesterday|today|kal|aaj|mtd|ytd|qtd|fy\s*\d*|wtd)\b/g, '<period>')
    .replace(new RegExp(`\\b(?:${CHANNELS})\\b`, 'g'), '<channel>')
    .replace(/\[(?:id|phone|email)\]/g, '<id>')
    .replace(/\b\d+(?:[.,]\d+)?\b/g, '#')
    .replace(/[^a-z0-9<>#&% ]+/g, ' ')
    .replace(/\b(?:the|a|an|of|for|on|in|was|is|what|whats|kya|tha|hai|please|pls|me|ka|ki|ke)\b/g, ' ')
    .replace(/(?:<period>\s*)+/g, '<period> ').replace(/\s+/g, ' ').trim();
}
const inrOf = (r, rate) => Number.isFinite(Number(r.inr)) ? Number(r.inr) : Number.isFinite(Number(r.usd)) ? Number(r.usd) * rate : null;
const msOf = r => Number.isFinite(Number(r.ms)) ? Number(r.ms) : Number.isFinite(Number(r.total_ms)) ? Number(r.total_ms) : null;
const cell = s => String(s ?? '—').replace(/\|/g, '/').replace(/\n/g, ' ');
const fmtInr = v => (v == null ? '—' : `₹${v >= 100 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)}`);
const fmtS = ms => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`);
const isUnderstanding = r => /understand/i.test(String(r.target || ''));
const confOf = r => { const c = Number(r.confidence ?? r.conf ?? r.understanding?.confidence); return Number.isFinite(c) ? c : null; };

// the questions we know the text of: WhatsApp lines and audit lines (one per asked question)
export function questionEvents(rows) {
  const out = [];
  for (const r of rows) {
    if (r.target === 'whatsapp' && r.question && /^(?:answered|failed|send_failed|no_pnl)$/.test(String(r.status || ''))) out.push({ ts: r.ts, user: r.user, q: r.question, channel: 'whatsapp', path: r.lane || null, ms: msOf(r), status: r.status, src: r });
    else if (r.target === 'navai_audit' && (r.q || r.question)) out.push({ ts: r.ts, user: r.user, q: r.q || r.question, channel: r.channel || 'dashboard', path: r.mode || r.path || r.lane || null, ms: msOf(r), inr: inrOf(r, INR_PER_USD), status: r.refused ? 'refused' : (r.status || 'answered'), src: r });
  }
  return out;
}
// chat_usage / chat_timing → the question event of the same user that ends at or shortly after it (WhatsApp logs after the answer)
export function pairWithQuestions(lines, events) {
  const used = new Set();
  return lines.map(l => {
    const t = Date.parse(l.ts) || 0;
    const ev = events.find(e => !used.has(e) && e.user && e.user === l.user && (Date.parse(e.ts) || 0) >= t - 1000 && (Date.parse(e.ts) || 0) - t <= PAIR_WINDOW_MS);
    if (ev) used.add(ev);
    return { line: l, ev: ev || null };
  });
}

// ── the report ──
export function buildWeeklyReview(allRows, { days = 7, slowMs = SLOW_MS, minAgent = MIN_AGENT, top = 15, inrPerUsd = INR_PER_USD, today = new Date().toISOString().slice(0, 10), source = 'log export', glossary = null } = {}) {
  const rows = lastDays(allRows, days);
  const events = questionEvents(rows);
  const first = rows[0]?.ts ? String(rows[0].ts).slice(0, 10) : '—', last = rows.length ? String(rows[rows.length - 1].ts).slice(0, 10) : '—';
  const md = [`# NavAI weekly review — ${first} to ${last}`, '',
    '**Admin only.** Emails are masked, questions are scrubbed ([email] / [phone] / [id]); no answer text is copied here. Proposals below are a list to review: nothing is added to the glossary, the understanding set or the lanes automatically.', '',
    `Source: ${source} · ${rows.length} log lines in the last ${days} days of the file · report written ${today}.`, ''];

  // 1. missed / 👎 / slow / costly, grouped by theme
  const items = [];
  for (const r of rows) {
    if (r.target === 'navai_missed') items.push({ kind: 'missed', q: r.q, channel: r.channel || 'dashboard', path: r.path, ts: r.ts, detail: r.reason });
    else if (r.target === 'navai_feedback' && r.rating === 'down') items.push({ kind: 'wrong', q: r.q, channel: r.channel || 'dashboard', path: r.path, ts: r.ts, detail: r.note ? cleanQ(r.note) : null });
  }
  for (const e of events) if (e.ms != null && e.ms > slowMs) items.push({ kind: 'slow', q: e.q, channel: e.channel, path: e.path, ts: e.ts, ms: e.ms });
  const timing = rows.filter(r => r.target === 'chat_timing');
  const pairedT = pairWithQuestions(timing.filter(r => msOf(r) > slowMs), events);
  let slowNoText = 0;
  for (const { line, ev } of pairedT) {
    if (ev && ev.ms > slowMs) continue;   // already listed from its own line
    if (ev) items.push({ kind: 'slow', q: ev.q, channel: ev.channel, path: line.path || ev.path, ts: line.ts, ms: msOf(line) }); else slowNoText++;
  }
  const usage = rows.filter(r => r.target === 'chat_usage' && inrOf(r, inrPerUsd) != null);
  const pairedU = pairWithQuestions(usage, events);
  const costly = [];
  let costNoText = 0, costNoTextInr = 0;
  for (const { line, ev } of pairedU) {
    const inr = inrOf(line, inrPerUsd);
    if (ev) costly.push({ q: ev.q, channel: ev.channel, path: line.why || ev.path || 'agent', inr, ts: line.ts, model: line.model });
    else { costNoText++; costNoTextInr += inr; }
  }
  for (const e of events) if (e.src.target === 'navai_audit' && e.inr != null && e.inr > 0 && !costly.some(c => c.ts === e.ts && c.q === e.q)) costly.push({ q: e.q, channel: e.channel, path: e.path, inr: e.inr, ts: e.ts });
  const totalInr = usage.reduce((s, r) => s + inrOf(r, inrPerUsd), 0);
  const costThreshold = costly.length ? [...costly].sort((a, b) => b.inr - a.inr)[Math.min(top, costly.length) - 1].inr : Infinity;
  for (const c of costly) if (c.inr >= costThreshold && c.inr > 0) items.push({ kind: 'costly', q: c.q, channel: c.channel, path: c.path, ts: c.ts, inr: c.inr });

  const KINDS = ['missed', 'wrong', 'slow', 'costly'];
  const LABEL = { missed: 'Missed (unanswered / can\'t find / hedged)', wrong: '👎 Marked wrong', slow: `Slow (> ${slowMs / 1000} s)`, costly: `Costly (top ${top} by ₹)` };
  const themes = new Map();
  for (const it of items) {
    const th = themeOf(it.q);
    if (!themes.has(th)) themes.set(th, Object.fromEntries(KINDS.map(k => [k, new Map()])));
    const g = themes.get(th)[it.kind], k = norm(cleanQ(it.q));
    const e = g.get(k) || { q: cleanQ(it.q), n: 0, channels: new Set(), paths: new Set(), details: new Set(), last: it.ts, maxMs: 0, inr: 0 };
    e.n++; e.channels.add(it.channel || 'dashboard'); if (it.path) e.paths.add(it.path); if (it.detail) e.details.add(it.detail);
    if (String(it.ts) > String(e.last)) e.last = it.ts; if (it.ms > e.maxMs) e.maxMs = it.ms; if (it.inr) e.inr += it.inr;
    g.set(k, e);
  }
  const count = k => items.filter(i => i.kind === k).length;
  md.push('## Summary', '',
    `| Missed | 👎 | Slow | Costly listed | Model spend (chat_usage) | Agent answers without question text |`, '| ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${count('missed')} | ${count('wrong')} | ${count('slow')}${slowNoText ? ` (+${slowNoText} without text)` : ''} | ${count('costly')} | ${fmtInr(totalInr)} over ${usage.length} answers | ${costNoText} (${fmtInr(costNoTextInr)}) |`, '');
  const rank = [...themes.entries()].sort((a, b) => KINDS.reduce((s, k) => s + b[1][k].size, 0) - KINDS.reduce((s, k) => s + a[1][k].size, 0));
  md.push('## Top missed / 👎 / slow / costly questions, by theme', '');
  if (!rank.length) md.push('Nothing to review in this window.', '');
  md.push('| Theme | Missed | 👎 | Slow | Costly |', '| --- | ---: | ---: | ---: | ---: |', ...rank.map(([th, t]) => `| ${th} | ${t.missed.size} | ${t.wrong.size} | ${t.slow.size} | ${t.costly.size} |`), '');
  for (const [th, t] of rank) {
    md.push(`### ${th}`, '');
    for (const kind of KINDS) {
      const g = t[kind]; if (!g.size) continue;
      md.push(`**${LABEL[kind]} (${g.size})**`, '', '| Question | Times | Channel | Path | Detail | Last |', '| --- | ---: | --- | --- | --- | --- |');
      for (const e of [...g.values()].sort((a, b) => b.n - a.n || b.inr - a.inr || b.maxMs - a.maxMs).slice(0, top)) {
        const detail = kind === 'slow' ? `max ${fmtS(e.maxMs)}` : kind === 'costly' ? fmtInr(e.inr) : [...e.details].join(', ') || '—';
        md.push(`| ${cell(e.q)} | ${e.n} | ${[...e.channels].join(', ')} | ${[...e.paths].join(', ') || '—'} | ${cell(detail)} | ${String(e.last).slice(0, 10)} |`);
      }
      md.push('');
    }
  }

  // 2. understanding: low confidence + corrected readings → proposed aliases / phrasings
  const und = rows.filter(isUnderstanding);
  const low = und.filter(r => { const c = confOf(r); return (c != null && c < LOW_CONF) || /^low$/i.test(String(r.level || r.confidence_level || '')); });
  const corrections = new Map();
  for (const r of und) {
    const list = Array.isArray(r.corrections) ? r.corrections : r.corrected && (r.from || r.original) && (r.to || r.reading) ? [{ from: r.from || r.original, to: r.to || r.reading }] : [];
    for (const c of list) {
      if (!c?.from || !c?.to) continue;
      const k = `${norm(c.from)} → ${norm(c.to)}`;
      const e = corrections.get(k) || { from: norm(cleanQ(c.from)), to: norm(cleanQ(c.to)), n: 0, examples: new Set() };
      e.n++; if ((r.q || r.question) && e.examples.size < 2) e.examples.add(cleanQ(r.q || r.question)); corrections.set(k, e);
    }
  }
  const known = new Set((glossary?.terms || []).flatMap(t => (t.alias || []).map(a => norm(a))));
  const declined = rows.filter(r => r.target === 'chat_fast_lane_declined');
  const rewrites = new Map();
  for (const r of declined) if (r.routed?.ok && r.routed.canonical) { const k = norm(cleanQ(r.routed.canonical)); rewrites.set(k, (rewrites.get(k) || 0) + 1); }
  md.push('## Understanding: low-confidence and corrected readings', '');
  md.push(`${und.length} understanding lines · ${low.length} low confidence (< ${LOW_CONF}) · ${[...corrections.values()].reduce((s, e) => s + e.n, 0)} corrections · ${rewrites.size} router rewrites.`, '');
  if (corrections.size) {
    md.push('**Proposed new aliases** (typed word → what it was read as; review before adding to knowledge/glossary.json)', '', '| Typed | Read as | Times | Already in glossary | Example |', '| --- | --- | ---: | --- | --- |');
    for (const e of [...corrections.values()].sort((a, b) => b.n - a.n).slice(0, top * 2)) md.push(`| ${cell(e.from)} | ${cell(e.to)} | ${e.n} | ${known.has(e.from) ? 'yes' : 'no — proposed'} | ${cell([...e.examples][0] || '—')} |`);
    md.push('');
  }
  if (low.length) {
    const g = new Map();
    for (const r of low) { const q = cleanQ(r.q || r.question || '—'); const k = norm(q); const e = g.get(k) || { q, n: 0, reading: r.reading || r.canonical || r.read_as || null, conf: [] }; e.n++; const c = confOf(r); if (c != null) e.conf.push(c); g.set(k, e); }
    md.push('**Proposed phrasings for the understanding set** (low-confidence questions; add to docs/navai_understanding_sample.csv with the right reading once checked)', '', '| Question | Times | Reading given | Lowest confidence |', '| --- | ---: | --- | ---: |');
    for (const e of [...g.values()].sort((a, b) => b.n - a.n).slice(0, top * 2)) md.push(`| ${cell(e.q)} | ${e.n} | ${cell(e.reading ? cleanQ(e.reading) : '—')} | ${e.conf.length ? Math.min(...e.conf).toFixed(2) : '—'} |`);
    md.push('');
  }
  if (rewrites.size) {
    md.push('**Router rewrites** (the code lanes missed the wording and the small model rewrote it to this; candidates for a parser phrasing)', '', '| Read as | Times |', '| --- | ---: |', ...[...rewrites.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, n]) => `| ${cell(k)} | ${n} |`), '');
  }
  if (declined.length) {
    const why = new Map();
    for (const r of declined) { const k = String(r.reason || '—').replace(/\d+(?:\.\d+)?/g, '#').slice(0, 80); why.set(k, (why.get(k) || 0) + 1); }
    md.push('**Fast lane declined — reasons**', '', '| Reason | Times |', '| --- | ---: |', ...[...why.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, n]) => `| ${cell(k)} | ${n} |`), '');
  }
  if (!und.length && !declined.length) md.push('No understanding lines in this window (the understanding log may not be live yet).', '');

  // 3. agent / analyst path ≥ minAgent times → proposed verified lanes
  const agentEv = events.filter(e => /^(?:agent|analyst)/i.test(String(e.path || '')) && e.status !== 'refused');
  const shapes = new Map();
  for (const e of agentEv) {
    const k = shapeKey(e.q); if (!k) continue;
    const s = shapes.get(k) || { shape: k, n: 0, examples: new Set(), channels: new Set(), users: new Set(), theme: themeOf(e.q), inr: 0 };
    s.n++; if (s.examples.size < 3) s.examples.add(cleanQ(e.q)); s.channels.add(e.channel); if (e.user) s.users.add(e.user); if (e.inr) s.inr += e.inr;
    shapes.set(k, s);
  }
  const lanes = [...shapes.values()].filter(s => s.n >= minAgent).sort((a, b) => b.n - a.n);
  md.push(`## Proposed new verified lanes (agent / analyst path ${minAgent}+ times)`, '');
  md.push(`${agentEv.length} questions with known text went to the agent / analyst path; ${shapes.size} distinct shapes.`, '');
  if (lanes.length) {
    md.push('| Shape (periods / channels / numbers collapsed) | Times | People | Theme | Channels | Examples |', '| --- | ---: | ---: | --- | --- | --- |');
    for (const s of lanes) md.push(`| ${cell(s.shape)} | ${s.n} | ${s.users.size} | ${s.theme} | ${[...s.channels].join(', ')} | ${cell([...s.examples].join(' · '))} |`);
    md.push('', 'Next step per row: check the metric registry has a source for it, then build the lane as a general rule (parser + registry + lane + tests), never a one-question patch.', '');
  } else md.push(`No shape reached ${minAgent} in this window.`, '');

  // 4. lane usage (code lanes that answered)
  const laneTargets = ['chat_fast_lane', 'chat_pnl_lane', 'chat_product_sales', 'chat_product_windows', 'chat_lookup', 'chat_allocation', 'chat_unit_cost', 'chat_purchase_cost'];
  const usageCounts = laneTargets.map(t => [t, rows.filter(r => r.target === t).length, rows.filter(r => r.target === t && r.allowed === false).length]).filter(([, n]) => n);
  if (usageCounts.length) md.push('## Code-lane usage', '', '| Lane (log target) | Answers | Refused for access |', '| --- | ---: | ---: |', ...usageCounts.map(([t, n, d]) => `| ${t} | ${n} | ${d} |`), '');
  const refused = rows.filter(r => r.target === 'chat_refused_no_permission');
  if (refused.length) {
    const by = new Map(); for (const r of refused) { const k = maskUser(r.user); by.set(k, (by.get(k) || 0) + 1); }
    md.push('## Refused for access (by person, masked)', '', '| Person | Refusals |', '| --- | ---: |', ...[...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([u, n]) => `| ${u} | ${n} |`), '');
  }
  return md.join('\n');
}

// ── CLI ──
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const file = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  if (!file || !existsSync(file)) { console.error('usage: node scripts/navai-weekly-review.mjs <export.jsonl|.json> [--out file.md] [--days 7] [--slow-ms 20000] [--min-agent 5] [--top 15]'); process.exit(1); }
  const today = new Date().toISOString().slice(0, 10);
  const out = arg('--out', `C:/temp/NAVAI_WEEKLY_REVIEW_${today}.md`);
  let glossary = null;
  try { glossary = JSON.parse(readFileSync(new URL('../knowledge/glossary.json', import.meta.url), 'utf8')); } catch { /* proposals then say "no" for every alias */ }
  const rows = parseLogExport(readFileSync(file, 'utf8'));
  const md = buildWeeklyReview(rows, { days: Number(arg('--days', 7)) || 7, slowMs: Number(arg('--slow-ms', SLOW_MS)), minAgent: Number(arg('--min-agent', MIN_AGENT)), top: Number(arg('--top', 15)), inrPerUsd: Number(arg('--inr-per-usd', INR_PER_USD)) || INR_PER_USD, today, source: path.basename(file), glossary });
  writeFileSync(out, md);
  console.log(`navai-weekly-review: ${rows.length} log lines → ${out}`);
}
