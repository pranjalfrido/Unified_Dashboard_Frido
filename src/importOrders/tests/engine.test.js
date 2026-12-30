// Import Orders save / search / tracker functions, on PGlite with the real migration files.
// The page works on one sheet: one row per shipment, order columns on every row. The first six
// tests are the acceptance tests from the brief.
import { describe, it, expect, beforeEach } from "vitest";
import { freshDb, call, as, fails, USERS } from "./pgHarness.js";

const U = USERS.importer;
const row = (o) => ({
  order_number: "IMP-001", order_date: "2026-11-02", company_name: "Ningbo Comfort Co", po_number: "0045", pi_number: "PI-77",
  sku: "FR-3DEM-B1", order_qty: "500", uom: "Piece", rate_usd: "2.4", inco_term: "FOB",
  batch: "", shipment_id: "", dispatched_qty: "", mode: "", est_departure_date: "", est_arrival_date: "", boe_no: "", boe_date: "", inward_date: "", ...o,
});
const shipped = (o) => row({ shipment_id: "SH-1", dispatched_qty: "200", mode: "Sea", est_departure_date: "2026-12-10", est_arrival_date: "2027-01-05", ...o });
const FILE = [
  row({ line: 2 }),
  row({ line: 3, sku: "FR-3DEM-G1", order_qty: "300" }),
  row({ line: 4, order_number: "IMP-002", company_name: "Shenzhen Rest Ltd", sku: "FR-TNP-CB1", order_qty: "1000", rate_usd: "1.1" }),
];
const count = async (db, t) => Number((await db.query(`SELECT count(*) n FROM public.${t}`)).rows[0].n);
const history = async (db) => (await db.query("SELECT * FROM public.import_orders_history ORDER BY id")).rows;
// A grid save sends only the changed cells plus the row's ids.
const gridEdit = (r, changes, line = 1) => ({ line, order_row_id: r.order_row_id, order_updated_at: r.order_updated_at,
  shipment_row_id: r.shipment_row_id, shipment_updated_at: r.shipment_updated_at, ...changes });

let db;
beforeEach(async () => { db = await freshDb(); });

