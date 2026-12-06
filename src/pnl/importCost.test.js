import { describe, it, expect, vi } from 'vitest'
import { computeImport, computeOverall, prepareImport, linkCharges } from '../../api/_importCostCalc.js'
import { computeDomestic, buildResolver } from '../../api/_productCostCalc.js'
import { hydratePrev } from './productCostViews.js'

vi.mock('../../api/_bq.js', () => ({ getBQ: () => ({}) }))

// docs/PRODUCT_COST_PROMPT.md Phase 2 rules on small fixtures. Dates are stored one day early (the uploader), so
// '2026-05-09' in a fixture is really 10 May.
let id = 0
const row = (ledger, o) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Vendor', ledger_name: ledger, ...o })
const goods = (date, voucher, name, qty, rs, usd = rs / 85) => row('Import of Goods', { date, voucher_no: voucher, product_name: name, quantity: qty, gross_total_rs: rs, gross_total_usd: usd, roe: rs / usd })
const charge = (ledger, date, voucher, name, rs, o = {}) => row(ledger, { date, voucher_no: voucher, product_name: name, gross_total_rs: rs, ...o })
const mapping = [{ productid: 'Heel Pad', masterskucode: 'FR-HP1' }, { productid: 'Brace', masterskucode: 'FR-BR1' }, { productid: 'Mailer', masterskucode: 'FR-MAIL-PKG' }]
const resolver = buildResolver(mapping, new Set(['FR-MAIL-PKG']))
const link = raw => { const p = prepareImport(raw, resolver, null); return { ...linkCharges(p.goods, p.charges), p } }

