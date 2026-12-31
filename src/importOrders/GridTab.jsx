// Orders tab and Shipments tab: search, Bulk Search, template, export, and the editable grid with
// one Save / Update. Every grid save goes through the same database function as an upload (source
// 'grid': a cleared cell clears the value). Upload is one button on the page (ImportOrdersPage).
// Orders: tick rows → PI actions (payment, readiness, hold, close, reopen); Create shipment for the
//         ticked PIs. Shipped / Pending are read-only (worked out from shipments); click Shipped
//         to see the shipments behind it.
// Shipments: tick a row → Edit shipment (details, BOEs, every line); Create shipment.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Save, RefreshCw, Search, ListPlus, FileSpreadsheet, Download, X, Ship, CreditCard, PencilLine } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { KINDS, CHOICES } from "./schema.js";
import { saveRows, searchRows } from "./api.js";
import { downloadTemplate, exportRows } from "./files.js";
import BulkSearch from "./BulkSearch.jsx";
import PiActions from "./PiActions.jsx";
import ShipmentEditor from "./ShipmentEditor.jsx";
import LineShipments from "./LineShipments.jsx";
import { C, ghostBtn, primaryBtn, chipBtn, chipHot, disabled, banner, th, fmtNum } from "./ui.js";
import { Chip } from "./Chip.jsx";

const PAGE = 200; // rows loaded for a text search; exports and bulk searches get all

let uidSeq = 0;
const uid = () => `r${++uidSeq}`;
const asText = (f, v) => (v == null ? "" : f.type === "bool" ? (v === true || v === "true" ? "Yes" : v === false || v === "false" ? "No" : "") : String(v));
const initVals = (spec, row) => Object.fromEntries(spec.fields.map((f) => [f.key, asText(f, row?.[f.key])]));
const toRow = (spec, server) => ({ _uid: uid(), orig: server, init: initVals(spec, server), vals: initVals(spec, server), errors: [], warnings: [] });
const dirtyKeys = (spec, r) => spec.fields.filter((f) => (r.vals[f.key] ?? "") !== (r.init[f.key] ?? "")).map((f) => f.key);
const isNewWithContent = (spec, r) => !r.orig && spec.fields.some((f) => String(r.vals[f.key] ?? "").trim() !== "");
const toSave = (f, v) => (v === "" ? null : f.type === "bool" ? (v === "Yes" ? "true" : v === "No" ? "false" : v) : v);
const GROUP_LABEL = {
  orders: { order: "PI (same on every line of a PI)", line: "Product", calc: "Calculated" },
  shipments: { shipment: "Shipment (same on every line of a shipment)", line: "Line", boe: "BOE", calc: "Calculated" },
};

