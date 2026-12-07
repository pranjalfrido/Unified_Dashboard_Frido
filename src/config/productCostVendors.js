// Product Cost Analysis: vendors whose domestic purchases are left out of product cost (decided by Suraj 2026-12-03).
// A purchase is left out when the vendor name contains "stockist" (stock bought back from a stockist / superstockist at
// near-selling prices), or the vendor is in the list below. Edit the list to add or remove a vendor: write the vendor
// name as it appears in Tally (case and extra spaces are ignored). Every excluded voucher and the ₹ per vendor are
// listed in Gaps on the Domestic and Overall tabs.
export const EXCLUDED_VENDORS = [
  // 'Example Distributors Pvt Ltd',
]

const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase()
const LISTED = new Set(EXCLUDED_VENDORS.map(norm))

// Why a vendor's purchases are excluded, or null. `list` lets tests pass their own list.
export function vendorExclusion(vendor, list = null) {
  if (/stockist/i.test(String(vendor || ''))) return 'vendor is a stockist'
  const set = list ? new Set(list.map(norm)) : LISTED
  return set.has(norm(vendor)) ? 'vendor on the exclusion list' : null
}
