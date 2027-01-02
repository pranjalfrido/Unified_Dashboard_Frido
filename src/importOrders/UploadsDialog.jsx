// Uploads: every saved upload, newest first, with Undo. Undo puts back the values the upload changed
// and removes the rows it added. If rows of the upload were changed again afterwards, they are
// listed and the user is asked before going ahead.
import { useCallback, useEffect, useState } from "react";
import { X, Undo2 } from "lucide-react";
import { uploadsList, undoUpload } from "./api.js";
import { C, overlay, modal, ghostBtn, banner, th, disabled } from "./ui.js";

const when = (ts) => (ts ? new Date(ts).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const TABLE = { import_orders: "PI", import_order_lines: "Order line", import_shipments: "Shipment", import_shipment_lines: "Shipment line", import_shipment_boes: "BOE", import_suppliers: "Supplier", import_supplier_aliases: "Supplier spelling" };

export default function UploadsDialog({ onClose, onUndone }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(null);
  const [ask, setAsk] = useState(null); // { upload, conflicts }
  const [msg, setMsg] = useState("");

  const load = useCallback(() => uploadsList(50).then(setList, (e) => { setList([]); setErr(e.message); }), []);
  useEffect(() => { load(); }, [load]);

  const undo = async (u, confirm = false) => {
    if (!confirm && !window.confirm(`Undo the upload of ${u.file_name || "this file"} (${when(u.created_at)})?\nChanged values are put back and rows it added are removed.`)) return;
    setBusy(u.id); setErr(""); setMsg("");
    try {
      const res = await undoUpload(u.id, confirm);
      if (res.needs_confirm) { setAsk({ upload: u, conflicts: res.conflicts }); return; }
      setAsk(null);
      setMsg(`Undone: ${res.restored} row${res.restored === 1 ? "" : "s"} put back, ${res.removed} removed${res.kept ? `, ${res.kept} kept (still used by other rows)` : ""}.`);
      await load();
      onUndone?.();
    } catch (e) { setErr(e.message); } finally { setBusy(null); }
  };

  const td = { padding: "7px 10px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top" };
  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Uploads">
      <div style={modal(920)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div><div style={{ fontSize: 15, fontWeight: 800 }}>Uploads</div><div style={{ fontSize: 12, color: C.t3 }}>The last 50 saved uploads. Undo takes an upload back.</div></div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, overflow: "auto" }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {msg && <div style={banner("ok")} role="status">{msg}</div>}
          {ask && (
            <div style={banner("warn")}>
              <b>{ask.conflicts.length} row{ask.conflicts.length === 1 ? " was" : "s were"} changed after this upload.</b> Undo puts back the values from before the upload, so these later changes are lost:
              <ul style={{ margin: "6px 0", paddingLeft: 18, maxHeight: 160, overflow: "auto" }}>
                {ask.conflicts.slice(0, 50).map((c, i) => <li key={i}>{TABLE[c.table] ?? c.table}: {c.what || c.row_id} · {c.source} · {when(c.changed_at)}</li>)}
              </ul>
              <span style={{ display: "inline-flex", gap: 8 }}>
                <button style={disabled(ghostBtn, !!busy)} disabled={!!busy} onClick={() => undo(ask.upload, true)}><Undo2 size={13} /> Undo anyway</button>
                <button style={ghostBtn} onClick={() => setAsk(null)}>Keep the upload</button>
              </span>
            </div>
          )}
          {!list && <div style={{ color: C.t3, fontSize: 13 }}>Loading…</div>}
          {list && !list.length && <div style={{ color: C.t3, fontSize: 13 }}>No uploads yet.</div>}
          {list && list.length > 0 && (
            <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
              <thead><tr>{["When", "Type", "File", "Result", ""].map((h) => <th key={h} style={th("left")}>{h}</th>)}</tr></thead>
              <tbody>
                {list.map((u) => {
                  const s = u.summary || {};
                  return (
                    <tr key={u.id} style={{ color: u.undone_at ? C.t3 : C.t1 }}>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{when(u.created_at)}{u.mine ? "" : <div style={{ fontSize: 11, color: C.t3 }}>by someone else</div>}</td>
                      <td style={td}>{{ orders: "PI upload", shipments: "Shipment upload", pi: "PI saved on screen", shipment: "Shipment saved on screen" }[u.kind] ?? u.kind}</td>
                      <td style={{ ...td, maxWidth: 260, wordBreak: "break-all" }}>{u.file_name || "—"}</td>
                      <td style={td}>
                        {u.kind === "pi" || u.kind === "shipment" ? `${s.pi_number ?? s.shipment_id ?? ""} · ${u.changes ?? 0} change${u.changes === 1 ? "" : "s"}` : `${s.added ?? 0} added · ${s.updated ?? 0} updated${s.drafts ? ` · ${s.drafts} kept as drafts` : ""}`}
                        {u.undone_at && <div style={{ fontSize: 11.5 }}>Undone {when(u.undone_at)}{u.undo_result ? `: ${u.undo_result.restored} put back, ${u.undo_result.removed} removed` : ""}</div>}
                      </td>
                      <td style={{ ...td, textAlign: "right" }}>
                        {!u.undone_at && <button style={disabled(ghostBtn, !!busy)} disabled={!!busy} onClick={() => undo(u)}><Undo2 size={13} /> {busy === u.id ? "Undoing…" : "Undo"}</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
