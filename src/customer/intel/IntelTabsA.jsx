import { useMemo, useState } from 'react'
import { fmt, fmtUnit, fmtN } from '../../utils.js'
import { computeCustomerRules } from '../customerRules.js'
import { ltvCacOnMargin, paybackMonthsOf, paybackMargin } from '../customerDerive.js'
import { Card, Delta, Seg, GranSeg, Spark, Tile, Group, SplitBox, Stands, Legend, XChart, WatchTile, Info, G, Rich, Chips } from './intelKit.jsx'
import { buildSeries, bucketKey, autoGran, axisInr, axisNum, rangeLabel, dayLabel, monthLabel, cohortModel, chg } from './intelModel.js'
import { INTEL_RULES } from '../customerInsightRules.js'
import IntelActions from './IntelActions.jsx'
import { insightsFor, ledgerNotes } from './intelInsights.js'
const R_ACQ = INTEL_RULES.acquisition

// ── Shared headline block ──
export function Hero({ label, info, value, delta, ctx, spark, sparkCap, split, groups, selected, onSelect, children }) {
  return (
    <section className="xu-card">
      <div className={`xu-hero${split ? '' : ' np'}`}>
        <div>
          <span className="xu-hl">{onSelect ? <button type="button" className="xu-pill" style={{ height: 24, padding: '0 8px', fontSize: 11, background: selected ? G.g : '#fff', color: selected ? '#fff' : '#4a5550' }} onClick={onSelect} aria-pressed={!!selected}>{label}</button> : label}{info && <Info text={info} label={`About ${label}`} />}</span>
          <div className="xu-big">{value}{delta}</div>
          <div className="xu-ctx">{ctx}</div>
          {spark && <div className="xu-spk"><Spark vals={spark} /><span>{sparkCap}</span></div>}
        </div>
        {split}
      </div>
      {groups}
      {children}
    </section>
  )
}

// ── Rules popover + watchlist ──
function Watchlist({ result, go }) {
  const [open, setOpen] = useState(false)
  if (!result) return null
  return (
    <Card title="Customer health watchlist" sub={result.headerText} ctl={
      <div style={{ position: 'relative' }}>
        <button type="button" className="xu-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>Rules ▾</button>
        {open && <div className="xu-menu" role="dialog" aria-label="Rules for Customer" style={{ width: 320 }}><b>Rules for Customer</b>{result.rulesLines.map(l => <span key={l} className="xu-note" style={{ padding: '3px 8px' }}>• {l}</span>)}<span className="xu-note" style={{ padding: '6px 8px 2px' }}>Set in src/config/metricTargets.js</span></div>}
      </div>}>
      <div className="xu-wl">{result.rules.map(r => <WatchTile key={r.id} rule={r} onGo={go} />)}</div>
    </Card>
  )
}

