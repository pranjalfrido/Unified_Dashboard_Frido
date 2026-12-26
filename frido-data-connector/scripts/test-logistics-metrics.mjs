// Page metrics are computed by the connector, in the page's scope, and answers never end with a promise (15 Dec 2026
// canary rows 121-123). Offline: no network, no BigQuery, no model.
//   node scripts/test-logistics-metrics.mjs
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';
import { logisticsPageMetrics, overviewLogisticsMetrics, logisticsScope, logisticsMetricsText } from '../lib/logisticsMetrics.js';
import { overviewSalesMetrics, salesMetricsText, customerMetricsText } from '../lib/pageMetrics.js';
import { endsWithPromise, shouldContinue } from '../lib/promiseCheck.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let bad = 0; const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== '' ? ' -> ' + x : ''}`); if (!c) bad++; };
const nov = JSON.parse(readFileSync(path.join(here, 'fixtures', 'logistics-forward-nov-2026.json'), 'utf8'));

// Expected values from the test set itself (rows 121 FASR, 123 RASR: "grade=<value>±<tol>").
const csvPath = path.join(here, '..', '..', 'docs', 'pulse_test_set.csv');
const grades = {};
if (existsSync(csvPath)) for (const l of readFileSync(csvPath, 'utf8').split(/\r?\n/)) { const m = /^(\d+),.*grade=([\d.]+)±([\d.]+)/.exec(l); if (m) grades[m[1]] = { v: +m[2], tol: +m[3] }; }
const exp = { fasr: grades['121'] || { v: 78.45, tol: 1.5 }, rasr: grades['123'] || { v: 8.81, tol: 1.5 } };

// 1. Nov payload -> FASR / RASR as in the test set
const m = logisticsPageMetrics(nov.current);
check(`Nov FASR ≈ ${exp.fasr.v} ±${exp.fasr.tol} (test set row 121)`, Math.abs(m.pct.fasr_pct - exp.fasr.v) <= exp.fasr.tol, m.pct.fasr_pct);
check(`Nov RASR ≈ ${exp.rasr.v} ±${exp.rasr.tol} (test set row 123)`, Math.abs(m.pct.rasr_pct - exp.rasr.v) <= exp.rasr.tol, m.pct.rasr_pct);
check('FASR = delivered_1attempt ÷ total_ofd_attempts (page card), RASR = delivered_multi ÷ total_ofd_attempts', m.pct.fasr_pct === +((nov.current.kpis.delivered_1attempt / nov.current.kpis.total_ofd_attempts) * 100).toFixed(2) && m.pct.rasr_pct === +((nov.current.kpis.delivered_multi / nov.current.kpis.total_ofd_attempts) * 100).toFixed(2));
const others = { rto_pct: 6.9, delivered_pct: 68.29, cancel_pct: 0.17, edd_breach_pct: 14.89 };
check('RTO / delivered / cancel / EDD breach % match the test-set Nov values (±0.05)', Object.entries(others).every(([k, v]) => Math.abs(m.pct[k] - v) <= 0.05), JSON.stringify(Object.fromEntries(Object.keys(others).map(k => [k, m.pct[k]]))));
check('Z-RTO both bases, NDR %, NDR resolved % present', [m.pct.z_rto_pct_of_shipments, m.pct.z_rto_pct_of_rto, m.pct.ndr_pct, m.pct.ndr_resolved_pct].every(v => typeof v === 'number'), `${m.pct.z_rto_pct_of_rto} / ${m.pct.ndr_pct}`);
// NDR, one definition on every page (15 Dec 2026 decision, dashboard fix/ndr-definition):
// NDR = attempted - delivered on the 1st attempt; NDR % = NDR ÷ attempted; NDR resolved % = delivered after > 1 attempt ÷ NDR.
const expNdr = grades['127'] || { v: 22.2, tol: 1.5 }, k = nov.current.kpis;
const ndrN = k.total_ofd_attempts - k.delivered_1attempt;
check(`Nov NDR % ≈ ${expNdr.v} ±${expNdr.tol} (test set row 127) = (attempted − 1st-attempt delivered) ÷ attempted`, Math.abs(m.pct.ndr_pct - expNdr.v) <= expNdr.tol && m.pct.ndr_pct === +((ndrN / k.total_ofd_attempts) * 100).toFixed(2), m.pct.ndr_pct);
check('NDR resolved % = delivered_multi ÷ NDR', m.pct.ndr_resolved_pct === +((k.delivered_multi / ndrN) * 100).toFixed(2), m.pct.ndr_resolved_pct);
const liveNov = { total_ofd_attempts: 205807, delivered_1attempt: 160090, delivered_multi: 19684 };
check('live Nov counts (45,717 ÷ 2,05,807) give 22.21 %, row 127', logisticsPageMetrics({ kpis: liveNov }).pct.ndr_pct === 22.21);
const dec = { total_ofd_attempts: 93794, delivered_1attempt: 74841 };
check(`1–14 Dec counts (18,953 ÷ 93,794) give 20.21 %, row 128 ${(grades['128'] || {}).v}`, (v => v === 20.21 && Math.abs(v - (grades['128'] || { v: 20.2 }).v) <= 0.5)(logisticsPageMetrics({ kpis: dec }).pct.ndr_pct));
check('old fields (ndr_count >= 2, ndrByCourier) do not move NDR %', logisticsPageMetrics({ ...nov.current, kpis: { ...k, ndr_count: 1, ndr_denom_attempted: 2 }, ndrByCourier: [] }).pct.ndr_pct === m.pct.ndr_pct);
const ovm = logisticsMetricsText(nov.current, { scope: 'overview' }), lt = logisticsMetricsText(nov.current, { scope: 'logistics' });
const ndrLine = t => (t.match(/^ndr_pct\t.*$/gm) || []);
check('Overview scope gives the same NDR % and NDR resolved % as Logistics', ndrLine(ovm).length === 1 && ndrLine(ovm)[0] === ndrLine(lt)[0] && (ovm.match(/^ndr_resolved_pct\t.*$/m) || [])[0] === (lt.match(/^ndr_resolved_pct\t.*$/m) || [])[0], ndrLine(ovm)[0]);
check('one NDR label, no "2 or more attempts" / "Overview strip" definitions in either text', [lt, ovm].every(t => /first delivery attempt failed/.test(t) && !/2 or more|2plus|Overview strip|ndr_to_delivered/.test(t)));
check('all 6 TAT averages + 4 bucket sets present', Object.values(m.tat_days).filter(v => v != null).length >= 6 && Object.values(m.tat_buckets_pct).every(a => a.length === 4 && a.every(v => v != null)));