describe('linking charges to shipments', () => {
  it('L1: same date, split by qty across the same product on several invoices that day', () => {
    const { ships, links } = link([
      goods('2026-05-09', 'INV1', 'Heel Pad', 100, 10000), goods('2026-05-09', 'INV2', 'Heel Pad', 300, 30000),
      charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 8000),
    ])
    expect(links[0]).toMatchObject({ rule: 'L1', days: 0, linked: 8000 })
    expect(ships.find(s => s.voucher === 'INV1').parts.customDuty).toBeCloseTo(2000, 6)
    expect(ships.find(s => s.voucher === 'INV2').parts.customDuty).toBeCloseTo(6000, 6)
  })
  it('L2: nearest shipment of the same product 0–7 days before the charge; never beyond 7 days', () => {
    const { links, unallocated } = link([
      goods('2026-05-01', 'INV1', 'Heel Pad', 100, 10000), goods('2026-05-05', 'INV2', 'Heel Pad', 100, 10000),
      charge('Freight Charges ( Import of Goods)', '2026-05-08', 'F1', 'Heel Pad', 500), // 3 days after INV2
      charge('Freight Charges ( Import of Goods)', '2026-05-20', 'F2', 'Heel Pad', 700), // 15 days after: not linked
    ])
    expect(links.find(l => l.voucher === 'F1')).toMatchObject({ rule: 'L2', days: 3, shipments: ['2026-05-06 INV2'] })
    expect(links.find(l => l.voucher === 'F2').rule).toBeNull()
    expect(unallocated.map(u => u.voucher)).toEqual(['F2'])
  })
  it('a shipment takes one duty bill per product; CHA and freight can take several', () => {
    const { links } = link([
      goods('2026-06-01', 'INV1', 'Heel Pad', 100, 10000), goods('2026-06-03', 'INV0', 'Heel Pad', 100, 10000),
      charge('Custom Duty', '2026-06-04', 'BE1', 'Heel Pad', 100), charge('Custom Duty', '2026-06-04', 'BE2', 'Heel Pad', 100),
      charge('CHA Charges (Import)', '2026-06-04', 'C1', 'Heel Pad', 10), charge('CHA Charges (Import)', '2026-06-04', 'C2', 'Heel Pad', 10),
    ])
    const by = v => links.find(l => l.voucher === v)
    // BE1 takes the nearest shipment (INV0); BE2 can't take INV0 again, so goes to the next nearest (INV1)
    expect(by('BE1').shipments).toEqual(['2026-06-04 INV0'])
    expect(by('BE2').shipments).toEqual(['2026-06-02 INV1'])
    expect(by('C1').shipments).toEqual(['2026-06-04 INV0'])
    expect(by('C2').shipments).toEqual(['2026-06-04 INV0'])
  })
  it('L3: a charge in April linked to a March shipment once the March export exists', () => {
    const { links } = link([goods('2026-03-28', 'MAR1', 'Heel Pad', 100, 10000), charge('Custom Duty', '2026-04-01', 'BE1', 'Heel Pad', 900)])
    expect(links[0]).toMatchObject({ rule: 'L3', days: 4 }) // 29 Mar → 2 Apr (corrected dates)
  })
  it('without the March export, early-April charges are unallocated with the reason', () => {
    const { unallocated } = link([goods('2026-04-20', 'INV1', 'Heel Pad', 100, 10000), charge('Custom Duty', '2026-04-02', 'BE1', 'Heel Pad', 900)])
    expect(unallocated[0].reason).toMatch(/before 2026-04-01/)
  })
  it('flags (keeps) a link whose charge is over 60% of the goods value', () => {
    const { links } = link([goods('2026-07-01', 'INV1', 'Heel Pad', 10, 1000), charge('Freight Charges ( Import of Goods)', '2026-07-01', 'F1', 'Heel Pad', 700)])
    expect(links[0]).toMatchObject({ flag: 'over60', linked: 700 })
  })
  it('a charge line for a product that is not on the linked shipment is unallocated', () => {
    const { unallocated, links } = link([goods('2026-07-01', 'INV1', 'Heel Pad', 10, 1000), charge('CHA Charges (Import)', '2026-07-01', 'C1', 'Heel Pad', 10), charge('CHA Charges (Import)', '2026-07-01', 'C1', 'Brace', 5)])
    // the voucher's products aren't all on that day's invoices → L2 (nearest, 0 days) links it; Brace has no goods line there
    expect(links[0].shipments).toEqual(['2026-07-02 INV1'])
    expect(unallocated).toMatchObject([{ voucher: 'C1', sku: 'FR-BR1', reason: 'product not on the linked shipment' }])
  })
  it('CHA / Freight Journals: included by default (setting true), left out and counted when the setting is false', () => {
    const raw = [goods('2026-07-01', 'INV1', 'Heel Pad', 10, 1000), charge('Freight Charges ( Import of Goods)', '2026-07-01', 'J1', 'Heel Pad', 200, { voucher_type: 'Journal' }), charge('CHA Charges (Import)', '2026-07-01', 'J2', 'Heel Pad', 50, { voucher_type: 'Journal' })]
    const on = prepareImport(raw, resolver, null)
    expect(on.charges).toHaveLength(2)
    expect(on.journals).toMatchObject({ included: true, freight: 200, cha: 50 })
    const off = prepareImport(raw, resolver, null, { includeJournals: false })
    expect(off.charges).toHaveLength(0)
    expect(off.journals).toMatchObject({ included: false, freight: 200, cha: 50, lines: 2, vouchers: 2 })
  })
})

