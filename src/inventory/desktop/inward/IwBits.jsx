import { useEffect, useRef, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList, ReferenceLine } from 'recharts'
import { DesktopFilterFields } from '../../InwardPage.jsx'
import { inwardFilterCount } from '../../useInward.js'
import { fmtBucket, fmtUnits, fmtRatio } from '../../inwardUtils.js'
import { fmtUnitsShort } from '../shared/ivFormat.js'

// Axis ticks in K / L so the scale reads the same all the way up (8K, 16K, 1.2 L).
const axisUnits = n => (n >= 1e5 ? `${+(n / 1e5).toFixed(2)} L` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n))
import { G } from '../shared/ivKit.jsx'
import { kGap } from '../../../shell/seriesPalette.js'
import { IW_SOURCE_COLORS } from './inwardModel.js'

// ▲/▼ chip. `neutral`: inward volumes are neither good nor bad, so they are grey. `low`: lower is better (rejection). Hidden with no previous value.
export function NDelta({ pct, neutral = false, low = false }) {
  if (pct == null || !Number.isFinite(pct) || Math.abs(pct) >= 999) return null
  const flat = Math.abs(pct).toFixed(1) === '0.0'
  const good = low ? pct < 0 : pct > 0
  const cls = neutral || flat ? 'nu' : good ? 'good' : 'bad'
  return <span className={`iv-delta ${cls}`}>{pct >= 0 ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}%</span>
}

