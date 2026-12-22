import { describe, it, expect } from 'vitest'
import { toCsv, exportFileName } from './exportTable.js'

describe('export helper', () => {
  it('quotes commas, quotes and line breaks; blanks null and NaN', () => {
    expect(toCsv(['A', 'B'], [['x,y', 'he said "hi"'], [null, NaN], [1.5, 'ok']])).toBe('A,B\r\n"x,y","he said ""hi"""\r\n,\r\n1.5,ok')
  })
  it('builds a clear file name', () => {
    expect(exportFileName('Sales: Revenue by channel', ['Net', 'Daily', '2026-11-01 to 2026-11-30'])).toBe('frido_sales_revenue_by_channel_net_daily_2026_11_01_to_2026_11_30.csv')
    expect(exportFileName('x', [], 'xlsx')).toBe('frido_x.xlsx')
  })
})
