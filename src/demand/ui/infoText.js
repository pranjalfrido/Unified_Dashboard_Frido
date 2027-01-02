import { BEST_INFO } from '../rateChoice.js'
// Plain-word logic shown in every (i) on the Demand planning page. Source: DEMAND_PLAN.md. Keep texts short.
export const STATUS_INFO = {
  Critical: 'A or B class item that runs out before a new order could arrive (stock + planning rate is shorter than lead time + safety days). Counted per product.',
  Overdue: 'Overdue = even if you order today the stock runs out before it arrives. Gap = days without stock; ₹ lost = rate x gap days x selling price.',
  'Order now': 'The order-by date is within the next 7 days (and ordering today still avoids a stock-out). Order-by = run-out date (including inbound) minus lead time minus safety days.',
  'Order soon': 'The order-by date falls within the next 14 days.',
  Watch: 'A fallen star (was strong, in stock, now selling 40% or more below normal), or cover is under 1.5 times the lead time.',
  OK: 'Enough cover for the lead time and no order needed yet.',
  Overstock: 'Cover is over 180 days for imports, over 120 days for other sources.',
  'Not for sale': 'Excluded from planning: spare parts, raw material or items marked not for sale.',
}
export const KPI_INFO = {
  criticalNow: 'Products where an A or B class variant runs out before a new order could arrive.',
  salesAtRisk30: 'Forecast units per day x days without stock before the next arrival (within 30 days) x average selling price, summed over all products.',
  lost90: 'Sales lost in the last 90 days on days with zero stock (estimated from Normal demand x days out of stock x selling price). Supply-limited sales.',
  toOrderNow: 'Order quantity (units) for every SKU whose status is Critical, Overdue or Order now. Order qty = rate x (lead time + review + safety days) - available, rounded up to the carton. With P&L access the value is shown at selling price, never at cost.',
  overstock: 'Units above the cover limit (180 days for imports, 120 for others), for SKUs over that limit.',
  forecast90: 'Expected sales in the next 90 days: Normal rate x the month seasonality index x damped trend, for every product. Growth is shown two ways, see the growth note.',
  growth: 'Like-for-like compares only SKUs that sold in both years, so it shows how the existing range is doing. Total also counts new SKUs, so it is higher when the range is growing. Both compare with the same period last year.',
  overdue: 'Overdue = even if you order today the stock runs out before it arrives. Gap = days without stock; ₹ lost = rate x gap days x selling price.',
  gapLoss: 'Sales lost in the gap: planning rate x days without stock (if ordered today) x selling price, summed over all products.',
  noCost: 'These SKUs have no unit cost (no rate card and no PO price). Their ₹ at cost shows "no cost", never ₹0, and they are left out of cost totals.',
  poAssumed: 'At least one open PO line of this SKU was left out of open PO because its quantity is unclear (Unicommerce carton lines have two copies, cartons and typed pieces, that do not agree) and no reading passed the checks. A reading counts only if it is plausible against 12-month sales, the pending quantity is at most 12 months (Import) or 6 months (Domestic / In-house) of the higher of Normal and Forecast, and at most the largest single past PO for that SKU (in pieces). The flag is shown only when that could change a decision: the SKU has an order, or is Critical or Watch. Other SKUs keep the left-out line in the PO lines check CSV and as a note on the product page. Please check the PO and confirm; every line and the reason is in the PO lines check CSV.',
  poSuspect: 'The open PO line was far above what the SKU sells in a year (for example a placeholder like 99,990), so it is left out of Available stock until it is corrected.',
  healthMatrix: 'Each product sits in one box by stock cover and demand trend. Click a box to see those products in the Order planner.',
  topCritical: 'Critical products ranked by rupees lost in the gap (days without stock if you order today). Overdue = even if you order today the stock runs out before it arrives.',
  whyBelow: 'Supply-limited: out of stock or stock in the wrong warehouse. Demand-limited: in stock but selling far below normal, needs marketing or category action. Both: a bit of each. Rupees = sales below normal.',
  fallenStars: 'Was strong, in stock now, selling 40% or more below its normal rate.',
  calendar: 'Latest safe date to place each PO (run-out date - lead time - safety days), by week, for 9 weeks. Coloured by source (Import, Domestic, In-house). Overdue orders first.',
  stockoutBefore: 'Products whose stock runs out before the inbound (putaway and open POs) is available.',
  supplyList: 'Out of stock, or stock is not where the demand is. Owner: Supply team.',
  demandList: 'In stock but selling well below normal. Owner: Marketing / Category. The gap compares Now with Normal (the same Normal as Summary > Why sales are below normal): (Normal - Now) x 30 days x price.',
  bothList: 'Both stock and demand are short.',
}
export const RATE_INFO = {
  now: 'What it is selling right now: average of the last 30 in-stock days.',
  normal: 'A typical day without spikes: the last 90 in-stock days with the top and bottom 10% of days removed.',
  best: BEST_INFO,
  forecast: 'What we expect for the coming weeks: Normal x the month seasonality index x trend (Now vs Normal, damped).',
  planning: 'The number used for ordering. Pick the method for all products or per product; Best has a 7 / 15 / 30-day window switch; Custom lets you type your own average sale per day.',
}
export const COL_INFO = {
  product: 'Product (category and sub-category). Open the row to see its variants (size / colour) and then warehouses.',
  src: 'Source: Import, Domestic or In-house. It sets the default lead time, review period and safety floor.',
  class: 'ABC = share of last 12-month revenue (A first 80%, B next 15%, C last 5%). XYZ = steadiness of weekly demand: X under 0.5, Y 0.5 to 1.0, Z over 1.0 (spread / average).',
  lifecycle: 'Dormant: no sale 90+ days. New: first sale under 90 days ago. Fallen star: in stock, 40%+ below normal. Declining: 25%+ below normal or last year. Growing: 20%+ above normal. Stable: within 15%. Seasonal: busiest month 1.5x the quietest.',
  now: RATE_INFO.now, normal: RATE_INFO.normal, best: RATE_INFO.best, forecast: RATE_INFO.forecast, planningRate: RATE_INFO.planning,
  targetDoi: 'Days of cover we aim to hold = lead time + review period + safety days (or a fixed number if you set one).',
  cover: 'Days the stock on hand lasts at the planning rate: (stock + putaway - backlog) / planning rate, the same number as the run-out date. Never below 0: if the backlog is bigger than stock it shows 0 d plus the backlog in days. For a product: all its variants together.',
  gap: 'Stock-out gap: days without stock if you place the order today (it arrives after the lead time). 0 = stock lasts until the order arrives. Overdue = even if you order today the stock runs out before it arrives.',
  gapLoss: 'Rate x gap days x selling price. What the gap costs in sales if you order today.',
  estimate: 'Estimate: cost comes from the July rate card or the last PO price plus the direct-expense band, not the final Tally cost.',
  orderBy: 'Latest safe date to place the PO = run-out date (with inbound) - lead time - safety days. A date in the past means overdue.',
  orderQty: 'Planning rate x (lead time + review + safety days) - stock - inbound + backlog, never below 0, rounded up to the carton. Editable; edits go into the PO draft.',
  cost: 'Order quantity x unit cost. Shown only if you have Inventory cost access. "est." = cost from the July rate card or last PO price, not final Tally cost. "no cost" = the SKU has no unit cost.',
  status: 'Critical, Overdue, Order now, Order soon, Watch, OK, Overstock or Not for sale. Hover a status for its rule.',
  stock: 'Units in live warehouses.',
  atRisk: 'Forecast x days without stock before arrival x selling price, next 30 days.',
  availability: 'Share of the product\'s Normal demand that sits in variants with cover over 7 days. Under 50% with stock > 0 = effectively out of stock.',
  runsOut: 'Today + cover days: (stock + putaway - backlog) / planning rate. For a product: all its variants together.',
  lastPush: 'The most recent ad push window found in history, with its ad spend.',
}
export const CONTROL_INFO = {
  method: 'Which rate the whole table plans on. Forecast is the default. Per-row choices (marked with a dot) override this. "× Forecast" plans every row at its Forecast times the number you type (1.0 = Forecast).',
  doi: 'Days of cover to order for: lead time + review + safety (default), or a fixed 60 or 90 days.',
  safety: 'By class: z x demand spread x square root of lead time (95% for A, 90% for B, 85% for C), never below a floor of 30 / 10 / 7 days by source. Or a fixed number of days.',
}
// Every key that must have text (used by the coverage test).
export const REQUIRED_INFO = [
  ...Object.keys(STATUS_INFO).map(k => ['status', k]),
  ...['criticalNow', 'salesAtRisk30', 'lost90', 'toOrderNow', 'overstock', 'forecast90', 'growth', 'overdue', 'gapLoss', 'noCost', 'poSuspect', 'healthMatrix', 'topCritical', 'whyBelow'].map(k => ['kpi', k]),
  ...['gap', 'gapLoss', 'estimate', 'cover'].map(k => ['col', k]),
]
export const infoFor = (group, key) => ({ status: STATUS_INFO, kpi: KPI_INFO, rate: RATE_INFO, col: COL_INFO, control: CONTROL_INFO })[group]?.[key] || ''
