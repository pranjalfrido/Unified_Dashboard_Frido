// Analyst's notebook (track C, item 18, 31 Dec 2026): knowledge the agent can consult — metric definitions (pointing at
// lib/metricRegistry.js for the page / source / formula, and at PULSE_METRICS for the wording), data traps, and product
// families with their nicknames. Files: knowledge/notebook/{metrics,traps,families}.json (see the README there).
//
// Pure accessors (no network; the JSON files are read once, or passed in for tests):
//   definitionOf(metric)       metric id or a phrase ("cm2", "contribution margin 2") → { id, label, unit, topic, definition, ref, sources, traps } | null
//   trapsFor(metricOrChannel)  metric id / phrase, or a channel id / word ("amazon", "fk") → [trap]
//   familyOf(name)             a nickname, product word or sub-category name ("PCP", "Orthotics Posture Corrector Pro") → family | null
//   notebookSection(topic)     markdown for a knowledge topic (sales, returns, logistics, inventory, oos, plan, pnl), 'families' or 'all' | null
//
// Flagged hook — OFF unless NAVAI_NOTEBOOK=1. With the flag off every hook returns its input unchanged (same object / same
// text), so the system prompt, the tool list and load_knowledge's answers are byte-for-byte what they were
// (scripts/test-notebook.mjs proves it). With the flag on:
//   * load_knowledge accepts the extra topic "notebook" and adds the notebook part of each requested topic to its answer;
//   * the topic-selected knowledge block gets one short pointer line (the size budget of test-knowledge-sections still holds).
// The notebook holds definitions and rules only — never a business number — so it is safe for every user (tab-restricted
// numbers stay behind the page-access checks).
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { METRICS, REGISTRY } from './metricRegistry.js';
import { CHANNEL_DEFS } from './channels.js';
import { sectionsForTopics, TOPICS } from './knowledgeSections.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'knowledge', 'notebook');
let cached = null;
export function loadNotebook(dir = DIR) {
  const rd = f => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  return { metrics: rd('metrics.json').metrics, traps: rd('traps.json').traps, families: rd('families.json').families };
}
const nbOf = nb => nb || (cached ||= loadNotebook());

export const NOTEBOOK_TOPIC = 'notebook';
export const notebookOn = (env = process.env) => env?.NAVAI_NOTEBOOK === '1';

const low = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const singular = w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const tokens = s => low(s).replace(/[^a-z0-9& ]+/g, ' ').split(' ').filter(Boolean).map(singular);

// metric id from an id or a phrase (the registry's own words; the longest match wins, as lib/intent.js does)
export function metricId(x) {
  const s = low(x);
  if (!s) return null;
  if (METRICS[s]) return s;
  let best = null;
  for (const [id, m] of Object.entries(METRICS)) {
    const hit = new RegExp(`(?<![\\w-])(?:${m.words})(?![\\w])`, 'i').exec(s);
    if (hit && (!best || hit[0].length > best.len)) best = { id, len: hit[0].length };
  }
  return best?.id || null;
}
export function channelId(x) {
  const s = low(x);
  if (!s) return null;
  const def = CHANNEL_DEFS.find(c => c.id === s) || CHANNEL_DEFS.find(c => c.words.test(s));
  if (def) return def.id;
  if (/\b(?:fk|flip kart)\b/.test(s)) return 'flipkart';
  if (/\b(?:amzn|amz)\b/.test(s)) return 'amazon';
  if (/\bmobility\b/.test(s)) return 'd2c';
  return null;
}

export function definitionOf(metric, nb) {
  const id = metricId(metric);
  if (!id) return null;
  const n = nbOf(nb), e = n.metrics[id] || {}, m = METRICS[id];
  const sources = REGISTRY.filter(r => r.metric === id).map(r => ({ level: r.level, periods: r.periods, page: r.page, formula: r.formula, source: r.source }));
  const traps = (e.traps || []).map(t => n.traps.find(x => x.id === t)).filter(Boolean);
  return { id, label: m.label, unit: m.unit, family: m.family, topic: e.topic || null, definition: e.definition || null, ref: e.ref || null, sources, traps };
}

export function trapsFor(x, nb) {
  const n = nbOf(nb);
  const ch = channelId(x);
  const id = ch ? null : metricId(x);
  if (!ch && !id) return [];
  return n.traps.filter(t => ch ? t.channels.includes(ch) : (t.metrics.includes(id) || (n.metrics[id]?.traps || []).includes(t.id)));
}

