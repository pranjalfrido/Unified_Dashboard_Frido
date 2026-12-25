import { useEffect, useMemo, useRef, useState } from 'react'
import { C } from '../utils.js'
import { monthLabel, basisOf, packBasisLabel, inr, asList } from './productCostViews.js'
import { pctTxt, total, fmtDate } from './productCostFmt.js'
import { ShipmentDetail } from './ProductCostDetail.jsx'
import { usePcPage } from './usePcPage.js'
import { useImportSummary } from './pcSummary.js'
import PcActions from './pcActions.jsx'
import { TK, NUM } from './pcDefs.jsx'
import { Drawer } from './pcParts.jsx'
import { DeskFrame, DeskMessage, DeskSkeleton, DCard, DRow, DLegend, KpiTiles, StackBars, AttentionCard, SkuTable, MovementList, ImportVendors, DataHealth, ListRow, ProgList } from './pcDesk.jsx'
import { sc } from '../shell/seriesPalette.js'
import { ReviewBar, ReviewDrawer } from './pcReviewDesk.jsx'
import { PcFrameV2, PcSkeletonV2, PcMessageV2 } from './pcV2/PcTopV2.jsx'
import { ImportHeadline } from './pcV2/PcHeadlines.jsx'
import { downloadGaps, downloadShipments } from './pcV2/pcExports.js'
import PcStatusV2 from './pcV2/PcStatusV2.jsx'
import TopRows from '../shell/TopRows.jsx'
import { rsTotalCol } from '../shell/rupees.js'

// P&L → Product Cost Analysis → Import (layout per docs/PRODUCT_COST_UI_PROMPT.md, same skeleton as Overall). Landed cost
// per SKU from the import ledger: each Import of Goods invoice is a shipment, charge vouchers are linked to it (L1 same
// date, L2 nearest 0–7 days, L3 before April); COGS = landed + packaging + band % × (goods + packaging). Display only.
const STATUS = { complete: [TK.green, TK.greenBg, 'Complete'], pending: [TK.amberInk, TK.amberBg, 'Charges pending'], flagged: [TK.red, TK.redBg, 'Flagged'] }
const allLink = { fontFamily: TK.text, fontWeight: 600, fontSize: 12, border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0, alignSelf: 'flex-start', marginTop: 8 }

