// Shared date parser (lib/dateRange.js + lib/normalize.js), 24 Dec 2026: the WhatsApp brief's date cases — the dashboard chat
// uses the same parser. Today = 23 Dec 2026 IST (complete days end 22 Dec).
//   node scripts/test-dates-loose.mjs
import { resolveDateRange } from '../lib/dateRange.js';
import { normalizeText } from '../lib/normalize.js';

const now = new Date('2026-12-23T10:00:00+05:30');
let n = 0; const fails = [];
const eq = (q, kind, s, e) => {
  const r = resolveDateRange(q, now);
  const got = r ? `${r.kind} ${r.start}..${r.end}` : 'null';
  const want = `${kind} ${s}..${e}`;
  if (got === want) n++; else fails.push(`"${q}": got ${got}, want ${want}`);
};
// a month
eq('D2C sales nov 26', 'month', '2026-11-01', '2026-11-30');
eq("D2C sales Nov'26", 'month', '2026-11-01', '2026-11-30');
eq('D2C sales Nov 26', 'month', '2026-11-01', '2026-11-30');
eq('D2C sales november 2026', 'month', '2026-11-01', '2026-11-30');
eq('D2C sales oct 25', 'month', '2025-10-01', '2025-10-31');
eq('D2C P&L for nov', 'month', '2026-11-01', '2026-11-30');
// a day
eq('D2C sales 26 nov', 'day', '2026-11-26', '2026-11-26');
eq('D2C sales nov 26th', 'day', '2026-11-26', '2026-11-26');
eq('D2C sales on 26th', 'day', '2026-11-26', '2026-11-26');     // 26 Dec is in the future → 26 Nov
eq('D2C sales on 3rd', 'day', '2026-12-03', '2026-12-03');
eq('D2C sales nov 5', 'day', '2026-11-05', '2026-11-05');       // 5 is no year
eq('D2C sales 26/11', 'day', '2026-11-26', '2026-11-26');
eq('D2C sales 26/11/2025', 'day', '2025-11-26', '2025-11-26');
eq('D2C sales dec 30', 'day', '2026-12-30', '2026-12-30');      // 30 > this year (26) → a day (existing rule: the current month's day, even if still ahead)
// relative
eq('D2C sales last month', 'last_month', '2026-11-01', '2026-11-30');
eq('D2C sales this month', 'mtd', '2026-12-01', '2026-12-22');
eq('D2C sales MTD', 'mtd', '2026-12-01', '2026-12-22');
eq('D2C sales yesterday', 'yesterday', '2026-12-22', '2026-12-22');
eq('D2C sales last week', 'last_week', '2026-12-14', '2026-12-20');
// last N days = the last N complete days, today excluded (31 Dec 2026)
eq('D2C sales last 7 days', 'last_n_days', '2026-12-16', '2026-12-22');
eq('D2C sales last 30 days', 'last_n_days', '2026-11-23', '2026-12-22');
eq('D2C sales last 90 days', 'last_n_days', '2026-09-24', '2026-12-22');
eq('D2C sales Q3', 'qtd', '2026-10-01', '2026-12-22');
eq('D2C sales Q2', 'quarter', '2026-07-01', '2026-09-30');
eq('D2C sales FY26', 'fy', '2025-04-01', '2026-03-31');
eq('D2C sales FY 2025-26', 'fy', '2025-04-01', '2026-03-31');
eq('D2C sales FY27', 'ytd', '2026-04-01', '2026-12-22');
// Hinglish / typos
eq('pichle mahine ka D2C P&L', 'last_month', '2026-11-01', '2026-11-30');
eq('is mahine ki sales kitni hai', 'mtd', '2026-12-01', '2026-12-22');
eq('kal ki sales', 'yesterday', '2026-12-22', '2026-12-22');
eq('pichle hafte ka RTO', 'last_week', '2026-12-14', '2026-12-20');
eq('sles yesterdy', 'yesterday', '2026-12-22', '2026-12-22');
// existing behaviour kept
eq('Nov vs Oct D2C revenue', 'compare', '2026-11-01', '2026-11-30');
eq('1 to 15 Nov D2C sales', 'range', '2026-11-01', '2026-11-15');
// normalizeText keeps text it does not change (SKU codes keep their case)
const keep = 'FR-OPC-M1 stock in BLR';
if (normalizeText(keep) === keep) n++; else fails.push('normalizeText changed a plain question');
if (normalizeText('kitna stock hai PCP ka BLR mein') === 'how much stock posture corrector pro BLR') n++; else fails.push(`Hinglish stock: ${normalizeText('kitna stock hai PCP ka BLR mein')}`);
if (normalizeText('RTO kyu badha') === 'RTO why increased') n++; else fails.push(`Hinglish why: ${normalizeText('RTO kyu badha')}`);

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-dates-loose: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-dates-loose: ${n} checks passed`);
