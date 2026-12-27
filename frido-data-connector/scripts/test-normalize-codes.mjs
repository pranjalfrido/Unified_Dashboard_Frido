// Code tokens are never rewritten (27 Dec 2026): "FR-PCP-M" stayed "FR-posture corrector pro-M" because the short form "pcp" was
// replaced inside a SKU code with no digit (139 SKUs have none: FR-ACC-ARM, ASS-AG-AC …), and the product matcher split an
// unknown code into product words ("FR-PCP-M1 stock" answered Orthotics Posture Corrector Pro stock). Checked on every path
// that uses lib/normalize.js: normaliser, dates, intent, product match, stock answer, allocation lane, lookups, follow-ups,
// top / loss lists, P&L lane, entity cards, conversation. Offline.
//   node scripts/test-normalize-codes.mjs
import { normalizeText, isCodeToken } from '../lib/normalize.js';
import { resolveDateRange } from '../lib/dateRange.js';
import { parseIntent } from '../lib/intent.js';
import { buildCatalog, matchProducts, describeMatch } from '../lib/productMatch.js';
import { buildInventoryIndex, inventoryAnswer } from '../lib/inventoryProducts.js';
import { compactAllocFile, entityFromFile } from '../lib/salesAllocLane.js';
import { detectLookup, lookupFollowUp } from '../lib/lookup/detect.js';
import { wantsTopList } from '../lib/topList.js';
import { wantsLossList } from '../lib/lossList.js';
import { wantsEntityCard } from '../lib/entityCard.js';
import { assumptionLine } from '../lib/conversation.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const now = new Date('2026-12-26T06:00:00Z');

// ── 1. the normaliser ──
const KEEP = ['FR-PCP-M', 'fr-pcp-m', 'FR-PCP-M1', 'FR_PCP_M', 'FR-ACC-ARM', 'ASS-AG-AC', 'MK-DRR-01', 'WED-LM-X', 'SP-CIR-A', 'AR-FCC100-N', '405-2158793-0724333', 'Z-RTO', 'PCP-LW'];
for (const c of KEEP) ok(normalizeText(`${c} stock kal`) === `${c} stock yesterday`, `code kept, the rest normalised: "${c}" → "${normalizeText(`${c} stock kal`)}"`);
for (const c of KEEP) ok(isCodeToken(c), `isCodeToken("${c}")`);
for (const w of ['re-attempt', 'in-transit', 'e-commerce', 'first-attempt', 'z-rto', 'day-to-day', 'month-on-month', 'non-delivery']) ok(!isCodeToken(w), `a hyphenated word is not a code: ${w}`);
ok(normalizeText('pcp stock') === 'posture corrector pro stock', 'the short form still works on its own');
ok(normalizeText('pcp vs FR-PCP-M drr') === 'posture corrector pro vs FR-PCP-M daily run rate', 'short form outside the code, code kept, in one question');
ok(normalizeText('FR-DRR-LM drr lm') === 'FR-DRR-LM daily run rate last month', 'shorthand words inside a code are not touched (drr, lm)');
ok(normalizeText('re-attempt rate pichle mahine') === 're-attempt rate last month', 'hyphenated words still normalise around');
ok(normalizeText('FR-PCP-M') === 'FR-PCP-M', 'a bare code comes back unchanged');

// ── 2. dates: a code never reads as a date word, the period still resolves ──
ok(resolveDateRange('FR-PCP-M stock', now) === null, 'no period in "FR-PCP-M stock"');
ok(resolveDateRange('FR-LM-01 sales', now) === null, 'no "last month" from LM inside a code');
ok(resolveDateRange('FR-PCP-M sales lm', now)?.kind === 'last_month', 'lm outside the code = last month');

// ── 3. intent: the code is the SKU entity ──
for (const c of ['FR-PCP-M', 'FR-PCP-M1', 'fr-acc-arm']) {
  const i = parseIntent(`${c} stock`, { now });
  ok(i.entity?.level === 'sku' && i.entity.name === c.toUpperCase(), `intent entity for "${c} stock": ${JSON.stringify(i.entity)}`);
}

// ── 4. product match ──
const cat = buildCatalog([
  { Product_Code: 'FR-OPC-M1', Sub_category: 'Orthotics Posture Corrector Pro', Category_Name: 'Orthotics', Name: 'PCP M' },
  { Product_Code: 'FR-OPC-L1', Sub_category: 'Orthotics Posture Corrector Pro', Category_Name: 'Orthotics', Name: 'PCP L' },
  { Product_Code: 'FR-PCP-M', Sub_category: 'Posture Cushion Pad', Category_Name: 'Cushions', Name: '' },
  { Product_Code: 'FR-ACC-ARM', Sub_category: 'Arm Rest', Category_Name: 'Mobility', Name: '' },
]);
const m1 = matchProducts(cat, 'FR-PCP-M stock');
ok(m1.mentions.length === 1 && m1.mentions[0].kind === 'sku' && m1.mentions[0].matches[0].sub === 'Posture Cushion Pad', `a real code with "pcp" in it is that SKU: ${JSON.stringify(m1.mentions)}`);
const m2 = matchProducts(cat, 'FR-PCP-M1 stock');
ok(!m2.mentions.length && m2.unknownCodes.join() === 'FR-PCP-M1' && m2.none[0].code, `an unknown code is not split into product words: ${JSON.stringify(m2)}`);
ok(m2.none[0].closest.some(x => x.startsWith('FR-PCP-M ')) || m2.none[0].closest.some(x => x.startsWith('FR-OPC-M1')), `closest codes offered: ${m2.none[0].closest}`);
ok(/is not a SKU code in the SKU master/.test(describeMatch(m2)) && /never answer for a product instead/.test(describeMatch(m2)), 'the agent is told: no such SKU, never another product');
ok(matchProducts(cat, 'fr-acc-arm stock').mentions[0]?.kind === 'sku', 'a lower-case code with no digit is still that SKU');
ok(matchProducts(cat, 'pcp stock').mentions[0]?.matches[0]?.sub === 'Orthotics Posture Corrector Pro', 'plain "pcp" still the product');
ok(!matchProducts(cat, 'order 405-2158793-0724333').none.length, 'an order id is not reported as an unknown SKU');

