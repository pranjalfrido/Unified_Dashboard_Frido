// Reading uploads, the export → edit → upload round trip (through the real save function), Bulk
// Search parsing, and the tracker's filters, alerts and totals.
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { readWorkbook, rowsFromAoa, normDate } from "../parse.js";
import { exportWorkbook } from "../files.js";
import { parseOrderList } from "../schema.js";
import { filterRows, alertCounts, totals } from "../tracker.js";
import { freshDb, call, USERS } from "./pgHarness.js";

const csv = (text) => new TextEncoder().encode(text);
const xlsxOf = (aoa, textCols = []) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Text cells as a person would type them into a text-formatted column.
  for (const [r, c] of textCols) ws[XLSX.utils.encode_cell({ r, c })] = { t: "s", v: String(aoa[r][c]) };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "orders");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
};

describe("reading an upload", () => {
  it("dates: Excel dates, DD-MM-YYYY, YYYY-MM-DD; anything else is passed on as typed", () => {
    expect(normDate(46328)).toBe("2026-11-02");
    expect(normDate("02-11-2026")).toBe("2026-11-02");
    expect(normDate("2/11/2026")).toBe("2026-11-02");
    expect(normDate("2026-11-2")).toBe("2026-11-02");
    expect(normDate("next week")).toBe("next week");
    expect(normDate("")).toBe("");
  });

  it("CSV keeps leading zeros and finds the header below a title row", () => {
    const out = readWorkbook("sheet", csv("Import orders Nov\nOrder Number *,Order Date,Company Name,PO Number,SKU,Order Qty,UOM,Rate ($)\n0012,02-11-2026,Ningbo,0045,FR-3DEM-B1,\"1,500\",Piece,2.40\n,,,,,,,\n"), "orders.csv");
    expect(out.headerLine).toBe(2);
    expect(out.rows).toEqual([{ line: 3, order_number: "0012", order_date: "2026-11-02", company_name: "Ningbo", po_number: "0045", sku: "FR-3DEM-B1", order_qty: "1500", uom: "Piece", rate_usd: "2.40" }]);
  });

  it("xlsx: text cells keep leading zeros, numbers stay numbers, Excel dates become ISO", () => {
    const aoa = [["Order Number", "Order Date", "Company Name", "PO Number", "SKU", "Order Qty", "UOM", "Rate ($)"],
      ["0012", 46328, "Ningbo", "0045", "FR-3DEM-B1", 500, "Piece", 2.4]];
    const out = readWorkbook("sheet", xlsxOf(aoa, [[1, 0], [1, 3]]), "orders.xlsx");
    expect(out.rows[0]).toEqual({ line: 2, order_number: "0012", order_date: "2026-11-02", company_name: "Ningbo", po_number: "0045", sku: "FR-3DEM-B1", order_qty: "500", uom: "Piece", rate_usd: "2.4" });
  });

  it("reports the missing key columns when no header row is found", () => {
    expect(rowsFromAoa("sheet", [["Order No", "Item", "Qty"]]).missing).toEqual(["Order Number", "SKU"]);
  });

  it("shipment columns on the same row; blank shipment columns are left out", () => {
    const out = readWorkbook("sheet", csv("Order Number,Order Date,Company Name,SKU,Order Qty,UOM,Rate ($),Shipment Id,Batch,Dispatched Qty,Mode,Est. Arrival Date\nIMP-1,02-11-2026,Ningbo,FR-3DEM-B1,500,Piece,2.4,MSKU1,,200,Sea,05/01/2027\nIMP-1,02-11-2026,Ningbo,FR-3DEM-G1,300,Piece,2.4,,,,,\n"), "s.csv");
    expect(out.rows.map((r) => [r.sku, r.shipment_id, r.dispatched_qty, r.est_arrival_date])).toEqual([["FR-3DEM-B1", "MSKU1", "200", "2027-01-05"], ["FR-3DEM-G1", undefined, undefined, undefined]]);
  });
});

