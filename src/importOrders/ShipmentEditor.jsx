// New shipment / Edit shipment.
//   Top:     shipment details once (next free Shipment Id suggested) and the BOE list.
//   Below:   one block per PI: its batch (and supplier invoice) once, then its products with
//            Ordered, Already Shipped (other saved shipments, not this one), Ship Now and Pending
//            After. Ship all pending / Clear per PI. More than ordered is a warning, not a block.
//   Last:    items not on an order (spare parts, samples, moulds) and lines still to be linked.
// Save shipment saves it (Saved: counts as shipped). Save as draft keeps a new shipment as a Draft,
// which counts for nothing until saved. One save = one record in Uploads (Undo).
import { useEffect, useMemo, useState } from "react";
import { X, Save, Plus, Trash2, Ban, RotateCcw, FileClock } from "lucide-react";
import { KINDS, CHOICES } from "./schema.js";
import { getContext, nextShipmentId, piLines, saveShipment, shipmentAction, shipmentDetail } from "./api.js";
import { piKey } from "./clean.js";
import { C, overlay, modal, ghostBtn, primaryBtn, chipBtn, disabled, banner, th, fmtNum, field, input } from "./ui.js";
import { Chip } from "./Chip.jsx";
import { SkuBadge } from "./SkuStatus.jsx";
import { useSkuMaster } from "./skuMaster.js";

const HEAD = KINDS.shipments.fields.filter((f) => f.group === "shipment" && f.key !== "shipment_id");
const s = (v) => (v == null ? "" : String(v));
const n = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v));
let seq = 0;
const key = () => `k${++seq}`;

// A PI's product in a block. row_id: already in this shipment.
const productLine = (r, inShipment) => ({
  _k: key(), order_line_id: r.order_line_id, row_id: inShipment?.row_id ?? null, sku: s(r.sku), product_description: s(r.product_description),
  line_no: r.line_no, uom: s(r.uom), ordered: r.order_qty == null ? null : n(r.order_qty),
  already: inShipment ? n(inShipment.already_shipped) : n(r.shipped_qty),
  now: inShipment ? s(inShipment.dispatched_qty) : "", init: inShipment ? s(inShipment.dispatched_qty) : "",
  inward: inShipment ? s(inShipment.inward_qty) : "", initInward: inShipment ? s(inShipment.inward_qty) : "",
});
const newBlock = (pi, batch, rows, state) => ({ _k: key(), pi_number: pi, pi_state: state ?? null, batch: s(batch), initBatch: null, invoice: "", initInvoice: null, lines: rows });
const blankExtra = () => ({ _k: key(), supplier_name: "", sku: "", product_description: "", now: "", uom: "", rate_usd: "", category: "" });

