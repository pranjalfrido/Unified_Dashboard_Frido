// Import Orders save / search / tracker functions, on PGlite with the real migration files.
// The first six tests are the acceptance tests from the brief.
import { describe, it, expect, beforeEach } from "vitest";
import { freshDb, call, as, fails, USERS } from "./pgHarness.js";

const U = USERS.importer;
const order = (o) => ({
  order_number: "IMP-001", order_date: "2026-11-02", company_name: "Ningbo Comfort Co", po_number: "0045", pi_number: "PI-77",
  sku: "FR-3DEM-B1", order_qty: "500", uom: "Piece", rate_usd: "2.4", inco_term: "FOB", payment_status: "Advance Paid",
  advance_payment_date: "2026-11-05", balance_payment_date: "", readiness_lead_time_days: "30", est_readiness_date: "", ...o,
});
const ship = (s) => ({
  order_number: "IMP-001", sku: "FR-3DEM-B1", batch: "", shipment_id: "SH-1", dispatched_qty: "200", mode: "Sea",
  est_departure_date: "2026-12-10", est_arrival_date: "2027-01-05", boe_no: "", boe_date: "", inward_date: "", ...s,
});
const FILE = [
  order({ line: 2 }),
  order({ line: 3, sku: "FR-3DEM-G1", order_qty: "300" }),
  order({ line: 4, order_number: "IMP-002", company_name: "Shenzhen Rest Ltd", sku: "FR-TNP-CB1", order_qty: "1000", rate_usd: "1.1" }),
];
const count = async (db, t) => Number((await db.query(`SELECT count(*) n FROM public.${t}`)).rows[0].n);
const history = async (db) => (await db.query("SELECT * FROM public.import_orders_history ORDER BY id")).rows;

let db;
beforeEach(async () => { db = await freshDb(); });

describe("acceptance tests", () => {
  it("1. upload new orders, then the same file again: no duplicates, no changes", async () => {
    const a = await call.save(db, U, "orders", FILE, { fileName: "orders.xlsx" });
    expect(a).toMatchObject({ ok: true, saved: true, summary: { added: 3, updated: 0, unchanged: 0, errors: 0 } });
    const b = await call.save(db, U, "orders", FILE, { fileName: "orders.xlsx" });
    expect(b).toMatchObject({ ok: true, saved: false, summary: { added: 0, updated: 0, unchanged: 3, errors: 0 } });
    expect(await count(db, "import_order_lines")).toBe(3);
    expect((await history(db)).length).toBe(3); // the three inserts only
  });

  it("2. change one quantity and re-upload: one row updated, old value in history", async () => {
    await call.save(db, U, "orders", FILE, { fileName: "orders.xlsx" });
    const edited = FILE.map((r) => (r.line === 3 ? { ...r, order_qty: "350" } : r));
    const res = await call.save(db, U, "orders", edited, { fileName: "orders_v2.xlsx" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2 });
    expect(res.rows.find((r) => r.line === 3).changes).toEqual([{ field: "Order Qty", old: "300", new: "350" }]);
    const h = (await history(db)).at(-1);
    expect(h).toMatchObject({ table_name: "import_order_lines", source: "upload", file_name: "orders_v2.xlsx", changed_by: U });
    expect(Number(h.old_data.order_qty)).toBe(300);
    expect(Number(h.new_data.order_qty)).toBe(350);
  });

  it("3. edit in the grid and save: the row is updated", async () => {
    await call.save(db, U, "orders", FILE);
    const { rows } = await call.search(db, U, "orders", { query: "IMP-002" });
    const row = rows[0];
    const res = await call.save(db, U, "orders", [{ ...row, line: 1, payment_status: "Fully Paid", balance_payment_date: "2026-12-20" }], { source: "grid" });
    expect(res.summary).toMatchObject({ updated: 1, added: 0 });
    const saved = (await db.query("SELECT payment_status, balance_payment_date::text d, updated_by FROM public.import_order_lines WHERE id = $1", [row.row_id])).rows[0];
    expect(saved).toEqual({ payment_status: "Fully Paid", d: "2026-12-20", updated_by: U });
    expect((await history(db)).at(-1)).toMatchObject({ source: "grid", file_name: null });
  });

  it("4. bulk search, export, edit, re-upload: only the edited rows change", async () => {
    await call.save(db, U, "orders", FILE);
    const found = await call.search(db, U, "orders", { orderNumbers: [" imp-001 ", "IMP-001", "IMP-002", "NOPE-9"] });
    expect(found.rows).toHaveLength(3);
    expect(found.not_found).toEqual(["NOPE-9"]);
    // The exported file: template columns + row_id + last_updated_at, edited in one cell.
    const exported = found.rows.map((r, i) => ({ ...r, line: i + 2 }));
    exported[2].rate_usd = "1.15";
    const res = await call.save(db, U, "orders", exported, { fileName: "export_edited.xlsx" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2, stale: 0 });
    expect(res.rows[2].changes).toEqual([{ field: "Rate ($)", old: "1.1", new: "1.15" }]);
  });

  it("5. split one order line into two shipments: order totals stay correct", async () => {
    await call.save(db, U, "orders", FILE);
    const res = await call.save(db, U, "shipments", [
      ship({ line: 2 }),
      ship({ line: 3, shipment_id: "SH-2", dispatched_qty: "250", mode: "Air", est_departure_date: "2026-12-01", est_arrival_date: "2026-12-04" }),
    ]);
    expect(res.summary).toMatchObject({ added: 2, errors: 0, warnings: 0 });
    const t = await call.tracker(db, U, "2026-12-30");
    const line = t.rows.filter((r) => r.order_number === "IMP-001" && r.sku === "FR-3DEM-B1");
    expect(line.map((r) => [r.kind, r.qty, r.status])).toEqual([
      ["shipment", 200, "In Transit"], ["shipment", 250, "In Transit"], ["pending", 50, "Ready"],
    ]);
    // Totals from distinct order lines: 500 + 300 + 1000 units, not 500 counted three times.
    const lines = new Map(t.rows.map((r) => [r.line_id, r]));
    expect([...lines.values()].reduce((s, r) => s + Number(r.order_qty), 0)).toBe(1800);
    expect([...lines.values()].reduce((s, r) => s + Number(r.order_value), 0)).toBeCloseTo(500 * 2.4 + 300 * 2.4 + 1000 * 1.1);
  });

  it("6. a file with one bad row saves nothing", async () => {
    const bad = [...FILE, order({ line: 5, order_number: "IMP-003", sku: "FR-NOT-REAL" })];
    const res = await call.save(db, U, "orders", bad);
    expect(res).toMatchObject({ ok: false, saved: false, summary: { added: 3, errors: 1 } });
    expect(res.rows.find((r) => r.line === 5).errors).toEqual(["SKU: unknown SKU FR-NOT-REAL (not in the SKU master)"]);
    expect(await count(db, "import_order_lines")).toBe(0);
    expect(await count(db, "import_orders_history")).toBe(0);
  });
});

