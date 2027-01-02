// Realistic small summary (30 SKUs) in the shape of docs/demand/PAYLOAD_SCHEMA.md `summary.json`. Deterministic, JSON-safe.
// Used by tests and offline UI dev. asOf 2026-12-30.
const AS_OF = '2026-12-30'

// r15 payload shape: best window per size {d7,d15,d30:{rate,start,end,days}}; rates.best = the 30-day one
const bw = (b, f) => ({
  d7: { rate: b * 1.3 * f, start: '2026-10-05', end: '2026-10-11', days: 7 },
  d15: { rate: b * 1.15 * f, start: '2026-10-01', end: '2026-10-15', days: 15 },
  d30: { rate: b * f, start: '2026-09-25', end: '2026-10-24', days: 30 },
})

function mk(o) {
  const normal = o.normal ?? 0
  const now = o.now ?? normal
  const rates = {
    now, normal, best: o.best ?? normal * 1.3, forecast: o.forecast ?? normal,
    forecastLow: (o.forecast ?? normal) * 0.8, forecastHigh: (o.forecast ?? normal) * 1.25,
  }
  const asp = o.asp ?? 1000
  const unitCost = o.unitCost === undefined ? Math.round(asp * 0.45) : o.unitCost
  const cm1 = o.cm1PerUnit === undefined ? Math.round(asp * 0.40) : o.cm1PerUnit
  const cm2 = o.cm2PerUnit === undefined ? Math.round(asp * 0.18) : o.cm2PerUnit
  const category = o.category, subCategory = o.subCategory
  return {
    sku: o.sku, product: `${category}::${subCategory}`, name: o.name ?? subCategory, category, subCategory,
    source: o.source ?? 'Domestic', size: o.size ?? null, colour: o.colour ?? null, attrFrom: o.size || o.colour ? 'master' : 'sku',
    vendor: o.vendor ?? 'Vendor A', carton: o.carton ?? 10, moq: o.moq ?? null,
    lt: o.lt === undefined ? 25 : o.lt, ltFrom: o.lt === null ? 'default' : 'master',
    stock: o.stock ?? 0, putaway: o.putaway ?? 0, openPo: o.openPo ?? 0, backlog: o.backlog ?? 0,
    stockByWh: { PNQ: Math.round((o.stock ?? 0) * 0.6), GGN: (o.stock ?? 0) - Math.round((o.stock ?? 0) * 0.6) },
    channels90: { D2C: Math.round(normal * 90 * 0.5), Amazon: Math.round(normal * 90 * 0.5) },
    rates, best: {
      w7: { rate: rates.best * 1.1, start: '2026-10-05', end: '2026-10-11', adSpend: 40000 },
      w15: { rate: rates.best, start: '2026-10-01', end: '2026-10-15', adSpend: 80000 },
      w30: { rate: rates.best * 0.92, start: '2026-09-25', end: '2026-10-24', adSpend: 150000 },
    },
    bestW: bw(rates.best, 1), bestWx: bw(rates.best, 0.9), bestEst: !!o.bestEst,
    sigma: o.sigma ?? normal * 0.6,
    abc: o.abc ?? 'B', xyz: o.xyz ?? 'X', rev12m: o.rev12m ?? Math.round(normal * 365 * asp),
    lifecycle: o.lifecycle ?? 'Stable', why: o.why ?? null,
    trend: o.trend ?? (normal ? now / normal - 1 : 0), yoy30: o.yoy30 ?? 0.1, yoyQ: o.yoyQ ?? 0.1,
    firstSale: o.firstSale ?? '2024-06-01', lastSale: o.lastSale ?? '2026-12-29', lastGrn: o.lastGrn ?? '2026-11-20', lastGrnQty: o.lastGrnQty ?? 200,
    inStockDays90: o.inStockDays90 ?? 88, soldWhileOos90: o.soldWhileOos90 ?? 0, lostUnits90: o.lostUnits90 ?? 0,
    asp, unitCost, cm1PerUnit: cm1, cm2PerUnit: cm2,
    mrp: o.mrp ?? Math.round(asp * 1.25), priceNow: o.priceNow ?? asp, priceMax: o.priceMax ?? Math.round(asp * 1.25), discountPct: o.discountPct ?? 0.2,
    elasticity: o.elasticity ?? { value: -1.2, nSteps: 0, estimated: true },
    lastAdPush: o.lastAdPush === undefined ? { start: '2026-10-01', end: '2026-10-15', adSpend: 80000 } : o.lastAdPush,
    // Marketing push (generator): x = uplift multiplier on days with ad spend >= threshold; from 'default' = estimated 1.5x
    push: o.push === undefined ? { x: 1.5, from: 'default', daysOn: 0, daysOff: 0, threshold: null, adPerDay: null } : o.push,
    lastPush: o.lastPush === undefined ? (o.lastAdPush === null ? null : { start: '2026-10-01', end: '2026-10-15', adSpend: 80000, x: null }) : o.lastPush,   // x null = push window found but not measured (r9: a measured lastPush.x beats every estimate, so the default fixtures keep none)
    notForSale: !!o.notForSale,
    poAssumed: !!o.poAssumed, poLeftOut: o.poLeftOut ?? !!o.poAssumed, poConverted: o.poConverted ?? 0, poAssumedLines: o.poAssumedLines || [], openPoSuspect: !!o.openPoSuspect, openPoRaw: o.openPoRaw ?? (o.openPo ?? 0), openPoSuspectQty: o.openPoSuspectQty ?? 0, openPoEta: o.openPoEta ?? null,
    costEstimate: o.costEstimate === undefined ? (unitCost == null ? null : false) : o.costEstimate, costNote: o.costNote ?? null,
    sizeKnown: o.sizeKnown === undefined ? !!o.size : o.sizeKnown,
    slowDead: o.slowDead ?? null, lastSaleDays: o.lastSaleDays ?? 1, doi: o.doi ?? (normal ? Math.round((o.stock ?? 0) / normal) : null),
  }
}

