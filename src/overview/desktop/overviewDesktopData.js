// Data helpers for the desktop Overview. Pure; nothing here fetches.

// Per-channel Return %, the same sums OverviewPage uses for its Channel scorecard (returned revenue ÷ gross).
// Kept here (a copy of the rule, not an edit of OverviewPage) so the phone view stays byte-for-byte untouched.
const pct = (rows, filter) => {
  const f = filter ? (rows || []).filter(filter) : (rows || [])
  if (!f.length) return null
  const gross = f.reduce((s, x) => s + (x.gross || 0), 0)
  if (gross <= 0) return null
  return f.reduce((s, x) => s + (x.totalReturnRev || 0), 0) / gross * 100
}
const agg = a => (!a || !a.n || a.gross <= 0) ? null : a.totalReturnRev / a.gross * 100
const pick = (rows, a, filter) => (rows?.length ? pct(rows, filter) : agg(a))

export function channelReturnPcts(data) {
  if (!data) return {}
  const sh = data.shopify || {}
  const amzRows = (data.amzSC?.resolvedDailySKU || []).concat(data.amzVC?.resolvedDailySKU || [])
  const off = data.chMap?.offline_sales || {}
  return {
    Shopify: pick(sh.resolvedDailySKU, sh.resolvedAgg?.notIntl, x => x.subChannel !== 'shopify international'),
    Amazon: pick(amzRows, data.amzSC?.resolvedAgg?.plusVC),
    Flipkart: pick(data.flipkart?.resolvedDailySKU, data.flipkart?.resolvedAgg),
    Myntra: pick(data.myntra?.resolvedDailySKU, data.myntra?.resolvedAgg),
    EBO: pick(data.ebo?.resolvedDailySKU, data.ebo?.resolvedAgg),
    CRED: pick(data.cred?.resolvedDailySKU, data.cred?.resolvedAgg),
    Firstcry: pick(data.firstcry?.resolvedDailySKU, data.firstcry?.resolvedAgg),
    offline_sales: off.rev > 0 ? (off.returnRev || 0) / off.rev * 100 : null,
  }
}

export const CHANNEL_LABEL = { Shopify: 'D2C (Shopify)', Amazon: 'Amazon', Flipkart: 'Flipkart', Myntra: 'Myntra', EBO: 'EBO', CRED: 'CRED', Firstcry: 'Firstcry', Blinkit: 'Blinkit', Instamart: 'Instamart', Zepto: 'Zepto', offline_sales: 'Offline', International: 'International' }
export const chLabel = k => CHANNEL_LABEL[k] || k
