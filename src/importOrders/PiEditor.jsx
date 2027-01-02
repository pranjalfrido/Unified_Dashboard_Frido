// New PI / Edit PI / Copy as new PI.
//   PI details once at the top, products in a table below, totals at the bottom.
//   Products: type by hand (SKU picker from the SKU master, add 1 or 5 rows), paste from Excel, or
//   read a file (this PI's products only). A product already in the table is updated, not added twice.
//   Save as draft allows missing quantities (new PIs and drafts only). Save PI needs PI Number,
//   supplier, and for each product a SKU or name and a quantity above zero.
// Edit PI: changed boxes turn yellow and the top lists each change (old → new). Shipped and Pending
// are read-only; quantity cannot go below shipped; a shipped product cannot be removed. If someone
// else saved the PI after it was opened, their changes are shown before overwriting. Undo this save,
// View history, Cancel this PI.
import { useEffect, useMemo, useRef, useState } from "react";
import { X, Save, Plus, Trash2, ClipboardPaste, FileUp, History, Undo2, Ban, RotateCcw, FileClock, PauseCircle, CheckCircle2 } from "lucide-react";
import { CHOICES } from "./schema.js";
import { getContext, piAction, piDetail, piHistory, savePi, undoUpload } from "./api.js";
import { readSheet } from "./parse.js";
import { emptyProduct, finishProduct, mergeProducts, parsePaste, productKey, productsFromRows } from "./products.js";
import { checkSku } from "./skuCheck.js";
import { C, overlay, modal, ghostBtn, primaryBtn, chipBtn, disabled, banner, th, fmtNum, field, input } from "./ui.js";
import { Chip } from "./Chip.jsx";
import { SkuBadge, SkuSummary } from "./SkuStatus.jsx";
import { useSkuMaster } from "./skuMaster.js";
import { dmy } from "./files.js";

const DETAILS = [
  { key: "pi_number", label: "PI Number *", mono: true },
  { key: "supplier_name", label: "Supplier *", list: "io-pi-sup" },
  { key: "supplier_order_no", label: "Order No." },
  { key: "order_date", label: "Order Date", date: true },
  { key: "po_number", label: "PO Number", mono: true },
  { key: "inco_term", label: "Inco Term", choice: "inco_term" },
  { key: "est_readiness_date", label: "Ready by", date: true },
  { key: "payment_status", label: "Payment Status", choice: "payment_status" },
  { key: "advance_amount_usd", label: "Advance Amount ($)", num: true },
  { key: "advance_payment_date", label: "Advance Payment Date", date: true },
  { key: "balance_amount_usd", label: "Balance Amount ($)", num: true },
  { key: "balance_payment_date", label: "Balance Payment Date", date: true },
];
const LINE_FIELDS = ["sku", "product_description", "order_qty", "uom", "rate_usd", "est_readiness_date", "priority", "remarks"];
const LABEL = { sku: "SKU", product_description: "Product", order_qty: "Qty", uom: "UOM", rate_usd: "Rate", est_readiness_date: "Ready by", priority: "Priority", remarks: "Remarks" };
const s = (v) => (v == null ? "" : String(v));
const n = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
const blankValues = () => Object.fromEntries([...DETAILS.map((d) => [d.key, ""]), ["remarks", ""]]);
const numStr = (v) => (v == null || v === "" ? "" : String(Number(v)));
const lineFrom = (l) => ({ ...emptyProduct(), id: l.id, line_no: l.line_no, sku: s(l.sku), product_description: s(l.product_description), order_qty: numStr(l.order_qty),
  uom: s(l.uom), rate_usd: numStr(l.rate_usd), est_readiness_date: s(l.est_readiness_date), priority: l.priority === "Important" ? "Important" : "", remarks: s(l.remarks),
  shipped: n(l.shipped_qty), pending: l.pending_qty, has_shipments: !!l.has_shipments, bad: {} });

