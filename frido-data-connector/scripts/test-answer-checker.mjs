// Answer checker (item 17, lib/answerChecker.js, NAVAI_CHECKER): parts answered, numbers traceable, sanity rules, one
// self-correction then code fallback. Offline (no model): the rewrite is simulated. Plus server wiring behind the flag.
//   node scripts/test-answer-checker.mjs
import fs from 'node:fs';
import { checkerOn, missingParts, sanityIssues, checkAnswer, correctionPrompt, finalizeAnswer } from '../lib/answerChecker.js';
import { understand } from '../lib/understand/index.js';
let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 500)}` : ''}`); } };
const now = new Date('2026-12-31T06:00:00Z');
const U = q => understand(q, { now });

ok(checkerOn({}) === false && checkerOn({ NAVAI_CHECKER: '1' }) === true, 'NAVAI_CHECKER off by default');

// 1. parts answered
const q1 = 'D2C revenue last month and how many orders, also RTO %';
const full = '*D2C gross revenue Nov 2026: ₹5.67 Cr*\nOrders: 41,162\nRTO %: 10.6%';
const noRto = '*D2C gross revenue Nov 2026: ₹5.67 Cr*\nOrders: 41,162';
ok(missingParts(U(q1), full).length === 0, 'all three parts answered → nothing missing');
ok(JSON.stringify(missingParts(U(q1), noRto)) === '["rto %"]', 'RTO part missing is found', JSON.stringify(missingParts(U(q1), noRto)));
ok(missingParts(U('amazon sales yesterday aur flipkart ka DRR'), 'Amazon gross sales yesterday ₹12.3 L') .length === 1, 'Hinglish two-part: DRR part missing');
ok(missingParts(U('amazon sales yesterday aur flipkart ka DRR'), 'Amazon gross sales yesterday ₹12.3 L · Flipkart DRR ₹2.1 L / day').length === 0, 'Hinglish two-part answered');
ok(missingParts(U('PCP stock in BLR'), 'nothing about it').length === 0, 'single-part question is never flagged');
ok(missingParts(U('amazon sales yesterday and flipkart sales yesterday'), 'Amazon sales ₹1 L, Flipkart ₹2 L').length === 0, 'same metric on two channels counts once');

// 2. sanity rules
const s = t => sanityIssues(t).map(x => x.rule);
ok(s('RTO %: 112%').includes('rate_over_100'), 'rate above 100% flagged');
ok(!s('RTO % up 120% vs last month').length, 'a change of 120% is not a rate');
ok(!s('RTO %: 10.6%').length && !s('Return %: 99.9%').length, 'normal rates pass');
ok(s('CM2 margin: 140%').includes('margin_beyond_100'), 'margin beyond 100% flagged');
ok(!s('CM2: −12.4% of net revenue').length, 'a negative margin within range passes');
ok(s('Units sold: -120 units').includes('negative_count'), 'negative units flagged');
ok(!s('Units down -120 units vs last week').length, 'a negative change in units is fine');
ok(s('900 units / day over the month (450 units total)').includes('per_day_over_total'), 'per-day above its total flagged');
ok(!s('450 units / day · 3,150 units in the window').length, 'per-day below total passes');
ok(!s('_Source: Sales · RTO 140%_').length, 'source line ignored');

// 3. numbers traceable: the caller's check is used as is
const r3 = checkAnswer({ reading: U('D2C revenue last month'), answer: 'D2C ₹5.67 Cr, 7.77% up', check: () => ['7.77'] });
ok(!r3.ok && r3.untraced[0] === '7.77', 'untraced numbers come from the existing number check');
ok(checkAnswer({ reading: U(q1), answer: full, check: () => [] }).ok, 'a clean answer passes');

// 4. one self-correction, then code fallback
const r4 = checkAnswer({ reading: U(q1), answer: `${noRto}\nReturn %: 140%`, check: () => [] });
const p = correctionPrompt(r4);
ok(/"rto %"/.test(p) && /Return %: 140%/.test(p) && /Output only the corrected answer/.test(p), 'correction prompt lists the missing part and the bad line', p);
const fin = finalizeAnswer(`${noRto}\nReturn %: 140%`, r4);
ok(!/140%/.test(fin.text) && /Not answered here: rto %/.test(fin.text) && fin.fixes.includes('sanity_line_removed') && fin.fixes.includes('missing_part_noted'), 'still wrong after the rewrite → bad line removed, missing part named', fin.text);
ok(finalizeAnswer(full, checkAnswer({ reading: U(q1), answer: full })).text === full, 'clean answer untouched');

// server wiring: behind the flag, after the number check, before the answer guard, one rewrite only
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const at = x => src.indexOf(x);
const c = at('if (checkerOn() && finalText && !hardStop)');
ok(c > at('const cells = fixTableCells(finalText, toolTexts);') && c < at('const cleaned = sanitizeAnswer(finalText'), 'checker sits after the number / cell checks, before the answer guard');
ok((src.slice(c, c + 2500).match(/anthropic\.messages\.create/g) || []).length === 1 && /B\.rewriteOk\(\) && !costCapped/.test(src.slice(c, c + 2500)), 'one self-correction call, budget- and cost-capped');
console.log(`test-answer-checker: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
