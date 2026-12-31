// Excel export (#31, lib/excelLink.js; NAVAI_EXCEL=1): request words, markdown tables → xlsx, signed 24 h links with the
// permission check on download, WhatsApp wiring (on / off), dashboard + server wiring. Offline: fake Meta, fake lookup.
import fs from 'node:fs';
import { EXCEL_RE, excelOn, tablesFromMarkdown, cellValue, workbookFromMarkdown, createLinkStore, linkSecret, EXCEL_LINK_REPLY, EXCEL_NO_TABLE } from '../lib/excelLink.js';
import { createWhatsApp } from '../lib/whatsapp.js';
import { personFrom } from '../lib/waAccess.js';

let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 300)}` : ''}`); } };

// 1. which messages are an Excel request
for (const q of ['excel', 'Excel', 'excel bhejo', 'excel bhej do', 'excel do', 'excel file', 'excel sheet please', 'send excel', 'send the excel', 'share excel', 'give me excel', 'download', 'download it', 'download excel', 'xlsx', 'excel chahiye', 'pls send excel', 'excel me bhejo']) ok(EXCEL_RE.test(q), `1a excel request: "${q}"`);
for (const q of ['excel sales', 'download speed', 'D2C sales yesterday', 'more', 'full', 'how many downloads of the app', 'is there an excel of stock?', 'top 10 products excel wise']) ok(!EXCEL_RE.test(q), `1b not an excel request: "${q}"`);
ok(!excelOn({}) && excelOn({ NAVAI_EXCEL: '1' }), '1c behind NAVAI_EXCEL=1');

