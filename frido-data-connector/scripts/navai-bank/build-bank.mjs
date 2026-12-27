// NavAI question bank (analyst framework D2, 25 Dec 2026) → docs/navai_question_bank.csv.
// ~200 real business questions across sales, marketing, ops, logistics, support, finance and founders, each in 5 phrasings:
// en (plain English), hinglish, short (WhatsApp shorthand), typo (a realistic misspelling), followup (asked after a related
// question: `prior` + `question` together mean the base question). Seeded from docs/pulse_test_set.csv, docs/navai_golden_why.csv
// and the missed-questions log (navai_missed: "Amazon?", "compare with Oct", "Last month amazon pnl", order lookups).
// Every row carries the expected route class, metric, source and answer type; `gap` marks what the data cannot answer today.
//   node scripts/navai-bank/build-bank.mjs            (writes ../docs/navai_question_bank.csv)
//   node scripts/navai-bank/build-bank.mjs --check    (exit 1 if the file on disk is not what this script writes)
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BANK_PATH = path.resolve(HERE, '../../../docs/navai_question_bank.csv');

// ── vocab ──
const CH = { zepto: ['Zepto', 'Zepto'], instamart: ['Instamart', 'Instamart'], myfrido: ['MyFrido', 'MyFrido'], amazon_vc: ['Amazon VC', 'Amazon VC'], ebo: ['EBO', 'EBO'], cred: ['CRED', 'CRED'], firstcry: ['FirstCry', 'FirstCry'], d2c: ['D2C', 'D2C'], amazon: ['Amazon', 'Amazon'], flipkart: ['Flipkart', 'Flipkart'], blinkit: ['Blinkit', 'Blinkit'], myntra: ['Myntra', 'Myntra'], all: ['total', 'total'] };
// en, hinglish, short
const PER = {
  last_month: ['last month', 'pichle mahine', 'last month'],
  this_month: ['this month', 'is mahine', 'mtd'],
  yesterday: ['yesterday', 'kal', 'yday'],
  last_7: ['in the last 7 days', 'pichle 7 din mein', 'last 7 days'],
  nov: ['in November', 'November mein', 'nov'],
  last_week: ['last week', 'pichle hafte', 'last week'],
};
const ALT_PER = { last_month: 'this_month', this_month: 'last_month', yesterday: 'last_7', last_7: 'yesterday', nov: 'this_month', last_week: 'this_month' };
// metric id → [en, short, area, persona, source, route class]
const MET = {
  gross_revenue: ['gross revenue', 'sales', 'sales', 'founder', 'Sales page (fact_all_platform_sales_report)', 'fast'],
  net_revenue: ['net revenue', 'net rev', 'sales', 'finance', 'Sales page net revenue tile', 'fast'],
  orders: ['orders', 'orders', 'sales', 'sales', 'Sales page', 'fast'],
  units: ['units sold', 'units', 'sales', 'sales', 'Sales page', 'fast'],
  aov: ['AOV', 'aov', 'sales', 'sales', 'Sales page', 'fast'],
  asp: ['ASP', 'asp', 'sales', 'sales', 'Sales page', 'fast'],
  pnl: ['P&L', 'pnl', 'finance', 'founder', 'P&L page channel tab', 'pnl_lane'],
  cm1: ['CM1', 'cm1', 'finance', 'finance', 'P&L page channel tab', 'pnl_lane'],
  cm2: ['CM2', 'cm2', 'finance', 'finance', 'P&L page channel tab', 'pnl_lane'],
  cogs: ['COGS', 'cogs', 'finance', 'finance', 'P&L page channel tab', 'pnl_lane'],
  gross_margin: ['gross margin', 'gm', 'finance', 'finance', 'P&L page channel tab', 'pnl_lane'],
  snd: ['S&D cost', 's&d', 'finance', 'ops', 'P&L page channel tab', 'pnl_lane'],
  ad_spend: ['ad spend', 'ad spend', 'marketing', 'marketing', 'P&L page channel tab (ads charged to the channel)', 'pnl_lane'],
  roas: ['ROAS', 'roas', 'marketing', 'marketing', 'P&L page channel tab', 'pnl_lane'],
  breakeven_roas: ['breakeven ROAS', 'be roas', 'marketing', 'marketing', 'P&L page channel tab', 'pnl_lane'],
  returns_pct: ['returns %', 'returns', 'support', 'ops', 'Sales page return analysis', 'fast'],
  cir_pct: ['CIR %', 'cir', 'support', 'ops', 'Returns page', 'fast'],
  rto_pct: ['RTO %', 'rto', 'logistics', 'ops', 'Logistics page (forward, AWB date)', 'fast'],
  delivered_pct: ['delivered %', 'delivered', 'logistics', 'ops', 'Logistics page', 'fast'],
  ndr_pct: ['NDR %', 'ndr', 'logistics', 'ops', 'Logistics page', 'fast'],
  fasr_pct: ['first attempt success rate', 'fasr', 'logistics', 'ops', 'Logistics page', 'fast'],
  s2d_days: ['ship to delivery days', 's2d', 'logistics', 'ops', 'Logistics page', 'fast'],
  shipments: ['shipments', 'shipments', 'logistics', 'ops', 'Logistics page', 'fast'],
  cac: ['CAC', 'cac', 'marketing', 'marketing', 'Customers page (D2C)', 'fast'],
  new_customers: ['new customers', 'new cust', 'marketing', 'marketing', 'Customers page (D2C)', 'fast'],
  repeat_rate: ['repeat rate', 'repeat %', 'marketing', 'founder', 'Customers page (D2C)', 'fast'],
  ltv_cac: ['LTV to CAC', 'ltv cac', 'marketing', 'founder', 'Customers page (D2C)', 'fast'],
  stock: ['stock', 'stock', 'ops', 'ops', 'Inventory Health (inv-data.json)', 'inventory'],
  doi: ['DOI', 'doi', 'ops', 'ops', 'Inventory Health (inv-data.json)', 'inventory'],
  unit_cost: ['unit cost', 'unit cost', 'finance', 'finance', 'Product Cost page', 'unit_cost'],
  purchase_cost: ['purchase cost', 'purchase rate', 'finance', 'finance', 'Product Cost page (Tally purchases)', 'purchase_cost'],
};
const HI_MET = { units: 'units', returns_pct: 'returns %', stock: 'stock', doi: 'DOI' };
const PROD = {
  'Orthotics Posture Corrector Pro': ['posture corrector pro', 'PCP', 'posture corector pro'],
  'Arch Support Insoles': ['arch support insoles', 'insoles', 'arch suport insoles'],
  'Ultimate Car Neck Rest Pillow': ['car neck rest pillow', 'neck pillow car', 'car nek rest pillow'],
  'Knee Cap': ['knee cap', 'knee cap', 'knee cpa'],
  'Adjustable Wedge Max Cushion': ['wedge cushion', 'wedge', 'wedge cushon'],
  // "cloud comfort slippers" is ANOTHER real product (Cloud Comfort Slippers): the long forms name the arch-support pair in full;
  // the short form is the glossary nickname "cloud slippers" (knowledge/glossary.json) — 26 Dec 2026, Q082 9.47x vs 3.03x
  'Cloud Comfort Arch Support Slippers': ['cloud comfort arch support slippers', 'cloud slippers', 'cloud comfort arch suport slippers'],
  'Orthotics Heel Protector': ['heel protector', 'heel protector', 'heel protecter'],
  'Dual Comfort Lumbar Support': ['lumbar support', 'lumbar', 'lumbr support'],
};
const COUR = { Bluedart: ['Bluedart', 'bluedart', 'Bludart'], Delhivery: ['Delhivery', 'delhivery', 'Delhivry'], Xpressbees: ['Xpressbees', 'xpressbees', 'Xpresbees'], Shadowfax: ['Shadowfax', 'shadowfax', 'Shadowfx'] };
const LOC = { BLR: 'BLR', PNQ: 'Pune', GGN: 'GGN' };

