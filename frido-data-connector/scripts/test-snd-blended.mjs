// Golden: live WhatsApp misses of 30 Dec 2026, with the exact chats.
//   1. "Blended S&d cost per unit for lapdesk pillow for oct nov" answered COGS (the cost-per-unit rate card). A named metric
//      (S&D / SnD / S&d, ad spend, marketing, CM1 / CM2, freight / shipping / packaging) decides the metric; "cost per unit"
//      alone means COGS only when no other metric is named.
//   2. "Blended" = all channels combined, weighted by units: the blended number first, then each channel. A "per unit" P&L
//      metric with no channel named is blended too, and the answer says so.
//   3. Several months ("oct nov", "oct to dec", "last 2 months"): each month, the months combined, and the change; never the
//      first month alone.
//   4. The follow-up "Require S&d detail not cogs" switched the metric but kept D2C + Oct: a correction keeps the original
//      question's whole scope (blended, Oct + Nov).
//   5. An attention line when S&D (or any cost) is above 35% of net revenue for the product.
// Permissions unchanged: S&D needs P&L access. The P&L page bundle runs offline on the saved pnl-data files
// (scripts/fixtures/pnl-offline.mjs); every expected number is worked out here from the page's own Financial View rows.
import fs from 'node:fs';
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';   // the saved files' day: Dec = 1–18 Dec; Oct and Nov are saved whole months
const { savedPayload } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent, findMetrics } = await import('../lib/intent.js');
const { resolveDateRange } = await import('../lib/dateRange.js');
const { normalizeText } = await import('../lib/normalize.js');
const { pnlLaneAnswer, wantsLane } = await import('../lib/pnlLane.js');
const { wantsUnitCost } = await import('../lib/unitCost.js');
const { wantsPurchaseCost } = await import('../lib/purchaseCost.js');
const { gateQuestion } = await import('../lib/permGate.js');
const { normaliseAccess } = await import('../lib/pageAccess.js');
const { TABS } = await import('../lib/pnlTool.js');
const { PNL_CHANNELS } = await import('../lib/metricRegistry.js');
const { formatRupees } = await import('../lib/format.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');
const summaries = new Map();
async function getSummary(tab, start, end) {
  const k = `${tab}|${start}|${end}`;
  if (!summaries.has(k)) {
    const data = savedPayload(start, end);
    if (!data) throw new Error(`no saved payload for ${start}..${end}`);
    summaries.set(k, runPnl({ tab, start, end, data }).then(summary => ({ summary, asOf: data.asOf, source: 'saved' })));
  }
  return summaries.get(k);
}
const deps = { getSummary, access: () => ({ ok: true }), status: () => () => {}, prevBudgetMs: 0, dates: { month_start: '2026-12-01', yesterday: '2026-12-18' } };
const now = new Date(process.env.PULSE_NOW);
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const names = { products: nov.fvRows.filter(r => r.sc).map(r => ({ sub: r.sc, category: r.cat })), categories: [...new Set(nov.fvRows.map(r => r.cat).filter(Boolean))] };
const P = (q, history = []) => parseIntent(q, { now, history, names });
const LAP = 'Ultimate Lap Desk Pillow';
const Q1 = 'Blended S&d cost per unit for lapdesk pillow for oct nov';
const Q2 = 'Require S&d detail not cogs';

// the page's own rows for the product on every channel tab, for a set of months
const TAB_LIST = [...new Set(PNL_CHANNELS.map(c => TABS[c]).filter(Boolean))];
async function lapRows(ranges) {
  const out = [];
  for (const [s, e] of ranges) for (const tab of TAB_LIST) for (const r of (await getSummary(tab, s, e)).summary.fvRows) if (r.sc === LAP) out.push({ ...r, tab, month: s });
  return out;
}
const sndPerUnit = rows => { const c = rows.filter(r => r.anySnd); return c.reduce((a, r) => a + r.snd, 0) / c.reduce((a, r) => a + r.units, 0); };
const perUnit = n => formatRupees(n, { perUnit: true }).replace(/\/unit$/, '');
const OCT = ['2026-10-01', '2026-10-31'], NOV = ['2026-11-01', '2026-11-30'], DEC = ['2026-12-01', '2026-12-18'];

