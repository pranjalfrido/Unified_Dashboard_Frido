// Run the metric rows of docs/pulse_test_set.csv against a connector and grade the answers by number.
//   node --env-file=.env scripts/grade-test-set.mjs <baseUrl> <out.json> [fromId] [toId]
//   node scripts/grade-test-set.mjs --grade <out.json>          (re-grade saved answers, no calls)
// Only rows whose notes carry "grade=<value>±<tol>" are run. <value> may end in "Cr" (₹ crore) and <tol> in "%"
// (relative). Only the HEADLINE number is graded (15 Dec 2026: row 127 "passed" on a wrong 21.76 % because another number in
// the answer was near 11.6): the first number in the metric's unit that is bolded or in the first sentence, whichever comes first.
// Unit = % when the expected answer has "%", ₹ crore when the grade ends in "Cr", otherwise a plain count.
// Set PULSE_NOW=2026-12-15 on the connector so "last month" = Nov and "this month till yesterday" = 1–14 Dec,
// the ranges the expected values were taken for. The API key is read from CONNECTOR_API_KEY and is never printed.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { logisticsPageMetrics } from '../lib/logisticsMetrics.js';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(here, '..', '..', 'docs', 'pulse_test_set.csv');

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function parseGrade(notes, expected = '') {
  const m = /grade=([\d.]+)(Cr)?±([\d.]+)(%)?/.exec(notes || '');
  if (!m) return null;
  const crore = !!m[2];
  const g = { value: +m[1], crore, tol: +m[3], relative: !!m[4], unit: crore ? 'crore' : /%/.test(expected) ? 'pct' : 'count' };
  const lv = /\blive=([a-z0-9_]+)/.exec(notes || '');
  return lv ? resolveLive({ ...g, live: lv[1] }) : g;
}

