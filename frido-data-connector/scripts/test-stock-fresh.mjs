// Stale stock guard (NAVAI_STOCK_FRESH, 2 Jan 2027). Offline: the pinned Inventory Health file (scripts/fixtures/pin.mjs), fixed
// clocks, fetch mocked, fake BigQuery rows; no network, no model. Fresh = 30 min after the stock's own load; stale = 37 h after
// (the 31 Dec outage: the feed stopped and the stock collapsed 37 h later). Switch off = every path unchanged.
import assert from 'node:assert/strict';
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { PIN } = await import('./fixtures/pin.mjs');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');
const { buildInventoryIndex, inventoryAnswer, transferAnswer, inventoryProductsTool } = await import('../lib/inventoryProducts.js');
const SF = await import('../lib/stockFresh.js');
const { runInventoryCost } = await import('../lib/inventoryCost.js');
const { runInventoryOpportunity, defaultSettings } = await import('../lib/inventoryOpportunity.js');
const { makeProviders } = await import('../lib/analyst/providers.js');
const { toWhatsApp } = await import('../lib/waFormat.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const on = () => { process.env.NAVAI_STOCK_FRESH = '1'; };
const off = () => { delete process.env.NAVAI_STOCK_FRESH; };

const files = readFiles({ rev: PIN });
const inv = files['inv-data-7d'];
assert.ok(inv?.lastSnapshotUpdated, 'pinned inv-data-7d has lastSnapshotUpdated');
const LAST = inv.lastSnapshotUpdated, T = Date.parse(LAST);
const FRESH = new Date(T + 30 * 60e3), STALE = new Date(T + 37 * 3600e3);
const TIME = SF.freshness({ last: LAST }).time;   // "19 Dec 09:14 IST"
const LINE = `Inventory data is stale since ${TIME} — numbers may be wrong.`;
const idx = buildInventoryIndex(inv);
const total = Number(inv.summary.totalInvt), doi = inv.summary.doi;
const noStock = t => !t.includes(total.toLocaleString('en-IN')) && !t.includes(String(total)) && !/\bDOI\b[^.\n]*\d/.test(t.replace(TIME, ''));

// ── 1. the rule (copied from the dashboard's src/inventory/stockFreshness.js: 3 h, the data's own load time) ──
ok(SF.STOCK_STALE_HOURS === 3, 'threshold 3 h');
ok(!SF.freshness({ last: LAST }, FRESH).stale && SF.freshness({ last: LAST }, STALE).stale, 'fresh at +30 min, stale at +37 h');
ok(SF.freshness({ last: LAST }, new Date(T + 3.2 * 3600e3)).stale && !SF.freshness({ last: LAST }, new Date(T + 2.9 * 3600e3)).stale, 'boundary at 3 h');
ok(SF.freshness({ last: LAST, flag: { stale: true, staleSince: LAST, thresholdHours: 3 } }, FRESH).stale, 'the file flag stale:true counts even when the clock says fresh');
ok(!SF.fileFreshness({ asOf: new Date(T - 99 * 3600e3).toISOString() }, STALE).known, 'a file time (asOf) alone is never read as the stock load time');
ok(SF.fileFreshness(inv, STALE).stale && SF.indexFreshness(idx, STALE).stale, 'file and index both read the stock load time');
ok(TIME === '19 Dec 09:14 IST' || /^\d{1,2} [A-Z][a-z]{2} \d\d:\d\d IST$/.test(TIME), `IST time format (${TIME})`);
off(); ok(SF.staleOf(SF.freshness({ last: LAST }, STALE)) === null, 'switch off: staleOf is null');
on(); ok(SF.staleOf(SF.freshness({ last: LAST }, STALE))?.stale === true, 'switch on: staleOf returns the freshness');
ok(SF.staleStockText(SF.freshness({ last: LAST }, STALE)).startsWith(LINE), 'stale text starts with the exact line');
ok(/last good stock load was/.test(SF.staleStockText(SF.freshness({ last: LAST }, STALE))), 'stale text offers the last good time');

// ── 2. code lanes: product stock, transfer, inventory_products ──
const Q = 'stock of posture corrector';
off(); const offStale = inventoryAnswer(idx, Q, { now: STALE }); on();
const onFresh = inventoryAnswer(idx, Q, { now: FRESH }), onStale = inventoryAnswer(idx, Q, { now: STALE });
ok(offStale.ok && offStale.kind !== 'stale', 'switch off: product stock answered as before');
ok(onFresh.ok && onFresh.text === offStale.text, 'switch on + fresh: the same answer as switch off');
ok(onStale.ok && onStale.kind === 'stale' && onStale.text.startsWith(LINE) && noStock(onStale.text), 'switch on + stale: the stale line, no stock number');
const TQ = 'how many posture corrector should we transfer to BLR for 30 days';
off(); const trOff = transferAnswer(idx, TQ, { now: STALE }); on();
const trOn = transferAnswer(idx, TQ, { now: STALE });
ok(trOff.kind !== 'stale', `switch off: transfer unchanged (${trOff.kind || trOff.reason})`);
ok(trOn.ok && trOn.kind === 'stale' && trOn.text.startsWith(LINE), 'switch on + stale: transfer gives the stale line');
const toolOn = inventoryProductsTool(idx, { products: ['Posture Corrector'] }, { now: STALE });
off(); const toolOff = inventoryProductsTool(idx, { products: ['Posture Corrector'] }, { now: STALE }); on();
ok(toolOn.includes(LINE) && noStock(toolOn), 'inventory_products tool: stale line');
ok(!toolOff.includes('stale since'), 'inventory_products tool: switch off unchanged');

// ── 3. fast lane (snapshot): product stock and Inventory Health metrics ──
const snap = buildSnapshot({ 'inv-data-7d': inv }, { builtAt: FRESH.toISOString() });
_setSnapshotForTest(snap); process.env.NAVAI_FAST = '1';
const invUser = { access: { isAdmin: false, tabs: ['ask', 'inventory'] } }, salesUser = { access: { isAdmin: false, tabs: ['ask', 'sales:all'] } };
const fl = async (q, user = invUser, now = STALE) => tryFastLane({ text: q, user, now });
off();
const fOff = await fl(Q), dOff = await fl('what is our DOI');
on();
const fOn = await fl(Q), dOn = await fl('what is our DOI'), fFresh = await fl(Q, invUser, FRESH), dNo = await fl('what is our DOI', salesUser);
ok(!fOff?.text && /stale stock file/.test(fOff?.declined || ''), `switch off: stale product stock declined to the agent as before (${fOff?.declined})`);
ok(fOn?.text?.startsWith(LINE) && noStock(fOn.text), 'switch on: fast lane product stock = stale line');
ok(fFresh?.text && !fFresh.text.includes('stale since'), 'switch on + fresh: fast lane answers stock normally');
ok(!dOff?.text && /stale/.test(dOff?.declined || ''), `switch off: DOI declined as stale (${dOff?.declined})`);
ok(dOn?.text?.startsWith(LINE) && /inventory_stale/.test(dOn.meta?.metric || '') && !dOn.text.includes(String(doi)), `switch on: DOI = stale line (${dOn?.declined || dOn?.meta?.metric})`);
for (const q of ['dead stock units', 'how many critical and low SKUs', 'days of inventory']) { const x = await fl(q); ok(x?.text?.startsWith(LINE), `switch on: "${q}" = stale line`); }
ok(!dNo?.text && dNo?.declined === 'no page access', 'no Inventory access: no stale line either (page access first)');
ok(toWhatsApp(fOn.text).text.includes('Inventory data is stale since'), 'WhatsApp formatting keeps the stale line');

// ── 4. dashboard_api for the agent (fetch mocked): numbers withheld, note instead ──
const staleFile = { ...inv }, freshFile = { ...inv, lastSnapshotUpdated: new Date().toISOString() };
let serve = staleFile;
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => serve, text: async () => JSON.stringify(serve) });
const { runDashboardApi } = await import('../lib/dashboardApi.js');
process.env.PULSE_NOW = STALE.toISOString();
off(); const apiOff = await runDashboardApi({ endpoint: 'inv-data-7d', paths: ['summary'] }, new Set());
on(); serve = { ...staleFile }; const apiOn = await runDashboardApi({ endpoint: 'inv-data-15d', paths: ['summary'] }, new Set());
delete process.env.PULSE_NOW;
serve = freshFile; const apiFresh = await runDashboardApi({ endpoint: 'inv-data-30d', paths: ['summary'] }, new Set());
ok(/totalInvt/.test(apiOff.text) && !apiOff.staleStock, 'switch off: dashboard_api returns the stock values');
ok(apiOn.staleStock && /Stock data is STALE since/.test(apiOn.text) && !/totalInvt/.test(apiOn.text) && apiOn.text.includes(LINE), 'switch on + stale: dashboard_api gives the note, no values');
ok(/totalInvt/.test(apiFresh.text) && !apiFresh.staleStock, 'switch on + fresh: dashboard_api returns the values');

