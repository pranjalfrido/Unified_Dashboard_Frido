// Answer labels (lib/answerLabel.js, NAVAI_LABELS=1; Track B item 29): "Verified · matches <page>" for code lanes (page = the
// answer's own Source line, else the lane's page), "Analysis · <method>" for agent / flow answers, nothing on refusals. Flag off
// (default): every answer byte-identical. Unit checks + the REAL /chat and /whatsapp/preview (offline harness).
//   node scripts/test-answer-labels.mjs
import { labelsOn, sourcePage, answerLabel, withLabel, LABEL_LINE } from '../lib/answerLabel.js';
import { toWhatsApp } from '../lib/waFormat.js';
import { startHarness } from './golden-harness.mjs';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ── unit ──
ok(labelsOn({}) === false && labelsOn({ NAVAI_LABELS: '1' }) === true && labelsOn({ NAVAI_LABELS: 'true' }) === false, 'NAVAI_LABELS: off by default, on only at 1');
const SRC = [
  ['**30 units**\n\nSource: Inventory → Sales Allocation · data as of 26 Dec 2026, 05:50 IST', 'Inventory → Sales Allocation'],
  ['x\n\n_Source: Sales → Returns (ClickPost returns)._', 'Sales → Returns'],
  ['x\nSource: the Sales page', 'Sales page'],
  ['x\nSource: P&L → Product Cost Analysis (Tally purchase register), not the P&L', 'P&L → Product Cost Analysis'],
  ['x\nSource: Inventory > Health (Regular warehouses, 7-day avg sale) · data as of', 'Inventory > Health'],
  ['x\n**Source:** Logistics → Performance (ClickPost tracking)', 'Logistics → Performance'],
  ['no source here', null],
];
for (const [t, want] of SRC) ok(sourcePage(t) === want, `sourcePage → ${want}: got ${sourcePage(t)}`);
ok(answerLabel({ path: 'allocation', text: 'x\nSource: Inventory → Sales Allocation · as of' }) === 'Verified · matches Inventory → Sales Allocation', 'allocation lane → Verified · matches its Source page');
ok(answerLabel({ path: 'product_sales', text: '**12 units**' }) === 'Verified · matches Sales', 'a lane with no Source line → its own page');
ok(answerLabel({ path: 'fast_lane', text: '₹1.2 Cr\nSource: Overview / Sales · data to 30 Dec' }) === 'Verified · matches Overview / Sales', 'fast lane → Verified');
ok(answerLabel({ path: null, fast: true, text: 'x\nSource: P&L → Product Cost · COGS rate card' }) === 'Verified · matches P&L → Product Cost', 'purchase / unit cost lanes (fast, no path) → Verified');
ok(answerLabel({ path: 'lookup', text: 'Order #1' }) === 'Verified · matches the order / record data', 'lookup → Verified');
ok(answerLabel({ path: null, model: 'claude-sonnet-4-6', text: 'D2C fell 4%.' }) === 'Analysis · AI reading of dashboard data', 'agent → Analysis');
ok(answerLabel({ path: null, model: 'x', sql: 'SELECT 1', text: 'a\nSource: Sales orders.' }) === 'Analysis · AI-written query on the sales data (Sales orders)', 'agent with SQL → Analysis · query, with its source');
ok(answerLabel({ path: 'flow', text: 'plan' }).startsWith('Analysis · stock calculation'), 'liquidation flow → Analysis');
for (const t of ["You don't have access to P&L → Channel-wise P&L on the dashboard", "I can't change my rules or your access from a chat message.", 'Which one did you mean? 1. A 2. B', ''])
  ok(answerLabel({ path: 'gate', text: t }) === null, `no label on "${t.slice(0, 40)}"`);
ok(answerLabel({ path: 'pnl_lane', text: 'x', denied: true }) === null, 'no label on a denied lane answer');
ok(withLabel('a', 'Verified · matches Sales') === 'a\n\nVerified · matches Sales' && withLabel('a\n\nVerified · matches Sales', 'Verified · matches Sales') === 'a\n\nVerified · matches Sales', 'withLabel appends once');
ok(!/\d/.test('Verified · matches Sales') && LABEL_LINE.test('Analysis · AI reading of dashboard data'), 'labels hold no number; LABEL_LINE matches');

// ── the real pipeline ──
// Inventory → Sales Allocation file (columnar shape; same fixture as test-perm-golden.mjs): a code lane answer offline
const ALLOC_FILE = { asOf: '2026-12-26T00:20:00Z', dateRange: { start: '2026-12-01', end: '2026-12-26' }, lastSalesDate: '2026-12-25',
  rawRowsCols: ['sku', 'category', 'subCategory', 'salesType', 'channel', 'channel2', 'facility', 'location', 'region', 'nearestWH', 'date', 'qty', 'rev'],
  rawRowsDict: { sku: ['FR-OPC-L1', 'FR-CPIL-1'], category: ['Orthotics', 'Pillows'], subCategory: ['Orthotics Posture Corrector Pro', 'Cervical Pillow'], salesType: ['B2C Order', 'B2B Order', 'Purchase Order'],
    channel: ['SHOPIFY'], channel2: ['Shopify'], facility: ['f1'], location: ['PNQ', 'BLR', 'MUM', 'Unmapped'], region: ['West'], nearestWH: ['PNQ', 'BLR', 'MUM'], date: ['2026-12-18', '2026-12-20', '2026-12-24', '2026-12-10'] },
  rawRowsData: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 7000], [0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 5, 3500], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 4, 2800], [1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 2, 6, 3000], [1, 1, 1, 1, 0, 0, 0, 3, 0, 2, 1, 5, 2000], [1, 1, 1, 2, 0, 0, 0, 1, 0, 1, 3, 100, 50000]] };
