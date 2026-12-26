import { useMemo } from 'react'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { fmt } from '../../overview/desktop/money.js'
import { estimateNote } from '../../shell/estimates.js'
import { channelReturnStatus } from '../../config/metricTargets.js'
import HeadlineCard from './HeadlineCard.jsx'
import EntityTable from './EntityTable.jsx'
import MoversCard from './MoversCard.jsx'
import WhatSold from './WhatSold.jsx'
import WhereCard from './WhereCard.jsx'
import ReturnsCard from './ReturnsCard.jsx'
import OfflineBreakdownCard from './OfflineBreakdownCard.jsx'
import DetailSection from './DetailSection.jsx'
import SalesActions from '../SalesActions.jsx'
import { useSalesActions } from '../useSalesActions.js'
import HourlyLink from '../d2c/hourly/HourlyLink.jsx'
import { SV2_CSS, Delta } from './ui.jsx'
import { pctChange } from '../../responsive/format.js'
import { titleCase } from './overallV2Data.js'
import { mobilityNotListed, mobilityNotListedPill, MOBILITY_NOT_LISTED_TIP } from '../../../api/_d2cNet.js'
import { CHANNELS, channelView, amazonScope, entityRows, extrasOf, channelReturn, d2cSubOf, eboSubOf, d2cSubPrevSummary, offlineSubPrevSummary, offlineCredit, channelTotals } from './channelView.js'

const CSS = `
.sv2.page{padding:0;display:flex;flex-direction:column;gap:16px}
.sv2 .sr{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:4px}
.sv2 .sr .sp{flex:1}
.sv2 .sr .nlp{font-size:11.5px;font-weight:600;color:#8a5a00;background:#fdf3dc;border:1px solid #ecc77a;border-radius:999px;padding:3px 10px;margin:0 8px 6px 0;white-space:nowrap}
.sv2 .sr .tb{font:inherit;font-size:14px;font-weight:600;padding:8px 16px;background:none;border:0;border-bottom:2px solid transparent;color:#5d6762;cursor:pointer;margin-bottom:-1px}
.sv2 .sr .tb:hover{color:#18221d}.sv2 .sr .tb[aria-pressed=true]{color:#1f5a3d;border-bottom-color:#1f5a3d}
.sv2 .sr{border-bottom:1px solid #dfe6e2;padding:0}
.sv2 .sr{gap:8px}.sv2 .sr .ob{display:inline-block;font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfe0d6;border-radius:999px;padding:6px 14px;cursor:pointer;margin-bottom:6px}.sv2 .sr .ob:hover{background:#f2f7f4}
.sv2 .sr .ob.live{display:inline-flex;align-items:center;gap:7px;border-color:#9fd8bd;background:linear-gradient(180deg,#fff,#f1faf5);animation:obGlow 2.2s ease-out infinite}
.sv2 .sr .ob.live .lvd{width:7px;height:7px;border-radius:50%;background:#0D9E68;flex:none;animation:obDot 1.4s ease-in-out infinite}
.sv2 .sr .ob.live:hover{background:#e9f6ef;animation-play-state:paused}
@keyframes obGlow{0%{box-shadow:0 0 0 0 rgba(13,158,104,.38)}70%{box-shadow:0 0 0 7px rgba(13,158,104,0)}100%{box-shadow:0 0 0 0 rgba(13,158,104,0)}}
@keyframes obDot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.75)}}
@media (prefers-reduced-motion:reduce){.sv2 .sr .ob.live,.sv2 .sr .ob.live .lvd{animation:none}}
.rr2 table{table-layout:auto;min-width:100%!important;font-variant-numeric:tabular-nums}
.rr2 th,.rr2 td{font-family:var(--font)!important;background:transparent!important;border-bottom:1px solid #f0f3f1!important;box-shadow:none!important}
.rr2 th{font-size:10.5px!important;font-weight:700!important;letter-spacing:.06em!important;text-transform:uppercase;color:#76807b!important;background:#fff!important;padding:8px 10px!important;max-width:104px;overflow:hidden;text-overflow:ellipsis}
.rr2 td{font-size:12.5px!important;padding:9px 10px!important;color:#18221d}
.rr2 tr{background:transparent!important;box-shadow:none!important}.rr2 tbody tr:hover td{background:#f8faf9!important}
.rr2 th:first-child,.rr2 td:first-child{position:sticky;left:0;z-index:2;background:#fff!important;box-shadow:1px 0 0 #eef1ef!important;min-width:260px}.rr2 th:first-child{z-index:4}
.rr2 td:first-child{white-space:nowrap}
.sv2 .gf{max-height:60vh;overflow:auto}.sv2 .gf table{width:100%;border-collapse:collapse;font-size:13px}.sv2 .gf th{position:sticky;top:0;background:#fff;text-align:right;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#76807b;padding:8px;border-bottom:1px solid #eef1ef}.sv2 .gf th:first-child,.sv2 .gf td:first-child{text-align:left}
.sv2 .gf td{text-align:right;padding:8px;border-bottom:1px solid #f3f5f4;font-variant-numeric:tabular-nums}
.sv2 .pend{padding:36px 24px;text-align:center}.sv2 .pend h3{margin:0 0 6px;font-size:16px}.sv2 .pend p{margin:0;color:#76807b;font-size:13px}
`
const day = d => fmtDateRangeHuman(d, d, { withYear: false })
// The hover note of the "incl. N estimated days" pill (replaces the old full-width banner).
function estTipFor(name, o, view) {
  const n = num0(o?.estimatedDays)
  const catSum = Object.values(view.catMap).reduce((t, v) => t + v.rev, 0)
  const gap = view.totalRev - catSum > 1000
  return estimateNote({ what: name, dataTill: o?.latestRealDate ? day(o.latestRealDate) : null, estimatedDays: n, reported: gap && n > 0 ? fmt(catSum) : null, total: gap && n > 0 ? fmt(view.totalRev) : null, reportedOnly: gap ? ['The category, product and location tables'] : [] }) + ' A change that includes estimated days is not like-for-like, so it is shown in grey, not as ▲/▼.'
}

