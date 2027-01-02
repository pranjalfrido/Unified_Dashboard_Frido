// Orders (PI): one row per PI (supplier, products, ordered, shipped, pending, value, payment, ready
// by, SKU alerts). Click a row to see its products. Edit PI, Create shipment, Copy as new PI.
// Top: search, Bulk Search, filter (SKU alerts / drafts / open), Export, New PI.
// SKU alerts are worked out live against the SKU master (they go by themselves once a SKU is added).
import { Fragment, useEffect, useState } from "react";
import { ChevronRight, ChevronDown, Search, ListFilter, Download, Plus, Pencil, Ship, Copy, X } from "lucide-react";
import { piList, searchRows } from "./api.js";
import { exportRows, exportTable, dmy } from "./files.js";
import BulkSearch from "./BulkSearch.jsx";
import { Chip } from "./Chip.jsx";
import { SkuBadge } from "./SkuStatus.jsx";
import { C, ghostBtn, primaryBtn, banner, th, fmtNum, input, wrap } from "./ui.js";
import TableBox from "./TableBox.jsx";

const FILTERS = [["", "All PIs"], ["open", "Open and on hold"], ["sku_alerts", "SKU alerts"], ["draft", "Drafts"]];
const SKU_TEXT = { missing: "Not in SKU master", blank: "SKU not assigned", found: "Found", unknown: "SKU check not available" };

