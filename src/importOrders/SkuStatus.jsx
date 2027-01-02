// SKU master check on screen: the master list (loaded once per page visit), a badge per SKU, and the
// summary line. An alert, never a block: the user can still save.
import { checkSku, skuCounts, skuSummaryText } from "./skuCheck.js";
import { skuTone } from "./skuMaster.js";

// A SKU's status. status: from the database (found / missing / blank / unknown) or worked out here
// from value + master. onUse(sku): shows "Use FR-…" when a very similar master SKU exists.
export function SkuBadge({ value, status, master, onUse, compact = false }) {
  const r = status ? { status } : checkSku(value, master);
  if (status === "missing" && master) r.suggestion = checkSku(value, master).suggestion;
  if (!master && !status) return null;
  const t = skuTone(r.status);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <span title={t.text} style={{ fontSize: 10.5, fontWeight: 600, padding: compact ? "1px 6px" : "2px 8px", borderRadius: 999, background: t.bg, color: t.fg, border: `1px solid ${t.bd}`, whiteSpace: "nowrap" }}>
        {compact ? (r.status === "found" ? "✓" : r.status === "missing" ? "Not in master" : r.status === "blank" ? "No SKU" : "?") : t.text}
      </span>
      {r.suggestion && onUse && (
        <button type="button" onClick={() => onUse(r.suggestion)} title={`Replace with ${r.suggestion} from the SKU master`}
          style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, border: "1px solid #93C5FD", background: "#EFF6FF", color: "#1E40AF", cursor: "pointer", fontFamily: "inherit" }}>
          Use {r.suggestion}
        </button>
      )}
    </span>
  );
}

// "1 SKU is not in the SKU master" + counts (found / not in master / blank).
export function SkuSummary({ values, master, counts: given }) {
  if (!master && !given) return null;
  const c = given ?? skuCounts(values, master);
  const text = skuSummaryText(c);
  const bad = c.unknown || c.missing;
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, padding: "7px 12px", borderRadius: 8, marginBottom: 10,
      background: c.unknown ? "#F9FAFB" : bad ? "#FEF2F2" : c.blank ? "#FFFBEB" : "#F0FDF4",
      border: `1px solid ${c.unknown ? "#E5E7EB" : bad ? "#FCA5A5" : c.blank ? "#FDE68A" : "#BBF7D0"}`,
      color: c.unknown ? "#6B7280" : bad ? "#991B1B" : c.blank ? "#92400E" : "#166534" }}>
      <b>{text || "Every SKU is in the SKU master"}</b>
      {!c.unknown && <span style={{ color: "#6B7280" }}>found {c.found} · not in master {c.missing} · no SKU {c.blank}</span>}
    </div>
  );
}
