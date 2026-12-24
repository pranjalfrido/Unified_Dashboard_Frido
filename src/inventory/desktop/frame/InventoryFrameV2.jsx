import { createContext, useContext, useState } from 'react'
import { ChipSlotCtx } from '../../../shell/filterKit.js'
import { createPortal } from 'react-dom'
import { IV_CSS } from '../shared/ivCss.js'
import { Pills } from '../shared/ivKit.jsx'

// Frame of the new Inventory desktop layout (≥ 1024 px, admin "Use new layout"): the tab bar (sub-tab pills, or "‹ Health" + title while the
// Out-of-stock loss view is open) with a slot on the right where each sub-tab puts its own controls (avg-sale window, date range, Filters,
// Export). Tabs render their controls with <TabControls active>…</TabControls>; nothing here knows what they are.
const SlotCtx = createContext(null)

export function TabControls({ active = true, children }) {
  const slot = useContext(SlotCtx)
  if (!active || !slot) return null
  return createPortal(children, slot)
}

export function InventoryFrameV2({ tab, setTab, tabs, oosOpen = false, onBack, children }) {
  const [slot, setSlot] = useState(null)
  const [chipSlot, setChipSlot] = useState(null)   // applied-filter chips (FilterDrawer) land here, under the tabs
  return (
    <SlotCtx.Provider value={slot}><ChipSlotCtx.Provider value={chipSlot}>
      <div className="iv-root">
        <style>{IV_CSS}</style>
        <div className="iv-tabbar">
          {oosOpen
            ? <><button type="button" className="iv-back" onClick={onBack}>‹ Health</button><span className="iv-ttl">Out-of-stock loss</span></>
            : tabs.length > 1 && <Pills tabs={tabs} value={tab} onChange={setTab} />}
          <span className="sp" />
          <div ref={setSlot} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', position: 'relative' }} />
          <div className="fd-chips" ref={setChipSlot} style={{ flexBasis: '100%', padding: '0 0 8px', background: 'transparent' }} />
        </div>
        {children}
      </div>
    </ChipSlotCtx.Provider></SlotCtx.Provider>
  )
}
