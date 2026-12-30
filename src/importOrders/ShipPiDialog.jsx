// Ship this PI: the next free Shipment Id, every open line of the PI with its pending qty filled in,
// mode and dates asked once, and extra items that are not on the order (spare parts, samples …).
// Saved through import_orders_save_shipments (source 'grid'), with each line linked to its order line.
import { useEffect, useState } from "react";
import { X, Ship, Plus } from "lucide-react";
import { CHOICES } from "./schema.js";
import { nextShipmentId, searchRows, saveRows } from "./api.js";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, th, fmtNum, field, input } from "./ui.js";

const HEAD_FIELDS = [
  ["mode", "Mode", "choice"], ["batch", "Batch", "text"], ["est_departure_date", "Est. Departure Date", "date"],
  ["est_arrival_date", "Est. Arrival Date", "date"], ["port_of_loading", "Port of Loading", "text"],
  ["port_of_discharge", "Port of Discharge", "text"], ["forwarder", "Forwarder", "text"], ["supplier_invoice_no", "Invoice No", "text"],
];

export default function ShipPiDialog({ pi, onClose, onDone }) {
  const [shipmentId, setShipmentId] = useState("");
  const [lines, setLines] = useState(null);
  const [extra, setExtra] = useState([]);
  const [head, setHead] = useState({ mode: "Sea" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    Promise.all([nextShipmentId(), searchRows("orders", { list: [pi], limit: null })]).then(([id, res]) => {
      setShipmentId(id);
      const own = res.rows.filter((r) => r.pi_number?.toUpperCase() === pi.toUpperCase());
      setLines(own.map((r) => ({ ...r, ship: ["Open", "Hold"].includes(r.line_state) && Number(r.pending_qty) > 0, qty: r.pending_qty ?? "" })));
    }).catch((e) => setErr(e.message));
  }, [pi]);

  const supplier = lines?.[0]?.supplier_name;
  const setLine = (i, k, v) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const setExtraRow = (i, k, v) => setExtra((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const save = async () => {
    const chosen = (lines || []).filter((l) => l.ship && Number(l.qty) > 0);
    const extras = extra.filter((x) => (x.sku || x.product_description) && Number(x.qty) > 0);
    if (!shipmentId.trim()) { setErr("Enter a Shipment Id."); return; }
    if (!chosen.length && !extras.length) { setErr("Tick at least one line with a quantity."); return; }
    const common = { shipment_id: shipmentId.trim().toUpperCase(), supplier_name: supplier, ...Object.fromEntries(Object.entries(head).filter(([, v]) => v !== "")) };
    const rows = [
      ...chosen.map((l, i) => ({ line: i + 1, ...common, order_line_id: l.row_id, link_pi_number: l.pi_number, link_order_no: l.supplier_order_no,
        sku: l.sku, product_description: l.product_description, line_no: l.line_no, dispatched_qty: String(l.qty), uom: l.uom, rate_usd: l.rate_usd })),
      ...extras.map((x, i) => ({ line: chosen.length + i + 1, ...common, not_on_order: true, sku: x.sku, product_description: x.product_description,
        category: x.category, dispatched_qty: String(x.qty), uom: x.uom, rate_usd: x.rate_usd })),
    ];
    setBusy(true); setErr("");
    try {
      const res = await saveRows("shipments", rows, { source: "grid" });
      if (!res.saved) { setErr(res.rows.filter((r) => r.errors.length).map((r) => `${r.key}: ${r.errors.join("; ")}`).join("\n") || "Nothing saved."); return; }
      onDone(`Shipment ${common.shipment_id} saved with ${rows.length} line${rows.length === 1 ? "" : "s"}.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Ship this PI">
      <div style={modal(1000)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div><div style={{ fontSize: 15, fontWeight: 800 }}>Ship PI {pi}</div><div style={{ fontSize: 12, color: C.t3 }}>{supplier}</div></div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, overflow: "auto" }}>
          {err && <div style={banner("error")}>{err}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 10, marginBottom: 14 }}>
            <label style={field}>Shipment Id<input value={shipmentId} onChange={(e) => setShipmentId(e.target.value)} style={input} /></label>
            {HEAD_FIELDS.map(([k, label, type]) => (
              <label key={k} style={field}>{label}
                {type === "choice" ? <select value={head[k] ?? ""} onChange={(e) => setHead((h) => ({ ...h, [k]: e.target.value }))} style={input}>{CHOICES.mode.map((m) => <option key={m}>{m}</option>)}</select>
                  : <input type={type === "date" ? "date" : "text"} value={head[k] ?? ""} onChange={(e) => setHead((h) => ({ ...h, [k]: e.target.value }))} style={input} />}
              </label>
            ))}
          </div>
          {!lines ? <div style={{ color: C.t3, fontSize: 13 }}>Loading the PI…</div> : (
            <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
              <thead><tr>{["", "SKU", "Product", "State", "Order Qty", "Shipped", "Pending", "Ship now"].map((h, i) => <th key={i} style={th(i >= 4 ? "right" : "left")}>{h}</th>)}</tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.row_id}>
                    <td style={td}><input type="checkbox" aria-label={`Ship ${l.sku || l.product_description}`} checked={l.ship} onChange={(e) => setLine(i, "ship", e.target.checked)} /></td>
                    <td style={td}>{l.sku || <span style={{ color: "#92400E" }}>NEW SKU</span>}</td>
                    <td style={td}>{l.product_description}</td>
                    <td style={td}>{l.line_state}</td>
                    <td style={{ ...td, textAlign: "right", fontFamily: "monospace" }}>{fmtNum(l.order_qty)}</td>
                    <td style={{ ...td, textAlign: "right", fontFamily: "monospace" }}>{fmtNum(l.shipped_qty)}</td>
                    <td style={{ ...td, textAlign: "right", fontFamily: "monospace" }}>{fmtNum(l.pending_qty)}</td>
                    <td style={{ ...td, width: 110 }}><input inputMode="decimal" aria-label="Ship now qty" value={l.qty} onChange={(e) => setLine(i, "qty", e.target.value)} style={{ ...input, width: 90, textAlign: "right" }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div style={{ marginTop: 14, fontSize: 13, fontWeight: 700 }}>Items not on the order</div>
          {extra.map((x, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1fr 0.7fr 0.7fr 0.7fr auto", gap: 8, marginTop: 6 }}>
              {[["sku", "SKU"], ["product_description", "Product"], ["category", "Category (SPARE PARTS …)"], ["qty", "Qty"], ["uom", "UOM"], ["rate_usd", "Rate ($)"]].map(([k, ph]) => (
                <input key={k} placeholder={ph} aria-label={ph} value={x[k] ?? ""} onChange={(e) => setExtraRow(i, k, e.target.value)} style={input} />
              ))}
              <button onClick={() => setExtra((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove item" style={{ ...ghostBtn, padding: 6 }}><X size={13} /></button>
            </div>
          ))}
          <button style={{ ...ghostBtn, marginTop: 8 }} onClick={() => setExtra((xs) => [...xs, { category: "SPARE PARTS" }])}><Plus size={13} /> Add an item not on the order</button>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, busy || !lines)} disabled={busy || !lines} onClick={save}><Ship size={13} /> Save shipment</button>
        </div>
      </div>
    </div>
  );
}

const td = { padding: "6px 10px", borderBottom: "1px solid #F0ECE3" };
