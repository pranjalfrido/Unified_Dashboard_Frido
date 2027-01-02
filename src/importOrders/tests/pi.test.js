// PI- and shipment-based Import Orders (migration 005) on PGlite with the real migration files
// (never Supabase). Numbers in the test names are the checks in section 8 of the brief.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { freshDb, applyMigration, call, fails, USERS } from "./pgHarness.js";
import { readWorkbook } from "../parse.js";
import { cleanFile, skuBlank } from "../clean.js";

vi.setConfig({ testTimeout: 120000, hookTimeout: 180000 });

const U = USERS.importer;
const ord = (o) => ({ pi_number: "PI-100", supplier_order_no: "5", order_date: "2026-11-02", supplier_name: "Ningbo Comfort Co", sku: "FR-3DEM-B1",
  product_description: "Memory foam cushion black", order_qty: "500", uom: "NOS", rate_usd: "2.4", inco_term: "FOB", ...o });
const shp = (o) => ({ shipment_id: "FSH-1", supplier_name: "Ningbo Comfort Co", link_pi_number: "PI-100", sku: "FR-3DEM-B1", dispatched_qty: "200", uom: "NOS",
  rate_usd: "2.4", mode: "Sea", est_departure_date: "2026-12-10", est_arrival_date: "2027-01-05", ...o });
const pi = (values, lines, extra = {}) => ({ values: { pi_number: "PI-500", supplier_name: "Ningbo Comfort Co", order_date: "2026-12-01", ...values }, lines, ...extra });
const q1 = async (db, sql, args) => (await db.query(sql, args)).rows[0];
const masterHash = async (db) => (await q1(db, "SELECT md5(coalesce(string_agg(concat_ws('|', product_code, name, product_source), ',' ORDER BY product_code), '')) h FROM public.item_master")).h;
const piRow = async (db, key) => (await call.pis(db, U, null, [key], null, 50)).rows[0];
const totals = (db) => q1(db, `SELECT (SELECT count(*)::int FROM import_orders) pis, (SELECT count(*)::int FROM import_order_lines) lines,
  (SELECT count(*)::int FROM import_shipments) shipments, (SELECT count(*)::int FROM import_shipment_lines) shipment_lines,
  (SELECT coalesce(sum(order_qty), 0)::float FROM import_order_lines) ordered, (SELECT coalesce(sum(dispatched_qty), 0)::float FROM import_shipment_lines) dispatched,
  (SELECT coalesce(round(sum(order_qty * rate_usd), 2), 0)::float FROM import_order_lines) value`);

