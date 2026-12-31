import { useRef, useCallback } from 'react'
import { trackEvent } from './track.js'

// Section-level "view" events: fires trackEvent('view', sectionName) once, the first time the
// section scrolls into view (40% visible), then stops watching — so re-scrolling past it again
// doesn't refire. A plain callback ref (no wrapper div, no layout change): attach it to whatever
// existing container element represents the section.
export function useViewTracked(sectionName, enabled = true) {
  const seen = useRef(false)
  const obsRef = useRef(null)
  return useCallback(node => {
    if (obsRef.current) { obsRef.current.disconnect(); obsRef.current = null }
    if (!enabled || !node || seen.current) return
    if (typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        seen.current = true
        trackEvent('view', sectionName)
        obs.disconnect()
        obsRef.current = null
      }
    }, { threshold: 0.4 })
    obs.observe(node)
    obsRef.current = obs
  }, [sectionName, enabled])
}
