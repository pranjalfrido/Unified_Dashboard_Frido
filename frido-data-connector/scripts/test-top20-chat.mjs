// "Top 20 loss products" conversation (31 Dec 2026 live WhatsApp miss) — golden test with the exact 4-turn chat:
//   1. "top 20 products in loss %age & rupees wise in d2c for december month. should be sorted based on loss value"
//   2. "give me all 20 list.. asp, gm%, cm1%, cm2%"           (live: agent, D2C channel totals, "ASP / GM% not available")
//   3. "give me list of those top 20 products with mentioned details"  (live: "−22,878% — 16, the largest of 20", CM1% of gross)
//   4. "more"
// Rules (NAVAI_LISTS=1; off = every list answer exactly as before): list follow-ups re-run the ROOT list (same items, period,
// channel, sort) with the asked columns; the verified P&L rows have units / net / ASP / GM % / CM1 / CM2; one % basis (of net
// revenue); explicit counts show every row (WhatsApp split, no "reply more"); low-revenue / |%| > 200% rows flagged "n/m", never
// the headline; headline = total loss + count + top category's share, then one insight and one action line. Offline, synthetic rows.
import fs from 'node:fs';
import { wantsLossList, lossListText, lossListAnswer } from '../lib/lossList.js';
import { wantsTopList, topListText } from '../lib/topList.js';
import { listFollowUp, MORE_RE } from '../lib/listFollowUp.js';
import { DETAIL_RE, explicitCount, anomalyOf, listWorkbook } from '../lib/listShared.js';
import { parseIntent } from '../lib/intent.js';
import { headlineFirst } from '../lib/answerFix.js';
import { fullMessages, toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 400)}` : ''}`); } };
const now = new Date('2026-12-31T16:30:00+05:30');
const P = q => parseIntent(q, { now, history: [] });
const T = ['top 20 products in loss %age & rupees wise in d2c for december month. should be sorted based on loss value', 'give me all 20 list.. asp, gm%, cm1%, cm2%', 'give me list of those top 20 products with mentioned details', 'more'];
const on = f => { const was = process.env.NAVAI_LISTS; process.env.NAVAI_LISTS = '1'; try { return f(); } finally { if (was === undefined) delete process.env.NAVAI_LISTS; else process.env.NAVAI_LISTS = was; } };
const off = f => { const was = process.env.NAVAI_LISTS; delete process.env.NAVAI_LISTS; try { return f(); } finally { if (was !== undefined) process.env.NAVAI_LISTS = was; } };

