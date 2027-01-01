// Personal preferences (#30, 31 Dec 2026; NAVAI_PREFS=1 only — off: nothing here runs).
// What a person can set by saying it: a default channel ("always show D2C", "default channel amazon"), the reply language
// ("reply in hinglish" / "english please") and the answer length ("short answers" / "full answers"). "forget my preferences" /
// "reset preferences" clears them; "my preferences" shows them.
// STORAGE: table public.navai_user_prefs (docs/sql/navai_user_prefs.sql — proposed, NOT applied). Until that table exists
// AND a writer is wired, nothing is stored: a preference statement gets a plain "can't save yet" reply, and no answer changes.
// The connector's Supabase helpers are read-only (BEGIN READ ONLY); the writer is a separate dependency on purpose.
import { CHANNEL_LABEL } from './channels.js';

export const prefsOn = (env = process.env) => env.NAVAI_PREFS === '1';
const CH = { d2c: 'd2c', website: 'd2c', shopify: 'd2c', myfrido: 'd2c', amazon: 'amazon', amz: 'amazon', flipkart: 'flipkart', fk: 'flipkart', myntra: 'myntra', blinkit: 'blinkit', zepto: 'zepto', instamart: 'instamart', 'all channels': 'all', all: 'all' };
const CH_WORDS = Object.keys(CH).sort((a, b) => b.length - a.length).join('|');

// a whole message that sets / clears / shows preferences → { action: 'set' | 'clear' | 'show', patch } | null
export function parsePrefs(text) {
  const t = String(text || '').trim().toLowerCase().replace(/[.!]+$/, '');
  if (/^(?:forget|reset|clear|delete|remove)\s+(?:all\s+)?(?:my\s+)?(?:preferences|prefs|settings|defaults?)$/.test(t)) return { action: 'clear', patch: {} };
  if (/^(?:show\s+|what are\s+)?(?:my\s+)(?:preferences|prefs|settings|defaults?)\??$/.test(t)) return { action: 'show', patch: {} };
  const patch = {};
  let m = t.match(new RegExp(`^(?:please\\s+)?(?:always\\s+(?:show|use|give(?:\\s+me)?)\\s+|default\\s+(?:channel\\s+)?(?:to\\s+|is\\s+|=\\s*)?|set\\s+(?:my\\s+)?default\\s+(?:channel\\s+)?(?:to\\s+)?|by default\\s+(?:show\\s+)?|mera default(?:\\s+channel)?\\s+)(${CH_WORDS})(?:\\s+(?:by default|only|numbers|data|channel|from now on|rakho|kar do))*$`));
  if (m) patch.channel = CH[m[1]];
  if (/^(?:please\s+)?(?:reply|answer|talk|baat karo|jawab do)\s+(?:in|me|mein)\s+hinglish(?:\s+(?:from now on|always|please))?$|^hinglish (?:mein|me) (?:jawab|baat) (?:do|karo)$/.test(t)) patch.language = 'hinglish';
  if (/^(?:please\s+)?(?:reply|answer)\s+in\s+english(?:\s+(?:from now on|always|please))?$|^english please$/.test(t)) patch.language = 'english';
  if (/^(?:always\s+|please\s+)?(?:keep\s+(?:it|answers)\s+(?:short|brief|concise)|(?:short|brief|concise)\s+(?:answers?|replies))(?:\s+(?:please|from now on|always))?$/.test(t)) patch.length = 'short';
  if (/^(?:always\s+|please\s+)?(?:full|detailed|long)\s+(?:answers?|replies)(?:\s+(?:please|from now on|always))?$/.test(t)) patch.length = 'full';
  return Object.keys(patch).length ? { action: 'set', patch } : null;
}

export function describePrefs(p = {}) {
  const out = [];
  if (p.channel) out.push(`default channel ${p.channel === 'all' ? 'all channels' : CHANNEL_LABEL[p.channel] || p.channel}`);
  if (p.language) out.push(`replies in ${p.language === 'hinglish' ? 'Hinglish' : 'English'}`);
  if (p.length) out.push(`${p.length} answers`);
  return out.join(' · ');
}

// apply to a question (pure): a default channel is added only when the question names no channel and asks a sales / P&L
// number (the lanes then show their usual "reply … to change" line); language / length go to the model as one instruction line.
export function applyPrefs(question, prefs, { hasChannel = false, isMoney = false } = {}) {
  if (!prefs) return { question, note: null, instruction: null };
  let q = question, note = null;
  if (prefs.channel && prefs.channel !== 'all' && !hasChannel && isMoney) { q = `${question} on ${CHANNEL_LABEL[prefs.channel] || prefs.channel}`; note = `_Your default: ${CHANNEL_LABEL[prefs.channel] || prefs.channel} · say "all channels" to change_`; }
  const ins = [prefs.language === 'hinglish' ? 'Reply in simple Hinglish (Roman script), numbers and names unchanged.' : null, prefs.length === 'short' ? 'Keep the answer short: the headline and at most 5 rows.' : null].filter(Boolean);
  return { question: q, note, instruction: ins.length ? ins.join(' ') : null };
}

// storage adapter. read(sql, params) = a read-only query (lib/supabase.js queryParams); write(email, prefs|null) = the writer
// (none wired today → nothing is stored). The table is looked up once; missing table = not live.
export function createPrefsStore({ read = null, write = null, now = () => Date.now() } = {}) {
  let live = null, checkedAt = 0;
  const cache = new Map();
  async function tableLive() {
    if (live !== null && now() - checkedAt < 10 * 60e3) return live;
    checkedAt = now();
    try { const r = await read?.(`SELECT to_regclass('public.navai_user_prefs') IS NOT NULL AS ok`, []); live = !!(r?.[0]?.ok); } catch { live = false; }
    return live;
  }
  return {
    async canStore() { return !!write && await tableLive(); },
    async get(email) {
      const e = String(email || '').toLowerCase();
      if (!e || !(await tableLive())) return null;
      if (cache.has(e)) return cache.get(e);
      try { const r = await read(`SELECT channel, language, answer_length FROM public.navai_user_prefs WHERE email = $1`, [e]); const row = r?.[0]; const p = row ? { channel: row.channel || null, language: row.language || null, length: row.answer_length || null } : null; cache.set(e, p); return p; } catch { return null; }
    },
    async set(email, patch) {
      const e = String(email || '').toLowerCase();
      if (!e || !write || !(await tableLive())) return { stored: false };
      const next = patch === null ? null : { ...(await this.get(e)) || {}, ...patch };
      await write(e, next);
      cache.set(e, next);
      return { stored: true, prefs: next };
    },
  };
}
export const PREFS_NOT_YET = 'I can\'t save preferences yet — that switches on once the preferences table is added. For now, name it in the question (e.g. "D2C sales yesterday").';
export const prefsSaved = p => (describePrefs(p) ? `Saved: ${describePrefs(p)}. Say "forget my preferences" to clear them.` : 'Your preferences are cleared.');
