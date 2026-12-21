// Uncompressed size of every Vercel function (api/*.js), traced with the same file tracer Vercel uses (@vercel/nft), after
// vercel.json "functions" excludeFiles / includeFiles are applied. Vercel fails a deploy above 250 MB per function (21 Dec 2026:
// api/push-admin 255.07 MB because it bundled public/*.json); our rule is to keep every function < 150 MB.
//   node scripts/check-function-sizes.mjs                 (needs @vercel/nft resolvable from the repo)
//   NFT_DIR=/dir/with/node_modules node scripts/check-function-sizes.mjs
//   ... --all      list every function, not just the top 10
//   ... --raw      ignore vercel.json excludeFiles (the size before the exclusions)
// Local analysis only: reads files, no network, no deploy. Based on scripts/check-function-sizes.mjs on revamp/desktop.
import { createRequire } from 'module'
import { readdirSync, readFileSync, statSync, existsSync } from 'fs'
import { resolve, join } from 'path'

const root = resolve(process.cwd())
const LIMIT_MB = 150
const req = createRequire(join(process.env.NFT_DIR ? resolve(process.env.NFT_DIR) : root, 'x.js'))
const { nodeFileTrace } = req('@vercel/nft')
const all = process.argv.includes('--all'), raw = process.argv.includes('--raw')

// vercel.json "functions" globs → excludeFiles / includeFiles (one level of * and **, enough for this repo's patterns)
const globRe1 = g => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '(?:.*/)?')}$`)
// one level of {a,b} alternatives
const globRe = g => { const m = /^\{([^{}]*)\}$/.exec(g); if (!m) return globRe1(g); const res = m[1].split(',').map(globRe1); return { test: x => res.some(r => r.test(x)) } }
const cfg = existsSync(join(root, 'vercel.json')) ? JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).functions || {} : {}
const rulesFor = f => Object.entries(cfg).filter(([g]) => globRe(g).test(`api/${f}`)).map(([, v]) => v)

const files = readdirSync(join(root, 'api')).filter(f => f.endsWith('.js') && !f.startsWith('_'))
const rows = []
for (const f of files) {
  const { fileList } = await nodeFileTrace([`api/${f}`], { base: root, processCwd: root, ts: false })
  const rules = raw ? [] : rulesFor(f)
  const ex = rules.map(r => r.excludeFiles).filter(Boolean).map(globRe)
  let bytes = 0, n = 0
  const bigDirs = {}
  for (const p0 of fileList) {
    const p = p0.replace(/\\/g, '/')
    if (ex.some(re => re.test(p))) continue
    let s = 0
    try { const st = statSync(join(root, p)); if (!st.isFile()) continue; s = st.size } catch { continue }
    bytes += s; n++
    const top = p.startsWith('node_modules/') ? 'node_modules' : p.split('/').slice(0, 2).join('/')
    bigDirs[top] = (bigDirs[top] || 0) + s
  }
  const top3 = Object.entries(bigDirs).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}`).join(', ')
  rows.push({ f, mb: bytes / 1048576, n, top3 })
}
rows.sort((a, b) => b.mb - a.mb)
for (const r of all ? rows : rows.slice(0, 10)) console.log(`${r.mb.toFixed(2).padStart(8)} MB  ${String(r.n).padStart(5)} files  api/${r.f}   [${r.top3}]`)
const over = rows.filter(r => r.mb > LIMIT_MB)
console.log(over.length ? `OVER ${LIMIT_MB} MB: ${over.map(r => r.f).join(', ')}` : `OK: every function < ${LIMIT_MB} MB (${rows.length} checked)`)
process.exit(over.length ? 1 : 0)