// realistic misspellings, first match wins (whole words); else the longest plain word loses a middle letter
const TYPOS = [['revenue', 'revenu'], ['yesterday', 'yesterdy'], ['month', 'mnth'], ['orders', 'oders'], ['amazon', 'amazn'], ['flipkart', 'flipkrat'],
  ['delivered', 'deliverd'], ['inventory', 'inventroy'], ['products', 'prodcuts'], ['customers', 'custmers'], ['shipments', 'shipmnts'], ['margin', 'margn'],
  ['spend', 'spned'], ['november', 'novmber'], ['stock', 'stok'], ['returns', 'retuns'], ['units', 'untis'], ['cost', 'cots'], ['week', 'weeek'], ['which', 'whcih'],
  ['courier', 'courrier'], ['order', 'oder'], ['status', 'staus'], ['where', 'wher'], ['why', 'y'], ['total', 'totl']];
export function typo(s, protect = []) {
  for (const [a, b] of TYPOS) { const re = new RegExp(`\\b${a}\\b`, 'i'); if (re.test(s) && !protect.some(p => p.toLowerCase().includes(a))) return s.replace(re, m => (m[0] === m[0].toUpperCase() ? b[0].toUpperCase() + b.slice(1) : b)); }
  const w = s.split(/\s+/).filter(x => /^[a-z]{6,}$/i.test(x) && !protect.some(p => p.toLowerCase().includes(x.toLowerCase()))).sort((a, b) => b.length - a.length)[0];
  return w ? s.replace(w, w.slice(0, 3) + w.slice(4)) : s;
}

const rows = [];
let qn = 0;
const add = (base, phr) => {
  qn++;
  const qid = `Q${String(qn).padStart(3, '0')}`;
  for (const [type, question, prior = ''] of phr) rows.push({ qid, area: base.area, persona: base.persona, phrasing: type, question, prior, expected_route: base.route, expected_metric: base.metric, expected_source: base.source, answer_type: base.type, seed: base.seed || 'new', gap: base.gap || '' });
};

