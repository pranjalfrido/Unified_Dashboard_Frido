// Import landed cost settings for Product Cost Analysis (docs/PRODUCT_COST_PROMPT.md Phase 2, decided by Suraj
// 2026-12-03). Shared by api/_importCostCalc.js and the Import sub-tab, so the page states the same rules it runs.

// CHA / Freight booked as Journal vouchers (forwarder bills). Included (Suraj, 2026-12-03, after Phase 2 review): from
// Jul 2026 Tally books almost all freight / CHA as Journals, and they are not duplicates of Purchase lines. Set to
// false to count Purchase vouchers only; the Import page then states the ₹ left out.
export const IMPORT_INCLUDE_JOURNALS = true

// SKUs confirmed duty-exempt (e.g. wheelchairs). A shipment with no duty linked is "charges pending" (cost provisional)
// unless every mapped SKU on it is in this list; then its cost is final. Listed in Gaps → Zero-duty SKUs with an
// "Exempt (confirmed)" column. SKU codes as in the item master, e.g. 'FR-IMP-PEW'. Empty until Suraj confirms.
export const DUTY_EXEMPT_SKUS = [
]

// Linking charge vouchers to shipments (Import of Goods invoices).
export const LINK_MAX_DAYS = 7 // L2: nearest shipment of the same product, charge dated 0–7 days after the goods
export const FLAG_CHARGE_PCT = 0.6 // flag (never drop) a link whose charges exceed 60% of the shipment's goods value
// Sample shipments (Suraj, 2026-12-08): a SKU's lines on one shipment are left out of its rate when its qty there is
// under SAMPLE_QTY_SHARE of its usual (median) shipment qty AND its own charges there are over FLAG_CHARGE_PCT of its
// goods — e.g. 20 pairs of socks carrying a ₹86k freight + CHA bill. Needs 2+ shipments of the SKU; listed in Gaps.
export const SAMPLE_QTY_SHARE = 0.1
// First month shown on the page. Shipments before it (the March export) are used to link charges (L3) and to carry
// a rate forward, never shown as a month.
export const IMPORT_FIRST_MONTH = '2026-04'

export const GOODS_LEDGER = 'Import of Goods'
// Tally ledger names → the parts of landed cost.
export const CHARGE_LEDGERS = {
  'Custom Duty': 'customDuty',
  'SWS- Social Welfare Service': 'sws',
  'CAIDC': 'caidc',
  'Cess on Import': 'cess',
  'Freight Charges ( Import of Goods)': 'freight',
  'CHA Charges (Import)': 'cha',
}
// Duty ledgers: one bill per product per shipment (one Bill of Entry). CHA and Freight can take several.
export const DUTY_PARTS = ['customDuty', 'sws', 'caidc', 'cess']
export const PART_LABEL = { goods: 'Goods', customDuty: 'Custom Duty', sws: 'SWS', caidc: 'CAIDC', cess: 'Cess', freight: 'Freight', cha: 'CHA' }
// Ledgers whose Journal vouchers the setting above controls.
export const JOURNAL_LEDGERS = ['freight', 'cha']
