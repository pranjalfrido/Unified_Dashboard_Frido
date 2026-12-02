import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { authFetch } from '../authFetch.js'
import { C } from '../utils.js'
import { monthLabel, basisOf, packBasisLabel, bandLabel, inr } from './productCostViews.js'

// Product Cost Analysis drill-down for one SKU and month (docs/PRODUCT_COST_PROMPT.md §3 and §4):
// the COGS build-up waterfall, the month's purchase lines, BOM lines with cost source, and a 6-month trend.
const API = import.meta.env.VITE_API_URL || ''
const T = { fontSize: 12, color: C.t3 }

// Drill-down data for one SKU + month. The answer is stored with its key, so a new pick shows "loading" until its
// own answer arrives (no synchronous setState inside the effect).
function useSkuDetail(sku, month) {
  const key = sku && month ? `${sku}|${month}` : null
  const [state, setState] = useState({ key: null, data: null, error: null })
  useEffect(() => {
    if (!key) return
    let live = true
    authFetch(`${API}/api/product-cost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'detail', sku, month }) })
      .then(r => r.json().then(j => (r.ok ? j : Promise.reject(new Error(j.error || r.status)))))
      .then(d => live && setState({ key, data: d, error: null }), e => live && setState({ key, data: null, error: e.message }))
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key covers sku and month
  const mine = key && state.key === key
  return { loading: !!key && !mine, data: mine ? state.data : null, error: mine ? state.error : null }
}

// Waterfall: purchase rate → duty → freight/CHA (import only) → packaging → direct expense → COGS.
export function CostWaterfall({ row, height = 230 }) {
  if (!row) return <div style={T}>Pick a SKU to see how its COGS is built.</div>
  const steps = [
    { name: 'Purchase rate', v: row.rate, basis: basisOf(row).label },
    { name: 'Duty', v: 0, basis: 'Import only (Phase 2)' },
    { name: 'Freight / CHA', v: 0, basis: 'Import only (Phase 2)' },
    { name: 'Packaging', v: row.pack, basis: packBasisLabel(row.pb) },
    { name: `Direct exp ${row.band != null ? `${+(row.band * 100).toFixed(1)}%` : ''}`, v: row.dexp, basis: row.band != null ? `Band ${bandLabel(row.band)} on product + packaging` : 'No band' },
  ]
  let run = 0
  const data = steps.map(s => { const d = { name: s.name, base: run, value: s.v || 0, basis: s.basis }; run += s.v || 0; return d })
  data.push({ name: 'COGS', base: 0, value: row.cogs, basis: 'Product + packaging + direct expense', total: true })
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid vertical={false} stroke={C.border} />
        <XAxis dataKey="name" tick={{ fontSize: 12, fill: C.t3 }} interval={0} />
        <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={64} tickFormatter={v => `₹${Math.round(v).toLocaleString('en-IN')}`} />
        <Tooltip cursor={{ fill: 'rgba(0,0,0,.03)' }} content={({ active, payload }) => {
          if (!active || !payload?.length) return null
          const p = payload.find(x => x.dataKey === 'value')?.payload
          return <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 10px', fontSize: 12 }}><b>{p.name}</b>: {inr(p.value)}<div style={{ color: C.t3 }}>{p.basis}</div></div>
        }} />
        <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
        <Bar dataKey="value" stackId="w" radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {data.map((d, i) => <Cell key={i} fill={d.total ? C.acc : d.value ? C.acs : C.border} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

const th = { textAlign: 'left', fontSize: 12, fontWeight: 700, color: C.t3, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
const td = { fontSize: 12.5, color: C.t1, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

export function DetailBody({ sku, month, row, skuInfo }) {
  const { loading, data, error } = useSkuDetail(sku, month)
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, marginBottom: 6 }}>COGS build-up · {monthLabel(month)}</div>
        <CostWaterfall row={row} />
      </div>
      {loading && <div style={T}>Loading purchase lines…</div>}
      {error && <div style={{ ...T, color: C.red.tx }}>Couldn't load the drill-down: {error}</div>}
      {data && (<>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, marginBottom: 6 }}>
            (a) Purchase lines · {monthLabel(month)}{data.sourceMonth ? ` · none this month, rate carried from ${monthLabel(data.sourceMonth)}` : ''}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>Date</th><th style={th}>Vendor</th><th style={th}>Voucher</th><th style={th}>Tally name</th><th style={{ ...th, textAlign: 'right' }}>Qty</th><th style={{ ...th, textAlign: 'right' }}>Rate</th><th style={{ ...th, textAlign: 'right' }}>Value</th></tr></thead>
              <tbody>
                {(data.lines.length ? data.lines : data.sourceLines).map((l, i) => (
                  <tr key={i}><td style={td}>{l.date}</td><td style={td}>{l.vendor}</td><td style={td}>{l.voucher}</td><td style={{ ...td, whiteSpace: 'normal' }}>{l.name}</td><td style={num}>{l.qty.toLocaleString('en-IN')}</td><td style={num}>{inr(l.rate)}</td><td style={num}>{inr(l.value, 0)}</td></tr>
                ))}
                {!data.lines.length && !data.sourceLines.length && <tr><td style={td} colSpan={7}>No purchase lines.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, marginBottom: 6 }}>(b) Packaging BOM</div>
          {data.bom.length ? (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={th}>Packaging SKU</th><th style={th}>Name</th><th style={{ ...th, textAlign: 'right' }}>Qty / unit</th><th style={{ ...th, textAlign: 'right' }}>Cost / unit</th><th style={th}>Cost from</th></tr></thead>
              <tbody>{data.bom.map((b, i) => (
                <tr key={i}><td style={td}>{b.pkgSku}</td><td style={td}>{b.name || '—'}</td><td style={num}>{b.qty}</td><td style={num}>{inr(b.cost)}</td>
                  <td style={td}>{b.basis === 'ledger' ? `Packaging ledger ${monthLabel(month)}` : b.basis === 'carried' ? `Packaging ledger, carried from ${monthLabel(b.from)}` : b.basis === 'master' ? 'Packaging master (fallback)' : 'Missing'}</td></tr>
              ))}</tbody>
            </table>
          ) : <div style={T}>No packaging BOM for this SKU, so packaging is ₹0.</div>}
        </div>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.t1, marginBottom: 6 }}>(c) 6-month COGS trend</div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data.trend.map(t => ({ ...t, label: monthLabel(t.m) }))} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid vertical={false} stroke={C.border} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
              <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={64} tickFormatter={v => `₹${Math.round(v).toLocaleString('en-IN')}`} />
              <Tooltip formatter={v => inr(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="product" name="Product" stackId="t" fill={C.acc} isAnimationActive={false} />
              <Bar dataKey="extras" name="Import extras" stackId="t" fill={C.blue.bd} isAnimationActive={false} />
              <Bar dataKey="packaging" name="Packaging" stackId="t" fill={C.acs} isAnimationActive={false} />
              <Bar dataKey="dexp" name="Direct exp" stackId="t" fill={C.amber.bd} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </>)}
      {skuInfo && <div style={T}>Last 60 days: {Math.round(skuInfo.qty60).toLocaleString('en-IN')} units · {inr(skuInfo.rev60, 0)} revenue ex-GST.</div>}
    </div>
  )
}
