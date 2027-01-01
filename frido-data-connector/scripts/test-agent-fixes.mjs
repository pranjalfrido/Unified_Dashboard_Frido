// Agent-answer fixes (lib/agentFixes.js, NAVAI_AGENT_FIXES=1) — golden cases from the 1 Jan 2027 QA run on live 00203-yec.
// Offline: pure helpers + the intent parser + a small Sales Allocation fixture + the WhatsApp formatter. No data, no model.
//   node scripts/test-agent-fixes.mjs
import { agentFixesOn, newQuestionOnly, refusalCarry, shiftEmptyMonth, shiftNote, followUpNote, scrubInternal, allocationFollowUp, emptyMonthToDate, monthStartRewrites, monthStartLead, monthStartNote, monthStartAnswer } from '../lib/agentFixes.js';
import { buildCatalog, matchProducts } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { wantsAllocation, compactAllocFile, defaultWindow, allocationAnswer, allocationBreakdown } from '../lib/salesAllocLane.js';
import { readFileSync } from 'fs';

let n = 0, bad = 0;
const ok = (c, m, extra = '') => { n++; if (c) console.log(`ok   ${m}`); else { bad++; console.log(`FAIL ${m}${extra ? ` — ${extra}` : ''}`); } };
const NOW = new Date('2027-01-01T09:00:00+05:30');
const P = (q, history = []) => parseIntent(q, { now: NOW, history });

// 0. switch
ok(agentFixesOn({ NAVAI_AGENT_FIXES: '1' }) && !agentFixesOn({}) && !agentFixesOn({ NAVAI_AGENT_FIXES: '0' }), '0 switch: on only with NAVAI_AGENT_FIXES=1');

// 1. a question with its own subject and period = new question (live: D2C ASP after two AOV turns → "the tab shows it")
const AOV = ['Total AOV this month', 'and in November?'];
for (const [q, h] of [['What was D2C ASP in the last 7 days?', AOV], ['D2C ASP pichle 7 din mein kitna tha?', [...AOV, 'What was D2C ASP in the last 7 days?']], ['Bluedart RTO % this month vs last month', ['D2C P&L this month vs last month', 'D2C revenue last week vs the week before']], ['D2C revenue last week vs the week before', ['Amazon?', 'compare with Oct']]])
  ok(newQuestionOnly(q, P(q, h)), `1 new question, agent gets it alone: "${q}"`);
for (const [q, h] of [['and in November?', ['Total AOV this month']], ['compare with Oct', ['Amazon?']], ['why?', ['total ad spend last 30 days']], ['Critical and low SKUs', ['kitna stock hai PCP ka BLR mein']], ['give me those with asp last month', ['top 20 loss products in d2c']], ['same for last month', ['D2C revenue this month']], ['more', ['sales allocation']], ['ASP?', AOV]])
  ok(!newQuestionOnly(q, P(q, h)), `1 follow-up keeps the chat: "${q}"`);

// 2. refusal carry (live: "which products?" after a refused CM2 question showed Air Shoulder Strip stock)
const REF = "You don't have access to P&L → Channel-wise P&L on the dashboard, so NavAI can't answer P&L numbers (margins, CM1 / CM2, SnD) for you. Ask your admin for access to that tab.";
const chat = (...turns) => turns.map((c, i) => ({ role: i % 2 ? 'assistant' : 'user', content: c }));
const RH = ['why did flipkart CM2 drop this month', 'and amazon?', 'what should we do?'];
for (const q of ['which products?', 'what should we do?', 'why?', 'kaunse products?', 'details?', 'so what is the fix?', 'list them'])
  ok(refusalCarry(chat(RH[0], REF, q), q, P(q, RH.slice(0, 1))) === REF, `2 after a refusal, "${q}" gets the same refusal`);
for (const q of ['D2C sales yesterday', 'which products are out of stock in BLR?', 'stock of PCP', 'Total AOV this month', 'what was amazon revenue last week?'])
  ok(refusalCarry(chat(RH[0], REF, q), q, P(q, RH.slice(0, 1))) === null, `2 a new question after a refusal is answered: "${q}"`);
