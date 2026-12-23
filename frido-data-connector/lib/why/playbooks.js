// Analyst checklists for "why did <metric> change" (navai/why). Every check of the metric's playbook (lib/why/tree.js
// PLAYBOOKS) runs on the context built by lib/why/engines.js; each returns
//   { id, label, score, text, effects? }  score = how much of the change it explains (same unit as the metric; ranked by |score|)
//   { id, label, missing }                 the data for this check is not there ("can't tell from the data: …")
//   null                                   not applicable to this channel / metric
// measure(ctx, nodeId) gives the metric itself in both periods (the headline and the premise check).
// All arithmetic is here, in code; the model only narrates. Pure: no I/O.
import { formatRupees } from '../format.js';
import { ratioSplit, productSplit, sumSplit, mixSplit } from './variance.js';
import { valuesOf } from '../pnlProduct.js';
import { ADS_GROUP } from './engines.js';

// ── formatting (one style for every check: the number check reads these back) ──
export const inr = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v < 0 ? '−' : ''}${formatRupees(Math.abs(v))}`);
export const sinr = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v >= 0 ? '+' : '−'}${formatRupees(Math.abs(v))}`);
export const pc = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(1)}%`);
export const pp = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)} pp`);
export const xx = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(2)}x`);
export const sx = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}x`);
export const cnt = v => (v == null || !Number.isFinite(v) ? 'n/a' : Math.round(v).toLocaleString('en-IN'));
export const days = v => (v == null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(2)} days`);
const chg = (a, b) => (b ? ((a - b) / Math.abs(b)) * 100 : null);
const pchg = v => (v == null ? 'n/a' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`);
export const fmtUnit = (unit, v) => (unit === 'inr' ? inr(v) : unit === 'pct' ? pc(v) : unit === 'x' ? xx(v) : unit === 'days' ? days(v) : cnt(v));
export const fmtDelta = (unit, v) => (unit === 'inr' ? sinr(v) : unit === 'pct' ? pp(v) : unit === 'x' ? sx(v) : unit === 'days' ? `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)} days` : `${v >= 0 ? '+' : '−'}${cnt(Math.abs(v))}`);

// ── P&L: numerator / denominator of each ratio, per product row (the page's own coverage rules, FR:63-105) ──
const ND = {
  'pnl.snd_pct': r => (r.anySnd ? [r.snd, r.sndNetCovered] : null),
  'pnl.cogs_pct': r => (r.anyCosted ? [r.cogs, r.netCovered] : null),
  'pnl.gm_pct': r => (r.anyCosted ? [r.gm, r.netCovered] : null),
  'pnl.cm1_pct': r => (r.cm1 != null ? [r.cm1, r.sndNetCovered] : null),
  'pnl.cm2_pct': r => (r.cm2 != null ? [r.cm2, r.sndNetCovered] : null),
  'pnl.spend_pct': r => [r.spend || 0, r.net],
  'pnl.returns_pct': r => [r.totalReturnRev || 0, r.gross],
  'pnl.roas': r => [r.excRev || 0, r.spend || 0],
};
const AMOUNT = { 'pnl.snd': 'snd', 'pnl.cogs': 'cogs', 'pnl.gm': 'gm', 'pnl.cm1': 'cm1', 'pnl.cm2': 'cm2', 'pnl.spend': 'spend', 'pnl.net': 'net', 'pnl.gross': 'gross', 'pnl.units': 'units' };
const PCT_OF = { 'pnl.snd_pct': 'snd', 'pnl.cogs_pct': 'cogs', 'pnl.gm_pct': 'gm', 'pnl.cm1_pct': 'cm1', 'pnl.cm2_pct': 'cm2', 'pnl.spend_pct': 'spend', 'pnl.returns_pct': 'totalReturnRev' };
const KV = { 'pnl.snd_pct': 'sndPct', 'pnl.cogs_pct': 'cogsPct', 'pnl.gm_pct': 'gmPct', 'pnl.cm1_pct': 'cm1Pct', 'pnl.cm2_pct': 'cm2Pct', 'pnl.returns_pct': 'returnPct', 'pnl.roas': 'roas', 'pnl.be_roas': 'beRoas', 'pnl.asp': 'asp', 'pnl.units': 'units', ...AMOUNT };
const DAILY_KEY = { 'pnl.snd_pct': 'sndPct', 'pnl.cogs_pct': 'cogsPct', 'pnl.gm_pct': 'gmPct', 'pnl.cm1_pct': 'cm1Pct', 'pnl.cm2_pct': 'cm2Pct', 'pnl.returns_pct': 'returnPct', 'pnl.snd': 'sndPct' };
const NAME = { snd: 'SnD', cogs: 'COGS', gm: 'gross margin', cm1: 'CM1', cm2: 'CM2', spend: 'ad spend', totalReturnRev: 'returns', net: 'net revenue', gross: 'gross', units: 'units' };
const label = r => r.sc || r.label || r.key;
const sumRows = (rows, f) => rows.reduce((s, r) => s + (Number(f(r)) || 0), 0);
const pnlVals = (ctx, side) => (ctx.entity ? valuesOf(side ? ctx.rows1 : ctx.rows0) : side ? ctx.kv1 : ctx.kv0) || {};
const segs = (rows, f, scaleD = 1) => rows.map(r => { const nd = f(r); return nd && nd[1] > 0 ? { key: `${r.cat}::${r.sc}`, label: label(r), n: nd[0], d: nd[1] * scaleD } : null; }).filter(Boolean);

