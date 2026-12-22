import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts'
import { sc, dBar, dGap } from '../shell/seriesPalette.js'
import { useApi, RULE } from './pcDetailApi.js'
import { C } from '../utils.js'
import { monthLabel, basisOf, packBasisLabel, bandLabel, aspInfo } from './productCostViews.js'
import { unit, total, fmtDate, pctTxt } from './productCostFmt.js'
import { Fragment, useState } from 'react'
import { ReviewBlock, ExcludeAction, ExcludeForm, PkgOverrideAction, PkgOverrideForm, ExcludedLines, PkgPurchaseLines } from './pcReviewParts.jsx'

// Product Cost Analysis drill-down for one SKU and month: COGS build-up (one labelled stacked bar), the margin line,
// the month's import shipments with linked vouchers and/or domestic purchase lines, the BOM and a 6-month trend.
// Shown in the laptop drawer and the phone bottom sheet.
const T = { fontSize: 12, color: C.t3 }
const H = { fontSize: 13, fontWeight: 700, color: C.t1, margin: '0 0 6px' }

// One horizontal stacked bar with each part labelled under it.
export function BuildUpBar({ row, height = 18 }) {
  const fc = row ? (row.fc ?? ((row.frt || 0) + (row.cha || 0))) : 0
  const parts = row ? [
    { key: 'product', label: 'Product', v: row.rate || 0, color: C.acc },
    { key: 'duty', label: 'Duty', v: row.duty || 0, color: C.blue.bd },
    { key: 'fc', label: 'Freight + CHA', v: fc || 0, color: C.blue.tx },
    { key: 'pack', label: 'Packaging', v: row.pack || 0, color: C.acs },
    { key: 'dexp', label: `Direct exp${row.band != null ? ` ${+(row.band * 100).toFixed(1)}%` : ''}`, v: row.dexp || 0, color: C.amber.bd },
  ].filter(p => p.v > 0) : []
  const sum = parts.reduce((a, p) => a + p.v, 0)
  if (!sum) return <div style={T}>No cost for this month.</div>
  return (
    <div>
      <div style={{ display: 'flex', height, borderRadius: 5, overflow: 'hidden' }}>
        {parts.map(p => <div key={p.key} title={`${p.label} ${unit(p.v)}`} style={{ width: `${(p.v / sum) * 100}%`, background: p.color }} />)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 6, fontSize: 12, color: C.t2 }}>
        {parts.map(p => <span key={p.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: p.color }} />{p.label} <b style={{ color: C.t1, fontVariantNumeric: 'tabular-nums' }}>{unit(p.v)}</b></span>)}
        <span>= COGS <b style={{ color: C.t1 }}>{unit(row.cogs)}</b>{row.prov ? <span style={{ color: C.amber.tx }}> · provisional (import charges pending)</span> : ''}</span>
      </div>
    </div>
  )
}

const th = { textAlign: 'left', fontSize: 12, fontWeight: 700, color: C.t3, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
const td = { fontSize: 12.5, color: C.t1, padding: '6px 8px', borderBottom: `1px solid ${C.border}`, whiteSpace: 'nowrap' }
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }

// Linked charge vouchers. Fits the drawer: ledger / voucher / date / flag stack in the first column, rule + days in
// the second, amounts right-aligned; text wraps, so no column is ever hidden.
function VoucherTable({ links, toSku = true }) {
  const w = { ...td, whiteSpace: 'normal', overflowWrap: 'anywhere' }
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
      <colgroup><col /><col style={{ width: 96 }} />{toSku && <col style={{ width: 88 }} />}<col style={{ width: 88 }} /></colgroup>
      <thead><tr><th style={{ ...th, whiteSpace: 'normal' }}>Ledger · voucher · date</th><th style={{ ...th, whiteSpace: 'normal' }}>Rule · days after goods</th>{toSku && <th style={{ ...th, textAlign: 'right', whiteSpace: 'normal' }}>To this SKU</th>}<th style={{ ...th, textAlign: 'right', whiteSpace: 'normal' }}>Voucher ₹</th></tr></thead>
      <tbody>
        {links.map((c, i) => <tr key={i}>
          <td style={w}>{c.ledger}<div style={{ fontSize: 12, color: C.t3 }}>{c.voucher} · {fmtDate(c.date)}</div>{c.flag && <div style={{ fontSize: 12, color: C.amber.tx }}>{c.flag === 'over60' ? `${(c.ratio * 100).toFixed(0)}% of goods: check` : 'Part not linked'}</div>}</td>
          <td style={w}>{RULE[c.rule] || 'not linked'}{c.days != null && <div style={{ fontSize: 12, color: C.t3 }}>{c.days} day{c.days === 1 ? '' : 's'}</div>}</td>
          {toSku && <td style={num}>{total(c.toSku)}</td>}
          <td style={num}>{total(c.value)}</td>
        </tr>)}
        {!links.length && <tr><td style={td} colSpan={4}>No charge vouchers linked yet.</td></tr>}
      </tbody>
    </table>
  )
}

