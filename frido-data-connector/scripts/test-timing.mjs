// lib/timing.js: OFF by default (no-op, client unchanged); ON with NAVAI_TIMING=1 records model calls, tools, phases.
import { startTiming } from '../lib/timing.js';
let bad = 0; const check = (n, c) => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}`); if (!c) bad++; };
const fake = { messages: { create: async p => ({ stop_reason: 'end_turn', usage: { input_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 90, output_tokens: 50 }, content: [], model: p.model }) }, other: 42 };

delete process.env.NAVAI_TIMING;
const off = startTiming();
check('off: wrap returns the very same client', off.wrap(fake) === fake);
check('off: finish returns null', off.finish() === null);
off.mark('x'); off.tool('t', 'k', 5, { ok: true }); off.count('c'); off.label('l');
check('off: calls are no-ops', off.enabled === false);

process.env.NAVAI_TIMING = '1';
const T = startTiming();
const ai = T.wrap(fake);
check('on: wrapped client keeps other props', ai.other === 42);
T.mark('auth');
T.label('loop');
await ai.messages.create({ model: 'claude-sonnet-4-6' });
T.label('number_fix');
await ai.messages.create({ model: 'claude-opus-4-7' });
T.tool('dashboard_api', 'logistics {"start":"2026-11-01"}', 120, { ok: true, text: 'abc' });
T.count('number_check_fired');
const errClient = { messages: { create: async () => { throw Object.assign(new Error('boom'), { status: 529 }); } } };
let threw = false; try { await T.wrap(errClient).messages.create({ model: 'm' }); } catch { threw = true; }
check('on: errors still thrown and recorded', threw);
const r = T.finish({ path: 'agent' });
check('on: 3 model calls recorded', r.model_calls === 3);
check('on: labels kept', r.models[0].label === 'loop' && r.models[1].label === 'number_fix');
check('on: tokens split', r.models[0].cache_read === 900 && r.models[0].cache_write === 90 && r.models[0].in === 10 && r.models[0].out === 50);
check('on: cache hit = 1800 / 2000', r.cache_hit === 0.9);
check('on: tool recorded with chars', r.tools[0].name === 'dashboard_api' && r.tools[0].chars === 3 && r.tools[0].ms === 120);
check('on: counter', r.counters.number_check_fired === 1);
check('on: phases', r.phases[0].name === 'auth');
check('on: extra merged', r.path === 'agent' && r.first_byte_ms === r.total_ms);
delete process.env.NAVAI_TIMING;
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
