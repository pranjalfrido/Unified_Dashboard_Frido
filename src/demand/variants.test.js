import { describe, it, expect } from 'vitest'
import { isSubstitutable, variantTrigger, priceBounds, marginAt, suggestPrices, rebalanceList, clearancePrice, BELOW_FLOOR_TEXT, variantAttrs, variantLabel, sortVariantRows, groupVariantRows, medianDaysToClear, sizeRank } from './variants.js'
import { fixtureSummary as S } from './fixtures.js'
import { groupByProduct, marginAfterStatus } from './variants.js'
import { RULES } from './rules.js'
import { cook, cookAll, cookSummary } from './marginFixture.js'
import { marginBadge, ladderMinPrice } from './access.js'

const SC = cookSummary(S)
const G = groupByProduct(SC.skus)
const knee = G.get('Orthotics::Active Knee Cap Support'), slides = G.get('Footwear::Cloud Slides')
const mkSku = (o = {}) => cook({
  sku: 'S', product: 'Orthotics::P', category: 'Orthotics', subCategory: 'P', size: 'M', colour: 'Black', stock: 100, putaway: 0, notForSale: false,
  rates: { normal: 10, now: 10, forecast: 10 }, priceNow: 1000, asp: 1000, mrp: 1500, cm1PerUnit: 400, cm2PerUnit: 150, discountPct: 0.1, elasticity: { value: -1.2, estimated: true }, ...o,
})
const badgeAt = (s, p) => marginBadge(s, p)
const rawSku = () => ({ sku: 'S', priceNow: 1000, asp: 1000, cm1PerUnit: 400, cm2PerUnit: 150 })

describe('substitutability', () => {
  const a = mkSku({ sku: 'a' })
  it('colour swaps within the same size', () => expect(isSubstitutable(a, mkSku({ sku: 'b', colour: 'Beige' }))).toBe(true))
  it('sizes never swap', () => expect(isSubstitutable(a, mkSku({ sku: 'b', colour: 'Beige', size: 'L' }))).toBe(false))
  it('same size same colour is the same variant', () => expect(isSubstitutable(a, mkSku({ sku: 'b' }))).toBe(false))
  it('unknown size or colour = no swap', () => {
    expect(isSubstitutable(a, mkSku({ sku: 'b', colour: null }))).toBe(false)
    expect(isSubstitutable(a, mkSku({ sku: 'b', size: null, colour: 'Beige' }))).toBe(false)
  })
  it('unknown category (default rule) = no swap', () => {
    const x = mkSku({ sku: 'x', category: 'Mystery' }), y = mkSku({ sku: 'y', category: 'Mystery', colour: 'Beige' })
    expect(isSubstitutable(x, y)).toBe(false)
  })
  it('attributes are case-insensitive', () => expect(variantAttrs(mkSku({ size: ' M ', colour: 'BLACK' }))).toEqual({ size: 'm', colour: 'black' }))
})

describe('trigger', () => {
  it('fixture products trigger', () => {
    expect(variantTrigger(knee)).toMatchObject({ triggered: true, fast: ['KNEE-BLK-M'], slow: ['KNEE-BEI-M', 'KNEE-GRY-M'] })
    expect(variantTrigger(slides).fast).toContain('SLIDE-BLK-L')
    expect(variantTrigger(slides).slow).toEqual(['SLIDE-BEI-L', 'SLIDE-GRY-L'])
  })
  it('a single variant never triggers', () => expect(variantTrigger([mkSku()]).triggered).toBe(false))
  it('slow variants of a different size are not offered', () => {
    const f = mkSku({ sku: 'f', stock: 20 }), s = mkSku({ sku: 's', colour: 'Beige', size: 'L', stock: 5000 })
    expect(variantTrigger([f, s]).triggered).toBe(false)
  })
  it('needs cover > 90 on the slow side and < 14 on the fast side', () => {
    const slow = mkSku({ sku: 's', colour: 'Beige', stock: 5000 })
    expect(variantTrigger([mkSku({ sku: 'f', stock: 130 }), slow]).triggered).toBe(true)     // 13 days
    expect(variantTrigger([mkSku({ sku: 'f', stock: 150 }), slow]).triggered).toBe(false)    // 15 days
    expect(variantTrigger([mkSku({ sku: 'f', stock: 130 }), mkSku({ sku: 's', colour: 'Beige', stock: 900 })]).triggered).toBe(false) // 90 days is not > 90
  })
})

