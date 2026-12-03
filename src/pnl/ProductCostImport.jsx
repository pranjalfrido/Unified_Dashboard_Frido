import { useEffect, useMemo, useRef, useState } from 'react'
import { C } from '../utils.js'
import { monthLabel, basisOf, packBasisLabel, inr, asList } from './productCostViews.js'
import { pctTxt, total, fmtDate, signedPct } from './productCostFmt.js'
import { ShipmentDetail } from './ProductCostDetail.jsx'
import { usePcPage } from './usePcPage.js'
import { TK, NUM, ptsTxt, toneOf } from './pcDefs.jsx'
import { Drawer } from './pcParts.jsx'
import { DeskFrame, DeskMessage, DeskSkeleton, DCard, DRow, DLegend, KpiTiles, StackBars, AttentionCard, SkuTable, MovementList, ImportVendors, DataHealth, ListRow, ProgList } from './pcDesk.jsx'

// P&L → Product Cost Analysis → Import (layout per docs/PRODUCT_COST_UI_PROMPT.md, same skeleton as Overall). Landed cost
// per SKU from the import ledger: each Import of Goods invoice is a shipment, charge vouchers are linked to it (L1 same
// date, L2 nearest 0–7 days, L3 before April); COGS = landed + packaging + band % × (goods + packaging). Display only.
const STATUS = { complete: [TK.green, TK.greenBg, 'Complete'], pending: [TK.amberInk, TK.amberBg, 'Charges pending'], flagged: [TK.red, TK.redBg, 'Flagged'] }
const mon3 = m => monthLabel(m).split(' ')[0]
const allLink = { fontFamily: TK.text, fontWeight: 600, fontSize: 12, border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0, alignSelf: 'flex-start', marginTop: 8 }