ok(refusalCarry(chat('D2C sales yesterday', '**D2C gross ₹1.2 Cr** …', 'which products?'), 'which products?', P('which products?', ['D2C sales yesterday'])) === null, '2 no refusal before → nothing carried');
ok(refusalCarry(chat('which products?'), 'which products?', null) === null, '2 first message → nothing carried');

// 3. "this month vs last month" on 1 Jan (no completed day) → Dec vs Nov, labelled
const e3 = P('D2C P&L this month vs last month');
ok(e3.comparison?.days === 0 && /no completed days/.test(e3.comparison.current.label), '3 parser today: empty Jan vs Dec (the bug)');
const s3 = shiftEmptyMonth(e3);
ok(s3.comparison.current.start === '2026-12-01' && s3.comparison.current.end === '2026-12-31' && s3.comparison.previous.start === '2026-11-01' && s3.comparison.previous.end === '2026-11-30', '3 shifted: Dec 2026 vs Nov 2026', JSON.stringify(s3.comparison));
ok(s3.period.start === '2026-12-01' && s3.comparison.likeForLike, '3 current period = Dec, like for like');
ok(/Jan 2027 has no completed day yet/.test(shiftNote(s3)) && /Dec 2026 \(1–31\) vs Nov 2026 \(1–30\)/.test(shiftNote(s3)) && /never answer "nothing to compare"/.test(shiftNote(s3)), '3 agent note says it in the first line', shiftNote(s3));
const b3 = P('Bluedart RTO % this month vs last month'); ok(shiftEmptyMonth(b3).comparison.current.start === '2026-12-01', '3 same for logistics: Bluedart RTO Dec vs Nov');
const jan2 = parseIntent('D2C P&L this month vs last month', { now: new Date('2027-01-05T09:00:00+05:30') });
ok(shiftEmptyMonth(jan2) === jan2 && shiftNote(jan2) === '', '3 on 5 Jan (completed days exist) nothing changes');
const e3y = parseIntent('D2C revenue this month vs last month', { now: new Date('2027-03-01T09:00:00+05:30') });
ok(shiftEmptyMonth(e3y).comparison?.current.start === '2027-02-01' && shiftEmptyMonth(e3y).comparison.previous.start === '2027-01-01' && shiftEmptyMonth(e3y).comparison.current.end === '2027-02-28', '3 1 Mar → Feb (28 days) vs Jan');
ok(shiftEmptyMonth(null) === null && shiftEmptyMonth(P('D2C revenue yesterday')).comparison == null, '3 no comparison → unchanged');

// 4. short follow-up → one line naming the previous question
const f4 = followUpNote('Critical and low SKUs', ['kitna stock hai PCP ka BLR mein'], P('Critical and low SKUs', ['kitna stock hai PCP ka BLR mein']));
ok(/previous question "kitna stock hai PCP ka BLR mein"/.test(f4) && /warehouse/.test(f4), '4 "Critical and low SKUs" after a BLR stock question names it', f4);
ok(/"total ad spend last 30 days"/.test(followUpNote('why?', ['total ad spend last 30 days'], P('why?', ['total ad spend last 30 days']))), '4 "why?" names the ad-spend question');
ok(followUpNote('What was D2C ASP in the last 7 days?', AOV, P('What was D2C ASP in the last 7 days?', AOV)) === '', '4 a new question gets no note');
ok(followUpNote('which products?', [], null) === '' && followUpNote('give me a detailed breakdown of returns by reason for flipkart', ['x'], null) === '', '4 no previous question / long message → no note');

