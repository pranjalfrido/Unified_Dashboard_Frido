// Tracker (read-only): one row per shipment line plus one per pending / closed-short quantity.
// Alert boxes on top (click to filter), filters, totals (order totals count each order line once),
// CSV / Excel export of what is shown, and the Supplier Follow-up export.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Download, Search, Mail } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { trackerRows } from "./api.js";
import { ALERTS, STATUSES, alertCounts, filterRows, orderTotals, supplierFollowUp } from "./tracker.js";
import { exportTable, dmy } from "./files.js";
import { C, chipBtn, th, fmtNum, TONE } from "./ui.js";
import { Chip } from "./Chip.jsx";

const COLS = [
  { label: "Type", key: "kind", value: (r) => (r.kind === "shipment" ? "Shipment" : "Pending") },
  { label: "Supplier", key: "supplier_name" },
  { label: "PI Number", key: "pi_number" },
  { label: "SKU", key: "sku" },
  { label: "Product", key: "product_description" },
  { label: "Priority", key: "priority" },
  { label: "Qty", key: "qty", num: true },
  { label: "UOM", key: "uom" },
  { label: "Status", key: "status", chip: true },
  { label: "Shipment", key: "shipment_id" },
  { label: "Batch", key: "batch" },
  { label: "Mode", key: "mode" },
  { label: "Readiness", key: "readiness_date", date: true },
  { label: "Expected Arrival", key: "expected_arrival", date: true },
  { label: "BOE No.", key: "boe_no" },
  { label: "Inward", key: "inward_date", date: true },
  { label: "Payment", key: "payment_status" },
  { label: "Delay (days)", key: "supplier_delay_days", num: true },
  { label: "Alerts", key: "alerts", value: (r) => (r.alerts || []).map((a) => ALERTS.find((x) => x.key === a)?.label || a).join("; ") },
];
const EXPORT_COLS = COLS.map((c) => (c.date ? { ...c, value: (r) => dmy(r[c.key]) } : c));

