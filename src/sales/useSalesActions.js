import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import { loadDataFile } from '../dataCache.js'
import { fmtDateRangeHuman } from '../responsive/format.js'
import { usePublishActions } from '../actions/useActions.js'
import { buildReturnAnalysisActions } from './salesActionRules.js'
import { salesActionsFor } from './salesActionsFor.js'

// The inventory snapshot the Overview already loads (/inv-data-7d.json, saved by dataCache): stock status of each SKU. No new request.
export function useSalesInventory(enabled = true) {
  const [inv, setInv] = useState(null)
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    loadDataFile('/inv-data-7d.json', { accept: j => Array.isArray(j?.skus) }).then(j => { if (live && j?.skus) setInv(j) }).catch(() => {})
    return () => { live = false }
  }, [enabled])
  return inv
}

export { salesActionsFor }

// For a page component: the ranked list, published for the Overview "Top actions". `enabled` false = phone-only / desktop-only callers.
export function useSalesActions({ enabled = true, data, filters, prevState, id = 'all', offlineSub = null, amzView = null, allowedTabs = null, pageKey = 'sales' }) {
  const inv = useSalesInventory(enabled)
  const need = prevState?.needDetail
  // the SKU rules need the previous period's SKU rows (the same sales_detail request the movers card makes), asked for when the browser is idle
  useEffect(() => {
    if (!enabled || !need) return undefined
    if (typeof window.requestIdleCallback === 'function') { const h = window.requestIdleCallback(() => need(), { timeout: 2500 }); return () => window.cancelIdleCallback(h) }
    const t = setTimeout(() => need(), 800); return () => clearTimeout(t)
  }, [enabled, need])
  // the page passes a fresh `filters` object on some renders: only these three fields matter to the rules
  const fk = useMemo(() => ({ start: filters?.start, end: filters?.end, subChannel: filters?.subChannel }), [filters?.start, filters?.end, filters?.subChannel])
  const list = useMemo(() => (enabled ? salesActionsFor({ data, filters: fk, prevState, id, offlineSub, amzView, inv, allowedTabs }) : EMPTY), [enabled, data, fk, prevState, id, offlineSub, amzView, inv, allowedTabs])
  const label = filters?.start && filters?.end ? fmtDateRangeHuman(filters.start, filters.end, { withYear: false }) : ''
  usePublishActions(pageKey, list, label)
  return list
}
const EMPTY = []

// Phone: SalesPage computes the list once and SalesMobileView reads it here (it is fed by the per-channel callers in App.jsx).
export const SalesActionsContext = createContext(EMPTY)
export const useSalesActionsContext = () => useContext(SalesActionsContext)
export const SalesActionsProvider = ({ value, children }) => createElement(SalesActionsContext.Provider, { value }, children)

// D2C Return analysis page (desktop and phone): rules over the page's own response; published for the Overview as 'sales-returns'.
export function useReturnAnalysisActions({ data, filters, pageKey = 'sales-returns' }) {
  const start = filters?.start, end = filters?.end
  const list = useMemo(() => (data ? buildReturnAnalysisActions({ data, range: start && end ? { start, end } : null }) : EMPTY), [data, start, end])
  usePublishActions(pageKey, list, start && end ? fmtDateRangeHuman(start, end, { withYear: false }) : '')
  return list
}