// 5. internal text
const t5 = 'There is no next step to execute here — no tool call was promised and no page was referenced. **D2C revenue ₹1.2 Cr** yesterday.\n\nSource: Sales → D2C';
ok(scrubInternal(t5) === '**D2C revenue ₹1.2 Cr** yesterday.\n\nSource: Sales → D2C', '5 the "no tool call" sentence is removed', JSON.stringify(scrubInternal(t5)));
const keep = '**Ad spend ₹27.4 L** · last 30 days\n\nSource: Ads → Overview\n\nAnalysis · AI-written query on the ads data';
ok(scrubInternal(keep) === keep, '5 designed lines (Source / Analysis) stay');
ok(scrubInternal('I used a tool call.') === 'I used a tool call.', '5 never empties an answer');

// 6. allocation follow-ups stay in the lane (live: "more" / "sku wise" after "sales allocation" went to the agent: ₹459 Cr "total")
for (const q of ['more', 'sku wise', 'SKU-wise', 'location wise', 'by product', 'details', 'full', 'show all please'])
  ok(allocationFollowUp(q, 'sales allocation', wantsAllocation) === `sales allocation ${q}`, `6 "${q}" after "sales allocation" → allocation lane`);
ok(allocationFollowUp('sku wise', 'D2C sales yesterday', wantsAllocation) === null && allocationFollowUp('more', '', wantsAllocation) === null && allocationFollowUp('what about BLR stock', 'sales allocation', wantsAllocation) === null, '6 only right after an allocation question, only breakdown / more words');

const cols = ['sku', 'category', 'subCategory', 'salesType', 'channel', 'channel2', 'facility', 'location', 'region', 'nearestWH', 'date', 'qty', 'rev'];
const dict = { sku: ['FR-PCP-M', 'FR-CPIL-1', 'FR-PCP-L'], category: ['Orthotics', 'Pillows'], subCategory: ['Orthotics Posture Corrector Pro', 'Cervical Pillow'], salesType: ['B2C Order'], channel: ['SHOPIFY'], channel2: ['Shopify'], facility: ['f1'], location: ['PNQ', 'BLR'], region: ['West'], nearestWH: ['PNQ', 'BLR'], date: ['2026-12-18', '2026-12-24', '2026-12-10'] };
const data = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 7000], [1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 6, 3000], [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 2800], [1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 2, 99, 9900]];
const file = compactAllocFile({ asOf: '2026-12-26T00:20:00Z', dateRange: { start: '2026-12-01', end: '2026-12-26' }, lastSalesDate: '2026-12-25', rawRowsCols: cols, rawRowsDict: dict, rawRowsData: data });
const w = defaultWindow(file);
const bs = allocationBreakdown(file, w, 'sku');
ok(bs.count === 3 && bs.units === 20 && bs.rows[0].name === 'FR-PCP-M' && bs.rows[0].units === 10 && bs.rows[0].product === 'Orthotics Posture Corrector Pro' && bs.rows[2].name === 'FR-PCP-L', '6 SKU breakdown in the window (outside row left out), biggest first', JSON.stringify(bs.rows));
const bp = allocationBreakdown(file, w, 'product');
ok(bp.count === 2 && bp.rows[0].name === 'Orthotics Posture Corrector Pro' && bp.rows[0].units === 14 && Math.abs(bp.rows[0].share - 0.7) < 1e-9, '6 product breakdown sums SKUs', JSON.stringify(bp.rows));
const deps = { access: () => ({ ok: true }), load: async () => file };
const plain = await allocationAnswer(null, 'sales allocation', deps);
const withSku = await allocationAnswer(null, 'sales allocation sku wise', { ...deps, breakdown: t => (/\bsku/i.test(t) ? 'sku' : 'product') });
ok(!/Top \d+ of/.test(plain.text), '6 no breakdown asked → the answer is unchanged (no table)');
ok(/\*\*Top 3 of 3 SKUs by units\*\*/.test(withSku.text) && /\| 1 \| FR-PCP-M \| Orthotics Posture Corrector Pro \| 10 \|/.test(withSku.text) && withSku.text.startsWith(plain.text.split('\n')[0]), '6 "sku wise" adds the top-SKU table under the same headline', withSku.text.slice(-400));
const more = await allocationAnswer(null, 'sales allocation more', { ...deps, breakdown: () => 'product' });
ok(/Top 2 of 2 products by units/.test(more.text) && /\| 1 \| Orthotics Posture Corrector Pro \| 14 \|/.test(more.text), '6 "more" adds the top-product table');