describe("acceptance tests", () => {
  it("1. upload new orders, then the same file again: no duplicates, no changes", async () => {
    const a = await call.save(db, U, FILE, { fileName: "orders.xlsx" });
    expect(a).toMatchObject({ ok: true, saved: true, summary: { added: 3, updated: 0, unchanged: 0, errors: 0 } });
    const b = await call.save(db, U, FILE, { fileName: "orders.xlsx" });
    expect(b).toMatchObject({ ok: true, saved: false, summary: { added: 0, updated: 0, unchanged: 3, errors: 0 } });
    expect(await count(db, "import_order_lines")).toBe(3);
    expect((await history(db)).length).toBe(3); // the three inserts only
  });

  it("2. change one quantity and re-upload: one row updated, old value in history", async () => {
    await call.save(db, U, FILE, { fileName: "orders.xlsx" });
    const edited = FILE.map((r) => (r.line === 3 ? { ...r, order_qty: "350" } : r));
    const res = await call.save(db, U, edited, { fileName: "orders_v2.xlsx" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2 });
    expect(res.rows.find((r) => r.line === 3).changes).toEqual([{ field: "Order Qty", old: "300", new: "350" }]);
    const h = (await history(db)).at(-1);
    expect(h).toMatchObject({ table_name: "import_order_lines", source: "upload", file_name: "orders_v2.xlsx", changed_by: U });
    expect(Number(h.old_data.order_qty)).toBe(300);
    expect(Number(h.new_data.order_qty)).toBe(350);
  });

  it("3. edit in the grid and save: the row is updated", async () => {
    await call.save(db, U, [...FILE.slice(0, 2), shipped({ line: 4, order_number: "IMP-002", company_name: "Shenzhen Rest Ltd", sku: "FR-TNP-CB1", order_qty: "1000", rate_usd: "1.1" })]);
    const r = (await call.search(db, U, { query: "IMP-002" })).rows[0];
    const res = await call.save(db, U, [gridEdit(r, { inco_term: "CIF", boe_no: "7712093", boe_date: "2026-12-20" })], { source: "grid" });
    expect(res.summary).toMatchObject({ updated: 1, added: 0 });
    expect(res.rows[0].changes).toEqual([
      { field: "Inco Term", old: "FOB", new: "CIF" }, { field: "BOE No", old: null, new: "7712093" }, { field: "BOE Date", old: null, new: "2026-12-20" }]);
    const l = (await db.query("SELECT inco_term, updated_by FROM public.import_order_lines WHERE id = $1", [r.order_row_id])).rows[0];
    expect(l).toEqual({ inco_term: "CIF", updated_by: U });
    const s = (await db.query("SELECT boe_no, boe_date::text d FROM public.import_shipments WHERE id = $1", [r.shipment_row_id])).rows[0];
    expect(s).toEqual({ boe_no: "7712093", d: "2026-12-20" });
    expect((await history(db)).slice(-2).map((h) => [h.table_name, h.source, h.file_name])).toEqual([
      ["import_order_lines", "grid", null], ["import_shipments", "grid", null]]);
  });

  it("4. bulk search, export, edit, re-upload: only the edited rows change", async () => {
    await call.save(db, U, FILE);
    const found = await call.search(db, U, { orderNumbers: [" imp-001 ", "IMP-001", "IMP-002", "NOPE-9"] });
    expect(found.rows).toHaveLength(3);
    expect(found.not_found).toEqual(["NOPE-9"]);
    // The exported file: sheet columns + the row ids and timestamps, edited in one cell.
    const exported = found.rows.map((r, i) => ({ ...r, line: i + 2 }));
    exported[2].rate_usd = "1.15";
    const res = await call.save(db, U, exported, { fileName: "export_edited.xlsx" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2, stale: 0 });
    expect(res.rows[2].changes).toEqual([{ field: "Rate ($)", old: "1.1", new: "1.15" }]);
  });

  it("5. one order line shipped in two parts: two sheet rows, one order line, totals stay correct", async () => {
    const res = await call.save(db, U, [
      shipped({ line: 2 }),
      shipped({ line: 3, shipment_id: "SH-2", dispatched_qty: "250", mode: "Air", est_departure_date: "2026-12-01", est_arrival_date: "2026-12-04" }),
      ...FILE.slice(1).map((r, i) => ({ ...r, line: i + 4 })),
    ]);
    expect(res).toMatchObject({ saved: true, summary: { added: 4, errors: 0, warnings: 0 } });
    expect(await count(db, "import_order_lines")).toBe(3);
    expect(await count(db, "import_shipments")).toBe(2);
    const t = await call.tracker(db, U, "2026-12-30");
    const line = t.rows.filter((r) => r.order_number === "IMP-001" && r.sku === "FR-3DEM-B1");
    expect(line.map((r) => [r.kind, r.qty, r.status])).toEqual([
      ["shipment", 200, "In Transit"], ["shipment", 250, "In Transit"], ["pending", 50, "Pending Dispatch"],
    ]);
    // Totals from distinct order lines: 500 + 300 + 1000 units, not 500 counted three times.
    const lines = new Map(t.rows.map((r) => [r.line_id, r]));
    expect([...lines.values()].reduce((s, r) => s + Number(r.order_qty), 0)).toBe(1800);
    expect([...lines.values()].reduce((s, r) => s + Number(r.order_value), 0)).toBeCloseTo(500 * 2.4 + 300 * 2.4 + 1000 * 1.1);
    // The sheet shows the two shipments of the line on two rows, with the line's dispatched total.
    const sheet = (await call.search(db, U, { orderNumbers: ["IMP-001"] })).rows.filter((r) => r.sku === "FR-3DEM-B1");
    expect(sheet.map((r) => [r.shipment_id, r.dispatched_qty, r.line_dispatched, r.pending_qty])).toEqual([["SH-1", 200, 450, 50], ["SH-2", 250, 450, 50]]);
  });

  it("6. a file with one bad row saves nothing", async () => {
    const bad = [...FILE, shipped({ line: 5, order_number: "IMP-003", sku: "FR-NOT-REAL" })];
    const res = await call.save(db, U, bad);
    expect(res).toMatchObject({ ok: false, saved: false, summary: { added: 3, errors: 1 } });
    expect(res.rows.find((r) => r.line === 5).errors).toEqual(["SKU: unknown SKU FR-NOT-REAL (not in the SKU master)"]);
    expect(await count(db, "import_order_lines")).toBe(0);
    expect(await count(db, "import_shipments")).toBe(0);
    expect(await count(db, "import_orders_history")).toBe(0);
  });
});

