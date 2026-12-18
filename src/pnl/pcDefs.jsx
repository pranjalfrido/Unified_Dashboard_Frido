import { unit, total, pctTxt, fmtQty, fmtDate } from './productCostFmt.js'
import { aspInfo } from './productCostViews.js'
import { Tag } from './pcParts.jsx'
import { isDesktopNL } from '../shell/seriesPalette.js'

// Product Cost Analysis: constants shared by the sub-tabs (tabs, quick filters, gap list columns, page info text).
export const PREVIEW_INFO = 'Preview only: the P&L still uses the current COGS ledger (product_cogs_monthly); nothing here changes it. Purchase dates are shifted +1 day to undo the uploader\'s one-day-early save. Overall blends domestic and import per SKU per month: (domestic ₹ + import landed ₹) ÷ total qty; a SKU bought from one source uses that source. Import landed cost includes forwarder Journals (CHA / Freight). Direct expense band % is applied on goods + packaging.'

export const PC_TABS = [['overall', 'Overall'], ['domestic', 'Domestic'], ['import', 'Import'], ['inhouse', 'In-house'], ['packaging', 'Packaging']]

// Visual tokens of the approved mockup (docs/PRODUCT_COST_UI_PROMPT.md; MOBILE_DESIGN_SYSTEM.md §1). Page-scoped: the rest
// of the app keeps its theme. Red / green only for bad / good, amber only for status.
export const TK = {
  bg: '#f4f2ed', card: '#fff', border: 'rgba(31,90,61,.08)', line: '#eeebe4', line2: '#d5dbd7', head: '#faf9f6',
  ink: '#1c2420', ink2: '#3d4642', muted: '#5f6b65', faint: '#7b847f', slash: '#9aa29e',
  green: '#1f5a3d', get green2() { return isDesktopNL() ? '#2f7a55' : '#4f8a68' }, get green3() { return isDesktopNL() ? '#5e9a78' : '#9cc4ad' }, get green4() { return isDesktopNL() ? '#8fb8a0' : '#c9dccf' }, greenBg: '#e3efe8', navBg: '#e6efe9',
  get beige() { return isDesktopNL() ? '#6b7c86' : '#e3e0d8' }, get gold() { return isDesktopNL() ? '#c4dccd' : '#d9b45a' }, chip: '#eef1ef',
  red: '#c0392b', redBg: '#fbeae8', good: '#1f8a4c', goodBg: '#e6f3eb', amber: '#b7791f', amberBg: '#fbf3dc', amberInk: '#7a5a12',
  text: "Inter, system-ui, sans-serif", display: "'Plus Jakarta Sans', Inter, sans-serif",
}
export const NUM = { fontVariantNumeric: 'tabular-nums' }
// KPI delta pill: points text with a real minus sign, and the tone (grey for spend / volume; red / green for cost and mapping).
export const ptsTxt = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)} pts`
export const toneOf = (delta, { invert = false, neutral = false } = {}) => (neutral || !delta ? 'neutral' : (invert ? delta > 0 : delta < 0) ? 'bad' : 'good')

// Selling price ex-GST (30 days, or 60 when fewer than 10 units in 30): the same ASP as productCostViews.aspInfo.
export const aspOf = s => aspInfo(s)?.asp ?? null
export const dPct = r => (r.prev > 0 ? (r.cogs - r.prev) / r.prev : null)
export const vPct = r => (r.cur > 0 ? (r.cogs - r.cur) / r.cur : null)
export const extras = r => (r.duty || 0) + (r.fc ?? ((r.frt || 0) + (r.cha || 0)))
export const QUICK = [
  ['all', 'All', () => true],
  ['over50', 'COGS > 50%', (r, s) => { const a = aspOf(s); return a ? r.cogs / a > 0.5 : false }],
  ['rising', 'Rising > 10%', r => dPct(r) > 0.1],
  ['falling', 'Falling > 10%', r => dPct(r) < -0.1],
  ['nobom', 'No BOM', r => r.pb === 'noBom'],
  ['carried', 'Carried forward', r => r.rb === 'carried'],
  ['prov', 'Provisional (import)', r => !!r.prov],
  ['biggap', 'Big gap vs P&L (> 25%)', r => { const v = vPct(r); return v != null && Math.abs(v) > 0.25 }],
]


// Column sets for each gap list: [key, label, render?, right?, sortValue?] and the download row. A row with a SKU shows
// the SKU code (with sub-category / category), never the SKU-master product name; names appear only where there is no
// SKU (unmapped Tally names, packaging items, names mapped to two SKUs).
const nm = x => <span style={{ whiteSpace: 'normal' }}>{x.name}</span>
export const GAP_COLS = {
  unmappedDomestic: [[['name', 'Tally name', nm], ['value', 'Purchase ₹', x => total(x.value), true], ['qty', 'Qty', x => fmtQty(x.qty), true], ['lastDate', 'Last purchase', x => fmtDate(x.lastDate)]], x => ({ 'Tally name': x.name, 'Value ₹': x.value, Qty: x.qty, Lines: x.lines, 'Last purchase': x.lastDate, Reason: x.reason })],
  unmappedPackaging: [[['name', 'Tally name', nm], ['value', 'Purchase ₹', x => total(x.value), true], ['lastDate', 'Last purchase', x => fmtDate(x.lastDate)]], x => ({ 'Tally name': x.name, 'Value ₹': x.value, Qty: x.qty, 'Last purchase': x.lastDate })],
  unmappedImport: [[['name', 'Tally name', nm], ['value', 'Goods ₹', x => total(x.value), true], ['charges', 'Charges ₹', x => total(x.charges), true], ['lastDate', 'Last purchase', x => fmtDate(x.lastDate)]], x => ({ 'Tally name': x.name, 'Goods ₹': x.value, 'Charges linked ₹': x.charges, Qty: x.qty, 'Last purchase': x.lastDate })],
  soldNoCost: [[['sku', 'SKU'], ['sub', 'Sub-category'], ['cat', 'Category'], ['revenue60', 'Revenue 60d', x => total(x.revenue60), true]], x => ({ SKU: x.sku, Category: x.cat, 'Sub-category': x.sub, 'Revenue 60d ex-GST': x.revenue60, 'Units 60d': x.qty60, 'Current P&L COGS': x.current })],
  noBom: [[['sku', 'SKU'], ['sub', 'Sub-category'], ['cat', 'Category'], ['revenue60', 'Revenue 60d', x => total(x.revenue60), true]], x => ({ SKU: x.sku, Category: x.cat, 'Sub-category': x.sub, 'Revenue 60d ex-GST': x.revenue60 })],
  pkgNoCost: [[['pkgSku', 'Packaging SKU'], ['name', 'Name', nm], ['inBom', 'In a BOM', x => (x.inBom ? 'Yes' : 'No')]], x => ({ 'Packaging SKU': x.pkgSku, Name: x.name, Type: x.type, 'In a BOM': x.inBom ? 'Yes' : 'No' })],
  pkgNotInMaster: [[['pkgSku', 'Packaging SKU'], ['spend', 'Spend', x => total(x.spend), true], ['tallyNames', 'Tally names', x => <span style={{ whiteSpace: 'normal' }}>{x.tallyNames}</span>]], x => ({ 'Packaging SKU': x.pkgSku, 'Spend ₹': x.spend, 'Tally names': x.tallyNames })],
  multiSku: [[['name', 'Tally name', nm], ['skus', 'SKUs', x => x.skus.join(', ')], ['chosen', 'Used', x => Object.entries(x.chosen).map(([a, b]) => `${a}: ${b}`).join(' · ')]], x => ({ 'Tally name': x.name, SKUs: x.skus.join(', ') })],
  rateOutliers: [[['date', 'Date', x => fmtDate(x.date)], ['sku', 'SKU'], ['vendor', 'Vendor', x => <span style={{ whiteSpace: 'normal' }}>{x.vendor}</span>], ['rate', 'Rate', x => unit(x.rate), true], ['usualRate', 'Usual', x => unit(x.usualRate), true], ['ratio', '× usual', x => `${x.ratio.toFixed(2)}×`, true]], x => ({ Date: x.date, Vendor: x.vendor, Voucher: x.voucher, 'Tally name': x.name, SKU: x.sku, Qty: x.qty, Rate: x.rate, 'Usual rate': x.usualRate, 'Times usual': x.ratio })],
  stockistExcluded: [[['date', 'Date', x => fmtDate(x.date)], ['vendor', 'Vendor', x => <span style={{ whiteSpace: 'normal' }}>{x.vendor}</span>], ['voucher', 'Voucher'], ['value', '₹', x => total(x.value), true], ['reason', 'Why']], x => ({ Date: x.date, Vendor: x.vendor, Voucher: x.voucher, Reason: x.reason, Lines: x.lines, Qty: x.qty, 'Value ₹': x.value })],
  // Left out of the rate (2026-12-08): purchases that re-book a debit note; tiny import shipments carrying a big charge.
  debitReversals: [[['date', 'Date', x => fmtDate(x.date)], ['name', 'SKU / Tally name', x => (x.sku ? <b>{x.sku}</b> : nm(x))], ['vendor', 'Vendor', x => <span style={{ whiteSpace: 'normal' }}>{x.vendor}</span>], ['qty', 'Qty', x => fmtQty(x.qty), true], ['value', '₹', x => total(x.value), true], ['noteDate', 'Reverses debit note', x => `${x.noteVoucher} · ${fmtDate(x.noteDate)}`]],
    x => ({ Ledger: x.ledger, Date: x.date, Vendor: x.vendor, Voucher: x.voucher, 'Tally name': x.name, SKU: x.sku || '', Qty: x.qty, Rate: x.rate, 'Value ₹': x.value, 'Debit note': x.noteVoucher, 'Debit note date': x.noteDate, Note: 'Left out of the rate: re-books the debit note' })],
  sampleShipments: [[['date', 'Date', x => fmtDate(x.date)], ['sku', 'SKU'], ['qty', 'Qty', x => fmtQty(x.qty), true], ['usualQty', 'Usual qty', x => fmtQty(x.usualQty), true], ['charges', 'Charges ₹', x => total(x.charges), true], ['ratio', '÷ goods', x => pctTxt(x.ratio, 0), true]],
    x => ({ Date: x.date, Invoice: x.voucher, Vendor: x.vendor, SKU: x.sku, Qty: x.qty, 'Usual qty': x.usualQty, 'Goods ₹': x.goods, 'Charges ₹': x.charges, 'Charges ÷ goods': x.ratio, 'Landed ₹/unit': x.landedRate, Note: 'Left out of the rate: sample-size shipment with a large charge' })],
  unallocated: [[['date', 'Date', x => fmtDate(x.date)], ['ledger', 'Ledger'], ['voucher', 'Voucher'], ['name', 'SKU / Tally name', x => (x.sku ? <b>{x.sku}</b> : nm(x))], ['value', '₹', x => total(x.value), true], ['reason', 'Why', x => <span style={{ whiteSpace: 'normal' }}>{x.reason}</span>]], x => ({ Ledger: x.ledger, Date: x.date, Voucher: x.voucher, Type: x.type, Party: x.vendor, 'Tally name': x.name, SKU: x.sku, '₹': x.value, Reason: x.reason })],
  flagged: [[['date', 'Date', x => fmtDate(x.date)], ['ledger', 'Ledger'], ['voucher', 'Voucher'], ['value', '₹', x => total(x.value), true], ['ratio', '÷ goods', x => pctTxt(x.ratio, 0), true], ['shipments', 'Shipment', x => x.shipments.join(' + ')]], x => ({ Ledger: x.ledger, Date: x.date, Voucher: x.voucher, Party: x.vendor, '₹': x.value, Rule: x.rule, 'Days after goods': x.days, Shipments: x.shipments.join(' + '), 'Charge ÷ goods': x.ratio })],
  partial: [[['date', 'Date', x => fmtDate(x.date)], ['ledger', 'Ledger'], ['voucher', 'Voucher'], ['value', '₹', x => total(x.value), true], ['linked', 'Linked', x => total(x.linked), true]], x => ({ Ledger: x.ledger, Date: x.date, Voucher: x.voucher, '₹': x.value, 'Linked ₹': x.linked })],
  zeroDuty: [[['sku', 'SKU'], ['sub', 'Sub-category'], ['goods', 'Goods', x => total(x.goods), true], ['shipments', 'Shipments', null, true], ['pendingShipments', 'Pending', null, true], ['exempt', 'Exempt (confirmed)', x => (x.exempt ? <Tag tone="green">Yes</Tag> : <Tag>No</Tag>)]], x => ({ SKU: x.sku, 'Sub-category': x.sub, 'Goods ₹': x.goods, Qty: x.qty, Shipments: x.shipments, 'Shipments with charges pending': x.pendingShipments, 'Exempt (confirmed)': x.exempt ? 'Yes' : 'No' })],
  // Booking checks (2026-12-06).
  productAsPackaging: [[['name', 'Tally name', nm], ['mapsTo', 'Maps to SKU'], ['vendors', 'Vendor', x => <span style={{ whiteSpace: 'normal' }}>{x.vendors}</span>], ['value', 'Purchase ₹', x => total(x.value), true], ['lastDate', 'Last purchase', x => fmtDate(x.lastDate)]],
    x => ({ 'Tally name': x.name, 'Maps to SKU': x.mapsTo, 'Sub-category': x.sub, Vendors: x.vendors, Qty: x.qty, 'Value ₹': x.value, 'Last purchase': x.lastDate, Fix: 'Accounts: book in the domestic (product) ledger; or give it a packaging SKU if it is packaging' })],
  packagingAsProduct: [[['name', 'Tally name', nm], ['mapsTo', 'Maps to SKU'], ['reason', 'Why', x => <span style={{ whiteSpace: 'normal' }}>{x.reason}</span>], ['value', 'Purchase ₹', x => total(x.value), true], ['lastDate', 'Last purchase', x => fmtDate(x.lastDate)]],
    x => ({ 'Tally name': x.name, 'Maps to SKU': x.mapsTo, Why: x.reason, Vendors: x.vendors, Qty: x.qty, 'Value ₹': x.value, 'Last purchase': x.lastDate, Fix: 'Accounts: book in the packaging ledger' })],
  pkgOddRate: [[['date', 'Date', x => fmtDate(x.date)], ['pkgSku', 'Packaging SKU'], ['name', 'Tally name', nm], ['rate', 'Rate', x => unit(x.rate), true], ['usualRate', 'Usual', x => (x.usualRate == null ? '—' : unit(x.usualRate)), true], ['reason', 'Why', x => <span style={{ whiteSpace: 'normal' }}>{x.reason}</span>]],
    x => ({ Date: x.date, Vendor: x.vendor, Voucher: x.voucher, 'Tally name': x.name, 'Packaging SKU': x.pkgSku, Unit: x.unit || '', Qty: x.qty, Rate: x.rate, 'Usual rate': x.usualRate ?? '', Why: x.reason })],
  pkgMixedItems: [[['pkgSku', 'Packaging SKU'], ['ratio', 'Max ÷ min rate', x => `${x.ratio.toFixed(1)}×`, true], ['reason', 'Tally names and rates', x => <span style={{ whiteSpace: 'normal' }}>{x.reason}</span>]],
    x => ({ 'Packaging SKU': x.pkgSku, Name: x.name, 'Max ÷ min rate': x.ratio, 'Tally names and rates': x.reason, Fix: 'Give each item its own packaging SKU and fix the mapping' })],
  pkgHighShare: [[['sku', 'SKU'], ['sub', 'Sub-category'], ['goods', 'Goods', x => unit(x.goods), true], ['pack', 'Packaging', x => unit(x.pack), true], ['share', '÷ goods', x => pctTxt(x.share, 0), true], ['revenue60', 'Revenue 60d', x => total(x.revenue60), true]],
    x => ({ SKU: x.sku, Category: x.cat, 'Sub-category': x.sub, 'Goods rate ₹': x.goods, 'Packaging ₹': x.pack, 'Packaging ÷ goods': x.share, 'Units 60d': x.units60, 'Revenue 60d ex-GST': x.revenue60, 'Packaging lines': x.lines })],
  pkgMasterOnly: [[['pkgSku', 'Packaging SKU'], ['name', 'Name', nm], ['cost', 'Master ₹', x => unit(x.cost), true], ['units60', 'Units 60d', x => fmtQty(x.units60), true], ['reason', 'Note', x => <span style={{ whiteSpace: 'normal', color: x.samePriceAs ? TK.red : undefined, fontWeight: x.samePriceAs ? 600 : undefined }}>{x.reason}</span>]],
    x => ({ 'Packaging SKU': x.pkgSku, Name: x.name, 'Master cost ₹': x.cost, 'Product codes': x.codes, 'Units 60d': x.units60, 'Sub-categories': x.subs, 'Same price as product': x.samePriceAs || '', Note: x.reason })],
  pending: [[['date', 'Date', x => fmtDate(x.date)], ['voucher', 'Invoice'], ['vendor', 'Vendor', x => <span style={{ whiteSpace: 'normal' }}>{x.vendor}</span>], ['goods', 'Goods', x => total(x.goods), true], ['skus', 'SKUs', x => <span style={{ whiteSpace: 'normal' }}>{x.skus.join(', ')}</span>]], x => ({ Date: x.date, Invoice: x.voucher, Vendor: x.vendor, 'Goods ₹': x.goods, 'Freight ₹': x.freight, 'CHA ₹': x.cha, SKUs: x.skus.join(', ') })],
}

