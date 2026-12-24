import { describe, it, expect, vi } from 'vitest'
import { channelRows, channelGroups } from './channelsData.js'
import { CHANNEL_GROUPS, getChannelGroup } from '../../config/channelGroups.js'

const chMap = {
  Shopify: { rev: 1000, netRev: 700, orders: 10 }, Amazon: { rev: 500, netRev: 400, orders: 5 },
  Myntra: { rev: 200, netRev: 120, orders: 4 }, Blinkit: { rev: 100, netRev: 90, orders: 2 },
  EBO: { rev: 300, netRev: 280, orders: 3 }, offline_sales: { rev: 50, netRev: 50, orders: 1 },
}
const prevChMap = { Shopify: { rev: 800, netRev: 600 }, Amazon: { rev: 400, netRev: 300 }, Myntra: { rev: 400, netRev: 200 } }
const dailyArr = [{ date: 'a', Shopify: 400, Amazon: 200, Myntra: 100, EBO: 100 }, { date: 'b', Shopify: 600, Amazon: 300, Myntra: 100, Blinkit: 100, EBO: 200, offline_sales: 50 }]
// returned revenue and the gross it is divided by (that gross need not equal chMap.rev)
const retParts = { Shopify: { ret: 210, gross: 1050 }, Amazon: { ret: 50, gross: 520 }, Myntra: { ret: 80, gross: 190 }, EBO: { ret: 15, gross: 300 }, Blinkit: null }

const build = (mode = 'gross', map = chMap) => {
  const t = channelRows({ chMap: map, prevChMap, dailyArr, mode })
  return { t, g: channelGroups([...t.rows, ...t.folded], t.total, retParts) }
}

describe('channel group config', () => {
  it('maps by internal key, 5 groups in order', () => {
    expect(CHANNEL_GROUPS.map(g => g.label)).toEqual(['D2C', 'EBO', 'Offline Sales', 'Marketplace', 'International'])
    expect(getChannelGroup('Shopify').label).toBe('D2C')
    expect(getChannelGroup('offline_sales').label).toBe('Offline Sales')
    expect(getChannelGroup('CRED').label).toBe('Marketplace')
  })
  it('an unknown channel goes to a visible Other group with one warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { g } = build('gross', { ...chMap, NewApp: { rev: 40, netRev: 30, orders: 2 } })
    const other = g.find(x => x.groupId === 'other')
    expect(other.children.map(r => r.key)).toEqual(['NewApp'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('NewApp')
    warn.mockRestore()
  })
})

describe('channelGroups', () => {
  const { t, g } = build()
  const by = Object.fromEntries(g.map(x => [x.name, x]))
  it('groups sorted by value, children sorted inside; values and shares add up', () => {
    expect(g.map(x => x.name)).toEqual(['D2C', 'Marketplace', 'EBO', 'Offline Sales'])
    expect(by.Marketplace.children.map(r => r.key)).toEqual(['Amazon', 'Myntra', 'Blinkit'])
    expect(g.reduce((s, x) => s + x.value, 0)).toBe(t.sum)
    expect(g.reduce((s, x) => s + x.share, 0)).toBeCloseTo(100)
  })
  it('Marketplace: sums, vs prev from summed amounts, AOV, other basis, daily trend, share of group', () => {
    const m = by.Marketplace
    expect(m.value).toBe(800); expect(m.orders).toBe(11); expect(m.other).toBe(610)
    expect(m.delta).toBeCloseTo((800 / 800 - 1) * 100) // previous 400 + 400 (Blinkit had none)
    expect(m.aov).toBeCloseTo(800 / 11)
    expect(m.spark).toEqual([300, 500])
    expect(m.children.map(r => Math.round(r.shareOfGroup))).toEqual([63, 25, 13])
  })
  it('Return % = summed returned ÷ summed gross, children without data left out of both', () => {
    expect(by.Marketplace.returnPct).toBeCloseTo((50 + 80) / (520 + 190) * 100)
    expect(by['Offline Sales'].returnPct).toBe(null)
    expect(by.D2C.returnPct).toBeCloseTo(20)
  })
  it('net mode sums net values', () => {
    const m = build('net').g.find(x => x.name === 'Marketplace')
    expect(m.value).toBe(610); expect(m.other).toBe(800)
  })
})
