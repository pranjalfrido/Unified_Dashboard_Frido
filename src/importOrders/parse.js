// Reading an Import Orders file (.xlsx or .csv) into raw rows. No cleaning here (see clean.js).
//
// Each cell keeps both its stored value (v: number / text, so Excel dates stay serial numbers) and
// the text Excel shows (s: so PI / SKU / MBL numbers keep their leading zeros and are not turned
// into 8.6E+10). Old-file columns that are not template fields are kept in `orig` for legacy_data.
//
// Two shapes of file give the same rows:
//   - one row per product with the PI's / shipment's columns repeated (current sheets, exports);
//   - the new templates: one tab per PI / shipment, "label | value" details on top, products below.
//     Each tab's products get its details copied onto them (a detail that is also a product column,
//     such as Ready by, only fills the products' empty cells).
import * as XLSX from "xlsx";
import { KINDS, headerMap, normHead, detectKind, ORDER_CALC_HEADERS } from "./schema.js";

const CALC_NORMS = new Set(ORDER_CALC_HEADERS.map(normHead));

// aoa / shown: arrays of rows (stored values / shown text). savedMaps: remembered header mappings.
// overrides: { <normalised header>: field | "-" } chosen in the preview for unknown headers.
export function parseAoa(kind, aoa, shown = aoa, savedMaps = [], overrides = {}) {
  const spec = KINDS[kind];
  const hm = headerMap(kind, savedMaps);
  for (const [h, fld] of Object.entries(overrides)) hm.set(h, fld === "-" ? "~ignore" : fld);

  // Header row: the first of the top 10 rows naming at least two of the key columns.
  let hi = -1;
  for (let i = 0; i < Math.min(10, aoa.length); i++) {
    const keys = new Set((aoa[i] || []).map((h) => hm.get(normHead(h))));
    if (spec.keyFields.filter((k) => keys.has(k)).length >= 2) { hi = i; break; }
  }
  if (hi < 0) return { headerLine: null, columns: [], rows: [], legacy: false, unknown: [], ignored: [] };

  const used = new Set();
  const columns = (aoa[hi] || []).map((h, index) => {
    const header = String(h ?? "").replace(/\s+/g, " ").trim();
    const norm = normHead(header);
    let key = header ? hm.get(norm) ?? null : "~ignore";
    if (key && !key.startsWith("~")) { if (used.has(key)) key = "~legacy"; else used.add(key); }
    return { index, header, norm, key };
  });
  const unknown = columns.filter((c) => c.header && c.key == null).map((c) => ({ header: c.header, norm: c.norm }));
  const legacy = columns.some((c) => c.key === "~legacy");
  // Shipped / Pending … in an Orders file: never read (worked out from shipments).
  const ignored = kind === "orders" ? columns.filter((c) => c.header && CALC_NORMS.has(c.norm)).map((c) => c.header) : [];

  const rows = [];
  for (let i = hi + 1; i < aoa.length; i++) {
    const src = aoa[i] || [], txt = shown[i] || [];
    const cells = {}, orig = {};
    let any = false;
    for (const c of columns) {
      const v = src[c.index];
      if (v == null || String(v).trim() === "") continue;
      any = true;
      if (c.header) orig[c.header] = typeof v === "string" ? v.trim() : v;
      if (c.key && !c.key.startsWith("~")) cells[c.key] = { v, s: txt[c.index] == null ? String(v) : String(txt[c.index]) };
    }
    if (any) rows.push({ line: i + 1, cells, orig });
  }
  return { headerLine: hi + 1, columns, rows, legacy, unknown, ignored };
}

// One sheet as stored values and shown text.
function sheetArrays(ws, isCsv) {
  if (!ws) return { aoa: [], shown: [] };
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true });
  if (isCsv) { const t = aoa.map((r) => r.map((v) => (v == null ? "" : String(v)))); return { aoa: t, shown: t }; }
  const shown = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", blankrows: true });
  // Error cells (#N/A, #REF!) are dropped by sheet_to_json: put their text back so cleaning can
  // read them as blank with a warning.
  const start = XLSX.utils.decode_range(ws["!ref"] || "A1").s;
  for (const addr of Object.keys(ws)) {
    if (addr[0] === "!" || ws[addr]?.t !== "e") continue;
    const { r, c } = XLSX.utils.decode_cell(addr);
    const ri = r - start.r, ci = c - start.c;
    if (!aoa[ri]) continue;
    aoa[ri][ci] = ws[addr].w || "#N/A";
    if (shown[ri]) shown[ri][ci] = ws[addr].w || "#N/A";
  }
  return { aoa, shown };
}

// Header name → field key, for both kinds (to find the details block of a template tab).
const ANY_HEAD = (() => {
  const m = new Map();
  for (const kind of Object.keys(KINDS)) for (const [h, k] of headerMap(kind)) if (!k.startsWith("~") && !m.has(h)) m.set(h, k);
  return m;
})();
const PRODUCT_KEYS = ["sku", "product_description"];

