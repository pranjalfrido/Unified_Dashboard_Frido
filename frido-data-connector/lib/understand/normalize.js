// Understanding layer, step 1 (phase 1, 31 Dec 2026): text normalisation for the structured reading (lib/understand/index.js).
// English, Hinglish (Roman) and Hindi (Devanagari) → one lower-case Roman form; common typos; short forms recorded (never
// expanded in place, so existing parsers see the same words); Indian amounts ("1.5 cr", "15 L", "20k") read as numbers.
// Codes are never altered: SKU codes (FR-…), order ids (#MF…, long digit runs) and AWBs are cut out first and put back as-is.
// Pure, no I/O. Used only by the Understanding layer; the existing lanes keep reading the raw question.

// Devanagari words → the Roman Hinglish the rest of NavAI already reads
const HI = [
  ['बिक्री', 'bikri'], ['बिकी', 'biki'], ['बिका', 'bika'], ['सेल्स', 'sales'], ['सेल', 'sale'], ['कितना', 'kitna'], ['कितनी', 'kitni'], ['कितने', 'kitne'],
  ['पिछले', 'pichhle'], ['पिछला', 'pichhla'], ['पिछली', 'pichhli'], ['महीने', 'mahine'], ['महीना', 'mahina'], ['हफ्ते', 'hafte'], ['हफ़्ते', 'hafte'], ['हफ्ता', 'hafta'],
  ['सप्ताह', 'hafta'], ['दिन', 'din'], ['आज', 'aaj'], ['कल', 'kal'], ['परसों', 'parso'], ['इस', 'is'], ['साल', 'saal'], ['अमेज़न', 'amazon'], ['अमेजन', 'amazon'],
  ['फ्लिपकार्ट', 'flipkart'], ['मिंत्रा', 'myntra'], ['ब्लिंकिट', 'blinkit'], ['स्टॉक', 'stock'], ['रिटर्न', 'return'], ['ऑर्डर', 'order'], ['आर्डर', 'order'],
  ['ऑर्डर्स', 'orders'], ['मुनाफा', 'profit'], ['लागत', 'cost'], ['खर्च', 'spend'], ['विज्ञापन', 'ads'], ['क्यों', 'kyun'], ['कैसे', 'kaise'], ['क्या', 'kya'],
  ['और', 'aur'], ['का', 'ka'], ['की', 'ki'], ['के', 'ke'], ['में', 'mein'], ['पर', 'par'], ['पे', 'pe'], ['से', 'se'], ['तक', 'tak'], ['सबसे', 'sabse'],
  ['अच्छा', 'accha'], ['ज़्यादा', 'zyada'], ['ज्यादा', 'zyada'], ['कम', 'kam'], ['खराब', 'kharab'], ['बताओ', 'batao'], ['बताइए', 'bataiye'], ['दिखाओ', 'dikhao'],
  ['नमस्ते', 'namaste'], ['धन्यवाद', 'dhanyavaad'], ['शुक्रिया', 'shukriya'], ['मदद', 'madad'], ['ग्राहक', 'customer'], ['कूरियर', 'courier'], ['डिलीवरी', 'delivery'],
  ['नेज़ल', 'nasal'], ['नेजल', 'nasal'], ['स्ट्रिप', 'strip'], ['प्रो', 'pro'], ['पोस्चर', 'posture'], ['करेक्टर', 'corrector'], ['तकिया', 'pillow'], ['चप्पल', 'slipper'],
  ['रेवेन्यू', 'revenue'], ['यूनिट्स', 'units'], ['यूनिट', 'units'], ['महीनों', 'mahino'], ['ट्रेंड', 'trend'], ['टॉप', 'top'], ['मार्जिन', 'margin'], ['मार्जन', 'margin'], ['पीसीपी', 'pcp'], ['ओपीसी', 'opc'], ['कॉस्ट', 'cost'], ['प्रॉफिट', 'profit'], ['सीएम2', 'cm2'], ['रोस', 'roas'], ['आरटीओ', 'rto'], ['डीआरआर', 'drr'],
];
// longest words first, so a short word ("तक") never cuts inside a longer one ("तकिया")
const HI_LONGEST_FIRST = HI.slice().sort((a, b) => b[0].length - a[0].length);
const HI_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
export const DEVANAGARI = /[\u0900-\u097F]/;

// frequent typos seen in the logs / question bank (whole words only)
const TYPOS = {
  salse: 'sales', saels: 'sales', slaes: 'sales', sals: 'sales', revnue: 'revenue', reveune: 'revenue', revenu: 'revenue', reveue: 'revenue', revenuee: 'revenue',
  amazom: 'amazon', amzon: 'amazon', amazn: 'amazon', amazone: 'amazon', flipkat: 'flipkart', flipcart: 'flipkart', filpkart: 'flipkart', flikart: 'flipkart',
  myntr: 'myntra', mynta: 'myntra', blinkt: 'blinkit', blinkitt: 'blinkit', inventry: 'inventory', inventroy: 'inventory', invetory: 'inventory', stok: 'stock',
  retrun: 'return', retun: 'return', retruns: 'returns', ordres: 'orders', oders: 'orders', odrers: 'orders', courrier: 'courier', curier: 'courier',
  delievery: 'delivery', delivary: 'delivery', margn: 'margin', mrgin: 'margin', profitt: 'profit', yestarday: 'yesterday', yesterady: 'yesterday', yestrday: 'yesterday',
  todays: "today's", tomorow: 'tomorrow', lst: 'last', mnth: 'month', mnths: 'months', wek: 'week', weeek: 'week', nasl: 'nasal', nsal: 'nasal', strp: 'strip',
  strips: 'strips', posure: 'posture', postur: 'posture', corector: 'corrector', correcter: 'corrector', pilow: 'pillow', slipers: 'slippers', sliper: 'slipper',
  insols: 'insoles', insole: 'insole', cushon: 'cushion', quater: 'quarter', qurter: 'quarter', comparsion: 'comparison', compair: 'compare', wht: 'what', hw: 'how',
  pichle: 'pichhle', pichli: 'pichhli', pichla: 'pichhla', mahina: 'mahina', mahine: 'mahine', hafte: 'hafte', atleast: 'at least',
};

