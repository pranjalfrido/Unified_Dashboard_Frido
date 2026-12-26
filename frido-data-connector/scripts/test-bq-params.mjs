// bq {adsMonthly:true} request fix (20 Dec 2026): the model sent {start,end,adsMonthly:true}; the dashboard route reads
// from / to and answered 400 "Bad from / to". lib/dashboardApi.js normaliseParams fills from/to from start/end.
import { normaliseParams } from '../lib/dashboardApi.js';
let bad = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && extra ? ' -> ' + extra : ''}`); if (!ok) bad++; };

// The exact request from the 20 Dec canary run ("last month's total ad spend").
const sent = normaliseParams('bq', { start: '2026-11-01', end: '2026-11-30', adsMonthly: true });
check('20 Dec request: from/to filled from start/end', sent.params?.from === '2026-11-01' && sent.params?.to === '2026-11-30', JSON.stringify(sent));
check('20 Dec request: start/end and adsMonthly kept', sent.params?.start === '2026-11-01' && sent.params?.adsMonthly === true);
const given = normaliseParams('bq', { adsMonthly: true, from: '2026-06-01', to: '2026-11-30', start: '2026-11-01', end: '2026-11-30' });
check('explicit from/to are not overwritten', given.params.from === '2026-06-01' && given.params.to === '2026-11-30');
const none = normaliseParams('bq', { adsMonthly: true });
check('no dates at all → message, no call', !!none.error && /from and to/.test(none.error) && /bq \{start,end\}/.test(none.error), JSON.stringify(none));
const badDate = normaliseParams('bq', { adsMonthly: true, start: 'last month', end: '2026-11-30' });
check('non-date start → message, no call', !!badDate.error);
const plain = normaliseParams('bq', { start: '2026-11-01', end: '2026-11-30' });
check('plain bq {start,end} unchanged', JSON.stringify(plain.params) === JSON.stringify({ start: '2026-11-01', end: '2026-11-30' }));
const other = normaliseParams('logistics', { adsMonthly: true, start: '2026-11-01', end: '2026-11-30' });
check('other endpoints untouched', !other.error && other.params.from === undefined);
console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
