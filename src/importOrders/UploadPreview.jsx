// Upload preview: what saving this file will do, from a dry run of import_orders_save.
// New / Updated (old → new) / Unchanged / Errors (row number and reason) / Warnings. Saving is
// blocked while errors exist; rows changed in the dashboard after the export need a tick first.
import { useMemo, useState } from "react";
import { X, Download, Save, AlertCircle } from "lucide-react";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, th } from "./ui.js";
import { downloadErrorFile } from "./files.js";

const SHOW = 500; // rows listed per view; the counts always cover the whole file

const TONE = {
  new: { bg: "#DCFCE7", fg: "#166534", label: "New" },
  update: { bg: "#DBEAFE", fg: "#1E40AF", label: "Updated" },
  unchanged: { bg: "#F3F4F6", fg: "#6B7280", label: "Unchanged" },
  error: { bg: "#FEE2E2", fg: "#B91C1C", label: "Error" },
};
const shown = (v) => (v == null || v === "" ? "blank" : v);

export default function UploadPreview({ kind, fileName, parsed, result, busy, onSave, onClose }) {
  const [view, setView] = useState(result.summary.errors ? "error" : "all");
  const [confirmStale, setConfirmStale] = useState(false);
  const s = result.summary;
  const rows = result.rows;

  const views = [
    ["all", "All", rows.length],
    ["new", "New", s.added],
    ["update", "Updated", s.updated],
    ["unchanged", "Unchanged", s.unchanged],
    ["error", "Errors", s.errors],
    ["warn", "Warnings", s.warnings],
    ["stale", "Changed since export", s.stale],
  ].filter(([k, , n]) => k === "all" || n > 0);

  const list = useMemo(() => rows.filter((r) =>
    view === "all" ? true : view === "warn" ? r.warnings.length > 0 : view === "stale" ? r.stale : r.action === view), [rows, view]);

  const nothing = s.added + s.updated === 0;
  const blocked = s.errors > 0 || (s.stale > 0 && !confirmStale) || nothing;

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Upload preview">
      <div style={modal(1040)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>Check before saving · {kind === "orders" ? "Orders" : "Shipments"}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{fileName} · {rows.length.toLocaleString("en-IN")} rows read</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "12px 18px 0" }}>
          {s.errors > 0 && <div style={banner("error")}><AlertCircle size={13} style={{ verticalAlign: -2 }} /> {s.errors} row{s.errors === 1 ? " has" : "s have"} errors. Nothing is saved until every error is fixed — download the error file, fix those rows and upload again.</div>}
          {s.errors === 0 && s.stale > 0 && <div style={banner("warn")}>{s.stale} row{s.stale === 1 ? " was" : "s were"} changed in the dashboard after this file was exported. Saving overwrites those changes with the file's values.</div>}
          {s.errors === 0 && nothing && <div style={banner("ok")}>Everything in this file is already saved. Nothing to add or update.</div>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {views.map(([k, label, n]) => (
              <button key={k} onClick={() => setView(k)} className={`tool-btn${view === k ? " is-active" : ""}`} aria-pressed={view === k}>
                {label} <b style={{ marginLeft: 4 }}>{n.toLocaleString("en-IN")}</b>
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflow: "auto", margin: "0 18px", border: `1px solid ${C.border}`, borderRadius: 10, flex: "1 1 auto", minHeight: 160 }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
            <thead><tr><th style={th("right", { width: 60 })}>Row</th><th style={th("left", { width: 100 })}>Result</th><th style={th("left", { width: 260 })}>Key</th><th style={th()}>Details</th></tr></thead>
            <tbody>
              {list.slice(0, SHOW).map((r) => {
                const t = TONE[r.action] ?? TONE.unchanged;
                return (
                  <tr key={`${r.line}-${r.key}`}>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontFamily: "monospace", color: C.t3, borderBottom: "1px solid #F0ECE3", verticalAlign: "top" }}>{r.line}</td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top" }}>
                      <span style={{ background: t.bg, color: t.fg, fontWeight: 700, fontSize: 11, padding: "2px 8px", borderRadius: 10 }}>{t.label}</span>
                      {r.stale && <div style={{ fontSize: 11, color: "#92400E", marginTop: 4, fontWeight: 600 }}>changed since export</div>}
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top", fontFamily: "monospace", fontSize: 12, color: C.t2, wordBreak: "break-all" }}>{r.key || "—"}</td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top" }}>
                      {r.errors.map((e) => <div key={e} style={{ color: C.red }}>• {e}</div>)}
                      {r.changes.map((c) => <div key={c.field} style={{ color: C.t1 }}><b>{c.field}</b>: <span style={{ color: C.t3, textDecoration: "line-through" }}>{shown(c.old)}</span> → <span style={{ fontWeight: 600 }}>{shown(c.new)}</span></div>)}
                      {r.warnings.map((w) => <div key={w} style={{ color: "#92400E" }}>⚠ {w}</div>)}
                      {!r.errors.length && !r.changes.length && !r.warnings.length && <span style={{ color: C.t3 }}>{r.action === "new" ? "Will be added" : "No change"}</span>}
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: C.t3 }}>No rows in this view.</td></tr>}
            </tbody>
          </table>
          {list.length > SHOW && <div style={{ padding: "8px 12px", fontSize: 12, color: C.t3 }}>Showing the first {SHOW} of {list.length.toLocaleString("en-IN")} rows in this view.</div>}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderTop: `1px solid ${C.border}`, marginTop: 12, flexWrap: "wrap" }}>
          {s.errors > 0 && <button style={ghostBtn} onClick={() => downloadErrorFile(kind, parsed, rows, fileName)}><Download size={13} /> Download error file</button>}
          {s.errors === 0 && s.stale > 0 && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#92400E", fontWeight: 600 }}>
              <input type="checkbox" checked={confirmStale} onChange={(e) => setConfirmStale(e.target.checked)} />
              Overwrite the {s.stale} row{s.stale === 1 ? "" : "s"} changed since export
            </label>
          )}
          <span style={{ marginLeft: "auto", fontSize: 12, color: C.t3 }}>{s.added} to add · {s.updated} to update · {s.unchanged} unchanged</span>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, blocked || busy)} disabled={blocked || busy} onClick={() => onSave(confirmStale)}>
            <Save size={13} /> {busy ? "Saving…" : "Save / Update"}
          </button>
        </div>
      </div>
    </div>
  );
}
