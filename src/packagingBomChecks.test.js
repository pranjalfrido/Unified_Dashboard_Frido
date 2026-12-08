import { describe, it, expect } from 'vitest'
import { similarPackaging, bomMasterGaps } from './packagingBomChecks.js'

const master = [
  { packaging_sku: 'FR-MWS-PKG', packaging_type: 'Corrugation', packaging_name: 'Corrugation - Mouse Wrist Support', _fromSheet: true },
  { packaging_sku: 'FR-5-10-POLYBAG-PKG', packaging_type: 'Polybag', packaging_name: 'Polybag 5x10', _fromSheet: true },
  { packaging_sku: 'FR-THANK-YOU-CARD', packaging_type: 'Card', packaging_name: 'Thankyou Card', _fromSheet: true },
  { packaging_sku: 'FR-10.5-28-POLYBAG-PKG', packaging_type: 'Polybag', packaging_name: 'Polybag 10.5×28.5', _fromSheet: true },
]

describe('similarPackaging: a new SKU that looks like an existing one', () => {
  it('finds the same name typed differently', () => {
    // only the same size, not Polybag 10.5×28.5 (shares "polybag" and "5")
    expect(similarPackaging(master, 'Polybag', 'polybag 5 x 10').map(s => s.packaging_sku)).toEqual(['FR-5-10-POLYBAG-PKG'])
    expect(similarPackaging(master, 'Polybag', 'Polybag 10.5 x 28.5 new').map(s => s.packaging_sku)).toEqual(['FR-10.5-28-POLYBAG-PKG'])
    expect(similarPackaging(master, 'Corrugation', 'Mouse Wrist Support Corrugation').map(s => s.packaging_sku)).toEqual(['FR-MWS-PKG'])
  })
  it('stays quiet for a different item', () => {
    expect(similarPackaging(master, 'Mailer', 'Mailer 10x14')).toEqual([])
    expect(similarPackaging(master, 'Polybag', 'Polybag 12x16')).toEqual([])
    expect(similarPackaging(master, '', '')).toEqual([])
  })
})

describe('bomMasterGaps: BOM codes missing from the SharePoint master', () => {
  const bom = [
    { product_code: 'P1', packaging_sku: 'FR-MWS-PKG' },
    { product_code: 'P1', packaging_sku: 'fr-5-10-polybag-pkg' }, // case differs: still the master SKU
    { product_code: 'P1', packaging_sku: 'FR-OLD-CODE-PKG' }, // code changed in the sheet
    { product_code: 'P2', packaging_sku: 'FR-OLD-CODE-PKG' },
    { product_code: 'P2', packaging_sku: 'FR-NEW-BOX-PKG' }, // added on the page
  ]
  const page = [{ packaging_sku: 'FR-NEW-BOX-PKG', packaging_type: 'Box', packaging_name: 'New box' }, { packaging_sku: 'FR-UNUSED-PKG', packaging_type: 'Box', packaging_name: 'Unused' }]
  const sub = new Map([['P1', 'Wrist Support'], ['P2', 'Neck Pillow']])
  const g = bomMasterGaps(bom, master, page, sub)
  it('lists a code that is in neither list, with every product using it', () => {
    expect(g.missing).toEqual([expect.objectContaining({ packaging_sku: 'FR-OLD-CODE-PKG', codes: 2, products: ['Neck Pillow', 'Wrist Support'] })])
  })
  it('lists page-added SKUs, used or not', () => {
    expect(g.pageOnly.map(x => [x.packaging_sku, x.codes])).toEqual([['FR-NEW-BOX-PKG', 1], ['FR-UNUSED-PKG', 0]])
  })
  it('a page-added SKU that reaches the master drops off', () => {
    const g2 = bomMasterGaps(bom, [...master, { packaging_sku: 'FR-NEW-BOX-PKG' }], page, sub)
    expect(g2.pageOnly.map(x => x.packaging_sku)).toEqual(['FR-UNUSED-PKG'])
  })
})
