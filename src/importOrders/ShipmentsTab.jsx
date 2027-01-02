// Shipments: one row per shipment. Click a row to see its PIs, batches and products.
// Edit shipment, Add BOE or inward date. Needs Linking: shipped lines with no order line.
import { Fragment, useCallback, useEffect, useState } from "react";
import { ChevronRight, ChevronDown, Search, ListFilter, Download, Plus, Pencil, FileCheck2, X, Link2 } from "lucide-react";
import { saveShipment, searchRows, shipmentList } from "./api.js";
import { exportRows, exportTable, dmy } from "./files.js";
import BulkSearch from "./BulkSearch.jsx";
import NeedsLinking from "./NeedsLinking.jsx";
import { Chip } from "./Chip.jsx";
import { SkuBadge } from "./SkuStatus.jsx";
import { C, ghostBtn, primaryBtn, chipBtn, banner, th, fmtNum, input, overlay, modal, field, disabled } from "./ui.js";

export default function ShipmentsTab({ flash, refreshKey, onEditShipment, onNewShipment, onChanged }) {
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState(null);
  const [limit, setLimit] = useState(200);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const [bulk, setBulk] = useState(false);
  const [linking, setLinking] = useState(false);
  const [boe, setBoe] = useState(null);
  const [exp, setExp] = useState(false);

  useEffect(() => { const t = setTimeout(() => setQ(query.trim()), 300); return () => clearTimeout(t); }, [query]);
  // Fetch whenever the search, the list or refreshKey changes; load() refetches on demand.
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick((t) => t + 1), []);
  const want = JSON.stringify([q, list, limit, refreshKey, tick]);
  const [got, setGot] = useState(null);
  const busy = got !== want;
  useEffect(() => {
    let live = true;
    shipmentList({ query: list ? null : q || null, list, limit }).then((d) => { if (live) setData(d); }, (e) => { if (live) flash("error", `Couldn't load the shipments: ${e.message}`); })
      .finally(() => { if (live) setGot(want); });
    return () => { live = false; };
  }, [want, q, list, limit, flash]);
  const toggle = (id) => setOpen((o) => { const x = new Set(o); if (x.has(id)) x.delete(id); else x.add(id); return x; });

  const doExport = async (what) => {
    setExp(false);
    try {
      if (what === "bulk") {
        const r = await searchRows("shipments", { list, query: list ? null : q || null, limit: null });
        exportRows("shipments", r.rows, "xlsx");
        flash("ok", `Exported ${r.rows.length} shipped lines with row_id. Edit and upload the file back to update them.`);
        return;
      }
      const r = await shipmentList({ query: list ? null : q || null, list, limit: null });
      exportTable([{ label: "Shipment Id", key: "shipment_id" }, { label: "Status", value: (x) => (x.state === "Draft" ? "Draft" : x.status) }, { label: "PIs", value: (x) => x.pis.join(", ") },
        { label: "Suppliers", value: (x) => x.suppliers.join(", ") }, { label: "Mode", key: "mode" }, { label: "Departure", value: (x) => dmy(x.actual_departure_date ?? x.est_departure_date) },
        { label: "Arrival", value: (x) => dmy(x.expected_arrival) }, { label: "Inward Date", value: (x) => dmy(x.inward_date) }, { label: "BOE", value: (x) => x.boes.map((b) => b.boe_no).join(", ") },
        { label: "Qty", key: "qty" }, { label: "Value ($)", key: "value" }, { label: "Needs linking", key: "needs_linking" }], r.rows, "import_shipments", "xlsx", "shipments");
    } catch (e) { flash("error", `Export failed: ${e.message}`); }
  };

  const rows = data?.rows || [];
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ position: "relative" }}>
          <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: C.t3 }} />
          <input aria-label="Search shipments" placeholder="Shipment Id, PI, BOE, MBL, supplier, SKU…" value={query} disabled={!!list} onChange={(e) => setQuery(e.target.value)} style={{ ...input, paddingLeft: 28, width: 280 }} />
        </div>
        <button style={ghostBtn} onClick={() => setBulk(true)}><ListFilter size={13} /> Bulk Search</button>
        {list && <button style={{ ...ghostBtn, background: "#EAF1EC" }} onClick={() => setList(null)}><X size={12} /> {list.length} values searched</button>}
        <div style={{ position: "relative" }}>
          <button style={ghostBtn} onClick={() => setExp((x) => !x)}><Download size={13} /> Export</button>
          {exp && (
            <div style={{ position: "absolute", top: "110%", left: 0, zIndex: 20, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.12)", minWidth: 270 }}>
              {[["list", "Shipment list (.xlsx)"], ["bulk", "For bulk edit: one row per shipped product, with row_id (.xlsx)"]].map(([k, l]) => (
                <button key={k} onClick={() => doExport(k)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 12px", background: "transparent", border: "none", fontSize: 12.5, color: C.t1, cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
              ))}
            </div>
          )}
        </div>
        <button style={{ ...ghostBtn, ...(linking ? { background: "#EAF1EC", color: C.accent } : {}) }} onClick={() => setLinking((x) => !x)}>
          <Link2 size={13} /> Needs Linking{data?.needs_linking ? ` (${data.needs_linking})` : ""}
        </button>
        <span style={{ fontSize: 12, color: C.t3 }}>{data ? `${rows.length.toLocaleString("en-IN")} of ${Number(data.total).toLocaleString("en-IN")} shipments` : ""}{busy ? " · loading…" : ""}</span>
        <button style={{ ...primaryBtn, marginLeft: "auto" }} onClick={onNewShipment}><Plus size={13} /> New shipment</button>
      </div>

      {linking && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, marginBottom: 12, background: C.card }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Needs Linking <span style={{ fontWeight: 400, color: C.t3, fontSize: 12 }}>shipped lines with no order line: not counted as shipped until linked</span></div>
          <NeedsLinking flash={flash} onChanged={() => { load(); onChanged?.(); }} />
        </div>
      )}
      {data?.not_found?.length > 0 && <div style={banner("warn")}>Not found: {data.not_found.join(", ")}</div>}

      <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", maxHeight: "calc(var(--app-h, 100vh) - 270px)", background: C.card }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
          <thead><tr>
            {["", "Shipment Id", "Status", "PIs", "Suppliers", "Mode", "Departure", "Arrival", "Inward", "BOE", "Qty", "Value ($)", ""].map((h, i) => (
              <th key={i} style={th(["Qty", "Value ($)"].includes(h) ? "right" : "left")}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {data && !rows.length && <tr><td colSpan={13} style={{ padding: 20, color: C.t3 }}>No shipments{q || list ? " match" : " yet"}.</td></tr>}
            {rows.map((x) => {
              const isOpen = open.has(x.id);
              const td = { padding: "8px 12px", borderBottom: "1px solid #F0ECE3", whiteSpace: "nowrap", cursor: "pointer", background: isOpen ? "#F7FAF8" : C.card };
              const num = { ...td, textAlign: "right", fontFamily: "monospace" };
              return (
                <Fragment key={x.id}>
                  <tr onClick={() => toggle(x.id)}>
                    <td style={{ ...td, width: 22, color: C.t3 }}>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td style={{ ...td, fontFamily: "monospace", fontWeight: 600 }}>{x.shipment_id}</td>
                    <td style={td}><Chip value={x.state === "Draft" ? "Draft" : x.status} />{x.needs_linking > 0 && <span style={{ fontSize: 10.5, color: "#92400E", marginLeft: 6 }}>{x.needs_linking} to link</span>}</td>
                    <td style={{ ...td, fontFamily: "monospace", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }} title={x.pis.join(", ")}>{x.pis.join(", ") || "—"}</td>
                    <td style={{ ...td, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }} title={x.suppliers.join(", ")}>{x.suppliers.join(", ")}</td>
                    <td style={td}>{x.mode ?? ""}</td>
                    <td style={td}>{dmy(x.actual_departure_date ?? x.est_departure_date)}</td>
                    <td style={td}>{dmy(x.expected_arrival)}</td>
                    <td style={td}>{dmy(x.inward_date)}</td>
                    <td style={{ ...td, fontFamily: "monospace" }}>{x.boes.map((b) => b.boe_no).join(", ")}</td>
                    <td style={num}>{fmtNum(x.qty)}</td>
                    <td style={num}>{fmtNum(x.value)}</td>
                    <td style={{ ...td, cursor: "default" }} onClick={(e) => e.stopPropagation()}>
                      <span style={{ display: "inline-flex", gap: 4 }}>
                        <button aria-label={`Edit shipment ${x.shipment_id}`} style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => onEditShipment(x.shipment_id)}><Pencil size={12} /> Edit</button>
                        {x.state !== "Cancelled" && <button title="Add BOE or inward date" aria-label={`Add BOE or inward date to ${x.shipment_id}`} style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => setBoe(x)}><FileCheck2 size={12} /> BOE / inward</button>}
                      </span>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={13} style={{ padding: "4px 12px 12px 40px", borderBottom: `1px solid ${C.border}`, background: "#F7FAF8" }}>
                      {x.orders.map((o) => (
                        <div key={o.id} style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: C.t2, marginBottom: 2 }}>
                            {o.pi_number ? <>PI <span style={{ fontFamily: "monospace" }}>{o.pi_number}</span></> : "Not on a PI"}{o.batch ? ` · batch ${o.batch}` : ""}{o.supplier_name ? ` · ${o.supplier_name}` : ""}{o.supplier_invoice_no ? ` · invoice ${o.supplier_invoice_no}` : ""}
                          </div>
                          <table style={{ borderCollapse: "collapse", fontSize: 12 }}>
                            <tbody>
                              {o.lines.map((l) => (
                                <tr key={l.id}>
                                  <td style={{ padding: "3px 8px", fontFamily: "monospace", width: 160 }}>{l.sku ?? "—"}</td>
                                  <td style={{ padding: "3px 8px", width: 150 }}><SkuBadge status={l.sku_status} compact /></td>
                                  <td style={{ padding: "3px 8px", width: 320 }}>{l.product_description}</td>
                                  <td style={{ padding: "3px 8px", textAlign: "right", fontFamily: "monospace", width: 100 }}>{fmtNum(l.dispatched_qty)}</td>
                                  <td style={{ padding: "3px 8px", textAlign: "right", fontFamily: "monospace", width: 100, color: C.t3 }}>{l.inward_qty != null ? `inward ${fmtNum(l.inward_qty)}` : ""}</td>
                                  <td style={{ padding: "3px 8px", width: 120 }}>{l.link_status !== "Linked" && <Chip value={l.link_status} />}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {data && rows.length < Number(data.total) && (
        <button style={{ ...ghostBtn, marginTop: 8 }} onClick={() => setLimit((l) => l + 300)}>Show more ({(Number(data.total) - rows.length).toLocaleString("en-IN")} left)</button>
      )}
      {bulk && <BulkSearch kind="shipments" initial={list ?? []} onClose={() => setBulk(false)} onSearch={(l) => { setBulk(false); setList(l); }} />}
      {boe && <BoeDialog shipment={boe} onClose={() => setBoe(null)} onDone={(msg) => { setBoe(null); flash("ok", msg); load(); onChanged?.(); }} />}
    </div>
  );
}

// Add BOE or inward date: the quick form for the two things filled in after arrival.
function BoeDialog({ shipment, onClose, onDone }) {
  const [inward, setInward] = useState(shipment.inward_date ?? "");
  const [rows, setRows] = useState([{ boe_no: "", boe_date: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const newBoes = rows.filter((r) => r.boe_no.trim() || r.boe_date);
  const changed = (inward || "") !== (shipment.inward_date ?? "") || newBoes.length > 0;
  const save = async (confirmStale = false) => {
    setBusy(true); setErr("");
    try {
      const res = await saveShipment({ shipment_id: shipment.shipment_id, last_updated_at: shipment.last_updated_at, confirm_stale: confirmStale,
        values: (inward || "") !== (shipment.inward_date ?? "") ? { inward_date: inward || null } : {}, lines: [],
        boes: newBoes.map((b) => ({ boe_no: b.boe_no.trim(), boe_date: b.boe_date || null })) });
      if (res.needs_confirm) {
        setBusy(false);
        if (window.confirm("This shipment was changed by someone else after the list was loaded. Save anyway?")) await save(true);
        return;
      }
      if (!res.saved) { setErr((res.errors || []).join("; ") || "Not saved."); return; }
      onDone(`Shipment ${shipment.shipment_id} saved.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Add BOE or inward date">
      <div style={modal(520)}>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>BOE / inward · <span style={{ fontFamily: "monospace" }}>{shipment.shipment_id}</span></div>
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>
        <div style={{ padding: 18 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {shipment.boes.length > 0 && <div style={{ fontSize: 12.5, color: C.t2, marginBottom: 10 }}>Saved BOEs: {shipment.boes.map((b) => `${b.boe_no}${b.boe_date ? ` (${dmy(b.boe_date)})` : " (no date)"}`).join(", ")}. Change or remove them in Edit shipment.</div>}
          {rows.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
              <input aria-label="BOE No" placeholder="BOE No" value={r.boe_no} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, boe_no: e.target.value } : x)))} style={{ ...input, width: 170, fontFamily: "monospace" }} />
              <input aria-label="BOE Date" type="date" value={r.boe_date} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, boe_date: e.target.value } : x)))} style={input} />
            </div>
          ))}
          <button style={{ ...chipBtn, marginBottom: 14 }} onClick={() => setRows((rs) => [...rs, { boe_no: "", boe_date: "" }])}><Plus size={13} /> Another BOE</button>
          <label style={field}>Inward date
            <input type="date" value={inward} onChange={(e) => setInward(e.target.value)} style={{ ...input, width: 180 }} />
          </label>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}` }}>
          <button style={ghostBtn} onClick={onClose}>Cancel</button>
          <button style={disabled(primaryBtn, busy || !changed)} disabled={busy || !changed} onClick={() => save()}>Save</button>
        </div>
      </div>
    </div>
  );
}
