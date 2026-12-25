// Inventory > Sales & allocation, new desktop layout (>= 1024 px, admin "Use new layout"). Same numbers as today's page; browser-side derivation only.
import { istTodayStr } from '../../../shell/partialDay.js'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Card, Seg, GranSeg, Spark, Tile, SplitBox, Stands, Legend, XChart, HBars, Chips, ExportMenu, Delta, G } from '../shared/ivKit.jsx'
import { fmtInt, fmtRupee, fmtUnitsShort, fmtDay } from '../shared/ivFormat.js'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import { SearchableMultiSelect, exportCsv } from '../../theme.jsx'
import { SALES_INSIGHT_RULES as R, makeDedupe } from '../../salesInsightRules.js'
import { topProductsFrom } from '../../mobile/saMobileData.js'
import { rangeLabel, previousPeriodFromRows, healthIndex, buildFlow, flowSummary, flowLists, regionTable, biggestSwap, splitMovers, matrixColumnInfo } from './salesModel.js'
import { buildSalesStands, momentum3, flowChips, channelChips, categoryChips } from './salesInsights.js'
import SalesFlowCard from './SalesFlowCard.jsx'
import ActionList from '../../../actions/ActionCard.jsx'
import { usePublishActions } from '../../../actions/useActions.js'
import { rankActions } from '../../../actions/actionModel.js'
import { buildSalesAllocActions, salesCovered } from '../../inventoryActionRules.js'
import ViewAllModal from '../../../shell/ViewAllModal.jsx'
import { SALES_CSS } from './salesCss.js'
import { SalesRangeControl } from './SalesControls.jsx'
import FilterDrawer from '../../../shell/FilterDrawer.jsx'
import { chipsFor } from '../../../shell/filterKit.js'

const pct1 = x => `${(x * 100).toFixed(1)}%`
const TYPE_ROWS = [['B2C Order', 'B2C', G.g], ['Purchase Order', 'PO', G.g3], ['B2B Order', 'B2B', G.g4]]

