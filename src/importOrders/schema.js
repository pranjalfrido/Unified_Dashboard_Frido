// Import Orders: the sheet's columns, labels, drop-downs and template.
//
// The import team works on ONE sheet: one row per shipment, with the order columns on every row.
// A line not shipped yet has the shipment columns blank; a line shipped in two parts is two rows.
// The database (import_orders_save in scripts/sql/import-orders/002) splits each row into its order
// line and its shipment and uses the same field keys; labels here are the template's headers.

export const CHOICES = {
  mode: ["Sea", "Air", "Road", "Courier"],
  inco_term: ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"],
  // Units already used in the import purchase data (Tally): keep in step with import_orders_choices('uom').
  uom: ["Piece", "Pair", "Nos", "Pack", "Kg"],
};

// type: text | date | num | choice.  id: read as text so leading zeros stay.  group: order | shipment.
// reqNew: required for a new order line.  reqShip: required when the row has shipment details.
// calc: shown in the grid, never uploaded.
const ORDER = [
  { key: "order_number", label: "Order Number", type: "text", id: true, reqNew: true, w: 130, ex: "IMP-2026-014", desc: "Your import order number" },
  { key: "order_date", label: "Order Date", type: "date", reqNew: true, w: 120, ex: "2026-11-02", desc: "Date the order was placed (DD-MM-YYYY or YYYY-MM-DD)" },
  { key: "company_name", label: "Company Name", type: "text", reqNew: true, w: 170, ex: "Ningbo Comfort Co", desc: "Supplier. One order number has one supplier." },
  { key: "po_number", label: "PO Number", type: "text", id: true, w: 100, ex: "0045", desc: "Purchase order number" },
  { key: "pi_number", label: "PI Number", type: "text", id: true, w: 100, ex: "PI-77", desc: "Supplier's proforma invoice number" },
  { key: "sku", label: "SKU", type: "text", id: true, reqNew: true, w: 140, ex: "FR-3DEM-B1", desc: "Must exist in the SKU master" },
  { key: "order_qty", label: "Order Qty", type: "num", reqNew: true, w: 90, ex: "500", desc: "Quantity ordered for this SKU, above zero. Same on every row of the SKU." },
  { key: "uom", label: "UOM", type: "choice", reqNew: true, w: 85, ex: "Piece", desc: `One of ${CHOICES.uom.join(", ")}` },
  { key: "rate_usd", label: "Rate ($)", type: "num", reqNew: true, w: 80, ex: "2.40", desc: "Price per unit in USD, zero or more" },
  { key: "inco_term", label: "Inco Term", type: "choice", w: 85, ex: "FOB", desc: CHOICES.inco_term.join(", ") },
].map((f) => ({ ...f, group: "order" }));

const SHIPMENT = [
  { key: "shipment_id", label: "Shipment Id", type: "text", id: true, reqShip: true, w: 130, ex: "MSKU4471023", desc: "Container, AWB or your shipment reference. Leave the shipment columns blank until the goods ship." },
  { key: "batch", label: "Batch", type: "text", id: true, w: 80, ex: "", desc: "Optional. Use it when one shipment carries the SKU in more than one batch." },
  { key: "dispatched_qty", label: "Dispatched Qty", type: "num", reqShip: true, w: 105, ex: "200", desc: "Quantity of this SKU in this shipment, above zero" },
  { key: "mode", label: "Mode", type: "choice", w: 85, ex: "Sea", desc: CHOICES.mode.join(", ") },
  { key: "est_departure_date", label: "Est. Departure Date", type: "date", w: 125, ex: "2026-12-10", desc: "Expected departure from the supplier's port" },
  { key: "est_arrival_date", label: "Est. Arrival Date", type: "date", w: 125, ex: "2027-01-05", desc: "Expected arrival in India" },
  { key: "boe_no", label: "BOE No", type: "text", id: true, w: 100, ex: "", desc: "Bill of Entry number" },
  { key: "boe_date", label: "BOE Date", type: "date", w: 115, ex: "", desc: "Bill of Entry date" },
  { key: "inward_date", label: "Inward Date", type: "date", w: 115, ex: "", desc: "Date received in the warehouse" },
].map((f) => ({ ...f, group: "shipment" }));

export const KINDS = {
  sheet: {
    key: "sheet",
    label: "Import Orders",
    noun: "row",
    templateFile: "import_orders_template.xlsx",
    exportPrefix: "import_orders",
    headerKeys: ["order_number", "sku"], // a header row must name these
    keyLabel: "Order Number + SKU (+ Shipment Id)",
    fields: [...ORDER, ...SHIPMENT],
    calc: [
      { key: "order_value", label: "Order Value ($)", type: "num", w: 110, desc: "Order qty × rate" },
      { key: "line_dispatched", label: "SKU Dispatched", type: "num", w: 110, desc: "Total shipped so far for this order + SKU, across all its shipments" },
      { key: "pending_qty", label: "SKU Pending", type: "num", w: 100, desc: "Order qty − SKU dispatched" },
    ],
    notes: [
      "One row per shipment. Put the order columns on every row; leave the shipment columns blank until the goods ship.",
      "A SKU shipped in two parts = two rows with the same Order Number + SKU and different Shipment Ids. Its order columns must match on both rows.",
      "Re-uploading a row that exists UPDATES it; a new one is ADDED. Rows not in the file are never deleted.",
      "A blank cell keeps the saved value. To clear a value, clear it in the dashboard grid.",
      "Dates: DD-MM-YYYY, YYYY-MM-DD or an Excel date.",
      "Re-uploading an export: keep the id columns at the end. To add a new shipment, add a new row with those id columns blank.",
    ],
  },
};

// Extra columns at the end of an export, so the file can be edited and uploaded back.
export const EXPORT_EXTRA = ["order_row_id", "order_updated_at", "shipment_row_id", "shipment_updated_at"];

// Header text → field key. Case, spaces, underscores, "*" and "(mandatory)" are ignored, and the
// field key itself is accepted too ("order_number").
export const normHead = (h) => String(h ?? "").toLowerCase().replace(/\*/g, "").replace(/\((mandatory|optional|required)\)/g, "").replace(/[^a-z0-9$]+/g, " ").trim();
export function headerMap(kind) {
  const m = new Map();
  for (const f of KINDS[kind].fields) { m.set(normHead(f.label), f.key); m.set(normHead(f.key), f.key); }
  for (const x of EXPORT_EXTRA) m.set(normHead(x), x);
  m.set(normHead("Rate"), "rate_usd"); m.set(normHead("Rate USD"), "rate_usd"); m.set(normHead("Supplier"), "company_name");
  m.set(normHead("Shipment"), "shipment_id");
  return m;
}

// Order numbers pasted into Bulk Search: new lines, commas or tabs; trimmed; repeats removed
// (ignoring case, as the search does).
export function parseOrderList(text) {
  const seen = new Set(), out = [];
  for (const raw of String(text ?? "").split(/[\n\r,\t]+/)) {
    const v = raw.trim();
    if (!v || seen.has(v.toUpperCase())) continue;
    seen.add(v.toUpperCase()); out.push(v);
  }
  return out;
}
