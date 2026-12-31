// Builds the golden fixture of scripts/test-product-windows.mjs (manual, read-only BigQuery; never part of the suite):
// the windows query (lib/productWindows.js windowsSql) for one product over a lookback, the daily sales grid rows for the same
// days (+ 7 before, for the not-posted rule), the Ads page file's rows for the product's sub-category and the warehouse stock
// rows (stockSql). Run from the main repo's frido-data-connector folder:
//   node --env-file=.env <worktree>/frido-data-connector/scripts/build-window-fixture.mjs "Nasal Strips" 2026-07-04 2026-12-30 <ads-data.json> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { getBQ, typedParams } from '../lib/bigquery.js';
import { windowsSql, stockSql, STOCK_START } from '../lib/productWindows.js';
import { gridSql } from '../lib/salesGrid.js';

const [sub, start, end, adsFile, outFile] = process.argv.slice(2);
const bq = getBQ();
const run = async (q, label) => {
  const opts = { query: q.query, params: q.params ? typedParams(q.params, { s: 'DATE', e: 'DATE' }) : undefined, types: q.types, useLegacySql: false, maximumBytesBilled: '3000000000' };
  const [job] = await bq.createQueryJob({ ...opts, dryRun: true });
  console.log(`${label}: dry run ${(Number(job.metadata.statistics.totalBytesProcessed) / 1e6).toFixed(1)} MB`);
  const t = Date.now(); const [rows] = await bq.query(opts); console.log(`${label}: ${rows.length} rows in ${Date.now() - t} ms`);
  return rows;
};
const items = [{ key: `sub:${sub}`, label: sub, kind: 'sub', skus: [] }];
const rows = (await run(windowsSql({ start, end, items }), 'windows')).map(r => ({ d: r.d, Channel: r.Channel, SubChannel: r.SubChannel, item: r.item, MasterSKU: r.MasterSKU, units: Number(r.units), rev: Number(r.rev) }));
const g0 = new Date(Date.parse(`${start}T00:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
const grid = (await run({ query: gridSql(g0, end) }, 'grid')).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v?.value ?? (typeof v === 'object' && v != null && 'toNumber' in v ? Number(v) : v)])));
const skus = [...new Set(rows.map(r => r.MasterSKU).filter(Boolean))];
const s0 = start > STOCK_START ? start : STOCK_START;
const stock = (await run(stockSql({ start: s0, end, skus }), 'stock')).map(r => ({ d: r.d, master_sku: r.master_sku, rtd: Number(r.rtd) }));
const adsJson = JSON.parse(readFileSync(adsFile, 'utf8'));
const ads = { start: adsJson.rollingStart, end: adsJson.rollingEnd, rows: (adsJson.ads.adsDailyByCategory || []).filter(r => r.subCategory === sub) };
writeFileSync(outFile, JSON.stringify({ sub, start, end, built: new Date().toISOString(), rows, grid, stock, ads }));
console.log(`saved ${outFile}: ${rows.length} sales rows, ${grid.length} grid rows, ${stock.length} stock rows, ${ads.rows.length} ad rows (${ads.start}..${ads.end})`);
process.exit(0);
