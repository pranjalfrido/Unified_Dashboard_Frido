// Hotfix 2 Jan 2027, item 4 (NAVAI_HOTFIX_LISTS=1; off = the loss list exactly as before): loss-list polish.
//  - an Action line per top loss category (up to 3, each ≥ 10% of the loss) naming its biggest cost lever from its own rows
//    (COGS = net − GM, S&D = GM − CM1, ads = CM1 − CM2, % of net revenue) and the product type from its loss rows;
//  - a second insight when a category loses a little on a lot of revenue ("a ~5% price/cost fix recovers ~₹X L");
//  - a data check for near-zero net revenue with a material loss / cost;
//  - ends with "Reply excel for all N" (N = every negative row) and the Excel holds all N.
// Golden: "Last months top 20 loss making products in d2c" on scripts/fixtures/loss-d2c-dec-2026.json, dashboard + WhatsApp.
// Offline: fixture rows, fake Meta, no BigQuery.
import fs from 'node:fs';
import { wantsLossList, lossListText, lossListAnswer } from '../lib/lossList.js';
import { parseIntent } from '../lib/intent.js';
import { valuesOf } from '../lib/pnlProduct.js';
import { createWhatsApp } from '../lib/whatsapp.js';
import { createLinkStore } from '../lib/excelLink.js';
import { personFrom } from '../lib/waAccess.js';
import { bigSummary } from '../lib/waFormat.js';

let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 700)}` : ''}`); } };
process.env.NAVAI_LISTS = '1';
const withHf = async (v, f) => { const was = process.env.NAVAI_HOTFIX_LISTS; if (v) process.env.NAVAI_HOTFIX_LISTS = '1'; else delete process.env.NAVAI_HOTFIX_LISTS; try { return await f(); } finally { if (was === undefined) delete process.env.NAVAI_HOTFIX_LISTS; else process.env.NAVAI_HOTFIX_LISTS = was; } };
const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/loss-d2c-dec-2026.json', import.meta.url), 'utf8'));
const now = new Date('2027-01-02T12:00:00+05:30');
const Q = 'Last months top 20 loss making products in d2c';
const intent = { ...parseIntent(Q, { now, history: [] }), period: { start: fx.start, end: fx.end } };
const deps = { access: () => ({ ok: true }), getSummary: async () => ({ summary: fx.summary, asOf: '2027-01-02T06:00:00Z', source: 'fixture' }) };
const want = wantsLossList(intent, Q);
const W = { start: fx.start, end: fx.end, asOf: '2027-01-02T06:00:00Z' };
const neg = fx.summary.fvRows.filter(r => r.cm2 < 0);
const catRows = c => neg.filter(r => r.cat === c);
const pctOf = (rows, k) => { const v = valuesOf(rows); return Math.round({ COGS: v.net - v.gm, 'S&D': v.gm - v.cm1, ads: v.cm1 - v.cm2 }[k] / v.net * 100); };
const tableRows = t => t.split('\n').filter(l => /^\| \d+ \|/.test(l));

const offT = await withHf(false, () => lossListText({ summary: fx.summary, want, ...W }));
const onT = await withHf(true, () => lossListText({ summary: fx.summary, want, ...W }));
const offA = await withHf(false, () => lossListAnswer(intent, Q, deps));
const onA = await withHf(true, () => lossListAnswer(intent, Q, deps));
const L = t => t.split('\n');