export default function TrackerTab({ flash }) {
  const [data, setData] = useState(null);
  const [f, setF] = useState({});
  const load = useCallback(() => {
    trackerRows().then(setData, (e) => { setData({ rows: [] }); flash("error", `Couldn't load the tracker: ${e.message}`); });
  }, [flash]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const counts = useMemo(() => alertCounts(rows), [rows]);
  const shown = useMemo(() => filterRows(rows, f), [rows, f]);
  const tot = useMemo(() => orderTotals(shown), [shown]);
  const opts = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort();
  const set = (k, v) => setF((x) => ({ ...x, [k]: v || undefined }));

  const sel = { fontSize: 12, padding: "5px 6px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1 };
  const followUp = () => {
    const list = supplierFollowUp(rows);
    if (!list.length) { flash("ok", "No overdue or due-soon lines to follow up."); return; }
    exportTable([
      { label: "Supplier", key: "supplier_name" }, { label: "PI Number", key: "pi_number" }, { label: "Supplier Order No.", key: "supplier_order_no" },
      { label: "SKU", key: "sku" }, { label: "Product", key: "product_description" }, { label: "Pending Qty", key: "qty" }, { label: "UOM", key: "uom" },
      { label: "Readiness Date", value: (r) => dmy(r.readiness_date) }, { label: "Days late", key: "supplier_delay_days" }, { label: "Follow-up", key: "follow_up" },
      { label: "Payment", key: "payment_status" },
    ], list, "supplier_follow_up", "xlsx", "follow-up");
  };

  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8, marginBottom: 14 }}>
        {ALERTS.map((a) => {
          const t = TONE[a.tone], on = f.alert === a.key, n = counts[a.key] || 0;
          return (
            <button key={a.key} onClick={() => set("alert", on ? "" : a.key)} aria-pressed={on}
              style={{ textAlign: "left", background: n ? t.bg : C.card, border: `1.5px solid ${on ? C.accent : n ? t.bd : C.border}`, borderRadius: 9, padding: "9px 12px", cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: n ? t.fg : C.t3, fontFamily: "monospace" }}>{data ? n : "…"}</div>
              <div style={{ fontSize: 11.5, color: C.t2, fontWeight: 600 }}>{a.label}</div>
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 10px" }}>
          <Search size={13} style={{ color: C.t3 }} />
          <input value={f.q || ""} onChange={(e) => set("q", e.target.value)} placeholder="PI, shipment, SKU, product, BOE…" aria-label="Search tracker" style={{ border: "none", background: "transparent", fontSize: 12, color: C.t1, width: 220, outline: "none" }} />
        </div>
        <select aria-label="Type" style={sel} value={f.kind || ""} onChange={(e) => set("kind", e.target.value)}><option value="">All rows</option><option value="shipment">Shipments</option><option value="pending">Pending at supplier</option></select>
        <select aria-label="Status" style={sel} value={f.status || ""} onChange={(e) => set("status", e.target.value)}><option value="">Any status</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Supplier" style={{ ...sel, maxWidth: 200 }} value={f.supplier || ""} onChange={(e) => set("supplier", e.target.value)}><option value="">Any supplier</option>{opts("supplier_name").map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Mode" style={sel} value={f.mode || ""} onChange={(e) => set("mode", e.target.value)}><option value="">Any mode</option>{opts("mode").map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Payment" style={sel} value={f.payment || ""} onChange={(e) => set("payment", e.target.value)}><option value="">Any payment</option>{opts("payment_status").map((s) => <option key={s}>{s}</option>)}</select>
        <select aria-label="Priority" style={sel} value={f.priority || ""} onChange={(e) => set("priority", e.target.value)}><option value="">Any priority</option>{opts("priority").map((s) => <option key={s}>{s}</option>)}</select>
        <label style={{ fontSize: 11.5, color: C.t3 }}>From <input type="date" style={sel} value={f.from || ""} onChange={(e) => set("from", e.target.value)} /></label>
        <label style={{ fontSize: 11.5, color: C.t3 }}>To <input type="date" style={sel} value={f.to || ""} onChange={(e) => set("to", e.target.value)} /></label>
        {Object.values(f).some(Boolean) && <button style={chipBtn} onClick={() => setF({})}>Clear filters</button>}
        <span style={{ flex: 1 }} />
        <button style={chipBtn} onClick={() => { setData(null); load(); }}><RefreshCw size={13} /> Reload</button>
        <button style={chipBtn} disabled={!shown.length} onClick={() => exportTable(EXPORT_COLS, shown, "import_tracker", "csv", "tracker")}><Download size={13} /> CSV</button>
        <button style={chipBtn} disabled={!shown.length} onClick={() => exportTable(EXPORT_COLS, shown, "import_tracker", "xlsx", "tracker")}><Download size={13} /> Excel</button>
        <button style={chipBtn} disabled={!rows.length} onClick={followUp}><Mail size={13} /> Supplier Follow-up</button>
      </div>
      <div style={{ fontSize: 11, color: C.t3, marginBottom: 8 }}>Dates filter on expected arrival for shipments and on readiness for pending rows.</div>

      {data && (
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, color: C.t2, marginBottom: 10, fontFamily: "monospace" }}>
          <span>{shown.length} rows</span>
          <span>Order lines {fmtNum(tot.lines, 0)}</span>
          <span>Ordered {fmtNum(tot.ordered, 0)}</span>
          <span>Order value ${fmtNum(tot.value, 0)}</span>
          <span>Shipped {fmtNum(tot.shipped, 0)}</span>
          <span>In transit {fmtNum(tot.inTransit, 0)}</span>
          <span>Pending {fmtNum(tot.pending, 0)}</span>
          <span>Closed short {fmtNum(tot.closedShort, 0)}</span>
          <span>Not on an order {fmtNum(tot.notOnOrder, 0)}</span>
        </div>
      )}

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "60vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>{COLS.map((c) => <th key={c.label} style={th(c.num ? "right" : "left")}>{c.label}</th>)}</tr></thead>
          <tbody>
            {!data && <tr><td colSpan={COLS.length} style={{ padding: 24 }}><LoadingLine rows={4} label="Loading">Loading…</LoadingLine></td></tr>}
            {data && !shown.length && <tr><td colSpan={COLS.length} style={{ padding: 24, textAlign: "center", color: C.t3 }}>{rows.length ? "No rows match the filters." : "Nothing to track yet. Upload orders and shipments first."}</td></tr>}
            {shown.slice(0, 1000).map((r) => (
              <tr key={`${r.kind}-${r.row_key}`}>
                {COLS.map((c) => {
                  const v = r[c.key];
                  let body = c.value && c.key === "alerts"
                    ? (r.alerts || []).map((a) => { const d = ALERTS.find((x) => x.key === a); const t = TONE[d?.tone || "grey"]; return <span key={a} style={{ display: "inline-block", fontSize: 10.5, padding: "1px 6px", margin: "0 3px 2px 0", borderRadius: 10, background: t.bg, color: t.fg, border: `1px solid ${t.bd}` }}>{d?.label || a}</span>; })
                    : c.value ? c.value(r) : c.chip ? <Chip value={v} /> : c.date ? dmy(v) : c.num ? fmtNum(v) : v;
                  if (c.key === "readiness_date" && r.readiness_calculated && v) body = <span style={{ color: C.t3, fontStyle: "italic" }} title="Calculated from order date + lead time">{dmy(v)}</span>;
                  return <td key={c.label} style={{ padding: "6px 10px", borderBottom: "1px solid #F0ECE3", textAlign: c.num ? "right" : "left", fontFamily: c.num ? "monospace" : undefined, whiteSpace: c.key === "product_description" || c.key === "alerts" ? "normal" : "nowrap", minWidth: c.key === "product_description" ? 220 : c.key === "alerts" ? 160 : undefined, maxWidth: c.key === "product_description" ? 300 : undefined }}>{body}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > 1000 && <div style={{ fontSize: 12, color: C.t3, marginTop: 6 }}>Showing the first 1,000 rows — the export has all {shown.length}.</div>}
    </>
  );
}
