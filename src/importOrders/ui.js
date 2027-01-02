// Shared look for the Import Orders page: the Logistics Bill Ledger's tokens and button styles,
// copied (not imported) so the ledger itself stays untouched.
import { C as BASE_C } from "../utils.js";

export const C = {
  bg: BASE_C.bg, card: BASE_C.card, border: BASE_C.border, t1: BASE_C.t1, t2: BASE_C.t2, t3: BASE_C.t3,
  accent: BASE_C.acc, head: BASE_C.ach, hov: BASE_C.hov, green: BASE_C.green.tx, red: BASE_C.red.tx,
};

const btnBase = { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 500, padding: "6px 12px", borderRadius: 7, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${C.border}` };
export const ghostBtn = { ...btnBase, background: C.card, color: C.t2 };
export const primaryBtn = { ...btnBase, background: C.accent, color: "#fff", border: "none" };
export const chipBtn = { ...btnBase, background: "#EAF1EC", color: C.accent, borderRadius: 20 };
export const chipHot = { background: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A" };
export const disabled = (style, off) => (off ? { ...style, opacity: 0.5, cursor: "not-allowed" } : style);

// Status colours (semantic, fixed across themes like the ledger's success / error banners).
export const STATUS_TONE = {
  "Under Production": { bg: "#FEF3C7", fg: "#92400E" },
  "Readiness Overdue": { bg: "#FEE2E2", fg: "#991B1B" },
  Ready: { bg: "#DCFCE7", fg: "#166534" },
  Hold: { bg: "#F3F4F6", fg: "#374151" },
  Closed: { bg: "#F3F4F6", fg: "#6B7280" },
  Cancelled: { bg: "#F3F4F6", fg: "#6B7280" },
  "In Transit": { bg: "#DBEAFE", fg: "#1E40AF" },
  Arrived: { bg: "#CFFAFE", fg: "#155E75" },
  "BOE Filed": { bg: "#EDE9FE", fg: "#5B21B6" },
  Inwarded: { bg: "#DCFCE7", fg: "#166534" },
  Linked: { bg: "#DCFCE7", fg: "#166534" },
  "Needs linking": { bg: "#FEF3C7", fg: "#92400E" },
  "Not on an order": { bg: "#F3F4F6", fg: "#374151" },
};
export const TONE = { red: { bg: "#FEF2F2", fg: "#991B1B", bd: "#FCA5A5" }, amber: { bg: "#FFFBEB", fg: "#92400E", bd: "#FDE68A" }, grey: { bg: "#F9FAFB", fg: "#374151", bd: "#E5E7EB" } };


export const banner = (kind) => ({
  fontSize: 12.5, padding: "8px 12px", borderRadius: 8, marginBottom: 10, whiteSpace: "pre-line",
  border: `1px solid ${kind === "error" ? "#FCA5A5" : kind === "warn" ? "#FDE68A" : "#BBF7D0"}`,
  background: kind === "error" ? "#FEF2F2" : kind === "warn" ? "#FFFBEB" : "#F0FDF4",
  color: kind === "error" ? C.red : kind === "warn" ? "#92400E" : C.green,
});

export const th = (align = "left", extra = {}) => ({
  position: "sticky", top: "var(--io-stick, 0px)", zIndex: 3, background: C.head, textAlign: align, padding: "9px 10px", fontSize: 11, fontWeight: 700,
  color: C.t2, textTransform: "uppercase", letterSpacing: 0.4, borderBottom: `1px solid ${C.border}`, whiteSpace: "normal", verticalAlign: "bottom", boxShadow: `1px 0 0 ${C.head}`, ...extra,
});

// List tables (see TableBox.jsx): text columns wrap so the table fits the width.
export const tableBox = { border: `1px solid ${C.border}`, borderRadius: 10, background: C.card };
export const wrap = { whiteSpace: "normal", overflowWrap: "anywhere" };

export const fmtNum = (v, d = 2) => (v === "" || v == null || !Number.isFinite(Number(v)) ? "" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d }));

export const overlay = { position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 };
export const modal = (w = 980) => ({ background: C.card, borderRadius: 12, width: `min(${w}px, 100%)`, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,.25)", border: `1px solid ${C.border}` });

// Form label + input (PI actions, shipment editor).
export const field = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.t2 };
export const input = { fontSize: 12.5, padding: "6px 8px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1, fontFamily: "inherit" };
