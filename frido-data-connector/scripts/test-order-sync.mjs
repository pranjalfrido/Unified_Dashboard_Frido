// Order lookup miss (live 00166-yov, 25 Dec 2026): "#MF02242301xx I want the complete details about this orders.." answered
// "No record found" for a D2C order placed 9 Dec that IS in production.fact_all_platform_sales_report. Root cause:
// @google-cloud/bigquery 7.9 sends a DATE-typed parameter whose value is a plain string as NULL, so every windowed lookup query
// (and the anchor tail read) matched nothing. SYNTHETIC fixtures only (stand-in id #MF0224230999, made-up ranges); no BigQuery.
import { BigQuery } from '@google-cloud/bigquery';
import { typedParams } from '../lib/bigquery.js';
import { liveRunners, SQL } from '../lib/lookup/queries.js';
import { lookupAnswer, _resetLookups, windows, LADDER, ALL_TIME_FROM, SYNC_NOTE } from '../lib/lookup/index.js';
import { _setAnchors, beyondNewest, refreshTail, startTailRefresh, tailFresh, TAIL_EVERY_MS } from '../lib/lookup/anchors.js';
import { detectLookup } from '../lib/lookup/detect.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const TODAY = '2026-12-25';
const base = '2024-01-01', dn = iso => Math.round((Date.parse(iso) - Date.parse(base)) / 864e5);
const ANCHORS = { base, built: '2026-12-23', prefix: { orders: 3, awbs: 3 },
  orders: { 'MF|10|022|': [[dn('2026-12-08'), '0224222000', '0224225999'], [dn('2026-12-09'), '0224226000', '0224231000'], [dn('2026-12-10'), '0224231001', '0224235000'], [dn('2026-12-23'), '0224310000', '0224314061']] },
  awbs: {} };
const ID = '#MF0224230999';                          // stand-in for the live order (same series, placed 9 Dec)
const NEW_IN_TAIL = '#MF0224320500';                 // placed 24 Dec: newer than the file, known from the tail read
const TOO_NEW = '#MF0224399999';                     // newer than anything BigQuery has → "not synced yet"
const OLD = '#MF1900000123';                         // an old (2023) order of a series the anchors file does not cover
const FACT = [
  { OrderId: ID, Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2026-12-09', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Pillow', ItemQty: 1, SellingPrice_Inc_GST: 999, payment_type: 'Prepaid', Order_Status: 'Delivered', City: 'Testpur', Pincode: '500001' },
  { OrderId: NEW_IN_TAIL, Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2026-12-24', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Pillow', ItemQty: 1, SellingPrice_Inc_GST: 999, payment_type: 'COD', Order_Status: 'Confirmed', City: 'Testpur' },
  { OrderId: OLD, Channel: 'Shopify', SubChannel: 'MyFrido', OrderDate: '2023-03-14', masterskucode: 'FR-TEST-A1', SubCategory: 'Test Pillow', ItemQty: 1, SellingPrice_Inc_GST: 799, payment_type: 'Prepaid', Order_Status: 'Delivered', City: 'Testpur' },
];
const TAIL = [{ k: 'MF|10|022|', d: '2026-12-24', lo: '0224314100', hi: '0224330000' }, { k: 'MF|10|022|', d: '2026-12-25', lo: '0224330001', hi: '0224335551' }];
const REFRESHED = '2026-12-25 03:02:11.123+00';      // the table's last_modified_time → "25 Dec, 08:32 IST"
const nameOf = q => Object.keys(SQL).find(k => SQL[k] === q);
const inWin = (d, p) => p.from != null && p.to != null && d >= p.from && d <= p.to;

// A fake BigQuery client that behaves like the real one did: a DATE-typed param given as a plain string arrives as NULL.
function fakeClient(log, { tailFails = false } = {}) {
  return {
    createQueryJob: async ({ query, params = {}, types = {} }) => {
      const name = nameOf(query);
      const p = {};
      for (const [k, v] of Object.entries(params)) p[k] = types[k] === 'DATE' ? (v instanceof Object && 'value' in v ? v.value : null) : v;
      log.push({ name, p, raw: params });
      let rows = [];
      if (name === 'orderLines') rows = FACT.filter(r => inWin(r.OrderDate, p) && p.ids.includes(r.OrderId));
      else if (name === 'orderDays') rows = [...new Set(FACT.filter(r => inWin(r.OrderDate, p) && p.ids.includes(r.OrderId)).map(r => r.OrderDate))].map(d => ({ d }));
      else if (name === 'anchorTailOrders') { if (tailFails) throw new Error('boom'); rows = p.from ? TAIL.filter(r => r.d >= p.from) : []; }
      else if (name === 'anchorTailAwbs') { if (tailFails) throw new Error('boom'); rows = []; }
      else if (name === 'ordersRefreshed') rows = [{ t: REFRESHED }];
      return [{ getQueryResults: async () => [rows, null, { totalBytesProcessed: '1000' }] }];
    },
  };
}
const ADMIN = { email: 'admin@frido.test', role: 'analyst', access: { isAdmin: true, tabs: [] } };
function setup(opts) {
  _setAnchors(JSON.parse(JSON.stringify(ANCHORS))); _resetLookups();
  const log = [];
  const live = liveRunners({ getBQ: () => fakeClient(log, opts), queryParams: async () => [] });
  return { log, deps: { today: TODAY, stats: live.stats, bq: live.bq, pg: async () => [] } };
}
const ask = (q, deps) => lookupAnswer(q, { user: ADMIN, deps });

