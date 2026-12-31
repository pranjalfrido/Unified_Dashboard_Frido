import { useMemo, useState, useEffect } from 'react'
import { Seg } from '../../sales/desktop/ui.jsx'
import { CardState } from '../../shell/Skeleton.jsx'
import { FilterPills } from '../../shell/FilterPills.jsx'
import Info from '../../overview/desktop/InfoTip.jsx'
import { fmtN, fmtBig, exportCSV } from '../../utils.js'
import { rsTotal, rsTotalCol, rsUnit } from '../../shell/rupees.js'
import { ADS_RULES } from '../../config/metricTargets.js'
import { beStatus, BE_COLOR, campaignRows, campaignPills, productPills, pctChange } from './adsV2Data.js'
import { money, chColor } from './adsFmt.js'
import { netRoas, netTotal, NET_PENDING_TIP } from '../../adsNetRevenue.js'
import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import { useViewTracked } from '../../viewTrack.js'

const TOP_N = 10

const dash = <span className="mu">—</span>

// "▲ 16.9%" in one pill. good = true green, false red; neutral = grey (spend: up is not automatically good).
function VsPill({ value, lowerIsBetter = false, neutral = false }) {
  if (value == null || !Number.isFinite(value)) return dash
  const r = Math.round(Math.abs(value) * 10) / 10
  const zero = r === 0
  const good = lowerIsBetter ? value < 0 : value > 0
  return <span className={`vp ${zero || neutral ? 'nu' : good ? 'up' : 'dn'}`}>{zero ? '' : value > 0 ? '▲ ' : '▼ '}{r.toFixed(1)}%</span>
}

function useSort(def, dir = -1) {
  const [s, setS] = useState({ key: def, dir })
  const sortBy = key => setS(p => (p.key === key ? { key, dir: -p.dir } : { key, dir: -1 }))
  const arrow = key => (s.key === key ? (s.dir < 0 ? ' ▼' : ' ▲') : '')
  const sort = (rows, get) => [...rows].sort((a, b) => {
    const x = get(a, s.key), y = get(b, s.key)
    if (typeof x === 'string' || typeof y === 'string') return s.dir * String(x ?? '').localeCompare(String(y ?? ''))
    return s.dir * ((x == null ? -Infinity : x) - (y == null ? -Infinity : y))
  })
  return { sortBy, arrow, sort, key: s.key }
}

function RoasCell({ roas, be, none = false }) {
  if (none) return dash
  if (!(roas > 0)) return dash
  const st = beStatus(roas, be)
  return (
    <span className="roas" style={st.kind === 'bad' ? { color: BE_COLOR.bad } : undefined}>
      <b>{roas.toFixed(2)}x</b>
      <small>{be === Infinity ? '· BE none' : be != null ? `· BE ${be.toFixed(2)}x` : ''}</small>
    </span>
  )
}

const Th = ({ children, k, sort, cls = 'r', w }) => (
  <th className={cls + (k ? ' th-s' : '')} style={w ? { width: w } : undefined} onClick={k ? () => sort.sortBy(k) : undefined} aria-sort={k && sort.key === k ? 'descending' : undefined}>{children}{k ? sort.arrow(k) : ''}</th>
)

// ── Channels (Overall) / Platforms (channel tabs) — v14 design ──────────────────────────────────────────────────────
const BE_AT = 40 // the breakeven tick always sits at 40% of the track, so every row reads "how far past breakeven"
const Chg = ({ value }) => (value == null ? null : <span className="vp nu">{value >= 0 ? '▲' : '▼'} {Math.abs(value).toFixed(1)}%</span>)

// Totals in Cr / L / K with one unit per column (rsTotalCol, src/shell/rupees.js); per-unit values (cost / order) in whole rupees (rsUnit).

// Channels table, one line per row: Channel · Ad spend · vs prev · Share of spend · Sales · vs prev · ROAS · Breakeven · Headroom · Cost/order · Orders.
// Side notes live in the row's info icon, not in a second line. Headroom = how far ROAS sits above (+) or below (−) breakeven; the thin bar
// next to it is that same ratio with the breakeven tick at 40%.
function HeadBar({ roas, be, pending, none }) {
  const st = beStatus(roas, be)
  const kind = pending || none ? 'none' : st.kind
  if (pending) return <span className="shm" role="status" aria-label="Loading breakeven" />
  if (kind === 'none') return dash
  const col = BE_COLOR[kind]
  const w = be != null && be !== Infinity && roas > 0 ? Math.min(100, roas / be * BE_AT) : 0
  return (
    <span className="hdr">
      <b style={{ color: col }}>{be === Infinity ? 'below' : `${st.pct >= 0 ? '+' : '−'}${Math.round(Math.abs(st.pct))}%`}</b>
      <span className="rtrk thin" aria-hidden="true"><i className="rf" style={{ width: `${Math.max(2, w)}%`, background: col }} /><i className="rt40" /></span>
    </span>
  )
}