// 7. WhatsApp keeps a numbered table's own numbers ("more" = rows 21–40)
const md = `**Rows 21–22**\n\n| # | Product | Category | CM2 (₹) |\n| --- | --- | --- | ---: |\n| 21 | Active Socks | Footwear | −₹1.2 L |\n| 22 | 3D Eye Mask | Sleep | −₹0.9 L |`;
const fmt = async on => { if (on) process.env.NAVAI_AGENT_FIXES = '1'; else delete process.env.NAVAI_AGENT_FIXES; const { toWhatsApp } = await import(`../lib/waFormat.js?v=${on}`); const r = toWhatsApp(md, { cap: false }); return (r.messages || [r.text || r]).flat().map(x => (typeof x === 'string' ? x : x.text)).join('\n'); };
const on7 = await fmt(true), off7 = await fmt(false);
ok(/^21\. Active Socks/m.test(on7) && /^22\. 3D Eye Mask/m.test(on7), '7 on: rows keep 21, 22', on7.slice(0, 300));
ok(/^1\. Active Socks/m.test(off7), '7 off: unchanged (1, 2)', off7.slice(0, 300));
const md1 = `| Product | Units | Revenue |\n| --- | ---: | ---: |\n| A | 5 | ₹500 |\n| B | 3 | ₹300 |`;
process.env.NAVAI_AGENT_FIXES = '1'; { const { toWhatsApp } = await import('../lib/waFormat.js?v=plain'); const r = toWhatsApp(md1, { cap: false }); const t = (r.messages || [r.text || r]).flat().map(x => (typeof x === 'string' ? x : x.text)).join('\n'); ok(/^1\. A/m.test(t) && /^2\. B/m.test(t), '7 a table without # still numbers 1, 2', t); }
delete process.env.NAVAI_AGENT_FIXES;

