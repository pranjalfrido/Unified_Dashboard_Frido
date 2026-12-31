// Create shipment / Edit shipment: one form for a shipment that can carry several PIs, batches and
// suppliers.
//   Top:    shipment details typed once (mode, dates, MBL, inward …) and the BOE list.
//   Below:  one row per line: PI, Batch, SKU, Ordered, Already Shipped (other shipments), Dispatched
//           Now, Total Shipped, Pending. Total Shipped and Pending change as you type.
// Create fills the next Shipment Id, each PI's next batch number and the pending quantities. Lines
// can be removed, another order added, or items that are not on an order (spare parts, samples).
// Paste a column or block copied from Excel into any editable cell. Saved in one go through
// import_orders_save_shipment (all or nothing); the Orders numbers follow by themselves.
import { useEffect, useMemo, useState } from "react";
import { X, Save, Plus, Trash2, Undo2, Ban, RotateCcw } from "lucide-react";
import { KINDS, CHOICES } from "./schema.js";
import { getContext, nextBatches, nextShipmentId, saveShipment, searchRows, shipmentAction, shipmentDetail } from "./api.js";
import { piKey } from "./clean.js";
import { C, overlay, modal, ghostBtn, primaryBtn, chipBtn, disabled, banner, th, fmtNum, field, input } from "./ui.js";
import { Chip } from "./Chip.jsx";

const HEAD = KINDS.shipments.fields.filter((f) => f.group === "shipment" && f.key !== "shipment_id");
const s = (v) => (v == null ? "" : String(v));
const n = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
let seq = 0;
const key = () => `l${++seq}`;

// Editable cells, in the order a pasted block fills them (left to right).
const EDIT = ["batch", "supplier_name", "sku", "product_description", "dispatched_qty", "inward_qty", "uom", "rate_usd", "supplier_invoice_no"];
const isOpen = (r) => ["Open", "Hold"].includes(r.line_state ?? "Open");

const fromOrderRow = (r, batch) => ({
  _k: key(), order_line_id: r.row_id, pi_number: r.pi_number, batch: s(batch), supplier_name: r.supplier_name ?? "",
  sku: s(r.sku), product_description: s(r.product_description), uom: s(r.uom), rate_usd: s(r.rate_usd), line_no: r.line_no,
  order_qty: r.order_qty, line_state: r.line_state, already: n(r.shipped_qty),
  dispatched_qty: n(r.pending_qty) > 0 ? s(r.pending_qty) : "", inward_qty: "", supplier_invoice_no: "", isNew: true,
});
const fromDetail = (l) => {
  const v = { batch: s(l.batch), supplier_name: s(l.supplier_name), sku: s(l.sku), product_description: s(l.product_description),
    dispatched_qty: s(l.dispatched_qty), inward_qty: s(l.inward_qty), uom: s(l.uom), rate_usd: s(l.rate_usd), supplier_invoice_no: s(l.supplier_invoice_no) };
  return { _k: key(), row_id: l.row_id, order_line_id: l.order_line_id, pi_number: l.pi_number, link_status: l.link_status, line_no: l.line_no,
    order_qty: l.order_qty, line_state: l.line_state, already: n(l.already_shipped), init: v, ...v };
};
const blankExtra = () => ({ _k: key(), not_on_order: true, isNew: true, pi_number: "", batch: "", supplier_name: "", sku: "", product_description: "",
  dispatched_qty: "", inward_qty: "", uom: "", rate_usd: "", supplier_invoice_no: "", category: "" });

