// Reading and cleaning upload files in the browser (section 6 cleaning rules, section 8 old files).
// The last block runs the team's two real files when they are on this machine (IMPORT_ORDERS_FILES
// = folder with import_orders_sample.xlsx and Import_orders_intransit.xlsx); it is skipped otherwise.
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { parseDate, parseNum, fixGarbled, piKey, aliasKey, itemKey, skuBlank, parseList, supplierSimilarity, cleanFile, openQuestions } from "../clean.js";
import { parseAoa, readWorkbook } from "../parse.js";
import { freshDb, call, USERS } from "./pgHarness.js";

// PGlite is slow to start on some machines: the first test builds the database.
vi.setConfig({ testTimeout: 120000, hookTimeout: 180000 });

describe("cell cleaning", () => {
  it("dates: day first; month first only when day first is impossible (with a warning); bad years blank", () => {
    expect(parseDate("05-03-2026")).toEqual({ iso: "2026-03-05" });
    expect(parseDate("2026-03-05")).toEqual({ iso: "2026-03-05" });
    expect(parseDate("03/25/2026")).toMatchObject({ iso: "2026-03-25", warn: expect.stringMatching(/month first/) });
    expect(parseDate("12-01-0205")).toMatchObject({ iso: null, warn: expect.stringMatching(/impossible year/) });
    expect(parseDate(46000)).toEqual({ iso: "2025-12-09" });
    expect(parseDate("AWAITED")).toMatchObject({ iso: null });
  });
  it("numbers, PI keys, supplier keys, item keys, NEW SKU", () => {
    expect(parseNum("1,200").val).toBe("1200");
    expect(piKey("  pi-100 ")).toBe("PI-100");
    expect(aliasKey("Ningbo Comfort Co., Ltd.")).toBe("NINGBOCOMFORTCOLTD");
    expect(skuBlank("NEW SKU")).toBe(true);
    expect(skuBlank("")).toBe(true);
    expect(itemKey("fr-3dem-b1", "x")).toBe("SKU:FR-3DEM-B1");
    expect(itemKey("NEW SKU", "Lumbar  roll")).toBe("DESC:LUMBAR ROLL");
    expect(parseList("PI-1, PI-2\nPI-3\tPI-1")).toEqual(["PI-1", "PI-2", "PI-3"]);
  });
  it("garbled text is repaired", () => {
    expect(fixGarbled("Cushion â€“ grey")).toBe("Cushion – grey");
    expect(fixGarbled("Back�rest")).toBe("Back rest");
  });
  it("supplier spellings of the same company match; different companies do not", () => {
    expect(supplierSimilarity("Elitepeak Industrial Co Ltd", "ELITE PEAK INDUSTRIAL CO., LIMITED")).toBeGreaterThanOrEqual(0.85);
    expect(supplierSimilarity("Ningbo Comfort Co", "Shenzhen Rest Ltd")).toBeLessThan(0.85);
  });
});

const HEAD = ["PI Number", "Order No.", "Order Date", "Company Name", "SKU", "Product Description", "Order Qty", "Rate ($)"];
const parse = (body, head = HEAD) => parseAoa("orders", [["Import orders"], head, ...body]);

describe("files", () => {
  it("finds the header row and maps the old file's header names", () => {
    const p = parseAoa("orders", [["title"], ["PI No", "Supplier", "SKU Code", "Description", "Order Quantity"], ["PI-1", "Ningbo", "FR-3DEM-B1", "Cushion", 10]]);
    expect(p.headerLine).toBe(2);
    expect(Object.keys(p.rows[0].cells).sort()).toEqual(["order_qty", "pi_number", "product_description", "sku", "supplier_name"]);
  });
  it("a template row without PI or product is an error; the same product twice asks a question", () => {
    const c = cleanFile("orders", parse([
      ["PI-1", 5, "02-11-2026", "Ningbo", "FR-3DEM-B1", "Cushion", 10, 2],
      ["", 5, "02-11-2026", "Ningbo", "FR-3DEM-G1", "Cushion", 10, 2],
      ["PI-1", 5, "02-11-2026", "Ningbo", "FR-3DEM-B1", "Cushion", 5, 2],
    ]));
    expect(c.info.get(4).errors).toContain("PI Number missing");
    expect(openQuestions(c.questions).map((q) => q.type)).toEqual(["dup"]);
    const combined = cleanFile("orders", parse([
      ["PI-1", 5, "02-11-2026", "Ningbo", "FR-3DEM-B1", "Cushion", 10, 2],
      ["PI-1", 5, "02-11-2026", "Ningbo", "FR-3DEM-B1", "Cushion", 5, 2],
    ]), {}, { dups: { "*": "combine" } });
    expect(combined.rows).toHaveLength(1);
    expect(combined.rows[0].order_qty).toBe("15");
  });
  it("PI numbers filled down by Excel are flagged, and merged only if accepted", () => {
    const body = ["PI-11", "PI-12", "PI-13"].map((pi) => [pi, 7, "02-11-2026", "Ningbo", "FR-3DEM-B1", "Cushion", 10, 2]);
    const c = cleanFile("orders", parse(body));
    expect(c.questions.find((q) => q.type === "drag")).toBeTruthy();
    expect(new Set(c.rows.map((r) => r.pi_number)).size).toBe(3);
    const id = c.questions.find((q) => q.type === "drag").id;
    const m = cleanFile("orders", parse(body), {}, { drags: { [id]: true } });
    expect(new Set(m.rows.map((r) => r.pi_number))).toEqual(new Set(["PI-11"]));
  });
  it("a new supplier spelled like a known one must be answered", () => {
    const ctx = { suppliers: [{ id: "s1", name: "Elitepeak Industrial Co Ltd", aliases: ["ELITEPEAKINDUSTRIALCOLTD"] }] };
    const c = cleanFile("orders", parse([["PI-1", 5, "", "ELITE PEAK INDUSTRIAL CO., LIMITED", "FR-3DEM-B1", "Cushion", 10, 2]]), ctx);
    const q = openQuestions(c.questions);
    expect(q.map((x) => x.type)).toEqual(["supplier"]);
    const a = cleanFile("orders", parse([["PI-1", 5, "", "ELITE PEAK INDUSTRIAL CO., LIMITED", "FR-3DEM-B1", "Cushion", 10, 2]]), ctx, { suppliers: { [q[0].key]: "id:s1" } });
    expect(a.suppliers[q[0].key]).toEqual({ supplier_id: "s1" });
  });
});