// ── Logistics: numerator / denominator per node, from a kpis / courier / payment / zone row ──
const LND = {
  'log.rto_pct': r => [r.rto, r.total ?? r.total_shipments],
  'log.delivered_pct': r => [r.delivered, r.total ?? r.total_shipments],
  'log.ndr_pct': r => [(r.ofd_total ?? r.total_ofd_attempts) - (r.d1 ?? r.delivered_1attempt), r.ofd_total ?? r.total_ofd_attempts],
  'log.fasr_pct': r => [r.d1 ?? r.delivered_1attempt, r.ofd_total ?? r.total_ofd_attempts],
  'log.s2d': r => [(r.avg_intransit_days ?? r.avg_intransit) * r.delivered, r.delivered],
};
const LSCALE = id => (id === 'log.s2d' ? 1 : 100);

// ── the metric itself, both periods ──
export function measure(ctx, id) {
  if (ctx.family === 'pnl') {
    const a = pnlVals(ctx, 1), b = pnlVals(ctx, 0);
    if (id === 'pnl.spend_pct') return { v1: a.net ? (a.spend / a.net) * 100 : null, v0: b.net ? (b.spend / b.net) * 100 : null };
    if (id === 'pnl.snd_per_unit') return { v1: a.units ? a.snd / a.units : null, v0: b.units ? b.snd / b.units : null };
    const k = KV[id];
    return { v1: a[k] ?? null, v0: b[k] ?? null };
  }
  if (ctx.family === 'logistics') {
    if (id === 'log.shipments') return { v1: ctx.d1.kpis.total_shipments, v0: ctx.d0.kpis.total_shipments };
    const f = LND[id]; if (!f) return { v1: null, v0: null };
    const r = (k) => { const [n, d] = f(k); return d > 0 ? (n / d) * LSCALE(id) : null; };
    if (id === 'log.s2d') return { v1: ctx.d1.kpis.avg_intransit, v0: ctx.d0.kpis.avg_intransit };
    return { v1: r(ctx.d1.kpis), v0: r(ctx.d0.kpis) };
  }
  if (ctx.family === 'ads') {
    const t = a => a.platforms.reduce((s, p) => ({ spend: s.spend + p.spend, clicks: s.clicks + p.clicks, impressions: s.impressions + p.impressions }), { spend: 0, clicks: 0, impressions: 0 });
    const t1 = t(ctx.a1), t0 = t(ctx.a0);
    const roas = a => { const sp = a.platforms.reduce((s, p) => s + p.spend, 0); const rev = Object.entries(a.sales).filter(([g]) => a.platforms.some(p => ADS_GROUP(p.platform) === g)).reduce((s, [, v]) => s + v, 0); return sp ? rev / sp : null; };
    if (id === 'ads.spend') return { v1: t1.spend, v0: t0.spend };
    if (id === 'ads.cpc') return { v1: t1.clicks ? t1.spend / t1.clicks : null, v0: t0.clicks ? t0.spend / t0.clicks : null };
    if (id === 'ads.ctr') return { v1: t1.impressions ? (t1.clicks / t1.impressions) * 100 : null, v0: t0.impressions ? (t0.clicks / t0.impressions) * 100 : null };
    if (id === 'ads.roas') return { v1: roas(ctx.a1), v0: roas(ctx.a0) };
  }
  if (ctx.family === 'customers') {
    const k = { 'cust.cac': 'cac', 'cust.new': 'newCustomers', 'cust.repeat_rate': 'repeatRate', 'cust.ltv_cac': 'ltvCac' }[id];
    const m = id === 'cust.repeat_rate' ? 100 : 1;
    return { v1: ctx.k1[k] != null ? ctx.k1[k] * m : null, v0: ctx.k0[k] != null ? ctx.k0[k] * m : null };
  }
  if (ctx.family === 'returns') {
    const k = { 'ret.total_pct': 'returnPct', 'ret.rto_pct': 'rtoPct', 'ret.cir_pct': 'cirPct', 'ret.cancel_pct': 'cancelPct' }[id];
    return { v1: ctx.r1.kpis[k] ?? null, v0: ctx.r0.kpis[k] ?? null };
  }
  return { v1: null, v0: null };
}

// ── the checks ──
const top = (effects, n, fmt) => effects.filter(e => Math.abs(e.effect) > 0).slice(0, n).map(fmt).join('; ');

