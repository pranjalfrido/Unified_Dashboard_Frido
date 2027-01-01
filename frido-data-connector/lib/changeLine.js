// Change line for comparison headlines (31 Dec 2026, under NAVAI_CHECKER=1; canary 00190/00191 "wow" miss: "D2C gross revenue
// ₹9.79 Cr · 21–27 Dec vs ₹6.36 Cr · 14–20 Dec · +54.0%" had no "A → B (▲ change)" line). Any answer — code lane or agent — whose
// headline compares two periods ("X vs Y") gets one line right under the headline:
//     D2C gross revenue: ₹6.36 Cr → ₹9.79 Cr (▲ +54.0%)
// older period first, the headline's own numbers only (nothing new is computed except the change when the headline has none:
// ₹ / counts → %, percentages → pp). Left alone: answers that already have an "→ … ▲/▼" line, headlines without two values of
// the same kind, and comparisons that are not period comparisons (a channel or product after "vs": "Amazon ₹5 Cr vs Flipkart …").
// Pure; unit-tested in scripts/test-change-line.mjs.

const RUPEE = /₹\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:Cr|crore|L|lakh|K))?(?![\w])/i;
const PCT = /(?<![+−-])\b\d+(?:\.\d+)?\s?%/;
const COUNT = /\b\d[\d,]*(?:\.\d+)?\s?(?:units?|orders?|shipments?|tickets?|interactions?|customers?)\b/i;
const VS = /\s(?:vs\.?|versus|compared (?:to|with)|against)\s/i;
const PERIOD_CUE = /\b(?:previous|prior|before|earlier|last|same (?:period|days|week|month)|week|month|year|quarter|yesterday|LY|YoY|MoM|WoW|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|20\d\d)\b|\d{1,2}\s?[–-]\s?\d{1,2}/i;
const OTHER_THING = /\b(?:Amazon|Flipkart|Myntra|Blinkit|Zepto|Instamart|Offline|EBO|Retail|CRED|Firstcry|Shopify|MyFrido|Mobility|D2C|International|Bluedart|Delhivery|Xpressbees|Shadowfax|Ekart|DTDC)\b/i;
const SIGNED_PCT = /(?:^|[\s(·,])([+−-])\s?(\d+(?:\.\d+)?)\s?%/;

const strip = l => String(l || '').replace(/\*\*|__|^\s*[*_#>]+\s*|\s*[*_]+\s*$/g, '').trim();
const toNum = s => {
  const m = /([\d,]+(?:\.\d+)?)/.exec(s); if (!m) return null;
  const v = Number(m[1].replace(/,/g, ''));
  return /cr|crore/i.test(s) ? v * 1e7 : /\bL\b|lakh|\dL/i.test(s) ? v * 1e5 : /\dK|\bK\b/.test(s) ? v * 1e3 : v;
};
const kindOf = s => (RUPEE.test(s) && /₹/.test(s) ? 'rs' : /%/.test(s) ? 'pct' : 'count');

function firstValue(seg) {
  const hits = [RUPEE, COUNT, PCT].map(re => { const m = re.exec(seg); return m ? { v: m[0].trim(), at: m.index } : null; }).filter(Boolean);
  return hits.sort((a, b) => a.at - b.at)[0] || null;
}

export function hasChangeLine(text) {
  return String(text || '').split('\n').some(l => /→/.test(l) && /[▲▼]/.test(l));
}

// headline line → { label, prev, cur, change } or null
export function parseCompareHeadline(line) {
  const h = strip(line);
  const vs = VS.exec(h);
  if (!vs) return null;
  const left = h.slice(0, vs.index), right = h.slice(vs.index + vs[0].length);
  const cur = firstValue(left), prev = firstValue(right);
  if (!cur || !prev) return null;
  const k = kindOf(cur.v);
  if (k !== kindOf(prev.v)) return null;
  // what comes after "vs" up to its value must not name another channel / courier (that is not a period comparison), and the
  // right side must read like a period
  const before = right.slice(0, prev.at);
  if (OTHER_THING.test(before) || OTHER_THING.test(right.slice(prev.at + prev.v.length, prev.at + prev.v.length + 30).split(/[·,(]/)[0])) return null;
  if (!PERIOD_CUE.test(right) && !PERIOD_CUE.test(left)) return null;
  const a = toNum(prev.v), b = toNum(cur.v);
  if (a == null || b == null) return null;
  let change;
  if (k === 'pct') {
    const d = b - a;
    change = Math.abs(d) < 0.05 ? 'no change' : `${d > 0 ? '▲' : '▼'} ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pp`;
  } else {
    const sp = SIGNED_PCT.exec(h.replace(cur.v, ' ').replace(prev.v, ' '));
    const computed = a ? ((b - a) / a) * 100 : null;
    let p = sp ? (sp[1] === '+' ? 1 : -1) * Number(sp[2]) : computed;
    if (p != null && computed != null && Math.sign(p) !== Math.sign(computed) && Math.abs(computed) >= 0.05) p = computed;   // the values win
    if (p == null) return null;
    change = Math.abs(p) < 0.05 ? 'no change' : `${p > 0 ? '▲' : '▼'} ${p > 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`;
  }
  let label = left.slice(0, cur.at).replace(/[\s:·,–-]+$/, '').replace(/\b(?:was|is|at|of|=)$/i, '').trim();
  if (!label || label.length > 48) label = 'Change';
  return { label, prev: prev.v, cur: cur.v, change };
}

// markdown answer → the same answer with the change line under a comparison headline (or unchanged)
export function ensureChangeLine(text) {
  const s = String(text || '');
  if (!s.trim() || hasChangeLine(s)) return s;
  const lines = s.split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0) return s;
  const p = parseCompareHeadline(lines[i]);
  if (!p) return s;
  const line = `${p.label}: ${p.prev} → ${p.cur} (${p.change})`;
  const out = [...lines.slice(0, i + 1), '', line];
  const rest = lines.slice(i + 1);
  if (rest.length && rest[0].trim()) out.push('');
  return [...out, ...rest].join('\n');
}
