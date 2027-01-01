// Understanding layer (lib/understand, phase 1, 31 Dec 2026): field-level accuracy of the structured reading on 200+ phrasings
// (English / Hinglish / Devanagari, typos, follow-ups, corrections, multi-part, ambiguous, ids, couriers, events, non-data).
// Target ≥ 97% field accuracy overall and per language; ambiguous cases must produce the right clarifying question.
// Offline: a small product catalog; fixed clock 31 Dec 2026 00:23 IST. Writes nothing.
import fs from 'node:fs';
import { buildCatalog } from '../lib/productMatch.js';
import { understand, clarifyText, readingLine, blockedAreas, DEFAULTS } from '../lib/understand/index.js';
import { normalize, amounts } from '../lib/understand/normalize.js';
import { readTime, _setCalendar, calendar } from '../lib/understand/time.js';
import { aiRead, mergeAi, needsAi, aiCostInr, aiEnabled, AI_MAX_INR } from '../lib/understand/aiReader.js';
import { nonDataReply, examplesFor } from '../lib/understand/replies.js';
import { mask, learn, shouldLearn } from '../lib/understand/learn.js';
import { understandStep, understandOn, withReadingLine } from '../lib/understand/step.js';
import { set2 } from './understand-set-2.mjs';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 500)}` : ''}`); } };
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15', 'FR-NSP-30'), ...R('Nasal Strips', 'Personal Care', 'FR-NS-15', 'FR-NS-30'),
  ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-M1'), ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-M1'), ...R('Ultimate Pro Posture Corrector', 'Orthotics', 'FR-UPPC-G'),
  ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'), ...R('Lapdesk Pillow', 'Pillows', 'FR-LDP-1'), ...R('Dual Gel Insoles', 'Insoles', 'FR-DGI-M'),
  ...R('Knee Rest Pillow', 'Pillows', 'FR-KRP-1'), ...R('Orthotics Knee Cap', 'Orthotics', 'FR-OKC-1'),
]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Orthotics', 'Footwear', 'Pillows', 'Insoles'] };
const now = new Date('2026-12-31T00:23:00+05:30');
const U = (q, extra = {}) => understand(q, { now, names, catalog, ...extra });

