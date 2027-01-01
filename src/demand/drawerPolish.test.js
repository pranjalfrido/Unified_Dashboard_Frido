// Drawer polish: the Variants table Action says "Order + air-ship N" where the What-if air-ship applies; plan-rate cell and centred action cell.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { airShipText, skuActions } from './product.js'
import { airShip } from './ui/diveHelpers.js'

describe('airShipText', () => {
  it('order + air-ship when there is a gap and an order', () => {
    const r = { orderQty: 6797, gapDays: 55, forecastRate: 84.4 }
    const air = airShip(r)
    expect(air.units).toBe(Math.ceil(84.4 * 15))
    expect(airShipText(r, air)).toBe('Order + air-ship 1,266')
  })
  it('air-ship alone when no order is needed', () => {
    const r = { orderQty: 0, gapDays: 3, rate: 10 }
    expect(airShipText(r, airShip(r))).toBe('Air-ship 30')
  })
  it('nothing when there is no gap to cover (existing Action behaviour stays)', () => {
    const r = { orderQty: 100, gapDays: 0, rate: 10 }
    expect(airShipText(r, airShip(r))).toBeNull()
    expect(airShipText(r, null)).toBeNull()
  })
  it('expedite lines are unchanged', () => {
    expect(skuActions({ expedite: null }, String)).toEqual([])
  })
})

describe('Variants table cells', () => {
  const src = fs.readFileSync(new URL('./ui/ProductPanel.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  it('plan rate shows "custom" inline, with no method line under the number', () => {
    expect(src).toMatch(/\{n1\(r\.rate\)\}\{r\.rateCustom && <span[^>]*pp-rate-custom[^>]*> custom<\/span>\}/)
    expect(src).not.toMatch(/\{r\.method\}<\/div>/)
  })
  it('action cell is a vertically centred table cell (not flex)', () => {
    expect(src).toMatch(/td\.dp-act\{vertical-align:middle;display:table-cell\}/)
  })
})
