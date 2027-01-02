// The products of one PI (New / Edit PI). Three ways to add them, all filling the same table:
// typed by hand, pasted from Excel (tab, semicolon or space separated, with or without headers) or
// read from a file (this PI's products only). A row that cannot be fully read is still added, with
// the bad cell marked and the reason; a pasted row is never lost. A product already in the table
// (same SKU, or same name when there is no SKU) is updated instead of added twice.
import { squash, skuBlank, itemKey, parseNum, parseDate } from "./clean.js";
import { normHead } from "./schema.js";
import { checkSku } from "./skuCheck.js";

export const PRODUCT_COLS = [
  { key: "sku", label: "SKU", heads: ["SKU", "SKU Code", "Item Code"] },
  { key: "product_description", label: "Product", heads: ["Product", "Product Description", "Description", "Product Name", "Item", "Item Name"] },
  { key: "order_qty", label: "Qty", heads: ["Qty", "Quantity", "Order Qty", "Order Quantity", "Qty Ordered"], num: true },
  { key: "uom", label: "UOM", heads: ["UOM", "Unit"] },
  { key: "rate_usd", label: "Rate ($)", heads: ["Rate", "Rate ($)", "Rate USD", "Price", "Unit Price"], num: true },
  { key: "est_readiness_date", label: "Ready by", heads: ["Ready by", "Ready by date", "Readiness Date", "Est. Readiness Date"], date: true },
  { key: "priority", label: "Priority", heads: ["Priority"] },
  { key: "remarks", label: "Remarks", heads: ["Remarks", "Remark", "Note", "Notes"] },
];
const HEAD = new Map(PRODUCT_COLS.flatMap((c) => c.heads.map((h) => [normHead(h), c.key])));
const COL = Object.fromEntries(PRODUCT_COLS.map((c) => [c.key, c]));
const UOM = { PAIR: "PAIRS", SETS: "SET", BOXES: "BOX" };

export const emptyProduct = () => ({ key: Math.random().toString(36).slice(2), sku: "", product_description: "", order_qty: "", uom: "", rate_usd: "", est_readiness_date: "", priority: "", remarks: "", bad: {} });

// One row of cells (by column key) → a product with bad cells noted. master: the SKU master (the SKU
// is saved as the master spells it, and its name fills an empty product name).
export function toProduct(cells, master) {
  const p = { ...emptyProduct(), bad: {} };
  for (const c of PRODUCT_COLS) {
    const raw = cells[c.key];
    if (raw == null || squash(raw) === "") continue;
    if (c.num) {
      const n = parseNum(raw);
      if (n.error) { p[c.key] = squash(raw); p.bad[c.key] = `"${squash(raw)}" is not a number`; } else p[c.key] = n.val ?? "";
    } else if (c.date) {
      const d = parseDate(raw);
      if (!d.iso) { p[c.key] = squash(raw); p.bad[c.key] = d.warn ?? "Not a date"; } else p[c.key] = d.iso;
    } else if (c.key === "priority") {
      const t = squash(raw).toUpperCase();
      p.priority = t.startsWith("IMP") || t === "HIGH" || t === "URGENT" ? "Important" : t.startsWith("NOR") ? "Normal" : "";
      if (!p.priority) p.bad.priority = `"${squash(raw)}" is not Normal or Important`;
    } else if (c.key === "uom") {
      const t = squash(raw).toUpperCase();
      p.uom = UOM[t] ?? t;
    } else if (c.key === "sku") {
      p.sku = skuBlank(raw) ? "" : squash(raw).toUpperCase();
    } else p[c.key] = squash(raw);
  }
  return finishProduct(p, master);
}

// Canonical SKU spelling and name from the master; missing SKU / name and quantity noted.
export function finishProduct(p, master) {
  const out = { ...p, bad: { ...p.bad } };
  if (out.sku && master) {
    const r = checkSku(out.sku, master);
    if (r.status === "found") { out.sku = r.sku; if (!out.product_description) out.product_description = r.name ?? ""; }
  }
  delete out.bad.item;
  if (!out.sku && !out.product_description) out.bad.item = "SKU or product name missing";
  if (!out.bad.order_qty) {
    if (out.order_qty === "" || out.order_qty == null) out.bad.order_qty = "Quantity missing";
    else if (!(Number(out.order_qty) > 0)) out.bad.order_qty = "Quantity must be above zero";
  }
  return out;
}

const isNum = (s) => /^-?[\d,]*\.?\d+$/.test(squash(s).replace(/\s/g, ""));

