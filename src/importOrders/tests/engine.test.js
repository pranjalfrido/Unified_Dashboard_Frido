// Import Orders v2 save / link / read functions on PGlite with the real migration files (never
// Supabase). One test per check in section 12 of the brief, plus the save rules they depend on.
import { describe, it, expect, beforeEach } from "vitest";
import { freshDb, call, as, fails, USERS } from "./pgHarness.js";
import { orderTotals } from "../tracker.js";

const U = USERS.importer;
const TODAY = "2026-12-30";
const ord = (o) => ({ pi_number: "PI-100", supplier_order_no: "5", order_date: "2026-11-02", supplier_name: "Ningbo Comfort Co", sku: "FR-3DEM-B1",
  product_description: "Memory foam cushion black", order_qty: "500", uom: "NOS", rate_usd: "2.4", inco_term: "FOB", ...o });
const shp = (o) => ({ shipment_id: "FSH-1", supplier_name: "Ningbo Comfort Co", link_pi_number: "PI-100", sku: "FR-3DEM-B1", dispatched_qty: "200", uom: "NOS",
  rate_usd: "2.4", mode: "Sea", est_departure_date: "2026-12-10", est_arrival_date: "2027-01-05", ...o });
const ORDERS = [
  ord({ line: 2 }),
  ord({ line: 3, sku: "FR-3DEM-G1", product_description: "Memory foam cushion grey", order_qty: "300" }),
  ord({ line: 4, pi_number: "PI-200", supplier_order_no: "9", supplier_name: "Shenzhen Rest Ltd", sku: "FR-TNP-CB1", product_description: "Neck pillow", order_qty: "1000", rate_usd: "1.1" }),
];
const n = async (db, t, where = "true") => Number((await db.query(`SELECT count(*) n FROM public.${t} WHERE ${where}`)).rows[0].n);
const history = async (db) => (await db.query("SELECT * FROM public.import_orders_history ORDER BY id")).rows;
const orderRow = async (db, q) => (await call.orderRows(db, U, q, null, 500)).rows;
const shipRow = async (db, q) => (await call.shipmentRows(db, U, q, null, 500)).rows;

let db;
beforeEach(async () => { db = await freshDb(); });

