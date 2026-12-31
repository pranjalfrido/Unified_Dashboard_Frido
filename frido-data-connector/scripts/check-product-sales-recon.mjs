// Reconciliation (manual, read-only BigQuery; never part of the automated suite): the product sales lane's query
// (lib/productSales.js, every product, allItems) summed per channel must equal the daily sales grid (lib/salesGrid.js gridSql)
// for the same days, to the rupee and the unit. Run from the main repo's frido-data-connector folder:
//   node --env-file=.env <worktree>/frido-data-connector/scripts/check-product-sales-recon.mjs 2026-12-01 2026-12-15
import { getBQ, typedParams } from '../lib/bigquery.js';
import { productSalesSql, aggregate } from '../lib/productSales.js';
import { gridSql, buildGrid, byScope } from '../lib/salesGrid.js';
import { channelLabel } from '../lib/channels.js';

const [start = '2026-12-01', end = '2026-12-15'] = process.argv.slice(2);
const bq = getBQ();
const sql = productSalesSql({ cur: { start, end }, prev: null, allItems: true });
const [rows] = await bq.query({ query: sql.query, params: typedParams(sql.params, { cs: 'DATE', ce: 'DATE', ps: 'DATE', pe: 'DATE' }), types: sql.types, useLegacySql: false, maximumBytesBilled: '3000000000' });
const agg = aggregate(rows.map(r => ({ ...r, units: Number(r.units), rev: Number(r.rev), exc: Number(r.exc), orders: Number(r.orders), gd: Number(r.gd), gi: Number(r.gi) })));
const [gRows] = await bq.query({ query: gridSql(start, end), useLegacySql: false, maximumBytesBilled: '3000000000' });
const grid = buildGrid(gRows, { start, end });
let bad = 0;
console.log(`Product lane vs daily sales grid, ${start} → ${end}`);
for (const [scope, g] of byScope(grid, start, end)) {
  const p = agg.cur.byScope.get(scope) || { units: 0, rev: 0, exc: 0 };
  const ok = Math.abs(p.rev - g[0]) < 1 && Math.abs(p.exc - g[1]) < 1 && Math.abs(p.units - g[3]) < 0.5;
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'DIFF'} ${channelLabel(scope).padEnd(14)} units ${p.units} vs ${g[3]} · gross ₹${Math.round(p.rev)} vs ₹${Math.round(g[0])} · ex GST ₹${Math.round(p.exc)} vs ₹${Math.round(g[1])}`);
}
const extra = [...agg.cur.byScope.keys()].filter(s => !byScope(grid, start, end).some(([x]) => x === s));
for (const s of extra) { bad++; console.log(`DIFF ${s} only in the product lane`); }
console.log(bad ? `${bad} channel(s) differ` : 'every channel matches');
process.exit(bad ? 1 : 0);
