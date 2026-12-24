// Suggested next steps (24 Dec 2026 batch, items A1–A5): only clearly useful, non-obvious next steps; never what the answer
// already shows, never a date hop, never the previous turn's suggestion; WhatsApp: plain text, NAVAI_WA_NEXT=1 → one italic
// "_Next: …_" line (max 2), off by default. Offline: no model, no BigQuery, fake Meta client.
//   node scripts/test-followups.mjs
import { createHmac } from 'crypto';
process.env.PULSE_NOW = '2026-12-24T06:00:00Z';
const { suggestFollowUps, changesIn, nextLine, pickFollowUp, CLARIFY_HEAD } = await import('../lib/conversation.js');
const { createWhatsApp } = await import('../lib/whatsapp.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const S = (o) => suggestFollowUps(o);
const labels = a => a.map(f => f.label);
const NOV = { start: '2026-11-01', end: '2026-11-30', label: 'Nov 2026 (1–30)', kind: 'last_month' };
const DAY = { start: '2026-12-15', end: '2026-12-15', label: '15 Dec 2026', kind: 'day' };

// the exact phone answers (shape as the lanes write them)
const SALES_15 = ['**₹1.86 Cr** · Gross revenue (incl. GST) · all channels · 15 Dec 2026', '', '| Channel | Gross revenue |', '| --- | --- |', '| D2C | ₹1.12 Cr |', '| Amazon | ₹28.4 L |', '| Nykaa | ₹1.1 L |', '', 'Source: Overview / Sales · data as of 16 Dec 09:56 IST.'].join('\n');
const KAL = SALES_15.replace('15 Dec 2026', '23 Dec 2026');
const AMZ_PNL = ['**Amazon P&L · 1–23 Dec 2026: net revenue ₹9.10 Cr · CM2 ₹2.97 Cr (32.6%)**', 'vs 1–23 Nov: CM2 33.0% → 32.6% (▼0.4 pp) · net revenue ▲4.1%', '', '| Line | ₹ | % |', '| --- | ---: | ---: |', '| Net revenue | ₹9.10 Cr | 100% |', '| CM2 | ₹2.97 Cr | 32.6% |'].join('\n');
const AMZ_PNL_BIG = AMZ_PNL.replace('CM2 33.0% → 32.6% (▼0.4 pp)', 'CM2 36.1% → 32.6% (▼3.5 pp)');
const PCP_STOCK = ['**Orthotics Posture Corrector Pro: 4,210 units · DOI 41 days · Excess** · stock as of 24 Dec 05:14 IST', 'KOL and GGN are low (12 and 15 days); PNQ has 139 days — consider a transfer.', '', '| Warehouse | Units | DOI |', '| --- | ---: | ---: |', '| PNQ | 3,100 | 139 |', '| KOL | 210 | 12 |'].join('\n');
const CRIT = ['**76 SKUs are Critical** · company-wide', '', '| # | SKU | Product | DOI |', '| --- | --- | --- | ---: |', '| 1 | FR-OHP-BK-L1 | Orthotics Heel Protector | 0 |', '', '66 more — ask for the full list.'].join('\n');

// A3: never what the answer shows, never a date hop
{
  const a = S({ question: '15th dec sales', text: SALES_15, meta: { path: 'fast_lane', metric: 'gross_revenue', scope: 'all', range: DAY } });
  ok(!a.some(f => /channel/i.test(f.label + f.q)), `channel table shown → no "by channel" (${JSON.stringify(labels(a))})`);
  ok(!a.some(f => /\b1[45] dec\b|same for \d/i.test(f.q)), 'never a date hop ("Same for 14 Dec")');
  ok(a.length === 0, `a plain day total with no big change → no suggestion (${JSON.stringify(labels(a))})`);
  const k = S({ question: 'kal ki sales', text: KAL, meta: { path: 'fast_lane', metric: 'gross_revenue', scope: 'all', range: { ...DAY, label: '23 Dec 2026' } } });
  ok(k.length === 0, 'kal ki sales → nothing obvious suggested');
  const c = S({ question: 'critical skus', text: CRIT, meta: { path: 'fast_lane', metric: 'critical_low_skus' } });
  ok(!c.some(f => /sku wise|full list/i.test(f.label + f.q)), `SKU list shown + "ask for the full list" already said → no "SKU wise" / "full list" (${JSON.stringify(labels(c))})`);
}
// A2: clearly useful only
{
  const small = S({ question: 'This month pnl of amazon', text: AMZ_PNL, intent: { channel: 'amazon', metrics: ['pnl'] }, meta: { path: 'pnl_lane' } });
  ok(!small.some(f => /^why/.test(f.label)), `0.4 pp move is not "big" → no why (${JSON.stringify(labels(small))})`);
  const big = S({ question: 'This month pnl of amazon', text: AMZ_PNL_BIG, intent: { channel: 'amazon', metrics: ['pnl'] }, meta: { path: 'pnl_lane' } });
  ok(big[0]?.label === 'why CM2 fell' && big[0].q === 'Why did CM2 fall on Amazon?', `big CM2 drop → "why CM2 fell" first (${JSON.stringify(big)})`);
  ok(!big.some(f => f.label === 'vs last month'), 'a card that already compares gets no "vs last month"');
  const reason = S({ question: 'pnl', text: AMZ_PNL_BIG + '\nMainly from higher ad spend (driven by Prime Day).', meta: { path: 'pnl_lane' } });
  ok(!reason.some(f => /^why/.test(f.label)), 'the answer already gives the reason → no why');
  const asked = S({ question: 'why did cm2 fall', text: AMZ_PNL_BIG, meta: { path: 'pnl_lane' } });
  ok(!asked.some(f => /^why/.test(f.label)), 'a why question gets no "why" suggestion');
  const noCmp = S({ question: 'd2c cm2 last month', text: '**D2C CM2 ₹1.73 Cr (7.7%) · Nov 2026**', intent: { channel: 'd2c', metrics: ['cm2'] }, meta: { path: 'pnl_lane' } });
  ok(noCmp.some(f => f.label === 'vs last month' && f.q === 'Compare with last month'), 'P&L card with no comparison → "vs last month"');
  const st = S({ question: 'Posture corrector pro inventory', text: PCP_STOCK, intent: { entity: { name: 'Orthotics Posture Corrector Pro' }, metrics: ['stock'] }, meta: { path: 'fast_lane', metric: 'inventory_product' } });
  ok(st[0]?.label === 'transfer plan' && /Transfer plan for Orthotics Posture Corrector Pro/.test(st[0].q), `uneven warehouses → "transfer plan" (${JSON.stringify(st)})`);
  const rto = S({ question: 'bluedart rto', text: '**Bluedart RTO % 8.2% → 6.1% (▼2.1 pp)** · Nov vs Oct 2026', meta: { metric: 'rto_pct' } });
  ok(rto[0]?.label === 'why Bluedart RTO % fell', `logistics big change → why (${JSON.stringify(labels(rto))})`);
  const empty = S({ question: 'zepto revenue in 2019', text: '**No sales recorded** on Zepto in 2019.', meta: { metric: 'gross_revenue', scope: 'zepto', range: { label: '2019', kind: 'year' } } });
  ok(JSON.stringify(labels(empty)) === '["D2C instead","this month"]', `honesty: empty → closest valid questions (${JSON.stringify(labels(empty))})`);
  ok(S({ question: 'awb 1', text: 'x', meta: { path: 'lookup' } }).length === 0 && S({ question: 'x', text: 'denied', meta: { denied: true, metric: 'cm2' } }).length === 0, 'lookups / refusals: none');
  ok(S({ question: 'pc revenue', text: `${CLARIFY_HEAD}\n1. A\n2. B\n3. Both`, meta: { metric: 'gross_revenue' } }).length === 0, 'clarify questions: none');
}
// A3: never twice in a row, never a question already asked
{
  const o = { question: 'This month pnl of amazon', text: AMZ_PNL_BIG, intent: { channel: 'amazon', metrics: ['pnl'] }, meta: { path: 'pnl_lane' } };
  const first = S(o);
  const again = S({ ...o, recent: first.map(f => f.q) });
  ok(first.length && !again.some(f => first.some(g => g.q === f.q)), 'the previous turn\'s suggestions are not repeated');
  ok(!S({ ...o, history: ['Why did CM2 fall on Amazon?'] }).some(f => /^why/.test(f.label)), 'a question already asked in the chat is not suggested');
}
// limits + format
{
  const many = S({ question: 'd2c cm2', text: '**D2C CM2 ₹1.73 Cr**\nnet revenue ▲25.0% · CM2 ▼3.0 pp', intent: { channel: 'd2c', metrics: ['cm2'], entity: { name: 'X' } }, meta: { path: 'pnl_lane' } });
  ok(many.length <= 3 && S({ question: 'd2c cm2', text: '**D2C CM2 ₹1.73 Cr**\nnet revenue ▲25.0% · CM2 ▼3.0 pp', meta: { path: 'pnl_lane' }, channel: 'whatsapp' }).length <= 2, 'dashboard ≤ 3, WhatsApp ≤ 2');
  ok([...many].every(f => f.label.length <= 28), 'short labels');
  ok(nextLine([{ label: 'why CM2 fell', q: 'a' }, { label: 'vs last month', q: 'b' }]) === '_Next: why CM2 fell · vs last month_', 'Next line format');
  const fus = [{ label: 'why CM2 fell', q: 'Why did CM2 fall on Amazon?' }, { label: 'vs last month', q: 'Compare with last month' }];
  ok(pickFollowUp('1', fus) === fus[0].q && pickFollowUp('2', fus) === fus[1].q && pickFollowUp('Why CM2 fell', fus) === fus[0].q && pickFollowUp('vs last month!', fus) === fus[1].q, '"1" / "2" / the words pick');
  ok(pickFollowUp('3', fus) === null && pickFollowUp('revenue yesterday', fus) === null, 'anything else is a new question');
  ok(changesIn('Bluedart RTO % 8.2% → 6.1% (▼2.1 pp)')[0]?.size === 2.1, 'changes parsed');
}

// WhatsApp end to end (fake Meta): default off; NAVAI_WA_NEXT=1 → one text message ending with the Next line
const SECRET = 's';
const ROWS = { '+919800000001': { email: 'a.user@myfrido.com', full_name: 'A', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'sales:shopify', 'pnl:shopify', 'pnl:amazon', 'inventory', 'logistics'] } };
let seq = 0;
const msg = body => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from: '919800000001', id: `w${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
async function post(wa, payload) {
  const raw = JSON.stringify(payload); const L = {};
  const req = { method: 'POST', url: '/whatsapp/webhook', headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}` }, on(ev, f) { (L[ev] ||= []).push(f); return req; } };
  setImmediate(() => { L.data?.forEach(f => f(Buffer.from(raw))); L.end?.forEach(f => f()); });
  const out = await wa.handle(req, { writeHead() {}, end() {}, setHeader() {} }); if (out.work) await out.work;
}
function harness(extraEnv = {}) {
  const sent = [], calls = [];
  const wa = createWhatsApp({ env: { WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 't', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '5000', ...extraEnv }, log: () => {},
    meta: { text: async (to, b) => { sent.push({ type: 'text', b }); return { ok: true }; }, interactive: async (to, i) => { sent.push({ type: 'interactive', i }); return { ok: true }; } },
    lookup: async e => ROWS[e] || null,
    answer: async a => { calls.push(a); return { text: AMZ_PNL_BIG, fast: true, followUps: suggestFollowUps({ question: a.messages.at(-1).content, text: AMZ_PNL_BIG, intent: { channel: 'amazon', metrics: ['pnl'] }, meta: { path: 'pnl_lane' }, recent: a.recentFollowUps, channel: 'whatsapp' }) }; } });
  return { wa, sent, calls };
}
{
  const h = harness();
  await post(h.wa, msg('This month pnl of amazon'));
  ok(h.sent.length === 1 && h.sent[0].type === 'text' && !/_Next:/.test(h.sent[0].b), 'default: plain text, no Next line');
}
{
  const h = harness({ NAVAI_WA_NEXT: '1' });
  await post(h.wa, msg('This month pnl of amazon'));
  ok(h.sent.length === 1 && h.sent[0].type === 'text' && /\n\n_Next: why CM2 fell_$/.test(h.sent[0].b), `NAVAI_WA_NEXT=1: one message, Next line at the end (${h.sent[0]?.b.split('\n').at(-1)})`);
  await post(h.wa, msg('1'));
  ok(h.calls.at(-1).messages.at(-1).content === 'Why did CM2 fall on Amazon?', '"1" asks the suggested question');
  ok(h.calls.at(-1).recentFollowUps.includes('Why did CM2 fall on Amazon?'), 'the last suggestions go back to the pipeline (never repeated)');
  ok(!/_Next: why CM2 fell/.test(h.sent.at(-1).b), 'the same suggestion is not shown twice in a row');
  ok(h.sent.every(x => x.type === 'text'), 'never an interactive message');
}

console.log(fails.length ? `test-followups: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-followups: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