describe("save rules", () => {
  it("a blank upload cell keeps the saved value; a blank grid cell clears it", async () => {
    await call.save(db, U, "orders", FILE);
    const up = await call.save(db, U, "orders", [{ line: 2, order_number: "IMP-001", sku: "FR-3DEM-B1", po_number: "", order_qty: "" }]);
    expect(up.summary).toMatchObject({ unchanged: 1 });
    const { rows } = await call.search(db, U, "orders", { query: "IMP-001" });
    const row = rows.find((r) => r.sku === "FR-3DEM-B1");
    expect(row.po_number).toBe("0045"); // leading zero kept
    const grid = await call.save(db, U, "orders", [{ ...row, line: 1, po_number: null }], { source: "grid" });
    expect(grid.rows[0].changes).toEqual([{ field: "PO Number", old: "0045", new: null }]);
    const cleared = await call.save(db, U, "orders", [{ ...row, line: 1, order_qty: null }], { source: "grid" });
    expect(cleared.rows[0].errors).toEqual(["Order Qty is required"]);
  });

  it("rows missing from an upload are never deleted", async () => {
    await call.save(db, U, "orders", FILE);
    await call.save(db, U, "orders", [FILE[0]]);
    expect(await count(db, "import_order_lines")).toBe(3);
  });

  it("row_id lets a file correct an order number; shipments follow and history records both", async () => {
    await call.save(db, U, "orders", FILE);
    await call.save(db, U, "shipments", [ship({ line: 2 })]);
    const { rows } = await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] });
    const res = await call.save(db, U, "orders", [{ ...rows[0], line: 2, order_number: "IMP-002A" }]);
    expect(res.summary).toMatchObject({ updated: 1, added: 0 });
    const res2 = await call.save(db, U, "orders", [{ ...(await call.search(db, U, "orders", { orderNumbers: ["IMP-001"] })).rows[0], line: 2, order_number: "IMP-001-R" }]);
    expect(res2.summary.updated).toBe(1);
    const s = (await db.query("SELECT order_number FROM public.import_shipments")).rows;
    expect(s).toEqual([{ order_number: "IMP-001-R" }]);
    const h = await history(db);
    expect(h.filter((x) => x.table_name === "import_shipments").map((x) => x.new_data.order_number)).toEqual(["IMP-001", "IMP-001-R"]);
  });

  it("a row changed in the dashboard after the export needs confirmation", async () => {
    await call.save(db, U, "orders", FILE);
    const exported = (await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] })).rows[0];
    await new Promise((r) => setTimeout(r, 5));
    await call.save(db, U, "orders", [{ ...exported, line: 1, pi_number: "PI-NEW" }], { source: "grid" });
    const file = [{ ...exported, line: 2, order_qty: "1200" }];
    const res = await call.save(db, U, "orders", file);
    expect(res).toMatchObject({ ok: false, saved: false, needs_confirm: true, summary: { stale: 1, errors: 0 } });
    expect(res.rows[0].stale).toBe(true);
    const ok = await call.save(db, U, "orders", file, { confirmStale: true });
    expect(ok).toMatchObject({ ok: true, saved: true, summary: { updated: 1 } });
  });

  it("Est. Readiness Date: an unchanged calculated date is not stored as an override", async () => {
    await call.save(db, U, "orders", FILE);
    const row = (await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] })).rows[0];
    expect(row).toMatchObject({ est_readiness_date: "2026-12-02", est_readiness_overridden: false });
    // Re-upload the export with a longer lead time and the old calculated date still in the column.
    const res = await call.save(db, U, "orders", [{ ...row, line: 2, readiness_lead_time_days: "45" }]);
    expect(res.rows[0].changes).toEqual([{ field: "Readiness Lead Time (days)", old: "30", new: "45" }]);
    const after = (await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] })).rows[0];
    expect(after).toMatchObject({ est_readiness_date: "2026-12-17", est_readiness_overridden: false });
    // A different date is an override; clearing it in the grid goes back to calculated.
    await call.save(db, U, "orders", [{ ...after, line: 2, est_readiness_date: "2026-12-25" }]);
    const o = (await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] })).rows[0];
    expect(o).toMatchObject({ est_readiness_date: "2026-12-25", est_readiness_overridden: true });
    await call.save(db, U, "orders", [{ ...o, line: 1, est_readiness_date: null }], { source: "grid" });
    expect((await call.search(db, U, "orders", { orderNumbers: ["IMP-002"] })).rows[0]).toMatchObject({ est_readiness_date: "2026-12-17", est_readiness_overridden: false });
  });

  it("dry run returns the preview and writes nothing", async () => {
    const res = await call.save(db, U, "orders", FILE, { dryRun: true });
    expect(res).toMatchObject({ ok: true, saved: false, summary: { added: 3 } });
    expect(await count(db, "import_order_lines")).toBe(0);
  });
});

