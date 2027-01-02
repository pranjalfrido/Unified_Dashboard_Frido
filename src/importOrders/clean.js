// Cleaning an uploaded Import Orders file before it is checked by the database.
//
// cleanFile(kind, parsed, ctx, decisions) → {
//   rows:      rows for import_orders_save_orders / _shipments (values only where the cell has one),
//   info:      Map line → { fixes: [{field, from, to, note}], warnings: [...], errors: [...] },
//   skipped:   [{line, reason}]  (old files only: rows that cannot be saved, listed in the report),
//   merged:    [{line, into, how}] (duplicate rows combined into / removed in favour of another row),
//   empty:     number of empty rows ignored,
//   questions: [...] (see below), suppliers: opts.suppliers for the database, legacy: old file?
// }
//
// Every change to a value is recorded as a fix so the preview can show it. Nothing is guessed
// silently: questions the user must answer (same supplier? duplicate product?) and suggestions the
// user may accept (swap day and month, merge PIs Excel filled down) come back in `questions`;
// their answers come back in `decisions` and cleanFile is run again.
//
// decisions: { suppliers: {<alias_key>: "new" | "id:<uuid>" | "same:<alias_key>"},
//              dups: {<group>: "combine" | "separate" | "remove", "*": …}, drags: {<id>: true},
//              swaps: {<id>: true} }
import { KINDS, CHOICES } from "./schema.js";

// ── Text helpers ─────────────────────────────────────────────────────────────

export const squash = (s) => String(s ?? "").replace(/[\s\u00a0\u200b]+/g, " ").trim();
export const aliasKey = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const piKey = (s) => squash(s).toUpperCase();
const SKU_BLANK = new Set(["", "NEW SKU", "NEW", "NA", "N/A"]);
export const skuBlank = (s) => SKU_BLANK.has(squash(s).toUpperCase());
export const itemKey = (sku, desc) =>
  !skuBlank(sku) ? `SKU:${squash(sku).toUpperCase()}` : squash(desc) ? `DESC:${squash(desc).toUpperCase()}` : null;

// Bulk Search input: new lines, commas or tabs; trimmed, no blanks, no repeats (any case).
export function parseList(text) {
  const seen = new Set(), out = [];
  for (const raw of String(text ?? "").split(/[\n\r,\t;]+/)) {
    const v = squash(raw);
    if (v && !seen.has(v.toUpperCase())) { seen.add(v.toUpperCase()); out.push(v); }
  }
  return out;
}

// Characters garbled by a wrong encoding: "â€“" → "–", "Ã—" → "×"; a lost character (�) → space.
const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
const MOJIBAKE = [["ï¿½", " "], ["â€“", "–"], ["â€”", "—"], ["â€™", "’"], ["â€˜", "‘"], ["â€œ", "“"], ["â€\u009d", "”"], ["â€¦", "…"], ["Ã—", "×"], ["Â°", "°"], ["Â±", "±"], ["Â ", " "]];
export function fixGarbled(s) {
  let out = String(s);
  if (/[ÃÂâï]/.test(out)) {
    const bytes = [];
    let ok = true;
    for (const ch of out) {
      const c = ch.codePointAt(0);
      if (c < 256) bytes.push(c); else if (CP1252[c] != null) bytes.push(CP1252[c]); else { ok = false; break; }
    }
    let decoded = null;
    if (ok) { try { decoded = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes)); } catch { decoded = null; } }
    if (decoded && decoded !== out) out = decoded;
    else for (const [a, b] of MOJIBAKE) out = out.split(a).join(b);
  }
  return out.replace(/�+/g, " ");
}

// ── Values ───────────────────────────────────────────────────────────────────

const EXCEL_ERR = new Set(["#N/A", "#REF!", "#VALUE!", "#DIV/0!", "#NAME?", "#NUM!", "#NULL!"]);
// Read as blank (with a warning) in date and payment cells.
const BLANKISH = new Set([...EXCEL_ERR, "YTB", "AWAITED", "NA", "N/A", "0", "-", "--"]);
const pad = (n) => String(n).padStart(2, "0");
const validYmd = (y, m, d) => {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export function serialToIso(n) {
  const ms = Math.round((Number(n) - 25569) * 86400000);
  const d = new Date(ms);
  return Number.isFinite(ms) ? ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) : null;
}

