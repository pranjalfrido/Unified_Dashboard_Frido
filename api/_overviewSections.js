// Which Overview sections a person sees. Pure JS, no imports: used by middleware.js (via _permissionMap.js), by the API
// routes that strip data (api/_overviewGate.js, api/bq.js) and by the app (src/overview/sectionAccess.js re-exports it).
//
// Defaults are defined here, in code (no database rows, no migration). A person who may open Overview (key 'overview')
// but holds no section key sees:
//   sales      shown        (key overview:sales: kept so it can be switched on explicitly; default-on, nothing turns it off)
//   logistics  shown        (key overview:logistics: same)
//   ads        hidden       (needs overview:ads)
//   customers  hidden       (needs overview:customers)
//   inventory  shown only if the person also has Inventory page access, or holds overview:inventory
// Admins see everything. An explicit grant (the chips on the permission screen) turns a section on.
// Someone without 'overview' sees no Overview section at all.

export const OVERVIEW_SECTION_KEYS = {
  sales: 'overview:sales',
  ads: 'overview:ads',
  customers: 'overview:customers',
  inventory: 'overview:inventory',
  logistics: 'overview:logistics',
}
export const OVERVIEW_SECTIONS = Object.keys(OVERVIEW_SECTION_KEYS)

// Any Inventory page key (same list as hasInventoryAccess in App.jsx).
export const hasInventoryPage = tabs => !!tabs && ['inventory', 'inventory:sales', 'inventory:detail', 'inventory:inward'].some(k => tabs.includes(k))

// tabs: user_permissions.tab values (null = unknown: treated as nothing granted); admin: user_profiles.is_admin.
export function overviewSections({ admin = false, tabs = [] } = {}) {
  if (admin) return { sales: true, ads: true, customers: true, inventory: true, logistics: true }
  const t = Array.isArray(tabs) ? tabs : []
  if (!t.includes('overview')) return { sales: false, ads: false, customers: false, inventory: false, logistics: false }
  return {
    sales: true,
    ads: t.includes(OVERVIEW_SECTION_KEYS.ads),
    customers: t.includes(OVERVIEW_SECTION_KEYS.customers),
    inventory: t.includes(OVERVIEW_SECTION_KEYS.inventory) || hasInventoryPage(t),
    logistics: true,
  }
}

// Ad-spend fields of the sales payload (/api/bq, sales-data*.json). `cred` is kept (CRED sales) but loses CRED_AD_FIELDS, below.
export const ADS_PAYLOAD_FIELDS = ['ads', 'pnlAdSpendMap', 'pnlRawAdSpend']
// CRED's manager-entered ad spend inside the cred block: the total, the per-product map, and the per-row spend in dailyByCategory.
// The rest of cred (revenue, orders, units, categories) stays.
export const CRED_AD_FIELDS = ['additionalSpend', 'additionalSpendByProduct']

const credHasAds = c => !!c && typeof c === 'object' && (CRED_AD_FIELDS.some(f => f in c) || (Array.isArray(c.dailyByCategory) && c.dailyByCategory.some(r => r && 'spend' in r)))
export function stripCredAds(cred) {
  if (!credHasAds(cred)) return cred
  const out = { ...cred }
  for (const f of CRED_AD_FIELDS) delete out[f]
  if (Array.isArray(out.dailyByCategory)) out.dailyByCategory = out.dailyByCategory.map(r => { if (!r || !('spend' in r)) return r; const rest = { ...r }; delete rest.spend; return rest })
  return out
}

// May this person receive the ad-spend part of the sales payload? Their Ads or P&L pages need it; so does overview:ads.
export function mayReadAdsData({ admin = false, tabs = [] } = {}) {
  if (admin) return true
  const t = Array.isArray(tabs) ? tabs : []
  return t.includes(OVERVIEW_SECTION_KEYS.ads) || t.some(k => k === 'ads' || k.startsWith('ads:')) || t.some(k => k === 'pnl' || (k.startsWith('pnl:') && !k.startsWith('pnl:product-cost')))
}

// A copy of a /api/bq answer without the ad-spend fields (the original is a shared cache entry: never changed in place).
export function stripAdsPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  if (!ADS_PAYLOAD_FIELDS.some(f => f in payload) && !credHasAds(payload.cred)) return payload
  const out = { ...payload }
  for (const f of ADS_PAYLOAD_FIELDS) delete out[f]
  if ('cred' in out) out.cred = stripCredAds(out.cred)
  out.adsWithheld = true
  return out
}

// Why this caller got the trimmed answer. admin = is_admin on the profile, but the check failed (profile_missing and
// profile_read_error cannot know, so those are reported as they are). Failure reasons also affect the Customers section
// (its route is gated by the same admin check in middleware.js).
export const ADMIN_CHECK_FAILURES = ['profile_missing', 'inactive', 'profile_read_error']
export function accessMarker(who) {
  const reason = who?.reason || 'not_admin_no_key'
  const failed = ADMIN_CHECK_FAILURES.includes(reason)
  return { stripped: failed ? ['ads', 'customers'] : ['ads'], reason }
}
// A copy of the answer with the marker added (additive: no other field changes). Always set from THIS caller's access, so a
// shared cache entry written for another caller never carries their reason.
export function withAccessMarker(body, who) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  return { ...body, _access: accessMarker(who) }
}