// ── 1. channel metric questions (fast lane / P&L lane) ──
const chMetric = (m, ch, p, seed) => {
  const [en, sh, area, persona, source, route0] = MET[m];
  // D2C ROAS / returns % by channel are snapshot numbers (Ads page / Sales return analysis); other channels' from their P&L tab
  const sub = ['myfrido', 'amazon_vc'].includes(ch);   // sub-channels: no lane, the agent reads the Sales page
  // 26 Dec (canary scorecard): ASP is in the snapshot for all channels / D2C on MTD, last month and single days only (other
  // channels and other ranges are read live by the agent); Amazon orders need the Sales page (units count as orders there)
  const aspLive = m === 'asp' && (!['d2c', 'all'].includes(ch) || !['this_month', 'last_month', 'yesterday'].includes(p));
  const route = sub || aspLive || (m === 'orders' && ch === 'amazon') ? 'agent' : m === 'roas' && ch === 'd2c' ? 'fast' : route0;   // returns % of any channel: the Sales snapshot (27 Dec 2026; was agent)
  const c = CH[ch], pp = PER[p], alt = PER[ALT_PER[p]];
  const chEn = ch === 'all' ? '' : `${c[0]} `;
  const q = `What was ${chEn}${en} ${pp[0]}?`.replace('What was total', 'What was total');
  const ask = ch === 'all' ? `What was total ${en} ${pp[0]}?` : q;
  const hi = `${ch === 'all' ? 'total' : c[1]} ${HI_MET[m] || en} ${pp[1]} kitna tha?`;
  const short = `${ch === 'all' ? '' : c[0].toLowerCase() + ' '}${sh} ${pp[2]}`.trim();
  const fu = p !== ALT_PER[p] ? [`${ch === 'all' ? 'Total' : c[0]} ${en} ${alt[0]}`, `and ${pp[0]}?`] : null;
  add({ area, persona, route, metric: m, source, type: 'number', seed, gap: sub ? 'sub-channel totals have no code lane (agent reads the Sales page)' : m === 'breakeven_roas' ? 'channel breakeven ROAS has no code lane' : '' }, [['en', ask], ['hinglish', hi], ['short', short], ['typo', typo(ask, [c[0]])], ['followup', fu[1], fu[0]]]);
};
const SALES_GRID = [
  ['gross_revenue', 'd2c', 'last_month', 'test_set#1'], ['gross_revenue', 'amazon', 'this_month'], ['gross_revenue', 'flipkart', 'yesterday'], ['gross_revenue', 'all', 'last_7'], ['gross_revenue', 'blinkit', 'nov'],
  ['gross_revenue', 'myntra', 'last_month'], ['gross_revenue', 'd2c', 'yesterday'], ['gross_revenue', 'all', 'this_month'],
  ['net_revenue', 'd2c', 'last_month', 'test_set#2'], ['net_revenue', 'amazon', 'nov'], ['net_revenue', 'all', 'last_month'], ['net_revenue', 'flipkart', 'this_month'],
  ['orders', 'd2c', 'yesterday'], ['orders', 'amazon', 'last_7'], ['orders', 'all', 'last_month'], ['orders', 'blinkit', 'this_month'], ['orders', 'flipkart', 'nov'],
  ['units', 'd2c', 'last_month'], ['units', 'amazon', 'yesterday'], ['units', 'all', 'last_week'], ['units', 'myntra', 'this_month'],
  ['aov', 'd2c', 'last_month'], ['aov', 'amazon', 'this_month'], ['aov', 'all', 'nov'], ['asp', 'd2c', 'last_7'], ['asp', 'flipkart', 'last_month'], ['asp', 'myntra', 'last_7'],
  ['returns_pct', 'd2c', 'last_month'], ['returns_pct', 'amazon', 'nov'], ['returns_pct', 'flipkart', 'this_month'],
  ['gross_revenue', 'zepto', 'last_month'], ['gross_revenue', 'instamart', 'this_month'], ['gross_revenue', 'myfrido', 'yesterday'], ['gross_revenue', 'amazon_vc', 'nov'],
  ['gross_revenue', 'ebo', 'last_month'], ['gross_revenue', 'cred', 'last_month'], ['gross_revenue', 'firstcry', 'this_month'], ['orders', 'myfrido', 'last_7'],
  ['units', 'zepto', 'yesterday'], ['units', 'instamart', 'last_week'], ['net_revenue', 'myfrido', 'last_month'], ['aov', 'myfrido', 'this_month'],
  ['gross_revenue', 'amazon', 'last_week'], ['orders', 'd2c', 'last_week'], ['net_revenue', 'd2c', 'this_month'], ['gross_revenue', 'flipkart', 'last_month'],
];
const PNL_GRID = [
  ['pnl', 'd2c', 'last_month', 'missed: Last month amazon pnl'], ['pnl', 'amazon', 'last_month', 'missed: Last month amazon pnl'], ['pnl', 'flipkart', 'nov'], ['pnl', 'd2c', 'this_month'],
  ['cm1', 'd2c', 'nov'], ['cm1', 'amazon', 'last_month'], ['cm2', 'd2c', 'last_month'], ['cm2', 'amazon', 'this_month'], ['cm2', 'flipkart', 'last_month'],
  ['cogs', 'd2c', 'last_month'], ['cogs', 'amazon', 'nov'], ['gross_margin', 'd2c', 'this_month'], ['gross_margin', 'flipkart', 'last_month'],
  ['snd', 'd2c', 'nov'], ['snd', 'amazon', 'last_month'], ['ad_spend', 'd2c', 'last_month'], ['ad_spend', 'amazon', 'this_month'], ['ad_spend', 'flipkart', 'nov'],
  ['roas', 'd2c', 'last_month'], ['roas', 'amazon', 'last_month'], ['roas', 'd2c', 'this_month'], ['breakeven_roas', 'd2c', 'last_month'],
  ['pnl', 'blinkit', 'last_month'], ['pnl', 'myntra', 'nov'], ['cm2', 'blinkit', 'this_month'], ['cm1', 'flipkart', 'this_month'], ['ad_spend', 'blinkit', 'last_month'], ['roas', 'flipkart', 'nov'],
];
for (const [m, ch, p, seed] of [...SALES_GRID, ...PNL_GRID]) chMetric(m, ch, p, seed);