export function ChannelsTable({ title, subtitle, rows, total, kind, onOpen, notes = [], ordersInfo, bePending = () => false, noBe = () => false, roasInfo, rowNotes = {}, logos = {} }) {
  const [open, setOpen] = useState(null)
  const exportIt = () => exportCSV(rows.map(r => ({ [kind]: r.label, Spend: Math.round(r.spend), 'Spend previous period': r.prevSpend != null ? Math.round(r.prevSpend) : '', 'Share of spend %': r.share != null ? +r.share.toFixed(1) : '', 'Revenue ex GST': r.rev != null ? Math.round(r.rev) : '', ROAS: r.roas > 0 ? +r.roas.toFixed(2) : '', 'Breakeven ROAS': r.be != null && r.be !== Infinity ? +r.be.toFixed(2) : '', Orders: r.orders != null ? Math.round(r.orders) : '', 'Cost per order': r.cpo != null ? Math.round(r.cpo) : '', Clicks: r.clicks ?? '', 'CTR %': r.ctr != null ? +r.ctr.toFixed(2) : '', CPC: r.cpc != null ? +r.cpc.toFixed(2) : '' })), `ads_${kind.toLowerCase()}_${title.toLowerCase().replace(/\W+/g, '_')}.csv`)
  useEffect(() => { window.__adsExportChannels = exportIt; return () => { delete window.__adsExportChannels } })
  const tog = id => setOpen(o => (o === id ? null : id))
  const NCOL = 11
  const rsSp = rsTotalCol([...rows.map(r => r.spend), total?.spend]), rsRv = rsTotalCol([...rows.map(r => r.rev), total?.rev]) // totals in Cr / L / K, one unit per column
  const spendChg = (cur, prev) => (prev > 0 ? <Chg value={pctChange(cur, prev)} /> : dash)
  const salesChg = (cur, prev) => (prev > 0 ? <VsPill value={pctChange(cur, prev)} /> : dash)
  const share = v => (v == null ? dash : `${v.toFixed(1)}%`)
  const noBeTip = r => { const n = rowNotes[r.id]; return n && /breakeven/i.test(n) ? `${r.label}: ${n}. ROAS is shown without a breakeven.` : `No breakeven ROAS for ${r.label}: there is no P&L margin to base it on.` }
  const viewAdsChannelsTable = useViewTracked('view_ads_channels_table')
  return (
    <section ref={viewAdsChannelsTable} className="card tcard" aria-label={title}>
      <div className="ct"><div><h3>{title}</h3><span className="s">{subtitle}</span></div></div>
      <div className="tw ctw">
        <table className="atbl ctab ch11">
          <thead><tr>
            <th className="l" style={{ width: '16%' }}>{kind}</th>
            <th className="r">Ad spend ▼</th><th className="r">vs prev</th><th className="r">Share of spend</th>
            <th className="r">Sales</th><th className="r">vs prev</th>
            <th className="r">ROAS</th>
            <th className="r">Breakeven{roasInfo && <> <Info text={roasInfo} label="Breakeven" /></>}</th>
            <th className="r">Headroom</th>
            <th className="r">Cost / order{ordersInfo && <> <Info text={ordersInfo} label="Orders" /></>}</th>
            <th className="r">Orders</th>
          </tr></thead>
          <tbody>
            {rows.map(r => {
              const zero = !(r.spend > 0)
              const isOpen = open === r.id
              const rawNote = rowNotes[r.id] ?? r.note ?? r.sub
              const note = rawNote && !(noBe(r) && /breakeven/i.test(rawNote)) ? rawNote : null
              const nameCell = (
                <td className="l"><div className="nm"><span className="chk" style={{ opacity: zero ? 0.5 : 1 }}><i className="av2-dot" style={{ background: chColor(r.id) }} />{logos[r.id] ? <img src={logos[r.id]} alt="" className="lgi" /> : null}</span><b style={zero ? { color: '#76807b' } : undefined}>{r.label}</b>{note && <Info text={note} label={`About ${r.label}`} />}</div></td>
              )
              if (zero) {
                return (
                  <tr key={r.id} className="zero">{nameCell}<td className="mu sm" colSpan={NCOL - 1}><i>no ad spend this period{r.rev > 0 ? ` · ${rsRv(r.rev)} sales` : ''}</i></td></tr>
                )
              }
              const detail = [['Clicks', r.clicks > 0 ? fmtBig(r.clicks) : '—'], ['Impressions', r.impressions > 0 ? fmtBig(r.impressions) : '—'], ['CTR', r.ctr != null ? `${r.ctr.toFixed(2)}%` : '—'], ['CPC', r.cpc != null ? `₹${r.cpc.toFixed(2)}` : '—'], ['Breakeven ROAS', r.be != null && r.be !== Infinity ? `${r.be.toFixed(2)}x` : 'none']]
              const pend = bePending(r), nb = noBe(r)
              return [
                <tr key={r.id} className={`clk${isOpen ? ' op' : ''}`} onClick={() => tog(r.id)} tabIndex={0} aria-expanded={isOpen} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(r.id) } }}>
                  {nameCell}
                  <td className="r"><b>{rsSp(r.spend)}</b></td>
                  <td className="r">{spendChg(r.spend, r.prevSpend)}</td>
                  <td className="r">{share(r.share)}</td>
                  <td className="r">{r.rev == null ? dash : <b>{rsRv(r.rev)}</b>}</td>
                  <td className="r">{r.rev == null ? dash : salesChg(r.rev, r.prevRev)}</td>
                  <td className="r">{r.roas > 0 ? <b>{r.roas.toFixed(2)}x</b> : dash}</td>
                  <td className="r">{pend ? <span className="shm" role="status" aria-label="Loading breakeven" /> : nb || r.be == null || r.be === Infinity ? <span className="nbe">—<Info text={r.be === Infinity ? `No breakeven for ${r.label}: its margin does not cover any ROAS.` : noBeTip(r)} label="Why no breakeven" /></span> : `${r.be.toFixed(2)}x`}</td>
                  <td className="r">{r.roas > 0 ? <HeadBar roas={r.roas} be={r.be} pending={pend} none={nb} /> : dash}</td>
                  <td className="r">{r.cpo != null ? rsUnit(r.cpo) : dash}</td>
                  <td className="r">{r.orders != null ? fmtN(Math.round(r.orders)) : dash}</td>
                </tr>,
                isOpen && (
                  <tr key={`${r.id}-d`} className="dt"><td colSpan={NCOL}><div className="dl">{detail.map(([k, v]) => <span key={k}>{k} <b>{v}</b></span>)}{onOpen && <button type="button" className="lk" onClick={() => onOpen(r.id)}>Open {r.label} ›</button>}</div></td></tr>
                ),
              ]
            })}
          </tbody>
          <tfoot><tr className="tot">
            <td className="l"><b>{total.label}</b></td>
            <td className="r"><b>{rsSp(total.spend)}</b></td>
            <td className="r">{spendChg(total.spend, total.prevSpend)}</td>
            <td className="r"><b>100%</b></td>
            <td className="r">{total.rev == null ? dash : <b>{rsRv(total.rev)}</b>}</td>
            <td className="r">{total.rev == null ? dash : salesChg(total.rev, total.prevRev)}</td>
            <td className="r">{total.roas > 0 ? <b>{total.roas.toFixed(2)}x</b> : dash}</td>
            <td className="r">{dash}</td>
            <td className="r">{dash}</td>
            <td className="r">{total.cpo != null ? <b>{rsUnit(total.cpo)}</b> : dash}</td>
            <td className="r">{total.orders != null ? <b>{fmtN(Math.round(total.orders))}</b> : dash}</td>
          </tr></tfoot>
        </table>
      </div>
      <p className="foot">{notes.join(' · ')}</p>
    </section>
  )
}