const EF = 'Ergo Furniture', MOB = 'Mobility', PIL = 'Pillows', ORT = 'Orthotics', CUS = 'Cushions', FW = 'Footwear'

const skus = [
  // 1. Import with stock-outs (Vajra Gaming Chair-like): growing, supply-limited, backlog from pre-orders
  mk({ sku: 'VAJRA-GC-BLK', category: EF, subCategory: 'Vajra Gaming Chair', source: 'Import', lt: 75, carton: 1, vendor: 'Shenzhen Seating', abc: 'A', xyz: 'Y',
    stock: 40, putaway: 0, openPo: 300, backlog: 25, now: 4.1, normal: 7.6, best: 9.8, forecast: 9.0, sigma: 3.2, lifecycle: 'Growing', why: 'supply',
    asp: 14500, unitCost: 6200, cm1PerUnit: 5600, cm2PerUnit: 2400, soldWhileOos90: 34, lostUnits90: 120, inStockDays90: 58, yoy30: 0.4, yoyQ: 0.5, size: 'Standard', colour: 'Black' }),
  // 2. Fallen star: strong, in stock, selling 40%+ below normal
  mk({ sku: 'WCH-ELEC-FOLD', category: MOB, subCategory: 'Foldable Electric Wheelchair', source: 'Import', lt: 80, carton: 1, vendor: 'Ningbo Mobility', abc: 'A', xyz: 'Y',
    stock: 700, openPo: 0, now: 2.2, normal: 9.5, forecast: 3.5, best: 12, sigma: 4, lifecycle: 'Fallen star', why: 'demand', asp: 38000, unitCost: 21000, cm1PerUnit: 11000, cm2PerUnit: 5500, yoy30: -0.45, yoyQ: -0.2 }),
  // 3. Seasonal (Dec peak), in-house
  mk({ sku: 'PIL-TRAVEL-NECK', category: PIL, subCategory: 'Travel Neck Pillow', source: 'In-house', lt: 10, carton: 20, vendor: 'Frido Plant', abc: 'A', xyz: 'Z',
    stock: 180, openPo: 0, now: 24, normal: 14, forecast: 12, best: 28, sigma: 9, lifecycle: 'Seasonal', asp: 799, unitCost: 280, cm1PerUnit: 380, cm2PerUnit: 150, trend: 0.7 }),
  // 4. New product
  mk({ sku: 'EF-DESK-PRO', category: EF, subCategory: 'Ergo Desk Pro', source: 'Import', lt: null, carton: 2, vendor: 'Guangzhou Desks', abc: 'B', xyz: 'Y',
    stock: 60, openPo: 400, now: 3.2, normal: 3.0, forecast: 3.4, sigma: 1.5, lifecycle: 'New', firstSale: '2026-11-10', asp: 24000, unitCost: 11000, cm1PerUnit: 8800, cm2PerUnit: 4000, yoy30: null, yoyQ: null, inStockDays90: 50 }),
  // 5. Steady A item
  mk({ sku: 'ORT-HEEL-PROT', category: ORT, subCategory: 'Heel Protector', source: 'Domestic', lt: 25, carton: 50, vendor: 'Pune Moulders', abc: 'A', xyz: 'X',
    stock: 2000, putaway: 100, openPo: 600, now: 31, normal: 30, forecast: 32, sigma: 8, asp: 549, unitCost: 160, cm1PerUnit: 280, cm2PerUnit: 120 }),
  // 6. Overstock
  mk({ sku: 'CUS-SEAT-CLASSIC', category: CUS, subCategory: 'Seat Cushion Classic', source: 'Domestic', lt: 20, carton: 10, vendor: 'Vendor B', abc: 'C', xyz: 'X',
    stock: 1200, now: 8, normal: 8, forecast: 8, sigma: 3, lastSaleDays: 1, asp: 899, unitCost: 330, cm1PerUnit: 400, cm2PerUnit: 130, lifecycle: 'Declining', yoy30: -0.3 }),
  // 7. Dead stock
  mk({ sku: 'FW-SLIDE-OLD', category: FW, subCategory: 'Slides Old Season', source: 'Domestic', lt: 30, carton: 12, vendor: 'Vendor C', abc: 'C', xyz: 'Z',
    stock: 600, now: 0, normal: 0, forecast: 0, sigma: 0, lifecycle: 'Dormant', slowDead: 'Dead', lastSale: '2026-05-02', lastSaleDays: 242, doi: null, asp: 699, unitCost: 250, cm1PerUnit: 300, cm2PerUnit: 100, lastGrn: '2025-12-10', lostUnits90: 0 }),
  // 8. Not for sale (spare)
  mk({ sku: 'SPARE-CASTOR-WHEEL', category: 'Spare Parts', subCategory: 'Chair Castor Wheel', source: 'Import', lt: 60, carton: 100, vendor: 'Shenzhen Seating', abc: 'C', xyz: 'Y',
    stock: 1200, now: 5, normal: 5, forecast: 5, notForSale: true, slowDead: 'Slow', doi: 240, asp: 120, unitCost: 40, cm1PerUnit: 50, cm2PerUnit: 20 }),

  // Variant-balance product 1: Active Knee Cap Support (Orthotics), size M/L, colours Black/Beige/Grey. Black M is nearly out.
  mk({ sku: 'KNEE-BLK-M', category: ORT, subCategory: 'Active Knee Cap Support', name: 'Active Knee Cap Support', size: 'M', colour: 'Black', stock: 90, normal: 12, now: 12, forecast: 13, abc: 'A', carton: 25, lt: 25, asp: 999, unitCost: 330, cm1PerUnit: 430, cm2PerUnit: 190, lifecycle: 'Stable', why: 'supply', priceNow: 999, mrp: 1299 }),
  mk({ sku: 'KNEE-BLK-L', category: ORT, subCategory: 'Active Knee Cap Support', size: 'L', colour: 'Black', stock: 420, normal: 10, now: 10, forecast: 10, abc: 'A', carton: 25, lt: 25, asp: 999, unitCost: 330, cm1PerUnit: 430, cm2PerUnit: 190, priceNow: 999, mrp: 1299 }),
  mk({ sku: 'KNEE-BEI-M', category: ORT, subCategory: 'Active Knee Cap Support', size: 'M', colour: 'Beige', stock: 1100, normal: 2.5, now: 2.5, forecast: 2.5, abc: 'C', carton: 25, lt: 25, asp: 999, unitCost: 330, cm1PerUnit: 430, cm2PerUnit: 190, slowDead: 'Slow', doi: 440, priceNow: 999, mrp: 1299, discountPct: 0.2 }),
  mk({ sku: 'KNEE-GRY-M', category: ORT, subCategory: 'Active Knee Cap Support', size: 'M', colour: 'Grey', stock: 950, normal: 3, now: 3, forecast: 3, abc: 'C', carton: 25, lt: 25, asp: 999, unitCost: 330, cm1PerUnit: 430, cm2PerUnit: 190, slowDead: 'Slow', doi: 316, priceNow: 999, mrp: 1299, discountPct: 0.2 }),

  // Variant-balance product 2: Cloud Slides (Footwear). Black L out, Beige L/Grey L slow, M sizes fine
  mk({ sku: 'SLIDE-BLK-L', category: FW, subCategory: 'Cloud Slides', size: 'L', colour: 'Black', stock: 0, backlog: 6, normal: 9, now: 5, forecast: 9, abc: 'A', carton: 12, lt: 30, asp: 1299, unitCost: 450, cm1PerUnit: 600, cm2PerUnit: 260, why: 'supply', priceNow: 1299, mrp: 1799, lostUnits90: 90 }),
  mk({ sku: 'SLIDE-BEI-L', category: FW, subCategory: 'Cloud Slides', size: 'L', colour: 'Beige', stock: 700, normal: 3, now: 3, forecast: 3, abc: 'C', carton: 12, lt: 30, asp: 1299, unitCost: 450, cm1PerUnit: 600, cm2PerUnit: 260, slowDead: 'Slow', doi: 233, priceNow: 1299, mrp: 1799 }),
  mk({ sku: 'SLIDE-GRY-L', category: FW, subCategory: 'Cloud Slides', size: 'L', colour: 'Grey', stock: 500, normal: 4, now: 4, forecast: 4, abc: 'C', carton: 12, lt: 30, asp: 1299, unitCost: 450, cm1PerUnit: 130, cm2PerUnit: -20, slowDead: 'Slow', doi: 125, priceNow: 1299, mrp: 1799, discountPct: 0.2 }), // thin margin: floors cannot be met
  mk({ sku: 'SLIDE-BLK-M', category: FW, subCategory: 'Cloud Slides', size: 'M', colour: 'Black', stock: 260, normal: 7, now: 7, forecast: 7, abc: 'B', carton: 12, lt: 30, asp: 1299, unitCost: 450, cm1PerUnit: 600, cm2PerUnit: 260, priceNow: 1299, mrp: 1799 }),
]

