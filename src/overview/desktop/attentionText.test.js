import { describe, it, expect } from 'vitest'
import { compactCard } from './attentionText.js'

describe('compactCard', () => {
  it('shortens a channel move to one fact line, keeping every number', () => {
    const c = compactCard({ title: 'D2C (Shopify) gross revenue is down 9.6%', lines: ['₹12.56 Cr vs ₹13.89 Cr in the previous period', '₹1.33 Cr less than before'] })
    expect(c.title).toBe('D2C gross down 9.6%'); expect(c.fact).toBe('₹12.56 Cr vs ₹13.89 Cr · −₹1.33 Cr')
  })
  it('growth card has a single line', () => {
    expect(compactCard({ title: 'X gross revenue is up 20.0%', lines: ['₹1.20 Cr vs ₹1.00 Cr in the previous period'] }).fact).toBe('₹1.20 Cr vs ₹1.00 Cr')
  })
  it('stock card', () => {
    const c = compactCard({ title: '356 SKUs at stock-out risk', lines: ['13 of your top 50 sellers are Critical, Low or Out of stock', 'About ₹1.22 Cr of sales a week sits on them'] })
    expect(c.title).toBe('356 SKUs at stock-out risk'); expect(c.fact).toBe('13 of top 50 sellers · ₹1.22 Cr/week')
  })
  it('returns and delivery cards join their lines; unknown text is kept', () => {
    expect(compactCard({ title: 'Return % is above the limit on Amazon', lines: ['Amazon 20.7%'] })).toMatchObject({ title: 'Return % above limit', fact: 'Amazon 20.7%' })
    expect(compactCard({ title: '4 delivery measures are below target', lines: ['Delivered 87.0%', 'RTO 10.9%', 'First-attempt success 79.0%'] })).toMatchObject({ title: 'Delivery: 4 below target', fact: 'Delivered 87.0% · RTO 10.9% · First-attempt success 79.0%' })
    expect(compactCard({ title: 'Something new', lines: ['a', 'b'] })).toMatchObject({ title: 'Something new', fact: 'a · b' })
  })
})
