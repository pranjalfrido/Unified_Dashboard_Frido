import { useMemo } from 'react'
import ActionList from '../actions/ActionCard.jsx'
import { rankActions } from '../actions/actionModel.js'
import { usePublishActions } from '../actions/useActions.js'
import { buildAdsActions, adsActionInput } from './adsActionRules.js'

const DAY = d => { const [, m, dd] = String(d).split('-').map(Number); return `${dd} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}` }

// Ads "What to do" cards, desktop and phone. `model` has the field names adsActionInput reads. The page rebuilds its model every render, so the list is
// kept only while its content (ids, ₹, text) is unchanged: that is what is published for the Overview "Top actions".
export default function AdsActions({ model, phone }) {
  const list = rankActions(buildAdsActions(adsActionInput(model)))
  const sig = list.map(a => `${a.id}|${Math.round(a.impactInr || 0)}|${a.problem}`).join('\n')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `sig` is the content of `list`
  const stable = useMemo(() => list, [sig])
  const range = model.start && model.end ? `${DAY(model.start)} to ${DAY(model.end)}` : ''
  usePublishActions('ads', stable, range)
  if (!stable.length) return null
  return <ActionList actions={stable} max={phone ? 3 : 5} title="What to do" sub={`Ads${model.tabLabel && model.tab ? ` · ${model.tabLabel}` : ''} · ${range}`} phone={phone} />
}
