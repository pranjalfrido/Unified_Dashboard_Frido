// TEMPORARY COPY of the P&L → Product Cost Analysis calc for NavAI's purchase-cost answers (lib/purchaseCost.js), like
// scripts/build-pnl-bundle.mjs does for the P&L page. Bundles the dashboard's own, unmodified files from origin/main:
//   api/_productCostCalc.js (computeDomestic), api/_importCostCalc.js (computeImport / computeOverall), api/_pcReview.js
//   (adjFrom: reviewer exclusions + rate overrides), and from api/product-cost.js only its exports BQ_SQL (Tally name → SKU
//   mapping, item master) and PARSER_DATE_FIX_AT — so the rates, exclusions (debit-note re-bookings, stockist vendors,
//   samples) and landed cost are the page's own code, not a re-implementation.
//   npm run vendor:pc                              (= git fetch origin main + node scripts/build-pc-bundle.mjs origin/main)
// Writes vendor/pc/pc-bundle.mjs, SOURCE.txt and inputs.json; scripts/test-pc-vendor-drift.mjs fails when any input differs
// on main. The Supabase client is stubbed (NavAI reads the ledgers itself, read-only, lib/purchaseCost.js).
import { execFileSync } from 'child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { createHash as hash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { build } from 'esbuild';
import { exportFromGit } from './gitExport.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..', '..');
const ref = process.argv[2] || 'origin/main';
const work = path.join(here, '..', '.pc-src');
const out = path.join(here, '..', 'vendor', 'pc');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(out, { recursive: true });
exportFromGit(repo, ref, ['src', 'api'], work);
writeFileSync(path.join(work, 'entry.js'), [
  "export { computeDomestic, skuKey, monthOf, addMonths, monthsBetween } from './api/_productCostCalc.js';",
  "export { computeImport, computeOverall } from './api/_importCostCalc.js';",
  "export { adjFrom } from './api/_pcReview.js';",
  "export { BQ_SQL, PARSER_DATE_FIX_AT } from './api/product-cost.js';",
  '',
].join('\n'));
const stubSupabase = { name: 'stub-supabase', setup(b) {
  b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'supabase-stub', namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const createClient = () => { throw new Error('Supabase client is not used by NavAI'); };", loader: 'js' }));
} };
const result = await build({
  entryPoints: [path.join(work, 'entry.js')], outfile: path.join(out, 'pc-bundle.mjs'),
  metafile: true, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  nodePaths: [path.join(repo, 'node_modules')], external: ['@google-cloud/bigquery', 'react', 'react-dom'], plugins: [stubSupabase],
  define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production' }) },
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
});
const sha = hash('sha256').update(readFileSync(path.join(out, 'pc-bundle.mjs'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
const srcSha = execFileSync('git', ['rev-parse', ref], { cwd: repo }).toString().trim();
writeFileSync(path.join(out, 'SOURCE.txt'), `source: ${ref} @ ${srcSha}\nbundle sha256: ${sha}\nTEMPORARY copy of the Product Cost Analysis calc — replace with a shared module (docs/BACKLOG.md)\n`);
const inputs = Object.keys(result.metafile.inputs)
  .map(f => path.relative(work, path.resolve(f)).split(path.sep).join('/'))
  .filter(f => /^(src|api)\//.test(f)).sort()
  .map(f => ({ path: f, blob: execFileSync('git', ['rev-parse', `${ref}:${f}`], { cwd: repo }).toString().trim() }));
for (const need of ['api/_productCostCalc.js', 'api/_importCostCalc.js', 'api/product-cost.js']) if (!inputs.some(i => i.path === need)) throw new Error(`inputs list is missing ${need}`);
writeFileSync(path.join(out, 'inputs.json'), JSON.stringify({ ref, commit: srcSha, inputs }, null, 1) + '\n');
rmSync(work, { recursive: true, force: true });
console.log(`built vendor/pc/pc-bundle.mjs ${ref} ${srcSha.slice(0, 8)}; ${inputs.length} dashboard files recorded in vendor/pc/inputs.json`);
