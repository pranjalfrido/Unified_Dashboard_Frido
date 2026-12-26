// lib/intent.js + lib/promiseCheck.js + lib/dateRange.js (22 Dec 2026): question understanding (fix 1), never stopping to
// ask permission (fix 4), like-for-like periods (fix 5, the date part), the headline fixer (fix 6). Each fix is checked on at
// least 5 different metrics / products / channels, not only the two reported questions. Offline, no model.
import assert from 'node:assert/strict';
process.env.PULSE_NOW = '2026-12-22T06:00:00Z';
const { parseIntent, intentBlock, intentLog, headlineGuard, askedRe, fixMonthNames, findMetrics } = await import('../lib/intent.js');
const { continueReason, asksPermission, fetchWithoutNumbers } = await import('../lib/promiseCheck.js');
const { resolveDateRange } = await import('../lib/dateRange.js');
const { checkToolSource } = await import('../lib/metricRegistry.js');
const { headlineFirst } = await import('../lib/answerFix.js');
const { keyColumns, fillTotals } = await import('../lib/tableHints.js');

let n = 0; const fails = [];
const clean = v => JSON.parse(JSON.stringify(v ?? null));
const eq = (a, b, m) => { try { assert.deepEqual(clean(a), clean(b), m); n++; } catch { fails.push(`${m}\n   got:  ${JSON.stringify(a)}\n   want: ${JSON.stringify(b)}`); } };
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date(process.env.PULSE_NOW);
const names = { products: [
  ['Orthotics Posture Corrector Pro', 'Orthotics'], ['Orthotics Posture Corrector', 'Orthotics'], ['Arch Support Insoles', 'Orthotics'], ['Orthotics Heel Protector', 'Orthotics'],
  ['Cloud Comfort Arch Support Slippers', 'Footwear'], ["Men's Comfort Dual Strap Sandals", 'Footwear'], ["Women's Arch Comfort Sandals", 'Footwear'],
  ['Ultimate Car Neck Rest Pillow', 'Pillows'], ['Adjustable Wedge Max Cushion', 'Cushions'], ['Dual Comfort Lumbar Support', 'Cushions'], ['Knee Cap', 'Orthotics'],
].map(([sub, category]) => ({ sub, category })) };
const P = (q, history = []) => parseIntent(q, { now, history, names });
const L = (q, history) => intentLog(P(q, history));

// ── fix 1: every question → metric, entity, channel, period, comparison, breakdown (5+ metrics, products, channels) ──
const cases = [
  ['Posture corrector pro D2C ROAS last month', { m: ['roas'], lvl: 'product', ch: 'd2c', ent: 'Orthotics Posture Corrector Pro', per: 'closed_month', cmp: null, br: null }],
  ['Arch support insoles CM2 on Amazon this month', { m: ['cm2'], lvl: 'product', ch: 'amazon', ent: 'Arch Support Insoles', per: 'mtd', cmp: null, br: null }],
  ['heel protector ad spend flipkart November', { m: ['ad_spend'], lvl: 'product', ch: 'flipkart', ent: 'Orthotics Heel Protector', per: 'closed_month', cmp: null, br: null }],
  ['car neck rest pillow returns % d2c last month', { m: ['returns_pct'], lvl: 'product', ch: 'd2c', ent: 'Ultimate Car Neck Rest Pillow', per: 'closed_month', cmp: null, br: null }],
  ['wedge cushion breakeven roas this month', { m: ['breakeven_roas'], lvl: 'product', ch: null, ent: 'Adjustable Wedge Max Cushion', per: 'mtd', cmp: null, br: null }],
  ['Footwear CM1 Amazon last month', { m: ['cm1'], lvl: 'category', ch: 'amazon', ent: 'Footwear', per: 'closed_month', cmp: null, br: null }],
  ['Last month and current month D2C P&L variance', { m: ['pnl'], lvl: 'channel', ch: 'd2c', ent: null, per: 'compare', cmp: '21v21', br: null }],
  ['Bluedart RTO % last week vs the week before', { m: ['rto_pct'], lvl: 'courier', ch: null, ent: 'Bluedart', per: 'compare', cmp: '7v7', br: null }],
  ['net revenue by channel last month', { m: ['net_revenue'], lvl: 'company', ch: null, ent: null, per: 'closed_month', cmp: null, br: 'channel' }],
  ['Blinkit units MoM', { m: ['units'], lvl: 'channel', ch: 'blinkit', ent: null, per: 'compare', cmp: '21v21', br: null }],
  ['knee cap stock in BLR', { m: ['stock'], lvl: 'product', ch: null, ent: 'Knee Cap', per: 'now', cmp: null, br: null }],
  ['ASP and AOV for myntra last 7 days', { m: ['asp', 'aov'], lvl: 'channel', ch: 'myntra', ent: null, per: 'range', cmp: null, br: null }],
];
for (const [q, want] of cases) eq(L(q), want, q);
// several products match → the family, never one silently
{ const i = P('posture corrector roas d2c last month'); ok(i.entity.several && i.entity.names.includes('Orthotics Posture Corrector') && i.entity.names.includes('Orthotics Posture Corrector Pro'), 'two posture correctors: a family'); }
// longest phrase wins: "net revenue" is not "net" + "revenue"; "breakeven ROAS" is not ROAS
eq(findMetrics('net revenue last month').ids, ['net_revenue']);
eq(findMetrics('breakeven roas of insoles').ids, ['breakeven_roas']);
eq(findMetrics('ROAS and CM2 and returns').ids, ['roas', 'cm2', 'returns_pct']);

