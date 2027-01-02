// Hotfix 2 Jan 2027, item 3 (NAVAI_HOTFIX_LISTS=1; off = WhatsApp exactly as before): a table with more than 25 rows or more than
// 6 columns is sent as a short summary (headline, top 5 rows, the insight + action lines) plus a 24 h Excel link to every row;
// tables of ≤ 25 rows and ≤ 6 columns are sent in full (2–3 messages, no "reply more"). The dashboard keeps the full table.
// Golden chat: "Last months top 20 loss making products in d2c" → "gve me full list" (70 loss rows, detail columns), on the
// December 2026 D2C fixture. Offline: fake Meta, fake P&L summary, no BigQuery.
import fs from 'node:fs';
import { createWhatsApp } from '../lib/whatsapp.js';
import { createLinkStore } from '../lib/excelLink.js';
import { personFrom } from '../lib/waAccess.js';
import { lossListAnswer } from '../lib/lossList.js';
import { parseIntent } from '../lib/intent.js';
import { bigTable, bigSummary, fullMessages, toWhatsApp, BIG_ROWS, BIG_COLS } from '../lib/waFormat.js';
import { hotfixOn } from '../lib/hotfix.js';

let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 600)}` : ''}`); } };
process.env.NAVAI_LISTS = '1';
const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/loss-d2c-dec-2026.json', import.meta.url), 'utf8'));
const now = new Date('2027-01-02T12:00:00+05:30');
const Q0 = 'Last months top 20 loss making products in d2c', Q1 = 'gve me full list';
const lossDeps = { access: () => ({ ok: true }), getSummary: async () => ({ summary: fx.summary, asOf: '2027-01-02T06:00:00Z', source: 'fixture' }) };
const intent0 = { ...parseIntent(Q0, { now, history: [] }), period: { start: fx.start, end: fx.end } };
const turn1 = await lossListAnswer(intent0, Q0, lossDeps);
// "gve me full list": the same root list, every row, the detail columns (what the list follow-up asks the loss lane for)
const turn2 = await lossListAnswer(intent0, Q0, lossDeps, { n: 100, detail: true, explicit: true });
const negN = fx.summary.fvRows.filter(r => r.cm2 < 0).length;

// 1. the switch + the size rule
ok(!hotfixOn({}) && hotfixOn({ NAVAI_HOTFIX_LISTS: '1' }) && !hotfixOn({ NAVAI_HOTFIX_LISTS: 'true' }), '1a behind NAVAI_HOTFIX_LISTS=1');
ok(BIG_ROWS === 25 && BIG_COLS === 6, '1b limits: 25 rows, 6 columns');
ok(negN === 70 && JSON.stringify(bigTable(turn2.text)) === JSON.stringify({ rows: 70, cols: 11 }), '1c golden full list = 70 rows × detail columns → big', JSON.stringify(bigTable(turn2.text)));
ok(bigTable(turn1.text) === null, '1d turn 1 (20 rows, 6 columns) → not big');
const tbl = (r, c) => ['**x**', '', `| ${Array.from({ length: c }, (_, i) => `C${i}`).join(' | ')} |`, `| ${Array(c).fill('---').join(' | ')} |`, ...Array.from({ length: r }, (_, k) => `| ${Array.from({ length: c }, (_, i) => (i ? `₹${k}${i}` : `P${k}`)).join(' | ')} |`)].join('\n');
ok(!bigTable(tbl(25, 6)) && bigTable(tbl(26, 3)) && bigTable(tbl(4, 7)), '1e 25 × 6 is small; 26 rows or 7 columns is big');
ok(!bigTable(tbl(25, 3) + '\n| Total | ₹1 | ₹2 |'), '1f a total row is not counted as a row');
// the 9-column version of the list (the chat's detail columns without ASP / CM1 ₹) is big too
const nine = turn2.text.split('\n').map(l => (/^\|/.test(l) ? `|${l.split('|').slice(1, -1).filter((_, i) => i !== 5 && i !== 7).join('|')}|` : l)).join('\n');
ok(JSON.stringify(bigTable(nine)) === JSON.stringify({ rows: 70, cols: 9 }), '1g the 9-column full list (71 table rows with the header) → big', JSON.stringify(bigTable(nine)));