export function familyOf(name, nb) {
  const n = nbOf(nb), s = low(name);
  if (!s) return null;
  const exact = n.families.find(f => f.nicknames.some(k => low(k) === s) || low(f.family) === s);
  if (exact) return exact;
  const code = /^fr-([a-z0-9]+)-/i.exec(s)?.[1]?.toUpperCase();
  if (code) { const byCode = n.families.find(f => (f.codes || []).includes(code)); if (byCode) return byCode; }
  const tk = new Set(tokens(s));
  const fits = n.families.filter(f => f.words.every(w => tk.has(singular(w))) && !(f.not || []).some(w => tk.has(singular(w))));
  return fits.sort((a, b) => b.words.length - a.words.length)[0] || null;
}

// ── the notebook as text, per knowledge topic ──
const TOPIC_OF_FAMILY = { sales: 'sales', pnl: 'pnl', cost: 'pnl', customers: 'pnl', returns: 'returns', logistics: 'logistics', inventory: 'inventory' };
const topicOfMetric = (id, n) => n.metrics[id]?.topic || TOPIC_OF_FAMILY[METRICS[id]?.family] || null;
const pageOf = id => [...new Set(REGISTRY.filter(r => r.metric === id).map(r => r.page))].slice(0, 3).join('; ');
function familiesText(n) {
  return ['### Product families and nicknames (business names; the product match in code decides what a question names)',
    ...n.families.map(f => `- **${f.family}** (${f.category})${f.nicknames.length ? ` — said as: ${f.nicknames.join(', ')}` : ''}${f.codes?.length ? ` · SKU codes FR-${f.codes.join('-*, FR-')}-*` : ''}${f.note ? ` · ${f.note}` : ''}`)].join('\n');
}
export function notebookSection(topic, nb) {
  const n = nbOf(nb), t = low(topic);
  const want = t === 'all' ? [...TOPICS] : TOPICS.includes(t) ? [t] : t === 'families' ? [] : null;
  if (!want) return null;
  const out = [`## Analyst notebook — ${t === 'all' ? 'all topics' : t} (definitions and data traps; no numbers: read numbers from the tools)`];
  // oos / plan share the inventory metrics
  const metricTopics = new Set(want.flatMap(x => (x === 'oos' || x === 'plan' ? ['inventory'] : [x])));
  const ms = Object.keys(METRICS).filter(id => metricTopics.has(topicOfMetric(id, n)) && n.metrics[id]?.definition);
  if (ms.length) {
    out.push('### Metrics');
    for (const id of ms) out.push(`- **${METRICS[id].label}** (${id}): ${n.metrics[id].definition}${pageOf(id) ? ` Page: ${pageOf(id)}.` : ''} [${n.metrics[id].ref}]`);
  }
  const traps = n.traps.filter(x => x.topics.some(y => want.includes(y)));
  if (traps.length) {
    out.push('### Data traps');
    for (const x of traps) out.push(`- **${x.title}**${x.channels.length ? ` (${x.channels.join(', ')})` : ''}: ${x.rule}`);
  }
  if (t === 'all' || t === 'families' || t === 'sales' || t === 'inventory') out.push(familiesText(n));
  if (want.includes('sales')) out.push('Business calendar (sale events, festivals): knowledge/business_calendar.json, where present.');
  return out.join('\n');
}

// ── flagged hooks (server.js) ──
// load_knowledge's topic list: + "notebook" with the flag on
export const knowledgeTopics = (topics = TOPICS, env = process.env) => notebookOn(env) ? [...topics, NOTEBOOK_TOPIC] : topics;
export const loadKnowledgeDescription = (desc, env = process.env) => notebookOn(env)
  ? `${desc} Topic "notebook" returns the analyst's notebook (metric definitions, data traps such as late posting / GST basis / carried-forward COGS, product nicknames) for the other topics asked, or all of it.`
  : desc;
// load_knowledge's answer
export function loadKnowledge(files, topics, env = process.env, nb) {
  if (!notebookOn(env)) return sectionsForTopics(files, topics);
  const asked = (topics || []).filter(t => TOPICS.includes(t));
  const wantsNb = (topics || []).includes(NOTEBOOK_TOPIC);
  if (!asked.length && !wantsNb) return sectionsForTopics(files, topics);
  const parts = [];
  if (asked.length) parts.push(sectionsForTopics(files, asked));
  if (wantsNb && !asked.length) parts.push(notebookSection('all', nb));
  else parts.push(...asked.map(t => notebookSection(t, nb)).filter(Boolean));
  return parts.join('\n\n');
}
// the topic-selected knowledge block: one pointer line with the flag on (same object back with the flag off)
export const NOTEBOOK_POINTER = 'Analyst notebook (definitions, data traps, product nicknames): load_knowledge topic "notebook".';
export function withNotebookPointer(kb, env = process.env) {
  if (!notebookOn(env)) return kb;
  return { ...kb, selected: [kb.selected, NOTEBOOK_POINTER].filter(Boolean).join('\n\n') };
}
