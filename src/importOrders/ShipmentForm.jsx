// Update a shipment: dates, BOE, forwarder and inward details typed once for the whole shipment.
// Only changed boxes are sent; an emptied box clears the value. If someone changed the shipment
// after it was loaded, the user is asked before overwriting.
import { useState } from "react";
import { X, Save } from "lucide-react";
import { KINDS, CHOICES } from "./schema.js";
import { updateShipment } from "./api.js";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, field, input } from "./ui.js";

const FIELDS = KINDS.shipments.fields.filter((f) => f.group === "shipment" && !["shipment_id", "supplier_name"].includes(f.key));

export default function ShipmentForm({ row, onClose, onDone }) {
  const init = Object.fromEntries(FIELDS.map((f) => [f.key, row[f.key] == null ? "" : String(row[f.key])]));
  const [v, setV] = useState(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const changed = FIELDS.filter((f) => v[f.key] !== init[f.key]);

  const save = async (confirm = false) => {
    setBusy(true); setErr("");
    try {
      const values = Object.fromEntries(changed.map((f) => [f.key, v[f.key] === "" ? null : v[f.key]]));
      const res = await updateShipment(row.shipment_id, values, row.shipment_updated_at, confirm);
      if (res.needs_confirm) {
        if (window.confirm("This shipment was changed by someone else after you loaded it. Overwrite with your values?")) return save(true);
        return;
      }
      if (res.errors?.length) { setErr(res.errors.join("; ")); return; }
      onDone(res.saved ? `Shipment ${row.shipment_id} updated (${res.changes.length} field${res.changes.length === 1 ? "" : "s"}); every line of the shipment shows it.` : "Nothing changed.");
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Update shipment">
      <div style={modal(820)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div><div style={{ fontSize: 15, fontWeight: 800 }}>Update shipment {row.shipment_id}</div><div style={{ fontSize: 12, color: C.t3 }}>{row.supplier_name || "Supplier not known"} · applies to every line of this shipment</div></div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, overflow: "auto" }}>
          {err && <div style={banner("error")}>{err}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
            {FIELDS.map((f) => (
              <label key={f.key} style={field}>{f.label}
                {f.type === "choice" ? (
                  <select value={v[f.key]} onChange={(e) => setV((o) => ({ ...o, [f.key]: e.target.value }))} style={{ ...input, background: v[f.key] !== init[f.key] ? "#FEF3C7" : C.card }}>
                    <option value="">—</option>{CHOICES[f.key].map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : (
                  <input type={f.type === "date" ? "date" : "text"} value={v[f.key]} onChange={(e) => setV((o) => ({ ...o, [f.key]: e.target.value }))}
                    style={{ ...input, background: v[f.key] !== init[f.key] ? "#FEF3C7" : C.card }} />
                )}
              </label>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, busy || !changed.length)} disabled={busy || !changed.length} onClick={() => save(false)}><Save size={13} /> Save{changed.length ? ` (${changed.length})` : ""}</button>
        </div>
      </div>
    </div>
  );
}
