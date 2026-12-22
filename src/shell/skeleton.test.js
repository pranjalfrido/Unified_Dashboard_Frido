// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Skeleton, CardState, CardError, PageSkeleton, SkeletonStack, LoadingLine, ReloadVeil, MSkeletonStack, MPageSkeleton, MListLoading, MReloadVeil, SkeletonLine } from './Skeleton.jsx'
import { setDesktopNL, setPhoneShell, isPhoneShell, isDesktopNL } from './seriesPalette.js'
import { SK_HEIGHT, SK_M, STILL_LOADING_MS, STILL_LOADING_TEXT, skMHeight, mShapeFor } from './skeletonKit.js'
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

// ---- Phone / tablet (< 1024 px): same kit, phone shapes ----
describe('phone shapes (variant m)', () => {
  it('tile grid is 2 columns and fills whole rows', () => {
    const m = renderToStaticMarkup(h(Skeleton, { m: true, shape: 'tiles', tiles: 6 }))
    expect(m).toContain('grid-template-columns:repeat(2,minmax(0,1fr))')
    expect(m.match(/class="nsk-tile"/g)).toHaveLength(6)
    expect(m).toContain(`min-height:${3 * SK_M.tile + 2 * SK_M.tileGap}px`)
  })
  it('ranked list is a title plus 5 rows by default', () => {
    const m = renderToStaticMarkup(h(Skeleton, { m: true, shape: 'list' }))
    expect(m.match(/class="nsk-row"/g)).toHaveLength(5)
    expect(m).toContain('nsk-m nsk-list')
  })
  it('chart / hero use the phone heights and pills render a row of pills', () => {
    expect(renderToStaticMarkup(h(Skeleton, { m: true, shape: 'chart' }))).toContain(`min-height:${SK_M.chart}px`)
    // jsdom is 1024 wide = tablet: 4 tile columns, 419 px; narrowing the window to 390 makes it the phone card (2 columns, 556 px)
    const tab = renderToStaticMarkup(h(Skeleton, { m: true, shape: 'hero' }))
    expect(tab).toContain(`min-height:${SK_M.heroTablet}px`); expect(tab).toContain('repeat(4,minmax(0,1fr))')
    const el = mount(h(Skeleton, { m: true, shape: 'hero' }))
    window.innerWidth = 390; act(() => { window.dispatchEvent(new Event('resize')) })
    expect(el.querySelector('.nsk-hero').style.minHeight).toBe(`${SK_M.hero}px`)
    expect(el.querySelectorAll('.nsk-tile')).toHaveLength(6)   // the trend card carries its own 6 tiles
    expect(el.querySelector('.nsk-m-grid').style.gridTemplateColumns).toBe('repeat(2,minmax(0,1fr))')
    window.innerWidth = 1024; act(() => { window.dispatchEvent(new Event('resize')) })
    expect(renderToStaticMarkup(h(Skeleton, { m: true, shape: 'hero', tiles: 0 }))).not.toContain('nsk-tile')
    const p = renderToStaticMarkup(h(Skeleton, { m: true, shape: 'pills' }))
    expect(p).toContain('nsk-pills'); expect(p.match(/class="nsk-b"/g)).toHaveLength(4)
  })
  it('desktop shapes are unchanged when m is not set', () => {
    const m = renderToStaticMarkup(h(Skeleton, { shape: 'tiles', tiles: 4 }))
    expect(m).not.toContain('nsk-m'); expect(m).toContain(`min-height:${SK_HEIGHT.tiles}px`)
  })
  it('skMHeight / mShapeFor', () => {
    expect(skMHeight('list', 5)).toBe(40 + 5 * SK_M.row)
    expect(mShapeFor('Loading category matrix', 220)).toBe('list')
    expect(mShapeFor('Loading region split', 320)).toBe('chart')
    expect(mShapeFor('x', 100)).toBe('tiles')
    expect(mShapeFor('x', 300, true)).toBe('tiles')
  })
  it('CSS: phone placeholders have no animation under prefers-reduced-motion (they share .nsk-b) and the phone veil has none either', () => {
    const rm = SKELETON_CSS.slice(SKELETON_CSS.indexOf('@media (prefers-reduced-motion'))
    expect(rm).toContain('.nsk-b{animation:none}'); expect(rm).toContain('.nsk-mveil::after')
  })
  it('a phone card: skeleton -> 8 s note -> own error + Try again -> loaded keeps the skeleton height', () => {
    vi.useFakeTimers()
    const el = mount(h(CardState, { m: true, loading: true, shape: 'chart' }, h('p', null, 'data')))
    expect(el.querySelector('.nsk-m.nsk-chart').style.minHeight).toBe(`${SK_M.chart}px`)
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS + 50) })
    expect(el.textContent).toContain(STILL_LOADING_TEXT)
    const retry = vi.fn()
    act(() => root.render(h(CardState, { m: true, error: 'boom', retry, shape: 'chart' })))
    expect(el.textContent).toContain("Couldn't load this card"); expect(el.querySelector('.nsk-m-err')).not.toBeNull()
    act(() => el.querySelector('button').click()); expect(retry).toHaveBeenCalledTimes(1)
    act(() => root.render(h(CardState, { m: true, loading: false, shape: 'chart' }, h('p', null, 'data'))))
    expect(el.querySelector('.nsk-keep').style.minHeight).toBe(`${SK_M.chart}px`)
  })
  it('a phone page is one skeleton per card; a failed page is a single error card (with its extra action)', () => {
    const m = renderToStaticMarkup(h(MSkeletonStack, { kind: 'dash' }))
    for (const sh of ['hero', 'list']) expect(m).toContain(`data-shape="${sh}"`)
    const e = renderToStaticMarkup(h(MSkeletonStack, { error: 'x', retry: () => {}, errorExtra: h('i', null, 'extra') }))
    expect(e.match(/Couldn&#x27;t load this card|Couldn't load this card/g)).toHaveLength(1); expect(e).toContain('extra')
    expect(renderToStaticMarkup(h(MPageSkeleton, { kind: 'list' }))).toContain('page-scroll')
  })
})

