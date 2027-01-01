// Net revenue target figures must come out of ONE route only: /api/targets (session + overview:targets, admins always).
// This test scans the repo for the month figures outside api/data/targets and tests, and for any other reader of the targets file.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const TARGET_FILE = join(ROOT, 'api', 'data', 'targets', 'net_revenue_2027.json')
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.vercel', 'coverage', '.parity'])
const rel = p => relative(ROOT, p).split(sep).join('/')

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const n of readdirSync(dir)) {
    if (SKIP_DIRS.has(n)) continue
    const p = join(dir, n), st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (st.size < 4e6) out.push(p)
  }
  return out
}
const TEXT = /\.(js|jsx|mjs|cjs|ts|tsx|json|md|csv|html|css|txt|yml|yaml)$/i
const isTest = f => /\.test\.(js|jsx|mjs)$/.test(f)
const scan = dirs => dirs.flatMap(d => walk(join(ROOT, d))).filter(f => TEXT.test(f) && !isTest(f) && !rel(f).startsWith('api/data/targets/'))

const months = Object.values(JSON.parse(readFileSync(TARGET_FILE, 'utf8')).months)
// every way the digits can be written in code or data: the rounded integer, the raw value, and the Indian-grouped integer
const needles = months.flatMap(v => [String(Math.round(v)), String(v), Math.round(v).toLocaleString('en-IN'), Math.round(v).toLocaleString('en-US')])

describe('target figures stay inside /api/targets', () => {
  it('the targets file has Dec 2026 and the 12 months of 2027', () => { expect(months).toHaveLength(13); expect(months.every(v => v > 1e8)).toBe(true) })

  it('no month figure appears in src, api, public, scripts, docs or the connector knowledge (outside api/data/targets and tests)', () => {
    const hits = [], all = scan(['src', 'api', 'public', 'scripts', 'docs', 'frido-data-connector/knowledge', 'frido-data-connector/lib'])
    expect(all.length).toBeGreaterThan(200) // the scan really read the tree
    for (const f of scan(['src', 'api', 'public', 'scripts', 'docs', 'frido-data-connector/knowledge', 'frido-data-connector/lib'])) {
      const s = readFileSync(f, 'utf8')
      for (const n of needles) if (s.includes(n)) { hits.push(`${rel(f)}: ${n}`); break }
    }
    expect(hits).toEqual([])
  })

  it('public/ holds no net revenue target file', () => {
    const bad = walk(join(ROOT, 'public')).filter(f => /net[_-]?revenue|net[_-]?target|targets?[_-]?2027/i.test(rel(f)))
    expect(bad.map(rel)).toEqual([])
  })

  it('only api/targets.js reads the targets file', () => {
    const readers = scan(['src', 'api', 'scripts', 'public']).filter(f => /net_revenue_2027|data\/targets|loadTargetsFile/.test(readFileSync(f, 'utf8'))).map(rel)
    expect(readers.sort()).toEqual(['api/targets.js'])
  })

  it('actions panel, actions summary, bell alerts and push never import the targets feature or call /api/targets', () => {
    const files = [
      ...scan(['src/actions', 'src/alerts']),
      ...['api/actions-summary.js', 'api/alerts.js', 'api/push-cron.js', 'api/push.js', 'api/push-admin.js', 'scripts/generate-actions-summary.mjs', 'scripts/generate-alerts-phase2.mjs', 'scripts/send-push.mjs']
        .map(f => join(ROOT, f)).filter(existsSync),
    ]
    expect(files.length).toBeGreaterThan(5)
    const bad = files.filter(f => /targets\/(targetModel|planModel|useTargets|targetAccess|leverModel|cardView|useNetTargetCard|useTargetPlan)|\/api\/targets|net_revenue_2027|NetTarget/.test(readFileSync(f, 'utf8'))).map(rel)
    expect(bad).toEqual([])
  })

  it('the actions summary (public cache + api) carries no target field', () => {
    for (const f of ['public/actions-summary.json', 'public/alerts-phase2.json'].map(x => join(ROOT, x)).filter(existsSync)) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/net_revenue|netTarget|net revenue target/i)
    }
    const src = readFileSync(join(ROOT, 'scripts/generate-actions-summary.mjs'), 'utf8')
    expect(src).not.toMatch(/targets\//)
  })

  it('the permission map serves the route only to P&L tabs (and the retired overview:targets key) and nothing else lists it', async () => {
    const { requirementFor } = await import('../../api/_permissionMap.js')
    expect(requirementFor('/api/targets').specs).toEqual(['pnl-channel', 'overview:targets'])
    const html = scan(['public']).filter(f => /\.(html|json)$/.test(f)).filter(f => /api\/targets/.test(readFileSync(f, 'utf8'))).map(rel)
    expect(html).toEqual([])
  })
})
