// Tracker and Incoming Stock helpers: alert definitions, filters, order totals, the incoming-stock
// pivot and the Supplier Follow-up rows. Rows come from import_orders_tracker() (one per shipment
// line, plus one per pending or closed-short quantity); the database sets each row's alerts.

export const ALERTS = [
  { key: "no_arrival", label: "In transit with no arrival date", tone: "red" },
  { key: "arrived_no_boe", label: "Arrival date passed, no BOE", tone: "red" },
  { key: "boe_not_inwarded", label: "BOE filed, not inwarded", tone: "amber" },
  { key: "overdue", label: "Readiness overdue", tone: "red" },
  { key: "due_soon", label: "Readiness due in 7 days", tone: "amber" },
  { key: "ready_not_shipped", label: "Ready, not shipped", tone: "amber" },
  { key: "ready_unpaid", label: "Ready, balance not paid", tone: "amber" },
  { key: "closed_short", label: "Closed short (never shipped)", tone: "grey" },
  { key: "needs_linking", label: "Shipment lines needing linking", tone: "amber" },
  { key: "missing_info", label: "Missing information", tone: "grey" },
];

export const STATUSES = ["Under Production", "Readiness Overdue", "Ready", "Hold", "Closed", "Cancelled", "In Transit", "Arrived", "BOE Filed", "Inwarded"];

export const alertCounts = (rows) => {
  const c = Object.fromEntries(ALERTS.map((a) => [a.key, 0]));
  for (const r of rows) for (const a of r.alerts || []) c[a] = (c[a] ?? 0) + 1;
  return c;
};

// filters: { q, alert, status, supplier, mode, payment, priority, kind, from, to } (dates on expected
// arrival for shipment rows, readiness for pending rows)
export function filterRows(rows, f) {
  const q = (f.q || "").trim().toUpperCase();
  return rows.filter((r) => {
    if (f.alert && !(r.alerts || []).includes(f.alert)) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.supplier && r.supplier_name !== f.supplier) return false;
    if (f.mode && r.mode !== f.mode) return false;
    if (f.payment && (r.payment_status || "—") !== f.payment) return false;
    if (f.priority && r.priority !== f.priority) return false;
    if (f.kind && r.kind !== f.kind) return false;
    const d = r.kind === "shipment" ? r.expected_arrival : r.readiness_date;
    if (f.from && (!d || d < f.from)) return false;
    if (f.to && (!d || d > f.to)) return false;
    if (q) {
      const hay = [r.pi_number, r.shipment_id, r.sku, r.product_description, r.supplier_name, r.boe_no].join(" ").toUpperCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// Order totals from order lines only (a line shipped in parts is on several rows: counted once).
export function orderTotals(rows) {
  const seen = new Map();
  for (const r of rows) if (r.order_line_id && !seen.has(r.order_line_id)) seen.set(r.order_line_id, r);
  const sum = (k) => [...seen.values()].reduce((s, r) => s + (Number(r[k]) || 0), 0);
  return {
    lines: seen.size, ordered: sum("order_qty"), value: sum("order_value"), shipped: sum("shipped_qty"),
    inTransit: sum("in_transit_qty"), pending: sum("pending_qty"), closedShort: sum("closed_short_qty"),
    notOnOrder: rows.filter((r) => r.kind === "shipment" && !r.order_line_id).reduce((s, r) => s + (Number(r.qty) || 0), 0),
  };
}

const monthKey = (iso) => iso.slice(0, 7);
export const monthLabel = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

// Incoming Stock: one row per SKU (or description when there is no SKU yet). In Transit = shipment
// lines not inwarded, by expected-arrival month ("Date not known" when there is none), including
// items not on an order (cancelled shipments are left out). Pending = order qty not shipped yet on Open lines (Hold, Closed and
// Cancelled lines are left out).
export function incomingStock(rows) {
  const items = new Map();
  const months = new Set();
  const get = (r) => {
    const k = r.sku || `— ${r.product_description || "no description"}`;
    if (!items.has(k)) items.set(k, { item: k, sku: r.sku, description: r.product_description, byMonth: {}, unknown: 0, inTransit: 0, pending: 0, suppliers: new Set() });
    const it = items.get(k);
    if (r.supplier_name) it.suppliers.add(r.supplier_name);
    return it;
  };
  for (const r of rows) {
    const qty = Number(r.qty) || 0;
    if (!qty) continue;
    if (r.kind === "shipment" && r.status !== "Inwarded" && r.status !== "Cancelled") {
      const it = get(r);
      if (r.expected_arrival) { const m = monthKey(r.expected_arrival); months.add(m); it.byMonth[m] = (it.byMonth[m] ?? 0) + qty; }
      else it.unknown += qty;
      it.inTransit += qty;
    } else if (r.kind === "pending" && ["Under Production", "Readiness Overdue", "Ready"].includes(r.status)) {
      get(r).pending += qty;
    }
  }
  const list = [...items.values()].filter((i) => i.inTransit || i.pending).map((i) => ({ ...i, suppliers: [...i.suppliers].join(", ") }));
  list.sort((a, b) => b.inTransit + b.pending - (a.inTransit + a.pending));
  return { months: [...months].sort(), items: list };
}

// Supplier Follow-up: overdue and due-soon pending lines, grouped by supplier.
export function supplierFollowUp(rows) {
  return rows
    .filter((r) => r.kind === "pending" && (r.alerts.includes("overdue") || r.alerts.includes("due_soon")))
    .map((r) => ({ ...r, follow_up: r.alerts.includes("overdue") ? "Overdue" : "Due in 7 days" }))
    .sort((a, b) => (a.supplier_name || "").localeCompare(b.supplier_name || "") || (a.readiness_date || "").localeCompare(b.readiness_date || ""));
}
