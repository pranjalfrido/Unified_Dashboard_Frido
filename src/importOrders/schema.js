// Import Orders: the two upload files (PIs, Shipments), their columns, and the header names of
// the import team's old files. Must match import_orders_spec() in
// scripts/sql/import-orders/005_import_orders_pi.sql.
//
// Files come in two shapes, both read into the same rows (parse.js):
//   - the new templates: one tab per PI / per shipment, its details once on top, products below;
//   - the team's current sheets and bulk edit exports: one row per product, the PI's / shipment's
//     details repeated on each row.
//
// type: text · upper (text in capitals) · digits (only the digits are kept: "ORDER NO. 9" → 9) ·
//       num · int · date · choice · bool
// group: which part of the data the column belongs to (order / line, or shipment / boe / line). The
//        order (PI) and shipment columns are stored once and shown on every line. A shipment can carry
//        several PIs and suppliers, so supplier, PI, batch and invoice belong to the line.

export const CHOICES = {
  inco_term: ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"],
  payment_status: ["Unpaid", "Sent for Payment", "Advance Paid", "Fully Paid", "Paid - type not stated"],
  priority: ["Normal", "Important"],
  pi_state: ["Open", "Hold", "Closed", "Cancelled"],
  mode: ["Sea", "Air", "Road", "Courier"],
  uom: ["NOS", "PAIRS", "SET", "BOX"],
};

const f = (key, label, type, group, extra = {}) => ({ key, label, type, group, ...extra });

const ORDER_FIELDS = [
  f("pi_number", "PI Number", "text", "order", { req: true, w: 150, aliases: ["PI No", "PI", "Proforma Invoice"], desc: "The supplier's PI (order confirmation). One PI can have many lines." }),
  f("supplier_order_no", "Order No.", "digits", "order", { w: 80, aliases: ["Order Number"], desc: "The running order count for this supplier. Only the digits are kept." }),
  f("order_date", "Order Date", "date", "order", { w: 130 }),
  f("supplier_name", "Company Name", "text", "order", { req: true, w: 220, aliases: ["Supplier", "Supplier Name", "Vendor", "Vendor Name"], desc: "The supplier. Different spellings of one supplier are matched." }),
  f("po_number", "PO Number", "text", "order", { w: 110, aliases: ["PO No", "PO"] }),
  f("sku", "SKU", "upper", "line", { w: 150, aliases: ["SKU Code"], desc: "Leave as NEW SKU (or blank) when the real SKU is not known yet." }),
  f("product_description", "Product Description", "text", "line", { w: 260, aliases: ["Description", "Product", "Product Name"] }),
  f("order_qty", "Order Qty", "num", "line", { w: 90, aliases: ["Order Quantity", "Quantity", "Qty"] }),
  f("uom", "UOM", "upper", "line", { w: 80, aliases: ["Unit"], choices: "uom" }),
  f("rate_usd", "Rate ($)", "num", "line", { w: 90, aliases: ["Rate", "Rate USD"] }),
  f("inco_term", "Inco Term", "choice", "order", { w: 90, aliases: ["Inco Terms", "Incoterms", "Incoterm"] }),
  f("priority", "Priority", "choice", "line", { w: 100, aliases: ["Category"], desc: "Normal or Important." }),
  f("payment_status", "Payment Status", "choice", "order", { w: 170, aliases: ["Payment"] }),
  f("advance_amount_usd", "Advance Amount ($)", "num", "order", { w: 110, aliases: ["Advance Amount"] }),
  f("advance_payment_date", "Advance Payment Date", "date", "order", { w: 130 }),
  f("balance_amount_usd", "Balance Amount ($)", "num", "order", { w: 110, aliases: ["Balance Amount"] }),
  f("balance_payment_date", "Balance Payment Date", "date", "order", { w: 130 }),
  f("est_readiness_date", "Ready by", "date", "line", { w: 130, aliases: ["Est. Readiness Date", "Readiness Date", "Est Readiness", "Ready by date"], desc: "Optional. Blank = same as the PI's ready-by date." }),
  f("state", "PI State", "choice", "order", { w: 100, choices: "pi_state", desc: "Open, Hold, Closed or Cancelled. Blank keeps the saved state. HOLD in Remarks sets Hold." }),
  f("remarks", "Remarks", "text", "line", { w: 180 }),
  f("line_no", "Line No.", "int", "line", { w: 70, desc: "Leave blank. 2, 3 … only when the same product is on one PI more than once as separate lines." }),
];