// ── 1. the exact chat: parse, glossary, named metric decides ──
{
  const i = P(Q1);
  ok(JSON.stringify(i.metrics) === '["snd"]', `Q1 metric = S&D only, never COGS / cost per unit: ${JSON.stringify(i.metrics)}`);
  ok(i.entity?.name === LAP, `Q1 product = ${LAP}: ${i.entity?.name}`);
  ok(i.blended === true && i.perUnit === true && !i.channel, `Q1 blended + per unit, no channel: ${JSON.stringify({ b: i.blended, p: i.perUnit, c: i.channel })}`);
  ok(i.period?.kind === 'months' && i.period.start === '2026-10-01' && i.period.end === '2026-11-30' && i.period.months === 2, `Q1 period = Oct + Nov: ${JSON.stringify(i.period)}`);
  ok(!wantsUnitCost(i) && !wantsPurchaseCost(i), 'Q1 is not the COGS rate card / purchase cost lane');
  ok(wantsLane(i, Q1)?.kind === 'blended', `Q1 → the blended P&L lane: ${JSON.stringify(wantsLane(i, Q1))}`);
  // glossary: S&d, s and d, selling & distribution (and the older forms) all mean S&D
  for (const q of ['S&d per unit lapdesk pillow nov', 's and d per unit lapdesk pillow nov', 'selling & distribution per unit lapdesk pillow nov', 'Selling and distribution cost per unit lapdesk pillow nov', 'SnD per unit lapdesk pillow nov', 's n d per unit lapdesk pillow nov']) {
    const m = P(q).metrics;
    ok(JSON.stringify(m) === '["snd"]', `glossary: "${q}" → S&D only (not units, not COGS): ${JSON.stringify(m)}`);
  }
  ok(/\bsnd\b/i.test(normalizeText('S&d detail')), `"S&d" is the glossary's S&D: ${normalizeText('S&d detail')}`);
  // a named metric decides; "cost per unit" alone stays the COGS rate card
  const cases = [
    ['ad spend per unit for lapdesk pillow nov', ['ad_spend']], ['marketing cost per unit lapdesk pillow nov', ['ad_spend']], ['CM2 per unit lapdesk pillow nov', ['cm2']],
    ['CM1 cost per unit lapdesk pillow nov', ['cm1']], ['freight cost per unit lapdesk pillow', []], ['shipping cost per unit lapdesk pillow', []], ['packaging cost per unit lapdesk pillow', []],
    ['cost per unit of lapdesk pillow', ['unit_cost']], ['cogs per unit of lapdesk pillow', ['unit_cost']], ['actual cost of lapdesk pillow', ['unit_cost']],
  ];
  for (const [q, want] of cases) { const m = P(q).metrics; ok(JSON.stringify(m) === JSON.stringify(want), `named metric decides: "${q}" → ${JSON.stringify(want)}: ${JSON.stringify(m)}`); }
  ok(!P('freight cost per unit lapdesk pillow').metrics.includes('unit_cost') && !wantsUnitCost(P('packaging cost per unit lapdesk pillow')), 'freight / packaging never answered from the COGS rate card');
  ok(JSON.stringify(findMetrics('D2C units last month').ids) === '["units"]' && JSON.stringify(findMetrics('orders per day').ids) === '["orders"]', 'units / orders as the asked metric still work');
}

// ── 2. several months, one period ──
{
  const r = (q, t = now) => resolveDateRange(q, t);
  const chk = (q, s, e, m, t) => { const x = r(q, t); ok(x && x.start === s && x.end === e && (m == null || x.months === m), `"${q}" → ${s}..${e}: ${JSON.stringify(x && { k: x.kind, s: x.start, e: x.end, m: x.months })}`); };
  chk('oct nov', '2026-10-01', '2026-11-30', 2); chk('oct and nov', '2026-10-01', '2026-11-30', 2); chk('Oct & Nov', '2026-10-01', '2026-11-30', 2); chk('sep, oct & nov', '2026-09-01', '2026-11-30', 3);
  chk('oct to dec', '2026-10-01', '2026-12-18', 3); chk('oct-dec', '2026-10-01', '2026-12-18', 3); chk('from Oct till Dec 2026', '2026-10-01', '2026-12-18', 3); chk('nov to jan', '2025-11-01', '2026-01-31', 3);
  chk("oct'25 to dec'25", '2025-10-01', '2025-12-31', 3); chk('apr may jun', '2026-04-01', '2026-06-30', 3); chk('Oct 1 to Nov 15', '2026-10-01', '2026-11-15');
  chk('last 2 months', '2026-10-01', '2026-11-30', 2);
  ok(r('oct vs nov')?.kind === 'compare', '"oct vs nov" stays a comparison');
  ok(r('1 to 28 Oct')?.end === '2026-10-28' && r('D2C sales Nov')?.kind === 'month', 'single month / day ranges unchanged');
  ok(r('oct to dec').toDate === true, '"oct to dec" in December: the last month runs to yesterday');
}

