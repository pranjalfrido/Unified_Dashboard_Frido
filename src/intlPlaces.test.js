import { describe, it, expect } from 'vitest'
import { placesSQL, shapePlaces, CITY_ALIAS, EMIRATE_OF, titleCase } from '../api/_intlPlaces.js'
import { INTL_QUERIES, intlBaseSQL } from '../api/_intlSales.js'

describe('International by state and city (api/_intlPlaces.js)', () => {
  it('the base query carries the shipping city and state of both platforms', () => {
    const b = intlBaseSQL()
    expect(b).toMatch(/shipping_city AS city_raw, shipping_state AS state_raw/)
    expect(b).toMatch(/CAST\(City AS STRING\), CAST\(State AS STRING\)/)
    expect(INTL_QUERIES.places).toBe(placesSQL())
  })
  it('aliases and emirates apply to UAE addresses only; Amazon UAE cities outside the list are "outside"', () => {
    const q = placesSQL()
    expect(q).toMatch(/LEFT JOIN alias a ON pk\.country = 'UAE' AND a\.k = pk\.ck/)
    expect(q).toMatch(/LEFT JOIN emir e ON pa\.country = 'UAE' AND e\.k = pa\.city/)
    expect(q).toMatch(/IF\(platform = 'Amazon' AND city IS NOT NULL, 'outside', NULL\)/)
    expect(q).toMatch(/WHEN 'UK' THEN IF\(st IN \('england', 'scotland', 'wales', 'northern ireland'\), st, NULL\)/)
    expect(q).toMatch(/NOT cxl/)
  })
  it('alias targets are keys of the same shape (lower case, single spaces) and every emirate maps to itself', () => {
    for (const v of Object.values(CITY_ALIAS)) expect(v).toBe(v.toLowerCase().replace(/\s+/g, ' ').trim())
    expect(CITY_ALIAS['أبوظبي']).toBe('abu dhabi')
    expect(CITY_ALIAS.alain).toBe('al ain')
    expect(EMIRATE_OF['al ain']).toBe('abu dhabi')
    expect(EMIRATE_OF['ras al khaimah']).toBe('ras al khaimah')
  })
  it('shapes rows and title-cases names', () => {
    expect(shapePlaces([{ country: 'US', region: 'texas', city: 'fort worth', ex: '100.5', orders: 2, prev_ex: null, prev_orders: 0 }]))
      .toEqual([{ country: 'US', region: 'texas', city: 'fort worth', ex: 100.5, orders: 2, prevEx: 0, prevOrders: 0 }])
    expect(titleCase('ras al khaimah')).toBe('Ras Al Khaimah')
  })
})
