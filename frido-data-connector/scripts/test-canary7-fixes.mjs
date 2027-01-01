// Live 00119-lep (Phase 2 + NAVAI_STREAM=1, 21 Dec 2026) fixes, from Suraj's phone test "why did D2C revenue change last week":
//   1. products under the wrong category: "Orthotics Heel Protector" listed under Footwear and "Orthopaedic Heating Belt
//      (FR-IMP-EHP1)" under Orthotics; the P&L / product master has Orthotics and Personal Care. period_compare now lists each
//      category's own products, and the answer check moves a product to its own category's bullet.
//   2. weekend sentences: "flat weekend the prior week (Mon 7 Dec … spike day)" cited a Monday. period_compare has a Sat/Sun
//      table and sentence; a weekend sentence that cites a weekday is replaced by it.
//   3. the chat_timing line says whether the reply was streamed, how many status lines went out and when the first did.
// Runs on the committed data files (public/pnl-data*.json); no network.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { captureSalesDaily, periodCompare, categoryProductFix, weekendFix, _resetSalesDaily } from '../lib/periodCompare.js';
import { startReply } from '../lib/progress.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url));
const pub = f => join(here, '..', '..', 'public', `${f}.json`);

// ── a small store: one week vs the week before, three categories ───────────────────────────────────────────────────────
const rowsOf = (date, list) => list.map(([sku, category, subCategory, gross, units]) => ({ date, sku, subChannel: 'myfrido', category, subCategory, gross, units, totalReturnRev: 0 }));
const days = [];
for (let i = 0; i < 14; i++) days.push(new Date(Date.UTC(2026, 11, 7 + i)).toISOString().slice(0, 10)); // Mon 7 – Sun 20 Dec
const SKUS = [
  ['FR-OHP-BK-L1', 'Orthotics', 'Orthotics Heel Protector'],
  ['FR-PC-1', 'Orthotics', 'Orthotics Posture Corrector'],
  ['FR-IMP-EHP1', 'Personal Care', 'Orthopaedic Heating Belt'],
  ['FR-SL-1', 'Footwear', 'Cloud Comfort Arch Support Slippers'],
  ['FR-NP-1', 'Pillows', 'Travel Neck Pillow'],
];
const sku = [], daily = [];
days.forEach((d, i) => {
  const w = i >= 7 ? 1 : 0;           // second week = current
  const wkend = [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
  const list = SKUS.map(([s, c, sc], k) => [s, c, sc, (1000 + 300 * k) * (w ? (k === 2 ? 9 : 0.8) : 1) * (wkend ? 1.4 : 1) * (i === 0 ? 2 : 1), 10 + k]);
  sku.push(...rowsOf(d, list));
  daily.push({ date: d, rev: list.reduce((t, r) => t + r[3], 0), excRev: 0, orders: 50, units: list.reduce((t, r) => t + r[4], 0) });
});
_resetSalesDaily();
captureSalesDaily('pnl-data', { mtdStart: '2026-12-01', mtdEnd: '2026-12-20', shopify: { daily: daily.map(r => ({ ...r })), resolvedDailySKU: sku }, dailyArr: [], ads: { daily: [] } });
const pc = periodCompare({ scope: 'd2c', current: { start: '2026-12-14', end: '2026-12-20' }, previous: { start: '2026-12-07', end: '2026-12-13' } });
ok(pc.ok, pc.text);
const T = pc.text;

// ── 1a. the compare text names each product's category ─────────────────────────────────────────────────────────────────
ok(/== products inside each category/.test(T), 'products-inside block');
const block = T.split('== products inside each category')[1].split('\n\n')[0].split('\n').slice(2);
for (const l of block) {
  const [c, sc] = l.split('\t');
  eq(SKUS.find(x => x[2] === sc)?.[1], c, `"${sc}" listed under its own category`);
}
ok(/sub_category\tcurrent[^\n]*\tcategory\n/.test(T), 'sub-category table has a category column');
ok(/\nFR-IMP-EHP1\tOrthopaedic Heating Belt\t[^\n]*\tPersonal Care(\n|$)/.test(T), 'SKU table: FR-IMP-EHP1 is Personal Care');
ok(/never list a product under another category/.test(T), 'WRITE rule for categories');

// ── 1b. the answer check, on the phone answer's shape ──────────────────────────────────────────────────────────────────
const phone = [
  '**Why D2C revenue changed last week**',
  '- **Footwear** −₹2.1 K: Cloud Comfort Arch Support Slippers −₹2.1 K, Orthotics Heel Protector −₹1.4 K (70 vs 77 units).',
  '- **Orthotics** +₹1.0 K: Orthotics Posture Corrector −₹1.8 K; Orthopaedic Heating Belt (FR-IMP-EHP1) +₹62.0 K.',
  '- **Pillows** −₹3.1 K',
  '  - Travel Neck Pillow −₹3.1 K',
].join('\n');
const fixed = categoryProductFix(phone, [T]);
const lineOf = (txt, label) => txt.split('\n').find(l => l.includes(`**${label}**`)) || '';
ok(!/Heel Protector/.test(lineOf(fixed, 'Footwear')), `Heel Protector left Footwear:\n${fixed}`);
ok(/Orthotics Heel Protector −₹1\.4 K \(70 vs 77 units\)/.test(lineOf(fixed, 'Orthotics')), `Heel Protector joined Orthotics with its numbers:\n${fixed}`);
ok(!/Heating Belt/.test(lineOf(fixed, 'Orthotics')), 'Heating Belt left Orthotics');
eq((fixed.match(/Heating Belt/g) || []).length, 1, `Heating Belt appears once (name + SKU move together):\n${fixed}`);
ok(/^- \*\*Personal Care\*\*: Orthopaedic Heating Belt \(FR-IMP-EHP1\) \+₹62\.0 K$/m.test(fixed), `new Personal Care bullet:\n${fixed}`);
ok(/Cloud Comfort Arch Support Slippers −₹2\.1 K\.$/m.test(lineOf(fixed, 'Footwear')), `Footwear keeps its own product and full stop:\n${fixed}`);
ok(/^  - Travel Neck Pillow −₹3\.1 K$/m.test(fixed), 'a right sub-bullet stays');
eq(categoryProductFix(fixed, [T]), fixed, 'idempotent');

// a sub-bullet under the wrong parent moves under its own category's bullet
const sub = ['- **Pillows** −₹3.1 K', '  - Travel Neck Pillow −₹3.1 K', '  - Orthotics Posture Corrector −₹1.8 K', '- **Orthotics** +₹1.0 K', '  - Orthotics Heel Protector −₹1.4 K'].join('\n');
eq(categoryProductFix(sub, [T]), ['- **Pillows** −₹3.1 K', '  - Travel Neck Pillow −₹3.1 K', '- **Orthotics** +₹1.0 K', '  - Orthotics Heel Protector −₹1.4 K', '  - Orthotics Posture Corrector −₹1.8 K'].join('\n'), 'sub-bullet moved to its category');
// left alone: two categories in one label, a product as the label, right placements, no compare in the tool texts
const two = '- **Footwear and Orthotics** fell: Orthotics Heel Protector −₹1.4 K, Cloud Comfort Arch Support Slippers −₹2.1 K.';
eq(categoryProductFix(two, [T]), two, 'two categories in the label: unchanged');
const prodLabel = '- **Orthotics Heel Protector** −₹1.4 K: units 77 → 70.';
eq(categoryProductFix(prodLabel, [T]), prodLabel, 'a product as the label: unchanged');
const right = '- **Orthotics** +₹1.0 K: Orthotics Posture Corrector −₹1.8 K, Orthotics Heel Protector −₹1.4 K.';
eq(categoryProductFix(right, [T]), right, 'right placements: unchanged');
eq(categoryProductFix(phone, ['dashboard_api → …']), phone, 'no period_compare: unchanged');

// ── 2. weekends ───────────────────────────────────────────────────────────────────────────────────────────────────────
const ws = /^weekend_sentence\t(.+)$/m.exec(T)?.[1];
ok(ws && /^Weekend \(Sat 19–Sun 20 Dec\) ₹[\d.]+ K vs the previous weekend \(Sat 12–Sun 13 Dec\) ₹[\d.]+ K, [+−][\d.]+%\.$/.test(ws), ws);
const sumOf = ds => daily.filter(r => ds.includes(r.date)).reduce((t, r) => t + r.rev, 0);
const raw = [...T.split('== weekends')[1].matchAll(/^(current|previous)\t[^\t]+\t[^\t]*\(raw (\d+)\)/gm)].map(m => Number(m[2]));
eq(raw[0], Math.round(sumOf(['2026-12-19', '2026-12-20'])), 'current weekend = Sat + Sun');
eq(raw[1], Math.round(sumOf(['2026-12-12', '2026-12-13'])), 'previous weekend = Sat + Sun');
const wk = '- **Daily:** Sat 19 Dec was the high. Sales rose against a flat weekend the prior week (Mon 7 Dec … spike day).';
eq(weekendFix(wk, [T]), `- **Daily:** Sat 19 Dec was the high. ${ws}`, 'weekday cited as weekend → computed weekend sentence');
eq(weekendFix('- Flat weekend the prior week (7 Dec was the spike).', [T]), `- ${ws}`, 'a bare date that is a Monday counts too');
const good = '- The weekend (Sat 19–Sun 20 Dec) beat Sat 12–Sun 13 Dec.';
eq(weekendFix(good, [T]), good, 'Sat/Sun vs Sat/Sun: unchanged');
const wkday = '- Weekdays carried the week (Mon 14 Dec highest); the weekend was flat.';
eq(weekendFix(wkday, [T]), wkday, 'a sentence about weekdays: unchanged');
eq(weekendFix(`${wk}\n- Another flat weekend vs Fri 11 Dec.`, [T]).split(ws).length - 1, 1, 'the weekend sentence is written once');
eq(weekendFix(wk, ['dashboard_api → …']), wk, 'no period_compare: unchanged');

// ── 1+2 on the committed data files (the real category master) ───────────────────────────────────────────────────────
if (existsSync(pub('pnl-data')) && existsSync(pub('pnl-data-lastmonth'))) {
  _resetSalesDaily();
  const files = {};
  for (const f of ['pnl-data-lastmonth', 'pnl-data']) { files[f] = JSON.parse(readFileSync(pub(f), 'utf8')); captureSalesDaily(f, files[f]); }
  const master = new Map();
  for (const f of Object.values(files)) for (const r of f.shopify.resolvedDailySKU || []) if (r.subCategory && !master.has(r.subCategory)) master.set(r.subCategory, r.category);
  const R = periodCompare({ scope: 'd2c', current: { start: '2026-12-07', end: '2026-12-13' }, previous: { start: '2026-11-30', end: '2026-12-06' } });
  ok(R.ok, R.text);
  const rows = R.text.split('== products inside each category')[1].split('\n\n')[0].split('\n').slice(2);
  ok(rows.length >= 12, `products block has rows (${rows.length})`);
  for (const l of rows) { const [c, sc] = l.split('\t'); eq(master.get(sc), c, `${sc} → ${c}`); }
  ok(/^current\tSat 12–Sun 13 Dec\t/m.test(R.text) && /^previous\tSat 5–Sun 6 Dec\t/m.test(R.text), 'weekend rows are Sat/Sun of each week');
  const real = '- **Footwear** −₹1.23 Cr: Cloud Comfort Arch Support Slippers −₹30.24 L, Orthotics Heel Protector −₹8.62 L.\n- **Orthotics** −₹1.01 Cr: Orthotics Posture Corrector −₹51.56 L.';
  const rf = categoryProductFix(real, [R.text]);
  ok(/\*\*Orthotics\*\*[^\n]*Orthotics Heel Protector −₹8\.62 L/.test(rf) && !/\*\*Footwear\*\*[^\n]*Heel Protector/.test(rf), rf);
  _resetSalesDaily();
} else {
  console.log('(committed pnl-data files not found: real-data checks skipped)');
}

// ── 3. stream facts for the timing line ───────────────────────────────────────────────────────────────────────────────
const fakeRes = () => { const r = { chunks: [], writableEnded: false, writeHead() {}, flushHeaders() {}, on() {}, write(c) { r.chunks.push(c); }, end(c) { if (c) r.chunks.push(c); r.writableEnded = true; } }; return r; };
{
  const res = fakeRes();
  const out = startReply(res, { stream: true, heartbeatMs: 1e9, t0: Date.now() - 50 });
  const done = out.status('Understanding the question');
  done();
  out.status('Reading sales')();
  const x = out.timingExtra();
  eq(x.stream, true, 'stream flag');
  eq(x.status_lines, 4, 'status lines counted (start + done each)');
  ok(x.first_byte_ms >= 50 && x.first_byte_ms < 1000, `first status line time (${x.first_byte_ms} ms)`);
  out.send(200, { text: 'ok' });
  ok(res.chunks.at(-1).includes('"type":"answer"'), 'answer line last');
}
{
  const out = startReply(fakeRes(), { stream: false });
  out.status('x')();
  assert.deepEqual(out.timingExtra(), { stream: false }); n++;
}
const server = readFileSync(join(here, '..', 'server.js'), 'utf8');
ok(/categoryProductFix\(finalText, toolTexts\)[^\n]*answer_fix_category_product/.test(server), 'server runs the category check');
ok(/weekendFix\(finalText, toolTexts\)[^\n]*answer_fix_weekend/.test(server), 'server runs the weekend check');
// fast lane, P&L lane (22 Dec 2026), cost per unit (23 Dec 2026), record lookups (24 Dec 2026), purchase cost (25 Dec 2026), permission gate (26 Dec 2026), liquidation flow, agent, product sales (31 Dec 2026), month start (1 Jan 2027)
eq((server.match(/\.\.\.out\.timingExtra\(\)/g) || []).length, 12, 'every T.finish carries the stream facts');

console.log(`test-canary7-fixes: ${n} checks passed`);
