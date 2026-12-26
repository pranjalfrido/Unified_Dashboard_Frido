// Offline answer-quality review of a saved timing file: which of the 8 rules each answer breaks, and how many a code pass fixes.
//   node scripts/review-answers.mjs C:/temp/navai-timing-complex.json [now-iso]
import { readFileSync } from 'fs';
import { auditAnswer, sanitizeAnswer, lengthLimit } from '../lib/answerGuard.js';
const file = process.argv[2];
const now = new Date(process.argv[3] || '2026-12-20T05:00:00Z');
const d = JSON.parse(readFileSync(file, 'utf8'));
const rows = [];
for (const r of d.runs) {
  const text = r.text;
  const productNamed = /\bFR-[A-Z0-9-]+\b/i.test(r.question);
  const evidence = r.question;                      // offline: no tool results, so no cause counts as shown by the data
  const before = auditAnswer(r.question, text, { now, productNamed, evidence });
  const clean = sanitizeAnswer(text, { now, productNamed, evidence, pageData: true });
  const after = auditAnswer(r.question, clean, { now, productNamed, evidence });
  rows.push({ q: r.question, chars: text.length, limit: lengthLimit(r.question), clean: clean.length, before, after });
}
console.log(JSON.stringify(rows, null, 1));