describe('phone shell flag', () => {
  it('LoadingLine becomes a flat phone list skeleton on phone / tablet only', () => {
    setPhoneShell(false); setDesktopNL(false)
    expect(renderToStaticMarkup(h(LoadingLine, null, h('i', null, 'Loading…')))).toBe('<i>Loading…</i>')
    setPhoneShell(true)
    expect(isPhoneShell()).toBe(true); expect(isDesktopNL()).toBe(false)
    const m = renderToStaticMarkup(h(LoadingLine, { rows: 3 }, h('i', null, 'Loading…')))
    expect(m).toContain('nsk-m-flat'); expect(m).not.toContain('Loading…<')
    setPhoneShell(false)
  })
  it('MListLoading shows the failure card with Try again', () => {
    const m = renderToStaticMarkup(h(MListLoading, { error: 'x', retry: () => {} }))
    expect(m).toContain("Couldn&#x27;t load this card"); expect(m).toContain('Try again')
  })
  it('SkeletonLine is one shimmer line', () => {
    expect(renderToStaticMarkup(h(SkeletonLine, { w: 80 }))).toContain('width:80')
  })
  it('MReloadVeil is a sweep with the same 8 s note', () => {
    vi.useFakeTimers()
    const el = mount(h('div', null, h(MReloadVeil, { label: 'Loading sales' })))
    expect(el.querySelector('.nsk-mveil')).not.toBeNull(); expect(el.textContent).toBe('')
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS + 50) })
    expect(el.textContent).toBe(STILL_LOADING_TEXT)
  })
})

describe('Desktop page skeleton matches the page (C2)', () => {
  it('SkeletonStack: tile row + full-width chart + 5 table rows, sized by layout', () => {
    const m = renderToStaticMarkup(h(SkeletonStack, { layout: 'pnl' }))
    expect(m.match(/class="nsk-tile"/g)).toHaveLength(5)
    expect(m).toContain('data-shape="chart"')
    expect(m.match(/class="nsk-b" style="width:100%;height:28px"/g)).toHaveLength(5)
    expect(m.match(/class="nsk-b" style="height:\d+px"/g).length).toBeGreaterThanOrEqual(24)   // bars spread over the whole width
  })
  it('chart bars are not capped in width (they fill the card)', () => {
    expect(SKELETON_CSS).toMatch(/\.nsk-bars \.nsk-b\{flex:1;max-width:none/)
  })
  it('the "Still loading" note sits inside the card, under the skeleton', () => {
    vi.useFakeTimers()
    setDesktopNL(true)
    const el = mount(h(CardState, { loading: true, shape: 'table' }))
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS + 50) })
    const note = el.querySelector('.nsk-still')
    expect(note?.textContent).toBe(STILL_LOADING_TEXT)
    expect(note.closest('.nsk-table')).not.toBeNull()
  })
  it('phone keeps the note below its card', () => {
    vi.useFakeTimers()
    const el = mount(h(CardState, { m: true, loading: true, shape: 'list' }))
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS + 50) })
    const note = el.querySelector('.nsk-m-still')
    expect(note).not.toBeNull()
    expect(note.closest('.nsk')).toBeNull()
  })
})
