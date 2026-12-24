import { useEffect, useState } from 'react'
import { ACTION_CSS } from '../../actions/actionCss.js'
import { ActionCard } from '../../actions/ActionCard.jsx'
import ActionList from '../../actions/ActionCard.jsx'
import { ACTION_RULES } from '../../config/metricTargets.js'

// Overview "Top actions": the best 5 across pages (already ranked + access-filtered by the caller). Same card on desktop and phone.
export default function TopActions({ actions, phone }) {
  const [w, setW] = useState(typeof window === 'undefined' ? 1440 : window.innerWidth)
  useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  if (!actions?.length) return null
  const ph = phone ?? w < 700
  if (ph) return <ActionList actions={actions} max={ACTION_RULES.topActions} title="Top actions" sub="what to do first · biggest first" phone showFrom />
  return (
    <section className="ac-list" aria-label="Top actions" data-testid="top-actions">
      <style>{ACTION_CSS}</style>
      <div className="ac-head"><h3>Top actions</h3><span>what to do first · biggest first</span></div>
      {actions.map(a => <ActionCard key={a.id} action={a} showFrom phone={false} />)}
    </section>
  )
}
