// B1 (Dec 2026): International is not part of D2C. The legacy Shopify International table
// (production.fact_shopify_international_orders) used to be added onto chMap.Shopify; it now goes into
// chMap.International instead, so the sum of chMap (Overall) is unchanged.
//
// legacy  = one row of shopifyIntlTotals / prevShopifyIntlTotals ({ intl_rev, intl_exc_rev })
// intlRow = optional row of intlTotals (all Channel='International' orders / units) - gives the order and unit
//           counts; chMap.International may already hold the Amazon International part, so the larger of the
//           two counts is kept (never summed) to avoid counting those orders twice.
// legacy carries ₹ (api/_intlFx.js: each month at its own rate). Net revenue of the legacy part = intl_net_rev (without
// VAT, cancelled orders left out — what Sales › International shows); an older row without it falls back to intl_exc_rev.
export function addLegacyIntlToChMap(chMap, legacy, intlRow) {
  const rev = parseFloat(legacy?.intl_rev) || 0
  const exc = parseFloat(legacy?.intl_exc_rev) || 0
  const net = legacy?.intl_net_rev != null ? parseFloat(legacy.intl_net_rev) || 0 : exc
  if (!(rev > 0)) return chMap
  const i = chMap.International || (chMap.International = intlRow ? { rev: 0, excRev: 0, netRev: 0, orders: 0, qty: 0 } : { rev: 0, excRev: 0, netRev: 0 })
  i.rev += rev
  i.excRev += exc
  i.netRev += net
  if (intlRow) {
    i.orders = Math.max(i.orders || 0, parseInt(intlRow.orders) || 0)
    i.qty = Math.max(i.qty || 0, parseInt(intlRow.units) || 0)
  }
  return chMap
}
