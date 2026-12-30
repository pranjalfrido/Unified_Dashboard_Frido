// Extra constants for Demand planning that DEMAND_RULES (src/config/metricTargets.js) does not hold. PROPOSED, like DEMAND_RULES.
import { DEMAND_RULES, VARIANT_SUBSTITUTE_RULES } from '../config/metricTargets.js'

export const RULES = {
  ...DEMAND_RULES,
  calendarWeeks: 9,
  orderSoonDays: DEMAND_RULES.orderSoonDays ?? 14,
  orderNowDays: 7,                    // order-by within this many days (and no stock-out gap) = 'Order now'
  salesAtRiskHorizonDays: 30,
  lostHorizonDays: 90,
  forecastHorizonDays: 90,
  seasonAmpForSeasonal: 0.35,         // max - min of the category seasonality index above this = "Seasonal"
  growingYoY: 0.2, decliningYoY: -0.2,
  dormantNoSaleDays: 90,
  forecastRangeMin: 0.1, forecastRangeMax: 0.5,
  clearTargetDays: 90,                // clearance price aims to clear stock within this many days
  // pricing: price changes flow rupee-for-rupee into CM1/CM2 (net of GST effect ignored; proposed)
  fastCoverFloorDays: 0,
}
export const STATUS_ORDER = ['Critical', 'Overdue', 'Order now', 'Order soon', 'Watch', 'OK', 'Overstock', 'Not for sale']
export const HEALTH_BUCKETS = [
  { bucket: 'critical', label: 'Critical', hint: 'falling cover, rising demand' },
  { bucket: 'watch', label: 'Watch', hint: 'low cover, steady demand' },
  { bucket: 'healthy', label: 'Healthy', hint: 'cover in range' },
  { bucket: 'fallenStar', label: 'Fallen stars', hint: 'in stock, demand dropped >40%' },
  { bucket: 'stable', label: 'Stable sellers', hint: 'steady demand, good cover' },
  { bucket: 'overstock', label: 'Overstock / dormant', hint: '>180 days cover' },
]
export { VARIANT_SUBSTITUTE_RULES }