// 8. server wiring: every hook is behind agentFixesOn()
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/if \(intent && agentFixesOn\(\)\) intent = shiftEmptyMonth\(intent\)/.test(src), '8 intent shift behind the switch');
ok(/if \(!flow && agentFixesOn\(\)\) \{\s*const again = refusalCarry\(messages, lastUserMsg, intent\)/.test(src), '8 refusal carry behind the switch');
ok(/const allocQ = agentFixesOn\(\) && !flow \? allocationFollowUp\(lastUserMsg, prevUserMsg, wantsAllocation\) : null;/.test(src) && /\.\.\.\(agentFixesOn\(\) \? \{ breakdown:/.test(src), '8 allocation follow-up + breakdown behind the switch');
ok(/if \(agentFixesOn\(\) && messages\.length > 1\) \{\s*if \(newQuestionOnly\(lastUserMsg, intent\)\) \{ loopMessages = loopMessages\.slice\(-1\)/.test(src), '8 new-question isolation behind the switch');
ok(/if \(agentFixesOn\(\) && finalText\) \{ const sc = scrubInternal\(finalText\)/.test(src), '8 internal-text scrub behind the switch');

// 9. month start: "this month" on the 1st = 0 complete days → lead line + last month + today so far
for (const q of ['Total AOV this month', 'RTO % this month', 'is mahine ki sales', 'D2C revenue MTD']) {
  const ms = emptyMonthToDate(P(q));
  ok(ms && ms.month === 'Jan 2027' && ms.lastMonth === 'Dec 2026' && ms.today === '1 Jan', `9 "${q}" on 1 Jan → empty month-to-date`, JSON.stringify(ms));
}
ok(emptyMonthToDate(parseIntent('Total AOV this month', { now: new Date('2027-01-05T09:00:00+05:30') })) === null, '9 on 5 Jan → nothing changes');
ok(emptyMonthToDate(P('D2C P&L this month vs last month')) === null && emptyMonthToDate(P('D2C revenue last month')) === null && emptyMonthToDate(null) === null, '9 comparisons / other periods → not this rule');
ok(emptyMonthToDate(parseIntent('D2C revenue this month', { now: new Date('2027-03-01T08:00:00+05:30') }))?.lastMonth === 'Feb 2027', '9 1 Mar → last month Feb 2027');
const rw = monthStartRewrites('Total AOV this month');
ok(rw.lastMonth === 'Total AOV last month' && rw.today === 'Total AOV today', '9 rewrites: last month / today', JSON.stringify(rw));
ok(monthStartRewrites('is mahine ki sales D2C').lastMonth === 'last month sales D2C' && monthStartRewrites('D2C revenue MTD').today === 'D2C revenue today', '9 Hinglish / MTD rewrites');
ok(monthStartRewrites('D2C revenue yesterday') === null, '9 no this-month words → no rewrite');
const ms9 = emptyMonthToDate(P('Total AOV this month'));
ok(/^\*\*Jan 2027 has no completed day yet\*\* \(0 complete days this month\)/.test(monthStartLead(ms9)) && /last month \(Dec 2026\) and today so far \(1 Jan, still in progress\)/.test(monthStartLead(ms9)), '9 lead line', monthStartLead(ms9));
const a9 = monthStartAnswer(ms9, '**AOV ₹1,531** · Dec 2026', '**AOV ₹1,402** · today so far');
ok(a9.split('\n')[0] === monthStartLead(ms9) && /\*\*Last month · Dec 2026\*\*\n\*\*AOV ₹1,531\*\*/.test(a9) && /\*\*Today so far · 1 Jan \(partial\)\*\*\n\*\*AOV ₹1,402\*\*/.test(a9), '9 combined answer: lead, last month, today (partial)', a9);
ok(/0 complete days/.test(monthStartNote(ms9)) && /Never present Dec 2026 as "this month"/.test(monthStartNote(ms9)), '9 agent note when a lane declines');
ok(/const monthStart = agentFixesOn\(\) && !flow \? emptyMonthToDate\(intent\) : null;/.test(src) && /if \(monthStart\) fixNotes\.push\(monthStartNote\(monthStart\)\)/.test(src) && /if \(monthStart && finalText && !\/no completed day\|0 complete days\/i/.test(src), '9 server: lanes first, agent note + lead line fallback, behind the switch');

// 10. stock question on a small same-name family → each product + total, no "which one?"
const subs10 = ['Orthotics Posture Corrector', 'Orthotics Posture Corrector Pro', 'Orthotics Posture Corrector Seat', 'Ultimate Cozy Pillow', 'Ultimate Cozy Classic Pillow', 'Cervical Pillow'];
const cat10 = buildCatalog(subs10.map((s, i) => ({ Sub_category: s, Category_Name: 'X', Product_Code: `FR-X${i}-M1`, Name: '' })));
const m10 = (q, on) => { if (on) process.env.NAVAI_AGENT_FIXES = '1'; else delete process.env.NAVAI_AGENT_FIXES; const m = matchProducts(cat10, q).mentions[0]; delete process.env.NAVAI_AGENT_FIXES; return m; };
for (const q of ['Posture corrector inventory', 'posture corrector stock in BLR', 'posture corrector ka kitna stock hai', 'posture corrector DOI'])
  { const m = m10(q, true); ok(m.small === true && m.distinct === false && m.matches.length === 3, `10 on: "${q}" = one family of 3, no "which one?"`); }
ok(m10('posture corrector sales yesterday', true).small === false && m10('posture corrector sales yesterday', true).distinct === true, '10 on: a SALES question on corrector + seat still asks (different types)');
ok(m10('Posture corrector inventory', false).small === false, '10 off: unchanged (asks)');
ok(m10('pillow stock', true).small === true && m10('pillow stock', false).small === true, '10 same-type family already answered whole, on and off');
console.log(bad ? `\ntest-agent-fixes: ${bad} of ${n} FAILED` : `\ntest-agent-fixes: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
