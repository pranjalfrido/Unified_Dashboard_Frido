// Budget counter prices (lib/costTracker.js calcCost). 20 Dec 2026: Opus 4.7 was priced at 15/75 (3x too high).
//   node scripts/test-cost.mjs
import { calcCost } from '../lib/costTracker.js';
let bad = 0; const near = (a, b) => Math.abs(a - b) < 1e-9;
const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${c ? '' : ' -> ' + x}`); if (!c) bad++; };
const M = 1_000_000;
check('Opus 4.7: 1M in + 1M out = $30', near(calcCost('claude-opus-4-7', M, M), 30), calcCost('claude-opus-4-7', M, M));
check('Sonnet 4.6: 1M in + 1M out = $18', near(calcCost('claude-sonnet-4-6', M, M), 18));
check('Sonnet 4.6: 1M cache read = $0.30', near(calcCost('claude-sonnet-4-6', 0, 0, M), 0.3));
check('Sonnet 4.6: 1M 5-min cache write = $3.75', near(calcCost('claude-sonnet-4-6', 0, 0, 0, M), 3.75));
check('Sonnet 4.6: 1M 1-hour cache write = $6', near(calcCost('claude-sonnet-4-6', 0, 0, 0, M, M), 6));
check('Sonnet 4.6: mixed 0.4M 5-min + 0.6M 1-hour write = $5.10', near(calcCost('claude-sonnet-4-6', 0, 0, 0, M, 0.6 * M), 0.4 * 3.75 + 0.6 * 6));
check('Sonnet 5.5: 1M in + 1M out = $12, 1M cache read = $0.10', near(calcCost('claude-sonnet-5-5', M, M), 12) && near(calcCost('claude-sonnet-5-5', 0, 0, M), 0.1));
check('Haiku 5.5: 1M in + 1M out = $0.60', near(calcCost('claude-haiku-5-5', M, M), 0.6));
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
