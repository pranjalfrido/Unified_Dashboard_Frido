// Normal time per shipment step (order journey view, lib/lookup/journey.js), per courier × drop state and per courier.
// READ-ONLY BigQuery: the raw ClickPost feed (latest snapshot per AWB), forward shipments created in the 60 days that end 10
// days ago (so most have finished). Steps, in days: order → AWB created (order_date is a date only, so calendar days),
// AWB → pickup, pickup → first out-for-delivery, pickup → delivered. p50 / p90, groups with ≥ 50 shipments.
//   node --env-file=.env scripts/build-journey-norms.mjs   → knowledge/journey-norms.json (~0.6 GB billed once)
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getBQ } from '../lib/bigquery.js';

const here = dirname(fileURLToPath(import.meta.url));
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const to = addDays(today, -10), from = addDays(to, -59);
const T = s => `SAFE.PARSE_TIMESTAMP('%Y-%m-%d %H:%M:%S', SUBSTR(NULLIF(NULLIF(NULLIF(${s}, ''), 'None'), 'nan'), 1, 19))`;
const SQL = `
WITH s AS (
  SELECT courier_partner AS courier, INITCAP(TRIM(drop_state)) AS state,
    DATE(${T('order_date')}) AS od, ${T('created_at')} AS ca, ${T('pickup_date')} AS pu,
    ${T('out_for_delivery_1st_attempt')} AS ofd, ${T('delivery_date')} AS dl
  FROM \`frido-429506.Frido_BigQuery.Frido_Clickpost_partitioned_by_created\`
  WHERE partition_date BETWEEN @from AND @to AND (rvp_reason IS NULL OR rvp_reason IN ('', 'None', 'nan'))
    AND NOT REGEXP_CONTAINS(LOWER(courier_partner), r'reverse')
  QUALIFY ROW_NUMBER() OVER (PARTITION BY awb ORDER BY data_date DESC, latest_timestamp DESC) = 1
), d AS (
  SELECT courier, state,
    IF(od IS NOT NULL AND ca IS NOT NULL, DATE_DIFF(DATE(ca, 'Asia/Kolkata'), od, DAY), NULL) AS order_awb,
    IF(pu >= ca, TIMESTAMP_DIFF(pu, ca, MINUTE) / 1440, NULL) AS awb_pickup,
    IF(ofd >= pu, TIMESTAMP_DIFF(ofd, pu, MINUTE) / 1440, NULL) AS pickup_ofd,
    IF(dl >= pu, TIMESTAMP_DIFF(dl, pu, MINUTE) / 1440, NULL) AS pickup_delivered
  FROM s
)
SELECT courier, state, COUNT(*) AS n,
  APPROX_QUANTILES(order_awb, 10)[OFFSET(5)] AS order_awb_p50, APPROX_QUANTILES(order_awb, 10)[OFFSET(9)] AS order_awb_p90,
  APPROX_QUANTILES(awb_pickup, 10)[OFFSET(5)] AS awb_pickup_p50, APPROX_QUANTILES(awb_pickup, 10)[OFFSET(9)] AS awb_pickup_p90,
  APPROX_QUANTILES(pickup_ofd, 10)[OFFSET(5)] AS pickup_ofd_p50, APPROX_QUANTILES(pickup_ofd, 10)[OFFSET(9)] AS pickup_ofd_p90,
  APPROX_QUANTILES(pickup_delivered, 10)[OFFSET(5)] AS pickup_delivered_p50, APPROX_QUANTILES(pickup_delivered, 10)[OFFSET(9)] AS pickup_delivered_p90
FROM d GROUP BY GROUPING SETS ((courier, state), (courier))
HAVING COUNT(*) >= 50`;

const [job] = await getBQ().createQueryJob({ query: SQL, params: { from, to }, maximumBytesBilled: String(3 * 1024 ** 3) });
const [rows, , res] = await job.getQueryResults({ autoPaginate: false, maxResults: 5000 });
const r1 = v => (v == null ? null : Math.round(Number(v) * 10) / 10);
const STEPS = ['order_awb', 'awb_pickup', 'pickup_ofd', 'pickup_delivered'];
const out = { built: today, window: { from, to }, unit: 'days', steps: STEPS, courier: {}, lane: {} };
for (const r of rows) {
  if (!r.courier) continue;
  const v = { n: Number(r.n), ...Object.fromEntries(STEPS.flatMap(s => [[`${s}_p50`, r1(r[`${s}_p50`])], [`${s}_p90`, r1(r[`${s}_p90`])]])) };
  if (r.state == null) out.courier[r.courier] = v; else out.lane[`${r.courier}|${r.state}`] = v;
}
writeFileSync(join(here, '..', 'knowledge', 'journey-norms.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`journey norms: ${Object.keys(out.courier).length} couriers, ${Object.keys(out.lane).length} lanes, ${(Number(res?.totalBytesProcessed || 0) / 1e9).toFixed(2)} GB, window ${from}..${to}`);
process.exit(0);
