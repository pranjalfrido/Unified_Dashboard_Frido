// Templates, exports and error files for Import Orders.
//
// Template and export share the same columns (export adds the row ids and timestamps at the end),
// so an export can be edited and uploaded straight back. Order columns come first (yellow in the
// template), then shipment columns (blue). ID columns (order number, PO, PI, SKU,
// batch, shipment id, BOE No) are text cells, so leading zeros survive Excel.
import * as XLSXStyle from "xlsx-js-style";
import { addListValidations } from "../cn/xlsxDropdown.js";
import { KINDS, CHOICES, EXPORT_EXTRA } from "./schema.js";

const TEMPLATE_ROWS = 2000; // pre-formatted rows in the template (text columns, drop-downs)
const today = () => new Date().toISOString().slice(0, 10);
const col = (c) => XLSXStyle.utils.encode_col(c);

function download(bytes, name, type) {
  const blob = new Blob([bytes], { type });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const HEAD_TEMPLATE = { font: { bold: true, color: { rgb: "000000" }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: "FFD600" } } };
const HEAD_TEMPLATE_SHIP = { font: { bold: true, color: { rgb: "000000" }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: "BFDBFE" } } };
const HEAD_EXPORT_SHIP = { font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: "1E40AF" } } };
const HEAD_EXPORT = { font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: "1F5C4A" } } };
const HEAD_EXTRA = { font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: "6B7280" } } };

// A sheet whose rows are [values...]; text columns are written as text with the "@" format.
function buildSheet(kind, body, { extra = false, template = false } = {}) {
  const spec = KINDS[kind];
  const fields = spec.fields;
  const heads = [...fields.map((f) => (template && f.reqNew ? `${f.label} *` : f.label)), ...(extra ? EXPORT_EXTRA : [])];
  const ws = {};
  heads.forEach((h, c) => {
    const ship = fields[c]?.group === "shipment";
    ws[XLSXStyle.utils.encode_cell({ r: 0, c })] = { t: "s", v: h, s: c >= fields.length ? HEAD_EXTRA : template ? (ship ? HEAD_TEMPLATE_SHIP : HEAD_TEMPLATE) : (ship ? HEAD_EXPORT_SHIP : HEAD_EXPORT) };
  });
  const nRows = Math.max(body.length, template ? TEMPLATE_ROWS : 0);
  for (let r = 0; r < nRows; r++) {
    const vals = body[r];
    heads.forEach((_, c) => {
      const f = fields[c];
      const v = vals ? vals[c] : "";
      const isText = !f || f.type === "text" || f.type === "choice" || f.type === "date";
      if ((v === "" || v == null) && !(template && f?.id)) return;
      const addr = XLSXStyle.utils.encode_cell({ r: r + 1, c });
      if (!isText && v !== "" && v != null && Number.isFinite(Number(v))) ws[addr] = { t: "n", v: Number(v) };
      else ws[addr] = { t: "s", v: v == null ? "" : String(v), z: "@", s: { numFmt: "@" } };
    });
  }
  ws["!ref"] = XLSXStyle.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(nRows, 1), c: heads.length - 1 } });
  ws["!cols"] = heads.map((h, c) => ({ wch: Math.max(12, (fields[c]?.label ?? h).length + 4, c >= fields.length ? 28 : 0) }));
  ws["!freeze"] = { r: 1, c: 0 };
  return ws;
}

function dropdowns(kind, rows) {
  const fields = KINDS[kind].fields;
  return fields.map((f, c) => (f.type === "choice" ? { ref: `${col(c)}2:${col(c)}${rows + 1}`, values: CHOICES[f.key] } : null)).filter(Boolean);
}

function withInstructions(wb, kind, extraNote) {
  const spec = KINDS[kind];
  const rows = [["Column", "Required", "What to enter"],
    ...spec.fields.map((f) => [f.label, f.reqNew ? "yes, for a new order line" : f.reqShip ? "yes, once shipped" : "", f.desc ?? ""]),
    [""], ["How this file is uploaded"],
    ...spec.notes.map((n, i) => [`${i + 1}. ${n}`]),
    ...(extraNote ? [[`${spec.notes.length + 1}. ${extraNote}`]] : [])];
  const ws = XLSXStyle.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 28 }, { wch: 22 }, { wch: 100 }];
  ["A1", "B1", "C1"].forEach((a) => { ws[a].s = HEAD_EXPORT; });
  XLSXStyle.utils.book_append_sheet(wb, ws, "instructions");
}

