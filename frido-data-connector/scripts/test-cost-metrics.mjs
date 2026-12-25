// Cost questions (23 Dec 2026). Live: "Cogs of slippers" → only COGS % (37.5% of net) for 2 products; "Actual cogs of slipper" →
// the identical answer. Rules checked here, offline (saved P&L files + the saved COGS rate file, no BigQuery):
//   1. COGS / SnD / ad spend / returns: the ₹ amount and ₹ per unit lead the headline, the % comes second; never a % alone.
//      Values = the P&L page's own row / Total-row / KPI numbers.
//   2. "actual / exact / real / unit cost, cost price, product cost, COGS per unit" = cost per unit from the
//      COGS rate card per SKU (25 Dec 2026: "landed / purchase / buying" cost and vendor words moved to lib/purchaseCost.js —
//      what each vendor charged, P&L → Product Cost Analysis; checked in scripts/test-purchase-cost.mjs) (lib/unitCost.js): per product + SKU, the month used, actual vs carried forward, family average.
//      Product Cost permission, same rule as the dashboard.
//   3. "X" and "actual X" give different answers.
//   4. A family ("slippers") accounts for every matching product: listed, or named with the reason it is not.
import './fixtures/pnl-offline.mjs';
process.env.PULSE_NOW = '2026-12-19T15:00:00Z';
const { savedPayload, PUBLIC } = await import('./fixtures/pnl-offline.mjs');
const { runPnl } = await import('../lib/pnlHeadless.js');
const { parseIntent } = await import('../lib/intent.js');
const { pnlLaneAnswer, wantsLane } = await import('../lib/pnlLane.js');
const { unitCostAnswer, wantsUnitCost, rateFor } = await import('../lib/unitCost.js');
const { checkProductCost } = await import('../lib/pageAccess.js');
const { buildCatalog } = await import('../lib/productMatch.js');
const { formatRupees } = await import('../lib/format.js');
const { toWhatsApp } = await import('../lib/waFormat.js');
const { readFileSync } = await import('fs');
const { join } = await import('path');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const SHOW = process.argv.includes('--show');
const head = t => String(t || '').split('\n')[0];
const R = x => formatRupees(x), PU = x => formatRupees(x, { perUnit: true }), PC = x => `${x.toFixed(1)}%`;

// ── P&L lane on the saved files ──
const summaries = new Map();
const getSummary = (tab, start, end) => {
  const k = `${tab}|${start}|${end}`;
  if (!summaries.has(k)) summaries.set(k, runPnl({ tab, start, end, data: savedPayload(start, end) }).then(summary => ({ summary, asOf: null, source: 'saved' })));
  return summaries.get(k);
};
const laneDeps = { getSummary, access: () => ({ ok: true }), status: () => () => {} };
const nov = (await getSummary('shopify', '2026-11-01', '2026-11-30')).summary;
const COMBO = 'Cloud Comfort Slippers Combo';   // in the SKU master, no D2C P&L row in Nov 2026 (the live "4 incl. combos" case)
const names = { products: [...nov.fvRows.map(r => ({ sub: r.sc, category: r.cat })), { sub: COMBO, category: 'Combo' }], categories: [...new Set(nov.fvRows.map(r => r.cat))] };
const now = new Date(process.env.PULSE_NOW);
const P = (q, history = []) => parseIntent(q, { now, history, names });
const lane = async (q, h = []) => { const r = await pnlLaneAnswer(P(q, h), q, laneDeps); if (SHOW) console.log(`\n### ${q}\n${r?.text}`); return r; };
const row = sc => nov.fvRows.find(r => r.sc === sc);

