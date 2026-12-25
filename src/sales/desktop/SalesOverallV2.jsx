import { useMemo } from 'react'
import { salesEstimateInfo } from './estimateStatus.js'
import ChannelsTable from '../../overview/desktop/ChannelsTable.jsx'
import HeadlineCard from './HeadlineCard.jsx'
import MoversCard from './MoversCard.jsx'
import WhatSold from './WhatSold.jsx'
import WhereCard from './WhereCard.jsx'
import DetailSection from './DetailSection.jsx'
import { SV2_CSS } from './ui.jsx'
import SalesActions from '../SalesActions.jsx'
import { useSalesActions } from '../useSalesActions.js'

const CSS = `
.sv2.page{padding:0;display:flex;flex-direction:column;gap:16px}
`

// Sales > Overall for the new desktop layout (≥ 1024 px, admin "Use new layout"): the approved mockup, in order.
export default function SalesOverallV2({ data, filters, prevState, logos, onOpenChannel, geoFull, renderMatrix, allowedTabs = null }) {
  const est = useMemo(() => salesEstimateInfo(data, 'all'), [data])
  const actions = useSalesActions({ data, filters, prevState, id: 'all', allowedTabs })
  return (
    <div className="sv2 page">
      <style>{SV2_CSS}{CSS}</style>
      <HeadlineCard data={data} filters={filters} prevState={prevState} estimate={est} />
      <SalesActions actions={actions} />
      <ChannelsTable bare data={data} filters={filters} logos={logos} onRowOpen={onOpenChannel} />
      <MoversCard data={data} prevState={prevState} />
      <WhatSold data={data} prevState={prevState} />
      <WhereCard data={data} prevState={prevState} geoFull={geoFull} />
      <DetailSection data={data} logos={logos} renderMatrix={renderMatrix} />
    </div>
  )
}
