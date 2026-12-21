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

// Ad-spend fields of the sales payload (/api/bq, sales-data*.json). Not `cred`: that one also carries CRED's sales.
export const ADS_PAYLOAD_FIELDS = ['ads', 'pnlAdSpendMap', 'pnlRawAdSpend']

// May this person receive the ad-spend part of the sales payload? Their Ads or P&L pages need it; so does overview:ads.
export function mayReadAdsData({ admin = false, tabs = [] } = {}) {
  if (admin) return true
  const t = Array.isArray(tabs) ? tabs : []
  return t.includes(OVERVIEW_SECTION_KEYS.ads) || t.some(k => k === 'ads' || k.startsWith('ads:')) || t.some(k => k === 'pnl' || (k.startsWith('pnl:') && !k.startsWith('pnl:product-cost')))
}

// A copy of a /api/bq answer without the ad-spend fields (the original is a shared cache entry: never changed in place).
export function stripAdsPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
  if (!ADS_PAYLOAD_FIELDS.some(f => f in payload)) return payload
  const out = { ...payload }
  for (const f of ADS_PAYLOAD_FIELDS) delete out[f]
  out.adsWithheld = true
  return out
}
