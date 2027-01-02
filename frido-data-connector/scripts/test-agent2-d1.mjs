// Agent answer lift, batch 2 (NAVAI_AGENT2) — causes 1 (rest: return-reason coverage), 2 (bare channel card), 3 ("why?" on
// totals) and 4 (COGS routing + headline = Total row). Offline: pinned snapshot inputs, synthetic grid / ads file, pure helpers
// and the fast path with test users. No BigQuery, no model.
//   node scripts/test-agent2-d1.mjs
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { PIN } = await import('./fixtures/pin.mjs');
const { buildGrid } = await import('../lib/salesGrid.js');
const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');
const { isReturnReasonQ, returnReasonAnswer, returnReasonNote } = await import('../lib/agent2Returns.js');
const { bareChannelOf, bareChannelCard } = await import('../lib/agent2Cards.js');
const { whyTotalsPlan } = await import('../lib/agent2Why.js');
const { productCogsToPnl, headlineTotalFix, cogsRouteFor } = await import('../lib/agent2Cogs.js');
const { parseIntent } = await import('../lib/intent.js');
const { planCompare, periodCompare, captureSalesDaily } = await import('../lib/periodCompare.js');
const { resolveDateRange, previousPeriod } = await import('../lib/dateRange.js');
const { whyPrerun } = await import('../lib/why/index.js');
const { nodeFor } = await import('../lib/why/tree.js');

let n = 0, bad = 0;
const ok = (c, m, extra = '') => { n++; if (c) console.log(`ok   ${m}`); else { bad++; console.log(`FAIL ${m}${extra ? ` — ${String(extra).slice(0, 400)}` : ''}`); } };
const setSwitch = on => { if (on) process.env.NAVAI_AGENT2 = '1'; else delete process.env.NAVAI_AGENT2; };
delete process.env.NAVAI_WHY;

const files = readFiles({ rev: PIN });
const NOW = new Date('2026-12-19T15:00:00Z');   // pinned files' day: yesterday 18 Dec, MTD 1–18 Dec, last month Nov
const snap = buildSnapshot(files, { builtAt: NOW.toISOString() });
_setSnapshotForTest(snap); process.env.NAVAI_FAST = '1';
const U = {
  admin: { email: 'a@x', access: { isAdmin: true, tabs: [] } },
  salesInv: { email: 's@x', access: { isAdmin: false, tabs: ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'sales:myntra', 'inventory', 'inventory:sales'] } },
  logistics: { email: 'l@x', access: { isAdmin: false, tabs: ['ask', 'logistics'] } },
  cs: { email: 'c@x', access: { isAdmin: false, tabs: ['ask', 'customer:support'] } },
  pnlOnly: { email: 'p@x', access: { isAdmin: false, tabs: ['ask', 'pnl:d2c'] } },
};
const ask = (text, user, extra = {}) => tryFastLane({ text, user, now: NOW, messages: [{ role: 'user', content: text }], ...extra });

// ── cause 1 rest: return reasons ──
for (const q of ['flipkart return reasons last month', 'reasons for returns on myntra', 'why are customers returning amazon orders', 'return reasons', 'D2C return reason split Nov'])
  ok(isReturnReasonQ(q), `1 return-reason question: "${q}"`);
for (const q of ['flipkart returns % last month', 'why did rto go up', 'amazon return rate', 'reasons for the drop in sales'])
  ok(!isReturnReasonQ(q), `1 not a return-reason question: "${q}"`);
{
  const f = returnReasonAnswer('flipkart return reasons last month');
  ok(f?.ok && f.kind === 'none' && /^\*\*Flipkart return reasons: not recorded in the data\*\*/.test(f.text) && /- D2C: Sales → D2C Return Analysis/.test(f.text) && !/not available/i.test(f.text), '1 Flipkart: says not recorded + which channels have reasons', f?.text);
  const a = returnReasonAnswer('amazon return reasons');
  ok(a?.ok && a.kind === 'per_order' && /per return only/.test(a.text) && /order card/.test(a.text), '1 Amazon: per return, in the order card', a?.text);
  ok(returnReasonAnswer('d2c return reasons last month') === null && returnReasonAnswer('return reasons last month') === null, '1 D2C / no channel: the agent answers (with the note)');
  ok(!/\d/.test(f.text.replace(/D2C/g, '')), '1 the coverage answer carries no number');
  const note = returnReasonNote('return reasons last month');
  ok(/never answer "not available"/.test(note) && /returnReasons/.test(note) && /Flipkart, Myntra/.test(note), '1 note for the agent lists coverage', note);
  ok(returnReasonNote('d2c sales last month') === null, '1 no note for other questions');
}
setSwitch(true);
{
  const r = await ask('flipkart return reasons last month', U.salesInv);
  ok(r?.meta?.metric === 'return_reason_coverage' && /not recorded/.test(r.text), '1 fast path (switch on): Sales user gets the coverage answer', JSON.stringify(r));
  const l = await ask('flipkart return reasons last month', U.logistics);
  ok(l?.declined === 'no page access', '1 fast path: Logistics-only user is refused', JSON.stringify(l));
}
setSwitch(false);
{
  const r = await ask('flipkart return reasons last month', U.salesInv);
  ok(r?.meta?.metric !== 'return_reason_coverage', '1 switch off: today\'s path, unchanged', JSON.stringify(r));
}