describe("1. moving the data of the earlier version", () => {
  it("totals match; one state and one ready-by date per PI; every shipped line gets its PI / batch group", async () => {
    const db = await freshDb({ before005: true });
    await call.orders(db, U, [
      ord({ line: 2, est_readiness_date: "2026-12-01" }),
      ord({ line: 3, sku: "FR-3DEM-G1", order_qty: "300", est_readiness_date: "2026-12-20", line_state: "Hold" }),
      ord({ line: 4, pi_number: "PI-200", supplier_name: "Shenzhen Rest Ltd", supplier_order_no: "9", sku: "FR-TNP-CB1", order_qty: "1000", line_state: "Closed" }),
    ], { source: "upload" });
    await call.shipments(db, U, [
      shp({ line: 2, batch: "1", dispatched_qty: "100", supplier_invoice_no: "INV-1" }),
      shp({ line: 3, batch: "1", sku: "FR-3DEM-G1", dispatched_qty: "50" }),
      shp({ line: 4, supplier_name: "Shenzhen Rest Ltd", link_pi_number: "PI-200", sku: "FR-TNP-CB1", dispatched_qty: "400" }),
      shp({ line: 5, shipment_id: "FSH-2", batch: "2", dispatched_qty: "80" }),
      shp({ line: 6, shipment_id: "FSH-2", link_pi_number: "", sku: "", product_description: "Spare roller", dispatched_qty: "4" }),
    ], { source: "upload" });
    const before = await totals(db);

    await applyMigration(db, "005_import_orders_pi.sql");
    expect(await totals(db)).toEqual(before);
    const m = await q1(db, "SELECT result FROM import_orders_migrations WHERE name = '005'");
    expect(m.result.before).toEqual(m.result.after);
    expect(m.result.pis_with_several_dates.map((x) => x.pi_number)).toEqual(["PI-100"]);
    const o = (await db.query("SELECT pi_number, state, est_readiness_date::text d FROM import_orders ORDER BY pi_number")).rows;
    expect(o).toEqual([{ pi_number: "PI-100", state: "Open", d: "2026-12-20" }, { pi_number: "PI-200", state: "Closed", d: null }]);
    // The line whose date became the PI's date is now "same as PI"; the other keeps its own
    const l = (await db.query("SELECT sku, est_readiness_date::text d FROM import_order_lines ORDER BY sku")).rows;
    expect(l).toEqual([{ sku: "FR-3DEM-B1", d: "2026-12-01" }, { sku: "FR-3DEM-G1", d: null }, { sku: "FR-TNP-CB1", d: null }]);
    expect(Number((await q1(db, "SELECT count(*) n FROM import_shipment_lines WHERE import_shipment_order_id IS NULL")).n)).toBe(0);
    const g = (await db.query(`SELECT s.shipment_id, p.order_ref, p.batch, p.supplier_invoice_no, (SELECT count(*)::int FROM import_shipment_lines l WHERE l.import_shipment_order_id = p.id) n
                                 FROM import_shipment_orders p JOIN import_shipments s ON s.id = p.import_shipment_id ORDER BY 1, 2, 3`)).rows;
    expect(g).toEqual([
      { shipment_id: "FSH-1", order_ref: "PI-100", batch: "1", supplier_invoice_no: "INV-1", n: 2 },
      { shipment_id: "FSH-1", order_ref: "PI-200", batch: "", supplier_invoice_no: null, n: 1 },
      { shipment_id: "FSH-2", order_ref: "", batch: "", supplier_invoice_no: null, n: 1 },
      { shipment_id: "FSH-2", order_ref: "PI-100", batch: "2", supplier_invoice_no: null, n: 1 },
    ]);
    // Closed PI: nothing pending; the backup tables hold the old rows
    expect((await piRow(db, "PI-200")).pending).toBe(0);
    expect(Number((await q1(db, "SELECT count(*) n FROM import_bak_20270102_order_lines")).n)).toBe(3);
    // Running the file again changes nothing
    await applyMigration(db, "005_import_orders_pi.sql");
    expect(await totals(db)).toEqual(before);
  });

  it("005_rollback.sql puts every table back as it was; 005 can then be applied again", async () => {
    const db = await freshDb({ before005: true });
    await call.orders(db, U, [ord({ line: 2 }), ord({ line: 3, sku: "FR-3DEM-G1", line_state: "Hold" })], { source: "upload" });
    await call.shipments(db, U, [shp({ line: 2, batch: "1" }), shp({ line: 3, shipment_id: "FSH-2", link_pi_number: "", sku: "", product_description: "Mould" })], { source: "upload" });
    const TABLES = ["import_suppliers", "import_supplier_aliases", "import_orders", "import_order_lines", "import_shipments", "import_shipment_lines",
      "import_shipment_boes", "import_header_maps", "import_uploads", "import_orders_history"];
    const dump = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) =>
      [t, (await q1(db, `SELECT md5(coalesce(string_agg(to_jsonb(x)::text, ',' ORDER BY to_jsonb(x)::text), '')) h, count(*)::int n FROM public.${t} x`))])));
    const before = await dump();
    await applyMigration(db, "005_import_orders_pi.sql");
    await call.savePi(db, U, pi({}, [{ sku: "FR-3DEM-B1", order_qty: 5 }]));
    await applyMigration(db, "005_rollback.sql");
    await applyMigration(db, "002_import_orders_engine.sql");
    await applyMigration(db, "003_import_orders_reads.sql");
    expect(await dump()).toEqual(before);
    expect((await call.orders(db, U, [ord({ line: 2 })], { source: "upload", dry_run: true })).summary).toMatchObject({ unchanged: 1, errors: 0 });
    await applyMigration(db, "005_import_orders_pi.sql");
    expect(Number((await q1(db, "SELECT count(*) n FROM import_shipment_orders")).n)).toBe(2);
  });

  const DIR = process.env.IMPORT_ORDERS_FILES;
  const FILES = DIR && ["import_orders_sample.xlsx", "Import_orders_intransit.xlsx"].every((f) => existsSync(resolve(DIR, f)));
  it.skipIf(!FILES)("the team's real files loaded by the earlier version move with the same totals", async () => {
    const read = (kind, f) => readWorkbook(kind, new Uint8Array(readFileSync(resolve(DIR, f))), f);
    const co = cleanFile("orders", read("orders", "import_orders_sample.xlsx"), {}, { dups: { "*": "separate" } });
    const skus = [...new Set(co.rows.map((r) => r.sku).filter((s) => s && !skuBlank(s)))];
    const db = await freshDb({ extraSkus: skus, before005: true });
    expect((await call.orders(db, U, co.rows, { source: "upload" })).saved).toBe(true);
    const ps = read("shipments", "Import_orders_intransit.xlsx");
    const ctx = await call.context(db, U);
    let cs = cleanFile("shipments", ps, ctx, { dups: { "*": "separate" } });
    const D = { dups: { "*": "separate" }, suppliers: {} };
    for (const q of cs.questions.filter((x) => x.type === "supplier")) D.suppliers[q.key] = q.options[0].value;
    cs = cleanFile("shipments", ps, ctx, D);
    expect((await call.shipments(db, U, cs.rows, { source: "upload", suppliers: cs.suppliers })).saved).toBe(true);
    const before = await totals(db);
    await applyMigration(db, "005_import_orders_pi.sql");
    expect(await totals(db)).toEqual(before);
    expect(Number((await q1(db, "SELECT count(*) n FROM import_shipment_lines WHERE import_shipment_order_id IS NULL")).n)).toBe(0);
    // 2. XH20260921-FY13: one PI, six products, 1,20,000 units, $2,19,000
    const p = await piRow(db, "XH20260921-FY13");
    expect([p.products, Number(p.ordered), Number(p.value)]).toEqual([6, 120000, 219000]);
  }, 900000);
});

