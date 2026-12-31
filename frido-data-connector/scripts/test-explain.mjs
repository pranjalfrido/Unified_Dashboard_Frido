// "How did you calculate this?" (item 20, lib/explain.js): the last answer's method / period / source, never its numbers,
// per person and channel, 2-hour memory; only the "this / that / it" form triggers (named metrics stay definition questions).
import { remember, recall, explainText, EXPLAIN_LAST, _clearExplain } from '../lib/explain.js';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name} ${x}`); } };
for (const q of ['how did you calculate this?', 'How did you get that', 'kaise nikala?', 'ye number kaise nikala', 'how was this calculated?', 'explain the calculation', 'ok how did you calculate it']) ok(EXPLAIN_LAST.test(q), `triggers: ${q}`);
for (const q of ['how is CM2 calculated?', 'how did you calculate CM2 for amazon last month', 'what is DRR', 'amazon sales kaise rahi']) ok(!EXPLAIN_LAST.test(q), `does not trigger: ${q}`);
_clearExplain();
const a = { email: 'a@x.com', channel: 'whatsapp' }, b = { email: 'b@x.com', channel: 'whatsapp' };
const chat1 = ['amazon sales last 7 days', 'why did Myntra slow in Nov'];
remember(a, { question: 'why did Myntra slow in Nov', path: 'analyst', method: '₹ and units per day, period vs the month before', period: '2026-11-01 to 2026-11-30', filters: ['myntra'], source: 'Sales' }, 1000, chat1);
const t = explainText(recall(a, 2000, chat1));
ok(/why did Myntra slow in Nov/.test(t) && /period vs the month before/.test(t) && /2026-11-01 to 2026-11-30/.test(t) && !/₹\s?\d/.test(t), 'explains method / period / source of this chat\'s last answer, no numbers', t);
// another chat of the SAME person asked something else later: this chat still explains its own answer
remember(a, { question: 'D2C revenue last 7 days', path: 'fast_lane' }, 1500, ['D2C revenue last 7 days']);
ok(/why did Myntra slow in Nov/.test(explainText(recall(a, 2000, chat1))), 'a later answer in another chat does not replace this chat\'s (fix: match by conversation)');
ok(/dashboard snapshot/.test(explainText(recall(a, 2000, ['D2C revenue last 7 days']))), 'the other chat explains its own answer');
ok(recall(a, 2000, ['some question never answered here']) === null && /don't have the details of an earlier answer in this chat/.test(explainText(null)), 'a chat whose previous answer this server did not make → honest no-record reply');
ok(recall(b, 2000, chat1) === null, 'another person never sees it');
ok(recall({ email: 'a@x.com', channel: 'dashboard' }, 2000, chat1) === null, 'per channel');
ok(recall(a, 1000 + 2 * 3600e3 + 1, chat1) === null, 'forgotten after 2 hours');
ok(recall(a, 2000, []) === null, 'no earlier question → nothing to explain');
console.log(`test-explain: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