describe("save rules", () => {
  it("a blank upload cell keeps the saved value; a blank grid cell clears it", async () => {
    await call.save(db, U, FILE);
    const up = await call.save(db, U, [{ line: 2, order_number: "IMP-001", sku: "FR-3DEM-B1", po_number: "", order_qty: "" }]);
    expect(up.summary).toMatchObject({ unchanged: 1 });
    const r = (await call.search(db, U, { query: "IMP-001" })).rows.find((x) => x.sku === "FR-3DEM-B1");
    expect(r.po_number).toBe("0045"); // leading zero kept
    const grid = await call.save(db, U, [gridEdit(r, { po_number: null })], { source: "grid" });
    expect(grid.rows[0].changes).toEqual([{ field: "PO Number", old: "0045", new: null }]);
    const cleared = await call.save(db, U, [gridEdit(r, { order_qty: null })], { source: "grid" });
    expect(cleared.rows[0].errors).toEqual(["Order Qty is required"]);
  });

  it("rows missing from an upload are never deleted", async () => {
    await call.save(db, U, FILE);
    await call.save(db, U, [FILE[0]]);
    expect(await count(db, "import_order_lines")).toBe(3);
  });

  it("a later shipment for a saved line: a new row with the order columns adds only the shipment", async () => {
    await call.save(db, U, [shipped({ line: 2 })]);
    const res = await call.save(db, U, [shipped({ line: 2, shipment_id: "SH-2", dispatched_qty: "300" })]);
    expect(res.summary).toMatchObject({ added: 1, updated: 0, errors: 0 });
    expect(res.rows[0].changes).toEqual([]);
    expect(await count(db, "import_order_lines")).toBe(1);
    expect(await count(db, "import_shipments")).toBe(2);
  });

  it("rows of one order line must agree on the order columns (a blank upload cell is fine)", async () => {
    const res = await call.save(db, U, [
      shipped({ line: 2 }), shipped({ line: 3, shipment_id: "SH-2", rate_usd: "2.5" }), shipped({ line: 4, shipment_id: "SH-3", rate_usd: "", order_qty: "" }),
    ], { dryRun: true });
    const msg = "Rows 2, 3, 4 are the same order line but give different Rate ($): 2.4, 2.5";
    expect(res.rows.map((r) => r.errors)).toEqual([[msg], [msg], [msg]]);
    const ok = await call.save(db, U, [shipped({ line: 2 }), shipped({ line: 3, shipment_id: "SH-2", rate_usd: "2.40", order_qty: "" })], { dryRun: true });
    expect(ok.summary).toMatchObject({ added: 2, errors: 0 });
  });

  it("row ids let a file correct an order number; shipments follow and history records both", async () => {
    await call.save(db, U, [shipped({ line: 2 }), ...FILE.slice(1)]);
    const r = (await call.search(db, U, { orderNumbers: ["IMP-001"] })).rows.find((x) => x.sku === "FR-3DEM-B1");
    const res = await call.save(db, U, [{ ...r, line: 2, order_number: "IMP-001-R" }]);
    expect(res.summary).toMatchObject({ updated: 1, added: 0, errors: 0 });
    expect(res.rows[0].changes).toEqual([{ field: "Order Number", old: "IMP-001", new: "IMP-001-R" }]);
    expect((await db.query("SELECT order_number FROM public.import_shipments")).rows).toEqual([{ order_number: "IMP-001-R" }]);
    const h = await history(db);
    expect(h.filter((x) => x.table_name === "import_shipments").map((x) => x.new_data.order_number)).toEqual(["IMP-001", "IMP-001-R"]);
  });

  it("a copied export row keeping its shipment_row_id is an error, not a silent overwrite", async () => {
    await call.save(db, U, [shipped({ line: 2 })]);
    const r = (await call.search(db, U, {})).rows[0];
    const res = await call.save(db, U, [{ ...r, line: 2 }, { ...r, line: 3, shipment_id: "SH-9" }], { dryRun: true });
    expect(res.rows[1].errors).toContain("Rows 2, 3 have the same shipment_row_id — a copied row for a new shipment needs that id cleared");
  });

  it("a row changed in the dashboard after the export needs confirmation", async () => {
    await call.save(db, U, FILE);
    const exported = (await call.search(db, U, { orderNumbers: ["IMP-002"] })).rows[0];
    await new Promise((r) => setTimeout(r, 5));
    await call.save(db, U, [gridEdit(exported, { pi_number: "PI-NEW" })], { source: "grid" });
    const file = [{ ...exported, line: 2, order_qty: "1200" }];
    const res = await call.save(db, U, file);
    expect(res).toMatchObject({ ok: false, saved: false, needs_confirm: true, summary: { stale: 1, errors: 0 } });
    expect(res.rows[0].stale).toBe(true);
    expect(Number((await db.query("SELECT order_qty FROM public.import_order_lines WHERE order_number = 'IMP-002'")).rows[0].order_qty)).toBe(1000);
    const ok = await call.save(db, U, file, { confirmStale: true });
    expect(ok).toMatchObject({ ok: true, saved: true, summary: { updated: 1 } });
  });

  it("dry run returns the preview and writes nothing, shipments of new lines included", async () => {
    const res = await call.save(db, U, [shipped({ line: 2 }), shipped({ line: 3, shipment_id: "SH-2" }), ...FILE.slice(1)], { dryRun: true });
    expect(res).toMatchObject({ ok: true, saved: false, summary: { added: 4, errors: 0 } });
    expect(await count(db, "import_order_lines")).toBe(0);
    expect(await count(db, "import_shipments")).toBe(0);
    expect(await count(db, "import_orders_history")).toBe(0);
  });
});