describe("validation", () => {
  it("new orders need the required columns; values are checked", async () => {
    const res = await call.save(db, U, "orders", [
      { line: 2, order_number: "X-1", sku: "FR-3DEM-B1" },
      order({ line: 3, order_number: "X-2", order_date: "31-02-2026", order_qty: "0", rate_usd: "-1", uom: "Box", inco_term: "fob", mode: "x" }),
    ], { dryRun: true });
    expect(res.rows[0].errors).toEqual(["Order Date is required", "Company Name is required", "Order Qty is required", "UOM is required", "Rate ($) is required"]);
    expect(res.rows[1].errors).toEqual([
      "Order Date: not a valid date (31-02-2026)", "Order Qty: must be above zero (0)", "UOM: \"Box\" is not one of Piece, Pair, Nos, Pack, Kg",
      "Rate ($): cannot be negative (-1)",
    ]);
  });

  it("case is fixed for SKU and drop-downs", async () => {
    await call.save(db, U, "orders", [order({ line: 2, sku: "fr-3dem-b1", inco_term: "fob", payment_status: "advance paid", uom: "piece" })]);
    const row = (await call.search(db, U, "orders", {})).rows[0];
    expect(row).toMatchObject({ sku: "FR-3DEM-B1", inco_term: "FOB", payment_status: "Advance Paid", uom: "Piece" });
  });

  it("same key twice in one file, and one order with two suppliers, are errors", async () => {
    const res = await call.save(db, U, "orders", [order({ line: 2 }), order({ line: 3 }), order({ line: 4, sku: "FR-3DEM-G1", company_name: "Other Supplier" })], { dryRun: true });
    expect(res.rows[0].errors).toContain("The same Order Number + SKU is in rows 2, 3");
    expect(res.rows[2].errors).toEqual(["Order IMP-001 would have more than one supplier: Ningbo Comfort Co, Other Supplier"]);
    await call.save(db, U, "orders", FILE);
    const res2 = await call.save(db, U, "orders", [order({ line: 2, sku: "FR-ULWC-PL-WG1", company_name: "Someone Else" })], { dryRun: true });
    expect(res2.rows[0].errors).toEqual(["Order IMP-001 would have more than one supplier: Ningbo Comfort Co, Someone Else"]);
  });

  it("shipments: required columns, matching order line, warnings", async () => {
    await call.save(db, U, "orders", FILE);
    const res = await call.save(db, U, "shipments", [
      { line: 2, order_number: "IMP-001", sku: "FR-3DEM-B1", shipment_id: "SH-1" },
      ship({ line: 3, order_number: "IMP-404" }),
      ship({ line: 4, shipment_id: "SH-9", dispatched_qty: "600", est_departure_date: "2027-01-10", est_arrival_date: "2027-01-02", inward_date: "2027-01-20" }),
    ], { dryRun: true });
    expect(res.rows[0].errors).toEqual(["Dispatched Qty is required"]);
    expect(res.rows[1].errors).toEqual(["No order line for order IMP-404 and SKU FR-3DEM-B1 — upload the order first"]);
    expect(res.rows[2].errors).toEqual([]);
    expect(res.rows[2].warnings).toEqual([
      "Arrival 2027-01-02 is before departure 2027-01-10", "Inward date is set but there is no BOE No", "Total dispatched 600 is above the order qty 500",
    ]);
  });
});

