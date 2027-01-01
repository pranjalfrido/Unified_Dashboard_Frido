// Agent-answer fixes from the 1 Jan 2027 QA run (agent path mean ≈60). NAVAI_AGENT_FIXES=1 only; every helper is pure (no data,
// no model call) so server.js decides and the tests can pin each rule. Off = nothing here is called.
//   1. newQuestionOnly: a question with its own subject AND its own period is a new question — the agent gets it without the
//      earlier turns (live: "What was D2C ASP in the last 7 days?" after two AOV turns answered "the Sales → D2C tab shows it";
//      alone it answers ₹1,091). PULSE_PLAYBOOK already says such a message keeps nothing from before.
//   2. refusalCarry: right after a refusal, a short continuation with no new subject ("which products?", "what should we
//      do?", "why?") gets the same refusal again instead of an unrelated answer (live: "which products?" after a refused CM2
//      question showed Air Shoulder Strip stock).
//   3. shiftEmptyMonth: "this month vs last month" on the 1st (no completed day yet) compares the last complete month with
//      the one before, labelled, instead of "nothing to compare yet".
//   4. followUpNote: a short follow-up that the agent answers gets one line naming the previous question, so it keeps that
//      question's product / channel / warehouse / period / list ("Critical and low SKUs" after a BLR stock question = in BLR).
//   5. scrubInternal: sentences about the agent's own mechanics ("no tool call was promised") are removed from the answer.
//   6. allocationFollowUp: "more" / "sku wise" / "location wise" right after a Sales Allocation question stays in that lane.
export const agentFixesOn = (env = process.env) => env.NAVAI_AGENT_FIXES === '1';

const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const wordsOf = s => norm(s).split(' ').filter(Boolean).length;
// words that point back at the earlier answer: such a question is never "new" even with its own period
const BACK_REF = /\b(?:those|these|them|they|it|its|that|this one|same|above|previous|earlier|last answer|the list|that list|isme|iska|uska|unka|inka|wahi|wohi|ye wale|woh wale|inhe|unhe|more|baaki|rest)\b/i;
// a period the person typed in this message (not carried)
const OWN_PERIOD = /\b(?:today|yesterday|kal|aaj|parso|this (?:week|month|year|quarter)|last (?:\d+\s+)?(?:days?|weeks?|months?|years?|quarter)|previous (?:week|month)|past \d+ (?:days?|weeks?|months?)|mtd|wtd|ytd|pichl[ae] \d*\s*(?:din|hafte|mahine|saal)|is (?:hafte|mahine|saal)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{2,4})?|q[1-4]|fy\s?\d{2}|\d{1,2}\s*(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d+\s+din)\b/i;

// 1. the agent gets only this question (true) or the chat so far (false)
export function newQuestionOnly(question, intent) {
  const q = norm(question);
  if (!intent || intent.followUp || intent.goOn) return false;
  if (wordsOf(q) < 4 || BACK_REF.test(q)) return false;
  const ownSubject = (intent.metrics || []).length > 0 || !!intent.entity;
  return ownSubject && OWN_PERIOD.test(q);
}

// 2. the last assistant message was a page refusal and this is a short continuation with no subject of its own
const REFUSAL = /^You don't have access to .+? on the dashboard/;
const CONTINUE = /^\s*(?:and\s+|aur\s+|so\s+|ok(?:ay)?[, ]+)?(?:which|what|why|kyu|kyun|kaun|kaunse|kaise|how|where|kya|list|show|details?|products?|skus?|reason|reasons|fix|solution|suggest|then|more)\b/i;
export function refusalCarry(messages, question, intent) {
  const prev = [...(messages || [])].slice(0, -1).reverse().find(m => m?.role === 'assistant');
  const prevText = norm(prev?.content ?? prev?.text ?? '');
  if (!REFUSAL.test(prevText)) return null;
  const q = norm(question);
  if (wordsOf(q) > 7 || !CONTINUE.test(q)) return null;
  if (intent && ((intent.metrics || []).length && !intent.followUp)) return null;   // names a new metric: a new question
  if (intent?.entity && !intent.followUp) return null;
  if (OWN_PERIOD.test(q) && (intent?.metrics || []).length) return null;
  return prevText;
}

