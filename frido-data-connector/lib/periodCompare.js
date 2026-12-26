// `period_compare` (Phase 2 step 3, plan P2.6): "why did X change" for sales, computed in code in one call.
//
// Data: the Sales page's own data files the hourly snapshot already downloads — pnl-data (MTD) and pnl-data-lastmonth
// (last month), the same shape as /api/bq. While each payload is in memory (lib/snapshotLive.js payload hook) a compact
// daily copy is kept (captureSalesDaily):
//   d2cSku   shopify.resolvedDailySKU: date × SKU × sub-channel (myfrido / mobility) with category, sub-category, gross,
//            units, return revenue. Sums to shopify.daily exactly (the Sales page's D2C gross).
//   d2cDay   shopify.daily: date, gross, gross ex GST, orders, units (D2C India).
//   chDay    dailyArr: date × channel gross / orders / units (every channel on the Sales page).
//   adsDay   ads.daily: date × platform spend (Ads page).
// So every period from the 1st of last month to the latest synced day is covered, with no BigQuery and no 60 MB fetch.
// Older periods return { ok: false } and the agent uses dashboard_api as before.
//
// periodCompare({ scope, current: {start, end}, previous: {start, end} }) returns one text block:
//   1. headline: gross A vs B, Δ ₹, Δ %, orders and units (complete days only: a still-syncing latest day is dropped and the
//      previous period is cut to the same number of days, so Mon–Sat is compared with Mon–Sat)
//   2. decomposition: volume effect (Δ units × previous ASP) + price / mix effect (Δ ASP × current units) = Δ gross exactly;
//      for D2C also orders × AOV
//   3. contributors: sub-channel, category, top sub-categories, top SKUs by Δ gross, each with its share of the change
//   4. daily series side by side with weekdays from the calendar, days ≥ 1.5× or ≤ 0.5× the period's median day flagged
//   5. returns % of gross (provisional when the period ended < 15 days ago), ad spend by platform
// Every number is printed with "(raw n)" so the number check knows it; nothing here is the model's arithmetic.
// Pure apart from the in-memory store; unit-tested in scripts/test-period-compare.mjs on the committed pnl-data files.
import { formatRupees, indianInt } from './format.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY = 86400000;
const dt = iso => new Date(`${iso}T00:00:00Z`);
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(dt(s).getTime() + n * DAY));
const daysBetween = (a, b) => Math.round((dt(b) - dt(a)) / DAY) + 1;
const wd = s => WD[dt(s).getUTCDay()];
const dm = s => { const d = dt(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const rangeText = (a, b) => {
  const da = dt(a), db = dt(b);
  const dates = a === b ? `${dm(a)} ${db.getUTCFullYear()}` : da.getUTCMonth() === db.getUTCMonth() ? `${da.getUTCDate()}–${db.getUTCDate()} ${MON[db.getUTCMonth()]} ${db.getUTCFullYear()}` : `${dm(a)} – ${dm(b)} ${db.getUTCFullYear()}`;
  return daysBetween(a, b) <= 14 ? `${dates} (${wd(a)}–${wd(b)})` : dates;
};
const money = v => `${formatRupees(v)} (raw ${Math.round(v)})`;
const pct = (a, b) => (b ? ((a - b) / Math.abs(b)) * 100 : null);
const pctText = p => (p == null ? 'n/a' : `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`);
const share = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : 'n/a');
// "share of the change" only means something when no single part is bigger than the net change (Suraj, 21 Dec 2026, canary
// 00116: "Heating Belt +₹11.23 L (+2.2% of change)" when the net change was ₹8.26 L). Shares are written as placeholders and
// settled at the end: share of the change when every part fits inside it, otherwise % of the previous period's total.
const SHARE_MARK = '\u0000S';
const shareMark = part => `${SHARE_MARK}${part}\u0000`;
function settleShares(text, dGross, prevGross) {
  const parts = [...text.matchAll(/\u0000S(-?[\d.e+-]+)\u0000/g)].map(m => Math.abs(Number(m[1])));
  const ofChange = dGross !== 0 && parts.every(p => p <= Math.abs(dGross) * 1.0005);
  const body = text.replace(/\u0000S(-?[\d.e+-]+)\u0000/g, (_, v) => {
    const x = Number(v);
    if (ofChange) return share(x, dGross);
    return prevGross ? `${x >= 0 ? '+' : '−'}${Math.abs((x / prevGross) * 100).toFixed(1)}%` : 'n/a';
  });
  return { ofChange, text: ofChange ? body : body.replace(/\bshare_of_(?:total_)?change\b/g, 'pct_of_previous_total') };
}

// ── store ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const store = new Map();   // file name -> { asOf, start, end, d2cSku, skuInfo, d2cDay, chDay, adsDay }

export const CHANNEL_KEYS = { amazon: 'Amazon', flipkart: 'Flipkart', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart', myntra: 'Myntra', ebo: 'EBO', retail: 'EBO', cred: 'CRED', firstcry: 'Firstcry', international: 'International' };

// A string read from JSON.parse can be a slice of the whole 40–55 MB file text, which then stays in memory as long as the
// slice does. Every string kept here is copied out first.
const own = v => (v == null ? v : Buffer.from(String(v), 'utf8').toString('utf8'));

export function captureSalesDaily(name, data) {
  if (!/^pnl-data(?:-lastmonth)?$/.test(name) || !data?.shopify) return null;
  // columns, with each date / SKU / sub-channel string kept once (79 MB as row arrays → ~2 MB)
  const skuInfo = {};
  const src = (data.shopify.resolvedDailySKU || []).filter(r => r?.date && r.sku);
  const n = src.length;
  const d2cSku = { n, date: new Uint16Array(n), sku: new Uint32Array(n), sub: new Uint8Array(n), gross: new Float64Array(n), units: new Float64Array(n), ret: new Float64Array(n), dates: [], skus: [], subs: [] };
  const idx = (list, map, v) => { let i = map.get(v); if (i == null) { i = list.length; list.push(v); map.set(v, i); } return i; };
  const dm_ = new Map(), sm_ = new Map(), bm_ = new Map();
  src.forEach((r, i) => {
    d2cSku.date[i] = idx(d2cSku.dates, dm_, String(r.date));
    d2cSku.sku[i] = idx(d2cSku.skus, sm_, String(r.sku));
    d2cSku.sub[i] = idx(d2cSku.subs, bm_, String(r.subChannel || 'myfrido'));
    const k = d2cSku.skus[d2cSku.sku[i]];
    if (!skuInfo[k]) skuInfo[k] = [String(r.category || 'Other'), String(r.subCategory || r.sku)];
    d2cSku.gross[i] = Number(r.gross) || 0; d2cSku.units[i] = Number(r.units) || 0; d2cSku.ret[i] = Number(r.totalReturnRev) || 0;
  });
  for (const list of [d2cSku.dates, d2cSku.skus, d2cSku.subs]) for (let i = 0; i < list.length; i++) list[i] = own(list[i]);
  const ownInfo = {};
  for (const [k, [c, sc]] of Object.entries(skuInfo)) ownInfo[own(k)] = [own(c), own(sc)];
  const d2cDay = (data.shopify.daily || []).map(r => [own(r.date), Number(r.rev) || 0, Number(r.excRev) || 0, Number(r.orders) || 0, Number(r.units) || 0]);
  const chDay = (data.dailyArr || []).map(r => {
    const o = { date: own(r.date) };
    for (const [k, v] of Object.entries(r)) if (k !== 'date' && !k.includes('_')) o[own(k)] = [Number(v) || 0, Number(r[`${k}_o`]) || 0, Number(r[`${k}_u`]) || 0];
    return o;
  });
  const adsDay = (data.ads?.daily || []).map(r => [own(r.date), own(r.platform), Number(r.spend) || 0]);
  // the Sales page's own D2C category / sub-category totals for the file's whole range (orders are distinct orders, which a
  // sum of days or SKUs cannot give); used by categoryTotals when a question's range is exactly the file's range
  const ordersOf = o => (typeof o === 'number' ? o : Number(o?.size) || 0);
  const catRows = mapObj => Object.entries(mapObj || {}).map(([k, v]) => [own(k), Number(v?.rev) || 0, ordersOf(v?.orders), Number(v?.units) || 0]);
  const cats = { cat: catRows(data.shopify.catMap), sub: catRows(data.shopify.subCatMap) };
  const copy = { asOf: own(data.asOf || data.lastSnapshotUpdated || null), start: own(data.mtdStart), end: own(data.mtdEnd), d2cSku, skuInfo: ownInfo, d2cDay, chDay, adsDay, cats };
  store.set(name, copy);
  return { rows: n, days: d2cDay.length };
}

export function _resetSalesDaily() { store.clear(); }

// every D2C SKU-day row of the merged files: fn(date, sku, sub, gross, units, ret). A date in two files counts once (later file).
function eachSku(m, fn) {
  for (const [fi, c] of m.d2cSku.entries()) {
    for (let i = 0; i < c.n; i++) {
      const d = c.dates[c.date[i]];
      if (m.dateOwner.get(d) !== fi) continue;
      fn(d, c.skus[c.sku[i]], c.subs[c.sub[i]], c.gross[i], c.units[i], c.ret[i]);
    }
  }
}

function merged() {
  const files = [...store.values()].sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const skuInfo = {};
  const d2cSku = [], d2cDay = new Map(), chDay = new Map(), adsDay = [];
  const asOf = [];
  const dateOwner = new Map();   // date -> index of the file whose SKU rows count for it
  for (const f of files) {
    for (const d of f.d2cSku.dates) dateOwner.set(d, d2cSku.length);
    Object.assign(skuInfo, f.skuInfo);
    d2cSku.push(f.d2cSku);
    for (const r of f.d2cDay) d2cDay.set(r[0], r);        // a later file wins a shared date
    for (const r of f.chDay) chDay.set(r.date, r);
    for (const r of f.adsDay) adsDay.push(r);
    if (f.asOf) asOf.push(f.asOf);
  }
  const dates = [...d2cDay.keys()].sort();
  return { skuInfo, d2cSku, dateOwner, d2cDay, chDay, adsDay, first: dates[0] || null, last: dates.at(-1) || null, asOf: asOf.sort().at(-1) || null };
}

export function salesDailyCoverage() {
  const m = merged();
  return m.first ? { start: m.first, end: m.last, asOf: m.asOf } : null;
}

// ── scope ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function scopeOf(text = '') {
  const t = String(text).toLowerCase();
  if (/\bmy\s?frido\b/.test(t)) return 'myfrido';
  if (/\bmobility\b/.test(t)) return 'mobility';
  for (const k of Object.keys(CHANNEL_KEYS)) if (new RegExp(`\\b${k}\\b`).test(t)) return k;
  if (/\b(?:d2c|shopify|website|own site)\b/.test(t)) return 'd2c';
  if (/\b(?:overall|all channels|total|company|business)\b/.test(t)) return 'all';
  return null;
}
const SCOPE_LABEL = s => ({ d2c: 'D2C', myfrido: 'MyFrido (D2C)', mobility: 'Mobility (D2C)', all: 'All channels' }[s] || CHANNEL_KEYS[s] || s);

// daily rows { date, gross, orders, units } for a scope
function dailyFor(m, scope) {
  const out = new Map();
  if (scope === 'd2c') for (const [d, r] of m.d2cDay) out.set(d, { date: d, gross: r[1], orders: r[3], units: r[4] });
  else if (scope === 'myfrido' || scope === 'mobility') {
    eachSku(m, (d, sku, sub, gross, units) => {
      if (sub !== scope) return;
      const x = out.get(d) || { date: d, gross: 0, orders: null, units: 0 };
      x.gross += gross; x.units += units;
      out.set(d, x);
    });
  } else {
    for (const [d, r] of m.chDay) {
      const keys = scope === 'all' ? Object.keys(r).filter(k => k !== 'date') : [CHANNEL_KEYS[scope]];
      let g = 0, o = 0, u = 0, any = false;
      for (const k of keys) if (r[k]) { any = true; g += r[k][0]; o += r[k][1]; u += r[k][2]; }
      if (any) out.set(d, { date: d, gross: g, orders: o, units: u });
    }
  }
  return out;
}

const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0; };
function datesOf(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }

// ── the compare ───────────────────────────────────────────────────────────────────────────────────────────────────────
// ads: false = the person has no Ads / P&L access (lib/pageAccess.js mayReadAds): the ad-spend table is left out entirely.
export function periodCompare({ scope = 'd2c', current, previous } = {}, { today = null, ads = true } = {}) {
  const m = merged();
  if (!m.first) return { ok: false, text: 'period_compare: the Sales data files are not loaded yet. Use dashboard_api.' };
  if (!current?.start || !current?.end || !previous?.start || !previous?.end) return { ok: false, text: 'period_compare needs current {start,end} and previous {start,end} (YYYY-MM-DD).' };
  scope = String(scope || 'd2c').toLowerCase();
  if (scope === 'shopify') scope = 'd2c';
  if (!['d2c', 'myfrido', 'mobility', 'all'].includes(scope) && !CHANNEL_KEYS[scope]) return { ok: false, text: `period_compare: unknown scope "${scope}". Use d2c, myfrido, mobility, all or a channel (${Object.keys(CHANNEL_KEYS).join(', ')}).` };
  if (current.start > m.last) return { ok: false, text: `period_compare: the Sales data files run to ${dm(m.last)}; ${rangeText(current.start, current.end)} is not in them yet. Use dashboard_api.` };
  if (previous.start < m.first || current.start < m.first) return { ok: false, text: `period_compare covers ${rangeText(m.first, m.last)} only (the Sales page's MTD and last-month files). Use dashboard_api for earlier dates.` };

  const notes = [];
  const daily = dailyFor(m, scope);
  // current period: up to the latest day in the data
  let curEnd = current.end > m.last ? m.last : current.end;
  if (curEnd !== current.end) notes.push(`data runs to ${dm(m.last)}: ${rangeText(current.start, current.end)} is compared up to ${dm(curEnd)}`);
  // a still-syncing latest day (orders far below the other days of the period) is dropped
  const d2cOrders = d => m.d2cDay.get(d)?.[3];
  const curDates0 = datesOf(current.start, curEnd);
  if (curDates0.length >= 4) {
    const lastD = curDates0.at(-1);
    const sig = scope === 'myfrido' || scope === 'mobility' || scope === 'd2c' ? d2cOrders : d => daily.get(d)?.orders;
    const med = median(curDates0.slice(0, -1).map(sig).filter(x => x > 0));
    const lo = sig(lastD);
    if (Number.isFinite(lo) && med && lo < 0.4 * med) {
      curEnd = addDays(lastD, -1);
      notes.push(`${dm(lastD)} data still syncing (${indianInt(lo)} orders vs a median of ${indianInt(Math.round(med))}) — excluded`);
    }
  }
  const curDates = datesOf(current.start, curEnd);
  // previous period: the same number of days from its start (Mon–Sat vs Mon–Sat; 1–19 Dec vs 1–19 Nov)
  let prevDates = datesOf(previous.start, previous.end);
  if (prevDates.length > curDates.length && daysBetween(current.start, current.end) === prevDates.length) prevDates = prevDates.slice(0, curDates.length);
  const prevEnd = prevDates.at(-1);

  const sumDays = ds => ds.reduce((a, d) => { const r = daily.get(d); if (r) { a.gross += r.gross; a.units += r.units; if (r.orders != null) a.orders += r.orders; else a.noOrders = true; } else a.missing.push(d); return a; }, { gross: 0, orders: 0, units: 0, noOrders: false, missing: [] });
  const A = sumDays(curDates), Bp = sumDays(prevDates);
  if (A.missing.length || Bp.missing.length) notes.push(`no data for ${[...A.missing, ...Bp.missing].map(dm).join(', ')}`);
  const dGross = A.gross - Bp.gross;
  const head = [
    `period_compare → ${SCOPE_LABEL(scope)} gross revenue (inc GST) · ${rangeText(current.start, curEnd)} vs ${rangeText(previous.start, prevEnd)} · computed by the connector from the Sales page's data files${m.asOf ? ` (as of ${m.asOf})` : ''}`,
    'VERIFICATION: figures are the Sales page\'s own daily numbers, summed here. Quote them as they are; the shares and effects below are computed, do not recompute them.',
    ...(notes.length ? [`NOTE: ${notes.join('; ')}.`] : []),
    '',
    '== headline',
    'metric\tcurrent\tprevious\tchange\tchange_pct',
    `gross_revenue\t${money(A.gross)}\t${money(Bp.gross)}\t${money(dGross)}\t${pctText(pct(A.gross, Bp.gross))}`,
    ...(!A.noOrders && !Bp.noOrders ? [`orders\t${indianInt(A.orders)}\t${indianInt(Bp.orders)}\t${indianInt(A.orders - Bp.orders)}\t${pctText(pct(A.orders, Bp.orders))}`] : []),
    `units\t${indianInt(A.units)}\t${indianInt(Bp.units)}\t${indianInt(A.units - Bp.units)}\t${pctText(pct(A.units, Bp.units))}`,
  ];
  const lines = [...head];

  // decomposition (adds back to Δ gross exactly)
  if (A.units && Bp.units) {
    const aspA = A.gross / A.units, aspB = Bp.gross / Bp.units;
    const vol = (A.units - Bp.units) * aspB, price = (aspA - aspB) * A.units;
    lines.push('', '== why: volume vs price (Δ gross = volume effect + price/mix effect, exactly; units × ASP)', 'effect\tvalue\tshare_of_change\tdetail',
      `volume (units)\t${money(vol)}\t${shareMark(vol)}\tunits ${indianInt(Bp.units)} → ${indianInt(A.units)} at the previous ASP ${formatRupees(aspB, { perUnit: true })}`,
      `price / mix (ASP)\t${money(price)}\t${shareMark(price)}\tASP ${formatRupees(aspB, { perUnit: true })} → ${formatRupees(aspA, { perUnit: true })} (gross ÷ units)`);
    if (!A.noOrders && !Bp.noOrders && A.orders && Bp.orders) {
      const aovA = A.gross / A.orders, aovB = Bp.gross / Bp.orders;
      const ov = (A.orders - Bp.orders) * aovB, ap = (aovA - aovB) * A.orders;
      lines.push('', '== why: orders vs order value (the same change split by orders × AOV)', 'effect\tvalue\tshare_of_change\tdetail', `orders\t${money(ov)}\t${shareMark(ov)}\torders ${indianInt(Bp.orders)} → ${indianInt(A.orders)} at the previous AOV ${formatRupees(aovB, { perUnit: true })}`,
        `order value (AOV)\t${money(ap)}\t${shareMark(ap)}\tAOV ${formatRupees(aovB, { perUnit: true })} → ${formatRupees(aovA, { perUnit: true })} (gross ÷ orders)`);
    }
  }

  // contributors (D2C scopes: SKU rows; channels: one line per channel for "all")
  const inA = new Set(curDates), inB = new Set(prevDates);
  if (scope === 'd2c' || scope === 'myfrido' || scope === 'mobility') {
    const agg = keyFn => {
      const o = new Map();
      eachSku(m, (d, sku, sub, gross, units, ret) => {
        if (scope !== 'd2c' && sub !== scope) return;
        const a = inA.has(d), b = inB.has(d);
        if (!a && !b) return;
        const k = keyFn([d, sku, sub]);
        const x = o.get(k) || { k, a: 0, b: 0, ua: 0, ub: 0, ra: 0, rb: 0 };
        if (a) { x.a += gross; x.ua += units; x.ra += ret; } else { x.b += gross; x.ub += units; x.rb += ret; }
        o.set(k, x);
      });
      return [...o.values()];
    };
    const row = (label, x) => `${label}\t${money(x.a)}\t${money(x.b)}\t${money(x.a - x.b)}\t${pctText(pct(x.a, x.b))}\t${shareMark(x.a - x.b)}\t${indianInt(x.ua)}\t${indianInt(x.ub)}`;
    const hdr = name => `${name}\tcurrent\tprevious\tchange\tchange_pct\tshare_of_total_change\tunits_current\tunits_previous`;
    if (scope === 'd2c') {
      const sc = agg(r => r[2]).sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
      lines.push('', '== by sub-channel', hdr('sub_channel'), ...sc.map(x => row(x.k === 'myfrido' ? 'MyFrido' : x.k === 'mobility' ? 'Mobility' : x.k, x)));
    }
    const cat = agg(r => m.skuInfo[r[1]]?.[0] || 'Other').sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
    lines.push('', '== by category (all categories; sorted by size of change)', hdr('category'), ...cat.map(x => row(x.k, x)));
    // product name (sub-category) → its category, from the same SKU rows (Suraj, 21 Dec 2026, live 00119: "Orthotics Heel Protector"
    // was listed under Footwear and "Orthopaedic Heating Belt" under Orthotics; the P&L master has Orthotics and Personal Care)
    const catOfSub = new Map();
    for (const [, sc] of Object.entries(m.skuInfo)) if (!catOfSub.has(sc[1])) catOfSub.set(sc[1], sc[0]);
    const sub = agg(r => m.skuInfo[r[1]]?.[1] || r[1]).sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
    lines.push('', `== top sub-categories by size of change (${Math.min(8, sub.length)} of ${sub.length}; product name = sub-category)`, `${hdr('sub_category')}\tcategory`, ...sub.slice(0, 8).map(x => `${row(x.k, x)}\t${catOfSub.get(x.k) || 'Other'}`));
    // each moving category's own products: the only rows a bullet about that category may name
    const subRows = agg(r => `${m.skuInfo[r[1]]?.[0] || 'Other'}\u0001${m.skuInfo[r[1]]?.[1] || r[1]}`);
    const topCats = cat.slice(0, 6).map(x => x.k);
    lines.push('', '== products inside each category (top 3 sub-categories of the 6 categories that moved most; a product belongs ONLY to the category it is listed under here)', 'category\tsub_category\tchange\tunits_current\tunits_previous');
    for (const c of topCats) {
      const own = subRows.filter(x => x.k.startsWith(`${c}\u0001`)).sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b)).slice(0, 3);
      for (const x of own) lines.push(`${c}\t${x.k.split('\u0001')[1]}\t${money(x.a - x.b)}\t${indianInt(x.ua)}\t${indianInt(x.ub)}`);
    }
    const sku = agg(r => r[1]).sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
    lines.push('', `== top SKUs by size of change (${Math.min(10, sku.length)} of ${sku.length}; product name = sub-category)`, `${hdr('sku\tsub_category')}\tcategory`,
      ...sku.slice(0, 10).map(x => `${row(`${x.k}\t${m.skuInfo[x.k]?.[1] || ''}`, x)}\t${m.skuInfo[x.k]?.[0] || 'Other'}`));
    // returns % of gross
    const ret = agg(() => 'all')[0] || { ra: 0, rb: 0, a: 0, b: 0 };
    const provisional = today && daysBetween(curEnd, today) - 1 < 15;
    lines.push('', '== returns (return revenue ÷ gross, the Sales page\'s resolved returns)', 'metric\tcurrent\tprevious',
      `return_pct_of_gross\t${ret.a ? ((ret.ra / ret.a) * 100).toFixed(1) + '%' : 'n/a'}\t${ret.b ? ((ret.rb / ret.b) * 100).toFixed(1) + '%' : 'n/a'}`,
      ...(provisional ? ['NOTE: returns for the latest 15 days are still arriving (provisional), so a lower current return % is not yet an improvement.'] : []));
  } else if (scope === 'all') {
    const rows = [];
    const keys = new Set();
    for (const d of [...curDates, ...prevDates]) for (const k of Object.keys(m.chDay.get(d) || {})) if (k !== 'date') keys.add(k);
    for (const k of keys) {
      let a = 0, b = 0;
      for (const d of curDates) a += m.chDay.get(d)?.[k]?.[0] || 0;
      for (const d of prevDates) b += m.chDay.get(d)?.[k]?.[0] || 0;
      rows.push({ k: k === 'Shopify' ? 'D2C' : k, a, b });
    }
    rows.sort((p, q) => Math.abs(q.a - q.b) - Math.abs(p.a - p.b));
    lines.push('', '== by channel', 'channel\tcurrent\tprevious\tchange\tchange_pct\tshare_of_total_change', ...rows.map(x => `${x.k}\t${money(x.a)}\t${money(x.b)}\t${money(x.a - x.b)}\t${pctText(pct(x.a, x.b))}\t${shareMark(x.a - x.b)}`));
  } else {
    lines.push('', `NOTE: category / SKU detail by day is not in the data files for ${SCOPE_LABEL(scope)}; use dashboard_api bq with this channel's subChannel and both ranges if the question needs it.`);
  }

  // daily series, side by side by day number, weekdays from the calendar
  const medA = median(curDates.map(d => daily.get(d)?.gross)), medB = median(prevDates.map(d => daily.get(d)?.gross));
  const flag = (v, med) => (!med || v == null ? '' : v >= 1.5 * med ? 'above 1.5× median day' : v <= 0.5 * med ? 'below 0.5× median day' : '');
  if (curDates.length <= 31) {
    lines.push('', '== daily (day n of each period; weekdays from the calendar)', 'day\tcurrent_date\tcurrent_gross\tcurrent_flag\tprevious_date\tprevious_gross\tprevious_flag');
    const n = Math.max(curDates.length, prevDates.length);
    for (let i = 0; i < n; i++) {
      const a = curDates[i], b = prevDates[i];
      const va = a ? daily.get(a)?.gross : null, vb = b ? daily.get(b)?.gross : null;
      lines.push(`${i + 1}\t${a ? `${wd(a)} ${dm(a)}` : ''}\t${va != null ? money(va) : ''}\t${flag(va, medA)}\t${b ? `${wd(b)} ${dm(b)}` : ''}\t${vb != null ? money(vb) : ''}\t${flag(vb, medB)}`);
    }
  }

  // weekends: Sat / Sun only, each period's against the other's (Suraj, 21 Dec 2026, live 00119: "flat weekend the prior week
  // (Mon 7 Dec … spike day)" cited a Monday as the weekend)
  const wkend = ds => ds.filter(d => [0, 6].includes(dt(d).getUTCDay()) && daily.get(d));
  const wA = wkend(curDates), wB = wkend(prevDates);
  const wSum = ds => ds.reduce((t, d) => t + daily.get(d).gross, 0);
  const wDays = ds => (ds.length === 1 ? `${wd(ds[0])} ${dm(ds[0])}` : `${wd(ds[0])} ${dt(ds[0]).getUTCDate()}–${wd(ds.at(-1))} ${dm(ds.at(-1))}`);
  let weekendLine = null;
  if (wA.length && wB.length) {
    const ga = wSum(wA), gb = wSum(wB);
    weekendLine = `Weekend (${wDays(wA)}) ${formatRupees(ga)} vs the previous weekend (${wDays(wB)}) ${formatRupees(gb)}, ${pctText(pct(ga, gb))}.`;
    lines.push('', '== weekends (Saturday and Sunday only; a weekend sentence compares these two rows and nothing else)', 'period\tdays\tgross\tper_day',
      `current\t${wDays(wA)}\t${money(ga)}\t${money(ga / wA.length)}`, `previous\t${wDays(wB)}\t${money(gb)}\t${money(gb / wB.length)}`,
      `weekend_sentence\t${weekendLine}`);
  }

  // ad spend by platform (Ads page; all platforms)
  const spend = (ds) => { const s = new Set(ds); const o = {}; for (const r of m.adsDay) if (s.has(r[0])) o[r[1]] = (o[r[1]] || 0) + r[2]; return o; };
  const sa = spend(curDates), sb = spend(prevDates);
  const plats = [...new Set([...Object.keys(sa), ...Object.keys(sb)])].sort((p, q) => (sa[q] || 0) - (sa[p] || 0));
  if (plats.length && ads) {
    const ta = plats.reduce((t, p) => t + (sa[p] || 0), 0), tb = plats.reduce((t, p) => t + (sb[p] || 0), 0);
    lines.push('', '== ad spend by platform (Ads page, all platforms; CRED additional spend not included)', 'platform\tcurrent\tprevious\tchange_pct',
      ...plats.map(p => `${p}\t${money(sa[p] || 0)}\t${money(sb[p] || 0)}\t${pctText(pct(sa[p] || 0, sb[p] || 0))}`),
      `TOTAL\t${money(ta)}\t${money(tb)}\t${pctText(pct(ta, tb))}`);
  }
  const settled = settleShares(lines.join('\n'), dGross, Bp.gross);
  const shareRule = settled.ofChange
    ? 'the top 3 contributors with their ₹ change and their share of the change (share_of_total_change)'
    : 'the top 3 contributors with their ₹ change, and if a % is given, the pct_of_previous_total column written as "x% of the previous period" — never "% of the change": single contributors are bigger than the net change here';
  const text = `${settled.text}\n\nWRITE: the headline line (gross current vs previous, change %); one line on volume vs price (₹ effects; ASP / AOV in whole rupees as given); ${shareRule}; ${ads ? 'one line each on returns and ad spend if they moved' : 'one line on returns if they moved (ad spend is not available to this person: never mention it)'}; one line on what this data cannot say (no promotions calendar, no traffic data). Name a day only from the daily table, with its weekday as given. A product named under a category must come from that category's rows in "products inside each category" (its category column elsewhere); never list a product under another category. A weekend sentence compares Sat/Sun with Sat/Sun from the weekends table; never call a Monday–Friday day part of a weekend.`;
  return { ok: true, text, meta: { scope, current: { start: current.start, end: curEnd }, previous: { start: previous.start, end: prevEnd }, dGross, prevGross: Bp.gross, ofChange: settled.ofChange } };
}

