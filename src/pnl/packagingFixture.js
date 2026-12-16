// Small fixture for the Packaging tab tests (packagingTab.test.js, packagingTabUi.test.js): ledgers, master, BOM,
// mapping, item master and 60-day sales as the route loads them, an in-memory Supabase select chain over them, and an
// in-memory review store. Nothing here touches a database.
let id = 0
const L = (type, date, name, vendor, qty, value, voucher = `V${id + 1}`) => ({ id: ++id, inserted_at: '2026-12-05T10:00:00Z', voucher_type: type, date, product_name: name, vendor_name: vendor, voucher_no: voucher, quantity: qty, line_item_gross_total_exc_gst: value, unit_of_measure: 'Nos' })
const G = (date, voucher, name, qty, rs) => ({ id: ++id, inserted_at: '2026-12-05T10:00:00Z', voucher_type: 'Purchase', ledger_name: 'Import of Goods', date, voucher_no: voucher, product_name: name, vendor_name: 'Sock Co', quantity: qty, gross_total_rs: rs, gross_total_usd: rs / 85, roe: 85 })
const C = (ledger, date, voucher, name, rs) => ({ id: ++id, inserted_at: '2026-12-05T10:00:00Z', voucher_type: 'Purchase', ledger_name: ledger, date, voucher_no: voucher, product_name: name, vendor_name: 'Agent', gross_total_rs: rs })

