// New / Edit PI products (type, paste, file) and the SKU master check in the browser.
// Numbers in the test names are the checks in section 8 of the brief.
import { describe, it, expect } from "vitest";
import { parsePaste, productsFromRows, mergeProducts, comparable, toProduct, emptyProduct } from "../products.js";
import { buildMaster, checkSku, skuCounts, skuSummaryText } from "../skuCheck.js";

const master = buildMaster([["FR-3DEM-B1", "Memory foam cushion black"], ["FR-3DEM-G1", "Memory foam cushion grey"], ["FR-TNP-CB1", "Neck pillow"]]);

describe("3, 4. products typed, pasted or uploaded", () => {
  const typed = [
    toProduct({ sku: "FR-3DEM-B1", order_qty: "500", rate_usd: "2.4" }, master),
    toProduct({ sku: "FR-TNP-CB1", order_qty: "1000", rate_usd: "1.1", uom: "nos" }, master),
  ];

  it("typing, pasting (tab / semicolon / spaces, with or without headers) and a file give the same table", () => {
    const viaTab = parsePaste("SKU\tQty\tRate\tUOM\nfr-3dem-b1\t500\t2.4\t\nFR-TNP-CB1\t1,000\t1.1\tNOS", master);
    const viaSemi = parsePaste("FR-3DEM-B1;;500;;2.4\nFR-TNP-CB1;;1000;NOS;1.1", master);
    const viaSpaces = parsePaste("FR-3DEM-B1 500 2.4\nFR-TNP-CB1 1000 1.1", master);
    const viaFile = productsFromRows([["PI Number", "PI-500"], [], ["SKU", "Product", "Qty", "UOM", "Rate"], ["FR-3DEM-B1", "", 500, "", 2.4], ["FR-TNP-CB1", "", 1000, "NOS", 1.1], ["", "", 1500, "", ""]], master);
    expect(viaTab.headerFound).toBe(true);
    expect(viaFile.skipped).toBe(1); // the totals row
    const want = comparable(mergeProducts([], typed, master).rows);
    // UOM is not in the space-separated paste; everything else is the same
    expect(comparable(mergeProducts([], viaTab.products, master).rows)).toEqual(want.map((r, i) => (i === 0 ? r : { ...r })));
    expect(comparable(mergeProducts([], viaSemi.products, master).rows)).toEqual(want);
    expect(comparable(mergeProducts([], viaFile.products, master).rows)).toEqual(want);
    expect(comparable(mergeProducts([], viaSpaces.products, master).rows).map((r) => ({ ...r, uom: "" }))).toEqual(want.map((r) => ({ ...r, uom: "" })));
  });

  it("pasting the same products twice adds nothing; a changed quantity updates the same row", () => {
    const text = "FR-3DEM-B1\t500\nFR-TNP-CB1\t1000";
    const a = mergeProducts([emptyProduct()], parsePaste(text, master).products, master);
    expect([a.added, a.updated, a.rows.length]).toEqual([2, 0, 3]); // the empty typed row stays last
    const b = mergeProducts(a.rows, parsePaste(text, master).products, master);
    expect([b.added, b.updated, b.unchanged, b.rows.length]).toEqual([0, 0, 2, 3]);
    const c = mergeProducts(b.rows, parsePaste("fr-3dem-b1\t650", master).products, master);
    expect([c.added, c.updated]).toEqual([0, 1]);
    expect(c.rows[0]).toMatchObject({ sku: "FR-3DEM-B1", order_qty: "650" });
  });

  it("a pasted row without a quantity (or with a bad one) still appears, with the cell marked", () => {
    const { products } = parsePaste("SKU\tProduct\tQty\tReady by\nFR-3DEM-B1\t\t\t\nNEW SKU\tLumbar roll\tabc\t31/02/2027", master);
    expect(products).toHaveLength(2);
    expect(products[0].bad).toEqual({ order_qty: "Quantity missing" });
    expect(products[0].product_description).toBe("Memory foam cushion black"); // name from the master
    expect(products[1]).toMatchObject({ sku: "", product_description: "Lumbar roll", order_qty: "abc" });
    expect(Object.keys(products[1].bad).sort()).toEqual(["est_readiness_date", "order_qty"]);
  });
});

describe("5. SKU master check", () => {
  it("found also with spaces / small letters; a wrong SKU gets a suggestion; blank / NEW SKU is not assigned", () => {
    expect(checkSku("  fr-3dem-b1 ", master)).toMatchObject({ status: "found", sku: "FR-3DEM-B1" });
    expect(checkSku("FR-3DEM-BI", master)).toEqual({ status: "missing", suggestion: "FR-3DEM-B1" });
    expect(checkSku("FR3DEMG1", master)).toEqual({ status: "missing", suggestion: "FR-3DEM-G1" });
    expect(checkSku("XX-NOTHING-LIKE-IT", master)).toEqual({ status: "missing", suggestion: null });
    expect(checkSku("NEW SKU", master).status).toBe("blank");
    expect(checkSku("", master).status).toBe("blank");
  });

  it("a SKU added to the master later is found without anything else changing", () => {
    expect(checkSku("FR-TEST-9", master).status).toBe("missing");
    const later = buildMaster([["FR-3DEM-B1", "x"], ["FR-TEST-9", "Test product"]]);
    expect(checkSku("fr-test-9", later)).toMatchObject({ status: "found", sku: "FR-TEST-9" });
  });

  it("counts and summary; an unreadable master says so instead of marking everything missing", () => {
    const c = skuCounts(["FR-3DEM-B1", "FR-XX", "", "NEW SKU"], master);
    expect(c).toEqual({ found: 1, missing: 1, blank: 2, unknown: 0 });
    expect(skuSummaryText(c)).toBe("1 SKU is not in the SKU master · 2 products have no SKU assigned");
    const none = buildMaster(null);
    expect(checkSku("FR-3DEM-B1", none).status).toBe("unknown");
    expect(skuSummaryText(skuCounts(["FR-3DEM-B1"], none))).toBe("SKU check not available");
  });
});