// 1. typedParams: DATE / TIMESTAMP strings become BigQuery values; everything else is left alone
{
  const t = typedParams({ from: '2026-12-08', to: '2026-12-10', ids: ['#X'], n: 5, ts: '2026-12-25T03:02:00Z', bad: 'yesterday' }, { from: 'DATE', to: 'DATE', ids: ['STRING'], n: 'INT64', ts: 'TIMESTAMP', bad: 'DATE' });
  ok(t.from instanceof Object && t.from.value === '2026-12-08' && t.to.value === '2026-12-10', '1 DATE strings → BigQuery.date');
  ok(t.ts && typeof t.ts === 'object' && /2026-12-25/.test(t.ts.value), '1 TIMESTAMP string → BigQuery.timestamp');
  ok(Array.isArray(t.ids) && t.n === 5 && t.bad === 'yesterday', '1 arrays, numbers and non-ISO strings untouched');
  const d = BigQuery.date('2026-01-01');
  ok(typedParams({ from: d }, { from: 'DATE' }).from === d, '1 an existing BigQuery.date is kept');
}

// 2. GOLDEN: the live message, an order inside its anchor window → found on the first window (the date params arrive as dates)
{
  const q = `${ID} I want the complete details about this orders..`;
  const det = detectLookup(q);
  ok(det?.type === 'order' && det.id === ID, `2 "complete details about this orders" routes to the order lookup: ${JSON.stringify(det)}`);
  ok(detectLookup(`Give me complete details about order ${ID}`)?.type === 'order' && detectLookup(`${ID} full details`)?.type === 'order', '2 other "details" phrasings route to the order lookup');
  const { log, deps } = setup();
  const r = await ask(q, deps);
  ok(r?.meta?.found === true && r.meta.widened === 0, `2 found on the anchor window (found=${r?.meta?.found}, widened=${r?.meta?.widened})`);
  ok(/Placed 9 Dec 2026/.test(r?.text || '') && !/No record found/.test(r?.text || ''), '2 the answer shows the order, not "No record found"');
  const ol = log.find(c => c.name === 'orderLines');
  ok(ol && ol.raw.from instanceof Object && ol.p.from === '2026-12-08' && ol.p.to === '2026-12-10', `2 orderLines got DATE values for its window: ${JSON.stringify(ol?.p)}`);
}

// 3. without the fix the same query finds nothing: a plain string DATE param is NULL in the fake client (the bug, pinned)
{
  const log = [];
  const c = fakeClient(log);
  const [job] = await c.createQueryJob({ query: SQL.orderLines, params: { ids: [ID], base: ID, from: '2026-12-08', to: '2026-12-10' }, types: { from: 'DATE', to: 'DATE' } });
  ok((await job.getQueryResults())[0].length === 0 && log[0].p.from === null, '3 a plain-string DATE param matches nothing (the live bug)');
}

// 4. the anchor tail: read through the same runner, so ids newer than the file get their own window
{
  const { log, deps } = setup();
  await refreshTail(deps, Date.now());
  const t = log.find(c => c.name === 'anchorTailOrders');
  ok(t && t.p.from === '2026-12-21', `4 tail read from build day − 2 with a DATE param: ${JSON.stringify(t?.p)}`);
  ok(tailFresh() && beyondNewest('orders', NEW_IN_TAIL).beyond === false && beyondNewest('orders', TOO_NEW).beyond === true, '4 after the tail, the 24 Dec id is known and the too-new id is beyond');
  const w = windows('orders', NEW_IN_TAIL, TODAY);
  ok(w[0].how === 'anchor' && w[0].from <= '2026-12-24' && w[0].to >= '2026-12-24', `4 a tail id gets an anchor window: ${JSON.stringify(w[0])}`);
  const r = await ask(`order ${NEW_IN_TAIL} status`, deps);
  ok(r?.meta?.found && r.meta.widened === 0, '4 the 24 Dec order is found on its anchor window');
}