export const CHECKS = {
  // P&L
  ratio_split: { label: 'Numerator vs denominator', run(ctx, id) {
    if (ctx.family !== 'pnl') return null;
    const f = ND[id]; if (!f) return null;
    const scale = id === 'pnl.roas' ? 1 : 100;
    const s = (rows) => rows.map(f).filter(Boolean).reduce((t, [n, d]) => [t[0] + n, t[1] + d], [0, 0]);
    const [n1, d1] = s(ctx.rows1), [n0, d0] = s(ctx.rows0);
    const r = ratioSplit(n0, d0, n1, d1, scale); if (!r) return null;
    const fd = id === 'pnl.roas' ? sx : pp;
    const what = id === 'pnl.roas' ? ['revenue (ex GST)', 'ad spend'] : [NAME[PCT_OF[id]] || 'numerator', id === 'pnl.returns_pct' ? 'gross' : 'net revenue'];
    return { score: Math.max(Math.abs(r.numeratorEffect), Math.abs(r.denominatorEffect)), effects: [{ label: `${what[0]} change`, effect: r.numeratorEffect }, { label: `${what[1]} change`, effect: r.denominatorEffect }],
      text: `${what[0]} ${inr(n0)} → ${inr(n1)} (${sinr(r.dn)}, ${pchg(chg(n1, n0))}) moved it ${fd(r.numeratorEffect)}; ${what[1]} ${inr(d0)} → ${inr(d1)} (${pchg(chg(d1, d0))}) moved it ${fd(r.denominatorEffect)}` };
  } },
  product_mix: { label: 'Product mix vs product rates', run(ctx, id) {
    if (ctx.family !== 'pnl' || !ND[id] || ctx.entity) return null;
    const scale = id === 'pnl.roas' ? 1 : 100;
    const m = mixSplit(segs(ctx.rows0, ND[id]), segs(ctx.rows1, ND[id]), { scale }); if (!m) return null;
    const fd = id === 'pnl.roas' ? sx : pp, fv = id === 'pnl.roas' ? xx : pc;
    const t = top(m.effects, 4, e => `${e.label} ${fd(e.effect)} (own rate ${fv(e.r0)} → ${fv(e.r1)}, share of ${id === 'pnl.returns_pct' ? 'gross' : 'net'} ${(e.w0 * 100).toFixed(1)}% → ${(e.w1 * 100).toFixed(1)}%)`);
    return { score: Math.max(Math.abs(m.rateTotal), Math.abs(m.mixTotal)), effects: m.effects.slice(0, 5).map(e => ({ label: e.label, effect: e.effect })),
      text: `products' own rates moved it ${fd(m.rateTotal)}, the shift in product mix ${fd(m.mixTotal)}. Biggest: ${t}` };
  } },
  volume_rate: { label: 'Volume vs per-unit rate', run(ctx, id) {
    if (ctx.family !== 'pnl') return null;
    const k = AMOUNT[id]; if (!k) return null;
    const uk = id === 'pnl.cogs' ? 'netUnits' : 'units';
    const u1 = sumRows(ctx.rows1, r => r[uk]), u0 = sumRows(ctx.rows0, r => r[uk]), x1 = sumRows(ctx.rows1, r => r[k]), x0 = sumRows(ctx.rows0, r => r[k]);
    if (!u0 || !u1) return null;
    const p = productSplit(u0, x0 / u0, u1, x1 / u1);
    return { score: Math.max(Math.abs(p.volumeEffect), Math.abs(p.rateEffect)), effects: [{ label: 'units', effect: p.volumeEffect }, { label: 'per unit', effect: p.rateEffect }],
      text: `units ${cnt(u0)} → ${cnt(u1)} (${pchg(chg(u1, u0))}) = ${sinr(p.volumeEffect)}; per unit ${inr(x0 / u0)} → ${inr(x1 / u1)} = ${sinr(p.rateEffect)}` };
  } },
  snd_per_unit: { label: 'SnD per unit', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const f = (rows) => { const s = sumRows(rows, r => (r.anySnd ? r.snd : 0)), u = sumRows(rows, r => (r.anySnd ? r.units : 0)), n = sumRows(rows, r => (r.anySnd ? r.sndNetCovered : 0)); return { s, u, n }; };
    const a = f(ctx.rows1), b = f(ctx.rows0); if (!a.u || !b.u) return null;
    const ppu = v => (v.s / v.u), npu = v => (v.n / v.u);
    // SnD % = (SnD per unit) ÷ (net per unit): split into the cost side and the price side (ratioSplit on per-unit values)
    const r = ratioSplit(ppu(b), npu(b), ppu(a), npu(a));
    return { score: Math.max(Math.abs(r.numeratorEffect), Math.abs(r.denominatorEffect)), effects: [{ label: 'SnD per unit', effect: r.numeratorEffect }, { label: 'net per unit', effect: r.denominatorEffect }],
      text: `SnD per unit ${inr(ppu(b))} → ${inr(ppu(a))} (${pchg(chg(ppu(a), ppu(b)))}) moved SnD % ${pp(r.numeratorEffect)}; net revenue per unit ${inr(npu(b))} → ${inr(npu(a))} (${pchg(chg(npu(a), npu(b)))}) moved it ${pp(r.denominatorEffect)}` };
  } },
  returns_outcomes: { label: 'Returns (RTO / CIR / cancel) share of gross', run(ctx, id) {
    if (ctx.family !== 'pnl') return null;
    const r = rows => sumRows(rows, x => x.totalReturnRev) / Math.max(1, sumRows(rows, x => x.gross)) * 100;
    const a = r(ctx.rows1), b = r(ctx.rows0);
    const movers = sumSplit(ctx.rows0.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x.totalReturnRev || 0 })), ctx.rows1.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x.totalReturnRev || 0 })));
    return { score: (a - b) / (/snd/.test(id) ? 2 : 10), // returns move SnD (extra RTO / reverse legs) and net; half-weight: the effect on SnD is not separated in the payload
      text: `returns ${pc(b)} → ${pc(a)} of gross (${pp(a - b)})${ctx.immature ? ' — the current period\'s last 15 days are rolling-rate estimates' : ''}; biggest movers in returns ₹: ${top(movers.effects, 3, e => `${e.label} ${sinr(e.effect)}`)}` };
  } },
  asp_shift: { label: 'Price per unit (ASP) and net per unit', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const a = pnlVals(ctx, 1), b = pnlVals(ctx, 0);
    const npu = v => (v.units ? v.net / v.units : null);
    if (!a.asp || !b.asp) return null;
    return { score: Math.abs(chg(a.asp, b.asp)) / 10, text: `ASP ${inr(b.asp)} → ${inr(a.asp)} (${pchg(chg(a.asp, b.asp))}); net per unit ${inr(npu(b))} → ${inr(npu(a))}` };
  } },
  fixed_rate_parts: { label: 'SnD parts: gateway 1.1 % + ₹15/unit vs shipping & fulfilment', run(ctx) {
    if (ctx.family !== 'pnl' || !['d2c', 'ebo'].includes(ctx.channel) || ctx.entity) return null;
    const k = ctx.channel === 'ebo' ? 0.85 : 1;
    const parts = rows => { const g = sumRows(rows, r => (r.anySnd ? r.gross : 0)), u = sumRows(rows, r => (r.anySnd ? r.units : 0)), s = sumRows(rows, r => (r.anySnd ? r.snd : 0)), n = sumRows(rows, r => (r.anySnd ? r.sndNetCovered : 0)); const fixed = (g * 0.011 + u * 15) * k; return { fixed, ship: s - fixed, n }; };
    const a = parts(ctx.rows1), b = parts(ctx.rows0); if (!a.n || !b.n) return null;
    const e1 = ratioSplit(b.fixed, b.n, a.fixed, a.n), e2 = ratioSplit(b.ship, b.n, a.ship, a.n);
    return { score: Math.max(Math.abs(e1.delta), Math.abs(e2.delta)), effects: [{ label: 'shipping + fulfilment + stock movement', effect: e2.delta }, { label: 'gateway 1.1 % + ₹15/unit', effect: e1.delta }],
      text: `shipping + fulfilment + stock movement ${pc(e2.r0)} → ${pc(e2.r1)} of net (${pp(e2.delta)}); payment gateway 1.1 % + software ₹15/unit ≈ ${pc(e1.r0)} → ${pc(e1.r1)} (${pp(e1.delta)})` };
  } },
  top_products: { label: 'Biggest product movers (₹)', run(ctx, id) {
    if (ctx.family !== 'pnl' || ctx.entity) return null;
    const k = AMOUNT[id] || PCT_OF[id] || (id === 'pnl.roas' || id === 'pnl.be_roas' ? 'spend' : 'net');
    const s = sumSplit(ctx.rows0.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x[k] || 0 })), ctx.rows1.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x[k] || 0 })));
    const name = NAME[k] || k;
    return { score: 0.01, text: `${name} ₹ change by product: ${top(s.effects, 4, e => `${e.label} ${inr(e.v0)} → ${inr(e.v1)} (${sinr(e.effect)})`)}` };
  } },
  daily_swing: { label: 'Days that stand out', run(ctx, id) {
    if (ctx.family !== 'pnl' || ctx.entity) return null;
    const k = DAILY_KEY[id]; const d = (ctx.daily1 || []).filter(x => Number.isFinite(x[k]) && x.dayNet > 0);
    if (d.length < 5) return null;
    const sorted = [...d].map(x => x[k]).sort((p, q) => p - q), med = sorted[Math.floor(sorted.length / 2)];
    const out = d.filter(x => Math.abs(x[k] - med) >= 3).sort((p, q) => Math.abs(q[k] - med) - Math.abs(p[k] - med)).slice(0, 3);
    if (!out.length) return { score: 0, text: `no single day stands out (daily ${pc(sorted[0])} to ${pc(sorted.at(-1))}, median ${pc(med)})` };
    return { score: 0.05, text: `median day ${pc(med)}; outliers: ${out.map(x => `${x.date} ${pc(x[k])}`).join(', ')}` };
  } },
  snd_not_in_pnl: { label: 'Courier / zone / COD / packaging', run() {
    return { missing: 'the P&L SnD uses one rate card by weight slab — courier mix, zone, COD fees and packaging are not inputs of P&L SnD, so they cannot be named as its drivers (rate-card changes over time are not in the payload either)' };
  } },
  unit_cost: { label: 'Cost per unit (COGS ÷ net units)', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const f = rows => { const c = sumRows(rows, r => (r.anyCosted ? r.cogs : 0)), u = sumRows(rows, r => (r.anyCosted ? r.netUnits : 0)); return u ? c / u : null; };
    const a = f(ctx.rows1), b = f(ctx.rows0); if (a == null || b == null) return null;
    const per = sumSplit(ctx.rows0.filter(r => r.netUnits > 0).map(r => ({ key: `${r.cat}::${r.sc}`, label: label(r), value: r.cogs / r.netUnits })), ctx.rows1.filter(r => r.netUnits > 0).map(r => ({ key: `${r.cat}::${r.sc}`, label: label(r), value: r.cogs / r.netUnits })));
    const moved = per.effects.filter(e => e.v0 && e.v1 && Math.abs(e.effect / e.v0) > 0.03).slice(0, 3);
    return { score: Math.abs(chg(a, b)) / 5, text: `COGS per net unit ${inr(b)} → ${inr(a)} (${pchg(chg(a, b))})${moved.length ? `; products whose cost per unit changed > 3 %: ${moved.map(e => `${e.label} ${inr(e.v0)} → ${inr(e.v1)}`).join('; ')}` : '; no product\'s cost per unit moved more than 3 %'}` };
  } },
  estimated_cost: { label: 'Rows on estimated COGS', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const f = rows => sumRows(rows.filter(r => r.cogsEstimated), r => r.net) / Math.max(1, sumRows(rows, r => r.net)) * 100;
    const a = f(ctx.rows1), b = f(ctx.rows0);
    return { score: Math.abs(a - b) / 10, text: `net revenue on estimated cost (no cost sheet entry): ${pc(b)} → ${pc(a)}` };
  } },
  cm_bridge: { label: 'Margin bridge (net, COGS, SnD, ad spend)', run(ctx, id) {
    if (ctx.family !== 'pnl') return null;
    const ok = r => r.cm2 != null || r.cm1 != null;
    const t = rows => ({ net: sumRows(rows.filter(ok), r => r.sndNetCovered), cogs: sumRows(rows.filter(ok), r => r.cogs), snd: sumRows(rows.filter(ok), r => r.snd), spend: sumRows(rows.filter(r => r.cm2 != null), r => r.spend) });
    const a = t(ctx.rows1), b = t(ctx.rows0);
    const isPct = /_pct$/.test(id), withSpend = /cm2/.test(id);
    if (!isPct) {
      const eff = [['net revenue', a.net - b.net], ['COGS', -(a.cogs - b.cogs)], ['SnD', -(a.snd - b.snd)], ...(withSpend ? [['ad spend', -(a.spend - b.spend)]] : [])];
      return { score: Math.max(...eff.map(e => Math.abs(e[1]))), effects: eff.map(([l, e]) => ({ label: l, effect: e })), text: eff.map(([l, e]) => `${l} ${sinr(e)}`).join('; ') + ` (₹ effects on ${withSpend ? 'CM2' : 'CM1'}; together they are the change)` };
    }
    if (!a.net || !b.net) return null;
    // CM% = 100 − COGS% − SnD% (− spend%), all on the same covered net: each part's pp change is exact
    const pcs = v => ({ cogs: v.cogs / v.net * 100, snd: v.snd / v.net * 100, spend: v.spend / v.net * 100 });
    const A = pcs(a), B = pcs(b);
    const eff = [['COGS %', -(A.cogs - B.cogs)], ['SnD %', -(A.snd - B.snd)], ...(withSpend ? [['ad spend %', -(A.spend - B.spend)]] : [])];
    return { score: Math.max(...eff.map(e => Math.abs(e[1]))), effects: eff.map(([l, e]) => ({ label: l, effect: e })),
      text: `${eff.map(([l, e]) => `${l} ${pc(l === 'COGS %' ? B.cogs : l === 'SnD %' ? B.snd : B.spend)} → ${pc(l === 'COGS %' ? A.cogs : l === 'SnD %' ? A.snd : A.spend)} = ${pp(e)} on margin`).join('; ')}` };
  } },
  spend_split: { label: 'Ad spend by product', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const s = sumSplit(ctx.rows0.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x.spend || 0 })), ctx.rows1.map(x => ({ key: `${x.cat}::${x.sc}`, label: label(x), value: x.spend || 0 })));
    if (!s.t0 && !s.t1) return { missing: `ad spend on the ${ctx.channel} P&L tab` };
    return { score: 0.02, text: `ad spend ${inr(s.t0)} → ${inr(s.t1)} (${sinr(s.delta)}); by product: ${top(s.effects, 4, e => `${e.label} ${sinr(e.effect)}`)}` };
  } },
  roas_split: { label: 'Revenue vs spend', run(ctx, id) {
    if (ctx.family === 'pnl') return CHECKS.ratio_split.run(ctx, 'pnl.roas');
    if (ctx.family !== 'ads') return null;
    const seg = a => { const by = {}; for (const p of a.platforms) { const g = ADS_GROUP(p.platform); (by[g] ||= { key: g, label: g, n: 0, d: 0 }).d += p.spend; } for (const g of Object.keys(by)) by[g].n = a.sales[g] || 0; return Object.values(by).filter(x => x.d > 0); };
    const m = mixSplit(seg(ctx.a0), seg(ctx.a1), { scale: 1 }); if (!m) return null;
    const r = ratioSplit(m.N0, m.D0, m.N1, m.D1, 1);
    return { score: Math.max(Math.abs(r.numeratorEffect), Math.abs(r.denominatorEffect)), effects: [{ label: 'sales (ex GST)', effect: r.numeratorEffect }, { label: 'ad spend', effect: r.denominatorEffect }],
      text: `sales ex GST ${inr(m.N0)} → ${inr(m.N1)} (${pchg(chg(m.N1, m.N0))}) moved ROAS ${sx(r.numeratorEffect)}; spend ${inr(m.D0)} → ${inr(m.D1)} (${pchg(chg(m.D1, m.D0))}) moved it ${sx(r.denominatorEffect)}. By channel: ${top(m.effects, 4, e => `${e.label} ${sx(e.effect)} (ROAS ${xx(e.r0)} → ${xx(e.r1)}, spend share ${(e.w0 * 100).toFixed(1)}% → ${(e.w1 * 100).toFixed(1)}%)`)}` };
  } },
  net_bridge: { label: 'Gross vs returns', run(ctx) {
    if (ctx.family !== 'pnl') return null;
    const g1 = sumRows(ctx.rows1, r => r.gross), g0 = sumRows(ctx.rows0, r => r.gross), n1 = sumRows(ctx.rows1, r => r.net), n0 = sumRows(ctx.rows0, r => r.net);
    if (!g0 || !g1) return null;
    const p = productSplit(g0, n0 / g0, g1, n1 / g1);
    const u1 = sumRows(ctx.rows1, r => r.units), u0 = sumRows(ctx.rows0, r => r.units);
    return { score: Math.max(Math.abs(p.volumeEffect), Math.abs(p.rateEffect)), effects: [{ label: 'gross sales', effect: p.volumeEffect }, { label: 'share kept after returns & GST', effect: p.rateEffect }],
      text: `gross ${inr(g0)} → ${inr(g1)} (${pchg(chg(g1, g0))}; units ${cnt(u0)} → ${cnt(u1)}) = ${sinr(p.volumeEffect)}; net kept per ₹ of gross ${(n0 / g0 * 100).toFixed(1)}% → ${(n1 / g1 * 100).toFixed(1)}% = ${sinr(p.rateEffect)}` };
  } },

  // Logistics
  maturity: { label: 'Are the statuses final?', run(ctx) {
    if (ctx.family === 'returns') return ctx.age1 < 15 ? { score: 0.01, text: `the current period ended ${ctx.age1} days ago: recent orders' RTO / CIR statuses are still coming in, so its rates will rise` } : null;
    if (ctx.family !== 'logistics') return null;
    const it = d => (d.kpis.in_transit + (d.kpis.pickup_pending || 0)) / d.kpis.total_shipments * 100;
    const a = it(ctx.d1), b = it(ctx.d0);
    const gap = Math.abs(a - b) >= 5;
    return { score: gap ? 99 : Math.abs(a - b) / 2, notComparable: gap, text: `still open (in transit + pickup pending): ${pc(b)} → ${pc(a)} of shipments${gap ? ` — NOT COMPARABLE YET: ${a > b ? 'the current' : 'the previous'} period still has ${pc(Math.max(a, b))} of shipments open, so its delivered % and RTO % are not final (open shipments end as delivered or RTO). Most of the gap can come from this alone` : ''}${ctx.age1 < 15 ? `; the current period ended ${ctx.age1} days ago` : ''}` };
  } },
  courier_mix_rate: { label: 'Courier mix vs courier performance', run(ctx, id) { return logMix(ctx, id, 'byCourier', 'courier_group', 'courier'); } },
  payment_mix_rate: { label: 'COD vs prepaid', run(ctx, id) {
    if (ctx.family === 'returns') return retTable(ctx, id, 'paymentTypeTable', 'paymentType', 'payment type');
    if (!LND[id] || id === 'log.ndr_pct' || id === 'log.fasr_pct' || id === 'log.s2d') return null;
    return logMix(ctx, id, 'byPaymentDetail', 'payment_mode', 'payment mode');
  } },
  zone_mix_rate: { label: 'Zone mix vs zone performance', run(ctx, id) { return logMix(ctx, id, 'byZoneFrido', 'zone_group', 'zone'); } },
  zero_attempt: { label: 'RTO with no delivery attempt vs after attempts', run(ctx) {
    if (ctx.family !== 'logistics') return null;
    const f = k => [k.z_rto / k.total_shipments * 100, (k.rto - k.z_rto) / k.total_shipments * 100];
    const [z1, a1] = f(ctx.d1.kpis), [z0, a0] = f(ctx.d0.kpis);
    return { score: Math.max(Math.abs(z1 - z0), Math.abs(a1 - a0)), effects: [{ label: 'zero-attempt RTO', effect: z1 - z0 }, { label: 'RTO after delivery attempts', effect: a1 - a0 }],
      text: `zero-attempt RTO ${pc(z0)} → ${pc(z1)} (${pp(z1 - z0)}); RTO after attempts ${pc(a0)} → ${pc(a1)} (${pp(a1 - a0)}) — together they are the RTO % change` };
  } },
  ndr_link: { label: 'NDR (failed first attempts)', run(ctx) {
    if (ctx.family !== 'logistics') return null;
    const f = k => ((k.total_ofd_attempts - k.delivered_1attempt) / k.total_ofd_attempts) * 100;
    const a = f(ctx.d1.kpis), b = f(ctx.d0.kpis);
    return { score: (a - b) / 3, text: `NDR ${pc(b)} → ${pc(a)} (${pp(a - b)}) of attempted shipments` };
  } },
  rto_reasons: { label: 'RTO reasons', run(ctx) {
    if (ctx.family !== 'logistics') return null;
    const agg = d => { const m = {}; for (const r of d.rtoReasons || []) m[r.reason || 'unknown'] = (m[r.reason || 'unknown'] || 0) + (r.total || 0); return m; };
    if (!ctx.d1.rtoReasons || !ctx.d0.rtoReasons) return { missing: 'RTO reasons for both periods' };
    const s = sumSplit(agg(ctx.d0), agg(ctx.d1));
    return { score: 0.01, text: `RTO shipments by reason: ${top(s.effects, 4, e => `${e.label} ${cnt(e.v0)} → ${cnt(e.v1)}`)}` };
  } },
  in_transit_share: { label: 'Open shipments', run(ctx) { return CHECKS.maturity.run(ctx); } },
  courier_volume: { label: 'Shipments by courier', run(ctx) {
    if (ctx.family !== 'logistics') return null;
    const s = sumSplit(ctx.d0.byCourier.map(r => ({ key: r.courier_group, value: r.total })), ctx.d1.byCourier.map(r => ({ key: r.courier_group, value: r.total })));
    return { score: Math.abs(s.delta), text: `by courier: ${top(s.effects, 4, e => `${e.label} ${cnt(e.v0)} → ${cnt(e.v1)}`)}` };
  } },
  payment_volume: { label: 'Shipments by payment mode', run(ctx) {
    if (ctx.family !== 'logistics' || !ctx.d1.byPaymentDetail || !ctx.d0.byPaymentDetail) return null;
    const s = sumSplit(ctx.d0.byPaymentDetail.map(r => ({ key: r.payment_mode, value: r.total })), ctx.d1.byPaymentDetail.map(r => ({ key: r.payment_mode, value: r.total })));
    return { score: Math.abs(s.delta) / 2, text: `by payment: ${top(s.effects, 3, e => `${e.label} ${cnt(e.v0)} → ${cnt(e.v1)}`)}` };
  } },

  // Ads
  platform_split: { label: 'Spend by platform', run(ctx, id) {
    if (ctx.family !== 'ads') return null;
    const s = sumSplit(ctx.a0.platforms.map(p => ({ key: p.platform, value: p.spend })), ctx.a1.platforms.map(p => ({ key: p.platform, value: p.spend })));
    return { score: id === 'ads.spend' ? Math.abs(s.delta) : 0.02, effects: s.effects.slice(0, 5).map(e => ({ label: e.label, effect: e.effect })), text: `spend ${inr(s.t0)} → ${inr(s.t1)}; by platform: ${top(s.effects, 5, e => `${e.label} ${inr(e.v0)} → ${inr(e.v1)} (${sinr(e.effect)})`)}` };
  } },
  clicks_cpc: { label: 'Clicks vs cost per click', run(ctx, id) {
    if (ctx.family !== 'ads') return null;
    const t = a => a.platforms.reduce((s, p) => [s[0] + p.spend, s[1] + p.clicks], [0, 0]);
    const [s1, c1] = t(ctx.a1), [s0, c0] = t(ctx.a0); if (!c0 || !c1) return null;
    const p = productSplit(c0, s0 / c0, c1, s1 / c1);
    return { score: id === 'ads.spend' ? Math.max(Math.abs(p.volumeEffect), Math.abs(p.rateEffect)) : 0.01, text: `clicks ${cnt(c0)} → ${cnt(c1)} = ${sinr(p.volumeEffect)}; CPC ${inr(s0 / c0)} → ${inr(s1 / c1)} = ${sinr(p.rateEffect)}` };
  } },
  category_spend: { label: 'Spend by product', run(ctx) {
    if (ctx.family !== 'ads') return null;
    const s = sumSplit(ctx.a0.cat, ctx.a1.cat);
    return { score: 0.01, text: `by product: ${top(s.effects, 4, e => `${e.label} ${sinr(e.effect)}`)}` };
  } },
  platform_mix_rate: { label: 'Platform mix vs platform rate', run(ctx, id) {
    if (ctx.family !== 'ads') return null;
    const f = id === 'ads.cpc' ? p => [p.spend, p.clicks] : p => [p.clicks, p.impressions];
    const sc = id === 'ads.cpc' ? 1 : 100;
    const seg = a => a.platforms.map(p => { const [n, d] = f(p); return { key: p.platform, label: p.platform, n, d }; }).filter(x => x.d > 0);
    const m = mixSplit(seg(ctx.a0), seg(ctx.a1), { scale: sc }); if (!m) return null;
    const fd = id === 'ads.cpc' ? sinr : pp, fv = id === 'ads.cpc' ? inr : pc;
    return { score: Math.abs(m.delta), effects: m.effects.slice(0, 5).map(e => ({ label: e.label, effect: e.effect })), text: `platform rates ${fd(m.rateTotal)}, platform mix ${fd(m.mixTotal)}; ${top(m.effects, 4, e => `${e.label} ${fd(e.effect)} (${fv(e.r0)} → ${fv(e.r1)})`)}` };
  } },

  // Customers
  cac_split: { label: 'Spend vs new customers', run(ctx) {
    if (ctx.family !== 'customers') return null;
    const r = ratioSplit(ctx.k0.totalSpend, ctx.k0.newCustomers, ctx.k1.totalSpend, ctx.k1.newCustomers, 1); if (!r) return null;
    return { score: Math.max(Math.abs(r.numeratorEffect), Math.abs(r.denominatorEffect)), effects: [{ label: 'spend', effect: r.numeratorEffect }, { label: 'new customers', effect: r.denominatorEffect }],
      text: `spend ${inr(r.n0)} → ${inr(r.n1)} (${pchg(chg(r.n1, r.n0))}) moved CAC ${sinr(r.numeratorEffect)}; new customers ${cnt(r.d0)} → ${cnt(r.d1)} (${pchg(chg(r.d1, r.d0))}) moved it ${sinr(r.denominatorEffect)}` };
  } },
  spend_platforms: { label: 'Spend by platform (Customers page)', run(ctx) {
    if (ctx.family !== 'customers') return null;
    const k = ['metaSpend', 'googleSpend', 'additionalSpend'];
    return { score: 0.01, text: k.map(x => `${x.replace('Spend', '')} ${inr(ctx.k0[x])} → ${inr(ctx.k1[x])}`).join('; ') };
  } },
  new_vs_repeat: { label: 'New vs returning customers', run(ctx) {
    if (ctx.family !== 'customers') return null;
    return { score: 0.01, text: `new ${cnt(ctx.k0.newCustomers)} → ${cnt(ctx.k1.newCustomers)} (${pchg(chg(ctx.k1.newCustomers, ctx.k0.newCustomers))}); returning ${cnt(ctx.k0.returningCustomers)} → ${cnt(ctx.k1.returningCustomers)}; repeat rate ${pc(ctx.k0.repeatRate * 100)} → ${pc(ctx.k1.repeatRate * 100)}` };
  } },
  orders_aov: { label: 'Orders and AOV', run(ctx) {
    if (ctx.family !== 'customers') return null;
    return { score: 0.01, text: `orders ${cnt(ctx.k0.totalOrders)} → ${cnt(ctx.k1.totalOrders)}; AOV ${inr(ctx.k0.aov)} → ${inr(ctx.k1.aov)}` };
  } },
  ltv_change: { label: 'LTV (12 months)', run(ctx) {
    if (ctx.family !== 'customers') return null;
    const r = ratioSplit(ctx.k0.ltv12, ctx.k0.cac, ctx.k1.ltv12, ctx.k1.cac, 1); if (!r) return null;
    return { score: Math.max(Math.abs(r.numeratorEffect), Math.abs(r.denominatorEffect)), effects: [{ label: 'LTV12', effect: r.numeratorEffect }, { label: 'CAC', effect: r.denominatorEffect }],
      text: `LTV12 ${inr(r.n0)} → ${inr(r.n1)} moved LTV:CAC ${sx(r.numeratorEffect)}; CAC ${inr(r.d0)} → ${inr(r.d1)} moved it ${sx(r.denominatorEffect)}` };
  } },

  // Returns (Return Analysis)
  component_split: { label: 'RTO vs CIR vs cancellations', run(ctx) {
    if (ctx.family !== 'returns') return null;
    const k1 = ctx.r1.kpis, k0 = ctx.r0.kpis;
    const parts = [['cancellations', 'cancelPct'], ['RTO', 'rtoPct'], ['CIR', 'cirPct']].map(([l, k]) => ({ label: l, v0: k0[k], v1: k1[k], effect: (k1[k] || 0) - (k0[k] || 0) }));
    return { score: Math.max(...parts.map(p => Math.abs(p.effect))), effects: parts, text: parts.map(p => `${p.label} ${pc(p.v0)} → ${pc(p.v1)} (${pp(p.effect)})`).join('; ') + ' — these add up to the return % change' };
  } },
  category_mix_rate: { label: 'Product mix vs product return rates', run(ctx, id) { return retTable(ctx, id, 'categoryTable', 'subCategory', 'product'); } },
  reasons: { label: 'Return reasons', run(ctx) {
    if (ctx.family !== 'returns') return null;
    if (!ctx.r1.returnReasons || !ctx.r0.returnReasons) return { missing: 'return reasons for both periods' };
    const m = d => { const o = {}; for (const r of d.returnReasons || []) { const k = r.reason || r.label || 'unknown'; o[k] = (o[k] || 0) + (r.orders ?? r.count ?? 0); } return o; };
    const s = sumSplit(m(ctx.r0), m(ctx.r1));
    return { score: 0.01, text: `orders by return reason (all categories): ${top(s.effects, 4, e => `${e.label} ${cnt(e.v0)} → ${cnt(e.v1)}`)}` };
  } },
};

