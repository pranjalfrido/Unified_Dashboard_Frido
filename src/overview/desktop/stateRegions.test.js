import { describe, it, expect } from 'vitest'
import { regionOf, regionTotals, normState } from './stateRegions.js'

const STATES = {
  west: ['Maharashtra', 'Gujarat', 'Goa', 'Madhya Pradesh'],
  south: ['Karnataka', 'Kerala', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh'],
  north: ['Haryana', 'Punjab', 'Himachal Pradesh', 'Uttarakhand', 'Uttar Pradesh', 'Rajasthan'],
  east: ['West Bengal', 'Odisha', 'Bihar', 'Jharkhand', 'Chhattisgarh', 'Sikkim', 'Assam', 'Arunachal Pradesh', 'Nagaland', 'Manipur', 'Mizoram', 'Tripura', 'Meghalaya'],
}
const UTS = { north: ['Delhi', 'Chandigarh', 'Jammu & Kashmir', 'Ladakh'], south: ['Puducherry', 'Lakshadweep', 'Andaman & Nicobar'], west: ['Dadra and Nagar Haveli and Daman and Diu'] }

describe('regionOf', () => {
  it('maps all 28 states', () => {
    let n = 0
    for (const [r, names] of Object.entries(STATES)) for (const s of names) { n++; expect(regionOf(s), s).toBe(r) }
    expect(n).toBe(28)
  })
  it('maps all 8 union territories', () => {
    let n = 0
    for (const [r, names] of Object.entries(UTS)) for (const s of names) { n++; expect(regionOf(s), s).toBe(r) }
    expect(n).toBe(8)
  })
  it('accepts the naming variants found in the data (upper / title / odd case, &, and, ::FBF, abbreviations)', () => {
    const cases = {
      'TAMIL NADU': 'south', 'Tamil nadu': 'south', 'tamil  nadu': 'south', 'Jammu & kashmir': 'north', 'JAMMU AND KASHMIR': 'north', 'JAMMU & KASHMIR::NON-FBF': 'north',
      'ANDAMAN & NICOBAR': 'south', 'NEW DELHI': 'north', 'DELHI::FBF': 'north', 'Himachal pradesh': 'north', 'West bengal': 'east', 'Madhya pradesh': 'west',
      AP: 'south', Ap: 'south', HR: 'north', JH: 'east', Jh: 'east', MH: 'west', Mh: 'west', MP: 'west', PB: 'north', RJ: 'north', Rj: 'north', TN: 'south', Tn: 'south', UP: 'north', Up: 'north',
      Orissa: 'east', Pondicherry: 'south', Uttaranchal: 'north', 'Daman & Diu': 'west', 'Dadra & Nagar Haveli': 'west',
    }
    for (const [k, r] of Object.entries(cases)) expect(regionOf(k), k).toBe(r)
  })
  it('gives null (Not recorded) for names outside the list', () => {
    for (const k of ['OTHERS', 'DUBAI', 'ALABAMA', 'NEW YORK', 'CALIFORNIA', '', null, undefined, 'OTHERS::FBF', '—']) expect(regionOf(k), String(k)).toBeNull()
  })
})
describe('normState', () => { it('normalises', () => { expect(normState(' Jammu & Kashmir::FBF ')).toBe('JAMMU AND KASHMIR') }) })

describe('regionTotals', () => {
  it('adds up to the total; unknown names and missing state go to notRecorded', () => {
    const stateMap = { MAHARASHTRA: { rev: 500 }, KARNATAKA: { rev: 200 }, 'NEW DELHI': { rev: 100 }, ASSAM: { rev: 50 }, DUBAI: { rev: 30 }, GUJARAT: { rev: 0 } }
    const t = regionTotals(stateMap, 1000)
    expect(t).toMatchObject({ west: 500, south: 200, north: 100, east: 50, mapped: 850, notRecorded: 150 })
    expect(t.west + t.south + t.north + t.east + t.notRecorded).toBe(1000)
  })
  it('never negative', () => { expect(regionTotals({ GOA: { rev: 10 } }, 5).notRecorded).toBe(0) })
})
