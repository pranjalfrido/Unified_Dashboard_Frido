import { useMemo } from 'react'
import { useTargets } from './useTargets.js'
import { useTargetPlan } from './useTargetPlan.js'
import { ymOf } from './targetModel.js'
import { todayIST } from '../overview/desktop/salesTrendData.js'
import TargetPlanDesktop from './TargetPlanDesktop.jsx'
import TargetPlanPhone from './TargetPlanPhone.jsx'

// /target-plan?month=YYYY-MM. Access: overview:targets with the Overview Sales section (admins always), checked here AND by /api/targets (403).
// Without it nothing is fetched and the page says "no access": no target number is on screen.
export default function TargetPlanRoute({ access, search, navigate, prevLoaders, invSnapshotData, phone, onOpenPage }) {
  const allowed = !!access?.page
  const targets = useTargets(allowed)
  const today = todayIST()
  const ym = useMemo(() => {
    const q = new URLSearchParams(search || '').get('month')
    if (q && /^\d{4}-\d{2}$/.test(q)) return q
    return targets?.months?.[ymOf(today)] ? ymOf(today) : Object.keys(targets?.months || {}).sort()[0] || ymOf(today)
  }, [search, targets, today])
  const { plan, status } = useTargetPlan({ ym, targets: allowed ? targets : null, access, prevLoaders, invSnapshotData })
  if (!allowed) return <NoAccess phone={phone} />
  const setYm = m => navigate(`/target-plan?month=${m}`, { replace: true })
  const props = { ym, plan, status, access, targets, today, setYm, onBack: () => navigate('/overview'), onOpenPage, hasTargets: !!targets }
  return phone ? <TargetPlanPhone {...props} /> : <TargetPlanDesktop {...props} />
}

function NoAccess({ phone }) {
  return (
    <div className="page-scroll" role="alert" style={{ padding: phone ? 24 : 48, textAlign: 'center', color: '#5d6762' }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: '#18221d', marginBottom: 6 }}>No access</div>
      <div style={{ fontSize: 14 }}>You do not have access to the Target plan. Ask an admin for the Targets access.</div>
    </div>
  )
}
