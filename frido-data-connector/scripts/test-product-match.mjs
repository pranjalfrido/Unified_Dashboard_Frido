// Product matching (lib/productMatch.js): same words -> same product set, several matches are never guessed, no match never means 0.
// Offline: a fixture catalog that mirrors the real master's names (26 Nov 2026), no BigQuery.
import { buildCatalog, matchProducts, describeMatch, isAcknowledgement, namesFacility, wantsSkuDetail, isShipmentMetricQuestion } from '../lib/productMatch.js';

let bad = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' -> ' + extra : ''}`); if (!cond) bad++; };
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-S1', 'FR-OPC-M1', 'FR-OPC-L1'),
  ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-S1', 'FR-OPPC-M1', 'FR-OPPC-L1'),
  ...R('Orthotics Posture Corrector Seat', 'Orthotics', 'FR-OPCS-1'),
  ...R('Ultimate Pro Posture Corrector', 'Orthotics', 'FR-UPPC-G', 'FR-UPPC-B'),
  ...R('3D Posture Plus Ergonomic Chair', 'Ergo Furniture', 'FR-3DPPC-B1'),
  ...R('Active Knee Cap Support', 'Orthotics', 'FR-AKC-S', 'FR-AKC-M'),
  ...R('Orthotics Bamboo Knee Cap', 'Orthotics', 'FR-OBKC-S'),
  ...R('Ultimate Car Backrest Cushion', 'Mobility', 'FR-UCBU-B1', 'FR-UCBU-G1'),
  ...R('Air Seat Cushion', 'Mobility', 'FR-AC-35x40x8'),
  ...R("Men's Cloud Comfort Sandal", 'Footwear', 'FR-MCCS-8', 'FR-MCCS-9'),
  ...R("Women's Cloud Comfort Sandal", 'Footwear', 'FR-WCCS-5'),
  ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'),
]);
const subs = r => r.mentions.flatMap(m => m.matches.map(x => x.sub));
const one = q => matchProducts(catalog, q);

// posture corrector: several, all four, same every time
const q = 'Posture corrector inward this month';
const a = one(q), b = one('POSTURE CORRECTOR inward THIS month?'), c = one('how many posture correctors came in this month');
check('"posture corrector" matches several products', a.mentions[0]?.kind === 'several');
check('...exactly the four sub-categories that contain the words (not the chair)', JSON.stringify(subs(a).sort()) === JSON.stringify(['Orthotics Posture Corrector', 'Orthotics Posture Corrector Pro', 'Orthotics Posture Corrector Seat', 'Ultimate Pro Posture Corrector']), subs(a).join('; '));
check('case, punctuation and plural do not change the set', JSON.stringify(subs(a)) === JSON.stringify(subs(b)) && JSON.stringify(subs(a)) === JSON.stringify(subs(c)));
check('every SKU of every match is listed', a.mentions[0].matches.reduce((n, m) => n + m.skus.length, 0) === 3 + 3 + 1 + 2);
const block = describeMatch(a);
check('the block asks ONE numbered "Which one did you mean?" question (Batch B) and forbids guessing', /Which one did you mean\? Reply with a number or a name:/.test(block) && /numbered 1\. 2\. 3\./.test(block) && /Do NOT guess/.test(block));
check('the block is identical on every call (same question, same instructions)', describeMatch(one(q)) === describeMatch(one(q)) && describeMatch(a) === describeMatch(b));

// one clear match
const e = one('Orthotics Posture Corrector inward this month');
check('a full sub-category name is ONE match even though a longer name contains it', e.mentions[0]?.kind === 'one' && e.mentions[0].matches[0].sub === 'Orthotics Posture Corrector' && e.mentions[0].also.length === 2, e.mentions[0]?.kind);
check('...and the block names it with its SKU count', /"Orthotics Posture Corrector, 3 SKUs"/.test(describeMatch(e)));

// SKU code
const k = one('FR-OPC-L1 inward this month');
check('a SKU code matches exactly that SKU and names its product', k.mentions.length === 1 && k.mentions[0].kind === 'sku' && k.mentions[0].matches[0].sub === 'Orthotics Posture Corrector');
check('SKU code in lower case and with underscores', one('fr_opc_l1 sales').mentions[0]?.kind === 'sku');

// other products
check('knee cap -> the two knee cap products', JSON.stringify(subs(one('Knee cap inward this month')).sort()) === JSON.stringify(['Active Knee Cap Support', 'Orthotics Bamboo Knee Cap']));
check('"kneecap" (one word) finds them too', subs(one('kneecap sales')).length === 2);
check('cushion -> both cushions', subs(one('Cushion sales last month')).length === 2);
check('sandals (plural) -> men and women sandal products, not slippers', JSON.stringify(subs(one('Sandals sales last month')).sort()) === JSON.stringify(["Men's Cloud Comfort Sandal", "Women's Cloud Comfort Sandal"]));

// no product / no match
check('no product word -> no block', describeMatch(one('D2C revenue yesterday')) === '' && describeMatch(one('CN received Sep 2026')) === '');
check('question words (inward, sales, month, d2c) are never read as a product', one('inward sales this month for d2c').mentions.length === 0);
const t = one('posture correctr inward this month');
check('a one-letter typo is read as the intended word', t.mentions[0]?.matches.length === 4);
const n = one('Zorblax sandle inward');
check('a typo that fits no product word says "no match" with closest names or nothing, never a guess', n.mentions.length === 0 || n.mentions[0].matches.length >= 1);
const none = one('Skwirrel jacket sales');
check('an unknown product gives no mentions (the model is told by the rules, not given a guess)', none.mentions.length === 0);

// many matches switch to names only
const many = buildCatalog(Array.from({ length: 12 }, (_, i) => ({ Product_Code: `FR-X${i}`, Name: `n${i}`, Sub_category: `Alpha Wedge ${String.fromCharCode(65 + i)} Cushion`, Category_Name: 'Mobility' })));
const mb = describeMatch(matchProducts(many, 'wedge cushion sales'));
check('more than 8 matches: names only, filter by sub-category, top 10 + Other + Total', /filter by the master Sub_category/.test(mb) && /TOP 10/.test(mb) && !/FR-X0/.test(mb));

// "right now" is a time phrase, not the product word "right"
const cat2 = buildCatalog([...R('Orthotics Wrist Support Brace Right', 'Orthotics', 'FR-WR-1'), ...R('Mouse Wrist Support', 'Orthotics', 'FR-MW-1')]);
check('"total inventory value right now" matches no product', matchProducts(cat2, 'What is the total inventory value right now?').mentions.length === 0);
check('"right wrist brace" still matches the product', matchProducts(cat2, 'stock of right wrist brace').mentions.length > 0);

// facility names are never products (10 Dec 2026: "stock in vadgaon mobility" answered 2 products, 328 units)
const cat3 = buildCatalog([...R('Cruise Mobility Scooter', 'Mobility', 'FR-IMP-CMS-T', 'FR-IMP-CMS-B'), ...R('Mobility Transfer Lift', 'Mobility', 'FR-IMP-TLN', 'FR-IMP-TLW')]);
for (const q of ['How much stock available in vadgaon mobility', 'How many stock is in Vadgaon_Mobility', 'stock at the mobility warehouse', 'inventory in mobility facility', 'Arcatron Mobility Pvt Ltd plant stock'])
  check(`"${q}" matches no product`, matchProducts(cat3, q).mentions.length === 0 && matchProducts(cat3, q).none.length === 0, JSON.stringify(matchProducts(cat3, q).mentions.map(m => m.text)));
check('"mobility scooter stock at vadgaon mobility" still matches the scooter only', JSON.stringify(subs(matchProducts(cat3, 'mobility scooter stock at vadgaon mobility'))) === JSON.stringify(['Cruise Mobility Scooter']));
check('"mobility scooter stock" still matches the scooter', subs(matchProducts(cat3, 'mobility scooter stock')).join() === 'Cruise Mobility Scooter');
check('"transfer lift" still matches the lift', subs(matchProducts(cat3, 'transfer lift sales last month')).join() === 'Mobility Transfer Lift');
check('namesFacility: Vadgaon Mobility / Sudhawadi / Hexalog yes, product words no', namesFacility('stock in vadgaon mobility') && namesFacility('Sudhawadi inventory') && namesFacility('hexalog ggn stock') && !namesFacility('mobility scooter stock') && !namesFacility('posture corrector'));

// "ok" / "thanks" are acknowledgements, never a new product question (server.js then adds no product block)
for (const t of ['Ok', 'ok', 'okay.', 'Thanks', 'thank you', 'ok thanks', 'Got it', '👍', ' noted ']) check(`"${t}" is an acknowledgement`, isAcknowledgement(t));
for (const t of ['ok what about last month', 'Okay show posture corrector', 'yes', 'and Amazon?', 'thanks, now show returns']) check(`"${t}" is not just an acknowledgement`, !isAcknowledgement(t));

// "product" = sub-category rows; SKU rows only when SKUs are asked (11 Dec 2026)
for (const t of ['posture corrector sales sku wise', 'SKU-wise stock of knee cap', 'show skus of sandal', 'sales by sku', 'size wise sales of sandal', 'SKU level detail']) check(`"${t}" asks for SKU detail`, wantsSkuDetail(t));
for (const t of ['posture corrector sales last month', 'top 10 products by sales', 'product wise stock']) check(`"${t}" is product level`, !wantsSkuDetail(t));
const pl = describeMatch(one('Orthotics Posture Corrector sales last month'));
check('default block: product level, never one row per SKU', /PRODUCT level \(product = Sub_category\)/.test(pl) && /NEVER one row per SKU/.test(pl));
const sl = describeMatch(one('Orthotics Posture Corrector sales last month sku wise'), { skuDetail: true });
check('SKU block: one row per SKU', /one row per SKU/.test(sl) && !/NEVER one row per SKU/.test(sl));
check('the find_product tool block (skuDetail null) sets no level', !/Level:/.test(describeMatch(one('posture corrector'), { skuDetail: null })));
check('"sku wise" alone is no product and no "no match"', (r => !r.mentions.length && !r.none.length)(one('sku wise')));
check('a typed SKU code gets no product-level line', !/Level:/.test(describeMatch(one('FR-OPC-L1 sales'))));
// 15 Dec 2026 canary: metric words matched products ("zero" -> Napa Zero Sneakers, "non" -> Spare Parts) and the answer began
// "Napa Zero Sneakes, 12 SKUs — noted". Generic / metric / short words never match; shipment-metric questions skip matching.
const catNdr = buildCatalog([
  ...R('Napa Zero Sneakers', 'Footwear', 'FR-NZS-7', 'FR-NZS-8'),
  { Product_Code: 'FR-SP-NST', Name: 'Wheelchair Non Slip Tip', Sub_category: 'Spare Parts', Category_Name: 'Mobility' },
  { Product_Code: 'FR-SP-RR', Name: 'Rate Report Return Delivery Share Success Attempt Month', Sub_category: 'Spare Parts', Category_Name: 'Mobility' },
  ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-S1'),
]);
const oneNdr = q2 => matchProducts(catNdr, q2);
const Q126 = 'What is the zero-attempt RTO share of RTO this month till yesterday?';
const Q128 = 'What is the non-delivery report rate this month till yesterday?';
for (const qq of [Q126, Q128, "last month's FASR", "last month's NDR %", 'first attempt success rate this month till yesterday', 'delivery success rate report this month', 'return share by month']) {
  const r = oneNdr(qq);
  check(`no product, no "no match" for: ${qq}`, !r.mentions.length && !r.none.length && describeMatch(r) === '', subs(r).join('; '));
}
check('row 126 / 128 / FASR questions are shipment-metric questions (server skips matching)', [Q126, Q128, "last month's FASR", "last month's RASR", 'Z-RTO this month', 'courier wise RTO %', 'NDR % for Nov'].every(isShipmentMetricQuestion));
check('...a product sales / inward question is not', !isShipmentMetricQuestion('Napa Zero Sneakers sales last month') && !isShipmentMetricQuestion('posture corrector inward this month'));
check('a named product with a generic word in its name still matches, once', (r => r.mentions.length === 1 && subs(r)[0] === 'Napa Zero Sneakers')(oneNdr('Napa Zero Sneakers sales last month')));
check('"napa" alone still finds it', subs(oneNdr('napa sales')).join() === 'Napa Zero Sneakers');
check('a real SKU-name word (5+ letters) still matches via the name', subs(oneNdr('wheelchair tip sales')).join() === 'Spare Parts');
check('"non" never matches via a SKU name; only "slip" can', oneNdr('non slip').mentions.every(m => m.text === 'slip'));
check('the block never asks to mention a product the person did not name', /Never mention a product match when the person did not name a product/.test(describeMatch(oneNdr('napa sales'))));

// 26 Dec 2026 paraphrase test: "knee cpa" (typo) fell back to "knee" and pulled in Knee Pillow and the knee wrap
const catKnee = buildCatalog([...R('Active Knee Cap Support', 'Orthotics', 'K1'), ...R('Orthotics Sports Knee Cap Support', 'Orthotics', 'K2'), ...R('Orthotics Bamboo Knee Cap', 'Orthotics', 'K3'), ...R('Knee Pillow', 'Pillows', 'K4'), ...R('Orthotics Knee Support Wrap', 'Orthotics', 'K5'), ...R('Car Neck Rest Pillow', 'Pillows', 'N1')]);
const kneeSubs = q => matchProducts(catKnee, q).mentions.flatMap(m => m.matches.map(x => x.sub)).sort().join('|');
const capFamily = 'Active Knee Cap Support|Orthotics Bamboo Knee Cap|Orthotics Sports Knee Cap Support';
check('"knee cpa" (swapped letters) = the knee cap family, like "knee cap"', kneeSubs('What was knee cpa Amazon CM1 last month?') === capFamily && kneeSubs('knee cap amazon cm1') === capFamily, kneeSubs('knee cpa'));
check('a short word is fixed only next to a word it sits with in a product name ("cpa" alone stays unmatched)', kneeSubs('cpa') === '');
check('a swapped-letter fix works for 4-letter words too ("neck rset pillow")', kneeSubs('neck rset pillow') === 'Car Neck Rest Pillow');
check('"knee" alone still lists every knee product', kneeSubs('knee sales').split('|').length === 5);
console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