// ── 5. the agent's system note ──
ok(SF.staleStockBlock(idx, { canSeeStock: true, now: STALE })?.text.includes('Do not quote any stock'), 'system note for an Inventory user');
ok(SF.staleStockBlock(idx, { canSeeStock: false, now: STALE }) === null, 'no note without Inventory access');
ok(SF.staleStockBlock(idx, { canSeeStock: true, now: FRESH }) === null, 'no note when fresh');
off(); ok(SF.staleStockBlock(idx, { canSeeStock: true, now: STALE }) === null, 'no note with the switch off'); on();

// ── 6. inventory cost card + inventory opportunity (its Excel) ──
const deps = f => ({ invFile: async () => f, cogsMonthly: async () => ({ rows: [] }), sales: async () => [], firstSales: async () => [] });
const costOn = await runInventoryCost({}, deps(inv), STALE.getTime());
off(); const costOff = await runInventoryCost({}, deps(inv), STALE.getTime()); on();
ok(costOn.stale && costOn.text.startsWith(LINE), 'inventory_cost: stale line');
ok(!costOff.stale && !costOff.text.includes('stale since'), 'inventory_cost: switch off unchanged');
const opp = await runInventoryOpportunity({}, deps(inv), {}, defaultSettings ? defaultSettings() : {}, STALE.getTime()).catch(e => ({ error: e.message }));
ok(opp.stale?.stale === true && !opp.res, `inventory_opportunity: stale -> no plan / no Excel (${opp.error || 'ok'})`);