// 2. markdown tables → cells → workbook
const MD = ['**70 D2C products with negative CM2 in 1–30 Dec 2026** — together −₹88.13 L CM2', '', '| # | Product | CM2 (₹) | CM2 % | Net revenue | ROAS | Units |', '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  '| 1 | Carbon Fiber X Electric Wheelchair | −₹11.09 L | −114.4% | ₹9.69 L | 1.2x | 10 |', '| 2 | Comfort Formal Shoes | −₹9.12 L | n/m | ₹4.63 L | 0.4x | 1,604 |', '| **Total** | | **−₹20.21 L** | | **₹14.32 L** | | **1,614** |', '', 'By category', '', '| Category | Products |', '| --- | ---: |', '| Mobility | 8 |'].join('\n');
const tabs = tablesFromMarkdown(MD);
ok(tabs.length === 2 && tabs[0].rows.length === 3 && tabs[0].header[2] === 'CM2 (₹)' && tabs[0].rows[2][0] === 'Total' && tabs[1].title === 'By category', '2a two tables, bold removed, titles from the line above', JSON.stringify(tabs.map(t => [t.title, t.rows.length])));
ok(cellValue('−₹11.09 L').v === -1109000 && cellValue('₹9.69 L').v === 969000 && cellValue('₹1.2 Cr').v === 12000000 && cellValue('₹850').v === 850, '2b ₹ K / L / Cr → rupees');
ok(Math.abs(cellValue('−114.4%').v + 1.144) < 1e-9 && cellValue('−114.4%').fmt === '0.0%' && cellValue('1.2x').v === 1.2 && cellValue('1,604').v === 1604, '2c % → fraction (Excel % format), x, Indian thousands');
ok(cellValue('n/m').v === 'n/m' && cellValue('FR-PCP-M1').v === 'FR-PCP-M1' && cellValue('0712').v === '0712', '2d text stays text (n/m, SKU codes, leading-zero codes)');
const X = (await import('xlsx')).default;
const wb = await workbookFromMarkdown(MD, { title: 'top 20 loss products', now: new Date('2026-12-31T10:00:00Z') });
ok(wb && wb.name === 'NavAI-2026-12-31.xlsx' && wb.rows === 4 && wb.sheets === 2 && /spreadsheetml/.test(wb.mime), '2e workbook: name, rows, sheets', JSON.stringify({ ...wb, data: undefined }));
const back = X.read(Buffer.from(wb.data, 'base64'), { type: 'buffer' });
const s1 = back.Sheets[back.SheetNames[0]];
ok(back.SheetNames.length === 3 && back.SheetNames[2] === 'About' && s1.C2.v === -1109000 && s1.C2.t === 'n' && s1.D3.v === 'n/m', '2f read back: numbers are numbers, n/m kept, an About sheet', back.SheetNames.join('|'));
ok(await workbookFromMarkdown('**₹1.2 Cr D2C gross revenue** · yesterday') === null, '2g no table → null');

// 3. signed links
let clock = Date.parse('2026-12-31T10:00:00Z');
const store = createLinkStore({ secret: 'x'.repeat(40), now: () => clock, maxFiles: 3 });
const person = { ok: true, user: { email: 'a.user@myfrido.com' }, access: { isAdmin: false, tabs: ['ask', 'pnl:shopify', 'inventory'] } };
const ln = store.put({ owner: '+919800000001', email: 'A.User@myfrido.com', access: person.access, file: wb });
ok(!/919800000001|a\.user|myfrido/i.test(ln.token) && ln.token.split('.').length === 3 && ln.id.length === 6, '3a the token holds no number, name or email');
ok((await store.get(ln.token, async () => person)).ok, '3b valid link + same access → the file');
ok((await store.get(ln.token.slice(0, -2) + 'zz', async () => person)).status === 404, '3c changed signature → 404');
const [id, , sig] = ln.token.split('.');
ok((await store.get(`${id}.${(clock + 9e9).toString(36)}.${sig}`, async () => person)).status === 404, '3d a longer expiry with the old signature → 404');
ok((await store.get(ln.token, async () => ({ ok: false }))).status === 403, '3e person disabled / gone → 403');
ok((await store.get(ln.token, async () => ({ ...person, access: { isAdmin: false, tabs: ['ask', 'inventory'] } }))).reason === 'access_changed', '3f lost a page since the link was made → 403 access_changed');
ok((await store.get(ln.token, async () => ({ ...person, user: { email: 'someone.else@myfrido.com' } }))).status === 403, '3g the number now belongs to someone else → 403');
ok((await store.get(ln.token, async () => ({ ...person, access: { isAdmin: false, tabs: [...person.access.tabs, 'logistics'] } }))).ok, '3h gained a page → still fine');
clock += 24 * 3600e3 + 1;
ok((await store.get(ln.token, async () => person)).status === 410, '3i after 24 h → 410');
clock = Date.parse('2026-12-31T11:00:00Z');
const toks = [1, 2, 3, 4].map(() => store.put({ owner: 'o', email: 'a.user@myfrido.com', access: person.access, file: wb }).token);
ok((await store.get(toks[0], async () => person)).reason === 'gone' && (await store.get(toks[3], async () => person)).ok && store.size() === 3, '3j at most maxFiles kept, oldest dropped → 410 gone');
ok(linkSecret({}) === null && linkSecret({ NAVAI_API_SECRET: 's'.repeat(40) }) !== 's'.repeat(40) && linkSecret({ NAVAI_LINK_SECRET: 'k'.repeat(20) }) === 'k'.repeat(20), '3k link key: own secret, else derived (never the API secret itself), none → off');

// 4. WhatsApp
const ROW = { email: 'a.user@myfrido.com', full_name: 'A User', enabled: true, is_active: true, is_admin: false, tabs: ['ask', 'pnl:shopify', 'inventory'] };
const env = { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_ACCESS_TOKEN: 't', WA_PHONE_NUMBER_ID: '1111', WA_CHECKING_MS: '3600000', NAVIGATOR_URL: 'https://nav.example' };
const msg = (body, k) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1111' }, messages: [{ from: '919800000001', id: `wamid.${k}.${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body } }] } }] }] });
async function chat(envX, links, answerText = MD) {
  const sent = [], logs = [];
  const wa = createWhatsApp({ env: envX, links, log: l => logs.push(l), meta: { text: async (to, b) => { sent.push(b); return { ok: true, status: 200 }; }, interactive: async () => ({ ok: true }) }, lookup: async () => ROW, answer: async () => ({ text: answerText, fast: true }) });
  await wa.processPayload(msg('top 20 loss products d2c december', 1));
  const before = sent.length;
  await wa.processPayload(msg('excel bhejo', 2));
  return { reply: sent.slice(before).join('\n'), logs };
}
const store2 = createLinkStore({ secret: 'y'.repeat(40) });
const offR = await chat(env, store2);
ok(!/\/x\//.test(offR.reply) && !offR.logs.some(l => l.status === 'excel_link'), '4a NAVAI_EXCEL off: no link (as before)', offR.reply);
const onR = await chat({ ...env, NAVAI_EXCEL: '1', NAVAI_PUBLIC_URL: 'https://navai.example/' }, store2);
const m = onR.reply.match(/https:\/\/navai\.example\/x\/([\w.-]+)/);
ok(m && /Excel of your last answer \(4 rows\) — valid 24 hours, only for you/.test(onR.reply), '4b on: a 24 h link to the last answer', onR.reply);
const dl = m && await store2.get(m[1], async () => personFrom(ROW));
ok(dl?.ok && X.read(Buffer.from(dl.file.data, 'base64'), { type: 'buffer' }).SheetNames.length === 3, '4c the link serves that answer\'s workbook (person checked again)');
ok(onR.logs.some(l => l.status === 'excel_link' && /^[\w-]{6}$/.test(l.link)) && !JSON.stringify(onR.logs).includes(m?.[1] || '@@'), '4d log has the link id only, never the token');
const noTab = await chat({ ...env, NAVAI_EXCEL: '1', NAVAI_PUBLIC_URL: 'https://navai.example' }, store2, '**₹1.2 Cr D2C gross revenue** · yesterday');
ok(noTab.reply === EXCEL_NO_TABLE, '4e an answer with no table → says so');
const noUrl = await chat({ ...env, NAVAI_EXCEL: '1' }, store2);
ok(!/\/x\//.test(noUrl.reply) && /nav\.example/.test(noUrl.reply), '4f no NAVAI_PUBLIC_URL → the old "open the page" reply');

// 5. server wiring (source)
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/req\.method === 'GET' && req\.url\.startsWith\('\/x\/'\) && excelLinks/.test(src) && /const excelLinks = excelOn\(\) && linkSecret\(\)/.test(src), '5a GET /x/<token> only with NAVAI_EXCEL=1 and a link key');
ok(/personFrom\(await lookupNumber\(e164, queryRows\)\)/.test(src) && /'Cache-Control': 'no-store, private'/.test(src), '5b download re-reads the person\'s current access; not cached');
ok(/excelOn\(\) && !inject && prevAssistantTextOf\(messages\) && EXCEL_RE\.test/.test(src) && /files: \[file\]/.test(src), '5c dashboard: "excel" after an answer → the workbook attached (NAVAI_EXCEL=1)');
ok(/excelOn\(\) && Array\.isArray\(json\.files\)/.test(src), '5d a lane\'s own Excel reaches WhatsApp\'s last answer (NAVAI_EXCEL=1)');
ok(EXCEL_LINK_REPLY('L', 3).includes('valid 24 hours'), '5e reply text');

console.log(bad ? `\ntest-excel-link: ${bad} of ${n} FAILED` : `\ntest-excel-link: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