// 1a. one product, COGS: ₹ + per net unit in the headline, % second, all = the drawer row
{
  const q = 'COGS of posture corrector pro last month';
  const r = await lane(q), p = row('Orthotics Posture Corrector Pro');
  ok(head(r.text).startsWith(`**COGS ${R(p.cogs)}** (${PU(p.cogs / p.netUnits)} per net unit) · ${PC(p.cogsPct)} of net revenue · Orthotics Posture Corrector Pro`), `1a COGS headline ₹ + per unit + %: ${head(r.text)}`);
  ok(/\| \*\*COGS\*\* \| \*\*₹/.test(r.text) && /\| \*\*COGS per unit\*\* \|/.test(r.text) && /\| \*\*COGS %\*\* \|/.test(r.text), '1a table holds COGS ₹, per unit and %');
}
// 1b. SnD and ad spend for a product; per order only at channel level
for (const [q, key, label, pct] of [['SnD of posture corrector pro last month', 'snd', 'SnD', 'sndPct'], ['marketing spend of posture corrector pro last month', 'spend', 'Ad spend', 'spendPct'], ['ad spend posture corrector pro D2C last month', 'spend', 'Ad spend', 'spendPct']]) {
  const r = await lane(q), p = row('Orthotics Posture Corrector Pro');
  ok(head(r.text).startsWith(`**${label} ${R(p[key])}** (${PU(p[key] / p.units)} per unit) · ${PC(p[pct])} of net revenue`), `1b ${q}: ${head(r.text)}`);
  ok(!/per order/.test(head(r.text)), `1b ${q}: no per-order figure for a product (no orders in the row)`);
}
// 1c. channel: ₹, per unit AND per order, then %
{
  const r = await lane('D2C SnD last month');
  ok(head(r.text).startsWith(`**SnD ${R(nov.snd)}** (${PU(nov.snd / nov.units)} per unit, ${PU(nov.snd / nov.orders)} per order) · ${PC(nov.kpi?.sndPct ?? nov.sndPct)} of net revenue · D2C`), `1c channel SnD: ${head(r.text)}`);
  // channel ad spend: ₹ + per unit + per order + % built in code (23 Dec 2026; was the agent's wording, rule 2j)
  for (const q of ['D2C marketing spend last month', 'D2C ad spend last month', 'ad spend on D2C last month']) {
    const a = await lane(q);
    ok(a && head(a.text).startsWith(`**Ad spend ${R(nov.spend)}** (${PU(nov.spend / nov.units)} per unit, ${PU(nov.spend / nov.orders)} per order) · ${PC(nov.kpi?.spendPct ?? nov.spendPct)} of net revenue · D2C`), `1c channel ad spend ₹ + per unit + per order + %: ${q} → ${a ? head(a.text) : 'null'}`);
    ok(a && /what the P&L charges to D2C/.test(a.text) && /\| \*\*Ad spend per unit\*\* \|/.test(a.text) && /\| \*\*Ad spend %\*\* \|/.test(a.text), `1c ${q}: source note + per unit and % rows`);
  }
  const noPnl = await pnlLaneAnswer(P('D2C ad spend last month'), 'D2C ad spend last month', { ...laneDeps, access: () => ({ ok: false, text: 'no' }) });
  ok(noPnl === null, '1c channel ad spend without P&L access → the agent (Ads page), not a refusal');
  ok(!wantsLane(P('Meta ad spend last month'), 'Meta ad spend last month') && !wantsLane(P('total ad spend last month'), 'total ad spend last month'), '1c platform / total ad spend stay on the Ads source');
  const cmp = await lane('D2C ad spend this month vs last month');
  ok(cmp && /^\*\*Ad spend ₹/.test(head(cmp.text)) && /Ad spend per unit ₹[\d,]+ vs ₹[\d,]+/.test(head(cmp.text)) && /Ad spend % of net revenue [\d.]+% vs [\d.]+%/.test(head(cmp.text)), `1c channel ad spend compare keeps ₹, per unit, %: ${cmp ? head(cmp.text) : 'null'}`);
  const c = await lane('D2C COGS last month');
  const costed = nov.fvRows.filter(r => r.anyCosted).reduce((a, r) => a + r.netUnits, 0);
  ok(head(c.text).startsWith(`**COGS ${R(nov.cogs)}** (${PU(nov.cogs / costed)} per net unit) · ${PC(nov.kpi?.cogsPct ?? nov.cogsPct)} of net revenue`), `1c channel COGS: ${head(c.text)}`);
}
// 1d. returns on a product: ₹ returned, per unit sold, % of gross
{
  const r = await lane('returns of posture corrector pro D2C last month'), p = row('Orthotics Posture Corrector Pro');
  ok(head(r.text).startsWith(`**Returns (₹) ${R(p.totalReturnRev)}** (${PU(p.totalReturnRev / p.units)} per unit) · ${PC(p.returnPct)} of gross revenue`), `1d returns: ${head(r.text)}`);
}
// 1e. comparison and months keep ₹ first with per unit and % next to it
{
  const r = await lane('COGS of posture corrector pro this month vs last month');
  ok(/^\*\*COGS ₹[^*]+\*\* \(1–18 Dec 2026\) vs ₹/.test(head(r.text)) && /COGS per unit ₹[\d,]+ vs ₹[\d,]+/.test(head(r.text)) && /COGS % of net revenue [\d.]+% vs [\d.]+%/.test(head(r.text)), `1e compare: ${head(r.text)}`);
  const f = await lane('Full D2C P&L for last month');
  ok(/^Per unit: COGS ₹[\d,]+ · SnD ₹[\d,]+ · ad spend ₹[\d,]+ /m.test(f.text), '1e full P&L card has the per-unit line');
}
// 1f. a non-cost metric is unchanged (ROAS headline, no extra ₹ lines in the table)
{
  const r = await lane('Posture corrector pro D2C ROAS last month');
  ok(head(r.text).startsWith('**ROAS 2.67x**') && !/COGS per unit|SnD per unit/.test(r.text), '1f ROAS card unchanged');
}
// 4. family: "Cogs of slippers" = ₹ + per unit + %, every product listed or named with the reason
{
  const r = await lane('Cogs of slippers last month');
  const rows = nov.fvRows.filter(x => /slipper/i.test(x.sc));
  const cogs = rows.reduce((a, x) => a + x.cogs, 0), nu = rows.reduce((a, x) => a + x.netUnits, 0);
  ok(head(r.text).startsWith(`**COGS ${R(cogs)}** (${PU(cogs / nu)} per net unit) ·`) && / of net revenue · \d+ products matching "slipper"/.test(head(r.text)), `4 family headline: ${head(r.text)}`);
  ok(rows.every(x => r.text.includes(`| ${x.sc} | ${R(x.cogs)} |`)), '4 every slipper row with sales has its COGS ₹');
  ok(r.text.includes(`but not in this table (no D2C sales, so no P&L row, in Nov 2026): ${COMBO}.`), '4 the combo with no D2C sales is named with the reason');
  const c = await lane('Cogs of slipper');   // no period: this month
  ok(c && !/^\*\*COGS %/.test(head(c.text)), '4 never a %-only headline');
}

