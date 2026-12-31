// Shared by the product list lanes (lib/lossList.js, lib/topList.js; 31 Dec 2026, live WhatsApp "top 20 loss products" chat):
//   · the detail columns: Product · Category · Units · Net revenue · ASP · GM % · CM1 ₹ · CM1 % · CM2 ₹ · CM2 %, all from the P&L
//     page's own Financial View row (lib/pnlProduct.js valuesOf) — one % basis everywhere: % of net revenue, the page's own columns
//   · the anomaly rule: a row with net revenue under ₹10 K or a % beyond ±200% shows "n/m" for its % cells, is named once under the
//     table ("low revenue — % not meaningful") and is never a headline
//   · an explicit count ("top 20", "all 20", "full list") = every requested row, also on WhatsApp (split into messages, no "more")
//   · the Excel of a wide list (dashboard attachment; WhatsApp "excel" = the page link)
import { formatRupees, indianInt } from './format.js';

// NAVAI_LISTS=1 turns all of this on (off by default: list answers stay exactly as before)
export const listsOn = (env = process.env) => env?.NAVAI_LISTS === '1';

// the person asked for more than the ranked margin: these fields, or "details"
export const DETAIL_RE = /(?<![a-z])(?:asp|average selling price|selling price|gm\s?%|gross margin\s?%|cm\s?-?[12]\s?%|units?|net revenue|details?|all (?:the )?(?:columns|fields|metrics|details)|full details|mentioned details|with (?:all )?(?:the )?metrics)(?![a-z])/i;
// an explicit number of rows or the whole list
export function explicitCount(q) {
  const t = String(q || '');
  const m = /\b(?:top|bottom|worst|best|first|all|those|these|the|next)\s+(\d{1,3})\b/i.exec(t) || /\b(\d{1,3})\s+(?:products?|items?|rows?|skus?|categor)/i.exec(t);
  if (m) return Number(m[1]);
  return /\b(?:full|whole|complete|entire|poori|puri|saari|sari)\s+list\b|\ball (?:of )?(?:the |them|those|these)\b|\bsab(?:hi)? (?:products?|dikhao)\b/i.test(t) ? 100 : 0;
}
export const ANOMALY_NOTE = 'n/m = low revenue — % not meaningful (net revenue under ₹10 K or a % beyond ±200%)';
export function anomalyOf(v) {
  if (!v) return false;
  if (v.net != null && Number.isFinite(v.net) && Math.abs(v.net) < 1e4) return true;
  return ['gmPct', 'cm1Pct', 'cm2Pct', 'returnPct'].some(k => v[k] != null && Number.isFinite(v[k]) && Math.abs(v[k]) > 200);
}
const rs = v => (v == null || !Number.isFinite(v) ? '—' : v < 0 ? `−${formatRupees(-v)}` : formatRupees(v));
const pc = v => (v == null || !Number.isFinite(v) ? '—' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`);
const ct = v => (v == null || !Number.isFinite(v) ? '—' : indianInt(Math.round(v)));
// [header, field, numeric?, format, isPct]
export function detailCols(level) {
  return [['#', 'i', false, x => String(x)], [level === 'category' ? 'Category' : 'Product', 'name', false, x => x], ...(level === 'category' ? [] : [['Category', 'cat', false, x => x || '—']]),
    ['Units', 'units', true, ct], ['Net revenue', 'net', true, rs], ['ASP', 'asp', true, rs], ['GM %', 'gmPct', true, pc, true],
    ['CM1 (₹)', 'cm1', true, rs], ['CM1 %', 'cm1Pct', true, pc, true], ['CM2 (₹)', 'cm2', true, rs], ['CM2 %', 'cm2Pct', true, pc, true]];
}
// one row's cells; item = { i, name, cat, vals } (vals = valuesOf of the row)
export function listCells(cols, item, anomaly = false) {
  return cols.map(([, f, num, fmt, isPct]) => {
    const raw = f === 'i' || f === 'name' || f === 'cat' ? item[f] : item.vals?.[f];
    if (isPct && anomaly) return 'n/m';
    return num ? fmt(raw) : fmt(raw);
  });
}
// the list as an .xlsx attachment ({ name, mime, data base64 }); null when the xlsx library is not there
export async function listWorkbook({ title, level, items }) {
  let lib;
  try { const m = await import('xlsx'); lib = m.default || m; } catch { return null; }
  const cols = detailCols(level);
  const rows = items.map(x => Object.fromEntries(cols.map(([h, f]) => [h, f === 'i' || f === 'name' || f === 'cat' ? x[f] ?? '' : (x.vals?.[f] != null && Number.isFinite(x.vals[f]) ? Math.round(x.vals[f] * 100) / 100 : '')])));
  const wb = lib.utils.book_new();
  lib.utils.book_append_sheet(wb, lib.utils.json_to_sheet(rows), 'List');
  const buf = lib.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
  const safe = String(title || 'NavAI list').replace(/[^\w\s·–-]+/g, '').replace(/[\s·–]+/g, '_').slice(0, 80);
  return { name: `${safe}.xlsx`, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: Buffer.from(buf).toString('base64') };
}
