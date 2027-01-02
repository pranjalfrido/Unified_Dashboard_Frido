// Returns % per channel from the Sales page (lib/channelReturns.js, 27 Dec 2026): the copy matches src/App.jsx, the numbers match
// the Overview's formula, the snapshot + fast lane answer "Myntra return %" from Sales (no P&L), the agent's page-metrics block
// lists every channel, and the ACCESS line tells a Sales user these are Sales numbers. Offline (fixtures only).
//   node scripts/test-channel-returns.mjs
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { channelReturns } from '../lib/channelReturns.js';
import { buildSnapshot, lookup } from '../lib/snapshot.js';
import { parseQuestion, fastAnswer } from '../lib/fastLane.js';
import { salesMetricsText } from '../lib/pageMetrics.js';
import { accessNote } from '../lib/permGate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ── 1. the copy is App.jsx's chReturnPctMap, line for line ──
const lib = readFileSync(path.join(here, '..', 'lib', 'channelReturns.js'), 'utf8').replace(/\r\n/g, '\n');
const block = lib.split('// ── copy of src/App.jsx (chReturnPctMap) ──')[1]?.split('// ── end of copy ──')[0] || '';
const copyLines = block.split('\n').map(l => l.trim()).filter(Boolean);
ok(copyLines.length >= 14, `copy block found (${copyLines.length} lines)`);
const appPath = path.join(here, '..', '..', 'src', 'App.jsx');
if (existsSync(appPath)) {
  const app = readFileSync(appPath, 'utf8').replace(/\r\n/g, '\n').split('\n').map(l => l.trim());
  const appSet = new Set(app);
  for (const l of copyLines) ok(appSet.has(l), `App.jsx still has: ${l.slice(0, 90)}`);
} else console.log('  (src/App.jsx not found: drift check skipped)');

// ── 2. the numbers ──
const now = new Date('2026-12-26T02:00:00Z');   // 07:30 IST: "this month" = 1–25 Dec
const data = {
  totalRev: 6000, mtdStart: '2026-12-01', mtdEnd: '2026-12-25', asOf: '2026-12-26T01:30:00Z',
  shopify: { resolvedDailySKU: [{ gross: 1000, totalReturnRev: 200, subChannel: 'myfrido' }, { gross: 500, totalReturnRev: 500, subChannel: 'shopify international' }] },
  amzSC: { resolvedDailySKU: [{ gross: 800, totalReturnRev: 40 }] }, amzVC: { resolvedDailySKU: [{ gross: 200, totalReturnRev: 10 }] },
  myntra: { resolvedAgg: { n: 3, gross: 1000, totalReturnRev: 334 } },   // the staged 'fast' phase: sums only
  flipkart: { resolvedDailySKU: [] },                                    // no rows, no sums: no number
  chMap: { offline_sales: { rev: 2000, returnRev: 100 }, Myntra: { rev: 1000 } },
};
const cr = channelReturns(data);
ok(Math.abs(cr.d2c.pct - 20) < 1e-9 && cr.d2c.returnRev === 200 && cr.d2c.gross === 1000, `D2C excludes International: ${JSON.stringify(cr.d2c)}`);
ok(Math.abs(cr.amazon.pct - 5) < 1e-9 && cr.amazon.returnRev === 50, `Amazon = SC + VC rows: ${JSON.stringify(cr.amazon)}`);
ok(Math.abs(cr.myntra.pct - 33.4) < 1e-9 && cr.myntra.returnRev === 334, `Myntra from the staged sums: ${JSON.stringify(cr.myntra)}`);
ok(Math.abs(cr.offline.pct - 5) < 1e-9 && cr.offline.returnRev === 100, `Offline = credit notes ÷ gross: ${JSON.stringify(cr.offline)}`);
ok(!('flipkart' in cr) && !('blinkit' in cr), 'no rows → no number (never 0 made up)');

