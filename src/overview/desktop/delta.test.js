import { describe, it, expect } from 'vitest'
import { deltaView } from './delta.js'
describe('deltaView', () => {
  it('under 0.05 is a grey zero with no arrow', () => {
    expect(deltaView(0.04)).toMatchObject({ zero: true, arrow: '', text: '0.0%' }); expect(deltaView(-0.049)).toMatchObject({ zero: true })
    expect(deltaView(0.04, { unit: 'pts' })).toMatchObject({ zero: true, text: '0.0 pt' })
  })
  it('direction-aware colour', () => {
    expect(deltaView(3.2)).toMatchObject({ arrow: '▲', good: true, text: '3.2%' }); expect(deltaView(-3.2)).toMatchObject({ arrow: '▼', good: false })
    expect(deltaView(1, { lowerIsBetter: true })).toMatchObject({ arrow: '▲', good: false }); expect(deltaView(-0.8, { lowerIsBetter: true, unit: 'pts' })).toMatchObject({ good: true, text: '0.8 pt' })
  })
  it('0.05 itself counts as a change; null stays null', () => { expect(deltaView(0.05).zero).toBe(false); expect(deltaView(null)).toBe(null) })
})
