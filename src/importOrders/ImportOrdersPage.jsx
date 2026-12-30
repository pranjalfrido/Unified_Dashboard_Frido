// Documents → Import Orders. Same layout as the Logistics Bill Ledger: header, tabs, toolbar, grid.
// Tabs: Orders (one sheet, one row per shipment: editable, uploadable) and Tracker (read-only).
// Data lives in Supabase (import_order_lines, import_shipments, import_orders_history); the save
// function splits each sheet row into its order line and shipment. See scripts/sql/import-orders/.
// Kept apart from the Purchase Ledger: nothing here reads or writes it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Package, ListChecks } from "lucide-react";
import LedgerTab from "./LedgerTab.jsx";
import TrackerTab from "./TrackerTab.jsx";
import { C, banner } from "./ui.js";

const TABS = [
  { key: "sheet", label: "Orders & Shipments", icon: Package, table: "one row per shipment" },
  { key: "tracker", label: "Tracker", icon: ListChecks, table: "read-only" },
];

export default function ImportOrdersPage({ onBack }) {
  const [tab, setTab] = useState("sheet");
  const [status, setStatus] = useState(null);
  const [dirty, setDirty] = useState(0);
  const timer = useRef(null);

  const flash = useCallback((kind, text) => {
    clearTimeout(timer.current);
    setStatus({ kind, text });
    if (kind === "ok") timer.current = setTimeout(() => setStatus(null), 6000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Warn before leaving the page (reload, close, typed URL) with unsaved grid edits.
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const confirmLeave = () => !dirty || window.confirm(`You have ${dirty} unsaved row${dirty === 1 ? "" : "s"}. Leave without saving?`);
  const switchTab = (k) => { if (k !== tab && confirmLeave()) { setDirty(0); setStatus(null); setTab(k); } };

  return (
    <div style={{ padding: "24px 32px 48px", minHeight: "var(--app-h)", background: C.bg, color: C.t1, fontFamily: "inherit" }}>
      <div style={{ marginBottom: 20 }}>
        {onBack && (
          <button onClick={() => { if (confirmLeave()) onBack(); }} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: C.card, border: `1.5px solid ${C.accent}`, color: C.accent, fontSize: 12.5, fontWeight: 700, cursor: "pointer", padding: "6px 12px", borderRadius: 20, marginBottom: 10 }}>
            <ArrowLeft size={14} /> Back to Documents
          </button>
        )}
        <div style={{ fontSize: 11, fontWeight: 700, color: C.t3, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 4 }}>Order-wise · imports</div>
        <div style={{ fontSize: 20, fontWeight: 800, color: C.t1, letterSpacing: -0.5 }}>Import Orders</div>
      </div>

      <div role="tablist" aria-label="Import Orders" style={{ display: "flex", alignItems: "center", gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
        {TABS.map((t) => {
          const Ico = t.icon, on = t.key === tab;
          return (
            <button key={t.key} role="tab" aria-selected={on} onClick={() => switchTab(t.key)}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", borderBottom: `2px solid ${on ? C.accent : "transparent"}`, padding: "8px 14px", fontSize: 13, fontWeight: 600, color: on ? C.accent : C.t2, cursor: "pointer", fontFamily: "inherit" }}>
              <Ico size={14} /> {t.label}
            </button>
          );
        })}
        <span style={{ marginLeft: "auto", fontSize: 11, color: C.t3, fontFamily: "monospace", paddingBottom: 8 }}>{TABS.find((t) => t.key === tab).table}</span>
      </div>

      {status && <div style={banner(status.kind)} role={status.kind === "error" ? "alert" : "status"}>{status.text}</div>}

      {tab === "tracker"
        ? <TrackerTab flash={flash} />
        : <LedgerTab key={tab} kind={tab} onDirtyChange={setDirty} flash={flash} />}
    </div>
  );
}
