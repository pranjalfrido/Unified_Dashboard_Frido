// The grader reads only the answer's HEADLINE number, in the metric's unit (15 Dec 2026: row 127 "passed" on a wrong 21.76 %
// because another number in the answer was near 11.6). Offline, synthetic answers shaped like the canary's.
//   node scripts/test-grader.mjs
import { parseGrade, headline, grade } from './grade-test-set.mjs';

let bad = 0; const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x !== '' ? ' -> ' + x : ''}`); if (!c) bad++; };
const pct = (v, tol) => parseGrade(`grade=${v}±${tol}`, `${v}%`);
const h = (g, t) => headline(g, t)?.n;

const ndr = pct(11.6, 1.5);
const a127 = '**NDR % for November 2026 was 21.76%** — 45,717 NDR shipments out of 2,10,091 total forward shipments.\n\n| Courier | NDR % |\n|---|---|\n| Delhivery | 11.9% |';
check('row 127 canary answer: headline 21.76 %, FAILS (a table value near 11.6 no longer passes it)', h(ndr, a127) === 21.76 && !grade(ndr, a127));
check('the correct headline passes', grade(ndr, '**NDR % for November 2026: 11.62%** (24,307 of 2,09,203 shipments).'));
check('"Unverified, please cross-check" opening is skipped', h(pct(78.45, 1.5), 'Unverified, please cross-check Logistics → Performance:\n\n**FASR for November 2026: 77.79%** (of attempted shipments)') === 77.79);
check('dates and counts in the first sentence are not a % headline', h(ndr, 'For 1–30 Nov 2026, 24,307 shipments needed a re-attempt, an NDR % of 11.62%. More text 9%.') === 11.62);
check('first bolded % wins over a later plain one', h(ndr, 'Here it is:\n\n**NDR %: 12.1%**\n\nIn October it was 11.6%.') === 12.1);
check('a bold product line without a % is skipped (row 126 shape)', h(pct(14.2, 0.5), '**Napa Zero Sneakes, 12 SKUs** — noted.\n\n**Zero-attempt RTO as a share of RTO: 14.22%**') === 14.22);
check('no number in the unit -> no headline -> fail', !grade(ndr, 'The NDR % is not available. Let me fetch it.'));
const cr = parseGrade('grade=60.93Cr±2%', '₹60.93 Cr');
check('crore unit: "₹60.9 Cr" headline, a % earlier in the sentence ignored', headline(cr, 'Net revenue grew 4.1% to **₹60.9 Cr** last month.')?.crore === 60.9 && grade(cr, 'Net revenue grew 4.1% to **₹60.9 Cr** last month.'));
const cnt = parseGrade('grade=1224±100', '1,224');
check('count unit: the year and the day are not the headline', h(cnt, 'In Nov 2026 (1–30 Nov), **1,224** shipments were Z-RTO.') === 1224);
console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