// Split pasted text into rows of cells. Tab (a block copied from Excel), else semicolon, else two or
// more spaces; a line with single spaces only is read as "SKU [product name] qty [rate]".
export function splitPaste(text) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const any = (re) => lines.some((l) => re.test(l));
  if (any(/\t/)) return lines.map((l) => l.split("\t"));
  if (any(/;/)) return lines.map((l) => l.split(";"));
  if (any(/\S {2,}\S/)) return lines.map((l) => l.trim().split(/ {2,}/));
  return lines.map((l) => {
    const t = l.trim().split(/ +/);
    if (t.length <= 1) return t;
    const nums = [];
    while (t.length > 1 && isNum(t[t.length - 1]) && nums.length < 2) nums.unshift(t.pop());
    const [sku, ...name] = t;
    // → SKU, Product, Qty, UOM (none), Rate
    return nums.length === 2 ? [sku, name.join(" "), nums[0], "", nums[1]] : nums.length ? [sku, name.join(" "), nums[0]] : [sku, name.join(" ")];
  });
}

// Rows of cells (from a paste or a sheet) → products. A header row (two or more known columns within
// the first 30 rows) decides the columns; without one the order is SKU, Product, Qty, UOM, Rate,
// Ready by — and "SKU, Qty[, Rate]" when the second cell is a number.
export function productsFromRows(rows, master) {
  let hi = -1, map = null;
  for (let i = 0; i < Math.min(30, rows.length); i++) {
    const keys = (rows[i] || []).map((h) => HEAD.get(normHead(h)) ?? null);
    if (keys.filter(Boolean).length >= 2) { hi = i; map = keys; break; }
  }
  const out = [];
  let skipped = 0;
  for (let i = hi + 1; i < rows.length; i++) {
    const r = (rows[i] || []).map((v) => (v == null ? "" : String(v)));
    if (!r.some((v) => squash(v) !== "")) continue;
    const cells = {};
    if (map) {
      map.forEach((k, j) => { if (k && r[j] != null) cells[k] = r[j]; });
    } else {
      const order = r.length <= 3 && isNum(r[1] ?? "")
        ? ["sku", "order_qty", "rate_usd"]
        : ["sku", "product_description", "order_qty", "uom", "rate_usd", "est_readiness_date", "priority", "remarks"];
      order.forEach((k, j) => { if (r[j] != null) cells[k] = r[j]; });
      // A product name in the SKU column (no SKU in the paste): keep it as the name
      if (cells.sku && /\s/.test(squash(cells.sku)) && !cells.product_description) { cells.product_description = cells.sku; cells.sku = ""; }
    }
    // A totals row under the products (no SKU and no name, only numbers)
    if (!squash(cells.sku) && !squash(cells.product_description) && !squash(cells.remarks)) { skipped++; continue; }
    out.push(toProduct(cells, master));
  }
  return { products: out, headerFound: hi >= 0, skipped };
}

export const parsePaste = (text, master) => productsFromRows(splitPaste(text), master);

const SAME_FIELDS = ["sku", "product_description", "order_qty", "uom", "rate_usd", "est_readiness_date", "priority", "remarks"];
export const productKey = (p) => itemKey(p.sku, p.product_description);

// Add products to the table: a product already there (same SKU, or same name without SKU) gets the
// new non-empty values; others are added at the end. → { rows, added, updated, unchanged }
export function mergeProducts(table, incoming, master) {
  const rows = table.map((r) => ({ ...r, bad: { ...r.bad } }));
  let added = 0, updated = 0, unchanged = 0;
  for (const p of incoming) {
    const k = productKey(p);
    const i = k ? rows.findIndex((r) => productKey(r) === k) : -1;
    if (i < 0) { rows.push({ ...p, key: p.key ?? emptyProduct().key }); added++; continue; }
    const cur = rows[i];
    const next = { ...cur, bad: { ...cur.bad } };
    let changed = false;
    for (const f of SAME_FIELDS) {
      const v = p[f];
      if (v == null || v === "") continue;
      if (String(cur[f] ?? "") !== String(v)) { next[f] = v; changed = true; }
      if (p.bad[f]) next.bad[f] = p.bad[f]; else delete next.bad[f];
    }
    rows[i] = finishProduct(next, master);
    if (changed) updated++; else unchanged++;
  }
  // Empty rows the user had added by hand come last
  const filled = rows.filter((r) => productKey(r) || SAME_FIELDS.some((f) => r[f]));
  const blank = rows.filter((r) => !(productKey(r) || SAME_FIELDS.some((f) => r[f])));
  return { rows: [...filled, ...blank], added, updated, unchanged };
}

// The same products however they were entered: compare by what is saved.
export const comparable = (rows) => rows.map((r) => Object.fromEntries(SAME_FIELDS.map((f) => [f, String(r[f] ?? "")])));

export const productColumn = (key) => COL[key];