// ── 2. product questions (P&L lane / product metrics) ──
const prodQ = (m, prod, ch, p, seed) => {
  const [en, sh, area, persona, source, route] = MET[m];
  const [pe, ps, pt] = PROD[prod], pp = PER[p], c = ch ? CH[ch][0] : '';
  const ask = `What was ${pe} ${c ? c + ' ' : ''}${en} ${pp[0]}?`;
  const hi = `${pe} ka ${c ? c + ' pe ' : ''}${HI_MET[m] || en} ${pp[1]} kya tha?`;
  const fuPrior = `${pe} ${c ? c + ' ' : ''}${MET[m === 'roas' ? 'cm2' : 'roas'][0]} ${pp[0]}`;
  add({ area, persona: m === 'units' ? 'sales' : persona, route: m === 'units' && !ch ? 'agent' : ch === 'amazon' && ['orders', 'units', 'gross_revenue'].includes(m) ? 'agent' : 'pnl_lane', metric: m, source: m === 'units' && !ch ? 'Sales page sub-category table' : source.replace('channel tab', 'product rows'), type: 'number', seed },
    [['en', ask], ['hinglish', hi], ['short', `${ps} ${c ? c.toLowerCase() + ' ' : ''}${sh} ${pp[2]}`], ['typo', ask.replace(pe, pt)], ['followup', `and ${en}?`, fuPrior]]);
};
for (const [m, prod, ch, p, seed] of [
  ['roas', 'Orthotics Posture Corrector Pro', 'd2c', 'last_month', 'missed: cm2 follow-ups'], ['cm2', 'Orthotics Posture Corrector Pro', 'd2c', 'last_month', 'missed: and CM2?'],
  ['cm2', 'Orthotics Posture Corrector Pro', 'amazon', 'last_month', 'missed: Amazon?'], ['cm2', 'Arch Support Insoles', 'amazon', 'this_month'], ['ad_spend', 'Orthotics Heel Protector', 'flipkart', 'nov'],
  ['returns_pct', 'Ultimate Car Neck Rest Pillow', 'd2c', 'last_month'], ['breakeven_roas', 'Adjustable Wedge Max Cushion', 'd2c', 'this_month'], ['roas', 'Cloud Comfort Arch Support Slippers', 'd2c', 'nov'],
  ['cm1', 'Knee Cap', 'amazon', 'last_month'], ['cogs', 'Dual Comfort Lumbar Support', 'd2c', 'last_month'], ['units', 'Orthotics Posture Corrector Pro', null, 'last_month'], ['units', 'Knee Cap', null, 'this_month'],
  ['gross_revenue', 'Arch Support Insoles', 'd2c', 'last_month'], ['orders', 'Ultimate Car Neck Rest Pillow', 'amazon', 'nov'],
]) prodQ(m, prod, ch, p, seed);

// ── 3. logistics (fast lane, courier scope) ──
// 25 Dec (canary scorecard run 2): the logistics snapshot (logistics-data-forward.json) holds month-to-date only, and its
// courier table has shipments / delivered / RTO / FASR (no NDR or S2D per courier); other periods are read live by the agent
export const LOGI_COURIER_HELD = new Set(['shipments', 'delivered_pct', 'rto_pct', 'fasr_pct']);
const logQ = (m, cour, p, seed) => {
  const [en, sh, area, persona, source, route0] = MET[m];
  const route = p === 'this_month' && (!cour || LOGI_COURIER_HELD.has(m)) ? route0 : 'agent';
  const pp = PER[p], alt = PER[ALT_PER[p]], c = cour ? COUR[cour] : null;
  const ask = `What is ${c ? c[0] + ' ' : 'overall '}${en} ${pp[0]}?`;
  const hi = `${c ? c[1] + ' ka ' : ''}${en} ${pp[1]} kitna hai?`;
  add({ area, persona, route, metric: m, source, type: 'number', seed }, [['en', ask], ['hinglish', hi], ['short', `${c ? c[1] + ' ' : ''}${sh} ${pp[2]}`], ['typo', c ? ask.replace(c[0], c[2]) : typo(ask)],
    ['followup', `and ${pp[0]}?`, `${c ? c[0] + ' ' : ''}${en} ${alt[0]}`]]);
};
for (const [m, cour, p, seed] of [
  ['rto_pct', null, 'this_month', 'wa_preview: rto_lane'], ['rto_pct', 'Delhivery', 'this_month', 'wa_preview: rto_courier'], ['rto_pct', 'Bluedart', 'last_month'], ['rto_pct', 'Xpressbees', 'last_7'],
  ['delivered_pct', null, 'last_month'], ['delivered_pct', 'Bluedart', 'this_month'], ['delivered_pct', 'Shadowfax', 'last_month'],
  ['ndr_pct', null, 'this_month'], ['ndr_pct', 'Delhivery', 'last_month'], ['ndr_pct', 'Bluedart', 'last_7'],
  ['fasr_pct', null, 'last_month'], ['fasr_pct', 'Bluedart', 'this_month'], ['s2d_days', null, 'last_month'], ['s2d_days', 'Delhivery', 'this_month'],
  ['shipments', null, 'yesterday'], ['shipments', 'Bluedart', 'last_7'], ['shipments', null, 'last_month'],
  ['rto_pct', 'Shadowfax', 'nov'], ['delivered_pct', 'Delhivery', 'last_7'], ['s2d_days', 'Bluedart', 'nov'],
]) logQ(m, cour, p, seed);

// ── 4. customers / marketing totals ──
for (const [m, p, seed] of [['cac', 'last_month'], ['cac', 'this_month'], ['new_customers', 'last_month'], ['new_customers', 'yesterday'], ['repeat_rate', 'last_month'], ['ltv_cac', 'last_month'], ['cir_pct', 'last_month'], ['cir_pct', 'this_month'], ['repeat_rate', 'this_month'], ['new_customers', 'nov']]) {
  const [en, sh, area, persona, source, route] = MET[m]; const pp = PER[p], alt = PER[ALT_PER[p]];
  const ask = `What was D2C ${en} ${pp[0]}?`;
  add({ area, persona, route, metric: m, source, type: 'number', seed }, [['en', ask], ['hinglish', `D2C ${en} ${pp[1]} kitna tha?`], ['short', `d2c ${sh} ${pp[2]}`], ['typo', typo(ask)], ['followup', `and ${pp[0]}?`, `D2C ${en} ${alt[0]}`]]);
}

