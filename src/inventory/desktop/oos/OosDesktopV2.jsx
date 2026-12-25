import { useMemo } from 'react'
import { Card, Tile, Group, SplitBox, Stands, ExportMenu, Chips, XChart } from '../shared/ivKit.jsx'
import { TabControls } from '../frame/InventoryFrameV2.jsx'
import FilterDrawer from '../../../shell/FilterDrawer.jsx'
import { chipsFor } from '../../../shell/filterKit.js'
import { fmtInt, fmtRupee, fmtDay, statusColor } from '../shared/ivFormat.js'
import { oosLines } from './oosInsights.js'
import { AGE_BUCKETS } from '../../oosData.js'
import ActionList from '../../../actions/ActionCard.jsx'
import { rankActions } from '../../../actions/actionModel.js'
import { buildOosActions, coveredLines, OOS_LINE_COVERED } from '../../inventoryActionRules.js'

// Out-of-stock loss, new desktop layout. The rows, filters and totals are computed by OosLossView.jsx / oosData.js (unchanged); this lays them out.
const AGE_COLORS = ['#c4dccd', '#8fb8a0', '#5e9a78', '#c9826f', '#b5483b'] // the two oldest buckets are muted red
const inr = n => (n == null ? '—' : '₹' + Math.round(n).toLocaleString('en-IN'))
const dec = n => (n == null ? '—' : n >= 10 ? Math.round(n).toLocaleString('en-IN') : n.toFixed(2))
const SHORT = { daysOos: 'Days out', avgDailySale: 'Daily sale', asp: 'ASP', lossToDate: 'Loss so far', dailyLoss: 'Loss / day', oosSince: 'OOS since', windowDays: 'Sales window', lastSale: 'Last sale' }
const W = { category: 122, sku: 222, daysOos: 62, avgDailySale: 70, asp: 80, lossToDate: 96, dailyLoss: 82, oosSince: 106, windowDays: 166, lastSale: 88 } // column weights for the table

