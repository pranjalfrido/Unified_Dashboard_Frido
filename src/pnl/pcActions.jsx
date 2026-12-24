import { useMemo } from 'react'
import ActionList from '../actions/ActionCard.jsx'
import { rankActions } from '../actions/actionModel.js'
import { usePublishActions } from '../actions/useActions.js'
import { buildProductCostActions } from './pcActionRules.js'

// Product Cost: the action cards in the place of the "Needs attention" card (the lines that have a card are not repeated; the old card
// is the fallback when nothing fires). A card's link button runs the line's own click (open the SKU / filter the table).
export default function PcActions({ facts, att = [], fallback, phone }) {
  const actions = useMemo(() => rankActions(buildProductCostActions(facts)), [facts])
  usePublishActions(`pnl-product-cost:${facts?.source || 'overall'}`, actions, facts?.endM || '')
  if (!actions.length) return fallback ? fallback() : null
  const onNav = (_nav, f) => att.find(a => a.key === f?.att)?.onClick?.()
  return <ActionList actions={actions} phone={phone} handlers={{ onNav }} title="Needs attention" sub={`${facts.endM} · ₹ impact per month unless stated`} max={4} />
}
