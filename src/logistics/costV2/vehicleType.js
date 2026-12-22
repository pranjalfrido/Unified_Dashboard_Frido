// Vehicle-type hygiene for the FTL/PTL desktop views.
//
// The vehicle-type field in the freight ledger is free text. Besides real types ("20 FT", "PICKUP", "7.5T") the
// team sometimes types the truck's REGISTRATION NUMBER there (UP78CT9664, MH14LB7237), or "0", or leaves it blank.
// Those are not vehicle sizes, so they are grouped under one label in every FTL/PTL chart and table instead of
// each registration becoming its own bar. The source should be fixed in the ledger; this only keeps the views readable.
export const VEHICLE_UNMAPPED = 'Vehicle no. entered (unmapped)'
export const VEHICLE_UNMAPPED_INFO =
  'The vehicle-type field holds a truck registration number (for example UP78CT9664), "0" or nothing, so the size is unknown. ' +
  'These trips are grouped here. Fix the vehicle type in the freight ledger to move them into a real size.'

// Indian registration: state (2 letters) + RTO (1-2 digits) + series (1-3 letters) + number (3-4 digits); spaces / hyphens allowed.
const REG_NO = /^[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{3,4}$/

// 'ok' = a usable vehicle type, 'regno' = a registration number, 'blank' = empty / "0" / dash.
export function vehicleTypeKind(v) {
  const s = String(v ?? '').trim().toUpperCase()
  if (!s || s === '0' || s === '00' || s === '-' || s === '—' || s === 'NULL' || s === 'NA' || s === 'N/A' || s === 'NOT SPECIFIED') return 'blank'
  if (REG_NO.test(s)) return 'regno'
  return 'ok'
}

export const isVehicleUnmapped = v => vehicleTypeKind(v) !== 'ok'

// The label a chart / table should use: real types are untouched, everything else is the one grouped label.
export const vehicleDisplayLabel = v => (isVehicleUnmapped(v) ? VEHICLE_UNMAPPED : v)

// The "Other" row for the vehicle charts: totals of the folded types; lanes / carriers are not additive, so they stay empty.
export function mergeOtherVehicles(rest) {
  const trips = rest.reduce((s, r) => s + r.trips, 0), cost = rest.reduce((s, r) => s + r.cost, 0)
  return { vehicle: 'Other', trips, cost, avgCost: trips ? cost / trips : 0, lanes: null, transporters: null, share: rest.reduce((s, r) => s + (r.share || 0), 0), otherNames: `${rest.length} more: ${rest.map(r => r.vehicle).slice(0, 6).join(', ')}${rest.length > 6 ? '…' : ''}` }
}