// ── Ads watchlist ───────────────────────────────────────────────────────────────────────────────────────────────
export function WatchTable({ watch, prevLabel, onShow, rulesLines, unattributed = 0 }) {
  const [pop, setPop] = useState(false)
  const R = ADS_RULES
  if (!watch) return null
  const bar = r => (r.id === 'loss' ? 'ROAS below P&L breakeven' : r.id === 'nosales' ? `ROAS < ${R.noSalesRoas}x, spend ≥ ₹${R.noSalesSpend / 1000} K` : r.id === 'unattr' ? `> ${R.unattributedShare * 100}% of spend` : `vs ${prevLabel}`)
  const dotColor = r => (r.count > 0 ? (r.red ? '#c0392b' : '#b7791f') : '#9aa39e')
  const cell = r => {
    if (r.id === 'unattr') return { count: r.valueText, impact: r.count > 0 ? <b style={{ color: '#c0392b' }}>{money(unattributed)}</b> : '—', detail: r.count > 0 ? 'not tagged to a product' : 'all spend linked', act: r.count > 0 ? { label: 'Show campaigns ›', to: 'campaigns', pill: 'unlinked' } : null }
    if (r.id === 'cpcup') return { count: '—', impact: r.line?.replace(' vs previous period', '').replace('CPC ', 'CPC ') || '—', detail: r.count > 0 ? 'triggered' : `${r.valueText.startsWith('▼') ? 'down' : 'up'} ${r.valueText.slice(1)}, not triggered`, act: null }
    if (r.count === 0) return { count: <b>0</b>, impact: '—', detail: 'all clear', act: null }
    const what = r.id === 'loss' ? 'loss' : r.id === 'nosales' ? 'spend' : 'revenue'
    return { count: <b>{r.count} {r.count === 1 ? 'product' : 'products'}</b>, impact: <b style={{ color: '#c0392b' }}>{money(r.impact)} {what}</b>, detail: r.id === 'loss' ? `${money(r.revenue)} spend` : r.id === 'nosales' ? `${money(r.revenue)} revenue` : `at the old ROAS · ${money(r.revenue)} spend`, act: { label: 'Show products ›', to: 'products', pill: r.id } }
  }
  return (
    <section className="card tcard" aria-label="Ads watchlist" id="ads-watch">
      <div className="ct"><div><h3>Ads watchlist</h3> <span className="s"><b style={{ color: watch.triggered ? '#c0392b' : '#2f7a55' }}>{watch.triggered} of {watch.rules.length} rules</b> triggered · {watch.flaggedProducts} {watch.flaggedProducts === 1 ? 'product' : 'products'}{watch.smallCount ? ` · ${watch.smallCount} small products not checked` : ''}</span></div>
        <div style={{ position: 'relative' }}>
          <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={pop} onClick={() => setPop(p => !p)}>Rules ▾</button>
          {pop && <div className="pop" role="dialog" aria-label="Watchlist rules" style={{ width: 330 }}>{rulesLines.map(l => <div key={l} className="pl">{l.replace(/Unattributed spend/g, 'Not linked to a product')}</div>)}</div>}
        </div>
      </div>
      <div className="tw">
        <table className="atbl watch">
          <thead><tr><th className="l">Rule</th><th className="l">Bar</th><th className="r">Count</th><th className="r">Impact</th><th className="r">Detail</th><th /></tr></thead>
          <tbody>
            {watch.rules.map(r0 => {
              const r = r0
              const c = cell(r)
              return (
                <tr key={r.id}>
                  <td className="l"><span className="dot" style={{ background: dotColor(r) }} /><b>{r.id === 'unattr' ? 'Not linked to a product' : r.name}</b></td>
                  <td className="l mu">{bar(r)}</td>
                  <td className="r">{c.count}</td>
                  <td className="r">{c.impact}</td>
                  <td className="r mu">{c.detail}</td>
                  <td className="r">{c.act && <button type="button" className="lk" onClick={() => onShow(c.act.to, c.act.pill)}>{c.act.label}</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="foot">Click a rule to jump to the campaigns or products it flags</p>
    </section>
  )
}
// ── Campaigns ───────────────────────────────────────────────────────────────────────────────────────────────────
// below 1280 px the wide tables start with their less-used columns hidden (still available in Columns ▾)
function useNarrow(px = 1280) {
  const [n, setN] = useState(() => typeof window !== 'undefined' && window.innerWidth < px)
  useEffect(() => {
    const on = () => setN(window.innerWidth < px)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [px])
  return n
}

export function CampaignsTable({ campaigns, status, onRetry, tabLabel, platforms, productRows, beByProd, flagsByKey, prevByProd, prevLabel, tabSpend, pillRef, filtered, hasLink, selCat = [], selSubCat = [] }) {
  const [pill, setPill] = pillRef
  const [plat, setPlat] = useState('All')
  const [q, setQ] = useState('')
  const [colsOpen, setColsOpen] = useState(false)
  const narrow = useNarrow()
  const va = useViewAll()
  const [colPick, setColPick] = useState({})
  const cols = { impressions: false, cpm: false, ctr: !narrow, cpc: !narrow, ...colPick }
  const setCols = f => setColPick(f(cols))
  const sort = useSort('spend')
  const allRows = useMemo(() => campaignRows({ campaigns, platforms, productRows, beByProd, flagsByKey, prevByProd }), [campaigns, platforms, productRows, beByProd, flagsByKey, prevByProd])
  // under a category / sub-category filter only campaigns linked to a matching product are listed
  const all = useMemo(() => (filtered ? allRows.filter(r => r.linked && (!selSubCat.length || r.products.some(x => selSubCat.includes(x))) && (!selCat.length || r.categories.some(x => selCat.includes(x)))) : allRows), [allRows, filtered, selCat, selSubCat])
  const pills = useMemo(() => campaignPills(all), [all])
  const platList = useMemo(() => [...new Set(all.map(r => r.platform))], [all])
  const nOf = useMemo(() => { const m = {}; campaigns.forEach(c => { if (!platforms || platforms.includes(c.platform)) m[c.platform] = Math.max(m[c.platform] || 0, c.nPlatform || 0) }); return Object.values(m).reduce((s, v) => s + v, 0) }, [campaigns, platforms])
  const test = pills.find(p => p.id === pill)?.test || (() => true)
  const ql = q.trim().toLowerCase()
  const rows = useMemo(() => sort.sort(all.filter(r => test(r) && (plat === 'All' || r.platform === plat) && (!ql || r.name.toLowerCase().includes(ql) || r.products.join(' ').toLowerCase().includes(ql))), (r, k) => (k === 'name' ? r.name : k === 'vs' ? pctChange(r.spend, r.prevSpend) : k === 'product' ? r.products[0] || '' : k === 'roas' ? r.productRoas : r[k])), [all, pill, plat, ql, sort.key]) // eslint-disable-line react-hooks/exhaustive-deps -- sort carries its state
  const tot = useMemo(() => { const s = rows.reduce((a, r) => a + r.spend, 0), c = rows.reduce((a, r) => a + (r.clicks || 0), 0), i = rows.reduce((a, r) => a + (r.impressions || 0), 0), p = rows.reduce((a, r) => a + (r.prevSpend || 0), 0); return { spend: s, clicks: c, impressions: i, prev: rows.every(r => r.prevSpend != null) ? p : null, ctr: i > 0 ? c / i * 100 : null, cpc: c > 0 ? s / c : null, cpm: i > 0 ? s / i * 1000 : null } }, [rows])
  const exportIt = () => exportCSV(rows.map(r => ({ Platform: r.platform, 'Ad type': r.adType, Campaign: r.name, 'Linked product': r.products.join(' | '), Spend: Math.round(r.spend), 'Spend previous period': r.prevSpend ?? '', Clicks: r.clicks, Impressions: r.impressions, 'CTR %': r.ctr, CPC: r.cpc, 'Product ROAS': r.productRoas != null && r.productRoas > 0 ? +r.productRoas.toFixed(2) : '', 'Breakeven ROAS': r.be != null && r.be !== Infinity ? +r.be.toFixed(2) : '', Flags: [...r.flagIds, ...(r.linked ? [] : ['not linked'])].join(', ') })), 'ads_campaigns.csv')
  const rsSp = rsTotalCol([...rows.map(r => r.spend), tot.spend])
  useEffect(() => { window.__adsExportCampaigns = exportIt; return () => { delete window.__adsExportCampaigns } })
  const flagChip = r => {
    const chips = []
    if (!r.linked) chips.push(<span key="nl" className="chip amber">Not linked</span>)
    r.flagIds.forEach(id => chips.push(<span key={id} className={`chip ${id === 'loss' || id === 'nosales' ? 'red' : 'amber'}`}>{id === 'loss' ? 'Loss' : id === 'nosales' ? 'No sales' : 'ROAS ↓'}</span>))
    if (chips.length <= 1) return chips
    return [chips[0], <span key="more" className="mu sm"> +{chips.length - 1}</span>]
  }
  const behind = !filtered && tabSpend > 0 && all.reduce((s, r) => s + r.spend, 0) > tabSpend + 1
  const share = tabSpend > 0 ? all.reduce((s, r) => s + r.spend, 0) / tabSpend * 100 : null
  return (
    <section className="card tcard" aria-label="Campaigns" id="ads-campaigns">
      <div className="ct"><div><h3>Campaigns · {tabLabel}</h3> <span className="s">{filtered ? `${all.length} campaigns linked to the filter (from each platform's top 50)` : `Top ${all.length}${nOf > all.length ? ` of ${fmtN(nOf)}` : ''} campaigns`} · by spend{share != null ? ` · ${share.toFixed(0)}% of the ${money(tabSpend)} ad spend` : ''}</span></div>
        <div className="tools" style={{ margin: 0 }}>
          {platList.length > 1 && <select className="inp" aria-label="Platform" value={plat} onChange={e => setPlat(e.target.value)}><option value="All">Platform: All</option>{platList.map(p => <option key={p} value={p}>{p}</option>)}</select>}
          <input className="inp" type="search" placeholder="Search campaign" aria-label="Search campaign" value={q} onChange={e => setQ(e.target.value)} />
          <div style={{ position: 'relative' }}>
            <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={colsOpen} onClick={() => setColsOpen(o => !o)}>Columns ▾</button>
            {colsOpen && <div className="pop" style={{ width: 170 }}>{[['ctr', 'CTR'], ['cpc', 'CPC'], ['impressions', 'Impressions'], ['cpm', 'CPM']].map(([k, l]) => <label key={k}><input type="checkbox" checked={cols[k]} onChange={() => setCols(c => ({ ...c, [k]: !c[k] }))} /> {l}</label>)}</div>}
          </div>
        </div>
      </div>
      <div className="pills"><FilterPills label="Campaign filters" options={pills.map(p => ({ id: p.id, label: p.label, count: p.n }))} value={pill} onChange={setPill} /></div>
      {filtered && <div className="note">Filtered: only campaigns linked to a matching product are listed (all-products campaigns are left out). Clicks, CTR and CPC are the campaign's own, not split by category.</div>}
      <div className="tw">
        <table className="atbl camp">
          <thead><tr>
            <Th k="name" sort={sort} cls="l" w="24%">Campaign</Th><Th k="product" sort={sort} cls="l" w="19%">Linked product</Th>
            <Th k="spend" sort={sort}>Spend</Th><Th k="vs" sort={sort}>vs prev</Th><Th k="clicks" sort={sort}>Clicks</Th>
            {cols.impressions && <Th k="impressions" sort={sort}>Impressions</Th>}
            {cols.ctr && <Th k="ctr" sort={sort}>CTR</Th>}{cols.cpc && <Th k="cpc" sort={sort}>CPC</Th>}{cols.cpm && <Th k="cpm" sort={sort}>CPM</Th>}
            <Th k="roas" sort={sort}>Product ROAS</Th><th className="l" style={{ width: 96 }}>Flags</th>
          </tr></thead>
          <tbody>
            {rows.slice(0, TOP_N).map(r => (
              <tr key={r.key}>
                <td className="l"><div className="cn w2" title={r.name}>{r.name}</div></td>
                <td className="l">{r.linked ? (r.productCount === 1 ? <><div className="cn" title={r.products[0]}>{r.products[0]}</div><div className="mu sm">{r.category}</div></> : <span title={r.products.join(', ')}>{r.productCount} products<div className="mu sm">hover for names</div></span>) : <><div>Not linked to a product</div><div className="mu sm">e.g. all-products sale campaign</div></>}</td>
                <td className="r b">{rsSp(r.spend)}</td>
                <td className="r">{r.prevSpend != null && r.prevSpend > 0 ? <VsPill value={pctChange(r.spend, r.prevSpend)} neutral /> : dash}</td>
                <td className="r">{r.clicks > 0 ? fmtBig(r.clicks) : dash}</td>
                {cols.impressions && <td className="r">{r.impressions > 0 ? fmtBig(r.impressions) : dash}</td>}
                {cols.ctr && <td className="r">{r.ctr > 0 ? `${r.ctr.toFixed(2)}%` : dash}</td>}
                {cols.cpc && <td className="r">{r.cpc > 0 ? `₹${r.cpc.toFixed(2)}` : dash}</td>}
                {cols.cpm && <td className="r">{r.cpm != null ? `₹${Math.round(r.cpm)}` : dash}</td>}
                <td className="r">{r.productCount === 1 && r.productRoas > 0 ? <RoasCell roas={r.productRoas} be={r.be} /> : dash}</td>
                <td className="l">{flagChip(r)}</td>
              </tr>
            ))}
            {rows.length === 0 && (status === 'loading' || status === 'idle' || status === 'error')
              ? <tr><td colSpan={11}><CardState loading={status !== 'error'} error={status === 'error' ? true : null} retry={onRetry} shape="table" height={230} label="Loading campaigns" keepHeight={false} /></td></tr>
              : rows.length === 0 && <tr><td colSpan={11} className="empty">No campaigns match.</td></tr>}
          </tbody>
          <tfoot><tr className="tot">
            <td className="l" colSpan={2}><b>Total · {rows.length} campaigns</b> <span className="mu sm">{tabLabel}</span></td>
            <td className="r b">{rsSp(tot.spend)}</td><td className="r">{tot.prev > 0 ? <VsPill value={pctChange(tot.spend, tot.prev)} neutral /> : dash}</td>
            <td className="r b">{tot.clicks > 0 ? fmtBig(tot.clicks) : dash}</td>
            {cols.impressions && <td className="r b">{tot.impressions > 0 ? fmtBig(tot.impressions) : dash}</td>}
            {cols.ctr && <td className="r b">{tot.ctr != null ? `${tot.ctr.toFixed(2)}%` : dash}</td>}{cols.cpc && <td className="r b">{tot.cpc != null ? `₹${tot.cpc.toFixed(2)}` : dash}</td>}
            {cols.cpm && <td className="r b">{tot.cpm != null ? `₹${Math.round(tot.cpm)}` : dash}</td>}
            <td /><td />
          </tr></tfoot>
        </table>
      </div>
      {rows.length > TOP_N && <div className="vaf"><span>Top {TOP_N} of {fmtN(rows.length)} campaigns</span><button type="button" className="lk" onClick={va.show}>View all {fmtN(rows.length)} →</button></div>}
      {va.open && <ViewAllModal title={`Campaigns · ${tabLabel}`} sub="Sorted as in the table" noun="campaigns" rows={rows} rowKey={r => r.key} fileName="ads_campaigns" onClose={va.close} columns={[
        { key: 'name', label: 'Campaign', value: r => r.name },
        { key: 'platform', label: 'Platform', value: r => r.platform },
        { key: 'product', label: 'Linked product', value: r => (r.linked ? r.products.join(', ') : '—') },
        { key: 'spend', label: 'Spend', num: true, value: r => Math.round(r.spend), render: r => rsSp(r.spend) },
        { key: 'vs', label: 'vs prev', num: true, value: r => (r.prevSpend > 0 ? pctChange(r.spend, r.prevSpend) : null), render: r => (r.prevSpend > 0 ? `${pctChange(r.spend, r.prevSpend) >= 0 ? '▲' : '▼'} ${Math.abs(pctChange(r.spend, r.prevSpend)).toFixed(1)}%` : '—') },
        { key: 'clicks', label: 'Clicks', num: true, value: r => r.clicks || 0, render: r => (r.clicks > 0 ? fmtN(Math.round(r.clicks)) : '—') },
        { key: 'ctr', label: 'CTR', num: true, value: r => r.ctr || 0, render: r => (r.ctr > 0 ? `${r.ctr.toFixed(2)}%` : '—') },
        { key: 'cpc', label: 'CPC', num: true, value: r => r.cpc || 0, render: r => (r.cpc > 0 ? `₹${r.cpc.toFixed(2)}` : '—') },
        { key: 'roas', label: 'Product ROAS', num: true, value: r => (r.productCount === 1 ? r.productRoas || 0 : 0), render: r => (r.productCount === 1 && r.productRoas > 0 ? `${r.productRoas.toFixed(2)}x` : '—') },
      ]} />}
      {behind && <p className="foot mu">Campaign report is newer than the hourly spend file; totals will match when it catches up.</p>}
      <p className="foot tfoot-l"><span>ROAS is shown for the product a campaign is linked to (total sales ÷ that product's spend). Campaign-level sales aren't reported by every platform. vs prev = {prevLabel}.{!hasLink ? ' Linked product is not available for this range.' : ''}</span><button type="button" className="lk" onClick={exportIt}>Export CSV ↓</button></p>
    </section>
  )
}

// ── Products / Categories ───────────────────────────────────────────────────────────────────────────────────────
export function ProductsTable({ tabLabel, productRows, categoryRows, extraRows, unattributed, totalSpend, beByProd, flagsByKey, prevByProd, prevByCat, prevLabel, pillRef, filtered }) {
  const [pill, setPill] = pillRef
  const [view, setView] = useState('products')
  const [q, setQ] = useState('')
  const sort = useSort('spend')
  const va = useViewAll()
  const isP = view === 'products'
  const base = isP ? productRows : categoryRows
  const pills = useMemo(() => productPills(base, flagsByKey), [base, flagsByKey])
  const ql = q.trim().toLowerCase()
  const keyOf = r => `${r.category}::${r.subCategory}`
  const flags = r => (isP ? flagsByKey[keyOf(r)] || [] : [])
  const rows = useMemo(() => {
    const list = base.filter(r => (!isP || pill === 'all' || flags(r).includes(pill)) && (!ql || `${r.category} ${r.subCategory || ''}`.toLowerCase().includes(ql)))
    return sort.sort(list, (r, k) => (k === 'category' ? r.category : k === 'product' ? r.subCategory || '' : k === 'vs' ? pctChange(r.spend, (isP ? prevByProd?.[r.subCategory] : prevByCat?.[r.category])?.spend) : k === 'rvs' ? roasVsPrev(r) : k === 'share' ? r.spend : k === 'net' ? r.netRevenue : k === 'nroas' ? netRoas(r.netRevenue, r.spend) : r[k]))
  }, [base, pill, ql, view, sort.key]) // eslint-disable-line react-hooks/exhaustive-deps -- sort carries its state
  function roasVsPrev(r) { const p = isP ? prevByProd?.[r.subCategory] : prevByCat?.[r.category]; return p && p.spend > 0 && p.revenue > 0 && r.roas > 0 ? pctChange(r.roas, p.revenue / p.spend) : null }
  const extra = pill === 'all' && !ql ? extraRows : []
  const sumSpend = rows.reduce((s, r) => s + (r.spend || 0), 0) + extra.reduce((s, r) => s + (r.spend || 0), 0)
  const sumRev = rows.reduce((s, r) => s + (r.revenue || 0), 0) + extra.reduce((s, r) => s + (r.revenue || 0), 0)
  const full = pill === 'all' && !ql
  // E2: Net revenue / Net ROAS (null = the cache has no net inputs yet, shown as a dash with a note)
  const nt = netTotal(rows, extra)
  const noNet = <span className="mu" title={NET_PENDING_TIP}>—</span>
  const netCell = r => (r.netRevenue != null && r.netRevenue > 0 ? rsNt(r.netRevenue) : noNet)
  const nroasCell = r => { const v = netRoas(r.netRevenue, r.spend); return v != null ? `${v.toFixed(2)}x` : noNet }
  const totSpend = full ? sumSpend + unattributed : sumSpend
  const rsSp = rsTotalCol([...rows.map(r => r.spend), ...extra.map(r => r.spend), totSpend]), rsRv = rsTotalCol([...rows.map(r => r.revenue), ...extra.map(r => r.revenue), sumRev]), rsNt = rsTotalCol([...rows.map(r => r.netRevenue), ...extra.map(r => r.netRevenue), nt.net])
  const unPct = totalSpend > 0 ? unattributed / totalSpend * 100 : 0
  const exportIt = () => exportCSV(rows.map(r => ({ Category: r.category, ...(isP ? { Product: r.subCategory } : {}), Spend: Math.round(r.spend || 0), 'Revenue ex GST': Math.round(r.revenue || 0), 'Net revenue ex GST': r.netRevenue != null ? Math.round(r.netRevenue) : '', ROAS: r.roas > 0 ? +r.roas.toFixed(2) : '', 'Net ROAS': netRoas(r.netRevenue, r.spend) != null ? +netRoas(r.netRevenue, r.spend).toFixed(2) : '', 'Breakeven ROAS': isP && beByProd?.[r.subCategory] != null && beByProd[r.subCategory] !== Infinity ? +beByProd[r.subCategory].toFixed(2) : '', Flags: flags(r).join(', ') })), isP ? 'ads_products.csv' : 'ads_categories.csv')
  useEffect(() => { window.__adsExportProducts = exportIt; return () => { delete window.__adsExportProducts } })
  return (
    <section className="card tcard" aria-label="Products" id="ads-products">
      <div className="ct"><div><h3>{isP ? 'Products' : 'Categories'} · {tabLabel}</h3> <span className="s">{rows.length} {isP ? 'products' : 'categories'} · by spend</span></div>
        <div className="tools" style={{ margin: 0 }}><Seg value={view} onChange={v => { setView(v); setPill('all') }} options={[['products', 'Products'], ['categories', 'Categories']]} label="View" />
          <input className="inp" type="search" placeholder="Search" aria-label="Search products" value={q} onChange={e => setQ(e.target.value)} /></div>
      </div>
      {isP && <div className="pills"><FilterPills label="Product filters" options={pills.map(p => ({ id: p.id, label: p.label, count: p.n }))} value={pill} onChange={setPill} /></div>}
      {unattributed > 0 && <div className="note"><b>{money(unattributed)} ({unPct.toFixed(1)}%)</b> of spend isn't linked to a product — e.g. "all products" sale campaigns. Product ROAS uses linked spend only; the Total includes it.</div>}
      {filtered && <div className="note">Filtered by category: spend and revenue only; the previous-period columns are not filtered.</div>}
      <div className="tw">
        <table className="atbl prod">
          <thead><tr>
            <Th k="category" sort={sort} cls="l" w="11%">Category</Th>
            {isP && <Th k="product" sort={sort} cls="l" w="38%">Product</Th>}
            <Th k="spend" sort={sort} w="1%">Spend</Th><Th k="share" sort={sort} w="1%">Share</Th><Th k="vs" sort={sort} w="1%">vs prev</Th><Th k="revenue" sort={sort} w="1%">Revenue</Th><Th k="net" sort={sort} w="1%"><span title="Revenue ex GST after cancellations, returns / RTO and CIR">Net revenue</span></Th><Th k="roas" sort={sort} w="1%">ROAS</Th><Th k="nroas" sort={sort} w="1%"><span title="Net revenue ÷ spend">Net ROAS</span></Th><Th k="rvs" sort={sort} w="1%">ROAS vs prev</Th>{isP && <th className="l" style={{ width: 72 }}>Flags</th>}
          </tr></thead>
          <tbody>
            {rows.slice(0, TOP_N).map(r => {
              const be = isP ? beByProd?.[r.subCategory] ?? null : null
              const p = isP ? prevByProd?.[r.subCategory] : prevByCat?.[r.category]
              const f = flags(r)
              return (
                <tr key={keyOf(r)}>
                  <td className="l mu">{r.category}</td>
                  {isP && <td className="l"><div className="cn" title={r.subCategory}>{r.subCategory}</div></td>}
                  <td className="r b">{rsSp(r.spend)}</td>
                  <td className="r mu">{totalSpend > 0 ? `${((r.spend || 0) / totalSpend * 100).toFixed(1)}%` : '—'}</td>
                  <td className="r">{p && p.spend > 0 ? <VsPill value={pctChange(r.spend, p.spend)} neutral /> : dash}</td>
                  <td className="r">{rsRv(r.revenue)}</td>
                  <td className="r">{netCell(r)}</td>
                  <td className="r">{r.roas > 0 ? <RoasCell roas={r.roas} be={isP ? be : null} /> : dash}</td>
                  <td className="r">{nroasCell(r)}</td>
                  <td className="r">{roasVsPrev(r) != null ? <VsPill value={roasVsPrev(r)} /> : dash}</td>
                  {isP && <td className="l">{f.length ? <><span className={`chip ${f[0] === 'roasdown' ? 'amber' : 'red'}`}>{f[0] === 'loss' ? 'Loss' : f[0] === 'nosales' ? 'No sales' : 'ROAS ↓'}</span>{f.length > 1 && <span className="mu sm"> +{f.length - 1}</span>}</> : null}</td>}
                </tr>
              )
            })}
            {extra.map(r => (
              <tr key={r.label} className="xtra"><td className="l mu">{r.category}</td>{isP ? <td className="l"><div className="cn">{r.label}</div></td> : null}<td className="r b">{r.spend > 0 ? rsSp(r.spend) : dash}</td><td className="r mu">{r.spend > 0 && totalSpend > 0 ? `${(r.spend / totalSpend * 100).toFixed(1)}%` : '—'}</td><td className="r">{dash}</td><td className="r">{rsRv(r.revenue)}</td><td className="r">{netCell(r)}</td><td className="r">{r.roas > 0 ? `${r.roas.toFixed(2)}x` : dash}</td><td className="r">{nroasCell(r)}</td><td className="r">{dash}</td>{isP && <td />}</tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={11} className="empty">No products match.</td></tr>}
          </tbody>
          <tfoot><tr className="tot">
            <td className="l" colSpan={isP ? 2 : 1}><b>Total · {tabLabel}</b>{full && unattributed > 0 && <span className="mu sm"> incl. {rsTotal(unattributed)} not linked to a product</span>}</td>
            <td className="r b">{rsSp(totSpend)}</td><td className="r">{full ? '100%' : totalSpend > 0 ? `${(totSpend / totalSpend * 100).toFixed(1)}%` : '—'}</td><td className="r" /><td className="r b">{rsRv(sumRev)}</td>
            <td className="r b" title={nt.net == null ? NET_PENDING_TIP : nt.excluded.length ? `Excludes ${nt.excluded.join(', ')} (no net figure)` : undefined}>{nt.net != null && nt.net > 0 ? rsNt(nt.net) : '—'}</td>
            <td className="r b">{totSpend > 0 && sumRev > 0 ? `${(sumRev / totSpend).toFixed(2)}x` : '—'}</td>
            <td className="r b" title={nt.net == null ? NET_PENDING_TIP : undefined}>{netRoas(nt.net, totSpend - nt.excludedSpend) != null ? `${netRoas(nt.net, totSpend - nt.excludedSpend).toFixed(2)}x` : '—'}</td><td className="r" />{isP && <td />}
          </tr></tfoot>
        </table>
      </div>
      {rows.length > TOP_N && <div className="vaf"><span>Top {TOP_N} of {fmtN(rows.length)} {isP ? 'products' : 'categories'}</span><button type="button" className="lk" onClick={va.show}>View all {fmtN(rows.length)} →</button></div>}
      {va.open && <ViewAllModal title={`${isP ? 'Products' : 'Categories'} · ${tabLabel}`} sub="Sorted as in the table" noun={isP ? 'products' : 'categories'} rows={rows} rowKey={keyOf} fileName={isP ? 'ads_products' : 'ads_categories'} onClose={va.close} columns={[
        { key: 'category', label: 'Category', value: r => r.category },
        ...(isP ? [{ key: 'product', label: 'Product', value: r => r.subCategory || '' }] : []),
        { key: 'spend', label: 'Spend', num: true, value: r => Math.round(r.spend || 0), render: r => rsSp(r.spend) },
        { key: 'share', label: 'Share', num: true, value: r => (totalSpend > 0 ? (r.spend || 0) / totalSpend * 100 : 0), render: r => (totalSpend > 0 ? `${((r.spend || 0) / totalSpend * 100).toFixed(1)}%` : '—') },
        { key: 'revenue', label: 'Revenue', num: true, value: r => Math.round(r.revenue || 0), render: r => rsRv(r.revenue) },
        { key: 'net', label: 'Net revenue', num: true, value: r => Math.round(r.netRevenue || 0), render: r => (r.netRevenue != null && r.netRevenue > 0 ? rsNt(r.netRevenue) : '—') },
        { key: 'roas', label: 'ROAS', num: true, value: r => r.roas || 0, render: r => (r.roas > 0 ? `${r.roas.toFixed(2)}x` : '—') },
        { key: 'nroas', label: 'Net ROAS', num: true, value: r => netRoas(r.netRevenue, r.spend) || 0, render: r => { const v = netRoas(r.netRevenue, r.spend); return v != null ? `${v.toFixed(2)}x` : '—' } },
      ]} />}
      <p className="foot tfoot-l"><span>ROAS = product sales ex GST ÷ product spend. Net revenue = sales ex GST after cancellations, returns / RTO and CIR; Net ROAS = net revenue ÷ spend. BE = P&amp;L breakeven (gross ex GST ÷ CM1): ROAS turns red when below it. vs prev = {prevLabel}.</span><button type="button" className="lk" onClick={exportIt}>Export CSV ↓</button></p>
    </section>
  )
}

// CRED: spend is one manual monthly figure, shared over categories / products by revenue; ROAS is therefore the allocated one.
export function CredTable({ cred }) {
  const [mode, setMode] = useState('cats')
  const [q, setQ] = useState('')
  const sort = useSort('rev')
  const isC = mode === 'cats'
  const all = isC ? cred.cats : cred.prods
  const rows = useMemo(() => {
    const f = q.trim().toLowerCase()
    const list = f ? all.filter(r => `${r.cat || ''} ${r.name}`.toLowerCase().includes(f)) : all
    return sort.sort(list, (r, k) => (k === 'name' ? r.name : k === 'cat' ? r.cat : k === 'spend' ? r.spend : k === 'roas' ? (r.spend > 0 ? r.rev / r.spend : null) : r.rev))
  }, [all, q, sort.key, sort.sort]) // eslint-disable-line react-hooks/exhaustive-deps
  const tot = rows.reduce((a, r) => ({ spend: a.spend + r.spend, rev: a.rev + r.rev }), { spend: 0, rev: 0 })
  const roas = r => (r.spend > 0 ? r.rev / r.spend : 0)
  const cSp = rsTotalCol([...rows.map(r => r.spend), tot.spend]), cRv = rsTotalCol([...rows.map(r => r.rev), tot.rev])
  const exportIt = () => exportCSV(rows.map(r => ({ ...(isC ? {} : { Category: r.cat }), [isC ? 'Category' : 'Product']: r.name, 'Spend (shared)': Math.round(r.spend), 'Revenue ex GST': Math.round(r.rev), 'ROAS (shared)': roas(r) > 0 ? +roas(r).toFixed(2) : '' })), `ads_cred_${isC ? 'categories' : 'products'}.csv`)
  useEffect(() => { window.__adsExportProducts = exportIt; return () => { delete window.__adsExportProducts } })
  return (
    <section className="card" id="ads-products" aria-label="CRED by category and product">
      <div className="ct">
        <div><h3>CRED · by {isC ? 'category' : 'product'}</h3> <span className="s">{rows.length} {isC ? 'categories' : 'products'} · spend shared by revenue</span></div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Seg value={mode} onChange={setMode} options={[['cats', 'Categories'], ['prods', 'Products']]} label="CRED rows" />
          <input className="inp" placeholder="Search" aria-label="Search CRED rows" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>
      <div className="tw tall">
        <table className="atbl" style={{ minWidth: 560 }}>
          <thead><tr>
            {!isC && <Th k="cat" sort={sort} cls="l">Category</Th>}<Th k="name" sort={sort} cls="l">{isC ? 'Category' : 'Product'}</Th>
            <Th k="spend" sort={sort}>Spend (shared)</Th><Th k="rev" sort={sort}>Revenue ex GST</Th><Th k="roas" sort={sort}>ROAS (shared)</Th>
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={`${r.cat || ''}|${r.name}`}>
                {!isC && <td className="l mu">{r.cat}</td>}<td className="l"><b>{r.name}</b></td>
                <td className="r">{r.spend > 0 ? cSp(r.spend) : dash}</td><td className="r b">{cRv(r.rev)}</td>
                <td className="r">{roas(r) > 0 ? `${roas(r).toFixed(2)}x` : dash}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={isC ? 4 : 5} className="empty">No CRED sales in this range.</td></tr>}
          </tbody>
          <tfoot><tr className="tot">
            <td className="l" colSpan={isC ? 1 : 2}><b>Total</b></td>
            <td className="r b">{tot.spend > 0 ? cSp(tot.spend) : dash}</td><td className="r b">{cRv(tot.rev)}</td><td className="r b">{tot.spend > 0 ? `${(tot.rev / tot.spend).toFixed(2)}x` : dash}</td>
          </tr></tfoot>
        </table>
      </div>
      <p className="foot">CRED has no ad report: its spend is one manual figure per month, so it cannot be split by day or campaign. The share given to each category / product follows its revenue, so ROAS is the same for all rows.</p>
    </section>
  )
}
