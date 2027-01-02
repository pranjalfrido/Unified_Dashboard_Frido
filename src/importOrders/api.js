// Calls to the Import Orders database functions (scripts/sql/import-orders/002, 003 and 005).
// All writes go through these functions; the tables are read-only to the browser.
import { supabase } from "../supabase.js";

async function rpc(name, args = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || String(error));
  return data;
}

// opts: { source, fileName, dryRun, confirmStale, suppliers, partial }
// partial: PIs / shipments without errors save; those with errors are kept as drafts (or skipped).
const saveOpts = ({ source = "upload", fileName = null, dryRun = false, confirmStale = false, suppliers = {}, partial = false } = {}) =>
  ({ source, file_name: fileName, dry_run: dryRun, confirm_stale: confirmStale, suppliers, partial });

export const saveRows = (kind, rows, opts) =>
  rpc(kind === "orders" ? "import_orders_save_orders" : "import_orders_save_shipments", { p_rows: rows, p_opts: saveOpts(opts) });

// Bulk edit export: one row per product / shipped line with row_id and last_updated_at.
// list: Bulk Search values (every match + not_found). Otherwise query and the latest `limit` rows
// (limit null = all, for export).
export const searchRows = (kind, { list = null, query = null, limit = 200 } = {}) =>
  rpc(kind === "orders" ? "import_orders_order_rows" : "import_orders_shipment_rows", { p_query: query, p_list: list, p_limit: limit });

export const getContext = () => rpc("import_orders_context");
export const saveHeaderMap = (kind, headerKey, field) => rpc("import_orders_save_header_map", { p_kind: kind, p_header_key: headerKey, p_field: field });
export const needsLinking = () => rpc("import_orders_needs_linking");
export const linkLines = (items) => rpc("import_orders_link", { p_items: items });
// Whole-PI actions: payment · readiness · hold · close · reopen · cancel · restore
export const piAction = (piNumbers, action, values = {}) => rpc("import_orders_pi_action", { p_pi_keys: piNumbers, p_action: action, p_values: values });
// Create / Edit shipment (one form; draft = keep it as a draft), Cancel / Restore, each PI's next batch number.
export const saveShipment = (p) => rpc("import_orders_save_shipment", { p });
export const shipmentAction = (shipmentId, action) => rpc("import_orders_shipment_action", { p_shipment_id: shipmentId, p_action: action });
export const shipmentDetail = (shipmentId) => rpc("import_orders_shipment_detail", { p_shipment_id: shipmentId });
export const nextBatches = (piNumbers) => rpc("import_orders_next_batches", { p_pi_keys: piNumbers });
// Saved uploads and single saves, and Undo (confirm = go ahead although rows were changed afterwards).
export const uploadsList = (limit = 50) => rpc("import_orders_uploads", { p_limit: limit });
export const undoUpload = (uploadId, confirm = false) => rpc("import_orders_undo_upload", { p_upload_id: uploadId, p_confirm: confirm });
export const nextShipmentId = () => rpc("import_orders_next_shipment_id");
export const legacyCheck = () => rpc("import_orders_legacy_check");

// ── PI- and shipment-based screens (005) ──
// New / Edit PI: { id?, last_updated_at?, confirm_stale?, draft?, values, lines }
//   → { saved, id, save_id, changes, errors: [{line, field, message}], warnings, needs_confirm, their_changes }
export const savePi = (p) => rpc("import_orders_save_pi", { p });
export const piDetail = (id) => rpc("import_orders_pi_detail", { p_id: id });
export const piHistory = (id) => rpc("import_orders_pi_history", { p_id: id });
// Orders (PI) tab. filter: null | 'sku_alerts' | 'draft' | 'open'
export const piList = ({ query = null, list = null, filter = null, limit = 200 } = {}) =>
  rpc("import_orders_pis", { p_query: query, p_list: list, p_filter: filter, p_limit: limit });
export const shipmentList = ({ query = null, list = null, limit = 200 } = {}) =>
  rpc("import_orders_shipments", { p_query: query, p_list: list, p_limit: limit });
// Products of PIs for Create shipment (Ordered / Already Shipped / Pending) and each PI's next batch.
export const piLines = (piNumbers) => rpc("import_orders_pi_lines", { p_pi_keys: piNumbers });
export const piTracker = () => rpc("import_orders_pi_tracker");
export const skuMasterList = () => rpc("import_orders_sku_master");
