// View 3: Critical & watch. Critical list, fallen stars, stock-outs before inbound arrives, order-by calendar (next 9 weeks by source).
import { useMemo, useState } from 'react'
import { orderCalendar, RULES, coverText, backlogText, poDraftRows } from '../index.js'
import { exportCSV } from '../../utils.js'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { ActionLines, Kpi, Seg, NameCell, OrderByText, orderByPlain, Card, Table, TableSearch, ProductLink, SourceChip, cleanName, StatusPill, PoBadge, PoAssumedBadge, SkelCard, useLazyCompute, inrShort, n0, n1, dateShort, pctText, SOURCE_COL } from './kit.jsx'
import { KPI_INFO, COL_INFO } from './infoText.js'
import MarketingTag from './MarketingTag.jsx'
import { ProductCard, StatusChip, CardList, useRegisterExport, InvestigateChip } from './phoneUi.jsx'
import { investigateChipFor, investigateRows, INVESTIGATE_TEXT } from '../investigate.js'
import { productExpedite } from '../product.js'
import { skuLabel, stockoutRows, CAL_TITLE, CAL_INFO, searchFilter, productFields, skuFields } from './plannerModel.js'

const SRCS = ['Import', 'Domestic', 'In-house']
const isPastOrd = (x, t) => !!x && x < t
const expLine = rows => productExpedite(rows, dateShort)?.text || null   // r13: Critical only because the inbound is late (order 0)
const Exp = ({ rows }) => <ActionLines lines={productExpedite(rows, dateShort)?.actions} testid="cr-expedite" />   // r15: both actions when the product also gets an order

