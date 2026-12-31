// Calls to the Import Orders database functions (scripts/sql/import-orders/002 and 003).
// All writes go through these functions; the tables are read-only to the browser.
import { supabase } from "../supabase.js";

async function rpc(name, args = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || String(error));
  return data;
}

// opts: { source, fileName, dryRun, confirmStale, suppliers }
const saveOpts = ({ source = "upload", fileName = null, dryRun = false, confirmStale = false, suppliers = {} } = {}) =>
  ({ source, file_name: fileName, dry_run: dryRun, confirm_stale: confirmStale, suppliers });

export const saveRows = (kind, rows, opts) =>
  rpc(kind === "orders" ? "import_orders_save_orders" : "import_orders_save_shipments", { p_rows: rows, p_opts: saveOpts(opts) });

// list: Bulk Search values (every match + not_found). Otherwise query and the latest `limit` rows
// (limit null = all, for export).
export const searchRows = (kind, { list = null, query = null, limit = 200 } = {}) =>
  rpc(kind === "orders" ? "import_orders_order_rows" : "import_orders_shipment_rows", { p_query: query, p_list: list, p_limit: limit });

export const getContext = () => rpc("import_orders_context");
export const saveHeaderMap = (kind, headerKey, field) => rpc("import_orders_save_header_map", { p_kind: kind, p_header_key: headerKey, p_field: field });
export const trackerRows = () => rpc("import_orders_tracker", {});
export const needsLinking = () => rpc("import_orders_needs_linking");
export const linkLines = (items) => rpc("import_orders_link", { p_items: items });
export const piAction = (piNumbers, action, values = {}) => rpc("import_orders_pi_action", { p_pi_keys: piNumbers, p_action: action, p_values: values });
// Create / Edit shipment (one form), Cancel / Restore, each PI's next batch number.
export const saveShipment = (p) => rpc("import_orders_save_shipment", { p });
export const shipmentAction = (shipmentId, action) => rpc("import_orders_shipment_action", { p_shipment_id: shipmentId, p_action: action });
export const shipmentDetail = (shipmentId) => rpc("import_orders_shipment_detail", { p_shipment_id: shipmentId });
export const nextBatches = (piNumbers) => rpc("import_orders_next_batches", { p_pi_keys: piNumbers });
// "Shipped" on an order line: the shipments counted in it.
export const orderLineShipments = (orderLineId) => rpc("import_orders_order_line_shipments", { p_order_line_id: orderLineId });
// Saved uploads and Undo upload (confirm = go ahead although rows were changed afterwards).
export const uploadsList = (limit = 50) => rpc("import_orders_uploads", { p_limit: limit });
export const undoUpload = (uploadId, confirm = false) => rpc("import_orders_undo_upload", { p_upload_id: uploadId, p_confirm: confirm });
export const nextShipmentId = () => rpc("import_orders_next_shipment_id");
export const legacyCheck = () => rpc("import_orders_legacy_check");