function logMix(ctx, id, key, field, what) {
  if (ctx.family !== 'logistics' || !LND[id]) return null;
  const rows0 = ctx.d0[key], rows1 = ctx.d1[key];
  if (!rows0?.length || !rows1?.length) return { missing: `${what} split for both periods` };
  const seg = rows => rows.map(r => { const [n, d] = LND[id](r); return d > 0 && Number.isFinite(n) ? { key: r[field], label: r[field], n, d } : null; }).filter(Boolean);
  const m = mixSplit(seg(rows0), seg(rows1), { scale: LSCALE(id) }); if (!m) return null;
  const fd = id === 'log.s2d' ? v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)} days` : pp, fv = id === 'log.s2d' ? days : pc;
  return { score: Math.max(Math.abs(m.rateTotal), Math.abs(m.mixTotal)), effects: m.effects.slice(0, 5).map(e => ({ label: e.label, effect: e.effect })),
    text: `each ${what}'s own rate moved it ${fd(m.rateTotal)}, the shift in ${what} mix ${fd(m.mixTotal)}. Biggest: ${top(m.effects, 4, e => `${e.label} ${fd(e.effect)} (${fv(e.r0)} → ${fv(e.r1)}, share ${(e.w0 * 100).toFixed(1)}% → ${(e.w1 * 100).toFixed(1)}%)`)}` };
}

