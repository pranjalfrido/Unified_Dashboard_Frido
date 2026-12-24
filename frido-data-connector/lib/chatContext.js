// Chat context for follow-ups (Batch A item 4, 24 Dec 2026). Pure.
// A follow-up takes the product / channel / period of the chat's earlier questions (lib/intent.js parseIntent history). A turn
// whose answer was EMPTY ("No Amazon P&L row for …", "No record found", "No sales recorded") is skipped: it set a context that
// has no data, and carrying it repeated the empty answer ("Amazon?" → empty, then "compare with Oct" → the same empty answer).
// The next follow-up therefore takes the last turn that had an answer (e.g. the product + D2C before "Amazon?").
const EMPTY_FIRST_LINE = /^\**\s*(?:no record found\b|no (?!transfer needed)[^\n]{0,120}?\b(?:p&l row|rows?|data|records?|sales recorded|sales|orders|results?|matches|match)\b|(?:i )?(?:couldn't|could not|can't|cannot) find\b|there (?:is|are|was|were) no (?:data|sales|rows?|records?|orders)\b|nothing (?:to show|found)\b)/i;
export function isEmptyAnswer(text) {
  const first = String(text || '').split('\n').map(l => l.trim()).find(Boolean) || '';
  return EMPTY_FIRST_LINE.test(first);
}
const textOf = m => String(m?.content ?? m?.text ?? '');
// The user texts before the last message, minus the ones whose reply (the next assistant message) was empty.
export function contextUserTexts(messages = []) {
  const prior = messages.slice(0, -1);
  const out = [];
  for (let i = 0; i < prior.length; i++) {
    if (prior[i]?.role !== 'user') continue;
    const reply = prior.slice(i + 1).find(m => m?.role === 'assistant');
    if (reply && isEmptyAnswer(textOf(reply))) continue;
    out.push(textOf(prior[i]));
  }
  return out;
}