describe('price bounds and margins', () => {
  it('lowest price = last not-Below-floor step of the 5 % ladder, whole rupee; never below the floor', () => {
    const b = priceBounds(mkSku())                    // CM2 binds near 850 (CM2 = 150 at 1000): ladder steps 950, 900 are fine, 850 is the edge
    expect(b.canDiscount).toBe(true); expect(Number.isInteger(b.minPrice)).toBe(true)
    expect(b.minPrice).toBeLessThan(1000); expect(b.minPrice).toBeGreaterThanOrEqual(850)
    expect(badgeAt(mkSku(), b.minPrice)).not.toBe('Below floor')
    const b2 = priceBounds(mkSku({ cm2PerUnit: 500 })) // CM1 25% floor binds (~800)
    expect(b2.minPrice).toBeGreaterThanOrEqual(800); expect(badgeAt(mkSku({ cm2PerUnit: 500 }), b2.minPrice)).not.toBe('Below floor')
  })
  it('a variant already at or near its floor cannot be discounted', () => {
    const b = priceBounds(mkSku({ cm1PerUnit: 240, cm2PerUnit: 100 }))   // CM1 24% today: Below floor at the current price
    expect(b.canDiscount).toBe(false); expect(b.minPrice).toBe(1000)
  })
  it('price rise capped at +15% and never above MRP', () => {
    expect(priceBounds(mkSku()).maxPrice).toBe(1150)
    expect(priceBounds(mkSku({ mrp: 1080 })).maxPrice).toBe(1080)
  })
  it('margin view: badge only (plus CM1 % for P&L users), no rupee figures', () => {
    const m = marginAt(mkSku(), 900)
    expect(['OK', 'Low', 'Below floor']).toContain(m.badge); expect(m.cm1Pct).toBeNull()
    expect(m).not.toHaveProperty('cm1'); expect(m).not.toHaveProperty('cm2')
    const p = marginAt(cook(rawSku(), { withPct: true }), 900)
    expect(p.cm1Pct).toBeCloseTo(300 / 900)           // CM1 400 at 1000 -> 300 at 900
  })
  it('unknown margins: no bounds, no suggestion', () => {
    const s = mkSku({ cm1PerUnit: null, cm2PerUnit: null })
    expect(priceBounds(s).known).toBe(false)
    const ev = suggestPrices([mkSku({ sku: 'f', stock: 20, cm1PerUnit: null, cm2PerUnit: null }), mkSku({ sku: 's', colour: 'Beige', stock: 5000, cm1PerUnit: null, cm2PerUnit: null })])
    expect(ev.rows.every(r => !r.changed)).toBe(true)
  })
})