describe("tracker", () => {
  it("statuses, first match wins", async () => {
    await call.save(db, U, "orders", FILE);
    await call.save(db, U, "shipments", [
      ship({ line: 2, shipment_id: "A", dispatched_qty: "100", inward_date: "2026-12-20", boe_date: "2026-12-15", boe_no: "B1" }),
      ship({ line: 3, shipment_id: "B", dispatched_qty: "100", boe_date: "2026-12-15", boe_no: "B2" }),
      ship({ line: 4, shipment_id: "C", dispatched_qty: "100", est_departure_date: "2027-01-15", est_arrival_date: "2027-02-01" }),
      ship({ line: 5, shipment_id: "D", dispatched_qty: "100" }),
    ]);
    const t = await call.tracker(db, U, "2026-12-30");
    const st = Object.fromEntries(t.rows.filter((r) => r.kind === "shipment").map((r) => [r.shipment_id, r.status]));
    expect(st).toEqual({ A: "Inwarded", B: "BOE Filed", C: "Dispatch Planned", D: "In Transit" });
    const pending = t.rows.filter((r) => r.kind === "pending").map((r) => [r.order_number, r.sku, r.qty, r.status]);
    // Same order date, so by order number. IMP-001 B1: 500 - 400 = 100. All ready 2 Dec; on 1 Dec all Ordered.
    expect(pending).toEqual([["IMP-001", "FR-3DEM-B1", 100, "Ready"], ["IMP-001", "FR-3DEM-G1", 300, "Ready"], ["IMP-002", "FR-TNP-CB1", 1000, "Ready"]]);
    const early = await call.tracker(db, U, "2026-12-01");
    expect(early.rows.filter((r) => r.kind === "pending").every((r) => r.status === "Ordered")).toBe(true);
  });
});

describe("access", () => {
  it("only Import Orders users can call the functions; nobody writes the tables directly", async () => {
    expect(await fails(call.save(db, USERS.outsider, "orders", FILE))).toMatch(/do not have access/);
    expect(await fails(call.search(db, USERS.outsider, "orders"))).toMatch(/do not have access/);
    expect((await call.save(db, USERS.docs, "orders", FILE, { dryRun: true })).ok).toBe(true);
    expect((await call.save(db, USERS.admin, "orders", FILE, { dryRun: true })).ok).toBe(true);
    await call.save(db, U, "orders", FILE);
    expect(await fails(as(db, U, () => db.query("UPDATE public.import_order_lines SET order_qty = 1")))).toMatch(/permission denied/);
    expect(await fails(as(db, U, () => db.query("INSERT INTO public.import_orders_history (table_name, row_id, new_data, source) VALUES ('import_shipments', gen_random_uuid(), '{}', 'grid')")))).toMatch(/permission denied/);
    // Read access follows the same rule.
    expect((await as(db, USERS.outsider, () => db.query("SELECT * FROM public.import_order_lines"))).rows).toHaveLength(0);
    expect((await as(db, U, () => db.query("SELECT * FROM public.import_order_lines"))).rows).toHaveLength(3);
    // Even the table owner cannot write without going through the save function (no history otherwise).
    expect(await fails(db.query("UPDATE public.import_order_lines SET order_qty = 1"))).toMatch(/only through the save functions/);
  });
});