describe("section 12 checks", () => {
  it("upload the same orders file twice: no duplicates, second time all unchanged", async () => {
    const a = await call.orders(db, U, ORDERS, { file_name: "orders.xlsx", source: "upload" });
    expect(a).toMatchObject({ ok: true, saved: true, summary: { added: 3, updated: 0, errors: 0, orders_added: 2, suppliers_added: 2 } });
    const b = await call.orders(db, U, ORDERS, { file_name: "orders.xlsx", source: "upload" });
    expect(b.summary).toMatchObject({ added: 0, updated: 0, unchanged: 3, errors: 0 });
    expect(await n(db, "import_orders")).toBe(2);
    expect(await n(db, "import_order_lines")).toBe(3);
  });

  it("two suppliers with the same Order No. stay separate, and a shipment links to the right one", async () => {
    await call.orders(db, U, [ord({ line: 2 }), ord({ line: 3, pi_number: "PI-900", supplier_name: "Shenzhen Rest Ltd" })], { source: "upload" });
    expect(await n(db, "import_orders")).toBe(2);
    const r = await call.shipments(db, U, [shp({ line: 2, supplier_name: "Shenzhen Rest Ltd", link_pi_number: "", link_order_no: "5" })], { source: "upload" });
    expect(r.summary).toMatchObject({ added: 1, errors: 0, linked: 1 });
    const s = (await shipRow(db, "FSH-1"))[0];
    expect(s).toMatchObject({ link_status: "Linked", linked_pi: "PI-900" });
  });

  it("a PI with a -N batch suffix links to the shorter PI when only that exists", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    await call.shipments(db, U, [shp({ line: 2, link_pi_number: "PI-100-2" })], { source: "upload" });
    expect((await shipRow(db, "FSH-1"))[0]).toMatchObject({ link_status: "Linked", linked_pi: "PI-100" });
  });

  it("spare parts not on an order go to Needs linking, then can be marked Not on an order", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    const r = await call.shipments(db, U, [shp({ line: 2, link_pi_number: "", sku: "", product_description: "Spare roller for machine", dispatched_qty: "4", category: "Spare Parts" })], { source: "upload" });
    expect(r.summary).toMatchObject({ errors: 0, needs_linking: 1 });
    const nl = await call.needsLinking(db, U);
    expect(nl.rows).toHaveLength(1);
    const res = await call.link(db, U, [{ shipment_line_id: nl.rows[0].shipment_line_id, not_on_order: true }]);
    expect(res.done).toBe(1);
    expect((await call.needsLinking(db, U)).rows).toHaveLength(0);
    expect((await shipRow(db, "FSH-1"))[0].link_status).toBe("Not on an order");
  });

  it("linking to a NEW SKU order line fills the SKU; re-uploading the old file does not duplicate the line", async () => {
    const file = [ord({ line: 2, sku: "NEW SKU", product_description: "Lumbar roll grey" })];
    await call.orders(db, U, file, { source: "upload" });
    await call.shipments(db, U, [shp({ line: 2, sku: "FR-ULWC-PL-WG1", product_description: "Lumbar roll grey" })], { source: "upload" });
    const nl = await call.needsLinking(db, U);
    expect(nl.rows).toHaveLength(1);
    const cand = nl.rows[0].candidates.find((c) => !c.sku);
    expect(cand).toBeTruthy();
    const res = await call.link(db, U, [{ shipment_line_id: nl.rows[0].shipment_line_id, order_line_id: cand.order_line_id, fill_sku: true }]);
    expect(res).toMatchObject({ done: 1, skus_filled: 1 });
    expect((await orderRow(db, "PI-100"))[0].sku).toBe("FR-ULWC-PL-WG1");
    const again = await call.orders(db, U, file, { source: "upload" });
    expect(again.summary).toMatchObject({ added: 0, errors: 0 });
    expect(await n(db, "import_order_lines")).toBe(1);
    expect((await orderRow(db, "PI-100"))[0].sku).toBe("FR-ULWC-PL-WG1");
  });

  it("change one quantity and re-upload: one row updated, old value kept in history", async () => {
    await call.orders(db, U, ORDERS, { source: "upload", file_name: "v1.xlsx" });
    const res = await call.orders(db, U, ORDERS.map((r) => (r.line === 3 ? { ...r, order_qty: "350" } : r)), { source: "upload", file_name: "v2.xlsx" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2 });
    expect(res.rows.find((r) => r.line === 3).changes).toEqual([expect.objectContaining({ field: "order_qty", old: 300, new: 350 })]);
    const h = (await history(db)).filter((x) => x.file_name === "v2.xlsx");
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ table_name: "import_order_lines", source: "upload", changed_by: U });
    expect(Number(h[0].old_data.order_qty)).toBe(300);
    expect(Number(h[0].new_data.order_qty)).toBe(350);
  });

  it("export, edit one row, re-upload the export: only that row changes", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    const exp = (await orderRow(db, "")).map((r, i) => ({ line: i + 2, row_id: r.row_id, last_updated_at: r.last_updated_at,
      pi_number: r.pi_number, supplier_name: r.supplier_name, sku: r.sku, product_description: r.product_description, order_qty: String(r.order_qty), rate_usd: String(r.rate_usd) }));
    expect(exp).toHaveLength(3);
    exp[0].rate_usd = "9.99";
    const res = await call.orders(db, U, exp, { source: "upload" });
    expect(res.summary).toMatchObject({ added: 0, updated: 1, unchanged: 2, errors: 0, stale: 0 });
  });

  it("a blank cell keeps the saved value; the grid can clear it", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    const res = await call.orders(db, U, [ord({ line: 2, rate_usd: "", inco_term: "" })], { source: "upload" });
    expect(res.summary).toMatchObject({ unchanged: 1, updated: 0 });
    const r = (await orderRow(db, "FR-3DEM-B1"))[0];
    expect(Number(r.rate_usd)).toBe(2.4);
    await call.orders(db, U, [{ row_id: r.row_id, last_updated_at: r.last_updated_at, rate_usd: null }], { source: "grid" });
    expect((await orderRow(db, "FR-3DEM-B1"))[0].rate_usd).toBeNull();
  });

  it("stale: a row changed in the dashboard after the export needs confirming before it is overwritten", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    const r = (await orderRow(db, "FR-3DEM-B1"))[0];
    await new Promise((ok) => setTimeout(ok, 5));
    await call.orders(db, U, [{ row_id: r.row_id, last_updated_at: r.last_updated_at, rate_usd: "3" }], { source: "grid" });
    const up = [{ line: 2, row_id: r.row_id, last_updated_at: r.last_updated_at, pi_number: "PI-100", supplier_name: "Ningbo Comfort Co", sku: "FR-3DEM-B1", order_qty: "600" }];
    const a = await call.orders(db, U, up, { source: "upload" });
    expect(a).toMatchObject({ saved: false, needs_confirm: true, summary: { stale: 1 } });
    expect(Number((await orderRow(db, "FR-3DEM-B1"))[0].order_qty)).toBe(500);
    const b = await call.orders(db, U, up, { source: "upload", confirm_stale: true });
    expect(b.saved).toBe(true);
    expect(Number((await orderRow(db, "FR-3DEM-B1"))[0].order_qty)).toBe(600);
  });

  it("one order line shipped in two shipments: shipped / pending right, order totals count it once", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    await call.shipments(db, U, [shp({ line: 2 }), shp({ line: 3, shipment_id: "FSH-2", dispatched_qty: "150", est_departure_date: "2027-01-20", est_arrival_date: "2027-02-15" })], { source: "upload" });
    const r = (await orderRow(db, "FR-3DEM-B1"))[0];
    expect(Number(r.shipped_qty)).toBe(350);
    expect(Number(r.pending_qty)).toBe(150);
    const tr = await call.tracker(db, U, TODAY);
    const b1 = tr.rows.filter((x) => x.sku === "FR-3DEM-B1");
    expect(b1.map((x) => x.kind).sort()).toEqual(["pending", "shipment", "shipment"]);
    expect(orderTotals(b1)).toMatchObject({ lines: 1, ordered: 500, shipped: 350, pending: 150 });
  });

  it("a BOE date entered once (one row of the shipment, or Update shipment) shows on every line", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    await call.shipments(db, U, [shp({ line: 2, boe_no: "7712093", boe_date: "2027-01-07" }), shp({ line: 3, sku: "FR-3DEM-G1", dispatched_qty: "100" })], { source: "upload" });
    let rows = await shipRow(db, "FSH-1");
    expect(rows).toHaveLength(2);
    expect(rows.map((x) => x.boe_date)).toEqual(["2027-01-07", "2027-01-07"]);
    const res = await call.updateShipment(db, U, "FSH-1", { boe_date: "2027-01-09" }, rows[0].shipment_updated_at, false);
    expect(res.saved).toBe(true);
    rows = await shipRow(db, "FSH-1");
    expect(rows.map((x) => x.boe_date)).toEqual(["2027-01-09", "2027-01-09"]);
    expect(rows.every((x) => x.status === "BOE Filed")).toBe(true);
  });

  it("one error saves nothing; warnings alone still save", async () => {
    const bad = [...ORDERS, ord({ line: 5, pi_number: "PI-300", sku: "", product_description: "" })];
    const a = await call.orders(db, U, bad, { source: "upload" });
    expect(a).toMatchObject({ ok: false, saved: false, summary: { errors: 1 } });
    expect(await n(db, "import_order_lines")).toBe(0);
    expect(await n(db, "import_suppliers")).toBe(0);
    const warn = [ord({ line: 2, sku: "FR-NOT-IN-MASTER", rate_usd: "" })];
    const b = await call.orders(db, U, warn, { source: "upload" });
    expect(b).toMatchObject({ ok: true, saved: true, summary: { added: 1, errors: 0 } });
    expect(b.rows[0].warnings.length).toBeGreaterThan(0);
  });

  it("a dry run (the preview) writes nothing", async () => {
    const r = await call.orders(db, U, ORDERS, { source: "upload", dry_run: true });
    expect(r).toMatchObject({ saved: false, summary: { added: 3 } });
    expect(await n(db, "import_order_lines")).toBe(0);
    expect(await n(db, "import_orders_history")).toBe(0);
  });

  it("the same PI under another supplier is an error on upload", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    const r = await call.orders(db, U, [ord({ line: 2, supplier_name: "Shenzhen Rest Ltd" })], { source: "upload" });
    expect(r.summary.errors).toBe(1);
  });

  it("PI actions: payment, hold, close; Ship this PI gets the next FSH id (FSH26042 after FSH26041)", async () => {
    await call.orders(db, U, ORDERS, { source: "upload" });
    await call.piAction(db, U, ["PI-100"], "payment", { payment_status: "Advance Paid", advance_amount_usd: 500, advance_payment_date: "2026-11-10" });
    expect((await orderRow(db, "PI-100"))[0]).toMatchObject({ payment_status: "Advance Paid" });
    await call.piAction(db, U, ["pi-100"], "hold", {});
    expect((await orderRow(db, "PI-100")).every((r) => r.line_state === "Hold")).toBe(true);
    await call.piAction(db, U, ["PI-100"], "close", {});
    const closed = await orderRow(db, "PI-100");
    expect(closed.every((r) => r.line_state === "Closed" && Number(r.pending_qty) === 0)).toBe(true);
    expect(await call.nextShipmentId(db, U)).toBe("FSH26001"); // FSH + year + running number
    await call.shipments(db, U, [shp({ line: 2, shipment_id: "FSH26041", link_pi_number: "PI-200", sku: "FR-TNP-CB1", supplier_name: "Shenzhen Rest Ltd" })], { source: "grid" });
    expect(await call.nextShipmentId(db, U)).toBe("FSH26042");
  });

  it("original readiness date is kept when the readiness date changes", async () => {
    await call.orders(db, U, [ord({ line: 2, est_readiness_date: "2026-12-01" })], { source: "upload" });
    await call.orders(db, U, [ord({ line: 2, est_readiness_date: "2026-12-20" })], { source: "upload" });
    const r = (await orderRow(db, "PI-100"))[0];
    expect(r).toMatchObject({ est_readiness_date: "2026-12-20", original_readiness_date: "2026-12-01" });
  });
});

describe("access", () => {
  it("only Import Orders users can read or save, and nobody can write the tables directly", async () => {
    expect(await fails(call.orders(db, USERS.outsider, ORDERS))).toMatch(/access/i);
    expect(await fails(call.orderRows(db, USERS.outsider, "", null, 10))).toMatch(/access/i);
    for (const u of [USERS.admin, USERS.docs, USERS.importer]) {
      expect((await call.orders(db, u, ORDERS, { dry_run: true })).ok).toBe(true);
    }
    const direct = await fails(as(db, U, () => db.query("INSERT INTO public.import_suppliers (name) VALUES ('X')")));
    expect(direct).toMatch(/permission denied|row-level security/i);
    await call.orders(db, U, ORDERS, { source: "upload" });
    const seen = await as(db, USERS.outsider, async () => (await db.query("SELECT count(*) n FROM public.import_order_lines")).rows[0].n);
    expect(Number(seen)).toBe(0);
  });
});
