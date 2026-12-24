// Batch A golden tests (24 Dec 2026, canary 00154 preview follow-ups). Offline: the pinned snapshot inputs
// (scripts/fixtures/pin.mjs) and a synthetic daily sales grid; no BigQuery, no model calls (fake clients).
//   1 long ranges (FY / YTD / quarter): grid answer, hard time budget, long-range /api/bq guard (partial answer)
//   2 critical + low SKUs: ranked top 10 + "N more"     3 DRR = ₹ and units per calendar day
//   4 follow-up after an empty answer keeps the last valid context
//   5 Hinglish in Roman letters → reply without Devanagari   6 simple sales totals in the fast lane, < 5 s
//   7 one ₹ format on dashboard and WhatsApp   (8 lookup sources: scripts/test-lookups.mjs "item 8")
import assert from 'node:assert/strict';
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { PIN } = await import('./fixtures/pin.mjs');
const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildGrid, _setGridForTest } = await import('../lib/salesGrid.js');
const { gridAnswer } = await import('../lib/salesTotals.js');
const { longRangeGuard, LONG_RANGE_DAYS } = await import('../lib/dashboardApi.js');
const { criticalLowRows } = await import('../lib/inventoryProducts.js');
const { isEmptyAnswer, contextUserTexts } = await import('../lib/chatContext.js');
const { parseIntent } = await import('../lib/intent.js');
const { normalizeForLane, fixTypo, hasDevanagari } = await import('../lib/questionNormalize.js');
const { needsRomanRewrite, romanScript, stripDevanagari } = await import('../lib/replyScript.js');
const { canonicalRupees } = await import('../lib/format.js');
const { toWhatsApp } = await import('../lib/waFormat.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}`);

const files = readFiles({ rev: PIN });
const NOW = new Date('2026-12-19T15:00:00Z');   // the pinned files' day: MTD = 1–18 Dec, yesterday = 18 Dec
const snap = buildSnapshot(files, { builtAt: NOW.toISOString() });
_setSnapshotForTest(snap); process.env.NAVAI_FAST = '1';
const admin = { access: { isAdmin: true, tabs: [] } };
const ask = async (q, extra = {}) => { const t0 = Date.now(); const r = await tryFastLane({ text: q, user: admin, now: NOW, ...extra }); return { r, ms: Date.now() - t0, text: r?.text || '' }; };
// synthetic grid: every day 1 Apr 2024 – 18 Dec 2026; D2C ₹10 L / 100 orders / 120 units a day, Amazon ₹5 L / 50 / 60
const rows = [];
for (let t = Date.parse('2024-04-01'); t <= Date.parse('2026-12-18'); t += 864e5) {
  const d = new Date(t).toISOString().slice(0, 10);
  rows.push({ date: d, Channel: 'Shopify', SubChannel: 'MyFrido', rev: 1e6, exc_rev: 9e5, orders: 100, units: 120 }, { date: d, Channel: 'Amazon', SubChannel: 'Amazon Seller Central', rev: 5e5, exc_rev: 4.5e5, orders: 50, units: 60 });
}
const GRID = buildGrid(rows, { end: '2026-12-18', builtAt: NOW.toISOString() });

// ── 1. long ranges ──
_setGridForTest(null);
{
  const { r, ms } = await ask('D2C gross revenue FY26');
  ok(!r?.text && /grid not ready/.test(r?.declined || ''), `1 no grid: declines to the agent (${r?.declined})`);
  ok(ms < 5000, `1 no grid: the wait is capped by the time budget (${ms} ms)`);
}
_setGridForTest(GRID);
{
  const { text, ms } = await ask('D2C gross revenue FY26');
  ok(text.startsWith('**₹36.50 Cr** · Gross revenue (incl. GST) · D2C · 1 Apr 2025 – 31 Mar 2026'), `1 FY26 D2C = 365 × ₹10 L: ${text.split('\n')[0]}`);
  ok(/orders 36,500/.test(text) && /DRR ₹10\.00 L \/ day over 365 days/.test(text), '1 FY26: orders and DRR context line');
  ok(ms < 5000, `1 FY26 under 5 s (${ms} ms)`);
  const ytd = (await ask('YTD sales')).text;
  ok(ytd.startsWith('**₹39.30 Cr** · Gross revenue (incl. GST) · all channels · 1 Apr – 18 Dec 2026') && /Counted to 18 Dec 2026 \(yesterday\)/.test(ytd), `1 YTD clipped to yesterday, says so: ${ytd.split('\n')[0]}`);
  ok(/Flipkart and Myntra post the latest 2–3 days late/.test(ytd), '1 all channels to yesterday: late-posting note');
  const q3 = (await ask('Q3 FY27 amazon sales')).text;
  ok(q3.startsWith('**₹3.95 Cr** · Gross revenue (incl. GST) · Amazon · 1 Oct – 18 Dec 2026'), `1 Q3 Amazon = 79 days × ₹5 L: ${q3.split('\n')[0]}`);
  ok(!/orders/i.test(q3.split('\n')[2] || ''), '1 Amazon: no order count from the grid (VC units count as orders on the page)');
  const old = gridAnswer({ metric: 'gross_revenue', scope: 'd2c', range: { start: '2024-01-01', end: '2024-04-30' }, grid: GRID });
  ok(old.ok && /starts 1 Apr 2024; earlier days are not included/.test(old.text) && /\*\*₹3\.00 Cr\*\*/.test(old.text), '1 range before the grid: partial, says what is missing');
  const none = gridAnswer({ metric: 'gross_revenue', scope: 'flipkart', range: { start: '2026-11-01', end: '2026-11-30' }, grid: GRID });
  ok(none.ok && none.empty && /^\*\*No sales recorded\*\* for Flipkart in Nov 2026/.test(none.text), '1 no rows: says so plainly, no number');
  ok(!gridAnswer({ metric: 'net_revenue', scope: 'd2c', range: { start: '2025-04-01', end: '2026-03-31' }, grid: GRID }).ok, '1 net revenue is never summed from the grid');
}
{
  const g = await longRangeGuard({ start: '2025-04-01', end: '2026-03-31' }, { grid: GRID });
  ok(g?.longRange && /LONG RANGE \(365 days > 62\)/.test(g.text) && /^d2c\t₹36\.50 Cr\t₹32\.85 Cr\t36500\t43800\t₹10\.00 L$/m.test(g.text), `1 guard: /api/bq not fetched, grid totals by channel instead`);
  ok(/^all\t₹54\.75 Cr/m.test(g.text) && /Never estimate net revenue or returns/.test(g.text), '1 guard: all-channel row + answer rules (no net revenue guess)');
  const p = await longRangeGuard({ start: '2025-04-01', end: '2026-03-31' }, { grid: null });
  ok(/PARTIAL: the daily sales grid is still loading/.test(p.text) && /give no number/.test(p.text), '1 guard, grid not ready: graceful partial answer');
  ok((await longRangeGuard({ start: '2026-11-01', end: '2026-11-30' }, { grid: GRID })) === null, `1 guard: ranges up to ${LONG_RANGE_DAYS} days fetch the page as before`);
}

// ── 2. critical + low SKUs ──
{
  const { text } = await ask('Critical and low SKUs');
  const lines = text.split('\n').filter(l => /^\| \d+ \|/.test(l));
  ok(/^\*\*372 SKUs are Critical or Low\*\* \(76 Critical · 296 Low\)/.test(text), `2 headline = the page's count with the split: ${text.split('\n')[0]}`);
  eq(lines.length, 10, '2 ranked list: top 10 rows');
  ok(/^362 more — ask for the full list\.$/m.test(text), '2 "N more" line');
  const idx = snap.inventory;
  const ranked = criticalLowRows(idx);
  ok(ranked.slice(0, 76).every(r => r.st === 'Critical') && ranked.slice(76).every(r => r.st === 'Low'), '2 Critical before Low');
  ok(ranked.every((r, i) => i === 0 || r.st !== ranked[i - 1].st || (r.d ?? 1e9) >= (ranked[i - 1].d ?? 1e9)), '2 within a status: fewest DOI first');
  ok(lines[0].startsWith(`| 1 | ${ranked[0].s} |`), '2 row 1 = the most urgent SKU');
  ok(/^\*\*76 SKUs are Critical\*\*/.test((await ask('critical skus')).text), '2 "critical" alone = Critical only');
  ok(/^\*\*296 SKUs are Low\*\*/.test((await ask('low stock skus')).text), '2 "low stock" = Low only');
  ok(/^\*\*372 SKUs/.test((await ask('which SKUs are critically low')).text), '2 "which …" is the list, not declined');
  const full = (await ask('show the full list of critical and low skus')).text;
  ok(full.split('\n').filter(l => /^\| \d+ \|/.test(l)).length === 50 && /322 more — the full list is on Inventory > Health/.test(full), '2 full list: up to 50 rows + where the rest is');
}

// ── 3. DRR ──
{
  const mtd = (await ask('DRR this month')).text;
  const g = snap.entries['gross_revenue|all|2026-12-01..2026-12-18'], u = snap.entries['units|all|2026-12-01..2026-12-18'];
  const { formatRupees } = await import('../lib/format.js');
  ok(mtd.startsWith(`**${formatRupees(g.v / 18)} / day · ${Math.round(u.v / 18).toLocaleString('en-IN')} units / day** · Daily run rate (DRR) · all channels · 1–18 Dec 2026`), `3 DRR MTD = snapshot gross and units ÷ 18 days: ${mtd.split('\n')[0]}`);
  ok(/over 18 days \(calendar days elapsed/.test(mtd) && !/^\*\*[\d,]+\*\* · Units/.test(mtd), '3 DRR is per day, never the total units');
  ok((await ask('DRR')).text.includes('1–18 Dec 2026'), '3 DRR with no period = this month till yesterday');
  const d2c = (await ask('D2C DRR last month')).text;
  const gn = snap.entries['gross_revenue|d2c|2026-11-01..2026-11-30'];
  ok(d2c.startsWith(`**${formatRupees(gn.v / 30)} / day`) && /· D2C · Nov 2026/.test(d2c), '3 DRR for a channel and a closed month');
  ok((await ask('amazon run rate last week')).text.startsWith('**₹5.00 L / day · 60 units / day** · Daily run rate (DRR) · Amazon · 7–13 Dec 2026'), '3 DRR for a range not in the snapshot: from the grid');
  ok((await ask('units per day this week')).text.startsWith('**₹15.00 L / day · 180 units / day**'), '3 "units per day" = DRR');
}

// ── 4. follow-up after an empty answer ──
{
  ok(isEmptyAnswer('**No Amazon P&L row for Orthotics Posture Corrector Pro in Nov 2026** — the P&L …'), '4 empty: no P&L row');
  ok(isEmptyAnswer('**No record found for AWB 900.**') && isEmptyAnswer('**No sales recorded** for Flipkart in Nov 2026.'), '4 empty: lookups and grid');
  ok(!isEmptyAnswer('**No transfer needed: BLR has 4,861 units**') && !isEmptyAnswer('**₹2.51 Cr** · Gross revenue'), '4 not empty: real answers');
  ok(!isEmptyAnswer('**No d2c products with negative CM2 in Nov 2026.** Lowest: …'), '4 a "none negative" answer is an answer');
  const chat = [
    { role: 'user', content: 'Posture corrector pro D2C CM2 last month' }, { role: 'assistant', content: '**CM2 10.9%** · Orthotics Posture Corrector Pro · D2C · Nov 2026' },
    { role: 'user', content: 'Amazon?' }, { role: 'assistant', content: '**No Amazon P&L row for Orthotics Posture Corrector Pro in Nov 2026** — the P&L page has no Amazon sales of it.' },
    { role: 'user', content: 'compare with Oct' }];
  eq(contextUserTexts(chat), ['Posture corrector pro D2C CM2 last month'], '4 the empty turn is skipped');
  const names = { products: [{ sub: 'Orthotics Posture Corrector Pro', category: 'Orthotics' }], categories: ['Orthotics'] };
  const it = parseIntent('compare with Oct', { now: NOW, history: contextUserTexts(chat), names });
  ok(it.channel === 'd2c' && it.entity?.name === 'Orthotics Posture Corrector Pro', `4 "compare with Oct" keeps product + D2C (got ${it.channel}, ${it.entity?.name})`);
  const keep = [...chat.slice(0, 3), { role: 'assistant', content: '**CM2 31.0%** · Orthotics Posture Corrector Pro · Amazon · Nov 2026' }, chat[4]];
  ok(parseIntent('compare with Oct', { now: NOW, history: contextUserTexts(keep), names }).channel === 'amazon', '4 a non-empty Amazon answer is carried as before');
}

// ── 5. Hinglish → no Devanagari ──
{
  eq(normalizeForLane('kal ki sales').text, 'yesterday sales', '5 kal ki sales');
  eq(normalizeForLane('pichle hafte ki d2c bikri kitni thi').text, 'last week d2c sales', '5 pichle hafte … kitni thi');
  eq(normalizeForLane('is mahine ka roz ka revenue').text, 'this month per day revenue', '5 is mahine … roz ka');
  eq(normalizeForLane('parso ki sales').text, 'day before yesterday sales', '5 parso');
  for (const q of ['kal ki sales', 'aaj tak is mahine ki sales batao', 'pichle mahine amazon ki sales kitni thi', 'kal ke orders']) {
    const { text } = await ask(q);
    ok(text && !hasDevanagari(text), `5 "${q}" answered in code, Roman script (${text.split('\n')[0] || 'declined'})`);
  }
  ok(needsRomanRewrite('kal ki sales', 'कल की बिक्री **₹1.25 Cr**') && !needsRomanRewrite('कल की बिक्री', 'कल **₹1.25 Cr**') && !needsRomanRewrite('kal ki sales', '**₹1.25 Cr**'), '5 rewrite only when the user did not write Devanagari');
  const good = { messages: { create: async () => ({ content: [{ type: 'text', text: 'Yesterday sales **₹1.25 Cr** (18 Dec 2026)' }], usage: { input_tokens: 1, output_tokens: 1 } }) } };
  const r1 = await romanScript({ anthropic: good, model: 'haiku', text: 'कल की बिक्री **₹1.25 Cr** (18 Dec 2026)' });
  ok(r1.how === 'rewrite' && !hasDevanagari(r1.text) && r1.text.includes('₹1.25 Cr'), '5 rewrite keeps every number');
  const bad = { messages: { create: async () => ({ content: [{ type: 'text', text: 'Yesterday sales **₹1.52 Cr**' }] }) } };
  const r2 = await romanScript({ anthropic: bad, model: 'haiku', text: 'कल की बिक्री **₹1.25 Cr** (18 Dec 2026)' });
  ok(r2.how === 'strip' && r2.text.includes('₹1.25 Cr') && r2.text.includes('18 Dec 2026') && !hasDevanagari(r2.text), '5 a rewrite that changes a number is refused; Devanagari stripped instead');
  const err = { messages: { create: async () => { throw new Error('down'); } } };
  ok((await romanScript({ anthropic: err, model: 'haiku', text: 'कुल **₹3 L**' })).text === '**₹3 L**', '5 model down: strip, numbers untouched');
  eq(stripDevanagari('| D2C | कुल | ₹1 L |'), '| D2C | | ₹1 L |', '5 strip keeps table cells');
}

// ── 6. fast lane for simple sales totals, < 5 s ──
{
  const qs = ['yesterday sales', 'D2C sales last week', 'amazon revenue this month', 'sales last month', 'Q2 FY27 d2c revenue', 'FY26 sales', 'amazon revnue yesterdy', 'flipkrat sales yesterday', 'd2c orders last week', 'units this week', 'D2C gross revenue ex GST FY26', 'pichle hafte ki d2c sales'];
  let worst = 0;
  for (const q of qs) {
    const { text, ms } = await ask(q);
    worst = Math.max(worst, ms);
    ok(/^\*\*[₹\d]/.test(text), `6 "${q}" answered in the fast lane (${text.split('\n')[0] || 'declined'})`);
  }
  ok(worst < 5000, `6 slowest simple total ${worst} ms < 5 s`);
  eq(fixTypo('revnue'), 'revenue', '6 typo revnue'); eq(fixTypo('yesterdy'), 'yesterday', '6 typo yesterdy'); eq(fixTypo('posture'), null, '6 a product word is not "fixed"');
  ok(!fastAnswer(snap, 'posture corrector pro sales yesterday', { now: NOW, grid: GRID }).ok, '6 a product question still goes to the agent');
  ok(!(await ask('why did sales drop last week')).text, '6 a "why" question still goes to the agent');
}

// ── 7. one ₹ format, dashboard and WhatsApp ──
{
  const ans = '**₹901.20 L** · Total ad spend · last 90 days (25 Sep – 23 Dec 2026)\n\nMeta ₹512.4 L · Google ₹2.1 crore · Amazon ₹1,250 K';
  const dash = canonicalRupees(ans);
  eq(dash.split('\n')[0], '**₹9.01 Cr** · Total ad spend · last 90 days (25 Sep – 23 Dec 2026)', '7 dashboard: canonical Cr');
  ok(/Meta ₹5\.12 Cr · Google ₹2\.10 Cr · Amazon ₹12\.50 L/.test(dash), '7 every ₹ unit made canonical');
  const wa = toWhatsApp(dash, { question: 'ad spend last 90 days' });
  const waText = Array.isArray(wa) ? wa.join('\n') : String(wa?.text ?? wa);
  ok(waText.includes('₹9.01 Cr') && waText.includes('₹5.12 Cr') && waText.includes('₹12.50 L'), '7 WhatsApp shows the same ₹ values as the dashboard');
  eq(canonicalRupees('₹9.01 Cr · ₹45.60 L · ₹1,694 per order · ₹3.5L'), '₹9.01 Cr · ₹45.60 L · ₹1,694 per order · ₹3.5L', '7 canonical values are left exactly as written');
}

if (fails.length) { console.log(`test-batch-a: ${fails.length} FAILED of ${n + fails.length}`); for (const f of fails) console.log(`- ${f}`); process.exit(1); }
console.log(`test-batch-a: ${n} checks passed`);