// ── 5. inventory ──
const invQ = (m, prod, loc, seed) => {
  const [en, sh, area, persona, source, route] = MET[m]; const [pe, ps, pt] = PROD[prod]; const l = loc ? LOC[loc] : '';
  const ask = m === 'stock' ? `How much stock of ${pe} do we have${l ? ' in ' + l : ''}?` : `What is the DOI of ${pe}${l ? ' in ' + l : ''}?`;
  const hi = m === 'stock' ? `${pe} ka stock kitna hai${l ? ' ' + l + ' mein' : ''}?` : `${pe} ka DOI kitna hai${l ? ' ' + l + ' mein' : ''}?`;
  const fu = loc ? [`in ${l}?`, m === 'stock' ? `${pe} inventory` : `${pe} DOI`] : [`and ${pe}?`, m === 'stock' ? 'knee cap stock' : 'knee cap DOI'];
  add({ area, persona, route, metric: m, source, type: 'number', seed }, [['en', ask], ['hinglish', hi], ['short', `${ps} ${sh}${l ? ' ' + l.toLowerCase() : ''}`], ['typo', ask.replace(pe, pt)], ['followup', fu[0], fu[1]]]);
};
for (const [m, prod, loc, seed] of [
  ['stock', 'Orthotics Posture Corrector Pro', 'BLR', 'wa_preview: stock_pcp'], ['stock', 'Orthotics Posture Corrector Pro', null, 'wa_preview: stock_pcp'], ['stock', 'Knee Cap', 'PNQ'], ['stock', 'Arch Support Insoles', 'GGN'],
  ['stock', 'Ultimate Car Neck Rest Pillow', null], ['stock', 'Adjustable Wedge Max Cushion', 'BLR'], ['doi', 'Orthotics Posture Corrector Pro', null], ['doi', 'Arch Support Insoles', 'BLR'],
  ['doi', 'Cloud Comfort Arch Support Slippers', null], ['doi', 'Dual Comfort Lumbar Support', 'PNQ'],
]) invQ(m, prod, loc, seed);

// ── 6. comparisons ──
for (const [m, ch, cur, prev, seed] of [
  ['pnl', 'd2c', 'this month', 'last month', 'wa_preview: pnl_compare'], ['gross_revenue', 'd2c', 'last week', 'the week before', 'wa_preview: wow'], ['rto_pct', null, 'this month', 'last month', 'wa_preview: rto_compare'],
  ['cm2', 'amazon', 'November', 'October', 'missed: compare with Oct'], ['orders', 'flipkart', 'this month', 'last month'], ['net_revenue', 'all', 'November', 'October'], ['roas', 'd2c', 'this month', 'last month'], ['units', 'blinkit', 'last week', 'the week before'],
]) {
  const [en, sh, area, persona, source] = MET[m]; const c = ch === 'all' ? 'total' : ch ? CH[ch][0] : 'Bluedart';
  const ask = `${c} ${en} ${cur} vs ${prev}`;
  add({ area, persona, route: MET[m][5] === 'pnl_lane' && m !== 'roas' ? 'pnl_lane' : 'agent', metric: m, source, type: 'comparison', seed },
    [['en', ask], ['hinglish', `${c} ${en} ${cur} aur ${prev} ka comparison`], ['short', `${c.toLowerCase()} ${sh} ${cur === 'November' ? 'nov' : cur === 'this month' ? 'mtd' : cur} vs ${prev === 'October' ? 'oct' : prev === 'last month' ? 'lm' : prev}`],
      ['typo', typo(ask, [c])], ['followup', `compare with ${prev}`, `${c} ${en} ${cur}`]]);
}

// ── 7. breakdowns ──
for (const [m, by, p, seed] of [['net_revenue', 'channel', 'last_month', 'test_set'], ['gross_revenue', 'channel', 'this_month'], ['rto_pct', 'courier', 'last_month'], ['orders', 'state', 'last_month'], ['ad_spend', 'platform', 'last_month'], ['gross_revenue', 'category', 'nov']]) {
  const [en, sh, area, persona, source] = MET[m]; const pp = PER[p];
  const ask = `${en} by ${by} ${pp[0]}`;
  add({ area, persona, route: ['channel', 'courier', 'platform'].includes(by) && !(by === 'courier' && p !== 'this_month') ? 'fast' : 'agent', metric: m, source, type: 'table', seed }, [['en', ask[0].toUpperCase() + ask.slice(1)], ['hinglish', `${by} wise ${en} ${pp[1]}`], ['short', `${sh} by ${by} ${pp[2]}`], ['typo', typo(ask)], ['followup', `by ${by}`, `${en} ${pp[0]}`]]);
}

// ── 8. lists (top / loss / critical) ──
const LISTS = [
  ['top_list', 'gross_revenue', 'Top 10 D2C products by gross revenue last month', 'top 10 D2C products gross revenue ke hisaab se pichle mahine', 'top 10 d2c products last month', 'wa_preview: top_products'],
  ['loss_list', 'cm2', 'Which D2C products have negative CM2 last month?', 'pichle mahine kaunse D2C products ka CM2 negative tha?', 'negative cm2 products d2c last month', 'wa_preview: neg_cm2'],
  ['top_list', 'roas', 'Top 5 Amazon products by ROAS this month', 'is mahine Amazon pe ROAS ke hisaab se top 5 products', 'top 5 amazon roas mtd'],
  ['loss_list', 'cm1', 'Which Flipkart products are loss making on CM1 last month?', 'pichle mahine Flipkart pe kaunse products CM1 pe loss mein the?', 'flipkart cm1 loss products last month'],
  ['top_list', 'returnPct', 'Which D2C products have the highest returns % last month?', 'pichle mahine D2C mein sabse zyada returns % kis product ka tha?', 'highest returns products d2c last month'],
  ['top_list', 'spend', 'Top 10 D2C products by ad spend in November', 'November mein ad spend ke hisaab se top 10 D2C products', 'top 10 d2c ad spend nov'],
  ['fast', 'critical_low_skus', 'Critical and low SKUs', 'kaunse SKUs critical ya low hain?', 'critical low skus', 'wa_preview: critical'],
  ['agent', 'rto_pct', 'Which courier has the highest RTO % this month?', 'is mahine kis courier ka RTO % sabse zyada hai?', 'worst courier rto mtd'],
  ['agent', 'gross_revenue', 'Which states gave the most D2C orders last month?', 'pichle mahine sabse zyada D2C orders kis state se aaye?', 'top states d2c orders last month'],
  ['inventory', 'dead_stock_units', 'Which SKUs are dead stock?', 'dead stock wale SKUs kaunse hain?', 'dead stock skus'],
  ['loss_list', 'cm2', 'Top 10 loss making products on Amazon last month', 'pichle mahine Amazon pe top 10 loss wale products', 'amazon top 10 loss products lm'],
  ['top_list', 'units', 'Top 10 Amazon products by units this month', 'is mahine Amazon pe units ke hisaab se top 10 products', 'top 10 amazon units mtd'],
];
for (const [route, m, en, hi, sh, seed] of LISTS) add({ area: m === 'rto_pct' ? 'logistics' : /stock|skus/.test(m) ? 'ops' : 'finance', persona: 'founder', route, metric: m, source: route === 'fast' || /stock/.test(m) ? 'Inventory Health (inv-data.json)' : route === 'agent' ? 'Sales / Logistics page' : 'P&L page product rows', type: 'list', seed },
  [['en', en], ['hinglish', hi], ['short', sh], ['typo', typo(en, ['D2C', 'CM2', 'CM1', 'ROAS', 'SKUs'])], ['followup', 'more', en]]);

