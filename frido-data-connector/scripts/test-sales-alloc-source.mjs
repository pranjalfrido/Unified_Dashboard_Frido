// Product source in the Sales Allocation lane (lib/salesAllocLane.js, 1 Jan 2027): the file's optional productSource column,
// the source filter and the partition All = Import + Domestic + In-house + Not mapped. Offline fixture in the file's real shape.
//   node scripts/test-sales-alloc-source.mjs
import { compactAllocFile, computeAllocation, allocationBreakdown, allocationAnswer, sourceTotals, parseSource, normalizeSource, sourceFromText } from '../lib/salesAllocLane.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ── source words (same mapping as src/productSource.js) ──
ok(parseSource('Import') === 'Import' && parseSource('IMPORT') === 'Import' && parseSource('in-house') === 'In-house' && parseSource('inhouse') === 'In-house', 'parseSource is case and hyphen tolerant');
ok(parseSource(undefined) === 'All' && parseSource('Not mapped') === 'All' && parseSource('x') === 'All', 'unknown / Not mapped is never a selectable source (All)');
ok(normalizeSource('Imported') === 'Import' && normalizeSource('') === null && normalizeSource('0') === null && normalizeSource('Not mapped') === null, 'normalizeSource: blank and odd values are Not mapped');
ok(sourceFromText('import sales allocation') === 'Import' && sourceFromText('sales allocation for imported products') === 'Import', 'import words');
ok(sourceFromText('domestic allocation') === 'Domestic' && sourceFromText('in house allocation') === 'In-house' && sourceFromText('inhouse allocation') === 'In-house', 'domestic / in-house words');
ok(sourceFromText('sales allocation') === null && sourceFromText('import duty allocation') === null && sourceFromText('import and domestic allocation') === null, 'no word / ambiguous = no source');

// ── fixture: 7-day default window 18–24 Dec (latest sales date 25 Dec) ──
const mk = withSource => {
  const cols = ['sku', 'category', 'subCategory', 'salesType', 'channel', 'channel2', 'facility', 'location', 'region', 'nearestWH', 'date', ...(withSource ? ['productSource'] : []), 'qty', 'rev'];
  const dict = {
    sku: ['FR-A', 'FR-B', 'FR-C', 'FR-D'], category: ['Orthotics'], subCategory: ['Posture Corrector'], salesType: ['B2C Order'], channel: ['S'], channel2: ['S'], facility: ['f'],
    location: ['PNQ', 'BLR'], region: ['West'], nearestWH: ['PNQ', 'BLR'], date: ['2026-12-20'],
    ...(withSource ? { productSource: ['Import', 'Domestic', 'In-house', 'Not mapped'] } : {}),
  };
  // sku cat sub type ch ch2 fac loc reg wh date [src] qty rev
  const row = (sku, src, qty, rev) => [sku, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...(withSource ? [src] : []), qty, rev];
  const data = [row(0, 0, 10, 1000), row(1, 1, 20, 2000), row(2, 2, 5, 500), row(3, 3, 7, 700), row(0, 0, 3, 300)];
  return { rawRowsCols: cols, rawRowsDict: dict, rawRowsData: data, asOf: '2026-12-25T10:00:00Z', dateRange: { start: '2026-12-01', end: '2026-12-25' }, lastSalesDate: '2026-12-25' };
};
const win = { start: '2026-12-18', end: '2026-12-24' };

// ── decode with the column ──
const f = compactAllocFile(mk(true));
ok(f && f.hasProductSource === true && f.dict.productSource.length === 4, 'decode with productSource column');
const all = computeAllocation(f, win), imp = computeAllocation(f, { ...win, productSource: 'Import' }), dom = computeAllocation(f, { ...win, productSource: 'domestic' }), inh = computeAllocation(f, { ...win, productSource: 'in-house' });
ok(all.units === 45, `All units 45 (got ${all.units})`);
ok(imp.units === 13 && dom.units === 20 && inh.units === 5, `Import 13 / Domestic 20 / In-house 5 (got ${imp.units}/${dom.units}/${inh.units})`);
const t = sourceTotals(f, win);
ok(t.All.units === t.Import.units + t.Domestic.units + t['In-house'].units + t['Not mapped'].units && t['Not mapped'].units === 7 && t.All.units === all.units, 'partition: All = Import + Domestic + In-house + Not mapped (Not mapped 7)');
ok(t.All.revenue === 4500 && imp.revenue === 1300, 'revenue follows the filter');
ok(computeAllocation(f, { ...win, productSource: 'Not mapped' }).units === all.units, 'Not mapped is not a filter value: treated as All');
const bd = allocationBreakdown(f, { ...win, productSource: 'Import' }, 'sku', 20);
ok(bd.units === 13 && bd.rows.length === 1 && bd.rows[0].name === 'FR-A', 'breakdown honours the source filter');

// ── decode without the column (a file written before 1 Jan 2027) ──
const g = compactAllocFile(mk(false));
ok(g && g.hasProductSource === false, 'decode without the column');
ok(computeAllocation(g, { ...win, productSource: 'Import' }).units === 45, 'no column: a source filter is ignored (all units), no crash');
ok(sourceTotals(g, win) === null, 'no column: no partition');

// ── the answer ──
const run = (text, file) => allocationAnswer({ period: null }, text, { load: async () => file });
const a1 = await run('import sales allocation', f);
ok(a1 && /13 units/.test(a1.text) && /Import products/.test(a1.text) && a1.meta.productSource === 'Import', `answer filtered to Import: ${a1?.text?.slice(0, 120)}`);
ok(/Import 13 · Domestic 20 · In-house 5 · Not mapped 7 .*45 in total/.test(a1.text), 'answer shows the partition line');
const a2 = await run('sales allocation', f);
ok(a2 && /45 units/.test(a2.text) && a2.meta.productSource === 'All' && !/Product source split/.test(a2.text), 'no source word = all sources, no split line');
const a3 = await run('import sales allocation', g);
ok(a3 && /45 units/.test(a3.text) && /not in the Sales Allocation file yet/.test(a3.text), 'file without the column: says so and shows all sources');

if (fails.length) { console.error(`FAILED ${fails.length}:\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`sales-alloc source: ${n} checks passed`);
