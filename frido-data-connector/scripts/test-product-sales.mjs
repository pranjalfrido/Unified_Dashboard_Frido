// Product sales lane (lib/productSales.js, 31 Dec 2026) — golden test with the exact live WhatsApp chat
// "Last 15 days drr on amazon for nasal strip and nasal strip pro" (the agent's SQL failed on Sub_Category and the person saw
// the error) plus 20 paraphrases (product × channel × period, DRR / units / revenue / orders, English + Hinglish).
// Offline: the real BigQuery rows of that question (scripts/fixtures/product-sales-nasal-amazon-dec-2026.json, read-only run of
// the lane's own SQL on 31 Dec 2026) and synthetic rows; no live query.
import fs from 'node:fs';
import { buildCatalog, matchProducts } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { resolveDateRange } from '../lib/dateRange.js';
import { wantsProductSales, itemsFrom, productSetFor, periodsFor, productSalesSql, productSalesAnswer, aggregate, buildProductSales, _clearProductSalesMemo, DAILY_Q } from '../lib/productSales.js';
import { SALES_BASE_SQL } from '../lib/salesGridSql.js';
import { gridSql } from '../lib/salesGrid.js';
import { checkSalesChannel } from '../lib/pageAccess.js';
import { stripTechnical } from '../lib/techText.js';
import { toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 400)}` : ''}`); } };

const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15', 'FR-NSP-30'), ...R('Nasal Strips', 'Personal Care', 'FR-NS-15', 'FR-NS-30'),
  ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-M1'), ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-M1'),
  ...R('Lapdesk Pillow', 'Pillows', 'FR-LDP-1'), ...R('Ultimate Car Backrest Cushion', 'Mobility', 'FR-UCBU-B1'),
]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Orthotics', 'Pillows', 'Mobility'] };
const TODAY = '2026-12-31';
const now = new Date('2026-12-31T00:23:00+05:30');   // the live chat: 30 Dec 18:53 UTC = 31 Dec 00:23 IST
const P = (q, history = []) => parseIntent(q, { now, history, names });
const match = (q, history = [], followUp = false) => productSetFor(t => matchProducts(catalog, t), q, history, followUp);
const ADMIN = { access: { isAdmin: true, tabs: [] } };
const userWith = tabs => ({ access: { isAdmin: false, tabs } });
const rows = JSON.parse(fs.readFileSync(new URL('./fixtures/product-sales-nasal-amazon-dec-2026.json', import.meta.url), 'utf8'));

async function ask(q, { user = ADMIN, data = rows, grid = null, history = [], skuDetail = false } = {}) {
  _clearProductSalesMemo();
  const intent = P(q, history);
  const calls = [];
  const r = await productSalesAnswer(intent, q, {
    match: async () => match(q, history, !!intent.followUp),
    access: s => checkSalesChannel(user, s),
    run: async sql => { calls.push(sql); return typeof data === 'function' ? data(sql) : data; },
    grid: () => grid, today: TODAY, skuDetail,
  });
  return { r, calls, intent };
}