describe("validation", () => {
  it("new lines need the required columns; values are checked", async () => {
    const res = await call.save(db, U, [
      { line: 2, order_number: "X-1", sku: "FR-3DEM-B1" },
      row({ line: 3, order_number: "X-2", order_date: "31-02-2026", order_qty: "0", rate_usd: "-1", uom: "Box", shipment_id: "S", dispatched_qty: "abc", mode: "Ship" }),
    ], { dryRun: true });
    expect(res.rows[0].errors).toEqual(["Order Date is required", "Company Name is required", "Order Qty is required", "UOM is required", "Rate ($) is required"]);
    expect(res.rows[1].errors).toEqual([
      "Order Date: not a valid date (31-02-2026)", "Order Qty: must be above zero (0)", "UOM: \"Box\" is not one of Piece, Pair, Nos, Pack, Kg",
      "Rate ($): cannot be negative (-1)", "Dispatched Qty: must be a number (abc)", "Mode: \"Ship\" is not one of Sea, Air, Road, Courier",
    ]);
  });

  it("case is fixed for SKU and drop-downs", async () => {
    await call.save(db, U, [shipped({ line: 2, sku: "fr-3dem-b1", inco_term: "fob", uom: "piece", mode: "air" })]);
    const r = (await call.search(db, U, {})).rows[0];
    expect(r).toMatchObject({ sku: "FR-3DEM-B1", inco_term: "FOB", uom: "Piece", mode: "Air" });
  });

  it("the same shipment twice, and one order with two suppliers, are errors", async () => {
    const res = await call.save(db, U, [shipped({ line: 2 }), shipped({ line: 3 }), row({ line: 4, sku: "FR-3DEM-G1", company_name: "Other Supplier" })], { dryRun: true });
    expect(res.rows[0].errors).toContain("The same Order Number + SKU + Batch + Shipment Id is in rows 2, 3");
    expect(res.rows[2].errors).toEqual(["Order IMP-001 would have more than one supplier: Ningbo Comfort Co, Other Supplier"]);
    await call.save(db, U, FILE);
    const res2 = await call.save(db, U, [row({ line: 2, sku: "FR-ULWC-PL-WG1", company_name: "Someone Else" })], { dryRun: true });
    expect(res2.rows[0].errors).toEqual(["Order IMP-001 would have more than one supplier: Ningbo Comfort Co, Someone Else"]);
  });

  it("shipment columns: shipment id and qty needed together; warnings; no knock-on error from a bad order part", async () => {
    await call.save(db, U, FILE);
    const res = await call.save(db, U, [
      row({ line: 2, dispatched_qty: "100" }),
      row({ line: 3, sku: "FR-3DEM-G1", shipment_id: "SH-1" }),
      shipped({ line: 4, shipment_id: "SH-9", dispatched_qty: "600", est_departure_date: "2027-01-10", est_arrival_date: "2027-01-02", inward_date: "2027-01-20" }),
      shipped({ line: 5, order_number: "NEW-1", sku: "FR-TNP-CB1", company_name: "" , order_date: "" }),
    ], { dryRun: true });
    expect(res.rows[0].errors).toEqual(["Shipment Id is required when shipment details are filled in"]);
    expect(res.rows[1].errors).toEqual(["Dispatched Qty is required"]);
    expect(res.rows[2].errors).toEqual([]);
    expect(res.rows[2].warnings).toEqual([
      "Arrival 2027-01-02 is before departure 2027-01-10", "Inward date is set but there is no BOE No", "Total dispatched 600 is above the order qty 500",
    ]);
    expect(res.rows[3].errors).toEqual(["Order Date is required", "Company Name is required"]);
  });
});