describe('suggestions on the fixture products', () => {
  const ev = suggestPrices(knee)
  const row = sku => ev.rows.find(r => r.sku === sku)
  it('nearly-out variant: price rise capped at +15%, margin badge after reported', () => {
    const r = row('KNEE-BLK-M')
    expect(r.newPrice).toBeLessThanOrEqual(Math.floor(999 * 1.15)); expect(r.newPrice).toBeGreaterThan(r.priceNow)
    expect(['OK', 'Low']).toContain(r.marginAfter)
    expect(r).not.toHaveProperty('cm1After'); expect(r).not.toHaveProperty('cm2After'); expect(r).not.toHaveProperty('cm1PctBefore')
    expect(ev.daysGained).toBeGreaterThan(0)
  })
  it('extra-stock variants are discounted but never to a Below-floor price, with row text when it cannot clear', () => {
    for (const k of ['KNEE-BEI-M', 'KNEE-GRY-M']) {
      const r = row(k), s = knee.find(x => x.sku === k)
      expect(r.newPrice).toBeLessThan(r.priceNow); expect(badgeAt(s, r.newPrice)).not.toBe('Below floor');
      expect(r.belowFloor).toBe(true); expect(r.note).toBe(BELOW_FLOOR_TEXT)
    }
  })
  it('revenue gained this month, days to clear, estimated elasticity flagged; no CM2 figure', () => {
    expect(ev.revenueGain30).toBeGreaterThan(0); expect(ev).not.toHaveProperty('cm2Gain30'); expect(ev.daysToClear).toBeGreaterThan(0)
    expect(row('KNEE-BEI-M').estimated).toBe(true)
  })
  it('thin-margin variant gets no discount at all (and the row text)', () => {
    const e2 = suggestPrices(slides), r = e2.rows.find(x => x.sku === 'SLIDE-GRY-L')
    expect(r.newPrice).toBe(r.priceNow); expect(r.note).toBe(BELOW_FLOOR_TEXT)
  })
  it('out-of-stock fast variant: no useless price rise', () => {
    const r = suggestPrices(slides).rows.find(x => x.sku === 'SLIDE-BLK-L')
    expect(r.newPrice).toBe(r.priceNow)
  })
  it('measured elasticity is used when present', () => {
    const k2 = knee.map(s => ({ ...s, elasticity: { value: -2.5, nSteps: 4, estimated: false } }))
    const e2 = suggestPrices(k2)
    expect(e2.rows.find(r => r.sku === 'KNEE-BEI-M').estimated).toBe(false)
    expect(e2.rows.find(r => r.sku === 'KNEE-BEI-M').rateAfter).toBeGreaterThan(ev.rows.find(r => r.sku === 'KNEE-BEI-M').rateAfter)
  })
})

describe('dynamic inputs', () => {
  it('switch share moves demand from the fast to the extra-stock variant', () => {
    const a = suggestPrices(knee, { switchShare: 0 }), b = suggestPrices(knee, { switchShare: 0.5 })
    const r = (e, k) => e.rows.find(x => x.sku === k)
    expect(r(b, 'KNEE-BEI-M').rateAfter).toBeGreaterThan(r(a, 'KNEE-BEI-M').rateAfter)
    expect(r(b, 'KNEE-BLK-M').rateAfter).toBeLessThan(r(a, 'KNEE-BLK-M').rateAfter)
    expect(b.daysGained).toBeGreaterThan(a.daysGained)
  })
  it('typed price per variant is respected inside the rails and clamped outside', () => {
    const ok = suggestPrices(knee, { pricesBySku: { 'KNEE-BEI-M': 850 } }).rows.find(r => r.sku === 'KNEE-BEI-M')
    expect(ok.newPrice).toBe(850); expect(ok.marginAfter).not.toBe('Below floor')
    const low = suggestPrices(knee, { pricesBySku: { 'KNEE-BEI-M': 300 } }).rows.find(r => r.sku === 'KNEE-BEI-M')
    const lo = priceBounds(knee.find(s => s.sku === 'KNEE-BEI-M')).minPrice
    expect(low.newPrice).toBe(lo); expect(badgeAt(knee.find(s => s.sku === 'KNEE-BEI-M'), low.newPrice)).not.toBe('Below floor'); expect(low.note).toMatch(/floor/i)
    const hi = suggestPrices(knee, { pricesBySku: { 'KNEE-BLK-M': 5000 } }).rows.find(r => r.sku === 'KNEE-BLK-M')
    expect(hi.newPrice).toBeLessThanOrEqual(Math.floor(999 * 1.15))
  })
})

