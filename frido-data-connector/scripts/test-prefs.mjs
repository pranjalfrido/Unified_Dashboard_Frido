// Preferences (#30, lib/prefs.js, NAVAI_PREFS=1): parsing, apply (pure), the store storing NOTHING until the table and a
// writer exist, server wiring behind the switch. Offline (fake read / write).
import fs from 'node:fs';
import { parsePrefs, applyPrefs, describePrefs, createPrefsStore, prefsOn, PREFS_NOT_YET } from '../lib/prefs.js';
let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 300)}` : ''}`); } };
const P = parsePrefs;
ok(P('always show D2C')?.patch.channel === 'd2c' && P('default channel amazon')?.patch.channel === 'amazon' && P('set my default to flipkart')?.patch.channel === 'flipkart' && P('mera default d2c rakho')?.patch.channel === 'd2c', '1a default channel phrasings');
ok(P('reply in hinglish')?.patch.language === 'hinglish' && P('english please')?.patch.language === 'english' && P('short answers please')?.patch.length === 'short' && P('full answers')?.patch.length === 'full', '1b language / length');
ok(P('forget my preferences')?.action === 'clear' && P('my preferences')?.action === 'show', '1c clear / show');
for (const q of ['D2C sales yesterday', 'always show D2C sales for last month', 'short', 'amazon?', 'default rate of RTO', 'show my stock', 'reply to customer complaints']) ok(P(q) === null, `1d not a preference: "${q}"`);
const a = applyPrefs('sales yesterday', { channel: 'd2c', language: 'hinglish', length: 'short' }, { hasChannel: false, isMoney: true });
ok(a.question === 'sales yesterday on D2C' && /Your default: D2C/.test(a.note) && /Hinglish/.test(a.instruction) && /short/.test(a.instruction), '2a apply: channel added to a money question with none, instruction line');
ok(applyPrefs('amazon sales', { channel: 'd2c' }, { hasChannel: true, isMoney: true }).question === 'amazon sales' && applyPrefs('PCP stock', { channel: 'd2c' }, { isMoney: false }).question === 'PCP stock' && applyPrefs('x', null).question === 'x', '2b a named channel / stock question / no prefs → unchanged');
ok(describePrefs({ channel: 'all', length: 'short' }) === 'default channel all channels · short answers', '2c description');
// store: no table → nothing stored, nothing read
let writes = 0;
const noTable = createPrefsStore({ read: async () => [{ ok: false }], write: async () => { writes++; } });
ok((await noTable.set('A@x.com', { channel: 'd2c' })).stored === false && writes === 0 && (await noTable.get('a@x.com')) === null, '3a no table → stores nothing, reads nothing');
const noWriter = createPrefsStore({ read: async sql => (/to_regclass/.test(sql) ? [{ ok: true }] : []) });
ok((await noWriter.set('a@x.com', { channel: 'd2c' })).stored === false && !(await noWriter.canStore()), '3b table but no writer (today) → stores nothing');
const db = new Map();
const live = createPrefsStore({ read: async (sql, p) => (/to_regclass/.test(sql) ? [{ ok: true }] : db.has(p[0]) ? [{ channel: db.get(p[0])?.channel, language: db.get(p[0])?.language, answer_length: db.get(p[0])?.length }] : []), write: async (e, v) => { writes++; if (v) db.set(e, v); else db.delete(e); } });
ok((await live.set('A@X.com', { channel: 'd2c' })).stored && db.get('a@x.com').channel === 'd2c' && (await live.set('a@x.com', { length: 'short' })).prefs.channel === 'd2c', '3c once applied + wired: stores, merges, lower-case email');
ok((await live.set('a@x.com', null)).stored && !db.has('a@x.com'), '3d clear');
const failing = createPrefsStore({ read: async () => { throw new Error('relation does not exist'); }, write: async () => {} });
ok((await failing.get('a@x.com')) === null && (await failing.set('a@x.com', { channel: 'd2c' })).stored === false, '3e read error → treated as not live');
// server
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/const prefsStore = prefsOn\(\) \? createPrefsStore\(\{ read: queryParams, write: null \}\) : null;/.test(src), '4a server: read-only lookup, NO writer wired');
ok(/const prefCmd = prefsOn\(\) && prefsStore \?/.test(src) && /PREFS_NOT_YET/.test(src) && !prefsOn({}), '4b handler only with NAVAI_PREFS=1; "can\'t save yet" reply');
ok(!/applyPrefs\(/.test(src), '4c no answer is changed by preferences until storage is live (apply not wired)');
ok(fs.existsSync(new URL('../../docs/sql/navai_user_prefs.sql', import.meta.url)) && /PROPOSED, NOT APPLIED/.test(fs.readFileSync(new URL('../../docs/sql/navai_user_prefs.sql', import.meta.url), 'utf8')), '4d proposed SQL file (not applied)');
ok(PREFS_NOT_YET.includes("can't save"), '4e reply text');
console.log(bad ? `\ntest-prefs: ${bad} of ${n} FAILED` : `\ntest-prefs: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