// ── 3. snapshot + fast lane ──
const snap = buildSnapshot({ 'pnl-data': data });
const e = lookup(snap, 'returns_pct', 'myntra', '2026-12-01', '2026-12-25');
ok(e?.v === 33.4 && e.amount === 334 && e.source === 'pnl-data', `snapshot entry: ${JSON.stringify(e)}`);
const all = lookup(snap, 'returns_pct', 'all', '2026-12-01', '2026-12-25');
ok(all?.rows?.[0]?.[0] === 'Myntra' && all.rowHead.join('|') === 'Channel|Returns %|Amount', `all-channel table: ${JSON.stringify(all?.rows)}`);
const p1 = parseQuestion('Myntra return %', now);
ok(p1.metric === 'returns_pct' && p1.scope === 'myntra' && p1.defaulted && p1.range?.start === '2026-12-01', `parse "Myntra return %": ${JSON.stringify(p1)}`);
ok(parseQuestion('return %', now).metric === 'return_pct_d2c', 'plain "return %" stays the D2C Return Analysis metric');
ok(parseQuestion('D2C return % last month', now).metric === (process.env.NAVAI_HOTFIX_LISTS === '1' ? 'returns_pct' : 'return_pct_d2c'), 'D2C return % stays on Return Analysis (hotfix on: the Overview / Sales channel figure, test-hotfix-channel-returns)');
const p2 = parseQuestion('Amazon returns % last month', now);
ok(p2.metric === 'returns_pct' && p2.scope === 'amazon' && p2.range?.kind === 'last_month' && !p2.defaulted, `parse Amazon last month: ${JSON.stringify(p2)}`);
const p3 = parseQuestion('return % by channel', now);
ok(p3.metric === 'returns_pct' && p3.scope === 'all' && p3.breakdown === 'channel', `parse by channel: ${JSON.stringify(p3)}`);
ok(parseQuestion('Flipkart return rate', now).scope === 'flipkart', 'return rate + a channel');
const a1 = fastAnswer(snap, 'Myntra return %', { now });
ok(a1.ok && /\*\*₹334\*\* \(33\.40% of revenue\)/.test(a1.text) && /· Myntra · 1–25 Dec 2026/.test(a1.text), `answer: ${a1.text || a1.reason}`);
ok(a1.ok && /Sales → channel tab \(Returns %\)/.test(a1.text) && !/P&L/.test(a1.text), 'source is the Sales page, never the P&L');
ok(a1.ok && /No period named: this is this month so far/.test(a1.text), 'says the period was defaulted');
const a3 = fastAnswer(snap, 'return % by channel', { now });
ok(a3.ok && /\| Myntra \| 33\.40% \| ₹334 \|/.test(a3.text) && /\| Offline \| 5\.00% \| ₹100 \|/.test(a3.text), `by-channel table: ${a3.text || a3.reason}`);

// ── 4. the agent's page metrics + the ACCESS line ──
const pm = salesMetricsText(data, new Set());
ok(/returns_pct Myntra\t33\.4%\treturned_rs 334/.test(pm) && /A Sales question, no P&L tab needed/.test(pm), `page metrics list Returns % per channel: ${pm}`);
const salesUser = { email: 's@x', access: { isAdmin: false, tabs: ['ask', 'sales:all', 'sales:myntra', 'inventory'] } };
ok(/answer those from Sales; only margins, COGS, SnD, CM1 \/ CM2, ad spend and ROAS need the P&L/.test(accessNote(salesUser)), 'ACCESS line: Sales metrics are answered from Sales');
const invUser = { email: 'i@x', access: { isAdmin: false, tabs: ['ask', 'inventory'] } };
ok(!/answer those from Sales/.test(accessNote(invUser)), 'no Sales sentence for a person without Sales');

if (fails.length) { console.error(`test-channel-returns: ${fails.length} FAILED\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-channel-returns: ${n} checks passed`);
