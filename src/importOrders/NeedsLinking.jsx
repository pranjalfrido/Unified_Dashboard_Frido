// Needs Linking: shipment lines that could not be linked to a single order line.
// For each: the order lines of the PI / Order No. / invoice it points to, ranked (same SKU first,
// then "NEW SKU" lines by description and quantity), or any order line found by search. Pick one to
// link — linking to a NEW SKU line also gives that order line the real SKU — or mark the row
// "Not on an order" (spare parts, samples, moulds). Many rows at once.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Link2, Ban, Search, X } from "lucide-react";
import { LoadingLine } from "../shell/Skeleton.jsx";
import { needsLinking, linkLines, searchRows } from "./api.js";
import { C, ghostBtn, primaryBtn, chipBtn, disabled, banner, th, fmtNum, overlay, modal } from "./ui.js";
import { Chip } from "./Chip.jsx";

const words = (s) => new Set(String(s ?? "").toUpperCase().match(/[A-Z0-9]+/g) || []);
function score(row, cand) {
  if (row.sku && cand.sku && row.sku.toUpperCase() === cand.sku.toUpperCase()) return 100;
  if (cand.sku && row.sku) return 0; // a different real SKU
  const a = words(row.product_description), b = words(cand.product_description);
  const inter = [...a].filter((w) => b.has(w)).length;
  const desc = a.size && b.size ? inter / new Set([...a, ...b]).size : 0;
  const q = Number(row.dispatched_qty), p = Number(cand.pending_qty ?? cand.order_qty);
  const qty = q > 0 && p > 0 ? Math.min(q, p) / Math.max(q, p) : 0;
  return Math.round(desc * 60 + qty * 30);
}

