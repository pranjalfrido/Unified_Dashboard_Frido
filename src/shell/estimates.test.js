import { describe, it, expect } from 'vitest'
import { headerStatusText, estimatedPillText, estimateNote, markEstimated, reportedFootText, headerStatusIsWarn } from './estimates.js'

describe('estimate helpers', () => {
  it('writes the header status', () => {
    expect(headerStatusText({ dataTill: '16 Dec', estimatedDays: 4 })).toBe('Data till 16 Dec · 4 days estimated')
    expect(headerStatusText({ dataTill: '16 Dec', estimatedDays: 1 })).toBe('Data till 16 Dec · 1 day estimated')
    expect(headerStatusText({ comingIn: 1 })).toBe('1 day still coming in')
    expect(headerStatusIsWarn({ estimatedDays: 0 })).toBe(false)
  })
  it('pill and note', () => {
    expect(estimatedPillText(4)).toBe('incl. 4 estimated days')
    const n = estimateNote({ dataTill: '16 Dec', estimatedDays: 4, reported: '₹67.54 L', total: '₹76.08 L', reportedOnly: ['Category matrix'] })
    expect(n).toContain('4 days after 16 Dec are estimated'); expect(n).toContain('₹67.54 L of ₹76.08 L'); expect(n).toContain('Category matrix use reported days only')
    expect(reportedFootText('₹67.54 L', '₹76.08 L')).toBe('Reported days only: ₹67.54 L of ₹76.08 L')
  })
  it('marks the estimated stretch', () => {
    const m = markEstimated([{ d: 1 }, { d: 2 }, { d: 3 }], r => r.d >= 2)
    expect(m.firstEst).toBe(1); expect(m.rows.map(r => r.est)).toEqual([false, true, true])
    expect(markEstimated([{ d: 1 }], () => false).firstEst).toBe(-1)
  })
})
