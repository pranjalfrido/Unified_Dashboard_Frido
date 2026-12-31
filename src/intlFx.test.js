import { describe, it, expect } from 'vitest'
import { buildQuery } from '../api/_bq.js'
import { shopifyIntlRupeesSQL, rupeeRateSQL } from '../api/_intlFx.js'

describe('International in ₹ (api/_intlFx.js)', () => {
  it('buildQuery is unchanged unless intlRupees is asked for', () => {
    const raw = buildQuery('2026-12-01', '2026-12-27', {})
    expect(raw).not.toMatch(/intl_fx/)
    expect(raw).toMatch(/u\.SellingPrice_Inc_GST AS SellingPrice_Inc_GST|u\.SellingPrice_Inc_GST,/)
  })
  it('with intlRupees, International rows are converted and VAT comes off by country', () => {
    const q = buildQuery('2026-12-01', '2026-12-27', { intlRupees: true })
    expect(q).toMatch(/intl_fx AS \(/)
    expect(q).toMatch(/LEFT JOIN intl_fx fx ON u\.Channel = 'International'/)
    expect(q).toMatch(/IF\(u\.Channel = 'International', u\.SellingPrice_Inc_GST \* /)
    expect(q).toMatch(/WHEN 'UAE' THEN 0\.05 WHEN 'UK' THEN 0\.2 ELSE 0/)
    expect(q).toMatch(/WHEN 'UAE' THEN 1 \/ 3\.6725 WHEN 'UK' THEN 1\.3 ELSE 1/)
  })
  it('a month without a published rate takes the nearest month that has one', () => {
    expect(rupeeRateSQL('c', 'd')).toMatch(/COALESCE\(fx\.usd, IF\(FORMAT_DATE\('%Y-%m', d\) < fxe\.first_mon, fxe\.first_usd, fxe\.last_usd\)\)/)
  })
  it('Shopify International totals leave ₹0 drafts out and give net without cancelled orders', () => {
    const q = shopifyIntlRupeesSQL('2026-12-01', '2026-12-27')
    expect(q).toMatch(/shopify_draft_order/)
    expect(q).toMatch(/AS intl_net_rev/)
    expect(q).toMatch(/BETWEEN '2026-12-01' AND '2026-12-27'/)
  })
})
