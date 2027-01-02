// Agent answer lift, batch 2 — part D2 (2 Jan 2027, behind NAVAI_AGENT2=1 via lib/agent2.js agent2On; off = today's behaviour).
// Pure helpers, tested in scripts/test-agent2-d2.mjs; server.js calls them on the agent path only.
//   cause 5  one revenue definition per chat: revenueDefNote (steers the model) + revenueLabelFix (labels / flags the answer)
//   cause 6  tidyAnswer: one headline, no repeated lines, no stray prompts or tool talk; never drops a number, a table row
//            or a permission notice (a tidy that would lose one returns the answer unchanged)
//   +        "not available" while quoting a number for the same thing: naContradictions → one correction pass (runNaCorrection)

// ── cause 5: gross vs net ──────────────────────────────────────────────────────────────────────────────────────────────
const GROSS_RE = /\b(?:gross(?:\s+(?:revenue|sales|rev))?|gmv)\b/i;
const NET_RE = /\bnet(?:\s+(?:revenue|sales|rev))\b|\bnet\b(?=[^.\n]{0,20}\b(?:revenue|sales)\b)/i;
// a net/gross word that is not about revenue ("net margin", "gross margin", "net units")
const NOT_REV = /\b(?:gross|net)\s+(?:margin|profit|units?|orders?|weight|qty|quantity|change|of)\b|\bgm\s?%/gi;

// 'gross' | 'net' | null — the definition one text names (both named → null: ambiguous, e.g. "gross vs net")
export function revenueDefOf(text) {
  const t = String(text || '').replace(NOT_REV, ' ');
  const g = GROSS_RE.test(t), n = NET_RE.test(t);
  return g && !n ? 'gross' : n && !g ? 'net' : null;
}

// a message's text: string content, the text parts of an array content, or .text
export const msgText = m => typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.filter(b => b?.type === 'text').map(b => b.text).join(' ') : String(m?.text ?? '');
const txt = msgText;

// the chat's definition: the latest user message that names exactly one; else the label of the latest answer that used one
// messages: [{ role, content|text }] oldest first, the current question last
export function chatRevenueDef(messages = []) {
  const users = messages.filter(m => m.role === 'user');
  for (let i = users.length - 1; i >= 0; i--) { const d = revenueDefOf(txt(users[i])); if (d) return { def: d, from: i === users.length - 1 ? 'question' : 'earlier_question' }; }
  const answers = messages.filter(m => m.role === 'assistant');
  for (let i = answers.length - 1; i >= 0; i--) { const d = revenueDefOf(txt(answers[i]).split('\n').filter(l => l.trim()).slice(0, 3).join(' ')); if (d) return { def: d, from: 'earlier_answer' }; }
  return { def: null, from: null };
}

const REV_Q = /\b(?:revenue|sales|rev|sale|bikri|kamai|gmv|turnover)\b/i;

// note added to the last user turn (same place as the NAVAI_AGENT_FIXES notes) when the chat already settled on one definition
// and the current question is about revenue but names neither. null otherwise.
export function revenueDefNote(question, messages = []) {
  const q = String(question || '');
  if (!REV_Q.test(q) || revenueDefOf(q)) return null;
  const prior = messages.slice(0, -1);
  const { def } = chatRevenueDef(prior);
  if (!def) return null;
  const Def = def === 'gross' ? 'Gross revenue' : 'Net revenue';
  return `Revenue in this chat = ${def} revenue (used earlier). Answer in ${def} revenue unless the person names the other, and label the figure "${Def}".`;
}

const MONEY = /₹\s?-?[\d,.]+\s?(?:cr|crore|l|lakh|k)?\b/i;
const isTable = l => /^\s*\|/.test(l);

// After the answer is written: a revenue figure with no gross / net label gets the label of the only definition the tools
// returned (never a guess); an answer that switched definition without being asked gets one line saying so.
// → { text, fix: null | 'labelled' | 'flagged_switch' }
export function revenueLabelFix(text, { question = '', messages = [], toolTexts = [] } = {}) {
  const t = String(text || '');
  if (!t || !MONEY.test(t) || !/\brevenue\b/i.test(t)) return { text: t, fix: null };
  const lines = t.split('\n');
  const prose = lines.filter(l => !isTable(l)).join('\n');
  const ansDefs = new Set([GROSS_RE.test(prose.replace(NOT_REV, ' ')) && 'gross', NET_RE.test(prose.replace(NOT_REV, ' ')) && 'net'].filter(Boolean));
  const chat = chatRevenueDef(messages.slice(0, -1));
  const asked = revenueDefOf(question);
  if (!ansDefs.size) {
    const tools = toolTexts.join('\n').replace(NOT_REV, ' ');
    const toolDefs = [/\bgross\s*(?:revenue|rev\b|sales)|grossRev|totalRev\b/i.test(tools) && 'gross', /\bnet\s*(?:revenue|rev\b|sales)|netRev/i.test(tools) && 'net'].filter(Boolean);
    const def = asked || (toolDefs.length === 1 ? toolDefs[0] : null);
    if (!def) return { text: t, fix: null };
    let done = false;
    const out = lines.map(l => {
      if (done || isTable(l) || !/\brevenue\b/i.test(l)) return l;
      done = true;
      return l.replace(/\b([Rr])evenue\b/, (m, r) => `${r === 'R' ? (def === 'gross' ? 'Gross' : 'Net') : def} revenue`);
    });
    return done ? { text: out.join('\n'), fix: 'labelled' } : { text: t, fix: null };
  }
  // switched without being asked: the chat used one definition, this answer uses only the other
  if (chat.def && !asked && ansDefs.size === 1 && !ansDefs.has(chat.def)) {
    const used = [...ansDefs][0];
    return { text: `${t.trimEnd()}\n\n_This is ${used} revenue; earlier in this chat: ${chat.def} revenue. Say "${chat.def}" for that._`, fix: 'flagged_switch' };
  }
  return { text: t, fix: null };
}