describe('import landed rate and COGS', () => {
  const base = {
    importRaw: [
      goods('2026-05-09', 'INV1', 'Heel Pad', 100, 17000, 200), // 10 May, ₹170 / unit
      charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 3400),
      charge('SWS- Social Welfare Service', '2026-05-09', 'BE1', 'Heel Pad', 340),
      charge('Freight Charges ( Import of Goods)', '2026-05-11', 'F1', 'Heel Pad', 1000),
      charge('CHA Charges (Import)', '2026-05-12', 'C1', 'Heel Pad', 200),
      goods('2026-07-09', 'INV2', 'Brace', 10, 5000), // no duty linked yet → charges pending
      goods('2026-07-09', 'INV2', 'Mystery part', 5, 999),
    ],
    packagingRaw: [row(null, { date: '2026-04-30', product_name: 'Mailer', quantity: 1000, line_item_gross_total_exc_gst: 4000 })],
    mapping, pkgMaster: [{ packaging_sku: 'FR-MAIL-PKG', cost_per_unit: '9' }], bom: [{ product_code: 'FR-HP1', packaging_sku: 'FR-MAIL-PKG', qty_per_unit: 1 }],
    itemMaster: new Map([['FR-HP1', { name: 'Heel Pad', category: 'Footcare', sub_category: 'Heel' }]]), sales60: new Map(), current: [], startMonth: '2026-05', endMonth: '2026-08',
  }
  const out = computeImport(base)
  const r = (k, m) => out.rows.find(x => x.k === k && x.m === m)
  it('landed = goods + duty (CD + SWS) + freight + CHA, per unit', () => {
    expect(r('FR-HP1', '2026-05')).toMatchObject({ rate: 170, duty: 37.4, frt: 10, cha: 2, landed: 219.4, rb: 'ledger' })
  })
  it('COGS = landed + packaging + band % × (goods + packaging) only', () => {
    // packaging 4 (ledger), band on 170 + 4 = 174 → 8%
    const x = r('FR-HP1', '2026-05')
    expect(x.pack).toBe(4)
    expect(x.band).toBe(0.08)
    expect(x.dexp).toBeCloseTo(174 * 0.08, 4)
    expect(x.cogs).toBeCloseTo(219.4 + 4 + 174 * 0.08, 4)
  })
  it('carries the landed rate forward to months without a shipment', () => {
    expect(r('FR-HP1', '2026-06')).toMatchObject({ rb: 'carried', rf: '2026-05', landed: 219.4 })
  })
  it('a shipment with no duty linked is "charges pending" and its rows provisional', () => {
    expect(r('FR-BR1', '2026-07')).toMatchObject({ prov: true, duty: 0 })
    expect(out.gaps.pending.map(s => s.voucher)).toEqual(['INV2'])
    expect(out.gaps.zeroDuty.map(z => z.sku)).toEqual(['FR-BR1'])
  })
  it('a shipment of confirmed duty-exempt SKUs only is final, and Gaps marks them exempt', () => {
    const ex = computeImport({ ...base, dutyExempt: ['FR-BR1'] })
    expect(ex.rows.find(x => x.k === 'FR-BR1' && x.m === '2026-07').prov).toBeFalsy()
    expect(ex.gaps.pending).toHaveLength(0)
    expect(ex.gaps.zeroDuty).toMatchObject([{ sku: 'FR-BR1', exempt: true }])
    expect(out.gaps.zeroDuty).toMatchObject([{ sku: 'FR-BR1', exempt: false }])
  })
  it('unmapped names are left out of COGS and listed', () => {
    expect(out.gaps.unmappedImport.map(u => u.name)).toEqual(['Mystery part'])
    expect(out.rows.some(x => x.k.startsWith('NAME:'))).toBe(false)
  })
  it('reconciles: linked + unallocated = uploaded, per ledger', () => {
    for (const l of out.linking) expect(l.check).toBe(0)
    expect(out.linking.find(l => l.part === 'goods').uploaded).toBe(17000 + 5000 + 999)
  })
  it('landed by month includes every shipment line', () => {
    expect(out.landedByMonth.find(x => x.m === '2026-07')).toMatchObject({ goods: 5999, shipments: 1, pending: 1 })
  })
})

describe('overall blend', () => {
  const shared = { packagingRaw: [], mapping, pkgMaster: [], bom: [], itemMaster: new Map(), sales60: new Map(), current: [], startMonth: '2026-05', endMonth: '2026-06' }
  const dline = (date, name, qty, value) => ({ id: ++id, inserted_at: '2026-12-02T10:00:00Z', voucher_type: 'Purchase', vendor_name: 'Dom V', voucher_no: 'D1', date, product_name: name, quantity: qty, line_item_gross_total_exc_gst: value })
  const dom = computeDomestic({ ...shared, domesticRaw: [dline('2026-05-09', 'Heel Pad', 100, 20000), dline('2026-05-09', 'Brace', 10, 3000)] })
  const imp = computeImport({ ...shared, importRaw: [goods('2026-05-09', 'INV1', 'Heel Pad', 300, 51000), charge('Custom Duty', '2026-05-09', 'BE1', 'Heel Pad', 9000)] })
  const all = computeOverall({ ...shared, dom, imp })
  const rows = hydratePrev(all.rows)
  const r = (k, m) => rows.find(x => x.k === k && x.m === m)
  it('blends by qty: (dom ₹ + import landed ₹) ÷ total qty; band on the goods part + packaging', () => {
    const x = r('FR-HP1', '2026-05')
    expect(x.src).toBe('both')
    expect(x.rate).toBeCloseTo((20000 + 51000) / 400, 4) // goods-equivalent 177.5
    expect(x.duty).toBeCloseTo(9000 / 400, 4)
    expect(x.cogs).toBeCloseTo(177.5 + 22.5 + 177.5 * 0.08, 4)
  })
  it('a single-source SKU gets exactly that source\'s COGS', () => {
    expect(r('FR-BR1', '2026-05').cogs).toBeCloseTo(dom.rows.find(x => x.k === 'FR-BR1' && x.m === '2026-05').cogs, 6)
    expect(r('FR-BR1', '2026-05').src).toBe('domestic')
  })
  it('the page rebuilds previous-month fields that the server leaves out', () => {
    expect(r('FR-HP1', '2026-06')).toMatchObject({ rb: 'carried', prev: r('FR-HP1', '2026-05').cogs })
  })
  it('lists SKUs bought both domestic and import with both rates', () => {
    expect(all.bothSources[0]).toMatchObject({ key: 'FR-HP1', dRate: 200, iRate: 200 })
  })
})

