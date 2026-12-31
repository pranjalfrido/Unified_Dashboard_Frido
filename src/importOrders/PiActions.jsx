// Actions on whole PIs: Update Payment, Update Readiness Date, Hold, Close, Reopen (Hold → Open).
import { useState } from "react";
import { X, Check } from "lucide-react";
import { CHOICES } from "./schema.js";
import { piAction } from "./api.js";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, field, input } from "./ui.js";

const ACTIONS = [
  { key: "payment", label: "Update Payment" },
  { key: "readiness", label: "Update Readiness Date" },
  { key: "hold", label: "Hold (open lines)" },
  { key: "close", label: "Close (open and held lines)" },
  { key: "reopen", label: "Reopen (held lines)" },
];


export default function PiActions({ pis, onClose, onDone }) {
  const [action, setAction] = useState("payment");
  const [v, setV] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setV((o) => ({ ...o, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const run = async () => {
    if (action === "close" && !window.confirm(`Close the open lines of ${pis.length} PI${pis.length === 1 ? "" : "s"}? Their pending quantity becomes Closed Short.`)) return;
    setBusy(true); setErr("");
    try {
      const values = action === "payment" ? Object.fromEntries(Object.entries(v).filter(([k, x]) => (k.includes("payment") || k.includes("amount")) && x !== ""))
        : action === "readiness" ? { est_readiness_date: v.est_readiness_date || null, readiness_confirmed: v.readiness_confirmed ? "true" : null } : {};
      const res = await piAction(pis, action, values);
      onDone(`${ACTIONS.find((a) => a.key === action).label}: ${res.changed} ${action === "payment" ? "PI" : "line"}${res.changed === 1 ? "" : "s"} changed.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="PI actions">
      <div style={modal(560)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>PI actions · {pis.length} PI{pis.length === 1 ? "" : "s"}</div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, display: "grid", gap: 12 }}>
          {err && <div style={banner("error")}>{err}</div>}
          <div style={{ fontSize: 12, color: C.t3 }}>{pis.slice(0, 8).join(", ")}{pis.length > 8 ? ` and ${pis.length - 8} more` : ""}</div>
          <label style={field}>Action
            <select value={action} onChange={(e) => setAction(e.target.value)} style={input}>{ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
          </label>
          {action === "payment" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ ...field, gridColumn: "1 / 3" }}>Payment Status
                <select value={v.payment_status ?? ""} onChange={set("payment_status")} style={input}><option value="">— keep —</option>{CHOICES.payment_status.map((p) => <option key={p}>{p}</option>)}</select>
              </label>
              <label style={field}>Advance Amount ($)<input inputMode="decimal" value={v.advance_amount_usd ?? ""} onChange={set("advance_amount_usd")} style={input} /></label>
              <label style={field}>Advance Payment Date<input type="date" value={v.advance_payment_date ?? ""} onChange={set("advance_payment_date")} style={input} /></label>
              <label style={field}>Balance Amount ($)<input inputMode="decimal" value={v.balance_amount_usd ?? ""} onChange={set("balance_amount_usd")} style={input} /></label>
              <label style={field}>Balance Payment Date<input type="date" value={v.balance_payment_date ?? ""} onChange={set("balance_payment_date")} style={input} /></label>
              <div style={{ gridColumn: "1 / 3", fontSize: 11.5, color: C.t3 }}>Only the boxes you fill in are changed.</div>
            </div>
          )}
          {action === "readiness" && (
            <div style={{ display: "flex", gap: 14, alignItems: "flex-end" }}>
              <label style={field}>Est. Readiness Date<input type="date" value={v.est_readiness_date ?? ""} onChange={set("est_readiness_date")} style={input} /></label>
              <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={!!v.readiness_confirmed} onChange={set("readiness_confirmed")} /> Goods are ready</label>
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, busy)} disabled={busy} onClick={run}><Check size={13} /> Apply</button>
        </div>
      </div>
    </div>
  );
}