// → { iso, warn } ; iso null = blank. Day first; month first only when day first is impossible.
export function parseDate(v) {
  if (v == null || v === "") return { iso: null };
  if (typeof v === "number") {
    if (v > 30000 && v < 80000) return { iso: serialToIso(Math.floor(v)) };
    return { iso: null, warn: `"${v}" is not a date — left blank` };
  }
  const s = squash(v).toUpperCase();
  if (!s) return { iso: null };
  if (BLANKISH.has(s)) return { iso: null, warn: `"${squash(v)}" read as blank` };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    if (y >= 2000 && y <= 2100 && validYmd(y, mo, d)) return { iso: ymd(y, mo, d) };
    return { iso: null, warn: `"${s}" is not a real date — left blank` };
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d+)$/);
  if (m) {
    let [d, mo, y] = [+m[1], +m[2], m[3]];
    if (y.length === 2) y = 2000 + +y; else if (y.length === 4) y = +y; else return { iso: null, warn: `"${s}" has an impossible year — left blank` };
    if (y < 2000 || y > 2100) return { iso: null, warn: `"${s}" has an impossible year — left blank` };
    if (validYmd(y, mo, d)) return { iso: ymd(y, mo, d) };
    if (validYmd(y, d, mo)) return { iso: ymd(y, d, mo), warn: `"${s}" read as month first (MM-DD-YYYY)` };
    return { iso: null, warn: `"${s}" is not a real date — left blank` };
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(Number(s));
  return { iso: null, warn: `"${squash(v)}" is not a date — left blank` };
}

// → { val, warn, error } ; val is a string (sent as text, checked again by the database).
export function parseNum(v, int = false) {
  if (v == null || v === "") return { val: null };
  let n;
  if (typeof v === "number") n = v;
  else {
    const s = squash(v).replace(/,/g, "");
    if (!s) return { val: null };
    if (BLANKISH.has(s.toUpperCase()) && s !== "0") return { val: null, warn: `"${squash(v)}" read as blank` };
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return { val: null, error: `"${squash(v)}" is not a number` };
    n = Number(s);
  }
  if (!Number.isFinite(n)) return { val: null, error: `"${v}" is not a number` };
  if (n < 0) return { val: null, error: `${n} cannot be negative` };
  if (int && !Number.isInteger(n)) return { val: null, error: `${n} must be a whole number` };
  return { val: String(Number(n.toFixed(6))) };
}

const PAYMENT = {
  DEBITED: "Paid - type not stated", PAID: "Paid - type not stated", "SENT FOR PAYMENT": "Sent for Payment",
  "ADVANCE PAYMENT DONE": "Advance Paid", "ADVANCE PAID": "Advance Paid", "BALANCE PAYMENT DONE": "Fully Paid",
  "FULLY PAID": "Fully Paid", "FULL PAYMENT DONE": "Fully Paid", UNPAID: "Unpaid", "NOT PAID": "Unpaid",
};
const MODE = { AIR: "Air", "BY AIR": "Air", SEA: "Sea", "BY SEA": "Sea", OCEAN: "Sea", ROAD: "Road", "BY ROAD": "Road", TRUCK: "Road", COURIER: "Courier", EXPRESS: "Courier" };
const UOM = { PAIR: "PAIRS", SETS: "SET", BOXES: "BOX" };
const canon = (list, s) => list.find((x) => x.toUpperCase() === s.toUpperCase());