// One Sales channel tab for the new desktop layout: the Overall template, scoped to the channel.
// subTabs: { opts: [{ id, label, active }], onPick(id) } — D2C Overall/MyFrido/Mobility, Amazon Overall/Seller Central/Vendor Central, Offline groups; SalesPage supplies the handlers so they keep working as before.
// The channel page's look (sub-tab row, pills): also used by Sales > D2C > Hourly's sub-tab row.
export { CSS as CHANNEL_TAB_CSS }

export default function ChannelTabV2({ id, data, filters, prevState, logos, subTabs = null, offlineSub, amzView, onOpenAnalysis, renderMatrix, catDailyFetch, reasonsNode = null }) {
  const c = CHANNELS[id]
  const d2cSub = id === 'shopify' ? d2cSubOf(filters) : null
  const eboSub = id === 'ebo' ? eboSubOf(filters) : null // EBO MyFrido / Mobility: the payload is already filtered; label + no pace only
  // Mobility whitelist guard: products with Mobility gross but not on the whitelist (shown labelled in the product table; amber pill on the sub-tab)
  const mobNL = useMemo(() => (d2cSub === 'Mobility' ? mobilityNotListed(data.shopify) : null), [d2cSub, data.shopify])
  const offSub = id === 'offline' && offlineSub && offlineSub !== 'all' ? offlineSub : null
  const base = useMemo(() => channelView(data, id, { sub: offlineSub, d2cSub }), [data, id, offlineSub, d2cSub])
  const view = useMemo(() => (id === 'amazon' ? amazonScope(base, data, amzView) : base), [base, data, id, amzView])
  const prevAll = prevState?.prev?.ch?.[id] || null
  // Amazon Seller Central / Vendor Central compare with their own part of the previous period; if the payload has no split, the whole of Amazon is used and the change is shown in grey
  const scoped = id === 'amazon' && (amzView === 'sc' || amzView === 'vc')
  const ownPrev = scoped ? prevAll?.scopes?.[amzView] || null : null
  // D2C MyFrido / Mobility: only gross is known per sub-channel for the previous period; Offline sub-tabs read the previous period's own rows of that sub-channel
  const subPrev = useMemo(() => (d2cSub ? d2cSubPrevSummary(prevAll, d2cSub, data.shopify) : offSub ? offlineSubPrevSummary(prevAll?.off, offSub) : null), [prevAll, d2cSub, offSub, data.shopify])
  const prevCh = d2cSub || offSub ? subPrev : scoped ? ownPrev || prevAll : prevAll
  const cmpNote = scoped && prevAll && !ownPrev ? 'Compared with all of Amazon (Seller + Vendor Central), because the previous period has no split by account type.' : ''
  const chPrev = useMemo(() => ({ ...prevState, prev: prevCh }), [prevState, prevCh])
  const ret = useMemo(() => {
    const r = channelReturn(data, id, { sub: offlineSub, d2cSub, amzView })
    const resolved = id !== 'offline'
    const vc = id === 'amazon' && amzView === 'vc'
    return { ...r, label: resolved && !vc ? 'Expected return %' : 'Return %',
      tip: vc ? 'Vendor Central returns are not taken into account, so it has no Return %.' : resolved
        ? `Cancellations + RTO + customer returns as % of gross${d2cSub ? ` for ${d2cSub}` : scoped ? ` for ${amzView === 'sc' ? 'Seller Central' : 'Vendor Central'}` : ''}. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post (so it is an expected figure until the data matures). For ${c.name}, same value as its row of the Channels table on the Overview. Change is in points${d2cSub ? ' and is not shown on a sub-tab: the previous period has no return split by sub-channel' : ''}. The Returns card below charts each rate by day where the channel has one.`
        : `Credit notes (incl. GST) as % of gross for ${offSub ? 'this sub-channel' : 'Offline'}; Offline has no cancellations or RTO, credit notes are its returns. Same value as the Offline row of the Channels table on the Overview. Change is in points.` }
  }, [data, id, c, offlineSub, offSub, d2cSub, amzView, scoped])
  const extras = useMemo(() => ({ ...extrasOf(data, id), ...(id === 'offline' ? { credit: offlineCredit(data, offlineSub) } : {}) }), [data, id, offlineSub])
  const cfg = useMemo(() => ({
    cmpNote, scope: scoped ? amzView : '', noPace: !!(d2cSub || offSub || eboSub), kpis: id === 'amazon' && amzView === 'vc' ? c.kpis.filter(k => k !== 'scGross' && k !== 'aov' && k !== 'returns') : c.kpis, name: d2cSub || eboSub ? `${c.name} · ${d2cSub || eboSub}` : c.name, estDays: c.estimate ? num0(data[c.obj]?.estimatedDays) : 0, estTip: estTipFor(c.name, data[c.obj], view), chKey: c.dailyKeys.join(','), extras,
    ret,
  }), [c, id, extras, ret, data, cmpNote, scoped, amzView, view, d2cSub, offSub, eboSub])
  const ent = useMemo(() => entityRows(data, id, { sub: offlineSub, prevSub: prevAll?.subRev || null, d2cSub }), [data, id, offlineSub, prevAll, d2cSub])
  const entRows = id === 'amazon' && amzView === 'sc' ? ent.rows.filter(r => r.type === 'Seller Central') : id === 'amazon' && amzView === 'vc' ? ent.rows.filter(r => r.type === 'Vendor Central') : ent.rows
  // D2C net is the sum of its sub-channel nets (api/_d2cNet.js, applied in api/bq.js), so the table total equals the headline. Only a cached file built before that rule (gap above Rs 50,000) still needs a labelled row, until the next data refresh.
  const reconNet = id === 'shopify' && !d2cSub && entRows.length > 0 && entRows.every(r => r.net != null) ? view.netRevenueCalc - entRows.reduce((s, r) => s + r.net, 0) : 0
  const recon = Math.abs(reconNet) > 50000 ? { name: 'Reconciling difference (net basis)', net: reconNet, tip: 'This data file was built before the D2C net rule changed: the headline still uses the older channel-level calculation. The row disappears after the next data refresh, when the headline equals MyFrido + Mobility.' } : null
  const retStatus = v => channelReturnStatus(c.key, v)
  const catSub = d2cSub || offSub || null
  const catFetch = useMemo(() => (c.catDaily && catDailyFetch ? { key: `${id}|${catSub || ''}|${filters.start}|${filters.end}`, fetch: () => catDailyFetch(c.catDaily, catSub), ratio: view.totalRev > 0 ? view.netRevenueCalc / view.totalRev : 1 } : null), [c, id, catSub, filters.start, filters.end, catDailyFetch, view.totalRev, view.netRevenueCalc])
  const o = data[c.obj] || {}
  const estDays = c.estimate ? num0(o.estimatedDays) : 0
  const catSum = Object.values(view.catMap).reduce((t, v) => t + v.rev, 0)
  const estGap = c.estimate && estDays > 0 && view.totalRev - catSum > 1000 ? view.totalRev - catSum : 0
  const estFoot = estGap > 0 ? `Reported days only: ${fmt(view.totalRev - estGap)} of ${fmt(view.totalRev)} (the category, product and location tables leave out the ${fmt(estGap)} estimate)` : null

  const actions = useSalesActions({ data, filters, prevState, id, offlineSub, amzView })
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
      <SubRow subTabs={subTabs} onOpenAnalysis={id === 'shopify' ? onOpenAnalysis : null} hourly={id === 'shopify'} nl={mobNL} />
      <HeadlineCard data={view} filters={filters} prevState={chPrev} cfg={cfg} label={scoped ? `Amazon ${amzView === 'vc' ? 'Vendor' : 'Seller'} Central · Gross revenue incl. GST` : `${c.name} · gross revenue incl. GST`} />
      <SalesActions actions={actions} />
      {id === 'offline' && <OfflineBreakdownCard data={data} sub={offlineSub} />}
      <EntityTable emptyNote={ent.allUnmapped ? 'Store mapping not available yet: all EBO sales are untagged.' : ''} partialLabel="SC only" title={ent.title} rows={entRows} hasType={ent.hasType} returnLabel={ent.returnLabel} returnTip={ent.returnTip} netTip={id === 'amazon' && amzView === 'vc' ? '' : ent.netTip} netLabel={id === 'amazon' && amzView === 'vc' ? 'Ordered ex GST' : ''} recon={recon} status={retStatus} sub={id === 'ebo' ? 'stores come from the store master' : ''} />
      <MoversCard data={view} prevState={chPrev} />
      <WhatSold data={view} prevState={chPrev} note={id === 'amazon' ? 'Seller Central only' : null} foot={estFoot} />
      {id === 'amazon' && amzView === 'vc'
        ? <section className="card nt" aria-label="Where"><b>Vendor Central has no location data.</b> Switch to Overall or Seller Central to see where Amazon sells.</section>
        : <WhereCard data={d2cSub && !view.geoBySub ? { ...view, totalRev: channelTotals(data, id).rev } : view} prevState={chPrev} headNote={d2cSub && !view.geoBySub ? `all of D2C: the location data is not split by sub-channel yet` : null} geoFull={kind => <GeoTable kind={kind} view={view} />} />}
      
      {c.rich && <ReturnsCard data={data} id={id} d2cSub={d2cSub} ret={ret} prevRet={prevCh?.totalReturnPct ?? null} reasons={o.returnReasons || []} onOpenAnalysis={id === 'shopify' ? onOpenAnalysis : null} />}
      <DetailSection data={view} logos={logos} renderMatrix={renderMatrix} cat={catFetch} extra={c.rich ? reasonsNode : null} />
    </div>
  )
}
const SubRow = ({ subTabs, onOpenAnalysis, hourly = false, nl = null }) => (subTabs || onOpenAnalysis || hourly) ? (
  <div className="sr" role="tablist" aria-label="Sub-view">
    {subTabs?.opts.map(o => <button key={String(o.id)} type="button" role="tab" className="tb" aria-pressed={!!o.active} aria-selected={!!o.active} onClick={() => subTabs.onPick(o.id)}>{o.label}</button>)}
    <span className="sp" />
    {nl?.count > 0 && <span className="nlp" role="note" title={MOBILITY_NOT_LISTED_TIP} data-testid="mob-not-listed-pill">{mobilityNotListedPill(nl.count)}</span>}
    {hourly && <HourlyLink bare live className="ob live">Hourly sales</HourlyLink>}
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