export function downloadTemplate(kind) {
  const spec = KINDS[kind];
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, buildSheet(kind, [], { template: true }), kind);
  withInstructions(wb, kind, "Columns marked * are required for a new order line. Yellow = order columns, blue = shipment columns. Pick drop-down columns from the list.");
  const bytes = XLSXStyle.write(wb, { type: "array", bookType: "xlsx" });
  download(addListValidations(new Uint8Array(bytes), dropdowns(kind, TEMPLATE_ROWS)), spec.templateFile, XLSX_TYPE);
}

// rows from import_orders_search. Values in template column order, then the ids and timestamps.
export const exportValues = (kind, r) => [...KINDS[kind].fields.map((f) => r[f.key] ?? ""), ...EXPORT_EXTRA.map((k) => r[k] ?? "")];

export function exportRows(kind, rows, format) {
  const spec = KINDS[kind];
  const name = `${spec.exportPrefix}_${today()}`;
  if (format === "csv") return downloadCsv([...spec.fields.map((f) => f.label), ...EXPORT_EXTRA], rows.map((r) => exportValues(kind, r)), `${name}.csv`);
  download(exportWorkbook(kind, rows), `${name}.xlsx`, XLSX_TYPE);
}

// The export as .xlsx bytes (also used by the tests to check a round trip).
export function exportWorkbook(kind, rows) {
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, buildSheet(kind, rows.map((r) => exportValues(kind, r)), { extra: true }), kind);
  withInstructions(wb, kind, "Keep the grey id columns when you upload this file back. Rows changed in the dashboard after this export are flagged before saving.");
  const bytes = XLSXStyle.write(wb, { type: "array", bookType: "xlsx" });
  return addListValidations(new Uint8Array(bytes), dropdowns(kind, Math.max(rows.length, 1)));
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadCsv(heads, body, fileName) {
  const text = [heads, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n");
  download(new TextEncoder().encode("﻿" + text), fileName, "text/csv;charset=utf-8");
}

// The uploaded rows with their row number, errors and warnings, for fixing and uploading again.
export function downloadErrorFile(kind, parsedRows, resultRows, fileName) {
  const spec = KINDS[kind];
  const byLine = new Map(resultRows.map((r) => [r.line, r]));
  const bad = parsedRows.filter((p) => byLine.get(p.line)?.errors?.length);
  const heads = ["Row", "Errors", "Warnings", ...spec.fields.map((f) => f.label), ...EXPORT_EXTRA];
  const body = bad.map((p) => {
    const res = byLine.get(p.line);
    return [p.line, res.errors.join("; "), (res.warnings || []).join("; "), ...spec.fields.map((f) => p[f.key] ?? ""), ...EXPORT_EXTRA.map((k) => p[k] ?? "")];
  });
  const ws = XLSXStyle.utils.aoa_to_sheet([heads, ...body]);
  heads.forEach((_, c) => { const a = XLSXStyle.utils.encode_cell({ r: 0, c }); ws[a].s = c < 3 ? { ...HEAD_EXPORT, fill: { patternType: "solid", fgColor: { rgb: "B91C1C" } } } : HEAD_EXPORT; });
  ws["!cols"] = heads.map((h, c) => ({ wch: c === 1 ? 60 : Math.max(12, String(h).length + 4) }));
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, "errors");
  const base = String(fileName || `${spec.exportPrefix}`).replace(/\.(xlsx|xls|csv)$/i, "");
  XLSXStyle.writeFile(wb, `${base}_errors.xlsx`);
}

// Tracker export: the rows as shown, with the columns given.
export function exportTable(columns, rows, baseName, format) {
  const heads = columns.map((c) => c.label);
  const body = rows.map((r) => columns.map((c) => (c.value ? c.value(r) : r[c.key]) ?? ""));
  const name = `${baseName}_${today()}`;
  if (format === "csv") return downloadCsv(heads, body, `${name}.csv`);
  const ws = XLSXStyle.utils.aoa_to_sheet([heads, ...body]);
  heads.forEach((_, c) => { ws[XLSXStyle.utils.encode_cell({ r: 0, c })].s = HEAD_EXPORT; });
  ws["!cols"] = columns.map((c) => ({ wch: Math.max(11, c.label.length + 3) }));
  ws["!freeze"] = { r: 1, c: 0 };
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, "tracker");
  XLSXStyle.writeFile(wb, `${name}.xlsx`);
}
