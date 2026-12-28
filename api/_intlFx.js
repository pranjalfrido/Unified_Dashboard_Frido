// International orders are stored in their own currency (US $, UAE dirham, UK £), not in ₹: both the
// Channel='International' rows of fact_all_platform_sales_report and fact_shopify_international_orders.
// This file turns them into ₹ with the same rules as Sales › International (api/_intlSales.js):
//   - US $ → ₹ at the month's average of fx_usd_inr_daily over the days a rate was published
//     (latest fetch per day); a month with no published day takes the nearest month that has one
//   - AED = US $ / 3.6725 (the peg); GBP = US $ × 1.30
//   - VAT comes off by country: UAE 5%, UK 20%, US none (the fact table's own ex-GST figure used India's GST)
// api/_intlSales.js imports these constants, so both read the same rules.
export const FX_TABLE = '`frido-429506.Frido_BigQuery.fx_usd_inr_daily`'
export const AED_PER_USD = 3.6725
export const GBP_IN_USD = 1.30
export const VAT = { UAE: 0.05, UK: 0.20, US: 0 }

// CTEs: intl_fx (mon 'YYYY-MM', usd) and intl_fx_edge (first/last month that has a rate). Comma-terminated
// so they can be put in front of other CTEs.
export const INTL_FX_CTES = `intl_fx AS (
  SELECT FORMAT_DATE('%Y-%m', rate_date) AS mon, AVG(IF(rate_date = source_date, usd_inr, NULL)) AS usd
  FROM (SELECT rate_date, source_date, ARRAY_AGG(usd_inr ORDER BY fetched_at DESC LIMIT 1)[OFFSET(0)] AS usd_inr FROM ${FX_TABLE} GROUP BY 1, 2)
  GROUP BY 1 HAVING usd IS NOT NULL
),
intl_fx_edge AS (
  SELECT MIN(mon) AS first_mon,
    ARRAY_AGG(usd ORDER BY mon LIMIT 1)[OFFSET(0)] AS first_usd,
    ARRAY_AGG(usd ORDER BY mon DESC LIMIT 1)[OFFSET(0)] AS last_usd
  FROM intl_fx
),`

// ₹ per unit of the order's own currency. fx = the intl_fx row joined on the order month, edge = intl_fx_edge.
export function rupeeRateSQL(countryExpr, dateExpr, fx = 'fx', edge = 'fxe') {
  return `(COALESCE(${fx}.usd, IF(FORMAT_DATE('%Y-%m', ${dateExpr}) < ${edge}.first_mon, ${edge}.first_usd, ${edge}.last_usd))
    * CASE ${countryExpr} WHEN 'UAE' THEN 1 / ${AED_PER_USD} WHEN 'UK' THEN ${GBP_IN_USD} ELSE 1 END)`
}
export function vatSQL(countryExpr) {
  return `CASE ${countryExpr} WHEN 'UAE' THEN ${VAT.UAE} WHEN 'UK' THEN ${VAT.UK} ELSE 0 END`
}

// fact_shopify_international_orders → ₹ for one date range. One row: intl_rev (invoice total with VAT, every
// order that is not voided), intl_exc_rev (the same without VAT) and intl_net_rev (without VAT, cancelled orders
// left out) — intl_net_rev is the number Sales › International shows. ₹0 draft orders are left out.
export function shopifyIntlRupeesSQL(start, end) {
  const SHOP = '`frido-429506.production.fact_shopify_international_orders`'
  const country = `CASE s.source_system WHEN 'shopify_usa' THEN 'US' WHEN 'shopify_uae' THEN 'UAE' WHEN 'shopify_uk' THEN 'UK' ELSE '' END`
  return `WITH ${INTL_FX_CTES}
o AS (
  SELECT ${country} AS country, s.order_date, s.cancelled_at IS NOT NULL AS cxl,
    CAST(s.final_total_incl_tax AS FLOAT64) AS inc, CAST(s.total_excl_tax AS FLOAT64) AS inv
  FROM ${SHOP} s
  WHERE s.order_date BETWEEN '${start}' AND '${end}' AND (s.financial_status IS NULL OR s.financial_status != 'voided')
    AND NOT (IFNULL(s.source_name, '') = 'shopify_draft_order' AND IFNULL(CAST(s.total_excl_tax AS FLOAT64), 0) = 0)
)
SELECT SUM(o.inc * r.rate) AS intl_rev, SUM(o.inv / (1 + r.vat) * r.rate) AS intl_exc_rev,
  SUM(IF(o.cxl, 0, o.inv / (1 + r.vat) * r.rate)) AS intl_net_rev
FROM o CROSS JOIN intl_fx_edge fxe LEFT JOIN intl_fx fx ON fx.mon = FORMAT_DATE('%Y-%m', o.order_date)
CROSS JOIN UNNEST([STRUCT(${rupeeRateSQL('o.country', 'o.order_date')} AS rate, ${vatSQL('o.country')} AS vat)]) r`
}
