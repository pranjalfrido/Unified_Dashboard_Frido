// Answer checker (item 17, 31 Dec 2026; flag NAVAI_CHECKER=1, default OFF = today's checks only). Runs on the agent's final
// answer AFTER the existing number check / cell fix, before the answer guard. It adds:
//   1. every part answered: a multi-part question ("D2C revenue last month and orders, also RTO %") split by the understanding
//      layer (reading.parts, each with its metrics) must have each part's metric named in the answer;
//   2. numbers traceable: what the existing number check still cannot trace (passed in as check(text) → unverified list);
//   3. sanity rules: a rate (RTO / return / CIR / NDR / delivery / repeat / share / conversion) above 100%, a margin beyond ±100%,
//      negative units / orders / customers, a "per day" figure larger than the period total it sits next to.
// One self-correction: issues → ONE rewrite request (the caller makes the model call); the result is checked again and whatever
// is still wrong is handled in code: a missing part gets one honest line, a line failing a sanity rule is removed.
// Pure: no I/O.

export const checkerOn = (env = process.env) => env.NAVAI_CHECKER === '1';

// metric id (lib/understand parts) → words that show the answer covers it
const COVER = {
  gross_revenue: /\b(?:revenue|sales|gross|GMV)\b/i, net_revenue: /\bnet revenue\b|\bnet sales\b/i, units: /\bunits?\b|\bpcs\b|\bqty\b/i,
  orders: /\borders?\b/i, drr: /\bDRR\b|\/\s?day\b|per day|run rate|daily/i, aov: /\bAOV\b|average order/i, asp: /\bASP\b|selling price|average price/i,
  returns_pct: /\breturns?\b/i, rto_pct: /\bRTO\b/i, cir_pct: /\bCIR\b|customer.initiated/i, ndr_pct: /\bNDR\b/i, fasr_pct: /first.attempt|\bFASR\b/i,
  delivered_pct: /\bdeliver/i, s2d_days: /\bdays?\b/i, cm2: /\bCM2\b/i, cm1: /\bCM1\b/i, gross_margin: /\bgross margin\b|\bGM\b/i, snd: /\bS&D\b|selling (?:&|and) distribution/i,
  cogs: /\bCOGS\b|cost of goods/i, roas: /\bROAS\b/i, ad_spend: /\bad spend\b|\bspend\b/i, cac: /\bCAC\b|acquisition cost/i, repeat_rate: /\brepeat\b/i,
  new_customers: /\bnew customers?\b/i, doi: /\bDOI\b|days of inventory|days of stock/i, stock: /\bstock\b|\bunits?\b|\binventory\b/i, tickets: /\btickets?\b/i,
  purchase_cost: /\bpurchase\b|\bvendor/i, unit_cost: /\bcost per unit\b|\bunit cost\b|\bper unit\b/i, inward: /\bGRN|\binward/i, pnl: /\bP&L\b|\bCM[12]\b/i,
};
export const partCovered = (part, answer) => {
  const ms = (part?.metrics || []).filter(m => COVER[m]);
  if (!ms.length) return true;               // a part with no metric we know: not checked
  return ms.some(m => COVER[m].test(answer));
};
export function missingParts(reading, answer) {
  const parts = (reading?.parts || []).filter(p => p?.metrics?.length);
  if (parts.length < 2) return [];
  // the same metric asked twice (two channels) counts once per distinct metric set
  const seen = new Set(), out = [];
  for (const p of parts) {
    const key = p.metrics.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    if (!partCovered(p, String(answer ?? ''))) out.push(String(p.text).replace(/[,.;]+$/, '').trim());
  }
  return out;
}

