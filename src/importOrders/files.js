// Templates, exports and error files for Import Orders.
//
// Template and export share the same columns; the export adds row_id and last_updated_at at the
// end, so it can be edited and uploaded straight back (rows changed in the dashboard after the
// export are flagged before saving). ID columns (PI, PO, SKU, Shipment Id, MBL, HBL, BOE No) are
// text cells, so leading zeros survive Excel. Dates are written as DD-MM-YYYY.
import * as XLSXStyle from "xlsx-js-style";
import { addListValidations } from "../cn/xlsxDropdown.js";
import { KINDS, CHOICES, EXPORT_EXTRA } from "./schema.js";

const TEMPLATE_ROWS = 2000;
const today = () => new Date().toISOString().slice(0, 10);
const col = (c) => XLSXStyle.utils.encode_col(c);
export const dmy = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? "") ? `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}` : v ?? "");

function download(bytes, name, type) {
  const blob = new Blob([bytes], { type });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const head = (bg, fg = "000000") => ({ font: { bold: true, color: { rgb: fg }, sz: 11 }, fill: { patternType: "solid", fgColor: { rgb: bg } } });
const HEAD = {
  template: { order: head("FFD600"), shipment: head("BFDBFE"), line: head("FDE68A"), boe: head("DDD6FE") },
  export: { order: head("1F5C4A", "FFFFFF"), shipment: head("1E40AF", "FFFFFF"), line: head("2F6F5E", "FFFFFF"), boe: head("5B21B6", "FFFFFF") },
  extra: head("6B7280", "FFFFFF"),
  error: head("B91C1C", "FFFFFF"),
};

const cellValue = (f, v) => {
  if (v == null || v === "") return "";
  if (f?.type === "date") return dmy(String(v));
  if (f?.type === "bool") return v === true || v === "true" ? "Yes" : "";
  return v;
};

function buildSheet(kind, body, { extra = false, template = false } = {}) {
  const fields = KINDS[kind].fields;
  const heads = [...fields.map((f) => (template && f.req ? `${f.label} *` : f.label)), ...(extra ? EXPORT_EXTRA : [])];
  const ws = {};
  heads.forEach((h, c) => {
    const f = fields[c];
    ws[XLSXStyle.utils.encode_cell({ r: 0, c })] = { t: "s", v: h, s: !f ? HEAD.extra : HEAD[template ? "template" : "export"][f.group] };
  });
  const nRows = Math.max(body.length, template ? TEMPLATE_ROWS : 0);
  for (let r = 0; r < nRows; r++) {
    const vals = body[r];
    heads.forEach((_, c) => {
      const f = fields[c];
      const v = vals ? vals[c] : "";
      const numeric = f && (f.type === "num" || f.type === "int");
      if ((v === "" || v == null) && !(template && f && !numeric)) return;
      const addr = XLSXStyle.utils.encode_cell({ r: r + 1, c });
      if (numeric && v !== "" && v != null && Number.isFinite(Number(v))) ws[addr] = { t: "n", v: Number(v) };
      else ws[addr] = { t: "s", v: v == null ? "" : String(v), z: "@", s: { numFmt: "@" } };
    });
  }
  ws["!ref"] = XLSXStyle.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(nRows, 1), c: heads.length - 1 } });
  ws["!cols"] = heads.map((h, c) => ({ wch: Math.max(12, String(fields[c]?.label ?? h).length + 4, c >= fields.length ? 28 : 0) }));
  ws["!freeze"] = { r: 1, c: 0 };
  return ws;
}

function dropdowns(kind, rows) {
  return KINDS[kind].fields.map((f, c) => {
    const list = CHOICES[f.choices ?? f.key];
    return (f.type === "choice" || f.choices) && list ? { ref: `${col(c)}2:${col(c)}${rows + 1}`, values: list } : null;
  }).filter(Boolean);
}

function withInstructions(wb, kind, extraNote) {
  const spec = KINDS[kind];
  const rows = [["Column", "Required", "What to enter"],
    ...spec.fields.map((f) => [f.label, f.req ? "yes" : "", f.desc ?? (CHOICES[f.choices ?? f.key] ? `One of: ${CHOICES[f.choices ?? f.key].join(", ")}` : "")]),
    [""], ["How this file is uploaded"],
    ...spec.notes.map((n, i) => [`${i + 1}. ${n}`]),
    ...(extraNote ? [[`${spec.notes.length + 1}. ${extraNote}`]] : [])];
  const ws = XLSXStyle.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 26 }, { wch: 10 }, { wch: 110 }];
  ["A1", "B1", "C1"].forEach((a) => { ws[a].s = HEAD.export.order; });
  XLSXStyle.utils.book_append_sheet(wb, ws, "instructions");
}

