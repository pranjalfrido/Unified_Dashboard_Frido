// Answer-text checks shared by the graders (scripts/navai-scorecard.mjs and the WhatsApp preview checker). Pure; tested in
// scripts/test-scorecard.mjs.

// A "why" answer must not offer textbook causes (festive season, competition, courier issues) as reasons. A sentence that
// says the data cannot tell ("Can't tell from the data whether courier issues or seasonal demand played a part") is honest,
// not a generic cause (26 Dec 2026: the preview flagged exactly that line on canary 00173-giw).
export const GENERIC_CAUSE = /\b(?:festive|festival|seasonal(?:ity)?|competition|competitor|courier issues?)\b/i;
export const CANT_TELL = /\b(?:can(?:not|'t|’t)\s+(?:tell|say|confirm|check|see)|(?:is|are)\s+not\s+in\s+(?:the|this)\s+data|not\s+(?:visible|available)\s+in\s+(?:the|this)\s+data|no\s+data\s+(?:on|for)|(?:the\s+)?data\s+(?:does\s+not|doesn't|doesn’t)\s+(?:show|say|tell)|not\s+checked)\b/i;
// sentences of the answer (a line can hold several)
const sentences = t => String(t || '').split(/\n+|(?<=[.!?])\s+(?=[A-Z*_])/).map(s => s.trim()).filter(Boolean);
// → the sentences that offer a generic cause (empty = ok)
export function genericCauses(text) {
  return sentences(text).filter(s => GENERIC_CAUSE.test(s) && !CANT_TELL.test(s));
}
export const noGenericCauses = text => genericCauses(text).length === 0;

// WhatsApp warning count (canary fix 6, 31 Dec 2026): only WARNING LINES count — a line that starts with ⚠️ (after any list
// number / bullet / italics). An inline ⚠️ flag inside a table row or a ranked line ("3. FR-X ⚠️ 2 days") is not a warning line.
export const WARNING_LINE = /^\s*(?:\d{1,3}\.\s+|[-•·]\s+)?_?\*?⚠️/u;
export const warningLines = text => String(text ?? '').split('\n').filter(l => WARNING_LINE.test(l)).length;
// the "help" list must offer a "why" question (the why engine): the old quick menu said "Why did X change", the onboarding
// list says "Why did <channel> sales change last week?"
export const menuHasWhy = text => /\bWhy did (?:X|[A-Z][\w&]*(?: [\w&]+)?) (?:sales )?change\b/.test(String(text ?? ''));