// follow-ups reuse the chat's entity / metric / channel / period
const h1 = ['Posture corrector pro D2C ROAS last month'];
eq(L('and CM2?', h1), { m: ['cm2'], lvl: 'product', ch: 'd2c', ent: 'Orthotics Posture Corrector Pro', per: 'closed_month', cmp: null, br: null, fu: true }, 'and CM2?');
eq(L('Amazon?', [...h1, 'and CM2?']), { m: ['cm2'], lvl: 'product', ch: 'amazon', ent: 'Orthotics Posture Corrector Pro', per: 'closed_month', cmp: null, br: null, fu: true }, 'Amazon?');
{ const i = P('last 3 months', h1); eq([i.followUp, i.period.kind, i.period.start, i.period.end, i.entity.name], [true, 'last_n_months', '2026-09-01', '2026-11-30', 'Orthotics Posture Corrector Pro'], 'last 3 months'); }
eq(L('what about insoles?', h1).ent, 'Arch Support Insoles', 'a new product, the rest kept');
eq(L('for Nov', ['Footwear CM1 Amazon this month']).per, 'closed_month');
// the "Do it" reply to a stopped answer: the whole earlier question
{ const i = P('Do it', ['Last month and current month D2C P&L variance']); eq([i.goOn, i.metrics, i.channel, i.comparison.current.start, i.comparison.previous.end], [true, ['pnl'], 'd2c', '2026-12-01', '2026-11-21'], 'Do it'); }
for (const go of ['yes', 'ok do it', 'go ahead', 'Yes please', 'proceed']) ok(P(go, ['Footwear CM1 Amazon last month']).goOn, `"${go}" continues the earlier question`);
// a new full question does not inherit
eq(L('Delhivery NDR % this month', h1).ent, 'Delhivery', 'a new question stands alone');

// the block for the model says what to answer and where it comes from
{ const b = intentBlock(P('Posture corrector pro D2C ROAS last month'));
  ok(/metric: ROAS/.test(b) && /product Orthotics Posture Corrector Pro/.test(b) && /start=2026-11-01 end=2026-11-30/.test(b) && /pnl\.row/.test(b) && /never use the 90-day ads file/i.test(b) && /never ask permission/i.test(b), 'intent block'); }
{ const b = intentBlock(P('Last month and current month D2C P&L variance'));
  ok(/start=2026-12-01 end=2026-12-21\) vs .*start=2026-11-01 end=2026-11-21/.test(b) && /like for like, 21 complete days/.test(b), 'compare block names both like-for-like ranges'); }

