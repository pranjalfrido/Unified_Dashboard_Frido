// Tracker tab (read-only): one row per shipment plus one per undispatched remainder, with status,
// an alerts panel (click to filter), filters and CSV / Excel export. Order qty and value totals
// count each order line once, so split shipments never double count.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Download, X } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { trackerRows } from "./api.js";
import { CHOICES } from "./schema.js";
import { ALERTS, STATUSES, DATE_FIELDS, alertCounts, filterRows, totals, suppliers } from "./tracker.js";
import { exportTable } from "./files.js";
import { C, ghostBtn, primaryBtn, chipBtn, disabled, th, fmtNum, STATUS_TONE, banner } from "./ui.js";

const SHOW = 1000; // rows drawn; filters and exports cover all

const COLUMNS = [
  { key: "status", label: "Status" },
  { key: "order_number", label: "Order Number" },
  { key: "order_date", label: "Order Date", date: true },
  { key: "company_name", label: "Supplier" },
  { key: "po_number", label: "PO Number" },
  { key: "pi_number", label: "PI Number" },
  { key: "sku", label: "SKU" },
  { key: "uom", label: "UOM" },
  { key: "order_qty", label: "Order Qty", num: true },
  { key: "rate_usd", label: "Rate ($)", num: true },
  { key: "order_value", label: "Order Value ($)", num: true },
  { key: "shipment_id", label: "Shipment Id", value: (r) => (r.kind === "pending" ? "Not dispatched" : r.shipment_id) },
  { key: "batch", label: "Batch" },
  { key: "qty", label: "Qty (this row)", num: true },
  { key: "mode", label: "Mode" },
  { key: "est_readiness_date", label: "Est. Readiness", date: true },
  { key: "est_departure_date", label: "Est. Departure", date: true },
  { key: "est_arrival_date", label: "Est. Arrival", date: true },
  { key: "boe_no", label: "BOE No" },
  { key: "boe_date", label: "BOE Date", date: true },
  { key: "inward_date", label: "Inward Date", date: true },
  { key: "pending_qty", label: "Line Pending Qty", num: true },
  { key: "payment_status", label: "Payment Status" },
  { key: "inco_term", label: "Inco Term" },
  { key: "advance_payment_date", label: "Advance Paid", date: true },
  { key: "balance_payment_date", label: "Balance Paid", date: true },
];

const dmy = (v) => (/^d{4}-d{2}-d{2}$/.test(v ?? "") ? `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}` : v ?? "");

const BLANK = { order: "", supplier: "", sku: "", status: "", mode: "", dateField: "order_date", from: "", to: "", alert: "" };

