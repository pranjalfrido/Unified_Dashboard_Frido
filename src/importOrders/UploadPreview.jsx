// Upload: read → clean → questions → check (database dry run) → preview → save → report.
//
// Nothing is saved until the user clicks Save. The check runs the real save inside a transaction
// that is rolled back, so the preview shows exactly what Save will do: New, Updated (old → new),
// Unchanged, Warnings, Errors, plus every automatic fix and every skipped row. Errors block Save;
// warnings do not. After an old register is saved, the calculated quantities are compared with the
// old order sheet (section 8 of the spec).
//
// One Upload button for both files: the type (Orders / Shipments) is detected from the headers and
// shown at the top; the user can change it. Every saved upload can be undone from Uploads.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Save, Download, RefreshCw, CheckCircle2 } from "lucide-react";
import { KINDS, detectKind } from "./schema.js";
import { readSheet, parseAoa } from "./parse.js";
import { cleanFile, openQuestions } from "./clean.js";
import { getContext, saveHeaderMap, saveRows, legacyCheck } from "./api.js";
import { downloadErrorFile, exportTable, dmy } from "./files.js";
import { C, overlay, modal, ghostBtn, primaryBtn, disabled, banner, th, fmtNum } from "./ui.js";

const EXTRA_LABELS = { supplier_id: "Company Name", order_line_id: "Linked order line", link_status: "Link", line_no: "Line No.", legacy_data: "Original file data" };
const groupKey = (msg) => msg.replace(/"[^"]*"/g, "…").replace(/\([^)]*\)/g, "(…)").replace(/\b[A-Z0-9][A-Z0-9/.-]*\d[A-Z0-9/.-]*\b/g, "#").replace(/\d+(\.\d+)?/g, "#");

const NO_DECISIONS = { suppliers: {}, dups: {}, drags: {}, swaps: {} };

