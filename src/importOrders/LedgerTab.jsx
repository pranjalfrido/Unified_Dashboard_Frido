// The Import Orders sheet: search, Bulk Search, template, upload (with preview), export, and the
// editable grid with Save / Update. One row per shipment, order columns on every row. Every save
// goes through import_orders_save (source 'grid'), which applies the same rules as an upload.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Save, RefreshCw, Search, ListPlus, FileSpreadsheet, Upload, Download, X } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { KINDS, CHOICES, EXPORT_EXTRA } from "./schema.js";
import { saveRows, searchRows } from "./api.js";
import { readWorkbook } from "./parse.js";
import { downloadTemplate, exportRows } from "./files.js";
import UploadPreview from "./UploadPreview.jsx";
import BulkSearch from "./BulkSearch.jsx";
import { C, ghostBtn, primaryBtn, chipBtn, chipHot, disabled, banner, th, fmtNum } from "./ui.js";

const PAGE = 200; // rows loaded into the grid for a text search; exports and bulk searches get all

let uidSeq = 0;
const uid = () => `r${++uidSeq}`;
const initVals = (spec, row) => Object.fromEntries(spec.fields.map((f) => [f.key, row?.[f.key] == null ? "" : String(row[f.key])]));
const toRow = (spec, server) => ({ _uid: uid(), orig: server, init: initVals(spec, server), vals: initVals(spec, server), errors: [], warnings: [] });
const dirtyKeys = (spec, r) => spec.fields.filter((f) => (r.vals[f.key] ?? "") !== (r.init[f.key] ?? "")).map((f) => f.key);
const isNewWithContent = (spec, r) => !r.orig && spec.fields.some((f) => String(r.vals[f.key] ?? "").trim() !== "");

