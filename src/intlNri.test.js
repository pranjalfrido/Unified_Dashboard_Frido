import { describe, it, expect } from 'vitest'
import { nriSQL, shapeNri } from '../api/_intlNri.js'
import { INTL_QUERIES } from '../api/_intlSales.js'

describe('International India link / NRI check (api/_intlNri.js)', () => {
  const q = nriSQL()
  it('is part of intl_sales and returns counts only, never emails or phones', () => {
    expect(INTL_QUERIES.nri).toBe(q)
    const out = q.slice(q.lastIndexOf('SELECT p, store'))
    expect(out).not.toMatch(/\br\.|nraw|inem/) // the last step only sees the flags, not the raw contact fields
    expect(out).toMatch(/COUNTIF\(f_email OR f_phone OR f_addr OR f_loc\) AS flagged/)
  })
  it('reads the three Shopify stores (latest batch per order) and Indian-store buyers, without staff emails', () => {
    for (const t of ['Frido_Shopify_USA_orders', 'Frido_Shopify_UAE_orders', 'Frido_Shopify_UK_orders']) expect(q).toContain(t)
    expect(q).toMatch(/QUALIFY ROW_NUMBER\(\) OVER \(PARTITION BY store, oid ORDER BY rt DESC\) = 1/)
    expect(q).toContain('fact_shopify_myfrido_mobility_all_orders')
    expect(q).toMatch(/myfrido\|arcatron\|frido/)
    expect(q).toMatch(/platform = 'Shopify' AND p IS NOT NULL AND NOT cxl/)
  })
  it('an Indian mobile is +91 / 0091 / 91 and 10 digits from 6-9', () => {
    const re = /^(\+91|0091|91)[6-9][0-9]{9}$/
    expect(q).toContain(String.raw`^(\+91|0091|91)[6-9][0-9]{9}$`)
    expect(re.test('+919876543210')).toBe(true)
    expect(re.test('919876543210')).toBe(true)
    expect(re.test('+19145551234')).toBe(false) // a US number starting 914
    expect(re.test('+971501234567')).toBe(false)
  })
  it('shapes rows', () => {
    expect(shapeNri([{ p: 'cur', store: 'Shopify UAE', orders: 10, ex: '100', flagged: 2, flagged_ex: 30, f_email: 2, f_phone: 0, f_addr: null, f_loc: 1 }]))
      .toEqual([{ p: 'cur', store: 'Shopify UAE', orders: 10, ex: 100, flagged: 2, flaggedEx: 30, email: 2, phone: 0, addr: 0, locale: 1 }])
  })
})
