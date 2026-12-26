// Guard (25 Dec 2026): @google-cloud/bigquery 7.9 sends a parameter declared DATE / TIMESTAMP whose value is a plain string as
// NULL (live 00166: every record lookup answered "No record found"; unit-cost "units sold" was 0). Audit of every BigQuery call:
// only the lookup runner (lib/lookup/queries.js) and the unit-cost units query (server.js) declared DATE types; both now go
// through typedParams (lib/bigquery.js). Every other call sends literal SQL or untyped params (untyped strings work).
// This test fails when any connector file declares a DATE / TIMESTAMP param type without typedParams in the same call.
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { typedParams } from '../lib/bigquery.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const files = [];
const walk = d => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) { if (!['vendor', 'node_modules'].includes(f)) walk(p); } else if (/\.(m?js)$/.test(f)) files.push(p); } };
walk(path.join(root, 'lib')); files.push(path.join(root, 'server.js'));
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(createQueryJob|\.query)\(\{[^\n]*/g)) {
    const call = m[0];
    if (/types:[^\n]*['"](DATE|TIMESTAMP|DATETIME)['"]|types\s*\}/.test(call) || /\btypes\b/.test(call)) {
      const typed = /typedParams\(/.test(call);
      const dateTyped = /['"](DATE|TIMESTAMP|DATETIME)['"]/.test(call) || /\.\.\.\(Object\.keys\(types\)/.test(call);
      ok(!dateTyped || typed, `${path.relative(root, f)}: a query declares DATE/TIMESTAMP types without typedParams → ${call.slice(0, 140)}`);
    }
  }
}
// the lookup runner builds its DATE types in a variable: it must pass params through typedParams
ok(/params: typedParams\(params, types\)/.test(readFileSync(path.join(root, 'lib', 'lookup', 'queries.js'), 'utf8')), 'lookup runner uses typedParams');
const t = typedParams({ a: '2026-12-01', b: '2026-12-01T03:00:00Z', c: 'x' }, { a: 'DATE', b: 'TIMESTAMP' });
ok(typeof t.a === 'object' && t.a.value === '2026-12-01' && typeof t.b === 'object' && t.c === 'x', 'typedParams converts DATE / TIMESTAMP strings');
if (fails.length) { console.error(`test-bq-date-params: ${fails.length} FAILED\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-bq-date-params: ${n} checks passed (${files.length} files scanned)`);