function CalendarChart({ cal, sel, onSel }) {
  const [ref, { w, h }] = useBoxSize({ w: 900, h: 220 })
  const cols = [{ label: 'Overdue', slot: cal.overdue }, ...cal.weeks.map(x => ({ label: dateShort(x.weekStart), slot: x }))]
  const max = Math.max(1, ...cols.map(c => c.slot.count))
  const padL = 30, padB = 22, padT = 14, bw = Math.max(14, (w - padL) / cols.length)
  const ph = Math.max(60, h - padB - padT)
  return (
    <div ref={ref} style={{ width: '100%', height: 230 }}>
      <svg width={w} height={h} role="img" aria-label="Order-by calendar: SKUs to order each week by source">
        {[0, 0.5, 1].map(t => <g key={t}><line x1={padL} x2={w} y1={padT + ph * (1 - t)} y2={padT + ph * (1 - t)} stroke="#e3e9e5" /><text x={padL - 6} y={padT + ph * (1 - t) + 4} fontSize="11" textAnchor="end" fill="#76807b">{Math.round(max * t)}</text></g>)}
        {cols.map((c, i) => {
          let y = padT + ph
          const x = padL + i * bw + bw * 0.18, wd = bw * 0.64
          return (
            <g key={i} style={{ cursor: 'pointer' }} onClick={() => onSel(i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={ph} fill={sel === i ? 'rgba(31,90,61,.07)' : 'transparent'} />
              {SRCS.map(s => { const n = c.slot.bySource[s].length; if (!n) return null; const hh = (n / max) * ph; y -= hh; return <rect key={s} x={x} y={y} width={wd} height={hh} rx="3" fill={SOURCE_COL[s][0]} /> })}
              {c.slot.count > 0 && <text x={x + wd / 2} y={y - 4} fontSize="11" textAnchor="middle" fill="#18221d">{c.slot.count}</text>}
              <text x={x + wd / 2} y={h - 6} fontSize="11" textAnchor="middle" fill={i === 0 ? '#b5483b' : '#76807b'}>{c.label}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export default function CriticalTab({ d, phone, marketing }) {
  const { plan, products, summary } = d
  const mkMonth = marketing?.month ?? d.marketing?.month ?? d.controls?.marketing?.month
  const mkRow = sku => plan.bySku?.[sku]
  const [sel, setSel] = useState(0)
  const [qC, setQC] = useState('')
  const [seg, setSeg] = useState('critical')
  const [qF, setQF] = useState('')
  const [qB, setQB] = useState('')
  const [qL, setQL] = useState('')
  const [qI, setQI] = useState('')
  const data = useLazyCompute(() => {
    const idx = new Map(summary.skus.map(s => [s.sku, s]))
    const critical = products.filter(p => p.bucket === 'critical').sort((a, b) => (b.gapLoss || 0) - (a.gapLoss || 0) || b.salesAtRisk30 - a.salesAtRisk30)
      .map(p => { const w = [...p.rows].sort((a, b) => (a.availableDays ?? 1e9) - (b.availableDays ?? 1e9))[0]; return { ...p, worst: w } })
    const sortG = (a, b) => (b.gapLoss || 0) - (a.gapLoss || 0) || b.salesAtRisk30 - a.salesAtRisk30
    const withWorst = p => { const w = [...p.rows].sort((a, b) => (a.availableDays ?? 1e9) - (b.availableDays ?? 1e9))[0]; return { ...p, worst: w } }
    const watch = products.filter(p => p.bucket === 'watch').sort(sortG).map(withWorst)
    const expedite = products.filter(p => productExpedite(p.rows, dateShort)).sort(sortG).map(withWorst)
    const fallen = plan.rows.filter(r => r.lifecycle === 'Fallen star' && !r.notForSale && r.stock > 0).map(r => {
      const s = idx.get(r.sku); const now = s?.rates?.now ?? 0, normal = s?.rates?.normal ?? 0
      return { ...r, now, normal, drop: normal > 0 ? 1 - now / normal : 0, gapRs: Math.max(0, normal - now) * 30 * (s?.asp || 0) }
    }).sort((a, b) => b.gapRs - a.gapRs)
    const before = stockoutRows(plan.rows, idx)
    const invest = plan.rows.map(r => ({ ...r, rates: idx.get(r.sku)?.rates || r.rates, investigate: idx.get(r.sku)?.investigate, inStockDays30: idx.get(r.sku)?.inStockDays30 })).filter(r => !r.notForSale && investigateRows([r]).length).sort((a, b) => (b.rates.best - b.rates.now) - (a.rates.best - a.rates.now))
    const cal = orderCalendar(plan.rows, d.today, RULES.calendarWeeks)
    return { critical, watch, expedite, fallen, before, invest, idx, cal }
  }, [plan, products, summary, d.today])
  const slotList = useMemo(() => {
    if (!data) return []
    const slot = sel === 0 ? data.cal.overdue : data.cal.weeks[sel - 1]
    return SRCS.flatMap(s => slot.bySource[s]).sort((a, b) => (a.orderBy < b.orderBy ? -1 : 1))
  }, [data, sel])
  useRegisterExport(d, phone, 'critical', () => exportCSV(poDraftRows(data ? data.critical.flatMap(p => p.rows) : [], d.qtyEdits), `PO_draft_critical_${d.today}.csv`))
  if (!data) return <><SkelCard rows={6} /><SkelCard rows={6} /></>
  const segList = data.critical ? (seg === 'watch' ? data.watch : seg === 'expedite' ? data.expedite : data.critical) : []
  const critShown = searchFilter(segList, qC, productFields)
  const fallenShown = searchFilter(data.fallen, qF, r => skuFields({ ...r, label: skuLabel(r) }, plan))
  const invShown = searchFilter(data.invest, qI, r => skuFields({ ...r, label: skuLabel(r) }, plan))
  const invChip = rows => <InvestigateChip chip={investigateChipFor(data.idx, rows, !d.access?.marketingOnly)} />
  const beforeShown = searchFilter(data.before, qB, r => skuFields(r, plan))
  const slotShown = searchFilter(slotList, qL, r => skuFields(r, plan))
  const srch = (q, setQ, shown, total, label) => <TableSearch value={q} onChange={setQ} shown={shown.length} total={total} label={label} />
  // laptop v3: product cell = name + meta line (+ chips line); the Action column carries the button / expedite tag
  const toOrderOf = p => p.rows.reduce((a, r) => a + (r.notForSale ? 0 : r.orderQty || 0), 0)
  const critRowH3 = p => {
    const exp = productExpedite(p.rows, dateShort)?.actions?.length || 0
    const chips = (p.rows.some(r => r.poSuspect) ? 1 : 0) + (p.rows.some(r => r.poChip) ? 1 : 0) + (p.rows.some(r => r.marketingPush) ? 1 : 0) + (invChip(p.rows)?.props?.chip ? 1 : 0)
    return Math.max(48 + (chips ? 18 : 0), exp ? 14 + exp * 32 + (toOrderOf(p) > 0 ? 30 : 0) : 0)
  }
  const addPo = p => p.rows.forEach(r => { if (!r.notForSale && r.orderQty > 0) d.setQtyEdit(r.sku, r.orderQty) })
  const availBar = a => { const v = a == null ? null : Math.round(a * 100); return v == null ? '–' : <span className="dp-avail"><span className="dp-mbar"><i style={{ width: `${Math.min(100, Math.max(0, v))}%`, background: v < 50 ? '#b8372b' : v < 80 ? '#d39a2e' : '#5d977a' }} /></span>{v}%</span> }
  const expN = data.expedite.reduce((a, p) => a + (productExpedite(p.rows, dateShort)?.skus || 0), 0)
  const critRows = () => segList.flatMap(p => p.rows)
  const slotLabel = sel === 0 ? 'Overdue' : `week of ${dateShort(data.cal.weeks[sel - 1].weekStart)}`
  function renderPhone() {
    const pCard = p => {
      const qty = p.rows.reduce((a, r) => a + (r.notForSale ? 0 : r.orderQty || 0), 0)
      const r0 = p.rows[0] || {}
      const meta = [p.category, `${p.rows.length} SKU${p.rows.length === 1 ? '' : 's'}`, `${p.abc || r0.abc || ''}${r0.xyz || ''}`, p.lifecycle || r0.lifecycle].filter(Boolean).join(' · ')
      return <ProductCard name={cleanName(p.name)} meta={meta} chip={<StatusChip status={p.status} />} onOpen={() => d.openProduct(p.key)}
        boxes={[['Gap', p.gapDays > 0 ? `${n0(p.gapDays)} d` : '0', p.gapDays > 0 ? 'bad' : ''], ['₹ lost in gap', inrShort(p.gapLoss), 'bad'], ['Order qty', n0(qty)]]}
        extra={(p.rows.some(r => r.poSuspect) || p.rows.some(r => r.poChip) || p.rows.some(r => r.marketingPush) || expLine(p.rows) || investigateRows(p.rows.map(r => data.idx.get(r.sku) || r)).length) ? <div><Exp rows={p.rows} />{invChip(p.rows)}{p.rows.some(r => r.poSuspect) && <PoBadge />}{p.rows.some(r => r.poChip) && <PoAssumedBadge />}{p.rows.some(r => r.marketingPush) && <> <MarketingTag rows={p.rows} month={mkMonth} /></>}</div> : null} />
    }
    const skuCard = (r, name, boxes, chip, meta) => <ProductCard name={name} meta={meta} chip={chip} boxes={boxes} onOpen={() => d.openProduct(r.product)} />
    const cols = [{ label: 'Overdue', n: data.cal.overdue.count }, ...data.cal.weeks.map(x => ({ label: dateShort(x.weekStart), n: x.count }))]
    return (
      <>
        <Card title="Critical products" sub={`${data.critical.length}`} info={KPI_INFO.criticalNow}>
          <div className="dp-tsearch-row">{srch(qC, setQC, critShown, data.critical.length, 'Search critical products')}</div>
          <CardList rows={critShown} render={pCard} keyOf={p => p.key} empty={qC.trim() ? 'No match.' : 'No critical products.'} />
        </Card>
        <Card title="Investigate" sub={`${data.invest.length} SKUs`} info={INVESTIGATE_TEXT}>
          <div className="dp-tsearch-row">{srch(qI, setQI, invShown, data.invest.length, 'Search investigate list')}</div>
          <CardList rows={invShown} keyOf={r => r.sku} empty={qI.trim() ? 'No match.' : 'No SKU is selling far below usual while in stock.'}
            render={r => skuCard(r, skuLabel(r), [['Now / day', n1(r.rates.now)], ['Best / day', n1(r.rates.best)], ['In stock', `${n0(r.inStockDays30)} of 30 d`]], <InvestigateChip chip={{ text: 'Investigate', title: INVESTIGATE_TEXT }} />, null)} />
        </Card>
        <Card title="Fallen stars" sub={`${data.fallen.length} selling 40%+ below normal`} info={KPI_INFO.fallenStars}>
          <div className="dp-tsearch-row">{srch(qF, setQF, fallenShown, data.fallen.length, 'Search fallen stars')}</div>
          <CardList rows={fallenShown} keyOf={r => r.sku} empty={qF.trim() ? 'No match.' : 'No fallen stars.'}
            render={r => skuCard(r, skuLabel(r), [['Now / day', n1(r.now)], ['Normal / day', n1(r.normal)], ['Down', `-${pctText(r.drop)}`, 'bad']], <span className="dp-mut">{n0(r.stock)} in stock</span>, null)} />
        </Card>
        <Card title="Will stock out before inbound arrives" sub={`${data.before.length} SKUs`} info={KPI_INFO.stockoutBefore}>
          <div className="dp-tsearch-row">{srch(qB, setQB, beforeShown, data.before.length, 'Search stock-out list')}</div>
          <CardList rows={beforeShown} keyOf={r => r.sku} empty={qB.trim() ? 'No match.' : 'Nothing runs out before its inbound.'}
            render={r => skuCard(r, skuLabel(r), [['Out on', dateShort(r.stockoutDate)], ['Inbound', dateShort(r.inboundEta)], ['₹ lost', inrShort(r.lostRupees), 'bad']], <span className="dp-bad">{n0(r.gapDays)} d</span>, 'days without stock')} />
        </Card>
        <Card title="Order-by calendar" sub="latest safe date to order, by week" info={CAL_INFO}>
          <div className="dp-wk" role="tablist" aria-label="Order-by week">
            {cols.map((c, i) => <button key={i} type="button" role="tab" aria-selected={sel === i} className={`${sel === i ? 'on' : ''}${i === 0 ? ' over' : ''}`} onClick={() => setSel(i)}><b>{c.n}</b><span>{c.label}</span></button>)}
          </div>
          <div style={{ marginBottom: 8 }}><b>{slotLabel}: {slotShown.length} SKUs · {n0(slotShown.reduce((a, r) => a + (r.qty || 0), 0))} units</b></div>
          <div className="dp-tsearch-row">{srch(qL, setQL, slotShown, slotList.length, 'Search order-by list')}</div>
          <CardList rows={slotShown} keyOf={r => r.sku} empty={qL.trim() ? 'No match.' : 'Nothing to order in this slot.'}
            render={r => skuCard(r, skuLabel({ sku: r.sku, subCategory: plan.bySku?.[r.sku]?.subCategory }), [['Order by', orderByPlain(r.orderBy, d.today), isPastOrd(r.orderBy, d.today) ? 'bad' : ''], ['Qty', n0(r.qty)], ['Source', r.source || '–']], <StatusChip status={r.status} />, null)} />
        </Card>
      </>
    )
  }
  if (phone) return renderPhone()
  return (
    <>
      <div className="dp-kpis">
        <Kpi tone="bad" label="Critical" value={`${n0(data.critical.length)} products`} sub="run out before a new order can land" info={KPI_INFO.criticalNow} />
        <Kpi tone="warn" label="Watch" value={`${n0(data.watch.length)} products`} sub="order soon: cover is getting low" />
        <Kpi tone="bad" label="₹ lost in gap" value={inrShort(data.critical.reduce((a, p) => a + (p.gapLoss || 0), 0))} sub="if all overdue orders are placed today" />
        <Kpi label="Expedite" value={`${n0(expN)} SKUs`} sub="gap closes only if a PO arrives earlier" />
        <Kpi tone="warn" label="Investigate" value={`${n0(data.invest.length)} SKUs`} sub="selling far below usual while in stock" info={INVESTIGATE_TEXT} />
      </div>
      <Card title="Critical products" sub={`${n0(segList.length)} · ranked by ₹ lost in the stock-out gap`} info={KPI_INFO.criticalNow}
        ctl={<>
          <Seg label="Critical, watch or expedite" value={seg} onChange={v => setSeg(v)} options={[['critical', `Critical ${data.critical.length}`], ['watch', `Watch ${data.watch.length}`], ['expedite', `Expedite ${data.expedite.length}`]]} />
          {srch(qC, setQC, critShown, segList.length, 'Search critical products')}
          <button type="button" className="dp-btn" title="Download these products as a PO draft (CSV)" onClick={() => exportCSV(poDraftRows(critRows(), d.qtyEdits), `PO_draft_${seg}_${d.today}.csv`)}>Export</button>
        </>}>
        <Table rows={critShown} phone={phone} rowHOf={critRowH3} rowKey={p => p.key} minWidth={1180}
          cols={[
            { h: 'Product', w: 'minmax(260px,1.7fr)', render: p => <NameCell name={<ProductLink d={d} k={p.key}>{p.name}</ProductLink>} meta={<><SourceChip source={p.source} /><span>· {p.category}{p.rows.length > 1 ? ` · ${p.rows.length} variants` : ''}</span></>}>{invChip(p.rows)}{p.rows.some(r => r.poSuspect) && <PoBadge />}{p.rows.some(r => r.poChip) && <PoAssumedBadge />}{p.rows.some(r => r.marketingPush) && <MarketingTag rows={p.rows} month={mkMonth} />}</NameCell> },
            { h: 'Available', w: '144px', info: COL_INFO.availability, align: 'r', render: p => availBar(p.availability) },
            { h: 'Runs out', w: '84px', info: COL_INFO.runsOut, align: 'r', render: p => dateShort(p.runsOutDate) },
            { h: 'Cover', w: '120px', info: COL_INFO.cover, align: 'r', render: p => <span title={backlogText(p.worst) || undefined} style={{ whiteSpace: 'nowrap' }}>{coverText(p)}{backlogText(p.worst) && <span className="dp-quiet">+backlog</span>}</span> },
            { h: 'Order by', w: '164px', info: COL_INFO.orderBy, render: p => <OrderByText date={p.worst.orderBy} today={d.today} overdue={p.worst.overdue} /> },
            { h: 'Gap', w: '70px', info: COL_INFO.gap, align: 'r', render: p => (p.gapDays > 0 ? <b className={seg === 'critical' ? 'dp-bad' : 'dp-neutral'}>{n0(p.gapDays)} d</b> : '0') },
            { h: '₹ lost in gap', w: '112px', info: COL_INFO.gapLoss, align: 'r', render: p => <b className={seg === 'critical' ? 'dp-bad' : 'dp-neutral'}>{inrShort(p.gapLoss)}</b> },
            { h: 'At risk 30 d', w: '100px', info: COL_INFO.atRisk, align: 'r', render: p => inrShort(p.salesAtRisk30) },
            { h: 'Order qty', w: '110px', align: 'r', info: COL_INFO.orderQty, render: p => <span className="dp-qty"><span className="dp-qtyin-ro">{n0(toOrderOf(p))}</span></span> },
            { h: 'Action', w: 'minmax(200px,1.1fr)', render: p => <span className="dp-act">{toOrderOf(p) > 0 && <button type="button" className="dp-btn sm" onClick={() => addPo(p)}>Add to PO</button>}<Exp rows={p.rows} /></span> },
          ]}
          phoneRow={() => null} />
      </Card>
      <Card title="Investigate" sub={`${data.invest.length} SKUs · in stock but selling far below usual`} info={INVESTIGATE_TEXT}
        ctl={srch(qI, setQI, invShown, data.invest.length, 'Search investigate list')}>
        <Table rows={invShown} phone={phone} fill rowKey={r => r.sku} minWidth={600} empty={qI.trim() ? 'No match.' : 'No SKU is selling far below usual while in stock.'}
          cols={[
            { h: 'SKU', w: 'minmax(260px,420px)', render: r => <NameCell name={<ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink>}><InvestigateChip chip={{ text: 'Investigate', title: INVESTIGATE_TEXT }} /></NameCell> },
            { h: 'Now', w: 'minmax(76px,1fr)', align: 'r', info: COL_INFO.now, render: r => n1(r.rates.now) },
            { h: 'Best 30-day (12 mo)', w: 'minmax(140px,1fr)', align: 'r', render: r => n1(r.rates.best) },
            { h: 'In stock', w: 'minmax(100px,1fr)', align: 'r', render: r => `${n0(r.inStockDays30)} of 30 d` },
            { h: 'Stock', w: 'minmax(80px,1fr)', align: 'r', info: COL_INFO.stock, render: r => n0(r.stock) },
          ]}
          phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n"><ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink></div><div className="m">now {n1(r.rates.now)} vs best {n1(r.rates.best)}/day · in stock {n0(r.inStockDays30)} of 30 d</div></div></>)} />
      </Card>
      <div className="dp-grid dp-g2">
        <Card title="Fallen stars" sub={`${data.fallen.length} in stock, selling 40%+ below normal`} info={KPI_INFO.fallenStars}
          ctl={!phone && srch(qF, setQF, fallenShown, data.fallen.length, 'Search fallen stars')}>
          {phone && <div className="dp-tsearch-row">{srch(qF, setQF, fallenShown, data.fallen.length, 'Search fallen stars')}</div>}
          <Table rows={fallenShown} phone={phone} rowKey={r => r.sku} minWidth={520} fill
            cols={[
              { h: 'SKU', w: 'minmax(220px,2.2fr)', render: r => <NameCell name={<ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink>}>{r.marketingPush && <MarketingTag row={r} month={mkMonth} compact />}</NameCell> },
              { h: 'Now', w: '76px', align: 'r', info: COL_INFO.now, render: r => n1(r.now) },
              { h: 'Normal', w: '90px', align: 'r', info: COL_INFO.normal, render: r => n1(r.normal) },
              { h: 'Down', w: '72px', align: 'r', render: r => <b className="dp-neutral">-{pctText(r.drop)}</b> },
              { h: 'Stock', w: '80px', align: 'r', info: COL_INFO.stock, render: r => n0(r.stock) },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n"><ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink></div><div className="m">now {n1(r.now)} vs normal {n1(r.normal)}/day{r.marketingPush && <> <MarketingTag row={r} month={mkMonth} compact /></>}</div></div><b className="dp-bad">-{pctText(r.drop)}</b></>)} />
        </Card>
        <Card title="Will stock out before inbound arrives" sub={`${data.before.length} SKUs · biggest ₹ loss first`} info={KPI_INFO.stockoutBefore}
          ctl={!phone && srch(qB, setQB, beforeShown, data.before.length, 'Search stock-out table')}>
          {phone && <div className="dp-tsearch-row">{srch(qB, setQB, beforeShown, data.before.length, 'Search stock-out table')}</div>}
          <Table rows={beforeShown} phone={phone} fill rowKey={r => r.sku} minWidth={600}
            cols={[
              { h: 'SKU', w: 'minmax(220px,2.2fr)', render: r => <NameCell name={<ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink>}>{r.poSuspect && <PoBadge />}{r.poChip && <PoAssumedBadge />}{mkRow(r.sku)?.marketingPush && <MarketingTag row={mkRow(r.sku)} month={mkMonth} compact />}</NameCell> },
              { h: 'Stock-out date', w: '110px', info: COL_INFO.runsOut, render: r => dateShort(r.stockoutDate) },
              { h: 'Inbound ETA', w: '100px', info: 'When the open PO is due. “–” = no open PO with a date.', render: r => dateShort(r.inboundEta) },
              { h: 'Gap days', w: '84px', info: COL_INFO.gap, align: 'r', render: r => `${n0(r.gapDays)} d` },
              { h: '₹ lost', w: '100px', info: COL_INFO.gapLoss, align: 'r', render: r => <b className="dp-bad">{inrShort(r.lostRupees)}</b> },
            ]}
            phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n"><ProductLink d={d} k={r.product}>{skuLabel(r)}</ProductLink></div><div className="m">out {dateShort(r.stockoutDate)} · inbound {dateShort(r.inboundEta)} · {n0(r.gapDays)} days without stock{r.poSuspect && <> <PoBadge /></>}{mkRow(r.sku)?.marketingPush && <> <MarketingTag row={mkRow(r.sku)} month={mkMonth} compact /></>}</div></div><b className="dp-bad">{inrShort(r.lostRupees)}</b></>)} />
        </Card>
      </div>
      <Card title="Order-by calendar" sub={CAL_TITLE} info={CAL_INFO}
        ctl={<span style={{ display: 'inline-flex', gap: 10, fontSize: 12 }}>{SRCS.map(s => <span key={s}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: SOURCE_COL[s][0], marginRight: 4 }} />{s}</span>)}</span>}>
        <CalendarChart cal={data.cal} sel={sel} onSel={setSel} />
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <b>{slotLabel}: {slotShown.length} SKUs · {n0(slotShown.reduce((a, r) => a + (r.qty || 0), 0))} units</b>
          {!phone && srch(qL, setQL, slotShown, slotList.length, 'Search order-by list')}
        </div>
        {phone && <div className="dp-tsearch-row" style={{ marginTop: 8 }}>{srch(qL, setQL, slotShown, slotList.length, 'Search order-by list')}</div>}
        <Table rows={slotShown} phone={phone} rowKey={r => r.sku} minWidth={560} empty={qL.trim() ? 'No match.' : 'Nothing to order in this slot.'}
          cols={[
            { h: 'SKU', w: 'minmax(220px,2.2fr)', render: r => <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}><i title={r.source} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: (SOURCE_COL[r.source] || SOURCE_COL.Domestic)[0], marginRight: 6 }} /><ProductLink d={d} k={r.product}>{skuLabel({ sku: r.sku, subCategory: plan.bySku?.[r.sku]?.subCategory })}</ProductLink></span> },
            { h: 'Source', w: '72px', render: r => <SourceChip source={r.source} /> },
            { h: 'Order by', w: 'minmax(164px,1fr)', align: 'r', render: r => <OrderByText date={r.orderBy} today={d.today} /> },
            { h: 'Qty', w: 'minmax(70px,1fr)', align: 'r', render: r => n0(r.qty) },
            { h: 'Status', w: '92px', render: r => <StatusPill status={r.status} /> },
          ]}
          phoneRow={r => (<><div style={{ minWidth: 0 }}><div className="n"><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: (SOURCE_COL[r.source] || SOURCE_COL.Domestic)[0], marginRight: 6 }} />{skuLabel({ sku: r.sku, subCategory: plan.bySku?.[r.sku]?.subCategory })}</div><div className="m"><SourceChip source={r.source} /> <OrderByText date={r.orderBy} today={d.today} /></div></div><b>{n0(r.qty)}</b></>)} />
      </Card>
    </>
  )
}