export default function ShipmentEditor({ mode, pis = [], shipmentId, onClose, onDone }) {
  const isNew = mode === "create";
  const master = useSkuMaster();
  const [sid, setSid] = useState(shipmentId ?? "");
  const [head, setHead] = useState({});
  const [headInit, setHeadInit] = useState({});
  const [meta, setMeta] = useState(null); // edit: { status, state, last_updated_at }
  const [boes, setBoes] = useState([]);
  const [blocks, setBlocks] = useState(null);
  const [extras, setExtras] = useState([]);       // new items not on an order
  const [others, setOthers] = useState([]);       // saved lines with no PI product (needs linking / not on an order)
  const [removed, setRemoved] = useState([]);     // saved row ids to remove
  const [suppliers, setSuppliers] = useState([]);
  const [addPi, setAddPi] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [rowErr, setRowErr] = useState([]);

  // PI products for blocks (Ordered / Already shipped / Pending) and each PI's next batch.
  const loadPis = async (list) => {
    const res = await piLines(list);
    const byPi = new Map();
    for (const r of res.rows) {
      const k = piKey(r.pi_number);
      if (!byPi.has(k)) byPi.set(k, { pi: r.pi_number, state: r.pi_state, rows: [] });
      byPi.get(k).rows.push(r);
    }
    return { byPi, nextBatch: res.next_batch || {}, missing: res.not_found || [] };
  };

  useEffect(() => {
    let live = true;
    getContext().then((c) => live && setSuppliers(c.suppliers || []), () => {});
    (async () => {
      if (isNew) {
        const [id, p] = await Promise.all([nextShipmentId(), loadPis(pis)]);
        if (!live) return;
        setSid(id); setHead({ mode: "Sea" }); setHeadInit({});
        setBlocks([...p.byPi.values()].map((x) => newBlock(x.pi, p.nextBatch[piKey(x.pi)] ?? 1, x.rows.map((r) => productLine(r)), x.state)));
        if (p.missing.length) setErr(`Not found: ${p.missing.join(", ")}`);
        return;
      }
      const d = await shipmentDetail(shipmentId);
      const h = Object.fromEntries(HEAD.map((f) => [f.key, s(d.shipment[f.key])]));
      const linked = d.lines.filter((l) => l.order_line_id && l.pi_number);
      const piList = [...new Set(linked.map((l) => l.pi_number))];
      const p = piList.length ? await loadPis(piList) : { byPi: new Map(), nextBatch: {} };
      if (!live) return;
      setHead(h); setHeadInit(h);
      setMeta({ status: d.shipment.status, state: d.shipment.state, last_updated_at: d.shipment.last_updated_at });
      setBoes(d.boes.map((b) => ({ _k: key(), id: b.id, boe_no: s(b.boe_no), boe_date: s(b.boe_date), supplier_id: s(b.supplier_id), init: `${s(b.boe_no)}|${s(b.boe_date)}|${s(b.supplier_id)}` })));
      // One block per PI and batch in this shipment, with every product of the PI
      const groups = new Map();
      for (const l of linked) {
        const g = `${piKey(l.pi_number)}|${s(l.batch)}`;
        if (!groups.has(g)) groups.set(g, { pi: l.pi_number, batch: s(l.batch), invoice: s(l.supplier_invoice_no), lines: [] });
        groups.get(g).lines.push(l);
      }
      const bl = [...groups.values()].map((g) => {
        const pr = p.byPi.get(piKey(g.pi));
        const inByLine = new Map(g.lines.map((l) => [l.order_line_id, l]));
        const rows = (pr?.rows || []).map((r) => productLine(r, inByLine.get(r.order_line_id)));
        const b = newBlock(g.pi, g.batch, rows, pr?.state);
        return { ...b, initBatch: g.batch, invoice: g.invoice, initInvoice: g.invoice };
      });
      setBlocks(bl);
      setOthers(d.lines.filter((l) => !(l.order_line_id && l.pi_number)).map((l) => ({ _k: key(), row_id: l.row_id, link_status: l.link_status, supplier_name: s(l.supplier_name),
        sku: s(l.sku), product_description: s(l.product_description), now: s(l.dispatched_qty), init: s(l.dispatched_qty), pi_hint: s(l.pi_number ?? l.link_order_no) })));
    })().catch((e) => live && setErr(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setBlock = (k, patch) => setBlocks((bs) => bs.map((b) => (b._k === k ? { ...b, ...(typeof patch === "function" ? patch(b) : patch) } : b)));
  const setLine = (bk, lk, patch) => setBlock(bk, (b) => ({ lines: b.lines.map((l) => (l._k === lk ? { ...l, ...patch } : l)) }));
  const pendingOf = (l) => (l.ordered == null ? null : Math.max(l.ordered - l.already, 0));
  const shipAll = (b) => setBlock(b._k, { lines: b.lines.map((l) => ({ ...l, now: pendingOf(l) > 0 ? String(pendingOf(l)) : l.now })) });
  const clearBlock = (b) => setBlock(b._k, { lines: b.lines.map((l) => ({ ...l, now: "" })) });
  const removeBlock = (b) => {
    const saved = b.lines.filter((l) => l.row_id).map((l) => l.row_id);
    if (saved.length && !window.confirm(`Remove PI ${b.pi_number}${b.batch ? ` batch ${b.batch}` : ""} from this shipment? Its ${saved.length} shipped line${saved.length === 1 ? "" : "s"} will be removed when you save.`)) return;
    setRemoved((r) => [...r, ...saved]);
    setBlocks((bs) => bs.filter((x) => x._k !== b._k));
  };

  const addOrder = async () => {
    const list = addPi.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    if (!list.length) return;
    setBusy("Loading the PI…"); setErr("");
    try {
      const p = await loadPis(list);
      if (p.missing.length) setErr(`Not found: ${p.missing.join(", ")}`);
      const add = [...p.byPi.values()].map((x) => newBlock(x.pi, p.nextBatch[piKey(x.pi)] ?? 1, x.rows.map((r) => productLine(r)), x.state));
      setBlocks((bs) => [...bs, ...add]);
      setAddPi("");
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const overs = useMemo(() => (blocks || []).flatMap((b) => b.lines.filter((l) => l.ordered != null && l.already + n(l.now) > l.ordered)
    .map((l) => `${b.pi_number} ${l.sku || l.product_description}`)), [blocks]);
  const closedPis = (blocks || []).filter((b) => ["Closed", "Cancelled"].includes(b.pi_state) && b.lines.some((l) => n(l.now) > 0)).map((b) => `${b.pi_number} (${b.pi_state})`);

  const changedHead = HEAD.filter((f) => s(head[f.key]) !== s(headInit[f.key]));
  const boeDirty = (b) => (!b.id ? !!(b.boe_no || b.boe_date) : b.remove || `${b.boe_no}|${b.boe_date}|${b.supplier_id}` !== b.init);

  // The lines to send: changed / new / removed
  const payload = () => {
    const out = [];
    for (const b of blocks || []) {
      const blockChanged = (b.initBatch != null && s(b.batch) !== b.initBatch) || (b.initInvoice != null && s(b.invoice) !== b.initInvoice);
      for (const l of b.lines) {
        const qty = s(l.now).trim();
        if (l.row_id) {
          if (qty === "" || n(qty) <= 0) { out.push({ row_id: l.row_id, remove: true }); continue; }
          if (qty !== l.init || s(l.inward) !== l.initInward || blockChanged) {
            out.push({ row_id: l.row_id, dispatched_qty: qty, inward_qty: s(l.inward) || null, batch: s(b.batch) || null, supplier_invoice_no: s(b.invoice) || null, _ref: [b._k, l._k] });
          }
        } else if (n(qty) > 0) {
          out.push({ order_line_id: l.order_line_id, link_pi_number: b.pi_number, line_no: l.line_no, batch: s(b.batch) || null,
            supplier_invoice_no: s(b.invoice) || null, dispatched_qty: qty, inward_qty: s(l.inward) || null, _ref: [b._k, l._k] });
        }
      }
    }
    for (const x of others) {
      if (s(x.now).trim() === "" || n(x.now) <= 0) out.push({ row_id: x.row_id, remove: true });
      else if (s(x.now) !== x.init) out.push({ row_id: x.row_id, dispatched_qty: s(x.now), _ref: ["others", x._k] });
    }
    for (const e of extras) {
      if (!(n(e.now) > 0) && !e.sku && !e.product_description) continue;
      out.push({ not_on_order: true, supplier_name: e.supplier_name || null, sku: e.sku || null, product_description: e.product_description || null,
        dispatched_qty: s(e.now) || null, uom: e.uom || null, rate_usd: e.rate_usd || null, category: e.category || null, _ref: ["extras", e._k] });
    }
    for (const id of removed) out.push({ row_id: id, remove: true });
    return out;
  };

  const save = async ({ draft = false, confirmStale = false } = {}) => {
    if (!sid.trim()) { setErr("Enter a Shipment Id."); return; }
    const lines = payload();
    const values = Object.fromEntries((isNew ? HEAD.filter((f) => s(head[f.key]) !== "") : changedHead).map((f) => [f.key, s(head[f.key]) === "" ? null : head[f.key]]));
    const payloadBoes = boes.filter(boeDirty).map((b) => (b.remove ? { id: b.id, remove: true } : { id: b.id || null, boe_no: b.boe_no.trim(), boe_date: b.boe_date || null, supplier_id: b.supplier_id || null }));
    if (isNew && !lines.some((l) => !l.remove)) { setErr("Enter a Ship Now quantity for at least one product."); return; }
    if (!draft && overs.length && !window.confirm(`More than ordered will be shipped for: ${overs.slice(0, 5).join(", ")}${overs.length > 5 ? " …" : ""}. Save anyway?`)) return;
    setBusy("Saving…"); setErr(""); setRowErr([]);
    try {
      const res = await saveShipment({ shipment_id: sid.trim().toUpperCase(), is_new: isNew, draft, last_updated_at: meta?.last_updated_at ?? null,
        confirm_stale: confirmStale, values, boes: payloadBoes, lines: lines.map((l) => { const c = { ...l }; delete c._ref; return c; }) });
      if (res.needs_confirm) {
        setBusy("");
        if (window.confirm("This shipment was changed by someone else after you opened it. Save your values over theirs?")) await save({ draft, confirmStale: true });
        return;
      }
      if (!res.saved) {
        const sent = lines.filter((l) => !l.remove);
        setRowErr((res.rows || []).filter((r) => r.errors?.length).map((r) => ({ ref: sent[r.line - 1]?._ref, errors: r.errors })));
        setErr(`Nothing saved. ${(res.errors || []).join("; ") || "Fix the rows marked in red."}`);
        return;
      }
      const warns = [...new Set((res.rows || []).flatMap((r) => r.warnings || []))].filter((w) => !/not in the SKU master|No SKU assigned/.test(w));
      onDone(`Shipment ${res.shipment_id} ${res.state === "Draft" ? "kept as a draft (not counted as shipped yet)" : isNew ? "created" : "saved"}.${warns.length ? `\nCheck: ${warns.slice(0, 4).join("; ")}${warns.length > 4 ? " …" : ""}` : ""}`,
        warns.length ? "warn" : "ok", res.save_id);
    } catch (e) { setErr(`Save failed — nothing was saved: ${e.message}`); } finally { setBusy(""); }
  };

  const cancelOrRestore = async () => {
    const cancel = meta.state !== "Cancelled";
    if (!window.confirm(cancel ? `Cancel shipment ${sid}? Its quantities stop counting as shipped (the lines are kept).` : `Restore shipment ${sid}? Its quantities count as shipped again.`)) return;
    setBusy(cancel ? "Cancelling…" : "Restoring…");
    try { await shipmentAction(sid, cancel ? "cancel" : "restore"); onDone(`Shipment ${sid} ${cancel ? "cancelled" : "restored"}. Shipped and Pending are updated.`); }
    catch (e) { setErr(e.message); } finally { setBusy(""); }
  };

  const errsFor = (ref) => rowErr.filter((r) => r.ref && r.ref[0] === ref[0] && r.ref[1] === ref[1]).flatMap((r) => r.errors);
  const canDraft = isNew || meta?.state === "Draft";
  const sumNow = (blocks || []).reduce((a, b) => a + b.lines.reduce((x, l) => x + n(l.now), 0), 0) + extras.reduce((a, e) => a + n(e.now), 0) + others.reduce((a, o) => a + n(o.now), 0);
  const lineSuppliers = [...new Set([...extras.map((e) => e.supplier_name), ...others.map((o) => o.supplier_name)].filter(Boolean))];

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label={isNew ? "New shipment" : "Edit shipment"}>
      <div style={modal(1240)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{isNew ? "New shipment" : `Edit shipment ${sid}`} {meta && <Chip value={meta.state === "Draft" ? "Draft" : meta.status} />}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>Shipment details once, then each PI with its batch and products.</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "14px 18px", overflow: "auto", flex: 1 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {busy && <div style={banner("warn")} role="status">{busy}</div>}
          {meta?.state === "Cancelled" && <div style={banner("warn")}>This shipment is cancelled: its quantities do not count as shipped.</div>}
          {meta?.state === "Draft" && <div style={banner("warn")}>This shipment is a draft: it counts for nothing until you save it.</div>}
          {overs.length > 0 && <div style={banner("warn")}>More than ordered: {overs.slice(0, 6).join(", ")}{overs.length > 6 ? " …" : ""}. Allowed, but check it.</div>}
          {closedPis.length > 0 && <div style={banner("warn")}>Shipping against a closed or cancelled PI: {closedPis.join(", ")}.</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(165px, 1fr))", gap: 10, marginBottom: 14 }}>
            <label style={field}>Shipment Id
              <input value={sid} disabled={!isNew} onChange={(e) => setSid(e.target.value.toUpperCase())} style={{ ...input, fontFamily: "monospace" }} />
            </label>
            {HEAD.map((f) => {
              const ch = !isNew && s(head[f.key]) !== s(headInit[f.key]);
              const st = { ...input, background: ch ? "#FEF3C7" : C.card };
              const set = (v) => setHead((h) => ({ ...h, [f.key]: v }));
              return (
                <label key={f.key} style={field}>{f.label}
                  {f.type === "choice"
                    ? <select value={s(head[f.key])} onChange={(e) => set(e.target.value)} style={st}><option value="">—</option>{(CHOICES[f.choices ?? f.key] || []).map((c) => <option key={c}>{c}</option>)}</select>
                    : <input type={f.type === "date" ? "date" : "text"} value={s(head[f.key])} onChange={(e) => set(e.target.value)} style={st} />}
                </label>
              );
            })}
          </div>

          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>BOE</div>
              <div style={{ fontSize: 12, color: C.t3 }}>One BOE for the whole shipment, or one per supplier.</div>
            </div>
            {boes.filter((b) => !b.remove).map((b) => (
              <div key={b._k} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input aria-label="BOE No" placeholder="BOE No" value={b.boe_no} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, boe_no: e.target.value } : x)))} style={{ ...input, width: 150, fontFamily: "monospace" }} />
                <input aria-label="BOE Date" type="date" value={b.boe_date} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, boe_date: e.target.value } : x)))} style={input} />
                <select aria-label="BOE covers" value={b.supplier_id} onChange={(e) => setBoes((bs) => bs.map((x) => (x._k === b._k ? { ...x, supplier_id: e.target.value } : x)))} style={{ ...input, minWidth: 220 }}>
                  <option value="">Whole shipment</option>
                  {suppliers.filter((x) => lineSuppliers.includes(x.name) || x.id === b.supplier_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <button aria-label="Remove BOE" style={{ ...ghostBtn, padding: 5 }} onClick={() => setBoes((bs) => (b.id ? bs.map((x) => (x._k === b._k ? { ...x, remove: true } : x)) : bs.filter((x) => x._k !== b._k)))}><Trash2 size={13} /></button>
              </div>
            ))}
            <button style={chipBtn} onClick={() => setBoes((bs) => [...bs, { _k: key(), boe_no: "", boe_date: "", supplier_id: "" }])}><Plus size={13} /> {boes.some((b) => !b.remove) ? "Add another BOE" : "Add BOE"}</button>
          </div>

          {!blocks && <div style={{ color: C.t3, fontSize: 13, padding: 10 }}>Loading…</div>}
          {(blocks || []).map((b) => (
            <div key={b._k} style={{ border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 12, overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: C.head, flexWrap: "wrap" }}>
                <b style={{ fontFamily: "monospace" }}>PI {b.pi_number}</b>
                {b.pi_state && b.pi_state !== "Open" && <Chip value={b.pi_state} />}
                <label style={{ fontSize: 12, color: C.t2, display: "inline-flex", alignItems: "center", gap: 6 }}>Batch
                  <input aria-label={`Batch for ${b.pi_number}`} value={b.batch} onChange={(e) => setBlock(b._k, { batch: e.target.value.replace(/\D/g, "") })} style={{ ...input, width: 60, padding: "4px 6px", background: b.initBatch != null && b.batch !== b.initBatch ? "#FEF3C7" : C.card }} />
                </label>
                <label style={{ fontSize: 12, color: C.t2, display: "inline-flex", alignItems: "center", gap: 6 }}>Supplier invoice
                  <input aria-label={`Invoice for ${b.pi_number}`} value={b.invoice} onChange={(e) => setBlock(b._k, { invoice: e.target.value })} style={{ ...input, width: 140, padding: "4px 6px", background: b.initInvoice != null && b.invoice !== b.initInvoice ? "#FEF3C7" : C.card }} />
                </label>
                <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
                  <button style={{ ...ghostBtn, padding: "4px 10px" }} onClick={() => shipAll(b)}>Ship all pending</button>
                  <button style={{ ...ghostBtn, padding: "4px 10px" }} onClick={() => clearBlock(b)}>Clear</button>
                  <button aria-label={`Remove PI ${b.pi_number}`} title="Remove this PI from the shipment" style={{ ...ghostBtn, padding: "4px 8px", color: C.red }} onClick={() => removeBlock(b)}><Trash2 size={13} /></button>
                </span>
              </div>
              <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
                <thead><tr>
                  {["SKU", "Product", "Ordered", "Already Shipped", "Ship Now", "Pending After", "Inward Qty"].map((h, i) => (
                    <th key={h} style={th(i >= 2 ? "right" : "left", { padding: "7px 10px", position: "static" })}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {b.lines.map((l) => {
                    const after = l.ordered == null ? null : l.ordered - l.already - n(l.now);
                    const over = after != null && after < 0;
                    const errs = errsFor([b._k, l._k]);
                    const removing = l.row_id && (s(l.now).trim() === "" || n(l.now) <= 0);
                    const td = { padding: "4px 10px", borderBottom: "1px solid #F0ECE3", background: errs.length ? "#FEF2F2" : C.card };
                    const num = { ...td, textAlign: "right", fontFamily: "monospace" };
                    return (
                      <tr key={l._k} title={errs.join("\n") || undefined}>
                        <td style={td}><span style={{ fontFamily: "monospace" }}>{l.sku || "—"}</span> <SkuBadge value={l.sku} master={master} compact /></td>
                        <td style={{ ...td, maxWidth: 280 }}>{l.product_description}</td>
                        <td style={num}>{l.ordered == null ? "—" : fmtNum(l.ordered)}</td>
                        <td style={num}>{fmtNum(l.already)}</td>
                        <td style={num}>
                          <input aria-label={`Ship now ${l.sku || l.product_description}`} inputMode="decimal" value={l.now} onChange={(e) => setLine(b._k, l._k, { now: e.target.value })}
                            style={{ ...input, width: 90, padding: "4px 6px", textAlign: "right", fontFamily: "monospace", background: l.row_id && l.now !== l.init ? "#FEF3C7" : C.card }} />
                          {removing && <div style={{ fontSize: 10.5, color: C.red }}>removed on save</div>}
                        </td>
                        <td style={{ ...num, color: over ? C.red : C.t1, fontWeight: over ? 700 : 400 }} title={over ? "More than ordered" : undefined}>{after == null ? "—" : fmtNum(after)}</td>
                        <td style={num}>
                          <input aria-label={`Inward qty ${l.sku || l.product_description}`} inputMode="decimal" value={l.inward} onChange={(e) => setLine(b._k, l._k, { inward: e.target.value })}
                            style={{ ...input, width: 80, padding: "4px 6px", textAlign: "right", fontFamily: "monospace" }} />
                        </td>
                      </tr>
                    );
                  })}
                  {!b.lines.length && <tr><td colSpan={7} style={{ padding: 10, color: C.t3 }}>This PI has no products.</td></tr>}
                </tbody>
              </table>
            </div>
          ))}

          {others.length > 0 && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 12, padding: "8px 12px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Not linked to a PI product</div>
              {others.map((o) => (
                <div key={o._k} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12.5, padding: "3px 0", background: errsFor(["others", o._k]).length ? "#FEF2F2" : undefined }}>
                  <Chip value={o.link_status} />
                  <span style={{ fontFamily: "monospace" }}>{o.sku || "—"}</span>
                  <span style={{ flex: 1 }}>{o.product_description}{o.supplier_name ? ` · ${o.supplier_name}` : ""}</span>
                  <input aria-label="Quantity" inputMode="decimal" value={o.now} onChange={(e) => setOthers((xs) => xs.map((x) => (x._k === o._k ? { ...x, now: e.target.value } : x)))} style={{ ...input, width: 90, textAlign: "right", fontFamily: "monospace" }} />
                </div>
              ))}
              <div style={{ fontSize: 11.5, color: C.t3, marginTop: 4 }}>Link these on Shipments → Needs Linking. Clear a quantity to remove the line.</div>
            </div>
          )}

          {extras.length > 0 && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 12, padding: "8px 12px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Items not on an order</div>
              {extras.map((e) => {
                const set = (f) => (ev) => setExtras((xs) => xs.map((x) => (x._k === e._k ? { ...x, [f]: ev.target.value } : x)));
                return (
                  <div key={e._k} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap", background: errsFor(["extras", e._k]).length ? "#FEF2F2" : undefined }}>
                    <input aria-label="Supplier" list="io-sup" placeholder="Supplier" value={e.supplier_name} onChange={set("supplier_name")} style={{ ...input, width: 200 }} />
                    <input aria-label="SKU" placeholder="SKU" value={e.sku} onChange={set("sku")} style={{ ...input, width: 140, fontFamily: "monospace" }} />
                    <input aria-label="Product" placeholder="Product" value={e.product_description} onChange={set("product_description")} style={{ ...input, width: 220 }} />
                    <input aria-label="Quantity" placeholder="Qty" inputMode="decimal" value={e.now} onChange={set("now")} style={{ ...input, width: 80, textAlign: "right" }} />
                    <input aria-label="Category" placeholder="SPARE PARTS / SAMPLE / MOULD" value={e.category} onChange={set("category")} style={{ ...input, width: 190 }} />
                    <SkuBadge value={e.sku} master={master} compact onUse={(v) => setExtras((xs) => xs.map((x) => (x._k === e._k ? { ...x, sku: v } : x)))} />
                    <button aria-label="Remove item" style={{ ...ghostBtn, padding: 5 }} onClick={() => setExtras((xs) => xs.filter((x) => x._k !== e._k))}><Trash2 size={13} /></button>
                  </div>
                );
              })}
            </div>
          )}
          <datalist id="io-sup">{suppliers.map((x) => <option key={x.id} value={x.name} />)}</datalist>

          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
            <form onSubmit={(e) => { e.preventDefault(); addOrder(); }} style={{ display: "flex", gap: 6 }}>
              <input aria-label="PI Number to add" placeholder="PI Number" value={addPi} onChange={(e) => setAddPi(e.target.value)} style={{ ...input, width: 180, fontFamily: "monospace" }} />
              <button type="submit" style={disabled(chipBtn, !addPi.trim() || !!busy)} disabled={!addPi.trim() || !!busy}><Plus size={13} /> Add a PI</button>
            </form>
            <button style={chipBtn} onClick={() => setExtras((xs) => [...xs, blankExtra()])}><Plus size={13} /> Add item not on an order</button>
            <span style={{ marginLeft: "auto", fontSize: 12.5, color: C.t2 }}>Ship now in total: <b style={{ fontFamily: "monospace" }}>{fmtNum(sumNow)}</b></span>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          {meta && meta.state !== "Draft" && (
            <button style={{ ...ghostBtn, marginRight: "auto", color: meta.state === "Cancelled" ? C.accent : C.red }} disabled={!!busy} onClick={cancelOrRestore}>
              {meta.state === "Cancelled" ? <><RotateCcw size={13} /> Restore shipment</> : <><Ban size={13} /> Cancel shipment</>}
            </button>
          )}
          <button style={ghostBtn} onClick={onClose}>Close</button>
          {canDraft && <button style={disabled(ghostBtn, !!busy || !blocks)} disabled={!!busy || !blocks} onClick={() => save({ draft: true })}><FileClock size={13} /> Save as draft</button>}
          <button style={disabled(primaryBtn, !!busy || !blocks)} disabled={!!busy || !blocks} onClick={() => save()}><Save size={13} /> {isNew || meta?.state === "Draft" ? "Save shipment" : "Save changes"}</button>
        </div>
      </div>
    </div>
  );
}