// ── routing: a sales "why did it change" question gets the compare in code, before the first model call ──────────────
// Only plain sales questions (revenue / sales / orders / units / AOV / ASP) with a change word and a resolvable period.
// Returns, RTO, delivery, ads, margins, P&L and stock questions are left to the agent (other definitions and tools).
const SALES_WORDS = /\b(?:revenue|sales|gmv|gross|orders?|units?|aov|asp|business|topline)\b/i;
const CHANGE_WORDS = /\b(?:why|what (?:drove|caused|changed)|drivers?|reasons?|change[ds]?|vs\.?|versus|compared?|comparison|drop(?:ped)?|declin(?:e|ed)|fell|fall(?:en)?|down|dip(?:ped)?|grew|growth|increased?|decreased?|rose|rise|up)\b/i;
const NOT_SALES = /\b(?:rto|returns?|cancel\w*|deliver\w*|courier|ndr|fasr|tat|ads?|ad spend|spend|roas|cac|cpc|ctr|campaigns?|margin|cm1|cm2|cogs|p&l|pnl|profit|inventory|stock|doi|oos|customers?|repeat|retention|refund|exchange)\b/i;
export function planCompare(question, resolve, previous) {
  const q = String(question || '');
  if (!SALES_WORDS.test(q) || !CHANGE_WORDS.test(q) || NOT_SALES.test(q)) return null;
  const r = resolve(q);
  if (!r || r.empty || !r.start || !r.end) return null;
  const prev = r.compare || previous(r);
  if (!prev?.start || !prev?.end) return null;
  return { scope: scopeOf(q) || 'all', current: { start: r.start, end: r.end }, previous: { start: prev.start, end: prev.end } };
}

