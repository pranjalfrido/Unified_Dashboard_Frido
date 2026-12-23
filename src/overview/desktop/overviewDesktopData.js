import { MIRROR_MARKETS } from '../../config/mirrorMarkets.js'

// Data helpers for the desktop Overview. Pure; nothing here fetches.

// Per-channel Return %, the same sums OverviewPage uses for its Channel scorecard (returned revenue ÷ gross).
// Kept here (a copy of the rule, not an edit of OverviewPage) so the phone view stays byte-for-byte untouched.
// Returned revenue and gross behind each channel's Return % (so a group of channels can add them before dividing).
const parts = (rows, filter) => {
  const f = filter ? (rows || []).filter(filter) : (rows || [])
  if (!f.length) return null
  const gross = f.reduce((s, x) => s + (x.gross || 0), 0)
  if (gross <= 0) return null
  return { ret: f.reduce((s, x) => s + (x.totalReturnRev || 0), 0), gross }
}
const aggParts = a => (!a || !a.n || a.gross <= 0) ? null : { ret: a.totalReturnRev, gross: a.gross }
const pickParts = (rows, a, filter) => (rows?.length ? parts(rows, filter) : aggParts(a))

// { channelKey: { ret, gross } | null }: returned revenue and the gross it is divided by, per channel.
export function channelReturnParts(data) {
  if (!data) return {}
  const sh = data.shopify || {}
  const amzRows = (data.amzSC?.resolvedDailySKU || []).concat(data.amzVC?.resolvedDailySKU || [])
  const off = data.chMap?.offline_sales || {}
  return {
    Shopify: pickParts(sh.resolvedDailySKU, sh.resolvedAgg?.notIntl, x => x.subChannel !== 'shopify international'),
    Amazon: pickParts(amzRows, data.amzSC?.resolvedAgg?.plusVC),
    Flipkart: pickParts(data.flipkart?.resolvedDailySKU, data.flipkart?.resolvedAgg),
    Myntra: pickParts(data.myntra?.resolvedDailySKU, data.myntra?.resolvedAgg),
    EBO: pickParts(data.ebo?.resolvedDailySKU, data.ebo?.resolvedAgg),
    CRED: pickParts(data.cred?.resolvedDailySKU, data.cred?.resolvedAgg),
    Firstcry: pickParts(data.firstcry?.resolvedDailySKU, data.firstcry?.resolvedAgg),
    ...Object.fromEntries(MIRROR_MARKETS.map(m => [m.channel, pickParts(data[m.id]?.resolvedDailySKU, data[m.id]?.resolvedAgg)])),
    offline_sales: off.rev > 0 ? { ret: off.returnRev || 0, gross: off.rev } : null,
  }
}

export function channelReturnPcts(data) {
  return Object.fromEntries(Object.entries(channelReturnParts(data)).map(([k, p]) => [k, p ? p.ret / p.gross * 100 : null]))
}

export const CHANNEL_LABEL = { Shopify: 'D2C (Shopify)', Amazon: 'Amazon', Flipkart: 'Flipkart', Myntra: 'Myntra', EBO: 'EBO', CRED: 'CRED', Firstcry: 'Firstcry', Nykaa: 'Nykaa', Scapia: 'Scapia', Blinkit: 'Blinkit', Instamart: 'Instamart', Zepto: 'Zepto', offline_sales: 'Offline', International: 'International' }
export const chLabel = k => CHANNEL_LABEL[k] || k
