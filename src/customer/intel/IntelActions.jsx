import ActionList from '../../actions/ActionCard.jsx'
import { customerActionsForTab } from '../customerActionRules.js'

// The tab's action cards (docs/actions/CUSTOMER_SUPPORT_RULES.md), right under "What stands out". Nothing is drawn when no rule fires.
export default function IntelActions({ ctx, tab }) {
  const list = customerActionsForTab(ctx?.actions, tab)
  if (!list.length) return null
  return <ActionList actions={list} title="What to do" className="xu-actl" max={4} />
}
