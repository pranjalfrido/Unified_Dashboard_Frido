// P&L parity: NavAI's P&L lane answer vs the P&L page's own numbers (the page bundle run offline on the saved pnl-data files,
// scripts/fixtures/pnl-offline.mjs). Nov 2026 and Dec MTD (1-18 Dec, the pinned MTD file): D2C, Amazon and EBO channel totals,
// the 3 largest D2C products and the 2 largest D2C categories by gross, per period (25 Dec 2026: Dec MTD + EBO added after the
// re-vendor to 1f9d4fea). Prints a markdown table; exit 1 when any shown cell differs from the page.
//   node scripts/pnl-parity-nov.mjs [out.md]
import './fixtures/pnl-offline.mjs';
import { writeFileSync } from 'node:fs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlLaneAnswer } = await import('../lib/pnlLane.js');
const { formatRupees } = await import('../lib/format.js');
const { valuesOf, channelValues } = await import('../lib/pnlProduct.js');

const PERIODS = [{ S: '2026-11-01', E: '2026-11-30', words: 'Nov 2026', name: 'Nov' }, { S: '2026-12-01', E: '2026-12-18', words: 'this month', name: 'Dec MTD' }];
const cache = new Map();
async function getSummary(tab, start, end) {
  const k = `${tab}|${start}|${end}`;
  if (!cache.has(k)) { const data = savedPayload(start, end); cache.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' }))); }
  return cache.get(k);
}
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
const nov = (await getSummary('shopify', PERIODS[0].S, PERIODS[0].E)).summary;
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const now = new Date(process.env.PULSE_NOW);
const ask = q => pnlLaneAnswer(parseIntent(q, { now, history: [], names }), q, deps);
// first table row whose label starts with `label` (bold allowed): the cell in column `col` (0 = first value column)
const cell = (text, label, col = 0) => { const line = (text || '').split('\n').find(l => l.replace(/\*/g, '').startsWith(`| ${label}`)); return line ? (line.split(' | ').slice(1)[col] || '').replace(/[*|]/g, '').trim() || null : null; };

const R = n => n == null ? '—' : formatRupees(n), PC = n => n == null || !isFinite(n) ? '—' : `${n.toFixed(1)}%`;
// [label shown, row label in the answer, column, page value]; product / category cards: "CM1 %" rows, channel waterfall: "CM1" row % column
const LINES = [['Gross revenue', 'Gross revenue', 0, v => R(v.gross)], ['Net revenue', 'Net revenue', 0, v => R(v.net)], ['CM1 %', 'CM1', 1, v => PC(v.cm1Pct)], ['CM2 %', 'CM2', 1, v => PC(v.cm2Pct)]];
const pick = (text, row, col) => { const pc = cell(text, row + ' %', 0); return pc ?? cell(text, row, col); };
const top = (rows, n) => rows.slice().sort((a, b) => b.gross - a.gross).slice(0, n);

const cases = [];
for (const { S, E, words, name } of PERIODS) {
  const d2c = (await getSummary('shopify', S, E)).summary;
  const amz = (await getSummary('amazon', S, E)).summary;
  const ebo = (await getSummary('ebo', S, E)).summary;
  const byCat = {};
  for (const r of d2c.fvRows.filter(r => r.sc && r.cat)) (byCat[r.cat] ||= []).push(r);
  const cats = Object.entries(byCat).map(([cat, rows]) => ({ cat, gross: rows.reduce((s, r) => s + (r.gross || 0), 0) })).sort((a, b) => b.gross - a.gross).slice(0, 2);
  cases.push(
    { label: `${name} · D2C (channel)`, q: `D2C P&L for ${words}`, page: channelValues(d2c) },
    { label: `${name} · Amazon (channel)`, q: `Amazon P&L for ${words}`, page: channelValues(amz) },
    { label: `${name} · EBO (channel)`, q: `EBO P&L for ${words}`, page: channelValues(ebo) },
    ...top(d2c.fvRows.filter(r => r.sc), 3).map(r => ({ label: `${name} · D2C product · ${r.sc}`, q: `${r.sc} D2C P&L ${words}`, page: valuesOf([r]) })),
    ...cats.map(c => ({ label: `${name} · D2C category · ${c.cat}`, q: `${c.cat} category D2C P&L ${words}`, page: valuesOf(byCat[c.cat]) })),
  );
}

const out = ['| Scope | Metric | P&L page | NavAI | Match |', '|---|---|---|---|---|'];
let bad = 0, shown = 0;
for (const c of cases) {
  const r = await ask(c.q);
  for (const [label, row, col, f] of LINES) {
    const want = f(c.page), got = col ? pick(r?.text, row, col) : cell(r?.text, row, 0);
    const match = got == null ? 'not shown' : got === want ? 'yes' : 'NO';
    if (got != null) shown++;
    if (match === 'NO') bad++;
    out.push(`| ${c.label} | ${label} | ${want} | ${got ?? '—'} | ${match} |`);
  }
  if (process.argv.includes('--show')) console.log(`\n### ${c.q}\n${r?.text}`);
}
const md = out.join('\n') + `\n\n${shown} cells shown, ${bad} differ (saved files as of ${(await Promise.all(PERIODS.map(async p => `${p.name} ${(await getSummary('shopify', p.S, p.E)).asOf}`))).join(', ')}).\n`;
console.log(md);
const dest = process.argv.slice(2).find(a => !a.startsWith('--'));
if (dest) writeFileSync(dest, md);
process.exit(bad ? 1 : 0);
