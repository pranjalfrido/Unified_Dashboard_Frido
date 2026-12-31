// Test helper: turns raw fixture SKUs (cm1PerUnit / cm2PerUnit) into what the browser really gets: the server's badge ladder `ml` (+ cm1Pct for P&L users),
// with every raw cost / margin field removed.
import { marginView } from './access.js'

export const cook = (sku, { withPct = false } = {}) => {
  const rest = { ...sku }
  for (const k of ['cm1PerUnit', 'cm2PerUnit', 'unitCost']) delete rest[k]
  return { ...rest, ...marginView(sku, { withPct }) }
}
export const cookAll = (skus, opts) => skus.map(s => cook(s, opts))
export const cookSummary = (summary, opts) => ({ ...summary, skus: cookAll(summary.skus, opts) })
