// Lane text (fix 31 Dec 2026, NAVAI_UNDERSTAND=1): Devanagari and Hinglish sales questions reach the SAME lanes as English.
// "पिछले महीने अमेज़न पर नेज़ल स्ट्रिप की बिक्री" → "pichhle mahine amazon par nasal strip ki sales" (the date resolver,
// product matcher and intent parser already read Roman Hinglish; only the sales words were missing). Codes / ids are never
// altered (normalize keeps them). Returns the text unchanged when there is nothing to rewrite.
import { normalize } from './normalize.js';

const DEVANAGARI = /[\u0900-\u097F]/;
// Hinglish sales words → the English words the lanes know
const WORDS = [
  [/\bkitn[aie]\s+(?:bika|biki|bike|bikaa|becha|bechi|beche|sold)\b/gi, 'units sold'],
  [/\b(?:bikri|bikree|bikaai|bikayi)\b/gi, 'sales'],
  [/\b(?:bika|biki|bike|bikaa)\b/gi, 'sold'],
];

export function laneText(raw) {
  const src = String(raw ?? '');
  let t = DEVANAGARI.test(src) ? normalize(src).text : src;
  for (const [re, to] of WORDS) t = t.replace(re, to);
  t = t.replace(/\s{2,}/g, ' ').trim();
  return { text: t, changed: t !== src.trim() };
}
