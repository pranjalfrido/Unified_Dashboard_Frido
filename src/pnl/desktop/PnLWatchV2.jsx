import { useState, useRef, useEffect } from 'react'
import { C } from '../../utils.js'
import { SV2_CSS } from '../../sales/desktop/ui.jsx'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'
import { fmt } from '../../overview/desktop/money.js'
import { rsTotalCol } from '../../shell/rupees.js'
import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import { PNL_MATERIALITY } from '../../config/metricTargets.js'
import { matrixPoints } from '../../responsive/marginMatrixPoints.js'
import { axisFor } from '../../shell/axisRule.js'
import { useBoxSize } from '../../shell/useBoxSize.js'
import EdgeArrow from '../../shell/EdgeArrow.jsx'
import { authFetch } from '../../authFetch.js'
import { getCogsForRange } from '../pnlUtils.js'

// P&L desktop revamp, P1: "Where is margin leaking?" — the watchlist as a table (WatchlistV2) and the
// margin matrix + biggest fixes pair (MatrixFixesV2). Purely presentational: the rule engine is
// src/responsive/useMarginRules.js, the matrix points are src/responsive/marginMatrixPoints.js and
// the fixes list is the engine's CM1 rule items, all unchanged.
const M = C.m
const CSS = `
.pv2 .wl-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.pv2 .wl-head h3{margin:0;font-size:15.5px;font-weight:700;display:inline}.pv2 .wl-head .s{color:var(--mu);font-size:12px;font-weight:500;margin-left:8px}
.pv2 .rl-btn{font:inherit;font-size:12.5px;font-weight:600;color:var(--tx);background:#fff;border:1px solid #d6e3db;border-radius:9px;padding:5px 10px;cursor:pointer}
.pv2 .rl-pop{position:absolute;right:0;top:115%;z-index:40;width:300px;background:#fff;border:1px solid var(--ln);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);padding:10px 12px;font-size:12px;color:#4a554f;line-height:1.6;text-align:left}
.pv2 .rl-pop b{color:var(--tx)}
.pv2 .wl td{vertical-align:middle}
.pv2 .wl tr.on td{background:var(--gl)}
.pv2 .wl .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;vertical-align:middle}
.pv2 .wl .imp{display:inline-block;width:110px;height:6px;border-radius:4px;background:#eef1ef;position:relative;vertical-align:middle}
.pv2 .wl .imp i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:var(--dn)}
.pv2 .wl .lk{font:inherit;font-size:12.5px;font-weight:600;color:var(--g);background:none;border:0;cursor:pointer;padding:2px 0;white-space:nowrap}
.pv2 .wl .lk:hover{text-decoration:underline}
.pv2 .mf{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}
.pv2 .mf .card{display:flex;flex-direction:column;min-height:0}
.pv2 .mf .fx-scroll{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.pv2 .mf .fx-more{margin-top:auto}
.pv2 .mf .foot{margin-top:6px}
.pv2 .fx-row{display:grid;grid-template-columns:18px minmax(0,1fr) auto auto auto;align-items:center;gap:6px;padding:3px 0;min-height:40px;box-sizing:border-box;border-bottom:1px solid var(--ln2)}
.pv2 .fx-row:last-child{border-bottom:0}
.pv2 .fx-n{color:var(--mu);font-size:12px;font-weight:700;text-align:right}
.pv2 .fx-nm{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv2 .fx-sub{font-size:12px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv2 .fx-tag{font-size:10.5px;font-weight:700;border-radius:6px;padding:2px 6px;background:#fcf0dc;color:var(--am);margin-left:6px;vertical-align:middle}
.pv2 .fx-amt{font-size:13px;font-weight:700;color:var(--dn);white-space:nowrap}
.pv2 .fx-sim{font:inherit;font-size:12.5px;font-weight:600;border:1px solid #d6e3db;background:#fff;color:var(--g);border-radius:8px;padding:4px 8px;cursor:pointer;white-space:nowrap}
@media (max-width:1180px){.pv2 .mf{grid-template-columns:minmax(0,1fr)}}
@media (max-width:1360px){.pv2 .wl th:nth-child(2),.pv2 .wl td:nth-child(2),.pv2 .wl th:nth-child(4),.pv2 .wl td:nth-child(4){display:none}}
`