// ── 1. templated phrasings ───────────────────────────────────────────────────────────────────────────────────────────────
const P = [['nasal strip', ['Nasal Strips']], ['nasal strip pro', ['Nasal Strip Pro']], ['PCP', ['Orthotics Posture Corrector Pro']], ['lapdesk pillow', ['Lapdesk Pillow']], ['slippers', ['Cloud Comfort Slippers']]];
const C = [['amazon', 'amazon'], ['flipkart', 'flipkart'], ['myntra', 'myntra'], ['d2c', 'd2c'], ['blinkit', 'blinkit']];
const T = [['last month', 'last_month', '2026-11-01', '2026-11-30'], ['last 7 days', 'last_n_days', '2026-12-24', '2026-12-30'], ['yesterday', 'yesterday', '2026-12-30', '2026-12-30'], ['this month', 'mtd', '2026-12-01', '2026-12-30'], ['last week', 'last_week', '2026-12-21', '2026-12-27'], ['in Q2', 'quarter', '2026-07-01', '2026-09-30']];
const TH = [['pichhle mahine', 'last_month', '2026-11-01', '2026-11-30'], ['kal', 'yesterday', '2026-12-30', '2026-12-30'], ['pichhle 7 din', 'last_n_days', '2026-12-24', '2026-12-30'], ['is mahine', 'mtd', '2026-12-01', '2026-12-30'], ['pichhle hafte', 'last_week', '2026-12-21', '2026-12-27']];
const M = [['sales', 'gross_revenue'], ['units', 'units'], ['orders', 'orders'], ['DRR', 'drr'], ['return %', 'returns_pct'], ['CM2', 'cm2'], ['ad spend', 'ad_spend'], ['stock', 'stock']];
const MH = [['kitna bika', 'units'], ['ki sale', 'gross_revenue'], ['ke orders', 'orders'], ['ka DRR', 'drr'], ['ka return %', 'returns_pct'], ['ka CM2', 'cm2']];
const cases = [];
let k = 0;
for (let i = 0; i < 120; i++) {
  const p = P[i % P.length], c = C[(i * 3 + 1) % C.length], t = T[(i * 7 + 2) % T.length], m = M[(i * 5 + k++) % M.length];
  const form = i % 3;
  const q = form === 0 ? `${m[0]} of ${p[0]} on ${c[0]} ${t[0]}` : form === 1 ? `${p[0]} ${m[0]} ${c[0]} ${t[0]}` : `what was ${p[0]} ${m[0]} on ${c[0]} ${t[0]}?`;
  cases.push({ q, lang: 'en', want: { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m[1]], task: 'lookup', language: 'en' } });
}
for (let i = 0; i < 60; i++) {
  const p = P[(i + 2) % P.length], c = C[(i * 2) % C.length], t = TH[(i * 3 + 1) % TH.length], m = MH[(i * 5 + 3) % MH.length];
  const q = m[0] === 'kitna bika' ? `${c[0]} pe ${p[0]} ${t[0]} ${m[0]}` : `${p[0]} ${m[0]} ${c[0]} pe ${t[0]}`;
  cases.push({ q, lang: 'hinglish', want: { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m[1]], task: 'lookup', language: 'hinglish' } });
}
// Devanagari
const HP = [['नेज़ल स्ट्रिप', ['Nasal Strips']], ['नेज़ल स्ट्रिप प्रो', ['Nasal Strip Pro']]];
const HC = [['अमेज़न', 'amazon'], ['फ्लिपकार्ट', 'flipkart'], ['मिंत्रा', 'myntra']];
const HT = [['पिछले महीने', 'last_month', '2026-11-01', '2026-11-30'], ['कल', 'yesterday', '2026-12-30', '2026-12-30'], ['इस महीने', 'mtd', '2026-12-01', '2026-12-30']];
const HM = [['की बिक्री', 'gross_revenue'], ['कितना बिका', 'units'], ['के ऑर्डर', 'orders']];
for (let i = 0; i < 18; i++) {
  const p = HP[i % 2], c = HC[i % 3], t = HT[(i + 1) % 3], m = HM[(i * 2) % 3];
  cases.push({ q: `${c[0]} पर ${p[0]} ${m[0]} ${t[0]}`, lang: 'hindi', want: { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m[1]], task: 'lookup', language: 'hindi' } });
}