// ── 7. analyst stock series: days after the last good load left out ──
const lastGoodDay = new Date(T + 5.5 * 3600e3).toISOString().slice(0, 10);
const dayAfter = new Date(Date.parse(lastGoodDay + 'T00:00:00Z') + 86400e3).toISOString().slice(0, 10);
const rows = [{ d: lastGoodDay, master_sku: 'X', rtd: 50 }, { d: dayAfter, master_sku: 'X', rtd: 0 }];
const catalog = { products: [{ sub: 'P', category: 'C', skus: [{ code: 'X' }] }] };
const mk = stockFresh => makeProviders({ run: async () => rows, catalog, ...(stockFresh ? { stockFresh } : {}) });
const sOn = await mk(async () => SF.freshness({ last: LAST }, STALE)).stock({ start: lastGoodDay, end: dayAfter, items: [{ kind: 'sub', label: 'P' }] });
const sOff = await mk(null).stock({ start: lastGoodDay, end: dayAfter, items: [{ kind: 'sub', label: 'P' }] });
ok(sOn.rows.length === 1 && sOn.rows[0].d === lastGoodDay && /stale since/.test(sOn.source), 'analyst stock: stale days left out, said in the source');
ok(sOff.rows.length === 2 && sOff.source === 'Inventory history', 'analyst stock: without the switch unchanged');

off();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`\ntest-stock-fresh: ${fails.length} failed, ${n} passed`); process.exit(1); }
console.log(`test-stock-fresh: ${n}/${n} passed`);
