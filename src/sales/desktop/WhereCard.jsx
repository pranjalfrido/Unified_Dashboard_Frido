import { useMemo, useRef, useState } from 'react'
import { SERIES } from '../../shell/seriesPalette.js'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { stateRows as ovStateRows } from '../../overview/desktop/productsStatesData.js'
import { STATE_TILES, stateTileValues, regionBar, tierRowsV2, cityItems, titleCase } from './overallV2Data.js'
import { Delta, Modal, Seg } from './ui.jsx'
import { useNeedPrevDetail } from './useNeedPrevDetail.js'
import SectionHeading from '../../shell/SectionHeading.jsx'

const SHADES = SERIES
const CSS = `
.wh .stk{display:grid}.wh .pane{grid-area:1/1;min-width:0}.wh .pane.off{visibility:hidden;pointer-events:none}
.wh .cols{display:grid;grid-template-columns:minmax(0,420px) minmax(0,1fr);gap:28px;align-items:start}
.wh .mapc{background:#f8faf9;border-radius:14px;padding:14px;position:relative}.wh .mapc svg{display:block;width:100%;height:auto}
.wh .mapc .tg{position:absolute;right:12px;top:10px}.wh .mapt{position:absolute;pointer-events:none;background:#17211c;color:#fff;border-radius:9px;padding:8px 10px;font-size:11.5px;z-index:5;white-space:nowrap}
.wh .reg{display:flex;height:22px;border-radius:7px;overflow:hidden;gap:1px}.wh .reg span{min-width:2px}
.wh .regl{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:12px;margin:8px 0 12px;color:#42504a}.wh .regl i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}.wh .regl em{font-style:normal;color:#76807b;margin-left:4px}
.wh .lr{display:grid;grid-template-columns:20px minmax(0,1fr) minmax(60px,1.4fr) 78px 52px auto;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid #f0f3f1;font-size:13px}.wh .lr:last-child{border-bottom:0}
.wh .lr .rk{color:#76807b;font-weight:600}.wh .lr .bar{height:6px;border-radius:4px;background:#eef1ef;position:relative}.wh .lr .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#2f7a55}
.wh .bub{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;margin:4px 0 16px;min-height:90px}.wh .bub div{text-align:center;font-size:11.5px;color:#42504a}.wh .bub i{display:block;border-radius:50%;margin:0 auto 4px}
.wh .nt{margin-top:10px;font-size:12px;color:#76807b;background:#f6f8f7;border-radius:10px;padding:8px 12px}
@media (max-width:1180px){.wh .cols{grid-template-columns:minmax(0,1fr)}}
`
const growthColor = g => (g == null ? '#9aa39e' : g >= 10 ? '#1f8a4c' : g >= 0 ? '#7fb597' : g > -15 ? '#e0a39b' : '#c0392b')
const shade = (t) => { const a = [214, 226, 219], b = [31, 90, 61]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})` }

function StatesPane({ data, prevState, mapMode, setMapMode }) {
  const [tip, setTip] = useState(null)
  const wrap = useRef(null)
  const { cur, prev } = useMemo(() => stateTileValues(data), [data])
  const st = useMemo(() => ovStateRows({ stateMap: data.stateMap, statePrevMap: data.statePrevMap, totalRev: data.totalRev }), [data])
  const reg = useMemo(() => regionBar({ regionRows: data.regionRows, prevRegionRows: prevState?.prev?.regionRows || null }), [data, prevState])
  const max = Math.max(1, ...Object.values(cur))
  const top = st.rows.slice(0, 8)
  const topMax = top[0]?.value || 1
  const total = Object.values(cur).reduce((s, v) => s + v, 0)
  return (
    <div className="cols">
      <div className="mapc" ref={wrap}>
        <div className="tg"><Seg label="Map shows" value={mapMode} onChange={setMapMode} options={[['share', 'Share'], ['change', 'Change']]} /></div>
        <svg viewBox="0 0 459 367" role="img" aria-label="India state map, darker means more sales" style={{ marginTop: 34 }}>
          {STATE_TILES.map(([ab, name, x, y]) => {
            const v = cur[name] || 0, p = prev[name] || 0, g = p > 0 ? (v - p) / p * 100 : null
            const fill = mapMode === 'share' ? shade(Math.sqrt(v / max)) : v > 0 ? growthColor(g) : '#e6ebe8'
            return (
              <g key={ab} onMouseEnter={e => { const r = wrap.current.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, name: titleCase(name), v, share: total > 0 ? v / total * 100 : 0, g }) }} onMouseMove={e => { const r = wrap.current.getBoundingClientRect(); setTip(t => t && { ...t, x: e.clientX - r.left, y: e.clientY - r.top }) }} onMouseLeave={() => setTip(null)}>
                <rect x={x} y={y} width="46" height="46" rx="9" fill={fill} /><text x={x + 23} y={y + 27} fontSize="11.5" fontWeight="700" fill={mapMode === 'share' && v / max > 0.45 ? '#fff' : '#3f4944'} textAnchor="middle">{ab}</text>
              </g>
            )
          })}
        </svg>
        {tip && <div className="mapt" style={{ left: Math.min(tip.x + 12, 260), top: tip.y + 12 }}><b>{tip.name}</b><br />{fmt(tip.v)} · {tip.share.toFixed(1)}% of states{tip.g != null ? ` · ${tip.g >= 0 ? '▲' : '▼'} ${Math.abs(tip.g).toFixed(1)}%` : ''}</div>}
        <div className="foot" style={{ marginTop: 8 }}>{mapMode === 'share' ? 'Darker = more sales' : 'Green = growing, red = falling'} · hover a state</div>
      </div>
      <div>
        <div className="reg" role="img" aria-label="Share of sales by region">{reg.map((r, i) => <span key={r.name} style={{ width: `${r.share}%`, background: SHADES[Math.min(i, SHADES.length - 1)] }} title={`${r.name} ${r.share.toFixed(1)}%`} />)}</div>
        <div className="regl">{reg.map((r, i) => <span key={r.name}><i style={{ background: SHADES[Math.min(i, SHADES.length - 1)] }} /><b>{r.name}</b> <b>{Math.round(r.share)}%</b>{r.growth != null && <em style={{ color: r.growth >= 0 ? '#1f8a4c' : '#c0392b' }} title={`${r.name} revenue vs the previous period`}>{r.growth >= 0 ? '+' : '−'}{Math.abs(Math.round(r.growth))}%</em>}</span>)}</div>
        {top.map((r, i) => (
          <div className="lr" key={r.key} style={{ gridTemplateColumns: '20px minmax(0,1fr) minmax(60px,1.4fr) 78px 52px auto' }}>
            <span className="rk">{i + 1}</span><b>{r.name}</b><div className="bar"><i style={{ width: `${r.value / topMax * 100}%` }} /></div><b className="r">{fmt(r.value)}</b><span className="m r">{r.share.toFixed(1)}%</span><Delta value={r.delta} />
          </div>
        ))}
      </div>
    </div>
  )
}

function CitiesPane({ data }) {
  const all = useMemo(() => cityItems(data), [data])
  const top = all.slice(0, 8), list = all.slice(0, 6)
  const max = top[0]?.rev || 1
  return (
    <div>
      <div className="bub">{top.map(c => { const s = 22 + Math.sqrt(c.rev / max) * 56; return <div key={c.name} title={`${c.name}: ${fmt(c.rev)}`}><i style={{ width: s, height: s, background: growthColor(c.delta) }} />{c.name}</div> })}</div>
      {list.map((c, i) => <div className="lr" key={c.name} style={{ gridTemplateColumns: '20px minmax(0,1fr) minmax(60px,1.4fr) 78px 52px auto' }}><span className="rk">{i + 1}</span><span><b>{c.name}</b> <span className="m">{c.state}</span></span><div className="bar"><i style={{ width: `${c.rev / max * 100}%` }} /></div><b className="r">{fmt(c.rev)}</b><span className="m r">{fmtN(c.orders)} ord</span><Delta value={c.delta} /></div>)}
      <div className="foot">Bubble size = revenue, colour = growth vs the previous period</div>
    </div>
  )
}

function TierPane({ data, prevState }) {
  const rows = useMemo(() => tierRowsV2({ tierRows: data.tierRows, prevTierRows: prevState?.prev?.tierRows || null }), [data, prevState])
  return (
    <div>
      <table>
        <thead><tr><th>City tier</th><th className="r">Revenue</th><th>Share</th><th className="r">vs prev</th><th className="r">Orders</th><th className="r">AOV</th></tr></thead>
        <tbody>
          {rows.map(r => <tr key={r.tier}><td><b>Tier {r.tier.replace(/^Tier /, '')}</b> <span className="m">{r.label}</span></td><td className="r b">{fmt(r.rev)}</td><td className="nw"><span className="sb"><i style={{ width: `${r.share}%` }} /></span><span className="m">{r.share.toFixed(1)}%</span></td><td className="r"><Delta value={r.delta} /></td><td className="r">{fmtN(r.orders)}</td><td className="r">{r.aov != null ? `₹${Math.round(r.aov).toLocaleString('en-IN')}` : '—'}</td></tr>)}
        </tbody>
      </table>
      <div className="nt">Shares are of sales with a known city tier. Return % and top cities per tier are not in today's data, so they are not shown.</div>
    </div>
  )
}

export default function WhereCard({ data, prevState, geoFull, headNote = null }) {
  const [view, setView] = useState('states')
  const [mapMode, setMapMode] = useState('share')
  const [full, setFull] = useState(false)
  const opener = useRef(null)
  const needRef = useNeedPrevDetail(prevState)
  const st = useMemo(() => ovStateRows({ stateMap: data.stateMap, statePrevMap: data.statePrevMap, totalRev: data.totalRev }), [data])
  const noLoc = st.unattributedShare
  return (
    <>
      <SectionHeading title="Channels and states" note={headNote} />
      <section className="card wh" aria-label="Where the sales came from" ref={needRef}>
        <style>{CSS}</style>
        <div className="ct">
          <div><h3>Where the sales came from</h3>{noLoc > 0.05 && <span className="s">{noLoc.toFixed(1)}% of gross has no location {data.noLocNote ?? '(offline, B2B, international)'}</span>}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Seg label="Location view" value={view} onChange={setView} options={[['states', 'States'], ['cities', 'Cities'], ['tier', 'City tier']]} />
            {geoFull && <button type="button" className="btn" ref={opener} onClick={() => setFull(true)}>Full table</button>}
          </div>
        </div>
        <div className="stk">
          <div className={`pane${view === 'states' ? '' : ' off'}`} aria-hidden={view !== 'states'}><StatesPane data={data} prevState={prevState} mapMode={mapMode} setMapMode={setMapMode} /></div>
          <div className={`pane${view === 'cities' ? '' : ' off'}`} aria-hidden={view !== 'cities'}><CitiesPane data={data} /></div>
          <div className={`pane${view === 'tier' ? '' : ' off'}`} aria-hidden={view !== 'tier'}><TierPane data={data} prevState={prevState} /></div>
        </div>
      </section>
      {full && geoFull && <div className="sv2"><Modal title={view === 'cities' ? 'All cities' : 'All states'} sub="Share % or count, sortable, with the day-wise comparison" onClose={() => { setFull(false); opener.current?.focus() }}>{geoFull(view === 'cities' ? 'cities' : 'states')}</Modal></div>}
    </>
  )
}
