// Marketing plan <-> planning link: pure helpers (tag text, summary line, who may open Demand planning).
// No React and no app imports, so the tests and App.jsx can use it cheaply.
export const MARKETING_KEY = 'inventory:demand:marketing'
export const DEMAND_PAGE_KEY = 'inventory:demand'

// Can this user open Inventory > Demand planning? (full key OR marketing-only key; no tabs list = admin/everything)
export function canOpenDemand(tabs) { return !tabs || tabs.includes(DEMAND_PAGE_KEY) || tabs.includes(MARKETING_KEY) }
// Marketing-only = holds the marketing key and not the full demand key (and is not admin).
export function isMarketingOnly(tabs) { return !!tabs && tabs.includes(MARKETING_KEY) && !tabs.includes(DEMAND_PAGE_KEY) }
// Which other Inventory sub-tabs the user may see (unchanged rules; the marketing key opens none of them).
export function inventorySubAccess(tabs, { inward = false } = {}) {
  return {
    health: !tabs || tabs.includes('inventory') || tabs.includes('inventory:detail'),
    sales: !tabs || tabs.includes('inventory:sales'),
    inward,
    demand: canOpenDemand(tabs),
  }
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function monthLabel(m) {
  const mm = /^(\d{4})-(\d{2})/.exec(String(m || ''))
  return mm ? `${MON[Number(mm[2]) - 1]} ${mm[1]}` : ''
}

export const MARKETING_TAG_INFO = month => `Planned with the marketing push rate (× uplift) for ${monthLabel(month) || 'the push month'}. The buyer can override.`

// Tag for one plan row: null when the SKU is not pushed.
export function marketingTag(row, month) {
  if (!row || !row.marketingPush) return null
  const x = Number(row.marketingX)
  const est = row.marketingFrom && row.marketingFrom !== 'sku'
  const uplift = Number.isFinite(x) && x > 0 ? `× ${Math.round(x * 10) / 10}${est ? ', estimated' : ''}` : null
  return {
    text: row.marketingOverridden ? 'Marketing push (overridden by buyer)' : 'Marketing push',
    short: row.marketingOverridden ? 'Marketing push (overridden)' : 'Marketing push',
    uplift, overridden: !!row.marketingOverridden, estimated: !!est,
    info: `${MARKETING_TAG_INFO(month)}${uplift ? ` Uplift ${uplift}.` : ''}${est ? ' Estimated: this SKU has no push history of its own, so the sub-category or default uplift is used.' : ''}${row.marketingOverridden ? ' Overridden: the buyer chose a different rate for this SKU.' : ''}`,
  }
}
// Tag for a product (group of variants): count of pushed variants.
export function marketingTagForRows(rows, month) {
  const pushed = (rows || []).filter(r => r.marketingPush && !r.notForSale)
  if (!pushed.length) return null
  const over = pushed.filter(r => r.marketingOverridden).length
  const t = marketingTag(pushed[0], month)
  const many = rows.length > 1
  return { ...t, n: pushed.length, of: rows.length, overridden: over === pushed.length,
    text: over === pushed.length ? 'Marketing push (overridden by buyer)' : 'Marketing push',
    count: many ? `${pushed.length} of ${rows.length}` : null,
    uplift: pushed.length === 1 ? t.uplift : null }
}

// Summary tile text. ms = marketingSummary() result {pushed, needMoreStock}.
export function marketingTileText(ms) {
  const n = ms?.pushed || 0
  if (n === 0) return { empty: true, value: 'No plan yet', text: 'no marketing plan entered yet' }
  const x = ms.needMoreStock || 0
  return {
    empty: false, value: `${n} SKU${n === 1 ? '' : 's'}`,
    text: `Marketing plan: ${n} SKU${n === 1 ? '' : 's'} pushed next month, ${x} ${x === 1 ? 'needs' : 'need'} more stock`,
  }
}
export const MARKETING_TILE_INFO = 'SKUs the marketing team marked "Push" for next month. "Need more stock" = the stock plus inbound arriving by then cannot cover the with-push sales. Click to open the Marketing plan tab.'
