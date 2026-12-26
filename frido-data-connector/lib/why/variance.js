// Variance maths for "why did <metric> change" (navai/why, 23 Dec 2026). Pure: no I/O, no formatting.
// Every function returns effects that add up EXACTLY to the change being explained, so the answer never carries a residual
// the model could fill with a guess.
//
//   ratioSplit(n0, d0, n1, d1)          r = n / d (×scale). Δr = numerator effect + denominator effect
//   productSplit(v0, r0, v1, r1)        x = volume × rate. Δx = volume effect + rate effect
//   sumSplit(parts0, parts1)            total = Σ parts. Δtotal = Σ Δpart (ranked)
//   mixSplit(segs0, segs1, opts)        r = Σ n_i / Σ d_i across segments. Δr = Σ (rate effect_i + mix effect_i)
//   premise(direction, delta, tol)      did the metric move the way the question says?
//   rank(effects)                       sorted by |effect|, with share of the net change when every part fits inside it
//
// Conventions: a ratio's effects are in the ratio's own unit (pp when scale = 100). Period 0 = previous, 1 = current.

const num = v => (Number.isFinite(v) ? v : 0);

// r = n/d·scale. Numerator effect: the change in n at the CURRENT denominator; denominator effect: the rest (n0 over the new
// vs the old denominator). numeratorEffect + denominatorEffect = r1 − r0 exactly.
export function ratioSplit(n0, d0, n1, d1, scale = 100) {
  if (!(d0 > 0) || !(d1 > 0)) return null;
  const r0 = (n0 / d0) * scale, r1 = (n1 / d1) * scale;
  const numeratorEffect = ((n1 - n0) / d1) * scale;
  const denominatorEffect = (n0 / d1 - n0 / d0) * scale;
  return { r0, r1, delta: r1 - r0, numeratorEffect, denominatorEffect, dn: n1 - n0, dd: d1 - d0, n0, n1, d0, d1 };
}

// x = v × r. Volume effect at the previous rate, rate effect at the current volume: sum = x1 − x0 exactly.
export function productSplit(v0, r0, v1, r1) {
  const x0 = v0 * r0, x1 = v1 * r1;
  return { x0, x1, delta: x1 - x0, volumeEffect: (v1 - v0) * r0, rateEffect: v1 * (r1 - r0) };
}

// parts: { key: value } or [{ key, label, value }]. Missing keys count as 0 in that period.
export function sumSplit(parts0, parts1) {
  const toMap = p => (Array.isArray(p) ? new Map(p.map(x => [x.key, x])) : new Map(Object.entries(p || {}).map(([k, v]) => [k, { key: k, value: v }])));
  const a = toMap(parts0), b = toMap(parts1);
  const keys = new Set([...a.keys(), ...b.keys()]);
  const effects = [...keys].map(k => {
    const x0 = num(a.get(k)?.value), x1 = num(b.get(k)?.value);
    return { key: k, label: b.get(k)?.label || a.get(k)?.label || k, v0: x0, v1: x1, effect: x1 - x0 };
  });
  const t0 = effects.reduce((s, e) => s + e.v0, 0), t1 = effects.reduce((s, e) => s + e.v1, 0);
  return { t0, t1, delta: t1 - t0, effects: rank(effects, t1 - t0) };
}

// Segments: [{ key, label, n, d }] per period (n = numerator ₹ / count, d = denominator). The overall ratio R = Σn / Σd.
// Shapley-style two-factor split per segment (symmetric, so neither factor gets the interaction):
//   w_i = d_i / Σd (share of the denominator), r_i = n_i / d_i (the segment's own rate)
//   rate effect_i = (r1_i − r0_i) × (w0_i + w1_i) / 2
//   mix effect_i  = (w1_i − w0_i) × ((r0_i + r1_i) / 2 − R̄) with R̄ = (R0 + R1) / 2 (moving share to a segment above the
//                   average raises R; subtracting R̄ makes each mix effect read "relative to the average", Σ w = 1 both sides)
// A segment present in one period only has r = its own rate in the period it exists (no rate effect, all mix).
// Σ (rate + mix) = R1 − R0 exactly (checked in scripts/test-why-engine.mjs).
export function mixSplit(segs0, segs1, { scale = 100 } = {}) {
  const m0 = new Map(segs0.map(s => [s.key, s])), m1 = new Map(segs1.map(s => [s.key, s]));
  const D0 = segs0.reduce((s, x) => s + num(x.d), 0), D1 = segs1.reduce((s, x) => s + num(x.d), 0);
  const N0 = segs0.reduce((s, x) => s + num(x.n), 0), N1 = segs1.reduce((s, x) => s + num(x.n), 0);
  if (!(D0 > 0) || !(D1 > 0)) return null;
  const R0 = N0 / D0, R1 = N1 / D1, Rbar = (R0 + R1) / 2;
  const effects = [];
  for (const key of new Set([...m0.keys(), ...m1.keys()])) {
    const a = m0.get(key), b = m1.get(key);
    const d0 = num(a?.d), d1 = num(b?.d), n0 = num(a?.n), n1 = num(b?.n);
    const w0 = d0 / D0, w1 = d1 / D1;
    const r0 = d0 > 0 ? n0 / d0 : (d1 > 0 ? n1 / d1 : 0), r1 = d1 > 0 ? n1 / d1 : r0;
    const rateE = (r1 - r0) * (w0 + w1) / 2;
    const mixE = (w1 - w0) * ((r0 + r1) / 2 - Rbar);
    // when a segment has n but no d (e.g. SnD booked on a product with no net), its n adds straight to R
    const orphan = (d0 > 0 ? 0 : n0 / D0 * -1) + (d1 > 0 ? 0 : n1 / D1);
    effects.push({
      key, label: b?.label || a?.label || key,
      r0: r0 * scale, r1: r1 * scale, w0, w1, n0, n1, d0, d1,
      rateEffect: rateE * scale, mixEffect: mixE * scale, effect: (rateE + mixE + orphan) * scale,
    });
  }
  // Σ of the per-segment effects equals R1 − R0 up to floating error; the orphan term keeps that true when d = 0
  return { R0: R0 * scale, R1: R1 * scale, delta: (R1 - R0) * scale, N0, N1, D0, D1, effects: rank(effects, (R1 - R0) * scale),
    rateTotal: effects.reduce((s, e) => s + e.rateEffect, 0), mixTotal: effects.reduce((s, e) => s + e.mixEffect, 0) };
}

// direction: 'up' | 'down' | 'change' | null. tol: below this |Δ| the metric is "flat".
export function premise(direction, delta, tol = 0) {
  if (!Number.isFinite(delta)) return { ok: null, moved: null };
  const moved = Math.abs(delta) <= tol ? 'flat' : delta > 0 ? 'up' : 'down';
  if (!direction || direction === 'change') return { ok: moved !== 'flat', moved };
  return { ok: moved === direction, moved };
}

// Ranked by |effect| (largest first). share = effect / delta when every part fits inside the net change (otherwise "share of
// the change" is misleading: two big opposite parts — then share is null and the reader sees the ₹ / pp effects only).
export function rank(effects, delta) {
  const out = [...effects].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  const fits = delta !== 0 && out.every(e => Math.abs(e.effect) <= Math.abs(delta) * 1.0005);
  for (const e of out) e.share = fits ? e.effect / delta : null;
  return out;
}
