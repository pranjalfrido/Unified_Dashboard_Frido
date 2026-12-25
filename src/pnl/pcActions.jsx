import { useMemo } from 'react'
import { rankActions } from '../actions/actionModel.js'
import { usePublishActions } from '../actions/useActions.js'
import { buildProductCostActions } from './pcActionRules.js'

// Product Cost actions: publisher only (draws nothing); the page keeps its own "Needs attention" card.
export default function PcActions({ facts }) {
  const actions = useMemo(() => rankActions(buildProductCostActions(facts)), [facts])
  usePublishActions(`pnl-product-cost:${facts?.source || 'overall'}`, actions, facts?.endM || '')
  return null
}