// ── 2. hand-written hard cases ───────────────────────────────────────────────────────────────────────────────────────────
const H = [
  // typos / short forms
  ['salse of nasal strp on amazom yestarday', { products: ['Nasal Strips'], channels: ['amazon'], period: ['yesterday', '2026-12-30', '2026-12-30'], metrics: ['gross_revenue'] }],
  ['revnue of lapdesk pilow flipkat last month', { products: ['Lapdesk Pillow'], channels: ['flipkart'], period: ['last_month', '2026-11-01', '2026-11-30'], metrics: ['gross_revenue'] }],
  ['PCP S&D per unit on d2c last month', { products: ['Orthotics Posture Corrector Pro'], channels: ['d2c'], metrics: ['snd'] }],
  ['OPC snd last month amazon', { products: ['Orthotics Posture Corrector'], channels: ['amazon'], metrics: ['snd'] }],
  ['MTD vs LM sales amazon', { channels: ['amazon'], metrics: ['gross_revenue'], task: 'compare' }],
  ['AOV d2c last week', { channels: ['d2c'], metrics: ['aov'], period: ['last_week', '2026-12-21', '2026-12-27'] }],
  ['ASP of nasal strip on amazon last month', { products: ['Nasal Strips'], metrics: ['asp'] }],
  ['QTD revenue flipkart', { channels: ['flipkart'], period: ['qtd', '2026-10-01', '2026-12-30'], metrics: ['gross_revenue'] }],
  ['YTD units PCP', { products: ['Orthotics Posture Corrector Pro'], metrics: ['units'], period: ['ytd', '2026-04-01', '2026-12-31'] }],
  ['FY26 sales of slippers', { products: ['Cloud Comfort Slippers'], period: ['fy', '2025-04-01', '2026-03-31'], metrics: ['gross_revenue'] }],
  ['Q3 FY26 orders amazon', { channels: ['amazon'], period: ['quarter', '2025-10-01', '2025-12-31'], metrics: ['orders'] }],
  ['margin of PCP on amazon last month', { products: ['Orthotics Posture Corrector Pro'], metrics: ['cm2'] }],
  ['cost per unit of lapdesk pillow oct', { products: ['Lapdesk Pillow'], metrics: ['cogs'] }],
  ['S&D cost per unit of lapdesk pillow oct', { products: ['Lapdesk Pillow'], metrics: ['snd'] }],
  // logistics / couriers / locations / ids
  ['RTO % by courier bluedart last week', { couriers: ['Bluedart'], metrics: ['rto_pct'], period: ['last_week', '2026-12-21', '2026-12-27'] }],
  ['delhivery NDR this month', { couriers: ['Delhivery'], metrics: ['ndr_pct'], period: ['mtd', '2026-12-01', '2026-12-30'] }],
  ['FASR of shadowfax last month', { couriers: ['Shadowfax'], metrics: ['fasr_pct'] }],
  ['PCP stock in pune', { products: ['Orthotics Posture Corrector Pro'], locations: ['PNQ'], metrics: ['stock'] }],
  ['nasal strip ka stock bangalore mein', { products: ['Nasal Strips'], locations: ['BLR'], metrics: ['stock'], language: 'hinglish' }],
  ['DOI of slippers in gurgaon', { products: ['Cloud Comfort Slippers'], locations: ['GGN'], metrics: ['doi'] }],
  ['order #MF0224230118 status', { ids: { order: ['#MF0224230118'] }, task: 'lookup_by_id' }],
  ['where is order MF0224230118', { ids: { order: ['#MF0224230118'] }, task: 'lookup_by_id' }],
  ['FR-NSP-15 units on amazon last 7 days', { skus: ['FR-NSP-15'], channels: ['amazon'], metrics: ['units'] }],
  // events / LY / weekdays
  ['diwali week sales vs LY', { period: ['event', '2026-11-05', '2026-11-11'], comparison: ['2025-11-05', '2025-11-11'], metrics: ['gross_revenue'] }],
  ['big billion days flipkart sales', { period: ['event', '2026-09-23', '2026-10-02'], channels: ['flipkart'] }],
  ['prime day nasal strip units', { period: ['event', '2026-07-12', '2026-07-14'], products: ['Nasal Strips'], metrics: ['units'] }],
  ['last monday d2c orders', { period: ['day', '2026-12-28', '2026-12-28'], channels: ['d2c'], metrics: ['orders'] }],
  ['pichhle somvar ki sale amazon', { period: ['day', '2026-12-28', '2026-12-28'], channels: ['amazon'], metrics: ['gross_revenue'], language: 'hinglish' }],
  ['parso ki sale', { period: ['day', '2026-12-29', '2026-12-29'], metrics: ['gross_revenue'] }],
  ['oct to dec sales myntra', { period: ['months', '2026-10-01', '2026-12-30'], channels: ['myntra'] }],
  ['1-15 nov orders flipkart', { period: ['range', '2026-11-01', '2026-11-15'], channels: ['flipkart'], metrics: ['orders'] }],
  ['26th ki sale d2c', { period: ['day', '2026-12-26', '2026-12-26'], channels: ['d2c'] }],
  // tasks
  ['why did myntra slow in nov', { task: 'why', channels: ['myntra'], period: ['month', '2026-11-01', '2026-11-30'] }],
  ['nasal strip sales kyun gire amazon pe', { task: 'why', products: ['Nasal Strips'], channels: ['amazon'] }],
  ['which channel grew fastest for insoles last quarter', { task: 'ranking', products: ['Dual Gel Insoles'] }],
  ['top 10 products on amazon last month', { task: 'ranking', channels: ['amazon'] }],
  ['is slipper demand seasonal?', { task: 'trend', products: ['Cloud Comfort Slippers'] }],
  ['nasal strip sales trend last 12 weeks', { task: 'trend', products: ['Nasal Strips'], period: ['last_n_days', '2026-10-08', '2026-12-30'] }],
  ['last 180 days best sales window of nasal strip atleast of 7 days', { task: 'window', products: ['Nasal Strips'], period: ['last_n_days', '2026-07-04', '2026-12-30'] }],
  ['PCP Amazon pe peak week konsa tha', { task: 'window', products: ['Orthotics Posture Corrector Pro'], channels: ['amazon'], language: 'hinglish' }],
  ['amazon vs flipkart sales last month', { task: 'compare', channels: ['amazon', 'flipkart'] }],
  ['d2c sales by channel last month', { task: 'breakdown', channels: ['d2c'] }],
  ['sku wise units of nasal strip amazon', { task: 'breakdown', products: ['Nasal Strips'], metrics: ['units'] }],
  ['what should we do about falling PCP sales', { task: 'plan', products: ['Orthotics Posture Corrector Pro'] }],
  ['nasal strip ke liye kya karein', { task: 'plan', products: ['Nasal Strips'] }],
  ['what is CM2', { task: 'definition', metrics: ['cm2'] }],
  ['how is DRR calculated', { task: 'how_calculated', metrics: ['drr'] }],
  ['DRR kaise nikala', { task: 'how_calculated', metrics: ['drr'], language: 'hinglish' }],
  ['help', { task: 'help', nonData: 'help' }],
  ['what can you do', { task: 'help', nonData: 'help' }],
  // non-data
  ['hi', { nonData: 'greeting' }], ['Namaste', { nonData: 'greeting' }], ['good morning', { nonData: 'greeting' }],
  ['thanks', { nonData: 'thanks' }], ['shukriya', { nonData: 'thanks' }], ['you are useless and stupid', { nonData: 'abusive' }], ['???', { nonData: 'unclear' }],
  // multi-part
  ['amazon sales and stock of PCP', { parts: 2, metrics: ['gross_revenue', 'stock'], products: ['Orthotics Posture Corrector Pro'] }],
  ['nasal strip units on amazon aur return % on flipkart', { parts: 2, metrics: ['units', 'returns_pct'] }],
  ['d2c orders last week; also RTO % last week', { parts: 2 }],
  ['nasal strip and nasal strip pro sales on amazon', { parts: 1, products: ['Nasal Strips', 'Nasal Strip Pro'] }],
  // amounts
  ['products above 1.5 cr sales last month', { amounts: [15000000] }], ['orders above 20k value', { amounts: [20000] }], ['15 L ad spend', { amounts: [1500000] }],
];
for (const [q, want] of H) cases.push({ q, lang: want.language || (/[\u0900-\u097F]/.test(q) ? 'hindi' : 'en_or_hinglish'), want });
// part 2 (item c, 31 Dec 2026): 240+ phrasings in new sentence shapes (scripts/understand-set-2.mjs)
cases.push(...set2());