// Review-fix cases (30 Dec)
skus.push(
  // placeholder PO (99,990) on a fast seller: excluded from available, flagged 'po-suspect'
  mk({ sku: 'RF-PO-SUSPECT', category: ORT, subCategory: 'Ankle Brace', source: 'Domestic', lt: 25, carton: 10, abc: 'B', stock: 150, normal: 12, now: 12, forecast: 12, asp: 799, unitCost: 260, openPo: 0, openPoSuspect: true, openPoRaw: 99990, openPoSuspectQty: 99990 }),
  // no cost at all
  mk({ sku: 'RF-NO-COST', category: CUS, subCategory: 'Lumbar Roll', source: 'Domestic', lt: 25, carton: 10, abc: 'C', stock: 100, normal: 6, now: 6, forecast: 6, asp: 599, unitCost: null, cm1PerUnit: null, cm2PerUnit: null }),
  // cost from the July rate card / last PO price
  mk({ sku: 'RF-EST-COST', category: CUS, subCategory: 'Gel Back Rest', source: 'Domestic', lt: 25, carton: 10, abc: 'C', stock: 100, normal: 6, now: 6, forecast: 6, asp: 699, unitCost: 240, costEstimate: true, costNote: 'July rate card' }),
  // size unknown (sku parse failed): shows 'size ?'
  mk({ sku: 'RF-UNK-SIZE', category: ORT, subCategory: 'Elbow Sleeve', source: 'Domestic', lt: 25, carton: 10, abc: 'B', colour: 'Black', size: null, sizeKnown: false, stock: 400, normal: 5, now: 5, forecast: 5, asp: 499 }),
  // backlog larger than stock: cover shows 0 d, backlog days
  mk({ sku: 'RF-BACKLOG', category: MOB, subCategory: 'Rollator', source: 'Import', lt: 70, carton: 1, abc: 'B', stock: 10, backlog: 80, normal: 4, now: 4, forecast: 4, asp: 9000, unitCost: 4000 }),
  // overdue with a stock-out gap (class C: Overdue chip rather than Critical)
  mk({ sku: 'RF-GAP-C', category: FW, subCategory: 'Gap Slides', source: 'Domestic', lt: 30, carton: 12, abc: 'C', stock: 60, normal: 6, now: 6, forecast: 6, asp: 999, unitCost: 350 }),
)

