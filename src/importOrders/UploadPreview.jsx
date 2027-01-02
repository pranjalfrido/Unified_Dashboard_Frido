// Upload Excel: three steps, the same for PIs and shipments.
//   1. Choose file (and download the templates).
//   2. Check and fix: the file's PIs (or shipments) on the left with a status — New, Updates a saved
//      PI, To check, To fix — and the selected one on the right, editable, so mistakes are fixed here
//      without uploading again. Saved PIs show old → new. When rows of one PI disagree on a PI
//      detail, the values are shown to choose from. The check runs the real save in a transaction
//      that is rolled back, so it shows exactly what Save will do.
//   3. Saved: each PI is saved completely or not at all. PIs without errors are saved; PIs with
//      errors are kept as drafts (shipments with errors: kept as drafts when new, else skipped).
//      Undo upload takes the whole upload back (asks first if a row changed after it).
// Both the new templates (one tab per PI / shipment) and the current sheets (one row per product)
// are read (parse.js). Nothing is saved until Save.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Save, Download, RefreshCw, CheckCircle2, Upload, Undo2, FileSpreadsheet } from "lucide-react";
import { KINDS, detectKind, CHOICES } from "./schema.js";
import { readSheet, parseAoa } from "./parse.js";
import { cleanFile, openQuestions, piKey } from "./clean.js";
import { getContext, saveHeaderMap, saveRows, legacyCheck, undoUpload } from "./api.js";
import { downloadErrorFile, downloadTemplate, exportTable, dmy } from "./files.js";
import { checkSku, skuCounts } from "./skuCheck.js";
import { SkuBadge, SkuSummary } from "./SkuStatus.jsx";
import { useSkuMaster } from "./skuMaster.js";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, th, input } from "./ui.js";

const NO_DECISIONS = { suppliers: {}, dups: {}, drags: {}, swaps: {} };
// Warnings that only say some information is not filled in: they do not make a PI "To check".
const QUIET = /missing$|^No SKU assigned yet$|is not in the SKU master$/;
const LINE_COLS = {
  orders: ["sku", "product_description", "order_qty", "uom", "rate_usd", "est_readiness_date", "priority", "remarks"],
  shipments: ["link_pi_number", "batch", "supplier_name", "sku", "product_description", "dispatched_qty", "inward_qty", "supplier_invoice_no"],
};
const STATUS = {
  fix: { label: "To fix", bg: "#FEF2F2", fg: "#991B1B", bd: "#FCA5A5" },
  check: { label: "To check", bg: "#FFFBEB", fg: "#92400E", bd: "#FDE68A" },
  update: { label: "Updates", long: "Updates a saved", bg: "#EFF6FF", fg: "#1E40AF", bd: "#BFDBFE" },
  new: { label: "New", bg: "#F0FDF4", fg: "#166534", bd: "#BBF7D0" },
  same: { label: "No change", bg: "#F9FAFB", fg: "#6B7280", bd: "#E5E7EB" },
};
const s = (v) => (v == null ? "" : String(v));

