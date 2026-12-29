// Inventory → POs (desktop): the pieces the Inward kit doesn't have. Same classes and colours as Inward (iv-split / iv-in-sr / iv-dp …).
import { useEffect, useRef, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList } from 'recharts'
import FilterDrawer from '../../../shell/FilterDrawer.jsx'
import { chipsFor } from '../../../shell/filterKit.js'
import { SearchableMultiSelect } from '../../theme.jsx'
import { kGap, BAR_MAX } from '../../../shell/seriesPalette.js'
import { fmtUnits } from '../../inwardUtils.js'
import { fmtUnitsShort } from '../shared/ivFormat.js'
import { warehouseName, pctText, poRangeLabel, poPresets } from './posModel.js'

const AXIS = { fontSize: 11, fill: '#76807b' }
const axisUnits = n => (n >= 1e5 ? `${+(n / 1e5).toFixed(2)} L` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n))

// "Open POs · PO date: <range>" (the date each PO was raised). Presets apply at once; a custom range applies with Apply.
export function PoDateControl({ state, today }) {
  const { preset, setPreset, setCustom, range } = state
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ from: '', to: '' })
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open])
  const presets = today ? poPresets(today) : []
  const active = preset === 'all' ? 'All dates' : presets.find(([, r]) => range && r.from === range.from && r.to === (range.to || today))?.[0]
  const pick = r => { if (r) { setCustom({ from: r.from, to: r.to }); setPreset('custom') } else setPreset('all'); setOpen(false) }
  const toggle = () => setOpen(o => { if (!o) setDraft({ from: range?.from || '', to: range?.to || '' }); return !o })
  const ok = draft.from && draft.to && draft.from <= draft.to
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="iv-dp" aria-haspopup="dialog" aria-expanded={open} onClick={toggle} title="Filters the page by the date each PO was raised">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        Open POs<em>· PO date: {poRangeLabel(range, today)}</em>
      </button>
      {open && (
        <div className="iv-pop" role="dialog" aria-label="PO date">
          <b>PO date (the day the PO was raised)</b>
          <div className="iv-pre">
            <button type="button" className={active === 'All dates' ? 'on' : ''} onClick={() => pick(null)}>All dates</button>
            {presets.map(([l, r]) => <button key={l} type="button" className={active === l ? 'on' : ''} onClick={() => pick(r)}>{l}</button>)}
          </div>
          <span className="iv-note">Custom range</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" aria-label="PO date from" value={draft.from} max={draft.to || today || undefined} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} />
            <span className="iv-mu">→</span>
            <input type="date" aria-label="PO date to" value={draft.to} min={draft.from || undefined} max={today || undefined} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} />
          </div>
          <button type="button" className="iv-btn" disabled={!ok} onClick={() => pick(draft)} style={{ justifyContent: 'center', background: ok ? 'var(--g)' : undefined, color: ok ? '#fff' : undefined, borderColor: ok ? 'var(--g)' : undefined }}>Apply</button>
          <span className="iv-note">Hero, tables and charts follow this. "POs booked" (this month vs last) does not.</span>
        </div>
      )}
    </div>
  )
}

// Filters drawer: source and warehouse (display names). The status picked in the Status panel shows as a chip too.
export function PosFilters({ sourceOpts, warehouseOpts, sources, setSources, warehouses, setWarehouses, status, setStatus, labelOf }) {
  const chips = [
    ...chipsFor('Source', sources, setSources, 'src'),
    ...chipsFor('Warehouse', warehouses.map(warehouseName), names => setWarehouses(warehouses.filter(w => names.includes(warehouseName(w)))), 'wh'),
    ...(status ? [{ key: 'status', label: `Status: ${labelOf[status] || status}`, onRemove: () => setStatus(null) }] : []),
  ]
  return (
    <FilterDrawer count={sources.length + warehouses.length + (status ? 1 : 0)} chips={chips} onClear={() => { setSources([]); setWarehouses([]); setStatus(null) }}
      hint={<span className="iv-note">Applies to every section. The PO date sits next to Filters.</span>}>
      <SearchableMultiSelect label="Source" options={sourceOpts} selected={sources} onChange={setSources} width={340} />
      <SearchableMultiSelect label="Warehouse" options={warehouseOpts} selected={warehouses} onChange={setWarehouses} getLabel={warehouseName} width={340} />
    </FilterDrawer>
  )
}