export default function ImportView({ range, onEnd, tab, onSub, counts, onInfo }) {
  const p = usePcPage('import', range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [ship, setShip] = useState(null)
  const [recon, setRecon] = useState(false)
  const [allShip, setAllShip] = useState(false)
  const exportRef = useRef(null) // the SKU table's current view → Excel
  const nEnd = useMemo(() => (d ? new Set(d.rows.filter(r => r.m === d.endMonth).map(r => r.k)).size : null), [d])
  useEffect(() => { if (d) onInfo?.('import', nEnd, d.loadedAt) }, [d, nEnd, onInfo])
  // Filters (second bar) apply to the whole tab. Shipments: kept when one of their SKUs passes (vendor: the shipment's).
  // Landed by month and the KPI tiles: from every month's filtered rows (qty × goods rate / duty / freight / CHA /
  // landed per unit); goods not mapped to a SKU drop out.
  const ships = useMemo(() => (!d ? [] : p.filtered ? d.shipments.filter(s => (s.skus || []).some(k => p.keepSku(k, () => [s.vendor]))) : d.shipments), [d, p])
  const fRows = p.filtered ? p.everyRows || p.rowsAll : null
  const lbmList = useMemo(() => {
    if (!d) return []
    if (!fRows) return d.landedByMonth
    return d.range.map(m => {
      const at = fRows.filter(r => r.m === m), sm = ships.filter(s => s.date.slice(0, 7) === m)
      const t = f => at.reduce((a, r) => a + (r.qty || 0) * (f(r) || 0), 0)
      const goods = t(r => r.rate)
      return { m, goods, mappedGoods: goods, unmappedGoods: 0, duty: t(r => r.duty), freight: t(r => r.frt), cha: t(r => r.cha), landed: t(r => r.landed), shipments: sm.length, pending: sm.filter(s => s.status === 'pending').length, flagged: sm.filter(s => s.status === 'flagged').length }
    })
  }, [d, fRows, ships])
  if (loading && !d) return <DeskSkeleton tab={tab} onSub={onSub} counts={counts} />
  if (error && !d) return <DeskMessage tab={tab} onSub={onSub} counts={counts} text={`Couldn't load the Import view: ${error}`} error />
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const lbm = new Map(lbmList.map(x => [x.m, x]))
  const cur = lbm.get(d.endMonth) || {}
  const prevM = lbmList[lbmList.findIndex(x => x.m === d.endMonth) - 1]
  const ratio = (a, b) => (a != null && b ? a / b : null)
  const ser = f => lbmList.filter(x => x.m <= d.endMonth).slice(-7).map(f)
  const dl = (a, b) => (endPartial || a == null || b == null || !b ? null : (a - b) / b)
  const pts = (a, b) => (endPartial || a == null || b == null ? null : a - b)
  const j = d.journals || {}
  const lgD = dl(ratio(cur.landed, cur.goods), ratio(prevM?.landed, prevM?.goods))
  const dutyD = pts(ratio(cur.duty, cur.goods), ratio(prevM?.duty, prevM?.goods))
  const fcD = pts(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods), ratio((prevM?.freight || 0) + (prevM?.cha || 0), prevM?.goods))
  const goodsD = dl(cur.goods, prevM?.goods)
  const card = key => (d.gapCards || []).find(c => c.key === key)
  const tiles = [
    { label: `Goods spend · ${mon3(d.endMonth)}`, value: total(cur.goods), delta: goodsD == null ? null : signedPct(goodsD), tone: 'neutral', spark: ser(x => x.goods), sub: `${cur.shipments || 0} shipments in ${mon3(d.endMonth)}`, partial: endPartial ? 'Partial month' : null },
    { label: 'Landed ÷ goods', value: ratio(cur.landed, cur.goods) ? `${ratio(cur.landed, cur.goods).toFixed(3)}×` : '—', delta: lgD == null ? null : signedPct(lgD), tone: toneOf(lgD, { invert: true }), spark: ser(x => ratio(x.landed, x.goods)), sub: 'Incl. duty, freight, CHA' },
    { label: 'Duty %', value: pctTxt(ratio(cur.duty, cur.goods)), delta: dutyD == null ? null : ptsTxt(dutyD), tone: toneOf(dutyD, { invert: true }), spark: ser(x => ratio(x.duty, x.goods)), sub: 'All duties, of goods', title: 'Customs duty + SWS + CAIDC + Cess, as a share of goods' },
    { label: 'Freight + CHA %', value: pctTxt(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods)), delta: fcD == null ? null : ptsTxt(fcD), tone: toneOf(fcD, { invert: true }), spark: ser(x => ratio(x.freight + x.cha, x.goods)), sub: j.included ? 'Incl. forwarder Journals' : 'Journals excluded' },
    { label: 'Shipments pending', value: (cur.pending || 0).toLocaleString('en-IN'), spark: ser(x => x.pending), sub: `of ${cur.shipments || 0} · cost provisional`, onClick: () => { const c = card('pending'); if (c) p.openGap(c) } },
    { label: 'Flagged shipments', value: (cur.flagged || 0).toLocaleString('en-IN'), spark: ser(x => x.flagged), sub: `A charge > ${Math.round(d.settings.flagPct * 100)}% of goods`, title: `Shipments in ${monthLabel(d.endMonth)} with a linked charge over ${Math.round(d.settings.flagPct * 100)}% of their goods. All uploaded months: ${d.gapCounts?.flagged || 0} such links (Data health).`, onClick: () => { const c = card('flagged'); if (c) p.openGap(c) } },
  ]

  // Needs attention: the same end month as the KPI tiles; anything over another period says so.
  const endM = monthLabel(d.endMonth), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const pendEnd = ships.filter(s => s.date.slice(0, 7) === d.endMonth && s.status === 'pending')
  const att = []
  const pend = card('pending')
  if (cur.pending) att.push({ key: 'pend', tone: 'amber', text: `${cur.pending} of ${cur.shipments} shipments have no duty linked yet`, sub: `Cost provisional until linked · ${endM}`, value: total(pendEnd.reduce((a, s) => a + s.goods, 0)), onClick: pend ? () => p.openGap(pend) : undefined })
  const fl = card('flagged')
  if (cur.flagged) att.push({ key: 'flag', tone: 'amber', text: `${cur.flagged} shipments have a charge over ${Math.round(d.settings.flagPct * 100)}% of their goods`, sub: `Check the linked vouchers · ${endM}`, value: '', onClick: fl ? () => p.openGap(fl) : undefined })
  const fx = (d.fxMonthly || []).find(x => x.m === d.endMonth)
  if (fx && fx.impact != null && !endPartial) att.push({ key: 'fx', tone: fx.impact > 0 ? 'red' : 'green', text: `Exchange rate ${fx.roe?.toFixed(2)} vs ${fx.prevRoe?.toFixed(2)} the month before`, sub: `On $${Math.round(fx.usd).toLocaleString('en-IN')} of goods · ${endM}`, value: `${fx.impact > 0 ? '+' : '−'}${total(Math.abs(fx.impact))}` })
  const un = card('unallocated'); if (un) att.push({ key: 'un', tone: 'amber', text: 'Charges not linked to any shipment', sub: `${un.count} lines · all uploaded months`, value: total(un.value), onClick: () => p.openGap(un) })
  const zd = card('zeroDuty'); if (zd) att.push({ key: 'zd', text: `${zd.count} SKUs carry no duty: confirm exemption`, sub: rangeL, value: total(zd.value), onClick: () => p.openGap(zd) })
  const um = card('unmappedImport'); if (um) att.push({ key: 'um', text: `${um.count} import names not mapped to a SKU`, sub: 'Left out of COGS · all uploaded months', value: total(um.value), onClick: () => p.openGap(um) })

  const sheetRow = (r, sk) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Category: s.cat, 'Sub-category': s.sub, Month: r.m, Qty: r.qty, 'Goods rate': r.rate, 'Duty / unit': r.duty, 'Freight / unit': r.frt, 'CHA / unit': r.cha, 'Landed rate': r.landed,
      Packaging: r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null,
      Basis: basisOf(r).label, 'Packaging basis': packBasisLabel(r.pb), Status: r.prov ? 'Provisional: charges pending' : 'Final', Shipments: r.nsh, 'Main vendor': r.vendor }
  }
  const linked = d.linking.filter(l => l.part !== 'goods')
  const up = linked.reduce((a, l) => a + l.uploaded, 0)
  const sumR = k => linked.reduce((a, l) => a + (l[k] || 0), 0)
  const reconOk = d.linking.every(l => Math.abs(l.check) < 0.01)
  const reconCard = { key: 'recon', title: 'Linking and reconciliation', big: reconOk ? 'Reconciled to Tally ✓' : 'Not reconciled ✕', bigColor: reconOk ? TK.good : TK.red, small: '', scope: `L1 ${pctTxt(sumR('L1') / up)} · L2 ${pctTxt(sumR('L2') / up)} · L3 ${pctTxt(sumR('L3') / up)} · unallocated ${total(sumR('unallocated'))}`, fix: 'Accounts', onOpen: () => setRecon(true) }
  const cards = p.gapCardsOf(d.gapCards || [])
  const atStake = cards.filter(c => ['unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)

  const label = m => `${monthLabel(m)}${cov(m).partial ? '*' : ''}`
  const landedRows = lbmList.map(x => ({ key: x.m, label: label(x.m), parts: [
    ['Goods', x.mappedGoods ?? x.goods ?? 0, TK.green], ['Duty', x.duty || 0, TK.green2], ['Freight', x.freight || 0, TK.green3], ['CHA', x.cha || 0, TK.green4], ['Goods not mapped to a SKU', x.unmappedGoods || 0, TK.beige],
  ] }))
  const statusChip = s => { const x = STATUS[s.status] || STATUS.complete; return <span style={{ fontSize: 11.5, fontWeight: 600, color: x[0], background: x[1], borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{x[2]}</span> }
  const shipLine = s => <ListRow key={s.id} title={`${s.voucher} · ${s.vendor}`} titleAttr={`${s.voucher} · ${s.vendor}`} sub={`${fmtDate(s.date)} · landed ÷ goods ${s.mult ? `${s.mult.toFixed(3)}×` : '—'}`} mid={statusChip(s)} value={total(s.goods)} onClick={() => { setAllShip(false); setShip(s) }} />
  const q = (p.f.search || '').trim().toLowerCase()
  const subRows = (d.bySub || []).filter(x => x.sub && !x.sub.startsWith('(')) // '(unmapped names)' is in Data health
    .filter(x => (!asList(p.f.category).length || asList(p.f.category).includes(x.cat)) && (!asList(p.f.sub).length || asList(p.f.sub).includes(x.sub)) && (!q || `${x.sub} ${x.cat}`.toLowerCase().includes(q)))
  const vendors = (d.vendors || []).filter(v => !asList(p.f.vendor).length || asList(p.f.vendor).includes(v.vendor))
  const vendLine = v => <ListRow key={v.vendor} title={v.vendor} sub={`${v.shipments} shipments · ${v.skus} SKUs · last ${fmtDate(v.lastDate)}`} mid={<span style={{ ...NUM, fontSize: 12.5, color: TK.ink2, whiteSpace: 'nowrap' }}>goods {total(v.goods)}</span>} value={total(v.landed)} />
  const td = { fontSize: 12.5, padding: '6px 6px', borderBottom: `1px solid ${C.border}`, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const th = { ...td, fontSize: 11.5, fontWeight: 700, color: C.t3, position: 'sticky', top: 0, background: C.card }
  return (
    <DeskFrame tab={tab} onSub={onSub} counts={counts} p={p} onExport={() => exportRef.current?.()} extraDrawer={<>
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
      <Drawer open={allShip} onClose={() => setAllShip(false)} title="Shipments" sub={`${ships.length} Import of Goods invoices · ${rangeL}`}><ProgList className="pc-list-all" items={ships} render={shipLine} maxHeight="calc(100vh - 170px)" resetKey="ships" /></Drawer>
    </>}>
      <KpiTiles tiles={tiles} />
      <DRow cols="minmax(0, 2fr) minmax(0, 1fr)" className="pc-row2">
        <DCard title="Landed cost by month" note={`₹ Cr, by goods date · charges sit in the month of their goods · ${j.included ? 'includes forwarder Journals' : 'Journals excluded'}${fRows ? ` · filtered, SKU-mapped goods only${p.everyRows ? '' : ' · loading every month…'}` : ''}${loading ? ' · refreshing…' : ''}`}>
          <DLegend items={[['Goods', TK.green], ['Duty', TK.green2], ['Freight', TK.green3], ['CHA', TK.green4], ...(fRows ? [] : [['Goods not mapped to a SKU', TK.beige]])]} />
          <StackBars rows={landedRows} />
        </DCard>
        <AttentionCard items={att} note={`${endM} · click for the list`} />
      </DRow>
      <SkuTable id="pc-skus" source="import" rows={monthRows} skus={skus} srcRange={d.srcRange} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: { ...r, fc: (r.frt || 0) + (r.cha || 0) } })} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        exportRef={exportRef} exportName="import_cost" exporting={p.exporting} onExportAll={() => p.exportAll(sheetRow, `import_cost_${d.startMonth}_${d.endMonth}`)} />
      <DRow>
        <DCard title="Shipments" note={`${ships.length} Import of Goods invoices · newest first · click for the linked vouchers`}>
          <ProgList className="pc-list pc-ships" items={ships} render={shipLine} resetKey={`ships|${ships.length}`} empty="No shipment matches the filters." />
          {ships.length > 0 && <button type="button" onClick={() => setAllShip(true)} style={allLink}>Show all {ships.length}</button>}
        </DCard>
        <DCard title="Duty and charges by sub-category" note={`${rangeL} · duty % and freight + CHA % of goods`}>
          <ProgList className="pc-list pc-subs" items={subRows} resetKey={`subs|${subRows.length}`} empty="No sub-category matches the filters." render={x => <ListRow key={x.sub} title={x.sub} titleAttr={`${x.sub} · ${x.cat || ''}`} sub={`Goods ${total(x.goods)} · ${x.skus} SKUs · ${x.cat || '—'}`}
            mid={<span style={{ ...NUM, fontSize: 12.5, color: TK.ink2, whiteSpace: 'nowrap' }}>Duty {pctTxt(x.dutyPct)} · F+CHA {pctTxt(x.fcPct)}</span>} value={x.mult ? `${x.mult.toFixed(3)}×` : '—'} />} />
        </DCard>
      </DRow>
      <DRow>
        <MovementList rows={monthRows} skus={skus} month={month} partial={cov(month).partial} onRow={r => p.setDrawer({ type: 'sku', row: { ...r, fc: (r.frt || 0) + (r.cha || 0) } })} />
        <ImportVendors rows={monthRows} skus={skus} month={month} vendors={vendors} rangeLabel={rangeL} vendLine={vendLine} onRow={r => p.setDrawer({ type: 'sku', row: { ...r, fc: (r.frt || 0) + (r.cha || 0) } })} />
      </DRow>
      <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} extra={[reconCard]} />
    </DeskFrame>
  )
}
