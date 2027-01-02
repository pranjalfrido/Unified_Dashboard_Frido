import { describe, it, expect } from 'vitest'
import { shortAction } from './product.js'
describe('r26 shortAction', () => {
  it('one short line', () => {
    expect(shortAction(['Order 120 now (arrives ~5 Mar)', 'Expedite PO PO-7 (ETA 17 Mar) — gap 12 d'])).toBe('Expedite 1 PO · gap 12 d')
    expect(shortAction(['Order 9 now', '2 POs to expedite (worst: A, gap 27 d)'])).toBe('Expedite 2 POs · gap 27 d')
    expect(shortAction(['Order 120 now (arrives ~5 Mar)'])).toBe('Order 120 now')
    expect(shortAction([])).toBe(null)
  })
})
