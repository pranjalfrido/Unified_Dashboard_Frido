import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { authFetch } from '../authFetch.js'
import { useProductCost } from './useProductCost.js'
import { usePcReview } from './usePcReview.js'
import { monthLabel } from './productCostViews.js'
import { total, fmtDate } from './productCostFmt.js'
import { filterMaterials, filterProducts, bySubcategory, moversOf, packagingWorkbook, PKG_QUICK, covOfMonth } from './packagingViews.js'

// Product Cost → Packaging tab: page state shared by the laptop and phone views (data, review, filters, the cost
// explorer's month + chip, drill-down, Data health card, Excel). Display only.
const API = import.meta.env.VITE_API_URL || ''
const post = body => authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || `HTTP ${r.status}`)))))

export function usePkgPage(range, onEnd) {
  const { d, loading, error, loadGaps, gapsError, reload } = useProductCost('packaging', range)
  const rv = usePcReview({ source: 'packaging', d, reload })
  const [f, setF] = useState({ type: [], vendor: [], search: '' })
  const [view, setView] = useState('sub') // cost by product: 'sub' | 'sku'
  const [sel, setSel] = useState(null) // packaging SKU key open in the drill-down
  const [gap, setGap] = useState(null) // Data health card open
  const [chip, setChip] = useState('all') // cost explorer quick filter
  const [buChip, setBuChip] = useState('all') // Bought vs used group
  const [vcOpen, setVcOpen] = useState(false) // Vendor savings: "Check — likely different item or unit" list
  // Cost explorer month (default: the end month). Other months' materials are fetched when picked.
  const [pick, setPick] = useState(null)
  const month = d && pick && d.range.includes(pick) ? pick : d?.endMonth || null
  const [byMonth, setByMonth] = useState({})
  const key = d ? `${d.startMonth}|${d.endMonth}|${d.loadedAt}` : ''
  const mk = `${key}|${month}` // cached per summary load and month
  useEffect(() => {
    if (!d || !month || month === d.endMonth || byMonth[mk]) return
    let live = true
    post({ source: 'packaging', startMonth: d.startMonth, endMonth: d.endMonth, action: 'pkgRows', month })
      .then(r => live && setByMonth(b => ({ ...b, [mk]: r.materials })), e => live && setByMonth(b => ({ ...b, [mk]: { error: e.message } })))
    return () => { live = false }
  }, [d, month, mk, byMonth])
  useEffect(() => { if (d?.endMonth) onEnd?.(d.endMonth) }, [d?.endMonth, onEnd])
  const setFilter = (k, v) => setF(x => ({ ...x, [k]: v }))
  const filtered = f.type.length > 0 || f.vendor.length > 0 || !!f.search.trim()
  const monthMats = !d ? null : month === d.endMonth ? d.materials : Array.isArray(byMonth[mk]) ? byMonth[mk] : null
  const monthError = byMonth[mk]?.error || null
  const x = useMemo(() => {
    if (!d?.materials) return null
    const matBy = new Map(d.materials.map(m => [m.k, m]))
    const materials = filterMaterials(d.materials, f)
    const keys = filtered ? new Set(materials.map(m => m.k)) : null
    const products = filterProducts(d.products, d.bomSets, keys, '')
    const subRows = bySubcategory(products)
    const boughtUsed = keys ? d.boughtUsed.filter(b => keys.has(b.k)) : d.boughtUsed
    const vendors = f.vendor.length ? d.vendors.filter(v => f.vendor.includes(v.vendor)) : d.vendors
    const multiVendor = (keys ? d.multiVendor.filter(m => keys.has(m.k)) : d.multiVendor).filter(m => m.saving > 0)
    // The explorer: the picked month's materials, the page filters, then the quick chip.
    const explorerAll = monthMats ? filterMaterials(monthMats, f) : []
    const q = (PKG_QUICK.find(c => c[0] === chip) || PKG_QUICK[0])[2]
    const explorer = explorerAll.filter(m => q(m, month))
    const chipCounts = Object.fromEntries(PKG_QUICK.map(([k, , fn]) => [k, explorerAll.filter(m => fn(m, month)).length]))
    // not like-for-like (rates > 2× apart or the cheap lot < 10% of the qty): listed to check, not in the saving
    const vendorCheck = (keys ? d.multiVendor.filter(m => keys.has(m.k)) : d.multiVendor).filter(m => m.check).sort((a, b) => (b.savingRaw || 0) - (a.savingRaw || 0) || String(a.sku).localeCompare(String(b.sku)))
    return { matBy, materials, products, subRows, boughtUsed, vendors, multiVendor, vendorCheck, movers: moversOf(materials), explorer, explorerAll, chipCounts }
  }, [d, f, filtered, monthMats, chip, month])
  const exportAll = () => { if (!d || !x) return; XLSX.writeFile(packagingWorkbook({ d, view, ...x, materials: x.explorerAll, month }), `product_cost_packaging_${d.startMonth}_${d.endMonth}${filtered ? '_filtered' : ''}.xlsx`) }
  const openGap = c => { loadGaps(); setGap(c) }
  const monthOptions = d ? d.range.map(m => { const c = covOfMonth(d, m); return { id: m, label: `${monthLabel(m)}${c.noData ? ' · no data' : c.partial ? ' · partial' : ''}` } }) : []
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return { d, loading, error, rv, vcOpen, setVcOpen, f, setFilter, clear: () => setF({ type: [], vendor: [], search: '' }), filtered, view, setView, sel, setSel, gap, setGap, openGap, gapsError, x, exportAll,
    month, setMonth: setPick, monthLoading: !!d && !monthMats && !monthError, monthError, monthOptions, chip, setChip, buChip, setBuChip, scrollTo }
}

export const prevMonthOf = ym => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 2, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }
const pct = v => (v == null ? '—' : `${(v * 100).toFixed(1)}%`)
// Bought vs used: one window for both sides (the 60 days ending at the last packaging-ledger date).
export const windowText = d => (!d.window ? 'No packaging purchases uploaded yet.'
  : `${fmtDate(d.window.from)} – ${fmtDate(d.window.to)} (${d.window.days} days, ending at the last packaging-ledger date) · Used = units sold × BOM qty · Bought = packaging purchases`)
export const noBomText = d => (d.window && !d.window.salesLoaded ? 'Units sold in this window could not be loaded just now, so "Used" is not shown. Try again in a few minutes.' : `${(d.coverage.noBomUnits || 0).toLocaleString('en-IN')} units (${total(d.coverage.noBomRev)}, ${pct(d.coverage.revenue ? d.coverage.noBomRev / d.coverage.revenue : null)} of sales) were sold with no packaging BOM, so they are not in "Used".`)
