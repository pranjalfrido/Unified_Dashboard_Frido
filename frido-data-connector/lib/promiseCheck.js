// An answer must not end by announcing a next step it never took ("Let me fetch it.", "I need to get the FASR percentage
// directly…") or by sending the user to the page for data NavAI can read. 15 Dec 2026 canary: rows 121-123 ended exactly
// like that. When the final message does, the connector runs the tool loop once more (server.js).

// A promise of a next step: first person + future / intent + a data verb.
const PROMISE = /\b(let me|let's|i(?:'ll| will| need to| am going to|'m going to| have to| must| should)|next,? i(?:'ll| will)?|now i(?:'ll| will)?)\b[^.!?\n]{0,80}\b(fetch|get|pull|check|run|query|look|compute|calculate|retrieve|read|load|call|find|try|use)\b/i;
// Sending the user to the page instead of answering. "Unverified, please cross-check <page>:" is the required prefix and is not this.
const TO_PAGE = /\b(please\s+)?(read|check|see|refer to|open|look at|view|find)\s+(it|this|that|these|the (?:value|number|figure|metric|percentage|%)s?)?\s*(on|from|in|at)\s+the\s+[\w &→>-]{0,40}\b(page|tab|dashboard)\b/i;

// Text of the last paragraph or two: a promise in the middle of a complete answer is fine; at the end it is not.
function tail(text) {
  const t = String(text || '').trim();
  const paras = t.split(/\n\s*\n/).filter(Boolean);
  return paras.slice(-2).join('\n').slice(-400);
}

// Asking permission to fetch data (22 Dec 2026, fix 4: "I need to fetch the Nov 2026 P&L data as well… Shall I?"): NavAI
// fetches what it needs in the same turn. Asking which product was meant (true ambiguity) is not this.
const ASKS_PERMISSION = /\b(?:shall|should|can|may)\s+i\b[^?\n]{0,90}\b(?:fetch|pull|get|run|check|load|compute|calculate|proceed|go ahead|continue|compare|look)\b|\bwould you like me to\b|\bdo you want me to\b|\bwant me to\s+(?:fetch|pull|get|run|check|load|compute|calculate|proceed|go ahead|continue|compare|look)\b|\blet me know if you(?:'d| would)? (?:like|want) me to\b|\b(?:shall|should) i (?:go ahead|proceed|continue)\b/i;
// "I need to fetch …" / "fetching the Nov data" with no number at all in the answer: not an answer yet.
const NEEDS_DATA = /\b(?:i\s+(?:need|have|will need|would need)\s+to|i'll need to|need to (?:fetch|pull|get|load)|i (?:will|'ll) (?:now )?(?:fetch|pull|get|load)|fetching|pulling|loading)\b[^.\n]{0,80}\b(?:fetch|pull|get|load|data|numbers?|figures?|p&l|pnl|report)\b/i;
const HAS_NUMBER = /₹\s?\d|\d\s?%|\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:Cr|L|K|x|×|pp)\b|\b\d{1,3}(?:,\d{2,3})+\b|\b\d+\.\d+\b/;
export const asksPermission = text => ASKS_PERMISSION.test(tail(text));
// the permission question and the sentence before it ("I need to fetch the Nov data as well. Shall I go ahead?")
function askSentences(text) {
  const parts = tail(text).split(/(?<=[.?!…])\s+|\n+/).filter(x => x.trim());
  const i = parts.findIndex(p => ASKS_PERMISSION.test(p));
  return i < 0 ? '' : `${i > 0 && NEEDS_DATA.test(parts[i - 1]) ? parts[i - 1] + ' ' : ''}${parts[i]}`;
}
export const fetchWithoutNumbers = text => NEEDS_DATA.test(String(text || '')) && !HAS_NUMBER.test(String(text || '').replace(/\b(?:19|20)\d{2}\b/g, ''));

export function endsWithPromise(text) {
  const t = tail(text);
  if (!t) return false;
  const noCrossCheck = t.replace(/unverified,?\s*please cross-check[^:]*:/ig, '');
  return PROMISE.test(noCrossCheck) || TO_PAGE.test(noCrossCheck);
}

export const CONTINUE_NUDGE = 'Your last message ended by announcing a next step (or by sending the user to the dashboard page) without doing it. Do it now: call the tool that gives the number (dashboard_api results start with PAGE METRICS: quote the % from there; for logistics use endpoint "logistics" with {start,end}), then answer with the value. If a path failed, say which one failed and use the next one (the locked SQL in the knowledge). Do not end with a promise and do not send the user to the page.';

export const PERMISSION_NUDGE = 'Do not ask the user for permission to fetch data and do not stop to announce it: fetch everything the question needs now, in this turn (call the tools for every period / channel / product it names, e.g. both periods of a comparison), then answer with the numbers. Ask the user only when the question is truly ambiguous (for example 10+ matching products).';

// The loop decision server.js uses when the model stops without a tool call: continue (at most twice per question) if the
// text ends with a promise, asks permission to fetch, or says it needs data and gives no number.
// → null (stop) | the nudge text to send
// asked: a RegExp of what the question asked for (lib/intent.js askedRe: its periods, channel, product, metric). A permission
// question about something the question asked for is an unfinished answer; an offer of something extra is fine.
export function continueReason({ stopReason, finalText, nudges = 0, forceFinal, asked = null }) {
  if (stopReason === 'tool_use' || forceFinal || nudges >= 2) return null;
  if (fetchWithoutNumbers(finalText)) return 'permission';
  if (asksPermission(finalText) && (!HAS_NUMBER.test(String(finalText || '').replace(/\b(?:19|20)\d{2}\b/g, '')) || (asked && asked.test(askSentences(finalText))))) return 'permission';
  if (endsWithPromise(finalText)) return 'promise';
  return null;
}
export function shouldContinue({ stopReason, finalText, nudged, forceFinal }) {
  return !!continueReason({ stopReason, finalText, nudges: nudged === true ? 2 : nudged || 0, forceFinal });
}
