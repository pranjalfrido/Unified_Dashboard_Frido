import { describe, it, expect } from 'vitest'
import { cleanName } from './kit.jsx'

describe('cleanName', () => {
  it('turns a broken apostrophe into an apostrophe', () => { expect(cleanName('Frido Men\uFFFDs Formal')).toBe("Frido Men's Formal") })
  it('drops other broken characters and leaves clean text alone', () => {
    expect(cleanName('Protector Grey\uFFFD- 60')).toBe('Protector Grey- 60')
    expect(cleanName('Plain name')).toBe('Plain name')
    expect(cleanName(null)).toBe(null)
  })
})
