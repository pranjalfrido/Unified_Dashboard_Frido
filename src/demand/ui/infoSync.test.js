import { describe, it, expect } from 'vitest'
import { INFO2, INFO_PLAIN } from './infoText2.js'

const KEYS = ['abcClass', 'xyzClass', 'lifecycle', 'backlog', 'gap', 'lostInGap', 'orderBy', 'orderCalendar', 'growthLfl', 'growthTotal', 'whatIf', 'supplyLimited', 'demandLimited', 'variantProducts', 'availabilityPct', 'daysToClear', 'seasonality', 'yoy']

describe('plain-word info texts (shared with docs/demand/HOW_IT_WORKS.md)', () => {
  it.each(KEYS)('%s exists, is non-empty and at most 400 characters', k => {
    for (const src of [INFO_PLAIN, INFO2]) {
      expect(typeof src[k]).toBe('string')
      expect(src[k].trim().length).toBeGreaterThan(0)
      expect(src[k].length).toBeLessThanOrEqual(400)
    }
  })
})
