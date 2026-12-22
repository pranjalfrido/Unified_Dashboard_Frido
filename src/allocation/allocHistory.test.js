// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { watchAccount, backFromAccount, afterListClosed } from './allocHistory.js'

const tick = () => new Promise(r => setTimeout(r, 30))
const back = async () => { window.history.back(); await tick() }

describe('Courier allocation Back behaviour (history state)', () => {
  beforeEach(async () => { window.history.replaceState({ page: 'ca' }, ''); await tick() })

  it('opening pushes one entry; browser Back closes the account and stays on the page', async () => {
    let closed = 0
    const stop = watchAccount(() => { closed++ })
    expect(window.history.state.caAccount).toBe(true)
    await back()
    expect(closed).toBe(1)
    expect(window.history.state.page).toBe('ca')
    stop()
    await tick()
    expect(window.history.state.page).toBe('ca')   // cleanup after Back does not go back a second time
  })

  it('the ‹ button goes through history, so the stack stays consistent', async () => {
    let closed = 0
    const stop = watchAccount(() => { closed++ })
    backFromAccount(() => { closed += 100 })
    await tick()
    expect(closed).toBe(1)
    expect(window.history.state.page).toBe('ca')
    stop()
  })

  it('closing the account some other way (tab change) drops its entry', async () => {
    const stop = watchAccount(() => {})
    stop()
    await tick()
    expect(window.history.state.page).toBe('ca')
  })

  it('a sheet on top: Back closes the sheet first, then the account', async () => {
    let closed = 0
    const stop = watchAccount(() => { closed++ })
    window.history.pushState({ bottomSheet: true }, '')           // what BottomSheet does when it opens
    await back()                                                   // closes the sheet only
    expect(closed).toBe(0)
    expect(window.history.state.caAccount).toBe(true)
    await back()
    expect(closed).toBe(1)
    expect(window.history.state.page).toBe('ca')
    stop()
  })

  it('opening an account from a Show-all list: list entry is popped first, then the account', async () => {
    window.history.pushState({ fullScreenList: true }, '')
    let opened = 0
    afterListClosed(() => { opened++ })
    expect(opened).toBe(0)
    await tick()
    expect(opened).toBe(1)
    expect(window.history.state.page).toBe('ca')
    afterListClosed(() => { opened++ })   // no list: immediate
    expect(opened).toBe(2)
  })
})
