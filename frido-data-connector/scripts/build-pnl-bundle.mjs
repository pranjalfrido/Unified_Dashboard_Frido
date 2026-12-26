// TEMPORARY COPY of the P&L page logic for the Pulse `pnl` tool (replace with a shared module — see docs/BACKLOG.md).
// Bundles the dashboard's own src/pnl/PnLPage.jsx (from origin/main, byte-for-byte, plus ONE line that also reports
// the page's kpiSummary through its existing summaryOnly/onSummary hook) into vendor/pnl/pnl-bundle.mjs.
// The P&L formulas are therefore the page's own code, not a re-implementation.
//   npm run vendor:pnl                               (= git fetch origin main + node scripts/build-pnl-bundle.mjs origin/main)
//   node scripts/build-pnl-bundle.mjs [gitRef]      (default origin/main; works from PowerShell and Git Bash)
// It also writes vendor/pnl/inputs.json: every dashboard source file esbuild bundled, with its git blob id at gitRef.
// scripts/test-pnl-vendor-drift.mjs fails when any of those files differs on main, i.e. when the copy is older than main's P&L code.
// After a rebuild, compare the numbers with scripts/compare-pnl-vendor.mjs (old vs new snapshot) before deploying.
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
const work = path.join(here, '..', '.pnl-src');
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
// api/_d2cNet.js: PnLPage imports it (D2C net option C + the Mobility whitelist guard). It imports ./_resolvedAgg.js (also listed).
// Extracted with git alone (scripts/gitExport.mjs), no tar and no shell: works from PowerShell, cmd and Git Bash.
exportFromGit(repo, ref, ['src', 'api/_pnlAgg.js', 'api/_resolvedAgg.js', 'api/_d2cNet.js'], work);

// the one patch: expose kpiSummary (CM1 %, COGS %, marketing % …) through the page's own onSummary callback
const pagePath = path.join(work, 'src', 'pnl', 'PnLPage.jsx');
let page = readFileSync(pagePath, 'utf8');
const marker = 'onSummary({\n      gross: activeData.gross,';
const marker2 = 'onSummary({\r\n      gross: activeData.gross,';
if (page.includes(marker)) page = page.replace(marker, 'onSummary({\n      kpi: kpiSummary,\n      gross: activeData.gross,');
else if (page.includes(marker2)) page = page.replace(marker2, 'onSummary({\r\n      kpi: kpiSummary,\r\n      gross: activeData.gross,');
else throw new Error('PnLPage.jsx onSummary call changed — update scripts/build-pnl-bundle.mjs');
// second patch (20 Dec 2026): the page's own Financial View rows already hold cm2 (= CM1 - the product's allocated marketing); report it and
// the spend next to cm1 so the `pnl` tool answers product CM2 from the page's number (see lib/pnlTool.js)
// The same text also appears in the Overall tab's channelKpis (added on main after 23 Nov), so patch the LAST copy before the
// onSummary call (the summary's own margins), not the first one.
const mOld = '[r.sc, { cat: r.cat, excRev: r.excRev, cm1: r.cm1 }]';
const sumAt = page.indexOf('onSummary({');
const mAt = page.lastIndexOf(mOld, sumAt);
if (sumAt < 0 || mAt < 0 || sumAt - mAt > 1500) throw new Error('PnLPage.jsx margins line changed — update scripts/build-pnl-bundle.mjs');
page = page.slice(0, mAt) + '[r.sc, { cat: r.cat, excRev: r.excRev, cm1: r.cm1, spend: r.spend, cm2: r.cm2 }]' + page.slice(mAt + mOld.length);
// third patch (22 Dec 2026): every Financial View row as the table and the product drawer show it (units, ASP, gross, net,
// returns %, COGS %, GM %, SnD %, CM1 %, spend, ROAS, CM2 %), so a product / category answer (lib/pnlProduct.js) prints
// the drawer's own numbers. Same buildFinancialRows call as the margins line above; nothing is recomputed in the connector.
const rOld = 'rows, daily: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)), margins,';
if (!page.includes(rOld)) throw new Error('PnLPage.jsx onSummary rows line changed — update scripts/build-pnl-bundle.mjs');
const FV = ['cat', 'sc', 'gross', 'excRev', 'net', 'units', 'netUnits', 'totalReturnRev', 'spend', 'cogs', 'netCovered', 'anyCosted', 'gm', 'snd', 'sndNetCovered', 'anySnd', 'cm1', 'cm1Covered', 'cm2', 'cm2Covered', 'returnPct', 'spendPct', 'roas', 'asp', 'cogsPct', 'gmPct', 'sndPct', 'cm1Pct', 'cm2Pct', 'cogsEstimated'];
page = page.replace(rOld, `${rOld}\n      fvRows: withMargins ? buildFinancialRows({ subCatData: activeData.subCatData, skuData: activeData.skuData, adSpendMap: activeAdSpendMap || {}, sndBySku: activeSndBySku, mobilityNetBySubCat: activeMobilityNetBySubCat, netScale: activeNetScale, cogsMonthlyMap, startDate: filters.start, endDate: filters.end }).allRows.map(r => ({ ${FV.map(k => `${k}: r.${k}`).join(', ')} })) : null,`);
writeFileSync(pagePath, page);
writeFileSync(path.join(work, 'entry.jsx'), "export { default } from './src/pnl/PnLPage.jsx';\n");

