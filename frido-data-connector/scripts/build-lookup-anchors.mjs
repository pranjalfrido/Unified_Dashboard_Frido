// Builds knowledge/lookup-anchors.json (24 Dec 2026): for every id SERIES (letters | digit count | first 3 digits | letter
// suffix, e.g. "MF|9|223|", "|11|773|", "SF|10|000|MFR"), the lowest and highest number seen on each day. Order numbers and
// most courier AWB numbers are issued in sequence, so an id maps to the day(s) it was created → the lookup reads only those
// partitions (lib/lookup/anchors.js). Series that are not sequential just give wide windows, which the lookup ignores.
// Read-only (bq CLI). Run before each connector deploy:  node scripts/build-lookup-anchors.mjs
//   orders: production.fact_all_platform_sales_report, OrderId + OrderDate, last 800 days   (~150 MB)
//   AWBs:   production.Clickpost_Shipment_Tracking_Report, awb + DATE(created_at)            (~140 MB)
import { execFileSync } from 'child_process';
import { writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'knowledge', 'lookup-anchors.json');
const KEY = (col, p) => `CONCAT(REGEXP_EXTRACT(${col}, r'^#?([A-Z]*)'), '|', CAST(LENGTH(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)')) AS STRING), '|',
  SUBSTR(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)'), 1, ${p}), '|', IFNULL(REGEXP_EXTRACT(${col}, r'^#?[A-Z]*\\d+([A-Z]*)$'), ''))`;
// digits of the number that name the series (3 for both; a 5-digit AWB key was tried 24 Dec and anchored fewer Bluedart AWBs)
export const PREFIX = { orders: 3, awbs: 3 };
const DIG = col => `REGEXP_EXTRACT(${col}, r'^#?[A-Z]*(\\d+)')`;
const SQL = {
  orders: `SELECT ${KEY('id', PREFIX.orders)} k, CAST(d AS STRING) d, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(1)] lo, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(49)] hi, COUNT(*) n
    FROM (SELECT DISTINCT UPPER(OrderId) id, OrderDate d FROM \`frido-429506.production.fact_all_platform_sales_report\`
          WHERE OrderDate >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 800 DAY) AND REGEXP_CONTAINS(UPPER(OrderId), r'^#?[A-Z]*\\d{4,}[A-Z]*$'))
    GROUP BY 1, 2`,
  awbs: `SELECT ${KEY('id', PREFIX.awbs)} k, CAST(d AS STRING) d, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(1)] lo, APPROX_QUANTILES(${DIG('id')}, 50)[OFFSET(49)] hi, COUNT(*) n
    FROM (SELECT DISTINCT UPPER(awb) id, DATE(created_at) d FROM \`frido-429506.production.Clickpost_Shipment_Tracking_Report\`
          WHERE created_at IS NOT NULL AND REGEXP_CONTAINS(UPPER(awb), r'^[A-Z]*\\d{6,}[A-Z]*$'))
    GROUP BY 1, 2`,
};

function run(sql) {
  const csv = execFileSync('bq', ['query', '--nouse_legacy_sql', '--format=csv', '--quiet', '--max_rows=2000000'],
    { input: sql, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, shell: process.platform === 'win32' });
  return csv.trim().split(/\r?\n/).slice(1).map(l => l.split(','));
}
const BASE = '2024-01-01';
const dayNo = iso => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${BASE}T00:00:00Z`)) / 864e5);
const doc = { prefix: PREFIX, built: new Date().toISOString().slice(0, 10), base: BASE, note: 'series → [[day since base, lowest, highest], …] (lib/lookup/anchors.js)' };
for (const kind of ['orders', 'awbs']) {
  const series = {};
  let rows = 0;
  for (const [k, d, lo, hi, n] of run(SQL[kind])) {
    if (!k || !lo || Number(n) < 2) continue;    // a series needs more than one id a day to mean anything
    (series[k] ||= []).push([dayNo(d), lo, hi]); rows++;
  }
  for (const k of Object.keys(series)) {
    series[k].sort((a, b) => a[0] - b[0]);
    if (series[k].length < 3) delete series[k];   // too few days to anchor anything
  }
  doc[kind] = series;
  console.log(`${kind}: ${Object.keys(series).length} series, ${rows} day rows`);
}
writeFileSync(out, JSON.stringify(doc));
console.log(`wrote ${out}`);