const RET_REV = { 'ret.total_pct': r => (r.cancelRev || 0) + (r.rtoRev || 0) + (r.cirRev || 0), 'ret.rto_pct': r => r.rtoRev || 0, 'ret.cir_pct': r => r.cirRev || 0, 'ret.cancel_pct': r => r.cancelRev || 0 };
function retTable(ctx, id, key, field, what) {
  if (ctx.family !== 'returns' || !RET_REV[id]) return null;
  const rows0 = ctx.r0[key], rows1 = ctx.r1[key];
  if (!rows0?.length || !rows1?.length) return { missing: `${what} split for both periods` };
  const seg = rows => rows.map(r => (r.revenue > 0 ? { key: `${r.category || ''}::${r[field] || r.paymentType || r.payment_type || r.type}`, label: r[field] || r.paymentType || r.payment_type || r.type, n: RET_REV[id](r), d: r.revenue } : null)).filter(Boolean);
  const m = mixSplit(seg(rows0), seg(rows1)); if (!m) return null;
  return { score: Math.max(Math.abs(m.rateTotal), Math.abs(m.mixTotal)), effects: m.effects.slice(0, 5).map(e => ({ label: e.label, effect: e.effect })),
    text: `each ${what}'s own rate moved it ${pp(m.rateTotal)}, the shift in ${what} mix ${pp(m.mixTotal)}. Biggest: ${top(m.effects, 4, e => `${e.label} ${pp(e.effect)} (${pc(e.r0)} → ${pc(e.r1)}, share ${(e.w0 * 100).toFixed(1)}% → ${(e.w1 * 100).toFixed(1)}%)`)}` };
}
