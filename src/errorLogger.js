// Central error logger for the dashboard.
// Every caught error goes through logError() — logs to console + shows a toast to the user.

import { showToast } from './toast.jsx'

const IS_DEV = import.meta.env.DEV

// Human-readable messages for known error contexts.
const MESSAGES = {
  'dataCache.network JSON.parse': 'Could not load dashboard data — the server sent an unexpected response. Please refresh.',
  'useProductCost.loadAll':       'Could not export P&L data — network error. Please try again.',
}

export function logError(context, error, extra = {}) {
  const msg = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined
  const entry = { context, msg, ...extra, ...(stack ? { stack } : {}), at: new Date().toISOString() }

  if (IS_DEV) {
    console.error(`[Dashboard Error] ${context}:`, msg, extra, error)
  } else {
    console.error(`[Dashboard Error] ${context}: ${msg}`, extra)
  }

  // Store last 50 errors in memory — accessible in DevTools via window.__dashErrors
  try {
    if (typeof window !== 'undefined') {
      window.__dashErrors = window.__dashErrors || []
      window.__dashErrors.push(entry)
      if (window.__dashErrors.length > 50) window.__dashErrors.shift()
    }
  } catch { /* ignore */ }

  // Show toast to user with a friendly message
  const toastMsg = MESSAGES[context] || `Something went wrong (${context}). Please refresh or try again.`
  try { showToast(toastMsg, 'error') } catch { /* toast not mounted yet */ }
}

// Convenience: wraps a promise and logs any rejection without rethrowing.
export function logPromise(context, promise, extra = {}) {
  return promise.catch(e => logError(context, e, extra))
}