// 1. dashboard, golden
ok(want.n === 20 && want.metric === 'cm2' && want.channel === 'd2c', '1a the question = D2C CM2 loss list, 20 rows', JSON.stringify(want));
ok(L(onT.text)[0] === L(offT.text)[0] && /^\*\*70 D2C products with negative CM2 in Dec 2026\*\*/.test(L(onT.text)[0]), '1b headline unchanged (facts kept)', L(onT.text)[0]);
ok(tableRows(onT.text).join('\n') === tableRows(offT.text).join('\n') && tableRows(onT.text).length === 20, '1c same 20 rows, same columns');
ok(JSON.stringify(onT.facts) === JSON.stringify(offT.facts), '1d same facts');
ok(/^Why: in Mobility, COGS 82% \+ ad spend 51% \+ S&D 11% of net revenue/m.test(onT.text), '1e the Why line stays');
const acts = L(onT.text).filter(l => /^Action — /.test(l));
ok(acts.length === 3 && ['Mobility', 'Footwear', 'Orthotics'].every((c, i) => acts[i].startsWith(`Action — ${c} (`)), '1f one Action line per top loss category (Mobility, Footwear, Orthotics: each ≥ 10% of the loss)', acts.join(' / '));
const mob = catRows('Mobility');
ok(new RegExp(`^Action — Mobility \\(−₹39\\.72 L, 20 products\\): ad spend ${pctOf(mob, 'ads')}% of net revenue → cut/pause ads on loss-making wheelchairs; COGS ${pctOf(mob, 'COGS')}% is also high → check price vs COGS\\.$`).test(acts[0]), '1g Mobility: ads ~50% → cut/pause ads on loss-making wheelchairs + check price vs COGS (from its rows)', acts[0]);
ok(pctOf(mob, 'ads') === 51 && pctOf(mob, 'COGS') === 82, '1h the Mobility shares are the rows\' own (ads 51%, COGS 82%)');
ok(new RegExp(`ad spend ${pctOf(catRows('Footwear'), 'ads')}% of net revenue → cut/pause ads on loss-making socks\\.$`).test(acts[1]), '1i Footwear: the product type comes from its loss rows (socks), not hard-coded', acts[1]);
ok(/cut\/pause ads on Orthotics Compression Gloves and Lumbo Sacral Belt\.$/.test(acts[2]), '1j no shared product type → the two biggest loss products by name', acts[2]);
ok(!/^Action: check price vs purchase cost/m.test(onT.text) && /^Action: check price vs purchase cost/m.test(offT.text), '1k the single old Action line is replaced (off keeps it)');
const cush = catRows('Cushions').filter(r => r.net > 0 && r.cm2 / r.net >= -0.1);
const cNet = cush.reduce((s, r) => s + r.net, 0), cLoss = cush.reduce((s, r) => s + r.cm2, 0);
const also = L(onT.text).find(l => /^Also: /.test(l)) || '';
ok(cush.length === 5 && Math.abs(cLoss + 632000) < 1000 && /^Also: in Cushions, 5 products lose a little on a lot — −3\.2% CM2 on ₹2\.00 Cr net revenue; a ~5% price\/cost fix recovers ~₹6\.32 L \(their whole loss\)\.$/.test(also), '1l second insight: Cushions, small % loss on large revenue → ~5% fix recovers ~₹6.32 L (capped at their loss)', `${also} :: ${cNet} ${cLoss}`);
const chk = L(onT.text).find(l => /^Check: /.test(l)) || '';
ok(/^Check: Cloud Seating Combo \(net revenue ₹1\.19, −₹1\.57 L\); Heavy Duty Foldable Wheelchair - Wide \(net revenue ₹0, −₹17\.65 K\) — near-zero revenue with a real loss; check data\/mapping/.test(chk), '1m implausible revenue flagged: Cloud Seating Combo ₹1.19 with −₹1.57 L (general rule: net < ₹1,000, loss ≥ ₹10 K)', chk);
ok(!/Ergoluxe Monitor Arm|Joystick Converter|Ortho Memory Foam/.test(chk), '1n near-zero rows with an immaterial loss (< ₹10 K) are not flagged');
ok(/\nReply excel for all 70 \(50 not shown here\)\.$/.test(onT.text) && !/ask for the full list/.test(onT.text), '1o ends with "Reply excel for all 70"', L(onT.text).slice(-3).join(' / '));
ok(onT.xlsx?.items.length === 70, '1p the Excel behind it has all 70 negative rows');
ok(/\nExcel attached with all 70 \(50 not shown here\), every column\.$/.test(onA.text) && onA.files?.[0]?.rows === 70 && /\nReply excel for all 70 \(50 not shown here\)\.$/.test(onA.waText), '1q dashboard: "Excel attached with all 70", WhatsApp text keeps "Reply excel"', L(onA.text).slice(-2).join(' / '));
{ const nums = t => new Set((String(t || '').match(/\d[\d,.]*/g) || []).map(x => x.replace(/,/g, '').replace(/\.$/, '')));
  const dash = nums(onA.text), extra = [...nums(onA.waText)].filter(x => !dash.has(x));
  ok(extra.length === 0, '1r WhatsApp text has no number the dashboard text lacks (canary WA-preview parity: "61 not shown")', extra.join(', ')); }
