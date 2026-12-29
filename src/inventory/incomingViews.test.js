// Inventory → Incoming: the phone view (IncomingMobile) and the new desktop view (IncomingDesktopV2) render from one
// payload and show the same headline numbers as the shared hook computes. Small hand-made payload, same shape as
// POST /api/inward { mode: 'incoming' }.
import { describe, it, expect } from 'vitest'
import { createElement as h } from 'react'
import { renderToString } from 'react-dom/server'
import IncomingMobile from './mobile/IncomingMobile.jsx'
import IncomingDesktopV2 from './desktop/incoming/IncomingDesktopV2.jsx'

const lineCols = ['po', 'sku', 'vendor', 'sourceType', 'facility', 'unit', 'ordered', 'received', 'pending', 'grns', 'raised', 'eta', 'lastGrn', 'copies', 'openCopies', 'overdueDays', 'status']
const data = {
  asOf: '2026-12-24T10:00:00', today: '2026-12-24',
  statuses: [{ id: 'due30', label: 'Due in 30 days' }, { id: 'later', label: 'Due later' }, { id: 'arriving', label: 'Overdue, still arriving' }, { id: 'stale', label: 'Overdue, no GRN 30d+' }, { id: 'noeta', label: 'No expected date' }, { id: 'full', label: 'Received in full, PO open' }],
  skus: { 'SKU-A': { name: 'Alpha Cushion', category: 'Cushions', subCategory: 'Seat' }, 'SKU-B': { name: 'Beta Brace', category: 'Braces', subCategory: 'Knee' } },
  lineCols,
  lines: [
    ['PO-1', 'SKU-A', 'Vendor One', 'Domestic', 'Vadgaon_OPS', 'pieces', 500, 0, 500, 0, '2026-12-01', '2026-12-30', null, 1, 1, 0, 'due30'],
    ['PO-2', 'SKU-B', 'Vendor Two', 'Import', 'Hexalog_GGN2', 'pieces', 300, 100, 200, 1, '2026-10-01', '2026-11-01', '2026-12-20', 1, 1, 53, 'arriving'],
    ['PO-3', 'SKU-A', 'Vendor Two', 'Import', 'Hexalog_GGN2', 'pieces', 80, 0, 80, 0, '2026-09-01', '2026-10-01', null, 1, 1, 84, 'stale'],
    ['PO-4', 'SKU-B', 'Vendor One', 'Domestic', 'Vadgaon_OPS', 'pieces', 50, 50, 0, 1, '2026-11-15', '2026-12-10', '2026-12-12', 1, 1, 0, 'full'],
  ],
  unresolved: { lines: 0 },
  bookedCols: ['d', 'facility', 'sourceType', 'pos', 'lines', 'pcs', 'unclear'],
  booked: [['2026-11-05', 'Vadgaon_OPS', 'Domestic', 3, 6, 400, 0], ['2026-12-01', 'Vadgaon_OPS', 'Domestic', 1, 1, 500, 0], ['2026-12-03', 'Hexalog_GGN2', 'Import', 1, 2, 90, 0]],
  vendorPerf: { 'Vendor One': { pos12m: 4, closed12m: 2, fill: 0.95 } },
}
const text = html => html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('Incoming views render the same numbers', () => {
  const phoneHtml = renderToString(h(IncomingMobile, { data, loading: false, error: null, invData: null, invLoading: false }))
  const phone = text(phoneHtml)
  const desk = text(renderToString(h(IncomingDesktopV2, { data, loading: false, error: null, invData: null, invLoading: false, v2: { active: true } })))

  // Both views open on PO date = month to date (POs raised 1–24 Dec here: only PO-1) and use the same rules.
  it('phone: opens on MTD, same numbers as the desktop', () => {
    expect(phone).toMatch(/Pending pieces[^0-9]*500/)       // PO-1 only
    expect(phone).toMatch(/Open POs[^0-9]*1/)
    expect(phone).toMatch(/Due in 30 days[^0-9]*500/)
    expect(phone).toMatch(/Overdue pieces[^0-9]*0/)
    expect(phone).toMatch(/POs to close[^0-9]*0/)
    expect(phone).toMatch(/POs booked MTD[^0-9]*2/)   // hero tile: this month vs last month, not filtered by the PO date
    expect((phoneHtml.match(/master-card/g) || []).length).toBe(1)          // one hero card
    expect(phone).toContain('Vendor One')                    // pendency list
    expect(phone).toMatch(/Arriving next.*PO-1 Vendor One · due 30 Dec \(in 6 d\) · 1 line · 0% received/) // grouped by PO
    expect(phone).toContain('What stands out')
  })

  it('desktop: opens on MTD, so only POs raised this month count', () => {
    expect(desk).toMatch(/PO date 1 Dec – 24 Dec/)                // hero context line
    expect(desk).toMatch(/Pending pieces[^0-9]*500/)
    expect(desk).toMatch(/Open POs[^0-9]*1/)
    expect(desk).toMatch(/Overdue pieces[^0-9]*0/)
    expect(desk).toMatch(/POs booked[^0-9]*2/)           // this month vs last month: not filtered by the PO date
    expect(desk).toContain('Pendency by vendor')
  })
})
