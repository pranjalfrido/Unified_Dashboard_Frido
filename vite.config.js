import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    // Shown in the Feedback form's context line (which build the person was on). It goes into index.html, NOT into
    // the JS bundle: baked into the bundle, every commit (including the hourly data-cache commit) renamed the entry
    // file and looked like "a new version" to the update check, although no code had changed.
    name: 'app-version-meta',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'app-version', content: (process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 8) }, injectTo: 'head' }],
  }, {
    // Stamp sw.js with the git commit SHA so every Vercel deploy gets a new SW version.
    // This nukes old asset caches automatically — no manual VERSION bump ever needed.
    name: 'sw-version-stamp',
    apply: 'build',
    generateBundle(_, bundle) {
      const sha = (process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36)).slice(0, 12)
      for (const [name, chunk] of Object.entries(bundle)) {
        if (name === 'sw.js' && chunk.type === 'asset') {
          chunk.source = String(chunk.source).replace(/const VERSION = '[^']*'/, `const VERSION = '${sha}'`)
        }
      }
    },
  }],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) return 'react-vendor'
          if (id.includes('node_modules/recharts')) return 'recharts'
        }
      }
    }
  },
  server: {
    // Without this, Vite/Node sometimes binds only the IPv6 loopback (::1) and not
    // IPv4 (127.0.0.1) — browsers that resolve "localhost" to IPv4 first then get
    // ERR_CONNECTION_REFUSED even though the dev server is actually running. Binding
    // the literal IPv4 address (rather than the 'localhost' hostname, which some
    // Node/OS DNS setups still resolve to ::1 only) guarantees the IPv4 side is up.
    host: '127.0.0.1',
    proxy: {
      // Points at the local Express/Vercel-dev server (npm run server), not the remote deployment
      // — confirmed 2026-10-23: the remote IP was timing out from this environment entirely
      // (/api/bq and /api/cogs-monthly both hung), which silently blanked COGS%/GM%/CM1%/CM2% in
      // the new D2C drift table (its own error path degrades to {} on a failed fetch — see
      // loadCogsMonthly's .catch() in PnLPage.jsx) while other numbers kept showing a stale/cached
      // browser response from before the remote became unreachable. Matches CLAUDE.md's documented
      // local-dev setup (`vercel dev` on port 3000) — adjust back if your local API server runs on
      // a different port.
      '/api': {
        target: 'http://localhost:3001',
        bypass(req) {
          // Underscore files are static JS modules imported by the frontend — let Vite serve them
          if (req.url && /\/api\/_/.test(req.url)) return req.url
        }
      }
    },
    watch: {
      ignored: ['**/*.pbix', '**/*.docx', '**/*.xlsx', '**/*.doc', '**/*.pdf']
    }
  }
})
