// Re-check the uncompressed size of every Vercel function (api/*.js) with the same file
// tracer Vercel uses (@vercel/nft). Vercel fails a deploy above 250 MB per function; our
// rule is to keep every function < 150 MB.
//   node scripts/check-function-sizes.mjs            (needs @vercel/nft resolvable)
//   NFT_DIR=/path/to/dir-with-node_modules node scripts/check-function-sizes.mjs
// Local analysis only: reads files, no network, no deploy.
import { createRequire } from 'module'
import { readdirSync, statSync } from 'fs'
import { resolve, join } from 'path'
import { pathToFileURL } from 'url'

const root = resolve(process.cwd())
const LIMIT_MB = 150
const req = createRequire(join(process.env.NFT_DIR ? resolve(process.env.NFT_DIR) : root, 'x.js'))
const { nodeFileTrace } = req('@vercel/nft')

const files = readdirSync(join(root, 'api')).filter(f => f.endsWith('.js') && !f.startsWith('_'))
const rows = []
for (const f of files) {
  const { fileList } = await nodeFileTrace([`api/${f}`], { base: root, processCwd: root, ts: false })
  let bytes = 0
  const bigDirs = {}
  for (const p of fileList) {
    let s = 0
    try { s = statSync(join(root, p)).size } catch { continue }
    bytes += s
    const top = p.startsWith('node_modules/') ? 'node_modules' : p.split('/').slice(0, 2).join('/')
    bigDirs[top] = (bigDirs[top] || 0) + s
  }
  const top3 = Object.entries(bigDirs).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}`).join(', ')
  rows.push({ f, mb: bytes / 1048576, n: fileList.size, top3 })
}
rows.sort((a, b) => b.mb - a.mb)
for (const r of rows.slice(0, 10)) console.log(`${r.mb.toFixed(2).padStart(8)} MB  ${String(r.n).padStart(5)} files  api/${r.f}   [${r.top3}]`)
const over = rows.filter(r => r.mb > LIMIT_MB)
console.log(over.length ? `OVER ${LIMIT_MB} MB: ${over.map(r => r.f).join(', ')}` : `OK: every function < ${LIMIT_MB} MB (${rows.length} checked)`)
process.exit(over.length ? 1 : 0)
