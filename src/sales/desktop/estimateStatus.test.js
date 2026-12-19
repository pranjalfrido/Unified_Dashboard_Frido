import { describe, it, expect } from 'vitest'
import { salesEstimateInfo } from './estimateStatus.js'

const data = { flipkart: { estimatedDays: 4, latestRealDate: '2026-12-08' }, myntra: { estimatedDays: 0 } }
describe('salesEstimateInfo', () => {
  it('reports the estimated stretch for Overall and for the channel', () => {
    const a = salesEstimateInfo(data, 'all'), f = salesEstimateInfo(data, 'flipkart')
    expect(a.estimatedDays).toBe(4); expect(a.dataTill).toMatch(/8 Dec/); expect(f.note).toContain('Flipkart')
    expect(salesEstimateInfo(data, 'myntra')).toBeNull(); expect(salesEstimateInfo(data, 'amazon')).toBeNull(); expect(salesEstimateInfo(null, 'all')).toBeNull()
  })
})
