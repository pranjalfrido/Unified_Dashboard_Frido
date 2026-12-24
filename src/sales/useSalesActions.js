import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import { loadDataFile } from '../dataCache.js'
import { fmtDateRangeHuman } from '../responsive/format.js'
import { usePublishActions } from '../actions/useActions.js'
import { channelReturnPcts } from '../overview/desktop/overviewDesktopData.js'
import { CHANNELS, CHANNEL_IDS, channelView, amazonScope, channelReturn, channelTotals, returnLimit, d2cSubOf, eboSubOf, d2cSubPrevSummary, offlineSubPrevSummary } from './desktop/channelView.js'
import { buildSalesActions, buildReturnAnalysisActions } from './salesActionRules.js'

const num = v => (typeof v === 'number' && isFinite(v) ? v : 0)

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

const tz = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

// Pure: the action list for the all-channels page (id 'all') or one channel tab, from the page's own objects.
// data = /api/bq payload, prevState = { pr, prev } of the Sales page, allowedTabs = the user's access keys (or null).
export function salesActionsFor({ data, filters, prevState, id = 'all', offlineSub = null, amzView = null, inv = null, allowedTabs = null, today = tz() }) {
  if (!data || !filters?.start || !filters?.end) return []
  const range = { start: filters.start, end: filters.end }, prevRange = prevState?.pr || null, prev = prevState?.prev || null
  const allow = i => !allowedTabs || allowedTabs.includes(`sales:${i}`)
  if (id === 'all') {
    const rets = channelReturnPcts(data)
    const channels = CHANNEL_IDS.filter(i => !CHANNELS[i].pending && allow(i)).map(i => {
      const c = CHANNELS[i], t = channelTotals(data, i), p = prev?.ch?.[i]
      const ret = rets[c.key] ?? null
      return {
        id: i, name: c.name, cur: { rev: t.rev, orders: i === 'offline' ? null : t.orders }, prev: p && p.totalRev > 0 ? { rev: p.totalRev, orders: i === 'offline' ? null : p.nOrders } : null,
        estDays: c.estimate ? num(data[c.obj]?.estimatedDays) : 0, ret: { value: ret, limit: returnLimit(i) },
        get skuRows() { return (data.skuRows || []).filter(r => c.skuCh.includes(r.channel)) }, get prevSkuRev() { return p?.skuRev || null },
        get subCatMap() { return ret != null && returnLimit(i) != null && ret > returnLimit(i) ? channelView(data, i).subCatMap : {} }, get reasons() { return data[c.obj]?.returnReasons || [] },
        get daily() { return c.noDaily ? null : (data.dailyArr || []).map(r => ({ date: r.date, orders: r[`${c.key}_o`], rev: r[c.key] })) },
      }
    })
    return buildSalesActions({ channels, range, prevRange, inv, today, scope: 'all', skuScope: { id: 'all', name: 'All channels', skuRows: data.skuRows || [], prevSkuRev: prev?.skuRev || null, comparable: true } })
  }
  const c = CHANNELS[id]
  if (!c || c.pending || !allow(id)) return []
  const d2cSub = id === 'shopify' ? d2cSubOf(filters) : null, eboSub = id === 'ebo' ? eboSubOf(filters) : null
  const offSub = id === 'offline' && offlineSub && offlineSub !== 'all' ? offlineSub : null
  const base = channelView(data, id, { sub: offlineSub, d2cSub })
  const view = id === 'amazon' ? amazonScope(base, data, amzView) : base
  const prevAll = prev?.ch?.[id] || null
  const scoped = id === 'amazon' && (amzView === 'sc' || amzView === 'vc')
  const prevCh = d2cSub ? d2cSubPrevSummary(prevAll, d2cSub, data.shopify) : offSub ? offlineSubPrevSummary(prevAll?.off, offSub) : scoped ? prevAll?.scopes?.[amzView] || null : prevAll
  const sub = d2cSub || eboSub || offSub
  const vc = id === 'amazon' && amzView === 'vc'
  const ret = vc ? null : channelReturn(data, id, { sub: offlineSub, d2cSub, amzView })
  const ch = {
    id, name: sub ? `${c.name} ${sub}` : scoped ? `Amazon ${amzView === 'sc' ? 'Seller Central' : 'Vendor Central'}` : c.name,
    cur: { rev: view.totalRev, orders: vc || id === 'offline' ? null : view.nOrders }, prev: prevCh && prevCh.totalRev > 0 && !view.noPrev ? { rev: prevCh.totalRev, orders: vc || id === 'offline' ? null : prevCh.nOrders } : null,
    estDays: c.estimate ? num(view.estimatedDays) : 0, ret: ret && ret.value != null ? { value: ret.value, limit: ret.limit } : null,
    skuRows: sub || scoped ? [] : view.skuRows, prevSkuRev: sub || scoped ? null : prevAll?.skuRev || null,
    subCatMap: view.subCatMap, reasons: c.rich ? data[c.obj]?.returnReasons || [] : [],
    daily: sub || scoped || c.noDaily ? null : (view.dailyArr || []).map(r => ({ date: r.date, orders: r[`${c.key}_o`], rev: r[c.key] })),
  }
  return buildSalesActions({ channels: [ch], range, prevRange, inv, today, scope: id })
}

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
