// Step "Commit and push static data files" of .github/workflows/precompute-inventory.yml, minus the git push itself.
//
//   node scripts/commit-data-cache.mjs --generated /tmp/public_generated --out /tmp/commit_list.txt
//
// The working tree is origin/main (git reset --hard done by the workflow). For every data file the run generated:
//   - the fresh copy is always put in public/ (later steps of the run read it) but only a changed file is `git add`ed;
//   - it is listed for commit only when its content differs from the committed copy APART FROM its timestamp fields
//     (src/dataStatus.js). An unchanged file keeps the committed copy, so it adds nothing to the push (the commit keeps the committed copy: unstaged changes are not part of it);
//   - its timestamps go into public/data-status.json (always committed, a few KB), which the app reads for every "updated /
//     data till" label, so freshness stays right when a big file is skipped.
// A file the run did not generate keeps its previous entry in data-status.json.
// status.flags.inventoryStock = inv-data-7d.json's stockFreshness ({ stale, staleSince, thresholdHours }): one place to see a dead feed.
// Writes the list of paths to `git add` to --out and prints what will be pushed (MB). Touches no database.
import fs from 'node:fs'
import path from 'node:path'
import { extractStamps, sameApartFromStamps, STATUS_FILE } from '../src/dataStatus.js'

export const DATA_FILES = [
  'inv-data-7d.json', 'inv-data-15d.json', 'inv-data-30d.json', 'sales-alloc-data.json', 'inward-data.json', 'logistics-data.json',
  'logistics-data-cod.json', 'logistics-data-prepaid.json', 'logistics-data-forward.json', 'logistics-data-reverse.json',
  'logistics-cost-data.json', 'ads-data.json', 'pnl-data.json', 'pnl-data-lastmonth.json', 'sales-data.json', 'sales-data-lastmonth.json',
  'sales-data-noads.json', 'sales-data-lastmonth-noads.json', 'alerts-data.json', 'alerts-phase2.json', 'customer-data.json',
  'return-analysis-data.json', 'oos-data.json', 'logistics-data-forward-cod.json', 'logistics-data-forward-prepaid.json',
  'logistics-data-reverse-cod.json', 'logistics-data-reverse-prepaid.json', 'ads-be-data.json', 'actions-summary.json',
]

const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'))

export function planCommit({ generatedDir, publicDir, now = new Date() }) {
  const statusPath = path.join(publicDir, STATUS_FILE)
  let status = { generatedAt: null, files: {} }
  try { status = readJson(statusPath); status.files ||= {} } catch { /* first run */ }
  const toAdd = [], skipped = [], pushed = []
  for (const name of DATA_FILES) {
    const gen = path.join(generatedDir, name)
    if (!fs.existsSync(gen)) continue
    const dest = path.join(publicDir, name)
    const text = fs.readFileSync(gen, 'utf8')
    const fresh = JSON.parse(text)
    status.files[name] = extractStamps(fresh)
    // data-status flag: is the inventory stock data itself stale (its latest Unicommerce batch, src/inventory/stockFreshness.js)?
    if (name === 'inv-data-7d.json' && fresh.stockFreshness) status.flags = { ...(status.flags || {}), inventoryStock: fresh.stockFreshness }
    let changed = true
    if (fs.existsSync(dest)) { try { changed = !sameApartFromStamps(readJson(dest), fresh) } catch { changed = true } }
    fs.writeFileSync(dest, text)   // the working tree always gets the fresh copy (later steps of the run read it); only a changed file is listed for commit
    if (changed) { toAdd.push(`public/${name}`); pushed.push([name, Buffer.byteLength(text)]) } else skipped.push(name)
  }
  // other generated .json files (not committed by this step, as before) are still copied for the steps that follow in the run
  for (const n of fs.readdirSync(generatedDir)) if (n.endsWith('.json') && !DATA_FILES.includes(n) && n !== STATUS_FILE) fs.copyFileSync(path.join(generatedDir, n), path.join(publicDir, n))
  status.generatedAt = now.toISOString()
  fs.writeFileSync(statusPath, JSON.stringify(status, null, 1) + '\n')
  toAdd.push(`public/${STATUS_FILE}`)
  return { toAdd, skipped, pushed }
}

if (process.argv[1]?.endsWith('commit-data-cache.mjs')) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null }
  const generatedDir = arg('generated'), out = arg('out'), publicDir = arg('public') || 'public'
  if (!generatedDir || !out) { console.error('usage: commit-data-cache.mjs --generated DIR --out FILE [--public DIR]'); process.exit(2) }
  const r = planCommit({ generatedDir, publicDir })
  fs.writeFileSync(out, r.toAdd.join('\n') + '\n')
  const mb = r.pushed.reduce((s, [, n]) => s + n, 0) / 1048576
  console.log(`data cache: ${r.pushed.length} changed file(s) (${mb.toFixed(1)} MB raw) to commit, ${r.skipped.length} unchanged apart from timestamps (skipped: ${r.skipped.join(', ') || 'none'})`)
  for (const [n, b] of r.pushed) console.log(`  + ${n} ${(b / 1048576).toFixed(1)} MB`)
}
