// Targets (item 28, lib/targets.js): the 12 monthly 2027 net revenue targets as given, the judge line, and access (admin or the
// one NavAI permission, 1 Jan 2027: any P&L channel tab; the retired overview:targets / 'targets' keys grant nothing since 2 Jan 2027; everyone else gets no number).
import { targets, targetFor, judge, targetAnswer, mayTargets, wantsTarget } from '../lib/targets.js';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name} ${x}`); } };
const GIVEN = [51.31, 51.83, 58.58, 54.02, 58.83, 57.15, 62.73, 71.20, 66.93, 79.81, 72.56, 89.49];
ok(GIVEN.every((v, i) => targets().net_revenue_cr_2027[`2027-${String(i + 1).padStart(2, '0')}`] === v), 'targets match the given Jan–Dec 2027 values');
ok(targetFor('2027-03') === 58.58e7 && targetFor('2026-12') === null, 'target lookup in ₹');
const j = judge('2027-01', 51.31e7 * (15 / 31) * 0.97, '2027-01-15');
ok(j.line === '97% of target · at risk', 'judge: 97% of pace → at risk', j?.line);
ok(judge('2027-01', 51.31e7 * 0.85, '2027-01-31').status === 'behind' && judge('2027-01', 51.31e7 * (10 / 31) * 1.01, '2027-01-10').status === 'on track', 'judge bands');
const sales = { access: { isAdmin: false, tabs: ['sales:all', 'inventory'] } }, granted = { access: { isAdmin: false, tabs: ['sales:all', 'pnl:all'] } }, admin = { access: { isAdmin: true } };
ok(!mayTargets(sales) && mayTargets(granted) && mayTargets(admin), 'targets: admin or the retired targets key');
const pnlOne = { access: { isAdmin: false, tabs: ['ask', 'pnl:amazon'] } }, oldKey = { access: { isAdmin: false, tabs: ['ask', 'overview', 'overview:targets'] } };
const pcOnly = { access: { isAdmin: false, tabs: ['ask', 'pnl:product-cost:domestic'] } }, cs = { access: { isAdmin: false, tabs: ['ask', 'customer:support'] } };
ok(mayTargets(pnlOne) && !mayTargets(oldKey) && !mayTargets({ access: { isAdmin: false, tabs: ['ask', 'targets'] } }), 'targets: any P&L channel tab; the retired overview:targets and targets keys grant nothing');
ok(!mayTargets(pcOnly) && !mayTargets(cs), 'targets: Product Cost alone or Customer Support alone is not a P&L tab');
ok(/P&L tab/.test(targetAnswer('target for march 2027', cs).text) && !/58\.58/.test(targetAnswer('target for march 2027', cs).text), 'targets refusal names the P&L tab, no number');
ok(/₹58\.58 Cr/.test(targetAnswer('target for march 2027', pnlOne).text), 'a P&L user gets the target');
const r = targetAnswer('what is the target for March', sales);
ok(r.denied && !/\d/.test(r.text), 'no target number for a person without the key', r.text);
ok(/₹58\.58 Cr/.test(targetAnswer('target for march 2027', granted).text) && /Year: ₹774\.44 Cr/.test(targetAnswer('2027 targets', admin).text), 'target answers', targetAnswer('2027 targets', admin).text);
ok(wantsTarget('are we on track for January?') && !wantsTarget('amazon sales last month'), 'target questions detected');
ok(Object.values(targets().benchmarks.return_pct_limit).filter(v => typeof v === 'number').length === 0, 'benchmark values not invented (left empty to fill)');
console.log(`test-targets: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