function Shipments({ data }) {
  const list = data.shipments || []
  if (!list.length) return null
  return (
    <div>
      <div style={H}>Import shipments{data.sourceMonth ? ` · landed rate carried from ${monthLabel(data.sourceMonth)}` : ''}</div>
      {list.map(s => (
        <div key={s.id} style={{ marginBottom: 10, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8 }}>
          <div style={{ fontSize: 12.5, color: C.t1, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <b>{fmtDate(s.date)} · {s.voucher}</b><span>{s.vendor}</span><span>qty {Math.round(s.qty).toLocaleString('en-IN')}</span><span>${Math.round(s.usd).toLocaleString('en-IN')} × {s.roe?.toFixed(2)}</span>
            <span>goods {total(s.goods)} · duty {total(s.duty)} · freight {total(s.freight)} · CHA {total(s.cha)} → {unit(s.landed / (s.qty || 1))}/unit</span>
            <span style={{ color: s.status === 'complete' ? C.green.tx : C.amber.tx, fontWeight: 600 }}>{s.status === 'pending' ? 'charges pending' : s.status}</span>
          </div>
          <div style={{ marginTop: 6 }}><VoucherTable links={s.charges} /></div>
        </div>
      ))}
    </div>
  )
}

function Lines({ data, overall, rv, sku }) {
  const [openLk, setOpenLk] = useState(null) // the line whose Exclude form is open (full-width row under it)
  const lines = data.lines?.length ? data.lines : data.sourceLines || []
  if (!lines.length && overall) return null
  return (
    <div>
      <div style={H}>{overall ? 'Domestic purchase lines' : 'Purchase lines'}{!data.lines?.length && data.sourceMonth ? ` · none this month, rate carried from ${monthLabel(data.sourceMonth)}` : ''}</div>
      <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
        <colgroup><col style={{ width: 92 }} /><col /><col style={{ width: 104 }} /><col style={{ width: 84 }} /></colgroup>
        <thead><tr><th style={{ ...th, whiteSpace: 'normal' }}>Date · voucher</th><th style={{ ...th, whiteSpace: 'normal' }}>Vendor · Tally name</th><th style={{ ...th, textAlign: 'right', whiteSpace: 'normal' }}>Qty × rate</th><th style={{ ...th, textAlign: 'right' }}>Value</th></tr></thead>
        <tbody>
          {lines.map((l, i) => <Fragment key={i}><tr>
            <td style={{ ...td, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{fmtDate(l.date)}<div style={{ fontSize: 12, color: C.t3 }}>{l.voucher}</div></td>
            <td style={{ ...td, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{l.vendor}<div style={{ fontSize: 12, color: C.t3 }}>{l.name}</div></td>
            <td style={{ ...num, whiteSpace: 'normal' }}>{l.qty.toLocaleString('en-IN')}<div style={{ fontSize: 12, color: C.t3 }}>× {unit(l.rate)}</div></td>
            <td style={num}>{total(l.value)}{rv?.can && <div><ExcludeAction rv={rv} line={l} ledger="domestic" sku={sku} onOpen={() => setOpenLk(l.lk)} /></div>}</td>
          </tr>
          {openLk === l.lk && <tr><td colSpan={4} style={{ padding: '0 8px 8px' }}><ExcludeForm rv={rv} line={l} ledger="domestic" sku={sku} onClose={() => setOpenLk(null)} /></td></tr>}</Fragment>)}
          {!lines.length && <tr><td style={td} colSpan={4}>No purchase lines.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function Bom({ bom, rv, month, months }) {
  const [openPk, setOpenPk] = useState(null) // the BOM line whose Override form is open
  return (
    <div>
      <div style={H}>Packaging BOM</div>
      {bom.length ? (
        <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
          <thead><tr><th style={{ ...th, whiteSpace: 'normal' }}>Packaging SKU · name</th><th style={{ ...th, textAlign: 'right', width: 70 }}>Qty / unit</th><th style={{ ...th, textAlign: 'right', width: 86 }}>Cost / unit</th><th style={{ ...th, width: 130, whiteSpace: 'normal' }}>Cost from</th></tr></thead>
          <tbody>{bom.map((b, i) => (
            <Fragment key={i}><tr><td style={{ ...td, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{b.pkgSku}<div style={{ fontSize: 12, color: C.t3 }}>{b.name || '—'}</div></td><td style={num}>{b.qty}</td><td style={num}>{unit(b.cost)}</td>
              <td style={{ ...td, whiteSpace: 'normal' }}>{b.basis === 'ledger' ? 'Packaging ledger' : b.basis === 'carried' ? `Ledger, carried from ${monthLabel(b.from)}` : b.basis === 'master' ? 'Master (fallback)' : b.basis === 'override' ? `Review override from ${monthLabel(b.from)}` : 'Missing'}
                {rv?.can && <div><PkgOverrideAction rv={rv} b={b} month={month} months={months} onOpen={() => setOpenPk(b.pkgSku)} /></div>}</td></tr>
              {openPk === b.pkgSku && <tr><td colSpan={4} style={{ padding: '0 8px 8px' }}><PkgOverrideForm rv={rv} b={b} month={month} months={months} onClose={() => setOpenPk(null)} /></td></tr>}</Fragment>
          ))}</tbody>
        </table>
      ) : <div style={T}>No packaging BOM for this SKU, so packaging is ₹0.</div>}
    </div>
  )
}

export function Trend({ trend }) {
  return (
    <div>
      <div style={H}>6-month COGS trend</div>
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={trend.map(t => ({ ...t, label: monthLabel(t.m) }))} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={dGap(trend.length, undefined)}>
          <CartesianGrid vertical={false} stroke={C.border} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
          <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={60} tickFormatter={v => unit(v)} />
          <Tooltip formatter={v => unit(v)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="product" name="Product" stackId="t" fill={sc(0, C.acc)} maxBarSize={dBar()} isAnimationActive={false} />
          <Bar dataKey="extras" name="Import extras" stackId="t" fill={sc(1, C.blue.bd)} maxBarSize={dBar()} isAnimationActive={false} />
          <Bar dataKey="packaging" name="Packaging" stackId="t" fill={sc(2, C.acs)} maxBarSize={dBar()} isAnimationActive={false} />
          <Bar dataKey="dexp" name="Direct exp" stackId="t" fill={sc(3, C.amber.bd)} maxBarSize={dBar()} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

// Everything for one SKU + month. `row` is the table row (already on the page); the rest loads on demand.
// rv (reviewers): review block + Exclude / Override actions; months: the page's range (override month pickers);
// onNext(item): "Approve & next" moves the drawer to the next SKU to review.
export function SkuDetail({ source = 'domestic', sku, month, row, skuInfo, rv = null, months = [], onNext = null }) {
  const key = sku && month ? `${source}|${sku}|${month}|${rv?.ver || 0}` : null
  const { loading, data, error } = useApi(key, { action: 'detail', ...(source !== 'domestic' ? { source } : {}), sku, month })
  const aspI = aspInfo(skuInfo), asp = aspI?.asp ?? null
  const pct = asp && row ? row.cogs / asp : null
  return (
    <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div>
        <div style={H}>COGS build-up · {monthLabel(month)} <span style={{ fontWeight: 400, color: C.t3 }}>{row ? `· ${basisOf(row).label} · ${packBasisLabel(row.pb)}${row.band != null ? ` · band ${bandLabel(row.band)}` : ''}` : ''}</span></div>
        <BuildUpBar row={row} />
      </div>
      <div style={{ fontSize: 12.5, color: C.t2 }}>
        {asp ? <>Margin: COGS {unit(row?.cogs)} vs selling price {unit(asp)} (ex-GST, last {aspI.days} days) = <b style={{ color: pct > 0.5 ? C.red.tx : C.t1 }}>{pctTxt(pct)}</b> of price{pct > 0.5 ? ' (above 50%)' : ''}. </> : 'Not sold in the last 60 days. '}
        {row?.cur > 0 && <>Current P&L COGS {unit(row.cur)} ({pctTxt((row.cogs - row.cur) / row.cur)}).</>}
      </div>
      {rv?.can && <ReviewBlock rv={rv} k={sku} month={month} row={row} months={months} onNext={onNext} />}
      {loading && <div style={T}>Loading purchase detail…</div>}
      {error && <div style={{ ...T, color: C.red.tx }}>Couldn't load the detail: {error}</div>}
      {data && (<>
        {source !== 'domestic' && <Shipments data={data} />}
        {source !== 'import' && <Lines data={data} overall={source === 'overall'} rv={rv} sku={sku} />}
        <Bom bom={data.bom} rv={rv} month={month} months={months} />
        {rv?.can && <PkgPurchaseLines rv={rv} list={data.pkgPurchase} />}
        <ExcludedLines rv={rv} lines={data.excludedLines} />
        <Trend trend={data.trend} />
      </>)}
      {skuInfo && <div style={T}>Last 60 days: {Math.round(skuInfo.qty60 || 0).toLocaleString('en-IN')} units · {total(skuInfo.rev60)} revenue ex-GST.</div>}
    </div>
  )
}

// Import: one shipment (Shipments table → drawer): lines and every linked voucher.
export function ShipmentDetail({ id, base }) {
  const { loading, data, error } = useApi(id ? `ship|${id}` : null, { ...base, source: 'import', action: 'shipment', id })
  if (loading) return <div style={T}>Loading shipment…</div>
  if (error || !data) return <div style={{ ...T, color: C.red.tx }}>{error || 'Not found'}</div>
  return (
    <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div style={{ fontSize: 12.5, color: C.t2 }}>{data.vendor} · ${Math.round(data.usd).toLocaleString('en-IN')} × {data.roe?.toFixed(2)} = goods {total(data.goods)} · duty {total(data.duty)} · freight {total(data.freight)} · CHA {total(data.cha)} · landed ÷ goods {(data.landed / data.goods).toFixed(3)}× · <b>{data.status === 'pending' ? 'charges pending' : data.status}</b></div>
      <div>
        <div style={H}>Lines</div>
        <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
          <thead><tr><th style={{ ...th, whiteSpace: 'normal' }}>SKU / Tally name</th><th style={{ ...th, textAlign: 'right' }}>Qty</th><th style={{ ...th, textAlign: 'right' }}>Goods</th><th style={{ ...th, textAlign: 'right' }}>Duty</th><th style={{ ...th, textAlign: 'right' }}>Freight</th><th style={{ ...th, textAlign: 'right' }}>CHA</th></tr></thead>
          <tbody>{data.lines.map((l, i) => <tr key={i}><td style={{ ...td, whiteSpace: 'normal', overflowWrap: 'anywhere' }}><b>{l.sku || 'unmapped'}</b><div style={{ color: C.t3, fontSize: 12 }}>{l.name}</div></td><td style={num}>{Math.round(l.qty).toLocaleString('en-IN')}</td><td style={num}>{total(l.goods)}</td><td style={num}>{total(l.duty)}</td><td style={num}>{total(l.freight)}</td><td style={num}>{total(l.cha)}</td></tr>)}</tbody>
        </table>
      </div>
      <div><div style={H}>Linked charge vouchers</div><VoucherTable links={data.links} toSku={false} /></div>
    </div>
  )
}