describe("new / edit PI", () => {
  let db;
  beforeEach(async () => { db = await freshDb(); });

  it("5, 6. SKU master: found with spaces / small letters; a wrong SKU still saves with an alert that goes when the master gets it", async () => {
    const hash = await masterHash(db);
    const r = await call.savePi(db, U, pi({}, [
      { sku: "  fr-3dem-b1 ", order_qty: 100, rate_usd: 2 },
      { sku: "FR-3DEM-BX", product_description: "Cushion blue", order_qty: 50, rate_usd: 2 },
      { sku: "NEW SKU", product_description: "Lumbar roll", order_qty: 10 },
    ]));
    expect(r).toMatchObject({ saved: true, state: "Open" });
    expect(r.warnings).toEqual(expect.arrayContaining(["FR-3DEM-BX is not in the SKU master", "SKU not assigned: Lumbar roll"]));
    const d = await call.piDetail(db, U, r.id);
    expect(d.lines.map((l) => [l.sku, l.product_description, l.sku_status])).toEqual([
      ["FR-3DEM-B1", "FR-3DEM-B1 name", "found"], ["FR-3DEM-BX", "Cushion blue", "missing"], [null, "Lumbar roll", "blank"]]);
    expect((await piRow(db, "PI-500")).sku_alerts).toBe(2);
    expect((await call.pis(db, U, null, null, "sku_alerts", 50)).total).toBe(1);
    // The SKU is added to the (test copy of the) master later: the alert goes by itself
    await db.query("INSERT INTO public.item_master (product_code, name) VALUES ('FR-3DEM-BX', 'Cushion blue')");
    expect((await piRow(db, "PI-500")).sku_alerts).toBe(1);
    expect((await call.skuMaster(db, U)).skus).toContainEqual(["FR-3DEM-BX", "Cushion blue"]);
    await db.query("DELETE FROM public.item_master WHERE product_code = 'FR-3DEM-BX'");
    expect(await masterHash(db)).toBe(hash);
  });

  it("Save PI needs PI Number, supplier, a SKU or name and a quantity; Save as draft allows a missing quantity", async () => {
    let r = await call.savePi(db, U, pi({ pi_number: "", supplier_name: "" }, [{ sku: "", order_qty: 0 }]));
    expect(r.saved).toBe(false);
    expect(r.errors.map((e) => e.message)).toEqual(expect.arrayContaining(["PI Number missing", "Supplier missing", "SKU or product name missing", "Quantity must be above zero"]));
    r = await call.savePi(db, U, pi({}, [{ sku: "FR-3DEM-B1" }, { sku: "FR-3DEM-G1", order_qty: 20 }], { draft: true }));
    expect(r).toMatchObject({ saved: true, state: "Draft" });
    expect((await call.piTracker(db, U)).rows).toHaveLength(0); // drafts are not tracked
    const d = await call.piDetail(db, U, r.id);
    r = await call.savePi(db, U, pi({}, d.lines.map((l) => ({ id: l.id, sku: l.sku, order_qty: l.order_qty ?? 30 })), { id: r.id, last_updated_at: d.pi.last_updated_at }));
    expect(r).toMatchObject({ saved: true, state: "Open" });
    expect((await call.piTracker(db, U)).rows.map((x) => x.status)).toEqual(["Not shipped", "Not shipped"]);
    // A PI Number already in use
    r = await call.savePi(db, U, pi({ pi_number: "pi-500" }, [{ sku: "FR-3DEM-B1", order_qty: 1 }]));
    expect(r.errors[0].message).toMatch(/already exists/);
  });

  it("10. quantity below shipped is refused; a shipped product cannot be removed; others can", async () => {
    const r = await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ sku: "FR-3DEM-B1", order_qty: 500 }, { sku: "FR-3DEM-G1", order_qty: 300 }]));
    await call.shipments(db, U, [shp({ line: 2, dispatched_qty: "200" })], { source: "grid" });
    const d = await call.piDetail(db, U, r.id);
    const [b1, g1] = d.lines;
    expect([b1.shipped_qty, b1.pending_qty, b1.has_shipments, g1.has_shipments].map(String)).toEqual(["200", "300", "true", "false"]);
    let s = await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ id: b1.id, sku: b1.sku, order_qty: 150 }, { id: g1.id, sku: g1.sku, order_qty: 300 }], { id: r.id }));
    expect(s.errors.map((e) => e.message)).toEqual(["Quantity cannot go below the 200 already shipped"]);
    s = await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ id: g1.id, sku: g1.sku, order_qty: 300 }], { id: r.id }));
    expect(s.errors.map((e) => e.message)).toEqual(["FR-3DEM-B1 has shipments and cannot be removed"]);
    s = await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ id: b1.id, sku: b1.sku, order_qty: 200 }], { id: r.id }));
    expect(s.saved).toBe(true);
    expect(s.changes.map((c) => c.field)).toEqual(expect.arrayContaining(["Removed FR-3DEM-G1", "FR-3DEM-B1 · order_qty"]));
    expect((await piRow(db, "PI-100")).lines.map((l) => [l.sku, Number(l.pending_qty)])).toEqual([["FR-3DEM-B1", 0]]);
  });

  it("13. undo this save puts back changed values and removed products; someone else's later change is shown first", async () => {
    const r = await call.savePi(db, U, pi({ remarks: "first" }, [{ sku: "FR-3DEM-B1", order_qty: 100 }, { sku: "FR-3DEM-G1", order_qty: 50 }]));
    const d = await call.piDetail(db, U, r.id);
    const s = await call.savePi(db, U, pi({ remarks: "second" }, [{ id: d.lines[0].id, sku: "FR-3DEM-B1", order_qty: 120 }], { id: r.id, last_updated_at: d.pi.last_updated_at }));
    expect(s.saved).toBe(true);
    // A second person still has the first version open
    const stale = await call.savePi(db, USERS.docs, pi({ remarks: "third" }, d.lines.map((l) => ({ id: l.id, sku: l.sku, order_qty: l.order_qty })), { id: r.id, last_updated_at: d.pi.last_updated_at }));
    expect(stale).toMatchObject({ saved: false, needs_confirm: true });
    expect(stale.their_changes.map((c) => c.action)).toEqual(expect.arrayContaining(["changed", "removed"]));
    const u = await call.undo(db, U, s.save_id, false);
    expect(u).toMatchObject({ done: true });
    const back = await call.piDetail(db, U, r.id);
    expect(back.pi.remarks).toBe("first");
    expect(back.lines.map((l) => [l.sku, Number(l.order_qty)])).toEqual([["FR-3DEM-B1", 100], ["FR-3DEM-G1", 50]]);
    const h = await call.piHistory(db, U, r.id);
    expect(h.saves.map((x) => [x.kind, !!x.undone_at])).toEqual([["pi", true], ["pi", false]]);
  });

  it("PI actions move the state of the whole PI", async () => {
    await call.savePi(db, U, pi({}, [{ sku: "FR-3DEM-B1", order_qty: 100 }]));
    const st = async () => (await piRow(db, "PI-500")).state;
    await call.piAction(db, U, ["PI-500"], "hold", {}); expect(await st()).toBe("Hold");
    await call.piAction(db, U, ["PI-500"], "close", {}); expect(await st()).toBe("Closed");
    expect((await call.piTracker(db, U)).rows[0].status).toBe("Closed");
    await call.piAction(db, U, ["PI-500"], "reopen", {}); expect(await st()).toBe("Open");
    await call.piAction(db, U, ["PI-500"], "cancel", {}); expect(await st()).toBe("Cancelled");
    expect((await piRow(db, "PI-500")).pending).toBe(0);
    await call.piAction(db, U, ["PI-500"], "restore", {}); expect(await st()).toBe("Open");
  });
});

