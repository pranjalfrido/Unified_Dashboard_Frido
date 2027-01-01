// Clarify loop (31 Dec 2026 live dashboard miss) — golden test with the exact chat:
//   "can u give me the current drr of cozy pillow in d2c" → "Which one do you mean by "cozy pillow"? 1. Ultimate Cozy Pillow
//   2. Ultimate Cozy Classic Pillow 3. All of them" → "3" was rewritten to "…drr of cozy Ultimate Cozy Pillow and Ultimate Cozy
//   Classic Pillow in d2c" and the same question was asked again (loop).
// Rules tested: (1) a clarify reply (number / all / both / dono / option name) pins exactly that option's products and re-runs the
// ORIGINAL question, never appending option text; (2) never the same clarifying question twice in a row, an unresolved reply answers
// for all and says so; (3) 2–4 products of one type for sales / units / DRR / stock / returns: no question, each + combined,
// "Covers: A, B"; (4) "current DRR" = the last 7 complete days, said so, vs the 7 days before. Dashboard + WhatsApp, the understanding
// layer and the older product-match path. Offline: synthetic Sales rows, no BigQuery.
import fs from 'node:fs';
import { buildCatalog, matchProducts, withPin, describeMatch, isSmallFamily, typesOf, coversLine } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { resolveDateRange, CURRENT_RATE } from '../lib/dateRange.js';
import { wantsProductSales, productSetFor, periodsFor, productSalesAnswer, _clearProductSalesMemo } from '../lib/productSales.js';
import { understand, clarifyText } from '../lib/understand/index.js';
import { understandStep } from '../lib/understand/step.js';
import { resolveClarifyReply, resolveAllFollowUp, pinIntent, dropRepeatClarify, sameClarify, clarifyFinish, clarifyOptions, clarifyBlock } from '../lib/conversation.js';
import { wantsLane } from '../lib/pnlLane.js';
import { checkSalesChannel } from '../lib/pageAccess.js';
import { toWhatsApp } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, extra = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${extra ? ` :: ${String(extra).slice(0, 500)}` : ''}`); } };

const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([
  ...R('Ultimate Cozy Pillow', 'Pillows', 'FR-UCP-1', 'FR-UCP-2'), ...R('Ultimate Cozy Classic Pillow', 'Pillows', 'FR-UCCP-1'),
  ...R('Lapdesk Pillow', 'Pillows', 'FR-LDP-1'), ...R('Cervical Pillow', 'Pillows', 'FR-CP-1'), ...R('Knee Pillow', 'Pillows', 'FR-KP-1'), ...R('Wedge Pillow', 'Pillows', 'FR-WP-1'),
  ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'), ...R('Comfort Seat Cushion', 'Cushions', 'FR-CSC-1'),
  ...R('Nasal Strip Pro', 'Personal Care', 'FR-NSP-15'), ...R('Nasal Strips', 'Personal Care', 'FR-NS-15'),
]);
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Pillows', 'Footwear', 'Cushions', 'Personal Care'] };
const TODAY = '2026-12-31';
const now = new Date('2026-12-31T16:04:00+05:30');   // the live chat: 31 Dec 2026, 10:34 UTC
const ADMIN = { access: { isAdmin: true, tabs: [] } };
const COZY = ['Ultimate Cozy Pillow', 'Ultimate Cozy Classic Pillow'];
const Q1 = 'can u give me the current drr of cozy pillow in d2c';
const ASKED = 'Which one do you mean by "cozy pillow"?\n1. Ultimate Cozy Pillow\n2. Ultimate Cozy Classic Pillow\n3. All of them\nReply with the number.';

// synthetic Sales rows: Ultimate Cozy Pillow 12 / day (prev 10) at ₹1,499; Classic 5 / day (prev 6) at ₹1,199; D2C (Shopify)
const days = (a, b) => { const out = []; for (let t = Date.parse(`${a}T00:00:00Z`); t <= Date.parse(`${b}T00:00:00Z`); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const PLAN = { 'Ultimate Cozy Pillow': { cur: 12, prev: 10, price: 1499, sku: 'FR-UCP-1' }, 'Ultimate Cozy Classic Pillow': { cur: 5, prev: 6, price: 1199, sku: 'FR-UCCP-1' } };
function salesRows(sql) {
  const subs = sql.params.subs || [];
  const P = { cur: [sql.params.cs, sql.params.ce], prev: [sql.params.ps, sql.params.pe] };
  const rows = [];
  for (const per of ['cur', 'prev']) {
    const tot = { rev: 0, exc: 0, units: 0, orders: 0 };
    for (const sub of subs) {
      const p = PLAN[sub]; if (!p) continue;
      const it = { rev: 0, exc: 0, units: 0, orders: 0 };
      for (const d of days(...P[per])) {
        const u = p[per], rev = u * p.price, exc = Math.round(rev / 1.18 * 100) / 100;
        rows.push({ per, d, Channel: 'Shopify', SubChannel: 'ShopifyIndia', item: `sub:${sub}`, MasterSKU: p.sku, rev, exc, units: u, orders: u, gd: 0, gi: 0 });
        it.rev += rev; it.exc += exc; it.units += u; it.orders += u;
      }
      rows.push({ per, d: null, Channel: 'Shopify', SubChannel: 'ShopifyIndia', item: `sub:${sub}`, MasterSKU: null, ...it, gd: 1, gi: 0 });
      for (const k of Object.keys(tot)) tot[k] += it[k];
    }
    rows.push({ per, d: null, Channel: 'Shopify', SubChannel: 'ShopifyIndia', item: null, MasterSKU: null, ...tot, gd: 1, gi: 1 });
  }
  return rows;
}
// the lane exactly as /chat runs it, with the request's pinned catalog (server.js loadCat) and pinned intent
async function lane(q, { pin = null, history = [] } = {}) {
  _clearProductSalesMemo();
  const cat = withPin(catalog, pin);
  const intent = pinIntent(parseIntent(q, { now, history, names }), pin);
  const calls = [];
  const r = await productSalesAnswer(intent, q, {
    match: async () => productSetFor(t => matchProducts(cat, t), q, history, !!intent.followUp),
    access: s => checkSalesChannel(ADMIN, s),
    run: async sql => { calls.push(sql); return salesRows(sql); },
    grid: () => null, today: TODAY,
  });
  return { r, calls, intent };
}
// what /chat would send: the lane answer through the clarify finish (server.js out.send wrapper)
const conv = (...turns) => turns.map((c, i) => ({ role: i % 2 ? 'assistant' : 'user', content: c }));

// ── 1. turn 1 of the exact chat: no question, both cozy pillows, current DRR = last 7 complete days ───────────────────
{
  const m = matchProducts(catalog, Q1);
  const men = m.mentions[0];
  ok(m.mentions.length === 1 && men.kind === 'several' && men.matches.map(x => x.sub).join('|') === COZY.join('|'), '1a "cozy pillow" matches both cozy pillows', JSON.stringify(m.mentions));
  ok(typesOf(men.matches) === 1 && isSmallFamily(men.matches, Q1) && men.small && men.distinct === false, '1b one product type (pillow), 2 products, DRR question → small family, not distinct', JSON.stringify(men));
  const u = understand(Q1, { now, names, catalog });
  ok(!u.clarify && JSON.stringify(u.covers) === JSON.stringify(COZY), '1c understanding layer: no "which one?" question, covers both', JSON.stringify({ c: u.clarify, v: u.covers }));
  const st = await understandStep(Q1, { user: ADMIN, now, names, catalog, write: () => {} });
  ok(!st.reply, '1d understanding step: no clarify reply', JSON.stringify(st.reply));
  const it = parseIntent(Q1, { now, names });
  ok(it.period?.start === '2026-12-24' && it.period?.end === '2026-12-30', '1e "current drr" = the last 7 complete days (24–30 Dec)', JSON.stringify(it.period));
  ok(wantsProductSales(it, Q1)?.metric === 'drr', '1f the product sales lane takes it (it declined before: no period)', JSON.stringify(wantsProductSales(it, Q1)));
  const per = periodsFor(it, TODAY);
  ok(per.prev.start === '2026-12-17' && per.prev.end === '2026-12-23', '1g compared with the 7 days before (17–23 Dec)', JSON.stringify(per));
  const { r, calls } = await lane(Q1);
  const t = r.text;
  ok(calls.length === 1 && JSON.stringify(calls[0].params.subs) === JSON.stringify(COZY) && JSON.stringify(calls[0].params.channels) === '["Shopify"]', '1h one query, both products, D2C rows', JSON.stringify(calls[0]?.params));
  ok(t.split('\n')[0] === '**DRR 17 units / day · ₹23.98 K / day** · Ultimate Cozy Pillow + Ultimate Cozy Classic Pillow · D2C · current rate = last 7 complete days (24–30 Dec 2026)', '1i headline: combined DRR, both products, D2C, "current rate = last 7 complete days" stated', t.split('\n')[0]);
  ok(t.split('\n')[1] === 'Covers: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow', '1j one line "Covers: A, B" under the headline', t.split('\n')[1]);
  ok(/vs previous 7 days \(17–23 Dec 2026\): 16 → 17 units \/ day \(▲ 6\.3%\)/.test(t), '1k previous 7 days for comparison', t);
  ok(/\| Ultimate Cozy Pillow \| 84 \|/.test(t) && /\| Ultimate Cozy Classic Pillow \| 35 \|/.test(t) && /\| \*\*Combined\*\* \| \*\*119\*\* \|/.test(t), '1l each product + a Combined row', t);
  ok(!/which one/i.test(t), '1m no "which one?" anywhere in the answer');
  ok(r.waText.length <= 900 && /Covers: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow/.test(r.waText) && /current rate = last 7 complete days/.test(r.waText), '1n WhatsApp: same Covers line and the 7-day statement, ≤ 900 chars', r.waText);
  const wa = toWhatsApp(r.waText).text;
  ok(wa.length <= 900 && !/\|/.test(wa) && /Covers:/.test(wa), '1o WhatsApp render keeps Covers, no table', wa);
}

// ── 2. turn 2 of the exact chat (the question had been asked): the reply pins, never rewrites ─────────────────────────
{
  const pick = resolveClarifyReply(conv(Q1, ASKED, '3'));
  ok(pick?.question === Q1, '2a "3" → the ORIGINAL question, unchanged (live: "…drr of cozy Ultimate Cozy Pillow and Ultimate Cozy Classic Pillow…")', pick?.question);
  ok(JSON.stringify(pick.pin.subs) === JSON.stringify(COZY) && pick.all && !pick.unresolved, '2b "3" (All of them) pins both products', JSON.stringify(pick));
  const cat = withPin(catalog, pick.pin);
  const u = understand(pick.question, { now, names, catalog: cat });
  ok(!u.clarify, '2c understanding on the re-run: no question again', JSON.stringify(u.clarify));
  const { r } = await lane(pick.question, { pin: pick.pin, history: [Q1] });
  ok(/Ultimate Cozy Pillow \+ Ultimate Cozy Classic Pillow · D2C · current rate = last 7 complete days/.test(r.text.split('\n')[0]) && /^Covers: /m.test(r.text), '2d answered for both, current rate stated', r.text.split('\n').slice(0, 2).join(' / '));
  const sent = clarifyFinish({ text: r.text, waText: r.waText }, ASKED, pick);
  ok(sent.text === r.text && !/which one/i.test(sent.text), '2e /chat sends it as is (no repeat question, no extra note for a clear pick)', sent.text.slice(-200));
  // every reply form → exactly that option's product set
  const cases = [['1', ['Ultimate Cozy Pillow']], ['2', ['Ultimate Cozy Classic Pillow']], ['classic', ['Ultimate Cozy Classic Pillow']], ['Ultimate Cozy Pillow', ['Ultimate Cozy Pillow']],
    ['Ultimate Cozy Classic Pillow', ['Ultimate Cozy Classic Pillow']], ['both', COZY], ['dono', COZY], ['Dono.', COZY], ['All of them', COZY], ['all', COZY], ['sab', COZY]];
  for (const [reply, want] of cases) {
    const p = resolveClarifyReply(conv(Q1, ASKED, reply));
    ok(p?.question === Q1 && JSON.stringify(p.pin.subs) === JSON.stringify(want) && !p.unresolved, `2f reply "${reply}" → ${want.join(' + ')}`, JSON.stringify(p));
  }
  const one = resolveClarifyReply(conv(Q1, ASKED, '1'));
  const mOne = matchProducts(withPin(catalog, one.pin), Q1);
  ok(mOne.mentions.length === 1 && mOne.mentions[0].kind === 'one' && mOne.mentions[0].matches[0].sub === 'Ultimate Cozy Pillow' && mOne.mentions[0].pinned, '2g pinned matcher: "1" → exactly Ultimate Cozy Pillow', JSON.stringify(mOne.mentions));
  const { r: r1, calls: c1 } = await lane(Q1, { pin: one.pin, history: [Q1] });
  ok(JSON.stringify(c1[0].params.subs) === '["Ultimate Cozy Pillow"]' && r1.text.startsWith('**DRR 12 units / day · ₹17.99 K / day** · Ultimate Cozy Pillow · D2C · current rate') && !/^Covers:/m.test(r1.text), '2h "1" → one product answered, no Covers line', r1.text.split('\n')[0]);
  const pi = pinIntent(parseIntent(Q1, { now, names }), one.pin);
  ok(pi.entity.name === 'Ultimate Cozy Pillow' && pi.entity.names.length === 1 && !pi.entity.several, '2i pinned intent (lanes reading intent.entity) = the picked product');
  const two = resolveClarifyReply(conv(Q1, ASKED, '2'));
  const pi2 = pinIntent(parseIntent(Q1, { now, names }), two.pin);
  ok(pi2.entity.name === 'Ultimate Cozy Classic Pillow', '2j "2" → the intent names Classic (the parser alone names the in-order match, Ultimate Cozy Pillow)', JSON.stringify(pi2.entity));
  // the older lane / agent clarify format ("Which one did you mean? Reply with a number or a name:") resolves the same way
  const block = clarifyBlock('', COZY);
  const pb = resolveClarifyReply(conv(Q1, block, '3'));
  ok(pb?.question === Q1 && JSON.stringify(pb.pin.subs) === JSON.stringify(COZY), '2k older numbered format ("3. Both") → both, original question', JSON.stringify(pb));
  // WhatsApp history is the same { role, content } list (lib/whatsapp.js → deps.answer → /chat)
  const wa = resolveClarifyReply([{ role: 'user', content: Q1 }, { role: 'assistant', content: ASKED }, { role: 'user', content: 'dono' }]);
  ok(wa?.question === Q1 && wa.pin.subs.length === 2, '2l WhatsApp history: "dono" → both');
}

// ── 3. loop guard: never the same question twice; an unresolved reply answers for all and says so ───────────────────
{
  const p = resolveClarifyReply(conv(Q1, ASKED, 'hmm'));
  ok(p?.unresolved && JSON.stringify(p.pin.subs) === JSON.stringify(COZY) && p.question === Q1, '3a a reply that matches no option → all options, original question', JSON.stringify(p));
  const sent = clarifyFinish({ text: '**DRR 17 units / day**', waText: '*DRR 17 units / day*' }, ASKED, p);
  ok(/I couldn't match your reply to one option, so this covers all of them: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow\./.test(sent.text) && /covers all of them/.test(sent.waText), '3b …and says so (dashboard + WhatsApp)', sent.text);
  ok(resolveClarifyReply(conv(Q1, ASKED, '9'))?.unresolved, '3c an out-of-range number → all options');
  ok(resolveClarifyReply(conv(Q1, ASKED, 'D2C sales yesterday')) === null && resolveClarifyReply(conv(Q1, ASKED, 'what is the weather?')) === null, '3d a new question is not a reply (asked as itself)');
  // the same question again (any path) is dropped and the answer covers all
  const agentAnswer = '**DRR 17 units / day** · cozy pillows\n\n| Product | DRR |\n|---|---|\n| Ultimate Cozy Pillow | 12 |\n| Ultimate Cozy Classic Pillow | 5 |\n\n' + clarifyBlock('', COZY);
  const fixed = dropRepeatClarify(agentAnswer, ASKED);
  ok(!/which one/i.test(fixed) && /Covers: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow\.$/.test(fixed) && /\| Ultimate Cozy Classic Pillow \| 5 \|/.test(fixed), '3e an answer ending in the same question → question dropped, "Covers: …" instead, table kept', fixed);
  ok(sameClarify(clarifyText({ question: 'Which one do you mean by "cozy pillow"?', options: [...COZY, 'All of them'] }), ASKED), '3f the understanding layer\'s question twice = same (server.js blocks it and pins all)');
  const other = 'Which one do you mean by "nasal strip"?\n1. Nasal Strips\n2. Nasal Strip Pro\n3. All of them';
  ok(dropRepeatClarify(other, ASKED) === other && !sameClarify(other, ASKED), '3g a DIFFERENT question is still asked');
  ok(clarifyFinish({ error: 'x' }, ASKED, p).error === 'x' && clarifyFinish({ text: 'plain' }, '', null).text === 'plain', '3h bodies without an answer, or no clarify in the chat → untouched');
  // the question asked twice in a row (live) → the third turn still finds the ORIGINAL question
  const looped = conv(Q1, ASKED, '3', ASKED, '3');
  const lp = resolveClarifyReply(looped);
  ok(lp?.question === Q1 && lp.pin.subs.length === 2, '3i after a looped question, "3" still re-runs the original question', JSON.stringify(lp));
}

// ── 4. small families vs real choices ───────────────────────────────────────────────────────────────────────────────
{
  const metricsQs = ['cozy pillow sales last month', 'cozy pillow units sold yesterday', 'cozy pillow stock', 'cozy pillow returns last month', 'cozy pillow ki bikri last 7 days'];
  for (const q of metricsQs) { const m = matchProducts(catalog, q).mentions[0]; ok(m?.small && !m.distinct, `4a small family, no question: "${q}"`, JSON.stringify(m)); }
  const cm2 = matchProducts(catalog, 'cozy pillow cm2 last month').mentions[0];
  ok(cm2.small && !cm2.distinct, '4b P&L metrics follow the rule too (Suraj 31 Dec): cozy pillow CM2 → no question', JSON.stringify(cm2));
  for (const q of ['cozy pillow cm1 % last month', 'cozy pillow s&d last month', 'cozy pillow cogs', 'cozy pillow asp in d2c', 'cozy pillow gm% nov', 'cozy pillow p&l']) { const m = matchProducts(catalog, q).mentions[0]; ok(m?.small && !m.distinct, `4b small family + P&L metric, no question: "${q}"`, JSON.stringify(m)); }
  const cmTypes = matchProducts(catalog, 'comfort cm2 last month').mentions[0];
  ok(cmTypes && !cmTypes.small && cmTypes.distinct, '4b different product types + CM2 → still asks', JSON.stringify(cmTypes));
  const types = matchProducts(catalog, 'comfort sales last month').mentions[0];
  ok(types?.matches.length === 2 && typesOf(types.matches) === 2 && !types.small && types.distinct, '4c different product types (slippers vs seat cushion) → still asks', JSON.stringify(types));
  const many = matchProducts(catalog, 'pillow sales last month').mentions[0];
  ok(many?.matches.length > 4 && !many.small, '4d more than 4 products → still asks / long-list rule', JSON.stringify(many?.matches?.length));
  const uTypes = understand('comfort sales last month', { now, names, catalog });
  ok(uTypes.clarify?.field === 'products', '4e understanding layer asks for different types', JSON.stringify(uTypes.clarify));
  // the agent is told the same (older product-match path)
  const small = describeMatch(matchProducts(catalog, Q1));
  ok(/products of one type: do NOT ask which one they meant; add one line "Covers: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow"/.test(small) && !/end with ONE question/.test(small), '4f agent hint for a small family: no question, Covers line', small);
  const pinned = describeMatch(matchProducts(withPin(catalog, { options: COZY, subs: COZY }), Q1));
  ok(/already picked exactly these products/.test(pinned) && !/end with ONE question/.test(pinned), '4g agent hint after a pick: do not ask again', pinned);
  ok(coversLine(COZY) === 'Covers: Ultimate Cozy Pillow, Ultimate Cozy Classic Pillow', '4h one Covers format');
  // a pin never invents a product: an option that is not a product name pins nothing
  const fake = matchProducts(withPin(catalog, { options: ['Cozy range'], subs: ['Cozy range'] }), Q1);
  ok(fake.mentions[0].matches.length === 2 && !fake.mentions[0].pinned, '4i an option that is not a product name pins nothing');
}

// ── 5. "current DRR" phrasings ──────────────────────────────────────────────────────────────────────────────────────
{
  for (const q of ['current drr of nasal strip on amazon', 'current sales rate of nasal strips', 'abhi ka drr nasal strip', 'nasal strip drr right now', 'current run rate d2c']) {
    const r = resolveDateRange(q, now);
    ok(r?.kind === 'last_n_days' && r.start === '2026-12-24' && r.end === '2026-12-30' && CURRENT_RATE.test(q.toLowerCase()), `5a "${q}" → last 7 complete days`, JSON.stringify(r));
  }
  ok(resolveDateRange('drr today', now)?.kind === 'today' && resolveDateRange('current month sales', now)?.kind === 'mtd' && resolveDateRange('nasal strip stock right now', now)?.kind === 'today', '5b "today", "current month", "stock right now" unchanged');
  const { r } = await lane('abhi ka drr cozy pillow d2c');
  ok(/current rate = last 7 complete days \(24–30 Dec 2026\)/.test(r?.text || ''), '5c Hinglish "abhi ka drr" answered with the 7-day statement', r?.text?.split('\n')[0]);
}

// ── 6. server wiring (static) ───────────────────────────────────────────────────────────────────────────────────────
{
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/pinIntent\(parseIntent\(lastUserMsg/.test(src), '6a the intent is pinned');
  ok(/const loadCat = \(\) => loadCatalog\(\)\.then\(c => withPin\(c, clarifyPin\)\)/.test(src) && !/loadCatalog\(\)\.catch\(\(\) => null\)/.test(src.slice(src.indexOf('const loadCat = '))), '6b every catalog read after the pick is pinned');
  ok(/productMatchBlock\(messages, user, clarifyPin\)/.test(src), '6c the agent\'s product block is pinned');
  ok(/out\.send = \(st, b\) => send0\(st, clarifyFinish\(b, prevAssistantText, picked, clarifyExtra\)\)/.test(src), '6d every answer passes the clarify finish (dashboard and WhatsApp share /chat)');
  ok(/sameClarify\(u\.reply\.text, prevAssistantText\)/.test(src), '6e the understanding layer cannot ask the same question twice');
  ok(clarifyOptions(ASKED)?.text === 'cozy pillow', '6f the question\'s own words are read');
}

// ── 7. canary 00200-cab (31 Dec 2026): "both" after a normal answer; the P&L lane and small families ────────────────────
{
  // the exact WhatsApp chat: "cozy pillow cm2 last month in d2c" answered ONE product (no question, no Covers), then "both" came back
  // as 'I couldn't find "both". Did you mean: 1. function sub() { [native code] } …'
  const CM2Q = 'cozy pillow cm2 last month in d2c';
  const ONE = '**CM2 % -1.3%** · Ultimate Cozy Pillow · D2C · Nov 2026 — CM2 -₹28.65 K.';
  for (const w of ['both', 'Both', 'dono', 'all', 'sab', 'both.', 'all of them']) {
    const f = resolveAllFollowUp([{ role: 'user', content: CM2Q }, { role: 'assistant', content: ONE }, { role: 'user', content: w }]);
    ok(f?.question === CM2Q && f.covers === null, `7a lone "${w}" after a normal answer → the previous question re-run (products from its words)`, JSON.stringify(f));
  }
  const cov = resolveAllFollowUp([{ role: 'user', content: Q1 }, { role: 'assistant', content: `**DRR 409 units / day**\nCovers: ${COZY.join(', ')}\n\n| … |` }, { role: 'user', content: 'dono' }]);
  ok(cov?.question === Q1 && cov.covers?.join('|') === COZY.join('|'), '7b the last answer\'s "Covers:" names are used as they are', JSON.stringify(cov));
  ok(resolveAllFollowUp([{ role: 'user', content: Q1 }, { role: 'assistant', content: ASKED }, { role: 'user', content: 'both' }]) === null, '7c after a "which one" question it is a clarify reply, not this');
  ok(resolveAllFollowUp([{ role: 'user', content: CM2Q }, { role: 'assistant', content: ONE }, { role: 'user', content: 'both products sales yesterday' }]) === null, '7d a longer message is a new question');
  ok(resolveAllFollowUp([{ role: 'user', content: 'both' }]) === null, '7e no earlier question → nothing to re-run');
  // the whole-family pin the server builds from the previous question's words
  const m = matchProducts(catalog, CM2Q).mentions.find(x => x.kind !== 'sku');
  ok(m?.matches.map(x => x.sub).sort().join('|') === [...COZY].sort().join('|'), '7f the re-run question\'s words match both cozy pillows (the pin)', JSON.stringify(m?.matches?.map(x => x.sub)));
  // "both" / "dono" are never product words, so never 'I couldn't find "both"'
  for (const w of ['both', 'dono', 'sab', 'saare']) { const r = matchProducts(catalog, w); ok(!r.mentions.length && !r.none.length, `7g "${w}" is not a product word`, JSON.stringify(r)); }
  // "did you mean" options are names, never a function's source (String.prototype.sub)
  for (const q of ['cozi pilo units', 'cozi pilo cm2 last month']) {
    ok(matchProducts(catalog, q).none.some(n => n.closest.length && n.closest.every(c => typeof c === 'string')), `7h the matcher's closest names are plain strings (the path that broke): "${q}"`);
    const r = understand(q, { now, names, catalog });
    const opts = (r.didYouMean || []).flatMap(d => d.closest);
    ok(opts.length >= 2 && opts.every(o => typeof o === 'string' && o.length && !/function|native code/.test(o)) && opts.includes('Ultimate Cozy Pillow'), `7h "did you mean" names are plain names: "${q}"`, JSON.stringify(r.didYouMean));
    ok(!/function|native code/.test(clarifyText(r.clarify || { question: '', options: [] }) || ''), `7h no function text in the question: "${q}"`);
  }
  // the intent: words in order, gaps allowed → both cozy pillows; "posture corrector pro" still excludes Ultimate Pro Posture Corrector
  const ie = parseIntent(CM2Q, { now, names }).entity;
  ok(ie?.several && ie.names.slice().sort().join('|') === [...COZY].sort().join('|'), '7i intent: "cozy pillow" = both cozy pillows', JSON.stringify(ie));
  const pcNames = { products: [...names.products, { sub: 'Orthotics Posture Corrector Pro', category: 'Orthotics' }, { sub: 'Ultimate Pro Posture Corrector', category: 'Orthotics' }], categories: [...names.categories, 'Orthotics'] };
  const pe = parseIntent('posture corrector pro cm2 last month', { now, names: pcNames }).entity;
  ok(pe?.names?.join('|') === 'Orthotics Posture Corrector Pro', '7j "posture corrector pro" ≠ Ultimate Pro Posture Corrector (order still matters)', JSON.stringify(pe));
  // the P&L lane: a small family of one type is answered (each + combined, Covers); mixed types / > 4 products → the question
  const lane = (q, ent) => wantsLane({ ...parseIntent(q, { now, names }), ...(ent ? { entity: ent } : {}) }, q);
  ok(lane(CM2Q)?.kind === 'family', '7k P&L lane: cozy pillow CM2 → the family table (no question)', JSON.stringify(lane(CM2Q)));
  for (const q of ['cozy pillow cm1 last month in d2c', 'cozy pillow s&d last month in d2c', 'cozy pillow asp last month in d2c', 'cozy pillow roas last month in d2c']) ok(lane(q)?.kind === 'family', `7k P&L lane family: "${q}"`, JSON.stringify(lane(q)));
  ok(lane('comfort cm2 last month in d2c', { level: 'product', several: true, names: ['Cloud Comfort Slippers', 'Comfort Seat Cushion'], text: 'comfort' }) === null, '7l different product types → not the lane (the question is asked)');
  ok(lane('pillow cm2 last month in d2c', { level: 'product', several: true, names: ['Ultimate Cozy Pillow', 'Ultimate Cozy Classic Pillow', 'Lapdesk Pillow', 'Cervical Pillow', 'Knee Pillow'], text: 'pillow' }) === null, '7m 5 products → not the lane (the question is asked)');
  ok(lane('pillow cm2 last month in d2c', { level: 'product', several: true, pinned: true, names: ['Ultimate Cozy Pillow', 'Lapdesk Pillow', 'Cervical Pillow', 'Knee Pillow', 'Wedge Pillow'], text: 'pillow' })?.kind === 'family', '7n picked by the person (clarify reply / "both") → answered whatever the size');
  ok(pinIntent(parseIntent(CM2Q, { now, names }), { subs: COZY, text: 'cozy pillow' }).entity.pinned === true, '7o a pinned intent is marked pinned');
  // server wiring
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/resolveAllFollowUp\(messages\)/.test(src) && /T\.set\('all_followup'/.test(src) && /content: allFollow\.question/.test(src), '7p server: a lone "both" after an answer re-runs the previous question with every matching product pinned');
}

console.log(bad ? `\ntest-clarify-loop: ${bad} of ${n} FAILED` : `\ntest-clarify-loop: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
