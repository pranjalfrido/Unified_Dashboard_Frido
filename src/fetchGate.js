import { PC_KEYS, PC_LEGACY_KEY, PC_REVIEW_KEY } from './permissionTree.js'

// Background data requests only for people who can open a page that uses them (the same access checks as the sidebar),
// so nobody sends a request the server refuses. Nothing here widens a permission: a request is either sent as before or
// not sent at all.

// The sales query (/api/bq, sales-data*.json / pnl-data*.json) feeds these pages. Overview, Sales, Ads and P&L send it
// only when the person can open that page with its data (P&L: a channel key; Product Cost alone does not use it).
// Customer Intelligence keeps sending it as before (it reads data.orders; its permission is a separate, older question).
export const SALES_DATA_PAGES = ['overview', 'sales', 'pnl', 'ads', 'intelligence']
export function wantsSalesData(page, can) {
  if (!SALES_DATA_PAGES.includes(page)) return false
  if (page === 'intelligence') return true
  return !!(can && can[page])
}

// The alerts bell (/api/alerts) covers Sales, Ads, P&L channels, Logistics and the like, never Product Cost. Someone
// whose only keys are Product Cost keys has no alert to see, so the bell's data is not asked for. Everyone else
// (admins, null tabs, any other key) asks exactly as before.
export function wantsAlerts({ isAdmin = false, tabs } = {}) {
  if (isAdmin || !Array.isArray(tabs)) return true
  return tabs.some(k => !PC_KEYS.includes(k) && k !== PC_LEGACY_KEY && k !== PC_REVIEW_KEY)
}

// A refused request (403: the server's permission rule said no). It is never shown as the red error banner: the page
// simply does not have that data. Real failures (network, 5xx, timeouts) still are.
export const isRefused = e => !!e && (e.status === 403 || /^API error 403\b/.test(String(e.message || '')))