function Ledger({ title, note, rows, prevLabel, curLabel }) {
  return (
    <Card title={title} sub="vs previous period">
      {note && <div className={`xu-ins ${note.tone}`} style={{ marginBottom: 12 }}><i /><span><Rich text={note.text} /></span></div>}
      <table className="xu-tbl xu-foot">
        <thead><tr><th>Metric</th><th className="r">{prevLabel}</th><th className="r">{curLabel}</th><th className="r">Change</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="r xu-mu">{r.prevText ?? (r.prev ? r.f(r.prev) : '—')}</td>
              <td className="r"><b>{r.f(r.cur)}</b></td>
              <td className="r">{r.chip === undefined ? <Delta cur={r.cur} prev={r.prev} low={r.low} pts={r.pts} /> : r.chip}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

export function Overview({ ctx, go }) {
  const { data, k, p, start, end, prev, partial } = ctx
  const [mode, setMode] = useState('sales')
  const rk = `${start}|${end}`
  const [gs, setGs] = useState({ rk, g: autoGran(start, end) })
  const gran = gs.rk === rk ? gs.g : autoGran(start, end)
  const series = useMemo(() => buildSeries(data, gran, partial), [data, gran, partial])
  const daily = useMemo(() => buildSeries(data, 'daily', partial).filter(r => !r.partial), [data, partial])
  // desktop wording: the Segments & RFM tab's "Win-back customers" also counts About To Sleep, so this rule names its own segments
  const watch = useMemo(() => { const w = computeCustomerRules(data, end, { m1EndRule: true }); return { ...w, rules: w.rules.map(r => (r.id === 'winback' ? { ...r, name: 'Win-back pool (hibernating + cannot lose)' } : r)) } }, [data, end])
  const stands = useMemo(() => insightsFor('overview', ctx), [ctx])
  const notes = useMemo(() => ledgerNotes(ctx), [ctx])
  const lm = ltvCacOnMargin(k)
  const pl = rangeLabel(prev.start, prev.end), cl = rangeLabel(start, end)
  const m = { sales: 'Gross sales ex GST and ad spend', cust: 'New and returning customers', spend: 'Ad spend', eff: 'CAC and ROAS' }[mode]
  const dRange = daily.length ? rangeLabel(daily[0].key, daily.at(-1).key) : ''
  const tiles1 = [
    { id: 'cust', label: 'Customers', info: 'Distinct Shopify D2C customers with an order in the period. New = first-ever order inside the range; returning = first order before it.', value: fmtN(k.totalCustomers), delta: <Delta cur={k.totalCustomers} prev={p.totalCustomers} />, sub: `${fmtN(k.newCustomers)} new` },
    { id: 'spend', label: 'Ad spend', info: 'Meta + Google (ads table) + offline spend, prorated by days of each month in the range.', value: fmt(k.totalSpend), delta: <Delta cur={k.totalSpend} prev={p.totalSpend} low />, sub: k.totalSpend > 0 ? `${(k.metaSpend / k.totalSpend * 100).toFixed(1)}% Meta · Google ${fmt(k.googleSpend || 0)}` : '' },
    { id: 'eff', label: 'ROAS', info: 'Gross revenue (ex GST) ÷ total ad spend.', value: `${(k.roas || 0).toFixed(2)}x`, delta: <Delta cur={k.roas} prev={p.roas} />, sub: 'gross ex GST ÷ spend', roas: true },
    { id: 'eff', label: 'CAC', info: 'Total spend (incl. offline) ÷ new customers. Lower is better.', value: fmtUnit(k.cac), delta: <Delta cur={k.cac} prev={p.cac} low />, sub: 'spend ÷ new customers' },
  ]
  return (
    <>
      <Hero
        label="Gross sales" info="Order revenue incl. GST, Shopify D2C; exchange orders are left out." selected={mode === 'sales'} onSelect={() => setMode('sales')}
        value={fmt(k.grossSales)} delta={<Delta cur={k.grossSales} prev={p.grossSales} />}
        ctx={`${fmtN(k.totalOrders || 0)} orders · AOV ${fmtUnit(k.aov)} · ${cl} vs ${pl}`}
        spark={daily.map(r => r.gross)} sparkCap={`gross sales per day · ${dRange}`}
        split={<SplitBox title={`Customers · ${cl}`} total={fmtN(k.totalCustomers)} rows={[{ label: 'New', value: k.newCustomers, color: G.g }, { label: 'Returning', value: k.returningCustomers, color: G.g4 }]} />}
        groups={<>
          <Group title="Sales and acquisition" n={4}>{tiles1.map(t => <Tile key={t.label} label={t.label} info={t.info} value={t.value} delta={t.delta} sub={t.sub} sel={mode === t.id} onClick={() => setMode(t.id)} />)}</Group>
          <Group title="Value" n={4}>
            <Tile label="Net revenue" info="Mature orders: revenue minus RTO, cancelled and returned; the last 14 days use a rolling return-rate estimate. Ex GST." value={fmt(k.netRevenue)} delta={<Delta cur={k.netRevenue} prev={p.netRevenue} />} sub="after RTO and returns" />
            <Tile label="Repeat revenue" info="Revenue of customers whose first order was before the period, as a % of gross sales." value={`${((k.repeatRevenueRate || 0) * 100).toFixed(1)}%`} delta={<Delta cur={(k.repeatRevenueRate || 0) * 100} prev={(p.repeatRevenueRate || 0) * 100} pts />} sub={`${fmt(k.repeatRevenue || 0)} of gross sales`} />
            <Tile label="LTV (12-month revenue)" info="Revenue per customer over the last 12 months to the end date. Revenue, not margin." value={fmtUnit(k.ltv12 || 0)} sub="per customer, 12 months" />
            <Tile label="LTV : CAC" info="LTV (12-month revenue) ÷ CAC. The 3x bar is read on margin as well." value={`${(k.ltvCac || 0).toFixed(2)}x`} delta={<span className="xu-delta nu">target 3x</span>} sub={lm != null ? `${lm.toFixed(2)}x on margin` : ''} />
          </Group>
        </>}>
        <div className="xu-chartbar"><span>Charting <b>{m}</b> · {cl}, one bar per {gran === 'daily' ? 'day' : gran === 'weekly' ? 'week' : 'month'} · click a tile to switch</span><GranSeg value={gran} onChange={g => setGs({ rk, g })} /></div>
        {mode === 'sales' && <><Legend items={[{ name: 'Gross sales ex GST', color: G.g }, { name: 'Ad spend', color: G.l2, type: 'line' }]} /><XChart data={series} bars={[{ key: 'grossExc', name: 'Gross sales ex GST', color: G.g, valFmt: axisInr }]} lines={[{ key: 'spend', name: 'Ad spend', color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={axisInr} tipFmt={(v, n) => [fmt(v), n]} /></>}
        {mode === 'cust' && <><Legend items={[{ name: 'New', color: G.g }, { name: 'Returning', color: G.g3 }]} /><XChart data={series} stacked values={false} bars={[{ key: 'newC', name: 'New', color: G.g }, { key: 'repC', name: 'Returning', color: G.g3 }]} leftFmt={axisNum} tipFmt={(v, n) => [fmtN(v), n]} /></>}
        {mode === 'spend' && <><Legend items={[{ name: 'Ad spend', color: G.g }]} /><XChart data={series} bars={[{ key: 'spend', name: 'Ad spend', color: G.g, valFmt: axisInr }]} leftFmt={axisInr} tipFmt={(v, n) => [fmt(v), n]} /></>}
        {mode === 'eff' && <><Legend items={[{ name: 'CAC', color: G.g, type: 'line' }, { name: 'ROAS', color: G.l2, type: 'line' }]} /><XChart data={series} lines={[{ key: 'cac', name: 'CAC', color: G.g }, { key: 'roas', name: 'ROAS', color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={v => `${v}x`} tipFmt={(v, n) => [n === 'ROAS' ? `${v}x` : fmt(v), n]} /></>}
      </Hero>
      <Stands lines={stands} sub={`${cl} vs ${pl}`} />
      <IntelActions ctx={ctx} tab="overview" />
      <Watchlist result={watch} go={go} />
      <div className="xu-g2">
        <Ledger title="Ad spend and acquisition" note={notes.spend} prevLabel={pl} curLabel={cl} rows={[
          { label: 'Total spend', prev: p.totalSpend || 0, cur: k.totalSpend || 0, f: fmt, low: true, chip: <Delta cur={k.totalSpend} prev={p.totalSpend} low /> },
          { label: 'New customers', prev: p.newCustomers || 0, cur: k.newCustomers || 0, f: fmtN },
          { label: 'Returning customers', prev: p.returningCustomers || 0, cur: k.returningCustomers || 0, f: fmtN },
          { label: 'ROAS', prev: p.roas || 0, cur: k.roas || 0, f: v => `${v.toFixed(2)}x` },
          { label: 'CAC', prev: p.cac || 0, cur: k.cac || 0, f: fmt, low: true },
        ]} />
        <Ledger title="Revenue and lifetime value" note={notes.revenue} prevLabel={pl} curLabel={cl} rows={[
          { label: 'Gross revenue (ex GST)', prev: p.grossExcGst || 0, cur: k.grossExcGst || 0, f: fmt },
          { label: 'Net revenue (ex GST)', prev: p.netRevenue || 0, cur: k.netRevenue || 0, f: fmt },
          { label: 'Repeat revenue %', prev: (p.repeatRevenueRate || 0) * 100, cur: (k.repeatRevenueRate || 0) * 100, f: v => `${v.toFixed(1)}%`, pts: true },
          { label: 'LTV (12-month revenue)', cur: k.ltv12 || 0, f: fmtUnit, prevText: 'not kept', chip: <span className="xu-mu">—</span> },
          { label: 'LTV : CAC', cur: k.ltvCac || 0, f: v => `${v.toFixed(2)}x`, prevText: 'not kept', chip: <span className="xu-mu">target 3x</span> },
        ]} />
      </div>
      <div className="xu-card xu-dst"><span><b>Orders</b>Shopify D2C, exchange orders left out</span><span><b>Ad spend</b>Meta + Google + offline{k.additionalSpend > 0 ? '' : ' (offline ₹0 in this range)'}</span><span className="m">Previous period = {pl} (same number of days){partial.size ? ` · ${[...partial].sort().map(dayLabel).join(', ')} is still loading and shown faded` : ''}</span></div>
    </>
  )
}

export function Acquisition({ ctx }) {
  const { data, k, p, start, end, prev, partial } = ctx
  const [mode, setMode] = useState('cust')
  const rk = `${start}|${end}`
  const [gs, setGs] = useState({ rk, g: autoGran(start, end) })
  const gran = gs.rk === rk ? gs.g : autoGran(start, end)
  const [nrMetric, setNrMetric] = useState('customers')
  const [dow, setDow] = useState('customers')
  const [ssr, setSsr] = useState('grossSales')
  const [spGran, setSpGran] = useState(null)
  const series = useMemo(() => buildSeries(data, gran, partial), [data, gran, partial])
  const daily = useMemo(() => buildSeries(data, 'daily', partial), [data, partial])
  const stands = useMemo(() => insightsFor('trends', ctx), [ctx])
  const pb = paybackMonthsOf(k, paybackMargin().margin), lm = ltvCacOnMargin(k)
  const ltvCac = k.ltvCac || (k.ltv12 && k.cac ? k.ltv12 / k.cac : 0)
  const acq = k.totalCustomers > 0 ? k.newCustomers / k.totalCustomers : 0, pAcq = p.totalCustomers > 0 ? p.newCustomers / p.totalCustomers : 0
  const pl = rangeLabel(prev.start, prev.end), cl = rangeLabel(start, end)
  const complete = daily.filter(r => !r.partial)
  const dowRows = useMemo(() => {
    // whole weeks only (same rule as today's chart), complete days only
    const weeks = Math.floor(complete.length / 7), use = weeks ? complete.slice(-weeks * 7) : []
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], map = {}
    use.forEach(r => { const i = (new Date(r.key).getDay() + 6) % 7; const o = (map[i] ||= { c: 0, rev: 0, ord: 0, n: 0 }); o.c += r.newC; o.rev += r.grossExc; o.ord += r.orders; o.n++ })
    const exc = k.grossSales > 0 && k.grossExcGst > 0 ? k.grossExcGst / k.grossSales : 1
    return names.map((d, i) => { const o = map[i]; return { label: d, customers: o ? Math.round(o.c / o.n) : 0, revenue: o ? Math.round(o.rev / o.n) : 0, orders: o ? Math.round(o.ord / o.n) : 0 } }).map(r => ({ ...r, exc }))
  }, [complete, k])
  // New vs repeat by customers / orders / sales, straight from the daily rows
  const nrData = useMemo(() => {
    const map = {}
    ;(data.daily || []).forEach(r => {
      const key = bucketKey(r.date, gran)
      const o = (map[key] ||= { key, nC: 0, rC: 0, nO: 0, rO: 0, nS: 0, rS: 0, days: 0, pd: 0 })
      o.nC += r.newCustomers || 0; o.rC += r.repeatCustomers || 0; o.nO += r.newOrders || 0; o.rO += r.repeatOrders || 0; o.nS += r.newSales || 0; o.rS += r.repeatSales || r.repeatRevenue || 0; o.days++; if (partial.has(r.date)) o.pd++
    })
    return Object.values(map).sort((a, b) => (a.key < b.key ? -1 : 1)).map(o => ({ ...o, label: gran === 'monthly' ? monthLabel(o.key) : dayLabel(o.key), partial: o.pd === o.days }))
  }, [data, gran, partial])
  const nk = nrMetric === 'customers' ? ['nC', 'rC'] : nrMetric === 'orders' ? ['nO', 'rO'] : ['nS', 'rS']
  const bd = (g) => buildSeries(data, g, partial)
  const sg = spGran || gran
  const spendSeries = bd(sg)
  const cacBand = bd(spGran || gran).filter(r => r.cac > 0)
  const avgCac = cacBand.length ? cacBand.reduce((s, r) => s + r.cac, 0) / cacBand.length : 0
  const std = cacBand.length > 1 ? Math.sqrt(cacBand.reduce((s, r) => s + (r.cac - avgCac) ** 2, 0) / cacBand.length) : 0
  const costly = cacBand.filter(r => r.cac > avgCac + std).length, eff = cacBand.filter(r => r.cac < avgCac - std).length
  const unit = sg === 'daily' ? 'days' : sg === 'weekly' ? 'weeks' : 'months'
  const sparkNew = complete.map(r => r.newC)
  // In-card callouts (computed from the rows already on this page)
  const dowName = { Mon: 'Mon', Tue: 'Tue', Wed: 'Wed', Thu: 'Thu', Fri: 'Fri', Sat: 'Sat', Sun: 'Sun' }
  const dowAct = dowRows.filter(r => r[dow] > 0)
  const dowMean = dowAct.length ? dowAct.reduce((s, r) => s + r[dow], 0) / dowAct.length : 0
  const dowHi = dowAct.length ? dowAct.reduce((a, b) => (b[dow] > a[dow] ? b : a)) : null, dowLo = dowAct.length ? dowAct.reduce((a, b) => (b[dow] < a[dow] ? b : a)) : null
  const dowF = v => (dow === 'revenue' ? fmt(v) : fmtN(v))
  const halfN = Math.floor(complete.length / 2), halfOk = halfN >= R_ACQ.stepMinDaysPerHalf
  const avgOf = (rows, key) => rows.reduce((s, r) => s + (r[key] || 0), 0) / Math.max(1, rows.length)
  const hSpend = halfOk ? chg(avgOf(complete.slice(-halfN), 'spend'), avgOf(complete.slice(0, halfN), 'spend')) : null
  const hSales = halfOk ? chg(avgOf(complete.slice(-halfN), 'gross'), avgOf(complete.slice(0, halfN), 'gross')) : null
  const halfFrom = halfOk ? dayLabel(complete.slice(-halfN)[0].key) : ''
  const halfChip = (label, v) => (v != null && Math.abs(v) >= R_ACQ.cacStepPct ? { label, tone: 'watch', text: `${v < 0 ? 'fell' : 'rose'} ${Math.abs(v).toFixed(0)}% a day from ${halfFrom}` } : null)
  const dowVal = { customers: 'customers', revenue: 'revenue', orders: 'orders' }[dow]
  const dowFmt = dow === 'revenue' ? axisInr : axisNum
  return (
    <>
      <Hero label="New customers" info="Customers whose first-ever order is inside the range (Shopify D2C)." value={fmtN(k.newCustomers)} delta={<Delta cur={k.newCustomers} prev={p.newCustomers} />}
        ctx={`${fmtN(k.returningCustomers)} returning · ${cl} vs ${pl}`} spark={sparkNew} sparkCap={`new customers per day · ${complete.length ? rangeLabel(complete[0].key, complete.at(-1).key) : ''}`}
        split={<SplitBox title={`Buyers · ${cl}`} total={fmtN(k.totalCustomers)} rows={[{ label: 'New', value: k.newCustomers, color: G.g }, { label: 'Returning', value: k.returningCustomers, color: G.g4 }]} />}
        groups={<Group title="Efficiency" n={5}>
          <Tile label="CAC" info="Total spend (incl. offline) ÷ new customers. Lower is better." value={fmtUnit(k.cac)} delta={<Delta cur={k.cac} prev={p.cac} low />} sub="spend ÷ new customers" sel={mode === 'eff'} onClick={() => setMode('eff')} />
          <Tile label="ROAS" info="Gross revenue (ex GST) ÷ total ad spend." value={`${(k.roas || 0).toFixed(2)}x`} delta={<Delta cur={k.roas} prev={p.roas} />} sub="gross ex GST ÷ spend" sel={mode === 'eff'} onClick={() => setMode('eff')} />
          <Tile label="Acquisition rate" info="New customers ÷ all buyers in the period." value={`${(acq * 100).toFixed(1)}%`} delta={<Delta cur={acq * 100} prev={pAcq * 100} pts />} sub="new ÷ total buyers" />
          <Tile label="LTV : CAC" info="LTV (12-month revenue) ÷ CAC; the 3x bar is read on margin." value={ltvCac > 0 ? `${ltvCac.toFixed(2)}x` : '—'} sub={lm != null ? `${lm.toFixed(2)}x on margin` : 'needs LTV data'} />
          <Tile label="Payback" info="Months of customer margin needed to recover CAC, at the fixed margin." value={pb != null ? `${pb.toFixed(1)} mo` : '—'} sub={`at ${paybackMargin().label}`} />
        </Group>}>
        <div className="xu-chartbar"><span>Charting <b>{mode === 'eff' ? 'CAC and ROAS' : 'new customers and gross sales'}</b> · click CAC or ROAS to switch</span><GranSeg value={gran} onChange={g => setGs({ rk, g })} /></div>
        {mode === 'cust'
          ? <><Legend items={[{ name: 'New customers', color: G.g }, { name: 'Gross sales', color: G.l2, type: 'line' }]} /><XChart data={series} bars={[{ key: 'newC', name: 'New customers', color: G.g, valFmt: axisNum }]} lines={[{ key: 'gross', name: 'Gross sales', color: G.l2, axis: 'r' }]} leftFmt={axisNum} rightFmt={axisInr} tipFmt={(v, n) => [n === 'Gross sales' ? fmt(v) : fmtN(v), n]} /></>
          : <><Legend items={[{ name: 'CAC', color: G.g, type: 'line' }, { name: 'ROAS', color: G.l2, type: 'line' }]} /><XChart data={series} lines={[{ key: 'cac', name: 'CAC', color: G.g }, { key: 'roas', name: 'ROAS', color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={v => `${v}x`} tipFmt={(v, n) => [n === 'ROAS' ? `${v}x` : fmt(v), n]} /></>}
      </Hero>
      <Stands lines={stands} sub={`${cl} vs ${pl}`} />
      <IntelActions ctx={ctx} tab="trends" />
      <div className="xu-g2">
        <Card title="New vs returning" sub="customers, orders or sales over time" ctl={<><Seg value={nrMetric} onChange={setNrMetric} options={[['customers', 'Customers'], ['orders', 'Orders'], ['sales', 'Sales']]} /><GranSeg value={gran} onChange={g => setGs({ rk, g })} /></>}>
          <Chips items={k.totalCustomers > 0 ? [{ label: 'New share', tone: 'good', text: `${(acq * 100).toFixed(1)}% of customers` }, p.returningCustomers > 0 ? { label: 'Returning', tone: 'watch', text: `${fmtN(k.returningCustomers)}, ${k.returningCustomers >= p.returningCustomers ? '▲' : '▼'}${Math.abs(chg(k.returningCustomers, p.returningCustomers) || 0).toFixed(1)}%` } : null] : []} />
          <Legend items={[{ name: 'New', color: G.g }, { name: 'Returning', color: G.g3 }]} />
          <XChart data={nrData} stacked values={false} bars={[{ key: nk[0], name: 'New', color: G.g }, { key: nk[1], name: 'Returning', color: G.g3 }]} leftFmt={nrMetric === 'sales' ? axisInr : axisNum} tipFmt={(v, n) => [nrMetric === 'sales' ? fmt(v) : fmtN(v), n]} />
        </Card>
        <Card title="Day of week" sub={dowRows.some(r => r.customers) ? 'average per weekday, whole weeks only' : 'needs at least 7 complete days'} ctl={<Seg value={dow} onChange={setDow} options={[['customers', 'Customers'], ['revenue', 'Revenue'], ['orders', 'Orders']]} />}>
          {dowHi && dowLo && dowHi.label !== dowLo.label && <Chips items={[{ label: 'Peak', tone: 'good', text: `${dowName[dowHi.label]} ${dowF(dowHi[dow])} a day${dowMean > 0 ? ` (${dowHi[dow] >= dowMean ? '+' : ''}${((dowHi[dow] / dowMean - 1) * 100).toFixed(0)}%)` : ''}` }, { label: 'Low', tone: 'watch', text: `${dowName[dowLo.label]} ${dowF(dowLo[dow])}` }]} />}
          {dowRows.some(r => r.customers) ? <XChart data={dowRows} bars={[{ key: dowVal, name: dow === 'revenue' ? 'Avg gross sales ex GST' : dow === 'customers' ? 'Avg new customers' : 'Avg orders', color: G.g, valFmt: dowFmt, max: 56 }]} leftFmt={dowFmt} tipFmt={(v, n) => [dow === 'revenue' ? fmt(v) : fmtN(v), n]} /> : <div className="xu-state">Select at least 7 days to see weekday patterns.</div>}
        </Card>
      </div>
      <Card title="Spend and sales" sub="ad spend bars, one line" ctl={<><Seg value={ssr} onChange={setSsr} options={[['grossSales', 'Gross sales'], ['roas', 'ROAS']]} /><GranSeg value={sg} onChange={setSpGran} /></>}>
        <Chips items={[halfChip('Spend', hSpend), halfChip('Sales', hSales)]} />
        <Legend items={[{ name: 'Ad spend', color: G.g }, { name: ssr === 'roas' ? 'ROAS' : 'Gross sales', color: G.l2, type: 'line' }]} />
        <XChart data={spendSeries} bars={[{ key: 'spend', name: 'Ad spend', color: G.g, max: 30 }]} lines={[ssr === 'roas' ? { key: 'roas', name: 'ROAS', color: G.l2, axis: 'r' } : { key: 'gross', name: 'Gross sales', color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={ssr === 'roas' ? v => `${v}x` : axisInr} tipFmt={(v, n) => [n === 'ROAS' ? `${v}x` : fmt(v), n]} />
      </Card>
      <div className="xu-g2">
        <Card title="Spend and CAC" sub="as spend rises, does CAC improve?">
          <Legend items={[{ name: 'Ad spend', color: G.g }, { name: 'CAC', color: G.l2, type: 'line' }]} />
          <XChart data={spendSeries} bars={[{ key: 'spend', name: 'Ad spend', color: G.g, max: 24 }]} lines={[{ key: 'cac', name: 'CAC', color: G.l2, axis: 'r' }]} leftFmt={axisInr} rightFmt={axisInr} tipFmt={(v, n) => [fmt(v), n]} />
        </Card>
        <Card title="CAC efficiency" sub={`${eff} ${unit} efficient · ${costly} ${unit} costly`}>
          <div className="xu-call">Average CAC <b>{fmtUnit(avgCac)}</b>; efficient below {fmtUnit(Math.max(0, avgCac - std))}, costly above {fmtUnit(avgCac + std)}.</div>
          <Legend items={[{ name: 'CAC', color: G.g, type: 'line' }, { name: 'Average', color: G.g3, type: 'dash' }]} />
          <XChart data={cacBand.map(r => ({ ...r, avg: Math.round(avgCac) }))} lines={[{ key: 'cac', name: 'CAC', color: G.g }, { key: 'avg', name: 'Average CAC', color: G.g3, dash: true }]} leftFmt={axisInr} dots={false} rightPad={18} tipFmt={(v, n) => [fmt(v), n]} />
        </Card>
      </div>
    </>
  )
}

export function Retention({ ctx }) {
  const { data, k, p, end } = ctx
  const [mode, setMode] = useState('customer')
  const [disp, setDisp] = useState('pct')
  const [lim, setLim] = useState(12)
  const cm = useMemo(() => cohortModel(data.cohort, mode, end), [data.cohort, mode, end])
  const stands = useMemo(() => insightsFor('cohort', ctx), [ctx])
  const inactRow = (data.inactivity || []).find(r => String(r.bucket || '').includes('90'))
  const lost90 = inactRow?.customers || 0
  const inactTotal = (data.inactivity || []).reduce((s, r) => s + (r.customers || 0), 0)
  const avgOrd = k.totalCustomers > 0 ? k.totalOrders / k.totalCustomers : 0, pAvgOrd = p.totalCustomers > 0 ? (p.totalOrders || 0) / p.totalCustomers : 0
  const below2 = cm.curve.find(d => d.pct > 0 && d.pct < 2)
  const complete = cm.quality.filter(q => q.complete && q.size >= 1000)
  const latest = complete.at(-1)
  const avg12 = (() => { const b = complete.slice(0, -1).slice(-12); const num = b.reduce((s, q) => s + (cm.map[q.cohort]?.[1]?.customers || 0), 0), den = b.reduce((s, q) => s + q.size, 0); return den ? num / den * 100 : null })()
  const asOf = end ? dayLabel(end) : 'the end date'
  const maxM = Math.min(lim, cm.maxIdx)
  const rows = cm.months.filter(c => (cm.base0[c] || 0) > 0).slice(-lim)   // latest `lim` cohorts (default 12); the same number caps the months across
  return (
    <>
      <Hero label="Average M1 retention" info="Share of each cohort that ordered again in the month after its first order, weighted by cohort size. Higher half vs lower half of cohorts for the change." value={`${cm.avgM1.toFixed(1)}%`} delta={<Delta cur={cm.avgM1} prev={cm.prevM1} pts />}
        ctx={`weighted by cohort size · ${cm.months.length} cohorts since ${monthLabel(cm.months[0])}`}
        split={latest ? <SplitBox title={`Latest complete cohort · ${monthLabel(latest.cohort)}`} total={fmtN(latest.size)} rows={[{ label: 'Month 1', value: latest.m1, color: G.g, text: `${latest.m1.toFixed(1)}%` }, { label: '12-cohort average', value: avg12 || 0, color: G.g4, text: avg12 != null ? `${avg12.toFixed(1)}%` : '—' }]} /> : null}
        groups={<Group title="Retention and inactivity" n={4}>
          <Tile label="Avg M6 retention" info="Share of each cohort ordering again in month 6, weighted by cohort size." value={`${cm.avgM6.toFixed(1)}%`} delta={<Delta cur={cm.avgM6} prev={cm.prevM6} pts />} sub="weighted by cohort size" />
          <Tile label="Inactive 90+" info={`D2C customers whose last order is more than 90 days before ${asOf}.`} value={fmtN(lost90)} sub={inactTotal ? `${(lost90 / inactTotal * 100).toFixed(0)}% of the base` : ''} />
          <Tile label="Avg orders / customer" info="Orders ÷ customers in the selected period." value={avgOrd > 0 ? avgOrd.toFixed(2) : '—'} delta={<Delta cur={avgOrd} prev={pAvgOrd} />} sub="selected period" />
          <Tile label="Drops below 2%" info="First month at which the blended retention curve falls under 2%." value={below2 ? below2.m : '—'} sub={below2 ? `${below2.pct.toFixed(1)}% retained` : 'stays above 2%'} />
        </Group>} />
      <Stands lines={stands} sub={`cohorts to ${asOf}`} />
      <IntelActions ctx={ctx} tab="cohort" />
      <Card title="Blended retention curve" sub="all cohorts, weighted by size · M0 left out" info="Out of all cohorts combined, what % of customers came back in each month after their first purchase?" ctl={<Seg value={mode} onChange={setMode} options={[['customer', 'Customers'], ['sales', 'Sales']]} />}>
        <XChart data={cm.curve.map(c => ({ ...c, label: c.m }))} bars={[{ key: 'pct', name: 'Avg retention %', color: G.g, max: 22 }]} leftFmt={v => `${v}%`} tipFmt={(v, n) => [`${(+v).toFixed(1)}%`, n]} values={false} height={230} />
      </Card>
      <div className="xu-g2">
        <Card title="Cohort quality" sub="M1 retention per cohort" info="For each month's batch of new customers, what % came back in Month 1? Faded = cohort not yet complete.">
          <XChart data={cm.quality.map(q => ({ ...q, partial: !q.complete }))} lines={[{ key: 'm1', name: 'M1 retention %', color: G.g }]} leftFmt={v => `${v}%`} tipFmt={(v, n) => [`${(+v).toFixed(1)}%`, n]} height={220} />
        </Card>
        <Card title="Cohort size vs retention" sub="bars = size, line = M1 %" info="As monthly new-customer volume grew, did M1 retention go up or down?">
          <Legend items={[{ name: 'Cohort size', color: G.g4 }, { name: 'M1 retention %', color: G.g, type: 'line' }]} />
          <XChart data={cm.quality.map(q => ({ ...q, partial: !q.complete }))} bars={[{ key: 'size', name: 'Cohort size', color: G.g4 }]} lines={[{ key: 'm1', name: 'M1 retention %', color: G.g, axis: 'r' }]} leftFmt={axisNum} rightFmt={v => `${v}%`} tipFmt={(v, n) => [n === 'Cohort size' ? fmtN(v) : `${(+v).toFixed(1)}%`, n]} height={200} />
        </Card>
      </div>
      <Card title="Cohort heatmap" sub="share of each cohort that ordered again" ctl={<><Seg value={mode} onChange={setMode} options={[['customer', 'Customers'], ['sales', 'Sales']]} /><Seg value={disp} onChange={setDisp} options={[['pct', '%'], ['count', 'Count']]} /><Seg value={lim} onChange={setLim} options={[[6, '6'], [12, '12'], [24, '24'], [36, '36']]} label="Cohorts shown" /></>}>
        <div style={{ overflowX: 'auto' }}>
          <table className="xu-hm">
            <thead><tr><th className="lbl">Cohort</th><th>Size</th>{Array.from({ length: maxM + 1 }, (_, i) => <th key={i}>M{i}</th>)}</tr></thead>
            <tbody>
              {rows.map(c => {
                const base = cm.baseOf(c)
                return (
                  <tr key={c} className={cm.isComplete(c) ? '' : 'xu-fade'}>
                    <td className="lbl">{monthLabel(c)}{!cm.isComplete(c) && <span className="xu-mu" title="Month 1 has not finished"> · open</span>}</td>
                    <td>{fmtN(cm.base0[c] || 0)}</td>
                    {Array.from({ length: maxM + 1 }, (_, idx) => {
                      const r = cm.map[c]?.[idx]
                      if (!r) return <td key={idx} />
                      const raw = cm.valOf(r), pv = base > 0 ? raw / base * 100 : 0
                      const bg = idx === 0 ? '#f1f4f2' : `rgba(31,90,61,${(Math.min(pv / cm.heatCeil, 1) * 0.85 + 0.05).toFixed(2)})`
                      const dark = idx > 0 && pv / cm.heatCeil > 0.55
                      return <td key={idx} style={{ background: bg, color: dark ? '#fff' : idx === 0 ? '#8a948f' : '#18221d' }}>{disp === 'pct' ? `${pv.toFixed(1)}%` : mode === 'customer' ? fmtN(raw) : fmt(raw)}</td>
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
