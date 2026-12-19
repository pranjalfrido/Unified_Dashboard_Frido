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

export function endsWithPromise(text) {
  const t = tail(text);
  if (!t) return false;
  const noCrossCheck = t.replace(/unverified,?\s*please cross-check[^:]*:/ig, '');
  return PROMISE.test(noCrossCheck) || TO_PAGE.test(noCrossCheck);
}

export const CONTINUE_NUDGE = 'Your last message ended by announcing a next step (or by sending the user to the dashboard page) without doing it. Do it now: call the tool that gives the number (dashboard_api results start with PAGE METRICS: quote the % from there; for logistics use endpoint "logistics" with {start,end}), then answer with the value. If a path failed, say which one failed and use the next one (the locked SQL in the knowledge). Do not end with a promise and do not send the user to the page.';

// The loop decision server.js uses when the model stops without a tool call: continue once if the text ends with a promise.
export function shouldContinue({ stopReason, finalText, nudged, forceFinal }) {
  return stopReason !== 'tool_use' && !nudged && !forceFinal && endsWithPromise(finalText);
}