const DIR = process.env.IMPORT_ORDERS_FILES;
const FILES = DIR && ["import_orders_sample.xlsx", "Import_orders_intransit.xlsx"].every((f) => existsSync(resolve(DIR, f)));
describe.skipIf(!FILES)("the team's real files (old format, first load)", () => {
  it("load without editing; skipped rows listed; re-upload changes nothing", async () => {
    const read = (kind, f) => readWorkbook(kind, new Uint8Array(readFileSync(resolve(DIR, f))), f);
    const po = read("orders", "import_orders_sample.xlsx"), ps = read("shipments", "Import_orders_intransit.xlsx");
    expect(po.legacy && ps.legacy).toBe(true);
    // One Upload button: the type is detected from the headers
    expect(read(null, "import_orders_sample.xlsx").kind).toBe("orders");
    expect(read(null, "Import_orders_intransit.xlsx").kind).toBe("shipments");
    expect(po.ignored).toEqual(expect.arrayContaining(["Intransit"]));
    const co = cleanFile("orders", po, {}, { dups: { "*": "separate" } });
    expect(co.skipped.map((s) => s.line).sort((a, b) => a - b)).toEqual([65, 66, 331]);
    expect(openQuestions(co.questions)).toHaveLength(0);
    const skus = [...new Set([...co.rows].map((r) => r.sku).filter((s) => s && !skuBlank(s)))];
    const db = await freshDb({ extraSkus: skus });
    const U = USERS.importer;
    const a = await call.orders(db, U, co.rows, { source: "upload", file_name: "orders.xlsx", partial: true });
    // Open PIs with a new product that has no quantity are kept as drafts (to fix); every other PI
    // saves (a PI whose rows are all CLOSED needs no quantities)
    expect(a).toMatchObject({ saved: true, summary: { drafts: 2, pis_saved: 113 } });
    const n = (await db.query("SELECT count(*)::int AS lines, count(*) FILTER (WHERE o.state = 'Draft')::int AS draft FROM import_order_lines l JOIN import_orders o ON o.id = l.import_order_id")).rows[0];
    expect(n).toEqual({ lines: co.rows.length, draft: 9 });
    const fy13 = (await db.query("SELECT count(*)::int AS n, sum(l.order_qty)::float AS qty, round(sum(l.order_qty * l.rate_usd), 2)::float AS value FROM import_order_lines l JOIN import_orders o ON o.id = l.import_order_id WHERE o.pi_number = 'XH20260921-FY13'")).rows[0];
    expect(fy13).toEqual({ n: 6, qty: 120000, value: 219000 });
    const again = (await call.orders(db, U, co.rows, { source: "upload", dry_run: true, partial: true })).summary;
    expect(again).toMatchObject({ unchanged: co.rows.length, added: 0, updated: 0, errors: 0 });

    const ctx = await call.context(db, U);
    let cs = cleanFile("shipments", ps, ctx, { dups: { "*": "separate" } });
    expect(cs.skipped.map((s) => s.line)).toEqual([348]);
    const D = { dups: { "*": "separate" }, suppliers: {} };
    for (const q of cs.questions.filter((x) => x.type === "supplier")) D.suppliers[q.key] = q.options[0].value;
    cs = cleanFile("shipments", ps, ctx, D);
    expect(openQuestions(cs.questions)).toHaveLength(0);
    const b = await call.shipments(db, U, cs.rows, { source: "upload", file_name: "register.xlsx", suppliers: cs.suppliers });
    expect(b).toMatchObject({ saved: true, summary: { errors: 0, added: cs.rows.length } });
    expect(b.summary.linked + b.summary.needs_linking + b.summary.not_on_order).toBe(cs.rows.length);
    expect((await call.shipments(db, U, cs.rows, { source: "upload", dry_run: true, suppliers: cs.suppliers })).summary).toMatchObject({ unchanged: cs.rows.length });

    // FSH26047 (register rows 388–394): Order 9 and Order 10 in one shipment with one BOE
    const fsh = await call.shipmentDetail(db, U, "FSH26047");
    expect(fsh.lines.length).toBe(cs.rows.filter((r) => r.shipment_id === "FSH26047").length);
    expect(new Set(fsh.lines.map((l) => l.link_order_no))).toEqual(new Set(["9", "10"]));
    expect(fsh.boes.map((b) => b.boe_no)).toEqual(["4978701"]);
  }, 900000);
});
