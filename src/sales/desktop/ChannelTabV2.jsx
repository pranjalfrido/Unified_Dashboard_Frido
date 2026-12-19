import { useMemo } from 'react'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { fmt } from '../../overview/desktop/money.js'
import { channelReturnStatus } from '../../config/metricTargets.js'
import HeadlineCard from './HeadlineCard.jsx'
import EntityTable from './EntityTable.jsx'
import MoversCard from './MoversCard.jsx'
import WhatSold from './WhatSold.jsx'
import WhereCard from './WhereCard.jsx'
import ReturnsCard from './ReturnsCard.jsx'
import OfflineBreakdownCard from './OfflineBreakdownCard.jsx'
import DetailSection from './DetailSection.jsx'
import { SV2_CSS, Delta } from './ui.jsx'
import { pctChange } from '../../responsive/format.js'
import { titleCase } from './overallV2Data.js'
import { CHANNELS, channelView, amazonScope, entityRows, extrasOf, channelReturn } from './channelView.js'

const CSS = `
.sv2.page{padding:0;display:flex;flex-direction:column;gap:16px}
.sv2 .sr{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:4px}
.sv2 .sr .sp{flex:1}
.sv2 .sr .tb{font:inherit;font-size:14px;font-weight:600;padding:8px 16px;background:none;border:0;border-bottom:2px solid transparent;color:#5d6762;cursor:pointer;margin-bottom:-1px}
.sv2 .sr .tb:hover{color:#18221d}.sv2 .sr .tb[aria-pressed=true]{color:#1f5a3d;border-bottom-color:#1f5a3d}
.sv2 .sr{border-bottom:1px solid #dfe6e2;padding:0}
.sv2 .sr .ob{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfe0d6;border-radius:999px;padding:6px 14px;cursor:pointer;margin-bottom:6px}.sv2 .sr .ob:hover{background:#f2f7f4}
.rr2 table{table-layout:auto;min-width:100%!important;font-variant-numeric:tabular-nums}
.rr2 th,.rr2 td{font-family:var(--font)!important;background:transparent!important;border-bottom:1px solid #f0f3f1!important;box-shadow:none!important}
.rr2 th{font-size:10.5px!important;font-weight:700!important;letter-spacing:.06em!important;text-transform:uppercase;color:#76807b!important;background:#fff!important;padding:8px 10px!important;max-width:104px;overflow:hidden;text-overflow:ellipsis}
.rr2 td{font-size:12.5px!important;padding:9px 10px!important;color:#18221d}
.rr2 tr{background:transparent!important;box-shadow:none!important}.rr2 tbody tr:hover td{background:#f8faf9!important}
.rr2 th:first-child,.rr2 td:first-child{position:sticky;left:0;z-index:2;background:#fff!important;box-shadow:1px 0 0 #eef1ef!important;min-width:260px}.rr2 th:first-child{z-index:4}
.rr2 td:first-child{white-space:nowrap}
.sv2 .gf{max-height:60vh;overflow:auto}.sv2 .gf table{width:100%;border-collapse:collapse;font-size:13px}.sv2 .gf th{position:sticky;top:0;background:#fff;text-align:right;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#76807b;padding:8px;border-bottom:1px solid #eef1ef}.sv2 .gf th:first-child,.sv2 .gf td:first-child{text-align:left}
.sv2 .gf td{text-align:right;padding:8px;border-bottom:1px solid #f3f5f4;font-variant-numeric:tabular-nums}
.sv2 .bn{border:1px solid #f0dfb8;background:#fdf7e8;color:#7a5410;border-radius:12px;padding:10px 14px;font-size:12.5px;line-height:1.45}
.sv2 .fn{font-size:11.5px;color:#7a5410;margin:-6px 4px 0}
.sv2 .nt{border:1px solid #e1e8e4;background:#f6f8f7;color:#42504a;border-radius:12px;padding:10px 14px;font-size:12.5px;line-height:1.45}
.sv2 .ds{display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;font-size:12px;color:#5d6762}
.sv2 .ds i{width:8px;height:8px;border-radius:50%;background:#1f8a4c;display:inline-block;margin-right:7px}.sv2 .ds i.w{background:#b7791f}
.sv2 .ds .n{flex-basis:100%;color:#76807b;font-size:11.5px}
.sv2 .pend{padding:36px 24px;text-align:center}.sv2 .pend h3{margin:0 0 6px;font-size:16px}.sv2 .pend p{margin:0;color:#76807b;font-size:13px}
`
const ago = ts => { if (!ts) return ''; const ms = Date.now() - new Date(ts).getTime(), m = Math.round(ms / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
const day = d => fmtDateRangeHuman(d, d, { withYear: false })

// One Sales channel tab for the new desktop layout: the Overall template, scoped to the channel.
// subTabs: { opts: [{ id, label, active }], onPick(id) } — D2C Overall/MyFrido/Mobility, Amazon Overall/Seller Central/Vendor Central, Offline groups; SalesPage supplies the handlers so they keep working as before.
export default function ChannelTabV2({ id, data, filters, prevState, logos, subTabs = null, offlineSub, amzView, onOpenAnalysis, renderMatrix, catDailyFetch, reasonsNode = null }) {
  const c = CHANNELS[id]
  const base = useMemo(() => channelView(data, id, { sub: offlineSub }), [data, id, offlineSub])
  const view = useMemo(() => (id === 'amazon' ? amazonScope(base, data, amzView) : base), [base, data, id, amzView])
  const prevAll = prevState?.prev?.ch?.[id] || null
  // Amazon Seller Central / Vendor Central compare with their own part of the previous period; if the payload has no split, the whole of Amazon is used and the change is shown in grey
  const scoped = id === 'amazon' && (amzView === 'sc' || amzView === 'vc')
  const ownPrev = scoped ? prevAll?.scopes?.[amzView] || null : null
  const prevCh = scoped ? ownPrev || prevAll : prevAll
  const cmpNote = scoped && prevAll && !ownPrev ? 'Compared with all of Amazon (Seller + Vendor Central), because the previous period has no split by account type.' : ''
  const chPrev = useMemo(() => ({ ...prevState, prev: prevCh }), [prevState, prevCh])
  const ret = useMemo(() => (c.kpis.includes('returns') ? channelReturn(data, id) : null), [data, id, c])
  const extras = useMemo(() => extrasOf(data, id), [data, id])
  const cfg = useMemo(() => ({
    cmpNote, scope: scoped ? amzView : '', kpis: c.kpis, name: c.name, estDays: c.estimate ? num0(data[c.obj]?.estimatedDays) : 0, estTip: `The last ${num0(data[c.obj]?.estimatedDays)} day${num0(data[c.obj]?.estimatedDays) === 1 ? '' : 's'} of ${c.name} are 7-day rolling estimates, because the report has not arrived yet. A change that includes estimated days is not like-for-like, so it is shown in grey, not as ▲/▼.`, chKey: c.dailyKeys.join(','), extras,
    ret: ret ? { ...ret, tip: `Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. For ${c.name}, same value as its row of the Channels table on the Overview. Change is in points. There is no daily breakdown for this number here; the Returns card below charts each rate by day.` } : null,
  }), [c, extras, ret, data, cmpNote, scoped, amzView])
  const ent = useMemo(() => entityRows(data, id, { sub: offlineSub, prevSub: prevAll?.subRev || null }), [data, id, offlineSub, prevAll])
  const entRows = id === 'amazon' && amzView === 'sc' ? ent.rows.filter(r => r.type === 'Seller Central') : id === 'amazon' && amzView === 'vc' ? ent.rows.filter(r => r.type === 'Vendor Central') : ent.rows
  const retStatus = v => (id === 'offline' ? null : channelReturnStatus(c.key, v))
  const catFetch = useMemo(() => (c.catDaily && catDailyFetch ? { key: `${id}|${filters.start}|${filters.end}`, fetch: () => catDailyFetch(c.catDaily), ratio: view.totalRev > 0 ? view.netRevenueCalc / view.totalRev : 1 } : null), [c, id, filters.start, filters.end, catDailyFetch, view.totalRev, view.netRevenueCalc])
  const prevName = prevState?.pr ? fmtDateRangeHuman(prevState.pr.start, prevState.pr.end, { withYear: false }) : 'the previous period'
  const o = data[c.obj] || {}
  const estDays = c.estimate ? num0(o.estimatedDays) : 0
  const catSum = Object.values(view.catMap).reduce((t, v) => t + v.rev, 0)
  const estGap = c.estimate && estDays > 0 && view.totalRev - catSum > 1000 ? view.totalRev - catSum : 0
  const estFoot = estGap > 0 ? <div className="fn" role="note">{fmt(estGap)} estimate not split by category: the category, product and location tables cover reported days only.</div> : null

  if (c.pending) {
    return (
      <div className="sv2 page">
        <style>{SV2_CSS}{CSS}</style>
        <SubRow subTabs={subTabs} onOpenAnalysis={onOpenAnalysis} />
        <section className="card pend" aria-label="International sales"><h3>International sales · calculation pending</h3>
          <p>International orders are {fmt(data.international?.totals?.rev || 0)} in this range ({(data.international?.totals?.orders || 0).toLocaleString('en-IN')} orders). They are not part of the D2C total; the revenue, return and cost rules for them are still being decided, so no analysis is shown yet.</p></section>
      </div>
    )
  }
  return (
    <div className="sv2 page">
      <style>{SV2_CSS}{CSS}</style>
      <SubRow subTabs={subTabs} onOpenAnalysis={id === 'shopify' ? onOpenAnalysis : null} />
      {c.estimate && estDays > 0 && o.latestRealDate && <div className="bn" role="note">Data available till {day(o.latestRealDate)}; the last {estDays} day{estDays === 1 ? '' : 's'} {estDays === 1 ? 'is a 7-day rolling estimate' : 'are 7-day rolling estimates'}.{id === 'flipkart' ? ` The category, product and location tables below use the reported days only (${fmt(Object.values(view.catMap).reduce((s, v) => s + v.rev, 0))} of ${fmt(view.totalRev)}), so their changes against the previous period read lower than they are.` : ''}</div>}
      <HeadlineCard data={view} filters={filters} prevState={chPrev} cfg={cfg} label={`${c.name} · gross revenue incl. GST`} />
      {id === 'offline' && <OfflineBreakdownCard data={data} sub={offlineSub} />}
      <EntityTable partialLabel="SC only" title={ent.title} rows={entRows} hasType={ent.hasType} returnLabel={ent.returnLabel} status={retStatus} sub={id === 'ebo' ? 'stores come from the store master' : ''} />
      {estFoot}
      {id === 'amazon' && <div className="nt" role="note">Products, categories and locations below are Seller Central only: Vendor Central reports no location, and only Seller Central has a previous-period comparison by product.</div>}
      <MoversCard data={view} prevState={chPrev} />
      <WhatSold data={view} prevState={chPrev} />
      {estFoot}
      {id === 'amazon' && amzView === 'vc'
        ? <section className="card nt" aria-label="Where"><b>Vendor Central has no location data.</b> Switch to Overall or Seller Central to see where Amazon sells.</section>
        : <WhereCard data={view} prevState={chPrev} geoFull={kind => <GeoTable kind={kind} view={view} />} />}
      
      {c.rich && <ReturnsCard data={data} id={id} ret={ret} prevRet={prevCh?.totalReturnPct ?? null} reasons={o.returnReasons || []} onOpenAnalysis={id === 'shopify' ? onOpenAnalysis : null} />}
      <DetailSection data={view} logos={logos} renderMatrix={renderMatrix} cat={catFetch} extra={c.rich ? reasonsNode : null} />
      <section className="card ds" aria-label="Data status">
        <span><i />Sales updated {ago(data.asOf)}{data.asOf ? ` (${new Date(data.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })})` : ''}</span>
        {estDays > 0 && <span><i className="w" />{c.name} last {estDays} day{estDays === 1 ? '' : 's'} {estDays === 1 ? 'is an estimate' : 'are estimates'}</span>}
        <span className="n">Hover ⓘ for definitions · ▲/▼ compare with {prevName} · numbers are {c.name} only and match its row on the Overview</span>
      </section>
    </div>
  )
}
const SubRow = ({ subTabs, onOpenAnalysis }) => (subTabs || onOpenAnalysis) ? (
  <div className="sr" role="tablist" aria-label="Sub-view">
    {subTabs?.opts.map(o => <button key={String(o.id)} type="button" role="tab" className="tb" aria-pressed={!!o.active} aria-selected={!!o.active} onClick={() => subTabs.onPick(o.id)}>{o.label}</button>)}
    <span className="sp" />
    {onOpenAnalysis && <button type="button" className="ob" onClick={onOpenAnalysis}>Return analysis →</button>}
  </div>
) : null
function GeoTable({ kind, view }) {
  const rows = kind === 'cities'
    ? view.cityRows.filter(c => c.rev > 0).map(c => ({ name: titleCase(c.city), sub: titleCase(c.state || ''), rev: c.rev, orders: c.orders, prev: view.cityPrevMap[c.city] }))
    : Object.entries(view.stateMap).filter(([, v]) => v.rev > 0).map(([k, v]) => ({ name: titleCase(k), sub: '', rev: v.rev, orders: v.orders, prev: view.statePrevMap[k] }))
  rows.sort((a, b) => b.rev - a.rev)
  const tot = rows.reduce((s, r) => s + r.rev, 0)
  return (
    <div className="gf"><table><thead><tr><th>{kind === 'cities' ? 'City' : 'State'}</th><th>Revenue</th><th>Share</th><th>vs prev</th><th>Orders</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.name + r.sub}><td>{r.name}{r.sub ? <span style={{ color: '#76807b' }}> · {r.sub}</span> : null}</td><td>{fmt(r.rev)}</td><td>{tot > 0 ? (r.rev / tot * 100).toFixed(1) : 0}%</td><td>{r.prev > 0 ? <Delta value={pctChange(r.rev, r.prev)} /> : '—'}</td><td>{r.orders != null ? r.orders.toLocaleString('en-IN') : '—'}</td></tr>)}</tbody></table></div>
  )
}
const num0 = v => (typeof v === 'number' && isFinite(v) ? v : 0)