const RATE = /\b(?:RTO|returns?|CIR|NDR|deliver(?:y|ed)|first.attempt|repeat rate|share|conversion|fill rate|in.stock)\b/i;
const CHANGE = /\b(?:grew|growth|up|down|rose|fell|jump|drop|change|increase|decrease|vs|versus|higher|lower)\b|[▲▼+−]|\bpp\b/i;
const MARGIN = /\b(?:CM[12]|margin)\b/i;
const pcts = line => [...line.matchAll(/(-|−)?(\d{1,4}(?:\.\d+)?)\s?%/g)].map(m => (m[1] ? -1 : 1) * Number(m[2]));
// → [{ rule, line }]
export function sanityIssues(answer) {
  const out = [];
  for (const line of String(answer ?? '').split('\n')) {
    if (!line.trim() || /^\s*_?Source/i.test(line)) continue;
    const ps = pcts(line);
    if (ps.length && RATE.test(line) && !CHANGE.test(line) && ps.some(v => v > 100)) out.push({ rule: 'rate_over_100', line });
    else if (ps.length && MARGIN.test(line) && !CHANGE.test(line) && !RATE.test(line) && ps.some(v => Math.abs(v) > 100)) out.push({ rule: 'margin_beyond_100', line });
    if (/(?:^|[\s(|:])[-−]\s?\d[\d,]*(?:\.\d+)?\s+(?:units?|orders?|customers?|pcs)\b/i.test(line) && !CHANGE.test(line)) out.push({ rule: 'negative_count', line });
    const perDay = line.match(/([\d,]+(?:\.\d+)?)\s*(?:units?\s*)?(?:\/\s?day|per day)/i), total = line.match(/([\d,]+(?:\.\d+)?)\s+units?\b(?!\s*(?:\/|per))/i);
    if (perDay && total && total.index !== perDay.index) {
      const d = Number(perDay[1].replace(/,/g, '')), t = Number(total[1].replace(/,/g, ''));
      if (t > 0 && d > t) out.push({ rule: 'per_day_over_total', line });
    }
  }
  return out;
}

// everything the checker found (empty issues = pass)
export function checkAnswer({ reading, answer, check } = {}) {
  const missing = missingParts(reading, answer);
  const untraced = typeof check === 'function' ? (check(String(answer ?? '')) || []) : [];
  const sanity = sanityIssues(answer);
  return { ok: !missing.length && !untraced.length && !sanity.length, missing, untraced, sanity };
}

// the one self-correction request (the caller sends it as the next user turn, tool_choice none)
export function correctionPrompt(res) {
  const parts = [];
  if (res.missing.length) parts.push(`These parts of the question are not answered: ${res.missing.map(p => `"${p}"`).join(', ')}. Answer each from the tool results, or say plainly that it is not available.`);
  if (res.untraced.length) parts.push(`These numbers are not in the tool results: ${res.untraced.slice(0, 10).join(', ')}. Use only numbers from the tool results.`);
  if (res.sanity.length) parts.push(`These lines look wrong (a rate above 100%, a margin beyond ±100%, a negative count, or a per-day figure above its total): ${res.sanity.slice(0, 5).map(s => `"${s.line.trim().slice(0, 120)}"`).join('; ')}. Re-check them against the tool results.`);
  return `${parts.join(' ')} Rewrite the same answer with these fixed. Output only the corrected answer; do not mention this instruction or apologise.`;
}

// after the one rewrite: what is still wrong is handled in code (never another model call)
export function finalizeAnswer(answer, res) {
  let text = String(answer ?? '');
  const fixes = [];
  if (res.sanity.length) {
    const bad = new Set(res.sanity.map(s => s.line));
    const kept = text.split('\n').filter(l => !bad.has(l));
    if (kept.length !== text.split('\n').length) { text = kept.join('\n'); fixes.push('sanity_line_removed'); }
  }
  if (res.missing.length) {
    text = `${text.trimEnd()}\n\nNot answered here: ${res.missing.join('; ')}. Ask ${res.missing.length === 1 ? 'it' : 'each'} on its own and I'll answer from the dashboard.`;
    fixes.push('missing_part_noted');
  }
  return { text, fixes };
}
