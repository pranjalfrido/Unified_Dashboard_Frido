// Every question of the canary5 and canary8 runs on d2214a8b (22 Dec 2026) as a regression test, offline: the parse, the
// route server.js takes (P&L lane / fast lane / pre-run / agent), and — where the lane answers — the answer against the P&L
// page's own numbers on the saved files. Routing changes cannot silently break one of these 20 chats.
//   canary5 (C:\temp\navai-canary5-6q.json): 3 regressions fixed here — neg_cm2 (list → never the channel card), myfrido
//   (sub-channel kept), pnl (waterfall + COGS basis, no "n/a").  canary8 (C:\temp\navai-canary8.json): 209 (90-day headline
//   = ₹ total), 203 (no-row verified against the Amazon tab, related rows), 207 (family headline = family total).
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent, intentBlock, headlineGuard } = await import('../lib/intent.js');
const { wantsLane, pnlLaneAnswer, pnlComparePrerun } = await import('../lib/pnlLane.js');
const { planCompare, planCategory, periodCompare, captureSalesDaily } = await import('../lib/periodCompare.js');
const { resolveDateRange, previousPeriod } = await import('../lib/dateRange.js');
const { checkToolSource } = await import('../lib/metricRegistry.js');
const { formatRupees } = await import('../lib/format.js');
const { readFileSync } = await import('fs');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');
const now = new Date(process.env.PULSE_NOW);
const summaries = new Map();
const getSummary = (tab, start, end) => {
  const k = `${tab}|${start}|${end}`;
  if (!summaries.has(k)) { const data = savedPayload(start, end); summaries.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' }))); }
  return summaries.get(k);
};
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {}, cogsNote: async () => 'Nov 2026 uses its own per-SKU cost (actual)' };
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const amz = (await getSummary('amazon', '2026-11-01', '2026-11-30')).summary;
const names = { products: [...nov.fvRows, ...amz.fvRows].filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat))] };
const P = (q, h = []) => parseIntent(q, { now, history: h, names });
const lane = async (q, h = []) => { const r = await pnlLaneAnswer(P(q, h), q, deps); if (SHOW) console.log(`\n### ${[...h, q].join(' → ')}\n${r?.text ?? '(not the P&L lane)'}`); return r; };
const first = t => String(t || '').split('\n')[0];
const resolve = q => resolveDateRange(q, now);
const ASKS = /\b(?:shall i|should i|do you want me to|would you like me to (?:fetch|pull|get))\b|\bi need to (?:fetch|pull|get)\b/i;
const clean = t => !ASKS.test(t) && !/\btop of \d+|\bthe largest of \d+/i.test(t) && !/\bn\/a\b/.test(t) && !/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec) 20\d\d\b/.test(t);