describe("export → edit → upload back", () => {
  it("only the edited row changes; ids and leading zeros survive the file", async () => {
    const db = await freshDb();
    const U = USERS.importer;
    const base = { order_number: "0012", order_date: "2026-11-02", company_name: "Ningbo", sku: "FR-3DEM-B1", order_qty: "500", uom: "Piece", rate_usd: "2.4" };
    await call.save(db, U, [
      { ...base, line: 2, po_number: "0045", shipment_id: "0099", dispatched_qty: "200", mode: "Sea" },
      { ...base, line: 3, po_number: "0045", shipment_id: "0100", dispatched_qty: "100", mode: "Air" },
      { ...base, line: 4, sku: "FR-3DEM-G1", order_qty: "300" },
    ]);
    const { rows } = await call.search(db, U, { orderNumbers: ["0012"] });
    expect(rows).toHaveLength(3);
    const bytes = exportWorkbook("sheet", rows);
    // Edit one cell in the exported workbook, as a user would in Excel.
    const wb = XLSX.read(bytes, { type: "array" });
    const ws = wb.Sheets.sheet;
    const qtyCol = XLSX.utils.sheet_to_json(ws, { header: 1 })[0].indexOf("Order Qty");
    const g1Row = rows.findIndex((r) => r.sku === "FR-3DEM-G1") + 1;
    ws[XLSX.utils.encode_cell({ r: g1Row, c: qtyCol })] = { t: "n", v: 320 };
    const edited = XLSX.write(wb, { type: "array", bookType: "xlsx" });

    const parsed = readWorkbook("sheet", edited, "export.xlsx");
    expect(parsed.rows.map((r) => [r.order_number, r.po_number ?? "", r.shipment_id ?? "", r.order_row_id, r.shipment_row_id])).toEqual(
      rows.map((r) => ["0012", r.po_number ?? "", r.shipment_id ?? "", r.order_row_id, r.shipment_row_id ?? undefined]));
    const res = await call.save(db, U, parsed.rows, { fileName: "export.xlsx" });
    expect(res.summary).toMatchObject({ updated: 1, unchanged: 2, added: 0, errors: 0, stale: 0 });
    expect(res.rows.find((r) => r.action === "update").changes).toEqual([{ field: "Order Qty", old: "300", new: "320" }]);
  });
});

describe("bulk search list", () => {
  it("splits on new lines, commas and tabs; trims; drops repeats ignoring case", () => {
    expect(parseOrderList(" IMP-1\nimp-1,IMP-2\t IMP-3 \r\n\n,0012")).toEqual(["IMP-1", "IMP-2", "IMP-3", "0012"]);
  });
});

describe("tracker helpers", () => {
  const rows = [
    { kind: "shipment", line_id: "a", order_number: "IMP-1", company_name: "Ningbo", sku: "X", order_qty: 500, order_value: 1200, qty: 200, status: "In Transit", mode: "Sea", est_arrival_date: "2026-12-20", order_date: "2026-11-02" },
    { kind: "shipment", line_id: "a", order_number: "IMP-1", company_name: "Ningbo", sku: "X", order_qty: 500, order_value: 1200, qty: 250, status: "BOE Filed", mode: "Air", boe_date: "2026-12-10", boe_no: "B1", order_date: "2026-11-02" },
    { kind: "pending", line_id: "a", order_number: "IMP-1", company_name: "Ningbo", sku: "X", order_qty: 500, order_value: 1200, qty: 50, status: "Pending Dispatch", order_date: "2026-11-02" },
    { kind: "pending", line_id: "b", order_number: "IMP-2", company_name: "Shenzhen", sku: "Y", order_qty: 1000, order_value: 1100, qty: 1000, status: "Pending Dispatch", order_date: "2026-12-12" },
  ];
  it("totals count each order line once", () => {
    expect(totals(rows)).toEqual({ rows: 4, lines: 2, orderQty: 1500, orderValue: 2300, qty: 1500 });
    expect(totals(filterRows(rows, { order: "imp-1" }))).toMatchObject({ lines: 1, orderQty: 500, qty: 500 });
  });
  it("alerts and filters", () => {
    expect(alertCounts(rows, "2026-12-30")).toEqual({ arrival_no_boe: 1, boe_not_inwarded: 1 });
    expect(filterRows(rows, { alert: "boe_not_inwarded" }, "2026-12-30").map((r) => r.qty)).toEqual([250]);
    expect(filterRows(rows, { supplier: "Shenzhen" }).length).toBe(1);
    expect(filterRows(rows, { status: "In Transit", mode: "Sea" }).length).toBe(1);
    expect(filterRows(rows, { dateField: "order_date", from: "2026-12-01", to: "2026-12-31" }).map((r) => r.order_number)).toEqual(["IMP-2"]);
  });
});
