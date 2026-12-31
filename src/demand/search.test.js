import { describe, it, expect } from 'vitest'
import { matchSearch, searchActive } from './search.js'
describe('table search', () => {
  it('empty matches everything', () => { expect(matchSearch('', 'a')).toBe(true); expect(matchSearch('  ', 'a')).toBe(true); expect(searchActive('  ')).toBe(false) })
  it('matches SKU, product and category, any order, case-insensitive', () => {
    expect(matchSearch('fr-pfc', 'FR-PFC-G1', 'Portable Floor Chair', 'Ergo Furniture')).toBe(true)
    expect(matchSearch('floor ergo', 'FR-PFC-G1', 'Portable Floor Chair', 'Ergo Furniture')).toBe(true)
    expect(matchSearch('pillow', 'FR-PFC-G1', 'Portable Floor Chair', 'Ergo Furniture')).toBe(false)
  })
  it('does not match across fields by accident', () => { expect(matchSearch('g1portable', 'FR-PFC-G1', 'Portable Floor Chair')).toBe(false) })
  it('accepts arrays of fields (e.g. all variants of a product)', () => { expect(matchSearch('g1', 'Chair', ['FR-A-B1', 'FR-A-G1'])).toBe(true) })
})
