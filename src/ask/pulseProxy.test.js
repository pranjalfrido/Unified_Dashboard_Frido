/* global process */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// api/pulse.js with the stream: Supabase and the connector are stubbed; no network.
vi.mock('@supabase/supabase-js', () => {
  const q = result => {
    const chain = { select: () => chain, eq: () => chain, limit: () => Promise.resolve(result), single: () => Promise.resolve(result), then: (r, j) => Promise.resolve(result).then(r, j) }
    return chain
  }
  return {
    createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'suraj.s@myfrido.com' } }, error: null }) },
      from: table => (table === 'user_profiles'
        ? q({ data: { is_active: true, is_admin: true }, error: null })
        : q({ data: [{ tab: 'ask' }], error: null })),
    }),
  }
})

const { default: handler } = await import('../../api/pulse.js')

function mockRes() {
  const res = { statusCode: 200, headers: {}, chunks: [], body: null, writableEnded: false, listeners: {} }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.status = c => { res.statusCode = c; return res }
  res.json = b => { res.body = b; res.writableEnded = true; return res }
  res.write = c => { res.chunks.push(typeof c === 'string' ? c : new TextDecoder().decode(c)); return true }
  res.end = () => { res.writableEnded = true; (res.listeners.close || []).forEach(f => f()); return res }
  res.on = (ev, f) => { (res.listeners[ev] ||= []).push(f); return res }
  return res
}
const req = body => ({ method: 'POST', body: { callerToken: 't', messages: [{ role: 'user', content: 'sales mtd' }], ...body } })
const ndjson = (lines, failAfter) => {
  const enc = new TextEncoder()
  let i = 0
  return {
    ok: true, status: 200,
    headers: new Headers({ 'content-type': 'application/x-ndjson' }),
    body: { getReader: () => ({
      read: async () => {
        if (failAfter != null && i >= failAfter) throw new Error('socket hang up')
        return i < lines.length ? { done: false, value: enc.encode(JSON.stringify(lines[i++]) + '\n') } : { done: true }
      },
      cancel: async () => {},
    }) },
  }
}
const jsonReply = obj => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => obj })

let sent
beforeEach(() => {
  process.env.SUPABASE_PROJECT_URL = 'http://sb'; process.env.SUPABASE_SECRET_KEY = 'k'
  process.env.CONNECTOR_URL = 'http://conn'; process.env.CONNECTOR_API_KEY = 'k'
  sent = null
})
afterEach(() => vi.unstubAllGlobals())
const stubConnector = reply => vi.stubGlobal('fetch', async (url, opts) => { sent = JSON.parse(opts.body); return reply })
const lines = res => res.chunks.join('').split('\n').filter(Boolean).map(l => JSON.parse(l))

describe('api/pulse.js streaming', () => {
  it('passes the NDJSON through after one "Checking your access" line', async () => {
    stubConnector(ndjson([{ type: 'status', id: 's1', text: 'Reading sales', state: 'start' }, { type: 'answer', text: 'ok' }]))
    const res = mockRes()
    await handler(req({ stream: true }), res)
    expect(sent.stream).toBe(true)
    expect(res.headers['content-type']).toMatch(/x-ndjson/)
    expect(lines(res).map(l => l.type + ':' + (l.id || ''))).toEqual(['status:access', 'status:s1', 'answer:'])
  })
  it('old connector or streaming off: JSON reply is returned as JSON', async () => {
    stubConnector(jsonReply({ text: 'ok', model: 'm' }))
    const res = mockRes()
    await handler(req({ stream: true }), res)
    expect(res.body).toEqual({ text: 'ok', model: 'm' })
    expect(res.chunks).toEqual([])
  })
  it('without stream:true the connector is not asked to stream', async () => {
    stubConnector(jsonReply({ text: 'ok' }))
    await handler(req({}), mockRes())
    expect('stream' in sent).toBe(false)
  })
  it('a connector that drops mid-stream ends with an error line, not a crash', async () => {
    stubConnector(ndjson([{ type: 'status', id: 's1', text: 'x', state: 'start' }, { type: 'answer', text: 'never' }], 1))
    const res = mockRes()
    await handler(req({ stream: true }), res)
    const out = lines(res)
    expect(out.at(-1)).toMatchObject({ type: 'error', status: 502 })
    expect(res.writableEnded).toBe(true)
  })
})
