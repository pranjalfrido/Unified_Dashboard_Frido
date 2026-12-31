// Analyst's notebook (track C, item 18): knowledge/notebook/*.json + lib/notebook.js. Offline, no model, no network.
//   * flag OFF (default): the knowledge blocks, the load_knowledge tool and its answers are exactly what they were
//   * flag ON (NAVAI_NOTEBOOK=1): load_knowledge serves the notebook; the size budget still holds
//   * accessors: definitionOf / trapsFor / familyOf / notebookSection
//   * the notebook holds no business numbers and agrees with the registry / channels / PULSE_METRICS
import { readFileSync, readdirSync, existsSync } from 'fs';
import { buildKnowledge, buildForTopics, sectionsForTopics, TOPICS } from '../lib/knowledgeSections.js';
import { METRICS, REGISTRY } from '../lib/metricRegistry.js';
import { CHANNEL_IDS } from '../lib/channels.js';
import { definitionOf, trapsFor, familyOf, notebookSection, notebookOn, knowledgeTopics, loadKnowledgeDescription, loadKnowledge, withNotebookPointer, loadNotebook, metricId, NOTEBOOK_POINTER } from '../lib/notebook.js';

let bad = 0; const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' -> ' + x : ''}`); if (!c) bad++; };
const rd = f => readFileSync(new URL('../knowledge/' + f, import.meta.url), 'utf8');
const files = { claude: rd('CLAUDE.md'), map: rd('ENDPOINT_MAP.md'), playbook: rd('PULSE_PLAYBOOK.md'), metrics: rd('PULSE_METRICS.md') };
const OFF = {}, OFF0 = { NAVAI_NOTEBOOK: '0' }, ON = { NAVAI_NOTEBOOK: '1' };
const QS = ['What was D2C gross revenue from 1 to 28 Oct 2026?', 'Compare Delhivery vs Bluedart delivery rate, Sep 2026', 'What is the total inventory value right now?', 'Plan 40 days for FR-OPC-L1', 'CM2 of D2C last month', 'hello there', 'why did Myntra slow in Nov'];

// ── 1. flag off: nothing changes ──
check('flag is off by default and for any value but "1"', !notebookOn(OFF) && !notebookOn(OFF0) && !notebookOn({ NAVAI_NOTEBOOK: 'true' }) && notebookOn(ON));
check('flag off: the knowledge object is the SAME object for every question (system blocks unchanged)', QS.every(q => { const kb = buildKnowledge(files, [q]); return withNotebookPointer(kb, OFF) === kb && withNotebookPointer(kb, OFF0) === kb; }));
// the system blocks exactly as server.js builds them (head text + selected + dates), with and without the hook, flag off
const blocks = (kb) => [{ type: 'text', text: `HEAD\n\n${kb.always}\n\nRULES` }, ...(kb.selected ? [{ type: 'text', text: kb.selected }] : [])];
check('flag off: built system blocks are byte-identical with and without the notebook hook', QS.every(q => JSON.stringify(blocks(withNotebookPointer(buildKnowledge(files, [q]), OFF))) === JSON.stringify(blocks(buildKnowledge(files, [q])))));
const DESC = 'Load the knowledge sections for a topic that the prompt says was left out (see "Knowledge not loaded"). Topics: ' + TOPICS.join(', ') + '. Returns the locked SQL / formulas for that topic. Not data: call it only when you need a formula or SQL that is not in your instructions.';
const tool = env => ({ name: 'load_knowledge', description: loadKnowledgeDescription(DESC, env), input_schema: { type: 'object', properties: { topics: { type: 'array', items: { type: 'string', enum: knowledgeTopics(TOPICS, env) } } }, required: ['topics'] } });
const ORIGINAL_TOOL = { name: 'load_knowledge', description: DESC, input_schema: { type: 'object', properties: { topics: { type: 'array', items: { type: 'string', enum: TOPICS } } }, required: ['topics'] } };
check('flag off: the load_knowledge tool definition is identical to the original', JSON.stringify(tool(OFF)) === JSON.stringify(ORIGINAL_TOOL) && knowledgeTopics(TOPICS, OFF) === TOPICS);
check('flag off: load_knowledge answers exactly as before (every topic, pairs, unknown, empty, "notebook")', [...TOPICS.map(t => [t]), ['sales', 'pnl'], ['nope'], [], undefined, ['notebook']].every(t => loadKnowledge(files, t, OFF) === sectionsForTopics(files, t)));
// server.js goes through these hooks and nothing else adds the notebook
{
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  check('server.js: knowledge = withNotebookPointer(buildKnowledge(...)) (the only buildKnowledge call)', (src.match(/buildKnowledge\(/g) || []).length === 1 && /const kb = withNotebookPointer\(buildKnowledge\(KNOWLEDGE_FILES, userTexts\)\);/.test(src));
  check('server.js: load_knowledge runs loadKnowledge and its tool uses the hooks', /text: loadKnowledge\(KNOWLEDGE_FILES, block\.input\?\.topics\)/.test(src) && /description: loadKnowledgeDescription\(/.test(src) && /enum: knowledgeTopics\(TOPICS\)/.test(src) && !/sectionsForTopics\(KNOWLEDGE_FILES/.test(src));
  check('server.js: no other notebook reference (no direct notebookSection in a prompt)', !/notebookSection|knowledge\/notebook|NAVAI_NOTEBOOK/.test(src.replace(/^import .*lib\/notebook\.js.*$/m, '')));
}

// ── 2. flag on ──
{
  const all = buildForTopics(files, TOPICS);
  const size = k => (k.always + k.selected).length;
  const rev = withNotebookPointer(buildKnowledge(files, [QS[0]]), ON), inv = withNotebookPointer(buildKnowledge(files, [QS[2]]), ON);
  check('flag on: one pointer line is added to the selected block (always block untouched)', rev.selected.endsWith(NOTEBOOK_POINTER) && rev.always === buildKnowledge(files, [QS[0]]).always);
  check('flag on: a one-topic question still sends at most 70% of everything (budget of test-knowledge-sections)', size(rev) <= size(all) * 0.70 && size(inv) <= size(all) * 0.70, `${Math.round(size(rev) / size(all) * 100)}% / ${Math.round(size(inv) / size(all) * 100)}%`);
  check('flag on: tool lists "notebook" and says what it is', tool(ON).input_schema.properties.topics.items.enum.includes('notebook') && /analyst's notebook/.test(tool(ON).description));
  const nbOnly = loadKnowledge(files, ['notebook'], ON);
  check('flag on: load_knowledge(["notebook"]) = the whole notebook', /Analyst notebook — all topics/.test(nbOnly) && /Data traps/.test(nbOnly) && /Product families/.test(nbOnly));
  const pnl = loadKnowledge(files, ['pnl', 'notebook'], ON);
  check('flag on: load_knowledge(["pnl","notebook"]) = the pnl sections + the pnl notebook', pnl.startsWith(sectionsForTopics(files, ['pnl'])) && /Analyst notebook — pnl/.test(pnl) && /COGS carried forward/.test(pnl));
  check('flag on: a normal topic gets its notebook part too; an unknown topic answers as before', /Analyst notebook — logistics/.test(loadKnowledge(files, ['logistics'], ON)) && loadKnowledge(files, ['nope'], ON) === sectionsForTopics(files, ['nope']));
}

// ── 3. accessors ──
{
  const cm2 = definitionOf('cm2');
  check('definitionOf(cm2): definition + registry sources (P&L pages)', /CM1 − ad spend/.test(cm2.definition) && cm2.sources.some(s => /P&L/.test(s.page)) && cm2.sources.length === REGISTRY.filter(r => r.metric === 'cm2').length);
  check('definitionOf takes phrases: "contribution margin 2" → cm2, "return on ad spend" → roas, "days of cover" → doi', definitionOf('contribution margin 2')?.id === 'cm2' && definitionOf('return on ad spend')?.id === 'roas' && definitionOf('days of cover')?.id === 'doi');
  check('definitionOf: unknown → null; traps attached', definitionOf('weather') === null && definitionOf('cogs').traps.some(t => t.id === 'cogs_carried_forward'));
  check('metricId prefers the longest phrase ("gross revenue ex gst" → gross_revenue_ex_gst)', metricId('gross revenue ex gst') === 'gross_revenue_ex_gst');
  const ids = x => trapsFor(x).map(t => t.id);
  check('trapsFor(amazon): partial posting + quantity-0 rows + VC units', ['amazon_partial_posting', 'amazon_qty_zero_rows', 'orders_are_units_vc_qc'].every(t => ids('amazon').includes(t)), ids('amazon').join(','));
  check('trapsFor(fk) / (myntra): late posting; myntra also the channel gaps', ids('fk').includes('late_posting_fk_myntra') && ids('myntra').includes('myntra_cred_firstcry_gaps') && ids('Myntra').includes('late_posting_fk_myntra'));
  check('trapsFor(cred) / (firstcry): channel gaps; (mobility) → the D2C traps', ids('cred').includes('myntra_cred_firstcry_gaps') && ids('firstcry').includes('snd_missing_channels') && ids('mobility').includes('myfrido_vs_mobility') && ids('mobility').includes('mobility_word'));
  check('trapsFor(net revenue): provisional 15 days, full cancellation, GST basis', ['net_provisional_15d', 'cancellation_full', 'gst_basis'].every(t => ids('net revenue').includes(t)));
  check('trapsFor(rto): the two meanings; unknown → []', ids('rto').includes('rto_two_meanings') && trapsFor('weather').length === 0);
  const fam = x => familyOf(x)?.family || null;
  check('familyOf: PCP / pc pro / posture pro → Posture Corrector Pro', ['PCP', 'pc pro', 'posture pro'].every(x => fam(x) === 'Posture Corrector Pro'));
  check('familyOf: OPC, FR-OPC-M1, "Orthotics Posture Corrector" → Posture Corrector; the Pro sub-category → PCP', fam('OPC') === 'Posture Corrector' && fam('FR-OPC-M1') === 'Posture Corrector' && fam('Orthotics Posture Corrector') === 'Posture Corrector' && fam('Orthotics Posture Corrector Pro') === 'Posture Corrector Pro');
  check('familyOf: "Ultimate Pro Posture Corrector" (a cushion) is neither posture family', fam('Ultimate Pro Posture Corrector') === null);
  check('familyOf: chappal / sleeper → Slippers; CCS → Cloud Comfort Arch Support Slippers; insol → Insoles; nasal strip pro → Nasal Strip Pro', fam('chappal') === 'Slippers' && fam('sleeper') === 'Slippers' && fam('CCS') === 'Cloud Comfort Arch Support Slippers' && fam('insol') === 'Insoles' && fam('nasal strip pro') === 'Nasal Strip Pro' && fam('Nasal Strips') === 'Nasal Strips');
  check('familyOf: sub-category names → families (Dual Gel Insoles, Cloud Comfort Arch Support Slippers Combo)', fam('Dual Gel Insoles') === 'Insoles' && fam('Cloud Comfort Arch support Slippers Combo') === 'Cloud Comfort Arch Support Slippers' && fam('Travel Wheelchair') === 'Wheelchairs' && fam('xyz') === null);
  check('notebookSection: every topic, families and all give text; unknown → null', [...TOPICS, 'families', 'all'].every(t => (notebookSection(t) || '').length > 50) && notebookSection('nope') === null);
  check('notebookSection(sales): sales metrics, posting traps, families, the calendar by name', /Gross revenue/.test(notebookSection('sales')) && /Flipkart and Myntra post/.test(notebookSection('sales')) && /PCP/.test(notebookSection('sales')) && /business_calendar\.json/.test(notebookSection('sales')));
  check('notebookSection(oos) / (plan) carry the inventory metrics and traps', /DOI/.test(notebookSection('oos')) && /Avg daily sale has several windows/.test(notebookSection('plan')));
}

// ── 4. integrity: agrees with the registry, channels, topics; no numbers; no secrets ──
{
  const nb = loadNotebook();
  const trapIds = new Set(nb.traps.map(t => t.id));
  check('every registry metric has a notebook definition with a topic in TOPICS', Object.keys(METRICS).every(id => nb.metrics[id]?.definition && TOPICS.includes(nb.metrics[id].topic)), Object.keys(METRICS).filter(id => !nb.metrics[id]?.definition).join(','));
  check('no notebook metric outside the registry', Object.keys(nb.metrics).every(id => METRICS[id]));
  check('every trap a metric names exists; trap ids unique', Object.values(nb.metrics).every(m => (m.traps || []).every(t => trapIds.has(t))) && trapIds.size === nb.traps.length);
  check('traps: metrics are registry ids, channels are channel ids, topics are knowledge topics', nb.traps.every(t => t.metrics.every(m => METRICS[m]) && t.channels.every(c => CHANNEL_IDS.includes(c)) && t.topics.length && t.topics.every(x => TOPICS.includes(x))), nb.traps.filter(t => !(t.metrics.every(m => METRICS[m]) && t.channels.every(c => CHANNEL_IDS.includes(c)))).map(t => t.id).join(','));
  check('families: name, category, nicknames, words; nicknames unique across families', nb.families.every(f => f.family && f.category && f.nicknames.length && f.words.length) && new Set(nb.families.flatMap(f => f.nicknames.map(k => k.toLowerCase()))).size === nb.families.flatMap(f => f.nicknames).length);
  const dir = new URL('../knowledge/notebook/', import.meta.url);
  const texts = readdirSync(dir).map(f => [f, readFileSync(new URL(f, dir), 'utf8')]);
  const NUM = /₹\s*\d|\d[\d,.]*\s*(?:[Cc]r|[Cc]rore|[Ll]akh|[Ll]ac)\b|\b\d[\d,.]*\s+L\b|\b\d+\.\d+\s*L\b|\$\s*\d/;
  check('no business numbers in the notebook (no ₹ amount, Cr / lakh / L amount, $ amount)', texts.every(([, t]) => !NUM.test(t)), texts.filter(([, t]) => NUM.test(t)).map(([f, t]) => `${f}: ${NUM.exec(t)[0]}`).join('; '));
  check('no notebook section text carries a number of that kind either', [...TOPICS, 'all'].every(t => !NUM.test(notebookSection(t))));
  check('no email, phone or key in the notebook', texts.every(([, t]) => !/[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z]/i.test(t) && !/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/.test(t) && !/sk-ant|api[_-]?key\s*[:=]|private_key/i.test(t)));
  check('the business calendar is not copied into the notebook (track A owns knowledge/business_calendar.json)', !texts.some(([f]) => /calendar/i.test(f)));
  const PM = files.metrics;
  check('agrees with PULSE_METRICS on CM1, COGS carry-forward, NDR, DOI bands', /CM1 = net revenue − COGS − SnD/.test(PM) && /CM1 = net revenue − COGS − S&D/.test(nb.metrics.cm1.definition)
    && /carried forward from the last uploaded month/.test(PM) && /carried forward from the last uploaded month/.test(nb.metrics.cogs.definition)
    && /NDR % = NDR ÷ shipments with ≥ 1 attempt/.test(PM) && /NDR ÷ shipments with at least one attempt/.test(nb.metrics.ndr_pct.definition)
    && /Critical ≤ 2, Low ≤ 15, Sufficient ≤ 45, Excess > 45/.test(PM) && /Critical ≤ 2, Low ≤ 15, Sufficient ≤ 45, Excess > 45/.test(nb.metrics.doi.definition));
  check('README states the rules (no numbers, never contradict, calendar by name)', existsSync(new URL('README.md', dir)) && /no business numbers/i.test(readFileSync(new URL('README.md', dir), 'utf8')));
}
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