// ── 3. the blended answer for the exact chat (Oct + Nov), checked against the page rows ──
const rowsON = await lapRows([OCT, NOV]);
const a1 = await pnlLaneAnswer(P(Q1), Q1, deps);
if (SHOW) console.log(`\n### ${Q1}\n${a1?.text}`);
{
  const t = a1?.text || '';
  const head = t.split('\n')[0];
  const want = perUnit(sndPerUnit(rowsON));
  ok(a1?.meta?.kind === 'pnl_blended_product', `Q1 answered by the blended lane: ${a1?.meta?.kind}`);
  ok(head.startsWith(`**Blended SnD per unit ${want}**`) && /all channels, weighted by units/.test(head) && /Oct–Nov 2026 combined/.test(head), `Q1 headline = blended S&D per unit over both months (${want}): ${head}`);
  ok(!/COGS per unit|cost per unit/i.test(head), 'Q1 headline is not COGS');
  const octW = perUnit(sndPerUnit(rowsON.filter(r => r.month === OCT[0]))), novW = perUnit(sndPerUnit(rowsON.filter(r => r.month === NOV[0])));
  ok(new RegExp(`SnD per unit Oct 2026 ${octW.replace(/[₹.]/g, '\\$&')} → Nov 2026 ${novW.replace(/[₹.]/g, '\\$&')} \\(`).test(t), `Q1 change line Oct ${octW} → Nov ${novW}: ${t.split('\n')[1]}`);
  ok(/^\| Oct 2026 \|/m.test(t) && /^\| Nov 2026 \|/m.test(t) && /^\| \*\*Oct–Nov 2026 combined\*\* \|/m.test(t), 'Q1 each month + the combined row');
  const units = rowsON.reduce((a, r) => a + r.units, 0);
  ok(new RegExp(`^\\| \\*\\*Oct–Nov 2026 combined\\*\\* \\| \\*\\*${units.toLocaleString('en-IN')}\\*\\* \\|`, 'm').test(t), `Q1 combined units = Σ every channel's rows (${units})`);
  ok(/\*\*By channel \(Oct–Nov 2026 combined\)\*\*/.test(t) && /^\| \*\*Blended\*\* \|/m.test(t), 'Q1 per-channel split after the blended number');
  for (const tab of ['shopify', 'amazon', 'offline']) {
    const rs = rowsON.filter(r => r.tab === tab);
    const label = { shopify: 'D2C', amazon: 'Amazon', offline: 'Offline' }[tab];
    ok(new RegExp(`^\\| ${label} \\| ${rs.reduce((a, r) => a + r.units, 0).toLocaleString('en-IN')} \\| ${perUnit(sndPerUnit(rs)).replace(/[₹.]/g, '\\$&')} \\|`, 'm').test(t), `Q1 ${label} row = its own page rows`);
  }
  const noSnd = [...new Set(rowsON.filter(r => !r.anySnd).map(r => r.tab))];
  ok(noSnd.length && /have no SnD on the P&L page, so their \d+ units are left out of the per-unit and % figures/.test(t), `Q1 channels without S&D (${noSnd}) are left out of the per-unit figure, and it says so`);
  // attention: S&D above 35% of net revenue
  ok(/⚠️ \*\*S&D eats \d+\.\d% of net revenue across all channels\*\*/.test(t), 'Q1 attention line for the blended S&D %');
  ok(/⚠️ \*\*S&D eats 46\.1% of net revenue on D2C\*\* \(Oct–Nov 2026\) — loss-making there \(CM2 −\d/.test(t), 'Q1 attention line: D2C S&D 46.1% of net revenue, loss-making');
  ok(!/Channel not named/.test(t), '"Blended" was asked: no "channel not named" note');
}

// ── 4. the exact follow-up keeps the whole scope ──
{
  const i = P(Q2, [Q1]);
  ok(i.followUp && JSON.stringify(i.metrics) === '["snd"]' && i.entity?.name === LAP && i.blended && i.period?.start === '2026-10-01' && i.period?.end === '2026-11-30' && !i.channel,
    `Q2 keeps blended + Oct–Nov + the product, S&D not COGS: ${JSON.stringify({ f: i.followUp, m: i.metrics, e: i.entity?.name, b: i.blended, p: i.period, c: i.channel })}`);
  const a2 = await pnlLaneAnswer(i, Q2, deps);
  ok(a2?.text?.split('\n')[0] === a1?.text?.split('\n')[0], `Q2 answer = the blended Oct–Nov S&D answer: ${a2?.text?.split('\n')[0]}`);
  for (const q of ['instead of cogs give me S&D', 'not cogs, I need S&D per unit']) {
    const j = P(q, [Q1]);
    ok(j.followUp && JSON.stringify(j.metrics) === '["snd"]' && j.blended && j.period?.end === '2026-11-30', `"${q}" keeps the scope: ${JSON.stringify({ f: j.followUp, m: j.metrics, b: j.blended, p: j.period?.end })}`);
  }
  const am = P('Amazon?', [Q1]);
  ok(am.channel === 'amazon' && !am.blended && am.period?.end === '2026-11-30', 'naming a channel after a blended question → that channel, same months');
  ok(!P('only cogs not snd', [Q1]).metrics.includes('snd'), 'a ruled-out metric is never carried back in');
}

// ── 5. per-unit default = blended (and says so); other metrics keep their channel default ──
{
  const q = 'S&D per unit lapdesk pillow nov';
  const a = await pnlLaneAnswer(P(q), q, deps);
  const rowsN = rowsON.filter(r => r.month === NOV[0]);
  ok(a?.text?.startsWith(`**Blended SnD per unit ${perUnit(sndPerUnit(rowsN))}**`) && /Channel not named: blended across all channels/.test(a.text), `per unit, no channel → blended + note: ${a?.text?.split('\n').slice(0, 3).join(' / ')}`);
  ok(wantsLane(P('lapdesk pillow CM2 nov'), 'lapdesk pillow CM2 nov')?.channel === 'd2c', 'a metric not asked per unit keeps the D2C default');
  ok(wantsLane(P('D2C S&D per unit lapdesk pillow nov'), 'x')?.kind !== 'blended', 'a named channel is never blended');
}

// ── 6. single channel, several months: each month + combined + change; "oct to dec" and "last 2 months" ──
{
  const q = 'D2C S&D per unit lapdesk pillow oct to dec';
  const a = await pnlLaneAnswer(P(q), q, deps);
  if (SHOW) console.log(`\n### ${q}\n${a?.text}`);
  const t = a?.text || '';
  ok(/^\| Oct 2026 \|/m.test(t) && /^\| Nov 2026 \|/m.test(t) && /^\| 1–18 Dec 2026 \(to date\) \|/m.test(t) && /^\| \*\*Oct–Dec 2026 \(Dec to 18th\) combined\*\* \|/m.test(t), `oct to dec: three months + combined: ${t}`);
  const d2c = (await lapRows([OCT, NOV, DEC])).filter(r => r.tab === 'shopify');
  ok(t.startsWith(`**SnD per unit ${perUnit(sndPerUnit(d2c))}** · ${LAP} · D2C`), `oct to dec headline = D2C combined S&D per unit: ${t.split('\n')[0]}`);
  ok(/SnD per unit Oct 2026 .* → 1–18 Dec 2026 /.test(t), 'oct to dec: change first → last month');
  const q2 = 'S&D per unit lapdesk pillow last 2 months';
  const b = await pnlLaneAnswer(P(q2), q2, deps);
  ok(b?.text?.startsWith(`**Blended SnD per unit ${perUnit(sndPerUnit(rowsON))}**`) && /^\| \*\*Oct–Nov 2026 combined\*\* \|/m.test(b.text), `last 2 months: blended, both months + combined: ${b?.text?.split('\n')[0]}`);
}

// ── 7. attention on a single card ──
{
  const q = 'D2C S&D of lapdesk pillow oct';
  const a = await pnlLaneAnswer(P(q), q, deps);
  const r = (await lapRows([OCT])).find(x => x.tab === 'shopify');
  ok(r.sndPct > 35 && new RegExp(`⚠️ \\*\\*S&D eats ${r.sndPct.toFixed(1)}% of net revenue on D2C\\*\\* — loss-making there`).test(a?.text || ''), `single card attention: S&D ${r.sndPct.toFixed(1)}%: ${a?.text?.split('\n').slice(0, 3).join(' / ')}`);
  const cool = await pnlLaneAnswer(P('EBO S&D of lapdesk pillow nov'), 'EBO S&D of lapdesk pillow nov', deps);
  ok(cool && !/S&D eats/.test(cool.text), 'no S&D attention line under 35%');
}

// ── 8. permissions unchanged: S&D needs P&L access ──
{
  const sales = { email: 't@x', role: 'user', access: normaliseAccess({ isAdmin: false, tabs: ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'inventory', 'inventory:sales'] }) };
  const g = gateQuestion(sales, Q1, P(Q1));
  ok(g && /P&L/.test(g.text || g) && !/₹/.test(g.text || g), `a Sales-only user is refused, naming the P&L tab: ${JSON.stringify(g)}`);
  const none = await pnlLaneAnswer(P(Q1), Q1, { ...deps, access: () => ({ ok: false, text: "You don't have access to P&L → Channel-wise P&L on the dashboard." }) });
  ok(none?.denied && /P&L/.test(none.text), 'the blended lane refuses when no P&L tab is open');
  const some = await pnlLaneAnswer(P(Q1), Q1, { ...deps, access: tab => ({ ok: tab === 'shopify', text: 'no' }) });
  ok(some && !some.denied && /Not included \(no access to their P&L tab\): Amazon/.test(some.text) && !/^\| Amazon \|/m.test(some.text), 'only the open channel tabs are blended; the others are named');
}

