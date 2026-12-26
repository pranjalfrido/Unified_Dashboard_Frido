// One-off (read-only): the daily sales grid rows for 1 Nov – 23 Dec 2026, saved as an offline fixture for the per-channel
// parity test (scripts/test-grid-parity.mjs). Aggregated date × channel × sub-channel totals only (no order or customer data).
//   GCP_SA_KEY_FILE=<key path> node scripts/build-grid-fixture.mjs [--dry]
import { writeFileSync } from 'fs';
import { getBQ } from '../lib/bigquery.js';
import { gridSql, GRID_MAX_BYTES } from '../lib/salesGrid.js';
const [start, end] = ['2026-11-01', '2026-12-23'];
const dry = process.argv.includes('--dry');
const [job] = await getBQ().createQueryJob({ query: gridSql(start, end), useLegacySql: false, dryRun: dry, maximumBytesBilled: GRID_MAX_BYTES });
if (dry) { console.log(`dry run: ${(Number(job.metadata.statistics.totalBytesProcessed) / 1e9).toFixed(2)} GB`); process.exit(0); }
const [rows] = await job.getQueryResults();
const out = rows.map(r => ({ date: r.date, Channel: r.Channel, SubChannel: r.SubChannel, rev: Number(r.rev), exc_rev: Number(r.exc_rev), orders: Number(r.orders), units: Number(r.units) }))
  .sort((a, b) => a.date.localeCompare(b.date) || String(a.Channel).localeCompare(String(b.Channel)) || String(a.SubChannel).localeCompare(String(b.SubChannel)));
writeFileSync(new URL('./fixtures/sales-grid-nov-dec-2026.json', import.meta.url), JSON.stringify({ start, end, builtAt: new Date().toISOString(), rows: out }));
console.log(`rows ${out.length}, channels ${[...new Set(out.map(r => r.Channel))].join(', ')}`);