describe('never applied to', () => {
  it('not-for-sale items', () => {
    const k = knee.map(s => (s.sku === 'KNEE-BEI-M' ? { ...s, notForSale: true } : s))
    expect(suggestPrices(k).rows.find(r => r.sku === 'KNEE-BEI-M').changed).toBe(false)
    expect(variantTrigger(k).slow).not.toContain('KNEE-BEI-M')
  })
  it('variants already discounted more than 30%', () => {
    const k = knee.map(s => (s.sku === 'KNEE-BEI-M' ? { ...s, discountPct: 0.35 } : s))
    const r = suggestPrices(k).rows.find(x => x.sku === 'KNEE-BEI-M')
    expect(r.changed).toBe(false); expect(r.blocked).toMatch(/30%/)
  })
  it('products in a live sale event', () => {
    const ev = suggestPrices(knee, {}, { liveSaleEvent: true })
    expect(ev.rows.every(r => !r.changed)).toBe(true)
    const ev2 = suggestPrices(knee, {}, { saleProducts: new Set(['Orthotics::Active Knee Cap Support']) })
    expect(ev2.rows.every(r => !r.changed)).toBe(true)
  })
})

describe('property: no suggestion ever loses money', () => {
  let seed = 12345
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
  const between = (a, b) => a + rnd() * (b - a)
  it('300 random products: any changed price keeps CM2 >= 0, discounts keep CM1 >= floor, rises <= +15% and <= MRP', () => {
    let changed = 0, discounts = 0
    for (let i = 0; i < 300; i++) {
      const price = Math.round(between(100, 5000)), cat = ['Orthotics', 'Footwear', 'Mystery'][i % 3]
      const mkRaw = (sku, size, colour, stock, normal) => {
        const cm1 = Math.round(price * between(-0.1, 0.7))
        return { sku, category: cat, product: `${cat}::X`, subCategory: 'X', size, colour, stock, putaway: 0, notForSale: false, rates: { normal, now: normal, forecast: normal }, priceNow: price, asp: price, mrp: Math.round(price * between(1, 1.6)),
          cm1PerUnit: cm1, cm2PerUnit: Math.round(cm1 - price * between(0, 0.4)), discountPct: between(0, 0.4), elasticity: rnd() < 0.5 ? { value: -between(0.3, 3), estimated: false } : undefined }
      }
      const raw = [mkRaw('a', 'M', 'Black', Math.round(between(0, 200)), between(1, 40)), mkRaw('b', 'M', 'Beige', Math.round(between(0, 8000)), between(0, 10)), mkRaw('c', 'M', 'Grey', Math.round(between(0, 8000)), between(0, 10)), mkRaw('d', 'L', 'Black', Math.round(between(0, 800)), between(0, 30))]
      const skus = cookAll(raw)
      const ev = suggestPrices(skus, { switchShare: between(0, 0.8), pricesBySku: rnd() < 0.3 ? { b: Math.round(between(1, price * 2)), a: Math.round(between(1, price * 2)) } : {} })
      for (const r of ev.rows) {
        const s = skus.find(x => x.sku === r.sku), w = raw.find(x => x.sku === r.sku)
        if (!r.changed) continue
        changed++
        expect(r.newPrice).toBeLessThanOrEqual(Math.floor(price * (1 + RULES.priceRiseCap) + 1e-6))
        expect(r.newPrice).toBeLessThanOrEqual(Math.max(s.mrp, price))
        if (r.newPrice < r.priceNow) {
          discounts++
          expect(badgeAt(s, r.newPrice)).not.toBe('Below floor'); expect(s.discountPct).toBeLessThanOrEqual(0.3)
          // ground truth from the raw fixture: the ladder is conservative, so the real floors hold
          const d = r.newPrice - r.priceNow
          expect(w.cm2PerUnit + d).toBeGreaterThanOrEqual(-1e-9); expect((w.cm1PerUnit + d) / r.newPrice).toBeGreaterThanOrEqual(RULES.cm1Floor - 1e-9)
        }
        expect(Number.isFinite(r.rateAfter)).toBe(true)
      }
    }
    expect(changed).toBeGreaterThan(50); expect(discounts).toBeGreaterThan(10)
  })
})