// ── 9. follow-up (30 Dec 2026): warnings max 2, asked cost first, only when CM2 < 10%; the units line; WhatsApp short form ──
{
  const { attentionLines, unitsLine, WA_PNL_MAX } = await import('../lib/pnlProduct.js');
  const { toWhatsApp } = await import('../lib/waFormat.js');
  const V = (o) => ({ net: 100000, snd: 40000, sndPct: 40, cogs: 60000, cogsPct: 60, spend: 50000, spendPct: 50, ...o });
  ok(attentionLines([{ values: V({ cm2Pct: 56.6 }), where: 'Offline' }], ['snd']).length === 0, 'healthy CM2 (56.6%): no warning, no "little left"');
  ok(attentionLines([{ values: V({ cm2Pct: 10 }), where: 'D2C' }], ['snd']).length === 0, 'CM2 exactly 10%: no warning');
  ok(attentionLines([{ values: V({ cm2: null, cm2Pct: null }), where: 'D2C' }], ['snd']).length === 0, 'CM2 unknown: no warning (cannot show it is < 10%)');
  const thin = attentionLines([{ values: V({ cm2Pct: 4.2 }), where: 'D2C' }], ['snd']);
  ok(thin.length === 2 && /thin margin left \(CM2 4\.2%\)/.test(thin[0]) && !thin.some(l => /little left/.test(l)), 'CM2 0–10%: "thin margin left", at most 2 lines: ' + thin.join(' / '));
  const loss = attentionLines([{ values: V({ cm2Pct: -12 }), where: 'D2C' }, { values: V({ cm2Pct: -3 }), where: 'Amazon' }], ['cogs']);
  ok(loss.length === 2 && /^⚠️ \*\*COGS eats/.test(loss[0]) && /loss-making there \(CM2 −12\.0%\)/.test(loss[0]), 'asked cost (COGS) first, loss-making wording, max 2: ' + loss.join(' / '));
  ok(/^⚠️ \*\*S&D eats/.test(attentionLines([{ values: V({ cm2Pct: -12 }), where: 'D2C' }], ['snd'])[0]), 'asked cost (S&D) first');
  ok(/\(Oct–Dec 2026, Dec to 18th\)/.test(attentionLines([{ values: V({ cm2Pct: -1 }), where: 'D2C', when: 'Oct–Dec 2026 (Dec to 18th)' }], ['snd'])[0]), 'no nested brackets in the period');
  ok(/÷ units sold on the P&L/.test(unitsLine(['snd'])) && !/net units/.test(unitsLine(['snd'])), 'units line, S&D: P&L units sold');
  ok(/COGS per unit = ÷ net units \(units sold minus cancelled, RTO and returned units; exchanges count as kept\)/.test(unitsLine(['cogs'])), 'units line, COGS: net units after cancels / RTO / returns');
  ok(unitsLine(['net_revenue']) === null, 'no units line without S&D / COGS / per unit');

  // the exact chat: at most 2 warnings, units line, short form
  const t1 = a1?.text || '';
  ok((t1.match(/^⚠️/gm) || []).length <= 2, 'Q1: at most 2 warning lines');
  ok(/^Units: SnD per unit = ÷ units sold on the P&L/m.test(t1), 'Q1: the units line says P&L units sold');
  const chRows = [...t1.matchAll(/^\| ([A-Za-z0-9 ]+) \| ([\d,]+) \| (₹[^|]+) \|/gm)].map(m => m[1].trim()).filter(c => !/combined|Oct|Nov|Dec|Blended/.test(c));
  const w1 = toWhatsApp(a1.waText, { question: Q1, detailsHint: true }).text;
  ok(typeof a1.waText === 'string' && w1.length <= WA_PNL_MAX, 'Q1 WhatsApp message ≤ 900 chars: ' + w1.length);
  ok(w1.startsWith('*Blended SnD per unit ') && /Oct 2026 ₹[\d,]+ → Nov 2026 ₹[\d,]+/.test(w1), 'Q1 WhatsApp: headline + month change');
  ok((w1.match(/⚠️/g) || []).length <= 2 && (w1.match(/^• /gm) || []).length === 3, 'Q1 WhatsApp: ≤ 2 warnings, top 3 channels');
  ok(chRows.slice(0, 3).every((c, i) => new RegExp('^• ' + c + ':', 'm').test(w1.split('\n').filter(l => l.startsWith('• '))[i] || '')), 'Q1 WhatsApp: the top 3 channels by units, in order: ' + chRows.slice(0, 3).join(', '));
  ok(/Reply 'details' for the full answer\./.test(w1) && !/\| --- \|/.test(w1) && /more channels in the details/.test(w1), 'Q1 WhatsApp: no table, "details" for the rest');
  const q3 = 'S&D per unit posture corrector pro last 2 months';
  const a3 = await pnlLaneAnswer(P(q3), q3, deps);
  const w3 = toWhatsApp(a3.waText, { question: q3, detailsHint: true }).text;
  ok(w3.length <= WA_PNL_MAX && /^• D2C:/m.test(w3) && /Channel not named: blended/.test(w3), 'PCP last 2 months WhatsApp ≤ 900 chars, says blended: ' + w3.length);
  ok(!/little left/.test(a3.text) && !/COGS eats 35\.5% of net revenue on Offline/.test(a3.text), 'PCP: no warning for a healthy CM2');
  const q4 = 'D2C COGS of lapdesk pillow oct';
  const a4 = await pnlLaneAnswer(P(q4), q4, deps);
  ok(/^Units: COGS per unit = ÷ net units/m.test(a4?.text || ''), 'COGS card: units line says net units: ' + (a4?.text || '').split('\n').find(l => l.startsWith('Units')));
  ok(wantsUnitCost(P('COGS per unit lapdesk pillow oct')), '"COGS per unit lapdesk pillow oct" still the COGS rate card');
  ok(/lane\.waText \? \{ waText: lane\.waText \}/.test(fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8')), 'server sends the P&L lane short form to WhatsApp');
}

if (fails.length) { console.error(`test-snd-blended: ${fails.length} FAILED\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-snd-blended: ${n} checks passed`);
process.exit(0);
