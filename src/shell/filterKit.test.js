import { describe, it, expect, vi } from 'vitest'
import { chipsFor } from './filterKit.js'

describe('chipsFor', () => {
  it('gives no chips when nothing is selected', () => {
    expect(chipsFor('Category', [], vi.fn())).toEqual([])
    expect(chipsFor('Category', undefined, vi.fn())).toEqual([])
    expect(chipsFor('Category', ['', null], vi.fn())).toEqual([])
  })
  it('one chip per value up to three, labelled "Label: value"', () => {
    const set = vi.fn()
    const chips = chipsFor('Category', ['Footwear', 'Insoles'], set, 'category')
    expect(chips.map(c => c.label)).toEqual(['Category: Footwear', 'Category: Insoles'])
    chips[0].onRemove()
    expect(set).toHaveBeenCalledWith(['Insoles'])
  })
  it('collapses four or more values into one "n selected" chip that clears the filter', () => {
    const set = vi.fn()
    const chips = chipsFor('Drop city', ['a', 'b', 'c', 'd'], set)
    expect(chips).toHaveLength(1)
    expect(chips[0].label).toBe('Drop city: 4 selected')
    chips[0].onRemove()
    expect(set).toHaveBeenCalledWith([])
  })
})