function TopCards({ fd, filters, setFilters, data, revenueAvailable, dedupe, rangeText }) {
  const [chMetric, setChMetric] = useState('rev')
  const [catMetric, setCatMetric] = useState('rev')
  const [tpLevel, setTpLevel] = useState('subCategory'), [tpMetric, setTpMetric] = useState('qty'), [tpCh, setTpCh] = useState([]), [tpAll, setTpAll] = useState(false), [fit, setFit] = useState(10), [mvFit, setMvFit] = useState(10), [tickN, setTick] = useState(0)
  const [mvLevel, setMvLevel] = useState('subCategory'), [mvMode, setMvMode] = useState('day2'), [mvMetric, setMvMetric] = useState('qty'), [mvDir, setMvDir] = useState('risers'), [mvSearch, setMvSearch] = useState(''), [mvAll, setMvAll] = useState(false)
  const rev = revenueAvailable
  const cm = rev ? chMetric : 'qty', gm = rev ? catMetric : 'qty', tm = rev ? tpMetric : 'qty', mm = rev ? mvMetric : 'qty'

  const chRows = useMemo(() => [...fd.channelSales2].filter(c => c.channel).map(c => ({ name: c.channel, value: c[cm] })).sort((a, b) => b.value - a.value), [fd, cm])
  const catRows = useMemo(() => fd.categorySales.slice(0, 12).map(c => ({ name: c.category, value: c[gm] })).sort((a, b) => b.value - a.value), [fd, gm])
  const sum = a => a.reduce((s, r) => s + r.value, 0)
  const fvM = m => v => (m === 'rev' ? fmtRupee(v) : fmtInt(v))
  const top = R.tops.rows
  const barList = (rows, m) => {
    const tot = sum(rows)
    return <HBars rows={rows.slice(0, top).map(r => ({ key: r.name, label: r.name, value: r.value, color: G.g, note: tot > 0 ? pct1(r.value / tot) : '' }))} lw={130} fmtVal={fvM(m)} />
  }
  const tail = (rows, m) => (rows.length > top ? `+ ${rows.slice(top).map(r => `${r.name} ${fvM(m)(r.value)}`).join(' · ')}` : '')

  const tpRows = useMemo(() => topProductsFrom(fd, tpLevel, tm, tpCh), [fd, tpLevel, tm, tpCh])
  const tpTotal = tm === 'rev' ? fd.summary.totalRevenue : fd.summary.totalUnits
  const tpShown = tpRows.slice(0, Math.max(3, fit))   // "Show all" opens a modal (tpAll = modal open): the card keeps its height

  const g2 = useRef(null)
  const bucket = fd.topMovers?.[mvLevel]?.[mvMode]?.[mm]
  const mvRaw = bucket ? (mvDir === 'risers' ? bucket.risers : bucket.fallers) : []
  const mvSearched = mvSearch.trim() ? mvRaw.filter(r => (r.sku || r.subCategory || r.category || '').toLowerCase().includes(mvSearch.trim().toLowerCase())) : mvRaw
  const { shown: mvShown, hidden: mvHidden } = splitMovers(mvSearched, mm, R.movers.floorUnits)
  const mvRows = mvShown.slice(0, Math.max(3, mvFit))
  const mvMore = mvShown.length - mvRows.length
  const label = r => (mvLevel === 'sku' ? r.sku : mvLevel === 'subCategory' ? r.subCategory : r.category)
  const chips = {
    ch: dedupe(channelChips(chRows.map(r => ({ name: r.name, value: r.value })), sum(chRows)), 'channels'),
    cat: dedupe(categoryChips(catRows, sum(catRows)), 'categories'),
  }
  const lvlName = { sku: 'SKU', subCategory: 'sub-category', category: 'category' }[mvLevel]
  const opts = data.filterOptions?.unifiedChannels2 || []
  // Top products and Biggest movers sit side by side at one fixed card height (see .iv-eq in salesCss.js): each shows as many rows as fit
  // in its own body, the footers sit at the bottom, "Show all" opens the card to its full length. Below 1280 px (one column) both use the plain row count.
  useEffect(() => { const f = () => setTick(t => t + 1); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  useLayoutEffect(() => {
    const g = g2.current; if (!g) return
    const tp = g.querySelector('.iv-tp'), mv = g.querySelector('.iv-mv'), body = g.querySelector('.iv-tpb'), scr = g.querySelector('.iv-tscr')
    if (!tp || !mv || !body || !scr) return
    const two = getComputedStyle(g).gridTemplateColumns.split(' ').length >= 2
    if (!two) return
    {
      const rowH = body.firstElementChild && body.firstElementChild.children.length ? body.firstElementChild.scrollHeight / body.firstElementChild.children.length : 30
      const want = Math.max(3, Math.floor(body.clientHeight / Math.max(20, rowH)))
      if (want !== fit) setFit(want)
    }
    {
      const rows = scr.querySelectorAll('tbody tr'), head = scr.querySelector('thead')?.offsetHeight || 38
      const rowH = rows.length ? (scr.querySelector('tbody').offsetHeight / rows.length) : 34
      const want = Math.max(3, Math.floor((scr.clientHeight - head) / Math.max(20, rowH)))
      if (want !== mvFit) setMvFit(want)
    }
  }, [tpShown.length, tpAll, mvAll, top, fit, mvFit, mvRows.length, mvLevel, mvMode, mm, mvDir, mvSearch, tpLevel, tm, tpCh, fd, rev, tickN])
  const toolbar = (
    <div className="iv-tools">
      <Seg value={mvDir} onChange={setMvDir} label="Risers or fallers" options={[['risers', '▲ Risers'], ['fallers', '▼ Fallers']]} />
      <Seg value={mvMode} onChange={setMvMode} label="Compare day" options={[['day2', 'Last vs 2nd-last'], ['day7', 'Last vs 7th-last']]} />
      <Seg value={mvLevel} onChange={setMvLevel} label="Level" options={[['sku', 'SKU'], ['subCategory', 'Sub-cat'], ['category', 'Category']]} />
      <Seg value={mm} onChange={setMvMetric} label="Units or revenue" options={[['qty', 'Units'], ['rev', 'Revenue', { title: rev ? undefined : 'Revenue is pending for recent dates' }]]} />
      <input type="text" className="iv-in" value={mvSearch} onChange={e => setMvSearch(e.target.value)} placeholder="Search…" aria-label="Search movers" />
      <SearchableMultiSelect label="Channel" options={opts} selected={filters.drasticChannel || []} onChange={v => setFilters(f => ({ ...f, drasticChannel: v }))} width={118} height={34} />
    </div>
  )
  return (
    <>
      <div className="iv-g2">
        <Card title="Channels" sub={`${cm === 'rev' ? 'revenue' : 'units'} · ${rangeText}`} ctl={<Seg value={cm} onChange={setChMetric} label="Channels metric" options={[['rev', 'Revenue'], ['qty', 'Units']]} />}>
          <Chips items={chips.ch} />
          {barList(chRows, cm)}
          {tail(chRows, cm) && <div className="iv-foot iv-note" style={{ marginTop: 10 }}>{tail(chRows, cm)}</div>}
        </Card>
        <Card title="Categories" sub={`${gm === 'rev' ? 'revenue' : 'units'} · ${rangeText}`} ctl={<Seg value={gm} onChange={setCatMetric} label="Categories metric" options={[['rev', 'Revenue'], ['qty', 'Units']]} />}>
          <Chips items={chips.cat} />
          {barList(catRows, gm)}
          {tail(catRows, gm) && <div className="iv-foot iv-note" style={{ marginTop: 10 }}>{tail(catRows, gm)}</div>}
        </Card>
      </div>
      <div className="iv-g2 iv-eq" ref={g2}>
        <Card className="iv-tp" title="Top products" sub={`${fmtInt(tpRows.length)} ${tpLevel === 'sku' ? 'SKUs' : tpLevel === 'subCategory' ? 'sub-categories' : 'categories'} · ${tm === 'rev' ? 'revenue' : 'units'}`}
          ctl={<>
            <Seg value={tpLevel} onChange={setTpLevel} label="Level" options={[['sku', 'SKU'], ['subCategory', 'Sub-cat'], ['category', 'Category']]} />
            <Seg value={tm} onChange={setTpMetric} label="Units or revenue" options={[['rev', 'Revenue', { title: rev ? undefined : 'Revenue is pending for recent dates' }], ['qty', 'Units']]} />
            <SearchableMultiSelect label="Channel" options={opts} selected={tpCh} onChange={setTpCh} width={118} height={34} />
          </>}>
          <div className="iv-tpb"><HBars rows={tpShown.map((r, i) => ({ key: r.name + i, label: `${i + 1}  ${r.name}`, value: r[tm], color: G.g, note: tpTotal > 0 ? pct1(r[tm] / tpTotal) : '' }))} lw={tpLevel === 'sku' ? 190 : 230} fmtVal={fvM(tm)} /></div>
          {tpRows.length > tpShown.length && <div className="iv-more iv-foot"><span>{`Top ${tpShown.length} of ${fmtInt(tpRows.length)}`}</span><button type="button" className="iv-lk" onClick={() => setTpAll(true)}>Show all</button></div>}
          {tpAll && <ViewAllModal title={`Top products · by ${tpLevel === 'sku' ? 'SKU' : tpLevel === 'subCategory' ? 'sub-category' : 'category'}`} sub={`${tm === 'rev' ? 'Revenue' : 'Units'} · ${rangeText}`} noun="rows" rows={tpRows} rowKey={(r, i) => r.name + i}
            columns={[{ key: 'name', label: tpLevel === 'sku' ? 'SKU' : tpLevel === 'subCategory' ? 'Sub-category' : 'Category' }, { key: tm, label: tm === 'rev' ? 'Revenue' : 'Units', num: true, render: r => fvM(tm)(r[tm]), text: r => String(r[tm]) },
              { key: 'share', label: 'Share', num: true, value: r => (tpTotal > 0 ? r[tm] / tpTotal : 0), render: r => (tpTotal > 0 ? pct1(r[tm] / tpTotal) : ''), text: r => (tpTotal > 0 ? pct1(r[tm] / tpTotal) : '') }]}
            defaultSort={{ key: tm, dir: -1 }} fileName="inventory_top_products" onClose={() => setTpAll(false)} />}
        </Card>
        <Card className="iv-mv" title="Biggest movers" sub={`${lvlName} · ${mm === 'qty' ? `${R.movers.floorUnits}+ units` : 'revenue'}`}
          ctl={<ExportMenu title="Export" items={[{ label: 'Movers (CSV)', onClick: () => exportCsv('drastic_movers.csv', [{ label: lvlName, get: label }, { label: 'Category', key: 'category' }, { label: 'Last', key: 'lastVal' }, { label: 'Compare', key: 'compareVal' }, { label: '% Change', key: 'pctChange' }], mvSearched) }]} />}>
          {toolbar}
          <div className="iv-tscr">
            <table className="iv-tbl">
              <thead><tr><th>{lvlName[0].toUpperCase() + lvlName.slice(1)}</th><th className="r">Before</th><th className="r">Now</th><th className="r">Change</th></tr></thead>
              <tbody>
                {mvRows.length === 0 && <tr><td colSpan={4} className="iv-mu">No data for this comparison.</td></tr>}
                {mvRows.map((r, i) => (
                  <tr key={`${label(r)}-${i}`}>
                    <td title={label(r)} style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis' }}>{label(r)}</td>
                    <td className="r iv-mu">{mm === 'rev' ? fmtRupee(r.compareVal) : fmtInt(r.compareVal)}</td>
                    <td className="r"><b>{mm === 'rev' ? fmtRupee(r.lastVal) : fmtInt(r.lastVal)}</b></td>
                    <td className={`r ${r.pctChange >= 0 ? 'iv-pos' : 'iv-neg'}`}><b>{r.pctChange >= 0 ? '▲' : '▼'} {Math.abs(r.pctChange).toFixed(0)}%</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(mvHidden.length > 0 || mvMore > 0) && <div className="iv-more iv-foot"><span>{`Top ${mvRows.length}${mvMore > 0 ? ` of ${mvShown.length}` : ''}${mvHidden.length > 0 ? ` · ${mvHidden.length} row${mvHidden.length === 1 ? '' : 's'} under ${R.movers.floorUnits} units hidden` : ''}`}</span><button type="button" className="iv-lk" onClick={() => setMvAll(true)}>Show all</button></div>}
          {mvAll && <ViewAllModal title={`Biggest movers · ${lvlName}`} sub={`${mvDir === 'risers' ? 'Risers' : 'Fallers'} · ${mvMode === 'day2' ? 'last vs 2nd-last day' : 'last vs 7th-last day'} · ${mm === 'qty' ? 'units' : 'revenue'}`} noun="rows" rows={mvSearched} rowKey={(r, i) => `${label(r)}-${i}`}
            columns={[{ key: 'label', label: lvlName[0].toUpperCase() + lvlName.slice(1), value: label }, { key: 'category', label: 'Category' },
              { key: 'compareVal', label: 'Before', num: true, render: r => (mm === 'rev' ? fmtRupee(r.compareVal) : fmtInt(r.compareVal)), text: r => String(r.compareVal) },
              { key: 'lastVal', label: 'Now', num: true, render: r => (mm === 'rev' ? fmtRupee(r.lastVal) : fmtInt(r.lastVal)), text: r => String(r.lastVal) },
              { key: 'pctChange', label: 'Change %', num: true, render: r => <b className={r.pctChange >= 0 ? 'iv-pos' : 'iv-neg'}>{r.pctChange >= 0 ? '▲' : '▼'} {Math.abs(r.pctChange).toFixed(0)}%</b>, text: r => `${Math.round(r.pctChange)}%` }]}
            defaultSort={{ key: 'pctChange', dir: -1 }} fileName="inventory_biggest_movers" onClose={() => setMvAll(false)} />}
        </Card>
      </div>
    </>
  )
}

function MatrixCard({ M, revenueAvailable, dates, setFilters, filters, data, exportMatrix }) {
  const info = useMemo(() => matrixColumnInfo(M.columns, M.granularity, dates?.start, dates?.end), [M.columns, M.granularity, dates?.start, dates?.end])
  const val = o => (o ? (M.metric === 'rev' ? (revenueAvailable ? fmtRupee(o.rev) : '—') : fmtInt(o.qty)) : '—')
  const arrow = k => (M.sort.key === k ? (M.sort.dir === 'desc' ? ' ▼' : ' ▲') : '')
  const gTot = M.grandTotal
  return (
    <Card title="Product-wise sales" sub={`category → sub-category → SKU · ${M.metric === 'rev' ? 'revenue' : 'units'} per ${M.granularity === 'date' ? 'day' : M.granularity}`}
      ctl={<>
        <input type="text" className="iv-in" value={M.search} onChange={e => M.setSearch(e.target.value)} placeholder="Search category / sub-cat / SKU…" aria-label="Search the matrix" style={{ width: 220 }} />
        <SearchableMultiSelect label="Channel" options={data.filterOptions?.unifiedChannels2 || []} selected={filters.matrixChannel || []} onChange={v => setFilters(f => ({ ...f, matrixChannel: v }))} width={130} height={34} />
        <Seg value={M.metric} onChange={M.setMetric} label="Units or revenue" options={[['qty', 'Units'], ['rev', 'Revenue']]} />
        <Seg value={M.granularity} onChange={M.setGranularity} label="Granularity" options={[['date', 'Day'], ['week', 'Week'], ['month', 'Month']]} />
        <button type="button" className="iv-btn" onClick={exportMatrix}>↓ Export</button>
      </>}>
      <div className="iv-tscr" style={{ maxHeight: 560 }}>
        <table className="iv-tbl iv-mtx">
          <thead><tr>
            <th onClick={() => M.toggleSort('name')} title="Sort by name">Product{arrow('name')}</th>
            {M.columns.map(c => <th key={c} className="r" onClick={() => M.toggleSort(c)} title={`Sort by ${info.get(c)?.label || c}`}>{info.get(c)?.label || c}{info.get(c)?.part && <em className="iv-part" title="Partial period inside the selected range">part</em>}{arrow(c)}</th>)}
            <th className="r" onClick={() => M.toggleSort('total')}>Total{arrow('total')}</th>
          </tr></thead>
          <tbody>
            {M.tree.map(({ category, subs }) => {
              const catPath = `${category}${M.MSEP}${M.MSEP}`, catOpen = M.expanded.has(category)
              return (
                <Fragment key={category}>
                  <tr className="cat clk" onClick={() => M.toggleExpanded(category)} style={{ cursor: 'pointer' }}>
                    <td><span className={`iv-car${catOpen ? ' o' : ''}`}>›</span>{category}</td>
                    {M.columns.map(c => <td key={c} className="r">{val(M.cells.get(catPath)?.get(c))}</td>)}
                    <td className="r">{val(M.rowTotal.get(catPath))}</td>
                  </tr>
                  {catOpen && subs.map(({ subCategory, skus }) => {
                    const subPath = `${category}${M.MSEP}${subCategory}${M.MSEP}`, subKey = `${category}|${subCategory}`, subOpen = M.expanded.has(subKey)
                    return (
                      <Fragment key={subKey}>
                        <tr className="sub" onClick={() => M.toggleExpanded(subKey)} style={{ cursor: 'pointer' }}>
                          <td style={{ paddingLeft: 28 }}><span className={`iv-car${subOpen ? ' o' : ''}`}>›</span>{subCategory}</td>
                          {M.columns.map(c => <td key={c} className="r">{val(M.cells.get(subPath)?.get(c))}</td>)}
                          <td className="r"><b>{val(M.rowTotal.get(subPath))}</b></td>
                        </tr>
                        {subOpen && skus.map(s => {
                          const p = `${category}${M.MSEP}${subCategory}${M.MSEP}${s.skuKey}`
                          return (
                            <tr key={s.skuKey} className="sku">
                              <td style={{ paddingLeft: 46 }}>{s.sku}</td>
                              {M.columns.map(c => <td key={c} className="r">{val(M.cells.get(p)?.get(c))}</td>)}
                              <td className="r"><b>{val(M.rowTotal.get(p))}</b></td>
                            </tr>
                          )
                        })}
                      </Fragment>
                    )
                  })}
                </Fragment>
              )
            })}
            <tr className="tot"><td>Grand total</td>{M.columns.map(c => <td key={c} className="r">{val(gTot.perBucket.get(c))}</td>)}<td className="r">{val(gTot.total)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="iv-foot iv-note" style={{ marginTop: 12 }}>Week columns are labelled by the week's first day; a partial first or last week (or month) is marked "part".{!revenueAvailable ? ' Revenue is pending for recent dates.' : ''}</div>
    </Card>
  )
}

export default function SalesDesktopV2({ fd, data, filters, setFilters, dateFilters, v2, filterPanel, filterCount, matrix, exportMatrix, revenueAvailable }) {
  const [gran, setGran] = useState('daily')
  const [tile, setTile] = useState('units')
  const sum = fd.summary
  const rowsAll = data.rawRows
  const prev = useMemo(() => {
    if (fd.previousPeriod) return fd.previousPeriod
    if (!filters.comparePrevious || !rowsAll) return null
    return previousPeriodFromRows(rowsAll, filters, dateFilters?.start, dateFilters?.end, data.dateRange?.start)
  }, [fd.previousPeriod, filters, rowsAll, dateFilters?.start, dateFilters?.end, data.dateRange?.start])
  const rangeText = rangeLabel(dateFilters?.start, dateFilters?.end)
  const hd = v2?.invData
  const idx = useMemo(() => healthIndex(hd), [hd])
  const rows = fd.filteredRows || fd.rawRows || null
  const hasRows = !!(rows && rows.length)
  const flow = useMemo(() => (hasRows ? buildFlow(rows, idx) : null), [rows, hasRows, idx])
  const fsQ = useMemo(() => (flow ? flowSummary(flow, 'qty') : null), [flow])
  const snapText = hd?.asOf ? fmtDay(String(hd.asOf).slice(0, 10)) : ''

  // headline numbers
  const units = sum.totalUnits, revn = sum.totalRevenue, asp = sum.avgSellingPrice
  const prevAsp = prev && prev.totalUnits > 0 ? prev.totalRevenue / prev.totalUnits : null
  const typeTotal = fd.channelTypeSales.reduce((s, t) => s + t.qty, 0)
  const typeRows = TYPE_ROWS.map(([k, l, c]) => ({ label: l, color: c, value: fd.channelTypeSales.find(t => t.type === k)?.qty || 0 })).filter(r => r.value > 0)
  const spark = fd.daily.map(d => d.qty)
  const ch = [...fd.channelSales2].filter(c => c.channel).sort((a, b) => (revenueAvailable ? b.rev - a.rev : b.qty - a.qty))
  const chTot = ch.reduce((s, c) => s + (revenueAvailable ? c.rev : c.qty), 0)
  const topCh = ch[0]
  const mom3 = momentum3(fd.daily)

  const series = useMemo(() => {
    const s = fd[gran] || fd.daily
    return s.map((d, i) => ({ label: gran === 'monthly' ? d.date : fmtDay(d.date), units: d.qty, rev: d.rev, partial: gran === 'daily' && s.length > 1 && i === s.length - 1 && d.date === istTodayStr() }))
  }, [fd, gran])
  const chart = tile === 'rev' ? { bars: [{ key: 'rev', name: 'Revenue', color: G.g, valFmt: fmtRupee }], lines: [], left: fmtRupee }
    : tile === 'asp' ? { bars: [], lines: [{ key: 'asp', name: 'ASP', color: G.g }], left: fmtRupee }
      : { bars: [{ key: 'units', name: 'Units', color: G.g, valFmt: fmtUnitsShort }], lines: revenueAvailable ? [{ key: 'rev', name: 'Revenue', color: G.l2, axis: 'r' }] : [], left: fmtUnitsShort }
  const chartData = tile === 'asp' ? series.map(d => ({ ...d, asp: d.units > 0 ? Math.round(d.rev / d.units) : null })) : series

  // insights
  const lists = useMemo(() => (flow ? flowLists(flow, 'qty') : null), [flow])
  const regions = useMemo(() => (flow ? regionTable(flow, 'qty') : null), [flow])
  const swap = useMemo(() => (flow ? biggestSwap(flow, 'qty') : null), [flow])
  const actions = useMemo(() => rankActions(buildSalesAllocActions({ fs: fsQ, lists, regions, swap, fillRate: sum.exactFillRate, riserSkus: fd.topMovers?.sku?.day2?.qty?.risers, healthSkus: hd?.skus })), [fsQ, lists, regions, swap, sum.exactFillRate, fd.topMovers, hd])
  usePublishActions('inventory-sales', actions, rangeText)
  const covered = useMemo(() => salesCovered(actions), [actions])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt on purpose when `covered` changes
  const dedupe = useMemo(() => makeDedupe(), [covered]) // one dedupe per render set; rebuilt when the cards change so a claim never goes stale
  // The cards carry the swap and "no local stock" facts: the in-card callouts for them stay hidden (same dedupe topics the lines used).
  if (covered.has('swap')) dedupe([{ text: 'action:swap', topic: 'swap' }], 'actions')
  if (covered.has('gap')) dedupe([{ text: 'action:nolocal', topic: ['nolocal', 'gap'] }], 'actions')
  const stands = useMemo(() => buildSalesStands({ fd, fs: fsQ, swap, lists, risers: fd.topMovers?.subCategory?.day2?.qty?.risers, fallers: fd.topMovers?.subCategory?.day2?.qty?.fallers, regions, snapAsOf: snapText, skip: covered }), [fd, fsQ, swap, lists, regions, snapText, covered])
  const standsD = dedupe(stands, 'stands')

  const flowC = flowChips({ swap, regions, total: fsQ?.total || 0 })

  // top-bar controls + exports
  const exportItems = [
    { label: 'Sales trend (CSV)', onClick: () => exportCsv('sales_trend.csv', [{ label: 'Date', key: 'date' }, { label: 'Units', key: 'qty' }, { label: 'Revenue', key: 'rev' }], fd[gran === 'daily' ? 'daily' : gran]) },
    { label: 'Movers (CSV)', onClick: () => { const b = fd.topMovers?.subCategory?.day2?.qty; exportCsv('drastic_movers.csv', [{ label: 'Sub-category', key: 'subCategory' }, { label: 'Category', key: 'category' }, { label: 'Last', key: 'lastVal' }, { label: 'Compare', key: 'compareVal' }, { label: '% Change', key: 'pctChange' }], [...(b?.risers || []), ...(b?.fallers || [])]) } },
    { label: 'Sales matrix (CSV)', onClick: exportMatrix },
  ]

  return (
    <>
      <style>{SALES_CSS}</style>
      <TabControls active={v2?.active !== false}>
        <SalesRangeControl dates={dateFilters} setDates={v2?.setDateFilters || (() => {})} compare={!!filters.comparePrevious} setCompare={c => setFilters(f => ({ ...f, comparePrevious: c }))} prevRange={prev?.range} />
        <FilterDrawer count={filterCount}
          chips={[['category', 'Category'], ['subCategory', 'Sub-category'], ['sku', 'Product'], ['channel', 'Channel'], ['salesType', 'Sales type'], ['facility', 'Facility'], ['region', 'Region']].flatMap(([k, l]) => chipsFor(l, filters[k], v => setFilters(f => ({ ...f, [k]: v })), k))}
          onClear={() => setFilters(f => ({ comparePrevious: f.comparePrevious, momentumWindow: f.momentumWindow }))}>{filterPanel}</FilterDrawer>
        <ExportMenu title="Export · Sales" items={exportItems} />
      </TabControls>

      <div className="iv-wrap">
      <Card className="iv-head iv-headcard iv-compact">
        <div className="iv-hero">
          <div>
            <span className="iv-hl">Revenue</span>
            <div className="iv-big">{revenueAvailable ? fmtRupee(revn) : '—'}{prev && revenueAvailable ? <Delta cur={revn} prev={prev.totalRevenue} /> : null}</div>
            <div className="iv-ctx">{rangeText}{prev ? ` vs ${rangeLabel(prev.range?.start, prev.range?.end)}` : ''} · {revenueAvailable ? `avg ${fmtRupee(sum.avgDailyRevenue)} a day` : 'revenue pending for recent dates'} · Unicommerce</div>
            <div className="iv-spk"><Spark vals={spark} /><span>units per day</span></div>
          </div>
          {typeRows.length > 0 && <SplitBox title="Sales type · units" total={fmtUnitsShort(typeTotal)} rows={typeRows.map(r => ({ ...r, text: pct1(r.value / typeTotal) }))} />}
        </div>
        <div className="iv-krow" style={{ '--n': 5, marginTop: 18 }}>
          <Tile label="Units sold" sel={tile === 'units'} onClick={() => setTile('units')} info="Units sold in the selected dates (all sales types)." value={fmtUnitsShort(units)} delta={prev ? <Delta cur={units} prev={prev.totalUnits} /> : null} sub={`avg ${fmtUnitsShort(sum.avgDailyUnits)} a day`} />
          <Tile label="Avg selling price" sel={tile === 'asp'} onClick={() => setTile('asp')} info="Revenue ÷ units for the selected dates." value={revenueAvailable ? fmtRupee(asp) : '—'} delta={prev && prevAsp ? <Delta cur={asp} prev={prevAsp} /> : null} sub="revenue ÷ units" />
          <Tile label="Fill rate" info={`Units shipped from the warehouse nearest to the customer ÷ all units (Mumbai and Pune count as one). Green at ${Math.round(R.fill.target * 100)}% or above.`}
            value={sum.exactFillRate != null ? `${Math.round(sum.exactFillRate * 100)}%` : '—'}
            delta={sum.exactFillRate != null ? <span className={`iv-delta ${sum.exactFillRate >= R.fill.target ? 'good' : 'bad'}`}>{sum.exactFillRate >= R.fill.target ? 'on target' : `target ${Math.round(R.fill.target * 100)}%`}</span> : null}
            sub={fsQ?.hasStock && fsQ.total > 0 ? `${Math.round(fsQ.ready / fsQ.total * 100)}% avoidable from nearest WH` : 'nearest-warehouse units ÷ all units'} />
          <Tile label="Momentum" info="Units in the last 3 days vs the first 3 days of the range, as a % change (a range of 2-5 days uses half of its days on each side). One day alone swings too much to read as a trend." value={mom3?.pct != null ? `${mom3.pct > 0 ? '+' : mom3.pct < 0 ? '−' : ''}${Math.abs(Math.round(mom3.pct))}%` : '—'}
            sub={mom3 ? `last ${mom3.n} vs first ${mom3.n} days ${fmtUnitsShort(mom3.first)} → ${fmtUnitsShort(mom3.last)}` : 'last 3 vs first 3 days'} />
          <Tile label="Top channel" info="The channel with the largest share (revenue when available, else units)." value={topCh ? topCh.channel : '—'} sub={topCh && chTot > 0 ? `${pct1((revenueAvailable ? topCh.rev : topCh.qty) / chTot)} · ${revenueAvailable ? fmtRupee(topCh.rev) : `${fmtInt(topCh.qty)} units`}` : ''} />
        </div>
        <div className="iv-chartbar">
          <span><b>{tile === 'rev' ? 'Revenue' : tile === 'asp' ? 'Average selling price' : 'Units and revenue'}</b> · {rangeText}, one {gran === 'daily' ? 'day' : gran === 'weekly' ? 'week' : 'month'} per point</span>
          <GranSeg value={gran} onChange={setGran} />
        </div>
        <Legend items={[...chart.bars.map(b => ({ name: `${b.name}${b.key === 'units' ? ' (K)' : ''}`, color: b.color, type: 'bar' })), ...chart.lines.map(l => ({ name: `${l.name}${l.key === 'rev' ? ' (₹)' : ''}`, color: l.color, type: 'line' }))]} />
        <XChart data={chartData} bars={chart.bars} lines={chart.lines} leftFmt={chart.left} rightFmt={fmtRupee} tipFmt={(v, n) => [n === 'Units' ? fmtInt(v) : fmtRupee(v), n]} height={200} />
      </Card>

      <ActionList actions={actions} title="What to do" />

      <Stands lines={standsD} sub={`${rangeText}${prev ? ` vs ${rangeLabel(prev.range?.start, prev.range?.end)}` : ''}`} />

      <SalesFlowCard flow={flow} hasRows={hasRows} fd={fd} rangeText={rangeText} snapText={snapText} chips={flowC} dedupe={dedupe} />

      <TopCards fd={fd} filters={filters} setFilters={setFilters} data={data} revenueAvailable={revenueAvailable} dedupe={dedupe} rangeText={rangeText} />

      <MatrixCard M={matrix} revenueAvailable={revenueAvailable} dates={dateFilters} setFilters={setFilters} filters={filters} data={data} exportMatrix={exportMatrix} />

      </div>
    </>
  )
}
