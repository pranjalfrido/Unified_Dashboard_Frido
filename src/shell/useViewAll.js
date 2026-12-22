import { useRef, useState } from 'react'

// Open / close state for <ViewAllModal>. show() remembers the control that opened it; close() puts keyboard focus back on it.
export function useViewAll() {
  const [open, setOpen] = useState(false)
  const opener = useRef(null)
  return {
    open,
    show: () => { opener.current = document.activeElement; setOpen(true) },
    close: () => { setOpen(false); const o = opener.current; if (o && o.isConnected) setTimeout(() => o.focus?.({ preventScroll: true }), 0) },
  }
}
