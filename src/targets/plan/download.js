import { planCsv } from './planCsv.js'
export function downloadPlanCsv(plan) {
  const blob = new Blob([planCsv(plan)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `target-plan-${plan.ym}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
