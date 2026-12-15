// Run the metric rows of docs/pulse_test_set.csv against a connector and grade the answers by number.
//   node --env-file=.env scripts/grade-test-set.mjs <baseUrl> <out.json> [fromId] [toId]
//   node scripts/grade-test-set.mjs --grade <out.json>          (re-grade saved answers, no calls)
// Only rows whose notes carry "grade=<value>±<tol>" are run. <value> may end in "Cr" (₹ crore) and <tol> in "%"
// (relative). A row passes when any number in the answer, read in the same unit, is within the tolerance.
// Set PULSE_NOW=2026-12-15 on the connector so "last month" = Nov and "this month till yesterday" = 1–14 Dec,
// the ranges the expected values were taken for. The API key is read from CONNECTOR_API_KEY and is never printed.
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(here, '..', '..', 'docs', 'pulse_test_set.csv');

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function parseGrade(notes) {
  const m = /grade=([\d.]+)(Cr)?±([\d.]+)(%)?/.exec(notes || '');
  if (!m) return null;
  return { value: +m[1], crore: !!m[2], tol: +m[3], relative: !!m[4] };
}

// Every number in the answer; "₹60.93 Cr" / "60.93 crore" → crore numbers, "₹6,09,34,0197" → rupees.
export function numbersIn(text) {
  const out = [];
  const re = /(-?\d[\d,]*(?:\.\d+)?)\s*(cr\b|crore|l\b|lakh|k\b)?/gi;
  for (const m of String(text || '').matchAll(re)) {
    const n = +m[1].replace(/,/g, '');
    if (!Number.isFinite(n)) continue;
    const u = (m[2] || '').toLowerCase();
    if (u.startsWith('cr')) out.push({ n, crore: n });
    else if (u.startsWith('l')) out.push({ n, crore: n / 100 });
    else if (u === 'k') out.push({ n: n * 1000, crore: n * 1000 / 1e7 });
    else out.push({ n, crore: n / 1e7 });
  }
  return out;
}

export function grade(g, text) {
  const tol = g.relative ? g.value * g.tol / 100 : g.tol;
  return numbersIn(text).some(x => Math.abs((g.crore ? x.crore : x.n) - g.value) <= tol + 1e-9);
}

const args = process.argv.slice(2);
const rows = parseCsv(readFileSync(csvPath, 'utf8')).map(r => ({ ...r, g: parseGrade(r.notes) })).filter(r => r.g);

if (args[0] === '--grade') {
  const saved = JSON.parse(readFileSync(args[1], 'utf8'));
  report(saved);
} else {
  const [base, out, from = '0', to = '99999'] = args;
  const key = process.env.CONNECTOR_API_KEY;
  if (!base || !out || !key) { console.error('usage: node --env-file=.env scripts/grade-test-set.mjs <baseUrl> <out.json> [fromId] [toId]'); process.exit(1); }
  const access = process.env.PULSE_ASK_ACCESS ? JSON.parse(process.env.PULSE_ASK_ACCESS) : { isAdmin: true, tabs: [] };
  const results = [];
  for (const r of rows.filter(r => +r.id >= +from && +r.id <= +to)) {
    const t0 = Date.now(); let status = 0, body = {};
    try {
      const res = await fetch(`${base}/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ messages: [{ role: 'user', content: r.question }], access }),
        signal: AbortSignal.timeout(290000),
      });
      status = res.status; body = await res.json().catch(() => ({}));
    } catch (e) { body = { error: String(e.message) }; }
    const text = body.text || body.error || '';
    results.push({ id: r.id, question: r.question, status, seconds: Math.round((Date.now() - t0) / 100) / 10, text, pass: status === 200 && grade(r.g, text) });
    console.log(`${r.id} ${results.at(-1).pass ? 'PASS' : 'FAIL'} [${status}] ${r.question}`);
    writeFileSync(out, JSON.stringify(results, null, 2));
  }
  report(results);
}

function report(results) {
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  let pass = 0;
  for (const x of results) {
    const r = byId[x.id]; if (!r) continue;
    const ok = x.status === 200 && grade(r.g, x.text);
    if (ok) pass++; else console.log(`FAIL ${x.id} ${x.question}\n  expected ${r.expected_answer}\n  got ${String(x.text).slice(0, 300).replace(/\s+/g, ' ')}`);
  }
  console.log(`\n${pass}/${results.length} passed (${results.length ? Math.round(pass / results.length * 100) : 0}%)`);
}
