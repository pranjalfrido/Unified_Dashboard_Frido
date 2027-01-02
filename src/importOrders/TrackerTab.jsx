// Tracker: view only. One row per product of every PI that is not a draft: PI, supplier, product,
// ordered, shipped, pending, shipments, status (Not shipped, Part shipped, Fully shipped, On hold,
// Cancelled, Closed). Search, two filters (status, supplier) and export. No charts, no analysis.
import { useEffect, useMemo, useState } from "react";
import { Search, Download } from "lucide-react";
import { piTracker } from "./api.js";
import { exportTable } from "./files.js";
import { C, ghostBtn, th, fmtNum, input, wrap } from "./ui.js";
import TableBox from "./TableBox.jsx";

const STATUSES = ["Not shipped", "Part shipped", "Fully shipped", "On hold", "Closed", "Cancelled"];
const TONE = {
  "Not shipped": { bg: "#FEF3C7", fg: "#92400E" }, "Part shipped": { bg: "#DBEAFE", fg: "#1E40AF" }, "Fully shipped": { bg: "#DCFCE7", fg: "#166534" },
  "On hold": { bg: "#F3F4F6", fg: "#374151" }, Closed: { bg: "#F3F4F6", fg: "#6B7280" }, Cancelled: { bg: "#F3F4F6", fg: "#6B7280" },
};
const COLS = [
  { label: "PI Number", key: "pi_number" }, { label: "Supplier", key: "supplier_name" }, { label: "SKU", key: "sku" }, { label: "Product", key: "product_description" },
  { label: "Ordered", key: "ordered", num: true }, { label: "Shipped", key: "shipped", num: true }, { label: "Pending", key: "pending", num: true },
  { label: "Shipments", key: "shipments" }, { label: "Status", key: "status" },
];
// Text columns wrap (with a minimum width) so the table fits the page instead of scrolling sideways.
const WRAP = { supplier_name: 120, product_description: 160, shipments: 90 };
const LIMIT = 500;

export default function TrackerTab({ flash, refreshKey }) {
  const [rows, setRows] = useState(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [supplier, setSupplier] = useState("");
  const [limit, setLimit] = useState(LIMIT);

  useEffect(() => {
    let live = true;
    piTracker().then((r) => live && setRows(r.rows || []), (e) => { if (live) { setRows([]); flash("error", `Couldn't load the tracker: ${e.message}`); } });
    return () => { live = false; };
  }, [flash, refreshKey]);

  const suppliers = useMemo(() => [...new Set((rows || []).map((r) => r.supplier_name))].sort(), [rows]);
  const shown = useMemo(() => {
    const q = query.trim().toUpperCase();
    return (rows || []).filter((r) => (!status || r.status === status) && (!supplier || r.supplier_name === supplier)
      && (!q || [r.pi_number, r.supplier_name, r.sku, r.product_description, r.shipments].some((v) => String(v ?? "").toUpperCase().includes(q))));
  }, [rows, query, status, supplier]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, (rows || []).filter((r) => r.status === s && (!supplier || r.supplier_name === supplier)).length])), [rows, supplier]);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative" }}>
          <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: C.t3 }} />
          <input aria-label="Search the tracker" placeholder="PI, supplier, SKU, product, shipment…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...input, paddingLeft: 28, width: 280 }} />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} style={input}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s} ({counts[s] ?? 0})</option>)}
        </select>
        <select aria-label="Supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} style={{ ...input, maxWidth: 260 }}>
          <option value="">All suppliers</option>
          {suppliers.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button style={ghostBtn} disabled={!shown.length} onClick={() => exportTable(COLS, shown, "import_orders_tracker", "xlsx", "tracker")}><Download size={13} /> Export</button>
        <span style={{ fontSize: 12, color: C.t3 }}>{rows ? `${shown.length.toLocaleString("en-IN")} products` : "Loading…"}</span>
      </div>
      <TableBox>
        <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>{COLS.map((c) => <th key={c.key} style={th(c.num ? "right" : "left")}>{c.label}</th>)}</tr></thead>
          <tbody>
            {rows && !shown.length && <tr><td colSpan={COLS.length} style={{ padding: 20, color: C.t3 }}>Nothing here.</td></tr>}
            {shown.slice(0, limit).map((r) => (
              <tr key={r.order_line_id}>
                {COLS.map((c) => {
                  const td = { padding: "7px 8px", borderBottom: "1px solid #F0ECE3", ...(WRAP[c.key] ? { ...wrap, minWidth: WRAP[c.key] } : { whiteSpace: "nowrap" }), textAlign: c.num ? "right" : "left", fontFamily: c.num || c.key === "pi_number" || c.key === "sku" ? "monospace" : "inherit" };
                  if (c.key === "status") { const t = TONE[r.status] ?? TONE.Closed; return <td key={c.key} style={td}><span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: t.bg, color: t.fg }}>{r.status}</span></td>; }
                  return <td key={c.key} style={td}>{c.num ? (r[c.key] == null ? "—" : fmtNum(r[c.key])) : r[c.key] ?? ""}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
      {shown.length > limit && <button style={{ ...ghostBtn, marginTop: 8 }} onClick={() => setLimit((l) => l + LIMIT)}>Show more ({(shown.length - limit).toLocaleString("en-IN")} left)</button>}
    </div>
  );
}
