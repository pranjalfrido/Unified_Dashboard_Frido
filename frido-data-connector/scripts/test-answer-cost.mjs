// Cost cap per agent answer (lib/answerCost.js, 26 Dec 2026): ₹30 per "why" answer by default. Offline, no model calls.
import { readFileSync } from 'fs';
import { costLimits, answerUsd, toInr, costStop, capNote, ensureAskDetails, ASK_DETAILS_RE, CAPPED_MAX_TOKENS } from '../lib/answerCost.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// limits from env, with defaults
const d = costLimits({});
ok(d.capInr === 30 && d.inrPerUsd === 88 && d.maxTools === 8, `defaults ₹30 / 88 / 8 tools (${JSON.stringify(d)})`);
const e = costLimits({ NAVAI_ANSWER_CAP_INR: '20', NAVAI_INR_PER_USD: '90', NAVAI_ANSWER_MAX_TOOLS: '5' });
ok(e.capInr === 20 && e.inrPerUsd === 90 && e.maxTools === 5, 'env overrides');
ok(costLimits({ NAVAI_ANSWER_CAP_INR: 'x', NAVAI_ANSWER_MAX_TOOLS: '-1' }).capInr === 30 && costLimits({ NAVAI_ANSWER_MAX_TOOLS: '-1' }).maxTools === 8, 'bad env values fall back to defaults');

// USD per answer from the per-model usage server.js keeps
const usd = answerUsd({ 'claude-opus-4-7': { input: 10000, output: 2000, cache_read: 50000, cache_write: 0, cache_write_1h: 0 } });
// 10k × $5/M + 2k × $25/M + 50k × $0.5/M = 0.05 + 0.05 + 0.025
ok(Math.abs(usd - 0.125) < 1e-9, `Opus usage → $0.125 (${usd})`);
const two = answerUsd({ 'claude-opus-4-7': { input: 10000, output: 2000 }, 'claude-sonnet-4-6': { input: 10000, output: 1000 } });
ok(Math.abs(two - (0.1 + 0.03 + 0.015)) < 1e-9, `two models add up (${two})`);
ok(answerUsd({}) === 0, 'no usage → $0');
ok(toInr(0.125, 88) === 11, '₹ = USD × 88, 2 decimals');

// the gate
const L = { capInr: 30, inrPerUsd: 88, maxTools: 8 };
ok(costStop({ usdSoFar: 0.10, lastStepUsd: 0.10, toolCalls: 2, limits: L }) === null, '₹17.6 projected → carry on');
ok(costStop({ usdSoFar: 0.20, lastStepUsd: 0.15, toolCalls: 3, limits: L }) === 'cost', '₹30.8 projected (spent + one more step) → cost cap');
ok(costStop({ usdSoFar: 0.35, lastStepUsd: 0, toolCalls: 1, limits: L }) === 'cost', 'already past the cap → cost cap');
ok(costStop({ usdSoFar: 0.01, lastStepUsd: 0.01, toolCalls: 8, limits: L }) === 'tools', 'tool allowance used up → tools cap');
ok(costStop({ usdSoFar: 0.30, lastStepUsd: 0.1, toolCalls: 9, limits: L }) === 'tools', 'tools reason wins when both trip');

// the note and the ending
ok(/no more tools/i.test(capNote('cost')) && /SHORT answer/.test(capNote('cost')) && /Ask for details/.test(capNote('cost')) && /^Cost limit/.test(capNote('cost')), 'cost note: no tools, short, ends with Ask for details');
ok(/^Tool limit/.test(capNote('tools')), 'tools note names the tool limit');
ok(ASK_DETAILS_RE.test(ensureAskDetails('D2C revenue fell 4.6%.')) && ensureAskDetails('D2C revenue fell 4.6%.').startsWith('D2C revenue fell 4.6%.'), 'missing "Ask for details" line is added');
const has = 'Fell 4.6%.\n\nAsk for details on the product breakdown.';
ok(ensureAskDetails(has) === has, 'an answer that already has the line is unchanged');
ok(ensureAskDetails('') === '', 'empty stays empty');
ok(CAPPED_MAX_TOKENS <= 2000, 'capped final call is short');

// wiring in server.js (the loop itself needs the model; these check the hooks exist)
const S = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/costStop\(\{ usdSoFar: usdNow, lastStepUsd: usdNow - usdBefore, toolCalls, limits: CL \}\)/.test(S), 'loop checks the cap after every model step');
ok(/max_tokens: costCapped \? CAPPED_MAX_TOKENS/.test(S) && /if \(wantOpus && !costCapped\) reqParams\.thinking/.test(S), 'capped call: short max_tokens, no thinking');
ok(/toolResults\.push\(\{ type: 'text', text: capNote\(costCapped\) \}\)/.test(S), 'cap note goes with the last tool results');
ok(/B\.rewriteOk\(\) && !costCapped/.test(S), 'number-check rewrites are skipped once capped (unchecked lines are dropped instead)');
ok(/if \(costCapped && finalText\) finalText = ensureAskDetails\(finalText\)/.test(S), 'capped answer ends with "Ask for details"');
ok(/target: 'chat_usage'[^\n]*inr: toInr\(answerUsd\(usageBy\), CL\.inrPerUsd\), cost_capped: costCapped/.test(S), 'chat_usage logs ₹ per answer and whether it was capped');

if (fails.length) { console.error(`answer cost: ${fails.length} FAIL\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`answer cost: ${n} checks pass`);