// ── Closed-month logistics are graded against the LIVE value, not a frozen number ──
// A closed month keeps moving for weeks (Nov RTO % read 6.9 % on 1 Dec and 10.64 % on 20 Dec as shipments reached RTO), so
// rows marked "live=<metric>" take their expected value from a logistics payload fetched at grade time
// (scripts/fetch-live-expected.mjs writes it; default C:\temp\logistics-lastmonth-live.json, or NAVAI_LIVE_LOGISTICS=<path>).
// The payload must cover LAST month and be under 24 h old; otherwise the frozen grade= number is used and the result says so
// (g.source = 'frozen'). Tests call setLiveSource(false) to grade against frozen numbers only.
const LIVE_DEFAULT = 'C:\\temp\\logistics-lastmonth-live.json';
let liveSource;            // undefined = default path, false = off, string = path
let liveCache = null;      // { path, values } | { path, values: null, why }
export function setLiveSource(src) { liveSource = src; liveCache = null; invCache = null; }
// Point-in-time inventory ("DOI right now") is graded against the current Inventory Health file too
// (fetch-live-expected.mjs writes C:\temp\inv-data-7d-live.json; NAVAI_LIVE_INVENTORY=<path>; must be under 3 h old).
const INV_DEFAULT = 'C:\\temp\\inv-data-7d-live.json';
let invCache = null;
export function setLiveInventoryValues(values, label = 'test values') { invCache = { path: label, values, asOf: 'test' }; }
export function inventoryLiveValues(d) { return d?.summary ? { doi: Number(d.summary.doi) } : null; }
function loadInv() {
  if (invCache) return invCache;
  const p = liveSource === false ? null : process.env.NAVAI_LIVE_INVENTORY || INV_DEFAULT;
  if (!p || !existsSync(p)) return (invCache = { path: p, values: null, why: p ? `no live file ${p}` : 'live grading off' });
  try {
    const d = JSON.parse(readFileSync(p, 'utf8'));
    const at = d.lastSnapshotUpdated || d.asOf, ageH = (Date.now() - Date.parse(at)) / 3600e3;
    if (!(ageH < 3)) return (invCache = { path: p, values: null, why: `inventory file is ${ageH.toFixed(0)} h old (limit 3 h)` });
    return (invCache = { path: p, values: inventoryLiveValues(d), asOf: at });
  } catch (e) { return (invCache = { path: p, values: null, why: `inventory file unreadable: ${e.message}` }); }
}
// Tests: grade live rows against values computed from a known payload (e.g. the file the fast lane was given).
export function setLiveValues(values, label = 'test values') { liveCache = { path: label, values, asOf: 'test' }; }
export function liveValuesFromPayload(data) {
  if (!data?.current?.kpis) return null;
  const m = logisticsPageMetrics(data.current), p = m.pct, t = m.tat_days;
  const b = m.tat_buckets_pct?.intransit_0_2d_2_4d_4_5d_over5d || [];
  return {
    fasr_pct: p.fasr_pct, rasr_pct: p.rasr_pct, z_rto_pct: p.z_rto_pct_of_shipments, z_rto_share_of_rto: p.z_rto_pct_of_rto,
    ndr_pct: p.ndr_pct, rto_pct: p.rto_pct, delivered_pct: p.delivered_pct, cancel_pct: p.cancel_pct, edd_breach_pct: p.edd_breach_pct,
    multi_att_del_pct: p.multi_att_del_pct_of_shipments, s2d_days: t.avg_intransit_s2d, o2d_days: t.avg_fulfilment_o2d,
    processing_days: t.avg_processing, pickup_days: t.avg_pickup, rto_tat_days: t.avg_rto_tat, intransit_2_4d_pct: b[1],
  };
}
function lastMonthRange(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3600e3);
  const end = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 0));
  const f = d => d.toISOString().slice(0, 10);
  return { start: f(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1))), end: f(end) };
}
function loadLive() {
  if (liveCache) return liveCache;
  const p = liveSource === false ? null : liveSource || process.env.NAVAI_LIVE_LOGISTICS || LIVE_DEFAULT;
  if (!p) return (liveCache = { path: null, values: null, why: 'live grading off' });
  if (!existsSync(p)) return (liveCache = { path: p, values: null, why: `no live file ${p} (run scripts/fetch-live-expected.mjs)` });
  try {
    const d = JSON.parse(readFileSync(p, 'utf8'));
    const lm = lastMonthRange();
    const ageH = (Date.now() - Date.parse(d.asOf)) / 3600e3;
    if (d.dateRange?.start !== lm.start || d.dateRange?.end !== lm.end) return (liveCache = { path: p, values: null, why: `live file covers ${d.dateRange?.start}..${d.dateRange?.end}, not last month ${lm.start}..${lm.end}` });
    if (!(ageH < 24)) return (liveCache = { path: p, values: null, why: `live file is ${ageH.toFixed(0)} h old (limit 24 h)` });
    return (liveCache = { path: p, values: liveValuesFromPayload(d), asOf: d.asOf });
  } catch (e) { return (liveCache = { path: p, values: null, why: `live file unreadable: ${e.message}` }); }
}
export function liveStatus() { const l = loadLive(), i = loadInv(); return `logistics: ${l.values ? `live values from ${l.path} (asOf ${l.asOf})` : `frozen values (${l.why})`}; inventory: ${i.values ? `live values from ${i.path} (asOf ${i.asOf})` : `frozen values (${i.why})`}`; }
function resolveLive(g) {
  const v = loadLive().values?.[g.live] ?? loadInv().values?.[g.live];
  return v == null ? { ...g, source: 'frozen' } : { ...g, frozen: g.value, value: v, source: 'live' };
}

// Every number in the answer with its unit: 'pct' (followed by %), 'money' (₹ before it, or Cr / crore / lakh / L after it),
// 'date' (a day next to a month name, or a year), else 'count'. "₹60.93 Cr" / "60.93 crore" → crore numbers.
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
const DATE_AFTER = new RegExp(`^\\s*(?:${MONTH}|[–-]\\s*\\d{1,2}\\s+${MONTH})`, 'i');
const DATE_BEFORE = new RegExp(`${MONTH}\\s*$`, 'i');
export function numbersIn(text) {
  const out = [];
  const src = String(text || '');
  const re = /(₹\s*)?(-?\d[\d,]*(?:\.\d+)?)\s*(%|cr\b|crore|l\b|lakh|k\b)?/gi;
  for (const m of src.matchAll(re)) {
    const n = +m[2].replace(/,/g, '');
    if (!Number.isFinite(n)) continue;
    const u = (m[3] || '').toLowerCase();
    const before = src.slice(Math.max(0, m.index - 12), m.index);
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 12);
    let unit = 'count';
    if (u === '%') unit = 'pct';
    else if (m[1] || u.startsWith('cr') || u.startsWith('l')) unit = 'money';
    else if (DATE_AFTER.test(after) || DATE_BEFORE.test(before) || (/^\d{4}$/.test(m[2]) && n >= 2020 && n <= 2035)) unit = 'date';
    const crore = u.startsWith('cr') ? n : u.startsWith('l') ? n / 100 : u === 'k' ? n * 1000 / 1e7 : n / 1e7;
    out.push({ n: u === 'k' ? n * 1000 : n, crore, unit, at: m.index });
  }
  return out;
}

