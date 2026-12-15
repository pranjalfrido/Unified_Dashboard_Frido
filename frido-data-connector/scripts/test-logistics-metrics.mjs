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
check('Z-RTO both bases, NDR %, NDR → delivered present', [m.pct.z_rto_pct_of_shipments, m.pct.z_rto_pct_of_rto, m.pct.ndr_pct, m.pct.ndr_to_delivered_pct].every(v => typeof v === 'number'), `${m.pct.z_rto_pct_of_rto} / ${m.pct.ndr_pct}`);
// NDR (15 Dec canary rows 127/128 answered 21.76 % = the live tab's wider count ÷ shipments). Page "NDR %" = >= 2 attempts ÷ all shipments.
const expNdr = grades['127'] || { v: 11.6, tol: 1.5 }, k = nov.current.kpis;
check(`Nov NDR % ≈ ${expNdr.v} ±${expNdr.tol} (test set row 127), = ndr_count ÷ total_shipments`, Math.abs(m.pct.ndr_pct - expNdr.v) <= expNdr.tol && m.pct.ndr_pct === +((k.ndr_count / k.total_shipments) * 100).toFixed(2), m.pct.ndr_pct);
check('...not the Overview figure (÷ attempted, 14.85 %) and not a 21.76 %-style wider count', Math.abs(m.pct.ndr_pct - (k.ndr_count / k.ndr_denom_attempted) * 100) > 2 && m.pct.ndr_pct < 15);
const wide = { ...nov.current, ndrByCourier: (nov.current.ndrByCourier || []).map(r => ({ ...r, ndr_count: r.ndr_count * 2 })) };
check('NDR % does not move when the live ndrByCourier table counts NDR wider', logisticsPageMetrics(wide).pct.ndr_pct === m.pct.ndr_pct);
const ovm = logisticsMetricsText(nov.current, { scope: 'overview' });
check('Overview scope NDR % = ndr_count ÷ ndr_denom_attempted (Overview strip)', ovm.includes(`ndr_pct\t${+((k.ndr_count / k.ndr_denom_attempted) * 100).toFixed(2)}%`));
const lt = logisticsMetricsText(nov.current, { scope: 'logistics' });
check('one NDR % per scope, labelled as the page labels it', (lt.match(/^ndr_pct\t/gm) || []).length === 1 && /quote ndr_pct as "NDR %"/.test(lt) && /Overview strip/.test(ovm) && !/ndr_count_tab/.test(lt));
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
globalThis.fetch = async (url, opts) => { sent.push({ url, body: opts?.body ? JSON.parse(opts.body) : null }); return { ok: true, json: async () => nov.current, text: async () => '' }; };
const { runDashboardApi } = await import('../lib/dashboardApi.js');
const r = await runDashboardApi({ endpoint: 'logistics', params: { start: '2026-11-01', end: '2026-11-30' }, paths: ['kpis.delivered_1attempt'] }, new Set());
check('dashboard_api logistics: request body gets shipmentType forward', sent[0]?.body?.shipmentType === 'forward', JSON.stringify(sent[0]?.body));
check('dashboard_api logistics: result has fasr_pct even when only a count path was asked', r.text.includes(`fasr_pct\t${m.pct.fasr_pct}%`));
const r2 = await runDashboardApi({ endpoint: 'logistics', scope: 'overview', params: { start: '2026-11-01', end: '2026-11-30', shipmentType: 'forward' }, describe: true }, new Set());
check('dashboard_api logistics scope overview: no shipmentType sent, overview metrics returned', sent[1]?.body && !('shipmentType' in sent[1].body) && /EVERY direction/.test(r2.text));
globalThis.fetch = async () => ({ ok: true, json: async () => nov, text: async () => '' });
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
check('server.js tool loop uses shouldContinue + CONTINUE_NUDGE and gives one extra step', /shouldContinue\(\{ stopReason: response\.stop_reason/.test(server) && /CONTINUE_NUDGE/.test(server) && /iterations < MAX_STEPS \+ extraSteps/.test(server) && /extraSteps = 1/.test(server));

console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