// mode: "new" | "edit" | "copy" (id = the PI to copy)
export default function PiEditor({ mode: startMode, id, onClose, onDone, onCreateShipment }) {
  // A new PI or a copy becomes an edit of the saved PI after its first save.
  const [mode, setMode] = useState(startMode);
  const master = useSkuMaster();
  const [piId, setPiId] = useState(mode === "edit" ? id : null);
  const [values, setValues] = useState(blankValues);
  const [init, setInit] = useState(null);         // saved values + lines (edit), for yellow boxes and the change list
  const [rows, setRows] = useState(() => (mode === "new" ? [emptyProduct(), emptyProduct(), emptyProduct()] : null));
  const [state, setState] = useState(mode === "edit" ? null : "New");
  const [stamp, setStamp] = useState(null);       // last_updated_at when opened
  const [suppliers, setSuppliers] = useState([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState(null);         // { kind, text }
  const [serverErr, setServerErr] = useState({}); // row key → messages
  const [theirs, setTheirs] = useState(null);     // someone else's changes since opened
  const [lastSave, setLastSave] = useState(null); // { id, undone }
  const [paste, setPaste] = useState(null);       // text while the paste box is open
  const [history, setHistory] = useState(null);
  const fileRef = useRef(null);

  const apply = (d, asCopy) => {
    const v = { ...blankValues(), ...Object.fromEntries(Object.keys(blankValues()).map((k) => [k, k.endsWith("_usd") ? numStr(d.pi[k]) : s(d.pi[k])])) };
    const ls = d.lines.map(lineFrom);
    if (asCopy) {
      setValues({ ...v, pi_number: "", payment_status: "", advance_amount_usd: "", advance_payment_date: "", balance_amount_usd: "", balance_payment_date: "" });
      setRows(ls.map((l) => finishProduct({ ...l, id: undefined, shipped: 0, pending: null, has_shipments: false, key: emptyProduct().key }, master)));
      setInit(null); setState("New");
    } else {
      setValues(v); setRows(ls); setInit({ values: v, lines: new Map(ls.map((l) => [l.id, l])) });
      setState(d.pi.state); setStamp(d.pi.last_updated_at);
    }
  };
  const load = async (pid, asCopy) => apply(await piDetail(pid), asCopy);

  useEffect(() => {
    let live = true;
    getContext().then((c) => live && setSuppliers(c.suppliers || []), () => {});
    if (mode !== "new") piDetail(id).then((d) => live && apply(d, mode === "copy"), (e) => live && setErr(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Products ──
  const setRow = (k, f, v) => {
    setRows((rs) => rs.map((r) => (r.key === k ? finishProduct({ ...r, [f]: v, bad: { ...r.bad, [f]: undefined } }, null) : r)));
    setServerErr((e) => ({ ...e, [k]: undefined }));
  };
  // SKU typed: spelling and name from the master once it is found
  const onSkuBlur = (r) => {
    const c = checkSku(r.sku, master);
    if (c.status === "found" && (c.sku !== r.sku || !r.product_description)) {
      setRows((rs) => rs.map((x) => (x.key === r.key ? finishProduct({ ...x, sku: c.sku, product_description: x.product_description || c.name || "" }, null) : x)));
    }
  };
  const addRows = (k) => setRows((rs) => [...rs, ...Array.from({ length: k }, emptyProduct)]);
  const removeRow = (r) => setRows((rs) => rs.filter((x) => x.key !== r.key));
  const addProducts = (incoming, how) => {
    const m = mergeProducts(rows, incoming, master);
    setRows(m.rows);
    const bad = incoming.filter((p) => Object.keys(p.bad).some((f) => f !== "order_qty" || !draftOk)).length;
    setNote({ kind: bad ? "warn" : "ok", text: `${how}: ${m.added} added, ${m.updated} updated${m.unchanged ? `, ${m.unchanged} already in the table` : ""}.${bad ? ` ${bad} row${bad === 1 ? " has" : "s have"} cells to fix (marked red).` : ""}` });
  };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const sh = readSheet(new Uint8Array(reader.result), f.name);
        const { products, skipped } = productsFromRows(sh.aoa, master);
        if (!products.length) { setNote({ kind: "error", text: "No products found in the file. It needs a SKU or Product column." }); return; }
        addProducts(products, `From ${f.name}${skipped ? ` (${skipped} total row${skipped === 1 ? "" : "s"} ignored)` : ""}`);
      } catch (x) { setNote({ kind: "error", text: `Couldn't read the file: ${x.message}` }); }
    };
    reader.readAsArrayBuffer(f);
  };

  const filled = (rows || []).filter((r) => productKey(r) || LINE_FIELDS.some((f) => s(r[f])));
  const draftOk = mode !== "edit" || state === "Draft";
  const totals = filled.reduce((a, r) => ({ qty: a.qty + n(r.order_qty), value: a.value + n(r.order_qty) * n(r.rate_usd) }), { qty: 0, value: 0 });

  // ── Changes (edit) ──
  const changes = useMemo(() => {
    if (!init || !rows) return [];
    const out = [];
    for (const d of [...DETAILS, { key: "remarks", label: "Remarks" }]) {
      if (s(values[d.key]) !== s(init.values[d.key])) out.push({ field: d.label.replace(" *", ""), old: init.values[d.key], now: values[d.key] });
    }
    const seen = new Set();
    for (const r of filled) {
      const o = r.id && init.lines.get(r.id);
      if (!o) { out.push({ field: `Added ${r.sku || r.product_description}`, old: "", now: r.order_qty }); continue; }
      seen.add(r.id);
      for (const f of LINE_FIELDS) if (s(r[f]) !== s(o[f])) out.push({ field: `${o.sku || o.product_description} · ${LABEL[f]}`, old: o[f], now: r[f] });
    }
    for (const [lid, o] of init.lines) if (!seen.has(lid)) out.push({ field: `Removed ${o.sku || o.product_description}`, old: o.order_qty, now: "" });
    return out;
  }, [init, values, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = mode === "edit" ? changes.length > 0 : !!(values.pi_number || values.supplier_name || filled.length);
  const changedBox = (k) => init && s(values[k]) !== s(init.values[k]);
  const changedCell = (r, f) => init && r.id && init.lines.get(r.id) && s(r[f]) !== s(init.lines.get(r.id)[f]);

  // ── Save ──
  const check = (draft) => {
    const e = [];
    if (!s(values.pi_number).trim()) e.push("PI Number missing");
    if (!s(values.supplier_name).trim()) e.push("Supplier missing");
    if (!filled.length && !draft) e.push("Add at least one product");
    const keys = new Map();
    for (const r of filled) {
      const k = productKey(r);
      if (!k) e.push(`Row ${rows.indexOf(r) + 1}: SKU or product name missing`);
      else if (keys.has(k)) e.push(`${r.sku || r.product_description} is in the table twice`);
      keys.set(k, true);
      if (!draft && !(n(r.order_qty) > 0)) e.push(`${r.sku || r.product_description || `Row ${rows.indexOf(r) + 1}`}: quantity must be above zero`);
      if (r.shipped && n(r.order_qty) < r.shipped) e.push(`${r.sku || r.product_description}: quantity cannot go below the ${fmtNum(r.shipped)} already shipped`);
      for (const f of ["rate_usd", "est_readiness_date", "priority"]) if (r.bad[f]) e.push(`${r.sku || r.product_description}: ${LABEL[f]} ${r.bad[f]}`);
    }
    return e;
  };

  const save = async ({ draft = false, confirmStale = false } = {}) => {
    const problems = check(draft);
    if (problems.length) { setErr(`Not saved:\n${[...new Set(problems)].slice(0, 8).join("\n")}`); return; }
    const sent = filled;
    const payload = {
      id: piId, last_updated_at: stamp, confirm_stale: confirmStale, draft,
      values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, s(v).trim() === "" ? null : s(v).trim()])),
      lines: sent.map((r) => ({ ...(r.id ? { id: r.id } : {}), line_no: r.line_no ?? null,
        ...Object.fromEntries(LINE_FIELDS.map((f) => [f, s(r[f]).trim() === "" ? null : s(r[f]).trim()])), priority: r.priority || "Normal" })),
    };
    setBusy("Saving…"); setErr(""); setServerErr({}); setTheirs(null);
    try {
      const res = await savePi(payload);
      if (res.needs_confirm) { setTheirs(res.their_changes || []); return; }
      if (!res.saved) {
        const byRow = {};
        const top = [];
        for (const e of res.errors || []) {
          if (e.line != null && sent[e.line]) (byRow[sent[e.line].key] ||= []).push(e.message); else top.push(e.message);
        }
        setServerErr(byRow);
        setErr(`Not saved. ${[...top, ...Object.values(byRow).flat()].slice(0, 6).join("; ")}`);
        return;
      }
      setPiId(res.id); setMode("edit");
      setLastSave({ id: res.save_id, undone: false });
      await load(res.id, false);
      const w = (res.warnings || []);
      setNote({ kind: w.length ? "warn" : "ok", text: `${res.state === "Draft" ? "Saved as a draft" : "Saved"}${res.changes?.length ? ` · ${res.changes.length} change${res.changes.length === 1 ? "" : "s"}` : ""}.${w.length ? ` ${w.slice(0, 3).join("; ")}${w.length > 3 ? " …" : ""}` : ""}` });
      onDone?.(null);
    } catch (e) { setErr(`Save failed — nothing was saved: ${e.message}`); } finally { setBusy(""); }
  };

  const undoSave = async (saveId, confirm = false) => {
    setBusy("Undoing…"); setErr("");
    try {
      const r = await undoUpload(saveId, confirm);
      if (r.needs_confirm) {
        setBusy("");
        const list = r.conflicts.slice(0, 5).map((c) => c.what).join(", ");
        if (window.confirm(`Some of it was changed again after this save (${list}). Undo anyway?`)) await undoSave(saveId, true);
        return;
      }
      if (lastSave?.id === saveId) setLastSave({ id: saveId, undone: true });
      if (piId) await load(piId, false).catch(() => { setErr("The PI was removed by the undo."); });
      if (history) setHistory(await piHistory(piId).catch(() => null));
      setNote({ kind: "ok", text: `Save undone: ${r.restored} put back, ${r.removed} removed.` });
      onDone?.(null);
    } catch (e) { setErr(`Undo failed: ${e.message}`); } finally { setBusy(""); }
  };

  const stateAction = async (action, label) => {
    if (dirty && !window.confirm("You have unsaved changes. They will be lost. Continue?")) return;
    if (action === "cancel" && !window.confirm(`Cancel PI ${values.pi_number}? Nothing stays pending on it (its products and shipments are kept).`)) return;
    setBusy(`${label}…`);
    try { await piAction([values.pi_number], action, {}); await load(piId, false); setNote({ kind: "ok", text: `PI ${label.toLowerCase()}.` }); onDone?.(null); }
    catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const showHistory = async () => {
    if (history) { setHistory(null); return; }
    setBusy("Loading history…");
    try { setHistory(await piHistory(piId)); } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const close = () => { if (!dirty || window.confirm("Close without saving your changes?")) onClose(); };
  const title = mode === "edit" ? `Edit PI ${init?.values.pi_number ?? ""}` : mode === "copy" ? "New PI (copy)" : "New PI";
  const cellStyle = (r, f, extra = {}) => ({ ...input, padding: "4px 6px", width: "100%", boxSizing: "border-box",
    background: r.bad[f] || (f === "sku" && r.bad.item) ? "#FEE2E2" : changedCell(r, f) ? "#FEF3C7" : C.card,
    borderColor: r.bad[f] || (f === "sku" && r.bad.item) ? "#F87171" : C.border, ...extra });
  const showQtyBad = (r) => r.bad.order_qty && (r.bad.order_qty !== "Quantity missing" || !draftOk || productKey(r));

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label={title}>
      <div style={modal(1300)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{title} {state && state !== "New" && <Chip value={state} />}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>PI details once; every product is saved as its own row.</div>
          </div>
          <button onClick={close} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "14px 18px", overflow: "auto", flex: 1 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {busy && <div style={banner("warn")} role="status">{busy}</div>}
          {note && <div style={banner(note.kind)} role="status">{note.text}
            {lastSave && !lastSave.undone && note.kind !== "error" && <button style={{ ...ghostBtn, padding: "2px 8px", marginLeft: 10, display: "inline-flex" }} onClick={() => undoSave(lastSave.id)}><Undo2 size={12} /> Undo this save</button>}
          </div>}
          {theirs && (
            <div style={banner("warn")} role="alert">
              <b>Someone else changed this PI after you opened it:</b>
              {theirs.slice(0, 10).map((c, i) => (
                <div key={i}>· {c.by ?? "Someone"} {c.action} {c.what}{c.changes?.length ? `: ${c.changes.map((x) => `${x.field} ${showV(x.old)} → ${showV(x.new)}`).join(", ")}` : ""} ({new Date(c.changed_at).toLocaleString("en-IN")})</div>
              ))}
              <div style={{ marginTop: 6, display: "flex", gap: 8 }}>
                <button style={{ ...primaryBtn, padding: "4px 10px" }} onClick={() => save({ draft: state === "Draft", confirmStale: true })}>Save mine over theirs</button>
                <button style={{ ...ghostBtn, padding: "4px 10px" }} onClick={() => { setTheirs(null); load(piId, false); }}>Load their version (drop mine)</button>
              </div>
            </div>
          )}
          {state === "Draft" && <div style={banner("warn")}>This PI is a draft. It is not tracked until it is saved with every quantity.</div>}
          {state === "Cancelled" && <div style={banner("warn")}>This PI is cancelled: nothing is pending on it.</div>}

          {changes.length > 0 && (
            <div style={{ border: "1px solid #FDE68A", background: "#FFFBEB", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 12.5 }}>
              <b>{changes.length} change{changes.length === 1 ? "" : "s"} not saved yet</b>
              {changes.slice(0, 12).map((c, i) => <div key={i}>{c.field}: <span style={{ color: C.t3 }}>{showV(c.old)}</span> → <b>{showV(c.now)}</b></div>)}
              {changes.length > 12 && <div style={{ color: C.t3 }}>… and {changes.length - 12} more</div>}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: 10, marginBottom: 10 }}>
            {DETAILS.map((d) => {
              const st = { ...input, background: changedBox(d.key) ? "#FEF3C7" : C.card, fontFamily: d.mono ? "monospace" : "inherit" };
              const set = (e) => setValues((v) => ({ ...v, [d.key]: e.target.value }));
              return (
                <label key={d.key} style={field}>{d.label}
                  {d.choice
                    ? <select value={s(values[d.key])} onChange={set} style={st}><option value="">—</option>{CHOICES[d.choice].map((c) => <option key={c}>{c}</option>)}</select>
                    : <input type={d.date ? "date" : "text"} inputMode={d.num ? "decimal" : undefined} list={d.list} value={s(values[d.key])} onChange={set} style={st} />}
                </label>
              );
            })}
          </div>
          <label style={{ ...field, marginBottom: 14 }}>PI remarks
            <input value={s(values.remarks)} onChange={(e) => setValues((v) => ({ ...v, remarks: e.target.value }))} style={{ ...input, background: changedBox("remarks") ? "#FEF3C7" : C.card }} />
          </label>
          <datalist id="io-pi-sup">{suppliers.map((x) => <option key={x.id} value={x.name} />)}</datalist>
          <datalist id="io-skus">{master?.available && [...master.map.values()].map((m) => <option key={m.sku} value={m.sku}>{m.name}</option>)}</datalist>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginRight: 6 }}>Products</div>
            <button style={chipBtn} onClick={() => addRows(1)}><Plus size={13} /> Add 1 row</button>
            <button style={chipBtn} onClick={() => addRows(5)}><Plus size={13} /> Add 5 rows</button>
            <button style={chipBtn} onClick={() => setPaste(paste == null ? "" : null)}><ClipboardPaste size={13} /> Paste from Excel</button>
            <button style={chipBtn} onClick={() => fileRef.current?.click()}><FileUp size={13} /> Upload a file</button>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={onFile} style={{ display: "none" }} aria-label="File with this PI's products" />
            <span style={{ fontSize: 12, color: C.t3 }}>Ready by empty = same as the PI.</span>
          </div>
          {paste != null && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, marginBottom: 10 }}>
              <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 6 }}>Paste rows copied from Excel (tab, semicolon or space separated, with or without a header row). Columns without a header: SKU, Product, Qty, UOM, Rate, Ready by.</div>
              <textarea autoFocus aria-label="Pasted products" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)}
                placeholder={"SKU\tProduct\tQty\tUOM\tRate\nFR-3DEM-B1\tMemory foam cushion\t500\tNOS\t2.4"}
                style={{ width: "100%", boxSizing: "border-box", fontFamily: "monospace", fontSize: 12.5, padding: 8, border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1 }} />
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <button style={disabled(primaryBtn, !paste.trim())} disabled={!paste.trim()} onClick={() => { const r = parsePaste(paste, master); addProducts(r.products, "Pasted"); setPaste(null); }}>Add to the table</button>
                <button style={ghostBtn} onClick={() => setPaste(null)}>Cancel</button>
              </div>
            </div>
          )}

          <SkuSummary values={filled.map((r) => r.sku)} master={master} />

          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "46vh" }}>
            <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5, tableLayout: "fixed", minWidth: 1180 }}>
              <colgroup>
                <col style={{ width: 34 }} /><col style={{ width: 150 }} /><col style={{ width: 150 }} /><col style={{ width: 220 }} /><col style={{ width: 90 }} /><col style={{ width: 70 }} />
                <col style={{ width: 80 }} /><col style={{ width: 130 }} /><col style={{ width: 105 }} /><col style={{ width: 150 }} /><col style={{ width: 80 }} /><col style={{ width: 80 }} /><col style={{ width: 36 }} />
              </colgroup>
              <thead><tr>
                {["#", "SKU", "SKU check", "Product", "Qty *", "UOM", "Rate ($)", "Ready by", "Priority", "Remarks", "Shipped", "Pending", ""].map((h, i) => (
                  <th key={i} style={th(["Qty *", "Rate ($)", "Shipped", "Pending"].includes(h) ? "right" : "left", { padding: "8px 6px" })}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {!rows && <tr><td colSpan={13} style={{ padding: 16, color: C.t3 }}>Loading…</td></tr>}
                {(rows || []).map((r, i) => {
                  const se = serverErr[r.key] || [];
                  const msgs = [...Object.entries(r.bad).filter(([f, m]) => m && (f !== "order_qty" || showQtyBad(r))).map(([f, m]) => (f === "item" ? m : `${LABEL[f]}: ${m}`)), ...se];
                  const td = { padding: "3px 6px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top", background: se.length ? "#FEF2F2" : C.card };
                  return (
                    <tr key={r.key}>
                      <td style={{ ...td, color: C.t3, fontFamily: "monospace", paddingTop: 8 }} title={msgs.join("\n") || undefined}>{i + 1}{msgs.length > 0 && <span style={{ color: C.red }}> !</span>}</td>
                      <td style={td}><input aria-label={`SKU row ${i + 1}`} list="io-skus" value={r.sku} onChange={(e) => setRow(r.key, "sku", e.target.value.toUpperCase())} onBlur={() => onSkuBlur(r)} style={cellStyle(r, "sku", { fontFamily: "monospace" })} /></td>
                      <td style={{ ...td, paddingTop: 6 }}>{(r.sku || r.product_description) && <SkuBadge value={r.sku} master={master} onUse={(v) => { setRow(r.key, "sku", v); setTimeout(() => onSkuBlur({ ...r, sku: v }), 0); }} />}</td>
                      <td style={td}><input aria-label={`Product row ${i + 1}`} value={r.product_description} onChange={(e) => setRow(r.key, "product_description", e.target.value)} style={cellStyle(r, "product_description")} /></td>
                      <td style={td}><input aria-label={`Qty row ${i + 1}`} inputMode="decimal" value={r.order_qty} onChange={(e) => setRow(r.key, "order_qty", e.target.value)}
                        style={cellStyle(r, "order_qty", { textAlign: "right", fontFamily: "monospace", ...(showQtyBad(r) ? {} : { background: changedCell(r, "order_qty") ? "#FEF3C7" : C.card, borderColor: C.border }) })} /></td>
                      <td style={td}><input aria-label={`UOM row ${i + 1}`} list="io-uom" value={r.uom} onChange={(e) => setRow(r.key, "uom", e.target.value.toUpperCase())} style={cellStyle(r, "uom")} /></td>
                      <td style={td}><input aria-label={`Rate row ${i + 1}`} inputMode="decimal" value={r.rate_usd} onChange={(e) => setRow(r.key, "rate_usd", e.target.value)} style={cellStyle(r, "rate_usd", { textAlign: "right", fontFamily: "monospace" })} /></td>
                      <td style={td}><input aria-label={`Ready by row ${i + 1}`} type={r.bad.est_readiness_date ? "text" : "date"} value={r.est_readiness_date} onChange={(e) => setRow(r.key, "est_readiness_date", e.target.value)} style={cellStyle(r, "est_readiness_date")} title={values.est_readiness_date ? `Empty = ${dmy(values.est_readiness_date)} (the PI's)` : "Empty = same as the PI"} /></td>
                      <td style={td}><select aria-label={`Priority row ${i + 1}`} value={r.priority} onChange={(e) => setRow(r.key, "priority", e.target.value)} style={cellStyle(r, "priority")}><option value="">Normal</option><option>Important</option></select></td>
                      <td style={td}><input aria-label={`Remarks row ${i + 1}`} value={r.remarks} onChange={(e) => setRow(r.key, "remarks", e.target.value)} style={cellStyle(r, "remarks")} /></td>
                      <td style={{ ...td, textAlign: "right", fontFamily: "monospace", paddingTop: 8, color: C.t2 }}>{r.id ? fmtNum(r.shipped) : ""}</td>
                      <td style={{ ...td, textAlign: "right", fontFamily: "monospace", paddingTop: 8, color: C.t2 }}>{r.id ? (r.pending == null ? "—" : fmtNum(r.pending)) : ""}</td>
                      <td style={{ ...td, paddingTop: 6 }}>
                        <button aria-label={`Remove row ${i + 1}`} disabled={r.has_shipments} title={r.has_shipments ? "This product has shipments and cannot be removed" : "Remove this product"} onClick={() => removeRow(r)}
                          style={{ background: "transparent", border: "none", color: r.has_shipments ? C.t3 : C.red, cursor: r.has_shipments ? "not-allowed" : "pointer", padding: 2, display: "inline-flex" }}><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr>
                <td colSpan={4} style={{ padding: "8px 6px", fontSize: 12.5, color: C.t2 }}>{filled.length} product{filled.length === 1 ? "" : "s"}</td>
                <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: "monospace", fontWeight: 700 }}>{fmtNum(totals.qty)}</td>
                <td colSpan={2} style={{ padding: "8px 6px", textAlign: "right", fontSize: 12.5, color: C.t2 }}>Value</td>
                <td colSpan={2} style={{ padding: "8px 6px", fontFamily: "monospace", fontWeight: 700 }}>$ {fmtNum(totals.value)}</td>
                <td colSpan={4} />
              </tr></tfoot>
            </table>
          </div>
          <datalist id="io-uom">{CHOICES.uom.map((u) => <option key={u} value={u} />)}</datalist>

          {history && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", marginTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>History</div>
              {history.saves.map((x) => (
                <div key={x.id} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12.5, padding: "3px 0", borderTop: `1px solid ${C.border}` }}>
                  <span style={{ fontFamily: "monospace", color: C.t3 }}>{new Date(x.created_at).toLocaleString("en-IN")}</span>
                  <span>{x.kind === "pi" ? "Saved on screen" : x.kind === "orders" ? `Upload ${x.file_name ?? ""}` : x.kind}</span>
                  <span style={{ color: C.t3 }}>{x.by ?? ""}</span>
                  {x.undone_at ? <span style={{ color: C.t3 }}>undone</span> : <button style={{ ...ghostBtn, padding: "2px 8px" }} onClick={() => undoSave(x.id)}><Undo2 size={12} /> Undo</button>}
                </div>
              ))}
              <div style={{ maxHeight: 200, overflow: "auto", marginTop: 6 }}>
                {history.changes.slice(0, 200).map((c, i) => (
                  <div key={i} style={{ fontSize: 12, color: C.t2, padding: "2px 0" }}>
                    <span style={{ fontFamily: "monospace", color: C.t3 }}>{new Date(c.changed_at).toLocaleString("en-IN")}</span> · {c.what} {c.action}
                    {c.changes?.length ? `: ${c.changes.map((x) => `${x.field} ${showV(x.old)} → ${showV(x.new)}`).join(", ")}` : ""}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}`, flexWrap: "wrap" }}>
          {mode === "edit" && piId && state && (
            <span style={{ marginRight: "auto", display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              {state === "Cancelled"
                ? <button style={ghostBtn} disabled={!!busy} onClick={() => stateAction("restore", "Restored")}><RotateCcw size={13} /> Restore PI</button>
                : <button style={{ ...ghostBtn, color: C.red }} disabled={!!busy} onClick={() => stateAction("cancel", "Cancelled")}><Ban size={13} /> Cancel this PI</button>}
              {state === "Open" && <button style={ghostBtn} disabled={!!busy} onClick={() => stateAction("hold", "Put on hold")}><PauseCircle size={13} /> Hold</button>}
              {(state === "Open" || state === "Hold") && <button style={ghostBtn} disabled={!!busy} onClick={() => stateAction("close", "Closed")} title="Nothing more will come: what is not shipped shows as Closed short"><CheckCircle2 size={13} /> Close PI</button>}
              {(state === "Hold" || state === "Closed") && <button style={ghostBtn} disabled={!!busy} onClick={() => stateAction("reopen", "Reopened")}>Reopen</button>}
              <button style={ghostBtn} disabled={!!busy} onClick={showHistory}><History size={13} /> {history ? "Hide history" : "View history"}</button>
              {onCreateShipment && ["Open", "Hold"].includes(state) && <button style={ghostBtn} onClick={() => onCreateShipment(values.pi_number)}>Create shipment</button>}
            </span>
          )}
          {mode === "edit" && <button style={disabled(ghostBtn, !dirty || !!busy)} disabled={!dirty || !!busy} onClick={() => { load(piId, false); setErr(""); setServerErr({}); }}>Discard changes</button>}
          <button style={ghostBtn} onClick={close}>Close</button>
          {draftOk && <button style={disabled(ghostBtn, !!busy || !rows)} disabled={!!busy || !rows} onClick={() => save({ draft: true })}><FileClock size={13} /> Save as draft</button>}
          <button style={disabled(primaryBtn, !!busy || !rows || (mode === "edit" && !dirty && state !== "Draft"))} disabled={!!busy || !rows || (mode === "edit" && !dirty && state !== "Draft")} onClick={() => save()}><Save size={13} /> Save PI</button>
        </div>
      </div>
    </div>
  );
}

const showV = (v) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? dmy(String(v)) : String(v));
