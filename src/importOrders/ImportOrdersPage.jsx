// Documents → Import Orders. Common details are entered once per PI or per shipment, products below
// them; in Supabase every SKU is still its own row.
//   Orders (PI): one row per PI, click for its products. New PI, Edit PI, Create shipment, Copy as new PI.
//   Shipments:   one row per shipment, click for its PIs, batches and products. Needs Linking.
//   Tracker:     view only, one row per product.
// Header: Upload Excel (3 steps: choose file, check and fix, saved) and Uploads (every upload and
// every save, with Undo). After any save the open tab refetches (the dashboard has no Realtime).
// Data: import_orders, import_order_lines, import_shipments, import_shipment_orders,
// import_shipment_lines, import_shipment_boes, import_suppliers (scripts/sql/import-orders/).
// Kept apart from the Purchase, COGS and Logistics Bill ledgers: nothing here reads or writes them.
// The SKU master (item_master) is only read.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ClipboardList, Ship, ListChecks, Upload, History } from "lucide-react";
import OrdersTab from "./OrdersTab.jsx";
import ShipmentsTab from "./ShipmentsTab.jsx";
import TrackerTab from "./TrackerTab.jsx";
import PiEditor from "./PiEditor.jsx";
import ShipmentEditor from "./ShipmentEditor.jsx";
import UploadPreview from "./UploadPreview.jsx";
import UploadsDialog from "./UploadsDialog.jsx";
import { C, banner, ghostBtn, primaryBtn } from "./ui.js";

const TABS = [
  { key: "orders", label: "Orders (PI)", icon: ClipboardList, note: "one row per PI" },
  { key: "shipments", label: "Shipments", icon: Ship, note: "one row per shipment" },
  { key: "tracker", label: "Tracker", icon: ListChecks, note: "view only" },
];

export default function ImportOrdersPage({ onBack }) {
  const [tab, setTab] = useState("orders");
  const [status, setStatus] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // upload {file?} | uploads | pi {mode, id} | shipment {mode, pis, shipmentId}
  const [dialog, setDialog] = useState(null);
  const timer = useRef(null);
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const flash = useCallback((kind, text) => {
    clearTimeout(timer.current);
    setStatus(text ? { kind, text } : null);
    if (kind === "ok") timer.current = setTimeout(() => setStatus(null), 6000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const switchTab = (k) => { if (k !== tab) { setStatus(null); setTab(k); } };
  const close = () => setDialog(null);
  const shipmentDone = (msg, kind = "ok") => { close(); flash(kind, msg); refresh(); };
  const openShipment = (pis) => setDialog({ type: "shipment", mode: "create", pis });

  return (
    <div style={{ padding: "24px 32px 48px", minHeight: "var(--app-h)", background: C.bg, color: C.t1, fontFamily: "inherit" }}>
      <div style={{ marginBottom: 20 }}>
        {onBack && (
          <button onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: C.card, border: `1.5px solid ${C.accent}`, color: C.accent, fontSize: 12.5, fontWeight: 700, cursor: "pointer", padding: "6px 12px", borderRadius: 20, marginBottom: 10 }}>
            <ArrowLeft size={14} /> Back to Documents
          </button>
        )}
        <div style={{ fontSize: 11, fontWeight: 700, color: C.t3, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 4 }}>PI-wise · imports</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: C.t1, letterSpacing: -0.5, marginRight: "auto" }}>Import Orders</div>
          <button style={ghostBtn} onClick={() => setDialog({ type: "uploads" })}><History size={13} /> Uploads</button>
          <button style={primaryBtn} onClick={() => setDialog({ type: "upload" })} title="A PI or shipment file: the new templates or the current sheets"><Upload size={13} /> Upload Excel</button>
        </div>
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

      {tab === "orders" && (
        <OrdersTab flash={flash} refreshKey={refreshKey}
          onNewPi={() => setDialog({ type: "pi", mode: "new" })}
          onEditPi={(id) => setDialog({ type: "pi", mode: "edit", id })}
          onCopyPi={(id) => setDialog({ type: "pi", mode: "copy", id })}
          onCreateShipment={openShipment} />
      )}
      {tab === "shipments" && (
        <ShipmentsTab flash={flash} refreshKey={refreshKey} onChanged={refresh}
          onNewShipment={() => setDialog({ type: "shipment", mode: "create", pis: [] })}
          onEditShipment={(id) => setDialog({ type: "shipment", mode: "edit", shipmentId: id })} />
      )}
      {tab === "tracker" && <TrackerTab flash={flash} refreshKey={refreshKey} />}

      {dialog?.type === "pi" && (
        <PiEditor key={`${dialog.mode}-${dialog.id ?? "new"}`} mode={dialog.mode} id={dialog.id} onClose={() => { close(); refresh(); }} onDone={refresh}
          onCreateShipment={(pi) => openShipment([pi])} />
      )}
      {dialog?.type === "shipment" && (
        <ShipmentEditor mode={dialog.mode} pis={dialog.pis} shipmentId={dialog.shipmentId} onClose={close} onDone={shipmentDone} />
      )}
      {dialog?.type === "upload" && <UploadPreview file={dialog.file} onClose={close} onSaved={refresh} />}
      {dialog?.type === "uploads" && <UploadsDialog onClose={close} onUndone={refresh} />}
    </div>
  );
}
