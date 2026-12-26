// Drift test for the vendored P&L page code (vendor/pnl). FAILS when the copy is older than main's P&L code:
// any dashboard file the bundle was built from (vendor/pnl/inputs.json, written by scripts/build-pnl-bundle.mjs) has a
// different git blob on main, or is gone from main. Also fails when the bundle no longer matches the sha in SOURCE.txt
// (edited by hand) or inputs.json is missing (built by an older script).
//   node scripts/test-pnl-vendor-drift.mjs            compares with origin/main as fetched (run `git fetch origin main` first)
//   PNL_DRIFT_REF=<ref> node scripts/test-pnl-vendor-drift.mjs
// Fix a failure with: npm run vendor:pnl, then scripts/compare-pnl-vendor.mjs to list the numbers that change.
// Skips (exit 0, says so) only when git or the ref is not available, e.g. in the Cloud Build context, which has no .git.
import { execFileSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.join(here, '..', 'vendor', 'pnl');
const ref = process.env.PNL_DRIFT_REF || 'origin/main';
const env = { ...process.env, MSYS_NO_PATHCONV: '1' };
const git = (...args) => execFileSync('git', args, { cwd: path.join(here, '..', '..'), env, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }).toString();   // repo root: inputs.json paths are root-relative
let fails = 0;
const fail = m => { fails++; console.log('FAIL', m); };

// 1. the bundle is the one the script built
const source = readFileSync(path.join(vendor, 'SOURCE.txt'), 'utf8');
const wantSha = (source.match(/bundle sha256: ([0-9a-f]{64})/) || [])[1];
// line endings ignored: a git checkout with core.autocrlf writes the bundle with CRLF (same code, different bytes)
const haveSha = createHash('sha256').update(readFileSync(path.join(vendor, 'pnl-bundle.mjs'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
if (wantSha !== haveSha) fail(`vendor/pnl/pnl-bundle.mjs sha256 ${haveSha.slice(0, 12)} ≠ SOURCE.txt ${String(wantSha).slice(0, 12)} — rebuild with npm run vendor:pnl, never edit the bundle`);
else console.log('ok   bundle sha256 matches SOURCE.txt');

// 2. the inputs list exists and points at the commit in SOURCE.txt
const inputsFile = path.join(vendor, 'inputs.json');
if (!existsSync(inputsFile)) { fail('vendor/pnl/inputs.json missing — the bundle was built by an older script; run npm run vendor:pnl'); process.exit(1); }
const { commit, inputs } = JSON.parse(readFileSync(inputsFile, 'utf8'));
if (!source.includes(commit)) fail(`inputs.json commit ${commit.slice(0, 8)} is not the one in SOURCE.txt`);
if (!inputs.some(i => i.path === 'src/pnl/PnLPage.jsx')) fail('inputs.json does not list src/pnl/PnLPage.jsx');

// 3. every input file is unchanged on main
let mainSha;
try { mainSha = git('rev-parse', '--verify', `${ref}^{commit}`).trim(); }
catch { console.log(`SKIP drift check: git ref ${ref} not available here (${fails} other failures)`); process.exit(fails ? 1 : 0); }
const onMain = new Map();
for (const line of git('ls-tree', mainSha, '--', ...inputs.map(i => i.path)).split('\n')) {
  const m = line.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/);
  if (m) onMain.set(m[2], m[1]);
}
const drifted = inputs.filter(i => onMain.get(i.path) !== i.blob);
if (drifted.length) {
  fail(`vendored P&L code (${commit.slice(0, 8)}) differs from ${ref} (${mainSha.slice(0, 8)}): ${drifted.length} of ${inputs.length} files differ`);
  for (const d of drifted) console.log(`       ${onMain.has(d.path) ? 'changed' : 'removed'}  ${d.path}`);
  let log = '';
  try { log = git('log', '--oneline', '--no-merges', '-15', `${commit}..${mainSha}`, '--', ...drifted.map(d => d.path)).trim(); } catch { /* commit not in this clone */ }
  if (log) console.log('       commits on main since the copy:\n' + log.split('\n').map(l => '         ' + l).join('\n'));
  console.log('       fix: npm run vendor:pnl, then compare old vs new with scripts/compare-pnl-vendor.mjs and canary-deploy');
} else console.log(`ok   all ${inputs.length} bundled dashboard files match ${ref} (${mainSha.slice(0, 8)}); copy built from ${commit.slice(0, 8)}`);

console.log(fails ? `\n${fails} failure(s)` : '\nP&L vendor drift: clean');
process.exit(fails ? 1 : 0);
