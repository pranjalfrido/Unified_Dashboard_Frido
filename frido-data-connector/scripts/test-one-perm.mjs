// One NavAI permission (lib/onePerm.js, NAVAI_ONE_PERM=1) + the permission rules it sits on. Offline, pure.
//   node scripts/test-one-perm.mjs
import { onePermOn, maySql, toolsFor, noSqlBlock, NO_SQL_NOTE } from '../lib/onePerm.js';
import { checkRawSql } from '../lib/pageAccess.js';
import { canUseFiles } from '../lib/attachments.js';
import { mayEscalate } from '../lib/escalation/index.js';
import { mayTargets } from '../lib/targets.js';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (c) console.log(`ok   ${m}`); else { bad++; console.log(`FAIL ${m}`); } };
const ON = { NAVAI_ONE_PERM: '1' }, OFF = {};
const u = (isAdmin, tabs) => ({ access: { isAdmin, tabs } });
const admin = u(true, []), salesInv = u(false, ['ask', 'sales:all', 'inventory', 'inventory:sales']), logi = u(false, ['ask', 'logistics']), cs = u(false, ['ask', 'customer:support']);
const legacySql = u(false, ['ask', 'sales:all', 'ask:sql']);
const TOOLS = [{ name: 'run_command' }, { name: 'dashboard_api' }, { name: 'pnl' }];
ok(onePermOn(ON) && !onePermOn(OFF) && !onePermOn({ NAVAI_ONE_PERM: '0' }), 'switch: on only with NAVAI_ONE_PERM=1');
ok(maySql(admin) && maySql({}) && !maySql(salesInv) && !maySql(legacySql), 'free SQL: admins (and internal calls with no access object) only; the retired ask:sql key grants nothing');
ok(!checkRawSql(legacySql).ok && checkRawSql(admin).ok, 'checkRawSql: admin only by role');
ok(/^Free SQL is for admins only/.test(checkRawSql(cs).text) && !/isn't enabled/.test(checkRawSql(cs).text), 'refusal points to the verified tools, not "isn\'t enabled"');
ok(toolsFor(TOOLS, salesInv, ON).map(t => t.name).join() === 'dashboard_api,pnl', 'switch on: a non-admin is not offered run_command');
ok(toolsFor(TOOLS, admin, ON).length === 3, 'switch on: an admin keeps run_command');
ok(toolsFor(TOOLS, salesInv, OFF) === TOOLS, 'switch off: the tool list is exactly as today');
ok(noSqlBlock(cs, ON)?.text === NO_SQL_NOTE && noSqlBlock(admin, ON) === null && noSqlBlock(cs, OFF) === null, 'no-SQL note: non-admins with the switch on only');
ok(/dashboard_api/.test(NO_SQL_NOTE) && /period_compare/.test(NO_SQL_NOTE) && /Never say "custom analysis isn't enabled"/.test(NO_SQL_NOTE), 'note names the verified tools and bans the old refusal');
for (const [name, x] of [['admin', admin], ['Sales+Inventory', salesInv], ['Logistics', logi], ['Customer Support', cs]]) ok(canUseFiles(x), `file upload: any NavAI user (${name})`);
ok(mayEscalate(admin) && mayEscalate(cs) && mayEscalate(u(false, ['ask', 'cs:escalation'])) && !mayEscalate(salesInv) && !mayEscalate(logi), 'escalation finder: Customer Support tab or admin (retired key still works)');
ok(mayTargets(admin) && mayTargets(u(false, ['ask', 'pnl:all'])) && !mayTargets(u(false, ['overview:targets'])) && !mayTargets(u(false, ['targets'])) && !mayTargets(salesInv) && !mayTargets(cs) && !mayTargets(u(false, ['pnl:product-cost:overall'])), 'targets: any P&L channel tab or admin (retired keys grant nothing; Product Cost alone is not P&L)');
console.log(`\ntest-one-perm: ${n - bad}/${n} passed`);
if (bad) process.exit(1);
