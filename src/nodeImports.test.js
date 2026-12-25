// Modules that plain Node scripts load (scripts/generate-api-views.mjs in the hourly job, scripts/test-data-cache.mjs,
// scripts/test-speed2.mjs) must import without Vite: no .jsx import, no bare import.meta.env.X. On 22 Dec 2026 a static
// `import './toast.jsx'` in src/errorLogger.js (reached from src/dataCache.js) broke the hourly customer / return-analysis /
// OOS files for 3 days. Each module is imported in a separate plain `node` process.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const NODE_LOADED = ['src/apiViews.js', 'src/dataCache.js', 'src/preload.js', 'src/errorLogger.js', 'src/dataStatus.js']

describe('modules loaded by Node scripts import in plain Node', () => {
  for (const m of NODE_LOADED) {
    it(m, () => {
      const url = pathToFileURL(resolve(m)).href
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)})`], { encoding: 'utf8', timeout: 30000 })
      expect(r.stderr.split('\n')[0] || '', `${m} failed to import in Node`).toBe('')
      expect(r.status).toBe(0)
    })
  }
})