const SHIPMENT_FIELDS = [
  f("shipment_id", "Shipment Id", "upper", "shipment", { req: true, w: 110, aliases: ["Shipemnt Id", "Shipment No", "Shipment"] }),
  f("supplier_name", "Company Name", "text", "line", { w: 220, aliases: ["Vendor Name", "Vendor", "Supplier", "Supplier Name"], desc: "The supplier of this line. Blank = the supplier of its PI. One shipment can carry goods of several suppliers." }),
  f("link_pi_number", "PI Number", "text", "line", { w: 150, aliases: ["PI No", "PI"], desc: "Used to find the order line. 'XH20260522-FY8-3' (PI + batch) is understood." }),
  f("batch", "Batch", "digits", "line", { w: 70, aliases: ["Batch No"], desc: "The batch of the PI. Only the digits are kept: BATCH NO. 2 → 2." }),
  f("link_order_no", "Order No.", "digits", "line", { w: 80, aliases: ["Order Number"] }),
  f("sku", "SKU", "upper", "line", { w: 150, aliases: ["SKU Code"] }),
  f("product_description", "Product Description", "text", "line", { w: 240, aliases: ["Description", "Product"] }),
  f("dispatched_qty", "Dispatched Qty", "num", "line", { w: 100, aliases: ["Qty", "Quantity", "Qty shipped", "Shipped Qty", "Qty Dispatched"] }),
  f("uom", "UOM", "upper", "line", { w: 80, aliases: ["Unit"], choices: "uom" }),
  f("rate_usd", "Rate ($)", "num", "line", { w: 90, aliases: ["Rate", "Rate USD"] }),
  f("mode", "Mode", "choice", "shipment", { w: 90 }),
  f("est_departure_date", "Est. Departure Date", "date", "shipment", { w: 130, aliases: ["ETD"] }),
  f("actual_departure_date", "Actual Departure Date", "date", "shipment", { w: 130, aliases: ["Actual ETD"] }),
  f("est_arrival_date", "Est. Arrival Date", "date", "shipment", { w: 130, aliases: ["ETA"] }),
  f("actual_arrival_date", "Actual Arrival Date", "date", "shipment", { w: 130, aliases: ["Actual ETA"] }),
  f("mbl_no", "MBL No", "text", "shipment", { w: 130, aliases: ["MBL"] }),
  f("hbl_no", "HBL No", "text", "shipment", { w: 130, aliases: ["HBL"] }),
  f("supplier_invoice_no", "Invoice No", "text", "line", { w: 140, aliases: ["Supplier Invoice No", "Invoice Number"] }),
  f("boe_no", "BOE No", "text", "boe", { w: 100, desc: "One BOE for the whole shipment, or one per supplier. Several BOEs are added in the shipment editor." }),
  f("boe_date", "BOE Date", "date", "boe", { w: 130 }),
  f("inward_date", "Inward Date", "date", "shipment", { w: 130, aliases: ["Factory Arrival Date"] }),
  f("inward_qty", "Inward Qty", "num", "line", { w: 90 }),
  f("forwarder", "Forwarder", "upper", "shipment", { w: 120 }),
  f("cha", "CHA", "upper", "shipment", { w: 110 }),
  f("warehouse", "Warehouse", "text", "shipment", { w: 140, aliases: ["Wareehouse"] }),
  // Not in the spec's template list, but in the register and kept on the shipment record:
  f("category", "Category", "upper", "line", { w: 110, desc: "ORTHOTICS, MOBILITY, SPARE PARTS, SAMPLE, MOULD …" }),
  f("load_type", "LCL / FCL", "upper", "shipment", { w: 90, aliases: ["Load Type"] }),
  f("port_of_loading", "Port of Loading", "upper", "shipment", { w: 120, aliases: ["POL"] }),
  f("port_of_discharge", "Port of Discharge", "upper", "shipment", { w: 120, aliases: ["POD"] }),
  f("inco_term", "Inco Term", "choice", "shipment", { w: 90, aliases: ["Incoterms", "Inco Terms"] }),
  f("supplier_invoice_date", "Invoice Date", "date", "line", { w: 130 }),
  f("line_no", "Line No.", "int", "line", { w: 70, desc: "Leave blank. 2, 3 … only when the same product of the same PI and batch is in one shipment more than once as separate lines." }),
];

// Old-file columns kept only in legacy_data (never typed into a field). Their presence marks the
// file as an old file (first-time load rules, section 8 of the spec).
const ORDER_LEGACY = ["S no", "Intransit", "Under production", "Total quote", "ETD (departure)", "ETA (arrival)", "Shipment Status"];
// Worked out from shipments, never read from a file (Shipped and Pending are read-only on Orders).
// The old file's Intransit / Under production stay in legacy_data only for the first-load check.
// Columns of the earlier version that are no longer entered (lead time, ready flag, line state).
export const ORDER_RETIRED = ["Lead Time (days)", "Lead Time", "Ready", "Line State"];
export const ORDER_CALC_HEADERS = ["Shipped", "Shipped Qty", "Pending", "Pending Qty", "In Transit", "In Transit Qty", "Intransit",
  "Under production", "Inwarded", "Inwarded Qty", "Closed Short", "Closed Short Qty", "Order Value ($)", "Supplier Delay (days)", "Needs info"];
const SHIPMENT_LEGACY = [
  "Sr. no", "Status", "Invoice Value (USD)", "BL Date", "Inv Value USD", "Inv Value (INR)", "FCY", "Ex. Rate", "Ass. Value",
  "HS Code", "BCD(%)", "SWS", "AIDC", "CHCESS", "IGST", "ADD", "Freight (USD)", "Freight INR", "Insurance (INR)",
  "CHA Bill", "Bill Date", "Amount", "Forwarder Bill", "Transporter", "Transport Bill No", "Date", "AMT",
];