// Push uplift fixtures: own measurement (sku), sub-category fallback, low response; the rest stay 'default' (estimated 1.5x)
const setPush = (id, x, from, extra = {}) => { const s = skus.find(k => k.sku === id); s.push = { x, from, daysOn: 40, daysOff: 200, threshold: 1500, adPerDay: 2600, ...extra } }
setPush('ORT-HEEL-PROT', 1.8, 'sku'); setPush('PIL-TRAVEL-NECK', 2.1, 'sku'); setPush('KNEE-BLK-M', 1.6, 'sku'); setPush('KNEE-BLK-L', 1.5, 'subcategory')
setPush('CUS-SEAT-CLASSIC', 1.05, 'sku'); setPush('SLIDE-BEI-L', 1.7, 'sku'); setPush('KNEE-BEI-M', 1.4, 'subcategory'); setPush('EF-DESK-PRO', 1.3, 'sku')
skus.find(k => k.sku === 'FW-SLIDE-OLD').lastPush = null

// Fillers (args: sku, category, subCategory, source, lt, stock, normal demand/day, abc): steady, order-now, critical, watch, dormant.
const filler = [
  ['FIL-POS-CUSH', ORT, 'Posture Cushion', 'Domestic', 25, 2500, 35, 'B'],
  ['FIL-LUMBAR', ORT, 'Lumbar Support Belt', 'Domestic', 25, 60, 10, 'A'],        // critical
  ['FIL-KNEE-STRAP', ORT, 'Knee Strap', 'Domestic', 20, 900, 15, 'B'],
  ['FIL-WRIST', ORT, 'Wrist Support', 'Domestic', 20, 300, 12, 'B'],              // order now
  ['FIL-MEM-PIL', PIL, 'Memory Foam Pillow', 'In-house', 10, 700, 20, 'B'],
  ['FIL-CERV-PIL', PIL, 'Cervical Pillow', 'In-house', 10, 30, 12, 'A'],          // critical
  ['FIL-GEL-CUSH', CUS, 'Gel Seat Cushion', 'Domestic', 25, 900, 20, 'B'],
  ['FIL-WHEEL-STD', MOB, 'Standard Wheelchair', 'Import', 70, 700, 4, 'B'],
  ['FIL-WALKER', MOB, 'Folding Walker', 'Import', 70, 210, 1.5, 'C'],              // watch (cover < 1.5 x LT)
  ['FIL-ERGO-CHAIR', EF, 'Ergo Chair Basic', 'Import', 75, 600, 3.5, 'B'],
  ['FIL-FOOT-REST', EF, 'Foot Rest', 'Domestic', 25, 400, 6, 'C'],
  ['FIL-INSOLE', ORT, 'Daily Insole', 'Domestic', 20, 2500, 40, 'A'],
  ['FIL-HEATPAD', PIL, 'Heat Pad', 'Domestic', 25, 340, 5, 'C'],
  ['FIL-DORMANT-BAG', MOB, 'Carry Bag Old', 'Domestic', 20, 80, 0, 'C'],
]
for (const [sku, cat, sub, src, lt, stock, norm, abc] of filler) {
  const dormant = norm === 0
  skus.push(mk({ sku, category: cat, subCategory: sub, source: src, lt, stock, normal: norm, now: norm, abc, carton: src === 'Import' ? 2 : 10,
    lifecycle: sku === 'FIL-MEM-PIL' || sku === 'FIL-ERGO-CHAIR' ? 'Growing' : 'Stable',
    ...(dormant ? { lifecycle: 'Dormant', slowDead: 'Dead', lastSaleDays: 120, doi: null, lastSale: '2026-09-01' } : {}) }))
}

