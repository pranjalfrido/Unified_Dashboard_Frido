// Fixed state -> region list for the Overview "Share by region" bar (laptop polish, block A). No query: it only groups the
// state rows the page already has. Four regions as in the approved mockup; anything that is not an Indian state / UT in the list
// (US states, Dubai, "Others", blanks) has no region and falls into "Not recorded", together with sales that have no state at all.
// Placement notes: Madhya Pradesh is West and Chhattisgarh East (the data's own "Central" region is folded into those two);
// Rajasthan, Uttar Pradesh and Uttarakhand are North; Andaman & Nicobar and Lakshadweep are South.
export const REGIONS = [
  { key: 'west', label: 'West' },
  { key: 'south', label: 'South' },
  { key: 'north', label: 'North' },
  { key: 'east', label: 'East & NE' },
]

const LIST = {
  west: ['MAHARASHTRA', 'GUJARAT', 'GOA', 'MADHYA PRADESH', 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU', 'DADRA AND NAGAR HAVELI', 'DAMAN AND DIU', 'DADRA NAGAR HAVELI', 'DAMAN DIU',
    'MH', 'GJ', 'GA', 'MP', 'DN', 'DD', 'DH'],
  south: ['KARNATAKA', 'KERALA', 'TAMIL NADU', 'TELANGANA', 'ANDHRA PRADESH', 'PUDUCHERRY', 'PONDICHERRY', 'LAKSHADWEEP', 'ANDAMAN AND NICOBAR', 'ANDAMAN AND NICOBAR ISLANDS', 'ANDAMAN NICOBAR',
    'KA', 'KL', 'TN', 'TS', 'TG', 'AP', 'PY', 'LD', 'AN'],
  north: ['DELHI', 'NEW DELHI', 'NCT OF DELHI', 'HARYANA', 'PUNJAB', 'HIMACHAL PRADESH', 'UTTARAKHAND', 'UTTARANCHAL', 'UTTAR PRADESH', 'RAJASTHAN', 'JAMMU AND KASHMIR', 'JAMMU KASHMIR', 'LADAKH', 'CHANDIGARH',
    'DL', 'HR', 'PB', 'HP', 'UK', 'UP', 'RJ', 'JK', 'CH'],
  east: ['WEST BENGAL', 'ODISHA', 'ORISSA', 'BIHAR', 'JHARKHAND', 'CHHATTISGARH', 'SIKKIM', 'ASSAM', 'ARUNACHAL PRADESH', 'NAGALAND', 'MANIPUR', 'MIZORAM', 'TRIPURA', 'MEGHALAYA',
    'WB', 'OD', 'BR', 'JH', 'CG', 'SK', 'AS', 'AR', 'NL', 'MN', 'MZ', 'TR', 'ML'],
}

// "Jammu & kashmir", "JAMMU AND KASHMIR::FBF", " tamil  nadu " -> "JAMMU AND KASHMIR" / "TAMIL NADU"
export const normState = s => String(s ?? '').split('::')[0].toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()

const BY_NAME = new Map()
for (const [region, names] of Object.entries(LIST)) for (const n of names) BY_NAME.set(n, region)

// Region key ('west' | 'south' | 'north' | 'east') or null when the name is not in the list.
export const regionOf = name => BY_NAME.get(normState(name)) || null

// stateMap rows -> { west, south, north, east, notRecorded } in rupees. notRecorded = everything in totalRev that is not in a listed state
// (no state recorded, or a name outside the list), so the five parts always add up to totalRev.
export function regionTotals(stateMap = {}, totalRev = 0) {
  const t = { west: 0, south: 0, north: 0, east: 0 }
  Object.entries(stateMap).forEach(([k, v]) => { const r = regionOf(k); const rev = v?.rev || 0; if (r && rev > 0) t[r] += rev })
  const mapped = t.west + t.south + t.north + t.east
  return { ...t, mapped, notRecorded: Math.max(0, totalRev - mapped) }
}
