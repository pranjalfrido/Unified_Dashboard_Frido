// Reading an Orders or Shipments file (.xlsx or .csv) into rows for import_orders_save.
//
// - Order numbers, PO, PI, SKU, batch, shipment id and BOE No are read as the text shown in the cell,
//   so "0045" stays "0045" (CSV cells are never converted to numbers).
// - Dates: Excel dates, DD-MM-YYYY (or / .), YYYY-MM-DD. Anything else is passed on as typed and the
//   database reports it as an invalid date with the row number.
// - Blank rows are skipped. Each row carries `line`, its row number in the sheet.
import * as XLSX from "xlsx";
import { KINDS, headerMap, normHead } from "./schema.js";

const pad = (n) => String(n).padStart(2, "0");

export function excelSerialToIso(n) {
  const d = XLSX.SSF.parse_date_code(n);
  return d && d.y ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null;
}

export function normDate(v) {
  if (v == null || v === "") return "";
  if (typeof v === "number") return excelSerialToIso(v) ?? String(v);
  const s = String(v).trim();
  if (!s) return "";
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  if (/^\d{4,6}(\.\d+)?$/.test(s)) return excelSerialToIso(Number(s)) ?? s; // a date serial typed as text
  return s;
}

const normNum = (v) => (v == null ? "" : typeof v === "number" ? String(v) : String(v).trim().replace(/,/g, ""));

// rows: array of arrays (first sheet). Returns { rows, missing, headerLine } where missing lists
// required header columns that were not found.
export function rowsFromAoa(kind, aoa) {
  const spec = KINDS[kind];
  const hm = headerMap(kind);
  // The header row: the first of the top 10 rows naming the key columns.
  let hi = -1, cols = null;
  for (let i = 0; i < Math.min(10, aoa.length); i++) {
    const c = (aoa[i] || []).map((h) => hm.get(normHead(h)) ?? null);
    if (spec.keyFields.filter((k) => k !== "batch").every((k) => c.includes(k))) { hi = i; cols = c; break; }
  }
  if (hi < 0) {
    return { rows: [], missing: spec.keyFields.filter((k) => k !== "batch").map((k) => spec.fields.find((f) => f.key === k).label), headerLine: null };
  }
  const byKey = Object.fromEntries(spec.fields.map((f) => [f.key, f]));
  const rows = [];
  for (let i = hi + 1; i < aoa.length; i++) {
    const src = aoa[i] || [];
    const row = { line: i + 1 };
    let any = false;
    cols.forEach((key, c) => {
      if (!key) return;
      const v = src[c];
      if (v == null || String(v).trim() === "") return;
      any = true;
      const f = byKey[key];
      if (!f) row[key] = String(v).trim(); // row_id, last_updated_at
      else if (f.type === "date") row[key] = normDate(v);
      else if (f.type === "num" || f.type === "int") row[key] = normNum(v);
      else row[key] = String(v).trim();
    });
    if (any) rows.push(row);
  }
  return { rows, missing: [], headerLine: hi + 1 };
}

// .xlsx: text columns use the cell's displayed text (keeps leading zeros of text cells and of
// numbers formatted like 0000); date columns use the stored value (Excel serial) when it is a number.
export function readWorkbook(kind, buffer, fileName = "") {
  const isCsv = /\.csv$/i.test(fileName);
  const wb = XLSX.read(buffer, { type: "array", raw: isCsv, cellDates: false, dense: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) return { rows: [], missing: ["a sheet"], headerLine: null };
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true });
  if (isCsv) return rowsFromAoa(kind, raw.map((r) => r.map((v) => (v == null ? "" : String(v)))));
  const shown = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", blankrows: true });
  const spec = KINDS[kind];
  const textKeys = new Set(spec.fields.filter((f) => f.type === "text" || f.type === "choice").map((f) => f.key));
  // Merge: text columns from the displayed text, the rest from raw values. Header row decides columns.
  const first = rowsFromAoa(kind, raw);
  if (first.headerLine == null) return first;
  const hm = headerMap(kind);
  const hdr = (raw[first.headerLine - 1] || []).map((h) => hm.get(normHead(h)) ?? null);
  const merged = raw.map((r, i) => (i < first.headerLine ? r : r.map((v, c) => (textKeys.has(hdr[c]) || hdr[c] === "row_id" || hdr[c] === "last_updated_at" ? shown[i]?.[c] ?? v : v))));
  return rowsFromAoa(kind, merged);
}