// 3. an empty current month in a month-vs-month comparison → last complete month vs the one before
const monthLabel = (y, m) => `${new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${y} (1–${new Date(Date.UTC(y, m, 0)).getUTCDate()})`;
function monthRange(y, m) { const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); const mm = String(m).padStart(2, '0'); return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}`, label: monthLabel(y, m) }; }
export function shiftEmptyMonth(intent) {
  const c = intent?.comparison;
  if (!c || c.days > 0 || !c.previous?.start || !/no completed days/i.test(String(c.current?.label || ''))) return intent;
  const [y, m] = c.previous.start.split('-').map(Number);
  if (!/^\d{4}-\d{2}-01$/.test(c.previous.start)) return intent;
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  const cur = monthRange(y, m), prev = monthRange(py, pm);
  const nextMonth = new Date(Date.UTC(y, m, 1)).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const comparison = { current: cur, previous: prev, days: Number(cur.end.slice(8)), previousDays: Number(prev.end.slice(8)), likeForLike: true, shifted: `${nextMonth} has no completed day yet, so this compares the last two complete months` };
  return { ...intent, period: { ...(intent.period || {}), start: cur.start, end: cur.end, label: cur.label, kind: 'month', empty: false }, comparison };
}
export const shiftNote = intent => intent?.comparison?.shifted ? `Period: ${intent.comparison.shifted} — ${intent.comparison.current.label} vs ${intent.comparison.previous.label}. Say this in the first line; never answer "nothing to compare".` : '';

// 4. one context line for a short follow-up the agent answers
export function followUpNote(question, priorUserTexts, intent) {
  const q = norm(question), prev = norm((priorUserTexts || []).at(-1));
  if (!prev || wordsOf(q) > 6 || newQuestionOnly(q, intent)) return '';
  return `Follow-up to the previous question "${prev.slice(0, 160)}": keep its product, channel, warehouse, period and list unless this message names a new one.`;
}

// 5. sentences about the agent's own mechanics
const INTERNAL = /[^.\n]*\b(?:tool[ _-]?calls?|tool[ _-]?use|tool results?|no tools? (?:was|were) (?:called|used)|system prompt|my instructions)\b[^.\n]*[.\n]?/gi;
export function scrubInternal(text) {
  const t = String(text ?? '');
  if (!INTERNAL.test(t)) return t;
  INTERNAL.lastIndex = 0;
  const out = t.replace(INTERNAL, '').replace(/\n{3,}/g, '\n\n').replace(/^\s+/, '');
  return out.trim() ? out : t;
}

// 6. a short breakdown / more request right after a Sales Allocation question → the allocation question with that breakdown
const ALLOC_FOLLOW = /^\s*(?:and\s+)?(?:more|full|details?|all|show all|(?:sku|location|warehouse|product|channel|city|state)[- ]?wise|by (?:sku|location|warehouse|product|channel)s?)\s*(?:please|pls)?\s*[?.!]*\s*$/i;
export function allocationFollowUp(question, prevUserText, wantsAllocation) {
  const q = norm(question), p = norm(prevUserText);
  if (!p || !ALLOC_FOLLOW.test(q) || typeof wantsAllocation !== 'function' || !wantsAllocation(p)) return null;
  return `${p} ${q}`;
}

// 7. month start (1 Jan 2027 ask): on the 1st, "this month" = month-to-date with 0 complete days → say so, then last month +
//    today so far. emptyMonthToDate reads the parsed intent; the two rewrites go through the existing lanes unchanged.
const THIS_MONTH = /\b(?:this month|current month|month[- ]to[- ]date|mtd|is mahine(?: ka| ki| ke| mein| me)?|is month|iss mahine)\b/gi;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function emptyMonthToDate(intent) {
  const p = intent?.period;
  if (!p?.empty || p.kind !== 'mtd' || intent.comparison || !/^\d{4}-\d{2}-01$/.test(p.start || '')) return null;
  const [y, m] = p.start.split('-').map(Number);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return { month: `${MONTHS[m - 1]} ${y}`, lastMonth: `${MONTHS[pm - 1]} ${py}`, today: `1 ${MONTHS[m - 1]}` };
}
export function monthStartRewrites(question) {
  const q = String(question ?? '');
  THIS_MONTH.lastIndex = 0;
  if (!THIS_MONTH.test(q)) return null;
  const sub = w => q.replace(THIS_MONTH, w).replace(/\s+/g, ' ').trim();
  return { lastMonth: sub('last month'), today: sub('today') };
}
export const monthStartLead = ms => `**${ms.month} has no completed day yet** (0 complete days this month) — so here is last month (${ms.lastMonth}) and today so far (${ms.today}, still in progress).`;
export const monthStartNote = ms => `Period: "this month" is ${ms.month} and has 0 complete days (today is ${ms.today}). Say that in the first line, then give last month's figure (${ms.lastMonth}) and today's figure so far (${ms.today}, partial — still rising), each labelled. Never present ${ms.lastMonth} as "this month" and never answer only "no data yet".`;
export function monthStartAnswer(ms, lastText, todayText) {
  return [monthStartLead(ms), '', `**Last month · ${ms.lastMonth}**`, String(lastText).trim(), '', `**Today so far · ${ms.today} (partial)**`, String(todayText).trim()].join('\n');
}