// ═══ canary5 ═══
{ // neg_cm2 — a list question: never the channel card; the agent gets the list shape and the pnl breakdown
  const q = 'Which D2C products have negative CM2 last month?', i = P(q);
  ok(i.list && wantsLane(i, q) === null && (await lane(q)) === null, 'c5 neg_cm2: not the P&L lane');
  ok(/answer shape: a LIST/.test(intentBlock(i)) && /52 of 234 products/.test(intentBlock(i)) && /N more — ask for the full list/.test(intentBlock(i)), 'c5 neg_cm2: list shape in the parsed-question block');
  for (const q2 of ['Top 10 D2C products by CM2 last month', 'Amazon products with ROAS below 2 last month', 'Worst 5 products by CM1 on D2C this month', 'List loss-making D2C products last month', 'how many products have negative CM2 on Amazon', 'Which categories have the highest returns % on D2C?'])
    ok(wantsLane(P(q2), q2) === null, `list question stays off the card: ${q2}`);
}
{ // top_cats — category totals pre-run, not the lane
  const q = 'Top 5 D2C categories by gross revenue last month';
  ok(wantsLane(P(q), q) === null && planCategory(q, resolve)?.scope === 'd2c', 'c5 top_cats: category_totals pre-run (d2c)');
}
{ // pnl — the full P&L card: Net · CM1 · CM2 headline, waterfall, COGS basis, breakeven computed, no "n/a"
  const q = 'Full D2C P&L for last month', r = await lane(q), t = r?.text || '';
  const k = nov.kpi;
  ok(/^\*\*Net Revenue ₹[\d.]+ Cr · CM1 ₹[\d.]+ Cr \([\d.]+%\) · CM2 ₹[\d.]+ Cr \([\d.]+%\)\*\* · D2C · Nov 2026/.test(first(t)), `c5 pnl: headline ${first(t)}`);
  ok(first(t).includes(formatRupees(nov.net)) && first(t).includes(formatRupees(nov.cm1)) && first(t).includes(formatRupees(nov.cm2)), 'c5 pnl: headline values = page summary');
  const order = ['Gross revenue', 'Returns', 'GST', 'Net revenue', 'COGS', 'Gross margin', 'SnD', 'CM1', 'Marketing', 'CM2'];
  const idx = order.map(l => t.search(new RegExp(`^\\| \\**${l}`, 'm')));
  ok(/\*\*Waterfall: gross revenue to CM2\*\*/.test(t) && idx.every((x, j) => x > 0 && (j === 0 || x > idx[j - 1])), `c5 pnl: waterfall rows in order (${idx})`);
  ok(/^COGS basis: Nov 2026 uses its own per-SKU cost \(actual\)\.$/m.test(t), 'c5 pnl: COGS basis line');
  ok(t.includes(`breakeven ROAS ${(k.roas * nov.spend / nov.cm1).toFixed(2)}x`), 'c5 pnl: channel breakeven = ROAS × spend ÷ CM1');
  ok(clean(t) && !/n\/a/i.test(t), 'c5 pnl: no n/a');
  ok(r.meta?.kind === 'pnl_full_channel', 'c5 pnl: meta');
  // waterfall adds up: gross − returns − GST = net; net − COGS = GM; GM − SnD = CM1; CM1 − spend = CM2 (page values)
  // (GM is on cost-covered net revenue, so net − COGS = GM within 0.1% of net)
  const tol = nov.net * 0.001;
  ok(Math.abs(nov.net - nov.cogs - nov.gm) < tol && Math.abs(nov.gm - nov.snd - nov.cm1) < tol && Math.abs(nov.cm1 - nov.spend - nov.cm2) < tol, 'c5 pnl: page waterfall identities');
  // a product's full P&L uses the same card
  const p2 = await lane('Orthotics Posture Corrector Pro P&L D2C last month');
  ok(/^\*\*Net Revenue ₹1\.63 Cr · CM1 ₹97\.\d\d L \(59\.\d%\) · CM2 ₹1\d\.\d\d L \(1(?:0\.9|1\.0)%\)\*\* · Orthotics Posture Corrector Pro · D2C · Nov 2026/.test(first(p2?.text)), `product full P&L: ${first(p2?.text)}`);
}
{ // wow — period_compare pre-run, D2C
  const q = 'Why did D2C revenue drop last week compared with the week before?';
  ok(wantsLane(P(q), q) === null && planCompare(q, resolve, previousPeriod)?.scope === 'd2c', 'c5 wow: period_compare d2c');
}
{ // myfrido — the sub-channel is kept: parse, period_compare scope, no lane, block, labels
  const q = 'How did MyFrido revenue change vs previous period this month?', i = P(q);
  ok(i.subChannel === 'myfrido' && i.level === 'sub_channel' && i.channel === 'd2c', 'c5 myfrido: parsed as the MyFrido sub-channel');
  ok(wantsLane(i, q) === null && (await pnlComparePrerun(i, q, deps)) === null, 'c5 myfrido: no D2C P&L lane / pre-run');
  ok(planCompare(q, resolve, previousPeriod)?.scope === 'myfrido', 'c5 myfrido: period_compare scope myfrido');
  ok(/sub-channel: MyFrido ONLY/.test(intentBlock(i)) && /entity: sub-channel MyFrido/.test(intentBlock(i)), 'c5 myfrido: block says MyFrido only');
  // canary 00124: the scope comes from the number, never the label. Same range, the Sales page's saved files (1–18 Dec):
  // MyFrido < D2C and MyFrido + Mobility = D2C (to the rupee).
  for (const f of ['pnl-data-lastmonth', 'pnl-data']) captureSalesDaily(f, JSON.parse(readFileSync(new URL(`../../public/${f}.json`, import.meta.url), 'utf8')));
  const rng = { current: { start: '2026-12-01', end: '2026-12-18' }, previous: { start: '2026-11-01', end: '2026-11-18' } };
  const pc = Object.fromEntries(['myfrido', 'mobility', 'd2c'].map(sc => [sc, periodCompare({ scope: sc, ...rng })]));
  const raw = t => Number((t.match(/^gross_revenue\t₹[^\t]+ \(raw (-?\d+)\)/m) || [])[1]);
  const [mf, mb, dc] = ['myfrido', 'mobility', 'd2c'].map(sc => raw(pc[sc].text));
  ok(pc.myfrido.ok && /^period_compare → MyFrido \(D2C\)/.test(pc.myfrido.text), 'myfrido: period_compare is MyFrido-scoped');
  ok(mf > 0 && mb > 0 && mf < dc && Math.abs(mf + mb - dc) <= 1, `myfrido: MyFrido ${mf} < D2C ${dc}; MyFrido + Mobility ${mf + mb} = D2C`);
  ok(planCompare(q, resolve, previousPeriod)?.scope === 'myfrido', 'myfrido: the plan the server runs is MyFrido-scoped');
  const mfCr = formatRupees(mf), dcCr = formatRupees(dc);
  // (a) the model wrote "D2C" over the MyFrido figure → the label names MyFrido
  const a = headlineGuard(`**D2C gross revenue ${mfCr} for 1–18 Dec 2026.**\n\nSource: Sales page · D2C (MyFrido + Mobility) · 1–18 Dec 2026`, i, { sources: [pc.myfrido.text] });
  ok(a.fixed === 'sub_channel_label' && a.text.startsWith(`**MyFrido gross revenue ${mfCr}`) && /Source: Sales page · MyFrido \(D2C\)/.test(a.text), `myfrido (a): ${first(a.text)}`);
  // (b) a D2C figure under the MyFrido label → never relabelled narrower: says D2C + a note
  const b = headlineGuard(`**MyFrido gross revenue ${dcCr} for 1–18 Dec 2026.**\n\nSource: Sales page · MyFrido (D2C) · 1–18 Dec 2026`, i, { sources: [pc.d2c.text] });
  ok(b.fixed === 'sub_channel_scope' && b.text.startsWith(`**D2C (MyFrido + Mobility) gross revenue ${dcCr}`) && /MyFrido on its own is not in the data I read/.test(b.text) && !/MyFrido \(D2C\)/.test(b.text), `myfrido (b): ${first(b.text)}`);
  // (c) "D2C" over a D2C figure → stays D2C, with the note (no relabel)
  const c = headlineGuard(`**D2C gross revenue ${dcCr} for 1–18 Dec 2026.**`, i, { sources: [pc.d2c.text] });
  ok(c.text.startsWith(`**D2C gross revenue ${dcCr}`) && /MyFrido on its own is not in the data/.test(c.text), `myfrido (c): ${first(c.text)}`);
  // (d) MyFrido figure read from the D2C compare's "by sub-channel" row → counts as MyFrido; the correct answer is left alone
  const d = headlineGuard(`**MyFrido gross revenue ${mfCr} for 1–18 Dec 2026.**`, i, { sources: [pc.d2c.text] });
  ok(d.fixed === null && d.text.startsWith(`**MyFrido gross revenue ${mfCr}`), `myfrido (d): ${first(d.text)}`);
  // (e) the canary 00124 answer (₹20.16 Cr = MyFrido 1–21 Dec on the 22 Dec file; D2C was ₹21.78 Cr) with its MyFrido source: unchanged
  const live = '**MyFrido gross revenue ₹20.16 Cr (1–21 Dec 2026), up +5.4% vs ₹19.12 Cr (1–21 Nov 2026).**\n\nSource: Sales page · MyFrido (D2C) · 1–21 Dec 2026 vs 1–21 Nov 2026';
  const e = headlineGuard(live, i, { sources: ['period_compare → MyFrido (D2C) gross revenue (inc GST) · 1–21 Dec 2026 vs 1–21 Nov 2026\ngross_revenue\t₹20.16 Cr (raw 201570885)\t₹19.12 Cr'] });
  ok(e.fixed === null && e.text === live, 'myfrido (e): canary 00124 answer kept');
  // (f) no sources → no relabel at all
  ok(headlineGuard(`**D2C gross revenue ${dcCr}.**`, i).text.startsWith('**D2C gross'), 'myfrido (f): no sources, no relabel');
  ok(/never put a whole-channel number under the MyFrido label/.test(intentBlock(i)), 'myfrido: block forbids a narrower label');
  for (const [q2, sub] of [['Mobility orders last month', 'mobility'], ['Amazon VC revenue last month', 'amazon_vc'], ['amazon seller central units this month', 'amazon_sc'], ['quick commerce orders this month', 'quick_commerce'], ['MyFrido CM2 last month', 'myfrido']])
    ok(P(q2).subChannel === sub && wantsLane(P(q2), q2) === null, `sub-channel kept: ${q2}`);
  ok(P('Mobility category CM2 on Amazon last month').subChannel === null, '"Mobility category … Amazon" is the category, not the sub-channel');
  ok(/if \(!flow && !intent\?\.subChannel\)/.test(readFileSync(new URL('../server.js', import.meta.url), 'utf8')), 'c5 myfrido: server skips the fast lane for a sub-channel');
}
// transfer / inventory — never the P&L lane (fast lane inventory tools answer these)
for (const [id, turns] of [['transfer', ['How much FR-OPC-M1 should we send to BLR to cover 40 days?']], ['prod_pcp', ['posture corrector pro inventory']], ['prod_pcp_followup', ['posture corrector pro inventory', 'FR-OPPC-M1']], ['prod_insoles', ['insoles inventory']]]) {
  const q = turns.at(-1), h = turns.slice(0, -1);
  ok(wantsLane(P(q, h), q) === null && !P(q, h).subChannel, `c5 ${id}: not the P&L lane`);
}

