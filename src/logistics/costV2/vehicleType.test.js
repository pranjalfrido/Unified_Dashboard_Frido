import { describe, it, expect } from 'vitest'
import { vehicleTypeKind, vehicleDisplayLabel, VEHICLE_UNMAPPED } from './vehicleType.js'

describe('vehicleTypeKind', () => {
  it('registration numbers', () => {
    for (const v of ['UP78CT9664', 'MH14LB7237', 'CG08AT4826', 'rj10gb5072', 'MH 14 LB 7237', 'HR-55-AM-2288']) expect(vehicleTypeKind(v)).toBe('regno')
  })
  it('blank / zero', () => {
    for (const v of [null, undefined, '', ' ', '0', '-', 'Not specified']) expect(vehicleTypeKind(v)).toBe('blank')
  })
  it('real vehicle types stay as they are', () => {
    for (const v of ['20FT', '20 FT', 'PICKUP', '7.5T', '10MT', 'TATA ACE', '14FT', 'Pickup/10 Ft']) expect(vehicleTypeKind(v)).toBe('ok')
  })
  it('display label groups the unmapped ones only', () => {
    expect(vehicleDisplayLabel('UP78CT9664')).toBe(VEHICLE_UNMAPPED)
    expect(vehicleDisplayLabel(null)).toBe(VEHICLE_UNMAPPED)
    expect(vehicleDisplayLabel('20FT')).toBe('20FT')
  })
})