// ── cause 6: tidy-up ───────────────────────────────────────────────────────────────────────────────────────────────────
const NUM_TOKENS = s => (String(s).match(/-?\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, ''));
const PERMISSION = /\b(?:access|permission|tab\b|admins? only|you (?:can(?:no|')t|don['’]t) (?:see|open)|not (?:open|shown) to you|restricted|ask (?:an|your) admin)\b/i;
// closing pleasantries / offers the UI already gives as follow-up chips
const STRAY = /^\s*(?:[-*]\s*)?(?:let me know (?:if|whether)|would you like (?:me )?to|do you want me to|feel free to|i hope (?:this|that) helps|hope this helps|is there anything else|shall i|want me to|if you(?:'d| would) like,? i can|happy to help)\b[^\n]*$/i;
// tool talk: lines about how the answer was fetched
const TOOL_TALK = /^\s*(?:[-*]\s*)?(?:(?:let me|i(?:'ll| will)|i am going to|i'm going to) (?:check|look|pull|fetch|query|run|call|get|read)\b|(?:i|we) (?:called|queried|ran|used) (?:the )?(?:\w+ )?(?:tool|query|api|endpoint)|(?:the )?(?:tool|query|api|endpoint) (?:returned|says|shows|gave)\b|(?:using|via|from) (?:the )?(?:dashboard_api|run_command|period_compare|pnl tool|sales_grid)\b)[^\n]*$/i;
const norm = l => l.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const isHeadline = l => /^\s*#{1,6}\s+\S/.test(l) || /^\s*\*\*[^*]+\*\*\s*[.:]?\s*$/.test(l);
const words = l => new Set(norm(l).split(/[^a-z0-9₹%.]+/).filter(w => w.length > 1));
const similar = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size) >= 0.8; };

// → { text, fixes: ['dup_line' | 'dup_headline' | 'stray_prompt' | 'tool_talk' | 'blank_lines'] }
export function tidyAnswer(text) {
  const src = String(text || '');
  if (!src.trim()) return { text: src, fixes: [] };
  const lines = src.split('\n');
  const out = [], seen = new Set(), fixes = new Set();
  let inFence = false, headline = null;
  for (const l of lines) {
    if (/^\s*```/.test(l)) { inFence = !inFence; out.push(l); continue; }
    if (inFence || isTable(l) || !l.trim()) { out.push(l); continue; }
    const n = norm(l);
    const perm = PERMISSION.test(l);
    const hasNum = /\d/.test(l);
    if (n.length > 3 && seen.has(n)) { fixes.add('dup_line'); continue; }
    if (!perm && !hasNum && STRAY.test(l) && !/\bask (?:me )?for (?:the )?details\b/i.test(l)) { fixes.add('stray_prompt'); continue; }
    if (!perm && !hasNum && TOOL_TALK.test(l)) { fixes.add('tool_talk'); continue; }
    if (isHeadline(l)) {
      if (headline && !perm && similar(l, headline) && NUM_TOKENS(l).every(x => NUM_TOKENS(headline).includes(x))) { fixes.add('dup_headline'); continue; }
      headline ??= l;
    }
    seen.add(n);
    out.push(l);
  }
  let t = out.join('\n');
  const collapsed = t.replace(/\n{3,}/g, '\n\n');
  if (collapsed !== t) { fixes.add('blank_lines'); t = collapsed; }
  t = t.replace(/^\n+/, '');
  // guarantee: every number, every table row and every permission line of the original is still there
  const keptNums = new Set(NUM_TOKENS(t));
  const lost = NUM_TOKENS(src).some(x => !keptNums.has(x))
    || lines.filter(isTable).some(r => !t.includes(r))
    || lines.filter(l => PERMISSION.test(l) && l.trim()).some(l => !t.includes(l));
  if (lost) return { text: src, fixes: [] };
  return { text: t, fixes: [...fixes] };
}

// ── "not available" while quoting a number ─────────────────────────────────────────────────────────────────────────────
const NA = /\b(?:not available|unavailable|isn['’]t available|aren['’]t available|no data|not in the data|(?:don['’]t|do not|can['’]t|cannot) (?:have|find|see|get|show)(?: the| that| this| any)? (?:data|number|figure|value|breakdown)|(?:is|are) missing|not (?:reported|tracked|recorded))\b/i;
const METRICS = [
  ['asp', /\basp\b|average selling price/i], ['aov', /\baov\b|average order value/i], ['cm2', /\bcm\s?2\b/i], ['cm1', /\bcm\s?1\b/i],
  ['gm', /\bgm\s?%|gross margin/i], ['cogs', /\bcogs\b/i], ['roas', /\broas\b/i], ['ad_spend', /\bad ?spend|marketing spend/i],
  ['cac', /\bcac\b/i], ['return', /\breturns?\b|\brto\b|return %/i], ['units', /\bunits?\b|\bqty\b/i], ['orders', /\borders?\b/i],
  ['revenue', /\brevenue\b|\bsales\b|\bgmv\b/i], ['stock', /\bstock\b|\binventory\b/i], ['doi', /\bdoi\b|days of inventory/i], ['drr', /\bdrr\b|run rate/i],
];
const CHANNELS = /\b(d2c|myfrido|mobility|amazon|flipkart|myntra|blinkit|zepto|instamart|ebo|cred|firstcry|offline|international|shopify)\b/gi;
const VALUE = /₹\s?-?\d[\d,]*(?:\.\d+)?|\b-?\d[\d,]*(?:\.\d+)?\s?(?:%|x\b|units?\b|orders?\b)|\b\d{1,3}(?:,\d{2,3})+\b/i;
const sentences = t => String(t || '').split(/\n+|(?<=[.!?])\s+(?=[A-Z*_])/).map(s => s.trim()).filter(Boolean);
const metricsOf = s => METRICS.filter(([, re]) => re.test(s)).map(([k]) => k);
const channelsOf = s => [...new Set((s.match(CHANNELS) || []).map(c => c.toLowerCase()))];

// claims that a metric is not available while the same answer quotes a value for that metric (and channel, when named)
// → [{ claim, metric, channel, evidence }]
export function naContradictions(text) {
  const ss = sentences(text);
  const out = [];
  for (const s of ss) {
    if (!NA.test(s)) continue;
    const ms = metricsOf(s), chs = channelsOf(s);
    for (const m of ms) {
      const re = METRICS.find(([k]) => k === m)[1];
      const ev = ss.find(o => o !== s && re.test(o) && VALUE.test(o) && !NA.test(o) && (!chs.length || chs.some(c => channelsOf(o).includes(c)) || isTable(o)))
        || (VALUE.test(s.replace(NA, '')) && /\d/.test(s) && metricsOf(s.split(NA)[0]).includes(m) && VALUE.test(s.split(NA)[0]) ? s : null);
      if (ev) { out.push({ claim: s.slice(0, 200), metric: m, channel: chs[0] || null, evidence: ev.slice(0, 200) }); break; }
    }
  }
  return out;
}

export function naCorrectionPrompt(claims) {
  return `Your answer says a figure is not available but also quotes a number for it:\n${claims.map(c => `- "${c.claim}" vs "${c.evidence}"`).join('\n')}\nRewrite the answer so it is consistent: if the number came from the data, state it and drop the "not available" claim; if it did not, remove the number. Keep every other number, table and line exactly. Reply with the full corrected answer only.`;
}

// one extra model turn at most, only when it fits the answer's cost cap: the pass is assumed to cost one average step
export function correctionFits({ usdSoFar = 0, steps = 1, limits = { capInr: 30, inrPerUsd: 88 } } = {}) {
  const est = usdSoFar / Math.max(1, steps);
  return (usdSoFar + est) * limits.inrPerUsd < limits.capInr;
}

// create(messagesForRetry) → Promise<string|null> (the model's text). Returns { text, fixed, tried }.
// The corrected answer is kept only when it has fewer contradictions and keeps every table row of the original.
export async function runNaCorrection(text, { create, fits = true } = {}) {
  const claims = naContradictions(text);
  if (!claims.length) return { text, fixed: false, tried: false, claims: 0 };
  if (!fits || typeof create !== 'function') return { text, fixed: false, tried: false, claims: claims.length };
  let t2 = null;
  try { t2 = await create(naCorrectionPrompt(claims)); } catch { t2 = null; }
  if (!t2 || !String(t2).trim()) return { text, fixed: false, tried: true, claims: claims.length };
  const rows = String(text).split('\n').filter(isTable);
  const keepsRows = rows.every(r => String(t2).includes(r));
  if (naContradictions(t2).length < claims.length && keepsRows) return { text: String(t2), fixed: true, tried: true, claims: claims.length };
  return { text, fixed: false, tried: true, claims: claims.length };
}