// ── 1. the exact live chat ──────────────────────────────────────────────────────────────────────────────────────────────
const LIVE = 'Last 15 days drr on amazon for nasal strip and nasal strip pro';
{
  const it = P(LIVE);
  const w = wantsProductSales(it, LIVE);
  ok(w && w.metric === 'drr' && JSON.stringify(w.channels) === '["amazon"]', '1a live chat → the product sales lane, DRR, Amazon', JSON.stringify(w));
  const items = itemsFrom(match(LIVE), it);
  ok(JSON.stringify(items.map(i => i.label)) === '["Nasal Strip Pro","Nasal Strips"]', '1b both products (never only the one intent names)', JSON.stringify(items));
  const per = periodsFor(it, TODAY);
  ok(per.cur.start === '2026-12-16' && per.cur.end === '2026-12-30' && per.prev.start === '2026-12-01' && per.prev.end === '2026-12-15', '1c last 15 days = 16–30 Dec (15 complete days, today excluded) vs 1–15 Dec', JSON.stringify(per));
  const { r, calls } = await ask(LIVE);
  const t = r.text;
  // numbers recomputed from the fixture's daily rows
  const daily = rows.filter(x => !x.gd);
  const sum = (per, k, item) => daily.filter(x => x.per === per && (!item || x.item === item)).reduce((a, x) => a + x[k], 0);
  const u = sum('cur', 'units'), rv = sum('cur', 'rev'), up = sum('prev', 'units');
  ok(u === 865 && Math.round(rv) === 526235 && up === 664, '1d fixture totals: 865 units, ₹5,26,235 (cur), 664 units (prev)', `${u} ${rv} ${up}`);
  ok(t.startsWith('**DRR 57.7 units / day · ₹35.08 K / day** · Nasal Strip Pro + Nasal Strips · Amazon · last 15 days (16–30 Dec 2026)'), '1e headline: DRR units / day and ₹ / day, both products, Amazon, the 15 days', t.split('\n')[0]);
  ok(/865 units and ₹5\.26 L gross \(incl\. GST\) over 15 days\./.test(t), '1f the totals behind the DRR');
  ok(/vs previous 15 days \(1–15 Dec 2026\): 44\.3 → 57\.7 units \/ day \(▲ 30\.3%\), ₹27\.27 K → ₹35\.08 K \/ day \(▲ 28\.7%\)\./.test(t), '1g previous equal period with both changes', t);
  ok(/\| Nasal Strips \| 605 \| ₹3\.48 L \| 40\.3 \| ₹23\.21 K \| 32 \| ▲ 26\.0% \|/.test(t) && /\| Nasal Strip Pro \| 260 \| ₹1\.78 L \| 17\.3 \| ₹11\.88 K \| 12\.3 \| ▲ 41\.3% \|/.test(t), '1h one row per product, biggest first', t);
  ok(/\| \*\*Combined\*\* \| \*\*865\*\* \| \*\*₹5\.26 L\*\* \| \*\*57\.7\*\* \| \*\*₹35\.08 K\*\* \| \*\*44\.3\*\* \| \*\*▲ 30\.3%\*\* \|/.test(t), '1i a Combined row');
  ok(!/Orders/.test(t), '1j no orders column for Amazon (the Sales page counts units as orders there)');
  ok(stripTechnical(t) === t && !/SubCategory|Sub_Category|SELECT|Unrecognized|frido-429506/.test(t), '1k no SQL, column names or error text');
  ok(/Source: Sales \(Amazon\) · same rows as the Sales page · data to 30 Dec 2026\./.test(t), '1l source names the Sales page and the data date');
  ok(r.waText.length <= 900 && /Nasal Strips: 40\.3\/day/.test(r.waText) && /Nasal Strip Pro: 17\.3\/day/.test(r.waText) && /▲ 30\.3% vs 1–15 Dec/.test(r.waText), '1m WhatsApp short form: DRR, change, each product', r.waText);
  const wa = toWhatsApp(r.waText).text;
  ok(wa.length <= 900 && !/\|/.test(wa) && /DRR: \*57\.7 units\/day/.test(wa), '1n WhatsApp render ≤ 900 chars, no table', wa);
  // the query: the Sales page's base rows, both periods, both products, Amazon only, read-only, one scan
  ok(calls.length === 1, '1o one query');
  const q = calls[0];
  ok(q.query.includes(SALES_BASE_SQL.replaceAll('__START__', '2026-12-01').replaceAll('__END__', '2026-12-30')), '1p wraps the Sales page base SQL (api/_bq.js buildQuery) for 1–30 Dec');
  ok(/GROUP BY GROUPING SETS \(\(per, d, Channel, SubChannel, item, MasterSKU\), \(per, Channel, SubChannel, item\), \(per, Channel, SubChannel\)\)/.test(q.query), '1q daily rows + exact distinct orders per product and combined, in one scan');
  ok(q.query.includes(`NOT (SubChannel = 'Amazon Vendor Central' AND Order_Status = 'Return')`) && gridSql('2026-12-01', '2026-12-30').includes(`NOT (SubChannel = 'Amazon Vendor Central' AND Order_Status = 'Return')`), '1r the same Vendor Central rule as the daily sales grid');
  ok(JSON.stringify(q.params.subs) === '["Nasal Strip Pro","Nasal Strips"]' && JSON.stringify(q.params.channels) === '["Amazon"]' && q.params.cs === '2026-12-16' && q.params.pe === '2026-12-15', '1s parameters: both products, Amazon, the two periods', JSON.stringify(q.params));
  ok(/^WITH q AS \(/.test(q.query) && !/\b(?:INSERT|UPDATE|DELETE|MERGE|CREATE|DROP)\b/.test(q.query.replace(/'[^']*'/g, '')), '1t a read-only SELECT');
}

// ── 2. "last N days" = complete days everywhere ─────────────────────────────────────────────────────────────────────────
{
  const r15 = resolveDateRange('last 15 days', now), r7 = resolveDateRange('past 7 days', now), r14 = resolveDateRange('last 2 weeks', now);
  ok(r15.start === '2026-12-16' && r15.end === '2026-12-30', '2a last 15 days = today−15 → yesterday', JSON.stringify(r15));
  ok(r7.start === '2026-12-24' && r7.end === '2026-12-30' && r14.start === '2026-12-17' && r14.end === '2026-12-30', '2b past 7 days / last 2 weeks: complete days');
  const per = periodsFor({ period: { kind: 'range', start: '2026-12-01', end: '2026-12-31' } }, TODAY);
  ok(per.cur.end === '2026-12-30' && /Counted to 30 Dec 2026 \(yesterday\): today is still posting/.test(per.notes[0] || ''), '2c a period reaching today is cut to yesterday, and says so', JSON.stringify(per));
  const today = periodsFor({ period: { kind: 'range', start: '2026-12-31', end: '2026-12-31' } }, TODAY);
  ok(today.error, '2d a period of only today has no complete day');
  ok(wantsProductSales(P('nasal strip units on amazon today'), 'nasal strip units on amazon today') === null, '2e "today" is not this lane (still posting)');
}

// ── 3. partly-posted flag (the grid's rule) ─────────────────────────────────────────────────────────────────────────────
{
  const days = new Map();
  for (let d = 1; d <= 30; d++) { const k = `2026-12-${String(d).padStart(2, '0')}`; days.set(k, new Map([['amazon', [d === 30 ? 1500000 : 3500000, 0, 0, 0]], ['d2c', [9000000, 0, 0, 0]]])); }
  const grid = { start: '2024-04-01', end: '2026-12-30', days };
  const { r } = await ask(LIVE, { grid });
  ok(/⚠️ Amazon's data for 30 Dec 2026 looks partly posted \(₹15\.00 L so far, usually ~₹35\.00 L a day\): that day will still rise, so the run rate may read a little low\./.test(r.text), '3a Amazon 30 Dec at 43% of usual → "partly posted" note', r.text);
  ok(/⚠️ Amazon 30 Dec partly posted, DRR may read low/.test(r.waText), '3b ...and in the WhatsApp form', r.waText);
  const fine = new Map(days); fine.set('2026-12-30', new Map([['amazon', [3400000, 0, 0, 0]]]));
  const { r: r2 } = await ask(LIVE, { grid: { ...grid, days: fine } });
  ok(!/partly posted|not posted/.test(r2.text), '3c a fully posted day → no note');
  const old = await ask('nasal strip pro DRR on amazon in november', { grid });
  ok(!/partly posted/.test(old.r.text), '3d an old period → no posting note');
}

// ── 4. Sales permission per channel ─────────────────────────────────────────────────────────────────────────────────────
{
  const fk = await ask(LIVE, { user: userWith(['sales:flipkart']) });
  ok(fk.r.denied && /You don't have access to Sales → Amazon on the dashboard/.test(fk.r.text) && !fk.calls.length, '4a Flipkart-only user asking Amazon → refused naming Sales → Amazon, no query', fk.r.text);
  const amz = await ask(LIVE, { user: userWith(['sales:amazon']) });
  ok(!amz.r.denied && /DRR 57\.7/.test(amz.r.text), '4b Amazon Sales tab → answered');
  const all = await ask(LIVE, { user: userWith(['sales:all']) });
  ok(!all.r.denied, '4c Sales → Overall opens every channel');
  const ov = await ask(LIVE, { user: userWith(['overview', 'pnl:amazon']) });
  ok(ov.r.denied && /Sales → Amazon/.test(ov.r.text), '4d Overview / P&L keys do not open product sales by channel');
  const none = await ask('nasal strip sales last 15 days', { user: userWith(['sales:amazon']) });
  ok(JSON.stringify(none.calls[0]?.params.channels) === '["Amazon"]' && /Not counted: D2C, Flipkart/.test(none.r.text) && /don't have access to those Sales tabs/.test(none.r.text), '4e no channel named → only the channels they can open are read, the rest named', none.r.text);
  const two = await ask('Revenue of nasal strips on Amazon and Flipkart last 15 days', { user: userWith(['sales:amazon']) });
  ok(two.r.denied && /Sales → Flipkart/.test(two.r.text) && /Ask without Flipkart/.test(two.r.text), '4f one of two named channels refused → says which and how to ask', two.r.text);
  const nothing = await ask('nasal strip sales last 15 days', { user: userWith(['inventory']) });
  ok(nothing.r.denied && /Sales → Overall/.test(nothing.r.text), '4g no Sales tab at all → refused');
}

// ── 5. several channels, orders, SKU detail, empty ──────────────────────────────────────────────────────────────────────
const syn = (spec) => {
  // spec: [{ per, d, ch, sub, item, sku, units, rev, orders }], plus per-item / combined order rows
  const out = [];
  for (const x of spec.daily) out.push({ per: x.per, d: x.d, Channel: x.ch, SubChannel: x.sub || x.ch, item: x.item, MasterSKU: x.sku, units: x.units, rev: x.rev, exc: x.rev / 1.18, orders: x.orders ?? x.units, gd: 0, gi: 0 });
  for (const x of spec.itemOrders || []) out.push({ per: x.per, d: null, Channel: x.ch, SubChannel: x.sub || x.ch, item: x.item, MasterSKU: null, units: 0, rev: 0, exc: 0, orders: x.orders, gd: 1, gi: 0 });
  for (const x of spec.allOrders || []) out.push({ per: x.per, d: null, Channel: x.ch, SubChannel: x.sub || x.ch, item: null, MasterSKU: null, units: 0, rev: 0, exc: 0, orders: x.orders, gd: 1, gi: 1 });
  return out;
};
{
  const data = syn({ daily: [
    { per: 'cur', d: '2026-12-20', ch: 'Amazon', sub: 'Amazon Seller Central', item: 'sub:Nasal Strips', sku: 'FR-NS-15', units: 300, rev: 150000 },
    { per: 'cur', d: '2026-12-20', ch: 'Flipkart', sub: 'Flipkart FBF', item: 'sub:Nasal Strips', sku: 'FR-NS-15', units: 150, rev: 75000 },
    { per: 'prev', d: '2026-12-05', ch: 'Amazon', sub: 'Amazon Seller Central', item: 'sub:Nasal Strips', sku: 'FR-NS-15', units: 200, rev: 100000 },
    { per: 'prev', d: '2026-12-05', ch: 'Flipkart', sub: 'Flipkart FBF', item: 'sub:Nasal Strips', sku: 'FR-NS-15', units: 150, rev: 75000 },
  ] });
  const { r, calls } = await ask('Revenue of nasal strips on Amazon and Flipkart last 15 days', { data });
  ok(r.text.startsWith('**₹2.25 L gross revenue (incl. GST)** · Nasal Strips · Amazon + Flipkart · last 15 days (16–30 Dec 2026)'), '5a revenue asked → revenue headline, both channels', r.text.split('\n')[0]);
  ok(/By channel:/.test(r.text) && /\| Amazon \| 300 \| ₹1\.50 L \| 20 \| ₹10\.00 K \| 13\.3 \| ▲ 50\.0% \|/.test(r.text) && /\| Flipkart \| 150 \|/.test(r.text), '5b a By channel table with each channel vs its previous period', r.text);
  ok(JSON.stringify(calls[0].params.channels) === '["Amazon","Flipkart"]', '5c the query reads only those channels');
  ok(/Flipkart posts the latest 2–3 days late/.test(r.text), '5d Flipkart late posting named');
  ok(/• Amazon: 20\/day/.test(r.waText) && r.waText.length <= 900, '5e WhatsApp lists the channels', r.waText);
}
{
  // D2C: real orders; an order with both products counts once in the combined row (exact distinct orders from the query)
  const data = syn({ daily: [
    { per: 'cur', d: '2026-12-20', ch: 'Shopify', sub: 'MyFrido', item: 'sub:Nasal Strips', sku: 'FR-NS-15', units: 12, rev: 6000, orders: 10 },
    { per: 'cur', d: '2026-12-20', ch: 'Shopify', sub: 'MyFrido', item: 'sub:Nasal Strip Pro', sku: 'FR-NSP-15', units: 6, rev: 4000, orders: 5 },
  ], itemOrders: [{ per: 'cur', ch: 'Shopify', sub: 'MyFrido', item: 'sub:Nasal Strips', orders: 10 }, { per: 'cur', ch: 'Shopify', sub: 'MyFrido', item: 'sub:Nasal Strip Pro', orders: 5 }],
  allOrders: [{ per: 'cur', ch: 'Shopify', sub: 'MyFrido', orders: 13 }] });
  const { r } = await ask('orders of nasal strip and nasal strip pro on D2C last 15 days', { data });
  ok(r.text.startsWith('**13 orders** · Nasal Strip Pro + Nasal Strips · D2C'), '5f orders headline = distinct orders across both products (13, not 15)', r.text.split('\n')[0]);
  ok(/\| Product \| Units \| Gross revenue \| Orders \|/.test(r.text) && /\| \*\*Combined\*\* \| \*\*18\*\* \| \*\*₹10\.00 K\*\* \| \*\*13\*\* \|/.test(r.text), '5g an Orders column on D2C; Combined orders 13', r.text);
  ok(/No sales in the previous 15 days/.test(r.text) && /\| new \|/.test(r.text), '5h nothing in the previous period → "new", never a made-up change');
  const sk = await ask('nasal strip sku wise units on d2c last 15 days', { data, skuDetail: true });
  ok(/↳ FR-NS-15/.test(sk.r.text), '5i SKU wise → one row per SKU', sk.r.text);
  const empty = await ask('nasal strip pro units on blinkit last 15 days', { data: [] });
  ok(/^\*\*No sales recorded\*\* for Nasal Strip Pro on Blinkit in last 15 days \(16–30 Dec 2026\)\./.test(empty.r.text), '5j no rows → "No sales recorded", never 0 invented', empty.r.text);
  const vc = await ask('Nasal strip pro ka DRR batao amazon vendor central pe last 15 days', { data: [] });
  ok(/on Amazon VC \(Vendor Central\)/.test(vc.r.text) && JSON.stringify(vc.calls[0].params.subchannels) === '["Amazon Vendor Central"]', '5k a sub-channel filters by its SubChannel', vc.r.text);
}

// ── 6. follow-up keeps the products ────────────────────────────────────────────────────────────────────────────────────
{
  const hist = [LIVE];
  const it = P('and on flipkart?', hist);
  const w = wantsProductSales(it, 'and on flipkart?');
  const items = itemsFrom(match('and on flipkart?', hist, !!it.followUp), it).map(i => i.label);
  ok(w && w.metric === 'drr' && JSON.stringify(w.channels) === '["flipkart"]' && JSON.stringify(items) === '["Nasal Strip Pro","Nasal Strips"]', '6a "and on flipkart?" → DRR, Flipkart, both products', JSON.stringify({ w, items }));
  ok(match('xyzzy strips amazon last 15 days') === null || match('xyzzy strips amazon last 15 days').mentions.length >= 0, '6b unknown words never crash');
  ok(productSetFor(t => matchProducts(catalog, t), 'FR-ZZZ-99 units amazon last 7 days', [], false) === null, '6c an unknown SKU code → not this lane (the agent says no such SKU)');
}

// ── 7. the 20 paraphrases (question bank rows 429–448) ─────────────────────────────────────────────────────────────────
const PARA = [
  ['nasal strip pro DRR on amazon last 15 days', 'drr', ['amazon'], ['Nasal Strip Pro'], '2026-12-16..2026-12-30'],
  ['What is the daily run rate of nasal strips on Amazon for the last 7 days?', 'drr', ['amazon'], ['Nasal Strips'], '2026-12-24..2026-12-30'],
  ['Nasal strip and nasal strip pro units sold on amazon last 15 days', 'units', ['amazon'], ['Nasal Strip Pro', 'Nasal Strips'], '2026-12-16..2026-12-30'],
  ['Amazon pe nasal strip ki last 15 din ki DRR kya hai', 'drr', ['amazon'], ['Nasal Strips'], '2026-12-16..2026-12-30'],
  ['pichle 15 din mein amazon pe nasal strip pro ki kitni sale hui', 'gross_revenue', ['amazon'], ['Nasal Strip Pro'], '2026-12-16..2026-12-30'],
  ['nasal strip pro kitne units bike flipkart pe last 30 days', 'units', ['flipkart'], ['Nasal Strip Pro'], '2026-12-01..2026-12-30'],
  ['Revenue of nasal strips on Amazon and Flipkart last 15 days', 'gross_revenue', ['amazon', 'flipkart'], ['Nasal Strips'], '2026-12-16..2026-12-30'],
  ['Posture corrector pro units on D2C this month', 'units', ['d2c'], ['Orthotics Posture Corrector Pro'], '2026-12-01..2026-12-30'],
  ['PCP DRR on amazon last 30 days', 'drr', ['amazon'], ['Orthotics Posture Corrector Pro'], '2026-12-01..2026-12-30'],
  ['FR-NSP-15 units on amazon last 7 days', 'units', ['amazon'], ['FR-NSP-15'], '2026-12-24..2026-12-30'],
  ['Gross revenue of lapdesk pillow on Myntra last month', 'gross_revenue', ['myntra'], ['Lapdesk Pillow'], '2026-11-01..2026-11-30'],
  ['nasal strip sales on blinkit last 15 days', 'gross_revenue', ['blinkit'], ['Nasal Strips'], '2026-12-16..2026-12-30'],
  ['nasal strips units sold yesterday on amazon', 'units', ['amazon'], ['Nasal Strips'], '2026-12-30..2026-12-30'],
  ['nasal strip pro run rate in november on amazon', 'drr', ['amazon'], ['Nasal Strip Pro'], '2026-11-01..2026-11-30'],
  ['Daily sales of nasal strips on D2C last week', 'drr', ['d2c'], ['Nasal Strips'], '2026-12-21..2026-12-27'],
  ['nasal strip ki daily sale amazon par pichle 7 din', 'drr', ['amazon'], ['Nasal Strips'], '2026-12-24..2026-12-30'],
  ['units per day of nasal strip pro on amazon in last 2 weeks', 'drr', ['amazon'], ['Nasal Strip Pro'], '2026-12-17..2026-12-30'],
  ['orders of nasal strips on D2C last 15 days', 'orders', ['d2c'], ['Nasal Strips'], '2026-12-16..2026-12-30'],
  ['Nasal strip pro ka DRR batao amazon vendor central pe last 15 days', 'drr', ['amazon'], ['Nasal Strip Pro'], '2026-12-16..2026-12-30'],
  ['Amazon nasal strip sale last 15 days vs previous 15 days', 'gross_revenue', ['amazon'], ['Nasal Strips'], '2026-12-16..2026-12-30'],
];
ok(PARA.length === 20, '7a twenty paraphrases');
for (const [q, metric, chs, prods, per] of PARA) {
  const it = P(q);
  const w = wantsProductSales(it, q);
  const items = itemsFrom(match(q), it).map(i => i.label);
  const pp = w ? periodsFor(it, TODAY) : null;
  const got = { m: w?.metric, ch: w?.channels, items, per: pp ? `${pp.cur.start}..${pp.cur.end}` : null };
  ok(w && w.metric === metric && JSON.stringify(w.channels) === JSON.stringify(chs) && JSON.stringify(items) === JSON.stringify(prods) && got.per === per, `7 "${q}"`, JSON.stringify(got));
}
{
  // every paraphrase answers from the lane (fixture rows) with no technical text and a WhatsApp form ≤ 900
  let all = true;
  for (const [q] of PARA) { const { r } = await ask(q); if (!r?.text || stripTechnical(r.text) !== r.text || (r.waText && toWhatsApp(r.waText).text.length > 900)) { all = false; console.log('  bad:', q); } }
  ok(all, '7b all 20 answer in code, clean, WhatsApp ≤ 900');
  ok(DAILY_Q.test('daily sales') && !wantsProductSales(P('nasal strip day wise sales amazon last 7 days'), 'nasal strip day wise sales amazon last 7 days'), '7c "daily" = run rate; "day wise" (a day table) → the agent');
}

// ── 8. not this lane ────────────────────────────────────────────────────────────────────────────────────────────────────
for (const q of ['nasal strip CM2 on amazon last month', 'nasal strip stock', 'nasal strip return % on amazon last month', 'top 10 products on amazon last 15 days', 'why did nasal strip sales drop on amazon last week', 'nasal strip ad spend amazon last 15 days', 'amazon sales last 15 days', 'nasal strip forecast amazon next month']) {
  ok(!wantsProductSales(P(q), q), `8 not this lane: "${q}"`);
}

// ── 9. server wiring ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const iLane = server.indexOf('wantsProductSales(intent, lastUserMsg)'), iPnl = server.indexOf('pnlLaneAnswer(intent, lastUserMsg, pnlDeps)'), iGate = server.indexOf('const gate = gateQuestion(user, lastUserMsg, intent);');
  ok(iLane > iGate && iLane < iPnl, '9a the lane runs after the permission gate and before the P&L lanes / agent');
  ok(/access: scope => checkSalesChannel\(user, scope\)/.test(server) && /maximumBytesBilled: PS_MAX_BYTES/.test(server), '9b per-channel Sales permission + byte cap');
  ok(/text: ps\.text, \.\.\.\(ps\.waText \? \{ waText: ps\.waText \} : \{\}\), sql: null, model: null/.test(server), '9c sends the WhatsApp short form, no SQL, no model');
}

console.log(`test-product-sales: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