const barLine = (id, b, prevLabel) => ({
  loss: 'CM2 below 0',
  thin: b.cm2Target != null ? `CM2 below ${b.cm2Target}%` : 'CM2 below target',
  cm1: `CM1 < ${b.cm1}%`,
  ret: `Returns > ${b.ret}% of gross`,
  cogs: `COGS > ${b.cogs}%`,
  gm: `GM < ${b.gm}%`,
  asp: `ASP down > ${b.aspDrop}%${prevLabel ? ` vs ${prevLabel}` : ''}`,
  retup: `Returns up > ${b.retUp} pts${prevLabel ? ` vs ${prevLabel}` : ''}`,
}[id] || '')

// Same lines as the laptop WatchlistCard's popover (bars of THIS tab, then the materiality note)
function RulesPop({ bars, title }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const lines = [
    bars.cm1 != null && `CM1 below ${bars.cm1}%`, bars.cogs != null && `COGS above ${bars.cogs}%`, bars.gm != null && `GM below ${bars.gm}%`,
    bars.ret != null && `Returns above ${bars.ret}% of gross`, bars.cm2Target != null && `Healthy CM2: ${bars.cm2Target}%`,
    bars.aspDrop != null && `ASP down more than ${bars.aspDrop}% vs previous period`, bars.retUp != null && `Returns up more than ${bars.retUp} pts vs previous period`,
    `Products with < ${PNL_MATERIALITY.minShareOfGross * 100}% of gross and < ${PNL_MATERIALITY.minUnits} units aren't checked`,
    '"Others" isn\'t checked (not a product)',
  ].filter(Boolean)
  return (
    <span ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="rl-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>Rules for {title} ▾</button>
      {open && (
        <div role="dialog" aria-label={`Rules for ${title}`} className="rl-pop">
          <b>Bars for {bars.label || title}</b>
          {lines.map(l => <div key={l}>· {l}</div>)}
          <div style={{ marginTop: 6, color: 'var(--mu)' }}>Set in src/config/metricTargets.js</div>
        </div>
      )}
    </span>
  )
}