// ── 3. score ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const fieldScore = { total: 0, right: 0 }, byField = {}, byLang = {}, misses = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const cse of cases) {
  const r = U(cse.q);
  const got = {
    products: r.products, skus: r.skus, channels: r.channels, period: r.period ? [r.period.kind, r.period.start, r.period.end] : null, comparison: r.comparison ? [r.comparison.start, r.comparison.end] : null,
    metrics: r.metrics, task: r.task, language: r.language, couriers: r.couriers, locations: r.locations, ids: Object.fromEntries(Object.entries(r.ids).filter(([, v]) => v.length)), nonData: r.nonData, parts: r.parts.length, amounts: r.amounts.map(a => a.value),
  };
  for (const [f, w] of Object.entries(cse.want)) {
    let g = got[f];
    let right = same(g, w);
    if (f === 'metrics' && !right) right = w.every(x => g.includes(x)) && g.length <= w.length + 0;   // order-free
    if (f === 'products' && !right) right = same([...g].sort(), [...w].sort());
    if (f === 'channels' && !right) right = same([...g].sort(), [...w].sort());
    fieldScore.total++; if (right) fieldScore.right++;
    const bf = byField[f] ||= { total: 0, right: 0 }; bf.total++; if (right) bf.right++;
    const lang = cse.lang === 'en_or_hinglish' ? r.language : cse.lang;
    const bl = byLang[lang] ||= { total: 0, right: 0 }; bl.total++; if (right) bl.right++;
    if (!right) misses.push(`${cse.q} :: ${f} want ${JSON.stringify(w)} got ${JSON.stringify(g)}`);
  }
}
const pct = x => (x.right / x.total * 100).toFixed(1);
console.log(`understanding: ${cases.length} phrasings, ${fieldScore.total} fields, ${pct(fieldScore)}% right`);
console.log('by field:', Object.entries(byField).map(([f, x]) => `${f} ${pct(x)}% (${x.total})`).join(' · '));
console.log('by language:', Object.entries(byLang).map(([f, x]) => `${f} ${pct(x)}% (${x.total})`).join(' · '));
if (misses.length) console.log('misreadings:\n  ' + misses.slice(0, 40).join('\n  '));
ok(cases.length >= 500, '3a at least 500 phrasings', cases.length);
ok(fieldScore.right / fieldScore.total >= 0.97, '3b ≥ 97% field accuracy overall', pct(fieldScore));
for (const [lang, x] of Object.entries(byLang)) ok(x.right / x.total >= 0.97, `3c ≥ 97% for ${lang}`, pct(x));
if (process.env.WRITE_SAMPLE) {
  const sample = cases.filter((_, i) => i % 2 === 0).slice(0, 100);
  fs.writeFileSync(new URL('../../docs/navai_understanding_sample.csv', import.meta.url), ['id,question,language', ...sample.map((c, i) => `${i + 1},"${c.q.replace(/"/g, '""')}",${c.lang === 'en_or_hinglish' ? 'en' : c.lang}`)].join('\n') + '\n');
}

