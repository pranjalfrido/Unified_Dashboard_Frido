// navai-answer-checks.mjs helpers used by the live preview scripts (canary fixes 5 + 6, 31 Dec 2026). Offline.
//   node scripts/test-answer-checks.mjs
import { warningLines, menuHasWhy, noGenericCauses } from './navai-answer-checks.mjs';
import { welcomeText } from '../lib/waOnboard.js';
import { menuMessage } from '../lib/waFormat.js';
let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 400)}` : ''}`); } };
// 6. warning lines only
const golden = ['*Best 7-day window: 26 Nov – 2 Dec · 450 units / day*', '1. 26 Nov ⚠️ sale day', '2. 27 Nov ⚠️ sale day', '| HYD | 1 d ⚠️ |', '⚠️ Stock-outs on 3 days in this window', '_⚠️ Flipkart posts orders late_', 'Source: Sales'].join('\n');
ok(warningLines(golden) === 2, `inline ⚠️ flags are not counted, warning lines are (${warningLines(golden)})`);
ok(warningLines('') === 0 && warningLines('no flags') === 0, 'no warning → 0');
ok(warningLines('⚠️ a\n⚠️ b\n⚠️ c') === 3, 'three warning lines → 3');
ok(warningLines('- ⚠️ bullet warning\n• ⚠️ another') === 2, 'bulleted warning lines count');
ok(warningLines('3. FR-OPC-M1 · 2 days ⚠️') === 0, 'a ranked line ending in ⚠️ is a flag, not a warning line');
// 5. help list offers a why example; the old menu text still passes
const help = welcomeText({ access: { isAdmin: false, tabs: ['ask', 'sales:all', 'sales:shopify', 'inventory'] }, first: false });
ok(menuHasWhy(help), 'onboarding help list has a why example', help);
ok(menuHasWhy('Why did X change'), 'old quick-menu wording still counts');
ok(!menuHasWhy(welcomeText({ access: { isAdmin: false, tabs: ['ask', 'inventory'] }, first: false })), 'inventory-only help: no why example (no Sales)');
ok(!menuHasWhy('1. D2C gross revenue yesterday\n2. Stock of posture corrector'), 'a list without a why question fails');
ok(typeof menuMessage === 'function' && noGenericCauses('CM2 fell because COGS rose'), 'imports intact');
console.log(`test-answer-checks: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
