import { describe, it, expect } from 'vitest'
import { eboSubOf, d2cSubOf } from './desktop/channelView.js'
import { eboSubChannelCondition, buildQuery } from '../../api/_bq.js'

describe('EBO MyFrido / Mobility sub-tab', () => {
  it('eboSubOf reads only the EBO values of filters.subChannel', () => {
    expect(eboSubOf({ subChannel: 'EBO-MyFrido' })).toBe('MyFrido')
    expect(eboSubOf({ subChannel: 'EBO-Mobility' })).toBe('Mobility')
    expect(eboSubOf({ subChannel: '' })).toBe(null)
    expect(eboSubOf({ subChannel: 'Mobility' })).toBe(null) // D2C's value is not an EBO sub-tab
    expect(d2cSubOf({ subChannel: 'EBO-Mobility' })).toBe(null) // and the EBO value is not a D2C sub-tab
  })

  it('the SQL rule: #FM order with a Mobility / spare-part product = Mobility, everything else = MyFrido', () => {
    const mob = eboSubChannelCondition('EBO-Mobility')
    const my = eboSubChannelCondition('EBO-MyFrido')
    for (const c of [mob, my]) expect(c).toContain("u.Channel = 'Retail' AND u.SubChannel = 'Retail Store'")
    expect(mob).toContain("LIKE '#FM%'")
    expect(my).toContain("NOT (COALESCE(u.OrderId, '') LIKE '#FM%'")
    expect(eboSubChannelCondition('Mobility')).toBe(null)
    expect(eboSubChannelCondition('')).toBe(null)
  })

  it('buildQuery applies it only for the EBO values', () => {
    expect(buildQuery('2026-11-01', '2026-11-30', { subChannel: 'EBO-Mobility' })).toContain("LIKE '#FM%'")
    expect(buildQuery('2026-11-01', '2026-11-30', { subChannel: 'Mobility' })).not.toContain("LIKE '#FM%'")
    expect(buildQuery('2026-11-01', '2026-11-30', { subChannel: 'Mobility' })).toContain("u.SubChannel = 'Mobility'")
  })

  it('the raw-table form (eboReturnReasons) uses unprefixed columns', () => {
    const c = eboSubChannelCondition('EBO-MyFrido', { prefix: '', categoryCol: 'Category' })
    expect(c).toContain("Channel = 'Retail' AND SubChannel = 'Retail Store'")
    expect(c).not.toContain('u.')
    expect(c).not.toContain('im.')
  })
})
