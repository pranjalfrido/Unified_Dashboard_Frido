import { useLayoutEffect, useRef, useState } from 'react'

// Measured size of a box, so a hand-drawn SVG chart can be drawn 1:1 in screen pixels. A chart that uses a fixed viewBox and
// width="100%" scales its text with the card width (an 11-unit label turns into 16 px on a wide card): charts must read the real
// size from here instead, so axis and label text is always the app's normal chart size.
// Without ResizeObserver (tests) it returns the fallback size.
export function useBoxSize(fallback = { w: 600, h: 440 }) {
  const ref = useRef(null)
  const [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const read = () => {
      const r = el.getBoundingClientRect()
      const w = Math.round(r.width), h = Math.round(r.height)
      setSize(s => (s && s.w === w && s.h === h ? s : { w, h }))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size || fallback, !!size]
}
