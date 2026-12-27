// Purchase cost by vendor and month (25 Dec 2026). Live miss: "Purchase cost of travel neck pillow through different vendors in
// last 3 months" was answered from the P&L COGS rate card (one month, no vendors, units sold 0). A purchase / vendor / supplier /
// landed-cost question is about what we PAID each vendor, which is the P&L → Product Cost Analysis page's data:
//   the Tally purchase register in Supabase — purchase_ledger_domestic (invoice value excl. GST) and purchase_ledger_import
//   (goods + duty + freight + CHA = landed) — mapped to SKUs with the item master's Tally-name mapping (BigQuery), and run
//   through the PAGE'S OWN calc (vendor/pc/pc-bundle.mjs, scripts/build-pc-bundle.mjs): Purchase vouchers only, debit-note
//   re-bookings, stockist buy-backs, excluded vendors, reviewer-excluded lines and sample shipments left out.
// Rate = Σ value ÷ Σ qty (the page's rule), per product (sub-category) × vendor × month, plus per-vendor and per-month totals.
// The date is the purchase invoice (Tally voucher) date; there are no PO / GRN numbers in this data (said when asked).
// Access: P&L → Product Cost Analysis per source (lib/pageAccess.js checkPurchaseCost).
// Pure apart from deps: { access() → {ok, domestic, import, text}, catalog() → { products: [{sub, category, skus:[{code}]}] },
//   load() → { dom, imp } (computeDomestic / computeImport results), today: 'YYYY-MM-DD' }.
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatRupees, indianInt } from './format.js';