export function downloadTemplate(kind) {
  const spec = KINDS[kind];
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, buildSheet(kind, [], { template: true }), kind);
  withInstructions(wb, kind, kind === "orders"
    ? "Columns marked * are required. Yellow = the PI's columns (same on every row of a PI), light yellow = the product's columns."
    : "Columns marked * are required. Blue = the shipment's columns (same on every row of a shipment), light yellow = the product's columns.");
  const bytes = XLSXStyle.write(wb, { type: "array", bookType: "xlsx" });
  download(addListValidations(new Uint8Array(bytes), dropdowns(kind, TEMPLATE_ROWS)), spec.templateFile, XLSX_TYPE);
}

export const exportValues = (kind, r) => [...KINDS[kind].fields.map((f) => cellValue(f, r[f.key])), ...EXPORT_EXTRA.map((k) => r[k] ?? "")];

export function exportWorkbook(kind, rows) {
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, buildSheet(kind, rows.map((r) => exportValues(kind, r)), { extra: true }), kind);
  withInstructions(wb, kind, "Keep the grey row_id and last_updated_at columns when you upload this file back. Rows changed in the dashboard after this export are flagged before saving.");
  const bytes = XLSXStyle.write(wb, { type: "array", bookType: "xlsx" });
  return addListValidations(new Uint8Array(bytes), dropdowns(kind, Math.max(rows.length, 1)));
}

export function exportRows(kind, rows, format) {
  const spec = KINDS[kind];
  const name = `${spec.exportPrefix}_${today()}`;
  if (format === "csv") return downloadCsv([...spec.fields.map((f) => f.label), ...EXPORT_EXTRA], rows.map((r) => exportValues(kind, r)), `${name}.csv`);
  download(exportWorkbook(kind, rows), `${name}.xlsx`, XLSX_TYPE);
}

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadCsv(heads, body, fileName) {
  const text = [heads, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n");
  download(new TextEncoder().encode("﻿" + text), fileName, "text/csv;charset=utf-8");
}

// The uploaded rows that have errors, with the row number and reasons, to fix and upload again.
// parsed: rows from parse.js; problems: Map line → { errors, warnings }.
export function downloadErrorFile(kind, parsed, problems, fileName) {
  const spec = KINDS[kind];
  const fields = spec.fields;
  const heads = ["Row", "Errors", "Warnings", ...fields.map((f) => f.label)];
  const body = parsed.rows.filter((p) => problems.get(p.line)?.errors?.length).map((p) => {
    const pr = problems.get(p.line);
    return [p.line, pr.errors.join("; "), (pr.warnings || []).join("; "), ...fields.map((f) => p.cells[f.key]?.s ?? p.cells[f.key]?.v ?? "")];
  });
  const ws = XLSXStyle.utils.aoa_to_sheet([heads, ...body]);
  heads.forEach((_, c) => { ws[XLSXStyle.utils.encode_cell({ r: 0, c })].s = c < 3 ? HEAD.error : HEAD.export.order; });
  ws["!cols"] = heads.map((h, c) => ({ wch: c === 1 ? 60 : c === 2 ? 40 : Math.max(12, String(h).length + 4) }));
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, "errors");
  const base = String(fileName || spec.exportPrefix).replace(/\.(xlsx|xls|csv)$/i, "");
  XLSXStyle.writeFile(wb, `${base}_errors.xlsx`);
}

// A read-only table (Tracker, Incoming Stock, Supplier Follow-up, report lists) as .csv or .xlsx.
// columns: [{ label, key?, value?(row) }]
export function exportTable(columns, rows, baseName, format, sheet = "data") {
  const heads = columns.map((c) => c.label);
  const body = rows.map((r) => columns.map((c) => (c.value ? c.value(r) : r[c.key]) ?? ""));
  const name = `${baseName}_${today()}`;
  if (format === "csv") return downloadCsv(heads, body, `${name}.csv`);
  const ws = XLSXStyle.utils.aoa_to_sheet([heads, ...body]);
  heads.forEach((_, c) => { ws[XLSXStyle.utils.encode_cell({ r: 0, c })].s = HEAD.export.order; });
  ws["!cols"] = columns.map((c) => ({ wch: Math.max(11, c.label.length + 3) }));
  ws["!freeze"] = { r: 1, c: 0 };
  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, sheet);
  XLSXStyle.writeFile(wb, `${name}.xlsx`);
}
