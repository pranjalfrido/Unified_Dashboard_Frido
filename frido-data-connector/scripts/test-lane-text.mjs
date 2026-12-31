// Fix 4 (31 Dec 2026): Devanagari and Hinglish sales questions reach the same lanes as their English twin (lib/understand/laneText.js,
// applied to every user message by server.js when NAVAI_UNDERSTAND=1). Route = the intent's metrics / channel / entity / period +
// the product sales lane predicate, with the product names the server passes. Offline.
import fs from 'node:fs';
import { buildCatalog } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { wantsProductSales } from '../lib/productSales.js';
import { laneText } from '../lib/understand/laneText.js';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name} ${x}`); } };
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([...R('Nasal Strips', 'Personal Care', 'FR-NS-15'), ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15'), ...R('Lapdesk Pillow', 'Pillows', 'FR-LDP-1'), ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7')]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Pillows', 'Footwear'] };
const now = new Date('2026-12-31T06:00:00Z');
const route = q => { const t = laneText(q).text; const it = parseIntent(t, { now, names }); return JSON.stringify({ m: it.metrics, ch: it.channel || null, e: it.entity?.name || it.entity || null, p: it.period ? `${it.period.start}..${it.period.end}` : null, ps: !!wantsProductSales(it, t) }); };
const PAIRS = [
  ['पिछले महीने अमेज़न पर नेज़ल स्ट्रिप की बिक्री', 'nasal strip sales on amazon last month'],
  ['pichhle mahine amazon par nasal strip ki bikri', 'nasal strip sales on amazon last month'],
  ['nasal strip ki bikri pichle mahine amazon pe', 'nasal strip sales on amazon last month'],
  ['अमेज़न पर नेज़ल स्ट्रिप की बिक्री पिछले 7 दिन', 'nasal strip sales on amazon last 7 days'],
  ['फ्लिपकार्ट पर तकिया की बिक्री पिछले महीने', 'pillow sales on flipkart last month'],
  ['lapdesk pillow ki bikri kal', 'lapdesk pillow sales yesterday'],
];
for (const [h, e] of PAIRS) { const a = route(h), b = route(e); ok(a === b, `"${h}" routes like "${e}"`, `\n  hi ${a}\n  en ${b}`); }
ok(JSON.parse(route('पिछले महीने अमेज़न पर नेज़ल स्ट्रिप की बिक्री')).ps, 'the Devanagari question reaches the product sales lane');
const u = JSON.parse(route('nasal strip kitna bika amazon pe last month'));
ok(u.ps && u.m.includes('units'), '"kitna bika" → units, product sales lane', JSON.stringify(u));
ok(laneText('FR-NSP-15 ki bikri').text === 'FR-NSP-15 ki sales' && laneText('#MF0224230118 kahan hai').changed === false, 'codes untouched; nothing to rewrite → unchanged');
ok(!laneText('amazon sales last month').changed && !laneText('D2C CM2 last month').changed, 'English questions never rewritten');
// the rewrite never turns a question into a different metric for any question-bank row without Hinglish sales words
const csv = fs.readFileSync(new URL('../../docs/pulse_test_set.csv', import.meta.url), 'utf8');
const changed = csv.split('\n').slice(1).map(l => l.split(',')[2] || '').filter(q => q && laneText(q).changed && !/[\u0900-\u097F]|bikri|bika|biki|bike/i.test(q));
ok(changed.length === 0, 'no other question-bank row is rewritten', changed.join(' | '));
// server wiring: behind the flag, before lastUserMsg is read
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(src.indexOf('const lt = laneText(') > 0 && src.indexOf('const lt = laneText(') < src.indexOf('const lastUserMsg = String(') && /if \(understandOn\(\)\) \{\r?\n\s+let n = 0;/.test(src), 'server: rewrite behind NAVAI_UNDERSTAND, before the question is read');
console.log(`test-lane-text: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
