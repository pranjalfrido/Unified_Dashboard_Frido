// "Profit at this pace" (CM1 now vs with levers). Needs P&L access AND a CM1 figure from data the page already loads.
// The P&L numbers come from a separate payload (loadPnlPeriod) the Target plan does not fetch, so without new SQL / a new load there is nothing
// honest to show: this renders nothing. See build/DECISIONS_plan.md.
export default function ProfitPace({ plan, access }) {
  if (!access?.pnl || plan?.cm1 == null) return null
  return null
}