// mode "create": pis = PI numbers ticked on Orders. mode "edit": shipmentId.
export default function ShipmentEditor({ mode, pis = [], shipmentId, onClose, onDone }) {
  const isNew = mode === "create";
  const [sid, setSid] = useState(shipmentId ?? "");
  const [head, setHead] = useState({});
  const [headInit, setHeadInit] = useState({});
  const [meta, setMeta] = useState(null); // edit: { status, is_cancelled, last_updated_at }
  const [boes, setBoes] = useState([]);
  const [lines, setLines] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [addPi, setAddPi] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [rowErr, setRowErr] = useState({});

  const loadOrders = async (list) => {
    const [res, nb] = await Promise.all([searchRows("orders", { list, limit: null }), nextBatches(list)]);
    const want = new Set(list.map(piKey));
    const rows = res.rows.filter((r) => want.has(piKey(r.pi_number)) && isOpen(r) && n(r.pending_qty) > 0);
    return { rows: rows.map((r) => fromOrderRow(r, nb[piKey(r.pi_number)] ?? 1)), missing: list.filter((p) => !res.rows.some((r) => piKey(r.pi_number) === piKey(p))) };
  };

  useEffect(() => {
    let live = true;
    const ctx = getContext().then((c) => live && setSuppliers(c.suppliers || []), () => {});
    const work = isNew
      ? Promise.all([nextShipmentId(), loadOrders(pis)]).then(([id, o]) => {
        if (!live) return;
        setSid(id); setHead({ mode: "Sea" }); setHeadInit({}); setLines(o.rows);
        if (!o.rows.length) setErr("Nothing is pending on the chosen PI(s). Add another order or an item not on an order.");
      })
      : shipmentDetail(shipmentId).then((d) => {
        if (!live) return;
        const h = Object.fromEntries(HEAD.map((f) => [f.key, s(d.shipment[f.key])]));
        setHead(h); setHeadInit(h);
        setMeta({ status: d.shipment.status, is_cancelled: d.shipment.is_cancelled, last_updated_at: d.shipment.last_updated_at, is_legacy: d.shipment.is_legacy });
        setBoes(d.boes.map((b) => ({ _k: key(), id: b.id, boe_no: s(b.boe_no), boe_date: s(b.boe_date), supplier_id: s(b.supplier_id), init: `${s(b.boe_no)}|${s(b.boe_date)}|${s(b.supplier_id)}` })));
        setLines(d.lines.map(fromDetail));
      });
    Promise.all([ctx, work]).catch((e) => live && setErr(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Total shipped per order line: other shipments + every row of this form on that order line.
  const totals = useMemo(() => {
    const m = new Map();
    for (const l of lines || []) {
      if (!l.order_line_id || l.remove) continue;
      const t = m.get(l.order_line_id) ?? { already: l.already, now: 0, ordered: n(l.order_qty), closed: !isOpen(l) };
      t.now += n(l.dispatched_qty);
      m.set(l.order_line_id, t);
    }
    return m;
  }, [lines]);

  const setLine = (k, f, v) => { setLines((ls) => ls.map((l) => (l._k === k ? { ...l, [f]: v } : l))); setRowErr({}); };
  const removeLine = (l) => setLines((ls) => (l.row_id ? ls.map((x) => (x._k === l._k ? { ...x, remove: !x.remove } : x)) : ls.filter((x) => x._k !== l._k)));
  const editable = (l, f) => !l.remove && (["batch", "dispatched_qty", "inward_qty", "supplier_invoice_no"].includes(f) || (!l.order_line_id && (l.not_on_order || l.row_id)));

  // Paste from Excel: tab-separated columns, one line per row, starting at the cell pasted into.
  const onPaste = (e, l, f) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ""))) return;
    e.preventDefault();
    const grid = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((r) => r.split("\t"));
    setLines((ls) => {
      const shown = ls.filter((x) => !x.remove);
      const start = shown.findIndex((x) => x._k === l._k);
      const next = new Map();
      grid.forEach((cells, i) => {
        const row = shown[start + i];
        if (!row) return;
        const patch = {};
        cells.forEach((v, j) => { const col = EDIT[EDIT.indexOf(f) + j]; if (col && editable(row, col)) patch[col] = v.trim(); });
        next.set(row._k, patch);
      });
      return ls.map((x) => (next.has(x._k) ? { ...x, ...next.get(x._k) } : x));
    });
  };

  const addOrder = async () => {
    const list = addPi.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    if (!list.length) return;
    setBusy("Loading the order…"); setErr("");
    try {
      const o = await loadOrders(list);
      if (o.missing.length) setErr(`Not found: ${o.missing.join(", ")}`);
      else if (!o.rows.length) setErr("Nothing is pending on that order.");
      setLines((ls) => [...ls, ...o.rows]);
      setAddPi("");
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const supplierId = (name) => suppliers.find((x) => x.name === name)?.id ?? "";
  const lineSuppliers = [...new Set((lines || []).filter((l) => !l.remove && l.supplier_name).map((l) => l.supplier_name))];

  const changedHead = HEAD.filter((f) => s(head[f.key]) !== s(headInit[f.key]));
  const lineDirty = (l) => l.isNew || l.remove || EDIT.some((f) => s(l[f]) !== s(l.init?.[f]));
  const boeDirty = (b) => !b.id ? !!(b.boe_no || b.boe_date) : b.remove || `${b.boe_no}|${b.boe_date}|${b.supplier_id}` !== b.init;
  const dirty = isNew || changedHead.length || (lines || []).some(lineDirty) || boes.some(boeDirty);

  const save = async (confirmStale = false) => {
    if (!sid.trim()) { setErr("Enter a Shipment Id."); return; }
    const send = (lines || []).filter(lineDirty).filter((l) => l.row_id || l.remove || n(l.dispatched_qty) > 0 || l.sku || l.product_description);
    const payloadLines = send.map((l) => {
      if (l.remove) return { row_id: l.row_id, remove: true };
      const p = l.row_id ? { row_id: l.row_id } : l.order_line_id ? { order_line_id: l.order_line_id, link_pi_number: l.pi_number, line_no: l.line_no } : { not_on_order: true };
      for (const f of EDIT) {
        if (l.row_id && s(l[f]) === s(l.init?.[f])) continue;
        if (l.order_line_id && !l.row_id && ["supplier_name", "sku", "product_description", "uom", "rate_usd"].includes(f)) continue;
        const v = s(l[f]).trim();
        if (v !== "" || l.row_id) p[f] = v === "" ? null : v;
      }
      if (l.not_on_order && l.category) p.category = l.category;
      return p;
    });
    const values = Object.fromEntries((isNew ? HEAD.filter((f) => s(head[f.key]) !== "") : changedHead).map((f) => [f.key, s(head[f.key]) === "" ? null : head[f.key]]));
    const payloadBoes = boes.filter(boeDirty).map((b) => (b.remove ? { id: b.id, remove: true } : { id: b.id || null, boe_no: b.boe_no.trim(), boe_date: b.boe_date || null, supplier_id: b.supplier_id || null }));
    if (isNew && !payloadLines.length) { setErr("Add at least one line with a Dispatched quantity."); return; }

    setBusy("Saving…"); setErr(""); setRowErr({});
    try {
      const res = await saveShipment({ shipment_id: sid.trim().toUpperCase(), is_new: isNew, last_updated_at: meta?.last_updated_at ?? null,
        confirm_stale: confirmStale, values, boes: payloadBoes, lines: payloadLines });
      if (res.needs_confirm) {
        if (window.confirm("This shipment was changed by someone else after you opened it. Save your values over theirs?")) { setBusy(""); await save(true); }
        return;
      }
      if (!res.saved) {
        const byRow = {};
        for (const r of res.rows || []) if (r.errors?.length) { const l = send[r.line - 1]; if (l) byRow[l._k] = r.errors; }
        setRowErr(byRow);
        setErr(`Nothing saved. ${(res.errors || []).join("; ") || "Fix the rows marked in red."}`);
        return;
      }
      const warns = [...new Set((res.rows || []).flatMap((r) => r.warnings || []))];
      onDone(`Shipment ${res.shipment_id} ${isNew ? "created" : "saved"}. Shipped and Pending on Orders are updated.${warns.length ? `\nCheck: ${warns.slice(0, 4).join("; ")}${warns.length > 4 ? " …" : ""}` : ""}`, warns.length ? "warn" : "ok");
    } catch (e) { setErr(`Save failed — nothing was saved: ${e.message}`); } finally { setBusy(""); }
  };

  const cancelOrRestore = async () => {
    const cancel = !meta.is_cancelled;
    if (!window.confirm(cancel ? `Cancel shipment ${sid}? Its quantities stop counting as shipped (the lines are kept).` : `Restore shipment ${sid}? Its quantities count as shipped again.`)) return;
    setBusy(cancel ? "Cancelling…" : "Restoring…");
    try { await shipmentAction(sid, cancel ? "cancel" : "restore"); onDone(`Shipment ${sid} ${cancel ? "cancelled" : "restored"}. Shipped and Pending on Orders are updated.`); }
    catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const shown = lines || [];
  const sumNow = shown.filter((l) => !l.remove).reduce((a, l) => a + n(l.dispatched_qty), 0);
  const pis_ = [...new Set(shown.filter((l) => !l.remove && l.pi_number).map((l) => l.pi_number))];

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label={isNew ? "Create shipment" : "Edit shipment"}>
      <div style={modal(1320)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{isNew ? "Create shipment" : `Edit shipment ${sid}`} {meta && <Chip value={meta.status} />}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{pis_.length ? `${pis_.length} PI${pis_.length === 1 ? "" : "s"}: ${pis_.slice(0, 6).join(", ")}${pis_.length > 6 ? " …" : ""}` : "No PI yet"} · details below apply to every order in the shipment</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "14px 18px", overflow: "auto", flex: 1 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {busy && <div style={banner("warn")} role="status">{busy}</div>}
          {meta?.is_cancelled && <div style={banner("warn")}>This shipment is cancelled: its quantities do not count as shipped.</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 10, marginBottom: 14 }}>
            <label style={field}>Shipment Id
              <input value={sid} disabled={!isNew} onChange={(e) => setSid(e.target.value.toUpperCase())} style={{ ...input, fontFamily: "monospace" }} />
            </label>
            {HEAD.map((f) => {
              const ch = s(head[f.key]) !== s(headInit[f.key]) && !isNew;
              const st = { ...input, background: ch ? "#FEF3C7" : C.card };
              const set = (v) => setHead((h) => ({ ...h, [f.key]: v }));
              return (
                <label key={f.key} style={field}>{f.label}
                  {f.type === "choice"
                    ? <select value={s(head[f.key])} onChange={(e) => set(e.target.value)} style={st}><option value="">—</option>{CHOICES[f.key].map((c) => <option key={c}>{c}</option>)}</select>
                    : <input type={f.type === "date" ? "date" : "text"} value={s(head[f.key])} onChange={(e) => set(e.target.value)} style={st} />}
                </label>
              );
            })}
          </div>

          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>BOE</div>
              <div style={{ fontSize: 12, color: C.t3 }}>One BOE for the whole shipment, or one per supplier. BOE Filed when every BOE has a date.</div>
            </div>
            {boes.filter((b) => !b.remove).map((b) => (
              <div key={b._k} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input aria-label="BOE No" placeholder="BOE No" value={b.boe_no} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, boe_no: e.target.value } : x)))} style={{ ...input, width: 150, fontFamily: "monospace" }} />
                <input aria-label="BOE Date" type="date" value={b.boe_date} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, boe_date: e.target.value } : x)))} style={input} />
                <select aria-label="BOE covers" value={b.supplier_id} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, supplier_id: e.target.value } : x)))} style={{ ...input, minWidth: 220 }}>
                  <option value="">Whole shipment</option>
                  {lineSuppliers.map((nm) => supplierId(nm) && <option key={nm} value={supplierId(nm)}>{nm}</option>)}
                  {b.supplier_id && !lineSuppliers.some((nm) => supplierId(nm) === b.supplier_id) && <option value={b.supplier_id}>{suppliers.find((x) => x.id === b.supplier_id)?.name ?? "Other supplier"}</option>}
                </select>
                <button aria-label="Remove BOE" style={{ ...ghostBtn, padding: 5 }} onClick={() => setBoes((bs) => (b.id ? bs.map((x) => (x._k === b._k ? { ...x, remove: true } : x)) : bs.filter((x) => x._k !== b._k)))}><Trash2 size={13} /></button>
              </div>
            ))}
            <button style={chipBtn} onClick={() => setBoes((bs) => [...bs, { _k: key(), boe_no: "", boe_date: "", supplier_id: "" }])}><Plus size={13} /> {boes.some((b) => !b.remove) ? "Add another BOE" : "Add BOE"}</button>
          </div>

          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "48vh" }}>
            <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
              <thead><tr>
                {["PI", "Batch", "Supplier", "SKU", "Product", "Ordered", "Already Shipped", "Dispatched Now", "Total Shipped", "Pending", "Inward Qty", "UOM", "Rate ($)", "Invoice No", ""].map((h) => (
                  <th key={h} style={th(["Ordered", "Already Shipped", "Dispatched Now", "Total Shipped", "Pending", "Inward Qty", "Rate ($)"].includes(h) ? "right" : "left", { padding: "8px 8px" })}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {!lines && <tr><td colSpan={15} style={{ padding: 20, color: C.t3 }}>Loading…</td></tr>}
                {shown.map((l) => {
                  const t = l.order_line_id ? totals.get(l.order_line_id) : null;
                  const total = t ? t.already + t.now : null;
                  const pending = t ? (t.closed ? 0 : Math.max(t.ordered - total, 0)) : null;
                  const over = t && total > t.ordered;
                  const errs = rowErr[l._k];
                  const bg = errs ? "#FEF2F2" : l.remove ? "#F9FAFB" : C.card;
                  const td = { padding: "4px 8px", borderBottom: "1px solid #F0ECE3", background: bg, textDecoration: l.remove ? "line-through" : "none", color: l.remove ? C.t3 : C.t1 };
                  const num = { ...td, textAlign: "right", fontFamily: "monospace" };
                  const cell = (f, w, right) => editable(l, f)
                    ? <input aria-label={f} value={s(l[f])} onChange={(e) => setLine(l._k, f, e.target.value)} onPaste={(e) => onPaste(e, l, f)}
                        inputMode={right ? "decimal" : undefined}
                        style={{ ...input, width: w, padding: "4px 6px", textAlign: right ? "right" : "left", fontFamily: right ? "monospace" : "inherit", background: l.init && s(l[f]) !== s(l.init[f]) ? "#FEF3C7" : C.card }} />
                    : <span>{s(l[f]) || <span style={{ color: C.t3 }}>—</span>}</span>;
                  return (
                    <tr key={l._k} title={errs ? errs.join("\n") : undefined}>
                      <td style={{ ...td, fontFamily: "monospace", whiteSpace: "nowrap" }}>{l.pi_number || <span style={{ color: C.t3 }}>{l.not_on_order || l.link_status === "Not on an order" ? "Not on an order" : l.link_status || "—"}</span>}</td>
                      <td style={td}>{cell("batch", 50)}</td>
                      <td style={{ ...td, maxWidth: 170 }}>{l.not_on_order && !l.row_id
                        ? <input aria-label="Supplier" list="io-sup" value={l.supplier_name} onChange={(e) => setLine(l._k, "supplier_name", e.target.value)} style={{ ...input, width: 160, padding: "4px 6px" }} />
                        : cell("supplier_name", 160)}</td>
                      <td style={td}>{cell("sku", 120)}</td>
                      <td style={{ ...td, maxWidth: 220 }}>{cell("product_description", 200)}</td>
                      <td style={num}>{t ? fmtNum(t.ordered) : ""}</td>
                      <td style={num}>{t ? fmtNum(t.already) : ""}</td>
                      <td style={num}>{cell("dispatched_qty", 90, true)}</td>
                      <td style={{ ...num, color: over ? C.red : num.color, fontWeight: over ? 700 : 400 }} title={over ? "More than ordered" : undefined}>{t ? fmtNum(total) : ""}</td>
                      <td style={num}>{t ? fmtNum(pending) : ""}</td>
                      <td style={num}>{cell("inward_qty", 80, true)}</td>
                      <td style={td}>{cell("uom", 60)}</td>
                      <td style={num}>{cell("rate_usd", 70, true)}</td>
                      <td style={td}>{cell("supplier_invoice_no", 110)}</td>
                      <td style={{ ...td, textDecoration: "none" }}>
                        <button aria-label={l.remove ? "Keep line" : "Remove line"} title={l.remove ? "Keep this line" : "Remove this line"} onClick={() => removeLine(l)}
                          style={{ background: "transparent", border: "none", color: l.remove ? C.accent : C.red, cursor: "pointer", padding: 3, display: "inline-flex" }}>
                          {l.remove ? <Undo2 size={13} /> : <Trash2 size={13} />}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {shown.length > 0 && (
                <tfoot><tr>
                  <td colSpan={7} style={{ padding: "8px", fontSize: 12, color: C.t3 }}>{shown.filter((l) => !l.remove).length} lines · paste a column or block copied from Excel into any white cell</td>
                  <td style={{ padding: "8px", textAlign: "right", fontFamily: "monospace", fontWeight: 700 }}>{fmtNum(sumNow)}</td>
                  <td colSpan={7} />
                </tr></tfoot>
              )}
            </table>
          </div>
          <datalist id="io-sup">{suppliers.map((x) => <option key={x.id} value={x.name} />)}</datalist>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <form onSubmit={(e) => { e.preventDefault(); addOrder(); }} style={{ display: "flex", gap: 6 }}>
              <input aria-label="PI Number to add" placeholder="PI Number" value={addPi} onChange={(e) => setAddPi(e.target.value)} style={{ ...input, width: 180, fontFamily: "monospace" }} />
              <button type="submit" style={disabled(chipBtn, !addPi.trim() || !!busy)} disabled={!addPi.trim() || !!busy}><Plus size={13} /> Add another order</button>
            </form>
            <button style={chipBtn} onClick={() => setLines((ls) => [...(ls || []), blankExtra()])}><Plus size={13} /> Add item not on an order</button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          {meta && (
            <button style={{ ...ghostBtn, marginRight: "auto", color: meta.is_cancelled ? C.accent : C.red }} disabled={!!busy} onClick={cancelOrRestore}>
              {meta.is_cancelled ? <><RotateCcw size={13} /> Restore shipment</> : <><Ban size={13} /> Cancel shipment</>}
            </button>
          )}
          <button style={ghostBtn} onClick={onClose}>Close</button>
          <button style={disabled(primaryBtn, !!busy || !lines || !dirty)} disabled={!!busy || !lines || !dirty} onClick={() => save(false)}><Save size={13} /> {isNew ? "Create shipment" : "Save shipment"}</button>
        </div>
      </div>
    </div>
  );
}