// 2. The text the model gets: % already computed, scope stated, Nov range
const seen = new Set();
const txt = logisticsMetricsText(nov.current, { scope: 'logistics', shipmentType: 'forward', range: '2026-11-01 to 2026-11-30' }, seen);
check('tool text starts with PAGE METRICS and carries fasr_pct / rasr_pct as %', /^PAGE METRICS/.test(txt) && txt.includes(`fasr_pct\t${m.pct.fasr_pct}%`) && txt.includes(`rasr_pct\t${m.pct.rasr_pct}%`));
check('tool text names the scope (forward, Logistics page) and the range', /Logistics → Performance page scope · shipments: forward · range 2026-11-01 to 2026-11-30/.test(txt));
check('the % values are registered as tool numbers (number check)', seen.has(String(m.pct.fasr_pct)));
check('courier table rows carry FASR per courier', /-- by courier/.test(txt) && /Bluedart\t/.test(txt));

// 3. Scope lock: one scope per page, never a mix
check('logistics call without shipmentType -> forward (Logistics page default)', logisticsScope('logistics', { params: { start: '2026-11-01', end: '2026-11-30' } }).shipmentType === 'forward');
check('scope overview -> no direction filter (every direction, as Overview)', (s => s.scope === 'overview' && s.shipmentType === null)(logisticsScope('logistics', { scope: 'overview', params: { shipmentType: 'forward' } })));
check('explicit reverse is kept', logisticsScope('logistics', { params: { shipmentType: 'Reverse' } }).shipmentType === 'reverse');
check('files: -forward = Logistics scope, plain logistics-data = Overview scope', logisticsScope('logistics-data-forward').scope === 'logistics' && logisticsScope('logistics-data').scope === 'overview');
const ov = logisticsMetricsText(nov.current, { scope: 'overview' });
check('overview text says every direction and differs from the Logistics page', /EVERY direction/.test(ov) && /ndr_resolved_pct/.test(ov) && /sla_delivered_within_5d_of_order_pct/.test(ov));

// 4. runDashboardApi sends the locked params and returns the metrics (fetch mocked, no network)
const sent = [];
globalThis.fetch = async (url, opts) => { sent.push({ url, body: opts?.body ? JSON.parse(opts.body) : null }); return { ok: true, json: async () => nov.current, text: async () => JSON.stringify(nov.current) }; };
const { runDashboardApi } = await import('../lib/dashboardApi.js');
const r = await runDashboardApi({ endpoint: 'logistics', params: { start: '2026-11-01', end: '2026-11-30' }, paths: ['kpis.delivered_1attempt'] }, new Set());
check('dashboard_api logistics: request body gets shipmentType forward', sent[0]?.body?.shipmentType === 'forward', JSON.stringify(sent[0]?.body));
check('dashboard_api logistics: result has fasr_pct even when only a count path was asked', r.text.includes(`fasr_pct\t${m.pct.fasr_pct}%`));
const r2 = await runDashboardApi({ endpoint: 'logistics', scope: 'overview', params: { start: '2026-11-01', end: '2026-11-30', shipmentType: 'forward' }, describe: true }, new Set());
check('dashboard_api logistics scope overview: no shipmentType sent, overview metrics returned', sent[1]?.body && !('shipmentType' in sent[1].body) && /EVERY direction/.test(r2.text));
globalThis.fetch = async () => ({ ok: true, json: async () => nov, text: async () => JSON.stringify(nov) });
const r3 = await runDashboardApi({ endpoint: 'logistics-data-forward', describe: true }, new Set());
check('static file: metrics from `current` + "covers ONLY" its range', r3.text.includes(`fasr_pct\t${m.pct.fasr_pct}%`) && /covers ONLY 2026-11-01 to 2026-11-30/.test(r3.text));

