// Cause 1 (rest), NAVAI_AGENT2: return-reason questions say which channels have reasons in the data, instead of a bare
// "not available". Facts from knowledge/ENDPOINT_MAP.md (Return Analysis `returnReasons` / `exchangeReasons`, D2C only;
// Amazon reasons per return in the order card from the Amazon seller returns reports; no reason field for the others).
import { CHANNEL_WORDS, channelLabel } from './channels.js';
import { normalizeText } from './normalize.js';

// how each channel's return reasons exist in the data NavAI reads
export const REASON_COVERAGE = {
  d2c: { kind: 'summary', where: 'Sales → D2C Return Analysis (return and exchange reasons for any period, with the previous period)' },
  amazon: { kind: 'per_order', where: 'the order card: each Amazon return carries its reason from the Amazon seller returns reports (ask with the order id); there is no period summary by reason' },
};
const NONE_NOTE = 'no return reason is recorded in the data for this channel (the marketplace does not send one)';

const REASON_Q = /\b(?:return|returns|returned|rto|exchange|exchanges)\b[\w\s]{0,20}\breasons?\b|\breasons?\b[\w\s]{0,20}\b(?:for|of|behind)\b[\w\s]{0,12}\b(?:returns?|returned|exchanges?)\b|\bwhy\b[\w\s]{0,20}\b(?:customers?|people|buyers?)\b[\w\s]{0,12}\breturn(?:ing|ed)?\b|\breturn\s+kyu\b|\bkyu\b[\w\s]{0,12}\breturn\b/i;
export const isReturnReasonQ = text => REASON_Q.test(normalizeText(String(text || '')));

function channelsIn(text) {
  const t = normalizeText(String(text || '')).toLowerCase();
  return CHANNEL_WORDS.filter(([, re]) => re.test(t)).map(([id]) => id);
}

// The coverage lines, one per channel kind (used by the note and the code answer)
export function coverageLines() {
  return [
    `- D2C: ${REASON_COVERAGE.d2c.where}.`,
    `- Amazon: ${REASON_COVERAGE.amazon.where}.`,
    '- Flipkart, Myntra, CRED, FirstCry, Blinkit, Zepto, Instamart, EBO and the other channels: no return reason is recorded in the data.',
  ];
}

// Note for the agent (no numbers): D2C or no channel named. null when the question is not about return reasons.
export function returnReasonNote(text) {
  if (!isReturnReasonQ(text)) return null;
  return ['RETURN REASONS — WHAT THE DATA HAS (never answer "not available" for return reasons; say which channels are covered):', ...coverageLines(),
    'For D2C read return-analysis (`returnReasons`, `exchangeReasons`, with `prevReturnReasons` for the previous period). For a channel without reasons, say so in those words and offer the D2C reasons or that channel\'s Return %.'].join('\n');
}

// Code answer for a named channel that has no period summary of reasons (every channel but D2C). null = not this case.
export function returnReasonAnswer(text) {
  if (!isReturnReasonQ(text)) return null;
  const chans = channelsIn(text);
  if (chans.length !== 1 || chans[0] === 'd2c') return null;
  const ch = chans[0], name = channelLabel(ch), cov = REASON_COVERAGE[ch];
  const head = cov
    ? `**${name} return reasons: per return only, no period summary.** Each ${name} return carries its reason in the order card (from the ${name} seller returns reports): ask with the order id.`
    : `**${name} return reasons: not recorded in the data** — ${NONE_NOTE}.`;
  const text2 = [head, '', 'Where return reasons exist:', ...coverageLines(), '',
    `Ask "D2C return reasons last month" for the reason split, or "${name} returns % last month" for ${name}'s return rate.`].join('\n');
  return { ok: true, text: text2, channel: ch, kind: cov ? cov.kind : 'none' };
}
