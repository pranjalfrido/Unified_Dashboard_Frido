import ActionList from '../actions/ActionCard.jsx'

// "Website vs warehouse" action card: its own card above the two lists (desktop and phone). The Inventory page does not own it.
export default function WebsiteActions({ actions, phone }) {
  if (!actions?.length) return null
  return <ActionList actions={actions} title="Website vs warehouse: what to do" max={3} phone={phone} />
}