ok(!offA.files && !offA.waText && offA.text === offT.text, '1r off: no file, the text exactly as lossListText before');

// 2. switch off = unchanged; permissions unchanged
ok(!/^Action — |^Also: |^Check: |Reply excel for all/m.test(offT.text) && /50 more with negative CM2 — ask for the full list\./.test(offT.text), '2a off: none of the new lines');
const denied = await withHf(true, () => lossListAnswer(intent, Q, { ...deps, access: () => ({ ok: false, text: 'No access to P&L.' }) }));
ok(denied?.denied && denied.text === 'No access to P&L.', '2b on: no P&L access → refused exactly as before');

// 3. general rules on synthetic rows (not per example)
// the P&L page's row shape (as in test-top20-chat.mjs)
const row = (sc, cat, net, gmPct, sndPct, adPct, units = 100) => {
  const gm = net * gmPct / 100, cm1 = gm - net * sndPct / 100, cm2 = cm1 - net * adPct / 100, gross = net * 1.35;
  return { sc, cat, net, gross, excRev: gross / 1.18, units, asp: gross / units, gm, gmPct, cm1, cm1Pct: cm1 / net * 100, cm2, cm2Pct: cm2 / net * 100, totalReturnRev: gross - net * 1.18, anyCosted: true, netUnits: units, cogs: net - gm, netCovered: net, cm1Covered: true, anySnd: true, snd: net * sndPct / 100, sndPct, spend: net * adPct / 100, spendPct: adPct, roas: (gross / 1.18) / Math.max(1, net * adPct / 100) };
};
const syn = { fvRows: [row('Alpha Lamp', 'Home', 900000, 20, 15, 20), row('Beta Lamp', 'Home', 800000, 25, 20, 20), row('Gamma Desk', 'Home', 300000, 25, 30, 10), row('Sock Classic', 'Wear', 400000, 60, 30, 45), row('Shoe Formal', 'Wear', 300000, 60, 30, 45)] };
const sT = await withHf(true, () => lossListText({ summary: syn, want: { ...want, n: 10, explicit: 0 }, ...W }));
const sActs = L(sT.text).filter(l => /^Action — /.test(l));
ok(/^Action — Home \(.*\): COGS 7\d% of net revenue → check price vs COGS on loss-making lamps/.test(sActs[0] || ''), '3a ads under 25% → the biggest cost is the lever (COGS → check price vs COGS); type = shared head noun (lamps)', sActs.join(' / '));
ok(/^Action — Wear .*: ad spend 45% of net revenue → cut\/pause ads on Sock Classic and Shoe Formal; S&D 30% is also high → check shipping cost\.$/.test(sActs[1] || ''), '3b ads ≥ 25% → cut/pause ads; no shared noun → two names', sActs[1]);
ok(!/^Also: |^Check: /m.test(sT.text), '3c no small-loss-on-large-revenue group, no near-zero revenue → no second insight, no data check', sT.text);
ok(/\nReply excel for all 5\.$/.test(sT.text), '3d all shown → "Reply excel for all 5" (no "not shown")');
const gmT = await withHf(true, () => lossListText({ summary: { fvRows: [row('A Chair', 'Ergo', 500000, -20, 0, 90), row('B Chair', 'Ergo', 500000, -10, 0, 90)] }, want: { ...want, metric: 'gm', n: 10, explicit: 0 }, ...W }));
ok(/^Action — Ergo .*: COGS 11\d% of net revenue → check price vs COGS on loss-making chairs\.$/m.test(gmT.text) && !/ad spend/.test(gmT.text.split('\n').filter(l => /^Action/.test(l)).join('')), '3e a GM loss list names only COGS (ads are outside the asked margin)', gmT.text.split('\n').filter(l => /^Action/.test(l)).join(' / '));
const catT = await withHf(true, () => lossListText({ summary: fx.summary, want: { ...want, level: 'category' }, ...W }));
const catOff = await withHf(false, () => lossListText({ summary: fx.summary, want: { ...want, level: 'category' }, ...W }));
ok(catT.text === catOff.text, '3f category-level lists are unchanged');