export default function OosDesktopV2({ o }) {
  const { data, rows, kpi, byCat, byAge, cats, setCats, age, setAge, search, setSearch, sort, onSort, categories, COLS, TIPS, cell, exportCols, active } = o
  const maxCat = byCat[0]?.[1] || 1
  const restock = useMemo(() => {
    const w = rows.filter(r => r.lossTillRestock != null)
    return w.length ? w.reduce((s, r) => s + r.lossTillRestock, 0) : null
  }, [rows])
  const pctOf = v => (kpi.loss > 0 ? `${Math.round(v / kpi.loss * 100)}%` : '')
  const catChips = byCat.length && kpi.loss > 0 ? [{ label: 'Most', tone: 'bad', text: `${byCat[0][0]} ${fmtRupee(byCat[0][1])} · ${pctOf(byCat[0][1])} of the loss` }] : []
  const topAge = byAge.reduce((a, b) => (b.loss > (a?.loss ?? -1) ? b : a), null)
  const oldest = [...byAge].reverse().find(b => b.skus > 0)
  const ageChips = kpi.loss > 0 && topAge ? [{ label: 'Most', tone: 'bad', text: `${topAge.k} out ${fmtRupee(topAge.loss)} · ${pctOf(topAge.loss)} of the loss` }, oldest && { label: 'Oldest', tone: 'watch', text: `${oldest.k} · ${fmtInt(oldest.skus)} SKU${oldest.skus === 1 ? '' : 's'} · ${fmtRupee(oldest.loss)}` }] : []
  const ageData = byAge.map(b => ({ label: b.k, loss: b.loss }))
  // The rows shown (filters applied): the card's reorder-first list and its ₹ follow the selection. Published to Overview from Health, not from here.
  const actions = useMemo(() => rankActions(buildOosActions({ rows })), [rows])
  const lines = useMemo(() => oosLines({ rows, byCat, asOf: data?.asOf, skip: coveredLines(actions, OOS_LINE_COVERED) }), [rows, byCat, data?.asOf, actions])
  return (
    <>
      <TabControls active={active}>
        {data?.asOf && <span className="iv-note" title="Days out of stock come from the daily stock history, updated once a day">OOS days to {fmtDay(data.asOf)}</span>}
        <FilterDrawer count={cats.length + (age ? 1 : 0) + (search ? 1 : 0)}
          chips={[...chipsFor('Category', cats, setCats, 'cat'), ...(age ? [{ key: 'age', label: `Days out: ${age}`, onRemove: () => setAge(null) }] : []), ...(search ? [{ key: 'q', label: `Search: ${search}`, onRemove: () => setSearch('') }] : [])]}
          onClear={() => { setCats([]); setAge(null); setSearch('') }}>
          <input className="iv-input" placeholder="Search SKU or sub-category…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search out-of-stock SKUs" />
          <b style={{ fontSize: 12 }}>Days out</b>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{AGE_BUCKETS.map(b => <button key={b.k} type="button" className={`iv-pill${age === b.k ? ' on' : ''}`} onClick={() => setAge(a => (a === b.k ? null : b.k))}>{b.k}</button>)}</div>
          <b style={{ fontSize: 12 }}>Category</b>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{categories.map(c => <label key={c} style={{ display: 'flex', gap: 8, fontSize: 12.5 }}><input type="checkbox" checked={cats.includes(c)} onChange={() => setCats(cs => (cs.includes(c) ? cs.filter(x => x !== c) : [...cs, c]))} />{c}</label>)}</div>
        </FilterDrawer>
        <ExportMenu title="Export CSV" items={[{ label: 'Out-of-stock SKUs', onClick: () => o.exportCsv(`oos_loss_${data.asOf || 'today'}.csv`, exportCols, rows) }]} />
      </TabControls>

      <Card className="iv-headcard">
        <div className="iv-hero">
          <div>
            <div className="iv-hl">Loss of sale opportunity</div>
            <div className="iv-big">{fmtRupee(kpi.loss)}</div>
            <div className="iv-ctx">Days out of stock × average daily sale (longest in-stock run) × ASP · SKUs with no stock in live warehouses today that sold in the last 180 days.</div>
          </div>
          <SplitBox title="Loss by days out" total={`${fmtInt(kpi.skus)} SKUs`} rows={byAge.map((b, i) => ({ label: `${b.k} · ${fmtInt(b.skus)} SKUs`, value: b.loss, color: AGE_COLORS[i], text: fmtRupee(b.loss) }))} />
        </div>
        <Group title="Stock-outs" n={5}>
          <Tile label="SKUs out of stock" info="With B2C sales in the last 180 days." value={fmtInt(kpi.skus)} />
          <Tile label="Loss per day" info="Average daily sale × ASP: what each further day out of stock costs." value={fmtRupee(kpi.daily)} />
          <Tile label="Avg ASP" info={`Simple average of the SKUs' selling prices (incl. GST), across ${kpi.aspSkus} SKUs.`} value={kpi.avgAsp == null ? '—' : inr(kpi.avgAsp)} />
          <Tile label="Avg days out" info="Average out-of-stock streak." value={kpi.avgDays ? `${Math.round(kpi.avgDays)} d` : '—'} sub={kpi.skus ? `longest ${kpi.maxDays} d` : undefined} />
          <Tile label="Loss until restock" info="Loss per day × the item-master lead time: what is lost before a PO raised today arrives (SKUs with a lead time only)." value={restock == null ? '—' : fmtRupee(restock)} />
        </Group>
      </Card>

      <ActionList actions={actions} title="What to do" />
      <Stands lines={lines} />

      <div className="iv-g2">
        <Card title="Loss by category" sub="loss so far · click a bar to filter">
          <Chips items={catChips} />
          <div className="iv-oosbars">
            {byCat.map(([c, v]) => (
              <button key={c} type="button" className="iv-hr" style={{ '--lw': '130px', opacity: cats.length && !cats.includes(c) ? 0.45 : 1, background: 'none', border: 0, width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => setCats(cs => (cs.length === 1 && cs[0] === c ? [] : [c]))}>
                <span className="iv-hn" title={c}>{c}</span><span className="iv-hbar"><i style={{ width: `${v / maxCat * 100}%` }} /></span><b>{fmtRupee(v)}</b><em />
              </button>
            ))}
            {!byCat.length && <div className="iv-note">No loss in this selection.</div>}
          </div>
        </Card>
        <Card title="Stock-out ageing" sub="loss so far by days out · click a bucket below to filter">
          <Chips items={ageChips} />
          <XChart data={ageData} bars={[{ key: 'loss', name: 'Loss so far', color: '#5e9a78', colors: ['#8fb8a0', '#8fb8a0', '#5e9a78', '#c9826f', '#b5483b'], valFmt: v => fmtRupee(v).replace(' ', '\u00a0') }]} leftFmt={fmtRupee} tipFmt={v => [fmtRupee(v), 'Loss so far']} height={190} />
          <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 8 }}>
            {byAge.map(b => (
              <button key={b.k} type="button" disabled={!b.skus} className={`iv-pill${age === b.k ? ' on' : ''}`} style={{ flex: 1, justifyContent: 'center', padding: '0 4px', opacity: age && age !== b.k ? 0.6 : 1 }} onClick={() => setAge(a => (a === b.k ? null : b.k))} title={`${b.skus} SKUs out ${b.k} · loss so far ${inr(b.loss)}`}>{b.k} · {b.skus}</button>
            ))}
          </div>
        </Card>
      </div>

      <Card title="SKU detail" sub={`${fmtInt(rows.length)} SKUs`}>
        <div className="iv-capbody">
        <table className="iv-tbl iv-dtl iv-oosdt">
          <colgroup>{COLS.map(c => <col key={c.key} style={{ width: `${(W[c.key] || c.w) / COLS.reduce((a, x) => a + (W[x.key] || x.w), 0) * 100}%` }} />)}</colgroup>
          <thead><tr>{COLS.map(c => (
            <th key={c.key} className={c.align === 'left' ? '' : 'r'} title={`${c.label}${TIPS[c.key] ? ' — ' + TIPS[c.key] : ''}`} onClick={() => onSort(c.key)} style={{ cursor: 'pointer' }}>{SHORT[c.key] || c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
          ))}</tr></thead>
          <tbody>
            {rows.map(r => <tr key={r.skuKey} className="row">{COLS.map(c => <td key={c.key} className={c.align === 'left' ? '' : 'r'} style={c.key === 'sku' ? { maxWidth: 360 } : undefined}>{cell(r, c, { inr, dec, statusColor })}</td>)}</tr>)}
            {!rows.length && <tr><td colSpan={COLS.length} className="iv-note" style={{ padding: 24, textAlign: 'center' }}>No out-of-stock SKUs match.</td></tr>}
          </tbody>
          {rows.length > 0 && <tfoot><tr className="tot">{COLS.map(c => <td key={c.key} className={c.align === 'left' ? '' : 'r'}>{c.key === 'category' ? `Total · ${fmtInt(kpi.skus)}` : c.key === 'daysOos' ? (kpi.avgDays ? `${Math.round(kpi.avgDays)} avg` : '') : c.key === 'asp' ? (kpi.avgAsp == null ? '' : inr(kpi.avgAsp)) : c.key === 'lossToDate' ? fmtRupee(kpi.loss) : c.key === 'dailyLoss' ? fmtRupee(kpi.daily) : null}</td>)}</tr></tfoot>}
        </table>
        </div>
      </Card>
    </>
  )
}