// 70 loss-making D2C products like the live Dec file: 8 wheelchairs (COGS + ads above net revenue), footwear, cushions, a tiny
// "Cloud Seating Combo" (₹600 net → CM1 % −22,878%) and a Maternity Pillow at −281% CM2
const row = (sc, cat, net, gmPct, sndPct, adPct, units) => {
  const gm = net * gmPct / 100, cm1 = gm - net * sndPct / 100, cm2 = cm1 - net * adPct / 100, gross = net * 1.35;
  return { sc, cat, net, gross, excRev: gross / 1.18, units, asp: gross / units, gm, gmPct, cm1, cm1Pct: cm1 / net * 100, cm2, cm2Pct: cm2 / net * 100, totalReturnRev: gross - net * 1.18, anyCosted: true, netUnits: units, cogs: net - gm, netCovered: net, cm1Covered: true, anySnd: true, snd: net * sndPct / 100, sndPct, spend: net * adPct / 100, spendPct: adPct, roas: (gross / 1.18) / Math.max(1, net * adPct / 100) };
};
const fv = [
  row('Carbon Fiber X Electric Wheelchair', 'Mobility', 969000, -22.2, 6.2, 86.0, 10), row('Prime Electric Wheelchair', 'Mobility', 1293000, 25.9, 7.8, 78.8, 27),
  row('Heavy Duty Recliner Electric Wheelchair', 'Mobility', 1158000, 12.4, 9.6, 49.7, 24), row('Foldable Electric Wheelchair', 'Mobility', 1175000, 14.2, 11.7, 37.8, 41),
  row('Prime Plus Electric Wheelchair', 'Mobility', 689000, -12.8, 9.7, 36.2, 13), row('Carbon Fiber Electric Wheelchair', 'Mobility', 1114000, 4.8, 6.4, 33.6, 13),
  row('Cruise Mobility Scooter', 'Mobility', 800000, 10, 8, 21, 6), row('Lite Wheelchair', 'Mobility', 500000, 15, 8, 30, 20),
  row('Comfort Formal Shoes', 'Footwear', 463000, 67.5, 8.4, 256.2, 160), row('Five Toe Socks - Solid', 'Footwear', 2487000, 76.3, 19.4, 78.8, 6100),
  row('Ultimate Car Backrest Cushion', 'Cushions', 5056000, 54.5, 31.6, 29.0, 6000), row('Ultimate Car Wedge Seat Cushion', 'Cushions', 5665000, 63.4, 33.7, 34.6, 6600),
  row('Adjustable Wedge Max Cushion', 'Cushions', 6669000, 19.7, 10, 13.8, 7900), row('Maternity Pillow', 'Pillows', 76290, 40, 30, 291, 60),
  row('Cloud Seating Combo', 'Combo', 600, 30, 22908.1, 2400, 2),
];
for (let i = 0; i < 55; i++) fv.push(row(`Tail Product ${String(i + 1).padStart(2, '0')}`, ['Pillows', 'Insoles', 'Orthotics'][i % 3], 300000 + i * 1000, 50, 30, 21 + i * 0.1, 500));
fv.push(row('Profitable Product', 'Orthotics', 9000000, 70, 20, 10, 9000));
const summary = { fvRows: fv };
const neg = fv.filter(r => r.cm2 < 0).sort((a, b) => a.cm2 - b.cm2);
const rowsOf = t => t.split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').slice(1, -1).map(x => x.trim()));
const isList = q => !!(wantsLossList(P(q), q) || wantsTopList(P(q), q));
const W = { start: '2026-12-01', end: '2026-12-30', asOf: '2026-12-31T13:27:00Z' };

// ── 1. turn 1: the list itself ───────────────────────────────────────────────────────────────────────────────────────────
let t1;
on(() => {
  const w = wantsLossList(P(T[0]), T[0]);
  ok(w?.metric === 'cm2' && w.n === 20 && w.explicit === 20 && w.v2 && !w.detail, '1a turn 1 = CM2 loss list, 20 rows, explicit count, compact columns (₹ and % asked)', JSON.stringify(w));
  t1 = lossListText({ summary, want: w, ...W });
  const rows = rowsOf(t1.text), head = t1.text.split('\n')[0];
  ok(rows.length === 20 && rows.map(r => r[1]).join('|') === neg.slice(0, 20).map(r => r.sc).join('|'), '1b all 20 rows, sorted by CM2 ₹ (most negative first)', rows.map(r => r[1]).slice(0, 5));
  ok(new RegExp(`^\\*\\*${neg.length} D2C products with negative CM2 in 1–30 Dec 2026\\*\\*`).test(head) && /together −₹[\d.]+ (?:L|Cr) CM2 · Mobility −₹[\d.]+ L \(\d+% of it, 8 products\)/.test(head), '1c headline = count + total loss + top category\'s share', head);
  ok(/^Why: in Mobility, (?:COGS|ad spend|S&D) \d+% \+ /m.test(t1.text) && /costs above net revenue/.test(t1.text), '1d one insight line: which costs take Mobility below zero', t1.text.split('\n').slice(1, 3).join(' / '));
  ok(process.env.NAVAI_HOTFIX_LISTS === '1' ? (t1.text.match(/^Action — /gm) || []).length >= 1 : /^Action: /m.test(t1.text) && (t1.text.match(/^Action: /gm) || []).length === 1, '1e one action line (hotfix on: one per top loss category)');
  ok(t1.waAll === true, '1f explicit count → WhatsApp sends every row');
  const cs = rows.find(r => r[1] === 'Cloud Seating Combo'), mp = rows.find(r => r[1] === 'Maternity Pillow');
  ok(mp && mp[4] === 'n/m' && /n\/m = low revenue — % not meaningful .*: .*Maternity Pillow/.test(t1.text), '1g |CM2 %| > 200% → n/m + named once under the table', mp);
  ok(!cs || cs[4] === 'n/m', '1h tiny net revenue (< ₹10 K) → n/m');
  ok(!/Maternity Pillow|Cloud Seating/.test(head), '1i an anomaly is never the headline');
  ok(/CM2 % = CM2 ÷ net revenue/.test(t1.text), '1j % basis said once: of net revenue (the page\'s column)');
});

