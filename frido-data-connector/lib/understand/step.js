// Understanding layer, the one step /chat runs (phase 1, 31 Dec 2026), only with NAVAI_UNDERSTAND=1 and only AFTER every
// existing lane (allocation, windows, product sales, purchase / unit cost, lookups, top lists, P&L lane, fast lane) has
// declined, so nothing that answers today changes. It returns one of:
//   { reply: { text, waText, kind } }   a non-data reply (greeting / thanks / help menu / unclear / abusive) or ONE clarifying question
//   { refuse: { text, areas } }         the reading names a metric from a tab the person cannot open (normalised Hindi / typos)
//   { line }                            "Reading this as: …" for the agent's answer (medium confidence / defaults applied)
//   {}                                  nothing to add
// plus { reading, ai } for logging. Never throws (errors → {}).
import { understand, clarifyText } from './index.js';
import { nonDataReply } from './replies.js';
import { aiEnabled, needsAi, aiRead, mergeAi, AI_MAX_INR } from './aiReader.js';
import { learn } from './learn.js';
import { gateQuestion } from '../permGate.js';
import { analystTask } from '../analyst/engine.js';

// An analysis question about a family ("is slipper demand seasonal?", "which channel grew fastest for insoles") uses the whole
// family (the analyst lists the products covered in one line): the "which one?" question is dropped. A family the matcher could
// not find (didYouMean) still asks.
export function dropFamilyClarify(reading, text) {
  if (reading?.clarify?.field !== 'products' || !reading.families?.length || reading.didYouMean?.length) return reading;
  if (!analystTask(text)) return reading;
  reading.clarify = null;
  return reading;
}

export const understandOn = (env = process.env) => env.NAVAI_UNDERSTAND === '1';

export async function understandStep(text, { user, history = [], priorText = null, names = null, catalog = null, now, client = null, model, products = [], channel, env = process.env, write } = {}) {
  try {
    const priorReading = priorText ? understand(priorText, { now, names, catalog }) : null;
    let reading = understand(text, { now, history, names, catalog, priorReading });
    let ai = null;
    if (aiEnabled(env) && client && needsAi(reading)) {
      ai = await aiRead(text, { client, model, products });
      if (ai.ok && ai.costInr <= AI_MAX_INR * 2) reading = mergeAi(reading, ai);
    }
    dropFamilyClarify(reading, text);
    learn(reading, { user, channel, ai }, write);
    const out = { reading, ai };
    if (reading.nonData && reading.nonData !== 'empty') { out.reply = { ...nonDataReply(reading.nonData, user, { language: reading.language }), kind: reading.nonData }; return out; }
    // the gate on the normalised text (Devanagari / typos / short forms): the existing gate has already run on the raw text
    const g = reading.norm && reading.norm !== String(text).toLowerCase() ? gateQuestion(user, reading.norm, null) : null;
    if (g) { out.refuse = g; return out; }
    if (reading.clarify) { const t = clarifyText(reading.clarify); out.reply = { text: t, waText: t, kind: 'clarify' }; return out; }
    if (reading.readingLine) out.line = reading.readingLine;
    return out;
  } catch { return {}; }
}

// prefix the "Reading this as" line (once) to an answer
export const withReadingLine = (text, line) => (!line || typeof text !== 'string' || text.startsWith(line) ? text : `_${line}_\n\n${text}`);