export default function ImportView({ range, onEnd, tab, onSub, counts, onInfo, v2 = false }) {
  const p = usePcPage('import', range, onEnd)
  const { d, loading, error, month, monthRows, skus, cov } = p
  const [ship, setShip] = useState(null)
  const [recon, setRecon] = useState(false)
  const [allShip, setAllShip] = useState(false)
  const exportRef = useRef(null) // the SKU table's current view → Excel
  const nEnd = useMemo(() => (d ? new Set(d.rows.filter(r => r.m === d.endMonth).map(r => r.k)).size : null), [d])
  useEffect(() => { if (d) onInfo?.('import', nEnd, d.loadedAt, p.reload) }, [d, nEnd, onInfo, p.reload])
  // Tiles, Needs attention, shipments, gap cards: one computation shared with the phone view (pcSummary.js).
  const sm = useImportSummary(p, { openGap: p.openGap })
  if (loading && !d) return v2 ? <PcSkeletonV2 tab={tab} onSub={onSub} /> : <DeskSkeleton tab={tab} onSub={onSub} counts={counts} />
  if (error && !d) return v2 ? <PcMessageV2 tab={tab} onSub={onSub} error title="Couldn’t load the Import view" text={error} onRetry={p.reload} /> : <DeskMessage tab={tab} onSub={onSub} counts={counts} text={`Couldn't load the Import view: ${error}`} error />
  if (!d) return null

  const { ships, fRows, lbmList, j, tiles, att, cards, atStake, endM, rangeL } = sm
  const goodsFmt = rsTotalCol((ships || []).map(s => s.goods)) // totals in Cr / L / K, one unit per column

  const sheetRow = (r, sk) => {
    const s = sk[r.k] || {}
    return { SKU: r.k, Category: s.cat, 'Sub-category': s.sub, Month: r.m, Qty: r.qty, 'Goods rate': r.rate, 'Duty / unit': r.duty, 'Freight / unit': r.frt, 'CHA / unit': r.cha, 'Landed rate': r.landed,
      Packaging: r.pack, 'Band %': r.band, 'Direct exp ₹': r.dexp, COGS: r.cogs, 'Prev month COGS': r.prev, 'Δ% vs prev': r.prev > 0 ? (r.cogs - r.prev) / r.prev : null, 'Current P&L COGS': r.cur, 'Variance % vs current': r.cur > 0 ? (r.cogs - r.cur) / r.cur : null,
      Basis: basisOf(r).label, 'Packaging basis': packBasisLabel(r.pb), Status: r.prov ? 'Provisional: charges pending' : 'Final', Shipments: r.nsh, 'Main vendor': r.vendor }
  }
  const linked = (d.linking || []).filter(l => l.part !== 'goods')
  const up = linked.reduce((a, l) => a + l.uploaded, 0)
  const sumR = k => linked.reduce((a, l) => a + (l[k] || 0), 0)
  const reconOk = (d.linking || []).every(l => Math.abs(l.check) < 0.01)
  const reconCard = { key: 'recon', title: 'Linking and reconciliation', big: reconOk ? 'Reconciled to Tally ✓' : 'Not reconciled ✕', bigColor: reconOk ? TK.good : TK.red, small: '', scope: `L1 ${pctTxt(sumR('L1') / up)} · L2 ${pctTxt(sumR('L2') / up)} · L3 ${pctTxt(sumR('L3') / up)} · unallocated ${total(sumR('unallocated'))}`, fix: 'Accounts', onOpen: () => setRecon(true) }

  const label = m => `${monthLabel(m)}${cov(m).partial ? '*' : ''}`
  const landedRows = lbmList.map(x => ({ key: x.m, label: label(x.m), parts: [
    ['Goods', x.mappedGoods ?? x.goods ?? 0, sc(0, TK.green)], ['Duty', x.duty || 0, sc(1, TK.green2)], ['Freight', x.freight || 0, sc(2, TK.green3)], ['CHA', x.cha || 0, sc(3, TK.green4)], ['Goods not mapped to a SKU', x.unmappedGoods || 0, TK.beige],
  ] }))
  const statusChip = s => { const x = STATUS[s.status] || STATUS.complete; return <span style={{ fontSize: 11.5, fontWeight: 600, color: x[0], background: x[1], borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{x[2]}</span> }
  const shipLine = s => <ListRow key={s.id} title={`${s.voucher} · ${s.vendor}`} titleAttr={`${s.voucher} · ${s.vendor}`} sub={`${fmtDate(s.date)} · landed ÷ goods ${s.mult ? `${s.mult.toFixed(3)}×` : '—'}`} mid={statusChip(s)} value={v2 ? goodsFmt(s.goods) : total(s.goods)} onClick={() => { setAllShip(false); setShip(s) }} />
  const q = (p.f.search || '').trim().toLowerCase()
  const subRows = (d.bySub || []).filter(x => x.sub && !x.sub.startsWith('(')) // '(unmapped names)' is in Data health
    .filter(x => (!asList(p.f.category).length || asList(p.f.category).includes(x.cat)) && (!asList(p.f.sub).length || asList(p.f.sub).includes(x.sub)) && (!q || `${x.sub} ${x.cat}`.toLowerCase().includes(q)))
  const vendors = (d.vendors || []).filter(v => !asList(p.f.vendor).length || asList(p.f.vendor).includes(v.vendor))
  const vendLine = v => <ListRow key={v.vendor} title={v.vendor} sub={`${v.shipments} shipments · ${v.skus} SKUs · last ${fmtDate(v.lastDate)}`} mid={<span style={{ ...NUM, fontSize: 12.5, color: TK.ink2, whiteSpace: 'nowrap' }}>goods {total(v.goods)}</span>} value={total(v.landed)} />
  const td = { fontSize: 12.5, padding: '6px 6px', borderBottom: `1px solid ${C.border}`, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
  const th = { ...td, fontSize: 11.5, fontWeight: 700, color: C.t3, position: 'sticky', top: 0, background: C.card }
  const exportItems = [
    { label: 'SKU table (Excel)', onClick: () => exportRef.current?.() },
    { label: 'All months (Excel)', onClick: () => p.exportAll(sheetRow, `import_cost_${d.startMonth}_${d.endMonth}`), disabled: p.exporting },
    { label: 'Shipments (Excel)', onClick: () => downloadShipments(ships) },
    ...(d.gapsHidden ? [] : [{ label: 'Data health lists (Excel)', onClick: () => p.fetchGaps().then(g => g && downloadGaps(d.gapCards || [], g)).catch(() => {}) }]),
  ]
  const Frame = v2 ? PcFrameV2 : DeskFrame
  const frameProps = v2 ? { tab, onSub, p, exportItems } : { tab, onSub, counts, p, onExport: () => exportRef.current?.() }
  return (
    <Frame {...frameProps} extraDrawer={<>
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
      {p.rv.can && <ReviewDrawer rv={p.rv} p={p} source="import" />}
      <Drawer open={allShip} onClose={() => setAllShip(false)} title="Shipments" sub={`${ships.length} Import of Goods invoices · ${rangeL}`}><ProgList className="pc-list-all" items={ships} render={shipLine} maxHeight="calc(100vh - 170px)" resetKey="ships" /></Drawer>
    </>}>
      {v2 ? <ImportHeadline sm={sm} p={p} landedRows={landedRows} /> : <KpiTiles tiles={tiles} />}
      <ReviewBar rv={p.rv} />
      <DRow cols="minmax(0, 2fr) minmax(0, 1fr)" className="pc-row2">
        <DCard title="Landed cost by month" note={`₹ Cr, by goods date · charges sit in the month of their goods · ${j.included ? 'includes forwarder Journals' : 'Journals excluded'}${fRows ? ` · filtered, SKU-mapped goods only${p.everyRows ? '' : ' · loading every month…'}` : ''}${loading ? ' · refreshing…' : ''}`}>
          <DLegend items={[['Goods', sc(0, TK.green)], ['Duty', sc(1, TK.green2)], ['Freight', sc(2, TK.green3)], ['CHA', sc(3, TK.green4)], ...(fRows ? [] : [['Goods not mapped to a SKU', TK.beige]])]} />
          <StackBars rows={landedRows} />
        </DCard>
        <PcActions facts={sm.facts} att={att} fallback={() => <AttentionCard items={att} note={`${endM} · click for the list`} />} />
      </DRow>
      <SkuTable id="pc-skus" source="import" rows={monthRows} skus={skus} srcRange={d.srcRange} month={month} monthOptions={p.monthOptions} setMonth={p.setMonth} monthLoading={p.monthLoading} partial={cov(month).partial}
        chip={p.chip} setChip={p.setChip} onRow={r => p.setDrawer({ type: 'sku', row: { ...r, fc: (r.frt || 0) + (r.cha || 0) } })} pickedKey={p.drawer?.type === 'sku' ? p.drawer.row.k : null}
        exportRef={exportRef} exportName="import_cost" exporting={p.exporting} onExportAll={() => p.exportAll(sheetRow, `import_cost_${d.startMonth}_${d.endMonth}`)} hideMonth={v2} />
      <DRow>
        <DCard title="Shipments" note={`${ships.length} Import of Goods invoices · newest first · click for the linked vouchers`}>
          {v2 ? (ships.length ? <div style={{ marginTop: 8 }}><TopRows items={ships} render={shipLine} topN={6} title="Shipments" sub={`${ships.length} Import of Goods invoices · ${rangeL} · newest first`} noun="shipments" fileName="import_shipments" rowKey={s => s.id} onRowClick={s => setShip(s)} columns={[
            { key: 'voucher', label: 'Invoice', value: s => s.voucher, render: s => s.voucher },
            { key: 'vendor', label: 'Supplier', value: s => s.vendor, render: s => s.vendor },
            { key: 'date', label: 'Date', value: s => s.date, render: s => fmtDate(s.date), text: s => fmtDate(s.date) },
            { key: 'status', label: 'Status', value: s => (STATUS[s.status] || STATUS.complete)[2], render: s => statusChip(s), text: s => (STATUS[s.status] || STATUS.complete)[2] },
            { key: 'mult', label: 'Landed ÷ goods', num: true, value: s => s.mult || null, render: s => (s.mult ? `${s.mult.toFixed(3)}×` : '—'), text: s => (s.mult ? `${s.mult.toFixed(3)}×` : '') },
            { key: 'goods', label: 'Goods value', num: true, value: s => s.goods, render: s => goodsFmt(s.goods), text: s => goodsFmt(s.goods) },
          ]} /></div> : <div style={{ fontSize: 12.5, color: TK.muted, paddingTop: 10 }}>No shipment matches the filters.</div>) : <>
          <ProgList className="pc-list pc-ships" items={ships} render={shipLine} resetKey={`ships|${ships.length}`} empty="No shipment matches the filters." />
          {ships.length > 0 && <button type="button" onClick={() => setAllShip(true)} style={allLink}>Show all {ships.length}</button>}</>}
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
      {!d.gapsHidden && <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} extra={[reconCard]} />}
      {v2 && <PcStatusV2 d={d} />}
    </Frame>
  )
}