// ── cost per unit (COGS rate card) ──
const rates = JSON.parse(readFileSync(join(PUBLIC, 'cogs-data.json'), 'utf8'));
const catRows = Object.entries(rates).filter(([, v]) => v.subCategory).map(([sku, v]) => ({ Product_Code: sku, Sub_category: v.subCategory, Category_Name: v.category, Name: '' }));
catRows.push({ Product_Code: 'FR-CCS-COMBO-1', Sub_category: COMBO, Category_Name: 'Combo', Name: '' });   // no rate anywhere
const catalog = buildCatalog(catRows);
// Rate card months: Oct + Nov actual (Nov = saved rate, Oct = 5% lower), Dec carried forward from Nov; the Heating Pad has no Nov /
// Dec row (latest = Oct); one Arch Support Slippers SKU has no rate at all.
const NO_RATE = 'FR-CCASS-010-OG1';
const cardRows = [];
for (const [sku, v] of Object.entries(rates)) {
  if (v.cogs == null || sku === NO_RATE) continue;
  cardRows.push({ sku, month: '2026-10-01', cogs: Math.round(v.cogs * 0.95 * 100) / 100, subCategory: v.subCategory, cogsSource: 'actual', carriedFromMonth: null });
  if (v.subCategory === 'Electric Heating Pad') continue;
  cardRows.push({ sku, month: '2026-11-01', cogs: v.cogs, subCategory: v.subCategory, cogsSource: 'actual', carriedFromMonth: null });
  cardRows.push({ sku, month: '2026-12-01', cogs: v.cogs, subCategory: v.subCategory, cogsSource: 'carried_forward', carriedFromMonth: '2026-11-01' });
}
const bodies = [];
const ucDeps = (access = () => ({ ok: true })) => ({
  access, catalog: async () => catalog, today: '2026-12-19',
  cogsRows: async b => { bodies.push(b); const want = b.skus ? new Set(b.skus) : null; return cardRows.filter(r => r.month >= b.startMonth && r.month <= b.endMonth && (!want || want.has(r.sku))); },
});
const ucNames = { products: [...new Set(catRows.map(r => r.Sub_category))].map(s => ({ sub: s, category: catRows.find(r => r.Sub_category === s).Category_Name })), categories: [...new Set(catRows.map(r => r.Category_Name))] };
const UP = (q, h = []) => parseIntent(q, { now, history: h, names: ucNames });
const uc = async (q, deps = ucDeps(), h = []) => { const r = await unitCostAnswer(UP(q, h), q, deps); if (SHOW) console.log(`\n### ${q}\n${r?.text}`); return r; };
const skusOf = sub => Object.entries(rates).filter(([, v]) => v.subCategory === sub && v.cogs != null).map(([k, v]) => ({ sku: k, ...v }));
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

