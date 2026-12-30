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
  Ordered: { bg: "#F3F4F6", fg: "#4B5563" },
  Ready: { bg: "#FEF3C7", fg: "#92400E" },
  "Dispatch Planned": { bg: "#E0E7FF", fg: "#3730A3" },
  "In Transit": { bg: "#DBEAFE", fg: "#1E40AF" },
  "BOE Filed": { bg: "#EDE9FE", fg: "#5B21B6" },
  Inwarded: { bg: "#DCFCE7", fg: "#166534" },
};

export const banner = (kind) => ({
  fontSize: 12.5, padding: "8px 12px", borderRadius: 8, marginBottom: 10, whiteSpace: "pre-line",
  border: `1px solid ${kind === "error" ? "#FCA5A5" : kind === "warn" ? "#FDE68A" : "#BBF7D0"}`,
  background: kind === "error" ? "#FEF2F2" : kind === "warn" ? "#FFFBEB" : "#F0FDF4",
  color: kind === "error" ? C.red : kind === "warn" ? "#92400E" : C.green,
});

export const th = (align = "left", extra = {}) => ({
  position: "sticky", top: 0, zIndex: 2, background: C.head, textAlign: align, padding: "10px 12px", fontSize: 11, fontWeight: 700,
  color: C.t2, textTransform: "uppercase", letterSpacing: 0.4, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", ...extra,
});

export const fmtNum = (v, d = 2) => (v === "" || v == null || !Number.isFinite(Number(v)) ? "" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d }));

export const overlay = { position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 };
export const modal = (w = 980) => ({ background: C.card, borderRadius: 12, width: `min(${w}px, 100%)`, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,.25)", border: `1px solid ${C.border}` });
