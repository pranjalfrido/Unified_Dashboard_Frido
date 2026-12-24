// Item E2 (24 Dec 2026): text written for the model must never reach the person. On canary 00162 "Critical and low SKUs"
// came back as '"critical low stock": no product named. Ask the person which product they mean (do not answer with the
// company total).' — a tool instruction pasted in as the answer. Every answer (agent, lanes, WhatsApp) passes through
// stripInternal: any line that is an instruction to the model is dropped. Nothing else changes.
const LINE_RE = [
  /INSTRUCTION \(for you/i,
  /\bnever show this text\b/i,
  /^\s*Copy these figures as they are\b/i,
  /\bAsk the person\b/i,
  /\bdo not answer with the company total\b/i,
  /\bdo not mention this instruction\b/i,
  /^\s*Give product names or SKU codes\b/i,
  /\bsay the product stock is not available\b/i,
  /\bSay that plainly, give no number\b/i,
  /\bSay that, and offer the latest month\b/i,
  /^\s*"[^"\n]{1,80}":\s*(?:no product named|no product matches)\b/i,
];
export const isInternalLine = l => LINE_RE.some(re => re.test(l));
// When nothing user-facing is left, this line is sent instead.
export const NOTHING_LEFT = "I couldn't match that to a product. Which product or SKU do you mean? (Or ask \"critical and low SKUs\" for the company-wide list.)";
export function stripInternal(text) {
  const s = String(text ?? '');
  if (!s || !LINE_RE.some(re => re.test(s.replace(/\n/g, ' ')) || s.split('\n').some(l => re.test(l)))) return s;
  const kept = s.split('\n').filter(l => !isInternalLine(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(kept) ? kept : NOTHING_LEFT;
}