export default function OrdersTab({ flash, refreshKey, onEditPi, onNewPi, onCopyPi, onCreateShipment }) {
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(200);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const [bulk, setBulk] = useState(false);
  const [exp, setExp] = useState(false);

  useEffect(() => { const t = setTimeout(() => setQ(query.trim()), 300); return () => clearTimeout(t); }, [query]);
  // Fetch whenever the search, the list or refreshKey changes; load() refetches on demand.
  const want = JSON.stringify([q, list, filter, limit, refreshKey]);
  const [got, setGot] = useState(null);
  const busy = got !== want;
  useEffect(() => {
    let live = true;
    piList({ query: list ? null : q || null, list, filter: filter || null, limit }).then((d) => { if (live) setData(d); }, (e) => { if (live) flash("error", `Couldn't load the PIs: ${e.message}`); })
      .finally(() => { if (live) setGot(want); });
    return () => { live = false; };
  }, [want, q, list, filter, limit, flash]);

  const toggle = (id) => setOpen((o) => { const x = new Set(o); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const args = { query: list ? null : q || null, list, filter: filter || null };

  const doExport = async (what) => {
    setExp(false);
    try {
      if (what === "bulk") {
        const r = await searchRows("orders", { list, query: list ? null : q || null, limit: null });
        exportRows("orders", r.rows, "xlsx");
        flash("ok", `Exported ${r.rows.length} products with row_id. Edit and upload the file back to update them.`);
        return;
      }
      const r = await piList({ ...args, filter: what === "sku" ? "sku_alerts" : args.filter, limit: null });
      if (what === "sku") {
        const rows = r.rows.flatMap((p) => p.lines.filter((l) => l.sku_status === "missing" || l.sku_status === "blank").map((l) => ({ ...l, pi_number: p.pi_number, supplier_name: p.supplier_name })));
        exportTable([{ label: "PI Number", key: "pi_number" }, { label: "Supplier", key: "supplier_name" }, { label: "SKU", key: "sku" }, { label: "Product", key: "product_description" },
          { label: "SKU check", value: (x) => SKU_TEXT[x.sku_status] }, { label: "Order Qty", key: "order_qty" }], rows, "import_orders_sku_alerts", "xlsx", "sku alerts");
        return;
      }
      exportTable([{ label: "PI Number", key: "pi_number" }, { label: "Supplier", key: "supplier_name" }, { label: "State", key: "state" }, { label: "Order Date", value: (x) => dmy(x.order_date) },
        { label: "Products", key: "products" }, { label: "Ordered", key: "ordered" }, { label: "Shipped", key: "shipped" }, { label: "Pending", key: "pending" },
        { label: "Closed short", key: "closed_short" }, { label: "Value ($)", key: "value" }, { label: "Payment", key: "payment_status" }, { label: "Ready by", value: (x) => dmy(x.ready_by) },
        { label: "SKU alerts", key: "sku_alerts" }, { label: "Shipments", value: (x) => (x.shipment_ids || []).join(", ") }], r.rows, "import_orders_pis", "xlsx", "PIs");
    } catch (e) { flash("error", `Export failed: ${e.message}`); }
  };

  const rows = data?.rows || [];
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative" }}>
          <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: C.t3 }} />
          <input aria-label="Search PIs" placeholder="PI, supplier, SKU, product, shipment…" value={query} disabled={!!list} onChange={(e) => setQuery(e.target.value)} style={{ ...input, paddingLeft: 28, width: 280 }} />
        </div>
        <button style={ghostBtn} onClick={() => setBulk(true)}><ListFilter size={13} /> Bulk Search</button>
        {list && <button style={{ ...ghostBtn, background: "#EAF1EC" }} onClick={() => setList(null)}><X size={12} /> {list.length} values searched</button>}
        <select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} style={input}>
          {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}{v === "sku_alerts" && data?.sku_alert_pis != null && filter !== "sku_alerts" ? ` (${data.sku_alert_pis})` : ""}</option>)}
        </select>
        <div style={{ position: "relative" }}>
          <button style={ghostBtn} onClick={() => setExp((x) => !x)}><Download size={13} /> Export</button>
          {exp && (
            <div style={{ position: "absolute", top: "110%", left: 0, zIndex: 20, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.12)", minWidth: 250 }}>
              {[["pis", "PI list (.xlsx)"], ["sku", "SKU alerts (.xlsx)"], ["bulk", "For bulk edit: one row per product, with row_id (.xlsx)"]].map(([k, l]) => (
                <button key={k} onClick={() => doExport(k)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", background: "transparent", border: "none", fontSize: 12.5, color: C.t1, cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
              ))}
            </div>
          )}
        </div>
        <span style={{ fontSize: 12, color: C.t3 }}>{data ? `${rows.length.toLocaleString("en-IN")} of ${Number(data.total).toLocaleString("en-IN")} PIs` : ""}{busy ? " · loading…" : ""}</span>
        <button style={{ ...primaryBtn, marginLeft: "auto" }} onClick={onNewPi}><Plus size={13} /> New PI</button>
      </div>

      {data && !data.sku_check && <div style={banner("warn")}>SKU check not available: the SKU master could not be read. SKUs are not marked.</div>}
      {data?.sku_alert_pis > 0 && filter !== "sku_alerts" && (
        <div style={banner("warn")}>{data.sku_alert_pis} PI{data.sku_alert_pis === 1 ? " has" : "s have"} products with a SKU not in the SKU master or no SKU. <button onClick={() => setFilter("sku_alerts")} style={{ ...ghostBtn, padding: "1px 8px", display: "inline-flex", marginLeft: 6 }}>Show them</button></div>
      )}
      {data?.not_found?.length > 0 && <div style={banner("warn")}>Not found: {data.not_found.join(", ")}</div>}

      <TableBox>
        <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>
            {["", "PI Number", "Supplier", "State", "Ordered", "Shipped", "Pending", "Value ($)", "Payment", "Ready by", "SKU alerts", ""].map((h, i) => (
              <th key={i} style={th(["Ordered", "Shipped", "Pending", "Value ($)"].includes(h) ? "right" : "left")}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {data && !rows.length && <tr><td colSpan={12} style={{ padding: 20, color: C.t3 }}>No PIs{filter || q || list ? " match" : " yet. Add one with New PI or Upload Excel"}.</td></tr>}
            {rows.map((p) => {
              const isOpen = open.has(p.id);
              const td = { padding: "8px 8px", borderBottom: "1px solid #F0ECE3", whiteSpace: "nowrap", cursor: "pointer", background: isOpen ? "#F7FAF8" : C.card };
              const num = { ...td, textAlign: "right", fontFamily: "monospace" };
              return (
                <Fragment key={p.id}>
                  <tr onClick={() => toggle(p.id)}>
                    <td style={{ ...td, width: 22, color: C.t3 }}>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td style={{ ...td, fontFamily: "monospace", fontWeight: 600 }}>{p.pi_number}<div style={{ fontFamily: "inherit", fontWeight: 400, fontSize: 11, color: C.t3 }}>{p.products} product{Number(p.products) === 1 ? "" : "s"}</div></td>
                    <td style={{ ...td, ...wrap, minWidth: 130 }}>{p.supplier_name}</td>
                    <td style={td}><Chip value={p.state} /></td>
                    <td style={num}>{fmtNum(p.ordered)}</td>
                    <td style={num}>{fmtNum(p.shipped)}</td>
                    <td style={num}>{fmtNum(p.pending)}{Number(p.closed_short) > 0 && <div style={{ fontSize: 10.5, color: C.t3, whiteSpace: "normal" }}>closed short {fmtNum(p.closed_short)}</div>}</td>
                    <td style={num}>{fmtNum(p.value)}</td>
                    <td style={{ ...td, ...wrap, minWidth: 90 }}>{p.payment_status ?? ""}</td>
                    <td style={td}>{dmy(p.ready_by)}</td>
                    <td style={td}>{p.sku_alerts > 0 && <span title="Products with a SKU not in the SKU master or no SKU" style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: "#FEF2F2", color: "#991B1B", border: "1px solid #FCA5A5" }}>{p.sku_alerts} to fix</span>}</td>
                    <td style={{ ...td, cursor: "default" }} onClick={(e) => e.stopPropagation()}>
                      <span style={{ display: "inline-flex", gap: 4 }}>
                        <button title="Edit PI" aria-label={`Edit PI ${p.pi_number}`} style={{ ...ghostBtn, padding: "4px 7px" }} onClick={() => onEditPi(p.id)}><Pencil size={12} /></button>
                        {["Open", "Hold"].includes(p.state) && <button title="Create shipment" aria-label={`Create shipment for ${p.pi_number}`} style={{ ...ghostBtn, padding: "4px 7px" }} onClick={() => onCreateShipment([p.pi_number])}><Ship size={12} /></button>}
                        <button title="Copy as new PI" aria-label={`Copy ${p.pi_number} as new PI`} style={{ ...ghostBtn, padding: "4px 7px" }} onClick={() => onCopyPi(p.id)}><Copy size={12} /></button>
                      </span>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={12} style={{ padding: "4px 12px 12px 40px", borderBottom: `1px solid ${C.border}`, background: "#F7FAF8" }}>
                      <ProductTable pi={p} />
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </TableBox>
      {data && rows.length < Number(data.total) && (
        <button style={{ ...ghostBtn, marginTop: 8 }} onClick={() => setLimit((l) => l + 300)}>Show more ({(Number(data.total) - rows.length).toLocaleString("en-IN")} left)</button>
      )}
      {bulk && <BulkSearch kind="orders" initial={list ?? []} onClose={() => setBulk(false)} onSearch={(l) => { setBulk(false); setList(l); }} />}
    </div>
  );
}

function ProductTable({ pi }) {
  const heads = ["SKU", "SKU check", "Product", "Ordered", "Shipped", "Pending", "Rate ($)", "Ready by", "Priority", "Shipments"];
  return (
    <table data-no-stk style={{ borderCollapse: "collapse", width: "100%", fontSize: 12 }}>
      <thead><tr>{heads.map((h) => <th key={h} style={{ textAlign: ["Ordered", "Shipped", "Pending", "Rate ($)"].includes(h) ? "right" : "left", padding: "6px 8px", color: C.t3, fontSize: 10.5, textTransform: "uppercase", letterSpacing: 0.4, borderBottom: `1px solid ${C.border}` }}>{h}</th>)}</tr></thead>
      <tbody>
        {pi.lines.map((l) => {
          const td = { padding: "5px 8px", borderBottom: "1px solid #EEF2EF", background: l.sku_status === "missing" || l.sku_status === "blank" ? "#FFFBF5" : "transparent" };
          const num = { ...td, textAlign: "right", fontFamily: "monospace" };
          return (
            <tr key={l.id}>
              <td style={{ ...td, fontFamily: "monospace" }}>{l.sku ?? "—"}</td>
              <td style={td}><SkuBadge status={l.sku_status} /></td>
              <td style={{ ...td, ...wrap }}>{l.product_description}</td>
              <td style={num}>{l.order_qty == null ? "—" : fmtNum(l.order_qty)}</td>
              <td style={num}>{fmtNum(l.shipped_qty)}</td>
              <td style={num}>{l.pending_qty == null ? "—" : fmtNum(l.pending_qty)}{Number(l.closed_short_qty) > 0 && <span style={{ color: C.t3 }}> (closed short {fmtNum(l.closed_short_qty)})</span>}</td>
              <td style={num}>{fmtNum(l.rate_usd, 4)}</td>
              <td style={td}>{dmy(l.ready_by)}</td>
              <td style={td}>{l.priority === "Important" ? "Important" : ""}</td>
              <td style={{ ...td, ...wrap, fontFamily: "monospace", fontSize: 11.5 }}>{(l.shipment_ids || []).join(", ")}</td>
            </tr>
          );
        })}
        {!pi.lines.length && <tr><td colSpan={heads.length} style={{ padding: 8, color: C.t3 }}>No products yet.</td></tr>}
      </tbody>
    </table>
  );
}