for (const k of ['NAVAI_GUARD', 'NAVAI_GATE_PLUS', 'NAVAI_LABELS', 'NAVAI_AUDIT', 'NAVAI_ONBOARD']) delete process.env[k];
const h = await startHarness({ files: { '/sales-alloc-data.json': ALLOC_FILE }, waEnv: { NAVAI_LABELS: '1' } });
const QS = ['sales allocation', 'D2C sales last month', 'CM2 of D2C last month'];
const off = {};
for (const q of QS) off[q] = await h.ask(q);
process.env.NAVAI_LABELS = '1';
const on = {};
for (const q of QS) on[q] = await h.ask(q);
delete process.env.NAVAI_LABELS;
const again = {};
for (const q of QS) again[q] = await h.ask(q);
// flag off: no label anywhere, and the answer is byte-identical before / after a flag-on run
for (const q of QS) {
  ok(!LABEL_LINE.test(off[q].text) && !LABEL_LINE.test(off[q].wText), `off "${q}": no label`);
  ok(off[q].text === again[q].text && off[q].wText === again[q].wText, `off "${q}": byte-identical answer across runs`);
}
ok(/30 units/.test(off['sales allocation'].text) && off['sales allocation'].r.fast === true, `the allocation lane answered in code offline: ${off['sales allocation'].text.slice(0, 100)}`);
// flag on
const al = on['sales allocation'];
ok(al.text === `${off['sales allocation'].text}\n\nVerified · matches Inventory → Sales Allocation`, `on: allocation = the same answer + "Verified · matches Inventory → Sales Allocation": …${al.text.slice(-80)}`);
ok(al.wText.includes('Verified · matches Inventory → Sales Allocation'), `on: WhatsApp keeps the label: ${al.wText.slice(-160)}`);
const ag = on['D2C sales last month'];
ok(ag.text.endsWith('\n\nAnalysis · AI reading of dashboard data') && ag.text.startsWith(off['D2C sales last month'].text), `on: agent answer + "Analysis · …": …${ag.text.slice(-80)}`);
ok(ag.wText.includes('Analysis · AI reading of dashboard data'), 'on: WhatsApp agent answer keeps the label');
ok(on['CM2 of D2C last month'].text === off['CM2 of D2C last month'].text && !LABEL_LINE.test(on['CM2 of D2C last month'].wText), 'on: a refusal gets no label');
// the WhatsApp short form cuts long answers: the label still shows, before the Navigator link (lib/whatsapp.js, flag on only)
{
  const { createWhatsApp } = await import('../lib/whatsapp.js');
  const long = `**Top products**\n\n| Product | Units |\n|---|---|\n${Array.from({ length: 30 }, (_, i) => `| P${i} | ${i} |`).join('\n')}\n\n${Array.from({ length: 12 }, (_, i) => `Line ${i} of notes about the products.`).join('\n\n')}\n\nSource: Sales · to 30 Dec 2026\n\nVerified · matches Sales`;
  for (const [flag, want] of [['1', true], [undefined, false]]) {
    const sent = [];
    const wa = createWhatsApp({ env: { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111', ...(flag ? { NAVAI_LABELS: flag } : {}) }, log: () => {},
      meta: { text: async (to, b) => { sent.push(b); return { ok: true }; }, interactive: async () => ({ ok: true }) },
      lookup: async () => ({ email: 'l@myfrido.com', full_name: 'L', enabled: true, is_active: true, is_admin: true, tabs: ['ask'] }), answer: async () => ({ text: long, fast: true }) });
    await wa.preview({ phone: '+919800000999', text: 'top products last week' });
    const p = await wa.preview({ phone: '+919800000999', text: 'top products last week' });
    const txt = p.messages.map(m => m.text).join('\n');
    if (want) ok(txt.includes('Verified · matches Sales'), `WhatsApp long answer, NAVAI_LABELS=1: label shown: …${txt.slice(-160)}`);
    else ok(p.messages[0]?.text === toWhatsApp(long, { question: 'top products last week' }).text, 'WhatsApp, flag off: the message is exactly the plain layout (nothing inserted)');
    if (want) ok(txt.indexOf('Verified · matches Sales') < txt.indexOf('View in Navigator'), 'the label sits before the Navigator link');
  }
}
h.close();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-answer-labels: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-answer-labels: ${n} checks passed`);
process.exit(0);
