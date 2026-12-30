// Tracker tab: filters, alerts and totals over the rows from import_orders_tracker().
// Rows: one per shipment (kind 'shipment') plus one per undispatched remainder (kind 'pending'),
// each carrying its order line's columns and line_id.

export const STATUSES = ["Ordered", "Ready", "Dispatch Planned", "In Transit", "BOE Filed", "Inwarded"];

export const DATE_FIELDS = [
  { key: "order_date", label: "Order date" },
  { key: "est_readiness_date", label: "Est. readiness" },
  { key: "est_departure_date", label: "Est. departure" },
  { key: "est_arrival_date", label: "Est. arrival" },
  { key: "inward_date", label: "Inward date" },
];

// Alerts: each is a filter the table can apply. `today` is YYYY-MM-DD (IST, from the database).
export const ALERTS = [
  {
    key: "readiness_overdue",
    label: "Readiness overdue",
    hint: "Undispatched quantity whose readiness date has passed",
    test: (r, today) => r.kind === "pending" && !!r.est_readiness_date && r.est_readiness_date < today,
  },
  {
    key: "arrival_no_boe",
    label: "Arrived, no BOE",
    hint: "Arrival date has passed and no BOE is recorded",
    test: (r, today) => r.kind === "shipment" && !!r.est_arrival_date && r.est_arrival_date < today && !r.boe_no && !r.boe_date && !r.inward_date,
  },
  {
    key: "boe_not_inwarded",
    label: "BOE filed, not inwarded",
    hint: "BOE date is set and there is no inward date",
    test: (r) => r.kind === "shipment" && !!r.boe_date && !r.inward_date,
  },
];

export function alertCounts(rows, today) {
  return Object.fromEntries(ALERTS.map((a) => [a.key, rows.filter((r) => a.test(r, today)).length]));
}

const has = (v, q) => String(v ?? "").toLowerCase().includes(q);

// filters: { order, supplier, sku, status, mode, dateField, from, to, alert }
export function filterRows(rows, f = {}, today = "") {
  const order = (f.order || "").trim().toLowerCase();
  const sku = (f.sku || "").trim().toLowerCase();
  const alert = f.alert ? ALERTS.find((a) => a.key === f.alert) : null;
  const df = f.dateField || "order_date";
  return rows.filter((r) =>
    (!order || has(r.order_number, order) || has(r.po_number, order) || has(r.pi_number, order)) &&
    (!f.supplier || r.company_name === f.supplier) &&
    (!sku || has(r.sku, sku)) &&
    (!f.status || r.status === f.status) &&
    (!f.mode || r.mode === f.mode) &&
    (!f.from || (r[df] && r[df] >= f.from)) &&
    (!f.to || (r[df] && r[df] <= f.to)) &&
    (!alert || alert.test(r, today)));
}

// Order qty and value come from distinct order lines, so a line split over several shipments is
// counted once. Row qty (shipped or pending) is summed per row.
export function totals(rows) {
  const lines = new Map();
  let qty = 0;
  for (const r of rows) { lines.set(r.line_id, r); qty += Number(r.qty) || 0; }
  let orderQty = 0, orderValue = 0;
  for (const r of lines.values()) { orderQty += Number(r.order_qty) || 0; orderValue += Number(r.order_value) || 0; }
  return { rows: rows.length, lines: lines.size, orderQty, orderValue, qty };
}

export const suppliers = (rows) => [...new Set(rows.map((r) => r.company_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