const fits = (g, x) => (g.unit === 'pct' ? x.unit === 'pct' : g.unit === 'crore' ? x.unit === 'money' : x.unit === 'count' || x.unit === 'money');

// The answer's HEADLINE number in the metric's unit: the first one that is bolded or in the first sentence, whichever comes
// first. The "Unverified, please cross-check <page>:" opening line is skipped.
export function headline(g, text) {
  const t = String(text || '').replace(/^\s*Unverified, please cross-check[^\n]*:\s*/i, '').replace(/^\s+/, '');
  const stop = /(?<!\d)\.(?=\s|$)|\n/.exec(t);
  const firstEnd = stop ? stop.index : t.length;
  const bold = [...t.matchAll(/\*\*([^*]+)\*\*/g)].map(b => [b.index, b.index + b[0].length]);
  const inBold = x => bold.some(([a, b]) => x.at >= a && x.at < b);
  return numbersIn(t).filter(x => fits(g, x) && (x.at < firstEnd || inBold(x))).sort((a, b) => a.at - b.at)[0] || null;
}

export function grade(g, text) {
  const tol = g.relative ? g.value * g.tol / 100 : g.tol;
  const h = headline(g, text);
  return !!h && Math.abs((g.crore ? h.crore : h.n) - g.value) <= tol + 1e-9;
}
const showHead = (g, text) => { const h = headline(g, text); return h ? (g.crore ? `${+h.crore.toFixed(4)} Cr` : `${h.n}${g.unit === 'pct' ? '%' : ''}`) : 'none found'; };

const args = process.argv.slice(2);
const rows = parseCsv(readFileSync(csvPath, 'utf8')).map(r => ({ ...r, g: parseGrade(r.notes, r.expected_answer) })).filter(r => r.g);

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href; // imported by tests: no CLI run
if (!isMain) { /* library use */ } else if (args[0] === '--grade') {
  const saved = JSON.parse(readFileSync(args[1], 'utf8'));
  report(saved);
} else {
  const [base, out, from = '0', to = '99999'] = args;
  const key = process.env.CONNECTOR_API_KEY;
  if (!base || !out || !key) { console.error('usage: node --env-file=.env scripts/grade-test-set.mjs <baseUrl> <out.json> [fromId] [toId]'); process.exit(1); }
  const access = process.env.PULSE_ASK_ACCESS ? JSON.parse(process.env.PULSE_ASK_ACCESS) : { isAdmin: true, tabs: [] };
  const results = [];
  for (const r of rows.filter(r => +r.id >= +from && +r.id <= +to)) {
    const t0 = Date.now(); let status = 0, body = {};
    try {
      const res = await fetch(`${base}/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        body: JSON.stringify({ messages: [{ role: 'user', content: r.question }], access }),
        signal: AbortSignal.timeout(290000),
      });
      status = res.status; body = await res.json().catch(() => ({}));
    } catch (e) { body = { error: String(e.message) }; }
    const text = body.text || body.error || '';
    results.push({ id: r.id, question: r.question, status, seconds: Math.round((Date.now() - t0) / 100) / 10, text, pass: status === 200 && grade(r.g, text) });
    console.log(`${r.id} ${results.at(-1).pass ? 'PASS' : 'FAIL'} [${status}] ${r.question}`);
    writeFileSync(out, JSON.stringify(results, null, 2));
  }
  report(results);
}

function report(results) {
  console.log(`Closed-month logistics rows graded on ${liveStatus()}\n`);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  let pass = 0;
  for (const x of results) {
    const r = byId[x.id]; if (!r) continue;
    const ok = x.status === 200 && grade(r.g, x.text);
    if (ok) pass++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${x.id} ${x.question} · expected ${r.g.value}±${r.g.tol}${r.g.relative ? '%' : ''}${r.g.live ? ` (${r.g.source}${r.g.source === 'live' ? `, frozen ${r.g.frozen}` : ''})` : ''} · headline ${showHead(r.g, x.text)}`);
    if (!ok) console.log(`  got ${String(x.text).slice(0, 240).replace(/\s+/g, ' ')}`);
  }
  console.log(`\n${pass}/${results.length} passed (${results.length ? Math.round(pass / results.length * 100) : 0}%)`);
}