// Grey "Status · click to filter" panel (Inward's Source panel): total in L, a 5-colour bar, one row per status.
export function StatusPanel({ rows, total, active, onPick }) {
  const sum = rows.reduce((a, r) => a + (r.value || 0), 0) || 1
  return (
    <div className="iv-split" role="group" aria-label="Pending pieces by status">
      <div className="t"><span>Status · click to filter</span><b>{fmtUnitsShort(total)}</b></div>
      <div className="iv-sbar" aria-hidden="true">{rows.map(r => <i key={r.id} style={{ width: `${(r.value || 0) / sum * 100}%`, background: r.color }} />)}</div>
      {rows.map(r => {
        const on = active === r.id
        return (
          <button key={r.id} type="button" className={`r iv-in-sr${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onPick(on ? null : r.id)}
            title={`${r.label}: ${fmtUnits(r.value)} pieces on ${fmtUnits(r.lines)} lines`}>
            <span><i style={{ background: r.color }} />{r.label}{r.showLines ? ` · ${fmtUnits(r.lines)} lines` : ''}</span>
            <b><em>{fmtUnits(r.value)}</em>{' '}{pctText((r.value || 0) / sum)}</b>
          </button>
        )
      })}
    </div>
  )
}

function BookedTip({ active, payload, label, series, unit }) {
  if (!active || !payload?.length) return null
  const row = payload[0]?.payload || {}
  return (
    <div className="iv-in-tip">
      <b>{label}{row.partial ? ' · so far' : ''}</b>
      {series.filter(s => row[s.key]).map(s => <div key={s.key}><span><i style={{ background: s.color, width: 8, height: 8, borderRadius: 2, display: 'inline-block', marginRight: 6 }} />{s.name}</span><b>{fmtUnits(row[s.key])}</b></div>)}
      <div style={{ borderTop: '1px solid #eef2f0', paddingTop: 3, marginTop: 2 }}><span>Total {unit}</span><b>{fmtUnits(row.total)}</b></div>
    </div>
  )
}

// Value label for BookedChart: only on the peak bucket and the latest one.
function PeakLabel({ x, y, index, data, peak, last }) {
  if (index !== peak && index !== last) return null
  const d = data[index]
  if (!d || !d.total) return null
  const so = d.partial
  return <text x={x} y={y - 7} textAnchor="middle" fontSize={10.5} fontWeight={so ? 500 : 650} fill={so ? '#76807b' : '#2f3a34'}>{so ? `${fmtUnitsShort(d.total)} so far` : fmtUnitsShort(d.total)}</text>
}

// POs booked: stacked by source; a label on the peak bucket and on the latest one ("N so far", faded with a dashed outline while it fills).
export function BookedChart({ data, series, unit, height = 230 }) {
  const [cw, setCw] = useState(0)
  const peak = data.reduce((best, d, i) => (d.total > (data[best]?.total ?? -1) ? i : best), -1)
  const last = data.length - 1
  return (
    <div className="iv-chart" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" onResize={w => setCw(Math.round(w))}>
        <ComposedChart data={data} margin={{ top: 20, right: 28, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length, cw)}>
          <CartesianGrid stroke="#eef2f0" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={data.length > 16 ? 'preserveStartEnd' : 0} minTickGap={12} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={54} tickFormatter={axisUnits} />
          <Tooltip content={<BookedTip series={series} unit={unit} />} cursor={{ fill: 'rgba(31,90,61,.06)' }} />
          {series.map((s, si) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="s" fill={s.color} maxBarSize={BAR_MAX} isAnimationActive={false} radius={si === series.length - 1 ? [4, 4, 0, 0] : 0}>
              {data.map((d, i) => <Cell key={i} fill={s.color} fillOpacity={d.partial ? 0.4 : 1} stroke={d.partial ? '#76807b' : undefined} strokeDasharray={d.partial ? '4 3' : undefined} />)}
            </Bar>
          ))}
          <Line dataKey="total" stroke="none" dot={false} activeDot={false} legendType="none" isAnimationActive={false}>
            <LabelList dataKey="total" content={<PeakLabel data={data} peak={peak} last={last} />} />
          </Line>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// Value on top of a bar, one line (recharts would wrap it to the bar width), only at or above `min`.
function BarValue({ x, y, width, value, min }) {
  if (!(value >= min)) return null
  return <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#4a5550">{fmtUnitsShort(value)}</text>
}

// Expected arrivals by week: Late (red) first, then the weeks, then "12 wk+". Labels on bars at or above `labelMin`.
export function ArrivalsChart({ data, valueKey, labelMin, unit, height = 260 }) {
  const [cw, setCw] = useState(0)
  return (
    <div className="iv-chart" style={{ height, flex: '1 1 auto', minHeight: height }}>
      <ResponsiveContainer width="100%" height="100%" onResize={w => setCw(Math.round(w))}>
        <ComposedChart data={data} margin={{ top: 20, right: 4, left: 0, bottom: 0 }} barCategoryGap={kGap(data.length, cw)}>
          <CartesianGrid stroke="#eef2f0" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={0} minTickGap={4} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={54} tickFormatter={axisUnits} />
          <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} formatter={(v, _n, p) => [`${fmtUnits(v)} ${unit}${p?.payload?.lines != null && valueKey !== 'lines' ? ` · ${fmtUnits(p.payload.lines)} lines` : ''}`, p?.payload?.title || '']} labelFormatter={() => ''} cursor={{ fill: 'rgba(31,90,61,.06)' }} />
          <Bar dataKey={valueKey} radius={[4, 4, 0, 0]} maxBarSize={BAR_MAX} isAnimationActive={false}>
            {data.map(d => <Cell key={d.key} fill={d.color} />)}
            {labelMin != null && <LabelList dataKey={valueKey} content={<BarValue min={labelMin} />} />}
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

// One 100% bar of a vendor's status mix; the numbers sit in the hover title (and in Export).
export function MixBar({ parts, title }) {
  const sum = parts.reduce((a, p) => a + (p.value || 0), 0)
  if (!sum) return <span className="iv-mu2">—</span>
  return (
    <span className="iv-pos-mix" title={title} role="img" aria-label={title}>
      {parts.map(p => (p.value > 0 ? <i key={p.key} style={{ width: `${p.value / sum * 100}%`, background: p.color }} /> : null))}
    </span>
  )
}
