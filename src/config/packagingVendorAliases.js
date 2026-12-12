// Product Cost → Packaging: vendor names that are the same vendor but are booked under different names in Tally
// (decided by Suraj 2026-12-12). Display only: the Packaging tab shows and groups them as one vendor (Vendor savings,
// "By vendor", Vendor spend, the vendor filter). Ledger lines keep the name as booked, and no other tab uses this list.
// Edit the list to add or remove an alias: [name as booked, name to show]. Case, spacing, dots and Pvt / Private,
// Ltd / Limited, "-Cr" differences are already ignored, so only list names that differ in words.
export const PACKAGING_VENDOR_ALIASES = [
  ['Asul Mg', 'Asul Mg Creative Private Limited'],
]
