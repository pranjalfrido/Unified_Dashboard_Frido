// export_to_supabase.mjs must read the Supabase connection string from the environment only,
// fail clearly when it is missing, and no tracked file may carry a real Postgres password.
import { describe, it, expect } from 'vitest'
import { spawnSync, execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const env = { ...process.env }
delete env.SUPABASE_URL

describe('Supabase connection string is a secret', () => {
  it('export_to_supabase.mjs stops with a clear message when SUPABASE_URL is missing', () => {
    const r = spawnSync(process.execPath, ['export_to_supabase.mjs'], { env, encoding: 'utf8', timeout: 30000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('SUPABASE_URL is not set')
  })

  it('export_to_supabase.mjs takes the connection string from process.env.SUPABASE_URL', () => {
    const src = readFileSync('export_to_supabase.mjs', 'utf8')
    expect(src).toMatch(/const connectionString = process\.env\.SUPABASE_URL/)
    expect(src).not.toMatch(/postgres(ql)?:\/\//)
  })

  it('no tracked file holds a Postgres URL with a real password', () => {
    const files = execSync('git ls-files', { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')
      .filter(f => /\.(m?js|jsx|ts|json|ya?ml|md|example|sql|sh|py)$/.test(f) && !f.startsWith('public/') && !f.includes('/data/'))
    const url = /postgres(?:ql)?:\/\/[^:\s'"`]+:([^@\s'"`]+)@/g
    const placeholder = /^(\*+|<[^>]*>|\[[^\]]*\]|\$\{[^}]*\}|YOUR_?\w*|PASSWORD|password|pass|xxx+)$/i
    const hits = []
    for (const f of files) {
      let text
      try { text = readFileSync(f, 'utf8') } catch { continue }
      for (const m of text.matchAll(url)) if (!placeholder.test(m[1])) hits.push(f)
    }
    expect([...new Set(hits)]).toEqual([])
  })
})
