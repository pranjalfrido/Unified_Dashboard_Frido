// Parity: NavAI's purchase-cost numbers (lib/purchaseCost.js) vs the P&L → Product Cost Analysis page's own month rows, for
// 2 products × 3 months (default Travel Neck Pillow + Orthotics Posture Corrector Pro, Oct–Dec 2026). READ-ONLY: Supabase
// purchase ledgers + the BigQuery Tally-name mapping / item master (~60 MB, cached). Run from the connector folder:
//   node --env-file=.env scripts/pc-parity.mjs ["Product A" "Product B"] [--months 2026-10,2026-11,2026-12]
// Exit 1 on any mismatch. Dec has no purchase data until it is uploaded (both sides then show nothing for it).
import { getBQ } from '../lib/bigquery.js';
import { queryParams } from '../lib/supabase.js';
import { loadPurchaseData, parityRows } from '../lib/purchaseCost.js';
const args = process.argv.slice(2);
const mi = args.indexOf('--months');
const months = mi >= 0 ? args.splice(mi, 2)[1].split(',') : ['2026-10', '2026-11', '2026-12'];
const subs = args.length ? args : ['Travel Neck Pillow', 'Orthotics Posture Corrector Pro'];
const bq = async sql => (await getBQ().query({ query: sql, maximumBytesBilled: '500000000' }))[0];
const pc = await import('../vendor/pc/pc-bundle.mjs');
const data = await loadPurchaseData({ pg: sql => queryParams(sql, []), bq, bundle: async () => pc });
const items = await bq(pc.BQ_SQL.items);
const products = subs.map(s => ({ sub: s, keys: items.filter(r => String(r.sub_category || '').toLowerCase() === s.toLowerCase()).map(r => r.sku_key) }));
for (const p of products) if (!p.keys.length) { console.log(`FAIL no SKUs for ${p.sub}`); process.exit(1); }
const rows = parityRows(data, products, months);
const f = n => (n == null ? '—' : n.toFixed(2));
for (const r of rows) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.sub} · ${r.month} · ${r.src}: NavAI qty ${r.navai.qty} value ${f(r.navai.value)} rate ${f(r.navai.rate)} | page qty ${r.page.qty} value ${f(r.page.value)} rate ${f(r.page.rate)}`);
for (const p of products) for (const m of months) if (!rows.some(r => r.sub === p.sub && r.month === m)) console.log(`ok   ${p.sub} · ${m}: no purchases on either side (ledger to ${data.dom.lastDataDate})`);
const bad = rows.filter(r => !r.ok).length;
console.log(bad ? `\n${bad} mismatch(es)` : `\nPurchase cost parity: ${rows.length} product-month rows match the page`);
process.exit(bad ? 1 : 0);