// ── 2. turn 2: "give me all 20 list.. asp, gm%, cm1%, cm2%" → the SAME 20 with the detail columns ──────────────────────────
let t2;
on(() => {
  ok(!isList(T[1]), '2a turn 2 is not a list question on its own (the live agent answered it with channel totals)');
  const f = listFollowUp({ question: T[1], prior: [T[0]], prevAssistant: t1.text, isList });
  ok(f?.question === T[0] && f.n === 20 && f.detail && f.explicit && f.offset === 0, '2b follow-up → the root list question, 20 rows, detail columns', JSON.stringify(f));
  const w = { ...wantsLossList(P(f.question), f.question), n: f.n, detail: true, explicit: true };
  t2 = lossListText({ summary, want: w, ...W });
  ok(/^\| # \| Product \| Category \| Units \| Net revenue \| ASP \| GM % \| CM1 \(₹\) \| CM1 % \| CM2 \(₹\) \| CM2 % \|$/m.test(t2.text), '2c columns: Product · Category · Units · Net revenue · ASP · GM % · CM1 ₹/% · CM2 ₹/%');
  const rows = rowsOf(t2.text);
  ok(rows.length === 20 && rows.map(r => r[1]).join('|') === rowsOf(t1.text).map(r => r[1]).join('|'), '2d the same 20 items in the same order as turn 1');
  ok(rows.every(r => /^₹[\d,.]+(?: (?:K|L|Cr))?$/.test(r[5])) && rows.filter(r => r[6] !== 'n/m').every(r => /%$/.test(r[6])), '2e ASP and GM % filled for every row (never "not available")', rows.slice(0, 2));
  ok(!/not available|isn't available|not per (?:individual )?product/i.test(t2.text), '2f no false "not available"');
  ok(/GM %, CM1 %, CM2 % = ÷ net revenue/.test(t2.text) && !/gross ex GST/.test(t2.text), '2g one % basis (of net revenue), never CM1 % of gross ex GST');
  const fw = { ...wantsLossList(P(T[0]), T[0]), n: 20, detail: true, explicit: true };
  ok(lossListText({ summary, want: fw, ...W }).xlsx?.items?.length === (process.env.NAVAI_HOTFIX_LISTS === '1' ? neg.length : 20), '2h a wide list carries an Excel of its rows (hotfix on: every loss row)');
});

// ── 3. turn 3: "give me list of those top 20 products with mentioned details" ──────────────────────────────────────────────
let t3;
on(() => {
  const f = listFollowUp({ question: T[2], prior: [T[0], T[1]], prevAssistant: t2.text, isList });
  ok(f?.question === T[0] && f.n === 20 && f.detail, '3a "those top 20 … mentioned details" → the root list, detail columns (the fields named in turn 2)', JSON.stringify(f));
  t3 = lossListText({ summary, want: { ...wantsLossList(P(f.question), f.question), n: f.n, detail: true, explicit: true }, ...W });
  ok(rowsOf(t3.text).length === 20 && t3.text.split('\n')[0] === t2.text.split('\n')[0], '3b same 20 rows, same headline as turn 2');
  // the live headline: "−22,878% — 16, the largest of 20" (a row number + a meaningless CM1 % as the headline)
  const fixed = headlineFirst(`Here is the list.\n\n${t3.text.split('\n').filter(l => /^\|/.test(l)).join('\n')}`);
  ok(!/— \d+, the largest/.test(fixed) && !/22,?878/.test(fixed.split('\n')[0]), '3c the headline fixer never names a row number or ranks a margin column (NAVAI_LISTS=1)', fixed.split('\n')[0]);
});
off(() => {
  const tbl = '| # | Product | GM % |\n| --- | --- | ---: |\n| 1 | A | 40.0% |\n| 2 | B | 76.3% |';
  ok(/^\*\*76\.3%\*\* — 2, the largest of 2\./.test(headlineFirst(`Intro.\n\n${tbl}`)), '3d switch off: the headline fixer exactly as before');
});

// ── 4. turn 4: "more" → rows 21–40 of the same list ──────────────────────────────────────────────────────────────────────
on(() => {
  ok(MORE_RE.test(T[3]) && MORE_RE.test('next 20') && MORE_RE.test('aur dikhao') && !MORE_RE.test('more sales yesterday'), '4a "more" / "next 20" / "aur dikhao" are page requests');
  const f = listFollowUp({ question: T[3], prior: [T[0], T[1], T[2]], prevAssistant: t3.text, isList });
  ok(f?.question === T[0] && f.offset === 20 && f.n === 20 && f.detail, '4b "more" after the 20 → rows 21–40, same columns', JSON.stringify(f));
  const t4 = lossListText({ summary, want: { ...wantsLossList(P(f.question), f.question), n: f.n, offset: f.offset, detail: true, explicit: true }, ...W });
  const rows = rowsOf(t4.text);
  ok(rows[0][0] === '21' && rows.length === 20 && rows.map(r => r[1]).join('|') === neg.slice(20, 40).map(r => r.sc).join('|'), '4c rows 21–40 in the same order', rows.map(r => r[0]).slice(0, 3));
  ok(/^Rows 21–40 of \d+ \(same list, same order\)\.$/m.test(t4.text), '4d says which rows of the same list');
  ok(listFollowUp({ question: 'more', prior: [T[0]], prevAssistant: 'D2C revenue ₹1 Cr yesterday.', isList }) === null, '4e "more" after a non-list answer is not this');
});

// ── 5. what is NOT a list follow-up ──────────────────────────────────────────────────────────────────────────────────────
on(() => {
  for (const q of ['D2C units yesterday', 'stock of those products in BLR', 'why are those products in loss?', 'top 10 products by CM2 last month', 'courier RTO for the same list']) {
    ok(listFollowUp({ question: q, prior: [T[0]], prevAssistant: t1.text, isList }) === null, `5a not a list follow-up: "${q}"`);
  }
  ok(listFollowUp({ question: 'same list for november', prior: [T[0]], prevAssistant: t1.text, isList })?.question === T[0], '5b "same list for november" → the root list (the server swaps the period)');
  ok(listFollowUp({ question: T[1], prior: ['D2C revenue last month'], prevAssistant: 'x', isList }) === null, '5c no earlier list → nothing to re-run');
});

// ── 6. every list lane: a top list takes the same follow-up and columns ─────────────────────────────────────────────────
on(() => {
  const q0 = 'top 10 d2c products by gross revenue last month';
  const f = listFollowUp({ question: 'add asp and gm% to that list', prior: [q0], prevAssistant: '| 1 | X |', isList });
  ok(f?.question === q0 && f.detail, '6a "add asp and gm% to that list" after a top list → the same top list with the columns', JSON.stringify(f));
  const w = { ...wantsTopList(P(q0), q0), detail: true };
  const r = topListText({ summary, want: w, ...W });
  ok(/\| Units \| Net revenue \| ASP \| GM % \| CM1 \(₹\) \| CM1 % \| CM2 \(₹\) \| CM2 % \|/.test(r.text) && /\| Gross revenue \|/.test(r.text), '6b the top list keeps its ranked column and adds the detail columns');
  ok(rowsOf(r.text)[0][1] === 'Profitable Product', '6c still ranked by the asked metric (gross revenue)');
});

// ── 7. switch off: list answers exactly as before ────────────────────────────────────────────────────────────────────────
off(() => {
  const w = wantsLossList(P(T[0]), T[0]);
  const t = lossListText({ summary, want: w, ...W });
  ok(!w.v2 && !w.detail && !w.explicit && !t.waAll && !/^Why: |^Action: |n\/m|of it, \d+ products/m.test(t.text), '7a NAVAI_LISTS off: no insight / action / n/m / category share / waAll');
  ok(/^\| # \| Product \| Category \| CM2 \(₹\) \| CM2 % \| Net revenue \|$/m.test(t.text), '7b NAVAI_LISTS off: the compact table as before');
});

// ── 8. WhatsApp: every requested row, split, never "reply more" ──────────────────────────────────────────────────────────
{
  const msgs = fullMessages(t2.text, { question: T[1] });
  const all = msgs.join('\n');
  ok(msgs.length >= 2 && msgs.length <= 4 && msgs.every(m => m.length <= 1500), `8a 20 detail rows → ${msgs.length} WhatsApp messages, each ≤ 1,500 chars`, msgs.map(m => m.length));
  ok(neg.slice(0, 20).every(r => all.includes(r.sc)) && !/reply 'more'/.test(all), '8b all 20 products in the messages, no "reply more"');
  ok(/reply 'more'/.test(toWhatsApp(t2.text, { question: T[1] }).text), '8c (the capped form would have cut it — the reason for waAll)');
  const wa = fs.readFileSync(new URL('../lib/whatsapp.js', import.meta.url), 'utf8');
  ok(/if \(r\.waAll(?:\)| \|\|)/.test(wa) && /fullMessages\(r\.waText \|\| r\.text/.test(wa) && /listMore/.test(wa), '8d whatsapp.js: waAll answers go out in full; "more" after them reaches the list lane');
}

// ── 9. server wiring + helpers ───────────────────────────────────────────────────────────────────────────────────────────
{
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/listFollowUp\(\{ question: uTexts\.at\(-1\)/.test(src) && /listsOn\(\)\) \{/.test(src), '9a server: list follow-ups only with NAVAI_LISTS=1');
  ok(/lossListAnswer\(listIntent, lastUserMsg, pnlDeps, listOpts \|\| \{\}\)/.test(src) && /topListAnswer\(listIntent, lastUserMsg, pnlDeps, listOpts \|\| \{\}\)/.test(src), '9b both list lanes get the follow-up options (rows / offset / columns / period + channel override)');
  ok(/lane\.waAll \? \{ waAll: true \}/.test(src) && /lane\.files\?\.length/.test(src) && /json\.waAll === true/.test(src), '9c waAll and the Excel file are sent with the answer (dashboard + WhatsApp)');
  ok(/list_followup_missed/.test(src), '9d a follow-up no lane takes goes to the agent as the person typed it');
  ok(DETAIL_RE.test('asp, gm%, cm1%, cm2%') && !DETAIL_RE.test('negative CM1 last month') && explicitCount('all 20') === 20 && explicitCount('full list') === 100, '9e detail words / explicit counts');
  ok(anomalyOf({ net: 5000 }) && anomalyOf({ net: 1e6, cm2Pct: -281 }) && !anomalyOf({ net: 1e6, cm2Pct: -60 }), '9f anomaly rule: net < ₹10 K or |%| > 200%');
  const x = await listWorkbook({ title: 'D2C loss list', level: 'product', items: neg.slice(0, 3).map((r, i) => ({ i: i + 1, name: r.sc, cat: r.cat, vals: r })) });
  ok(!x || (/\.xlsx$/.test(x.name) && x.data.length > 100), '9g the Excel attachment is built (xlsx library present)', x?.name);
  const r = await on(async () => lossListAnswer(P(T[0]), T[0], { access: () => ({ ok: true }), getSummary: async () => ({ summary, asOf: W.asOf, source: 'warm' }) }, { n: 20, detail: true, explicit: true }));
  ok(r?.files?.length === 1 && (process.env.NAVAI_HOTFIX_LISTS === '1' ? /Excel attached with all \d+(?: \(\d+ not shown here\))?, every column\./.test(r.text) && /Reply excel for all \d+/i.test(r.waText || '') : /Excel attached with these rows\./.test(r.text) && /Reply 'excel' for the full table\./.test(r.waText || '')) && r.waAll, '9h end to end: Excel attached on the dashboard, "excel" offered on WhatsApp, every row on WhatsApp');
}

console.log(bad ? `\ntest-top20-chat: ${bad} of ${n} FAILED` : `\ntest-top20-chat: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
