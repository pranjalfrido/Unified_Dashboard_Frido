// Import Orders — columns, labels, drop-downs and templates for the Orders and Shipments tabs.
// The database's field list (import_orders_fields in scripts/sql/import-orders/002) uses the same
// keys; labels here are the upload template's column headers.

export const CHOICES = {
  payment_status: ["Unpaid", "Advance Paid", "Fully Paid"],
  mode: ["Sea", "Air", "Road", "Courier"],
  inco_term: ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"],
  // Units already used in the import purchase data (Tally): keep in step with import_orders_choices('uom').
  uom: ["Piece", "Pair", "Nos", "Pack", "Kg"],
};

// type: text | date | num | int | choice.  id: read as text so leading zeros stay.
// reqNew: required when the row is new.  calc: shown in the grid, never uploaded.
export const KINDS = {
  orders: {
    key: "orders",
    label: "Orders",
    noun: "order line",
    templateFile: "import_orders_template.xlsx",
    exportPrefix: "import_orders",
    keyFields: ["order_number", "sku"],
    fields: [
      { key: "order_number", label: "Order Number", type: "text", id: true, reqNew: true, w: 130, ex: "IMP-2026-014", desc: "Your import order number" },
      { key: "order_date", label: "Order Date", type: "date", reqNew: true, w: 120, ex: "2026-11-02", desc: "Date the order was placed (DD-MM-YYYY or YYYY-MM-DD)" },
      { key: "company_name", label: "Company Name", type: "text", reqNew: true, w: 170, ex: "Ningbo Comfort Co", desc: "Supplier. One order number has one supplier." },
      { key: "po_number", label: "PO Number", type: "text", id: true, w: 110, ex: "0045", desc: "Purchase order number" },
      { key: "pi_number", label: "PI Number", type: "text", id: true, w: 110, ex: "PI-77", desc: "Supplier's proforma invoice number" },
      { key: "sku", label: "SKU", type: "text", id: true, reqNew: true, w: 140, ex: "FR-3DEM-B1", desc: "Must exist in the SKU master" },
      { key: "order_qty", label: "Order Qty", type: "num", reqNew: true, w: 95, ex: "500", desc: "Quantity ordered, above zero" },
      { key: "uom", label: "UOM", type: "choice", reqNew: true, w: 85, ex: "Piece", desc: `One of ${CHOICES.uom.join(", ")}` },
      { key: "rate_usd", label: "Rate ($)", type: "num", reqNew: true, w: 90, ex: "2.40", desc: "Price per unit in USD, zero or more" },
      { key: "inco_term", label: "Inco Term", type: "choice", w: 90, ex: "FOB", desc: CHOICES.inco_term.join(", ") },
      { key: "payment_status", label: "Payment Status", type: "choice", w: 130, ex: "Advance Paid", desc: CHOICES.payment_status.join(", ") },
      { key: "advance_payment_date", label: "Advance Payment Date", type: "date", w: 125, ex: "2026-11-05", desc: "Date the advance was paid" },
      { key: "balance_payment_date", label: "Balance Payment Date", type: "date", w: 125, ex: "", desc: "Date the balance was paid" },
      { key: "readiness_lead_time_days", label: "Readiness Lead Time (days)", type: "int", w: 110, ex: "30", desc: "Days from order date until the goods are ready" },
      { key: "est_readiness_date", label: "Est. Readiness Date", type: "date", w: 125, ex: "", desc: "Leave blank to use order date + lead time. A different date is kept as an override." },
    ],
    calc: [
      { key: "order_value", label: "Order Value ($)", type: "num", w: 110, desc: "Order qty × rate" },
      { key: "dispatched_qty", label: "Dispatched", type: "num", w: 95, desc: "Total of this line's shipments" },
      { key: "pending_qty", label: "Pending Qty", type: "num", w: 95, desc: "Order qty − dispatched" },
    ],
    notes: [
      "One row = one SKU on one order. Order Number + SKU identifies the row.",
      "Re-uploading a row that exists UPDATES it; a new Order Number + SKU is ADDED. Rows not in the file are never deleted.",
      "A blank cell keeps the saved value. To clear a value, clear it in the dashboard grid.",
      "Est. Readiness Date: leave blank to use Order Date + Readiness Lead Time. Type a different date only to override it.",
      "Dates: DD-MM-YYYY, YYYY-MM-DD or an Excel date.",
      "Re-uploading an export: keep row_id and last_updated_at. row_id lets you correct an Order Number or SKU.",
    ],
  },
  shipments: {
    key: "shipments",
    label: "Shipments",
    noun: "shipment line",
    templateFile: "import_shipments_template.xlsx",
    exportPrefix: "import_shipments",
    keyFields: ["order_number", "sku", "batch", "shipment_id"],
    fields: [
      { key: "order_number", label: "Order Number", type: "text", id: true, reqNew: true, w: 130, ex: "IMP-2026-014", desc: "Must already be on the Orders tab with this SKU" },
      { key: "sku", label: "SKU", type: "text", id: true, reqNew: true, w: 140, ex: "FR-3DEM-B1", desc: "Must already be on the Orders tab with this order number" },
      { key: "batch", label: "Batch", type: "text", id: true, w: 90, ex: "B1", desc: "Optional. Use it when one shipment carries the SKU in more than one batch." },
      { key: "shipment_id", label: "Shipment Id", type: "text", id: true, reqNew: true, w: 120, ex: "SH-0091", desc: "Container, AWB or your shipment reference" },
      { key: "dispatched_qty", label: "Dispatched Qty", type: "num", reqNew: true, w: 110, ex: "200", desc: "Quantity in this shipment, above zero" },
      { key: "mode", label: "Mode", type: "choice", w: 90, ex: "Sea", desc: CHOICES.mode.join(", ") },
      { key: "est_departure_date", label: "Est. Departure Date", type: "date", w: 125, ex: "2026-12-10", desc: "Expected departure from the supplier's port" },
      { key: "est_arrival_date", label: "Est. Arrival Date", type: "date", w: 125, ex: "2027-01-05", desc: "Expected arrival in India" },
      { key: "boe_no", label: "BOE No", type: "text", id: true, w: 110, ex: "", desc: "Bill of Entry number" },
      { key: "boe_date", label: "BOE Date", type: "date", w: 110, ex: "", desc: "Bill of Entry date" },
      { key: "inward_date", label: "Inward Date", type: "date", w: 110, ex: "", desc: "Date received in the warehouse" },
    ],
    calc: [
      { key: "company_name", label: "Supplier", type: "text", w: 150, desc: "From the order line" },
      { key: "order_qty", label: "Order Qty", type: "num", w: 90, desc: "From the order line" },
    ],
    notes: [
      "One row = one SKU in one batch of one shipment. Order Number + SKU + Batch + Shipment Id identifies the row.",
      "The Order Number + SKU must already be on the Orders tab.",
      "Re-uploading a row that exists UPDATES it; a new one is ADDED. Rows not in the file are never deleted.",
      "A blank cell keeps the saved value. To clear a value, clear it in the dashboard grid.",
      "Dates: DD-MM-YYYY, YYYY-MM-DD or an Excel date.",
      "Re-uploading an export: keep row_id and last_updated_at. row_id lets you correct an Order Number, SKU, Batch or Shipment Id.",
    ],
  },
};

// Extra columns at the end of an export, so the file can be edited and uploaded back.
export const EXPORT_EXTRA = ["row_id", "last_updated_at"];

// Header text → field key. Case, spaces, underscores, "*" and "(mandatory)" are ignored, and the
// field key itself is accepted too ("order_number").
export const normHead = (h) => String(h ?? "").toLowerCase().replace(/\*/g, "").replace(/\((mandatory|optional|required)\)/g, "").replace(/[^a-z0-9$]+/g, " ").trim();
export function headerMap(kind) {
  const m = new Map();
  for (const f of KINDS[kind].fields) { m.set(normHead(f.label), f.key); m.set(normHead(f.key), f.key); }
  for (const x of EXPORT_EXTRA) m.set(normHead(x), x);
  m.set(normHead("Rate"), "rate_usd"); m.set(normHead("Rate USD"), "rate_usd"); m.set(normHead("Supplier"), "company_name");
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