export default function NeedsLinking({ flash, onChanged }) {
  const [rows, setRows] = useState(null);
  const [pick, setPick] = useState({}); // shipment_line_id → order_line_id
  const [extraCands, setExtraCands] = useState({}); // shipment_line_id → [cand] found by search
  const [sel, setSel] = useState(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [finder, setFinder] = useState(null);

  const load = useCallback(() => {
    needsLinking().then((r) => {
      setRows(r.rows);
      const p = {};
      for (const row of r.rows) {
        const best = row.candidates.map((c) => ({ c, s: score(row, c) })).filter((x) => x.s >= 40).sort((a, b) => b.s - a.s)[0];
        if (best) p[row.shipment_line_id] = best.c.order_line_id;
      }
      setPick(p); setSel(new Set()); setExtraCands({});
    }, (e) => { setRows([]); flash("error", `Couldn't load Needs Linking: ${e.message}`); });
  }, [flash]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => (rows || []).filter((r) => {
    if (filter === "old" && !(r.status === "Inwarded" && !r.link_pi_number && !r.link_order_no)) return false;
    if (filter === "suggested" && !pick[r.shipment_line_id]) return false;
    if (filter === "spares" && !/SPARE|SAMPLE|MOULD|ASSE/i.test(r.category || "")) return false;
    if (filter === "no_order" && r.candidates.length) return false;
    const t = q.trim().toUpperCase();
    return !t || [r.shipment_id, r.supplier_name, r.sku, r.product_description, r.link_pi_number, r.invoice_no].join(" ").toUpperCase().includes(t);
  }), [rows, filter, q, pick]);

  const candsOf = (r) => [...r.candidates, ...(extraCands[r.shipment_line_id] || [])]
    .map((c) => ({ ...c, s: score(r, c) })).sort((a, b) => b.s - a.s);

  const act = async (items, msg) => {
    if (!items.length) return;
    setBusy(true);
    try {
      const res = await linkLines(items);
      flash("ok", `${msg}: ${res.done} line${res.done === 1 ? "" : "s"}${res.skus_filled ? ` · ${res.skus_filled} NEW SKU order line${res.skus_filled === 1 ? "" : "s"} given the real SKU` : ""}.`);
      onChanged?.(); load();
    } catch (e) { flash("error", `Nothing changed: ${e.message}`); } finally { setBusy(false); }
  };
  const ticked = shown.filter((r) => sel.has(r.shipment_line_id));
  const linkTicked = () => {
    const items = ticked.filter((r) => pick[r.shipment_line_id]).map((r) => {
      const c = candsOf(r).find((x) => x.order_line_id === pick[r.shipment_line_id]);
      return { shipment_line_id: r.shipment_line_id, order_line_id: pick[r.shipment_line_id], fill_sku: !!(c && !c.sku && r.sku) };
    });
    act(items, "Linked");
  };
  const notOnOrder = () => act(ticked.map((r) => ({ shipment_line_id: r.shipment_line_id, not_on_order: true })), "Marked Not on an order");

  const counts = rows ? {
    all: rows.length, suggested: rows.filter((r) => pick[r.shipment_line_id]).length,
    old: rows.filter((r) => r.status === "Inwarded" && !r.link_pi_number && !r.link_order_no).length,
    spares: rows.filter((r) => /SPARE|SAMPLE|MOULD|ASSE/i.test(r.category || "")).length,
    no_order: rows.filter((r) => !r.candidates.length).length,
  } : null;

  return (
    <>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.border}`, borderRadius: 7, padding: "6px 10px" }}>
          <Search size={13} style={{ color: C.t3 }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Shipment, supplier, SKU, product, PI…" aria-label="Filter" style={{ border: "none", background: "transparent", fontSize: 12, color: C.t1, width: 260, outline: "none" }} />
        </div>
        {counts && [["", "All", counts.all], ["suggested", "Has a suggestion", counts.suggested], ["no_order", "Order not found", counts.no_order], ["old", "Closed, no PI / Order No.", counts.old], ["spares", "Spares / samples / moulds", counts.spares]].map(([k, label, n]) => (
          <button key={k} onClick={() => { setFilter(k); setSel(new Set()); }} style={{ ...chipBtn, ...(filter === k ? { background: C.accent, color: "#fff" } : {}) }}>{label} · {n}</button>
        ))}
        <span style={{ flex: 1 }} />
        <button style={chipBtn} onClick={() => { setRows(null); load(); }} disabled={busy}><RefreshCw size={13} /> Reload</button>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
        <button style={disabled(primaryBtn, busy || !ticked.some((r) => pick[r.shipment_line_id]))} disabled={busy || !ticked.some((r) => pick[r.shipment_line_id])} onClick={linkTicked}><Link2 size={13} /> Link ticked to the chosen order line</button>
        <button style={disabled(ghostBtn, busy || !ticked.length)} disabled={busy || !ticked.length} onClick={notOnOrder}><Ban size={13} /> Mark ticked Not on an order</button>
        <span style={{ fontSize: 11.5, color: C.t3, fontFamily: "monospace" }}>{rows ? `${shown.length} shown · ${ticked.length} ticked` : ""}</span>
      </div>

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", background: C.card, maxHeight: "62vh" }}>
        <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>
            <th style={th("left", { width: 30 })}><input type="checkbox" aria-label="Tick all shown" checked={!!shown.length && shown.every((r) => sel.has(r.shipment_line_id))} onChange={(e) => setSel(e.target.checked ? new Set(shown.map((r) => r.shipment_line_id)) : new Set())} /></th>
            {["Shipment", "Status", "Supplier", "SKU", "Product", "Category", "Qty", "PI / Batch / Order No. / Invoice on the row", "Link to order line"].map((h) => <th key={h} style={th(h === "Qty" ? "right" : "left")}>{h}</th>)}
          </tr></thead>
          <tbody>
            {!rows && <tr><td colSpan={10} style={{ padding: 24 }}><LoadingLine rows={3} label="Loading">Loading…</LoadingLine></td></tr>}
            {rows && !shown.length && <tr><td colSpan={10} style={{ padding: 24, textAlign: "center", color: C.t3 }}>{rows.length ? "No rows match." : "Nothing needs linking."}</td></tr>}
            {shown.slice(0, 500).map((r) => {
              const cands = candsOf(r);
              return (
                <tr key={r.shipment_line_id}>
                  <td style={td}><input type="checkbox" aria-label="Tick row" checked={sel.has(r.shipment_line_id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.shipment_line_id)) n.delete(r.shipment_line_id); else n.add(r.shipment_line_id); return n; })} /></td>
                  <td style={{ ...td, fontFamily: "monospace" }}>{r.shipment_id}</td>
                  <td style={td}><Chip value={r.status} /></td>
                  <td style={{ ...td, maxWidth: 180 }}>{r.supplier_name || <span style={{ color: C.t3 }}>—</span>}</td>
                  <td style={td}>{r.sku || <span style={{ color: "#92400E" }}>no SKU</span>}</td>
                  <td style={{ ...td, maxWidth: 240 }}>{r.product_description}</td>
                  <td style={td}>{r.category}</td>
                  <td style={{ ...td, textAlign: "right", fontFamily: "monospace" }}>{fmtNum(r.dispatched_qty)} {r.uom}</td>
                  <td style={{ ...td, fontSize: 12, color: C.t2 }}>{[r.link_pi_number, r.batch && `Batch ${r.batch}`, r.link_order_no && `Order ${r.link_order_no}`, r.invoice_no && `Inv ${r.invoice_no}`].filter(Boolean).join(" · ") || "—"}</td>
                  <td style={{ ...td, minWidth: 320 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <select aria-label="Order line" value={pick[r.shipment_line_id] ?? ""} onChange={(e) => setPick((p) => ({ ...p, [r.shipment_line_id]: e.target.value }))}
                        style={{ fontSize: 12, padding: "4px 6px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1, maxWidth: 300 }}>
                        <option value="">{cands.length ? "— choose —" : "— no order found —"}</option>
                        {cands.map((c) => (
                          <option key={c.order_line_id} value={c.order_line_id}>
                            {c.s >= 100 ? "✓ " : c.s >= 40 ? "≈ " : ""}{c.pi_number} · {c.sku || "NEW SKU"} · {String(c.product_description || "").slice(0, 40)} · pending {fmtNum(c.pending_qty)}
                          </option>
                        ))}
                      </select>
                      <button style={{ ...ghostBtn, padding: "3px 7px" }} title="Find another order line" aria-label="Find order line" onClick={() => setFinder(r)}><Search size={12} /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length > 500 && <div style={{ fontSize: 12, color: C.t3, marginTop: 6 }}>Showing the first 500 — filter to see the rest.</div>}
      <p style={{ fontSize: 11.5, color: C.t3, marginTop: 10 }}>✓ same SKU · ≈ a NEW SKU order line with a similar description and quantity (linking it gives that order line the real SKU). Nothing is linked until you tick rows and click Link.</p>

      {finder && <Finder row={finder} onClose={() => setFinder(null)} onPick={(c) => {
        setExtraCands((x) => ({ ...x, [finder.shipment_line_id]: [...(x[finder.shipment_line_id] || []), c] }));
        setPick((p) => ({ ...p, [finder.shipment_line_id]: c.order_line_id }));
        setSel((s) => new Set(s).add(finder.shipment_line_id));
        setFinder(null);
      }} />}
    </>
  );
}

const td = { padding: "6px 10px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top" };

function Finder({ row, onClose, onPick }) {
  const [q, setQ] = useState(row.link_pi_number || row.sku || "");
  const [res, setRes] = useState(null);
  const run = (e) => { e?.preventDefault(); searchRows("orders", { query: q, limit: 100 }).then((r) => setRes(r.rows), () => setRes([])); };
  useEffect(() => { if (q) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Find an order line">
      <div style={modal(860)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div><div style={{ fontSize: 15, fontWeight: 800 }}>Find an order line</div><div style={{ fontSize: 12, color: C.t3 }}>{row.shipment_id} · {row.sku || row.product_description} · {fmtNum(row.dispatched_qty)}</div></div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18, overflow: "auto" }}>
          <form onSubmit={run} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="PI, SKU, product or supplier" aria-label="Search order lines" style={{ flex: 1, fontSize: 12.5, padding: "6px 8px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1 }} />
            <button style={primaryBtn} type="submit"><Search size={13} /> Search</button>
          </form>
          {res && !res.length && <div style={banner("warn")}>No order lines found.</div>}
          {res && res.length > 0 && (
            <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
              <thead><tr>{["PI", "Supplier", "SKU", "Product", "Pending", ""].map((h) => <th key={h} style={th(h === "Pending" ? "right" : "left")}>{h}</th>)}</tr></thead>
              <tbody>{res.map((c) => (
                <tr key={c.row_id}>
                  <td style={td}>{c.pi_number}</td><td style={td}>{c.supplier_name}</td><td style={td}>{c.sku || "NEW SKU"}</td><td style={td}>{c.product_description}</td>
                  <td style={{ ...td, textAlign: "right", fontFamily: "monospace" }}>{fmtNum(c.pending_qty)}</td>
                  <td style={td}><button style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => onPick({ order_line_id: c.row_id, pi_number: c.pi_number, sku: c.sku, product_description: c.product_description, pending_qty: c.pending_qty, order_qty: c.order_qty, line_no: c.line_no })}>Choose</button></td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
