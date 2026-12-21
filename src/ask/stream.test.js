import { describe, it, expect } from 'vitest'
import { readStream, sendFailureMessage } from './mockData.js'
import { addStep } from './thinkingSteps.js'

// NavAI Phase 2: the NDJSON reply of /api/pulse (status lines, pings, one answer), split across chunks at any byte.
const body = lines => {
  const text = lines.map(l => JSON.stringify(l)).join('\n') + '\n'
  const bytes = new TextEncoder().encode(text)
  const parts = [bytes.slice(0, 7), bytes.slice(7, 61), bytes.slice(61)]
  let i = 0
  return { body: { getReader: () => ({ read: async () => (i < parts.length ? { done: false, value: parts[i++] } : { done: true }) }) } }
}

describe('readStream', () => {
  it('passes status lines on and returns the answer', async () => {
    const seen = []
    const ans = await readStream(body([
      { type: 'status', id: 'access', text: 'Checking your access', state: 'done', ms: 0 },
      { type: 'status', id: 's1', text: 'Understanding the question', state: 'start' },
      { type: 'ping' },
      { type: 'status', id: 's1', text: 'Understanding the question', state: 'done', ms: 4100 },
      { type: 'answer', text: '**₹5.03 Cr**', model: 'claude-sonnet-4-6', tableKeys: [] },
    ]), ev => seen.push(ev))
    expect(seen.map(s => `${s.id}:${s.state}`)).toEqual(['access:done', 's1:start', 's1:done'])
    expect(ans.text).toBe('**₹5.03 Cr**')
  })
  it('an error line throws the same message the UI shows for that status', async () => {
    await expect(readStream(body([{ type: 'status', id: 's1', text: 'x', state: 'start' }, { type: 'error', status: 502, error: 'I ran 2 data requests; nothing came back.' }]), () => {}))
      .rejects.toThrow('I ran 2 data requests; nothing came back.')
  })
  it('a stream that ends without an answer is an error, never an empty answer', async () => {
    await expect(readStream(body([{ type: 'ping' }]), () => {})).rejects.toThrow(sendFailureMessage(502, ''))
  })
})

describe('addStep', () => {
  it('one row per step id, latest state wins', () => {
    let s = addStep([], { id: 'a', text: 'A', state: 'start' })
    s = addStep(s, { id: 'b', text: 'B', state: 'start' })
    s = addStep(s, { id: 'a', text: 'A', state: 'done', ms: 1200 })
    expect(s).toEqual([{ id: 'a', text: 'A', state: 'done', ms: 1200 }, { id: 'b', text: 'B', state: 'start', ms: undefined }])
  })
})