// ── vendor display names (25 Dec 2026): one name per supplier for grouping; raw Tally names kept for the details ──
// knowledge/vendor-aliases.json (explicit spellings) + an automatic rule: names equal after dropping spacing, punctuation and
// legal-form words are one vendor. The display name = the alias target, else the spelling with the most purchase value.
const LEGAL = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'co', 'company', 'ind', 'industries', 'industry', 'ms', 'the', 'supplier', 'suppliers', 'vendor']);   // + Tally's "-Supplier" ledger tag
export const vendorKey = s => String(s || '').toLowerCase().replace(/m\/s/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !LEGAL.has(w)).join('');
let ALIAS = null;
function aliasMap() {
  if (ALIAS) return ALIAS;
  ALIAS = new Map();
  try {
    const j = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'knowledge', 'vendor-aliases.json'), 'utf8'));
    for (const [to, froms] of Object.entries(j.aliases || {})) for (const f of [to, ...froms]) ALIAS.set(vendorKey(f), to);
  } catch { /* no file: the automatic rule only */ }
  return ALIAS;
}
export function _setVendorAliases(obj) { ALIAS = null; if (obj) { ALIAS = new Map(); for (const [to, froms] of Object.entries(obj)) for (const f of [to, ...froms]) ALIAS.set(vendorKey(f), to); } }
// lines → the same lines with vendor = display name and raw = the Tally name; merged: [{ name, raws: [...] }] (2+ spellings)
export function displayVendors(lines) {
  const groups = new Map();   // group key → Map(raw → value)
  const keyOf = raw => { const k = vendorKey(raw); const a = aliasMap().get(k); return a ? `alias:${a}` : `auto:${k || raw}`; };
  for (const l of lines) { const g = keyOf(l.vendor); const m = groups.get(g) || new Map(); m.set(l.vendor, (m.get(l.vendor) || 0) + l.value); groups.set(g, m); }
  const name = new Map(), merged = [];
  for (const [g, m] of groups) {
    const tagged = s => /\b(?:suppliers?|vendor)\b/i.test(s);   // prefer the plain spelling over a "-Supplier" ledger tag
    const n = g.startsWith('alias:') ? g.slice(6) : [...m].sort((a, b) => tagged(a[0]) - tagged(b[0]) || b[1] - a[1])[0][0];
    name.set(g, n);
    if (m.size > 1 || (g.startsWith('alias:') && ![...m.keys()].includes(n))) merged.push({ name: n, raws: [...m.keys()].sort() });
  }
  return { lines: lines.map(l => ({ ...l, raw: l.vendor, vendor: name.get(keyOf(l.vendor)) })), merged };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mName = m => { const [y, mm] = String(m).split('-').map(Number); return `${MON[mm - 1]} ${y}`; };
const mShort = m => MON[Number(String(m).slice(5, 7)) - 1];
const dName = d => { const [y, m, dd] = String(d).split('-').map(Number); return `${dd} ${MON[m - 1]} ${y}`; };
const addMonths = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthsBetween = (a, b) => { const out = []; for (let m = a; m <= b && out.length < 36; m = addMonths(m, 1)) out.push(m); return out; };
const keyOf = s => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');   // = the page's skuKey
const rs = n => formatRupees(n, { perUnit: true });
const rsBig = n => formatRupees(n);
const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);
const sgn = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}%`;

// "purchase cost", "buying price", "vendor-wise rate", "supplier", "landed cost", "PO / GRN rate" → this route. A QC / Amazon VC
// "PO rate" is a SELLING price (P&L S&D) and stays with the P&L.
export const wantsPurchaseCost = intent => !!intent?.metrics?.includes('purchase_cost') && !/^(amazon_vc|blinkit|instamart|zepto)$/.test(String(intent?.subChannel || intent?.channel || ''));
export const ASKS_PO_GRN = /\b(?:po|grn)s?\b|purchase order|goods receipt/i;

// The months asked. "last N months" here = the N months ending THIS month (Oct, Nov, Dec MTD on 25 Dec), as purchase questions
// mean it; no period = the last 3 months the same way. → { from, to (dates), months, label, note }
export function monthsAsked(intent, today) {
  const cur = today.slice(0, 7);
  const p = intent?.period;
  // "last N months" = the N COMPLETE months (one rule with lib/dateRange.js and the P&L months answer, 25 Dec 2026); this month to
  // date is returned as `mtd` and shown separately only when it has purchases
  const n = p?.kind === 'last_n_months' ? (p.months || monthsBetween(p.start.slice(0, 7), p.end.slice(0, 7)).length) : !p || p.empty ? 3 : 0;
  if (n) {
    const months = monthsBetween(addMonths(cur, -n), addMonths(cur, -1));
    const last = months.at(-1), to = new Date(Date.UTC(+last.slice(0, 4), +last.slice(5, 7), 0)).toISOString().slice(0, 10);
    const label = months.length === 1 ? mName(last) : months[0].slice(0, 4) === last.slice(0, 4) ? `${mShort(months[0])} – ${mShort(last)} ${last.slice(0, 4)}` : `${mName(months[0])} – ${mName(last)}`;
    const mtd = { from: `${cur}-01`, to: today, months: [cur], label: `${mName(cur)} month to date` };
    return { from: `${months[0]}-01`, to, months, label, mtd, note: `${p ? `Last ${n} months` : 'No period named: the last 3 months'} = ${months.map(mShort).join(', ')} (complete months).` };
  }
  const from = p.start, to = p.end > today ? today : p.end;
  const months = monthsBetween(from.slice(0, 7), to.slice(0, 7));
  return { from, to, months, label: months.length === 1 ? mName(months[0]) : `${mName(months[0])} – ${mName(months.at(-1))}`, note: null };
}

// The products (sub-categories) and their SKU keys the question is about (same rule as lib/unitCost.js).
export function scopeOf(entity, catalog) {
  const prods = catalog?.products || [];
  if (!entity) return null;
  if (entity.level === 'sku') {
    const code = keyOf(entity.name);
    const p = prods.find(x => x.skus.some(s => keyOf(s.code) === code));
    return [{ sub: p?.sub || String(entity.name).toUpperCase(), keys: [code] }];
  }
  if (entity.level === 'category') {
    const c = String(entity.name).toLowerCase();
    return prods.filter(p => String(p.category).toLowerCase() === c).map(p => ({ sub: p.sub, keys: p.skus.map(s => keyOf(s.code)) }));
  }
  return (entity.names || [entity.name]).map(n => {
    const p = prods.find(x => x.sub.toLowerCase() === String(n).toLowerCase());
    return { sub: p?.sub || n, keys: p ? p.skus.map(s => keyOf(s.code)) : [] };
  });
}

// Purchase lines exactly as the page rates them. Domestic: computeDomestic's own filtered lines (value excl. GST). Import:
// computeImport's goods lines after charge linking, samples left out, landed = goods + duty + freight + CHA (the page's
// importMonthly rule). → [{ key, sku, date, month, vendor, src, qty, value }]
export function purchaseLines({ dom, imp }, allow = { domestic: true, import: true }) {
  const out = [];
  if (allow.domestic) for (const l of dom?._detail?.domLines || []) if (l.sku && l.qty > 0) out.push({ key: l.key, sku: l.sku, date: l.date, month: l.month, vendor: l.vendor, src: 'Domestic', qty: l.qty, value: l.value });
  if (allow.import) for (const g of imp?._detail?.goods || []) {
    if (!g.sku || !(g.qty > 0) || g.sample) continue;
    const extra = Object.values(g.parts || {}).reduce((a, x) => a + (Number(x) || 0), 0);
    out.push({ key: g.key, sku: g.sku, date: g.date, month: g.month, vendor: g.vendor, src: 'Import', qty: g.qty, value: g.value + extra });
  }
  return out;
}

const add = (m, k, l, extra) => { const e = m.get(k) || { qty: 0, value: 0, skus: new Set(), months: new Set(), ...extra }; e.qty += l.qty; e.value += l.value; e.skus.add(l.sku); e.months.add(l.month); m.set(k, e); return e; };
const rate = e => (e.qty > 0 ? e.value / e.qty : null);

// One product's purchases in the window: vendor × month rows, vendor totals, month totals, SKU rows.
export function productTable(lines, keys, win) {
  const ks = new Set(keys);
  const mine = lines.filter(l => ks.has(l.key));
  const inWin = mine.filter(l => l.date >= win.from && l.date <= win.to);
  const cells = new Map(), vend = new Map(), mon = new Map(), sku = new Map();
  for (const l of inWin) {
    add(cells, `${l.month}|${l.vendor}|${l.src}`, l, { month: l.month, vendor: l.vendor, src: l.src });
    add(vend, `${l.vendor}|${l.src}`, l, { vendor: l.vendor, src: l.src });
    add(mon, l.month, l, { month: l.month });
    add(sku, `${l.sku}|${l.raw || l.vendor}|${l.month}`, l, { sku: l.sku, vendor: l.raw || l.vendor, month: l.month, src: l.src });   // details: the raw Tally name
  }
  const last = mine.filter(l => l.date < win.from).sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
  return {
    cells: [...cells.values()].sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : rate(a) - rate(b))),
    vendors: [...vend.values()].sort((a, b) => rate(a) - rate(b)),
    months: [...mon.values()].sort((a, b) => (a.month < b.month ? -1 : 1)),
    skus: [...sku.values()].sort((a, b) => b.value - a.value),
    lastBefore: last, inWin,
    total: inWin.reduce((a, l) => ({ qty: a.qty + l.qty, value: a.value + l.value }), { qty: 0, value: 0 }),
  };
}

// Months with no purchase data uploaded yet (after the ledger's last date) vs months simply without a purchase.
export function coverageNote(win, { domLast, impLast, allow }) {
  const lasts = [allow.domestic && domLast, allow.import && impLast].filter(Boolean).sort();
  const newest = lasts.at(-1) || null;
  const missing = win.months.filter(m => !newest || `${m}-01` > newest);
  const partial = newest && win.months.includes(newest.slice(0, 7)) && win.to > newest ? newest.slice(0, 7) : null;
  if (!missing.length && !partial) return null;
  const up = [allow.domestic && domLast ? `domestic to ${dName(domLast)}` : null, allow.import && impLast ? `import to ${dName(impLast)}` : null].filter(Boolean).join(', ');
  return `${missing.length ? `${missing.map(mName).join(', ')}: no purchase data uploaded yet` : `${mName(partial)}: purchase data only up to ${dName(newest)}`} (purchase register uploaded ${up}), so ${missing.length ? 'those months are not in the table' : 'the rest of the month is not in it'}.`;
}

// Cheapest vs costliest vendor ON THE SAME SKUs (a product's SKUs are sizes / variants with different prices, so a plain
// average across vendors mixes price with SKU mix). For the two vendors: their rates on the SKUs both supplied, weighted by the
// two vendors' combined qty of each SKU. → { a, b, ra, rb, n } (a = cheaper) | null when they share no SKU.
export function sameSkuGap(lines, va, vb) {
  const per = new Map();
  for (const l of lines) {
    const v = `${l.vendor}|${l.src}`;
    if (v !== va && v !== vb) continue;
    const e = per.get(l.key) || { [va]: { q: 0, v: 0 }, [vb]: { q: 0, v: 0 } };
    e[v].q += l.qty; e[v].v += l.value; per.set(l.key, e);
  }
  let wa = 0, wb = 0, w = 0, n = 0;
  for (const e of per.values()) {
    if (!(e[va].q > 0 && e[vb].q > 0)) continue;
    const q = e[va].q + e[vb].q; n++;
    wa += (e[va].v / e[va].q) * q; wb += (e[vb].v / e[vb].q) * q; w += q;
  }
  return n ? { ra: wa / w, rb: wb / w, n } : null;
}

const ROWS = 15, SKU_ROWS = 10;

// Several products for the words typed ("insoles purchase rate", 26 Dec 2026: the answer was "6 products" with no number, two
// lines and "+3 more"): one family figure (value ÷ qty over every product bought), one row per product bought (most units
// first), and the products not bought named. items: [{ sub, t: productTable(...) }]
export function familySummary(items) {
  const rows = [], notBought = [];
  for (const { sub, t } of items) {
    if (!(t.total.qty > 0)) { notBought.push(sub); continue; }
    rows.push({ sub, qty: t.total.qty, value: t.total.value, rate: t.total.value / t.total.qty, vendors: t.vendors.filter(v => v.qty > 0).length });
  }
  rows.sort((a, b) => b.qty - a.qty || a.sub.localeCompare(b.sub));
  const qty = rows.reduce((a, r) => a + r.qty, 0), value = rows.reduce((a, r) => a + r.value, 0);
  const byRate = [...rows].sort((a, b) => a.rate - b.rate);
  return { rows, notBought, qty, value, rate: qty > 0 ? value / qty : null, lo: byRate[0] || null, hi: byRate.at(-1) || null };
}
// the words the person typed ("insoles" → "Insoles"), or the category name
export function familyLabel(entity) {
  const raw = entity?.level === 'category' ? entity.name : entity?.text || entity?.name || 'These products';
  return String(raw).replace(/\b[a-z]/g, c => c.toUpperCase());
}
function productBlock(p, t, win, many, newest = null) {
  const out = [];
  if (!t.cells.length) {
    out.push(`**${p.sub}:** no purchases in ${win.label}.${t.lastBefore ? ` Last purchase: ${dName(t.lastBefore.date)}, ${t.lastBefore.vendor} (${t.lastBefore.src.toLowerCase()}), ${indianInt(t.lastBefore.qty)} units at ${rs(t.lastBefore.value / t.lastBefore.qty)}.` : ''}`);
    return { out, headline: null };
  }
  const v = t.vendors.filter(x => x.qty > 0);
  const cheap = v[0], dear = v.at(-1);
  const bought = t.months.filter(m => m.qty > 0);
  const trend = bought.length >= 2 ? pct(rate(bought.at(-1)), rate(bought[0])) : null;
  // on the same SKUs when the two vendors share any; else the plain averages, said so
  const gap = v.length >= 2 ? sameSkuGap(t.inWin, `${cheap.vendor}|${cheap.src}`, `${dear.vendor}|${dear.src}`) : null;
  let vText;
  if (v.length < 2) vText = `one vendor, ${cheap.vendor}, at ${rs(rate(cheap))}/unit`;
  else if (gap && Math.abs(gap.rb - gap.ra) < 0.005 * gap.ra) vText = `${v.length} vendors; ${cheap.vendor} and ${dear.vendor} charge the same on the ${gap.n} SKU${gap.n === 1 ? '' : 's'} both supplied — their average gap (${rs(rate(cheap))} vs ${rs(rate(dear))}) is SKU mix`;
  else if (gap) { const [lo, hi, rlo, rhi] = gap.rb >= gap.ra ? [cheap, dear, gap.ra, gap.rb] : [dear, cheap, gap.rb, gap.ra]; vText = `cheapest vendor ${lo.vendor} at ${rs(rlo)}/unit vs costliest ${hi.vendor} at ${rs(rhi)}/unit on the same ${gap.n} SKU${gap.n === 1 ? '' : 's'} (${sgn(pct(rhi, rlo))})`; }
  else vText = `cheapest vendor ${cheap.vendor} at ${rs(rate(cheap))}/unit, costliest ${dear.vendor} at ${rs(rate(dear))}/unit (${sgn(pct(rate(dear), rate(cheap)))}; different SKUs, so partly SKU mix)`;
  const tText = trend == null ? (bought.length === 1 ? `bought only in ${mName(bought[0].month)}` : '') : `average rate ${rs(rate(bought[0]))} in ${mShort(bought[0].month)} (${indianInt(bought[0].qty)} units) → ${rs(rate(bought.at(-1)))} in ${mShort(bought.at(-1).month)} (${indianInt(bought.at(-1).qty)} units), ${sgn(trend)}`;
  const headline = `${p.sub} purchase cost, ${win.label}: ${vText}${tText ? `; ${tText}` : ''}.`;
  const swing = volumeSwing(bought);
  if (many) out.push(`**${headline}**`);
  if (swing) out.push('', swing);
  out.push('', `| Month | Vendor | Source | Qty | Rate / unit | Value |`, '| --- | --- | --- | ---: | ---: | ---: |',
    ...t.cells.slice(0, ROWS).map(c => `| ${mName(c.month)} | ${c.vendor} | ${c.src === 'Import' ? 'Import (landed)' : 'Domestic'} | ${indianInt(c.qty)} | ${rs(rate(c))} | ${rsBig(c.value)} |`));
  if (t.cells.length > ROWS) out.push(`| … ${t.cells.length - ROWS} more rows | | | | | |`);
  out.push(`| **Total** | | | **${indianInt(t.total.qty)}** | **${rs(t.total.value / t.total.qty)}** | **${rsBig(t.total.value)}** |`);
  if (v.length >= 2) out.push('', `By vendor: ${v.map(x => `${x.vendor} ${rs(rate(x))} × ${indianInt(x.qty)}`).join(' · ')}.`);
  // the same month line as the WhatsApp short form (26 Dec 2026: WhatsApp showed monthly rates the full answer did not have)
  if (bought.length >= 2) out.push(`By month: ${bought.map(m => `${mShort(m.month)} ${rs(rate(m))} × ${indianInt(m.qty)}`).join(' · ')}.`);
  const empty = win.months.filter(m => !bought.some(b => b.month === m) && (!newest || `${m}-01` <= newest));   // not-uploaded months: the coverage note
  if (empty.length && bought.length) out.push(`No purchase in ${empty.map(mName).join(', ')}.`);
  if (!many && t.skus.length > 1) {
    out.push('', `By SKU (top ${Math.min(SKU_ROWS, t.skus.length)} by value): ${t.skus.slice(0, SKU_ROWS).map(s => `${s.sku} ${s.vendor} ${mShort(s.month)} ${rs(rate(s))} × ${indianInt(s.qty)}`).join(' · ')}.`);
    if (v.length >= 2 && !gap) out.push('Vendors can supply different SKUs (sizes / variants), so part of a vendor gap can be SKU mix.');
  }
  return { out, headline, vendors: v, bought, swing };
}
// a month's volume far from another's (12,087 units in Sep → 232 in Nov): the rate trend then rests on a small month
export const SWING_X = 3;
export function volumeSwing(bought) {
  const b = (bought || []).filter(m => m.qty > 0);
  if (b.length < 2) return null;
  const hi = b.reduce((a, m) => (m.qty > a.qty ? m : a)), lo = b.reduce((a, m) => (m.qty < a.qty ? m : a));
  if (hi.qty < 100 || hi.qty < SWING_X * lo.qty) return null;
  const [f, t] = hi.month < lo.month ? [hi, lo] : [lo, hi];
  return `Volume swung sharply: ${indianInt(f.qty)} units in ${mShort(f.month)} → ${indianInt(t.qty)} in ${mShort(t.month)} (${sgn(pct(t.qty, f.qty))}), so the month-to-month rate change rests on a small month.`;
}
// WhatsApp short form: headline + top vendors + month trend (+ volume swing); the table goes to "details"
const FAMILY_WA = 5;
function waSummary({ headline, blocks, family, top, win, cov, src }) {
  const out = [`**${headline}**`];
  if (blocks && blocks.length === 1 && blocks[0].vendors?.length) {
    const b = blocks[0];
    const tv = [...b.vendors].sort((x, y) => y.qty - x.qty).slice(0, 3);
    out.push('', `Top vendors: ${tv.map(x => `${x.vendor} ${rs(rate(x))} × ${indianInt(x.qty)}`).join(' · ')}${b.vendors.length > 3 ? ` · +${b.vendors.length - 3} more` : ''}.`);
    if (b.bought?.length >= 2) out.push(`By month: ${b.bought.map(m => `${mShort(m.month)} ${rs(rate(m))} × ${indianInt(m.qty)}`).join(' · ')}.`);
    if (b.swing) out.push(b.swing);
  } else if (family) {
    const fr = family.rows;
    out.push('', ...fr.slice(0, FAMILY_WA).map(r => `• ${r.sub}: ${rs(r.rate)}/unit × ${indianInt(r.qty)} (${r.vendors === 1 ? '1 vendor' : `${r.vendors} vendors`})`));
    if (fr.length > FAMILY_WA) out.push(`+${fr.length - FAMILY_WA} more products bought`);
    if (family.notBought.length) out.push(`Not bought in ${win.label}: ${family.notBought.join(', ')}.`);
  } else if (top) out.push('', `Largest vendors: ${top.slice(0, 5).map(v => `${v.vendor} ${rsBig(v.value)}`).join(' · ')}.`);
  if (cov) out.push('', cov);
  out.push('', src);
  return out.join('\n');
}

export async function purchaseCostAnswer(intent, question, deps) {
  if (!wantsPurchaseCost(intent)) return null;
  const acc = deps.access();
  if (!acc.ok) return { denied: true, text: acc.text, meta: { kind: 'purchase_cost_denied' } };
  const allow = { domestic: acc.domestic !== false, import: acc.import !== false };
  const today = deps.today;
  const win = monthsAsked(intent, today);
  const catalog = await deps.catalog();
  const scope = scopeOf(intent.entity, catalog);
  if (scope && !scope.some(p => p.keys.length)) return { text: `**No SKUs found for ${scope.map(p => p.sub).join(', ')} in the item master**, so its purchase lines can't be matched. Check the product name.`, tableKeys: [], meta: { kind: 'purchase_cost_unknown' } };
  const data = await deps.load();
  const dv = displayVendors(purchaseLines(data, allow));
  const lines = dv.lines;
  const cov = coverageNote(win, { domLast: data.dom?.lastDataDate, impLast: data.imp?.lastDataDate, allow });
  const notes = [];
  if (win.note) notes.push(win.note);
  if (ASKS_PO_GRN.test(question)) notes.push('PO / GRN numbers are not in this data: the purchase register has the Tally invoice (voucher) and its date, so months are by invoice date.');
  if (!allow.import) notes.push('Import purchases are not shown: no access to Product Cost → Import.');
  if (!allow.domestic) notes.push('Domestic purchases are not shown: no access to Product Cost → Domestic.');
  const how = 'Rate = value ÷ qty, excl. GST; import = landed (goods + duty + freight + CHA). Purchase vouchers only; debit-note re-bookings, stockist buy-backs and sample shipments left out, as on the page.';
  const src = 'Source: P&L → Product Cost Analysis (Tally purchase register), not the P&L COGS rate card.';
  let body = [], headline, waBlocks = null, waTop = null, family = null;
  if (!scope) {
    // no product named: vendors across all products in the window
    const inWin = lines.filter(l => l.date >= win.from && l.date <= win.to);
    const vend = new Map();
    for (const l of inWin) add(vend, l.vendor, l, { vendor: l.vendor });
    const top = [...vend.values()].sort((a, b) => b.value - a.value);
    if (!top.length) return { text: [`**No purchases in ${win.label}.**`, cov || '', '', src].filter(x => x !== null).join('\n'), tableKeys: [], meta: { kind: 'purchase_cost', products: 0 } };
    headline = `Purchases ${win.label}: ${rsBig(inWin.reduce((a, l) => a + l.value, 0))} from ${top.length} vendors; largest ${top[0].vendor} (${rsBig(top[0].value)}).`;
    waTop = top;
    const m = win.mtd ? lines.filter(l => l.date >= win.mtd.from && l.date <= win.mtd.to) : [];
    if (m.length) notes.push(`${win.mtd.label}: ${rsBig(m.reduce((a, l) => a + l.value, 0))} from ${new Set(m.map(l => l.vendor)).size} vendors (not in the table).`);
    body = ['', '| Vendor | Value | Qty | SKUs | Months |', '| --- | ---: | ---: | ---: | --- |', ...top.slice(0, ROWS).map(v => `| ${v.vendor} | ${rsBig(v.value)} | ${indianInt(v.qty)} | ${v.skus.size} | ${[...v.months].sort().map(mShort).join(', ')} |`),
      '', 'A vendor\'s rate per unit needs a product: ask e.g. "purchase cost of slippers by vendor last 3 months".'];
  } else {
    const many = scope.filter(p => p.keys.length).length > 1;
    const newest = [allow.domestic && data.dom?.lastDataDate, allow.import && data.imp?.lastDataDate].filter(Boolean).sort().at(-1) || null;
    const blocks = scope.filter(p => p.keys.length).slice(0, 6).map(p => {
      const b = productBlock(p, productTable(lines, p.keys, win), win, many, newest);
      const mt = win.mtd ? productTable(lines, p.keys, win.mtd) : null;
      if (mt?.cells.length) b.out.push('', `**${win.mtd.label}** (shown separately): ${mt.vendors.map(x => `${x.vendor} ${rs(rate(x))} × ${indianInt(x.qty)}`).join(' · ')}.`);
      return { p, ...b };
    });
    if (many) {
      family = familySummary(scope.filter(p => p.keys.length).map(p => ({ sub: p.sub, t: productTable(lines, p.keys, win) })));
      const label = familyLabel(intent.entity);
      headline = family.rows.length
        ? `${label} purchase cost, ${win.label}: ${rs(family.rate)}/unit on average across ${family.rows.length} product${family.rows.length === 1 ? '' : 's'} bought (${indianInt(family.qty)} units, ${rsBig(family.value)})${family.rows.length > 1 ? `; lowest ${family.lo.sub} ${rs(family.lo.rate)}, highest ${family.hi.sub} ${rs(family.hi.rate)}` : ''}.`
        : `${label}: no purchases in ${win.label} for any of the ${family.notBought.length} products.`;
      body = ['', '| Product | Vendors | Qty | Rate / unit | Value |', '| --- | ---: | ---: | ---: | ---: |',
        ...family.rows.map(r => `| ${r.sub} | ${r.vendors} | ${indianInt(r.qty)} | ${rs(r.rate)} | ${rsBig(r.value)} |`),
        ...(family.rows.length ? [`| **Total** | | **${indianInt(family.qty)}** | **${rs(family.rate)}** | **${rsBig(family.value)}** |`] : []),
        ...(family.notBought.length ? ['', `Not bought in ${win.label}: ${family.notBought.join(', ')}.`] : []),
        'The average mixes products (and sizes) by volume: compare one product\'s vendors with "purchase cost of <product> by vendor".',
        ...blocks.filter(b => b.headline).flatMap(b => ['', ...b.out])];
    } else {
      headline = blocks[0].headline || blocks[0].out[0].replace(/\*\*/g, '');
      waBlocks = blocks;
      body = blocks[0].headline ? blocks[0].out : blocks[0].out.slice(1);
    }
  }
  const shown = new Set((scope ? lines.filter(l => scope.some(p => p.keys.includes(l.key))) : lines).filter(l => l.date >= win.from && l.date <= (win.mtd?.to || win.to)).map(l => l.vendor));
  const merged = dv.merged.filter(m => shown.has(m.name));
  if (merged.length) notes.push(`Vendor names grouped: ${merged.map(m => `${m.name} = ${m.raws.map(r => `"${r}"`).join(' + ')}`).join('; ')} (Tally spellings).`);
  const text = [`**${headline}**`, ...body, '', ...[cov, ...notes].filter(Boolean), how, '', src].join('\n').replace(/\n{3,}/g, '\n\n');
  const waText = waSummary({ headline, blocks: waBlocks, family, top: waTop, win, cov, src });
  return { text, waText, tableKeys: [], meta: { kind: 'purchase_cost', products: scope ? scope.length : 0, months: win.months } };
}

