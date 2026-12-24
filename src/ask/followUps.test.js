// @vitest-environment jsdom
// Batch B item 5: the connector's `followUps` (up to 3 suggested next questions) show as chips under the latest answer on the
// Ask page, desktop and phone; a click sends that question exactly as if typed.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createElement as h, act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import FollowUpChips from './FollowUpChips.jsx'
import { sendMessage } from './mockData.js'
import { readFileSync } from 'node:fs'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host
function mount(el) { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); act(() => root.render(el)); return host }
afterEach(() => { if (root) act(() => root.unmount()); host?.remove(); root = host = null; vi.unstubAllGlobals() })

const QS = ['Same for Amazon?', 'Compare with last month', 'Which products drove it?']

describe('FollowUpChips', () => {
  it('renders up to 3 chips in the existing suggestion style', () => {
    const m = renderToStaticMarkup(h(FollowUpChips, { items: [...QS, 'a fourth one'], onPick: () => {} }))
    expect(m.match(/class="af-suggestion af-followup"/g)).toHaveLength(3)
    expect(m).toContain('af-followups')
    expect(m).not.toContain('a fourth one')
    expect(m).toContain('aria-label="Suggested next questions"')
  })
  it('renders nothing with no items, empty strings, or no click handler (older answers)', () => {
    expect(renderToStaticMarkup(h(FollowUpChips, { items: null, onPick: () => {} }))).toBe('')
    expect(renderToStaticMarkup(h(FollowUpChips, { items: ['', '  '], onPick: () => {} }))).toBe('')
    expect(renderToStaticMarkup(h(FollowUpChips, { items: QS }))).toBe('')
  })
  it('click sends exactly that question', () => {
    const onPick = vi.fn()
    const el = mount(h(FollowUpChips, { items: QS, onPick }))
    const btns = el.querySelectorAll('button')
    act(() => btns[1].click())
    expect(onPick).toHaveBeenCalledWith('Compare with last month')
  })
  it('disabled while an answer is on its way (phone)', () => {
    const onPick = vi.fn()
    const el = mount(h(FollowUpChips, { items: QS, onPick, disabled: true, className: 'pm-followups' }))
    expect(el.querySelector('.af-followups.pm-followups')).toBeTruthy()
    act(() => el.querySelector('button').click())
    expect(onPick).not.toHaveBeenCalled()
  })
})

describe('sendMessage keeps followUps', () => {
  const reply = body => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })))
  it('maps the connector field (max 3)', async () => {
    reply({ text: 'Revenue ₹1.2 Cr', followUps: [...QS, 'x'] })
    const m = await sendMessage([{ role: 'user', text: 'revenue yesterday' }], 't')
    expect(m.followUps).toEqual(QS)
  })
  it('null when the connector sends none (old connector / lookups)', async () => {
    reply({ text: 'AWB found' })
    expect((await sendMessage([{ role: 'user', text: 'awb 123' }], 't')).followUps).toBeNull()
  })
})

describe('wired on desktop and phone, latest answer only', () => {
  const src = f => readFileSync(new URL(f, import.meta.url), 'utf8')
  it('ChatThread passes onSuggestion to the last assistant message', () => {
    const s = src('./ChatThread.jsx')
    expect(s).toMatch(/<FollowUpChips items=\{msg\.followUps\} onPick=\{onFollowUp\}/)
    expect(s).toMatch(/onFollowUp=\{isLast && !msg\.error \? onSuggestion : undefined\}/)
  })
  it('PulseMobile passes onSend to the last answer', () => {
    const s = src('./PulseMobile.jsx')
    expect(s).toMatch(/<FollowUpChips items=\{msg\.followUps\} onPick=\{onFollowUp\} disabled=\{sending\}/)
    expect(s).toMatch(/onFollowUp=\{idx === messages\.length - 1 && !isError\(m\) \? onSend : undefined\}/)
  })
})