// A template tab → { details: [{ head, norm, key, v, s }], headIndex, header, rows } or null.
// The product header is the first row naming SKU and Product (or Product Description); the
// details are the "label | value" rows above it whose label is a known column.
export function templateTab(aoa, shown) {
  let hi = -1;
  for (let i = 0; i < Math.min(60, aoa.length); i++) {
    const keys = new Set((aoa[i] || []).map((h) => ANY_HEAD.get(normHead(h))));
    if (PRODUCT_KEYS.every((k) => keys.has(k))) { hi = i; break; }
  }
  if (hi < 1) return null;
  const details = [];
  for (let i = 0; i < hi; i++) {
    const r = aoa[i] || [], t = shown[i] || [];
    const head = String(r[0] ?? "").replace(/\s*\*\s*$/, "").replace(/\s+/g, " ").trim();
    const key = ANY_HEAD.get(normHead(head));
    if (!key) continue;
    const j = r.findIndex((v, c) => c > 0 && v != null && String(v).trim() !== "");
    details.push({ head, norm: normHead(head), key, v: j < 0 ? "" : r[j], s: j < 0 ? "" : String(t[j] ?? r[j]) });
  }
  if (!details.some((d) => d.key === "pi_number" || d.key === "shipment_id")) return null;
  return { details, headIndex: hi };
}

// Template tabs → one table: details columns first, then the product columns (by header name);
// lineLabels[i] says which tab and row the combined row i came from.
function flattenTabs(tabs) {
  const heads = [], index = new Map();
  const col = (head) => { const n = normHead(head); if (!index.has(n)) { index.set(n, heads.length); heads.push(head); } return index.get(n); };
  const aoa = [[]], shown = [[]], lineLabels = [null];
  for (const tab of tabs) {
    const { aoa: a, shown: s, t } = tab;
    const productHead = (a[t.headIndex] || []).map((h) => String(h ?? "").replace(/\s*\*\s*$/, "").trim());
    const productNorms = new Set(productHead.map((h) => ANY_HEAD.get(normHead(h)) ?? normHead(h)));
    const pCols = productHead.map((h) => (h ? col(h) : -1));
    const dCols = t.details.map((d) => (productNorms.has(d.key) ? -1 : col(d.head)));
    for (let i = t.headIndex + 1; i < a.length; i++) {
      const r = a[i] || [], x = s[i] || [];
      if (!r.some((v) => v != null && String(v).trim() !== "")) continue;
      const row = [], txt = [];
      pCols.forEach((c, j) => { if (c >= 0) { row[c] = r[j]; txt[c] = x[j]; } });
      t.details.forEach((d, j) => {
        if (d.v === "" || d.v == null) return;
        if (dCols[j] >= 0) { row[dCols[j]] = d.v; txt[dCols[j]] = d.s; return; }
        // The same column in the products (Ready by, Supplier): fill the empty cells only
        const pj = productHead.findIndex((h) => (ANY_HEAD.get(normHead(h)) ?? normHead(h)) === d.key);
        const c = pCols[pj];
        if (c >= 0 && (row[c] == null || String(row[c]).trim() === "")) { row[c] = d.v; txt[c] = d.s; }
      });
      aoa.push(row); shown.push(txt); lineLabels.push(`${tab.name} row ${i + 1}`);
    }
  }
  aoa[0] = heads.slice(); shown[0] = heads.slice();
  const w = heads.length;
  for (const r of [...aoa, ...shown]) for (let c = 0; c < w; c++) if (r[c] == null) r[c] = "";
  return { aoa, shown, lineLabels };
}

// An .xlsx / .csv as stored values and shown text: the template tabs combined when the workbook has
// them, else the first sheet. tabs: how many template tabs were read (0 = a one-table file).
export function readSheet(buffer, fileName = "") {
  const isCsv = /\.csv$/i.test(fileName);
  const wb = XLSX.read(buffer, { type: "array", raw: isCsv, cellDates: false, dense: false });
  if (!isCsv) {
    const tabs = [];
    for (const name of wb.SheetNames) {
      if (/^instructions?$/i.test(name.trim())) continue;
      const { aoa, shown } = sheetArrays(wb.Sheets[name], false);
      const t = templateTab(aoa, shown);
      if (t) tabs.push({ name, aoa, shown, t });
    }
    if (tabs.length) return { ...flattenTabs(tabs), tabs: tabs.length, tabNames: tabs.map((x) => x.name) };
  }
  return { ...sheetArrays(wb.Sheets[wb.SheetNames[0]], isCsv), tabs: 0 };
}

// kind null = detect Orders or Shipments from the headers (the user can change it in the preview).
export const readWorkbook = (kind, buffer, fileName, savedMaps, overrides) => {
  const { aoa, shown } = readSheet(buffer, fileName);
  const detected = detectKind(aoa, savedMaps).kind;
  const k = kind || detected;
  return { ...parseAoa(k, aoa, shown, savedMaps, overrides), kind: k, detected };
};
