// Incoming Stock (read-only): per SKU, quantity in transit by expected-arrival month (plus "Date not
// known") and quantity still pending at the supplier on open lines.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Download, Search } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { trackerRows } from "./api.js";
import { incomingStock, monthLabel } from "./tracker.js";
import { exportTable } from "./files.js";
import { C, chipBtn, th, fmtNum } from "./ui.js";

export default function IncomingStockTab({ flash }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const load = useCallback(() => {
    trackerRows().then((d) => setRows(d.rows), (e) => { setRows([]); flash("error", `Couldn't load incoming stock: ${e.message}`); });
  }, [flash]);
  useEffect(() => { load(); }, [load]);

  const pivot = useMemo(() => incomingStock(rows || []), [rows]);
  const items = useMemo(() => {
    const t = q.trim().toUpperCase();
    return t ? pivot.items.filter((i) => [i.item, i.description, i.suppliers].join(" ").toUpperCase().includes(t)) : pivot.items;
  }, [pivot, q]);
  const cols = [
    { label: "SKU", value: (i) => i.sku || "" }, { label: "Product", key: "description" }, { label: "Suppliers", key: "suppliers" },
    ...pivot.months.map((m) => ({ label: monthLabel(m), value: (i) => i.byMonth[m] || "", num: true })),
    { label: "Date not known", value: (i) => i.unknown || "", num: true },
    { label: "Total in transit", key: "inTransit", num: true },
    { label: "Pending at supplier", key: "pending", num: true },
  ];
  const sum = (fn) => items.reduce((s, i) => s + (Number(fn(i)) || 0), 0);

  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "5px 10px" }}>
          <Search size={13} style={{ color: C.t3 }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU, product or supplier" aria-label="Filter incoming stock" style={{ border: "none", background: "transparent", fontSize: 12, color: C.t1, width: 220, outline: "none" }} />
        </div>
        <span style={{ fontSize: 11.5, color: C.t3, fontFamily: "monospace" }}>{rows ? `${items.length} items` : ""}</span>
        <span style={{ flex: 1 }} />
        <button style={chipBtn} onClick={() => { setRows(null); load(); }}><RefreshCw size={13} /> Reload</button>
        <button style={chipBtn} disabled={!items.length} onClick={() => exportTable(cols, items, "incoming_stock", "csv", "incoming")}><Download size={13} /> CSV</button>
        <button style={chipBtn} disabled={!items.length} onClick={() => exportTable(cols, items, "incoming_stock", "xlsx", "incoming")}><Download size={13} /> Excel</button>
      </div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "66vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>{cols.map((c) => <th key={c.label} style={th(c.num ? "right" : "left")}>{c.label}</th>)}</tr></thead>
          <tbody>
            {!rows && <tr><td colSpan={cols.length} style={{ padding: 24 }}><LoadingLine rows={4} label="Loading">Loading…</LoadingLine></td></tr>}
            {rows && !items.length && <tr><td colSpan={cols.length} style={{ padding: 24, textAlign: "center", color: C.t3 }}>Nothing in transit or pending.</td></tr>}
            {items.map((i) => (
              <tr key={i.item}>
                {cols.map((c) => {
                  const v = c.value ? c.value(i) : i[c.key];
                  return <td key={c.label} style={{ padding: "6px 10px", borderBottom: "1px solid #F0ECE3", textAlign: c.num ? "right" : "left", fontFamily: c.num ? "monospace" : undefined, maxWidth: c.key === "description" ? 280 : 200 }}>{c.num ? fmtNum(v) : v || (c.label === "SKU" ? <span style={{ color: "#92400E" }}>no SKU</span> : "")}</td>;
                })}
              </tr>
            ))}
            {rows && items.length > 0 && (
              <tr style={{ fontWeight: 700, background: "#FAF8F3" }}>
                {cols.map((c, k) => <td key={c.label} style={{ padding: "7px 10px", textAlign: c.num ? "right" : "left", fontFamily: c.num ? "monospace" : undefined, borderTop: `1px solid ${C.border}` }}>{k === 0 ? "Total" : c.num ? fmtNum(sum((i) => (c.value ? c.value(i) : i[c.key]))) : ""}</td>)}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 11.5, color: C.t3, marginTop: 10 }}>In transit = shipment lines not yet inwarded (including items not on an order), by actual or estimated arrival month. Pending = ordered and not shipped on open lines (Hold, Closed and Cancelled left out).</p>
    </>
  );
}