export const KINDS = {
  orders: {
    kind: "orders", label: "PIs", noun: "product", group: "PI", templateFile: "import_pi_template.xlsx", exportPrefix: "import_orders",
    fields: ORDER_FIELDS,
    keyFields: ["pi_number", "sku", "product_description"],
    legacyHeaders: ORDER_LEGACY,
    calc: [
      { key: "order_value", label: "Order Value ($)", type: "num", w: 110 },
      { key: "shipped_qty", label: "Shipped", type: "num", w: 80 },
      { key: "in_transit_qty", label: "In Transit", type: "num", w: 80 },
      { key: "pending_qty", label: "Pending", type: "num", w: 80 },
      { key: "closed_short_qty", label: "Closed Short", type: "num", w: 90 },
    ],
    notes: [
      "New template: one tab per PI. The PI's details once at the top, its products below. Current sheets with one row per product (the PI's columns repeated) also work.",
      "Uploading a row that is already saved updates it. Rows missing from the file are never deleted.",
      "Shipped, Pending and In Transit are worked out from shipments. Such columns in a file are ignored.",
      "A blank cell keeps the saved value. To clear a value, clear it in the dashboard grid.",
      "SKU NEW SKU (or blank) is fine: the line is saved with its description and gets the real SKU later.",
      "Dates: DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD or an Excel date.",
    ],
  },
  shipments: {
    kind: "shipments", label: "Shipments", noun: "shipped product", group: "shipment", templateFile: "import_shipment_template.xlsx", exportPrefix: "import_shipments",
    fields: SHIPMENT_FIELDS,
    keyFields: ["shipment_id", "sku", "product_description"],
    legacyHeaders: SHIPMENT_LEGACY,
    calc: [
      { key: "status", label: "Status", type: "text", w: 110 },
      { key: "link_status", label: "Link", type: "text", w: 110 },
      { key: "linked_pi", label: "Linked PI", type: "text", w: 140 },
      { key: "line_value", label: "Value ($)", type: "num", w: 100 },
    ],
    notes: [
      "New template: one tab per shipment. The shipment's details once at the top, its products below with their PI Number and Batch. Current registers with one row per product also work.",
      "One shipment can carry several PIs, batches and suppliers. Company Name, PI Number and Batch are per row.",
      "PI Number / Order No. are used to link the row to its order line. Rows that cannot be linked are saved as Needs linking.",
      "Spare parts, samples and moulds that are not on any order are fine: mark them Not on an order on the Needs Linking screen.",
      "Uploading a row that is already saved updates it. Rows missing from the file are never deleted. A blank cell keeps the saved value.",
      "Dates: DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD or an Excel date.",
    ],
  },
};

// Export / re-upload: these come after the template columns.
export const EXPORT_EXTRA = ["row_id", "last_updated_at"];

// Headers match ignoring case, spaces, dots, brackets, $ and line breaks.
export const normHead = (h) => String(h ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// normalised header → field key, "~legacy" (old-file-only column), "~ignore", or an export id column.
// savedMaps: [{kind, header_key, field}] remembered from earlier uploads (field '-' = ignore).
export function headerMap(kind, savedMaps = []) {
  const spec = KINDS[kind];
  const m = new Map();
  if (kind === "orders") for (const h of ORDER_CALC_HEADERS) m.set(normHead(h), "~calc");
  for (const h of spec.legacyHeaders) m.set(normHead(h), "~legacy");
  if (kind === "orders") for (const h of ORDER_RETIRED) m.set(normHead(h), "~ignore");
  for (const fl of spec.fields) for (const a of [fl.label, ...(fl.aliases || [])]) m.set(normHead(a), fl.key);
  for (const k of EXPORT_EXTRA) m.set(normHead(k), k);
  for (const s of savedMaps || []) if (s.kind === kind) m.set(s.header_key, s.field === "-" ? "~ignore" : s.field);
  return m;
}

export const fieldOf = (kind, key) => KINDS[kind].fields.find((x) => x.key === key);

// Which file is it? Scores each kind by how many of its columns the top 10 rows name; the columns
// only one kind has (Order Qty / Payment Status vs Shipment Id / Dispatched Qty / MBL) decide.
export function detectKind(aoa, savedMaps = []) {
  const score = {};
  for (const kind of Object.keys(KINDS)) {
    const hm = headerMap(kind, savedMaps);
    let best = 0;
    for (let i = 0; i < Math.min(10, aoa.length); i++) {
      const keys = new Set((aoa[i] || []).map((h) => hm.get(normHead(h))).filter((k) => k && !k.startsWith("~")));
      const own = [...keys].filter((k) => !KINDS[kind === "orders" ? "shipments" : "orders"].fields.some((x) => x.key === k)).length;
      best = Math.max(best, own * 3 + keys.size);
    }
    score[kind] = best;
  }
  return { kind: score.shipments > score.orders ? "shipments" : "orders", score };
}