export default function LedgerTab({ kind, onDirtyChange, flash }) {
  const spec = KINDS[kind];
  const [rows, setRows] = useState(null); // null = loading
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState({ query: "", list: null, notFound: [] });
  const [busy, setBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [preview, setPreview] = useState(null); // { fileName, parsed, result }
  const [gridErrors, setGridErrors] = useState(null);
  const fileInput = useRef(null);

  const dirtyCount = useMemo(() => (rows || []).filter((r) => (r.orig && dirtyKeys(spec, r).length) || isNewWithContent(spec, r)).length, [rows, spec]);
  useEffect(() => { onDirtyChange?.(dirtyCount); }, [dirtyCount, onDirtyChange]);

  const fetchRows = useCallback((a) => searchRows(kind, a.list ? { orderNumbers: a.list, limit: null } : { query: a.query || null, limit: PAGE }).then(
    (res) => {
      setRows(res.rows.map((r) => toRow(spec, r)));
      setTotal(res.total);
      setApplied({ ...a, notFound: res.not_found || [] });
      setGridErrors(null);
    },
    (e) => { setRows([]); flash("error", `Couldn't load ${spec.label.toLowerCase()}: ${e.message}`); }), [kind, spec, flash]);
  const load = useCallback((a = applied) => { setRows(null); return fetchRows(a); }, [applied, fetchRows]);

  // First load (the tab is remounted per kind). Rows start as null, i.e. loading.
  useEffect(() => { fetchRows({ query: "", list: null, notFound: [] }); }, [fetchRows]);

  const guard = () => !dirtyCount || window.confirm(`You have ${dirtyCount} unsaved row${dirtyCount === 1 ? "" : "s"}. Discard the changes?`);
  const runSearch = (a) => { if (guard()) load(a); };

  const setCell = (id, key, value) => setRows((rs) => rs.map((r) => (r._uid === id ? { ...r, vals: { ...r.vals, [key]: value }, errors: [] } : r)));
  const addRow = () => setRows((rs) => [toRow(spec, null), ...(rs || [])]);
  const dropNew = (id) => setRows((rs) => rs.filter((r) => r._uid !== id));

  // ── Grid save ──
  const saveGrid = async () => {
    const payload = [], byLine = new Map();
    (rows || []).forEach((r, i) => {
      const line = i + 1;
      if (r.orig) {
        const keys = dirtyKeys(spec, r);
        if (!keys.length) return;
        const p = { line, ...Object.fromEntries(EXPORT_EXTRA.map((k) => [k, r.orig[k] ?? null])) };
        for (const k of keys) p[k] = r.vals[k] === "" ? null : r.vals[k];
        payload.push(p); byLine.set(line, r._uid);
      } else if (isNewWithContent(spec, r)) {
        const p = { line };
        for (const f of spec.fields) if (String(r.vals[f.key] ?? "").trim() !== "") p[f.key] = r.vals[f.key];
        payload.push(p); byLine.set(line, r._uid);
      }
    });
    if (!payload.length) { flash("ok", "Nothing to save — everything is already saved."); return; }
    setBusy(true);
    try {
      let res = await saveRows(kind, payload, { source: "grid" });
      if (res.needs_confirm && res.summary.errors === 0) {
        const ok = window.confirm(`${res.summary.stale} row${res.summary.stale === 1 ? " was" : "s were"} changed by someone else after you loaded them. Overwrite with your values?`);
        if (!ok) { setBusy(false); return; }
        res = await saveRows(kind, payload, { source: "grid", confirmStale: true });
      }
      if (!res.saved) {
        const errs = res.rows.filter((r) => r.errors.length);
        if (errs.length) {
          const map = new Map(errs.map((r) => [byLine.get(r.line), r.errors]));
          setRows((rs) => rs.map((r) => (map.has(r._uid) ? { ...r, errors: map.get(r._uid) } : r)));
          setGridErrors(errs.length);
          flash("error", `Nothing saved: ${errs.length} row${errs.length === 1 ? " has" : "s have"} errors (marked in red). Fix them and save again.`);
        } else {
          flash("ok", "Nothing to save — no values changed.");
        }
        return;
      }
      const w = res.rows.filter((r) => r.warnings.length).flatMap((r) => r.warnings);
      flash(w.length ? "warn" : "ok", `Saved — ${res.summary.added} added, ${res.summary.updated} updated.${w.length ? `\nWarnings: ${[...new Set(w)].slice(0, 4).join("; ")}` : ""}`);
      await load();
    } catch (e) {
      flash("error", `Save failed — nothing was saved: ${e.message}`);
    } finally { setBusy(false); }
  };

  // ── Upload ──
  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) { flash("error", "Upload an .xlsx or .csv file."); e.target.value = ""; return; }
    setBusy(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = readWorkbook(kind, new Uint8Array(reader.result), file.name);
        if (parsed.headerLine == null) { flash("error", `Couldn't find the header row. It needs the columns: ${parsed.missing.join(", ")}. Use the template.`); return; }
        if (!parsed.rows.length) { flash("error", "The file has a header row but no data rows."); return; }
        const result = await saveRows(kind, parsed.rows, { source: "upload", fileName: file.name, dryRun: true });
        setPreview({ fileName: file.name, parsed: parsed.rows, result });
      } catch (err) {
        flash("error", `Couldn't check the file: ${err.message}`);
      } finally {
        setBusy(false);
        if (fileInput.current) fileInput.current.value = "";
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const commitUpload = async (confirmStale) => {
    setBusy(true);
    try {
      const res = await saveRows(kind, preview.parsed, { source: "upload", fileName: preview.fileName, dryRun: false, confirmStale });
      if (!res.saved) { setPreview({ ...preview, result: res }); flash("error", "Nothing saved — the data changed since the preview. Check the preview again."); return; }
      setPreview(null);
      flash("ok", `Saved ${preview.fileName} — ${res.summary.added} added, ${res.summary.updated} updated, ${res.summary.unchanged} unchanged.`);
      await load();
    } catch (e) {
      flash("error", `Save failed — nothing was saved: ${e.message}`);
    } finally { setBusy(false); }
  };

  // ── Export: every row matching the current search or bulk list, not only those on screen ──
  const doExport = async (format) => {
    setBusy(true);
    try {
      const res = await searchRows(kind, applied.list ? { orderNumbers: applied.list, limit: null } : { query: applied.query || null, limit: null });
      if (!res.rows.length) { flash("error", "Nothing to export."); return; }
      exportRows(kind, res.rows, format);
      flash("ok", `Exported ${res.rows.length.toLocaleString("en-IN")} rows. Edit and upload the file back to update them.`);
    } catch (e) {
      flash("error", `Export failed: ${e.message}`);
    } finally { setBusy(false); }
  };

  const cols = [...spec.fields.map((f) => ({ ...f, edit: true })), ...spec.calc.map((f) => ({ ...f, edit: false, group: "calc" }))];
  // Column groups for the band above the headers: order details, shipment details, calculated.
  const groups = cols.reduce((g, c) => { const last = g.at(-1); if (last && last.key === c.group) last.n++; else g.push({ key: c.group, n: 1 }); return g; }, []);
  const GROUP_LABEL = { order: "Order details (same on every row of a SKU)", shipment: "Shipment details (blank until shipped)", calc: "Calculated" };
  const loading = rows === null;

  return (
    <>
      {/* Actions */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <form onSubmit={(e) => { e.preventDefault(); runSearch({ query: query.trim(), list: null, notFound: [] }); }}
          style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 10px" }}>
          <Search size={13} style={{ color: C.t3 }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Order number, SKU, supplier or shipment…"
            aria-label="Search" style={{ border: "none", background: "transparent", fontSize: 12, color: C.t1, width: 250, outline: "none" }} />
        </form>
        <button style={ghostBtn} onClick={() => setBulkOpen(true)}><ListPlus size={13} /> Bulk Search</button>
        <span style={{ flex: 1 }} />
        <button style={ghostBtn} onClick={() => downloadTemplate(kind)}><FileSpreadsheet size={13} /> Template</button>
        <button style={disabled(ghostBtn, busy)} disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={13} /> Upload</button>
        <input ref={fileInput} type="file" accept=".xlsx,.csv" onChange={onFile} style={{ display: "none" }} />
        <button style={disabled(ghostBtn, busy)} disabled={busy} onClick={() => doExport("csv")}><Download size={13} /> CSV</button>
        <button style={disabled(primaryBtn, busy)} disabled={busy} onClick={() => doExport("xlsx")}><Download size={13} /> Excel</button>
      </div>

      {applied.list && (
        <div style={banner(applied.notFound.length ? "warn" : "ok")}>
          <b>Bulk search:</b> {applied.list.length} order number{applied.list.length === 1 ? "" : "s"} · {(rows?.length ?? 0).toLocaleString("en-IN")} rows found.
          {applied.notFound.length > 0 && <> Not found ({applied.notFound.length}): {applied.notFound.join(", ")}</>}
          <button onClick={() => runSearch({ query: "", list: null, notFound: [] })} style={{ ...ghostBtn, padding: "2px 8px", marginLeft: 10, display: "inline-flex" }}><X size={12} /> Clear</button>
        </div>
      )}

      {/* Toolbar */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button style={chipBtn} onClick={addRow}><Plus size={13} /> Add {spec.noun}</button>
        <button style={disabled({ ...chipBtn, ...(dirtyCount ? chipHot : {}) }, busy)} onClick={saveGrid} disabled={busy}><Save size={13} /> Save / Update{dirtyCount ? ` (${dirtyCount})` : ""}</button>
        <button style={chipBtn} onClick={() => runSearch(applied)} disabled={busy}><RefreshCw size={13} /> Reload</button>
        <span style={{ fontSize: 11, color: C.t3, fontFamily: "monospace", marginLeft: 4 }}>
          {loading ? "loading…" : applied.list ? `${rows.length} rows` : `${rows.filter((r) => r.orig).length} of ${total.toLocaleString("en-IN")} rows${applied.query ? " (filtered)" : ""}${total > PAGE ? " · search or export for the rest" : ""}`}
        </span>
        {gridErrors ? <span style={{ fontSize: 12, color: C.red, fontWeight: 600 }}>{gridErrors} row{gridErrors === 1 ? "" : "s"} with errors</span> : null}
      </div>

      {/* Grid */}
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "62vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr>
              {groups.map((g, i) => (
                <th key={g.key} colSpan={g.n + (i === groups.length - 1 ? 1 : 0)}
                  style={th("left", { height: 26, boxSizing: "border-box", padding: "5px 12px", fontSize: 10, color: C.t3, letterSpacing: 0.6,
                    borderLeft: i ? `2px solid ${C.border}` : undefined, zIndex: 3 })}>
                  {GROUP_LABEL[g.key]}
                </th>
              ))}
            </tr>
            <tr>
              {cols.map((f, i) => (
                <th key={f.key} title={[f.desc, f.reqNew ? "Required for a new order line." : null, f.reqShip ? "Required once the row has shipment details." : null, f.edit ? null : "Calculated."].filter(Boolean).join(" ")}
                  style={th(f.type === "num" ? "right" : "left", { top: 26, minWidth: f.w, zIndex: i === 0 ? 3 : 2, left: i === 0 ? 0 : undefined,
                    borderLeft: i && cols[i - 1].group !== f.group ? `2px solid ${C.border}` : undefined })}>
                  {f.label}{(f.reqNew || f.reqShip) && <span style={{ color: C.red }}> *</span>}{!f.edit && <span style={{ color: C.t3 }}> ƒ</span>}
                </th>
              ))}
              <th style={th("left", { top: 26, width: 30 })} />
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={cols.length + 1} style={{ padding: "32px 16px" }}><LoadingLine rows={4} label={`Loading ${spec.label.toLowerCase()}`}>Loading…</LoadingLine></td></tr>}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={cols.length + 1} style={{ padding: "32px 16px", textAlign: "center", color: C.t3, fontSize: 13 }}>
                {applied.query || applied.list ? "No rows match this search." : "No import orders yet. Download the template, fill it in and upload — or add a row here."}
              </td></tr>
            )}
            {!loading && rows.map((r) => {
              const dirty = new Set(r.orig ? dirtyKeys(spec, r) : []);
              const isNew = !r.orig;
              return (
                <tr key={r._uid} title={r.errors.length ? r.errors.join("\n") : undefined}>
                  {cols.map((f, i) => {
                    const cellDirty = dirty.has(f.key) || (isNew && String(r.vals[f.key] ?? "").trim() !== "");
                    const tdStyle = { padding: 0, borderBottom: "1px solid #F0ECE3", background: r.errors.length ? "#FEF2F2" : cellDirty ? "#FEF3C7" : C.card,
                      borderLeft: i && cols[i - 1].group !== f.group ? `2px solid ${C.border}` : undefined,
                      position: i === 0 ? "sticky" : undefined, left: i === 0 ? 0 : undefined, zIndex: i === 0 ? 1 : undefined,
                      boxShadow: i === 0 && r.errors.length ? `inset 3px 0 0 ${C.red}` : i === 0 && isNew ? `inset 3px 0 0 ${C.accent}` : undefined };
                    if (!f.edit) {
                      const v = r.orig?.[f.key];
                      return <td key={f.key} style={{ ...tdStyle, padding: "10px 12px", textAlign: "right", fontFamily: "monospace", color: C.t3 }}>{fmtNum(v)}</td>;
                    }
                    return <td key={f.key} style={tdStyle}><Cell f={f} row={r} onChange={(v) => setCell(r._uid, f.key, v)} /></td>;
                  })}
                  <td style={{ padding: "0 4px", borderBottom: "1px solid #F0ECE3", textAlign: "center" }}>
                    {isNew && <button onClick={() => dropNew(r._uid)} aria-label="Remove unsaved row" title="Remove this unsaved row" style={{ background: "transparent", border: "none", color: C.red, cursor: "pointer", padding: 4, display: "inline-flex" }}><X size={13} /></button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Row errors from the last save attempt */}
      {rows?.some((r) => r.errors.length) && (
        <div style={{ ...banner("error"), marginTop: 10 }}>
          {rows.filter((r) => r.errors.length).slice(0, 10).map((r) => (
            <div key={r._uid}><b>{[r.vals.order_number, r.vals.sku, r.vals.shipment_id].filter(Boolean).join(" · ") || "New row"}</b>: {r.errors.join("; ")}</div>
          ))}
        </div>
      )}

      <p style={{ fontSize: 11.5, color: C.t3, marginTop: 12, lineHeight: 1.6 }}>
        <strong style={{ color: C.t2 }}>One row per shipment.</strong> Not shipped yet: leave the shipment columns blank. Shipped in parts: one row per shipment, with the same order columns.
        {" "}Uploading an existing row <strong style={{ color: C.t2 }}>updates</strong> it; rows missing from a file are never deleted, and a blank cell in a file keeps the saved value.
        {" "}Unsaved cells are <span style={{ background: "#FEF3C7", padding: "0 4px", borderRadius: 3 }}>highlighted</span>. <span style={{ color: C.red }}>*</span> required (shipment ones once the row has shipment details).
      </p>

      {bulkOpen && <BulkSearch initial={applied.list || []} onClose={() => setBulkOpen(false)} onSearch={(list) => { setBulkOpen(false); runSearch({ query: "", list, notFound: [] }); }} />}
      {preview && <UploadPreview kind={kind} {...preview} busy={busy} onSave={commitUpload} onClose={() => setPreview(null)} />}
    </>
  );
}

function Cell({ f, row, onChange }) {
  const v = row.vals[f.key] ?? "";
  const base = { width: "100%", boxSizing: "border-box", border: "none", background: "transparent", padding: "10px 12px", fontSize: 12.5, color: C.t1, outline: "none", fontFamily: "inherit" };
  if (f.type === "choice") {
    return (
      <select value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} style={{ ...base, padding: "9px 8px", cursor: "pointer" }}>
        <option value="">—</option>
        {CHOICES[f.key].map((c) => <option key={c} value={c}>{c}</option>)}
        {v && !CHOICES[f.key].includes(v) && <option value={v}>{v}</option>}
      </select>
    );
  }
  if (f.type === "date") {
    return <input type="date" value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} style={{ ...base, padding: "8px 10px" }} />;
  }
  const numeric = f.type === "num";
  return <input value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} inputMode={numeric ? "decimal" : undefined}
    placeholder={row.orig ? undefined : f.label} style={{ ...base, textAlign: numeric ? "right" : "left", fontFamily: numeric ? "monospace" : "inherit" }} />;
}