// ── data (server.js): the page's inputs, read-only, cached 30 min ──
// Supabase rows are cast to what the page's REST client returns (numbers as numbers, dates 'YYYY-MM-DD', timestamps ISO).
export const PC_PG = {
  domestic: `SELECT id, to_json(inserted_at)#>>'{}' AS inserted_at, date::text AS date, product_name, vendor_name, voucher_type, voucher_no, quantity::float8 AS quantity, line_item_gross_total_exc_gst::float8 AS line_item_gross_total_exc_gst, unit_of_measure FROM public.purchase_ledger_domestic ORDER BY id NULLS FIRST`,
  import: `SELECT id, to_json(inserted_at)#>>'{}' AS inserted_at, date::text AS date, product_name, vendor_name, voucher_type, voucher_no, quantity::float8 AS quantity, gross_total_usd::float8 AS gross_total_usd, gross_total_rs::float8 AS gross_total_rs, roe::float8 AS roe, ledger_name FROM public.purchase_ledger_import ORDER BY id NULLS FIRST`,
  pkgMaster: `SELECT packaging_sku, packaging_type, packaging_name, cost_per_unit FROM public.packaging_sku_master ORDER BY packaging_sku`,
  adjustments: `SELECT id::text AS id, kind, ledger, line_key, sku, sku_kind, rate::float8 AS rate, from_month, to_month, reason, created_by_email, to_json(created_at)#>>'{}' AS created_at, to_json(removed_at)#>>'{}' AS removed_at FROM public.pc_review_adjustments`,
};
let cache = null;   // { at, p }
export const PC_TTL_MS = 30 * 60e3;
// deps: { pg(sql) → rows, bq(sql) → rows, bundle() → the vendored module, now }
export function loadPurchaseData(deps, now = Date.now()) {
  if (cache && now - cache.at < PC_TTL_MS) return cache.p;
  const p = (async () => {
    const pc = await deps.bundle();
    const [domesticRaw, importRaw, pkgMaster, adjRows, mapping, items] = await Promise.all([
      deps.pg(PC_PG.domestic), deps.pg(PC_PG.import), deps.pg(PC_PG.pkgMaster), deps.pg(PC_PG.adjustments).catch(() => []),
      deps.bq(pc.BQ_SQL.mapping), deps.bq(pc.BQ_SQL.items),
    ]);
    const itemMaster = new Map(items.map(r => [r.sku_key, r]));
    const adj = pc.adjFrom(adjRows);
    const endMonth = new Date(now + 5.5 * 3600e3).toISOString().slice(0, 7), startMonth = addMonths(endMonth, -12);
    const common = { packagingRaw: [], mapping, pkgMaster, bom: [], itemMaster, sales60: new Map(), current: [], startMonth, endMonth, fixAt: pc.PARSER_DATE_FIX_AT, adj };
    const dom = pc.computeDomestic({ ...common, domesticRaw });
    const imp = pc.computeImport({ ...common, importRaw });
    return { dom, imp, rows: { domestic: domesticRaw.length, import: importRaw.length } };
  })();
  cache = { at: now, p };
  p.catch(() => { if (cache?.p === p) cache = null; });
  return p;
}
export function _resetPurchaseCache() { cache = null; }

