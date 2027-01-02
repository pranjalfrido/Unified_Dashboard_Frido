// SKU master check (section 3 of the brief). Import Orders only reads the SKU master (item_master).
//
// The master list is loaded once per page visit (one call, SkuStatus.jsx) and every SKU on a screen or in a file is
// matched here in the browser: trim, collapse spaces, ignore case. The database does the same match
// live with a join when it saves and lists, so an alert disappears by itself once a SKU is added to
// the master. Nothing is stored about the result.
import { skuBlank } from "./clean.js";

export const skuNorm = (s) => String(s ?? "").replace(/[\s\u00a0\u200b]+/g, " ").trim().toUpperCase();

// skus: [[sku, name]] or null when the master cannot be read.
export function buildMaster(skus) {
  if (!skus) return { available: false, map: new Map(), list: [] };
  const map = new Map();
  for (const [sku, name] of skus) { const k = skuNorm(sku); if (k && !map.has(k)) map.set(k, { sku, name }); }
  return { available: true, map, list: [...map.keys()] };
}

// Edit distance, stopping early above `max`.
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
const bare = (s) => s.replace(/[^A-Z0-9]/g, "");

// A very similar master SKU for one that is not found: same letters without dashes / spaces, or at
// most 2 characters different (and not more than a fifth of the SKU). Never applied without a click.
export function suggestSku(norm, master) {
  if (!master?.available || !norm) return null;
  const b = bare(norm);
  let best = null, bestD = 99;
  const max = Math.min(2, Math.max(1, Math.floor(norm.length / 5)));
  for (const k of master.list) {
    if (bare(k) === b) return master.map.get(k).sku;
    const d = distance(norm, k, max);
    if (d <= max && d < bestD) { best = k; bestD = d; }
  }
  return best ? master.map.get(best).sku : null;
}

// One SKU → { status, sku, name, suggestion }
//   found (sku = the master's spelling, name = the master's product name) · missing (+ suggestion)
//   blank (empty or NEW SKU) · unknown (the master could not be read)
export function checkSku(value, master) {
  if (skuBlank(value)) return { status: "blank" };
  const k = skuNorm(value);
  if (!master?.available) return { status: "unknown" };
  const hit = master.map.get(k);
  if (hit) return { status: "found", sku: hit.sku, name: hit.name };
  return { status: "missing", suggestion: suggestSku(k, master) };
}

// Counts for a summary line: { found, missing, blank, unknown }
export function skuCounts(values, master) {
  const c = { found: 0, missing: 0, blank: 0, unknown: 0 };
  for (const v of values) c[checkSku(v, master).status]++;
  return c;
}

export const skuSummaryText = (c) => {
  if (c.unknown) return "SKU check not available";
  const parts = [];
  if (c.missing) parts.push(`${c.missing} SKU${c.missing === 1 ? " is" : "s are"} not in the SKU master`);
  if (c.blank) parts.push(`${c.blank} product${c.blank === 1 ? " has" : "s have"} no SKU assigned`);
  return parts.join(" · ");
};
