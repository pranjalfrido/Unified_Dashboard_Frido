// Reading an Import Orders file (.xlsx or .csv) into raw rows. No cleaning here (see clean.js).
//
// Each cell keeps both its stored value (v: number / text, so Excel dates stay serial numbers) and
// the text Excel shows (s: so PI / SKU / MBL numbers keep their leading zeros and are not turned
// into 8.6E+10). Old-file columns that are not template fields are kept in `orig` for legacy_data.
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

// The first sheet of an .xlsx / .csv as stored values and shown text.
export function readSheet(buffer, fileName = "") {
  const isCsv = /\.csv$/i.test(fileName);
  const wb = XLSX.read(buffer, { type: "array", raw: isCsv, cellDates: false, dense: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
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

// kind null = detect Orders or Shipments from the headers (the user can change it in the preview).
export const readWorkbook = (kind, buffer, fileName, savedMaps, overrides) => {
  const { aoa, shown } = readSheet(buffer, fileName);
  const detected = detectKind(aoa, savedMaps).kind;
  const k = kind || detected;
  return { ...parseAoa(k, aoa, shown, savedMaps, overrides), kind: k, detected };
};