// Headline split box: inward by source. Clicking a source sets the source filter (as today); the active ones carry a ring.
export function IwSource({ rows, active, onToggle, total }) {
  const sum = rows.reduce((a, r) => a + (r.units || 0), 0) || 1
  return (
    <div className="iv-split" role="group" aria-label="Inward by source type">
      <div className="t"><span>Source · click to filter</span><b>{fmtUnitsShort(total)}</b></div>
      <div className="iv-sbar" aria-hidden="true">{rows.map(r => <i key={r.sourceType} style={{ width: `${(r.units || 0) / sum * 100}%`, background: IW_SOURCE_COLORS[r.sourceType] || G.g3 }} title={`${r.sourceType} · ${fmtUnits(r.grns)} GRNs`} />)}</div>
      {rows.map(r => {
        const on = active.includes(r.sourceType)
        return (
          <button key={r.sourceType} type="button" className={`r iv-in-sr${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onToggle(r.sourceType)}
            title={`${r.sourceType}: ${fmtUnits(r.units)} units · ${fmtUnits(r.grns)} GRNs · avg ${fmtUnits(r.avgGrnSize)} units per GRN`}>
            <span><i style={{ background: IW_SOURCE_COLORS[r.sourceType] || G.g3 }} />{r.sourceType} · {fmtUnits(r.grns)} GRNs</span>
            <b><em>{fmtUnits(r.units)}</em>{" "}{((r.units || 0) / sum * 100).toFixed(1)}%</b>
          </button>
        )
      })}
    </div>
  )
}

function Tip({ active, payload, label, grain, mode, types }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload || {}
  const ratio = row.sales > 0 ? row.total / row.sales : null
  return (
    <div className="iv-in-tip">
      <b>{fmtBucket(label, grain)}</b>
      <div><span>Inward</span><b>{fmtUnits(row.total)}</b></div>
      <div><span>Sales</span><b>{fmtUnits(row.sales)}</b></div>
      {ratio != null && <div><span>Inward ÷ sales</span><b>{fmtRatio(ratio)}</b></div>}
      {mode === 'units' && (types || []).some(t => row[t]) && <div className="by"><em>Inward by source</em>{types.filter(t => row[t]).map(t => <div key={t}><span><i style={{ background: IW_SOURCE_COLORS[t] || G.g3 }} />{t}</span><b>{fmtUnits(row[t])}</b></div>)}</div>}
    </div>
  )
}

// Inward bars + sales line (one axis), or the inward ÷ sales line with its 1.0 reference. Green only, rounded bar tops, values on the bars up to 8 bars.
export function IwChart({ data, grain, mode, types }) {
  const showVals = mode === 'units' && data.length <= 8
  return (
    <div className="iv-chart" style={{ height: 200 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: showVals ? 18 : 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length)}>
          <CartesianGrid stroke="#eef2f0" vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} tickFormatter={d => fmtBucket(d, grain)} interval={data.length > 16 ? 'preserveStartEnd' : 0} minTickGap={14} />
          {mode === 'units'
            ? <YAxis tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={50} tickFormatter={axisUnits} />
            : <YAxis tick={{ fontSize: 11, fill: '#76807b' }} tickLine={false} axisLine={false} width={50} tickFormatter={v => `${v}×`} domain={[0, dataMax => Math.max(1.5, Math.ceil(dataMax * 4) / 4)]} />}
          <Tooltip content={<Tip grain={grain} mode={mode} types={types} />} cursor={{ fill: 'rgba(31,90,61,.06)' }} />
          {mode === 'units' ? (
            <>
              <Bar dataKey="total" name="Inward units" fill={G.g} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                {data.map(d => <Cell key={d.date} fill={G.g} />)}
                {showVals && <LabelList dataKey="total" position="top" formatter={fmtUnitsShort} style={{ fontSize: 10.5, fill: '#4a5550', fontWeight: 600 }} />}
              </Bar>
              <Line type="monotone" dataKey="sales" name="Sales units" stroke={G.l2} strokeWidth={2.2} dot={data.length <= 31 ? { r: 3, fill: G.l2, stroke: '#fff', strokeWidth: 1 } : false} isAnimationActive={false} />
            </>
          ) : (
            <>
              <ReferenceLine y={1} stroke="#8a948f" strokeDasharray="4 4" label={{ value: '1.0×', position: 'right', fontSize: 10.5, fill: '#76807b' }} />
              <Line type="monotone" dataKey="ratio" name="Inward ÷ sales" stroke={G.g} strokeWidth={2.4} dot={data.length <= 31 ? { r: 3, fill: G.g, stroke: '#fff', strokeWidth: 1 } : false} connectNulls isAnimationActive={false} />
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// Filters popover for the tab bar: opens under the button and aligns to its right edge, so it stays inside the viewport (today it is clipped).
export function IwFilters({ opts, filters, setFilters }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const on = e => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('[data-smsel-panel]')) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open])
  const n = inwardFilterCount(filters)
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="iv-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="7" y1="12" x2="17" y2="12" /><line x1="10" y1="18" x2="14" y2="18" /></svg>
        Filters{n > 0 && <span className="iv-in-fc">{n}</span>}
      </button>
      {open && (
        <div className="iv-menu iv-in-fp" role="dialog" aria-label="Inward filters">
          <b>Filters</b>
          <DesktopFilterFields opts={opts} filters={filters} setFilters={setFilters} />
          <span className="iv-note">Applies to every section; Reference lists ignore the date range.</span>
        </div>
      )}
    </div>
  )
}

// Removable "Filtered:" chips.
export function IwChips({ filters, setFilters }) {
  const items = []
  for (const [k, label] of [['warehouse', 'Warehouse'], ['sourceType', 'Source'], ['vendor', 'Vendor'], ['category', 'Category'], ['subCategory', 'Sub-category']]) {
    for (const v of filters[k] || []) items.push({ k, v, text: `${label}: ${v}` })
  }
  if (filters.sku) items.push({ k: 'sku', v: filters.sku, text: `SKU: ${filters.sku}` })
  if (!items.length) return null
  const remove = it => setFilters(f => (it.k === 'sku' ? { ...f, sku: '' } : { ...f, [it.k]: (f[it.k] || []).filter(x => x !== it.v) }))
  return (
    <div className="iv-in-chips"><span>Filtered:</span>
      {items.map(it => <button key={it.k + it.v} type="button" onClick={() => remove(it)} aria-label={`Remove ${it.text}`}>{it.text} ✕</button>)}
      <button type="button" className="clr" onClick={() => setFilters({})}>Clear all</button>
    </div>
  )
}