// short forms → what they stand for (recorded in reading.shortForms; the text keeps the short form)
export const SHORT_FORMS = {
  pcp: 'Orthotics Posture Corrector Pro', opc: 'Orthotics Posture Corrector', upc: 'Ultimate Pro Posture Corrector', snd: 'S&D', 's&d': 'S&D',
  drr: 'daily run rate', aov: 'average order value', asp: 'average selling price', rto: 'return to origin', cir: 'customer initiated return',
  ndr: 'non-delivery report', mtd: 'month to date', qtd: 'quarter to date', ytd: 'year to date', lm: 'last month', ly: 'last year', wow: 'week on week',
  mom: 'month on month', yoy: 'year on year', cm1: 'contribution margin 1', cm2: 'contribution margin 2', roas: 'return on ad spend', cac: 'customer acquisition cost',
  cogs: 'cost of goods sold', doi: 'days of inventory', oos: 'out of stock', vc: 'Amazon Vendor Central', sc: 'Amazon Seller Central', qc: 'quick commerce',
  d2c: 'D2C (MyFrido + Mobility)', fasr: 'first attempt success rate', gst: 'GST',
};

// codes kept exactly: SKU codes, order ids, AWB / long numbers, emails, phone numbers
const CODE = /\b(?:SF|R)\d{9,11}MFR\b|\b[A-Z]{2,4}-[A-Z0-9]+(?:-[A-Z0-9]+)*\b|#?\b(?:MF|FR|AMZ|FK)\d{5,}\b|\b\d{9,}\b|\b[A-Z]{2,}\d{6,}\b|[\w.+-]+@[\w-]+\.[\w.]+/gi;

// Indian amounts: "1.5 cr", "15 L", "15 lakh", "20k", "₹2.3 cr" → [{ text, value }]
export function amounts(text) {
  const out = [];
  const re = /₹?\s?(\d+(?:\.\d+)?)\s*(cr|crore|crores|l|lakh|lakhs|lac|lacs|k|thousand)\b/gi;
  let m;
  while ((m = re.exec(text))) {
    const n = Number(m[1]), u = m[2].toLowerCase();
    const mult = /^c/.test(u) ? 1e7 : /^l/.test(u) ? 1e5 : 1e3;
    out.push({ text: m[0].trim(), value: Math.round(n * mult) });
  }
  return out;
}

// → { text (normalised, lower-case Roman), codes[], language: 'en' | 'hinglish' | 'hindi', typos: [[from, to]], shortForms: { sf: meaning }, amounts }
const HINGLISH_WORDS = /\b(?:kitna|kitni|kitne|bika|biki|bikri|pichhle|pichhla|pichhli|mahine|mahina|mahino|hafte|hafta|din|aaj|kal|parso|kya|kyun|kaise|batao|bataiye|dikhao|ka|ki|ke|mein|pe|par|se|tak|sabse|accha|acha|achha|zyada|kam|kharab|aur|wala|wali|hai|hain|tha|thi|kab|kaun|konsa|kaunsa|bhejo|karo|chahiye|nahi|haan|dono|uska|iska|namaste|shukriya|dhanyavaad|madad)\b/;
export function normalize(raw = '') {
  let text = String(raw || '');
  const codes = [];
  text = text.replace(CODE, m => { codes.push(m); return ` \u0000${codes.length - 1}\u0000 `; });
  const hadHindi = DEVANAGARI.test(text);
  if (hadHindi) {
    text = text.replace(/[०-९]/g, d => HI_DIGITS[d]);
    for (const [h, r] of HI_LONGEST_FIRST) text = text.split(h).join(` ${r} `);
    text = text.replace(/[\u0900-\u097F]+/g, ' ');
  }
  text = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  const typos = [];
  text = text.replace(/[a-z]+/g, w => { const t = TYPOS[w]; if (t && t !== w) { typos.push([w, t]); return t; } return w; });
  const shortForms = {};
  for (const w of text.match(/[a-z&0-9]+/g) || []) if (SHORT_FORMS[w]) shortForms[w] = SHORT_FORMS[w];
  if (/\bs\s*&\s*d\b/.test(text)) shortForms['s&d'] = 'S&D';
  text = text.replace(/ ?\u0000(\d+)\u0000 ?/g, (_, i) => ` ${codes[Number(i)]} `).replace(/\s+/g, ' ').trim();
  const language = hadHindi ? 'hindi' : HINGLISH_WORDS.test(text) ? 'hinglish' : 'en';
  return { text, codes, language, typos, shortForms, amounts: amounts(text) };
}
