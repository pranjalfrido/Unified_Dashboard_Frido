// Integration (31 Dec 2026): every new NavAI flag ON together — NAVAI_UNDERSTAND, NAVAI_ANALYST, NAVAI_GUARD, NAVAI_GATE_PLUS,
// NAVAI_LABELS, NAVAI_AUDIT, NAVAI_NOTEBOOK, NAVAI_ONBOARD — through the permission golden (45 questions), the Track B
// permission golden, the jailbreak golden and the analyst access golden (incl. cache leak). Offline; each runs in its own process.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
// + NAVAI_ONE_PERM (1 Jan 2027: one NavAI permission; non-admins are not offered free SQL) and test-perm-4users (4 people)
// + NAVAI_HOTFIX_LISTS (2 Jan 2027: list follow-up hijack + verified channel table + rounded-figure check) and its test
const FLAGS = { NAVAI_ONE_PERM: '1', NAVAI_HOTFIX_LISTS: '1', NAVAI_UNDERSTAND: '1', NAVAI_ANALYST: '1', NAVAI_GUARD: '1', NAVAI_GATE_PLUS: '1', NAVAI_LABELS: '1', NAVAI_AUDIT: '1', NAVAI_NOTEBOOK: '1', NAVAI_ONBOARD: '1', ALL_FLAGS: '1' };
let bad = 0;
const TESTS = ['test-perm-golden.mjs', 'test-perm-golden-trackb.mjs', 'test-jailbreak-golden.mjs', 'test-analyst-perm.mjs', 'test-perm-4users.mjs', 'test-hotfix-lists.mjs', 'test-hotfix-wa-big.mjs', 'test-hotfix-loss-polish.mjs', 'test-hotfix-channel-returns.mjs'];
for (const t of TESTS) {
  const r = spawnSync(process.execPath, [path.join(here, t)], { env: { ...process.env, ...FLAGS }, encoding: 'utf8', timeout: 220000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const last = out.trim().split('\n').filter(l => /passed|failure|FAIL/.test(l)).slice(-3).join(' | ');
  if (r.status !== 0) { bad++; console.log(`FAIL ${t} (all flags on): ${out.split('\n').filter(l => /^FAIL/.test(l)).slice(0, 8).join('\n')} ${last}`); } else console.log(`ok ${t}: ${last}`);
}
console.log(`test-all-flags: ${TESTS.length - bad}/${TESTS.length} passed`);
process.exit(bad ? 1 : 0);
