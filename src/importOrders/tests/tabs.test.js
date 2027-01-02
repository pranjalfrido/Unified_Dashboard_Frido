// The new templates (one tab per PI / shipment) are read into the same rows as a one-table file.
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { readSheet, parseAoa } from "../parse.js";
import { cleanFile } from "../clean.js";
import { detectKind } from "../schema.js";
import { TEMPLATE_TABS } from "../files.js";

// A workbook like the template, filled in: details (label | value), a blank row, the product table.
function book(kind, tabs) {
  const t = TEMPLATE_TABS[kind];
  const wb = XLSX.utils.book_new();
  for (const [name, details, products] of tabs) {
    const rows = t.details.map(([label, req]) => [req ? `${label} *` : label, details[label] ?? ""]);
    rows.push([], t.products.map(([label]) => label), ...products);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["How to fill this file"], ["1. PI Number: …"]]), "instructions");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}
const read = (kind, bytes) => {
  const s = readSheet(bytes, "f.xlsx");
  const k = detectKind(s.aoa).kind;
  return { s, k, parsed: parseAoa(k, s.aoa, s.shown) };
};

describe("one tab per PI / per shipment", () => {
  it("PI tabs: details copied onto each product; a PI's Ready by only fills products without one", () => {
    const bytes = book("orders", [
      ["PI 1", { "PI Number": "XH-1", Supplier: "Ningbo Comfort Co", "Order Date": "02-11-2026", "Ready by": "15-01-2027", "Payment Status": "ADVANCE PAYMENT DONE" },
        [["FR-3DEM-B1", "", 500, "NOS", 2.4, "", "", ""], ["NEW SKU", "Lumbar roll", 50, "", 3, "20-01-2027", "Important", "rush"]]],
      ["Second PI", { "PI Number": "XH-2", Supplier: "Shenzhen Rest Ltd" }, [["FR-TNP-CB1", "", 1000, "", 1.1]]],
    ]);
    const { s, k, parsed } = read("orders", bytes);
    expect([s.tabs, k]).toEqual([2, "orders"]);
    expect(parsed.legacy).toBe(false);
    expect(parsed.unknown).toEqual([]);
    const c = cleanFile("orders", parsed, {}, {});
    expect(c.rows.map((r) => [r.pi_number, r.supplier_name, r.sku ?? null, r.order_qty, r.est_readiness_date ?? null, r.payment_status ?? null])).toEqual([
      ["XH-1", "Ningbo Comfort Co", "FR-3DEM-B1", "500", "2027-01-15", "Advance Paid"],
      ["XH-1", "Ningbo Comfort Co", "NEW SKU", "50", "2027-01-20", "Advance Paid"],
      ["XH-2", "Shenzhen Rest Ltd", "FR-TNP-CB1", "1000", null, null],
    ]);
    expect(c.rows[1]).toMatchObject({ priority: "Important", remarks: "rush", order_date: "2026-11-02" });
    expect(s.lineLabels[c.rows[2].line - 1]).toBe("Second PI row 15");
  });

  it("shipment tabs: PI Number and Batch per product, supplier may be blank", () => {
    const bytes = book("shipments", [
      ["Shipment 1", { "Shipment Id": "FSH27001", Mode: "BY SEA", "Est. Departure Date": "10/01/2027", "BOE No": "4978701" },
        [["XH-1", "BATCH NO. 1", "FR-3DEM-B1", "", 200], ["XH-2", "1", "FR-TNP-CB1", "", 400], ["", "", "", "Spare roller", 4, "", "Ningbo Comfort Co"]]],
      ["Shipment 2", { "Shipment Id": "FSH27002" }, [["XH-1", "2", "FR-3DEM-B1", "", 300]]],
    ]);
    const { s, k, parsed } = read("shipments", bytes);
    expect([s.tabs, k]).toEqual([2, "shipments"]);
    expect(parsed.unknown).toEqual([]);
    const c = cleanFile("shipments", parsed, {}, {});
    expect(c.rows.map((r) => [r.shipment_id, r.link_pi_number ?? null, r.batch ?? null, r.sku ?? r.product_description, r.dispatched_qty, r.mode ?? null, r.boe_no ?? null, r.supplier_name ?? null])).toEqual([
      ["FSH27001", "XH-1", "1", "FR-3DEM-B1", "200", "Sea", "4978701", null],
      ["FSH27001", "XH-2", "1", "FR-TNP-CB1", "400", "Sea", "4978701", null],
      ["FSH27001", null, null, "Spare roller", "4", "Sea", "4978701", "Ningbo Comfort Co"],
      ["FSH27002", "XH-1", "2", "FR-3DEM-B1", "300", null, null, null],
    ]);
  });

  it("a one-table file is read as before", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["PI Number", "Company Name", "SKU", "Order Qty"], ["XH-1", "Ningbo", "FR-3DEM-B1", 5]]), "orders");
    const { s, parsed } = read("orders", new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })));
    expect(s.tabs).toBe(0);
    expect(parsed.rows).toHaveLength(1);
  });
});