// 5. ids beyond the newest anchor: last 14 days, then all time; never the anchor or the 90-day step
{
  setup();
  const w = windows('orders', TOO_NEW, TODAY);
  ok(w.length === 2 && w[0].how === '14d' && w[0].from === '2026-12-11' && w[1].how === 'all' && w[1].from === ALL_TIME_FROM && w[1].to === TODAY, `5 beyond newest → [14d, all]: ${JSON.stringify(w)}`);
  ok(LADDER.orders[LADDER.orders.length - 1] === 'all', '5 the orders ladder always ends in an all-time step');
}

// 6. GOLDEN: an order too new for BigQuery → "not synced yet" with the refresh time, only after the all-time search ran
{
  const { log, deps } = setup();
  const r = await ask(`${TOO_NEW} I want the complete details about this order`, deps);
  const days = log.filter(c => c.name === 'orderDays');
  ok(days.length === 2 && days[1].p.from === ALL_TIME_FROM, `6 the all-time step ran before answering: ${JSON.stringify(days.map(d => d.p.from))}`);
  ok(log.some(c => c.name === 'anchorTailOrders'), '6 a beyond-newest id refreshes the tail first');
  ok(r?.meta?.found === false && r.meta.notSynced === true && r.meta.sure === true, `6 meta says not synced: ${JSON.stringify(r?.meta)}`);
  ok(/not synced yet/.test(r.text) && r.text.includes(SYNC_NOTE) && /last refresh: 25 Dec, 08:32 IST/.test(r.text) && /24 hours/.test(r.text), `6 the answer says "not synced yet" with the refresh time: ${r.text}`);
  ok(!/No record found/.test(r.text), '6 never "No record found" for a too-new order');
}

// 7. the tail read fails → a beyond-file id still searches 14 days + all time, then says it MAY not be synced yet
{
  const { log, deps } = setup({ tailFails: true });
  const r = await ask(`${TOO_NEW} details`, deps);
  ok(log.filter(c => c.name === 'orderDays').some(c => c.p.from === ALL_TIME_FROM), '7 all-time step ran');
  ok(r?.meta?.notSynced && r.meta.sure === false && /may not be synced yet/.test(r.text), `7 hedged "may not be synced yet": ${r?.text}`);
}

// 8. an old order of a series the file does not cover: the ladder reaches all time and finds it (the old 800-day step missed it)
{
  const { log, deps } = setup();
  const r = await ask(`order ${OLD}`, deps);
  ok(r?.meta?.found && r.meta.widened === 2 && log.filter(c => c.name === 'orderDays').map(c => c.p.from).pop() === ALL_TIME_FROM, `8 old order found on the all-time step (widened=${r?.meta?.widened})`);
}

// 9. a not-found id that is NOT beyond the newest (a gap in an old series) → the plain "No record found", searched every date
{
  const { deps } = setup();
  const r = await ask('order #MF0224223333', deps);
  ok(r?.meta?.found === false && !r.meta.notSynced && /No record found/.test(r.text) && /every date/.test(r.text), `9 plain not found: ${r?.text}`);
}

// 10. refresh schedule: start-up read + every 6 h; a failed read retries after 10 min, not 6 h
{
  const { log, deps } = setup();
  let every = null;
  const fakeTimer = { unref() { this.unrefd = true; } };
  const t = startTailRefresh(deps, (fn, ms) => { every = ms; return fakeTimer; });
  await new Promise(r => setTimeout(r, 20));
  ok(every === TAIL_EVERY_MS && TAIL_EVERY_MS === 6 * 3600e3 && t.unrefd && log.some(c => c.name === 'anchorTailOrders'), '10 start-up read, then every 6 h (timer does not hold the process)');
  const { log: log2, deps: deps2 } = setup({ tailFails: true });
  const t0 = Date.now();
  await refreshTail(deps2, t0);
  ok(!tailFresh(), '10 a failed tail read is not fresh');
  ok(refreshTail(deps2, t0 + 5 * 60e3) === null && log2.filter(c => c.name === 'anchorTailOrders').length === 1, '10 no retry within 10 min');
  await refreshTail(deps2, t0 + 11 * 60e3);
  ok(log2.filter(c => c.name === 'anchorTailOrders').length === 2, '10 retried after 10 min');
}

if (fails.length) { console.error(`test-order-sync: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-order-sync: ${n} checks passed`);