// ── 9. why questions (golden why set) ──
const WHYS = [
  ['pnl', 'snd', 'Why did D2C S&D % increase in November?', 'November mein D2C S&D % kyu badha?', 'why d2c s&d up nov', 'D2C S&D % in November', 'golden_why'],
  ['pnl', 'cm2', 'Why did D2C CM2 fall in November?', 'November mein D2C CM2 kyu gira?', 'why d2c cm2 down nov', 'D2C CM2 in November', 'golden_why'],
  ['logistics', 'rto_pct', 'Why did RTO % go up this month?', 'RTO kyu badha this month', 'rto up why this month', 'RTO % this month', 'wa_preview: why_rto_hinglish'],
  ['ads', 'roas', 'Why did D2C ROAS drop last month?', 'pichle mahine D2C ROAS kyu gira?', 'why d2c roas down lm', 'D2C ROAS last month', 'golden_why'],
  ['customers', 'cac', 'Why did CAC increase last month?', 'pichle mahine CAC kyu badha?', 'why cac up last month', 'CAC last month', 'golden_why'],
  ['returns', 'returns_pct', 'Why did D2C returns % increase last month?', 'pichle mahine D2C returns kyu badhe?', 'why d2c returns up last month', 'D2C returns % last month', 'golden_why'],
  ['pnl', 'cm2', 'Why did Amazon CM2 drop in November?', 'November mein Amazon CM2 kyu gira?', 'why amazon cm2 down nov', 'Amazon CM2 in November', 'golden_why'],
  ['sales', 'gross_revenue', 'Why did D2C sales fall last week?', 'pichle hafte D2C sales kyu giri?', 'why d2c sales down last week', 'D2C gross revenue last week', 'new'],
  ['logistics', 'ndr_pct', 'Why did NDR % rise this month?', 'is mahine NDR kyu badha?', 'ndr up why this month', 'NDR % this month', 'new'],
  ['ads', 'ad_spend', 'Why did Amazon ad spend jump this month?', 'is mahine Amazon ad spend kyu badha?', 'why amazon ad spend up this month', 'Amazon ad spend this month', 'new'],
];
for (const [eng, m, en, hi, sh, prior, seed] of WHYS) add({ area: MET[m][2], persona: 'founder', route: 'why', metric: m, source: `why engine: ${eng}`, type: 'explanation', seed }, [['en', en], ['hinglish', hi], ['short', sh], ['typo', typo(en, ['D2C', 'CM2', 'RTO', 'NDR', 'S&D'])], ['followup', 'why?', prior]]);