describe('clearance price and rebalance list', () => {
  it('clearance price never lands on a Below-floor price; dead stock goes to the lowest allowed price', () => {
    const dead = SC.skus.find(s => s.sku === 'FW-SLIDE-OLD')
    const c = clearancePrice(dead)
    expect(c.price).toBeLessThan(dead.priceNow); expect(c.price).toBeGreaterThanOrEqual(priceBounds(dead).minPrice)
    expect(marginAt(dead, c.price).badge).not.toBe('Below floor')
  })
  it('thin margin / not for sale / heavily discounted get no price', () => {
    expect(clearancePrice(SC.skus.find(s => s.sku === 'SLIDE-GRY-L')).price).toBeNull()
    expect(clearancePrice(SC.skus.find(s => s.sku === 'SPARE-CASTOR-WHEEL')).price).toBeNull()
    expect(clearancePrice({ ...SC.skus.find(s => s.sku === 'FW-SLIDE-OLD'), discountPct: 0.4 }).note).toMatch(BELOW_FLOOR_TEXT)
  })
  it('all products to rebalance, sorted by revenue kept', () => {
    const l = rebalanceList(SC)
    expect(l.map(x => x.key).sort()).toEqual(['Footwear::Cloud Slides', 'Orthotics::Active Knee Cap Support'])
    expect(l[0].revenueKept).toBeGreaterThanOrEqual(l[1].revenueKept)
  })
})

describe('review fixes 30 Dec: variant labels, grouping, median days', () => {
  it('label = colour · size · code, with ? when unknown', () => {
    expect(variantLabel({ sku: 'A-1', colour: 'Black', size: 'M' }).text).toBe('Black · M · A-1')
    expect(variantLabel({ sku: 'A-2', colour: 'Black', size: null, sizeKnown: false }).text).toBe('Black · size ? · A-2')
    expect(variantLabel({ sku: 'A-3', colour: 'Grey', size: 'L', sizeKnown: false }).size).toBe('size ?')
    expect(variantLabel({ sku: 'A-4', size: 'S' }).text).toBe('colour ? · S · A-4')
  })
  it('natural size order', () => {
    const rows = ['XL', 'S', 'XXL', 'M', 'XS', 'L'].map((size, i) => ({ sku: 'K' + i, colour: 'Black', size }))
    expect(sortVariantRows(rows).map(r => r.size)).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL'])
    expect(sizeRank('9')).toBeLessThan(sizeRank('10')); expect(sizeRank('XXL')).toBeLessThan(sizeRank('9'))
  })
  it('group by colour then size; unknown colour last', () => {
    const g = groupVariantRows([{ sku: '1', colour: 'Grey', size: 'L' }, { sku: '2', colour: 'Black', size: 'L' }, { sku: '3', colour: null, size: 'M' }, { sku: '4', colour: 'Black', size: 'M' }])
    expect(g.map(x => x.colour)).toEqual(['Black', 'Grey', 'colour ?']); expect(g[0].rows.map(r => r.sku)).toEqual(['4', '2'])
  })
  it('suggestPrices rows carry labels and are sorted', () => {
    const ev = suggestPrices(knee)
    expect(ev.rows[0]).toHaveProperty('label'); expect(ev.rows[0].label).toBe(`${variantLabel(knee.find(s => s.sku === ev.rows[0].sku)).text}`)
    expect(ev.rows.map(r => r.colour)).toEqual([...ev.rows.map(r => r.colour)].sort())
  })
  it('median days to clear is a weighted median, never a sum', () => {
    expect(medianDaysToClear([{ daysToClear: 400, revenueKept: 1 }, { daysToClear: 50, revenueKept: 100 }, { daysToClear: 90, revenueKept: 100 }])).toBe(90)
    expect(medianDaysToClear([{ daysToClear: 10 }, { daysToClear: 30 }, { daysToClear: 20 }])).toBe(20)
    expect(medianDaysToClear([{ daysToClear: null }])).toBeNull()
    expect(medianDaysToClear([{ daysToClear: 300, revenueKept: 5 }, { daysToClear: 300, revenueKept: 5 }])).toBe(300)
  })
})