export default function UploadPreview({ file, onClose, onSaved }) {
  const [sheet, setSheet] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [chosen, setChosen] = useState(null);
  const detected = useMemo(() => (sheet && ctx ? detectKind(sheet.aoa, ctx.header_maps).kind : null), [sheet, ctx]);
  const kind = chosen ?? detected ?? "orders";
  const spec = KINDS[kind];
  const labels = useMemo(() => ({ ...EXTRA_LABELS, ...Object.fromEntries(spec.fields.map((f) => [f.key, f.label])) }), [spec]);
  const [overrides, setOverrides] = useState({});
  const [decisions, setDecisions] = useState(NO_DECISIONS);
  // The check result belongs to one cleaned file: changing an answer makes it stale (shown as none).
  const [resultOf, setResultOf] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState(null);
  const [confirmStale, setConfirmStale] = useState(false);
  const [report, setReport] = useState(null);

  useEffect(() => {
    let live = true;
    Promise.all([getContext(), Promise.resolve(readSheet(file.buffer, file.name))])
      .then(([c, s]) => { if (live) { setCtx(c); setSheet(s); } })
      .catch((e) => live && setErr(`Couldn't read the file: ${e.message}`));
    return () => { live = false; };
  }, [file]);

  const changeKind = (k) => { setChosen(k); setOverrides({}); setDecisions(NO_DECISIONS); setTab(null); setErr(""); };
  const parsed = useMemo(() => (sheet && ctx ? parseAoa(kind, sheet.aoa, sheet.shown, ctx.header_maps, overrides) : null), [sheet, ctx, kind, overrides]);
  const cleaned = useMemo(() => (parsed && parsed.headerLine != null ? cleanFile(kind, parsed, ctx, decisions) : null), [parsed, ctx, kind, decisions]);
  const result = resultOf && resultOf.of === cleaned ? resultOf.res : null;
  const open = cleaned ? openQuestions(cleaned.questions) : [];
  const clientErrors = cleaned ? [...cleaned.info].filter(([, v]) => v.errors.length).length : 0;

  const check = useCallback(async () => {
    if (!cleaned) return;
    setBusy("Checking the file against the saved data…"); setErr("");
    try {
      const res = await saveRows(kind, cleaned.rows, { source: "upload", fileName: file.name, dryRun: true, suppliers: cleaned.suppliers });
      setResultOf({ of: cleaned, res }); setConfirmStale(false);
    } catch (e) { setErr(`Couldn't check the file: ${e.message}`); }
    finally { setBusy(""); }
  }, [cleaned, kind, file.name]);

  // Run the check by itself when there is nothing to answer; changing an answer clears the result.
  // (a failed check is not retried by itself: the error stays until the user changes something)
  const failedFor = useRef(null);
  useEffect(() => {
    if (!cleaned || open.length || result || busy || !cleaned.rows.length || failedFor.current === cleaned) return undefined;
    const t = setTimeout(() => { failedFor.current = cleaned; check(); }, 0);
    return () => clearTimeout(t);
  }, [cleaned, open.length, result, busy, check]);

  const save = async () => {
    setBusy("Saving…"); setErr("");
    try {
      const res = await saveRows(kind, cleaned.rows, { source: "upload", fileName: file.name, dryRun: false, confirmStale, suppliers: cleaned.suppliers });
      if (!res.saved) { setResultOf({ of: cleaned, res }); setErr(res.needs_confirm ? "Some rows were changed in the dashboard after your export. Tick the box to overwrite them." : "Nothing saved — the data changed since the check. Look at the preview again."); return; }
      const lc = kind === "shipments" && cleaned.legacy ? await legacyCheck().catch(() => null) : null;
      setReport({ res, lc });
      onSaved?.();
    } catch (e) { setErr(`Save failed — nothing was saved: ${e.message}`); }
    finally { setBusy(""); }
  };

  const mapHeader = async (h, field) => {
    setOverrides((o) => ({ ...o, [h.norm]: field }));
    if (field) saveHeaderMap(kind, h.norm, field).catch(() => {});
  };
  const decide = (type, key, value) => setDecisions((d) => ({ ...d, [type]: { ...d[type], [key]: value } }));

  // Rows of the preview, merged: client fixes / warnings / errors + the database result.
  const view = useMemo(() => {
    if (!cleaned) return null;
    const byLine = new Map((result?.rows || []).map((r) => [r.line, r]));
    const all = cleaned.rows.map((r) => {
      const c = cleaned.info.get(r.line) ?? { fixes: [], warnings: [], errors: [] };
      const s = byLine.get(r.line);
      const errors = [...c.errors, ...(s?.errors || [])];
      return { line: r.line, key: s?.key ?? [r.pi_number ?? r.shipment_id, r.sku ?? r.product_description].filter(Boolean).join(" · "),
        action: errors.length ? "error" : s?.action, changes: (s?.changes || []).filter((x) => x.field !== "item_key"),
        warnings: [...c.warnings, ...(s?.warnings || [])], errors, fixes: c.fixes, stale: s?.stale };
    });
    return {
      all,
      new: all.filter((r) => r.action === "new"), update: all.filter((r) => r.action === "update"),
      unchanged: all.filter((r) => r.action === "unchanged"), warnings: all.filter((r) => r.warnings.length),
      errors: all.filter((r) => r.errors.length), fixes: all.filter((r) => r.fixes.length),
    };
  }, [cleaned, result]);

  const warnTypes = useMemo(() => {
    const m = new Map();
    for (const r of view?.all || []) for (const w of r.warnings) { const k = groupKey(w); m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [view]);

  const tabs = view && result ? [
    ["new", "New", view.new.length], ["update", "Updated", view.update.length], ["unchanged", "Unchanged", view.unchanged.length],
    ["warnings", "Warnings", view.warnings.length], ["errors", "Errors", view.errors.length], ["fixes", "Fixes", view.fixes.length],
    ["skipped", "Skipped", cleaned.skipped.length + cleaned.merged.length],
  ] : [];
  const curTab = tab ?? (view?.errors.length ? "errors" : view?.update.length ? "update" : "new");
  const canSave = result && !view.errors.length && !open.length && !clientErrors && (!result.needs_confirm || confirmStale) && (result.summary.added + result.summary.updated > 0);

  return (
    <div style={overlay} role="dialog" aria-modal="true" aria-label="Upload preview">
      <div style={modal(1180)}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${C.border}` }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{report ? "Saved" : "Check before saving"} · {spec.label}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{file.name}{cleaned?.legacy ? " · old file: first-time load rules" : ""}</div>
          </div>
          {!report && detected && (
            <label style={{ marginLeft: 16, fontSize: 12.5, color: C.t2, display: "inline-flex", alignItems: "center", gap: 6 }}>
              File type
              <select aria-label="File type" value={kind} disabled={!!busy} onChange={(e) => changeKind(e.target.value)} style={sel}>
                {Object.values(KINDS).map((k) => <option key={k.kind} value={k.kind}>{k.label}{k.kind === detected ? " (detected)" : ""}</option>)}
              </select>
            </label>
          )}
          <button onClick={onClose} aria-label="Close" style={{ ...ghostBtn, marginLeft: "auto", padding: 6 }}><X size={14} /></button>
        </div>

        <div style={{ padding: "14px 18px", overflow: "auto", flex: 1 }}>
          {err && <div style={banner("error")} role="alert">{err}</div>}
          {busy && <div style={banner("warn")} role="status">{busy}</div>}
          {!parsed && !err && <div style={{ color: C.t3, fontSize: 13 }}>Reading the file…</div>}
          {parsed && parsed.headerLine == null && (
            <div style={banner("error")}>Couldn't find the header row. It needs at least two of: {spec.keyFields.map((k) => labels[k]).join(", ")}. Download the template to see the columns.</div>
          )}

          {report ? <Report kind={kind} report={report} cleaned={cleaned} warnTypes={warnTypes} /> : cleaned && (
            <>
              <Summary cleaned={cleaned} parsed={parsed} result={result} />

              {parsed.ignored.length > 0 && (
                <div style={banner("warn")}>
                  Ignored: {parsed.ignored.join(", ")}. Shipped, Pending and In Transit are worked out from the shipments, so these columns are not read.
                </div>
              )}

              {parsed.unknown.length > 0 && (
                <Section title={`Columns not recognised (${parsed.unknown.length})`} note="Pick the field each column belongs to, or ignore it. Your choice is remembered for next time.">
                  {parsed.unknown.map((h) => (
                    <div key={h.norm} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 12.5 }}>
                      <span style={{ minWidth: 220, fontFamily: "monospace" }}>{h.header}</span>
                      <select aria-label={`Map column ${h.header}`} value={overrides[h.norm] ?? ""} onChange={(e) => mapHeader(h, e.target.value)} style={sel}>
                        <option value="">— ignore this column —</option>
                        <option value="-">Ignore (remember)</option>
                        {spec.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </div>
                  ))}
                </Section>
              )}

              {cleaned.questions.length > 0 && (
                <Questions questions={cleaned.questions} decide={decide} setDecisions={setDecisions} />
              )}

              {!result && !busy && cleaned.rows.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "12px 0" }}>
                  <button style={disabled(primaryBtn, open.length > 0)} disabled={open.length > 0} onClick={check}><RefreshCw size={13} /> Check file</button>
                  {open.length > 0 && <span style={{ fontSize: 12.5, color: C.t3 }}>Answer the {open.length} question{open.length === 1 ? "" : "s"} marked * first.</span>}
                </div>
              )}

              {result && view && (
                <>
                  <div role="tablist" style={{ display: "flex", gap: 4, borderBottom: `1px solid ${C.border}`, margin: "14px 0 10px", flexWrap: "wrap" }}>
                    {tabs.map(([k, label, n]) => (
                      <button key={k} role="tab" aria-selected={curTab === k} onClick={() => setTab(k)}
                        style={{ background: "transparent", border: "none", borderBottom: `2px solid ${curTab === k ? C.accent : "transparent"}`, padding: "7px 12px", fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                          color: curTab === k ? C.accent : k === "errors" && n ? C.red : C.t2 }}>
                        {label} <span style={{ fontFamily: "monospace", color: C.t3 }}>{n.toLocaleString("en-IN")}</span>
                      </button>
                    ))}
                  </div>
                  {curTab === "warnings" && warnTypes.length > 0 && (
                    <div style={{ fontSize: 12, color: C.t2, marginBottom: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {warnTypes.slice(0, 12).map(([k, n]) => <span key={k} style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 6, padding: "2px 8px" }}>{k} · {n}</span>)}
                    </div>
                  )}
                  <RowTable key={curTab} tab={curTab} view={view} cleaned={cleaned} labels={labels} />
                </>
              )}
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 18px", borderTop: `1px solid ${C.border}`, flexWrap: "wrap" }}>
          {!report && result?.needs_confirm && (
            <label style={{ fontSize: 12.5, color: "#92400E", marginRight: "auto", display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={confirmStale} onChange={(e) => setConfirmStale(e.target.checked)} />
              {result.summary.stale} row{result.summary.stale === 1 ? " was" : "s were"} changed in the dashboard after your export. Overwrite with the file's values?
            </label>
          )}
          {!report && view?.errors.length > 0 && (
            <button style={ghostBtn} onClick={() => downloadErrorFile(kind, parsed, new Map(view.errors.map((r) => [r.line, r])), file.name)}><Download size={13} /> Error file</button>
          )}
          <button style={ghostBtn} onClick={onClose}>{report ? "Close" : "Cancel"}</button>
          {!report && <button style={disabled(primaryBtn, !canSave || !!busy)} disabled={!canSave || !!busy} onClick={save}><Save size={13} /> Save{result ? ` ${(result.summary.added + result.summary.updated).toLocaleString("en-IN")} rows` : ""}</button>}
        </div>
      </div>
    </div>
  );
}

const sel = { fontSize: 12.5, padding: "5px 8px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.card, color: C.t1, fontFamily: "inherit" };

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

function Summary({ cleaned, parsed, result }) {
  const s = result?.summary;
  const items = [
    ["Rows read", parsed.rows.length], ["Empty rows ignored", cleaned.empty], ["Skipped", cleaned.skipped.length],
    ["Duplicates merged/removed", cleaned.merged.length],
    ...(s ? [["New", s.added], ["Updated", s.updated], ["Unchanged", s.unchanged], ["With warnings", s.warnings], ["Errors", s.errors]] : []),
    ...(s && s.linked != null ? [["Linked to an order", s.linked], ["Needs linking", s.needs_linking]] : []),
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px", minWidth: 92 }}>
          <div style={{ fontSize: 10.5, color: C.t3, textTransform: "uppercase", letterSpacing: 0.4 }}>{k}</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: k === "Errors" && v ? C.red : C.t1, fontFamily: "monospace" }}>{Number(v ?? 0).toLocaleString("en-IN")}</div>
        </div>
      ))}
    </div>
  );
}

function Questions({ questions, decide, setDecisions }) {
  const by = (t) => questions.filter((q) => q.type === t);
  const sup = by("supplier"), dup = by("dup"), drag = by("drag"), swap = by("swap");
  const opt = (q, value, label, onPick) => (
    <label key={String(value)} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginRight: 14, fontSize: 12.5, cursor: "pointer" }}>
      <input type="radio" name={q.id} checked={q.answer === value} onChange={onPick} /> {label}
    </label>
  );
  return (
    <>
      {sup.length > 0 && (
        <Section title="Same supplier?" note="The two files spell some suppliers differently. Your answer is saved as a spelling of that supplier.">
          {sup.map((q) => (
            <div key={q.id} style={{ padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 12.5, marginBottom: 4 }}>{q.text} <span style={{ color: C.red }}>*</span> <span style={{ color: C.t3 }}>rows {q.lines.slice(0, 6).join(", ")}{q.lines.length > 6 ? "…" : ""}</span></div>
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
                <span style={{ fontSize: 12.5, flex: "1 1 360px" }}>{q.text} <span style={{ color: C.red }}>*</span></span>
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

const showVal = (v) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : dmy(String(v)));

function RowTable({ tab, view, cleaned, labels }) {
  const [limit, setLimit] = useState(300);
  if (tab === "skipped") {
    const rows = [...cleaned.skipped.map((s) => ({ line: s.line, text: `Skipped: ${s.reason}` })),
      ...cleaned.merged.map((m) => ({ line: m.line, text: m.how === "combined" ? `Combined into row ${m.into}` : `Removed: duplicate of row ${m.into}` }))].sort((a, b) => a.line - b.line);
    if (!rows.length) return <Empty />;
    return <Table heads={["Row", "Reason"]} rows={rows.map((r) => [r.line, r.text])} />;
  }
  const list = view[tab] || [];
  if (!list.length) return <Empty />;
  const detail = (r) => {
    if (tab === "errors") return <span style={{ color: C.red }}>{r.errors.join("; ")}</span>;
    if (tab === "warnings") return r.warnings.join("; ");
    if (tab === "fixes") return r.fixes.map((f) => `${f.field}: ${f.from === "" ? "" : `"${f.from}" → `}${f.to === "" ? "blank" : `"${f.to}"`}${f.note ? ` (${f.note})` : ""}`).join("; ");
    if (tab === "update") return r.changes.map((c) => `${labels[c.field] ?? c.field}: ${showVal(c.old)} → ${showVal(c.new)}`).join("; ") + (r.stale ? "  ⚠ changed in the dashboard after export" : "");
    return r.warnings.length ? <span style={{ color: "#92400E" }}>{r.warnings.length} warning{r.warnings.length === 1 ? "" : "s"}</span> : "";
  };
  return (
    <>
      <Table heads={["Row", "Line", tab === "update" ? "Old → new" : tab === "fixes" ? "What was fixed" : "Reason"]}
        rows={list.slice(0, limit).map((r) => [r.line, r.key, detail(r)])} />
      {list.length > limit && <button style={{ ...ghostBtn, marginTop: 8 }} onClick={() => setLimit((l) => l + 500)}>Show more ({(list.length - limit).toLocaleString("en-IN")} left)</button>}
    </>
  );
}

const Empty = () => <div style={{ fontSize: 12.5, color: C.t3, padding: "16px 0" }}>Nothing here.</div>;

function Table({ heads, rows }) {
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: "auto", maxHeight: "46vh" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12.5 }}>
        <thead><tr>{heads.map((h, i) => <th key={h} style={th("left", { width: i === 0 ? 60 : i === 1 ? 300 : undefined })}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} style={{ padding: "7px 12px", borderBottom: "1px solid #F0ECE3", verticalAlign: "top", fontFamily: j === 0 ? "monospace" : "inherit", color: j === 0 ? C.t3 : C.t1 }}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// After saving: the load report (and, for an old register, the check against the old order sheet).
function Report({ kind, report, cleaned, warnTypes }) {
  const { res, lc } = report;
  const s = res.summary;
  const lines = [
    ["Rows saved", s.rows], ["New lines", s.added], ["Updated", s.updated], ["Unchanged", s.unchanged],
    ...(kind === "orders" ? [["PIs created", s.orders_added]] : [["Shipments created", s.shipments_added], ["BOEs added", s.boes_added], ["Linked", s.linked], ["Needs linking", s.needs_linking]]),
    ["Suppliers created", s.suppliers_added], ["Empty rows ignored", cleaned.empty], ["Rows skipped", cleaned.skipped.length],
  ];
  return (
    <div>
      <div style={banner("ok")}><CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> Saved. {s.added.toLocaleString("en-IN")} added, {s.updated.toLocaleString("en-IN")} updated, {s.unchanged.toLocaleString("en-IN")} unchanged.{res.upload_id ? " To take this upload back, use Uploads → Undo." : ""}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {lines.map(([k, v]) => (
          <div key={k} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px", minWidth: 100 }}>
            <div style={{ fontSize: 10.5, color: C.t3, textTransform: "uppercase" }}>{k}</div>
            <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "monospace" }}>{Number(v ?? 0).toLocaleString("en-IN")}</div>
          </div>
        ))}
      </div>
      {cleaned.skipped.length > 0 && (
        <Section title="Rows skipped (add them in the grid)">
          {cleaned.skipped.map((x) => <div key={x.line} style={{ fontSize: 12.5 }}>Row {x.line}: {x.reason}</div>)}
        </Section>
      )}
      {warnTypes.length > 0 && (
        <Section title="Warnings by type">
          {warnTypes.map(([k, n]) => <div key={k} style={{ fontSize: 12.5 }}>{k} — <b>{n}</b></div>)}
        </Section>
      )}
      {lc && (
        <Section title="Check against the old order sheet"
          note={`${lc.matching} of ${lc.linked_order_lines} linked order lines match the sheet's Intransit and Under production.`}
          right={lc.mismatches.length > 0 && <button style={{ ...ghostBtn, padding: "3px 8px" }} onClick={() => exportTable(MISMATCH_COLS, lc.mismatches, "import_orders_check_vs_sheet", "xlsx", "differences")}><Download size={12} /> Differences</button>}>
          {lc.mismatches.length > 0 && <Table heads={MISMATCH_COLS.slice(0, 9).map((c) => c.label)} rows={lc.mismatches.slice(0, 50).map((m) => MISMATCH_COLS.slice(0, 9).map((c) => (c.num ? fmtNum(m[c.key]) : m[c.key])))} />}
          <div style={{ fontSize: 12.5, marginTop: 8 }}>
            Closed shipments with no factory arrival date: <b>{lc.closed_without_inward.length}</b>
            {lc.closed_without_inward.length > 0 && <button style={{ ...ghostBtn, padding: "2px 8px", marginLeft: 8, display: "inline-flex" }} onClick={() => exportTable([{ label: "Shipment Id", key: "shipment_id" }, { label: "Supplier", key: "supplier_name" }, { label: "BOE No", key: "boe_no" }, { label: "Mode", key: "mode" }], lc.closed_without_inward, "import_shipments_closed_without_inward", "xlsx")}><Download size={12} /> List</button>}
          </div>
          <div style={{ fontSize: 12.5, marginTop: 4 }}>Shipment lines: {lc.counts.linked} linked · {lc.counts.needs_linking} need linking · {lc.counts.not_on_order} not on an order.</div>
        </Section>
      )}
    </div>
  );
}

const MISMATCH_COLS = [
  { label: "Supplier", key: "supplier_name" }, { label: "PI", key: "pi_number" }, { label: "SKU", key: "sku" },
  { label: "Line State", key: "line_state" }, { label: "Order Qty", key: "order_qty", num: true },
  { label: "Sheet Intransit", key: "sheet_intransit", num: true }, { label: "Calc. In Transit", key: "calc_in_transit", num: true },
  { label: "Sheet Under production", key: "sheet_under_production", num: true }, { label: "Calc. not shipped", key: "calc_not_shipped", num: true },
  { label: "Product", key: "product_description" }, { label: "Shipped", key: "shipped_qty", num: true },
];