// ── 4. clarifying questions, defaults, corrections, follow-ups ───────────────────────────────────────────────────────────
{
  // 31 Dec 2026: a sales / units / DRR / stock / returns question about 2–4 products of one type is answered for all ("Covers: …");
  // the question is asked for other metrics (CM2 here) or when the products are of different types / more than 4
  const a0 = U('posture corrector sales on amazon last month');
  ok(!a0.clarify && a0.covers?.length === 3, '4a0 small family (3 correctors) + sales → no question, covers all 3', JSON.stringify({ c: a0.clarify, v: a0.covers }));
  // 31 Dec 2026 (Suraj): P&L metrics follow the same rule — 3 correctors + CM2 → no question, covers all 3
  const a1 = U('posture corrector cm2 last month');
  ok(!a1.clarify && a1.covers?.length === 3, '4a1 small family (3 correctors) + CM2 → no question, covers all 3', JSON.stringify({ c: a1.clarify, v: a1.covers }));
  // different product types (a knee pillow and a knee cap) → still one question
  const a = U('knee cm2 last month');
  ok(a.clarify?.field === 'products' && a.clarify.options.length <= 4 && /Which one do you mean by "knee"\?/.test(clarifyText(a.clarify)) && a.clarify.options.includes('Orthotics Knee Cap'), '4a ambiguous product (2 product types) → one question, ≤ 4 numbered options', clarifyText(a.clarify));
  const b = U('sales of zebra blanket on amazon');
  ok(b.clarify?.field === 'products' && /couldn't find/.test(b.clarify.question), '4b unknown product → "Did you mean / couldn\'t find"', JSON.stringify(b.clarify));
  ok(!U('amazon sales').clarify && !U('nasal strip sales').clarify && !U('margin of PCP on amazon last month').clarify, '4c no question for documented defaults (period, "sales", "margin")');
  ok(/this month to yesterday, the default/.test(readingLine(U('nasal strip units on amazon')) || ''), '4d default period said in the "Reading this as" line');
  // correction keeps the other fields
  const first = U('PCP COGS on amazon last month');
  const corr = U('no, I meant S&D', { history: ['PCP COGS on amazon last month'], priorReading: first });
  ok(corr.correction && corr.metrics.includes('snd') && !corr.metrics.includes('cogs') && corr.products[0] === 'Orthotics Posture Corrector Pro' && corr.channels[0] === 'amazon' && corr.period?.start === '2026-11-01', '4e correction changes only the metric', JSON.stringify({ m: corr.metrics, p: corr.products, c: corr.channels, per: corr.period }));
  const notc = U('not cogs', { history: ['PCP COGS on amazon last month'], priorReading: first });
  ok(notc.clarify?.field === 'metrics' && notc.clarify.options.length === 4, '4f "not cogs" with nothing instead → asks which cost', JSON.stringify(notc.clarify));
  // follow-up carries; stock question carries no channel / period
  const f1 = U('same for flipkart', { history: ['PCP sales on amazon last month'], priorReading: U('PCP sales on amazon last month') });
  ok(f1.followUp && f1.channels[0] === 'flipkart' && f1.products[0] === 'Orthotics Posture Corrector Pro' && f1.period?.start === '2026-11-01', '4g "same for flipkart" carries product + period', JSON.stringify({ c: f1.channels, p: f1.products, per: f1.period }));
  const f2 = U('aur uska stock?', { history: ['PCP sales on amazon last month'], priorReading: U('PCP sales on amazon last month') });
  ok(f2.products[0] === 'Orthotics Posture Corrector Pro' && !f2.channels.length && !f2.period, '4h metric-aware carry: no channel / period into a stock question', JSON.stringify({ c: f2.channels, p: f2.products, per: f2.period }));
  ok(U('2').option === 2 && U('dono').option === 'dono' && U('both').option === 'both', '4i numbered / "both" / "dono" option replies');
  ok(DEFAULTS.sales === 'gross_revenue' && DEFAULTS.margin === 'cm2' && DEFAULTS.cost_per_unit === 'cogs', '4j documented defaults');
}

// ── 5. normaliser, time, access ──────────────────────────────────────────────────────────────────────────────────────────
{
  const x = normalize('FR-NSP-15 aur #MF0224230118 ka status, AWB SF123456789MFR');
  ok(x.text.includes('FR-NSP-15') && x.text.includes('#MF0224230118') && x.text.includes('SF123456789MFR'), '5a codes never altered', x.text);
  ok(normalize('अमेज़न पर बिक्री').text === 'amazon par bikri' && normalize('अमेज़न पर बिक्री').language === 'hindi', '5b Devanagari → Roman Hinglish', normalize('अमेज़न पर बिक्री').text);
  ok(amounts('above ₹1.5 cr and 15 L and 20k')?.map(a => a.value).join() === '15000000,1500000,20000', '5c Indian amounts');
  ok(normalize('salse amazom').typos.length === 2, '5d typos recorded');
  ok(calendar().length >= 8 && calendar().every(e => e.name && e.start && e.end && Array.isArray(e.aliases)), '5e business calendar loads (editable JSON)');
  const ev = readTime('christmas week sales', { now });
  ok(ev.period?.kind === 'event' && ev.period.start === '2026-12-20' && ev.period.end === '2026-12-26', '5f named event → its dates (cut to yesterday)');
  _setCalendar([{ name: 'Test sale', aliases: ['test sale'], start: '2026-12-01', end: '2026-12-05' }]);
  ok(readTime('test sale units', { now }).period?.start === '2026-12-01', '5g an edited calendar is read');
  _setCalendar(null);
  const sales = { access: { isAdmin: false, tabs: ['ask', 'sales:all', 'inventory'] } };
  ok(blockedAreas(U('PCP CM2 on amazon last month'), sales).some(b => b.area === 'pnl') && !blockedAreas(U('PCP sales on amazon last month'), sales).length, '5h blocked areas from the gate\'s own rules');
}

// ── 6. AI backup reader (mock model), replies, learning log, the flagged step ───────────────────
{
  const mock = (text, usage = { input_tokens: 2500, output_tokens: 120 }) => ({ calls: 0, messages: { create: async function () { mock.last = arguments[0]; return { content: [{ type: 'text', text }], usage }; } } });
  const c1 = mock('{"metrics":["units","made_up"],"products":["Nasal Strips","Fake Product"],"channels":["amazon","mars"],"task":"trend","language":"en","period_words":"last month"}');
  const r1 = await aiRead('how did the nose thing do', { client: c1, products: ['Nasal Strips', 'Lapdesk Pillow'] });
  ok(r1.ok && r1.fields.metrics.join() === 'units' && r1.fields.products.join() === 'Nasal Strips' && r1.fields.channels.join() === 'amazon' && r1.fields.task === 'trend', '6a AI reader output validated against allowed lists', JSON.stringify(r1.fields));
  ok(r1.costInr > 0 && r1.costInr <= AI_MAX_INR, '6b AI reader cost ≤ ₹0.50 per use (2.5k in / 120 out on Haiku 5.5)', r1.costInr);
  ok(aiCostInr('unknown-model', { input_tokens: 2500, output_tokens: 300 }) <= AI_MAX_INR, '6c worst-case price still ≤ ₹0.50');
  ok(!/\d{3,}/.test(mock.last.messages[0].content.split('QUESTION:')[0].replace(/[A-Z]{2}-[A-Z]+-\d+/g, '')), '6d prompt carries no data numbers');
  const r2 = await aiRead('x', { client: mock('sorry, cannot') });
  ok(!r2.ok && r2.reason === 'not JSON', '6e non-JSON → ignored');
  const r3 = await aiRead('x', { client: { messages: { create: async () => { throw new Error('credit balance too low'); } } } });
  ok(!r3.ok && /model error/.test(r3.reason), '6f model error → ignored, rule reading stands');
  const vague = U('how did the nose thing do');
  ok(needsAi(vague) && !needsAi(U('nasal strip units on amazon last month')) && !needsAi(U('hi')), '6g AI reader only when the rule reading is unsure');
  const merged = mergeAi(vague, r1);
  ok(merged.metrics.join() === 'units' && merged.confidence.metrics === 'medium' && merged.ai.used, '6h AI fills only empty fields, marked medium');
  ok(mergeAi(U('PCP CM2 last month'), { ok: true, fields: { metrics: ['units'], products: [], channels: [], task: null } }).metrics.includes('cm2'), '6i AI never overrides a rule-read field');
  ok(!aiEnabled({}) && aiEnabled({ NAVAI_UNDERSTAND_AI: '1' }) && !understandOn({}) && understandOn({ NAVAI_UNDERSTAND: '1' }), '6j both flags default OFF');
  // replies: the menu shows only tabs this person can open
  const salesInv = { name: 'Test User', access: { isAdmin: false, tabs: ['ask', 'sales:all', 'inventory', 'inventory:allocation'] } };
  const admin = { access: { isAdmin: true } };
  const ex = examplesFor(salesInv, 8).join(' | ');
  ok(examplesFor(salesInv).length === 6 && examplesFor(salesInv)[5] === 'Why did Amazon sales change last week?' && !examplesFor({ access: { isAdmin: false, tabs: ['ask', 'inventory'] } }).some(q => /^Why/.test(q)) && !/CM2|ROAS|Ad spend|courier|Repeat rate|Cost per unit/i.test(ex), '6k help menu: 5 examples + a why example (Sales users only); Sales+Inventory never offers P&L / Ads / Logistics / Customer questions', ex);
  ok(/CM2|ROAS/.test(examplesFor(admin, 13).join(' ')), '6l admin menu includes everything');
  const g = nonDataReply('greeting', salesInv);
  ok(/^Hi Test!/.test(g.text) && !/₹|\d+%/.test(g.text), '6m greeting by name, no numbers', g.text);
  ok(/Hinglish/.test(nonDataReply('help', salesInv).text) && /professional/.test(nonDataReply('abusive', salesInv).text) && /didn't catch/.test(nonDataReply('unclear', salesInv).text) && /Koi baat nahi/.test(nonDataReply('thanks', salesInv, { language: 'hinglish' }).text), '6n help / abusive / unclear / thanks replies');
  // learning log: masked, only unsure / clarified / corrected readings
  ok(mask('call 9876543210 or a@b.com about #MF0224230118 SF123456789MFR') === 'call <phone> or <email> about #<id> <id>', '6o PII masked', mask('call 9876543210 or a@b.com about #MF0224230118 SF123456789MFR'));
  const logged = [];
  learn(U('sales of zebra blanket on amazon'), { channel: 'whatsapp' }, e => logged.push(e));
  learn(U('nasal strip units on amazon last month'), {}, e => logged.push(e));
  learn(U('hi'), {}, e => logged.push(e));
  ok(logged.length === 1 && logged[0].target === 'understanding' && logged[0].unknown[0]?.text === 'zebra blanket', '6p learning log: unknown product logged; clear reading and greeting not', JSON.stringify(logged));
  ok(shouldLearn(U('no, I meant S&D', { history: ['PCP COGS on amazon last month'], priorReading: U('PCP COGS on amazon last month') })), '6q corrections are logged');
  // the step (what /chat runs with NAVAI_UNDERSTAND=1)
  const noop = () => {};
  const s1 = await understandStep('hi', { user: salesInv, now, names, catalog, write: noop });
  ok(s1.reply?.kind === 'greeting' && /Test/.test(s1.reply.text), '6r step: greeting → reply');
  const s2 = await understandStep('knee cm2 last month', { user: { ...salesInv, access: { isAdmin: true, tabs: [] } }, now, names, catalog, write: noop });
  ok(s2.reply?.kind === 'clarify' && /1\. /.test(s2.reply.text) && /Reply with the number/.test(s2.reply.text), '6s step: ambiguous product → one numbered question');
  const s3 = await understandStep('पीसीपी का मार्जिन पिछले महीने', { user: salesInv, now, names, catalog, write: noop });
  ok(s3.refuse && /P&L/.test(s3.refuse.text) && !/₹/.test(s3.refuse.text), '6t step: Devanagari "margin" refused for Sales+Inventory, naming the tab', JSON.stringify(s3.refuse || s3.reading?.norm));
  const s4 = await understandStep('nasal strip units on amazon', { user: salesInv, now, names, catalog, write: noop });
  ok(/^Reading this as: units for Nasal Strips on Amazon/.test(s4.line || ''), '6u step: default period → "Reading this as" line', s4.line);
  ok(withReadingLine('Answer', 'Reading this as: x.') === '_Reading this as: x._\n\nAnswer' && withReadingLine('Answer', null) === 'Answer', '6v reading line prefixed once');
  let aiCalls = 0;
  const cl = { messages: { create: async () => { aiCalls++; return { content: [{ type: 'text', text: '{"metrics":["units"],"products":[],"channels":[],"task":"lookup"}' }], usage: { input_tokens: 2000, output_tokens: 60 } }; } } };
  await understandStep('nasal strip units on amazon last month', { user: salesInv, now, names, catalog, client: cl, env: { NAVAI_UNDERSTAND_AI: '1' }, write: noop });
  const s6 = await understandStep('how did the nose thing do', { user: salesInv, now, names, catalog, client: cl, env: { NAVAI_UNDERSTAND_AI: '1' }, write: noop });
  ok(aiCalls === 1 && s6.ai?.ok, '6w step calls the AI reader only for the unsure question', aiCalls);
  await understandStep('how did the nose thing do', { user: salesInv, now, names, catalog, client: cl, env: {}, write: noop });
  ok(aiCalls === 1, '6x AI reader never called with the flag off');
}

// ── 7. robustness over the whole question bank: never throws, never turns a bank question into a greeting / question ──
{
  const csv = fs.readFileSync(new URL('../../docs/pulse_test_set.csv', import.meta.url), 'utf8');
  const rows = []; let cur = '', q = false, row = [];
  for (let i = 0; i < csv.length; i++) { const c = csv[i]; if (q) { if (c === '"' && csv[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += c; }
  let errs = 0; const hit = [];
  for (const r of rows.slice(1)) { if (!r[2]) continue; try { const x = understand(r[2], { now, names }); if (x.nonData || x.clarify) hit.push(r[0]); } catch { errs++; } }
  ok(errs === 0 && hit.length === 0, '7a all question-bank rows read without error and none is intercepted', JSON.stringify({ errs, hit }));
}

console.log(`test-understanding: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