// One cell → { val, fix?, warn?, error?, extra? } for a field. extra: other fields it sets.
function cleanCell(fld, cell) {
  const raw = cell.v;
  const shownText = cell.s ?? String(raw);
  if (typeof raw === "string" && EXCEL_ERR.has(squash(raw).toUpperCase()) && fld.type !== "date") {
    return { val: null, warn: `${fld.label}: "${squash(raw)}" read as blank` };
  }
  switch (fld.type) {
    case "date": {
      if (fld.key === "est_readiness_date" && typeof raw === "string" && /^(READY|COMPLETED)$/.test(squash(raw).toUpperCase())) {
        return { val: null, fix: `"${squash(raw)}": goods ready, no date — left blank` };
      }
      const d = parseDate(raw);
      return { val: d.iso, warn: d.warn ? `${fld.label}: ${d.warn}` : undefined };
    }
    case "num": case "int": {
      const n = parseNum(raw, fld.type === "int");
      return { val: n.val, warn: n.warn ? `${fld.label}: ${n.warn}` : undefined, error: n.error ? `${fld.label}: ${n.error}` : undefined };
    }
    case "digits": {
      const t = squash(shownText);
      const d = t.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
      return { val: d || null, fix: d !== t ? (d ? null : `"${t}" has no number — left blank`) : undefined };
    }
    case "bool": {
      const t = squash(shownText).toUpperCase();
      if (["YES", "Y", "TRUE", "1", "READY", "COMPLETED"].includes(t)) return { val: "true" };
      if (["NO", "N", "FALSE", "0"].includes(t)) return { val: "false" };
      return { val: null, warn: `${fld.label}: "${squash(shownText)}" read as blank` };
    }
    case "choice": {
      const t = squash(shownText);
      const up = t.toUpperCase();
      if (fld.key === "payment_status") {
        const v = PAYMENT[up] ?? canon(CHOICES.payment_status, t);
        if (v) return { val: v };
        return { val: null, warn: `Payment Status: "${t}" read as blank` };
      }
      if (fld.key === "mode") return { val: MODE[up] ?? canon(CHOICES.mode, t) ?? t };
      return { val: canon(CHOICES[fld.choices ?? fld.key] ?? [], t) ?? up };
    }
    case "upper": {
      let t = squash(fixGarbled(shownText)).toUpperCase();
      if (fld.key === "uom") t = UOM[t] ?? t;
      return { val: t || null };
    }
    default: {
      const t = squash(fixGarbled(shownText));
      return { val: t || null };
    }
  }
}

// ── Suppliers ────────────────────────────────────────────────────────────────

const STOP = new Set(["CO", "COMPANY", "LTD", "LT", "LIMITED", "CORP", "CORPORATION", "INC", "THE", "AND", "IMP", "EXP", "IMPORT", "EXPORT", "IMPEXP", "TRADING", "TRADE", "INTERNATIONAL", "INTL", "GROUP", "MFG", "MANUFACTURING", "PVT", "PRIVATE"]);
export const supplierCore = (name) => (String(name ?? "").toUpperCase().match(/[A-Z0-9]+/g) || []).filter((w) => !STOP.has(w)).join("");
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export function supplierSimilarity(a, b) {
  const x = supplierCore(a), y = supplierCore(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if ((x.startsWith(y) || y.startsWith(x)) && Math.min(x.length, y.length) >= 8) return 0.95;
  return 1 - lev(x, y) / Math.max(x.length, y.length);
}
const SIMILAR = 0.85;

// ── The file ─────────────────────────────────────────────────────────────────

const ORDER_DATES = ["order_date", "est_readiness_date"];
// departure → arrival → BOE → inward (actual dates where present, else estimated)
const SHIP_CHAIN = [["actual_departure_date", "est_departure_date"], ["actual_arrival_date", "est_arrival_date"], ["boe_date"], ["inward_date"]];
const STATUS_WORD = /^(CLOSED|INTRANSIT|IN TRANSIT|OPEN|DONE)$/i;
const SHIFT_COLS = ["HS CODE", "BCD(%)", "SWS", "AIDC", "CHCESS", "IGST", "ADD", "FREIGHT (USD)", "FREIGHT INR", "INSURANCE (INR)", "Forwarder", "CHA"];

const swapDM = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return d <= 12 && d !== m && validYmd(y, d, m) ? ymd(y, d, m) : null;
};
const inOrder = (vals) => { let last = null; for (const v of vals) { if (!v) continue; if (last && v < last) return false; last = v; } return true; };