// ── answer check: "x% of (the) change" in the written answer (Suraj, 21 Dec 2026, canary 00116) ─────────────────────────
// The net change and the previous total come from the period_compare headline in the tool texts. For each "₹A … x% of the
// change": when |A| is bigger than the net change the phrase becomes "x% of the previous period" (A ÷ previous total); when it
// fits, a wrong x is replaced by A ÷ net change. Lines without a ₹ amount before the % are left alone.
const OF_CHANGE = /([+−-]?)(\d+(?:\.\d+)?)\s?%\s+of\s+(?:the\s+)?(?:total\s+|net\s+|overall\s+)?change\b/gi;
export function compareFacts(toolTexts = []) {
  const t = [...toolTexts].reverse().find(x => String(x).startsWith('period_compare →'));
  if (!t) return null;
  const m = /^gross_revenue\t[^\t]*\(raw (-?\d+)\)\t[^\t]*\(raw (-?\d+)\)\t[^\t]*\(raw (-?\d+)\)/m.exec(t);
  return m ? { cur: Number(m[1]), prev: Number(m[2]), net: Number(m[3]) } : null;
}
export function compareShareFix(text, toolTexts) {
  const f = compareFacts(toolTexts);
  const s = String(text || '');
  if (!f || !f.net || !f.prev) return s;
  return s.split('\n').map(line => line.replace(OF_CHANGE, (whole, sign, num, at) => {
    const before = line.slice(0, at);
    const rs = [...before.matchAll(/([+−-]?)₹\s?(\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(Cr|L|K)?(?![A-Za-z0-9])/g)].at(-1);
    if (!rs) return whole;
    const a = Number(rs[2].replace(/,/g, '')) * ({ Cr: 1e7, L: 1e5, K: 1e3 }[rs[3]] || 1) * (/[−-]/.test(rs[1]) ? -1 : 1);
    const dec = (num.split('.')[1] || '').length;
    const fmt = v => `${sign || v < 0 ? (v < 0 ? '−' : '+') : ''}${Math.abs(v).toFixed(Math.max(1, dec))}%`;
    if (Math.abs(a) > Math.abs(f.net) * 1.0005) return `${fmt((a / f.prev) * 100)} of the previous period`;
    const want = (a / f.net) * 100, shown = Number(num) * (/[−-]/.test(sign) ? -1 : 1);
    const unit = rs[3] ? { Cr: 1e7, L: 1e5, K: 1e3 }[rs[3]] : 1;
    const tol = 0.5 * 10 ** -dec + ((unit * 0.005 * (rs[2].includes('.') ? 1 : 100)) / Math.abs(f.net)) * 100;
    if (Math.abs(Math.abs(shown) - Math.abs(want)) <= tol) return whole;
    return whole.replace(`${sign}${num}`, fmt(want).replace(/%$/, ''));
  })).join('\n');
}

// ASP / AOV written in K ("₹1,392 → ₹1.34 K"): per-unit and per-order values are whole rupees. The whole-rupee value is taken
// from a tool text's ASP / AOV line that rounds to the K figure; with none, the K figure stays (the guard flags it).
const PER_WORD = /\b(?:ASP|AOV|average selling price|average order value|avg\.? selling price|avg\.? order value|revenue per (?:unit|order))\b/i;
export function perUnitWholeFix(text, toolTexts = []) {
  const s = String(text || '');
  const whole = [];
  for (const l of toolTexts.join('\n').split('\n')) if (PER_WORD.test(l)) for (const m of l.matchAll(/₹\s?(\d{1,3}(?:,\d{2,3})+|\d{3,5})(?![\d.,]*\s?(?:Cr|L|K)\b)/g)) whole.push(Number(m[1].replace(/,/g, '')));
  if (!whole.length) return s;
  return s.split('\n').map(line => {
    const w = PER_WORD.exec(line);
    if (!w) return line;
    const head = line.slice(0, w.index + w[0].length);
    const tail = line.slice(w.index + w[0].length).replace(/^([^\n]{0,60}?)₹\s?(\d+(?:\.\d+)?)\s?K\b/, (all, pre, k) => {
      const dec = (k.split('.')[1] || '').length;
      const hit = whole.find(v => (v / 1000).toFixed(dec) === Number(k).toFixed(dec));
      return hit ? `${pre}₹${indianInt(hit)}` : all;
    });
    const tail2 = tail.replace(/^([^\n]{0,60}?(?:→|->|\bto\b)\s*\**)₹\s?(\d+(?:\.\d+)?)\s?K\b/, (all, pre, k) => {
      const dec = (k.split('.')[1] || '').length;
      const hit = whole.find(v => (v / 1000).toFixed(dec) === Number(k).toFixed(dec));
      return hit ? `${pre}₹${indianInt(hit)}` : all;
    });
    return head + tail2;
  }).join('\n');
}


// ── answer check: products under the wrong category (Suraj, 21 Dec 2026, live 00119) ──────────────────────────────────────
// A bullet labelled with a category (the label: bold, or before the first ":" / "—") may name only that category's own
// products. Product names are the sub-categories and SKUs of the Sales data files (each belongs to one category, as on the
// P&L / product master). A product listed under another category is taken out of that bullet and moved: to the bullet of
// its own category when the answer has one, else to a new bullet "**<its category>**: …" after the block.
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAME_EDGE = n => `(?<![A-Za-z0-9])(?:${n})(?![A-Za-z0-9])`;
const lastCompare = toolTexts => [...toolTexts].reverse().find(x => String(x).startsWith('period_compare →'));
function productCats(toolText) {
  const prod = new Map();   // lower-case name -> category
  const cats = new Set();
  for (const [sku, [c, sc]] of Object.entries(merged().skuInfo)) {
    cats.add(c);
    prod.set(sku.toLowerCase(), c);
    if (sc && sc !== sku) prod.set(sc.toLowerCase(), c);
  }
  // the tool text's own category columns (also when the store has been reset, e.g. in tests)
  let blk = '';
  for (const l of String(toolText).split('\n')) {
    if (l.startsWith('== ')) { blk = l; continue; }
    const c = l.split('\t');
    if (blk.startsWith('== by category') && c.length > 3 && c[0] !== 'category') cats.add(c[0]);
    if (blk.startsWith('== products inside each category') && c.length > 3 && c[0] !== 'category') { cats.add(c[0]); prod.set(c[1].toLowerCase(), c[0]); }
    if (blk.startsWith('== top sub-categories') && c.length > 8 && c[0] !== 'sub_category') prod.set(c[0].toLowerCase(), c.at(-1));
  }
  for (const c of cats) prod.delete(c.toLowerCase());   // "Others" is both: it counts as a category
  return { prod, cats };
}
export function categoryProductFix(text, toolTexts = []) {
  const s = String(text || '');
  const t = lastCompare(toolTexts);
  if (!t || !/== by category/.test(t)) return s;
  const { prod, cats } = productCats(t);
  if (!prod.size || !cats.size) return s;
  const prodRe = new RegExp(NAME_EDGE([...prod.keys()].sort((a, b) => b.length - a.length).map(reEsc).join('|')), 'gi');
  const catRe = new RegExp(NAME_EDGE([...cats].sort((a, b) => b.length - a.length).map(reEsc).join('|')), 'gi');
  const catName = new Map([...cats].map(c => [c.toLowerCase(), c]));
  const lines = s.split('\n');
  const BULLET = /^(\s*)((?:[-*•]|\d+[.)])\s+)/;
  const stack = [];            // { indent, cat, i }
  const labelLine = new Map(); // category -> first line labelled with it
  const moved = [];            // { cat, seg, root }
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const bm = BULLET.exec(line);
    const indent = bm ? bm[1].length : -1;
    // products first, so "Orthotics Heel Protector" is a product and not the category "Orthotics"
    const prods = [...line.matchAll(prodRe)].map(m => ({ s: m.index, e: m.index + m[0].length, cat: prod.get(m[0].toLowerCase()) }));
    let masked = line;
    for (const p of prods) masked = masked.slice(0, p.s) + ' '.repeat(p.e - p.s) + masked.slice(p.e);
    // the label: bold text, else the text before the first ":" / " — " / " – " (and before the first product)
    const body = bm ? bm[0].length : line.search(/\S/);
    const boldM = /^\*\*([^*]+)\*\*/.exec(masked.slice(body));
    const cut = masked.slice(body).search(/:|\s[—–]\s/);
    const labelEnd = boldM ? body + boldM[0].length : cut >= 0 ? body + cut : -1;
    const firstProd = prods.length ? prods[0].s : Infinity;
    const labelCats = labelEnd > 0 && labelEnd <= firstProd ? [...new Set([...masked.slice(body, labelEnd).matchAll(catRe)].map(m => catName.get(m[0].toLowerCase())))] : [];
    while (stack.length && stack.at(-1).indent >= indent && indent >= 0) stack.pop();
    if (indent < 0) stack.length = 0;   // a paragraph or heading ends the list
    let ctx = null;
    if (labelCats.length === 1) {
      ctx = labelCats[0];
      stack.push({ indent: Math.max(indent, -0.5), cat: ctx, i });
      if (!labelLine.has(ctx)) labelLine.set(ctx, i);
      if (indent < 0 && /:\s*$/.test(line)) stack[stack.length - 1].indent = -1;   // "**Footwear**:" heading over a list
      else if (indent < 0) stack.length = 0;
    } else if (labelCats.length > 1) {
      stack.push({ indent, cat: null, i });
      continue;
    } else if (stack.length && stack.at(-1).indent < indent) {
      ctx = stack.at(-1).cat;
    }
    if (!ctx) continue;
    const wrong = prods.filter(p => p.cat && p.cat !== ctx && (labelCats.length !== 1 || p.s >= labelEnd));
    if (!wrong.length) continue;
    // paren depth per character, so commas inside "(1,797 → 2,799, +56%)" do not split
    const depth = []; let d = 0;
    for (let k = 0; k < line.length; k++) { if (line[k] === '(') d++; depth[k] = d; if (line[k] === ')') d = Math.max(0, d - 1); }
    const sepAt = k => depth[k] === 0 && (line[k] === ',' || line[k] === ';' || line[k] === ':' || ((line[k] === '—' || line[k] === '–') && line[k - 1] === ' '));
    const root = stack.find(x => x.cat === ctx)?.i ?? i;
    let out = line;
    const done = [];   // segments already moved: a name and its SKU in one segment move once
    for (const p of [...wrong].reverse()) {
      if (done.some(([a, b]) => p.s >= a && p.e <= b)) continue;
      let L = p.s - 1; while (L >= body && !sepAt(L)) L--;
      let R = p.e; while (R < line.length && !sepAt(R) && !(line[R] === '.' && depth[R] === 0 && (R + 1 === line.length || line[R + 1] === ' ') && !/\d/.test(line[R - 1] || ''))) R++;
      done.push([L + 1, R]);
      if (L < Math.max(body, labelEnd) && ctx !== labelCats[0]) {
        // the whole line is the product (a sub-bullet under the category): move the line itself
        moved.push({ cat: p.cat, seg: line.slice(body).trim(), root });
        out = null;
        break;
      }
      const seg = line.slice(L + 1, R).trim().replace(/^and\s+/i, '');
      moved.push({ cat: p.cat, seg, root });
      const leftSep = line[L];
      if (leftSep === ',' || leftSep === ';') out = out.slice(0, L) + out.slice(R);
      else out = out.slice(0, L + 1) + (line[R] === ',' || line[R] === ';' ? out.slice(R + 1) : out.slice(R));
    }
    if (out != null) out = out.replace(/\s+,/g, ',').replace(/:\s*[,;]\s*/, ': ').replace(/[,;]\s*(?=\.?\s*$)/, '').replace(/:\s*\.?\s*$/, '').replace(/ {2,}/g, ' ');
    lines[i] = out;
    changed = true;
  }
  if (!changed) return s;
  // put each moved product with its own category
  const after = new Map();   // line index -> lines to insert after it
  const blockEnd = i0 => {
    const ind = (BULLET.exec(lines[i0] || '') || [, ''])[1].length;
    let j = i0;
    for (let k = i0 + 1; k < lines.length; k++) {
      if (lines[k] == null) { j = k; continue; }
      const bm = BULLET.exec(lines[k]);
      if (bm && bm[1].length > ind) j = k; else break;
    }
    return j;
  };
  for (const mv of moved) {
    const li = labelLine.get(mv.cat);
    if (li != null && lines[li] != null) {
      const end = blockEnd(li);
      if (end > li) {
        const childInd = (BULLET.exec(lines[end] || '') || [, '  '])[1];
        (after.get(end) || after.set(end, []).get(end)).push(`${childInd}- ${mv.seg}`);
      } else {
        const dot = /\.\s*$/.test(lines[li]) || /\.$/.test(mv.seg);
        lines[li] = `${lines[li].replace(/[.\s]+$/, '')}; ${mv.seg.replace(/\.$/, '')}${dot ? '.' : ''}`;
      }
    } else {
      const end = blockEnd(mv.root);
      const ind = (BULLET.exec(lines[mv.root] || '') || [, ''])[1];
      const line = `${ind}- **${mv.cat}**: ${mv.seg}`;
      (after.get(end) || after.set(end, []).get(end)).push(line);
    }
  }
  // products of one category that had no bullet of its own share the new bullet
  const merged2 = [];
  for (let k = 0; k < lines.length; k++) {
    if (lines[k] != null) merged2.push(lines[k]);
    const add = after.get(k);
    if (!add) continue;
    const seen = new Map();
    for (const a of add) {
      const m = /^(\s*- \*\*([^*]+)\*\*: )(.*)$/.exec(a);
      if (m && seen.has(m[2])) { merged2[seen.get(m[2])] += `; ${m[3]}`; continue; }
      merged2.push(a);
      if (m) seen.set(m[2], merged2.length - 1);
    }
  }
  return merged2.join('\n');
}