describe('response shape (size stays flat as months are added)', async () => {
  const { summaryOf } = await import('../../api/product-cost.js')
  const raw = []
  for (let m = 1; m <= 12; m++) raw.push(goods(`2026-${String(m).padStart(2, '0')}-09`, `INV${m}`, 'Heel Pad', 100, 17000 + m))
  const calc = computeImport({ importRaw: raw, packagingRaw: [], mapping, pkgMaster: [], bom: [], itemMaster: new Map(), sales60: new Map(), current: [], startMonth: '2026-01', endMonth: '2026-12' })
  const sum = summaryOf(calc, '2026-12')
  it('the summary carries rows for the end month only, and gap counts instead of lists', () => {
    expect(calc.rows).toHaveLength(12)
    expect(sum.rowMonths).toEqual(['2026-12'])
    expect(sum.rows.map(r => r.m)).toEqual(['2026-12'])
    expect(sum.gaps).toBeUndefined()
    expect(sum.gapCounts).toMatchObject({ pending: 12, zeroDuty: 1, unmappedImport: 0 })
    expect(sum._detail).toBeUndefined()
  })
})

describe('server access check (/api/product-cost)', async () => {
  const { checkAccess } = await import('../../api/product-cost.js')
  const admin = ({ user = { id: 'u1' }, profile, perms = [] }) => ({
    auth: { getUser: async () => (user ? { data: { user }, error: null } : { data: null, error: { message: 'bad' } }) },
    from: table => {
      const q = { select: () => q, eq: () => (table === 'user_permissions' ? Promise.resolve({ data: perms }) : q), maybeSingle: async () => ({ data: profile }) }
      return q
    },
  })
  const req = token => ({ headers: token ? { authorization: `Bearer ${token}` } : {} })
  it('no token → 401', async () => { expect(await checkAccess(req(null), admin({}))).toMatchObject({ status: 401 }) })
  it('invalid session → 401', async () => { expect(await checkAccess(req('t'), admin({ user: null }))).toMatchObject({ status: 401 }) })
  it('inactive user → 403', async () => { expect(await checkAccess(req('t'), admin({ profile: { is_admin: true, is_active: false } }))).toMatchObject({ status: 403 }) })
  it('active admin → allowed', async () => { expect(await checkAccess(req('t'), admin({ profile: { is_admin: true, is_active: true } }))).toMatchObject({ token: 't', isAdmin: true, isReviewer: true }) })
  it('member with the old single key pnl:product-cost → allowed (counts as every source)', async () => { expect(await checkAccess(req('t'), admin({ profile: { is_admin: false, is_active: true }, perms: [{ tab: 'pnl:product-cost' }] }))).toMatchObject({ token: 't', isAdmin: false, isReviewer: false }) })
  it('member with other P&L tabs only → 403', async () => { expect(await checkAccess(req('t'), admin({ profile: { is_admin: false, is_active: true }, perms: [{ tab: 'pnl:all' }, { tab: 'pnl:shopify' }] }))).toMatchObject({ status: 403 }) })
})