export default function GridTab({ kind, onDirtyChange, flash, onChanged, refreshKey = 0 }) {
  const spec = KINDS[kind];
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState({ query: "", list: null, notFound: [] });
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // bulk | pi | create {pis} | edit {shipmentId} | shipped {orderLineId}
  const [selected, setSelected] = useState(new Set());

  const dirtyCount = useMemo(() => (rows || []).filter((r) => (r.orig && dirtyKeys(spec, r).length) || isNewWithContent(spec, r)).length, [rows, spec]);
  useEffect(() => { onDirtyChange?.(dirtyCount); }, [dirtyCount, onDirtyChange]);

  const fetchRows = useCallback((a) => searchRows(kind, a.list ? { list: a.list, limit: null } : { query: a.query || null, limit: PAGE }).then(
    (res) => { setRows(res.rows.map((r) => toRow(spec, r))); setTotal(res.total); setApplied({ ...a, notFound: res.not_found || [] }); setSelected(new Set()); },
    (e) => { setRows([]); flash("error", `Couldn't load ${spec.label.toLowerCase()}: ${e.message}`); }), [kind, spec, flash]);
  const load = useCallback((a = applied) => { setRows(null); return fetchRows(a); }, [applied, fetchRows]);
  useEffect(() => { fetchRows({ query: "", list: null, notFound: [] }); }, [fetchRows]);
  // Refetch after a save elsewhere on the page (upload, undo, shipment editor): no Realtime here.
  const appliedRef = useRef(applied);
  useEffect(() => { appliedRef.current = applied; }, [applied]);
  useEffect(() => { if (refreshKey) fetchRows(appliedRef.current); }, [refreshKey, fetchRows]);

  const guard = () => !dirtyCount || window.confirm(`You have ${dirtyCount} unsaved row${dirtyCount === 1 ? "" : "s"}. Discard the changes?`);
  const runSearch = (a) => { if (guard()) load(a); };
  const afterChange = async () => { await load(); onChanged?.(); };

  const setCell = (id, key, value) => setRows((rs) => rs.map((r) => (r._uid === id ? { ...r, vals: { ...r.vals, [key]: value }, errors: [] } : r)));
  const addRow = () => setRows((rs) => [toRow(spec, null), ...(rs || [])]);
  const dropNew = (id) => setRows((rs) => rs.filter((r) => r._uid !== id));
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ── Grid save ──
  const saveGrid = async () => {
    const payload = [], byLine = new Map();
    (rows || []).forEach((r, i) => {
      const line = i + 1;
      if (r.orig) {
        const keys = dirtyKeys(spec, r);
        if (!keys.length) return;
        const p = { line, row_id: r.orig.row_id, last_updated_at: r.orig.last_updated_at };
        for (const k of keys) p[k] = toSave(spec.fields.find((f) => f.key === k), r.vals[k]);
        payload.push(p); byLine.set(line, r._uid);
      } else if (isNewWithContent(spec, r)) {
        const p = { line };
        for (const f of spec.fields) if (String(r.vals[f.key] ?? "").trim() !== "") p[f.key] = toSave(f, r.vals[f.key]);
        payload.push(p); byLine.set(line, r._uid);
      }
    });
    if (!payload.length) { flash("ok", "Nothing to save — everything is already saved."); return; }
    setBusy(true);
    try {
      let res = await saveRows(kind, payload, { source: "grid" });
      if (res.needs_confirm) {
        if (!window.confirm(`${res.summary.stale} row${res.summary.stale === 1 ? " was" : "s were"} changed by someone else after you loaded them. Overwrite with your values?`)) return;
        res = await saveRows(kind, payload, { source: "grid", confirmStale: true });
      }
      if (!res.saved) {
        const errs = res.rows.filter((r) => r.errors.length);
        if (errs.length) {
          const map = new Map(errs.map((r) => [byLine.get(r.line), r.errors]));
          setRows((rs) => rs.map((r) => (map.has(r._uid) ? { ...r, errors: map.get(r._uid) } : r)));
          flash("error", `Nothing saved: ${errs.length} row${errs.length === 1 ? " has" : "s have"} errors (marked in red). Fix them and save again.`);
        } else flash("ok", "Nothing to save — no values changed.");
        return;
      }
      const w = [...new Set(res.rows.flatMap((r) => r.warnings))];
      flash(w.length ? "warn" : "ok", `Saved — ${res.summary.added} added, ${res.summary.updated} updated.${w.length ? `\nNeeds info: ${w.slice(0, 4).join("; ")}${w.length > 4 ? " …" : ""}` : ""}`);
      await afterChange();
    } catch (e) {
      flash("error", `Save failed — nothing was saved: ${e.message}`);
    } finally { setBusy(false); }
  };

  // ── Export: every row matching the current search or bulk list ──
  const doExport = async (format) => {
    setBusy(true);
    try {
      const res = await searchRows(kind, applied.list ? { list: applied.list, limit: null } : { query: applied.query || null, limit: null });
      if (!res.rows.length) { flash("error", "Nothing to export."); return; }
      exportRows(kind, res.rows, format);
      flash("ok", `Exported ${res.rows.length.toLocaleString("en-IN")} rows. Edit and upload the file back to update them.`);
    } catch (e) { flash("error", `Export failed: ${e.message}`); }
    finally { setBusy(false); }
  };

  const cols = [...spec.fields.map((f) => ({ ...f, edit: true })), ...spec.calc.map((f) => ({ ...f, edit: false, group: "calc" }))];
  const groups = cols.reduce((g, c) => { const last = g.at(-1); if (last && last.key === c.group) last.n++; else g.push({ key: c.group, n: 1 }); return g; }, []);
  const loading = rows === null;
  const selRows = (rows || []).filter((r) => r.orig && selected.has(r._uid)).map((r) => r.orig);
  const selPis = [...new Set(selRows.map((r) => r.pi_number))];
  const selShipments = [...new Set(selRows.map((r) => r.shipment_id))];

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <form onSubmit={(e) => { e.preventDefault(); runSearch({ query: query.trim(), list: null, notFound: [] }); }}
          style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 10px" }}>
          <Search size={13} style={{ color: C.t3 }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search"
            placeholder={kind === "orders" ? "PI, Shipment Id, BOE No, SKU, product or supplier…" : "Shipment Id, PI, BOE No, SKU, product or supplier…"}
            style={{ border: "none", background: "transparent", fontSize: 12, color: C.t1, width: 300, outline: "none" }} />
        </form>
        <button style={ghostBtn} onClick={() => setDialog({ type: "bulk" })}><ListPlus size={13} /> Bulk Search</button>
        <span style={{ flex: 1 }} />
        <button style={ghostBtn} onClick={() => downloadTemplate(kind)}><FileSpreadsheet size={13} /> Template</button>
        <button style={disabled(ghostBtn, busy)} disabled={busy} onClick={() => doExport("csv")}><Download size={13} /> CSV</button>
        <button style={disabled(primaryBtn, busy)} disabled={busy} onClick={() => doExport("xlsx")}><Download size={13} /> Excel</button>
      </div>

      {applied.list && (
        <div style={banner(applied.notFound.length ? "warn" : "ok")}>
          <b>Bulk search:</b> {applied.list.length} value{applied.list.length === 1 ? "" : "s"} · {(rows?.length ?? 0).toLocaleString("en-IN")} rows found.
          {applied.notFound.length > 0 && <> Not found ({applied.notFound.length}): {applied.notFound.join(", ")}</>}
          <button onClick={() => runSearch({ query: "", list: null, notFound: [] })} style={{ ...ghostBtn, padding: "2px 8px", marginLeft: 10, display: "inline-flex" }}><X size={12} /> Clear</button>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button style={chipBtn} onClick={addRow}><Plus size={13} /> Add {spec.noun}</button>
        <button style={disabled({ ...chipBtn, ...(dirtyCount ? chipHot : {}) }, busy)} onClick={saveGrid} disabled={busy}><Save size={13} /> Save / Update{dirtyCount ? ` (${dirtyCount})` : ""}</button>
        <button style={chipBtn} onClick={() => runSearch(applied)} disabled={busy}><RefreshCw size={13} /> Reload</button>
        {kind === "orders" && (
          <>
            <button style={disabled(chipBtn, !selPis.length)} disabled={!selPis.length} onClick={() => setDialog({ type: "pi" })}><CreditCard size={13} /> PI actions{selPis.length ? ` (${selPis.length} PI)` : ""}</button>
            <button style={disabled(chipBtn, !selPis.length)} disabled={!selPis.length} onClick={() => setDialog({ type: "create", pis: selPis })} title="Tick lines of one or more PIs"><Ship size={13} /> Create shipment{selPis.length ? ` (${selPis.length} PI)` : ""}</button>
          </>
        )}
        {kind === "shipments" && (
          <>
            <button style={disabled(chipBtn, selShipments.length !== 1)} disabled={selShipments.length !== 1} onClick={() => setDialog({ type: "edit", shipmentId: selShipments[0] })} title="Tick a line of one shipment"><PencilLine size={13} /> Edit shipment</button>
            <button style={chipBtn} onClick={() => setDialog({ type: "create", pis: [] })}><Ship size={13} /> Create shipment</button>
          </>
        )}
        <span style={{ fontSize: 11, color: C.t3, fontFamily: "monospace", marginLeft: 4 }}>
          {loading ? "loading…" : applied.list ? `${rows.length} rows` : `${rows.filter((r) => r.orig).length} of ${total.toLocaleString("en-IN")} rows${applied.query ? " (filtered)" : ""}${total > PAGE ? " · search or export for the rest" : ""}`}
          {selected.size ? ` · ${selected.size} ticked` : ""}
        </span>
      </div>

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "62vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr>
              <th style={th("left", { height: 26, boxSizing: "border-box", padding: "5px 8px", zIndex: 4, left: 0 })} />
              {groups.map((g, i) => (
                <th key={g.key + i} colSpan={g.n + (i === groups.length - 1 ? 1 : 0)}
                  style={th("left", { height: 26, boxSizing: "border-box", padding: "5px 12px", fontSize: 10, color: C.t3, letterSpacing: 0.6, borderLeft: `2px solid ${C.border}`, zIndex: 3 })}>
                  {GROUP_LABEL[kind][g.key]}
                </th>
              ))}
            </tr>
            <tr>
              <th style={th("left", { top: 26, width: 30, padding: "8px", zIndex: 4, left: 0 })}>
                <input type="checkbox" aria-label="Tick all rows" checked={!!rows?.length && rows.filter((r) => r.orig).every((r) => selected.has(r._uid))}
                  onChange={(e) => setSelected(e.target.checked ? new Set((rows || []).filter((r) => r.orig).map((r) => r._uid)) : new Set())} />
              </th>
              {cols.map((f, i) => (
                <th key={f.key} title={[f.desc, f.req ? "Required." : null, f.edit ? null : "Calculated."].filter(Boolean).join(" ")}
                  style={th(f.type === "num" || f.type === "int" ? "right" : "left", { top: 26, minWidth: f.w, borderLeft: i && cols[i - 1].group !== f.group ? `2px solid ${C.border}` : undefined })}>
                  {f.label}{f.req && <span style={{ color: C.red }}> *</span>}{!f.edit && <span style={{ color: C.t3 }}> ƒ</span>}
                </th>
              ))}
              <th style={th("left", { top: 26, width: 30 })} />
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={cols.length + 2} style={{ padding: "32px 16px" }}><LoadingLine rows={4} label={`Loading ${spec.label.toLowerCase()}`}>Loading…</LoadingLine></td></tr>}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={cols.length + 2} style={{ padding: "32px 16px", textAlign: "center", color: C.t3, fontSize: 13 }}>
                {applied.query || applied.list ? "No rows match this search." : `No ${spec.label.toLowerCase()} yet. Download the template, fill it in and upload — or add a row here.`}
              </td></tr>
            )}
            {!loading && rows.map((r) => {
              const dirty = new Set(r.orig ? dirtyKeys(spec, r) : []);
              const isNew = !r.orig;
              return (
                <tr key={r._uid} title={r.errors.length ? r.errors.join("\n") : undefined}>
                  <td style={{ padding: "0 8px", borderBottom: "1px solid #F0ECE3", position: "sticky", left: 0, zIndex: 1, background: r.errors.length ? "#FEF2F2" : C.card,
                    boxShadow: r.errors.length ? `inset 3px 0 0 ${C.red}` : isNew ? `inset 3px 0 0 ${C.accent}` : undefined }}>
                    {!isNew && <input type="checkbox" aria-label="Tick row" checked={selected.has(r._uid)} onChange={() => toggle(r._uid)} />}
                  </td>
                  {cols.map((f, i) => {
                    const cellDirty = dirty.has(f.key) || (isNew && String(r.vals[f.key] ?? "").trim() !== "");
                    const tdStyle = { padding: 0, borderBottom: "1px solid #F0ECE3", background: r.errors.length ? "#FEF2F2" : cellDirty ? "#FEF3C7" : C.card,
                      borderLeft: i && cols[i - 1].group !== f.group ? `2px solid ${C.border}` : undefined };
                    if (!f.edit) return <td key={f.key} style={{ ...tdStyle, padding: "8px 12px", textAlign: f.type === "num" ? "right" : "left", fontFamily: f.type === "num" ? "monospace" : "inherit", color: C.t2, whiteSpace: "nowrap" }}><Calc f={f} row={r.orig} onShipped={() => r.orig && setDialog({ type: "shipped", orderLineId: r.orig.row_id })} /></td>;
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

      {rows?.some((r) => r.errors.length) && (
        <div style={{ ...banner("error"), marginTop: 10 }}>
          {rows.filter((r) => r.errors.length).slice(0, 10).map((r) => (
            <div key={r._uid}><b>{[r.vals.pi_number, r.vals.shipment_id, r.vals.sku || r.vals.product_description].filter(Boolean).join(" · ") || "New row"}</b>: {r.errors.join("; ")}</div>
          ))}
        </div>
      )}

      <p style={{ fontSize: 11.5, color: C.t3, marginTop: 12, lineHeight: 1.6 }}>
        {kind === "orders"
          ? <><strong style={{ color: C.t2 }}>One row per product in a PI.</strong> Changing a PI column (payment, dates, Order No.) on one line changes it for the whole PI. Grey readiness dates are calculated (order date + lead time); type a date to set it. Shipped and Pending come from the shipments: click Shipped to see them.</>
          : <><strong style={{ color: C.t2 }}>One row per product in a shipment.</strong> A shipment can carry several PIs, batches and suppliers. Changing a shipment column (mode, dates, inward) on one line changes it for the whole shipment; use Edit shipment for several BOEs. Link rows to order lines on the Needs Linking tab.</>}
        {" "}Rows missing from an upload are never deleted; a blank cell in a file keeps the saved value, a cell cleared here clears it.
        {" "}Unsaved cells are <span style={{ background: "#FEF3C7", padding: "0 4px", borderRadius: 3 }}>highlighted</span>.
      </p>

      <datalist id="io-uom">{CHOICES.uom.map((u) => <option key={u} value={u} />)}</datalist>
      {dialog?.type === "bulk" && <BulkSearch kind={kind} initial={applied.list || []} onClose={() => setDialog(null)} onSearch={(list) => { setDialog(null); runSearch({ query: "", list, notFound: [] }); }} />}
      {dialog?.type === "pi" && <PiActions pis={selPis} onClose={() => setDialog(null)} onDone={(msg) => { setDialog(null); flash("ok", msg); afterChange(); }} />}
      {(dialog?.type === "create" || dialog?.type === "edit") && (
        <ShipmentEditor key={dialog.shipmentId ?? "new"} mode={dialog.type} pis={dialog.pis} shipmentId={dialog.shipmentId} onClose={() => setDialog(null)}
          onDone={(msg, tone = "ok") => { setDialog(null); flash(tone, msg); afterChange(); }} />
      )}
      {dialog?.type === "shipped" && <LineShipments orderLineId={dialog.orderLineId} onClose={() => setDialog(null)} onOpenShipment={(id) => setDialog({ type: "edit", shipmentId: id })} />}
    </>
  );
}

function Calc({ f, row, onShipped }) {
  const v = row?.[f.key];
  if (f.key === "shipped_qty" && row) {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
        {row.waiting_link > 0 && <span title={`${row.waiting_link} shipment line(s) of this supplier and order number are waiting to be linked`} style={{ fontSize: 10.5, fontFamily: "inherit", background: "#FEF3C7", color: "#92400E", borderRadius: 999, padding: "1px 6px" }}>{row.waiting_link} waiting</span>}
        <button onClick={onShipped} title="See the shipments" style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: C.accent, textDecoration: "underline dotted", fontFamily: "monospace", fontSize: "inherit" }}>{fmtNum(v ?? 0)}</button>
      </span>
    );
  }
  if (f.type === "list") return (v || []).length ? <span style={{ color: "#92400E", fontSize: 11.5 }}>{v.join(", ")}</span> : null;
  if (f.key === "order_value" && row && row.rate_usd == null) return <span style={{ color: "#92400E", fontFamily: "inherit" }}>Rate missing</span>;
  if (f.key === "pending_status" || f.key === "status" || f.key === "link_status") return <Chip value={v} />;
  if (f.type === "num") return fmtNum(v);
  return v ?? "";
}

function Cell({ f, row, onChange }) {
  const v = row.vals[f.key] ?? "";
  const base = { width: "100%", boxSizing: "border-box", border: "none", background: "transparent", padding: "9px 12px", fontSize: 12.5, color: C.t1, outline: "none", fontFamily: "inherit" };
  const list = CHOICES[f.choices ?? f.key];
  if ((f.type === "choice" || f.type === "bool") && list) {
    return (
      <select value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} style={{ ...base, padding: "8px 8px", cursor: "pointer" }}>
        <option value="">—</option>
        {list.map((c) => <option key={c} value={c}>{c}</option>)}
        {v && !list.includes(v) && <option value={v}>{v}</option>}
      </select>
    );
  }
  if (f.type === "date") {
    const calculated = f.key === "est_readiness_date" && row.orig?.readiness_calculated && v === row.init[f.key];
    return <input type="date" value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} title={calculated ? "Calculated: order date + lead time" : undefined}
      style={{ ...base, padding: "7px 10px", color: calculated ? C.t3 : C.t1, fontStyle: calculated ? "italic" : "normal" }} />;
  }
  const numeric = f.type === "num" || f.type === "int";
  return <input value={v} onChange={(e) => onChange(e.target.value)} aria-label={f.label} inputMode={numeric ? "decimal" : undefined} list={f.choices ? `io-${f.choices}` : undefined}
    placeholder={row.orig ? undefined : f.label} style={{ ...base, textAlign: numeric ? "right" : "left", fontFamily: numeric ? "monospace" : "inherit" }} />;
}