// ── answer check: weekend sentences (Suraj, 21 Dec 2026, live 00119) ─────────────────────────────────────────────────────
// A sentence about the weekend that cites a Monday–Friday day ("flat weekend the prior week (Mon 7 Dec … spike day)") is
// replaced by the period_compare weekend sentence (Sat/Sun vs Sat/Sun, computed). Sentences that also talk about weekdays
// are left alone.
const WEEKDAY_NAME = /\b(?:Mon(?:day)?|Tue(?:s|sday)?|Wed(?:nesday)?|Thu(?:r|rs|rsday)?|Fri(?:day)?)\b/;
export function weekendFix(text, toolTexts = []) {
  const s = String(text || '');
  const t = lastCompare(toolTexts);
  const ws = t && /^weekend_sentence\t(.+)$/m.exec(t);
  if (!ws) return s;
  const wdOf = new Map();
  for (const l of t.split('\n')) for (const m of l.matchAll(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (\d{1,2} [A-Z][a-z]{2})\b/g)) wdOf.set(m[2], m[1]);
  const weekdayCited = sent => WEEKDAY_NAME.test(sent)
    || [...sent.matchAll(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g)].some(m => /^(?:Mon|Tue|Wed|Thu|Fri)$/.test(wdOf.get(`${Number(m[1])} ${m[2]}`) || ''));
  let used = s.includes(ws[1]);
  return s.split('\n').map(line => {
    if (!/\bweekends?\b/i.test(line)) return line;
    const m = /^(\s*(?:(?:[-*•]|\d+[.)])\s+)?(?:\*\*[^*]+\*\*:?\s*)?)(.*)$/.exec(line);
    const sents = m[2].match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [m[2]];
    let hit = false;
    const outS = [];
    for (const x of sents) {
      if (/\bweekends?\b/i.test(x) && !/\bweekdays?\b/i.test(x) && weekdayCited(x)) {
        hit = true;
        if (!used) { outS.push(` ${ws[1]}`); used = true; }
      } else outS.push(x);
    }
    if (!hit) return line;
    const rest = outS.join('').trim();
    return rest ? `${m[1]}${rest}` : null;
  }).filter(l => l != null).join('\n');
}