describe("shipments and uploads", () => {
  let db;
  beforeEach(async () => { db = await freshDb(); });

  it("11. a file with one bad PI and three good ones: three save, one stays a draft", async () => {
    const rows = [
      ord({ line: 2, pi_number: "PI-1" }), ord({ line: 3, pi_number: "PI-2" }), ord({ line: 4, pi_number: "PI-3" }),
      ord({ line: 5, pi_number: "PI-4" }), ord({ line: 6, pi_number: "PI-4", sku: "FR-3DEM-G1", order_qty: "" }),
    ];
    const r = await call.orders(db, U, rows, { source: "upload", partial: true });
    expect(r).toMatchObject({ saved: true, summary: { pis_saved: 3, drafts: 1 } });
    const all = await call.pis(db, U, null, null, null, 50);
    expect(Object.fromEntries(all.rows.map((x) => [x.pi_number, x.state]))).toEqual({ "PI-1": "Open", "PI-2": "Open", "PI-3": "Open", "PI-4": "Draft" });
    expect(all.rows.find((x) => x.pi_number === "PI-4").products).toBe(2);
    // Without partial nothing saves
    const db2 = await freshDb();
    expect((await call.orders(db2, U, rows, { source: "upload" })).saved).toBe(false);
    expect((await call.pis(db2, U, null, null, null, 50)).total).toBe(0);
  });

  it("a draft shipment counts for nothing until it is saved; cancelling takes it out again", async () => {
    await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ sku: "FR-3DEM-B1", order_qty: 19000 }]));
    await call.shipments(db, U, [shp({ line: 2, dispatched_qty: "9500" })], { source: "grid" });
    const lines = (await call.piLines(db, U, ["PI-100"])).rows;
    const l = lines[0];
    const pending = async () => Number((await piRow(db, "PI-100")).pending);
    let r = await call.saveShipment(db, U, { shipment_id: "FSH-2", is_new: true, draft: true, values: { mode: "Sea" },
      lines: [{ order_line_id: l.order_line_id, link_pi_number: "PI-100", supplier_name: "Ningbo Comfort Co", sku: l.sku, dispatched_qty: 3000, batch: "2" }] });
    expect(r).toMatchObject({ saved: true, state: "Draft" });
    expect(await pending()).toBe(9500);
    const d = await call.shipmentDetail(db, U, "FSH-2");
    expect(d.lines[0].already_shipped).toBe(9500);
    r = await call.saveShipment(db, U, { shipment_id: "FSH-2", values: {}, lines: [], last_updated_at: d.shipment.last_updated_at });
    expect(r).toMatchObject({ saved: true, state: "Saved" });
    expect(await pending()).toBe(6500);
    await call.shipmentAction(db, U, "FSH-2", "cancel");
    expect(await pending()).toBe(9500);
    const list = await call.shipmentList(db, U, null, ["FSH-2"], 50);
    expect(list.rows[0]).toMatchObject({ state: "Cancelled", pis: ["PI-100"] });
    expect(list.rows[0].orders[0]).toMatchObject({ pi_number: "PI-100", batch: "2" });
  });

  it("the batch and invoice are kept once per PI in a shipment", async () => {
    await call.savePi(db, U, pi({ pi_number: "PI-100" }, [{ sku: "FR-3DEM-B1", order_qty: 500 }, { sku: "FR-3DEM-G1", order_qty: 300 }]));
    await call.shipments(db, U, [
      shp({ line: 2, batch: "1", supplier_invoice_no: "INV-9" }),
      shp({ line: 3, batch: "1", sku: "FR-3DEM-G1" }),
    ], { source: "upload" });
    const g = (await db.query("SELECT batch, supplier_invoice_no FROM import_shipment_orders")).rows;
    expect(g).toEqual([{ batch: "1", supplier_invoice_no: "INV-9" }]);
    expect((await db.query("SELECT DISTINCT supplier_invoice_no FROM import_shipment_lines")).rows).toEqual([{ supplier_invoice_no: "INV-9" }]);
  });

  it("nobody can write the new table directly", async () => {
    const { as } = await import("./pgHarness.js");
    expect(await fails(as(db, U, () => db.query("INSERT INTO public.import_shipment_orders (import_shipment_id, order_ref, batch) VALUES (gen_random_uuid(), 'X', '')")))).toMatch(/denied|policy/i);
    expect(await fails(call.pis(db, USERS.outsider, null, null, null, 5))).toMatch(/access/i);
  });
});