// ── 10. lookups / journeys / reasons (order and AWB cards) ──
const LOOK = [
  ['lookup', 'order', 'Details of order #MF0224230118', 'order #MF0224230118 ka status kya hai?', '#MF0224230118', 'missed: order lookups', 'card', 'ClickPost + Unicommerce + Sales fact'],
  ['lookup', 'awb', 'Status of AWB 90178265432', 'AWB 90178265432 ka status batao', '90178265432', 'missed: AWB lookup', 'card', 'ClickPost'],
  ['journey', 'order', 'Where is order #MF0224230118?', '#MF0224230118 kahan hai?', 'track #MF0224230118', 'request: journey', 'timeline', 'ClickPost pulls (scan history)'],
  ['journey', 'order', 'Show the timeline of order #MF0224072468', '#MF0224072468 ki timeline dikhao', 'timeline #MF0224072468', 'request: journey RTO', 'timeline', 'ClickPost pulls'],
  ['lookup', 'order', 'Why was order #MF0224071029 returned?', '#MF0224071029 return kyu hua?', 'return reason #MF0224071029', 'request: return reasons', 'card', 'ClickPost returns feed'],
  ['lookup', 'order', 'Why did order #MF0224072468 go RTO?', '#MF0224072468 RTO kyu hua?', 'rto reason #MF0224072468', 'request: RTO reasons', 'card', 'ClickPost (failed attempts, RTO remark)'],
  ['lookup', 'amazon_order', 'Details of Amazon order 405-2158793-0724333', 'Amazon order 405-2158793-0724333 ka status', '405-2158793-0724333', 'request: Amazon reasons', 'card', 'Sales fact + Amazon returns reports'],
  ['lookup', 'flipkart_order', 'Details of Flipkart order OD339204710524831100', 'Flipkart order OD339204710524831100 ka status', 'OD339204710524831100', 'request: Flipkart reasons', 'card', 'Sales fact (no reason field)'],
  ['lookup', 'order', 'Was order #MF0224072191 refunded?', '#MF0224072191 ka refund hua kya?', 'refund #MF0224072191', 'request: cancelled order', 'card', 'Shopify / Sales fact'],
  ['lookup', 'sku_orders', 'Last 10 orders of FR-OPPC-L1', 'FR-OPPC-L1 ke last 10 orders', 'FR-OPPC-L1 last orders', 'test_set', 'table', 'Sales fact'],
];
// a follow-up on an order card: the card's own question first, then a short ask about the same order
const LOOK_FU = { journey: 'where is it now?', lookup: 'details' };
const LOOK_PRIOR = en => { if (/^Last \d+ orders/.test(en)) return en; const id = /(#?MF\d+|\d{3}-\d{7}-\d{7}|OD\d+|90\d+|FR-[A-Z0-9-]+)/.exec(en)[1]; return `${id}`; };
for (const [route, kind, en, hi, sh, seed, type, source] of LOOK) add({ area: route === 'journey' ? 'logistics' : 'support', persona: 'ops', route, metric: kind, source, type, seed }, [['en', en], ['hinglish', hi], ['short', sh], ['typo', typo(en)], ['followup', LOOK_FU[route] || 'more details?', LOOK_PRIOR(en)]]);

// ── 11. cost ──
for (const [m, prod, en, hi, sh, seed] of [
  ['purchase_cost', 'Orthotics Posture Corrector Pro', 'What is the purchase cost of posture corrector pro for the last 3 months?', 'posture corrector pro ka purchase cost pichle 3 mahine ka', 'pcp purchase rate last 3 months', 'request: purchase cost'],
  ['purchase_cost', 'Arch Support Insoles', 'Purchase cost of arch support insoles last month', 'arch support insoles ka purchase cost pichle mahine', 'insoles purchase rate last month'],
  ['purchase_cost', 'Knee Cap', 'What did we pay vendors for knee cap in November?', 'November mein knee cap ka purchase rate kya tha?', 'knee cap purchase cost nov'],
  ['unit_cost', 'Orthotics Posture Corrector Pro', 'What is the unit cost of posture corrector pro?', 'posture corrector pro ki unit cost kitni hai?', 'pcp unit cost', 'test_set'],
  ['unit_cost', 'Ultimate Car Neck Rest Pillow', 'Unit cost of car neck rest pillow', 'car neck rest pillow ki unit cost', 'neck pillow car unit cost'],
  ['unit_cost', 'Adjustable Wedge Max Cushion', 'What does a wedge cushion cost us per unit?', 'wedge cushion ki per unit cost kya hai?', 'wedge unit cost'],
]) add({ area: 'finance', persona: 'finance', route: m, metric: m, source: MET[m][4], type: m === 'purchase_cost' ? 'table' : 'number', seed: seed || 'new' },
  [['en', en], ['hinglish', hi], ['short', sh], ['typo', en.replace(PROD[prod][0], PROD[prod][2])], ['followup', `and ${PROD[prod][0]}?`, `${m === 'unit_cost' ? 'unit cost' : 'purchase cost'} of ${prod === 'Knee Cap' ? 'lumbar support' : 'knee cap'}${(/(last 3 months|last month|in November)/i.exec(en) || ['', ''])[0] ? ' ' + /(last 3 months|last month|in November)/i.exec(en)[0] : ''}`]]);

// ── 12. entity cards and founder / support questions the data cannot fully answer yet (gaps) ──
const OPEN = [
  ['founder', 'founder', 'agent', 'summary', 'How are we doing this month?', 'is mahine business kaisa chal raha hai?', 'how are we doing mtd', 'Sales + P&L pages', 'explanation', ''],
  ['founder', 'founder', 'agent', 'summary', 'What is the biggest problem this week?', 'is hafte sabse badi problem kya hai?', 'biggest problem this week', 'all pages', 'explanation', 'no ranked-issues engine; the agent improvises'],
  ['sales', 'founder', 'fast', 'drr', 'What is our DRR this month?', 'is mahine ka DRR kya hai?', 'drr', 'Sales page', 'number', ''],
  ['sales', 'sales', 'agent', 'gross_revenue', 'How much did we sell today so far?', 'aaj ab tak kitni sales hui?', 'sales today', 'live only (files end yesterday)', 'number', 'today is live-only; files end yesterday'],
  ['marketing', 'marketing', 'agent', 'campaign', 'How is the PCP Meta campaign doing this week?', 'PCP Meta campaign is hafte kaisa chal raha hai?', 'pcp meta campaign wtd', 'Ads page campaign rows', 'card', 'no campaign entity card yet'],
  ['marketing', 'marketing', 'agent', 'total_ad_spend', 'Meta ad spend last month', 'pichle mahine Meta pe kitna kharcha hua?', 'meta spend lm', 'Ads page', 'number', ''],
  ['marketing', 'marketing', 'agent', 'total_ad_spend', 'Google ads spend this month', 'is mahine Google ads ka spend', 'google spend mtd', 'Ads page', 'number', ''],
  ['ops', 'ops', 'inventory', 'warehouse', 'How is the BLR warehouse doing?', 'BLR warehouse ka haal kya hai?', 'blr warehouse status', 'Inventory + Logistics pages', 'card', 'no warehouse entity card yet'],
  ['ops', 'ops', 'agent', 'inward', 'How much inward came in last week?', 'pichle hafte kitna inward aaya?', 'inward last week', 'Inward page', 'number', ''],
  ['ops', 'ops', 'inventory', 'transfer', 'How much FR-OPC-M1 should we send to BLR to cover 40 days?', 'BLR ko 40 din ke liye FR-OPC-M1 kitna bhejna chahiye?', 'FR-OPC-M1 transfer BLR 40 days', 'Inventory Health', 'number', ''],
  ['finance', 'finance', 'purchase_cost', 'vendor', 'Which vendors did we buy the most from last month?', 'pichle mahine sabse zyada kis vendor se khareeda?', 'top vendors last month', 'Product Cost (Tally purchases)', 'list', 'no vendor entity card (vendor appears only inside the purchase-cost answer)'],
  ['finance', 'finance', 'agent', 'credit_notes', 'How many credit notes were issued last month?', 'pichle mahine kitne credit notes bane?', 'credit notes lm', 'CN tool', 'number', ''],
  ['support', 'ops', 'agent', 'tickets', 'How many support tickets came in yesterday?', 'kal kitne support tickets aaye?', 'tickets yday', 'Support tickets (Freshdesk)', 'number', 'ticket totals not in a lane; only per-customer in the order card'],
  ['support', 'ops', 'agent', 'tickets', 'What are customers complaining about most this week?', 'is hafte customers sabse zyada kis baat ki complaint kar rahe hain?', 'top complaints this week', 'Support tickets', 'list', 'no ticket theme grouping'],
  ['support', 'ops', 'agent', 'qc', 'What did QC find on returned items last month?', 'pichle mahine returns ke QC mein kya mila?', 'return qc lm', 'none (no QC field since Jan 2025)', 'number', 'no QC data in any feed since Return Prime stopped (Jan 2025)'],
  ['support', 'ops', 'agent', 'return_reason', 'Top return reasons on Flipkart last month', 'pichle mahine Flipkart pe return ke top reasons', 'flipkart return reasons lm', 'none (Flipkart has no reason field)', 'list', 'Flipkart / Myntra / CRED / quick commerce share no return reason'],
  ['logistics', 'ops', 'agent', 'stuck', 'Which shipments are stuck for more than 7 days?', '7 din se zyada kaunse shipments atke hain?', 'stuck shipments 7d', 'ClickPost', 'list', 'no stuck-shipment list lane (the card flags one order at a time)'],
  ['logistics', 'ops', 'entity_card', 'courier', 'How is Bluedart doing this month?', 'is mahine Bluedart kaisa perform kar raha hai?', 'bluedart performance this month', 'Logistics page (snapshot)', 'card', ''],
  ['sales', 'founder', 'entity_card', 'channel', 'How is Amazon doing this month?', 'is mahine Amazon kaisa chal raha hai?', 'amazon performance this month', 'Sales page (snapshot)', 'card', 'channel card has sales totals only; P&L (CM2) and ads not yet in it'],
  ['marketing', 'founder', 'agent', 'customer', 'Show details of customer 98XXXX0047', 'customer 98XXXX0047 ki details', 'customer 0047', 'Shopify customers + orders', 'card', 'masked numbers cannot be looked up; full number needed'],
];
const OPEN_FU = {
"How are we doing this month?": [
"How are we doing last month?",
"and this month?"
],
"What is the biggest problem this week?": [
"What went well this week?",
"and the biggest problem?"
],
"What is our DRR this month?": [
"D2C gross revenue this month",
"and DRR?"
],
"How much did we sell today so far?": [
"How much did we sell yesterday?",
"and today so far?"
],
"How is the PCP Meta campaign doing this week?": [
"PCP Meta campaign last week",
"and this week?"
],
"Meta ad spend last month": [
"Meta ad spend this month",
"and last month?"
],
"Google ads spend this month": [
"Meta ad spend this month",
"and Google?"
],
"How is the BLR warehouse doing?": [
"How is the PNQ warehouse doing?",
"and BLR?"
],
"How much inward came in last week?": [
"How much inward came in this week?",
"and last week?"
],
"How much FR-OPC-M1 should we send to BLR to cover 40 days?": [
"How much FR-OPC-M1 should we send to BLR to cover 30 days?",
"make it 40 days"
],
"Which vendors did we buy the most from last month?": [
"Which vendors did we buy the most from this month?",
"and last month?"
],
"How many credit notes were issued last month?": [
"How many credit notes were issued this month?",
"and last month?"
],
"How many support tickets came in yesterday?": [
"How many support tickets came in today?",
"and yesterday?"
],
"What are customers complaining about most this week?": [
"What were customers complaining about last week?",
"and this week?"
],
"What did QC find on returned items last month?": [
"What did QC find on returned items this month?",
"and last month?"
],
"Top return reasons on Flipkart last month": [
"Top return reasons on Amazon last month",
"and Flipkart?"
],
"Which shipments are stuck for more than 7 days?": [
"Which shipments are stuck for more than 10 days?",
"and more than 7 days?"
],
"How is Bluedart doing this month?": [
"How is Delhivery doing this month?",
"and Bluedart?"
],
"How is Amazon doing this month?": [
"How is D2C doing this month?",
"and Amazon?"
],
"Show details of customer 98XXXX0047": [
"Show details of customer 98XXXX0011",
"and 98XXXX0047?"
]
};
for (const [area, persona, route, m, en, hi, sh, source, type, gap] of OPEN) add({ area, persona, route, metric: m, source, type, seed: 'new', gap }, [['en', en], ['hinglish', hi], ['short', sh], ['typo', typo(en, ['BLR', 'PCP', 'FR-OPC-M1', 'QC'])], ['followup', OPEN_FU[en][1], OPEN_FU[en][0]]]);


const COLS = ['qid', 'area', 'persona', 'phrasing', 'question', 'prior', 'expected_route', 'expected_metric', 'expected_source', 'answer_type', 'seed', 'gap'];
const cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const CSV = [COLS.join(','), ...rows.map(r => COLS.map(c => cell(r[c])).join(','))].join('\n') + '\n';
export const BANK = rows;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    let cur = ''; try { cur = readFileSync(BANK_PATH, 'utf8').replace(/\r\n/g, '\n'); } catch { /* missing */ }
    if (cur !== CSV) { console.error('docs/navai_question_bank.csv is stale: run node scripts/navai-bank/build-bank.mjs'); process.exit(1); }
    console.log(`bank up to date: ${qn} questions, ${rows.length} rows`);
  } else {
    writeFileSync(BANK_PATH, CSV);
    console.log(`wrote ${BANK_PATH}: ${qn} questions, ${rows.length} rows`);
  }
}