export const tables = {
  purchase_ledger_packaging: [
    L('Purchase', '2026-05-10', 'Mailer 10x14', 'Pack One', 1000, 3000),
    L('Purchase', '2026-06-10', 'Mailer 10x14', 'Pack One', 500, 2000), // ₹4
    L('Purchase', '2026-06-12', 'Mailer 10x14', 'Pack Two', 500, 2500), // ₹5 → June weighted ₹4.50 (+50% vs May ₹3)
    L('Purchase', '2026-05-15', 'Heel Box', 'Box Co', 200, 2000), // ₹10, not bought in June → carried
    L('Debit Note', '2026-05-20', 'Heel Box', 'Box Co', -50, -500, 'DN1'),
    L('Purchase', '2026-06-25', 'Heel Box', 'Box  Co', 50, 500, 'RB1'), // re-books DN1: left out of rate and spend
    L('Purchase', '2026-06-05', 'Unmapped Tape', 'Tape Co', 10, 100),
  ],
  purchase_ledger_domestic: [
    L('Purchase', '2026-05-10', 'Belt', 'Belt Co', 10, 2000),
    L('Purchase', '2026-06-10', 'Belt', 'Belt Co', 10, 2200),
    L('Purchase', '2026-06-30', 'Belt', 'Belt Co', 10, 2200), // data runs to the end of June: June is the latest complete month
  ],
  purchase_ledger_import: [
    G('2026-05-09', 'INV1', 'Heel Pad', 100, 17000),
    C('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 3400),
    G('2026-06-30', 'INV2', 'Heel Pad', 10, 1700),
    C('Custom Duty', '2026-06-30', 'BE2', 'Heel Pad', 340),
  ],
  packaging_sku_master: [
    { packaging_sku: 'FR-MAIL-PKG', packaging_type: 'Mailer', packaging_name: 'Mailer 10x14', cost_per_unit: '3.5' },
    { packaging_sku: 'FR-HEEL-BOX-PKG', packaging_type: 'Box', packaging_name: 'Heel Box', cost_per_unit: '9' },
    { packaging_sku: 'FR-LABEL-PKG', packaging_type: 'Label', packaging_name: 'Shipping label', cost_per_unit: '45' }, // master only, ≥ ₹40
  ],
  packaging_bom: [
    { product_code: 'FR-HP1', packaging_sku: 'FR-MAIL-PKG', qty_per_unit: 1 },
    { product_code: 'FR-HP1', packaging_sku: 'FR-LABEL-PKG', qty_per_unit: 1 },
    { product_code: 'FR-BT1', packaging_sku: 'FR-HEEL-BOX-PKG', qty_per_unit: 2 },
    { product_code: 'FR-BT1', packaging_sku: 'FR-MAIL-PKG', qty_per_unit: 1 },
  ],
  product_cogs_monthly: [],
}
export const bq = {
  mapping: [
    { productid: 'Mailer 10x14', masterskucode: 'FR-MAIL-PKG' }, { productid: 'Heel Box', masterskucode: 'FR-HEEL-BOX-PKG' },
    { productid: 'Belt', masterskucode: 'FR-BT1' }, { productid: 'Heel Pad', masterskucode: 'FR-HP1' },
  ],
  items: [
    // SKU-master names kept distinct from everything else, so a naming test can find any leak.
    { sku_key: 'FR-HP1', sku: 'FR-HP1', name: 'Zeta Gel Heel Cushion', category: 'Foot', sub_category: 'Heel' },
    { sku_key: 'FR-BT1', sku: 'FR-BT1', name: 'Omega Lumbar Belt', category: 'Orthotics', sub_category: 'Belts' },
    { sku_key: 'FR-CH1', sku: 'FR-CH1', name: 'Kappa Chair', category: 'Furniture', sub_category: 'Chairs' },
  ],
  sales: [{ sku_key: 'FR-HP1', qty: 100, revenue: 50000, qty30: 50, revenue30: 25000 }, { sku_key: 'FR-BT1', qty: 20, revenue: 9000, qty30: 10, revenue30: 4500 }, { sku_key: 'FR-CH1', qty: 5, revenue: 20000, qty30: 2, revenue30: 8000 }],
  salesWindowStart: '2026-06-01',
  // Units sold in the bought-vs-used window (27 Apr – 25 Jun: the 60 days ending at the last packaging purchase).
  range: [{ sku_key: 'FR-HP1', qty: 80, revenue: 40000 }, { sku_key: 'FR-BT1', qty: 15, revenue: 6750 }, { sku_key: 'FR-CH1', qty: 4, revenue: 16000 }],
}
// Supabase select chain (select / order / gte / lte / eq / range) over `tables`.
export const client = {
  from(table) {
    const st = { cols: [], f: [], from: 0, to: null }
    const q = {
      select(c) { st.cols = c.split(',').map(s => s.trim()); return q },
      order() { return q },
      gte(c, v) { st.f.push(r => String(r[c]) >= String(v)); return q },
      lte(c, v) { st.f.push(r => String(r[c]) <= String(v)); return q },
      eq(c, v) { st.f.push(r => String(r[c]) === String(v)); return q },
      range(a, b) { st.from = a; st.to = b; return q },
      then(res, rej) {
        let rows = (tables[table] || []).filter(r => st.f.every(f => f(r)))
        if (st.to != null) rows = rows.slice(st.from, st.to + 1)
        return Promise.resolve({ data: rows.map(r => Object.fromEntries(st.cols.map(c => [c, r[c] ?? null]))), error: null }).then(res, rej)
      },
    }
    return q
  },
}
export function memStore() {
  const db = { adj: [], ap: [], so: [] }; let n = 0
  const now = () => new Date(Date.UTC(2026, 11, 11, 10, 0, n++)).toISOString()
  return { db,
    adjustments: async () => db.adj.map(x => ({ ...x })),
    addAdjustment: async row => { const r = { id: `adj-${++n}`, created_at: now(), ...row }; db.adj.push(r); return r },
    removeAdjustment: async (aid, by) => { const r = db.adj.find(x => x.id === aid && !x.removed_at); if (!r) return []; Object.assign(r, { removed_at: now(), removed_by_email: by.email, removed_reason: by.reason }); return [r] },
    approvals: async m => db.ap.filter(x => x.month === m),
    approve: async rows => { for (const r of rows) { db.ap = db.ap.filter(x => !(x.month === r.month && x.sku === r.sku)); db.ap.push(r) } return rows },
    unapprove: async (m, skus) => { db.ap = db.ap.filter(x => !(x.month === m && skus.includes(x.sku))); return [] },
    signoffs: async m => db.so.filter(x => x.month === m).slice().reverse(),
    addSignoff: async row => { const r = { id: `so-${++n}`, signed_at: now(), ...row }; db.so.push(r); return r },
    reopen: async (sid, by) => { const r = db.so.find(x => x.id === sid); Object.assign(r, { status: 'reopened', reopened_by_email: by.email, reopen_reason: by.reason }); return [r] },
  }
}
