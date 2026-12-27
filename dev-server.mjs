// Minimal local dev API server — mirrors Vercel's routing for api/*.js
// Usage: node dev-server.mjs
// Loads GCP SA key from sa_key.json at repo root (same as _bq.js does for local dev)
import { createServer } from 'http'
import { readFileSync } from 'fs'
import { URL } from 'url'

// Load .env.local manually
try {
  const env = readFileSync('.env.local', 'utf8')
  for (const line of env.split('\n')) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m) process.env[m[1].trim()] = m[2].trim()
  }
} catch {}

const PORT = 3001

// Lazy-load handlers on first request so import errors surface per-route
const handlers = {}
async function getHandler(route) {
  if (!handlers[route]) {
    const mod = await import(`./api/${route}.js`)
    handlers[route] = mod.default
  }
  return handlers[route]
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', c => (data += c))
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')) } catch { resolve({}) }
    })
    req.on('error', reject)
  })
}

function mockRes(res) {
  const r = {
    _status: 200,
    _headers: {},
    status(code) { r._status = code; return r },
    setHeader(k, v) { r._headers[k] = v; return r },
    end() { res.writeHead(r._status, r._headers); res.end() },
    json(body) {
      r._headers['Content-Type'] = 'application/json'
      res.writeHead(r._status, r._headers)
      res.end(JSON.stringify(body))
    },
  }
  return r
}

const server = createServer(async (req, res) => {
  // CORS preflight
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return }

  const url = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname  // e.g. /api/logistics

  if (!path.startsWith('/api/')) {
    res.writeHead(404); res.end('Not found'); return
  }

  const route = path.slice(5).replace(/\/$/, '')  // 'logistics'

  // Underscore files are static JS modules imported by the frontend — not API handlers
  if (route.startsWith('_')) {
    res.writeHead(404); res.end('Not an API handler'); return
  }

  const body = req.method === 'POST' ? await readBody(req) : {}
  const mockReq = { method: req.method, body, headers: req.headers, url: req.url }

  try {
    const handler = await getHandler(route)
    await handler(mockReq, mockRes(res))
  } catch (e) {
    console.error(`[${route}]`, e.message)
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: e.message }))
  }
})

server.listen(PORT, () => {
  console.log(`API dev server running on http://localhost:${PORT}`)
  console.log('Routes: /api/logistics, /api/bq, /api/customer, ...')
})