export function WatchlistV2({ m }) {
  const mg = m?.margin
  if (!mg) return null
  const rules = mg.rules || []
  const pending = m.pendingPrev || []
  const needs = mg.needsAction?.length || 0
  const maxImp = Math.max(1, ...rules.map(r => Math.abs(r.impact || 0)))
  return (
    <section className="sv2 pv2">
      <style>{SV2_CSS}{INFO_CSS}{CSS}</style>
      <div className="card" data-testid="watchlist-v2">
        <div className="wl-head">
          <div>
            <h3>Margin watchlist</h3>
            <span className="s">{needs} product{needs === 1 ? '' : 's'} need{needs === 1 ? 's' : ''} action (2+ rules or a loss) · {mg.checkedCount} checked</span>
          </div>
          <RulesPop bars={mg.bars} title={m.title} />
        </div>
        <table className="wl">
          <thead>
            <tr><th>Rule</th><th>Bar</th><th className="r">Products</th><th>Impact</th><th>₹ at stake</th><th className="r">Revenue</th><th /></tr>
          </thead>
          <tbody>
            {rules.map(r => {
              const on = m.activeRule === r.id
              return (
                <tr key={r.id} className={on ? 'on' : undefined} aria-selected={on}>
                  <td className="nw">
                    <span className="dot" aria-hidden="true" style={{ background: r.count ? (r.red ? 'var(--dn)' : 'var(--am)') : '#cfd8d3' }} />
                    <span className="b">{r.name}</span>{' '}{r.info && <Info text={r.info} label={`About ${r.name}`} />}
                  </td>
                  <td className="m nw">{barLine(r.id, mg.bars, m.prevLabel)}</td>
                  <td className="r b">{r.count}</td>
                  <td>{r.count > 0 && <span className="imp"><i style={{ width: `${Math.max(4, Math.round(Math.abs(r.impact) / maxImp * 100))}%` }} /></span>}</td>
                  <td className="nw" style={{ color: r.count ? 'var(--dn)' : 'var(--mu)', fontWeight: r.count ? 700 : 500 }}>
                    {r.count ? `${fmt(r.impact)} ${r.what}` : 'All clear'}
                  </td>
                  <td className="r">{r.count ? fmt(r.revenue) : '—'}</td>
                  <td className="r">{r.count > 0 && <button type="button" className="lk" onClick={() => m.onPickRule?.(r.id)}>Show in table ›</button>}</td>
                </tr>
              )
            })}
            {pending.map(name => (
              <tr key={name} aria-busy="true">
                <td className="b" style={{ color: 'var(--mu)' }}><span className="dot" aria-hidden="true" style={{ background: '#cfd8d3' }} />{name}</td>
                <td className="m" colSpan={6}>waiting for the previous period…</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="foot">Click a rule to jump to the product table, filtered to those products{m.flags?.returnsNotCaptured ? '. Returns are not captured on this channel, so the returns rules are not checked.' : ''}</p>
      </div>
    </section>
  )
}

// x is on a square-root scale (a few large products would squeeze the rest to the left edge): same as MarginMatrix.jsx
function MatrixSvg({ rows, bar, onSelect }) {
  const { pts, median } = matrixPoints(rows, bar)
  const [boxRef, box] = useBoxSize({ w: 600, h: 440 })
  if (!pts.length) return <div className="empty">No product has enough data to plot.</div>
  const maxX = Math.sqrt(Math.max(...pts.map(p => p.x)) * 1.05)
  // y axis: shared rule (src/shell/axisRule.js): range of the non-outlier products, at most 7 tick labels, outliers pinned to the edge with an arrow
  const ax = axisFor(pts.map(p => p.y), { include: [bar], maxTicks: 7, minSpan: 20 })
  const minY = ax.min, maxY = ax.max
  // Drawn 1:1 in screen pixels (W, H = the real box), so all text is the app's normal 11–12 px at any card width.
  // The quadrant labels live in a strip above and below the plot, so a marker pinned to the edge never sits on a label.
  const W = Math.max(320, box.w), H = Math.min(480, Math.max(420, box.h)), padL = 44, padR = 8, strip = 22, padT = strip, padB = strip + 20
  const sx = x => padL + (Math.sqrt(Math.max(0, x)) / maxX) * (W - padL - padR)
  const sy = y => padT + (1 - (y - minY) / (maxY - minY)) * (H - padT - padB)
  const ticks = ax.ticks
  const maxG = Math.max(...pts.map(p => p.x))
  const dotCol = y => (y < bar ? M.down : y < 40 ? M.g2 : M.green)
  const lab = { fontSize: 11, fontWeight: 700, fill: C.t3 }
  return (
    <div ref={boxRef} className="mx-box" style={{ position: 'relative', flex: '1 1 auto', minHeight: 420 }}>
      <svg width={W} height={H} role="img" aria-label={`Margin matrix: ${pts.length} products, revenue against CM1 %`} style={{ display: 'block', position: 'absolute', left: 0, top: 0 }}>
        {ticks.map(t => (
          <g key={t}><line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke={C.border} strokeWidth="1" />
            <text x={padL - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill={C.t3}>{t}%</text></g>
        ))}
        <line x1={padL} x2={W - padR} y1={sy(bar)} y2={sy(bar)} stroke={M.ink} strokeWidth="1.2" strokeDasharray="5 4" />
        <text x={W - padR - 4} y={sy(bar) - 4} textAnchor="end" fontSize="11" fill={M.muted}>{bar}% CM1 bar</text>
        <line x1={sx(median)} x2={sx(median)} y1={padT} y2={H - padB} stroke={C.border2} strokeWidth="1" strokeDasharray="2 3" />
        <text x={padL + 6} y={padT - 7} {...lab}>GROW</text>
        <text x={W - padR - 6} y={padT - 7} textAnchor="end" {...lab}>STARS</text>
        <text x={padL + 6} y={H - padB + 15} {...lab}>REVIEW</text>
        <text x={W - padR - 6} y={H - padB + 15} textAnchor="end" {...lab}>FIX FIRST</text>
        <text x={(W + padL) / 2} y={H - 5} textAnchor="middle" fontSize="11" fill={C.t3}>Gross revenue, square-root scale → (dotted line: median {fmt(median)})</text>
        {pts.map(p => {
          const pl = ax.place(p.y), r = 4 + 6 * Math.sqrt(p.x / maxG), col = dotCol(p.y), cx = sx(p.x)
          const cy = pl.edge ? sy(pl.v) + (pl.edge === 'lo' ? -r - 1 : r + 1) : sy(p.y)
          return (
            <g key={p.key}>
              <circle cx={cx} cy={cy} r={r} fill={col} fillOpacity="0.8"
                style={{ cursor: onSelect ? 'pointer' : 'default' }} onClick={onSelect ? () => onSelect(p.key) : undefined}>
                <title>{`${p.row.sc}: ${fmt(p.x)} · CM1 ${p.y.toFixed(1)}%${pl.edge ? ' (off the scale)' : ''}`}</title>
              </circle>
              <EdgeArrow cx={cx} cy={cy} edge={pl.edge} r={r} fill={col} />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

const pc = v => (v != null ? `${v.toFixed(1)}%` : '—')
// Orange tag = the cost line dragging CM1 most. Rule: S&D when it is more than half the COGS % (S&D rarely
// exceeds COGS, so any S&D at that size is the outlier), otherwise COGS.
const FX_TOP = 10
const dragTag = r => ((r.sndPct || 0) > (r.cogsPct || 0) * 0.5 ? 'S&D' : 'COGS')

// "Biggest fixes" invoice-level export (Offline Sales only — see PnLChannelTabV2.jsx's
// invoiceExport, built only when tab === 'offline'). Manager's ask: the one Export button on
// this popup should give the individual orders behind these products, not a per-product
// summary — for whatever date range is currently selected on the page (invoiceExport.startDate/
// endDate, the same range the rest of the page is showing). Fetches api/bq's offline_invoice
// phase lazily (one row per OrderId × SKU line, not loaded on page load), keeps only the SKUs
// whose SubCategory is one of the "Biggest fixes" products, and computes the same COGS/S&D/CM1
// a line at a time as the rest of this file does for a whole product (getCogsForRange's
// month-aware per-unit rate; invoiceExport.sndBySku's SKU-wide total ÷ that SKU's own total
// units across the exported lines, same per-unit-rate convention OfflinePartyTable uses, valid
// because a SKU belongs to exactly one SubCategory).
async function buildInvoiceLevelExport({ invoiceExport, productNames }) {
  const { startDate, endDate, sndBySku, cogsMonthlyMap } = invoiceExport
  const res = await authFetch(`${import.meta.env.VITE_API_URL || ''}/api/bq`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start: startDate, end: endDate, phase: 'offline_invoice' }),
  })
  if (!res.ok) throw new Error('invoice fetch failed')
  const data = await res.json()
  const wantedProducts = new Set(productNames)
  const lines = (data?.offline?.invoiceLines || []).filter(l => wantedProducts.has(l.subCategory))
  // SKU-wide S&D total ÷ that SKU's own total units across these exported lines — a true
  // per-unit rate, same derivation OfflinePartyTable's sndPerUnitBySku uses.
  const unitsBySku = {}
  lines.forEach(l => { unitsBySku[l.sku] = (unitsBySku[l.sku] || 0) + (l.units || 0) })
  const sndPerUnitBySku = {}
  Object.entries(sndBySku || {}).forEach(([sku, total]) => {
    const u = unitsBySku[sku]
    if (u > 0) sndPerUnitBySku[sku] = total / u
  })
  const rows = lines.map(l => {
    const asp = l.units > 0 ? l.rev / l.units : 0
    const { totalCogs } = getCogsForRange({ sku: l.sku, units: l.units, startDate, endDate, cogsMonthlyMap, asp, offlineOverride: true })
    const sndPerUnit = sndPerUnitBySku[l.sku]
    const snd = sndPerUnit != null ? sndPerUnit * l.units : null
    const gm = l.excRev - totalCogs
    const cm1 = snd != null ? gm - snd : null
    return {
      'Order ID': l.orderId, Date: l.date, 'Sub-channel': l.subChannel, Party: l.party, SKU: l.sku,
      Category: l.category, 'Sub-category': l.subCategory, Units: l.units,
      'Revenue (incl. GST)': Math.round(l.rev), 'Revenue (exc. GST)': Math.round(l.excRev),
      'Credit note (incl. GST)': Math.round(l.cnRev || 0),
      'COGS ₹': Math.round(totalCogs), 'COGS %': l.excRev > 0 ? +((totalCogs / l.excRev) * 100).toFixed(1) : '',
      'GM ₹': Math.round(gm), 'GM %': l.excRev > 0 ? +((gm / l.excRev) * 100).toFixed(1) : '',
      'S&D ₹': snd != null ? Math.round(snd) : '', 'S&D %': snd != null && l.excRev > 0 ? +((snd / l.excRev) * 100).toFixed(1) : '',
      'CM1 ₹': cm1 != null ? Math.round(cm1) : '', 'CM1 %': cm1 != null && l.excRev > 0 ? +((cm1 / l.excRev) * 100).toFixed(1) : '',
    }
  })
  const headers = rows.length ? Object.keys(rows[0]) : ['Order ID', 'Date', 'Sub-channel', 'Party', 'SKU', 'Category', 'Sub-category', 'Units', 'Revenue (incl. GST)', 'Revenue (exc. GST)', 'Credit note (incl. GST)', 'COGS ₹', 'COGS %', 'GM ₹', 'GM %', 'S&D ₹', 'S&D %', 'CM1 ₹', 'CM1 %']
  return { headers, rows: rows.map(r => headers.map(h => r[h] ?? '')) }
}

export function MatrixFixesV2({ m }) {
  const fxAll = useViewAll()
  const mg = m?.margin
  const cm1Rule = mg?.rules?.find(r => r.id === 'cm1')
  if (!mg || !cm1Rule || mg.bars?.cm1 == null) return null
  const bar = mg.bars.cm1
  const rows = (m.fvRows || []).filter(r => mg.derived[`${r.cat}::${r.sc}`]?.material)
  const items = cm1Rule.items
  const fxFmt = rsTotalCol(items.map(x => x.impact)) // totals in Cr / L / K, one unit for the whole column
  const simTitle = m.simulateLabel || 'Simulate'
  return (
    <section className="sv2 pv2">
      <style>{SV2_CSS}{INFO_CSS}{CSS}</style>
      <div className="mf" data-testid="matrix-fixes-v2">
        <div className="card">
          <div className="ct"><div><h3>Margin matrix</h3><span className="s">each product: revenue vs CM1 % · click a dot to find it in the table</span></div></div>
          <MatrixSvg rows={rows} bar={bar} onSelect={m.selectProduct} />
        </div>
        <div className="card" style={{ position: 'relative' }}>
          <div className="ct"><div><h3>Biggest fixes</h3><span className="s">all {items.length} below the {bar}% CM1 bar · biggest ₹ gap first</span></div></div>
          <div className="fx-scroll">
            <div>
              {!items.length && <div className="empty">All clear for this period</div>}
              {items.slice(0, FX_TOP).map((x, i) => (
                <div className="fx-row" key={x.key}>
                  <span className="fx-n">{i + 1}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="fx-nm" title={x.row.sc}>{x.row.sc}</div>
                    <div className="fx-sub" title={`CM1 ${pc(x.row.cm1Pct)} · S&D ${pc(x.row.sndPct)} · COGS ${pc(x.row.cogsPct)}`}>CM1 {pc(x.row.cm1Pct)} · S&amp;D {pc(x.row.sndPct)} · COGS {pc(x.row.cogsPct)}</div>
                  </div>
                  <span className="fx-tag" style={{ margin: 0 }}>{dragTag(x.row)}</span>
                  <span className="fx-amt" title={`₹ CM1 below the ${bar}% bar`}>{fxFmt(x.impact)}</span>
                  {m.onSimulate ? <button type="button" className="fx-sim" title={`${simTitle}: ${x.row.sc}`} onClick={() => m.onSimulate(x.key)}>Simulate</button> : <span />}
                </div>
              ))}
            </div>
            {items.length > FX_TOP && (
              <div className="fx-more" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, fontSize: 12, color: 'var(--mu)' }}>
                <span>Top {FX_TOP} of {items.length}</span>
                <button type="button" onClick={fxAll.show} style={{ border: 'none', background: 'none', color: 'var(--g)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', padding: '2px 0' }}>View all {items.length} →</button>
              </div>
            )}
          </div>
          {fxAll.open && <ViewAllModal title="Biggest fixes" sub={`Products below the ${bar}% CM1 bar · biggest ₹ gap first`} noun="products" rows={items} rowKey={x => x.key} fileName="pnl_biggest_fixes" onClose={fxAll.close} columns={[
            { key: 'n', label: '#', num: true, value: x => items.indexOf(x) + 1 },
            { key: 'sc', label: 'Product', value: x => x.row.sc, render: x => x.row.sc },
            { key: 'cm1', label: 'CM1 %', num: true, value: x => x.row.cm1Pct, render: x => pc(x.row.cm1Pct), text: x => pc(x.row.cm1Pct) },
            { key: 'snd', label: 'S&D %', num: true, value: x => x.row.sndPct, render: x => pc(x.row.sndPct), text: x => pc(x.row.sndPct) },
            { key: 'cogs', label: 'COGS %', num: true, value: x => x.row.cogsPct, render: x => pc(x.row.cogsPct), text: x => pc(x.row.cogsPct) },
            { key: 'drag', label: 'Biggest drag', value: x => dragTag(x.row), render: x => dragTag(x.row) },
            { key: 'gap', label: `₹ below the ${bar}% bar`, num: true, value: x => x.impact, render: x => fxFmt(x.impact), text: x => fxFmt(x.impact) },
          ]}
          {...(m.invoiceExport ? {
            exportGet: () => buildInvoiceLevelExport({ invoiceExport: m.invoiceExport, productNames: items.map(x => x.row.sc) }),
            exportLabel: 'Export (invoice level)',
            exportOnlyFormat: 'xlsx',
            // downloadXlsx only swaps a trailing .csv for .xlsx — a bare name (every other
            // ViewAllModal fileName="pnl_..." here has no extension) would save with none at
            // all, so this one spells out .xlsx itself; also carries the exact range this
            // export was run for (not just today's date), since it may be opened long after.
            fileName: `pnl_biggest_fixes_invoice_level_${m.invoiceExport.startDate}_to_${m.invoiceExport.endDate}.xlsx`,
          } : {})}
          />}
          <p className="foot">Orange tag = the cost line dragging CM1 down most.{m.onSimulate ? ` Simulate opens ${simTitle === 'Simulate' ? 'the simulator' : `the ${simTitle}`} on that product.` : ''}</p>
        </div>
      </div>
    </section>
  )
}
