import { describe, it, expect } from 'vitest'
import { requestKey, isStale, gate, createSessionCache } from './staleGate.js'

describe('staleGate', () => {
  const a = requestKey('2026-12-01', '2026-12-12', 'all', [])
  const b = requestKey('2026-12-01', '2026-12-15', 'all', [])
  it('key mismatch -> loading state (null)', () => {
    expect(isStale(a, b)).toBe(true)
    expect(gate({ x: 1 }, a, b)).toBeNull()
  })
  it('match -> data', () => {
    const d = { x: 1 }
    expect(isStale(a, a)).toBe(false)
    expect(gate(d, a, a)).toBe(d)
  })
  it('no payload yet -> loading', () => {
    expect(gate(null, a, a)).toBeNull()
    expect(gate({ x: 1 }, null, a)).toBeNull()
  })
  it('a filter or comparison change changes the key', () => {
    expect(requestKey('s', 'e', 'forward')).not.toBe(requestKey('s', 'e', 'reverse'))
    expect(requestKey('s', 'e', ['A'])).not.toBe(requestKey('s', 'e', ['B']))
  })
  it('cached range is instant', () => {
    const c = createSessionCache(2)
    c.set(a, { v: 'A' }); c.set(b, { v: 'B' })
    expect(c.get(a).v).toBe('A')
    c.set('z', { v: 'Z' })           // evicts least recently used (b)
    expect(c.has(b)).toBe(false)
    expect(c.has(a)).toBe(true)
  })
})