export default function UploadPreview({ file: given, onClose, onSaved }) {
  const master = useSkuMaster();
  const [file, setFile] = useState(given ?? null);
  const [sheet, setSheet] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [chosen, setChosen] = useState(null);
  const detected = useMemo(() => (sheet && ctx ? detectKind(sheet.aoa, ctx.header_maps).kind : null), [sheet, ctx]);
  const kind = chosen ?? detected ?? "orders";
  const spec = KINDS[kind];
  const groupFields = useMemo(() => spec.fields.filter((f) => (kind === "orders" ? f.group === "order" : f.group === "shipment" || f.group === "boe")).filter((f) => !["pi_number", "shipment_id"].includes(f.key)), [spec, kind]);
  const labels = useMemo(() => ({ supplier_id: "Company Name", order_line_id: "Linked order line", link_status: "Link", legacy_data: "Original file data", ...Object.fromEntries(spec.fields.map((f) => [f.key, f.label])) }), [spec]);
  const [overrides, setOverrides] = useState({});
  const [decisions, setDecisions] = useState(NO_DECISIONS);
  const [edits, setEdits] = useState({});           // line → { field: value }
  const [groupEdits, setGroupEdits] = useState({}); // group → { field: value } (the PI's / shipment's details)
  const [resultOf, setResultOf] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(null);
  const [listFilter, setListFilter] = useState("all");
  const [confirmStale, setConfirmStale] = useState(false);
  const [report, setReport] = useState(null);
  const [undone, setUndone] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    let live = true;
    Promise.all([getContext(), Promise.resolve().then(() => readSheet(file.buffer, file.name))])
      .then(([c, sh]) => { if (live) { setCtx(c); setSheet(sh); } })
      .catch((e) => live && setErr(`Couldn't read the file: ${e.message}`));
    return () => { live = false; };
  }, [file]);

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    if (!/\.(xlsx|csv)$/i.test(f.name)) { setErr("Upload an .xlsx or .csv file."); return; }
    const reader = new FileReader();
    reader.onload = () => { setErr(""); setFile({ name: f.name, buffer: new Uint8Array(reader.result) }); };
    reader.readAsArrayBuffer(f);
  };

  const resetFor = () => { setOverrides({}); setDecisions(NO_DECISIONS); setEdits({}); setGroupEdits({}); setSel(null); setErr(""); };
  const changeKind = (k) => { setChosen(k); resetFor(); };
  const parsed = useMemo(() => (sheet && ctx ? parseAoa(kind, sheet.aoa, sheet.shown, ctx.header_maps, overrides) : null), [sheet, ctx, kind, overrides]);
  const cleaned = useMemo(() => (parsed && parsed.headerLine != null ? cleanFile(kind, parsed, ctx, decisions) : null), [parsed, ctx, kind, decisions]);
  const gkOf = useCallback((r) => (kind === "orders" ? (r.pi_number ? piKey(r.pi_number) : `row ${r.line}`) : (r.shipment_id ? piKey(r.shipment_id) : `row ${r.line}`)), [kind]);

  // The rows sent: the cleaned file with the edits made here
  const rows = useMemo(() => {
    if (!cleaned) return null;
    return cleaned.rows.map((r) => {
      const g = groupEdits[gkOf(r)] || {};
      const e = edits[r.line] || {};
      const out = { ...r, ...g, ...e };
      for (const [k, v] of Object.entries(out)) if (v === "") delete out[k];
      return out;
    });
  }, [cleaned, edits, groupEdits, gkOf]);
  const result = resultOf && resultOf.of === rows ? resultOf.res : null;
  const open = cleaned ? openQuestions(cleaned.questions) : [];

  const check = useCallback(async () => {
    if (!rows?.length) return;
    setBusy("Checking against the saved data…"); setErr("");
    try {
      const res = await saveRows(kind, rows, { source: "upload", fileName: file.name, dryRun: true, partial: true, suppliers: cleaned.suppliers });
      setResultOf({ of: rows, res }); setConfirmStale(false);
    } catch (e) { setErr(`Couldn't check the file: ${e.message}`); }
    finally { setBusy(""); }
  }, [rows, kind, file, cleaned]);

  // Check by itself once nothing is left to answer, and again shortly after an edit.
  const failedFor = useRef(null);
  useEffect(() => {
    if (!rows || open.length || result || busy || !rows.length || failedFor.current === rows) return undefined;
    const t = setTimeout(() => { failedFor.current = rows; check(); }, resultOf ? 700 : 0);
    return () => clearTimeout(t);
  }, [rows, open.length, result, busy, check, resultOf]);

  const save = async () => {
    setBusy("Saving…"); setErr("");
    try {
      const res = await saveRows(kind, rows, { source: "upload", fileName: file.name, dryRun: false, partial: true, confirmStale, suppliers: cleaned.suppliers });
      if (!res.saved) {
        setResultOf({ of: rows, res });
        setErr(res.needs_confirm ? "Some rows were changed in the dashboard after your export. Tick the box to overwrite them." : "Nothing saved — the data changed since the check. Look at the list again.");
        return;
      }
      const lc = kind === "shipments" && cleaned.legacy ? await legacyCheck().catch(() => null) : null;
      setReport({ res, lc, groups: groups.map((g) => ({ key: g.key, label: g.label, status: g.status, result: g.result })) });
      onSaved?.();
    } catch (e) { setErr(`Save failed — nothing was saved: ${e.message}`); }
    finally { setBusy(""); }
  };

  const undo = async (confirm = false) => {
    setBusy("Undoing the upload…"); setErr("");
    try {
      const r = await undoUpload(report.res.upload_id, confirm);
      if (r.needs_confirm) {
        setBusy("");
        if (window.confirm(`${r.conflicts.length} row${r.conflicts.length === 1 ? " was" : "s were"} changed after this upload (${r.conflicts.slice(0, 4).map((c) => c.what).join(", ")}). Undo anyway?`)) await undo(true);
        return;
      }
      setUndone(r); onSaved?.();
    } catch (e) { setErr(`Undo failed: ${e.message}`); } finally { setBusy(""); }
  };

  const mapHeader = (h, field) => { setOverrides((o) => ({ ...o, [h.norm]: field })); if (field) saveHeaderMap(kind, h.norm, field).catch(() => {}); };
  const decide = (type, k, value) => setDecisions((d) => ({ ...d, [type]: { ...d[type], [k]: value } }));
  const editRow = (line, f, v) => setEdits((e) => ({ ...e, [line]: { ...(e[line] || {}), [f]: v } }));
  const editGroup = (g, f, v) => setGroupEdits((e) => ({ ...e, [g]: { ...(e[g] || {}), [f]: v } }));

  // PIs / shipments of the file with their rows, check results and status
  const groups = (() => {
    if (!rows) return [];
    const byLine = new Map((result?.rows || []).map((r) => [r.line, r]));
    const m = new Map();
    for (const r of rows) {
      const k = gkOf(r);
      if (!m.has(k)) m.set(k, { key: k, label: kind === "orders" ? r.pi_number ?? k : r.shipment_id ?? k, rows: [] });
      const c = cleaned.info.get(r.line) ?? { fixes: [], warnings: [], errors: [] };
      const sr = byLine.get(r.line);
      m.get(k).rows.push({ row: r, fixes: c.fixes, errors: [...c.errors, ...(sr?.errors || [])], warnings: [...c.warnings, ...(sr?.warnings || [])],
        action: sr?.action, changes: (sr?.changes || []).filter((x) => x.field !== "item_key"), stale: sr?.stale, result: sr?.group_result, // the check is a trial save, so new rows come back with an id too: go by its verdict
        existing: ["update", "unchanged"].includes(sr?.action) });
    }
    return [...m.values()].map((g) => {
      const differ = groupFields.filter((f) => new Set(g.rows.map((x) => s(x.row[f.key])).filter(Boolean)).size > 1 && !(groupEdits[g.key] || {})[f.key]).map((f) => f.key);
      const errs = g.rows.some((x) => x.errors.length);
      const loud = g.rows.some((x) => x.warnings.some((w) => !QUIET.test(w))) || differ.length > 0 || g.rows.some((x) => x.stale)
        || g.rows.some((x) => checkSku(x.row.sku, master).status === "missing");
      const existing = g.rows.some((x) => x.existing);
      const same = result && g.rows.every((x) => x.action === "unchanged");
      const status = errs ? "fix" : loud ? "check" : same ? "same" : existing ? "update" : "new";
      return { ...g, differ, status, result: g.rows[0]?.result ?? null };
    });
  })();

  const counts = useMemo(() => Object.fromEntries(Object.keys(STATUS).map((k) => [k, groups.filter((g) => g.status === k).length])), [groups]);
  const shownGroups = groups.filter((g) => listFilter === "all" || g.status === listFilter);
  const current = groups.find((g) => g.key === sel) ?? shownGroups[0] ?? null;
  const willSave = groups.filter((g) => g.result === "saved" && g.status !== "same").length;
  const willDraft = groups.filter((g) => g.result === "draft").length;
  const willSkip = groups.filter((g) => g.result === "skipped").length;
  const canSave = result && !open.length && (!result.needs_confirm || confirmStale) && (result.summary.added + result.summary.updated > 0 || willDraft > 0);
  const step = !file ? 1 : report ? 3 : 2;
  const noun = kind === "orders" ? "PI" : "shipment";
  const skuC = useMemo(() => {
    if (result?.rows) {
      const c = { found: 0, missing: 0, blank: 0, unknown: 0 };
      for (const r of result.rows) if (c[r.sku_status] != null) c[r.sku_status]++;
      return master && !master.available ? { ...c, unknown: 1 } : c;
    }
    return master && rows ? skuCounts(rows.map((r) => r.sku), master) : null;
  }, [result, rows, master]);

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Upload Excel">
      <div style={{ ...modal(1320), height: "90vh" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>Upload Excel</div>
          <Steps step={step} />
          {step === 2 && detected && (
            <label style={{ fontSize: 12.5, color: C.t2, display: "inline-flex", alignItems: "center", gap: 6 }}>
              File type
              <select aria-label="File type" value={kind} disabled={!!busy} onChange={(e) => changeKind(e.target.value)} style={input}>
                {Object.values(KINDS).map((k) => <option key={k.kind} value={k.kind}>{k.label}{k.kind === detected ? " (detected)" : ""}</option>)}
              </select>
            </label>
          )}
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "12px 18px", overflow: "auto", flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {busy && <div style={banner("warn")} role="status">{busy}</div>}

          {step === 1 && (
            <div style={{ maxWidth: 640, margin: "30px auto", textAlign: "center" }}>
              <FileSpreadsheet size={36} style={{ color: C.accent }} />
              <div style={{ fontSize: 15, fontWeight: 700, margin: "10px 0 6px" }}>Choose a PI or shipment file</div>
              <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 16 }}>The new templates (one tab per PI or per shipment) and the team's current sheets (one row per product) both work. The type is detected from the headers.</div>
              <button style={primaryBtn} onClick={() => fileRef.current?.click()}><Upload size={13} /> Choose file</button>
              <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={pickFile} style={{ display: "none" }} aria-label="File to upload" />
              <div style={{ marginTop: 18, display: "flex", gap: 8, justifyContent: "center" }}>
                <button style={ghostBtn} onClick={() => downloadTemplate("orders")}><Download size={13} /> PI template</button>
                <button style={ghostBtn} onClick={() => downloadTemplate("shipments")}><Download size={13} /> Shipment template</button>
              </div>
            </div>
          )}

          {step === 2 && !parsed && !err && <div style={{ color: C.t3, fontSize: 13 }}>Reading the file…</div>}
          {step === 2 && parsed && parsed.headerLine == null && (
            <div style={banner("error")}>Couldn't find the products. A tab needs a header row with at least two of: {spec.keyFields.map((k) => labels[k]).join(", ")}. Download the template to see the layout.</div>
          )}

          {step === 2 && cleaned && (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 12.5, color: C.t2, alignItems: "center" }}>
                <b style={{ color: C.t1 }}>{file.name}</b>
                <span>· {sheet.tabs ? `${sheet.tabs} tab${sheet.tabs === 1 ? "" : "s"}` : "one table"} · {rows.length} product row{rows.length === 1 ? "" : "s"} · {groups.length} {noun}{groups.length === 1 ? "" : "s"}</span>
                {cleaned.empty > 0 && <span>· {cleaned.empty} empty rows ignored</span>}
                {cleaned.skipped.length > 0 && <span>· {cleaned.skipped.length} rows skipped</span>}
                {cleaned.merged.length > 0 && <span>· {cleaned.merged.length} duplicates merged</span>}
                {cleaned.legacy && <span style={{ color: "#92400E" }} title="One row per product, as in the team's current sheets">· the team's current sheet format</span>}
              </div>
              {skuC && <SkuSummary counts={skuC} />}
              {parsed.ignored.length > 0 && <div style={banner("warn")}>Ignored: {parsed.ignored.join(", ")}. Shipped, Pending, In transit and Under production are worked out from the shipments.</div>}
              {parsed.unknown.length > 0 && (
                <Section title={`Columns not recognised (${parsed.unknown.length})`} note="Pick the field each column belongs to, or ignore it. Your choice is remembered.">
                  {parsed.unknown.map((h) => (
                    <div key={h.norm} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 12.5 }}>
                      <span style={{ minWidth: 220, fontFamily: "monospace" }}>{h.header}</span>
                      <select aria-label={`Map column ${h.header}`} value={overrides[h.norm] ?? ""} onChange={(e) => mapHeader(h, e.target.value)} style={input}>
                        <option value="">— ignore this column —</option>
                        <option value="-">Ignore (remember)</option>
                        {spec.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </div>
                  ))}
                </Section>
              )}
              {cleaned.questions.length > 0 && <Questions questions={cleaned.questions} open={open.length} decide={decide} setDecisions={setDecisions} />}
              {open.length > 0 && <div style={banner("warn")}>Answer the {open.length} question{open.length === 1 ? "" : "s"} marked * to check the file.</div>}
              {!result && !busy && !open.length && rows.length > 0 && (
                <div style={{ margin: "6px 0 10px" }}><button style={primaryBtn} onClick={check}><RefreshCw size={13} /> Check again</button></div>
              )}

              {groups.length > 0 && (
                <div style={{ display: "flex", gap: 12, flex: 1, minHeight: 360 }}>
                  <div style={{ width: 300, flexShrink: 0, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: 8, rowGap: 4, borderBottom: `1px solid ${C.border}` }}>
                      {[["all", `All ${groups.length}`], ...Object.entries(STATUS).filter(([k]) => counts[k]).map(([k, v]) => [k, `${v.label} ${counts[k]}`])].map(([k, l]) => (
                        <button key={k} onClick={() => setListFilter(k)} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${listFilter === k ? C.accent : C.border}`, background: listFilter === k ? "#EAF1EC" : C.card, color: listFilter === k ? C.accent : C.t2 }}>{l}</button>
                      ))}
                    </div>
                    <div style={{ overflow: "auto", flex: 1 }}>
                      {shownGroups.map((g) => {
                        const st = STATUS[g.status];
                        return (
                          <button key={g.key} onClick={() => setSel(g.key)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, padding: "7px 10px", border: "none", borderBottom: `1px solid ${C.border}`, textAlign: "left", cursor: "pointer", fontFamily: "inherit",
                            background: current?.key === g.key ? "#EAF1EC" : C.card }}>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontFamily: "monospace", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.label}</div>
                              <div style={{ fontSize: 11, color: C.t3 }}>{g.rows.length} product{g.rows.length === 1 ? "" : "s"}{g.result === "draft" ? " · kept as draft" : g.result === "skipped" ? " · not saved" : ""}</div>
                            </span>
                            <span style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, background: st.bg, color: st.fg, border: `1px solid ${st.bd}`, whiteSpace: "nowrap" }}>{st.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto", padding: 12 }}>
                    {current
                      ? <GroupDetail key={current.key} kind={kind} noun={noun} g={current} groupFields={groupFields} labels={labels} master={master} checked={!!result}
                          lineLabel={(line) => sheet.lineLabels?.[line - 1] ?? `row ${line}`} onEditRow={editRow} onEditGroup={(f, v) => editGroup(current.key, f, v)} />
                      : <div style={{ color: C.t3, fontSize: 13 }}>Nothing in this list.</div>}
                  </div>
                </div>
              )}
            </>
          )}

          {step === 3 && report && <Report kind={kind} noun={noun} report={report} cleaned={cleaned} undone={undone} onUndo={() => undo(false)} busy={!!busy} />}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}`, flexWrap: "wrap" }}>
          {step === 2 && result?.needs_confirm && (
            <label style={{ fontSize: 12.5, color: "#92400E", marginRight: "auto", display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={confirmStale} onChange={(e) => setConfirmStale(e.target.checked)} />
              {result.summary.stale} row{result.summary.stale === 1 ? " was" : "s were"} changed in the dashboard after your export. Overwrite with the file's values?
            </label>
          )}
          {step === 2 && result && (
            <span style={{ fontSize: 12.5, color: C.t2, marginRight: result.needs_confirm ? 0 : "auto" }}>
              {willSave} {noun}{willSave === 1 ? "" : "s"} will be saved{willDraft ? ` · ${willDraft} kept as draft${willDraft === 1 ? "" : "s"} (to fix)` : ""}{willSkip ? ` · ${willSkip} not saved (errors)` : ""}{counts.same ? ` · ${counts.same} unchanged` : ""}
            </span>
          )}
          {step === 2 && groups.some((g) => g.status === "fix") && (
            <button style={ghostBtn} onClick={() => downloadErrorFile(kind, parsed, new Map(groups.flatMap((g) => g.rows).filter((x) => x.errors.length).map((x) => [x.row.line, x])), file.name)}><Download size={13} /> Error file</button>
          )}
          <button style={ghostBtn} onClick={onClose}>{step === 3 ? "Close" : "Cancel"}</button>
          {step === 2 && <button style={disabled(primaryBtn, !canSave || !!busy)} disabled={!canSave || !!busy} onClick={save}><Save size={13} /> Save</button>}
        </div>
      </div>
    </div>
  );
}

function Steps({ step }) {
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
      {["Choose file", "Check and fix", "Saved"].map((l, i) => (
        <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: step === i + 1 ? C.accent : step > i + 1 ? C.t2 : C.t3, fontWeight: step === i + 1 ? 700 : 500 }}>
          <span style={{ width: 18, height: 18, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, background: step >= i + 1 ? C.accent : C.border, color: step >= i + 1 ? "#fff" : C.t2 }}>{i + 1}</span>
          {l}{i < 2 && <span style={{ color: C.t3 }}>›</span>}
        </span>
      ))}
    </div>
  );
}