// ── category totals (Suraj, 21 Dec 2026, canary 00116: "Top 5 D2C categories by gross revenue last month" took 27 s, 16 s of it
// an uncached dashboard_api bq read). Served from memory:
//   - range = a Sales data file's own range (last month, month to date): the page's catMap / subCatMap, orders included;
//   - any other covered range: the daily SKU copy summed (gross and units; orders by category are distinct orders and are not
//     in the daily copy, so that column is left out).
// D2C, MyFrido and Mobility only (marketplaces have no category split in these files).
export function categoryTotals({ scope = 'd2c', start, end, level = 'category', daily = false } = {}) {
  if (!['d2c', 'myfrido', 'mobility'].includes(scope)) return { ok: false, text: `category totals cover D2C only (asked: ${SCOPE_LABEL(scope)}).` };
  const m = merged();
  if (!m.first || !start || !end || start < m.first || end > m.last || start > end) return { ok: false, text: `category totals: ${start}..${end} is outside the data files (${m.first}..${m.last}).` };
  const sub = level === 'sub_category';
  const file = scope === 'd2c' && !daily ? [...store.values()].find(f => f.start === start && f.end === end && f.cats?.cat?.length) : null;
  let rows, exact = false;
  if (file) {
    exact = true;
    rows = (sub ? file.cats.sub : file.cats.cat).map(([k, g, o, u]) => ({ k, g, o, u }));
  } else {
    const days = new Set(datesOf(start, end));
    const o = new Map();
    eachSku(m, (d, sku, sb, gross, units) => {
      if (!days.has(d) || (scope !== 'd2c' && sb !== scope)) return;
      const k = (sub ? m.skuInfo[sku]?.[1] : m.skuInfo[sku]?.[0]) || 'Other';
      const x = o.get(k) || { k, g: 0, o: null, u: 0 };
      x.g += gross; x.u += units; o.set(k, x);
    });
    rows = [...o.values()];
  }
  rows = rows.filter(r => r.g || r.u).sort((a, b) => b.g - a.g);
  const tot = rows.reduce((t, r) => ({ g: t.g + r.g, u: t.u + r.u, o: r.o == null || t.o == null ? null : t.o + r.o }), { g: 0, u: 0, o: 0 });
  const withOrders = exact && rows.every(r => r.o != null);
  const name = sub ? 'sub_category' : 'category';
  const lines = [
    `category_totals → ${SCOPE_LABEL(scope)} gross revenue (inc GST) by ${sub ? 'sub-category' : 'category'} · ${rangeText(start, end)} · computed by the connector from the Sales page's ${exact ? 'own category table for this range' : 'daily SKU data, summed'}${m.asOf ? ` (as of ${m.asOf})` : ''}`,
    'VERIFICATION: figures are the Sales page\'s own numbers. Quote them as they are; ranks, shares and the total are computed here, do not recompute them.',
    ...(withOrders ? [] : ['NOTE: orders by category are not in the daily data for this range (an order can hold several categories); give gross and units only.']),
    '',
    `rank\t${name}\tgross\tshare_of_total\t${withOrders ? 'orders\t' : ''}units`,
    ...rows.map((r, i) => `${i + 1}\t${r.k}\t${money(r.g)}\t${share(r.g, tot.g)}\t${withOrders ? `${indianInt(r.o)}\t` : ''}${indianInt(r.u)}`),
    `TOTAL\tall ${rows.length} ${sub ? 'sub-categories' : 'categories'}\t${money(tot.g)}\t100.0%\t${withOrders ? 'n/a (one order can span categories)\t' : ''}${indianInt(tot.u)}`,
    '',
    'WRITE: headline = the top one with its gross and share; the table of the ranks asked for (top 5 if asked, else top 10) with gross, share, units (and orders if given); one line on what the shown ones add up to as a share of the total (sum the share_of_total values shown). Source: Sales page.',
  ];
  return { ok: true, text: lines.join('\n'), meta: { scope, start, end, exact, rows: rows.length } };
}

const CATEGORY_WORDS = /\b(?:categor(?:y|ies)|sub-?\s?categor(?:y|ies))\b/i;
// "Top 5 D2C categories by gross revenue last month", "category-wise sales this month", "sales by sub-category in Nov".
export function planCategory(question, resolve) {
  const q = String(question || '');
  if (!CATEGORY_WORDS.test(q) || NOT_SALES.test(q) || CHANGE_WORDS.test(q)) return null;
  if (!SALES_WORDS.test(q) && !/\b(?:top|best|biggest|largest|leading)\b/i.test(q)) return null;
  const scope = scopeOf(q) || 'd2c';
  if (!['d2c', 'myfrido', 'mobility'].includes(scope)) return null;
  const r = resolve(q);
  if (!r || r.empty || !r.start || !r.end || r.compare) return null;
  return { scope, start: r.start, end: r.end, level: /\bsub-?\s?categor/i.test(q) ? 'sub_category' : 'category' };
}
