// Calls to the Import Orders database functions (scripts/sql/import-orders/002_import_orders_engine.sql).
// All writes go through import_orders_save; the tables are read-only to the browser.
import { supabase } from "../supabase.js";

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || String(error));
  return data;
}

// rows: sheet rows [{ line, order_row_id?, order_updated_at?, shipment_row_id?, shipment_updated_at?, <field>: value }].
// dryRun = preview only. kind is always "sheet" (kept so the tab and file helpers stay generic).
export const saveRows = (kind, rows, { source = "upload", fileName = null, dryRun = false, confirmStale = false } = {}) =>
  rpc("import_orders_save", { p_rows: rows, p_source: source, p_file_name: fileName, p_dry_run: dryRun, p_confirm_stale: confirmStale });

// orderNumbers: every match for the list. Otherwise query (order number, SKU, supplier, shipment id,
// BOE No) and the latest `limit` rows; limit null = all of them (export).
export const searchRows = (kind, { orderNumbers = null, query = null, limit = 200 } = {}) =>
  rpc("import_orders_search", { p_order_numbers: orderNumbers, p_query: query, p_limit: limit });

export const trackerRows = () => rpc("import_orders_tracker", {});
