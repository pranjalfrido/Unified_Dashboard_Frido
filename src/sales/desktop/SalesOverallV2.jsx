import { useMemo } from 'react'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import ChannelsTable from '../../overview/desktop/ChannelsTable.jsx'
import HeadlineCard from './HeadlineCard.jsx'
import MoversCard from './MoversCard.jsx'
import WhatSold from './WhatSold.jsx'
import WhereCard from './WhereCard.jsx'
import DetailSection from './DetailSection.jsx'
import { SV2_CSS } from './ui.jsx'

const CSS = `
.sv2.page{padding:0 var(--gut,24px) 48px;display:flex;flex-direction:column;gap:16px}
.sv2 .ds{display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;font-size:12px;color:#5d6762}
.sv2 .ds i{width:8px;height:8px;border-radius:50%;background:#1f8a4c;display:inline-block;margin-right:7px}.sv2 .ds i.w{background:#b7791f}
.sv2 .ds .n{flex-basis:100%;color:#76807b;font-size:11.5px}
`
const ago = ts => { if (!ts) return ''; const ms = Date.now() - new Date(ts).getTime(), m = Math.round(ms / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }

// Sales > Overall for the new desktop layout (≥ 1024 px, admin "Use new layout"): the approved mockup, in order.
export default function SalesOverallV2({ data, filters, prevState, logos, onOpenChannel, geoFull, renderMatrix }) {
  const est = useMemo(() => [['Myntra', data.myntra?.estimatedDays], ['Flipkart', data.flipkart?.estimatedDays]].filter(([, n]) => n > 0), [data])
  const prevName = prevState?.pr ? fmtDateRangeHuman(prevState.pr.start, prevState.pr.end, { withYear: false }) : 'the previous period'
  return (
    <div className="sv2 page">
      <style>{SV2_CSS}{CSS}</style>
      <HeadlineCard data={data} filters={filters} prevState={prevState} />
      <ChannelsTable bare data={data} filters={filters} logos={logos} onRowOpen={onOpenChannel} />
      <MoversCard data={data} prevState={prevState} />
      <WhatSold data={data} prevState={prevState} />
      <WhereCard data={data} prevState={prevState} geoFull={geoFull} />
      <DetailSection data={data} logos={logos} renderMatrix={renderMatrix} />
      <section className="card ds" aria-label="Data status">
        <span><i />Sales updated {ago(data.asOf)}{data.asOf ? ` (${new Date(data.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })})` : ''}</span>
        {est.map(([n, d]) => <span key={n}><i className="w" />{n} last {d} day{d === 1 ? '' : 's'} {d === 1 ? 'is an estimate' : 'are estimates'}</span>)}
        <span className="n">Hover ⓘ for definitions · ▲/▼ compare with {prevName} · targets come from the approved metric targets</span>
      </section>
    </div>
  )
}