describe("tracker", () => {
  it("statuses, first match wins", async () => {
    await call.save(db, U, [
      shipped({ line: 2, shipment_id: "A", dispatched_qty: "100", inward_date: "2026-12-20", boe_date: "2026-12-15", boe_no: "B1" }),
      shipped({ line: 3, shipment_id: "B", dispatched_qty: "100", boe_date: "2026-12-15", boe_no: "B2" }),
      shipped({ line: 4, shipment_id: "C", dispatched_qty: "100", est_departure_date: "2027-01-15", est_arrival_date: "2027-02-01" }),
      shipped({ line: 5, shipment_id: "D", dispatched_qty: "100" }),
      ...FILE.slice(1),
    ]);
    const t = await call.tracker(db, U, "2026-12-30");
    const st = Object.fromEntries(t.rows.filter((r) => r.kind === "shipment").map((r) => [r.shipment_id, r.status]));
    expect(st).toEqual({ A: "Inwarded", B: "BOE Filed", C: "Dispatch Planned", D: "In Transit" });
    const pending = t.rows.filter((r) => r.kind === "pending").map((r) => [r.order_number, r.sku, r.qty, r.status]);
    // Same order date, so by order number. IMP-001 B1: 500 - 400 = 100.
    expect(pending).toEqual([["IMP-001", "FR-3DEM-B1", 100, "Pending Dispatch"], ["IMP-001", "FR-3DEM-G1", 300, "Pending Dispatch"], ["IMP-002", "FR-TNP-CB1", 1000, "Pending Dispatch"]]);
  });
});

describe("access", () => {
  it("only Import Orders users can call the functions; nobody writes the tables directly", async () => {
    expect(await fails(call.save(db, USERS.outsider, FILE))).toMatch(/do not have access/);
    expect(await fails(call.search(db, USERS.outsider))).toMatch(/do not have access/);
    expect((await call.save(db, USERS.docs, FILE, { dryRun: true })).ok).toBe(true);
    expect((await call.save(db, USERS.admin, FILE, { dryRun: true })).ok).toBe(true);
    await call.save(db, U, FILE);
    expect(await fails(as(db, U, () => db.query("UPDATE public.import_order_lines SET order_qty = 1")))).toMatch(/permission denied/);
    expect(await fails(as(db, U, () => db.query("INSERT INTO public.import_orders_history (table_name, row_id, new_data, source) VALUES ('import_shipments', gen_random_uuid(), '{}', 'grid')")))).toMatch(/permission denied/);
    // The per-table save is internal: only the sheet save (which keeps both tables in step) is callable.
    expect(await fails(as(db, U, () => db.query("SELECT public.import_orders_save_part('orders', '[]'::jsonb)")))).toMatch(/permission denied/);
    // Read access follows the same rule.
    expect((await as(db, USERS.outsider, () => db.query("SELECT * FROM public.import_order_lines"))).rows).toHaveLength(0);
    expect((await as(db, U, () => db.query("SELECT * FROM public.import_order_lines"))).rows).toHaveLength(3);
    // Even the table owner cannot write without going through the save function (no history otherwise).
    expect(await fails(db.query("UPDATE public.import_order_lines SET order_qty = 1"))).toMatch(/only through the save functions/);
  });
});