// ── fix 5 (dates): like-for-like on every kind of comparison ──
const D = q => { const r = resolveDateRange(q, now); return r && `${r.start}..${r.end}${r.compare ? ` vs ${r.compare.start}..${r.compare.end}` : ''}`; };
eq(D('Last month and current month D2C P&L variance'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21');
eq(D('amazon revenue MoM'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21');
eq(D('Nov vs Dec CM2'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21', 'month names, current month partial');
eq(D('Dec vs Nov ad spend'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21');
eq(D('Oct vs Nov flipkart orders'), '2026-11-01..2026-11-30 vs 2026-10-01..2026-10-31', 'two closed months: whole months');
eq(D('D2C CM2 difference vs last month'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21');
eq(D('RTO % this week vs last week'), '2026-12-21..2026-12-21 vs 2026-12-14..2026-12-14', 'this week (Mon..yesterday) vs the same weekdays');
eq(D('current month vs last month net revenue'), '2026-12-01..2026-12-21 vs 2026-11-01..2026-11-21');

// ── fix 2 (sources): the 90-day ads file only for "last 90 days"; a product P&L call carries the product; like-for-like ranges ──
const ads = { endpoint: 'ads-data', paths: ['ads.bySku'] };
for (const q of ['Posture corrector pro D2C ROAS last month', 'Footwear ad spend d2c this month', 'insoles ROAS Amazon November', 'D2C ad spend last week', 'total ad spend last month'])
  ok(checkToolSource(P(q), 'dashboard_api', ads, { question: q })?.block?.startsWith('NOT ALLOWED (metric registry): ads-data'), `ads-data refused: ${q}`);
eq(checkToolSource(P('total ad spend last 90 days'), 'dashboard_api', ads, {}), null, 'ads-data allowed for last 90 days');
ok(/pnl tool with channel "d2c".*Orthotics Posture Corrector Pro/.test(checkToolSource(P('Posture corrector pro D2C ROAS last month'), 'dashboard_api', ads, {}).block), 'the refusal names the right source');
for (const [q, want] of [['Posture corrector pro D2C ROAS last month', 'Orthotics Posture Corrector Pro'], ['Footwear CM1 Amazon last month', 'category:Footwear'], ['insoles cm2 d2c this month', 'Arch Support Insoles'], ['car neck rest pillow asp amazon last month', 'Ultimate Car Neck Rest Pillow'], ['heel protector returns % d2c november', 'Orthotics Heel Protector']])
  eq(checkToolSource(P(q), 'pnl', { channel: 'd2c', month: '2026-11' }, {})?.input?.product, want, `pnl call gets the product: ${q}`);
{ const q = 'Last month and current month D2C P&L variance';
  eq(checkToolSource(P(q), 'pnl', { channel: 'd2c', month: '2026-11' }, { question: q })?.input, { channel: 'd2c', start: '2026-11-01', end: '2026-11-21' }, 'full Nov → 1–21 Nov');
  eq(checkToolSource(P(q), 'dashboard_api', { endpoint: 'bq', params: { start: '2026-11-01', end: '2026-11-30' } }, { question: q })?.input?.params, { start: '2026-11-01', end: '2026-11-21' }, 'bq full Nov → 1–21 Nov');
  eq(checkToolSource(P('amazon revenue MoM'), 'period_compare', { scope: 'amazon', current_start: '2026-12-01', current_end: '2026-12-21', previous_start: '2026-11-01', previous_end: '2026-11-30' }, {})?.input?.previous_end, '2026-11-21', 'period_compare previous → like for like');
  eq(checkToolSource(P('Bluedart RTO % this month vs last month'), 'dashboard_api', { endpoint: 'logistics', params: { start: '2026-11-01', end: '2026-11-30' } }, {})?.input?.params?.end, '2026-11-21', 'logistics previous → like for like');
  eq(checkToolSource(P('D2C net revenue this month vs last month full month projection'), 'pnl', { channel: 'd2c', month: '2026-11' }, { question: 'D2C net revenue this month vs last month full month projection' }), null, 'a full-month projection may read the whole month'); }
// a product table never takes the channel / company TOTAL from the tools
{ const tool = 'platform\tspend\nMeta\t₹5 Cr\nTOTAL\t₹9.01 Cr';
  const ans = '| Product | Spend |\n| --- | --- |\n| Orthotics Posture Corrector Pro | ₹79.95 L |\n| Orthotics Posture Corrector | ₹29.38 L |\n| Total | |';
  ok(!/9\.01 Cr/.test(fillTotals(ans, [tool], 'q', { entityLevel: 'product' })) && /1\.09 Cr/.test(fillTotals(ans, [tool], 'q', { entityLevel: 'product' })), 'product table: Total = its own rows');
  ok(/9\.01 Cr/.test(fillTotals(ans, [tool], 'q', {})), 'channel table: the connector TOTAL as before'); }

// ── fix 4: never stop to ask permission (5+ phrasings, metrics and periods) ──
const cmpQ = askedRe(P('Last month and current month D2C P&L variance'));
const stops = [
  ['I need to fetch the Nov 2026 P&L data as well…', cmpQ],
  ['**Dec MTD D2C P&L**: net revenue ₹12.3 Cr, CM2 10.4%.\n\nI need to fetch the November P&L to compare. Shall I go ahead?', cmpQ],
  ['Amazon ROAS for Dec MTD is 3.2x.\n\nWould you like me to pull November as well for the comparison?', askedRe(P('Amazon ROAS this month vs last month'))],
  ['I will fetch the logistics data for last week next.', askedRe(P('RTO % last week vs the week before'))],
  ['To answer this I need to get the posture corrector pro P&L rows. Do you want me to fetch them?', askedRe(P('posture corrector pro CM2 d2c last month'))],
  ['Should I fetch the Footwear category numbers for October too?', askedRe(P('Footwear CM1 Amazon Oct vs Nov'))],
];
for (const [t, a] of stops) eq(continueReason({ stopReason: 'end_turn', finalText: t, nudges: 0, asked: a }), 'permission', t.slice(0, 60));
const fine = [
  ['**₹2.51 Cr** gross revenue · D2C · Nov 2026.\n\nWould you like me to compare it with October?', askedRe(P('D2C gross revenue last month'))],
  ['Which posture corrector did you mean? 12 products match: …', cmpQ],
  ['**ROAS 2.67x** · Orthotics Posture Corrector Pro · D2C · Nov 2026.', askedRe(P('Posture corrector pro D2C ROAS last month'))],
  ['CM2 % 10.4% (1–21 Dec) vs 8.0% (1–21 Nov), ▲ 2.4 pp. Want me to break this down by product?', cmpQ],
];
for (const [t, a] of fine) eq(continueReason({ stopReason: 'end_turn', finalText: t, nudges: 0, asked: a }), null, t.slice(0, 60));
eq(continueReason({ stopReason: 'end_turn', finalText: stops[0][0], nudges: 2, asked: cmpQ }), null, 'at most two nudges');
eq(continueReason({ stopReason: 'end_turn', finalText: stops[0][0], nudges: 0, forceFinal: true, asked: cmpQ }), null, 'never after the time limit');
eq(continueReason({ stopReason: 'tool_use', finalText: stops[0][0], nudges: 0, asked: cmpQ }), null, 'mid tool use');
ok(asksPermission('Shall I go ahead?') && fetchWithoutNumbers('I need to fetch the Nov 2026 P&L data as well…') && !fetchWithoutNumbers('I need to fetch more, but net revenue is ₹12.3 Cr.'), 'helpers');

// ── fix 6: the headline states the asked metric for the asked entity and period ──
eq(fixMonthNames('₹32.33 Cr — Gross Revenue (nov 2026)'), '₹32.33 Cr — Gross Revenue (Nov 2026)');
eq(fixMonthNames('dec mtd vs november 2026'), 'Dec mtd vs Nov 2026');
// "top of N" only on a ranked list
{ const t = '| Metric | Nov 2026 | Dec 2026 MTD | Variance |\n|---|---|---|---|\n' + ['Gross Revenue', 'Net Revenue', 'COGS', 'GM', 'SnD', 'CM1', 'Ad spend', 'CM2', 'Orders', 'Units', 'AOV', 'ASP', 'Returns'].map((m, i) => `| ${m} | ₹${32 - i}.33 Cr | ₹${20 - i}.1 Cr | ▼ ${i + 1}% |`).join('\n');
  const h = headlineFirst(t);
  ok(!/top of/.test(h.split('\n')[0]) && /Gross Revenue \(Nov 2026\)/.test(h.split('\n')[0]), `P&L table headline has no "top of N" and keeps month case: ${h.split('\n')[0]}`); }
{ const rows = Array.from({ length: 14 }, (_, i) => `| Product ${i + 1} | ₹${(30 - i)}.0 L |`).join('\n');
  ok(/top of 14/.test(headlineFirst(`| Product | Revenue |\n|---|---|\n${rows}`).split('\n')[0]), 'a ranked product list keeps "top of N"'); }
// rebuilt from the answer's own table when the first line is about something else (5 metrics)
const cmpTable = '| Metric | 1–21 Dec 2026 | 1–21 Nov 2026 | Change |\n| --- | ---: | ---: | ---: |\n| Gross revenue | ₹21.20 Cr | ₹20.10 Cr | ▲ 5.5% |\n| Net revenue | ₹14.10 Cr | ₹13.50 Cr | ▲ 4.4% |\n| CM1 % | 41.2% | 40.0% | ▲ 1.2 pp |\n| ROAS | 3.95x | 3.80x | ▲ 3.9% |\n| CM2 % | 10.4% | 8.0% | ▲ 2.4 pp |\n| Returns % | 21.0% | 22.5% | ▼ 1.5 pp |';
for (const [q, want] of [['D2C CM2 this month vs last month', /^\*\*CM2 10\.4%\*\* · D2C · 1–21 Dec 2026 vs 8\.0% \(1–21 Nov 2026\), ▲ 2\.4 pp\.$/], ['D2C ROAS this month vs last month', /^\*\*ROAS 3\.95x\*\*/], ['D2C net revenue MoM', /^\*\*Net revenue ₹14\.10 Cr\*\*/], ['D2C returns % this month vs last month', /^\*\*Returns % 21\.0%\*\*/], ['D2C CM1 vs last month', /^\*\*CM1 41\.2%\*\*/]]) {
  const g = headlineGuard(`**₹32.33 Cr** — Gross Revenue (nov 2026), top of 12.\n\n${cmpTable}`, P(q));
  ok(g.fixed === 'headline_rebuilt' && want.test(g.text.split('\n')[0]), `${q}: ${g.text.split('\n')[0]}`);
}
{ const g = headlineGuard('**ROAS 2.67x** · Orthotics Posture Corrector Pro · D2C · Nov 2026.\n\n| Metric | Value |\n|---|---|\n| ROAS | 2.67x |', P('Posture corrector pro D2C ROAS last month'));
  eq(g.fixed, null, 'a right headline is left alone'); }
{ const g = headlineGuard('Gross revenue was ₹2.51 Cr for the product.\n\n| Product | ROAS | Ad spend |\n|---|---|---|\n| Orthotics Posture Corrector Pro | 2.67x | ₹79.95 L |', P('Posture corrector pro D2C ROAS last month'));
  ok(/^\*\*ROAS 2\.67x\*\* · Orthotics Posture Corrector Pro · D2C · Nov 2026/.test(g.text), `product ROAS headline from the product row: ${g.text.split('\n')[0]}`); }

// ── fix 7 (connector side): comparison tables → Metric · current · Change on the phone ──
eq(keyColumns('d2c p&l variance', cmpTable), [{ key: '1–21 Dec 2026', show: ['1–21 Dec 2026', 'Change'] }]);
eq(keyColumns('x', '| METRIC | Nov 2026 | Dec 2026 MTD | Variance |\n|---|---|---|---|\n| Gross | ₹32.33 Cr | ₹21.2 Cr | — |'), [{ key: 'Dec 2026 MTD', show: ['Dec 2026 MTD', 'Variance'] }], 'the reported 4-column table');
eq(keyColumns('x', '| Courier | This week | Last week | Change |\n|---|---|---|---|\n| Bluedart | 8.1% | 7.9% | ▲ 0.2 pp |'), [{ key: 'This week', show: ['This week', 'Change'] }]);

if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-intent: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-intent: ${n} checks passed`);
