// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Skeleton, CardState, CardError, PageSkeleton, SkeletonStack, LoadingLine, ReloadVeil } from './Skeleton.jsx'
import { setDesktopNL } from './seriesPalette.js'
import { SK_HEIGHT, STILL_LOADING_MS, STILL_LOADING_TEXT } from './skeletonKit.js'
import { SKELETON_CSS } from './skeletonCss.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
function mount(el) { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); act(() => root.render(el)); return host }
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = host = null; vi.useRealTimers() })

describe('Skeleton shapes', () => {
  it('tile row renders N tiles', () => {
    const m = renderToStaticMarkup(h(Skeleton, { shape: 'tiles', tiles: 5 }))
    expect(m.match(/class="nsk-tile"/g)).toHaveLength(5)
    expect(m).toContain('data-shape="tiles"')
  })
  it('chart area renders bars', () => {
    const m = renderToStaticMarkup(h(Skeleton, { shape: 'chart' }))
    expect(m).toContain('nsk-bars'); expect(m).toContain('data-shape="chart"')
  })
  it('table renders a header + 5 rows by default', () => {
    const m = renderToStaticMarkup(h(Skeleton, { shape: 'table' }))
    expect(m.match(/class="nsk-b"/g)).toHaveLength(6)
    expect(m).toContain(`min-height:${SK_HEIGHT.table}px`)
  })
})

describe('CSS', () => {
  it('has a soft shimmer and none under prefers-reduced-motion', () => {
    expect(SKELETON_CSS).toContain('@keyframes nskShim')
    const rm = SKELETON_CSS.slice(SKELETON_CSS.indexOf('prefers-reduced-motion'))
    expect(rm).toContain('.nsk-b{animation:none}')
    expect(rm).toContain('.nsk-veil::after{animation:none')
  })
})

describe('CardState', () => {
  it('swaps the skeleton for the children and keeps the skeleton height', () => {
    const el = mount(h(CardState, { loading: true, shape: 'chart', height: 300 }, h('p', null, 'data')))
    expect(el.querySelector('.nsk-chart').style.minHeight).toBe('300px')
    act(() => root.render(h(CardState, { loading: false, shape: 'chart', height: 300 }, h('p', null, 'data'))))
    expect(el.querySelector('.nsk-chart')).toBeNull()
    expect(el.querySelector('.nsk-keep').style.minHeight).toBe('300px')
    expect(el.textContent).toBe('data')
  })
  it('shows "Still loading. Large range" after 8 s only', () => {
    vi.useFakeTimers()
    const el = mount(h(CardState, { loading: true }, 'x'))
    expect(el.textContent).not.toContain(STILL_LOADING_TEXT)
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS - 100) })
    expect(el.textContent).not.toContain(STILL_LOADING_TEXT)
    act(() => { vi.advanceTimersByTime(200) })
    expect(el.textContent).toContain('Still loading. Large range')
    act(() => root.render(h(CardState, { loading: false }, 'done')))
    expect(el.textContent).not.toContain('Still loading')
  })
  it('a failed card shows only its own error and retries just that card', () => {
    const retry = vi.fn()
    const el = mount(h('div', null,
      h(CardState, { loading: false, error: 'boom', retry }, 'A'),
      h(CardState, { loading: false }, 'B')))
    expect(el.textContent).toContain("Couldn't load this card")
    expect(el.textContent).toContain('B')
    expect(el.textContent).not.toContain('boom')   // no raw error text on the page
    const btn = el.querySelector('.nsk-err button')
    expect(btn.textContent).toBe('Try again')
    act(() => btn.click())
    expect(retry).toHaveBeenCalledTimes(1)
  })
  it('CardError without a retry has no button', () => {
    expect(renderToStaticMarkup(h(CardError, {}))).not.toContain('<button')
  })
})

describe('PageSkeleton', () => {
  it('is one skeleton per card: tiles, chart, table', () => {
    const m = renderToStaticMarkup(h(PageSkeleton))
    for (const s of ['tiles', 'chart', 'table']) expect(m).toContain(`data-shape="${s}"`)
  })
  it('a failed page is one error card, not page-wide red text', () => {
    const m = renderToStaticMarkup(h(PageSkeleton, { error: 'x', retry: () => {} }))
    expect(m.match(/Couldn&#x27;t load this card|Couldn't load this card/g)).toHaveLength(1)
  })
})

describe('SkeletonStack / LoadingLine', () => {
  it('SkeletonStack with a slow note shows it under the cards', () => {
    expect(renderToStaticMarkup(h(SkeletonStack, { note: 'not prebuilt' }))).toContain('not prebuilt')
  })
  it('LoadingLine is a skeleton on desktop NL and the legacy markup elsewhere (phone / tablet unchanged)', () => {
    setDesktopNL(false)
    expect(renderToStaticMarkup(h(LoadingLine, null, h('i', null, 'Loading…')))).toBe('<i>Loading…</i>')
    setDesktopNL(true)
    expect(renderToStaticMarkup(h(LoadingLine, { rows: 2 }, h('i', null, 'Loading…')))).toContain('data-shape="table"')
    setDesktopNL(false)
  })
})

describe('ReloadVeil', () => {
  it('sits over the old content and shows the still-loading note after 8 s', () => {
    vi.useFakeTimers()
    const el = mount(h(ReloadVeil, { label: 'Loading sales' }))
    expect(el.querySelector('.nsk-veil')).not.toBeNull()
    expect(el.textContent).toBe('')
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS + 50) })
    expect(el.textContent).toBe(STILL_LOADING_TEXT)
  })
})
