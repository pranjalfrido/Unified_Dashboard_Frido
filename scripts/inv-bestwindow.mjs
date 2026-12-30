// Daily units per SKU and channel over the last 90 complete days, for Inventory Health's "Best window avg sale" column.
// Same source as production.inventory_sales_window (aggregated_uniware_sales_report), so channels classify exactly as the avg sale does.
// BigQuery scan ~215 MB per run (dry run, 30 Dec 2026), so it runs once a day in the nightly window, like inv-d2c365.mjs; hourly runs
// carry the previous values forward. Gate: shouldRunD2c365 (same rules, its own stamp `bestWindowAsOf`).
export const BEST_WINDOW_DAYS = 90
export const bestWindowSql = end => `SELECT final_sku, channel, order_date, SUM(total_quantity) AS qty
FROM \`frido-429506.production.aggregated_uniware_sales_report\`
WHERE order_date BETWEEN DATE_SUB(DATE '${end}', INTERVAL ${BEST_WINDOW_DAYS - 1} DAY) AND DATE '${end}'
GROUP BY final_sku, channel, order_date`