// 2a. five products: average = simple mean of the SKU rates for the month; month used + actual / carried forward; SKU table
for (const [q, sub, month, basis] of [
  ['actual cost of posture corrector pro', 'Orthotics Posture Corrector Pro', 'Dec 2026', 'carried forward from Nov 2026'],
  ['exact cost of dual gel pro insoles', 'Dual Gel Pro Insoles', 'Dec 2026', 'carried forward from Nov 2026'],
  ['unit cost of ultimate car wedge seat cushion in nov', 'Ultimate Car Wedge Seat Cushion', 'Nov 2026', 'actual (Nov 2026 sheet)'],
  ['product cost of electric heating pad', 'Electric Heating Pad', 'Dec 2026', 'actual (Oct 2026 sheet)'],
  ['cost price of cloud comfort arch support slippers oct 2026', 'Cloud Comfort Arch Support Slippers', 'Oct 2026', 'actual (Oct 2026 sheet)'],
]) {
  const r = await uc(q);
  ok(r && !r.denied, `2a ${q}: answered (${r?.text?.slice(0, 80)})`);
  if (!r?.text) continue;
  const skus = skusOf(sub).filter(s => s.sku !== NO_RATE);
  const rate = s => (month === 'Oct 2026' || sub === 'Electric Heating Pad' ? Math.round(s.cogs * 0.95 * 100) / 100 : s.cogs);
  const avg = mean(skus.map(rate));
  const one = skus.length === 1;
  ok(one ? head(r.text).startsWith(`**${skus[0].sku} costs`) || head(r.text).startsWith(`**Average cost per unit ${PU(avg)}**`) : head(r.text).startsWith(`**Average cost per unit ${PU(avg)}** · ${sub}: 1 product, ${skus.length} SKU`), `2a ${q} headline = mean of ${skus.length} SKU rates ${PU(avg)}: ${head(r.text)}`);
  ok(head(r.text).includes(`${month} rates`) || one, `2a ${q} names the month ${month}`);
  ok(r.text.includes(basis), `2a ${q} says "${basis}"`);
  if (!one) ok(r.text.includes(`| ${skus.sort((a, b) => rate(b) - rate(a) || a.sku.localeCompare(b.sku))[0].sku} | ${sub} | ${PU(rate(skus[0]))} |`), `2a ${q} SKU table, highest rate first`);
  if (sub === 'Electric Heating Pad') ok(/no Dec 2026 row yet: shown at the latest earlier month/.test(r.text), '2a heating pad: older month is said');
  if (sub === 'Cloud Comfort Arch Support Slippers') ok(new RegExp(`No rate for \\d+ SKUs?: [^\\n]*${NO_RATE}`).test(r.text), '2a a SKU without a rate is named');
}
// 2b. one SKU
{
  const r = await uc('cost price of FR-OPPC-L1');
  ok(head(r?.text).startsWith(`**FR-OPPC-L1 costs ${PU(rates['FR-OPPC-L1'].cogs)} per unit** · Orthotics Posture Corrector Pro · Dec 2026 rate, carried forward from Nov 2026.`), `2b SKU: ${head(r?.text)}`);
}
// 2c. the family: every matching product is accounted for (listed with its average, or named "not costed" with why)
{
  const r = await uc('actual cogs of slippers');
  const fam = ['Cloud Comfort Slippers', 'Cloud Comfort Arch Support Slippers'];
  const all = fam.flatMap(s => skusOf(s)).filter(s => s.sku !== NO_RATE);
  ok(head(r.text).startsWith(`**Average cost per unit ${PU(mean(all.map(s => s.cogs)))}** · "slipper": 2 products, ${all.length} SKUs with a rate · Dec 2026 rates.`), `2c family headline: ${head(r.text)}`);
  ok(fam.every(s => r.text.includes(`| ${s} | `)) && r.text.includes(`| **Total (all matching products)** | **${PU(mean(all.map(s => s.cogs)))}** |`), '2c product table + family average');
  ok(r.text.includes(`Not costed: ${COMBO} (1 SKU, none in the COGS rate card)`), '2c the combo without a rate is named with the reason');
  ok(/^SKU table: the first 25 of \d+ SKUs; ask for one product by name/m.test(r.text), '2c long SKU list is capped with a pointer');
  const famSkus = catalog.products.filter(p => [...fam, COMBO].includes(p.sub)).flatMap(p => p.skus.map(x => x.code));
  ok(bodies.at(-1).skus?.length === famSkus.length, `2c one rate-card call for exactly the family's ${famSkus.length} SKUs (${bodies.at(-1).skus?.length})`);
  const wa = toWhatsApp(r.text, { baseUrl: 'https://x', question: 'actual cogs of slippers' });
  ok(/^\*Average cost per unit ₹[\d,]+ · /.test(wa.text) && !/<|COGS of last/.test(wa.text) && /\+\d+ more — reply 'more'/.test(wa.text) && wa.text.length <= 3900, `2c WhatsApp: ₹ headline, top 5 + more (${wa.text.length} chars)\n${wa.text}`);
}
// 2d. access: same rule as the dashboard's Product Cost page
{
  const u = tabs => ({ access: { isAdmin: false, tabs } });
  ok(checkProductCost(u(['pnl:product-cost:domestic'])).ok, '2d a per-source Product Cost key opens it');
  ok(checkProductCost(u(['pnl:product-cost'])).ok, '2d the old single key opens it');
  ok(checkProductCost({ access: { isAdmin: true, tabs: [] } }).ok, '2d admins');
  const pnlOnly = checkProductCost(u(['pnl:shopify']));
  ok(!pnlOnly.ok && /Product Cost Analysis/.test(pnlOnly.text) && /COGS of slippers last month/.test(pnlOnly.text), '2d a Channel-wise P&L key alone does not, and is pointed to the P&L COGS view');
  const none = checkProductCost(u(['sales:shopify']));
  ok(!none.ok && !/COGS of slippers/.test(none.text), '2d no P&L access: plain refusal');
  const r = await uc('actual cost of slippers', ucDeps(() => checkProductCost(u(['pnl:shopify']))));
  ok(r.denied && !/₹\d/.test(r.text), `2d denied answer carries no number: ${JSON.stringify(r)}`);
}
// 3. "X" and "actual X" (and the other cost words) are different questions with different answers
for (const [a, b] of [['Cogs of slippers', 'Actual cogs of slipper'], ['COGS of posture corrector pro last month', 'unit cost of posture corrector pro'],
  ['cogs of dual gel pro insoles last month', 'cogs per unit of dual gel pro insoles'], ['cogs of slippers last month', 'real cost of slippers'], ['COGS of posture corrector pro', 'exact cogs of posture corrector pro']]) {
  const ia = P(a), ib = UP(b);
  ok(ia.metrics.includes('cogs') && !wantsUnitCost(ia) && wantsLane(ia, a), `3 "${a}" is the P&L COGS question (${JSON.stringify(ia.metrics)})`);
  ok(ib.metrics.includes('unit_cost') && wantsUnitCost(ib) && !wantsLane(ib, b), `3 "${b}" is the cost-per-unit question (${JSON.stringify(ib.metrics)})`);
  const ra = await pnlLaneAnswer(ia, a, laneDeps), rb = await unitCostAnswer(ib, b, ucDeps());
  ok(ra?.text && rb?.text && head(ra.text) !== head(rb.text) && /^\*\*COGS ₹/.test(head(ra.text)) && /cost/i.test(head(rb.text)), `3 different answers: "${head(ra?.text)}" vs "${head(rb?.text)}"`);
}
// 3b. the words of every phrasing reach unit_cost, and never become a product name
for (const q of ['actual cost of slippers', 'unit cost of pcp', 'cost price of slippers', 'product cost of slippers', 'slippers per unit cost', 'sku cost of dual gel pro insoles', 'cost per unit dual gel pro insoles']) {
  const i = UP(q);
  ok(i.metrics.includes('unit_cost') && i.entity?.level === 'product' && !i.entity.names.some(x => /landed|purchase|buying|cost/i.test(x)), `3b ${q} → ${JSON.stringify(i.metrics)} ${JSON.stringify(i.entity?.names?.slice(0, 3))}`);
}
// 3b'. 25 Dec 2026: purchase / buying / landed wording is the vendor purchase cost (lib/purchaseCost.js), not the rate card
for (const q of ['landed cost of pcp', 'purchase price of slippers', 'buying cost of dual gel pro insoles']) {
  const i = UP(q);
  ok(i.metrics.includes('purchase_cost') && !wantsUnitCost(i) && i.entity?.level === 'product', `3b' ${q} → purchase cost ${JSON.stringify(i.metrics)}`);
}
// 3c. follow-up: "Cogs of slippers last month" → "and the actual cost?" keeps the product, asks the per-unit question
{
  const h = ['Cogs of slippers last month'];
  const i = UP('and the actual cost?', h);
  ok(wantsUnitCost(i) && /slipper/i.test(i.entity?.names?.join(' ')), `3c follow-up keeps slippers: ${JSON.stringify(i.metrics)} ${JSON.stringify(i.entity?.names)}`);
}
// 2e. a category ("unit cost of insoles"): every Insoles product with its average, Total = mean of all its SKUs
{
  const r = await uc('unit cost of insoles');
  const subs = [...new Set(Object.values(rates).filter(v => v.category === 'Insoles' && v.cogs != null).map(v => v.subCategory))];
  const all = Object.values(rates).filter(v => v.category === 'Insoles' && v.cogs != null);
  ok(r?.text && head(r.text).startsWith(`**Average cost per unit ${PU(mean(all.map(v => v.cogs)))}** · Insoles (category): ${subs.length} products`), `2e category: ${head(r?.text)}`);
  ok(subs.every(x => r.text.includes(`| ${x} | `)), '2e every Insoles product listed');
}
// 2f. family average WEIGHTED BY NET UNITS SOLD (the Product Cost page's rule): Σ rate × units ÷ Σ units
{
  const fam = ['Cloud Comfort Slippers', 'Cloud Comfort Arch Support Slippers'];
  const all = fam.flatMap(x => skusOf(x)).filter(x => x.sku !== NO_RATE);
  const U = Object.fromEntries(all.map((x, i) => [x.sku, i === 0 ? 500 : i === 1 ? 0 : 3]));   // one best-seller dominates
  const asked = [];
  const withUnits = (fn) => ({ ...ucDeps(), units: async b => { asked.push(b); return fn(b); } });
  const expW = all.reduce((t, x) => t + x.cogs * U[x.sku], 0) / all.reduce((t, x) => t + U[x.sku], 0);
  let r = await uc('actual cogs of slippers', withUnits(b => b.skus.filter(k => U[k] != null).map(k => ({ sku: k, units: U[k] }))));
  ok(head(r.text).startsWith(`**Weighted average cost per unit ${PU(expW)}** · "slipper": 2 products`), `2f weighted headline ${PU(expW)} (simple ${PU(mean(all.map(x => x.cogs)))}): ${head(r.text)}`);
  ok(r.text.includes(`| **Total (all matching products)** | **${PU(expW)}** |`) && /\| Units sold \|/.test(r.text), '2f total row = the weighted average, units column shown');
  ok(asked[0].from === '2026-11-19' && asked[0].to === '2026-12-18' && /weighted by net units sold in the last 30 days, 19 Nov 2026 – 18 Dec 2026 \(/.test(r.text), `2f this month → the last 30 complete days (${asked[0].from}..${asked[0].to})`);
  for (const prod of fam) {
    const ks = skusOf(prod).filter(x => x.sku !== NO_RATE), tot = ks.reduce((t, x) => t + U[x.sku], 0);
    const want = tot ? `| ${prod} | ${PU(ks.reduce((t, x) => t + x.cogs * U[x.sku], 0) / tot)} |` : `| ${prod} | ${PU(mean(ks.map(x => x.cogs)))} * |`;
    ok(r.text.includes(want), `2f product row weighted (or * when unsold): ${want}`);
  }
  r = await uc('actual cogs of slippers in Oct 2026', withUnits(b => b.skus.filter(k => U[k] != null).map(k => ({ sku: k, units: U[k] }))));
  ok(asked.at(-1).from === '2026-10-01' && asked.at(-1).to === '2026-10-31' && /net units sold in Oct 2026/.test(r.text), `2f an asked month → that month's units (${asked.at(-1).from}..${asked.at(-1).to})`);
  r = await uc('actual cogs of slippers', withUnits(() => []));
  ok(head(r.text).startsWith(`**Average cost per unit ${PU(mean(all.map(x => x.cogs)))}**`) && /none of them sold in the last 30 days/.test(r.text), '2f no sales in the window → simple average, said so');
  r = await uc('actual cogs of slippers', withUnits(() => { throw new Error('bq down'); }));
  ok(head(r.text).startsWith(`**Average cost per unit ${PU(mean(all.map(x => x.cogs)))}**`) && /units sold could not be read/.test(r.text) && r.text.split('\n').filter(l => /^\| [A-Z][A-Z0-9]*-[A-Z0-9-]+ \| /.test(l)).every(l => l.includes('| — |')) && !/ \* \|/.test(r.text), '2f units source fails → simple average, said so, units shown as —');
}
// 1g. D2C returns from the hourly snapshot (Return Analysis): ₹ returned first, % second, ₹ per component
{
  const { buildSnapshot } = await import('../lib/snapshot.js');
  const { readFiles } = await import('./build-navai-snapshot.mjs');
  const { fastAnswer } = await import('../lib/fastLane.js');
  const snap = buildSnapshot(readFiles({ rev: (await import('./fixtures/pin.mjs')).PIN }), { builtAt: now.toISOString() });
  const a = fastAnswer(snap, 'D2C return % this month', { now });
  ok(a.ok && /^\*\*₹[\d.,]+ (?:Cr|L|K)\*\* \([\d.]+% of revenue\) · /.test(head(a.text)) && /\| RTO \| [\d.]+% \| ₹/.test(a.text), `1g returns ₹ first: ${a.ok ? head(a.text) : a.reason}`);
}
// rateFor: actual vs carried, latest earlier month, nothing after the asked month
{
  const rs = [{ month: '2026-10-01', cogs: 10, cogsSource: 'actual' }, { month: '2026-11-01', cogs: 12, cogsSource: 'carried_forward', carriedFromMonth: '2026-10-01' }, { month: '2027-01-01', cogs: 99, cogsSource: 'actual' }];
  const a = rateFor(rs, '2026-12-01');
  ok(a.cogs === 12 && a.carried && a.basis === 'carried forward from Oct 2026' && a.older, `rateFor carried + older: ${JSON.stringify(a)}`);
  ok(rateFor(rs, '2026-10-01').basis === 'actual (Oct 2026 sheet)', 'rateFor actual');
  ok(rateFor(rs, '2026-09-01') === null, 'rateFor nothing before the first month');
}

if (fails.length) { console.error(`test-cost-metrics: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-cost-metrics: ${n} checks passed`);
process.exit(0);