// 2. the summary itself (pure)
const S = bigSummary(turn2.waText || turn2.text, { question: Q1, fileLine: 'Excel with all 70 rows — valid 24 hours, only for you:\nhttps://navai.example/x/TOKEN' }).text;
const sRows = S.split('\n').filter(l => /^\d+\. /.test(l));
ok(/^\*70 D2C products with negative CM2 in Dec 2026 — /.test(S), '2a headline first', S.split('\n')[0]);
ok(sRows.length === 5 && /^1\. Carbon Fiber X Electric Wheelchair — −₹11\.13 L · −114\.9% · ₹9\.69 L/.test(sRows[0]), '2b top 5 rows, name then CM2 ₹ · CM2 % · net revenue (the headline\'s metric first)', sRows.join(' / '));
ok(/^Why: in Mobility, /m.test(S) && /^Action(?:: | — )/m.test(S), '2c the insight and action lines kept', S);
ok(/\+65 more rows in the Excel \(70 rows, 11 columns\)/.test(S) && /https:\/\/navai\.example\/x\/TOKEN/.test(S), '2d says how many rows are in the Excel + the link');
ok(!/reply 'more'|Reply 'details'|ask for the full list|Reply 'excel'/i.test(S), '2e no "reply more / details / excel" (the link is there)', S);
ok(S.length <= 1800 && !/Tail|Lumbo Sacral Belt/.test(S.replace(/^(?:Action|Also|Check)\b.*$/gm, '')), '2f one short message (≤ 1,800 chars), no rows past the 5th', S.length);
ok(turn2.text.split('\n').filter(l => /^\| \d+ \|/.test(l)).length === 70, '2h the dashboard answer still has all 70 rows');