// Parity with the Cost Analysis page (scripts/pc-parity.mjs live, scripts/test-purchase-cost.mjs on fixtures): for each product ×
// month, NavAI's purchase lines summed (all vendors) vs the page's own month rows (computeDomestic / computeImport `rows`: qty,
// spend = goods ₹, rate; import landed). Only months the page shows as bought (qty > 0). → [{ sub, month, src, navai, page, ok }]
export function parityRows({ dom, imp }, products, months) {
  const lines = purchaseLines({ dom, imp });
  const out = [];
  for (const p of products) {
    const ks = new Set(p.keys);
    for (const m of months) for (const [src, calc] of [['Domestic', dom], ['Import', imp]]) {
      const rows = (calc?.rows || []).filter(r => ks.has(r.k) && r.m === m && r.qty > 0);
      const mine = lines.filter(l => ks.has(l.key) && l.month === m && l.src === src);
      if (!rows.length && !mine.length) continue;
      const page = rows.reduce((a, r) => ({ qty: a.qty + r.qty, value: a.value + (src === 'Import' ? r.landed * r.qty : (r.lr ?? r.rate) * r.qty) }), { qty: 0, value: 0 });
      const navai = mine.reduce((a, l) => ({ qty: a.qty + l.qty, value: a.value + l.value }), { qty: 0, value: 0 });
      const ok = Math.abs(page.qty - navai.qty) < 1e-6 && Math.abs(page.value - navai.value) <= Math.max(1, page.value * 1e-6);
      out.push({ sub: p.sub, month: m, src, navai: { ...navai, rate: navai.qty ? navai.value / navai.qty : null }, page: { ...page, rate: page.qty ? page.value / page.qty : null }, ok });
    }
  }
  return out;
}
