import { useMemo, useState } from 'react'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { C } from '../utils.js'
import { monthLabel, basisOf, packBasisLabel, inr } from './productCostViews.js'
import { pctTxt, total, fmtDate } from './productCostFmt.js'
import { ShipmentDetail } from './ProductCostDetail.jsx'
import { usePcPage } from './usePcPage.js'
import { Row, PcCard, Drawer, FilterRow, KpiStrip, Attention, SkuExplorer, GapsGrid, Tag, PcFrame, Waiting, Legend } from './pcParts.jsx'

// P&L → Product Cost Analysis → Import (layout per docs/PRODUCT_COST_REDESIGN_PROMPT.md §4). Landed cost per SKU from
// the import ledger: each Import of Goods invoice is a shipment, charge vouchers are linked to it (L1 same date, L2
// nearest 0–7 days, L3 before April); COGS = landed + packaging + band % × (goods + packaging). Display only.
const STATUS = { complete: ['green', 'Complete'], pending: ['amber', 'Charges pending'], flagged: ['red', 'Flagged'] }

export default function ImportView({ range, onEnd, tab, onSub }) {
  const p = usePcPage('import', range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [ship, setShip] = useState(null)
  const [recon, setRecon] = useState(false)
  const [shipN, setShipN] = useState(12)
  const subRows = useMemo(() => (d ? d.bySub.slice(0, 12) : []), [d])
  if (loading && !d) return <Waiting tab={tab} onSub={onSub} text="Calculating import landed costs… (first load takes about 15 seconds)" />
  if (error && !d) return <Waiting tab={tab} onSub={onSub} text={`Couldn't load the Import view: ${error}`} error />
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const lbm = new Map(d.landedByMonth.map(x => [x.m, x]))
  const cur = lbm.get(d.endMonth) || {}
  const prevM = d.landedByMonth[d.landedByMonth.findIndex(x => x.m === d.endMonth) - 1]
  const ratio = (a, b) => (a != null && b ? a / b : null)
  const ser = f => d.landedByMonth.filter(x => x.m <= d.endMonth).slice(-6).map(f)
  const dl = (a, b) => (endPartial || a == null || b == null || !b ? null : (a - b) / b)
  const pts = (a, b) => (endPartial || a == null || b == null ? null : a - b)
  const j = d.journals || {}
  const tiles = [
    { label: `Goods spend · ${monthLabel(d.endMonth)}`, value: total(cur.goods), delta: dl(cur.goods, prevM?.goods), neutral: true, spark: ser(x => x.goods), sub: `${cur.shipments || 0} shipments · $ × invoice rate`, partial: endPartial ? 'partial month' : null },
    { label: 'Landed ÷ goods', value: ratio(cur.landed, cur.goods) ? `${ratio(cur.landed, cur.goods).toFixed(3)}×` : '—', delta: dl(ratio(cur.landed, cur.goods), ratio(prevM?.landed, prevM?.goods)), invert: true, spark: ser(x => ratio(x.landed, x.goods)), sub: 'Goods + duty + freight + CHA' },
    { label: 'Duty % of goods', value: pctTxt(ratio(cur.duty, cur.goods)), delta: pts(ratio(cur.duty, cur.goods), ratio(prevM?.duty, prevM?.goods)), deltaPts: true, invert: true, spark: ser(x => ratio(x.duty, x.goods)), sub: 'CD + SWS + CAIDC + Cess' },
    { label: 'Freight + CHA % of goods', value: pctTxt(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods)), delta: pts(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods), ratio((prevM?.freight || 0) + (prevM?.cha || 0), prevM?.goods)), deltaPts: true, invert: true, spark: ser(x => ratio(x.freight + x.cha, x.goods)), sub: j.included ? 'Includes forwarder Journals' : 'Journals excluded' },
    { label: 'Shipments pending charges', value: (cur.pending || 0).toLocaleString('en-IN'), spark: ser(x => x.pending), sub: `of ${cur.shipments || 0} in ${monthLabel(d.endMonth)} · cost provisional`, onClick: () => { const c = (d.gapCards || []).find(x => x.key === 'pending'); if (c) p.openGap(c) } },
    { label: 'Shipments with flagged links', value: (cur.flagged || 0).toLocaleString('en-IN'), spark: ser(x => x.flagged), sub: `charge > ${Math.round(d.settings.flagPct * 100)}% of goods · ${d.gapCounts?.flagged || 0} links in all months`, onClick: () => { const c = (d.gapCards || []).find(x => x.key === 'flagged'); if (c) p.openGap(c) } },
  ]

  const cards = d.gapCards || []
  const card = key => cards.find(c => c.key === key)
  // Needs attention: the same end month as the KPI tiles; anything over another period says so.
  const endM = monthLabel(d.endMonth), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const pendEnd = d.shipments.filter(s => s.date.slice(0, 7) === d.endMonth && s.status === 'pending')
  const att = []
  const pend = card('pending')
  if (cur.pending) att.push({ key: 'pend', tone: 'amber', text: <>{cur.pending} of {cur.shipments} shipments have no duty linked yet (cost provisional)</>, scope: endM, value: total(pendEnd.reduce((a, s) => a + s.goods, 0)), onClick: pend ? () => p.openGap(pend) : undefined })
  const fl = card('flagged')
  if (cur.flagged) att.push({ key: 'flag', tone: 'amber', text: <>{cur.flagged} shipments have a charge over {Math.round(d.settings.flagPct * 100)}% of their goods</>, scope: endM, value: '', onClick: fl ? () => p.openGap(fl) : undefined })
  const fx = (d.fxMonthly || []).find(x => x.m === d.endMonth)
  if (fx && fx.impact != null && !endPartial) att.push({ key: 'fx', tone: fx.impact > 0 ? 'red' : undefined, text: <>Exchange rate {fx.roe?.toFixed(2)} vs {fx.prevRoe?.toFixed(2)} the month before, on ${Math.round(fx.usd).toLocaleString('en-IN')}</>, scope: endM, value: `${fx.impact > 0 ? '+' : '−'}${total(Math.abs(fx.impact))}` })
  const un = card('unallocated'); if (un) att.push({ key: 'un', tone: 'amber', text: <>Charges not linked to any shipment ({un.count} lines)</>, scope: 'all uploaded months', value: total(un.value), onClick: () => p.openGap(un) })
  const zd = card('zeroDuty'); if (zd) att.push({ key: 'zd', text: <>{zd.count} SKUs carry no duty: confirm exemption</>, scope: rangeL, value: total(zd.value), onClick: () => p.openGap(zd) })
  const um = card('unmappedImport'); if (um) att.push({ key: 'um', text: <>{um.count} import names not mapped to a SKU (left out of COGS)</>, scope: 'all uploaded months', value: total(um.value), onClick: () => p.openGap(um) })

  const sheetRow = (r, sk) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Name: s.name, Category: s.cat, 'Sub-category': s.sub, Month: r.m, Qty: r.qty, 'Goods rate': r.rate, 'Duty / unit': r.duty, 'Freight / unit': r.frt, 'CHA / unit': r.cha, 'Landed rate': r.landed,
      Packaging: r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null,
      Basis: basisOf(r).label, 'Packaging basis': packBasisLabel(r.pb), Status: r.prov ? 'Provisional: charges pending' : 'Final', Shipments: r.nsh, 'Main vendor': r.vendor }
  }
  const linked = d.linking.filter(l => l.part !== 'goods')
  const up = linked.reduce((a, l) => a + l.uploaded, 0)
  const sumR = k => linked.reduce((a, l) => a + (l[k] || 0), 0)
  const reconOk = d.linking.every(l => Math.abs(l.check) < 0.01)
  const reconCard = (
    <button key="recon" type="button" onClick={() => setRecon(true)} style={{ textAlign: 'left', background: C.card, border: `1px solid ${C.border}`, borderRadius: C.r.md, boxShadow: C.sh1, padding: '12px 14px', cursor: 'pointer', fontFamily: 'var(--font)', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 104 }}>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.t1 }}>Linking and reconciliation</span>
      <span style={{ fontSize: 15, fontWeight: 600, color: reconOk ? C.green.tx : C.red.tx }}>{reconOk ? 'Reconciled to Tally ✓' : 'Not reconciled ✕'}</span>
      <span style={{ fontSize: 12, color: C.t2 }}>Linked L1 {pctTxt(sumR('L1') / up)} · L2 {pctTxt(sumR('L2') / up)} · L3 {pctTxt(sumR('L3') / up)} · unallocated {total(sumR('unallocated'))}</span>
    </button>
  )
  const td = { fontSize: 12.5, padding: '6px 6px', borderBottom: `1px solid ${C.border}`, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const th = { ...td, fontSize: 11.5, fontWeight: 700, color: C.t3, position: 'sticky', top: 0, background: C.card }
  return (
    <PcFrame tab={tab} onSub={onSub} p={p} extraDrawer={<>
      <Drawer open={!!ship} onClose={() => setShip(null)} title={ship ? `${ship.voucher}` : ''} sub={ship ? `Shipment of ${fmtDate(ship.date)}` : ''}>{ship && <ShipmentDetail id={ship.id} base={{ startMonth: d.startMonth, endMonth: d.endMonth }} />}</Drawer>
      <Drawer open={recon} onClose={() => setRecon(false)} title="Linking quality and reconciliation" sub="Every uploaded row: ₹ linked by rule + unallocated = uploaded, to the paisa">
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>{['Ledger', 'Uploaded ₹', 'Linked L1 · L2 · L3', 'Unallocated', 'Check'].map((h, i) => <th key={h} style={{ ...th, whiteSpace: 'normal', textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
          <tbody>{d.linking.map(l => <tr key={l.ledger}>
            <td style={{ ...td, whiteSpace: 'normal' }}>{l.ledger}<div style={{ fontSize: 12, color: C.t3 }}>{l.part === 'goods' ? `${l.vouchers} shipments` : `vouchers ${l.nL1} / ${l.nL2} / ${l.nL3} / none ${l.nNone}`}</div></td>
            <td style={{ ...td, textAlign: 'right' }}>{inr(l.uploaded)}</td>
            <td style={{ ...td, textAlign: 'right', whiteSpace: 'normal' }}>{l.part === 'goods' ? '—' : <>{total(l.L1)}<div style={{ fontSize: 12, color: C.t3 }}>{total(l.L2)} · {total(l.L3)}</div></>}</td>
            <td style={{ ...td, textAlign: 'right' }}>{total(l.unallocated)}</td>
            <td style={{ ...td, textAlign: 'right', color: Math.abs(l.check) < 0.01 ? C.green.tx : C.red.tx }}>{Math.abs(l.check) < 0.01 ? '✓ 0.00' : l.check}</td></tr>)}</tbody>
        </table>
        <div style={{ fontSize: 12, color: C.t3, marginTop: 10 }}>{j.included ? 'Includes forwarder Journals (CHA / Freight booked as Journal vouchers).' : `Journals excluded: freight ${total(j.freight)}, CHA ${total(j.cha)}.`}</div>
      </Drawer>
    </>}>
      <FilterRow f={p.f} setFilter={p.setFilter} cats={p.cats} subs={p.subs} vendors={p.vendors} right={<span style={{ fontSize: 12, color: C.t3 }}>{j.included ? 'Includes forwarder Journals' : 'Journals excluded'}{loading ? ' · refreshing…' : ''}</span>} />
      <KpiStrip tiles={tiles} />
      <Row cols="minmax(0,2fr) minmax(0,1fr)" height={330}>
        <PcCard title="Landed cost by month" note="By goods date · charges sit in the month of their goods">
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <Legend items={[['goods', 'Goods', C.acc], ['duty', 'Duty', C.blue.bd], ['freight', 'Freight', C.amber.bd], ['cha', 'CHA', C.acs]]} />
            <div style={{ flex: 1, minHeight: 0 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.landedByMonth.map(x => ({ ...x, label: `${monthLabel(x.m)}${cov(x.m).partial ? '*' : ''}` }))} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                  <CartesianGrid vertical={false} stroke={C.border} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.t3 }} />
                  <YAxis tick={{ fontSize: 12, fill: C.t3 }} width={54} tickFormatter={v => `${(v / 1e7).toFixed(1)} Cr`} />
                  <Tooltip formatter={(v, n) => [total(v), n]} />
                  <Bar dataKey="goods" name="Goods" stackId="s" fill={C.acc} isAnimationActive={false} />
                  <Bar dataKey="duty" name="Duty" stackId="s" fill={C.blue.bd} isAnimationActive={false} />
                  <Bar dataKey="freight" name="Freight" stackId="s" fill={C.amber.bd} isAnimationActive={false} />
                  <Bar dataKey="cha" name="CHA" stackId="s" fill={C.acs} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </PcCard>
        <Attention items={att} />
      </Row>
      <SkuExplorer id="pc-skus" source="import" rows={monthRows} skus={skus} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: { ...r, fc: (r.frt || 0) + (r.cha || 0) } })} exporting={p.exporting} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        onExport={() => p.exportAll(sheetRow, `import_cost_${d.startMonth}_${d.endMonth}`)} />
      <Row height={430}>
        <PcCard title="Shipments" note={`${d.shipments.length} invoices · click for linked vouchers`}>
          <div style={{ overflow: 'auto', height: '100%' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['Date', 'Invoice · vendor', 'Goods', 'Landed ÷ goods', 'Status'].map((h, i) => <th key={h} style={{ ...th, textAlign: i > 1 && i < 4 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
              <tbody>
                {d.shipments.slice(0, shipN).map(s => <tr key={s.id} onClick={() => setShip(s)} style={{ cursor: 'pointer' }}>
                  <td style={td}>{fmtDate(s.date)}</td>
                  <td style={{ ...td, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}><b>{s.voucher}</b><div style={{ fontSize: 12, color: C.t3, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.vendor}</div></td>
                  <td style={{ ...td, textAlign: 'right' }}>{total(s.goods)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{s.mult ? `${s.mult.toFixed(3)}×` : '—'}</td>
                  <td style={td}><Tag tone={STATUS[s.status][0]}>{STATUS[s.status][1]}</Tag></td>
                </tr>)}
              </tbody>
            </table>
            {d.shipments.length > shipN && <button type="button" onClick={() => setShipN(n => n + 25)} style={{ marginTop: 8, fontSize: 12.5, border: 'none', background: 'none', color: C.acc, cursor: 'pointer', textDecoration: 'underline' }}>Show {Math.min(25, d.shipments.length - shipN)} more</button>}
          </div>
        </PcCard>
        <PcCard title="Duty and charges by sub-category" note={`${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)}`}>
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 8 }}>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr>{['Sub-category', 'Goods', 'Duty %', 'Freight + CHA %', 'Landed ÷ goods'].map((h, i) => <th key={h} style={{ ...th, textAlign: i ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                <tbody>{subRows.map(x => <tr key={x.sub}><td style={{ ...td, maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis' }} title={x.sub}>{x.sub}</td><td style={{ ...td, textAlign: 'right' }}>{total(x.goods)}</td><td style={{ ...td, textAlign: 'right' }}>{pctTxt(x.dutyPct)}</td><td style={{ ...td, textAlign: 'right' }}>{pctTxt(x.fcPct)}</td><td style={{ ...td, textAlign: 'right' }}>{x.mult ? `${x.mult.toFixed(3)}×` : '—'}</td></tr>)}</tbody>
              </table>
            </div>
            <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: C.t2 }}>Exchange rate (₹ per $, monthly average){fx?.impactPct != null ? <span style={{ fontWeight: 400, color: C.t3 }}> · {monthLabel(d.endMonth)} {fx.impactPct > 0 ? '+' : ''}{(fx.impactPct * 100).toFixed(1)}% vs last month</span> : ''}</div>
              <div style={{ height: 90 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={(d.fxMonthly || []).filter(x => x.roe).map(x => ({ ...x, label: monthLabel(x.m) }))} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.t3 }} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: C.t3 }} width={40} />
                    <Tooltip formatter={v => Number(v).toFixed(2)} />
                    <Line dataKey="roe" name="₹ / $" stroke={C.acc} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </PcCard>
      </Row>
      <GapsGrid cards={cards} onOpen={p.openGap} extra={reconCard} />
    </PcFrame>
  )
}
