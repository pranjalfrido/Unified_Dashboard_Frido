import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { useProductCost } from './useProductCost.js'
import { usePcReview } from './usePcReview.js'
import { total, fmtDate } from './productCostFmt.js'
import { filterMaterials, filterProducts, bySubcategory, moversOf, packagingWorkbook } from './packagingViews.js'

// Product Cost → Packaging tab: page state shared by the laptop and phone views (data, review, filters, drill-down,
// Data health card, Excel). Display only.
export function usePkgPage(range, onEnd) {
  const { d, loading, error, loadGaps, gapsError, reload } = useProductCost('packaging', range)
  const rv = usePcReview({ source: 'packaging', d, reload })
  const [f, setF] = useState({ type: [], vendor: [], search: '' })
  const [view, setView] = useState('sub') // cost by product: 'sub' | 'sku'
  const [sel, setSel] = useState(null) // packaging SKU key open in the drill-down
  const [gap, setGap] = useState(null) // Data health card open
  useEffect(() => { if (d?.endMonth) onEnd?.(d.endMonth) }, [d?.endMonth, onEnd])
  const setFilter = (k, v) => setF(x => ({ ...x, [k]: v }))
  const filtered = f.type.length > 0 || f.vendor.length > 0 || !!f.search.trim()
  const x = useMemo(() => {
    if (!d?.materials) return null
    const matBy = new Map(d.materials.map(m => [m.k, m]))
    const materials = filterMaterials(d.materials, f)
    const keys = filtered ? new Set(materials.map(m => m.k)) : null
    const products = filterProducts(d.products, d.bomSets, keys, '')
    const subRows = bySubcategory(products)
    const boughtUsed = keys ? d.boughtUsed.filter(b => keys.has(b.k)) : d.boughtUsed
    const vendors = f.vendor.length ? d.vendors.filter(v => f.vendor.includes(v.vendor)) : d.vendors
    const multiVendor = keys ? d.multiVendor.filter(m => keys.has(m.k)) : d.multiVendor
    return { matBy, materials, products, subRows, boughtUsed, vendors, multiVendor, movers: moversOf(materials) }
  }, [d, f, filtered])
  const exportAll = () => { if (!d || !x) return; XLSX.writeFile(packagingWorkbook({ d, view, ...x }), `product_cost_packaging_${d.startMonth}_${d.endMonth}${filtered ? '_filtered' : ''}.xlsx`) }
  const openGap = c => { loadGaps(); setGap(c) }
  return { d, loading, error, rv, f, setFilter, clear: () => setF({ type: [], vendor: [], search: '' }), filtered, view, setView, sel, setSel, gap, setGap, openGap, gapsError, x, exportAll }
}


export const prevMonthOf = ym => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 2, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }
const pct = v => (v == null ? '—' : `${(v * 100).toFixed(1)}%`)
// Bought vs used: one window for both sides (the 60 days ending at the last packaging-ledger date).
export const windowText = d => (!d.window ? 'No packaging purchases uploaded yet.'
  : `${fmtDate(d.window.from)} – ${fmtDate(d.window.to)} (${d.window.days} days, ending at the last packaging-ledger date) · Used = units sold × BOM qty · Bought = packaging purchases`)
export const noBomText = d => (d.window && !d.window.salesLoaded ? 'Units sold in this window could not be loaded just now, so "Used" is not shown. Try again in a few minutes.' : `${(d.coverage.noBomUnits || 0).toLocaleString('en-IN')} units (${total(d.coverage.noBomRev)}, ${pct(d.coverage.revenue ? d.coverage.noBomRev / d.coverage.revenue : null)} of sales) were sold with no packaging BOM, so they are not in "Used".`)
