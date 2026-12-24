// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { markStickyTables, stickyInfo } from './stickyTables.js'

const html = (wrap, table = '<table><thead><tr><th>Name</th><th>A</th></tr></thead><tbody><tr><td>x</td><td>1</td></tr></tbody></table>') => `<div id="w" style="${wrap}">${table}</div>`
beforeEach(() => { document.body.innerHTML = '' })

describe('stickyTables', () => {
  it('tags a table inside a horizontally scrolling wrapper and takes the wrapper colour', () => {
    document.body.innerHTML = html('overflow-x:auto;background:rgb(10, 20, 30)')
    expect(markStickyTables(document)).toBe(1)
    const t = document.querySelector('table')
    expect(t.getAttribute('data-stk')).toBe('1')
    expect(t.style.getPropertyValue('--stk-bg')).toBe('rgb(10, 20, 30)')
  })
  it('white when nothing behind it has a colour', () => {
    document.body.innerHTML = html('overflow-x:auto')
    markStickyTables(document)
    expect(document.querySelector('table').style.getPropertyValue('--stk-bg')).toBe('rgb(255, 255, 255)')
  })
  it('leaves tables that do not scroll sideways alone', () => {
    document.body.innerHTML = html('overflow:hidden')
    expect(markStickyTables(document)).toBe(0)
    document.body.innerHTML = html('')
    expect(markStickyTables(document)).toBe(0)
  })
  it('data-no-stk opts out, and a table is tagged only once', () => {
    document.body.innerHTML = html('overflow-x:auto', '<table data-no-stk><tbody><tr><td>x</td></tr></tbody></table>')
    expect(markStickyTables(document)).toBe(0)
    document.body.innerHTML = html('overflow-x:auto')
    expect(markStickyTables(document)).toBe(1)
    expect(markStickyTables(document)).toBe(0)
  })
  it('never changes cell text (look only)', () => {
    document.body.innerHTML = html('overflow-x:auto')
    const before = document.body.textContent
    markStickyTables(document)
    expect(document.body.textContent).toBe(before)
    expect(stickyInfo(document.querySelector('table')).scroller.id).toBe('w')
  })
})
