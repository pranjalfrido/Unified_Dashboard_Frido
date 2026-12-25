/* global process */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// 👍 / 👎: the browser helper (sendRating) and the api/pulse.js "feedback" branch. Supabase and the connector are stubbed.
let profile = { is_active: true, is_admin: false }, grant = [{ tab: 'ask' }]
vi.mock('@supabase/supabase-js', () => {
  const q = result => {
    const chain = { select: () => chain, eq: () => chain, limit: () => Promise.resolve(result()), single: () => Promise.resolve(result()), then: (r, j) => Promise.resolve(result()).then(r, j) }
    return chain
  }
  return {
    createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'someone@myfrido.com' } }, error: null }) },
      from: table => (table === 'user_profiles' ? q(() => ({ data: profile, error: null })) : q(() => ({ data: grant, error: null }))),
    }),
  }
})
const { default: handler, feedbackBody } = await import('../../api/pulse.js')
const { sendRating } = await import('./mockData.js')

const mockRes = () => {
  const res = { statusCode: 200, headers: {}, body: null }
  res.setHeader = (k, v) => { res.headers[k] = v }
  res.status = c => { res.statusCode = c; return res }
  res.json = b => { res.body = b; return res }
  res.end = () => res
  return res
}
const fbReq = body => ({ method: 'POST', body: { action: 'feedback', callerToken: 't', rating: 'down', question: 'sales mtd', answer: '₹1.2 Cr', ...body } })
let calls
beforeEach(() => {
  process.env.SUPABASE_PROJECT_URL = 'http://sb'; process.env.SUPABASE_SECRET_KEY = 'k'
  process.env.CONNECTOR_URL = 'http://conn'; process.env.CONNECTOR_API_KEY = 'k'
  profile = { is_active: true, is_admin: false }; grant = [{ tab: 'ask' }]
  calls = []
  vi.stubGlobal('fetch', async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body), headers: opts.headers }); return { ok: true, status: 200, json: async () => ({ ok: true }) } })
})
afterEach(() => vi.unstubAllGlobals())

describe('feedbackBody', () => {
  it('keeps up/down + question, trims sizes', () => {
    const b = feedbackBody({ rating: 'up', question: ' q '.repeat(400), answer: 'a'.repeat(5000), note: 'n'.repeat(400), ms: 1234.4 })
    expect(b.rating).toBe('up'); expect(b.question.length).toBe(500); expect(b.answer.length).toBe(4000); expect(b.note.length).toBe(300); expect(b.ms).toBe(1234); expect(b.path).toBe('ask')
  })
  it('null without a valid rating or question', () => {
    expect(feedbackBody({ rating: 'meh', question: 'x' })).toBeNull()
    expect(feedbackBody({ rating: 'up', question: '  ' })).toBeNull()
  })
})

describe('api/pulse.js action feedback', () => {
  it('forwards to the connector /feedback with the key, no messages needed', async () => {
    const res = mockRes()
    await handler(fbReq({}), res)
    expect(res.statusCode).toBe(200); expect(res.body).toEqual({ ok: true })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('http://conn/feedback')
    expect(calls[0].headers['x-api-key']).toBe('k')
    expect(calls[0].body).toMatchObject({ rating: 'down', question: 'sales mtd', answer: '₹1.2 Cr', role: 'user', channel: 'ask' })
  })
  it('400 on a bad rating; 401 without a login; nothing forwarded', async () => {
    const r1 = mockRes(); await handler(fbReq({ rating: 'x' }), r1); expect(r1.statusCode).toBe(400)
    const r2 = mockRes(); await handler(fbReq({ callerToken: '' }), r2); expect(r2.statusCode).toBe(401)
    expect(calls).toHaveLength(0)
  })
  it('403 without NavAI access', async () => {
    grant = []
    const res = mockRes(); await handler(fbReq({}), res)
    expect(res.statusCode).toBe(403); expect(calls).toHaveLength(0)
  })
  it('502 when the connector fails', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 500 }))
    const res = mockRes(); await handler(fbReq({}), res)
    expect(res.statusCode).toBe(502)
  })
  it('a normal chat request still needs messages', async () => {
    const res = mockRes(); await handler({ method: 'POST', body: { callerToken: 't' } }, res)
    expect(res.statusCode).toBe(400); expect(res.body.error).toMatch(/messages/)
  })
})

describe('sendRating (browser)', () => {
  it('posts action feedback and resolves true', async () => {
    let sent
    const ok = await sendRating({ rating: 'up', question: 'q', answer: 'a', callerToken: 'tok', fetchImpl: async (u, o) => { sent = { u, b: JSON.parse(o.body) }; return { ok: true } } })
    expect(ok).toBe(true); expect(sent.u).toBe('/api/pulse'); expect(sent.b).toMatchObject({ action: 'feedback', rating: 'up', callerToken: 'tok', question: 'q', answer: 'a' })
  })
  it('false without a token, on a bad rating, or on a network error', async () => {
    const f = async () => ({ ok: true })
    expect(await sendRating({ rating: 'up', question: 'q', answer: 'a', fetchImpl: f })).toBe(false)
    expect(await sendRating({ rating: 'x', question: 'q', answer: 'a', callerToken: 't', fetchImpl: f })).toBe(false)
    expect(await sendRating({ rating: 'down', question: 'q', answer: 'a', callerToken: 't', fetchImpl: async () => { throw new Error('net') } })).toBe(false)
  })
})