// ═══ canary8 (rows 201–210) ═══
const PCP = 'Posture corrector pro D2C ROAS last month', VAR = 'Last month and current month D2C P&L variance';
{
  const a = await lane(PCP), pr = nov.fvRows.find(r => r.sc === 'Orthotics Posture Corrector Pro');
  ok(/^\*\*ROAS 2\.67x\*\* · Orthotics Posture Corrector Pro · D2C · Nov 2026/.test(first(a.text)) && clean(a.text) && !/90[- ]day|Total/.test(a.text), 'c8 201');
  const b = await lane('and CM2?', [PCP]);
  ok(first(b.text).startsWith(`**CM2 % ${pr.cm2Pct.toFixed(1)}%** · Orthotics Posture Corrector Pro · D2C · Nov 2026`), 'c8 202');
  const c = await lane('Amazon?', [PCP, 'and CM2?']);
  // the Amazon tab (19 Dec file) has no row for it and no FR-OPPC SKU in skuRows / amzSC / amzVC: no-row, with related rows
  ok(c.meta?.kind === 'pnl_no_row' && /No Amazon P&L row for Orthotics Posture Corrector Pro in Nov 2026/.test(c.text) && /no row under this name or another name containing it/.test(c.text), 'c8 203: verified no-row message');
  ok(/Related Amazon rows in Nov 2026: .*Ultimate Pro Posture Corrector/.test(c.text) && /Orthotics Posture Corrector Seat/.test(c.text), `c8 203: related Amazon rows listed (${c.text.split('\n')[1]})`);
  // a product the tab lists under a longer name is matched (words in order)
  const alias = await pnlLaneAnswer(P('Posture Corrector Seat CM2 on Amazon last month'), '', deps);
  ok(alias && !/No Amazon P&L row/.test(alias.text) && /Orthotics Posture Corrector Seat/.test(alias.text), 'Amazon row under the tab\'s own name');
}
{
  const v = await lane(VAR), d = await lane('Do it', [VAR]);
  for (const [id, r] of [['204', v], ['205', d]]) ok(r && /\| Metric \| 1–18 Dec 2026 \| 1–18 Nov 2026 \| Change \|/.test(r.text) && /^\*\*CM2 %/.test(first(r.text)) && clean(r.text), `c8 ${id}: like for like`);
}
{
  const r = await lane('Footwear CM1 Amazon last month');
  ok(/^\*\*CM1 % [\d.]+%\*\* · Footwear \(category\) · Amazon · Nov 2026/.test(first(r.text)) && clean(r.text), 'c8 206');
}
{ // 207 — the family's own total ROAS leads (31 Dec 2026: a family = 2–4 products of one type; "posture corrector" includes a Seat,
  // another type, so that question now gets "which one?"; the same check runs on the slipper family)
  ok(await lane('posture corrector roas d2c last month') === null, 'c8 207: mixed product types → not the P&L lane');
  const r = await lane('slipper roas d2c last month');
  const rows = nov.fvRows.filter(x => /slippers/i.test(x.sc));
  const tot = rows.reduce((a, x) => a + x.excRev, 0) / rows.reduce((a, x) => a + x.spend, 0);
  ok(first(r.text) === `**ROAS ${tot.toFixed(2)}x** · ${rows.length} products matching "slipper" · D2C · Nov 2026 (Σ gross ex GST ÷ Σ ad spend).`, `c8 207: ${first(r.text)}`);
  ok(rows.every(x => r.text.includes(`| ${x.sc} |`)) && /^\| \*\*Total\*\* \| \*\*/m.test(r.text), 'c8 207: one row per product + Total');
}
{
  const r = await lane('Insoles CM2 this month vs last month');
  ok(/^\*\*CM2 %/.test(first(r.text)) && /1–18 Dec 2026 \| 1–18 Nov 2026/.test(r.text) && /Channel not named: showing D2C/.test(r.text), 'c8 208');
}
{ // 209 — the ₹ total of the 90 days leads (the live answer's own table), platform split stays
  const q = 'Total ad spend last 90 days', i = P(q);
  ok(i.periodType === 'last_90_days' && !checkToolSource(i, 'dashboard_api', { endpoint: 'ads-data' }, { question: q }), 'c8 209: the 90-day file allowed');
  const live = 'The file covers 23 Sep – 21 Dec 2026 (rolling 90 days, as of 22 Dec 17:56 IST), which aligns with the requested 24 Sep – 22 Dec 2026 window.\n\n| Platform | Spend |\n|---|---|\n| Meta | ₹21.70 Cr |\n| Amazon | ₹4.47 Cr |\n| Flipkart | ₹79.99 L |\n| **Total** | **₹27.86 Cr** |\n\nSource: Ads page · all channels · 23 Sep – 21 Dec 2026';
  const g = headlineGuard(live, i);
  ok(/^\*\*Ad spend ₹27\.86 Cr\*\* · all platforms · last 90 days/.test(first(g.text)) && /\| Meta \| ₹21\.70 Cr \|/.test(g.text), `c8 209: ${first(g.text)}`);
}
{ // 210 — logistics compare: like for like in the parse and on the tool call; not the P&L lane
  const q = 'Bluedart RTO % this month vs last month', i = P(q);
  ok(wantsLane(i, q) === null && i.entity?.name === 'Bluedart' && i.comparison?.days === i.comparison?.previousDays, 'c8 210: parse');
  ok(checkToolSource(i, 'dashboard_api', { endpoint: 'logistics', params: { start: '2026-11-01', end: '2026-11-30' } }, { question: q })?.input?.params?.end === '2026-11-18', 'c8 210: previous range cut to the same days');
}

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-canary-regressions: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-canary-regressions: ${n} checks passed (canary5 10 chats + canary8 10 chats)`);
process.exit(0);
