// Documents → Import Orders. Header, tabs, then the tab:
//   Orders (one row per PI line: editable, uploadable, PI actions, Ship this PI)
//   Shipments (one row per shipment line: editable, uploadable, Update shipment)
//   Needs Linking, Tracker, Incoming Stock (read-only views)
// Data lives in Supabase (import_orders, import_order_lines, import_shipments, import_shipment_lines,
// import_suppliers, import_orders_history). See scripts/sql/import-orders/.
// Kept apart from the Purchase, COGS and Logistics Bill ledgers: nothing here reads or writes them.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ClipboardList, Ship, Link2, ListChecks, Boxes } from "lucide-react";
import GridTab from "./GridTab.jsx";
import NeedsLinking from "./NeedsLinking.jsx";
import TrackerTab from "./TrackerTab.jsx";
import IncomingStockTab from "./IncomingStockTab.jsx";
import { C, banner } from "./ui.js";

const TABS = [
  { key: "orders", label: "Orders", icon: ClipboardList, note: "one row per PI line" },
  { key: "shipments", label: "Shipments", icon: Ship, note: "one row per shipment line" },
  { key: "linking", label: "Needs Linking", icon: Link2, note: "shipment lines with no order line" },
  { key: "tracker", label: "Tracker", icon: ListChecks, note: "read-only" },
  { key: "incoming", label: "Incoming Stock", icon: Boxes, note: "read-only" },
];

export default function ImportOrdersPage({ onBack }) {
  const [tab, setTab] = useState("orders");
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

      <div role="tablist" aria-label="Import Orders" style={{ display: "flex", alignItems: "center", gap: 4, borderBottom: `1px solid ${C.border}`, marginBottom: 14, flexWrap: "wrap" }}>
        {TABS.map((t) => {
          const Ico = t.icon, on = t.key === tab;
          return (
            <button key={t.key} role="tab" aria-selected={on} onClick={() => switchTab(t.key)}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", borderBottom: `2px solid ${on ? C.accent : "transparent"}`, padding: "8px 14px", fontSize: 13, fontWeight: 600, color: on ? C.accent : C.t2, cursor: "pointer", fontFamily: "inherit" }}>
              <Ico size={14} /> {t.label}
            </button>
          );
        })}
        <span style={{ marginLeft: "auto", fontSize: 11, color: C.t3, fontFamily: "monospace", paddingBottom: 8 }}>{TABS.find((t) => t.key === tab).note}</span>
      </div>

      {status && <div style={banner(status.kind)} role={status.kind === "error" ? "alert" : "status"}>{status.text}</div>}

      {tab === "orders" || tab === "shipments"
        ? <GridTab key={tab} kind={tab} onDirtyChange={setDirty} flash={flash} />
        : tab === "linking" ? <NeedsLinking flash={flash} />
          : tab === "tracker" ? <TrackerTab flash={flash} />
            : <IncomingStockTab flash={flash} />}
    </div>
  );
}