// 5. The copies equal the page code (only where the dashboard source is next to the connector, i.e. in the repo)
const src = path.join(here, '..', '..', 'src', 'overview', 'overviewMetrics.js');
if (existsSync(src)) {
  const page = await import(pathToFileURL(src));
  check('overviewLogisticsMetrics() = src/overview/overviewMetrics.js logisticsMetrics()', JSON.stringify(page.logisticsMetrics(nov.current)) === JSON.stringify(overviewLogisticsMetrics(nov.current)));
  const s = { totalRev: 609340197, totalExcRev: 540097345, nOrders: 308897, totalQty: 461981, aspQty: 461981, blendedAOV: 1972.6, rtoRevDirect: 31102393, returnRev: 46157291, cirRev: 20986478, exchangeRev: 21138644, netRevenueCalc: 436809741, cancellRev: 18206303 };
  check('overviewSalesMetrics() = src/overview/overviewMetrics.js salesMetrics()', JSON.stringify(page.salesMetrics(s)) === JSON.stringify(overviewSalesMetrics(s)));
  check('sales text gives return %s and repeat rate', /total_return_pct_of_gross\t/.test(salesMetricsText({ ...s, nCusts: 175510, repeatCusts: 56693 })) && /repeat_customer_rate\t32.3%/.test(salesMetricsText({ ...s, nCusts: 175510, repeatCusts: 56693 })));
} else console.log('skip: dashboard src not next to the connector');
check('customer rates are × 100 as the page shows', /repeat_rate_pct\t30.64%/.test(customerMetricsText({ kpis: { repeatRate: 0.30643753938630086, roas: 3.906 } })));

// 6. Promise endings (the three canary answers) -> the loop continues once
const canary = [
  "Delivered on 1st attempt: 1,60,090. Shipments with ≥1 OFD attempt: 2,05,807 (forward 2,10,091).\n\nThe FASR % is not available in this result. Let me fetch it.",
  "I need to get the FASR percentage directly from a source that computes it.",
  "Delivered after multiple attempts: 20,595; total OFD attempts 2,29,638; total shipments 2,48,059.\n\nPlease read it from the Logistics page.",
];
check('the 3 canary endings are caught', canary.every(endsWithPromise), canary.map(endsWithPromise).join(','));
const fine = [
  'Unverified, please cross-check Logistics → Performance: FASR for Nov 2026 was 78.45% (1,28,425 of 1,63,694 attempted shipments).',
  'FASR last month: 78.45%. RASR: 8.81%. Source: Logistics → Performance, forward shipments.',
  'Let me know if you want this by courier.\n\nFASR was 78.45%.',
];
check('normal answers (incl. the required "cross-check <page>:" prefix) are not caught', fine.every(t => !endsWithPromise(t)), fine.map(endsWithPromise).join(','));
check('loop continues once on a promise, never twice, never when forced final or mid tool use',
  shouldContinue({ stopReason: 'end_turn', finalText: canary[0], nudged: false, forceFinal: false }) &&
  !shouldContinue({ stopReason: 'end_turn', finalText: canary[0], nudged: true, forceFinal: false }) &&
  !shouldContinue({ stopReason: 'end_turn', finalText: canary[0], nudged: false, forceFinal: true }) &&
  !shouldContinue({ stopReason: 'tool_use', finalText: canary[0], nudged: false, forceFinal: false }) &&
  !shouldContinue({ stopReason: 'end_turn', finalText: fine[1], nudged: false, forceFinal: false }));
const server = readFileSync(path.join(here, '..', 'server.js'), 'utf8');
// 22 Dec 2026: continueReason (promise or permission ask), at most two nudges, one extra step per nudge
check('server.js tool loop uses continueReason + CONTINUE_NUDGE / PERMISSION_NUDGE and gives an extra step per nudge', /continueReason\(\{ stopReason: response\.stop_reason/.test(server) && /CONTINUE_NUDGE/.test(server) && /PERMISSION_NUDGE/.test(server) && /iterations < MAX_STEPS \+ extraSteps/.test(server) && /extraSteps = nudges/.test(server));

console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
