// Understanding test set, part 2 (item c, 31 Dec 2026): 240+ more phrasings for scripts/test-understanding.mjs, in sentence
// shapes the first 262 do not use — new English / Hinglish forms, Devanagari word orders, channel-only questions, couriers,
// SKU codes, longer periods and analysis tasks. Fixed clock 31 Dec 2026 (same catalog as test-understanding.mjs).
export function set2() {
  const cases = [];
  const P = [['nasal strips', ['Nasal Strips']], ['nasal strip pro', ['Nasal Strip Pro']], ['PCP', ['Orthotics Posture Corrector Pro']], ['lapdesk pillow', ['Lapdesk Pillow']], ['slippers', ['Cloud Comfort Slippers']], ['dual gel insoles', ['Dual Gel Insoles']], ['OPC', ['Orthotics Posture Corrector']]];
  const C = [['amazon', 'amazon'], ['flipkart', 'flipkart'], ['myntra', 'myntra'], ['d2c', 'd2c'], ['blinkit', 'blinkit'], ['zepto', 'zepto'], ['instamart', 'instamart']];
  const T = [['last month', 'last_month', '2026-11-01', '2026-11-30'], ['last 30 days', 'last_n_days', '2026-12-01', '2026-12-30'], ['yesterday', 'yesterday', '2026-12-30', '2026-12-30'], ['this month', 'mtd', '2026-12-01', '2026-12-30'], ['last week', 'last_week', '2026-12-21', '2026-12-27'], ['last 14 days', 'last_n_days', '2026-12-17', '2026-12-30']];
  const M = [['sales', 'gross_revenue'], ['units', 'units'], ['orders', 'orders'], ['DRR', 'drr'], ['return %', 'returns_pct'], ['CM2', 'cm2'], ['revenue', 'gross_revenue'], ['AOV', 'aov']];
  // A. English, new shapes (105)
  for (let i = 0; i < 105; i++) {
    const p = P[i % P.length], c = C[(i * 2 + 1) % C.length], t = T[(i * 5 + 1) % T.length], m = M[(i * 3 + 2) % M.length];
    const form = i % 5;
    const q = form === 0 ? `show me ${m[0]} for ${p[0]} on ${c[0]} ${t[0]}`
      : form === 1 ? `${c[0]} ${p[0]} ${m[0]} ${t[0]}`
      : form === 2 ? `${t[0]} ${m[0]} of ${p[0]} on ${c[0]}`
      : form === 3 ? `can you tell me the ${m[0]} of ${p[0]} on ${c[0]} for ${t[0]}`
      : `${p[0]} - ${c[0]} - ${m[0]} - ${t[0]}`;
    const want = { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m[1]], language: 'en' };
    if (m[1] === 'aov' && p[0]) delete want.metrics;   // product AOV is read as the channel's AOV metric or ASP: not scored
    cases.push({ q, lang: 'en', want });
  }
  // B. channel-only (35)
  for (let i = 0; i < 35; i++) {
    const c = C[i % C.length], t = T[(i * 3 + 2) % T.length], m = M[(i * 5 + 1) % M.length];
    const q = i % 2 ? `total ${m[0]} on ${c[0]} ${t[0]}` : `${c[0]} ${m[0]} ${t[0]}`;
    cases.push({ q, lang: 'en', want: { channels: [c[1]], period: t.slice(1), metrics: [m[1]], products: [], language: 'en' } });
  }
  // C. Hinglish, new shapes (50)
  const TH = [['pichhle mahine', 'last_month', '2026-11-01', '2026-11-30'], ['kal', 'yesterday', '2026-12-30', '2026-12-30'], ['pichhle 7 din', 'last_n_days', '2026-12-24', '2026-12-30'], ['is mahine', 'mtd', '2026-12-01', '2026-12-30'], ['pichhle hafte', 'last_week', '2026-12-21', '2026-12-27']];
  for (let i = 0; i < 50; i++) {
    const p = P[(i + 3) % P.length], c = C[(i * 3) % 5], t = TH[(i * 2 + 1) % TH.length];
    const form = i % 3;
    const [q, m] = form === 0 ? [`${c[0]} pe ${t[0]} ${p[0]} ki kitni sale hui`, 'gross_revenue']
      : form === 1 ? [`${t[0]} ${p[0]} ke orders batao ${c[0]} pe`, 'orders']
      : [`${p[0]} ka ${c[0]} pe ${t[0]} DRR kya tha`, 'drr'];
    cases.push({ q, lang: 'hinglish', want: { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m], language: 'hinglish' } });
  }
  // D. Devanagari, period first (20)
  const HP = [['नेज़ल स्ट्रिप', ['Nasal Strips']], ['नेज़ल स्ट्रिप प्रो', ['Nasal Strip Pro']]];
  const HC = [['अमेज़न', 'amazon'], ['फ्लिपकार्ट', 'flipkart'], ['मिंत्रा', 'myntra']];
  const HT = [['पिछले महीने', 'last_month', '2026-11-01', '2026-11-30'], ['कल', 'yesterday', '2026-12-30', '2026-12-30'], ['इस महीने', 'mtd', '2026-12-01', '2026-12-30']];
  const HM = [['की बिक्री', 'gross_revenue'], ['कितना बिका', 'units'], ['के ऑर्डर', 'orders']];
  for (let i = 0; i < 20; i++) {
    const p = HP[(i + 1) % 2], c = HC[(i + 2) % 3], t = HT[i % 3], m = HM[(i + 1) % 3];
    cases.push({ q: `${t[0]} ${c[0]} पर ${p[0]} ${m[0]}`, lang: 'hindi', want: { products: p[1], channels: [c[1]], period: t.slice(1), metrics: [m[1]], language: 'hindi' } });
  }
  // E. couriers × logistics metrics (24)
  const CO = ['Bluedart', 'Delhivery', 'Shadowfax'];
  const LM = [['RTO %', 'rto_pct'], ['NDR', 'ndr_pct'], ['FASR', 'fasr_pct'], ['delivery %', 'delivered_pct']];
  for (let i = 0; i < 24; i++) {
    const co = CO[i % 3], m = LM[(i + Math.floor(i / 3)) % 4], t = T[(i * 5) % T.length];
    cases.push({ q: i % 2 ? `${m[0]} of ${co.toLowerCase()} ${t[0]}` : `${co} ${m[0]} ${t[0]}`, lang: 'en', want: { couriers: [co], metrics: [m[1]], period: t.slice(1) } });
  }
  // F. SKU codes (8)
  const SK = ['FR-NSP-15', 'FR-NS-30', 'FR-OPPC-M1', 'FR-CCS-7'];
  for (let i = 0; i < 8; i++) {
    const s = SK[i % 4], c = C[i % 4], t = T[i % T.length];
    cases.push({ q: `${s} units on ${c[0]} ${t[0]}`, lang: 'en', want: { skus: [s], channels: [c[1]], metrics: ['units'], period: t.slice(1) } });
  }
  return cases;
}
