import ActionList from '../actions/ActionCard.jsx'

// The Sales "What to do" list: below the headline card on desktop, below the trend card on the phone. Nothing is drawn when no rule fired.
export default function SalesActions({ actions, phone, title = 'What to do', max = 4 }) {
  if (!actions?.length) return null
  return <ActionList actions={actions} title={title} max={max} phone={phone} />
}