// ── cause 2: bare channel card ──
for (const [q, want] of [['Amazon?', 'amazon'], ['flipkart', 'flipkart'], ['myntra ka data', 'myntra'], ['website?', 'd2c'], ['what about EBO?', 'ebo'], ['Blinkit numbers', 'blinkit']])
  ok(bareChannelOf(q) === want, `2 bare channel: "${q}" → ${want}`, bareChannelOf(q));
for (const q of ['amazon sales', 'amazon last month', 'amazon and flipkart', 'how is amazon doing', 'amazon 18 dec', 'amazon rto', 'hello'])
  ok(bareChannelOf(q) === null, `2 not bare: "${q}"`, bareChannelOf(q));
setSwitch(true);
{
  const r = await ask('Amazon?', U.admin);
  const t = r?.text || '';
  ok(r?.meta?.metric === 'channel_glance_card' && /^\*\*Amazon · sales at a glance\*\*/.test(t), '2 admin: card answered in code', JSON.stringify(r)?.slice(0, 300));
  ok(/\| Metric \| Yesterday \(18 Dec 2026\) \| This month \(1–18 Dec 2026\) \| Last month \(Nov 2026\) \|/.test(t), '2 three labelled columns: yesterday, MTD, last complete month', t.split('\n')[3]);
  ok(/\| Gross revenue \(incl\. GST\) \| ₹/.test(t) && /\| Units \| \d/.test(t), '2 gross revenue and units rows with values', t);
  ok(!/\| Orders \|/.test(t) && /counts units, not customer orders/.test(t), '2 Amazon: no orders row (the page counts units), said so');
  ok(/Reply "units", "CM2" or "ROAS" to change/.test(t), '2 admin: reply options units / CM2 / ROAS', t);
  ok(/data as of/.test(t) && r.waText && r.waText.length < 900, '2 source line + WhatsApp form');
  const f = await ask('flipkart', U.admin);
  ok(/\| Orders \| \d/.test(f?.text || ''), '2 Flipkart (real orders): orders row shown', f?.text);
  const s = await ask('Amazon?', U.salesInv);
  ok(s?.meta?.metric === 'channel_glance_card' && /Reply "units" to change/.test(s.text) && !/CM2|ROAS/.test(s.text), '2 Sales+Inventory user: card, but CM2 / ROAS not offered (no P&L / Ads tab)', s?.text);
  for (const u of ['logistics', 'cs']) { const x = await ask('Amazon?', U[u]); ok(x?.declined === 'no page access' && !x.text, `2 ${u}-only user: refused, no number`, JSON.stringify(x)); }
  const two = await ask('Amazon?', U.admin, { messages: [{ role: 'user', content: 'd2c sales last month' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'Amazon?' }] });
  ok(two?.meta?.metric !== 'channel_glance_card', '2 not the first message: the chat gives the context, no card', JSON.stringify(two)?.slice(0, 200));
  // grid fallback: a snapshot without the entries → the daily grid
  const rows = [];
  for (let t = Date.parse('2026-11-01'); t <= Date.parse('2026-12-18'); t += 864e5) rows.push({ date: new Date(t).toISOString().slice(0, 10), Channel: 'Myntra', SubChannel: 'Myntra', rev: 2e5, exc_rev: 1.8e5, orders: 20, units: 25, asp_units: 25 });
  const GRID = buildGrid(rows, { end: '2026-12-18', builtAt: NOW.toISOString() });
  const g = bareChannelCard({ entries: {}, sources: {} }, 'myntra', { now: NOW, grid: GRID });
  ok(g.ok && /\| Gross revenue \(incl\. GST\) \| ₹2\.00 L \| ₹36\.00 L \| ₹60\.00 L \|/.test(g.text) && /\| Orders \| 20 \| 360 \| 600 \|/.test(g.text), '2 grid fallback: yesterday / MTD / Nov from the daily grid', g.text);
  ok(!bareChannelCard({ entries: {}, sources: {} }, 'myntra', { now: NOW, grid: null }).ok, '2 no snapshot entry and no grid: declines (agent answers), never ₹0');
  ok(!bareChannelCard(snap, 'amazon', { now: NOW, canSee: () => false }).ok, '2 card refuses without the sales permission');
  // 1st of the month: no MTD column
  const first = bareChannelCard({ entries: {}, sources: {} }, 'myntra', { now: new Date('2026-12-01T06:00:00Z'), grid: GRID });
  ok(first.ok && /This month has no complete day yet/.test(first.text) && !/This month \(/.test(first.text), '2 on the 1st: yesterday + last month only, says why', first.text);
}
setSwitch(false);
{
  const r = await ask('Amazon?', U.admin);
  ok(r?.meta?.metric !== 'channel_glance_card', '2 switch off: no card (today\'s path)', JSON.stringify(r)?.slice(0, 200));
}

// ── cause 3: "why?" on totals ──
const NOW3 = new Date('2027-01-02T08:00:00Z');
{
  const a = whyTotalsPlan('why?', ['total ad spend last month'], { now: NOW3 });
  ok(a?.kind === 'ads' && a.intent.comparison.current.start === '2026-12-01' && a.intent.comparison.previous.start === '2026-11-01' && a.intent.comparison.previous.end === '2026-11-30', '3 ad spend: Dec vs Nov (the month before)', JSON.stringify(a));
  ok(nodeFor(a.intent, a.question) === 'ads.spend', '3 ad spend goes to the why engine\'s ads node', nodeFor(a.intent, a.question));
  const s = whyTotalsPlan('why so low?', ['amazon orders 1 to 7 dec'], { now: NOW3 });
  ok(s?.kind === 'sales' && s.plan.scope === 'amazon' && s.plan.current.start === '2026-12-01' && s.plan.current.end === '2026-12-07' && s.plan.previous.start === '2026-11-24' && s.plan.previous.end === '2026-11-30', '3 orders 1–7 Dec: vs the equal 7 days before (24–30 Nov)', JSON.stringify(s));
  const explicit = planCompare('why did amazon orders change 1 to 7 dec', q => resolveDateRange(q, NOW3), previousPeriod);
  ok(explicit && JSON.stringify(explicit.previous) === JSON.stringify(s.plan.previous), '3 same windows as the explicit "why did … change" question (period_compare)', JSON.stringify(explicit));
  const k = whyTotalsPlan('kyu?', ['d2c gross revenue last month'], { now: NOW3 });
  ok(k?.kind === 'sales' && k.plan.scope === 'd2c' && k.plan.previous.start === '2026-11-01', '3 Hinglish "kyu?" after D2C revenue last month', JSON.stringify(k));
  for (const [q, h] of [['why did rto go up?', ['amazon revenue last month']], ['why?', []], ['why?', ['hello there']], ['why did d2c revenue drop last week', ['x']], ['why?', ['rto % last month']], ['ok thanks', ['d2c sales last month']], ['why?', ['amazon ad spend last month']]])
    ok(whyTotalsPlan(q, h, { now: NOW3 }) === null, `3 not this path: "${q}" after ${JSON.stringify(h)}`, JSON.stringify(whyTotalsPlan(q, h, { now: NOW3 })));
  // the sales plan runs period_compare on the pinned sales files (1–7 Dec vs 24–30 Nov)
  for (const f of ['pnl-data-lastmonth', 'pnl-data']) if (files[f]) captureSalesDaily(f, files[f]);
  const d = whyTotalsPlan('why?', ['d2c orders 1 to 7 dec'], { now: NOW });
  const pc = periodCompare(d.plan, { today: '2026-12-19', ads: false });
  ok(pc.ok && /^period_compare →/.test(pc.text) && /orders/.test(pc.text), '3 period_compare answers the sales "why?" in code', pc.text?.slice(0, 200));
  // ad spend: the why engine runs with NAVAI_WHY off (reused code, own switch)
  const daily = [];
  for (let t = Date.parse('2026-11-01'); t <= Date.parse('2026-12-31'); t += 864e5) {
    const date = new Date(t).toISOString().slice(0, 10), dec = date >= '2026-12-01';
    daily.push({ date, platform: 'Meta', spend: dec ? 3e5 : 2e5, clicks: dec ? 30000 : 25000, impressions: 1e6 }, { date, platform: 'Google', spend: 1e5, clicks: 10000, impressions: 5e5 });
  }
  const adsFile = { rollingStart: '2026-11-01', rollingEnd: '2026-12-31', ads: { daily, salesDailyByCategory: [], adsDailyByCategory: [] } };
  const w = await whyPrerun(a.intent, a.question, { fetch: async ep => (ep === 'ads-data' ? adsFile : null), today: '2027-01-02' });
  ok(w?.meta?.node === 'ads.spend' && /^WHY ENGINE — Ad spend, all platforms, /.test(w.text) && /Meta/.test(w.text) && /PREMISE: confirmed — it rose/.test(w.text), '3 ads: driver findings computed in code (Meta up), NAVAI_WHY off', w?.text?.slice(0, 500));
}

// ── cause 4: COGS routing + headline = Total row ──
{
  const on = { NAVAI_AGENT2: '1' }, off = {};
  ok(JSON.stringify(productCogsToPnl('actual cogs of slipper', ['unit_cost'], on)) === '["cogs"]', '4 "actual COGS of slipper" → P&L COGS');
  ok(JSON.stringify(productCogsToPnl('product cogs of slipper', ['unit_cost'], on)) === '["cogs"]', '4 "product COGS" → P&L COGS');
  for (const q of ['cogs per unit of slipper', 'unit cost of slipper', 'cost price of slipper', 'actual cost of slipper', 'cogs rate card for slipper'])
    ok(JSON.stringify(productCogsToPnl(q, ['unit_cost'], on)) === '["unit_cost"]', `4 per-unit words keep the rate card: "${q}"`);
  ok(JSON.stringify(productCogsToPnl('actual cogs of slipper', ['unit_cost'], off)) === '["unit_cost"]', '4 switch off: rate card, unchanged');
  setSwitch(true);
  ok(parseIntent('Actual cogs of slipper', {}).metrics.join() === 'cogs', '4 intent (switch on): cogs');
  setSwitch(false);
  ok(parseIntent('Actual cogs of slipper', {}).metrics.join() === 'unit_cost', '4 intent (switch off): unit_cost, unchanged');
  const it = { metrics: ['cogs'] };
  ok(cogsRouteFor(it, 'actual cogs of slipper', { pnl: true, productCost: true }).metrics.join() === 'cogs', '4 P&L user: P&L COGS');
  ok(cogsRouteFor(it, 'actual cogs of slipper', { pnl: false, productCost: true }).metrics.join() === 'unit_cost', '4 Product Cost-only user: keeps today\'s rate card');
  ok(cogsRouteFor(it, 'cogs of slippers last month', { pnl: false, productCost: true }).metrics.join() === 'cogs', '4 a plain "COGS of …" is untouched (was already P&L)');

  const T1 = ['**Total COGS ₹9.50 Cr** · D2C · Nov 2026', '', '| Product | COGS | Units |', '| --- | ---: | ---: |', '| A | ₹5.00 Cr | 10 |', '| B | ₹4.00 Cr | 8 |', '| **Total** | **₹9.00 Cr** | **18** |'].join('\n');
  const f1 = headlineTotalFix(T1);
  ok(f1.fix === 'fixed' && f1.text.startsWith('**Total COGS ₹9.00 Cr** · D2C'), '4 headline ≠ Total row: set to the Total row\'s COGS', f1.text.split('\n')[0]);
  const T2 = T1.replace('₹9.50 Cr', '₹9.00 Cr');
  ok(headlineTotalFix(T2).fix === null, '4 headline = Total row: unchanged');
  const T3 = ['**Weighted average cost per unit ₹310** · "slipper": 4 products', '', '| Product | Avg cost per unit | Range | SKUs |', '| --- | ---: | ---: | ---: |', '| X | ₹315 | ₹302–₹316 | 50 |', '| **Total (all matching products)** | **₹310** | ₹269–₹3,805 | **104** |'].join('\n');
  ok(headlineTotalFix(T3).fix === null, '4 the live unit-cost answer (₹310 = Total ₹310): unchanged');
  const T4 = ['**Top product: A ₹5.00 Cr** COGS', '', '| Product | COGS |', '| --- | ---: |', '| A | ₹5.00 Cr |', '| **Total** | ₹9.00 Cr |'].join('\n');
  ok(headlineTotalFix(T4).fix === null, '4 a "top item" headline is not the total: unchanged');
  const T5 = ['**Overall ₹7.10 Cr** for the period', '', 'Something.', '', '| Line | Amount | Share |', '| --- | ---: | ---: |', '| x | ₹1 Cr | 10% |', '| Total | ₹9.00 Cr | ₹9.00 Cr |'].join('\n');
  const f5 = headlineTotalFix(T5);
  ok(f5.fix === 'dropped' && !/7\.10/.test(f5.text) && f5.text.startsWith('Something.'), '4 aggregate headline, no matching column: headline dropped, the table speaks', f5.text);
  ok(headlineTotalFix('**₹1.74 Cr** gross revenue yesterday\n\nNo table here.').fix === null, '4 no table with a Total row: unchanged');
  const T6 = ['**Net revenue ₹22.48 Cr · CM2 ₹82.85 L**', '', '| Line | Amount |', '| --- | ---: |', '| **Net revenue** | **₹22.48 Cr** |', '| **CM2** | **₹82.85 L** |'].join('\n');
  ok(headlineTotalFix(T6).fix === null, '4 a waterfall with no Total row: unchanged');
}

console.log(`\n${n - bad}/${n} passed`);
if (bad) process.exit(1);