// 3. WhatsApp handler, the golden chat
const ROW = { email: 'a.user@myfrido.com', full_name: 'A User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'pnl:shopify'] };
const baseEnv = { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 't', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '3600000', NAVIGATOR_URL: 'https://nav.example', NAVAI_EXCEL: '1', NAVAI_PUBLIC_URL: 'https://navai.example/' };
const msg = (body, k) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from: '919800000001', id: `wamid.${k}.${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
async function chat(env, turns, links = createLinkStore({ secret: 'y'.repeat(40) })) {
  const sent = [], logs = [], out = [];
  let i = 0;
  const wa = createWhatsApp({ env, links, log: l => logs.push(l), meta: { text: async (to, b) => { sent.push(b); return { ok: true, status: 200, id: `m${sent.length}` }; }, interactive: async () => ({ ok: true }) }, lookup: async () => ROW, answer: async () => turns[i - 1][1] });
  for (const [q] of turns) { i++; const b = sent.length; await wa.processPayload(msg(q, i)); out.push(sent.slice(b)); }
  return { out, logs, links };
}
const golden = [[Q0, turn1], [Q1, turn2]];
const on = await chat({ ...baseEnv, NAVAI_HOTFIX_LISTS: '1' }, golden);
const t2 = on.out[1];
ok(t2.length === 1 && /^\*70 D2C products with negative CM2/.test(t2[0]) && t2[0].split('\n').filter(l => /^\d+\. /.test(l)).length === 5, '3a on: "gve me full list" → ONE summary message with 5 rows', `${t2.length} msgs :: ${t2[0]}`);
const tok = (t2[0] || '').match(/https:\/\/navai\.example\/x\/([\w.-]+)/)?.[1];
ok(!!tok && /Excel with all 70 rows — valid 24 hours, only for you/.test(t2[0]), '3b on: the Excel link comes with it (no "excel" reply needed)', t2[0]);
const dl = tok && await on.links.get(tok, async () => personFrom(ROW));
const X = (await import('xlsx')).default;
const sheet = dl?.ok && X.read(Buffer.from(dl.file.data, 'base64'), { type: 'buffer' });
const xrows = sheet ? X.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]]) : [];
ok(xrows.length === 70 && xrows[0].Product === 'Carbon Fiber X Electric Wheelchair' && Object.keys(xrows[0]).length === 11, '3c the link serves all 70 rows, every column', `${xrows.length} ${JSON.stringify(xrows[0])}`);
ok((await on.links.get(tok, async () => ({ ...personFrom(ROW), access: { isAdmin: false, tabs: ['ask'] } }))).status === 403, '3d permissions unchanged: lose P&L access → the link is refused');
ok(on.logs.some(l => l.status === 'answered' && l.big === true) && !JSON.stringify(on.logs).includes(tok), '3e log marks big, never the token');
// turn 1 (20 rows × 6 columns, explicit count) stays in full
const t1 = on.out[0].join('\n');
ok(on.out[0].length >= 2 && on.out[0].length <= 3 && t1.split('\n').filter(l => /^\d+\. /.test(l)).length === 20 && !/reply 'more'/i.test(t1), '3f on: the 20-row list is sent in full, 2–3 messages, no "reply more"', `${on.out[0].length} msgs`);
ok(on.out[0].every(m => m.length <= 1500), '3g every message ≤ 1,500 chars (no "Read more" walls)');

// 4. switch off = exactly as before
const off = await chat(baseEnv, golden);
ok(JSON.stringify(off.out[1]) === JSON.stringify(fullMessages(turn2.waText || turn2.text, { baseUrl: 'https://nav.example', question: Q1 })), '4a off: "gve me full list" = fullMessages as before');
ok(JSON.stringify(off.out[0]) === JSON.stringify(on.out[0]), '4b the ≤ 25-row explicit list is the same either way');
ok(!off.logs.some(l => l.big), '4c off: no big flag');

// 5. other paths: "details" on a big answer, a plain (non-list-lane) answer
const bigMd = tbl(40, 4).replace('**x**', '**40 rows of something** · Dec 2026\nWhy: the top rows carry most of it.') + '\n\nSource: Sales → D2C · data as of 2 Jan 11:30 IST.';
const det = await chat({ ...baseEnv, NAVAI_HOTFIX_LISTS: '1' }, [['list of things', { text: bigMd, fast: true }], ['details', null]]);
ok(det.out[0].length === 1 && /\/x\//.test(det.out[0][0]) && det.out[0][0].split('\n').filter(l => /^\d+\. /.test(l)).length === 5 && /^Why: /m.test(det.out[0][0]), '5a on: a 40-row answer on the normal path → summary + link', det.out[0][0]);
ok(det.out[1].length === 1 && /\/x\//.test(det.out[1][0]) && /\+35 more rows in the Excel/.test(det.out[1][0]), '5b on: "details" on it → the summary + link, not 4 walls of rows', det.out[1][0]);
const detOff = await chat(baseEnv, [['list of things', { text: bigMd, fast: true }], ['details', null]]);
ok(detOff.out[0][0] === toWhatsApp(bigMd, { baseUrl: 'https://nav.example', question: 'list of things' }).text && JSON.stringify(detOff.out[1]) === JSON.stringify(fullMessages(bigMd, { baseUrl: 'https://nav.example', question: 'list of things' })), '5c off: normal path and "details" as before');
const small = tbl(12, 4).replace('**x**', '**12 rows** · Dec 2026') + '\n\nSource: Sales → D2C · data as of 2 Jan 11:30 IST.';
const sm = await chat({ ...baseEnv, NAVAI_HOTFIX_LISTS: '1' }, [['twelve things', { text: small, fast: true }]]);
ok(sm.out[0].join('\n').split('\n').filter(l => /^\d+\. /.test(l)).length === 12 && !/reply 'more'|\/x\//.test(sm.out[0].join('\n')), '5d on: a 12-row list on the normal path → all 12 rows, no "more", no link', sm.out[0].join(' ¶ '));
const smOff = await chat(baseEnv, [['twelve things', { text: small, fast: true }]]);
ok(/\+7 more — reply 'more'/.test(smOff.out[0][0]), '5e off: capped at 5 with "reply more" as before');
// no link store / no public URL → the summary points at the page
const noPub = await chat({ ...baseEnv, NAVAI_HOTFIX_LISTS: '1', NAVAI_PUBLIC_URL: '' }, golden);
ok(noPub.out[1].length === 1 && !/\/x\//.test(noPub.out[1][0]) && /open the Navigator page below/.test(noPub.out[1][0]) && /View in Navigator: https:\/\/nav\.example/.test(noPub.out[1][0]), '5f no NAVAI_PUBLIC_URL → summary + "open the Navigator page"', noPub.out[1][0]);

if (process.env.HB_SHOW) { console.log(t2[0]); console.log("=====T1"); console.log(on.out[0].join("\n-----\n")); }
console.log(`${bad ? 'FAILED' : 'OK'} — ${n - bad}/${n} hotfix item 3 (WhatsApp big tables) checks`);
process.exit(bad ? 1 : 0);