const result = await build({
  entryPoints: [path.join(work, 'entry.jsx')],
  outfile: path.join(here, '..', 'vendor', 'pnl', 'pnl-bundle.mjs'),
  metafile: true, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', target: 'node22', logLevel: 'warning',
  nodePaths: [path.join(repo, 'node_modules')],
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty', '.png': 'dataurl', '.svg': 'dataurl', '.jpg': 'dataurl', '.woff2': 'empty', '.woff': 'empty' },
  define: {
    'import.meta.env': JSON.stringify({ VITE_API_URL: 'https://frido-navigator.vercel.app', VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'x', DEV: false, PROD: true, MODE: 'production', BASE_URL: '/' }),
  },
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
});
const sha = hash('sha256').update(readFileSync(path.join(here, '..', 'vendor', 'pnl', 'pnl-bundle.mjs'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');   // LF-normalised (see test-pnl-vendor-drift.mjs)
const srcSha = execFileSync('git', ['rev-parse', ref], { cwd: repo }).toString().trim();
writeFileSync(path.join(here, '..', 'vendor', 'pnl', 'SOURCE.txt'), `source: ${ref} @ ${srcSha}\nbundle sha256: ${sha}\nTEMPORARY copy of PnLPage logic — replace with a shared module (docs/BACKLOG.md)\n`);
// Every dashboard file that went into the bundle, with its blob id at ref: scripts/test-pnl-vendor-drift.mjs compares these with main.
const inputs = Object.keys(result.metafile.inputs)
  .map(f => path.relative(work, path.resolve(f)).split(path.sep).join('/'))
  .filter(f => /^(src|api)\//.test(f)).sort()
  .map(f => ({ path: f, blob: execFileSync('git', ['rev-parse', `${ref}:${f}`], { cwd: repo }).toString().trim() }));
if (!inputs.some(i => i.path === 'src/pnl/PnLPage.jsx')) throw new Error('inputs list is missing src/pnl/PnLPage.jsx');
writeFileSync(path.join(here, '..', 'vendor', 'pnl', 'inputs.json'), JSON.stringify({ ref, commit: srcSha, inputs }, null, 1) + '\n');
rmSync(work, { recursive: true, force: true });
console.log(`built vendor/pnl/pnl-bundle.mjs ${ref} ${srcSha.slice(0, 8)}; ${inputs.length} dashboard files recorded in vendor/pnl/inputs.json`);
