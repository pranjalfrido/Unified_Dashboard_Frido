// Re-vendor check: what the P&L bundle (vendor/pnl) answers, before vs after a rebuild.
//   PNL_FIXTURE_PUBLIC=<dir> node scripts/compare-pnl-vendor.mjs snapshot <out.json>
//       runs the CURRENT vendor/pnl bundle offline (scripts/fixtures/pnl-offline.mjs) on <dir>/pnl-data.json (MTD) and
//       <dir>/pnl-data-lastmonth.json (last month) for D2C / Amazon / Offline, every sub-view on "all", and saves the
//       channel KPIs plus every Financial View row. <dir> defaults to the repo's public/ folder.
//   node scripts/compare-pnl-vendor.mjs diff <old.json> <new.json> [out.md]
//       prints (and optionally writes) every channel KPI and the top 5 products per channel (by new gross) that differ.
// Run "snapshot" once with the old bundle, rebuild (npm run vendor:pnl), run "snapshot" again, then "diff".
import { writeFileSync, readFileSync } from 'fs';

const [mode, a, b, out] = process.argv.slice(2);
const TABS = [['shopify', 'D2C'], ['amazon', 'Amazon'], ['ebo', 'EBO'], ['offline', 'Offline']];
const KPI = ['gross', 'net', 'returnRev', 'units', 'cogs', 'cogsPct', 'gm', 'gmPct', 'snd', 'sndPct', 'cm1', 'cm1Pct', 'spend', 'spendPct', 'roas', 'cm2', 'cm2Pct'];
const ROW = ['gross', 'net', 'units', 'asp', 'returnPct', 'cogsPct', 'gmPct', 'sndPct', 'cm1', 'cm1Pct', 'spend', 'roas', 'cm2', 'cm2Pct'];

if (mode === 'snapshot') {
  await import('./fixtures/pnl-offline.mjs');
  const { loadSaved } = await import('./fixtures/pnl-offline.mjs');
  const { runPnl } = await import('../lib/pnlHeadless.js');
  const snap = { bundle: readFileSync(new URL('../vendor/pnl/SOURCE.txt', import.meta.url), 'utf8').split('\n')[0], periods: {} };
  for (const file of ['pnl-data', 'pnl-data-lastmonth']) {
    const data = loadSaved(file);
    const label = `${data.mtdStart}..${data.mtdEnd}`;
    snap.periods[label] = {};
    for (const [tab, name] of TABS) {
      const s = await runPnl({ tab, start: data.mtdStart, end: data.mtdEnd, data });
      snap.periods[label][name] = { kpi: Object.fromEntries(KPI.map(k => [k, s[k] ?? s.kpi?.[k] ?? null])), rows: (s.fvRows || []).map(r => ({ sc: r.sc, cat: r.cat, ...Object.fromEntries(ROW.map(k => [k, r[k] ?? null])) })) };
      console.log('ran', label, name);
    }
  }
  writeFileSync(a, JSON.stringify(snap, null, 1));
  console.log('saved', a);
  process.exit(0);
}

if (mode !== 'diff') { console.error('usage: snapshot <out.json> | diff <old.json> <new.json> [out.md]'); process.exit(2); }
const O = JSON.parse(readFileSync(a, 'utf8')), N = JSON.parse(readFileSync(b, 'utf8'));
const pct = k => /Pct$/.test(k);
const show = (k, v) => v == null ? '—' : k === 'roas' ? `${v.toFixed(2)}×` : pct(k) ? `${(+v).toFixed(1)}%` : k === 'units' ? Math.round(v).toLocaleString('en-IN') : k === 'asp' ? `₹${Math.round(v).toLocaleString('en-IN')}` : `₹${(v / 1e5).toFixed(2)} L`;
const same = (k, x, y) => (x == null && y == null) || (x != null && y != null && Math.abs(x - y) <= (pct(k) || k === 'roas' ? 0.05 : 1));
const lines = [`# P&L bundle re-vendor: old vs new`, '', `- old: ${O.bundle}`, `- new: ${N.bundle}`, '', 'Only values that differ are listed (₹ to the rupee; % and ROAS to 0.05). "new" = what the live page shows for the same saved payload.', ''];
let changed = 0;
for (const [period, chans] of Object.entries(N.periods)) {
  for (const [ch, n] of Object.entries(chans)) {
    const o = O.periods[period]?.[ch];
    lines.push(`## ${ch} · ${period}`, '');
    if (!o) { lines.push('_not in the old snapshot_', ''); continue; }
    const kd = KPI.filter(k => !same(k, o.kpi[k], n.kpi[k]));
    if (kd.length) { lines.push('| KPI | old | new |', '|---|---|---|', ...kd.map(k => `| ${k} | ${show(k, o.kpi[k])} | ${show(k, n.kpi[k])} |`), ''); changed += kd.length; }
    else lines.push('Channel KPIs: no change.', '');
    const top = [...n.rows].sort((x, y) => (y.gross || 0) - (x.gross || 0)).slice(0, 5);
    for (const r of top) {
      const or = o.rows.find(x => x.sc === r.sc && x.cat === r.cat);
      const rd = ROW.filter(k => !same(k, or?.[k], r[k]));
      if (!rd.length) { lines.push(`- **${r.sc}** (${r.cat}): no change`); continue; }
      changed += rd.length;
      lines.push(`- **${r.sc}** (${r.cat}): ${rd.map(k => `${k} ${show(k, or?.[k])} → ${show(k, r[k])}`).join('; ')}`);
    }
    lines.push('');
  }
}
lines.push(`Total differing values: ${changed}`);
const text = lines.join('\n');
console.log(text);
if (out) writeFileSync(out, text + '\n');