// Slow / dead labels follow Inventory Health's sub-category rules (scripts/generate-inv-cache.mjs: DEAD_STOCK_DOI 200, SLOW_MOVING_DOI 45,
// SUBCAT_QTY_FLOOR 50): a sub-category is listed when stock > 50 and (not sold or DOI > 45). r9: a SKU is Slow when listed and its own cover > 45 d,
// Dead ONLY when it has stock and no sale in 90 days (cover never makes a SKU Dead).
// The nightly generator does this for real; the fixture mirrors it so the UI sees a consistent payload.
const bySub = new Map()
for (const s of skus) { if (!bySub.has(s.product)) bySub.set(s.product, []); bySub.get(s.product).push(s) }
for (const list of bySub.values()) {
  const inv = list.reduce((a, s) => a + s.stock, 0), avg = list.reduce((a, s) => a + s.rates.normal, 0)
  const notSold = avg <= 0, doi = notSold ? Math.round(inv) : Math.floor(inv / avg)
  const listed = inv > 50 && (notSold || doi > 45)
  for (const s of list) {
    s.doi = s.rates.normal > 0 ? Math.floor(s.stock / s.rates.normal) : (s.stock > 0 ? Math.round(s.stock) : null)
    const noSale90 = s.lastSaleDays == null || s.lastSaleDays > 90
    s.slowDead = s.stock <= 0 ? null : noSale90 ? 'Dead' : listed && (s.rates.normal <= 0 || s.doi > 45) ? 'Slow' : null
  }
}