// 4. WhatsApp, golden: the answer with every line, then "excel" → all 70 rows
const ROW = { email: 'a.user@myfrido.com', full_name: 'A User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'pnl:shopify'] };
const env = { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 't', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '3600000', NAVIGATOR_URL: 'https://nav.example', NAVAI_EXCEL: '1', NAVAI_PUBLIC_URL: 'https://navai.example', NAVAI_HOTFIX_LISTS: '1' };
const msg = (body, k) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from: '919800000001', id: `wamid.${k}.${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
const links = createLinkStore({ secret: 'z'.repeat(40) });
const sent = [];
const wa = createWhatsApp({ env, links, log: () => {}, meta: { text: async (to, b) => { sent.push(b); return { ok: true, status: 200 }; }, interactive: async () => ({ ok: true }) }, lookup: async () => ROW, answer: async () => onA });
await wa.processPayload(msg(Q, 1));
const t1 = sent.join('\n');
ok(sent.length >= 2 && sent.length <= 3 && sent.every(m => m.length <= 1500), '4a WhatsApp: the 20-row list in 2–3 messages', `${sent.length} msgs`);
ok(['Mobility', 'Footwear', 'Orthotics'].every(c => t1.includes(`Action — ${c} (`)) && /cut\/pause ads on loss-making wheelchairs; COGS 82% is also high → check price vs COGS/.test(t1), '4b WhatsApp: every Action line', t1);
ok(/Also: in Cushions, .* recovers ~₹6\.32 L/.test(t1) && /Check: Cloud Seating Combo \(net revenue ₹1\.19/.test(t1), '4c WhatsApp: the second insight and the data check');
ok(/Reply excel for all 70 \(50 not shown here\)\./.test(t1) && !/Excel attached/.test(t1), '4d WhatsApp: "Reply excel for all 70"');
ok(t1.split('\n').filter(l => /^\d+\. /.test(l)).length === 20, '4e WhatsApp: all 20 rows');
const b = sent.length;
await wa.processPayload(msg('excel', 2));
const tok = sent.slice(b).join('\n').match(/https:\/\/navai\.example\/x\/([\w.-]+)/)?.[1];
ok(!!tok && /\(70 rows\)/.test(sent.slice(b).join('\n')), '4f "excel" → a link to all 70 rows', sent.slice(b).join('\n'));
const dl = tok && await links.get(tok, async () => personFrom(ROW));
const X = (await import('xlsx')).default;
const wb = dl?.ok && X.read(Buffer.from(dl.file.data, 'base64'), { type: 'buffer' });
ok(wb && X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]).length === 70, '4g the Excel has 70 rows');

// 5. with item 3: "gve me full list" (70 rows, detail columns) → one summary keeping every polish line, the link instead of "reply excel"
const full = await withHf(true, () => lossListAnswer(intent, Q, deps, { n: 100, detail: true, explicit: true }));
const sum = bigSummary(full.waText, { question: 'gve me full list', fileLine: 'Excel with all 70 rows — valid 24 hours, only for you:\nhttps://navai.example/x/T' }).text;
ok(full.files?.[0]?.rows === 70 && (sum.match(/^Action — /gm) || []).length === 3 && /^Also: /m.test(sum) && /^Check: /m.test(sum) && !/Reply excel/i.test(sum) && /navai\.example\/x\/T/.test(sum) && sum.length < 2000, '5a full list on WhatsApp: summary keeps Actions / Also / Check, link replaces "Reply excel", one message', `${sum.length} :: ${sum}`);

if (process.env.HB_SHOW) { console.log(onA.text); console.log('==== WA'); console.log(sent.slice(0, b).join('\n-----\n')); }
console.log(`${bad ? 'FAILED' : 'OK'} — ${n - bad}/${n} hotfix item 4 (loss-list polish) checks`);
process.exit(bad ? 1 : 0);