export function cleanFile(kind, parsed, ctx = {}, decisions = {}) {
  const spec = KINDS[kind];
  const byKey = Object.fromEntries(spec.fields.map((x) => [x.key, x]));
  const legacy = !!parsed.legacy;
  const info = new Map();
  const note = (line) => { if (!info.has(line)) info.set(line, { fixes: [], warnings: [], errors: [] }); return info.get(line); };
  const skipped = [], merged = [], questions = [];
  let empty = 0;
  const D = { suppliers: {}, dups: {}, drags: {}, swaps: {}, ...decisions };

  // 1. Cells → values
  let rows = [];
  for (const pr of parsed.rows) {
    const vals = {}, extra = {};
    const n = note(pr.line);
    for (const [key, cell] of Object.entries(pr.cells)) {
      if (key === "row_id" || key === "last_updated_at") { const t = squash(cell.s ?? cell.v); if (t) vals[key] = t; continue; }
      const fld = byKey[key];
      if (!fld) continue;
      const r = cleanCell(fld, cell);
      if (r.warn) n.warnings.push(r.warn);
      if (r.error) n.errors.push(r.error);
      if (r.extra) Object.assign(extra, r.extra);
      const before = typeof cell.v === "string" ? cell.v : cell.s;
      if (r.fix) n.fixes.push({ field: fld.label, from: squash(cell.v), to: r.val ?? "", note: r.fix });
      else if (r.val != null && ["text", "upper", "choice"].includes(fld.type) && typeof before === "string"
               && squash(before).toUpperCase() !== r.val.toUpperCase()) {
        n.fixes.push({ field: fld.label, from: before, to: r.val });
      }
      if (r.val != null) vals[key] = r.val;
    }
    for (const [k, v] of Object.entries(extra)) if (vals[k] == null) vals[k] = v;

    // Empty rows (the only values are serial numbers or zeros)
    const meaningful = Object.entries(vals).some(([k, v]) => k !== "line_no" && v !== "0")
      || Object.entries(pr.orig).some(([h, v]) => !/^S(R)?\.?\s*NO\.?$/i.test(h) && v !== 0 && String(v).trim() !== "0" && String(v).trim() !== "");
    if (!Object.keys(vals).length || !meaningful) { empty++; info.delete(pr.line); continue; }

    rows.push({ line: pr.line, vals, orig: pr.orig });
  }

  // 2. Old-file rules
  for (const r of rows) {
    const n = note(r.line), o = r.orig, v = r.vals;
    if (kind === "orders") {
      // The PI's state is worked out from all its rows below (step 3b); here only each row's hint.
      if (!v.state) r.stateHint = v.remarks && /\bHOLD\b/i.test(v.remarks) ? "Hold" : "Open";
      if (legacy) {
        const st = squash(o["Shipment Status"]).toUpperCase();
        // CLOSED → Closed (even with HOLD in Remarks)
        if (st === "CLOSED" && !v.state) r.stateHint = "Closed";
        const num = (h) => { const k = Object.keys(o).find((x) => x.replace(/[^a-z]/gi, "").toUpperCase() === h); const x = k == null ? null : Number(o[k]); return Number.isFinite(x) ? x : null; };
        r.legacy = { rows: [o], sheet_intransit: num("INTRANSIT") ?? 0, sheet_under_production: num("UNDERPRODUCTION") ?? 0 };
      }
    } else if (legacy) {
      const st = squash(o.Status ?? o.STATUS).toUpperCase().replace("IN TRANSIT", "INTRANSIT");
      if (st === "CLOSED" || st === "INTRANSIT") v.legacy_status = st;
      // Shifted columns: a status inside duty / forwarder columns, or a date inside HS CODE
      const bad = [];
      for (const h of SHIFT_COLS) {
        const k = Object.keys(o).find((x) => x.toUpperCase() === h.toUpperCase());
        if (k == null) continue;
        const val = o[k];
        if (typeof val === "string" && STATUS_WORD.test(squash(val))) bad.push(k);
        if (h === "HS CODE" && typeof val === "number" && val > 30000 && val < 80000) bad.push(k);
      }
      if (bad.length) {
        n.warnings.push(`Columns look shifted in this row (${bad.join(", ")}) — those cells were not imported`);
        for (const fk of ["forwarder", "cha"]) if (v[fk] && STATUS_WORD.test(v[fk])) { n.fixes.push({ field: byKey[fk].label, from: v[fk], to: "", note: "shifted column" }); delete v[fk]; }
      }
      r.legacy = { rows: [o], ...(bad.length ? { shifted: bad } : {}) };
    }
  }

  // 3. Rows that cannot be saved: skipped (old files, agreed) or errors (template files)
  rows = rows.filter((r) => {
    const v = r.vals, n = note(r.line);
    const missing = [];
    if (kind === "orders" && !v.pi_number && !v.row_id) missing.push("PI Number missing");
    if (!v.row_id && skuBlank(v.sku) && !v.product_description) missing.push("Both SKU and Product Description missing");
    if (!missing.length) return true;
    if (legacy) { skipped.push({ line: r.line, reason: missing.join("; ") }); info.delete(r.line); return false; }
    n.errors.push(...missing);
    return true;
  });
  for (const r of rows) {
    const v = r.vals, n = note(r.line);
    if (!v.row_id && !v.supplier_name && kind === "orders") n.errors.push("Company Name missing");
    if (kind === "shipments" && !v.row_id && !v.shipment_id && !legacy) n.errors.push("Shipment Id missing");
  }

  // 3b. One state per PI (orders): every row Closed → Closed; no row Open → Hold; otherwise the saved
  //     state is kept (nothing is sent, so a re-upload never reopens a Hold, Closed or Draft PI).
  if (kind === "orders") {
    const byPi = new Map();
    for (const r of rows) if (r.stateHint && r.vals.pi_number) {
      const k = piKey(r.vals.pi_number);
      if (!byPi.has(k)) byPi.set(k, []);
      byPi.get(k).push(r);
    }
    for (const list of byPi.values()) {
      const hints = list.map((r) => r.stateHint);
      const st = hints.every((h) => h === "Closed") ? "Closed" : hints.includes("Open") ? null : "Hold";
      if (!st) continue;
      for (const r of list) r.vals.state = st;
      note(list[0].line).fixes.push({ field: "PI State", from: "", to: st,
        note: st === "Closed" ? "every row of this PI is CLOSED" : "HOLD in Remarks on every open row of this PI" });
    }
  }

  // 4. Old register rows with no Shipment Id → grouped as OLD-… (BOE No, else MBL, else supplier + inward date + mode)
  if (kind === "shipments" && legacy) {
    for (const r of rows) {
      const v = r.vals;
      if (v.shipment_id || v.row_id) continue;
      let id, by;
      if (v.boe_no) { id = `OLD-${aliasKey(v.boe_no)}`; by = "BOE No"; }
      else if (v.mbl_no) { id = `OLD-${aliasKey(v.mbl_no)}`; by = "MBL"; }
      else if (v.supplier_name && v.inward_date) { id = `OLD-${aliasKey(v.supplier_name).slice(0, 10)}-${v.inward_date.replace(/-/g, "")}${v.mode ? `-${v.mode.toUpperCase()}` : ""}`; by = "supplier + inward date + mode"; }
      else { id = `OLD-ROW-${r.line}`; by = "row number (no BOE, MBL or inward date)"; }
      v.shipment_id = id; v.is_legacy = "true";
      note(r.line).fixes.push({ field: "Shipment Id", from: "", to: id, note: `no Shipment Id: grouped by ${by}` });
    }
  }

  // 5. Same spelling for forwarders / CHA / ports within the file ("ALPHAKKC" = "ALPHA KKC")
  for (const keys of [["forwarder", "cha"], ["port_of_loading", "port_of_discharge"]]) {
    if (!keys.some((k) => byKey[k])) continue;
    const forms = new Map();
    for (const r of rows) for (const k of keys) { const x = r.vals[k]; if (x) { const ak = aliasKey(x); const m = forms.get(ak) ?? new Map(); m.set(x, (m.get(x) ?? 0) + 1); forms.set(ak, m); } }
    const best = new Map([...forms].map(([ak, m]) => [ak, [...m].sort((a, b) => (b[0].includes(" ") - a[0].includes(" ")) || b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]]));
    for (const r of rows) for (const k of keys) {
      const x = r.vals[k];
      if (x && best.get(aliasKey(x)) !== x) { note(r.line).fixes.push({ field: byKey[k].label, from: x, to: best.get(aliasKey(x)), note: "same name, standard spelling" }); r.vals[k] = best.get(aliasKey(x)); }
    }
  }

  // 6. PI numbers Excel filled down (orders): same supplier + Order No., PIs counting up by one
  if (kind === "orders") {
    const blocks = [];
    for (const r of rows) {
      const last = blocks.at(-1);
      if (last && piKey(last.pi) === piKey(r.vals.pi_number)) last.rows.push(r);
      else blocks.push({ pi: r.vals.pi_number, sup: aliasKey(r.vals.supplier_name), no: r.vals.supplier_order_no, rows: [r] });
    }
    const tail = (pi) => { const m = piKey(pi).match(/^(.*?)(\d+)$/); return m ? { pre: m[1], n: +m[2] } : null; };
    let i = 0;
    while (i < blocks.length) {
      let j = i;
      while (j + 1 < blocks.length) {
        const a = blocks[j], b = blocks[j + 1], ta = tail(a.pi), tb = tail(b.pi);
        if (a.sup && a.sup === b.sup && a.no && a.no === b.no && ta && tb && ta.pre === tb.pre && tb.n === ta.n + 1) j++; else break;
      }
      if (j - i + 1 >= 3) {
        const run = blocks.slice(i, j + 1);
        const id = `drag:${run[0].rows[0].line}`;
        const lines = run.flatMap((b) => b.rows.map((r) => r.line));
        questions.push({ id, type: "drag", required: false, lines,
          text: `Rows ${lines[0]}–${lines.at(-1)} have the same supplier and Order No. but PI numbers that count up by one (${run.map((b) => b.pi).join(", ")}). These may be one PI that Excel filled down.`,
          options: [{ value: true, label: `Merge into ${run[0].pi}` }, { value: false, label: "Keep as separate PIs" }], answer: !!D.drags[id] });
        if (D.drags[id]) for (const b of run.slice(1)) for (const r of b.rows) {
          note(r.line).fixes.push({ field: "PI Number", from: r.vals.pi_number, to: run[0].pi, note: "merged: PI filled down by Excel" });
          r.vals.pi_number = run[0].pi;
        }
      }
      i = j + 1;
    }
  }

  // 7. Possible swapped day and month: a date out of order that swapping fixes (applied only if accepted)
  const swapSeen = new Set();
  for (const r of rows) {
    const v = r.vals;
    const chain = kind === "orders" ? ORDER_DATES.map((k) => [k]) : SHIP_CHAIN;
    const pick = () => chain.map((alts) => alts.find((k) => v[k]) ?? null);
    const fields = pick();
    const vals = fields.map((k) => (k ? v[k] : null));
    if (inOrder(vals)) continue;
    for (let c = 0; c < fields.length; c++) {
      const k = fields[c];
      if (!k) continue;
      const sw = swapDM(v[k]);
      if (!sw) continue;
      const trial = vals.slice(); trial[c] = sw;
      if (!inOrder(trial)) continue;
      const group = kind === "shipments" ? v.shipment_id ?? `row${r.line}` : `row${r.line}`;
      const id = `swap:${group}:${k}:${v[k]}`;
      if (!swapSeen.has(id)) {
        swapSeen.add(id);
        questions.push({ id, type: "swap", required: false, lines: [r.line], field: byKey[k].label,
          text: `${kind === "shipments" ? `Shipment ${group}` : `Row ${r.line}`}: ${byKey[k].label} ${v[k]} is out of order with the other dates. Swapping day and month gives ${sw}.`,
          options: [{ value: true, label: `Use ${sw}` }, { value: false, label: `Keep ${v[k]}` }], answer: !!D.swaps[id] });
      } else {
        questions.find((q) => q.id === id)?.lines.push(r.line);
      }
      if (D.swaps[id]) { note(r.line).fixes.push({ field: byKey[k].label, from: v[k], to: sw, note: "day and month swapped (accepted)" }); v[k] = sw; }
      break;
    }
  }

  // 8. Suppliers not seen before that look like a known one (or like another new name in the file)
  const known = new Map(); // alias_key → supplier
  for (const s of ctx.suppliers || []) for (const a of s.aliases || []) known.set(a, s);
  const suppliersOut = {};
  const newNames = [];
  const seenKeys = new Set();
  for (const r of rows) {
    const name = r.vals.supplier_name, k = aliasKey(name);
    if (!k || seenKeys.has(k)) continue;
    seenKeys.add(k);
    if (known.has(k)) continue;
    const cands = [];
    for (const s of ctx.suppliers || []) {
      const sc = Math.max(supplierSimilarity(name, s.name), ...(s.aliases || []).map((a) => supplierSimilarity(name, a)));
      if (sc >= SIMILAR) cands.push({ value: `id:${s.id}`, label: `Same as ${s.name}`, score: sc });
    }
    for (const other of newNames) {
      const sc = supplierSimilarity(name, other.name);
      if (sc >= SIMILAR) cands.push({ value: `same:${other.key}`, label: `Same as ${other.name} (also in this file)`, score: sc });
    }
    newNames.push({ key: k, name });
    if (!cands.length) continue;
    cands.sort((a, b) => b.score - a.score);
    const id = `sup:${k}`;
    const ans = D.suppliers[k];
    questions.push({ id, type: "supplier", required: true, key: k, text: `Supplier "${name}" is new. Is it the same supplier as an existing one?`,
      lines: rows.filter((x) => aliasKey(x.vals.supplier_name) === k).map((x) => x.line),
      options: [...cands.slice(0, 3).map(({ value, label }) => ({ value, label })), { value: "new", label: "No — a new supplier" }], answer: ans ?? null });
    if (ans?.startsWith("id:")) suppliersOut[k] = { supplier_id: ans.slice(3) };
    else if (ans?.startsWith("same:")) suppliersOut[k] = { same_as: ans.slice(5) };
  }

  // 9. The same product twice in one PI / one shipment. A shipment can carry several orders and
  //    batches: the same SKU of two PIs (or two batches of one PI) is never a duplicate.
  const orderRef = (v) => (v.link_pi_number ? piKey(v.link_pi_number)
    : v.supplier_name && v.link_order_no ? `${aliasKey(v.supplier_name)}/${v.link_order_no}` : "");
  const groups = new Map();
  for (const r of rows) {
    const v = r.vals;
    const parent = kind === "orders" ? piKey(v.pi_number)
      : v.shipment_id ? [piKey(v.shipment_id), orderRef(v), v.batch ? `B${v.batch}` : ""].filter(Boolean).join(" / ") : "";
    const ik = itemKey(v.sku, v.product_description);
    if (!parent || !ik) continue;
    const g = `${parent}|${ik}|${v.line_no ?? ""}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(r);
  }
  const drop = new Set();
  for (const [g, list] of groups) {
    if (list.length < 2) continue;
    const ids = new Set(list.map((r) => r.vals.row_id).filter(Boolean));
    if (ids.size === list.length) continue; // different saved lines (export)
    const [parent, ik] = g.split("|");
    const id = `dup:${g}`;
    const ans = D.dups[g] ?? D.dups["*"] ?? null;
    const what = ik.startsWith("SKU:") ? ik.slice(4) : `"${ik.slice(5)}"`;
    questions.push({ id, type: "dup", required: true, group: g, lines: list.map((r) => r.line),
      text: `${what} is on rows ${list.map((r) => r.line).join(", ")} of ${kind === "orders" ? "PI" : "shipment"} ${parent}.`,
      options: [{ value: "combine", label: "Combine quantities" }, { value: "separate", label: "Keep as separate lines" }, { value: "remove", label: "Remove duplicate" }], answer: ans });
    if (!ans) continue;
    const [first, ...rest] = list;
    if (ans === "separate") {
      list.forEach((r, i) => { if (!r.vals.line_no) { r.vals.line_no = String(i + 1); if (i) note(r.line).fixes.push({ field: "Line No.", from: "", to: String(i + 1), note: "kept as a separate line" }); } });
    } else if (ans === "combine") {
      const qk = kind === "orders" ? ["order_qty"] : ["dispatched_qty", "inward_qty"];
      for (const r of rest) {
        for (const q of qk) if (r.vals[q] != null) first.vals[q] = String(Number(first.vals[q] ?? 0) + Number(r.vals[q]));
        for (const [k, x] of Object.entries(r.vals)) if (first.vals[k] == null) first.vals[k] = x;
        if (first.legacy && r.legacy) {
          first.legacy.rows.push(...r.legacy.rows);
          for (const s of ["sheet_intransit", "sheet_under_production"]) if (s in first.legacy) first.legacy[s] += r.legacy[s] ?? 0;
        }
        merged.push({ line: r.line, into: first.line, how: "combined" });
        drop.add(r);
      }
      note(first.line).fixes.push({ field: qk[0] === "order_qty" ? "Order Qty" : "Dispatched Qty", from: "", to: first.vals[qk[0]] ?? "", note: `combined with row${rest.length > 1 ? "s" : ""} ${rest.map((r) => r.line).join(", ")}` });
    } else if (ans === "remove") {
      for (const r of rest) { merged.push({ line: r.line, into: first.line, how: "removed" }); drop.add(r); }
    }
  }
  rows = rows.filter((r) => !drop.has(r));
  for (const r of drop) info.delete(r.line);

  // 10. Rows for the database
  const out = rows.map((r) => {
    const o = { line: r.line, ...r.vals };
    if (r.legacy) o.legacy_data = r.legacy;
    return o;
  });
  return { rows: out, info, skipped, merged, empty, questions, suppliers: suppliersOut, legacy };
}

// Unanswered required questions block the check.
export const openQuestions = (questions) => questions.filter((q) => q.required && (q.answer == null || q.answer === ""));
