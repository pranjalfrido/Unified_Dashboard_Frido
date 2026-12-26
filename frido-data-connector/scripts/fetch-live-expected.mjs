// Fetch LAST month's forward logistics payload so closed-month rows ("live=<metric>" in docs/pulse_test_set.csv) are graded
// against today's value, not a number frozen on the 1st (closed months keep moving for weeks as shipments reach RTO).
//   node --env-file=.env scripts/fetch-live-expected.mjs [out.json]                (dashboard, NavAI's read path)
//   node scripts/fetch-live-expected.mjs [out.json] --in-process <dashboardRepoRoot> (runs api/logistics.js there; needs that
//                                                                                    checkout's own BigQuery setup)
// Default out: C:\temp\logistics-lastmonth-live.json (where grade-test-set.mjs / time-questions.mjs / eval-sonnet55.mjs look;
// override with NAVAI_LIVE_LOGISTICS=<path>). Dashboard order: the daily file logistics-data-forward-lastmonth.json (D2) if it
// covers last month and is under 24 h old, else POST /api/logistics { start, end, shipmentType:'forward' } (the live endpoint,
// one logistics query). Also writes the current Inventory Health summary (DOI rows) to C:\temp\inv-data-7d-live.json.
// The dashboard secret comes from your .env and is never printed or saved.
import { writeFileSync, mkdirSync } from 'fs';
import { pathToFileURL } from 'url';
import path from 'path';
import { liveValuesFromPayload } from './grade-test-set.mjs';

const args = process.argv.slice(2);
const ip = args.indexOf('--in-process');
const repo = ip >= 0 ? args[ip + 1] : null;
const out = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--in-process'))[0] || 'C:\\temp\\logistics-lastmonth-live.json';

const ist = new Date(Date.now() + 5.5 * 3600e3);
const endD = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 0));
const f = d => d.toISOString().slice(0, 10);
const lm = { start: f(new Date(Date.UTC(endD.getUTCFullYear(), endD.getUTCMonth(), 1))), end: f(endD), days: endD.getUTCDate() };
const wrap = (current, source, asOf = new Date().toISOString()) => ({ asOf, source, dateRange: lm, prevDateRange: null, current, previous: null });

async function viaRepo(root) {
  const mod = await import(pathToFileURL(path.join(root, 'api', 'logistics.js')).href);
  const current = await new Promise((resolve, reject) => {
    let code = 200;
    const res = { setHeader() { return this; }, status(c) { code = c; return this; }, json(p) { code === 200 && p?.kpis ? resolve(p) : reject(new Error(`${code} ${p?.error || 'no kpis'}`)); return this; }, end() { reject(new Error('empty response')); } };
    Promise.resolve(mod.default({ method: 'POST', body: { start: lm.start, end: lm.end, shipmentType: 'forward' }, headers: {}, query: {} }, res)).catch(reject);
  });
  return wrap(current, `api/logistics.js in-process (${root})`);
}

async function viaDashboard() {
  const { fetchStaticFile, fetchEndpoint } = await import('../lib/dashboardApi.js');
  const file = await fetchStaticFile('logistics-data-forward-lastmonth').catch(() => null);
  const ageH = file ? (Date.now() - Date.parse(file.asOf)) / 3600e3 : Infinity;
  if (file?.dateRange?.start === lm.start && file?.dateRange?.end === lm.end && ageH < 24) return { ...file, source: `dashboard file logistics-data-forward-lastmonth.json (${ageH.toFixed(1)} h old)` };
  const { data } = await fetchEndpoint('logistics', { start: lm.start, end: lm.end, shipmentType: 'forward' });
  return wrap(data, 'dashboard POST /api/logistics (live endpoint)');
}

const t0 = Date.now();
const payload = repo ? await viaRepo(path.resolve(repo)) : await viaDashboard();
const v = liveValuesFromPayload(payload);
if (!v) { console.error('no kpis in the payload; nothing written'); process.exit(1); }
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(payload));
console.log(`${lm.start}..${lm.end} from ${payload.source} in ${Date.now() - t0} ms -> ${out}`);
// Inventory Health right now (DOI rows): the dashboard file NavAI reads. Skipped in --in-process mode.
if (!repo) {
  const { fetchStaticFile } = await import('../lib/dashboardApi.js');
  const inv = await fetchStaticFile('inv-data-7d').catch(e => { console.error(`inv-data-7d: ${e.message}`); return null; });
  const invOut = process.env.NAVAI_LIVE_INVENTORY || 'C:\\temp\\inv-data-7d-live.json';
  if (inv?.summary) { writeFileSync(invOut, JSON.stringify({ asOf: inv.asOf, lastSnapshotUpdated: inv.lastSnapshotUpdated, summary: inv.summary })); console.log(`inventory DOI ${inv.summary.doi} (as of ${inv.lastSnapshotUpdated || inv.asOf}) -> ${invOut}`); }
}
console.log(JSON.stringify(v));
process.exit(0);
