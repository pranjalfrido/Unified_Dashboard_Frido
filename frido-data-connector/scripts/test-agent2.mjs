// Agent answer lift, batch 2 (lib/agent2.js, NAVAI_AGENT2=1) — golden cases from the 00205-wax QA run (1 Jan 2027).
// Offline: the pinned snapshot inputs (scripts/fixtures/pin.mjs), a synthetic daily sales grid, pure helpers. No BigQuery, no model.
//   node scripts/test-agent2.mjs
const { agent2On } = await import('../lib/agent2.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { PIN } = await import('./fixtures/pin.mjs');
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildGrid, sumRange, gridSql } = await import('../lib/salesGrid.js');
const { gridRatioAnswer } = await import('../lib/salesTotals.js');

let n = 0, bad = 0;
const ok = (c, m, extra = '') => { n++; if (c) console.log(`ok   ${m}`); else { bad++; console.log(`FAIL ${m}${extra ? ` — ${extra}` : ''}`); } };
const withSwitch = (on, fn) => { const was = process.env.NAVAI_AGENT2; if (on) process.env.NAVAI_AGENT2 = '1'; else delete process.env.NAVAI_AGENT2; try { return fn(); } finally { if (was == null) delete process.env.NAVAI_AGENT2; else process.env.NAVAI_AGENT2 = was; } };

// 0. switch
ok(agent2On({ NAVAI_AGENT2: '1' }) && !agent2On({}) && !agent2On({ NAVAI_AGENT2: '0' }), '0 switch: on only with NAVAI_AGENT2=1');

// ── 1. ASP / AOV per channel for any range from the grid (live: "not in snapshot: asp|d2c|2026-12-25..2026-12-31", 12 declines / 6 h) ──
const files = readFiles({ rev: PIN });
const NOW = new Date('2026-12-19T15:00:00Z');   // pinned files' day: MTD = 1–18 Dec
const snap = buildSnapshot(files, { builtAt: NOW.toISOString() });
// D2C ₹10 L / 100 orders / 120 units (110 ASP units: 10 free-gift units) a day; Flipkart ₹4 L / 40 / 50 (50); Amazon ₹5 L / 50 / 60
const rows = [];
for (let t = Date.parse('2026-11-01'); t <= Date.parse('2026-12-18'); t += 864e5) {
  const d = new Date(t).toISOString().slice(0, 10);
  rows.push({ date: d, Channel: 'Shopify', SubChannel: 'MyFrido', rev: 1e6, exc_rev: 9e5, orders: 100, units: 120, asp_units: 110 },
    { date: d, Channel: 'Flipkart', SubChannel: 'Flipkart', rev: 4e5, exc_rev: 3.6e5, orders: 40, units: 50, asp_units: 50 },
    { date: d, Channel: 'Amazon', SubChannel: 'Amazon Seller Central', rev: 5e5, exc_rev: 4.5e5, orders: 50, units: 60, asp_units: 60 });
}
const GRID = buildGrid(rows, { end: '2026-12-18', builtAt: NOW.toISOString() });
const OLD = buildGrid(rows.map(({ asp_units, ...r }) => r), { end: '2026-12-18', builtAt: NOW.toISOString() });
ok(/NOT LIKE '%COUP%' AND UPPER\(COALESCE\(MasterSKU,''\)\) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END\) AS asp_units/.test(gridSql('2026-12-01', '2026-12-02')), '1 grid SQL carries ASP units with the page\'s COUP / DFA rule (api/bq.js asp_qty)');
const s1 = sumRange(GRID, 'd2c', '2026-12-01', '2026-12-07');
ok(s1.aspUnits === 770 && s1.units === 840 && s1.aspKnown, '1 sumRange: ASP units summed apart from units', JSON.stringify(s1));
ok(!sumRange(OLD, 'd2c', '2026-12-01', '2026-12-07').aspKnown, '1 a grid built without the column says so (no guessed ASP)');
const FA = (q, g = GRID) => fastAnswer(snap, q, { now: NOW, grid: g });
withSwitch(true, () => {
  const a = FA('D2C ASP 1 to 7 Dec');
  ok(a.ok && a.grid && /^\*\*₹9.09 K\*\* · Average selling price \(ASP\) · D2C · /.test(a.text), '1 D2C ASP for a week = gross ÷ ASP units (₹70 L ÷ 770)', a.text || a.reason);
  ok(/coupon \/ free-gift units left out; 840 units in all/.test(a.text || ''), '1 the working line names the left-out units');
  const b = FA('Flipkart AOV 1 to 7 Dec');
  ok(b.ok && /^\*\*₹10.00 K\*\* · Average order value \(AOV\) · Flipkart/.test(b.text || ''), '1 Flipkart AOV for a week = gross ÷ orders', b.text || b.reason);
  for (const q of ['Amazon ASP 1 to 7 Dec', 'ASP 1 to 7 Dec', 'Blinkit AOV 1 to 7 Dec', 'Amazon AOV 1 to 7 Dec'])
    ok(!FA(q).ok, `1 not from the grid (scope differs from the page), agent answers: "${q}"`, FA(q).text);
  ok(!FA('D2C ASP 1 to 7 Dec', OLD).ok, '1 old grid (no ASP units): declines, never guesses');
  const c = FA('D2C ASP this month');
  ok(c.ok && !c.grid, '1 the page\'s own window still comes from the snapshot', c.key);
  ok(FA('D2C ASP 1 to 7 Dec', null).needsGrid, '1 no grid loaded yet: asks for the grid (the fast path loads it)');
});
withSwitch(false, () => {
  const a = FA('D2C ASP 1 to 7 Dec');
  ok(!a.ok && /^not in snapshot: asp\|d2c\|2026-12-01\.\.2026-12-07$/.test(a.reason), '1 switch off: today\'s decline, unchanged', a.reason);
});
const e = gridRatioAnswer({ metric: 'asp', scope: 'myntra', range: { start: '2026-12-01', end: '2026-12-07' }, grid: GRID });
ok(e.ok && e.empty && /No sales recorded/.test(e.text), '1 a channel with no rows in the range: says no sales, no ₹0 ASP');

console.log(`\n${n - bad}/${n} passed`);
if (bad) process.exit(1);
