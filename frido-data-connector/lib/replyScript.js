// Reply script (Batch A item 5, 24 Dec 2026): Hinglish typed in Roman letters ("kal ki sales") is answered in Roman
// Hinglish / English, never in Devanagari; Devanagari only when the user writes Devanagari. The prompt says so (PULSE_PLAYBOOK
// section 4); this is the code check behind it: an answer with Devanagari to a question without it is rewritten once in Roman
// script by a small model call that keeps every number, table and line. If the rewrite fails or changes a number, the
// Devanagari letters are removed from the original instead (numbers and tables are never touched).
import { hasDevanagari } from './questionNormalize.js';
export { hasDevanagari };

export const needsRomanRewrite = (question, answer) => !!answer && hasDevanagari(answer) && !hasDevanagari(question);

const numbersOf = s => (String(s).match(/\d[\d,.]*/g) || []).map(n => n.replace(/,/g, '')).sort().join('|');

// Last resort: drop Devanagari words (their meaning is lost, but no number is changed and no Devanagari reaches the user).
export function stripDevanagari(text) {
  return String(text).replace(/[\u0900-\u097F]+(?:[\s\u0964\u0965]+[\u0900-\u097F]+)*/g, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:])/g, '$1').replace(/^[ \t]+/gm, '');
}

// → { text, how: 'rewrite' | 'strip' | 'kept' }
export async function romanScript({ anthropic, model, text, timeoutMs = 8000 }) {
  try {
    const call = anthropic.messages.create({
      model, max_tokens: 4000,
      system: 'Rewrite the user\'s text so it contains no Devanagari letters: write those parts in English (or Hinglish in Roman letters). Keep every number, ₹ amount, %, date, markdown table, heading, bold mark and line break exactly as it is. Output only the rewritten text.',
      messages: [{ role: 'user', content: text }],
    });
    const r = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs))]);
    const out = (r?.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
    if (out && !hasDevanagari(out) && numbersOf(out) === numbersOf(text)) return { text: out, how: 'rewrite', usage: r.usage };
  } catch { /* fall through */ }
  const s = stripDevanagari(text);
  return { text: s, how: hasDevanagari(s) ? 'kept' : 'strip' };
}
