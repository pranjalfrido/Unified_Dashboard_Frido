// Clicking Shipped on an order line: every shipment counted in it, and Ordered − Shipped = Pending.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { orderLineShipments } from "./api.js";
import { dmy } from "./files.js";
import { C, overlay, modal, ghostBtn, banner, th, fmtNum } from "./ui.js";
import { Chip } from "./Chip.jsx";

export default function LineShipments({ orderLineId, onClose, onOpenShipment }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    orderLineShipments(orderLineId).then((x) => live && setD(x), (e) => live && setErr(e.message));
    return () => { live = false; };
  }, [orderLineId]);

  const td = { padding: "7px 10px", borderBottom: "1px solid #F0ECE3" };
  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Shipments of this order line">
      <div style={modal(760)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Shipments · {d ? `${d.pi_number} · ${d.sku || d.product_description}` : "…"}</div>
            {d && <div style={{ fontSize: 12, color: C.t3 }}>{d.line_state}{d.sku && d.product_description ? ` · ${d.product_description}` : ""}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, overflow: "auto" }}>
          {err && <div style={banner("error")}>{err}</div>}
          {!d && !err && <div style={{ color: C.t3, fontSize: 13 }}>Loading…</div>}
          {d && (
            <>
              <div style={{ fontSize: 14, marginBottom: 12, fontFamily: "monospace" }}>
                Ordered {fmtNum(d.order_qty)} − Shipped {fmtNum(d.shipped_qty)} = Pending <b>{fmtNum(d.pending_qty)}</b>
                {Number(d.closed_short_qty) > 0 && <span style={{ color: "#92400E" }}> · closed short {fmtNum(d.closed_short_qty)}</span>}
              </div>
              {d.waiting_link > 0 && (
                <div style={banner("warn")}>{d.waiting_link} shipment line{d.waiting_link === 1 ? " is" : "s are"} waiting to be linked to this order (same supplier and order number). They do not count until linked on Needs Linking.</div>
              )}
              {d.rows.length === 0 ? <div style={{ color: C.t3, fontSize: 13 }}>No shipment lines are linked to this order line yet.</div> : (
                <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
                  <thead><tr>{["Shipment Id", "Batch", "Status", "Expected Arrival", "Inward Date", "Dispatched Qty"].map((h) => <th key={h} style={th(h === "Dispatched Qty" ? "right" : "left")}>{h}</th>)}</tr></thead>
                  <tbody>
                    {d.rows.map((r, i) => (
                      <tr key={i} style={{ color: r.is_cancelled ? C.t3 : C.t1 }}>
                        <td style={{ ...td, fontFamily: "monospace" }}>
                          {onOpenShipment ? <button onClick={() => onOpenShipment(r.shipment_id)} style={{ background: "none", border: "none", padding: 0, color: C.accent, cursor: "pointer", fontFamily: "monospace", textDecoration: "underline" }}>{r.shipment_id}</button> : r.shipment_id}
                        </td>
                        <td style={td}>{r.batch ?? "—"}</td>
                        <td style={td}><Chip value={r.status} /></td>
                        <td style={td}>{dmy(r.expected_arrival) || "—"}</td>
                        <td style={td}>{dmy(r.inward_date) || "—"}</td>
                        <td style={{ ...td, textAlign: "right", fontFamily: "monospace", textDecoration: r.is_cancelled ? "line-through" : "none" }}>{fmtNum(r.dispatched_qty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {d.rows.some((r) => r.is_cancelled) && <div style={{ fontSize: 12, color: C.t3, marginTop: 8 }}>Cancelled shipments are crossed out and not counted.</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
