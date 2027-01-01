// Change line under comparison headlines (lib/changeLine.js, NAVAI_CHECKER=1; canary 00190/00191 "wow" preview miss). Pure.
//   node scripts/test-change-line.mjs
import fs from 'node:fs';
import { parseCompareHeadline, ensureChangeLine, hasChangeLine } from '../lib/changeLine.js';
import { toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 600)}` : ''}`); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

// the canary answers (agent path), verbatim headlines
eq(parseCompareHeadline('**D2C gross revenue ₹9.79 Cr · 21–27 Dec 2026 (Mon–Sun) vs ₹6.36 Cr · 14–20 Dec 2026 (Mon–Sun) · +54.0% (+₹3.43 Cr)**'), { label: 'D2C gross revenue', prev: '₹6.36 Cr', cur: '₹9.79 Cr', change: '▲ +54.0%' }, '00191 wow headline');
eq(parseCompareHeadline('**D2C gross revenue ₹9.79 Cr · 21–27 Dec 2026 (Mon–Sun), up +54.0% vs ₹6.36 Cr the previous week (14–20 Dec)**'), { label: 'D2C gross revenue', prev: '₹6.36 Cr', cur: '₹9.79 Cr', change: '▲ +54.0%' }, '00190 wow headline');
eq(parseCompareHeadline('*D2C gross revenue ₹6.36 Cr (14–20 Dec, Mon–Sun), up +12.1% vs ₹5.67 Cr (7–13 Dec, Mon–Sun)*'), { label: 'D2C gross revenue', prev: '₹5.67 Cr', cur: '₹6.36 Cr', change: '▲ +12.1%' }, 'WhatsApp-bold headline');
// down, percentages (pp), counts, lakh, no % in the headline (computed)
eq(parseCompareHeadline('**Amazon revenue last month ₹4.10 Cr vs ₹4.50 Cr in Oct, down 8.9%**'), { label: 'Amazon revenue last month', prev: '₹4.50 Cr', cur: '₹4.10 Cr', change: '▼ −8.9%' }, 'down with its own %');
eq(parseCompareHeadline('**Bluedart RTO 9.1% in Nov vs 7.0% in Oct**'), { label: 'Bluedart RTO', prev: '7.0%', cur: '9.1%', change: '▲ +2.1 pp' }, 'percent values → pp');
eq(parseCompareHeadline('**Nasal strip sold 12,400 units last 30 days vs 10,100 units the 30 days before**'), { label: 'Nasal strip sold', prev: '10,100 units', cur: '12,400 units', change: '▲ +22.8%' }, 'counts, % computed');
eq(parseCompareHeadline('**Myntra gross ₹42.5 L this week vs ₹50 L last week**'), { label: 'Myntra gross', prev: '₹50 L', cur: '₹42.5 L', change: '▼ −15.0%' }, 'lakh, % computed');
eq(parseCompareHeadline('**D2C revenue ₹1.00 Cr vs ₹1.00 Cr the week before**'), { label: 'D2C revenue', prev: '₹1.00 Cr', cur: '₹1.00 Cr', change: 'no change' }, 'equal → no change');
// a stated % whose sign the values contradict: the values win
eq(parseCompareHeadline('**D2C revenue ₹4.0 Cr vs ₹5.0 Cr last week, +25.0%**').change, '▼ −20.0%', 'sign from the values when the text contradicts them');
// not period comparisons / not comparisons → untouched
for (const h of ['**Amazon ₹5.2 Cr vs Flipkart ₹3.1 Cr in Nov 2026**', '**D2C ₹5.2 Cr vs Amazon ₹3.1 Cr last week**', '**Bluedart RTO 9.1% vs Delhivery 7.0% in Nov**', '**D2C revenue last 7 days: ₹9.15 Cr**', '**CM2 vs CM1 for D2C in Nov**', '**D2C revenue ₹9 Cr vs 12% RTO last week**', '**Posture corrector vs knee support: which sells more?**'])
  ok(parseCompareHeadline(h) === null, `not a period comparison: ${h}`);

// ensureChangeLine
const ans = '**D2C gross revenue ₹9.79 Cr · 21–27 Dec 2026 (Mon–Sun) vs ₹6.36 Cr · 14–20 Dec 2026 (Mon–Sun) · +54.0% (+₹3.43 Cr)**\n\nThe jump was almost entirely volume-driven.\n\nSource: Sales page · D2C';
const out = ensureChangeLine(ans);
ok(out.split('\n')[2] === 'D2C gross revenue: ₹6.36 Cr → ₹9.79 Cr (▲ +54.0%)' && out.split('\n')[1] === '' && out.split('\n')[3] === '', 'line inserted right under the headline, blank lines around', out);
ok(out.replace('\n\nD2C gross revenue: ₹6.36 Cr → ₹9.79 Cr (▲ +54.0%)', '') === ans, 'nothing else changes');
ok(ensureChangeLine(out) === out, 'idempotent (an answer with the line is left alone)');
ok(hasChangeLine('Gross: ₹1 Cr → ₹2 Cr (▲ +100%)') && !hasChangeLine('₹1 Cr → ₹2 Cr') && !hasChangeLine('▲ 5%'), 'hasChangeLine needs → and ▲/▼ on one line');
const withTable = '**D2C CM2 Nov vs Oct**\n\n| Metric | Oct | Nov | Change |\n|---|---|---|---|\n| CM2 | 12% | 14% | +2.0 pp |';
ok(ensureChangeLine(withTable) === withTable, 'headline without two values: unchanged (the table is laid out by waFormat)');
ok(ensureChangeLine('') === '' && ensureChangeLine('Plain answer.') === 'Plain answer.', 'empty / plain: unchanged');
const code = 'D2C gross revenue ₹9.79 Cr (21–27 Dec) vs ₹6.36 Cr (14–20 Dec)\nBy channel:\n- MyFrido ₹8 Cr';
ok(ensureChangeLine(code).split('\n')[2] === 'D2C gross revenue: ₹6.36 Cr → ₹9.79 Cr (▲ +53.9%)' && ensureChangeLine(code).split('\n')[3] === '', 'code-lane answer (no bold, no % stated): change computed from its own values', ensureChangeLine(code));
// WhatsApp: the line survives the layout and the preview check (" → ") passes
const wa = toWhatsApp(out, { baseUrl: 'https://frido-navigator.vercel.app' }).text;
ok(/ → /.test(wa) && /▲ \+54\.0%/.test(wa), 'WhatsApp text keeps the change line (preview compare_arrows check)', wa);
ok(!/ → /.test(toWhatsApp(ans, { baseUrl: 'https://frido-navigator.vercel.app' }).text), 'without the fix the same answer has no → line (the canary miss)');

// server wiring: every answer through out.send, code lanes and agent, waText too; behind NAVAI_CHECKER; never refusals / lookups
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const i = src.indexOf('const withLine = ensureChangeLine(text);');
ok(i > 0 && /if \(checkerOn\(\) && st === 200 && !obj\.error && !meta\.denied && !obj\.denied && meta\.path !== 'lookup'\)/.test(src.slice(i - 400, i)), 'server: in out.send, behind NAVAI_CHECKER, not for refusals / lookups / errors');
ok(/const w = ensureChangeLine\(obj\.waText\)/.test(src), 'server: code-lane WhatsApp text gets the line too');
ok(i < src.indexOf('withReadingLine(text, conv.readingLine)'), 'server: before the reading line / labels (the headline is still the first line)');

console.log(`test-change-line: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
