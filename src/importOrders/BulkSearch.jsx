// Bulk Search: paste many order numbers (new lines, commas or tabs). Trimmed and de-duplicated here;
// the database returns every matching row and the ones not found.
import { useState } from "react";
import { X, Search } from "lucide-react";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled } from "./ui.js";
import { parseOrderList } from "./schema.js";

export default function BulkSearch({ initial = [], onSearch, onClose }) {
  const [text, setText] = useState(initial.join("\n"));
  const list = parseOrderList(text);
  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Bulk search">
      <div style={modal(520)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>Bulk search by order number</div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18 }}>
          <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 8 }}>Paste order numbers, one per line or separated by commas or tabs (a column copied from Excel works).</div>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={12}
            placeholder={"IMP-2026-014\nIMP-2026-015\nIMP-2026-021"}
            style={{ width: "100%", boxSizing: "border-box", fontFamily: "monospace", fontSize: 12.5, padding: 10, border: `1px solid ${C.border}`, borderRadius: 8, background: C.card, color: C.t1, resize: "vertical" }} />
          <div style={{ fontSize: 12, color: C.t3, marginTop: 6 }}>{list.length.toLocaleString("en-IN")} unique order number{list.length === 1 ? "" : "s"}</div>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, !list.length)} disabled={!list.length} onClick={() => onSearch(list)}><Search size={13} /> Search</button>
        </div>
      </div>
    </div>
  );
}