export default function TrackerTab({ flash }) {
  const [data, setData] = useState(null);
  const [f, setF] = useState(BLANK);
  const [alertsOpen, setAlertsOpen] = useState(true);

  const fetchData = useCallback(() => trackerRows().then(setData, (e) => { setData({ rows: [], today: "" }); flash("error", `Couldn't load the tracker: ${e.message}`); }), [flash]);
  const load = () => { setData(null); fetchData(); };
  useEffect(() => { fetchData(); }, [fetchData]);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const today = data?.today ?? "";
  const counts = useMemo(() => alertCounts(rows, today), [rows, today]);
  const list = useMemo(() => filterRows(rows, f, today), [rows, f, today]);
  const t = useMemo(() => totals(list), [list]);
  const supplierList = useMemo(() => suppliers(rows), [rows]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const filtered = Object.entries(f).some(([k, v]) => v && v !== BLANK[k]);
  const totalAlerts = Object.values(counts).reduce((a, b) => a + b, 0);
  const input = { fontSize: 12, padding: "6px 8px", border: `1px solid ${C.border}`, borderRadius: 7, background: C.card, color: C.t1, fontFamily: "inherit" };

  return (
    <>
      {/* Alerts — styled like the ledger's upload-gaps panel */}
      {data && (
        <div style={{ marginBottom: 12, border: `1px solid ${totalAlerts ? "#FDE68A" : "#BBF7D0"}`, borderRadius: 10, background: totalAlerts ? "#FFFBEB" : "#F0FDF4", overflow: "hidden" }}>
          <button onClick={() => setAlertsOpen((o) => !o)}
            style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "9px 12px", border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, color: totalAlerts ? "#92400E" : C.green, textAlign: "left" }}>
            <span style={{ fontWeight: 700 }}>{totalAlerts ? `${totalAlerts} alert${totalAlerts === 1 ? "" : "s"}` : "No alerts"}</span>
            <span style={{ fontWeight: 500, opacity: 0.85 }}>— {ALERTS.map((a) => `${a.label} ${counts[a.key]}`).join(" · ")}</span>
            <span style={{ marginLeft: "auto", fontSize: 10, opacity: 0.7 }}>{alertsOpen ? "▲" : "▼"}</span>
          </button>
          {alertsOpen && (
            <div style={{ display: "flex", gap: 8, padding: "0 12px 12px", flexWrap: "wrap" }}>
              {ALERTS.map((a) => {
                const on = f.alert === a.key, n = counts[a.key];
                return (
                  <button key={a.key} onClick={() => setF((x) => ({ ...x, alert: on ? "" : a.key }))} aria-pressed={on} title={a.hint}
                    style={{ textAlign: "left", cursor: "pointer", fontFamily: "inherit", padding: "8px 12px", borderRadius: 8, minWidth: 190,
                      border: `1.5px solid ${on ? "#B45309" : n ? "#FDE68A" : C.border}`, background: on ? "#FEF3C7" : C.card }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: n ? "#B45309" : C.t3, fontVariantNumeric: "tabular-nums" }}>{n}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>{a.label}</div>
                    <div style={{ fontSize: 11, color: C.t3 }}>{a.hint}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input value={f.order} onChange={set("order")} placeholder="Order / PO / PI number" aria-label="Order number" style={{ ...input, width: 170 }} />
        <select value={f.supplier} onChange={set("supplier")} aria-label="Supplier" style={input}><option value="">All suppliers</option>{supplierList.map((s) => <option key={s}>{s}</option>)}</select>
        <input value={f.sku} onChange={set("sku")} placeholder="SKU" aria-label="SKU" style={{ ...input, width: 120 }} />
        <select value={f.status} onChange={set("status")} aria-label="Status" style={input}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={f.mode} onChange={set("mode")} aria-label="Mode" style={input}><option value="">All modes</option>{CHOICES.mode.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={f.dateField} onChange={set("dateField")} aria-label="Date to filter on" style={input}>{DATE_FIELDS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>
        <input type="date" value={f.from} onChange={set("from")} aria-label="From" style={input} />
        <span style={{ fontSize: 12, color: C.t3 }}>to</span>
        <input type="date" value={f.to} onChange={set("to")} aria-label="To" style={input} />
        {filtered && <button style={{ ...ghostBtn, padding: "5px 9px" }} onClick={() => setF(BLANK)}><X size={12} /> Clear</button>}
      </div>

      {f.alert && <div style={banner("warn")}>Showing <b>{ALERTS.find((a) => a.key === f.alert).label}</b> only. <button onClick={() => setF((x) => ({ ...x, alert: "" }))} style={{ ...ghostBtn, padding: "1px 8px", marginLeft: 8, display: "inline-flex" }}><X size={12} /> Show all</button></div>}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: C.t3, fontFamily: "monospace", flex: 1 }}>
          {data ? `${t.rows.toLocaleString("en-IN")} rows · ${t.lines.toLocaleString("en-IN")} order lines · order qty ${fmtNum(t.orderQty, 3)} · order value $${fmtNum(t.orderValue)}${filtered ? " (filtered)" : ""}` : "loading…"}
        </div>
        <button style={chipBtn} onClick={load}><RefreshCw size={13} /> Reload</button>
        <button style={disabled(ghostBtn, !list.length)} disabled={!list.length} onClick={() => exportTable(COLUMNS, list, "import_orders_tracker", "csv")}><Download size={13} /> CSV</button>
        <button style={disabled(primaryBtn, !list.length)} disabled={!list.length} onClick={() => exportTable(COLUMNS, list, "import_orders_tracker", "xlsx")}><Download size={13} /> Excel</button>
      </div>

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "62vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>{COLUMNS.map((c, i) => <th key={c.key} style={th(c.num ? "right" : "left", { zIndex: i === 0 ? 3 : 2, left: i === 0 ? 0 : undefined })}>{c.label}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={COLUMNS.length} style={{ padding: "32px 16px" }}><LoadingLine rows={4} label="Loading the tracker">Loading…</LoadingLine></td></tr>}
            {data && list.length === 0 && <tr><td colSpan={COLUMNS.length} style={{ padding: "32px 16px", textAlign: "center", color: C.t3 }}>{rows.length ? "No rows match these filters." : "No import orders yet. Add them on the Orders tab."}</td></tr>}
            {list.slice(0, SHOW).map((r) => (
              <tr key={r.kind === "pending" ? `p-${r.line_id}` : r.shipment_row_id} style={{ background: r.kind === "pending" ? "#FAFAF7" : undefined }}>
                {COLUMNS.map((c, i) => {
                  const v = c.value ? c.value(r) : r[c.key];
                  const tone = c.key === "status" ? STATUS_TONE[v] : null;
                  return (
                    <td key={c.key} style={{ padding: "8px 12px", borderBottom: "1px solid #F0ECE3", whiteSpace: "nowrap", textAlign: c.num ? "right" : "left",
                      fontFamily: c.num ? "monospace" : "inherit", color: r.kind === "pending" && c.key === "shipment_id" ? C.t3 : C.t1,
                      position: i === 0 ? "sticky" : undefined, left: i === 0 ? 0 : undefined, zIndex: i === 0 ? 1 : undefined, background: i === 0 ? C.card : undefined }}>
                      {tone ? <span style={{ background: tone.bg, color: tone.fg, fontWeight: 700, fontSize: 11, padding: "2px 8px", borderRadius: 10 }}>{v}</span> : c.num ? fmtNum(v, 3) : c.date ? dmy(v) : v ?? ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {list.length > SHOW && <div style={{ padding: "8px 12px", fontSize: 12, color: C.t3 }}>Showing the first {SHOW.toLocaleString("en-IN")} of {list.length.toLocaleString("en-IN")} rows. Filter or export for the rest.</div>}
      </div>
      <p style={{ fontSize: 11.5, color: C.t3, marginTop: 12, lineHeight: 1.6 }}>
        One row per shipment, plus a <span style={{ background: "#FAFAF7", padding: "0 4px", border: `1px solid ${C.border}`, borderRadius: 3 }}>Not dispatched</span> row for any quantity not shipped yet.
        Status: inward date → Inwarded; BOE date → BOE Filed; departure after today → Dispatch Planned; otherwise In Transit. Not dispatched: readiness date today or earlier → Ready, else Ordered.
        Order qty and value totals count each order line once. Dates compare with today in IST ({dmy(today) || "…"}).
      </p>
    </>
  );
}