describe('margin after badge', () => {
  it('OK / Low / Below floor from CM1 % vs the floor', () => {
    expect(marginAfterStatus({ cm1PctAfter: 0.4 }, 0.25)).toBe('OK')
    expect(marginAfterStatus({ cm1PctAfter: 0.27 }, 0.25)).toBe('Low')
    expect(marginAfterStatus({ cm1PctAfter: 0.2 }, 0.25)).toBe('Below floor')
    expect(marginAfterStatus({ cm1PctAfter: 0.5, belowFloor: true }, 0.25)).toBe('Below floor')
    expect(marginAfterStatus({ cm1PctAfter: null }, 0.25)).toBeNull()
  })
  it('every evaluated row carries a marginAfter status', () => {
    const ev = suggestPrices([mkSku({ sku: 'f', stock: 20 }), mkSku({ sku: 's', colour: 'Beige', stock: 5000 })])
    for (const r of ev.rows) expect(['OK', 'Low', 'Below floor', null]).toContain(r.marginAfter)
  })
})

describe('margin badge ladder (server view)', () => {
  const raw = { sku: 'R', priceNow: 1000, asp: 1000, cm1PerUnit: 400, cm2PerUnit: 150 }
  const lad = cook(raw, { withPct: true })
  it('the browser payload has the ladder and CM1 % only', () => {
    expect(lad.ml).toHaveLength(13); expect(lad.cm1Pct).toBeCloseTo(0.4)
    for (const k of ['cm1PerUnit', 'cm2PerUnit', 'unitCost', 'floorPrice', 'lowPrice']) expect(lad).not.toHaveProperty(k)
    expect(cook(raw)).not.toHaveProperty('cm1Pct')
  })
  it('marginBadge: at or above today uses step 0, between steps takes the worse of the two', () => {
    const s = { priceNow: 1000, ml: 'OOLLBBBBBBBBB' }
    expect(marginBadge(s, 1000)).toBe('OK'); expect(marginBadge(s, 1200)).toBe('OK')
    expect(marginBadge(s, 950)).toBe('OK'); expect(marginBadge(s, 900)).toBe('Low')
    expect(marginBadge(s, 925)).toBe('Low')     // between OK (950) and Low (900): worse
    expect(marginBadge(s, 850)).toBe('Low'); expect(marginBadge(s, 800)).toBe('Below floor')
    expect(marginBadge(s, 880)).toBe('Low'); expect(marginBadge(s, 820)).toBe('Below floor')
    expect(marginBadge(s, 300)).toBe('Below floor')           // beyond the ladder
    expect(marginBadge({ priceNow: 1000 }, 900)).toBeNull(); expect(marginBadge({ ml: 'O' }, 900)).toBeNull()
  })
  it('ladderMinPrice: lowest whole-rupee price on the last non-B step; no discount when step 1 is B', () => {
    expect(ladderMinPrice({ priceNow: 1000, ml: 'OOLLBBBBBBBBB' })).toBe(850)
    expect(ladderMinPrice({ priceNow: 999, ml: 'OOLLBBBBBBBBB' })).toBe(Math.ceil(999 * 0.85))
    expect(ladderMinPrice({ priceNow: 1000, ml: 'OBBBBBBBBBBBB' })).toBe(1000)
    expect(ladderMinPrice({ priceNow: 1000, ml: 'BBBBBBBBBBBBB' })).toBe(1000)
    expect(ladderMinPrice({ priceNow: 1000, ml: 'OOOOOOOOOOOOO' })).toBe(400)
    expect(ladderMinPrice({ priceNow: 1000 })).toBeNull()
  })
  it('ladder follows the rules: Below floor = CM1 < 25 % or CM2 < 0; Low = within 5 points above the floor', () => {
    // CM1 400 / CM2 150 at 1000: at 850 CM1 250 (29 %) CM2 0 -> OK/Low edge; at 800 CM2 -50 -> B
    const ml = lad.ml
    expect(ml[0]).toBe('O'); expect(ml[3]).not.toBe('B'); expect(ml[4]).toBe('B')    // 850 ok, 800 below (CM2 < 0)
    const thin = cook({ ...raw, cm1PerUnit: 270, cm2PerUnit: 270 }).ml                // 27 % today: Low, then Below floor
    expect(thin[0]).toBe('L'); expect(thin[1]).toBe('B')
  })
})