// Share of the products table each column gets (the Row column is a fixed 44px).
const colWeight = (k) => (["product_description", "supplier_name"].includes(k) ? 24 : k === "remarks" ? 15 : ["sku", "link_pi_number", "supplier_invoice_no"].includes(k) || k.endsWith("_date") ? 14 : k === "priority" ? 11 : k === "uom" ? 6 : 8);

const showVal = (v) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? dmy(String(v)) : String(v));

// One PI / shipment of the file: its details once (a choice where rows disagree), old → new for a
// saved one, and its products, editable.
function GroupDetail({ kind, noun, g, groupFields, labels, master, checked, lineLabel, onEditRow, onEditGroup }) {
  const cols = LINE_COLS[kind];
  const present = groupFields.filter((f) => g.rows.some((x) => s(x.row[f.key]) !== "") || g.differ.includes(f.key));
  const headChanges = new Map();
  for (const x of g.rows) for (const c of x.changes) if (groupFields.some((f) => f.key === c.field) || c.field === "state" || c.field === "supplier_id") headChanges.set(c.field, c);
  const st = STATUS[g.status];
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>{kind === "orders" ? "PI" : "Shipment"} <span style={{ fontFamily: "monospace" }}>{g.label}</span></div>
        <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: st.bg, color: st.fg, border: `1px solid ${st.bd}` }}>{st.long ? `${st.long} ${noun}` : st.label}</span>
        {checked && <span style={{ fontSize: 12, color: C.t3 }}>{g.result === "draft" ? `Will be kept as a draft (fix the errors, then save the ${noun} again)` : g.result === "skipped" ? "Will not be saved until the errors are fixed" : g.status === "same" ? "Nothing changes" : "Will be saved"}</span>}
      </div>

      {g.differ.length > 0 && <div style={banner("warn")}>Rows of this {noun} have different values for {g.differ.map((k) => labels[k]).join(", ")}. Choose the one to keep.</div>}
      {[...headChanges.values()].length > 0 && (
        <div style={{ fontSize: 12.5, border: "1px solid #BFDBFE", background: "#EFF6FF", borderRadius: 8, padding: "6px 10px", marginBottom: 8 }}>
          <b>Changes to the saved {noun}:</b> {[...headChanges.values()].map((c) => `${labels[c.field] ?? c.field} ${showVal(c.old)} → ${showVal(c.new)}`).join(" · ")}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, marginBottom: 12 }}>
        {present.map((f) => {
          const vals = [...new Set(g.rows.map((x) => s(x.row[f.key])).filter(Boolean))];
          const cur = vals.length === 1 ? vals[0] : "";
          const list = CHOICES[f.choices ?? f.key];
          return (
            <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11.5, color: C.t2 }}>{f.label}
              {vals.length > 1
                ? <select aria-label={f.label} value="" onChange={(e) => onEditGroup(f.key, e.target.value)} style={{ ...input, borderColor: "#F59E0B", background: "#FFFBEB" }}>
                    <option value="">Choose: {vals.length} values</option>
                    {vals.map((v) => <option key={v} value={v}>{showVal(v)} (rows {g.rows.filter((x) => s(x.row[f.key]) === v).map((x) => x.row.line).slice(0, 4).join(", ")})</option>)}
                  </select>
                : list && f.type === "choice"
                  ? <select aria-label={f.label} value={cur} onChange={(e) => onEditGroup(f.key, e.target.value)} style={input}><option value="">—</option>{list.map((c) => <option key={c}>{c}</option>)}</select>
                  : <input aria-label={f.label} type={f.type === "date" ? "date" : "text"} value={cur} onChange={(e) => onEditGroup(f.key, e.target.value)} style={input} />}
            </label>
          );
        })}
      </div>

      <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 8 }}>
        <table data-no-stk style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 760, fontSize: 12, tableLayout: "fixed" }}>
          <colgroup><col style={{ width: 44 }} />{cols.map((k) => <col key={k} style={{ width: `${colWeight(k)}%` }} />)}</colgroup>
          <thead><tr>
            <th style={th("left", { padding: "7px 6px", position: "static" })}>Row</th>
            {cols.map((k) => <th key={k} title={labels[k] ?? k} style={th("left", { padding: "7px 6px", position: "static", overflow: "hidden", textOverflow: "ellipsis" })}>{labels[k] ?? k}</th>)}
          </tr></thead>
          <tbody>
            {g.rows.map((x) => {
              const r = x.row;
              const bg = x.errors.length ? "#FEF2F2" : C.card;
              const td = { padding: "3px 6px", borderBottom: "1px solid #F0ECE3", background: bg, verticalAlign: "top" };
              const lineChanges = x.changes.filter((c) => cols.includes(c.field));
              const notes = [
                ...x.errors.map((e, i) => <div key={`e${i}`} style={{ color: C.red, fontWeight: 600 }}>{e}</div>),
                ...lineChanges.map((c, i) => <div key={`c${i}`} style={{ color: "#1E40AF" }}>{labels[c.field] ?? c.field}: {showVal(c.old)} → {showVal(c.new)}</div>),
                ...(x.stale ? [<div key="st" style={{ color: "#92400E" }}>Changed in the dashboard after the export</div>] : []),
                ...x.warnings.filter((w) => !/is not in the SKU master$|^No SKU assigned yet$/.test(w) && !QUIET.test(w)).slice(0, 3).map((w, i) => <div key={`w${i}`} style={{ color: "#92400E" }}>{w}</div>),
                ...(x.fixes.length ? [<div key="fx" style={{ color: C.t3 }} title={x.fixes.map((f) => `${f.field}: ${f.from === "" ? "" : `"${f.from}" → `}${f.to === "" ? "blank" : `"${f.to}"`}${f.note ? ` (${f.note})` : ""}`).join("\n")}>{x.fixes.length} fix{x.fixes.length === 1 ? "" : "es"} made (hover to see)</div>] : []),
              ];
              const quiet = x.warnings.filter((w) => QUIET.test(w) && !/is not in the SKU master$|^No SKU assigned yet$/.test(w));
              const cell = notes.length || quiet.length ? { ...td, borderBottom: "none" } : td;
              return (
                <Fragment key={r.line}>
                <tr>
                  <td style={{ ...cell, fontFamily: "monospace", color: C.t3, whiteSpace: "nowrap", paddingTop: 7 }} title={lineLabel(r.line)}>{r.line}</td>
                  {cols.map((k) => (
                    <td key={k} style={cell}>
                      <input aria-label={`${labels[k] ?? k} row ${r.line}`} type={k.endsWith("_date") && (s(r[k]) === "" || /^\d{4}-\d{2}-\d{2}$/.test(s(r[k]))) ? "date" : "text"} value={s(r[k])} onChange={(e) => onEditRow(r.line, k, e.target.value)}
                        style={{ ...input, padding: "3px 5px", width: "100%", boxSizing: "border-box", minWidth: 0,
                          fontFamily: ["sku", "link_pi_number"].includes(k) ? "monospace" : "inherit", background: lineChanges.some((c) => c.field === k) ? "#FEF3C7" : C.card }} />
                      {k === "sku" && <div style={{ marginTop: 2 }}><SkuBadge value={r.sku} master={master} compact onUse={(v) => onEditRow(r.line, "sku", v)} /></div>}
                    </td>
                  ))}
                </tr>
                {(notes.length > 0 || quiet.length > 0) && (
                  <tr><td style={{ ...td, borderBottom: "1px solid #F0ECE3" }} />
                    <td colSpan={cols.length} style={{ ...td, paddingTop: 0, paddingBottom: 6, fontSize: 11.5 }}>
                      {notes}
                      {quiet.length > 0 && <div style={{ color: C.t3 }}>{quiet.join(" · ")}</div>}
                    </td></tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// After saving: what was saved, drafts, Undo upload, and for a current register the check against
// the order sheet.
function Report({ kind, noun, report, cleaned, undone, onUndo, busy }) {
  const { res, lc, groups } = report;
  const s_ = res.summary;
  const drafts = groups.filter((g) => g.result === "draft");
  const skipped = groups.filter((g) => g.result === "skipped");
  const tiles = [
    [kind === "orders" ? "PIs saved" : "Shipments saved", kind === "orders" ? s_.pis_saved : groups.filter((g) => g.result === "saved").length],
    ["Kept as drafts", s_.drafts ?? drafts.length], ["Products added", s_.added], ["Updated", s_.updated], ["Unchanged", s_.unchanged],
    ...(kind === "shipments" ? [["Linked", s_.linked], ["Needs linking", s_.needs_linking]] : []),
    ["Suppliers created", s_.suppliers_added], ["Rows skipped", cleaned.skipped.length],
  ];
  return (
    <div>
      {undone
        ? <div style={banner("ok")}>Upload undone: {undone.restored} put back, {undone.removed} removed.</div>
        : <div style={banner("ok")}><CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> Saved.
            {res.upload_id && <button style={{ ...ghostBtn, padding: "2px 10px", marginLeft: 10, display: "inline-flex" }} disabled={busy} onClick={onUndo}><Undo2 size={12} /> Undo upload</button>}
          </div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {tiles.map(([k, v]) => (
          <div key={k} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px", minWidth: 100 }}>
            <div style={{ fontSize: 11, color: C.t3 }}>{k}</div>
            <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "monospace" }}>{Number(v ?? 0).toLocaleString("en-IN")}</div>
          </div>
        ))}
      </div>
      {drafts.length > 0 && (
        <Section title={`Kept as drafts (${drafts.length})`} note={`Open them on ${kind === "orders" ? "Orders (filter: Drafts)" : "Shipments"} to fix and save.`}>
          <div style={{ fontFamily: "monospace", fontSize: 12.5 }}>{drafts.map((g) => g.label).join(", ")}</div>
        </Section>
      )}
      {skipped.length > 0 && (
        <Section title={`Not saved (${skipped.length})`} note={`These ${noun}s had errors. Fix the file and upload them again.`}>
          <div style={{ fontFamily: "monospace", fontSize: 12.5 }}>{skipped.map((g) => g.label).join(", ")}</div>
        </Section>
      )}
      {cleaned.skipped.length > 0 && (
        <Section title="Rows skipped">
          {cleaned.skipped.map((x) => <div key={x.line} style={{ fontSize: 12.5 }}>Row {x.line}: {x.reason}</div>)}
        </Section>
      )}
      {lc && (
        <Section title="Check against the order sheet"
          note={`${lc.matching} of ${lc.linked_order_lines} linked products match the sheet's Intransit and Under production.`}
          right={lc.mismatches.length > 0 && <button style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => exportTable(MISMATCH_COLS, lc.mismatches, "import_orders_check_vs_sheet", "xlsx", "differences")}><Download size={12} /> Differences</button>}>
          <div style={{ fontSize: 12.5 }}>Closed shipments with no inward date: <b>{lc.closed_without_inward.length}</b> · Shipment lines: {lc.counts.linked} linked · {lc.counts.needs_linking} need linking · {lc.counts.not_on_order} not on an order.</div>
        </Section>
      )}
    </div>
  );
}

const MISMATCH_COLS = [
  { label: "Supplier", key: "supplier_name" }, { label: "PI", key: "pi_number" }, { label: "SKU", key: "sku" }, { label: "Order Qty", key: "order_qty" },
  { label: "Sheet Intransit", key: "sheet_intransit" }, { label: "Calc. In Transit", key: "calc_in_transit" },
  { label: "Sheet Under production", key: "sheet_under_production" }, { label: "Calc. not shipped", key: "calc_not_shipped" },
  { label: "Product", key: "product_description" }, { label: "Shipped", key: "shipped_qty" },
];

function Section({ title, note, children, right }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.t1 }}>{title}</div>
        {note && <div style={{ fontSize: 12, color: C.t3 }}>{note}</div>}
        <span style={{ marginLeft: "auto" }}>{right}</span>
      </div>
      {children}
    </div>
  );
}

function Questions({ questions, open, decide, setDecisions }) {
  const [shown, setShown] = useState(null); // null: open while something is unanswered
  const by = (t) => questions.filter((q) => q.type === t);
  if (!(shown ?? open > 0)) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 14px", marginBottom: 12, fontSize: 12.5 }}>
        <CheckCircle2 size={14} style={{ color: C.green }} />
        <span>{questions.length} question{questions.length === 1 ? "" : "s"} about the file answered</span>
        <button style={{ ...ghostBtn, padding: "2px 10px", marginLeft: "auto" }} onClick={() => setShown(true)}>Show answers</button>
      </div>
    );
  }
  const hide = open === 0 && <button style={{ ...ghostBtn, padding: "2px 10px", marginBottom: 8 }} onClick={() => setShown(false)}>Hide answered questions</button>;
  const sup = by("supplier"), dup = by("dup"), drag = by("drag"), swap = by("swap");
  const opt = (q, value, label, onPick) => (
    <label key={String(value)} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 14, fontSize: 12.5, cursor: "pointer" }}>
      <input type="radio" name={q.id} checked={q.answer === value} onChange={onPick} /> {label}
    </label>
  );
  return (
    <>
      {hide}
      {sup.length > 0 && (
        <Section title="Same supplier?" note="The two files spell some suppliers differently. Your answer is saved as a spelling of that supplier.">
          {sup.map((q) => (
            <div key={q.id} style={{ padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 12.5, marginBottom: 4 }}>{q.text} {q.answer == null && <span style={{ color: C.red }}>*</span>} <span style={{ color: C.t3 }}>rows {q.lines.slice(0, 6).join(", ")}{q.lines.length > 6 ? "…" : ""}</span></div>
              {q.options.map((o) => opt(q, o.value, o.label, () => decide("suppliers", q.key, o.value)))}
            </div>
          ))}
        </Section>
      )}
      {dup.length > 0 && (
        <Section title={`Same product twice (${dup.length})`} note="Choose for each, or apply one choice to all."
          right={<span style={{ display: "inline-flex", gap: 6 }}>{["combine", "separate", "remove"].map((v) => (
            <button key={v} style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => setDecisions((d) => ({ ...d, dups: { "*": v } }))}>
              Apply to all: {v === "combine" ? "Combine" : v === "separate" ? "Keep separate" : "Remove duplicate"}
            </button>))}</span>}>
          <div style={{ maxHeight: 220, overflow: "auto" }}>
            {dup.map((q) => (
              <div key={q.id} style={{ padding: "5px 0", borderTop: `1px solid ${C.border}`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 12.5, flex: "1 1 360px" }}>{q.text} {q.answer == null && <span style={{ color: C.red }}>*</span>}</span>
                {q.options.map((o) => opt(q, o.value, o.label, () => decide("dups", q.group, o.value)))}
              </div>
            ))}
          </div>
        </Section>
      )}
      {drag.length > 0 && (
        <Section title="PI numbers that may be filled down by Excel">
          {drag.map((q) => (
            <div key={q.id} style={{ padding: "5px 0", borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 12.5, marginBottom: 4 }}>{q.text}</div>
              {q.options.map((o) => opt(q, o.value, o.label, () => decide("drags", q.id, o.value)))}
            </div>
          ))}
        </Section>
      )}
      {swap.length > 0 && (
        <Section title={`Possible swapped day and month (${swap.length})`} note="Applied only when you accept."
          right={<button style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => setDecisions((d) => ({ ...d, swaps: Object.fromEntries(swap.map((q) => [q.id, true])) }))}>Accept all</button>}>
          <div style={{ maxHeight: 180, overflow: "auto" }}>
            {swap.map((q) => (
              <div key={q.id} style={{ padding: "5px 0", borderTop: `1px solid ${C.border}`, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12.5, flex: "1 1 360px" }}>{q.text}</span>
                {q.options.map((o) => opt(q, o.value, o.label, () => decide("swaps", q.id, o.value)))}
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