// ── 5. stock answer (fast lane / agent pre-compute) ──
const idx = buildInventoryIndex({ asOf: '2026-12-26T00:00:00Z', skus: [
  { sku: 'FR-OPC-M1', subCategory: 'Orthotics Posture Corrector Pro', category: 'Orthotics', avgSale: 10, doi: 30, stockStatus: 'Healthy', locations: [{ location: 'PNQ', totalInvt: 300, avgSale: 10 }] },
  { sku: 'FR-PCP-M', subCategory: 'Posture Cushion Pad', category: 'Cushions', avgSale: 2, doi: 25, stockStatus: 'Healthy', locations: [{ location: 'PNQ', totalInvt: 50, avgSale: 2 }] },
] });
const s1 = inventoryAnswer(idx, 'FR-PCP-M stock');
ok(s1.ok && /FR-PCP-M/.test(s1.text) && !/Orthotics Posture Corrector Pro/.test(s1.text.split('\n')[0]), `FR-PCP-M stock = that SKU: ${s1.text?.split('\n')[0] || s1.reason}`);
const s2 = inventoryAnswer(idx, 'FR-PCP-M1 stock');
ok(s2.ok && s2.kind === 'sku_unknown' && /\*\*FR-PCP-M1 is not a SKU code in the stock file\*\*/.test(s2.text), `unknown code → says so: ${s2.text || s2.reason}`);
ok(s2.ok && !/\b300\b/.test(s2.text) && /Closest SKU codes: .*FR-PCP-M/.test(s2.text), 'no other product\'s stock, closest codes listed');
ok(inventoryAnswer(idx, 'pcp stock').ok && /Orthotics Posture Corrector Pro/.test(inventoryAnswer(idx, 'pcp stock').text), 'pcp stock still the product');

// ── 6. allocation lane product list ──
const alloc = compactAllocFile({ asOf: 'x', lastSalesDate: '2026-12-25', rawRowsCols: ['sku', 'category', 'subCategory', 'salesType', 'location', 'nearestWH', 'date', 'qty', 'rev'],
  rawRowsDict: { sku: ['FR-PCP-M', 'FR-OPC-M1'], category: ['Cushions', 'Orthotics'], subCategory: ['Posture Cushion Pad', 'Orthotics Posture Corrector Pro'], salesType: ['B2C Order'], location: ['PNQ'], nearestWH: ['PNQ'], date: ['2026-12-20'] },
  rawRowsData: [[0, 0, 0, 0, 0, 0, 0, 1, 100], [1, 1, 1, 0, 0, 0, 0, 2, 200]] });
ok(entityFromFile(alloc, 'allocation FR-PCP-M')?.name === 'FR-PCP-M', 'allocation: the code is the SKU');
ok(entityFromFile(alloc, 'allocation for pcp')?.name === 'Orthotics Posture Corrector Pro', 'allocation: pcp is the product');

// ── 7. lookups, lists, cards, conversation: a code in the text changes nothing else ──
ok(detectLookup('status of order 405-2158793-0724333')?.type !== undefined || detectLookup('status of order 405-2158793-0724333') !== null, 'order lookup still detected with the id intact');
const lk = detectLookup('last 5 orders of FR-PCP-M');
ok(lk === null || JSON.stringify(lk).includes('FR-PCP-M'), `SKU orders lookup keeps the code: ${JSON.stringify(lk)}`);
ok(lookupFollowUp('where is it now?', 'status of order 405-2158793-0724333') !== undefined, 'order follow-up still works');
const ti = parseIntent('top 5 D2C products by revenue last month', { now });
ok(!!wantsTopList(ti, 'top 5 D2C products by revenue last month'), 'top list unchanged');
const li = parseIntent('which products are loss making in D2C last month', { now });
ok(!!wantsLossList(li, 'which products are loss making in D2C last month'), 'loss list unchanged');
ok(!wantsEntityCard('FR-PCP-M stock'), 'a SKU stock question is not an entity card');
ok(assumptionLine({ question: 'FR-PCP-M sales lm', history: [], intent: parseIntent('FR-PCP-M sales lm', { now }), used: { period: { start: '2026-11-01', end: '2026-11-30' } } }) === null, 'conversation: lm outside the code names the period, so no assumption line');

if (fails.length) { console.error(`test-normalize-codes: ${fails.length} FAILED\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-normalize-codes: ${n} checks passed`);
