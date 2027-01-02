import { describe, it, expect } from 'vitest'
import { isInternalVendor, lastRealVendor } from './vendor.js'
describe('r26 last real vendor', () => {
  it('flags return / internal / facility names', () => {
    for (const v of ['VADGAON_RETURN', 'Vadgaon_Mobility', 'Frido_Sudhawadi', 'Internal Transfer', 'Frido_Returns', '', null]) expect(isInternalVendor(v)).toBe(true)
    for (const v of ['Shree Foam Industries', 'ABC Polymers Pvt Ltd']) expect(isInternalVendor(v)).toBe(false)
  })
  it('uses the SKU vendor when real', () => { expect(lastRealVendor([{ vendor: 'Shree Foam' }])).toBe('Shree Foam') })
  it('skips a return vendor and takes another variant, then the newest real PO line', () => {
    expect(lastRealVendor([{ vendor: 'VADGAON_RETURN' }, { vendor: 'Good Vendor' }])).toBe('Good Vendor')
    expect(lastRealVendor([{ vendor: 'VADGAON_RETURN', openPoLines: [{ vendor: 'Old Co', created: '2026-01-01' }, { vendor: 'Vadgaon_Mobility', created: '2026-12-01' }, { vendor: 'New Co', created: '2026-06-01' }] }])).toBe('New Co')
  })
  it('null when nothing real', () => { expect(lastRealVendor([{ vendor: 'VADGAON_RETURN' }])).toBe(null); expect(lastRealVendor([])).toBe(null) })
})