const products = []
const seen = new Map()
skus.forEach((s, i) => {
  let p = seen.get(s.product)
  if (!p) { p = { key: s.product, name: s.subCategory, category: s.category, subCategory: s.subCategory, source: s.source, skuIdx: [] }; seen.set(s.product, p); products.push(p) }
  p.skuIdx.push(i)
})
for (const p of products) { const b = p.skuIdx.reduce((a, i) => a + skus[i].rates.best, 0); p.bestW = bw(b, 1); p.bestWx = bw(b, 0.9) }

const mo = arr => arr
export const fixtureSummary = {
  asOf: AS_OF, stockAsOf: '2026-12-30T05:30:00.000Z', generatedAt: '2026-12-30T06:10:00.000Z',
  firstSalesDate: '2024-06-01', firstStockDate: '2024-05-01',
  sourceDefaults: { Import: { lt: 75, review: 30, floorDays: 30 }, Domestic: { lt: 25, review: 14, floorDays: 10 }, 'In-house': { lt: 10, review: 7, floorDays: 7 } },
  seasonality: {
    [PIL]: mo([1.15, 0.9, 0.8, 0.8, 0.85, 0.8, 0.8, 0.9, 1.0, 1.1, 1.25, 1.35]),
    [ORT]: mo([1.0, 0.95, 0.95, 1.0, 1.0, 0.95, 0.9, 1.0, 1.05, 1.05, 1.05, 1.1]),
    [EF]: mo([1.12, 0.95, 0.9, 0.9, 0.95, 0.95, 0.95, 1.0, 1.0, 1.05, 1.1, 1.1]),
    [MOB]: mo([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
    [CUS]: mo([1.0, 0.95, 0.95, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0, 1.05, 1.05, 1.05]),
    [FW]: mo([0.8, 0.9, 1.1, 1.3, 1.3, 1.1, 0.9, 0.9, 1.0, 1.0, 0.9, 0.8]),
  },
  seasonalityYoY: { [PIL]: 0.12, [ORT]: 0.08, [EF]: 0.3, [MOB]: -0.05, [CUS]: -0.1, [FW]: 0.0 },
  yoy: {
    windows: { thisStart: '2025-12-29', thisEnd: '2026-12-29', lastStart: '2024-12-29', lastEnd: '2025-12-29' },
    byCategory: {
      [PIL]: { lfl: -0.12, total: -0.05, mixChanged: false, newShare: 0.1, skusBoth: 6, skusAll: 7 },
      [CUS]: { lfl: -0.31, total: 0.2, mixChanged: true, newShare: 0.6, skusBoth: 4, skusAll: 9 },
      [EF]: { lfl: 0.3, total: 0.35, mixChanged: false, newShare: 0.05, skusBoth: 5, skusAll: 6 },
    },
    all: { lfl: -0.05, total: 0.1, mixChanged: false, newShare: 0.2, skusBoth: 15, skusAll: 22 },
    byProduct: {
      'Pillows::Travel Neck Pillow': { lfl: -0.12, total: -0.1, mixChanged: false, newShare: 0.05, skusBoth: 3, skusAll: 3 },
      'Cushions::Seat Cushion Classic': { lfl: -0.31, total: 0.9, mixChanged: true, newShare: 0.7, skusBoth: 1, skusAll: 3 },
    },
  },
  salesYoY: {
    windows: { thisStart: '2025-12-29', thisEnd: '2026-12-29', lastStart: '2024-12-29', lastEnd: '2025-12-29' },
    all: { unitsThis: 1200, unitsLast: 800, revThis: 2400000, revLast: 1800000, unitsYoy: 0.5, revYoy: 0.3333 },
    byCategory: { [PIL]: { unitsThis: 500, unitsLast: 400, revThis: 900000, revLast: 800000, unitsYoy: 0.25, revYoy: 0.125 } },
    byProduct: { 'Pillows::Travel Neck Pillow': { unitsThis: 300, unitsLast: 200, revThis: 600000, revLast: 450000, unitsYoy: 0.5, revYoy: 0.3333 } },
    bySku: {},
  },
  seasonalityByProduct: { 'Pillows::Travel Neck Pillow': [1.3, 0.8, 0.7, 0.7, 0.8, 0.8, 0.8, 0.9, 1.0, 1.1, 1.3, 1.5] },
  trend12ByProduct: { 'Pillows::Travel Neck Pillow': 0.18 },
  growth: {
    last30VsLY: 0.14, lastQuarterVsLY: 0.11, avgMonthlyGrowth12m: 0.012, inStockDaysShare90: 0.93,
    likeForLike: { last30: 0.14, lastQuarter: 0.11, skus: 30 }, total: { last30: 0.21, lastQuarter: 0.17 },
    byCategory: { [ORT]: { likeForLike: { last30: 0.09, lastQuarter: 0.07, skus: 12 }, total: { last30: 0.12, lastQuarter: 0.1 } } },
  },
  pushBySubCategory: { 'Orthotics::Active Knee Cap Support': { x: 1.5, skus: 2 }, 'Footwear::Cloud Slides': { x: 1.6, skus: 1 } },
  noCostSkus: ['RF-NO-COST'],
  warnings: ['Lead_Time blank for 1 SKU: source default used'],
  products, skus,
}
export const fixtureToday = AS_OF
export default fixtureSummary
